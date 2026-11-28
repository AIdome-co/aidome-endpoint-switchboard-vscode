/**
 * Generic dotenv file driver.
 *
 * Provider-neutral capability for upstream-supported `.env` credential
 * targets: parse dotenv, fail closed on malformed existing content, preserve
 * unrelated variables and comments, update only the managed variables,
 * backup before mutation, atomic write, idempotent result.
 *
 * Extracted from the Codex adapter (GAP 1): generic orchestration must not
 * import provider modules; providers delegate to this generic driver
 * instead. The observable `.env` behavior is byte-for-byte the one Codex
 * shipped before the extraction.
 *
 * Gemini CLI round (PR 159) semantics honored here:
 * - `export KEY=value` and `KEY=value` are assignments to the SAME key
 *   (Gemini CLI loads the file with dotenv, which accepts the export
 *   prefix) — a stale `export GEMINI_API_KEY=...` line must be removed and
 *   replaced like any other assignment.
 * - Unrelated lines are preserved BYTE-IDENTICALLY (no reserialization,
 *   no reordering, no quote normalization) — the writer only touches the
 *   managed lines.
 * - Credential files are private: the write narrows an existing file's
 *   permissions to 0600 (never widens) and creates a missing one with 0600.
 */

import { createBackup, readFileSafe, writeFileAtomic } from '../../util/fsSafe';
import * as fs from 'node:fs';

/** Options for the generic env-file driver. */
export interface EnvFileDriverOptions {
  /**
   * Human-facing file label used in fail-closed error messages
   * (e.g. "Codex .env file"). Defaults to "env file".
   */
  fileLabel?: string;
  /**
   * Managed keys to REMOVE from the file. Unrelated variables and comments
   * are always preserved; removing a key that does not exist is a no-op.
   */
  removeKeys?: readonly string[];
}

/** Strips an optional `export ` prefix from a parsed dotenv key. */
function stripExportPrefix(key: string): string {
  return key.replace(/^export\s+/, '');
}

/** The quote characters dotenv accepts around values. */
const DOTENV_QUOTES = `"'` + '`';

/** Matches dotenv v16.4.5's assignment grammar: `[\w.-]+` key, then `=` or
 * `:` followed by whitespace (`:\s+?` — a colon WITHOUT a following space is
 * NOT a separator), Codex PR 159 round 24. Returns the key and the separator
 * index within the trimmed line, or null when the line is not an assignment. */
const DOTENV_ASSIGNMENT = /^(?:export\s+)?([\w.-]+)\s*(=|:\s)/;
function findAssignment(line: string): { key: string; separator: number } | null {
  const trimmed = line.trim();
  const match = DOTENV_ASSIGNMENT.exec(trimmed);
  if (!match) {
    return null;
  }
  const separator = match[2] === ':'
    ? match.index + match[0].length - 2 // point at the ':' (last char is the space)
    : match.index + match[0].length - 1; // point at the '='
  return { key: match[1], separator };
}

/** Finds where a quoted value's STREAM terminates, per dotenv v16.4.5's
 * regex semantics (verified against the npm-packed parser, rounds 28-30).
 * The stream is the opening quote at position 0 followed by the value's
 * continuation content (subsequent lines joined with '\n'). dotenv's greedy
 * quoted alternative `(?:\\.|[^"])*"`:
 * 1. CANNOT pass a plain quote (content excludes quotes) — so the FIRST
 *    plain quote is the terminator iff its remainder-on-line matches the
 *    closing grammar `\s*(?:#.*)?$`; an invalid suffix there fails the
 *    quoted alternative entirely (round 28: `last"junk` -> unquoted
 *    fallback `"first`).
 * 2. With NO plain quote anywhere, the greedy escape-pair match backtracks
 *    from the END: the LAST backslash-prefixed quote with a valid suffix
 *    terminates — INCLUDING one on the opening line (round 29 ground
 *    truth: `NOTE="foo\" # comment` with nothing later closes there).
 * Returns the terminator's stream index (inclusive), or -1 when the value
 * never terminates as a quoted value (unquoted fallback applies). */
function findClosingPosInStream(stream: string, quote: string): number {
  const escapedCandidates: number[] = [];
  for (let j = 1; j < stream.length; j++) {
    if (stream[j] !== quote) {
      continue;
    }
    if (stream[j - 1] !== '\\') {
      const lineEnd = stream.indexOf('\n', j);
      const rest = stream.slice(j + 1, lineEnd === -1 ? undefined : lineEnd);
      return /^\s*(?:#.*)?$/.test(rest) ? j : -1;
    }
    escapedCandidates.push(j);
  }
  if (escapedCandidates.length === 0) {
    return -1;
  }
  // Backtracking un-pairs escape-pair matches from the END backward, so scan
  // candidates from the last to the first and accept the first whose own
  // remainder-on-line matches the closing grammar (rounds 25-27).
  for (let k = escapedCandidates.length - 1; k >= 0; k--) {
    const j = escapedCandidates[k];
    const lineEnd = stream.indexOf('\n', j);
    const rest = stream.slice(j + 1, lineEnd === -1 ? undefined : lineEnd);
    if (/^\s*(?:#.*)?$/.test(rest)) {
      return j;
    }
  }
  return -1;
}

/** Resolves a quoted assignment value to its dotenv capture: joins the
 * opening-line value with all following raw lines into one stream, finds
 * the terminator, and returns the CAPTURED text (opener..terminator
 * inclusive) plus the line index the capture ends on. When the value never
 * terminates as quoted, dotenv's unquoted fallback `[^#\r\n]+` captures the
 * opening line up to the first `#` (rounds 20/28). Callers apply dotenv's
 * blanket quote strip to the capture. */
function resolveQuotedCapture(
  lines: readonly string[],
  openLine: number,
  openingValue: string,
  quote: string
): { capture: string; endLine: number } {
  const stream = [openingValue, ...lines.slice(openLine + 1)].join('\n');
  const closePos = findClosingPosInStream(stream, quote);
  if (closePos >= 0) {
    const capture = stream.slice(0, closePos + 1);
    const endLine = openLine + (capture.match(/\n/g) || []).length;
    return { capture, endLine };
  }
  const hashPos = openingValue.indexOf('#');
  const capture = hashPos === -1 ? openingValue : openingValue.slice(0, hashPos);
  return { capture, endLine: openLine };
}

/** Parses a .env file into key/value records. */
export function parseDotEnv(
  content: string | undefined,
  options: EnvFileDriverOptions = {}
): Record<string, string> {
  const fileLabel = options.fileLabel ?? 'env file';
  const output: Record<string, string> = {};
  if (content === undefined || content.trim().length === 0) {
    return output;
  }

  // dotenv-compatible semantics (Codex PR 159 round 17): Gemini loads the
  // file through dotenv.parse (upstream settings.ts:645-650), which accepts
  // `KEY: value` (colon separators), MULTILINE quoted values, and silently
  // skips lines it cannot parse — so a file Gemini considers valid must not
  // make profile application fail here.
  const lines = content.split('\n');
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].trim();
    if (line.length === 0 || line.startsWith('#')) {
      continue;
    }
    // dotenv v16.4.5 assignment grammar (round 24): key `[\w.-]+`, separator
    // `=` or `:`+whitespace. Lines failing the grammar are skipped, exactly
    // like dotenv.parse.
    const assignment = findAssignment(line);
    if (!assignment) {
      continue;
    }
    const { key, separator } = assignment;
    let value = line.slice(separator + 1).trim();
    // dotenv accepts THREE quote forms — double, single, and backtick — and
    // single-quoted values are LITERAL (no \n expansion). Multiline applies
    // to any form whose opening quote is unclosed on the line (Codex PR 159
    // round 19; dotenv v16.4.5 lib/main.js).
    const quote = value.length > 0 && DOTENV_QUOTES.includes(value[0]) ? value[0] : undefined;
    if (quote !== undefined) {
      // dotenv v16.4.5 semantics (rounds 28-30, verified against the
      // npm-packed parser): the terminator is POSITIONAL over the whole
      // value stream — the FIRST plain quote closes (the regex cannot pass
      // one), whether on the opening line or a continuation; only with NO
      // plain quote anywhere does the escape-pair match backtrack to the
      // LAST backslash-prefixed quote (possibly on the opening line); only
      // when that fails too does the unquoted `[^#\r\n]+` fallback capture
      // the opening line up to `#`.
      const resolved = resolveQuotedCapture(lines, index, value, quote);
      value = resolved.capture;
      index = resolved.endLine;
      // dotenv's blanket strip (v16.4.5 lib/main.js): ANY captured value
      // that starts and ends with the same quote char loses both — even
      // when the unquoted fallback captured quote-containing text.
      if (value.length >= 2 && value[0] === quote && value.endsWith(quote)) {
        value = value.slice(1, -1);
      }
    }
    if (quote === '"' && value.includes('\\')) {
      // dotenv EXPANDS \n and \r escape sequences inside double quotes
      // (v16.4.5 lib/main.js:29-38) — mirror that so round-trip checks in
      // tests use the same bytes Gemini will receive.
      value = value.replace(/\\r\\n|\\r|\\n/g, m => (m === '\\r\\n' ? '\n' : m === '\\n' ? '\n' : '\r'));
    }
    if (key.length === 0) {
      // `export` is an ordinary dotenv KEY (round 29, ground truth:
      // dotenv.parse('export=value') -> {export: 'value'}) — only genuinely
      // empty names fail closed here.
      throw new Error(`${fileLabel} has an empty variable name at line ${index + 1}.`);
    }
    output[key] = value;
  }
  return output;
}

/** Matches an assignment line and returns its unexported key, or null. */
function assignmentKeyOf(rawLine: string): string | null {
  // dotenv v16.4.5 grammar (round 24): key `[\w.-]+`, `=` or `:`+whitespace.
  const assignment = findAssignment(rawLine);
  return assignment ? assignment.key : null;
}

/**
 * Builds the merged .env content with LINE-PRESERVING semantics: only the
 * managed assignment lines are touched; every unrelated line (comments,
 * blank lines, quoting, ordering) is emitted byte-identically.
 *
 * Managed-key reconciliation: when a key appears multiple times (in either
 * `KEY=` or `export KEY=` form), the LAST occurrence — the one dotenv's
 * obj[key]=value semantics make effective — is updated and earlier
 * duplicates are dropped, so switching profiles can never leave an older
 * duplicate effective. Keys absent from the file are appended (sorted for
 * deterministic output). Keys listed in removeKeys have every occurrence
 * removed.
 */
export function buildDotEnvContent(
  existingContent: string | undefined,
  vars: Record<string, string>,
  options: EnvFileDriverOptions = {}
): string {
  // Fail closed on malformed existing content BEFORE any line is produced.
  parseDotEnv(existingContent, options);

  const removeKeys = new Set(options.removeKeys ?? []);
  const managedKeys = new Set([...Object.keys(vars), ...removeKeys]);

  const rawLines = existingContent === undefined || existingContent.trim().length === 0
    ? []
    : existingContent.split('\n');
  // A trailing newline is structure, not a line: strip it before splitting,
  // so appended managed keys land BEFORE it (preserved byte-identically
  // through the join below).
  const hadTrailingNewline = rawLines.length > 0 && rawLines[rawLines.length - 1] === '';
  if (hadTrailingNewline) {
    rawLines.pop();
  }

  // First pass: collect, per managed key, the indices of ALL its LOGICAL
  // assignment starts. Continuation lines of a MULTILINE quoted value are
  // NOT independent assignments (Codex PR 159 round 18): a `GEMINI_API_KEY=`
  // inside an unrelated quoted multiline value must never be treated as a
  // managed line, and updating a multiline managed value must replace the
  // WHOLE span.
  const spanEnd = new Map<number, number>();
  {
    let i = 0;
    while (i < rawLines.length) {
      const line = rawLines[i].trim();
      // Only a line matching dotenv's assignment GRAMMAR (round 24) can open
      // a span: `junk:"first` (colon without following whitespace) is a
      // tolerated junk line, not a multiline assignment.
      const assignment = findAssignment(line);
      const value = assignment ? line.slice(assignment.separator + 1).trim() : '';
      // All three dotenv quote forms open multiline spans (round 19).
      const openQuote = value.length > 0 && DOTENV_QUOTES.includes(value[0]) ? value[0] : undefined;
      if (openQuote !== undefined) {
        // POSITIONAL terminator over the whole value stream (rounds 28-30,
        // shared with parseDotEnv so they cannot drift). Only a capture that
        // ENDS on a LATER line is a multiline span; an opening-line close
        // (plain or escape-pair backtracking) is a single-line value and
        // leaves every following line reconcilable.
        const resolved = resolveQuotedCapture(rawLines, i, value, openQuote);
        if (resolved.endLine > i) {
          spanEnd.set(i, resolved.endLine);
          i = resolved.endLine + 1;
          continue;
        }
      }
      i++;
    }
  }
  const occurrences = new Map<string, number[]>();
  rawLines.forEach((rawLine, index) => {
    // Continuation lines of a multiline span are not assignment starts.
    let isContinuation = false;
    for (const [start, end] of spanEnd) {
      if (index > start && index <= end) {
        isContinuation = true;
        break;
      }
    }
    if (isContinuation) {
      return;
    }
    const key = assignmentKeyOf(rawLine);
    if (key !== null && managedKeys.has(key)) {
      const list = occurrences.get(key);
      if (list) {
        list.push(index);
      } else {
        occurrences.set(key, [index]);
      }
    }
  });

  // Second pass: replace the LAST logical occurrence of an updated key with
  // the new value (a single line — serializeDotEnvValue escapes newlines),
  // remove every other occurrence (updates and removals alike). Unrelated
  // spans are preserved byte-identically.
  const spanOf = new Map<number, number>(); // line index -> span start (ALL spans)
  for (const [start, end] of spanEnd) {
    for (let k = start; k <= end; k++) {
      spanOf.set(k, start);
    }
  }
  const outputLines: string[] = [];
  rawLines.forEach((rawLine, index) => {
    const spanStart = spanOf.get(index);
    if (spanStart !== undefined) {
      const spanKey = assignmentKeyOf(rawLines[spanStart]);
      const managedSpan = spanKey !== null && managedKeys.has(spanKey);
      if (!managedSpan) {
        // Unrelated multiline span: preserve byte-identically, emit raw only
        // on the START line so continuations are not re-emitted.
        if (index === spanStart) {
          for (let k = spanStart; k <= (spanEnd.get(spanStart) as number); k++) {
            outputLines.push(rawLines[k]);
          }
        }
        return;
      }
      if (index !== spanStart) {
        return; // continuation of a managed multiline span: replaced
      }
      const key = spanKey as string;
      if (removeKeys.has(key)) {
        return;
      }
      const list = occurrences.get(key);
      if (list && list[list.length - 1] === index) {
        outputLines.push(`${key}=${serializeDotEnvValue(vars[key])}`);
      }
      return;
    }
    // Ordinary assignment or unrelated line.
    const key = assignmentKeyOf(rawLine);
    if (key !== null && managedKeys.has(key)) {
      if (removeKeys.has(key)) {
        return;
      }
      const list = occurrences.get(key);
      if (list && list[list.length - 1] === index) {
        outputLines.push(`${key}=${serializeDotEnvValue(vars[key])}`);
      }
      return;
    }
    // Unrelated line — preserved byte-identically.
    outputLines.push(rawLine);
  });

  // Append managed keys the file did not contain (deterministic order).
  const appended = Object.keys(vars)
    .filter(key => !occurrences.has(key))
    .sort();
  for (const key of appended) {
    outputLines.push(`${key}=${serializeDotEnvValue(vars[key])}`);
  }
  if (hadTrailingNewline && outputLines.length > 0) {
    outputLines.push('');
  }

  const result = outputLines.join('\n');
  return result.endsWith('\n') || result.length === 0 ? result : `${result}\n`;
}

/**
 * Serializes a value for a dotenv assignment (Codex PR 159 round 15):
 * dotenv.parse truncates unquoted values at a `#` inline comment, treats
 * quotes/newlines specially, and a literal newline creates ADDITIONAL
 * assignments. Values made only of dotenv-safe characters are emitted
 * verbatim; anything else is double-quoted with dotenv escape sequences so
 * the parsed value is byte-identical to the stored credential.
 */
function serializeDotEnvValue(value: string): string {
  if (/^[A-Za-z0-9_./:@+=,-]*$/.test(value)) {
    return value;
  }
  // SINGLE-quoted dotenv values are LITERAL: no \n/\r expansion, no escape
  // processing — dotenv only strips the first and last quote of a value that
  // STARTS and ENDS with the quote. That holds even with EMBEDDED single
  // quotes, which makes single-quoting the round-trip-exact representation
  // for unsafe values (Codex PR 159 rounds 19-20). The double-quoted escape
  // form cannot represent a literal backslash-n at all, so it is never used.
  // ONE combination has NO faithful dotenv representation: an embedded
  // apostrophe together with a `#`, CR, or LF breaks the parser's quoted
  // alternative (the apostrophe terminates it) and the unquoted fallback
  // then truncates at `#` or at the physical newline (Codex PR 159 round
  // 21). Fail CLOSED there instead of silently writing a value Gemini would
  // receive with different bytes.
  if (value.includes("'") && /[#\r\n]/.test(value)) {
    throw new Error(
      'The credential value cannot be represented faithfully in a dotenv file ' +
      '(it combines a single quote with a comment marker or newline). ' +
      'The original file was left untouched.'
    );
  }
  return `'${value}'`;
}

/**
 * Patches a dotenv file with the managed variables.
 * - Backup-before-modify, atomic write, unrelated lines preserved
 * byte-identically. Credential files are PRIVATE: the write NARROWS an
 * existing file's permissions down to 0600 (never widens; a legacy 0644
 * credential file becomes 0600 so the freshly written secret is not
 * readable by other local users — Codex PR 159 round 8) and creates a
 * missing file with 0600.
 *
 * @returns The backup path, or undefined when the file did not exist.
 */
export async function patchEnvFile(
  envFilePath: string,
  vars: Record<string, string>,
  options: EnvFileDriverOptions = {}
): Promise<string | undefined> {
  const existingContent = await readFileSafe(envFilePath);
  // Fail closed on malformed input before any mutation.
  parseDotEnv(existingContent, options);

  let backupPath: string | undefined;
  if (existingContent !== undefined) {
    backupPath = await createBackup(envFilePath);
    if (!backupPath) {
      throw new Error(`Failed to create backup of ${envFilePath}`);
    }
    // The backup contains the OLD credential: createBackup preserves the
    // source mode, so a legacy 0644 file would leave a world-readable secret
    // copy even though the patched file itself is narrowed to 0600 — narrow
    // the backup to owner-only as well (Codex PR 159 round 16).
    await fs.promises.chmod(backupPath, 0o600);
  }

  const updated = buildDotEnvContent(existingContent, vars, options);
  // `narrow` makes the credential write enforce owner-only permissions even
  // on a pre-existing file with a wider mode (0644): writeFileAtomic's
  // default preserves the existing mode, which would leave the new secret
  // world-readable (Codex PR 159 round 8).
  const success = await writeFileAtomic(envFilePath, updated, 1, { mode: 0o600, narrow: true });
  if (!success) {
    throw new Error(`Failed to write ${options.fileLabel ?? 'env file'} to ${envFilePath}`);
  }
  return backupPath;
}

/** Reads a managed variable value from a dotenv file. */
export async function readEnvFileValue(
  envFilePath: string,
  key: string,
  options: EnvFileDriverOptions = {}
): Promise<string | undefined> {
  const content = await readFileSafe(envFilePath);
  return parseDotEnv(content, options)[key];
}

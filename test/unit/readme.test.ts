/**
 * Unit tests for README.md marketplace readiness.
 */

import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

const readmePath = path.join(__dirname, '../../README.md');
const readmeContent = fs.readFileSync(readmePath, 'utf8');

describe('README.md Marketplace Readiness', () => {
  it('should exist and be non-empty', () => {
    expect(readmeContent).toBeDefined();
    expect(readmeContent.length).toBeGreaterThan(1000);
  });

  it('should have hero section with badges', () => {
    expect(readmeContent).toContain('# LLM Endpoint Switchboard');
    expect(readmeContent).toContain('[![VS Code Marketplace]');
    expect(readmeContent).toContain('[![License: MIT]');
  });

  it('should contain "What is this?" section', () => {
    expect(readmeContent).toContain('## What is this?');
    expect(readmeContent.toLowerCase()).toContain('configuration tool');
  });

  it('should contain architecture diagram', () => {
    expect(readmeContent).toContain('## How It Works');
    expect(readmeContent).toContain('VS Code');
    expect(readmeContent).toContain('Switchboard');
    expect(readmeContent).toContain('Your Gateway');
  });

  it('should contain Supported Assistants table', () => {
    expect(readmeContent).toContain('## Supported Assistants');
    expect(readmeContent).toContain('| Assistant');
    expect(readmeContent).toContain('Continue.dev');
    expect(readmeContent).toContain('Cline');
    expect(readmeContent).toContain('Roo Code');
    expect(readmeContent).toContain('Kilo Code');
    expect(readmeContent).toContain('OpenAI Codex CLI');
    expect(readmeContent).toContain('CodeGPT');
    expect(readmeContent).toContain('AnythingLLM');
    expect(readmeContent).toContain('Claude Code');
    expect(readmeContent).toContain('GitHub Copilot');
    expect(readmeContent).toContain('Gemini CLI');
    expect(readmeContent).toContain('Tabnine');
  });

  it('should contain Tier Explanation', () => {
    expect(readmeContent).toContain('### Tier Explanation');
    expect(readmeContent).toContain('Tier A');
    expect(readmeContent).toContain('Tier B');
    expect(readmeContent).toContain('Tier C');
    expect(readmeContent).toContain('Full Automation');
  });

  it('should contain Dialects section', () => {
    expect(readmeContent).toContain('## Dialects');
    expect(readmeContent).toContain('openai.chat_completions');
    expect(readmeContent).toContain('openai.responses');
    expect(readmeContent).toContain('anthropic.messages');
    expect(readmeContent).toContain('google.gemini');
  });

  it('should contain Quick Start section', () => {
    expect(readmeContent).toContain('## Quick Start');
    expect(readmeContent).toContain('Install the Extension');
    expect(readmeContent).toContain('Run the Setup Wizard');
  });

  it('should contain Commands reference', () => {
    expect(readmeContent).toContain('## Commands');
    expect(readmeContent).toContain('AIdome: Setup Endpoint Switchboard');
    expect(readmeContent).toContain('AIdome: Verify All Profile Routes');
    expect(readmeContent).toContain('AIdome: Show Models & Providers');
    expect(readmeContent).toContain('AIdome: Manage Profiles');
    expect(readmeContent).toContain('AIdome: Reset Switchboard');
    expect(readmeContent).toContain('AIdome: Export Diagnostics');
  });

  it('should contain Enterprise Safety section', () => {
    expect(readmeContent).toContain('## Enterprise Safety');
    expect(readmeContent).toContain('SecretStorage');
    expect(readmeContent).toContain('No Telemetry');
    expect(readmeContent).toContain('Backup Before Modify');
    expect(readmeContent).toContain('Audit Trail');
    expect(readmeContent).toContain('Secret Redaction');
  });

  it('should contain Generic Scanner section', () => {
    expect(readmeContent).toContain('## Generic Scanner');
    expect(readmeContent).toContain('heuristic');
    expect(readmeContent.toLowerCase()).toContain('confidence');
  });

  it('should contain FAQ section', () => {
    expect(readmeContent).toContain('## FAQ');
    expect(readmeContent).toContain('replace my AI assistant');
    expect(readmeContent).toContain('send my code');
    expect(readmeContent).toContain('gateway goes down');
  });

  it('should contain "NOT a Gateway" disclaimer prominently', () => {
    expect(readmeContent).toContain('This Extension is NOT');
    expect(readmeContent.toLowerCase()).toContain('not a gateway');
    expect(readmeContent).toContain('configuration tool');
    expect(readmeContent).toContain('does not proxy');
  });

  it('should contain Contributing section', () => {
    expect(readmeContent).toContain('## Contributing');
    expect(readmeContent).toContain('npm install');
    expect(readmeContent).toContain('npm test');
  });

  it('should contain License section', () => {
    expect(readmeContent).toContain('## License');
    expect(readmeContent).toContain('MIT');
  });

  it('should not contain placeholder or TODO text', () => {
    expect(readmeContent.toLowerCase()).not.toContain('todo');
    expect(readmeContent.toLowerCase()).not.toContain('fixme');
    expect(readmeContent.toLowerCase()).not.toContain('placeholder');
  });

  it('should have proper markdown structure', () => {
    // Check for proper heading hierarchy
    const headingMatches = readmeContent.match(/^#+\s/gm);
    expect(headingMatches).toBeDefined();
    expect(headingMatches!.length).toBeGreaterThan(10);

    // Check for proper list structure
    expect(readmeContent).toMatch(/^[-*]\s/gm);
  });

  describe('Supported Assistants table ordering', () => {
    interface AssistantRow {
      name: string;
      type: string;
      tier: string;
      auto: string;
      dialect: string;
    }

    /**
     * Parses the Supported Assistants table. Asserts every row has all five
     * columns so future edits cannot silently drop or merge cells.
     */
    function parseAssistantsTable(content: string): AssistantRow[] {
      const sectionStart = content.indexOf('## Supported Assistants');
      expect(sectionStart).toBeGreaterThan(-1);
      const lines = content.slice(sectionStart).split('\n');
      const headerIdx = lines.findIndex((l) => l.startsWith('| Assistant'));
      expect(headerIdx, 'Supported Assistants table header row not found').toBeGreaterThan(-1);
      const rows: AssistantRow[] = [];
      for (const line of lines.slice(headerIdx + 1)) {
        if (!line.startsWith('|')) break;
        const cells = line.split('|').map((c) => c.trim()).filter((c) => c.length > 0);
        if (cells[0] === 'Assistant' || /^-+$/.test(cells[0])) continue;
        expect(cells.length, `row for "${cells[0]}" must have all 5 columns`).toBe(5);
        rows.push({ name: cells[0], type: cells[1], tier: cells[2], auto: cells[3], dialect: cells[4] });
      }
      return rows;
    }

    function tierRank(tierCell: string): number {
      const rank: Record<string, number> = { A: 0, B: 1, C: 2 };
      return rank[tierCell.trim()[0].toUpperCase()] ?? 99;
    }

    /** Sub-tiers order by escalating manual effort within a tier. */
    function subTierRank(tierCell: string): number {
      if (tierCell.includes('Full')) return 0;
      if (tierCell.includes('Partial')) return 1;
      if (tierCell.includes('Guided')) return 2;
      if (tierCell.includes('Info')) return 3;
      return 99;
    }

    it('should list every assistant row with all five columns intact', () => {
      const rows = parseAssistantsTable(readmeContent);
      expect(rows.length).toBe(12);
      for (const row of rows) {
        expect(row.name.length).toBeGreaterThan(0);
        expect(row.type.length).toBeGreaterThan(0);
        expect(row.tier.length).toBeGreaterThan(0);
        expect(row.auto.length).toBeGreaterThan(0);
        expect(row.dialect.length).toBeGreaterThan(0);
      }
    });

    it('should order rows by tier A → B → C', () => {
      const rows = parseAssistantsTable(readmeContent);
      const ranks = rows.map((r) => tierRank(r.tier));
      for (let i = 1; i < ranks.length; i++) {
        expect(ranks[i], `row "${rows[i].name}" (tier ${rows[i].tier}) must not precede tier-${rows[i - 1].tier} rows`).toBeGreaterThanOrEqual(ranks[i - 1]);
      }
    });

    it('should order sub-tiers by escalating manual effort within each tier', () => {
      const rows = parseAssistantsTable(readmeContent);
      for (let i = 1; i < rows.length; i++) {
        if (tierRank(rows[i].tier) !== tierRank(rows[i - 1].tier)) continue;
        expect(subTierRank(rows[i].tier), `row "${rows[i].name}" (${rows[i].tier}) sub-tier out of order`).toBeGreaterThanOrEqual(subTierRank(rows[i - 1].tier));
      }
    });

    /** Dialects follow the canonical order of the README's Dialects section. */
    function dialectRank(dialectCell: string): number {
      const rank: Array<[string, number]> = [
        ['OpenAI Chat', 0],
        ['OpenAI Responses', 1],
        ['Anthropic Messages', 2],
        ['Google Gemini', 3],
      ];
      for (const [prefix, r] of rank) {
        if (dialectCell.startsWith(prefix)) return r;
      }
      return 99;
    }

    it('should sort rows within the same tier and sub-tier by dialect, then name', () => {
      const rows = parseAssistantsTable(readmeContent);
      for (let i = 1; i < rows.length; i++) {
        const prev = rows[i - 1];
        const curr = rows[i];
        if (tierRank(curr.tier) !== tierRank(prev.tier) || subTierRank(curr.tier) !== subTierRank(prev.tier)) continue;
        const cmp = dialectRank(curr.dialect) - dialectRank(prev.dialect) || curr.dialect.localeCompare(prev.dialect) || curr.name.localeCompare(prev.name);
        expect(cmp, `row "${curr.name}" is out of order after "${prev.name}" within ${prev.tier}`).toBeGreaterThanOrEqual(0);
      }
    });
    /** Display width: emoji/symbol codepoints render 2 columns, variation selectors 0. */
    function displayWidth(s: string): number {
      let w = 0;
      for (const ch of s) {
        const cp = ch.codePointAt(0)!;
        if (cp === 0xfe0f) continue;
        if (cp >= 0x1f000 || (cp >= 0x2190 && cp <= 0x27bf)) w += 2;
        else w += 1;
      }
      return w;
    }

    function parseSeparatorWidths(content: string, headerIdx: number): number[] {
      const separator = content.slice(content.indexOf('| Assistant')).split('\n')[1];
      return separator.trim().replace(/^\||\|$/g, '').split('|').map((col) => col.trim().length);
    }

    it('should keep every cell within its column width so no line wraps or truncates', () => {
      const lines = readmeContent.split('\n');
      const headerIdx = lines.findIndex((l) => l.startsWith('| Assistant'));
      expect(headerIdx).toBeGreaterThan(-1);
      const separatorWidths = parseSeparatorWidths(readmeContent, headerIdx);
      for (const line of lines.slice(headerIdx)) {
        if (!line.startsWith('|')) break;
        const cells = line.split('|').map((c) => c.trim()).filter((c) => c.length > 0);
        for (let i = 0; i < cells.length; i++) {
          expect(
            displayWidth(cells[i]),
            `column ${i + 1} cell "${cells[i]}" exceeds its separator width ${separatorWidths[i]}`
          ).toBeLessThanOrEqual(separatorWidths[i]);
        }
      }
    });

    it('should render every table line at the same display width (aligned pipes in raw view)', () => {
      const lines = readmeContent.split('\n');
      const headerIdx = lines.findIndex((l) => l.startsWith('| Assistant'));
      const widths = new Set<number>();
      for (const line of lines.slice(headerIdx)) {
        if (!line.startsWith('|')) break;
        widths.add(displayWidth(line));
      }
      expect(widths.size, `table lines render at different widths: ${[...widths].join(', ')}`).toBe(1);
    });
  });
});

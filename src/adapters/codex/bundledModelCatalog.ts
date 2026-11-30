/**
 * Codex's BUNDLED model list, extracted verbatim-name from upstream
 * openai/codex tag rust-v0.172.0 (codex-rs/models-manager/models.json) — the
 * codex CLI version this extension targets. Projected onto the same safe
 * ModelInfo shape the gateway-entry builder emits (required fields plus
 * upstream unknown-slug defaults), keeping each entry's real display name,
 * description, and context window.
 *
 * buildCodexModelCatalog merges these AFTER the gateway models so the picker
 * shows both sets (user decision: include). They are marked in the
 * description as not served by the AIdome gateway — selecting one sends the
 * request to the gateway, which rejects the unknown model name. Priority is
 * renumbered at merge time; slugs the gateway also serves are dropped (the
 * gateway entry wins — it is the one that actually works).
 */

export interface BundledCodexModel {
  slug: string;
  displayName: string;
  description: string;
  contextWindow: number;
}

export const BUNDLED_CODEX_MODELS: readonly BundledCodexModel[] = [

  { slug: 'gpt-6.2-sol', displayName: 'GPT-6.2-Sol', description: 'Fast, go-to model for coding and everyday work.', contextWindow: 500000 },
  { slug: 'gpt-6.2-astra', displayName: 'GPT-6.2-Astra', description: 'Our most capable model for complex coding and professional work.', contextWindow: 272000 },
  { slug: 'gpt-6-astra', displayName: 'GPT-6-Astra', description: 'Previous generation model for complex coding and professional work.', contextWindow: 272000 },
  { slug: 'gpt-6.1-sol', displayName: 'GPT-6.1-Sol', description: 'Previous generation model for coding and everyday work.', contextWindow: 500000 },
  { slug: 'gpt-6.1-terra', displayName: 'GPT-6.1 Terra', description: 'Efficient model that excels at visual understanding and computer use.', contextWindow: 500000 },
  { slug: 'gpt-6-sol', displayName: 'GPT-6-Sol', description: 'Legacy model for coding and everyday work.', contextWindow: 272000 },
  { slug: 'gpt-6-luna', displayName: 'GPT-6-Luna', description: 'Fast and affordable model for easier tasks.', contextWindow: 272000 },
  { slug: 'gpt-5.6-sol', displayName: 'GPT-5.6-Sol', description: 'Legacy model for coding and everyday work.', contextWindow: 272000 },
  { slug: 'gpt-5.6-terra', displayName: 'GPT-5.6-Terra', description: 'Legacy balanced model for agentic coding.', contextWindow: 272000 },
  { slug: 'gpt-5.6-luna', displayName: 'GPT-5.6-Luna', description: 'Legacy fast model for simpler tasks.', contextWindow: 272000 },
  { slug: 'gpt-daybreak-blue-latest', displayName: 'Daybreak Blue', description: 'Latest frontier agentic coding model for broad defensive cybersecurity work.', contextWindow: 272000 },
  { slug: 'gpt-daybreak-red-latest', displayName: 'Daybreak Red', description: 'Cyber-permissive variant of our latest frontier agentic coding model for advanced, authorized cybersecurity research.', contextWindow: 372000 },
  { slug: 'gpt-5.5', displayName: 'GPT-5.5', description: 'Legacy coding model.', contextWindow: 272000 },
  { slug: 'codex-auto-review', displayName: 'Codex Auto Review', description: 'Automatic approval review model for Codex.', contextWindow: 272000 },
];

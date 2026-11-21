/** Provider configuration descriptors derived from the maintained provider manifest. */

import { AIDOME_MODEL_IDENTITY, DescriptorOperation, ProviderConfigDescriptor } from './types';

function continueModelArrayOperation() {
  return {
    type: 'upsert-array-entry' as const,
    path: ['models'],
    identityField: 'title' as const,
    identityValue: AIDOME_MODEL_IDENTITY,
    fields: [
      { path: ['name'], value: { type: 'literal' as const, value: AIDOME_MODEL_IDENTITY } },
      { path: ['provider'], value: { type: 'literal' as const, value: 'openai' } },
      { path: ['apiBase'], value: { type: 'profile-base-url' as const, normalize: 'openai-base-url' as const } }
    ]
  };
}



const EVIDENCE_DATE = '2026-08-29';

function evidence(
  repository: string,
  commit: string,
  confidence: 'high' | 'medium' | 'low',
  sourcePaths: string[]
): ProviderConfigDescriptor['versionEvidence'] {
  return {
    repository,
    branch: repository.endsWith('anything-llm.git') || repository.endsWith('tabnine-vscode.git') ? 'master' : 'main',
    commit,
    observedAt: EVIDENCE_DATE,
    confidence,
    sourcePaths
  };
}

const DESCRIPTORS: ProviderConfigDescriptor[] = [
  {
    providerKey: 'github-copilot',
    displayName: 'GitHub Copilot',
    dialects: [{ dialect: 'github.copilot', preferred: true }],
    targets: [{
      id: 'copilot-advanced',
      format: 'vscode-settings',
      driver: 'vscode-setting',
      settingKey: 'github.copilot.advanced.debug.overrideProxyUrl',
      priority: 1
    }],
    fields: [{
      field: 'baseUrl',
      path: 'debug.overrideProxyUrl',
      valueKind: 'string',
      requiredFor: ['github.copilot'],
      preserveUnknown: true
    }],
    plan: [
      {
        targetId: 'copilot-advanced',
        operations: [{ type: 'set' as const, path: [], value: { type: 'profile-base-url' as const } }],
        stepData: { method: 'proxy-override' }
      }
    ],
    driver: 'vscode-setting',
    support: 'automatic',
    tier: 'B',
    secretPolicy: 'secret-storage-only',
    reload: 'restart-extension',
    discovery: {
      extensionIds: ['GitHub.copilot', 'GitHub.copilot-chat'],
      notes: ['Uses the undocumented Copilot proxy override; custom BYOK providers are extension contributions.']
    },
    verification: {
      requiredFields: ['debug.overrideProxyUrl'],
      exactUrlMatch: true,
      selectedProviderRequired: false,
      protocolRequired: false,
      notes: ['Remain Tier B because the override is an internal/legacy setting.']
    },
    drift: {
      sourceSymbols: ['ConfigKey.Shared.DebugOverrideProxyUrl', 'advanced.debug.overrideProxyUrl', 'advancedSubKey'],
      failClosedOnMissingEvidence: true,
      notes: [
        'Canonical current source is the ACTIVE Copilot implementation in microsoft/vscode (extensions/copilot), not the archived microsoft/vscode-copilot-chat repository.',
        'Object-style fallback reads the advanced subkey as ONE flat key: advanced["debug.overrideProxyUrl"]; never the nested debug.overrideProxyUrl object form.'
      ]
    },
    versionEvidence: evidence(
      'https://github.com/microsoft/vscode.git',
      'ee9c82e739d0b52261d9804317f83d14f71429aa',
      'high',
      [
        'extensions/copilot/src/platform/configuration/vscode/configurationServiceImpl.ts',
        'extensions/copilot/src/platform/configuration/common/configurationService.ts'
      ]
    ),
    limitations: ['Undocumented internal setting may be removed or renamed.', 'Current Copilot releases may expose Custom Endpoint only through the language-model UI; the adapter then provides guided setup.']
  },
  {
    providerKey: 'cline',
    displayName: 'Cline',
    dialects: [
      { dialect: 'openai.chat_completions', preferred: true },
      { dialect: 'openai.responses' },
      { dialect: 'anthropic.messages' },
      { dialect: 'google.gemini.generate_content' }
    ],
    targets: [
      { id: 'cline-provider-settings', format: 'json', driver: 'json-object', path: '<CLINE_DATA_DIR>/settings/providers.json', priority: 1 },
      { id: 'cline-global-state', format: 'json', driver: 'json-object', path: '<CLINE_DATA_DIR>/globalState.json', priority: 2 },
      { id: 'cline-model-catalog', format: 'json', driver: 'json-object', path: '<CLINE_DATA_DIR>/settings/models.json', priority: 3 },
      { id: 'cline-legacy-secrets', format: 'json', driver: 'json-object', path: '<CLINE_DATA_DIR>/secrets.json', priority: 4 }
    ],
    fields: [
      { field: 'baseUrl', path: 'providers.openai-compatible.settings.baseUrl', valueKind: 'string', requiredFor: ['openai.chat_completions'], preserveUnknown: true },
      { field: 'model', path: 'providers.openai-compatible.settings.model', valueKind: 'string', requiredFor: ['openai.chat_completions'], preserveUnknown: true },
      { field: 'apiKey', path: 'providers.openai-compatible.settings.apiKey', valueKind: 'string', requiredFor: ['openai.chat_completions'], secret: true, preserveUnknown: true },
      { field: 'provider', path: 'globalState.planModeApiProvider', valueKind: 'string', requiredFor: ['openai.chat_completions'] },
      { field: 'provider', path: 'globalState.actModeApiProvider', valueKind: 'string', requiredFor: ['openai.chat_completions'] }
    ],
    driver: 'json-object',
    support: 'automatic',
    tier: 'A',
    secretPolicy: 'target-persisted-at-apply',
    reload: 'restart-extension',
    discovery: {
      extensionIds: ['saoudrizwan.claude-dev'],
      environmentOverrides: ['CLINE_DATA_DIR', 'CLINE_DIR', 'CLINE_PROVIDER_SETTINGS_PATH'],
      notes: ['VS Code and CLI use related but different provider-store contracts.']
    },
    verification: {
      requiredFields: ['providers.openai-compatible.settings.baseUrl', 'openAiBaseUrl', 'planModeApiProvider', 'actModeApiProvider'],
      exactUrlMatch: true,
      selectedProviderRequired: true,
      protocolRequired: false,
      notes: [
        'Provider settings and legacy global state must remain coherent.',
        'Exact-profile verification: both stored URLs must equal the assigned profile URL (fail closed when the expected profile is unknown).'
      ]
    },
    drift: {
      sourceSymbols: ['resolveDataDirFromEnv', 'ProviderSettingsManager', 'openAiBaseUrl'],
      failClosedOnMissingEvidence: true,
      notes: ['Keep the coordinated two-file policy dedicated to Cline.']
    },
    versionEvidence: evidence(
      'https://github.com/cline/cline.git',
      '48d63852745460ff0fa3dfcc0457bbe2493841de',
      'high',
      ['apps/vscode/src/shared/storage/storage-context.ts', 'apps/vscode/src/sdk/cline-session-factory.ts', 'apps/cli/DEVELOPMENT.md']
    ),
    limitations: [
      'Provider-store, legacy-state, catalog, and legacy secrets-mirror writes must be coordinated.',
      'Credential persistence is target-persisted-at-apply: the profile secret is written into providers.openai-compatible.settings.apiKey and mirrored into secrets.json openAiApiKey (Cline\'s StateManager resolves the runtime API key from secrets.json on 4.1.22; newer releases migrate toward providers.json as the single source).',
      'Cline remains a custom coordinated-store hook rather than a full ProviderConfigEngine flow — the multi-file write coordination is safer as a narrow adapter policy.'
    ]
  },
  {
    providerKey: 'roo-code',
    displayName: 'Roo Code',
    dialects: [{ dialect: 'openai.chat_completions', preferred: true }, { dialect: 'openai.responses' }],
    targets: [{ id: 'roo-retired', format: 'ui', driver: 'guided-ui', priority: 1, requiresGuidance: true }],
    fields: [
      { field: 'baseUrl', path: 'provider-profile.openAiBaseUrl', valueKind: 'ui-only', requiredFor: ['openai.chat_completions'], secret: false, support: 'guided' },
      // Roo's OpenAI Native provider (the Responses dialect) initializes its
      // OpenAI client from `openAiNativeBaseUrl`, not `openAiBaseUrl` (which
      // belongs to the OpenAI Compatible/chat provider) — upstream
      // src/api/providers/openai-native.ts: `baseURL:
      // this.options.openAiNativeBaseUrl || undefined` (Codex round 6, PR 118).
      { field: 'baseUrl', path: 'provider-profile.openAiNativeBaseUrl', valueKind: 'ui-only', requiredFor: ['openai.responses'], secret: false, support: 'guided' },
      { field: 'apiKey', path: 'Roo Code SecretStorage', valueKind: 'ui-only', requiredFor: ['openai.chat_completions', 'openai.responses'], secret: true, support: 'external' }
    ],
    driver: 'guided-ui',
    support: 'guided',
    tier: 'C',
    secretPolicy: 'external-auth-store',
    reload: 'unknown',
    discovery: { extensionIds: ['RooVeterinaryInc.roo-cline'], notes: ['Archived upstream; provider profiles live in the extension SecretStorage — do not mutate guessed VS Code settings.'] },
    verification: { requiredFields: [], exactUrlMatch: false, selectedProviderRequired: false, protocolRequired: false, notes: ['Detect and guide manual configuration of the final Roo Code release.'] },
    drift: { sourceSymbols: ['ProviderSettingsManager', 'retiredProviderNames'], failClosedOnMissingEvidence: true, notes: ['A supported fork needs a new descriptor and evidence.'] },
    versionEvidence: evidence('https://github.com/RooCodeInc/Roo-Code.git', '4a4cbb279bbeb2b9e98cb1808b9ce882384cf3e2', 'high', ['src/package.json', 'src/core/config/ProviderSettingsManager.ts', 'src/api/index.ts']),
    limitations: ['Roo Code is archived and its provider profiles use SecretStorage.']
  },
  {
    providerKey: 'kilo-code',
    displayName: 'Kilo Code',
    dialects: [{ dialect: 'openai.chat_completions', preferred: true }, { dialect: 'openai.responses' }],
    targets: [{ id: 'kilo-provider-map', format: 'jsonc', driver: 'jsonc-provider-map', path: 'KILO_CONFIG or KILO_CONFIG_DIR candidate', priority: 1 }],
    fields: [
      { field: 'baseUrl', path: 'provider.<providerId>.options.baseURL', valueKind: 'string', requiredFor: ['openai.chat_completions'], preserveUnknown: true },
      { field: 'model', path: 'provider.<providerId>.models', valueKind: 'object', requiredFor: ['openai.chat_completions'], preserveUnknown: true },
      { field: 'apiKey', path: 'Kilo auth store', valueKind: 'ui-only', requiredFor: ['openai.chat_completions'], secret: true, support: 'external' }
    ],
    driver: 'jsonc-provider-map',
    support: 'automatic',
    tier: 'A',
    secretPolicy: 'external-auth-store',
    reload: 'restart-extension',
    discovery: { extensionIds: ['kilocode.kilo-code'], environmentOverrides: ['KILO_CONFIG', 'KILO_CONFIG_DIR', 'KILO_CONFIG_CONTENT'], notes: ['Config candidates and auth are managed by Kilo-specific code.'] },
    verification: { requiredFields: ['provider.<providerId>.options.baseURL'], exactUrlMatch: true, selectedProviderRequired: true, protocolRequired: false, notes: ['Verify auth-store association and target revision.'] },
    drift: { sourceSymbols: ['config-file.ts', 'client.auth.set', 'withCustomProviderDeletions'], failClosedOnMissingEvidence: true, notes: ['Never serialize a raw profile secret into env.'] },
    versionEvidence: evidence('https://github.com/Kilo-Org/kilocode.git', '5e02825c8c5318912e39fe0ceee46793589fae3f', 'high', ['packages/kilo-vscode/src/kilo-provider/config-file.ts', 'packages/kilo-vscode/src/provider-actions.ts', 'packages/kilo-vscode/src/shared/custom-provider.ts']),
    limitations: ['Multiple config candidates and an external auth API require dedicated policy.']
  },
  {
    providerKey: 'continue',
    displayName: 'Continue.dev',
    dialects: [{ dialect: 'openai.chat_completions', preferred: true }, { dialect: 'openai.responses' }, { dialect: 'anthropic.messages' }, { dialect: 'google.gemini.generate_content' }],
    targets: [
      { id: 'continue-primary-yaml', format: 'yaml', driver: 'yaml-model-array', path: '<CONTINUE_GLOBAL_DIR>/config.yaml', priority: 1 },
      { id: 'continue-legacy-json', format: 'jsonc', driver: 'yaml-model-array', path: '<CONTINUE_GLOBAL_DIR>/config.json', priority: 2 }
    ],
    fields: [
      { field: 'provider', path: 'models[].provider', valueKind: 'array-entry', requiredFor: ['openai.chat_completions'], preserveUnknown: true },
      { field: 'baseUrl', path: 'models[].apiBase', valueKind: 'array-entry', requiredFor: ['openai.chat_completions'], preserveUnknown: true },
      { field: 'apiKey', path: 'models[].apiKey', valueKind: 'array-entry', requiredFor: ['openai.chat_completions'], secret: true, preserveUnknown: true, support: 'automatic' },
      { field: 'protocol', path: 'models[].useResponsesApi', valueKind: 'array-entry', requiredFor: ['openai.responses'], preserveUnknown: true }
    ],
    plan: [
      {
        targetId: 'continue-primary-yaml',
        operations: [continueModelArrayOperation()],
        stepData: { source: 'descriptor-plan' }
      },
      {
        targetId: 'continue-legacy-json',
        operations: [continueModelArrayOperation()]
      }
    ],
    driver: 'yaml-model-array',
    support: 'automatic',
    tier: 'A',
    secretPolicy: 'target-persisted-at-apply',
    reload: 'restart-extension',
    discovery: { extensionIds: ['Continue.continue'], environmentOverrides: ['CONTINUE_GLOBAL_DIR'], notes: ['YAML is primary when present; legacy JSONC remains supported.'] },
    verification: { requiredFields: ['models[].provider', 'models[].apiBase', 'models[].apiKey'], exactUrlMatch: true, selectedProviderRequired: true, protocolRequired: false, notes: ['Verify the exact model entry changed by the plan, including its apiKey.'] },
    drift: { sourceSymbols: ['getPrimaryConfigFilePath', 'resolveSerializedConfig', 'LLM.apiBase'], failClosedOnMissingEvidence: true, notes: ['Keep YAML/JSON behavior covered by fixtures.', 'Managed apiKey is persisted at apply time and CLEARED when no profile secret exists (clear-not-replay); unrelated user entries are never touched.'] },
    versionEvidence: evidence('https://github.com/continuedev/continue.git', '5522c6f44ca0ac3528b37244818fbfa39b5af470', 'high', ['core/util/paths.ts', 'core/config/load.ts', 'core/config/types.ts', 'docs/customize/model-providers/top-level/openai.mdx']),
    limitations: ['Comment preservation depends on the YAML/JSONC serializer.']
  },
  {
    providerKey: 'claude-code',
    displayName: 'Claude Code',
    dialects: [{ dialect: 'anthropic.messages', preferred: true }, { dialect: 'bedrock.invoke_model' }, { dialect: 'vertex.raw_predict' }],
    targets: [{ id: 'claude-settings', format: 'json', driver: 'json-object', path: '<CLAUDE_CONFIG_DIR>/settings.json', priority: 1 }],
    fields: [
      { field: 'baseUrl', path: 'env.ANTHROPIC_BASE_URL', valueKind: 'string', requiredFor: ['anthropic.messages'], preserveUnknown: true },
      { field: 'apiKey', path: 'env.ANTHROPIC_AUTH_TOKEN', valueKind: 'string', requiredFor: ['anthropic.messages'], secret: true, support: 'automatic' },
      { field: 'provider', path: 'env.CLAUDE_CODE_ENABLE_GATEWAY_MODEL_DISCOVERY', valueKind: 'string', requiredFor: ['anthropic.messages'] }
    ],
    driver: 'json-object',
    support: 'automatic',
    tier: 'A',
    secretPolicy: 'target-persisted-at-apply',
    reload: 'restart-process',
    discovery: { extensionIds: ['anthropic.claude-code'], cliCommands: ['claude'], environmentOverrides: ['CLAUDE_CONFIG_DIR'], notes: ['Public upstream evidence is documentation/changelog-derived.'] },
    verification: { requiredFields: ['env.ANTHROPIC_BASE_URL', 'env.ANTHROPIC_AUTH_TOKEN'], exactUrlMatch: true, selectedProviderRequired: false, protocolRequired: true, notes: ['Token is written only at apply time because Claude consumes the settings contract.'] },
    drift: { sourceSymbols: ['CLAUDE_CONFIG_DIR', 'ANTHROPIC_BASE_URL', 'CLAUDE_CODE_ENABLE_GATEWAY_MODEL_DISCOVERY'], failClosedOnMissingEvidence: true, notes: ['Runtime source is not present in the public checkout.', 'When the documented evidence disappears, automatic configuration fails closed (downgrade to guided) rather than silently continuing.'] },
    versionEvidence: evidence('https://github.com/anthropics/claude-code.git', 'f1af9b1f4b1fd4c776135381606edada82ef638e', 'medium', ['.devcontainer/devcontainer.json', 'CHANGELOG.md']),
    limitations: ['Exact runtime/version behavior must be maintained from documentation evidence.']
  },
  {
    providerKey: 'openai-codex',
    displayName: 'OpenAI Codex',
    dialects: [{ dialect: 'openai.responses', protocol: 'responses', preferred: true }],
    targets: [
      { id: 'codex-config', format: 'toml', driver: 'toml-table', path: '~/.codex/config.toml or ~/snap/codex/<revision>/config.toml', priority: 1 },
      {
        // Companion catalog target (codex-rs top-level model_catalog_json).
        // Resolved and emitted by the Codex adapter only when gateway model
        // discovery returned models — the catalog REPLACES the bundled
        // catalog, so it must never be written empty or stale. No plan
        // operations: verification of this target is the adapter's catalog
        // step, not the config document.
        id: 'codex-model-catalog',
        format: 'json',
        driver: 'json-object',
        path: '<CODEX_HOME>/models.json (CODEX_HOME / snap aware, resolved from the config path)',
        priority: 2
      }
    ],
    fields: [
      { field: 'provider', path: 'model_provider', valueKind: 'string', requiredFor: ['openai.responses'] },
      { field: 'baseUrl', path: 'model_providers.<name>.base_url', valueKind: 'string', requiredFor: ['openai.responses'], preserveUnknown: true },
      { field: 'protocol', path: 'model_providers.<name>.wire_api', valueKind: 'string', requiredFor: ['openai.responses'] },
      { field: 'apiKey', path: 'model_providers.<name>.env_key', valueKind: 'string', requiredFor: ['openai.responses'], secret: true }
    ],
    plan: [
      {
        targetId: 'codex-config',
        operations: [
          {
            type: 'upsert-map-entry' as const,
            path: ['model_providers'],
            entryKey: 'aidome',
            fields: [
              { path: ['base_url'], value: { type: 'profile-base-url' as const, normalize: 'openai-base-url' as const } },
              { path: ['wire_api'], value: { type: 'literal' as const, value: 'responses' } },
              { path: ['env_key'], value: { type: 'literal' as const, value: 'OPENAI_API_KEY' } }
            ]
          },
          { type: 'set' as const, path: ['model'], value: { type: 'discovered-model' } }
        ],
        stepData: { source: 'descriptor-plan', modelCatalogJsonTargetId: 'codex-model-catalog' }
      }
    ],
    driver: 'toml-table',
    support: 'automatic',
    tier: 'A',
    secretPolicy: 'target-persisted-at-apply',
    reload: 'restart-process',
    discovery: { cliCommands: ['codex'], notes: ['User-defined providers are under model_providers, not providers.'] },
    verification: { requiredFields: ['model_provider', 'model_providers.<name>.base_url', 'model_providers.<name>.wire_api'], exactUrlMatch: true, selectedProviderRequired: true, protocolRequired: true, notes: ['Reject legacy providers table and chat wire API.'] },
    drift: { sourceSymbols: ['ConfigToml.model_providers', 'ModelProviderInfo.wire_api', 'WireApi::Responses'], failClosedOnMissingEvidence: true, notes: ['Keep the schema pinned to the Rust implementation.'] },
    versionEvidence: evidence('https://github.com/openai/codex.git', 'f5636bb733c4653a6b91413fed1aaf8842374f2e', 'high', ['codex-rs/config/src/config_toml.rs', 'codex-rs/model-provider-info/src/lib.rs', 'codex-rs/model-provider/src/provider.rs']),
    limitations: ['Process environment authentication remains guided unless Switchboard owns process launch.']
  },
  {
    providerKey: 'opencode',
    displayName: 'OpenCode',
    dialects: [{ dialect: 'openai.chat_completions', preferred: true }],
    targets: [
      { id: 'opencode-config-json', format: 'json', driver: 'json-object', path: '~/.config/opencode/opencode.json (or snap-confined equivalent)', priority: 1 },
      { id: 'opencode-config-jsonc', format: 'jsonc', driver: 'json-object', path: '~/.config/opencode/opencode.jsonc', priority: 2 }
    ],
    fields: [
      { field: 'provider', path: 'provider.<id>.npm', valueKind: 'string', requiredFor: ['openai.chat_completions'], preserveUnknown: true },
      { field: 'baseUrl', path: 'provider.<id>.options.baseURL', valueKind: 'string', requiredFor: ['openai.chat_completions'], preserveUnknown: true },
      { field: 'model', path: 'provider.<id>.models', valueKind: 'object', requiredFor: ['openai.chat_completions'], preserveUnknown: true },
      { field: 'apiKey', path: 'provider.<id>.options.apiKey', valueKind: 'string', requiredFor: ['openai.chat_completions'], secret: true, support: 'automatic' }
    ],
    driver: 'json-object',
    support: 'automatic',
    tier: 'A',
    secretPolicy: 'target-persisted-at-apply',
    reload: 'restart-process',
    discovery: { cliCommands: ['opencode'], environmentOverrides: ['OPENCODE_CONFIG', 'OPENCODE_CONFIG_DIR', 'OPENCODE_CONFIG_PATH', 'SNAP_USER_COMMON'], notes: ['Upstream honors OPENCODE_CONFIG (explicit config file), OPENCODE_CONFIG_DIR (global config dir, default $XDG_CONFIG_HOME/opencode). When both opencode.json and opencode.jsonc exist in a directory, upstream merges .jsonc at higher priority, so the adapter prefers the .jsonc sibling (verified live against installed opencode 1.19.6). Snap-confined installs may keep config under ~/snap/opencode/<revision>/; the adapter resolves candidates in a documented order.'] },
    verification: { requiredFields: ['provider.<id>.options.baseURL', 'provider.<id>.options.apiKey'], exactUrlMatch: true, selectedProviderRequired: true, protocolRequired: false, notes: ['Exact-profile verification: the managed provider options.baseURL must equal the assigned profile URL (fail closed when the expected profile is unknown).'] },
    drift: {
      sourceSymbols: ['provider.<id>', 'ProviderConfig.options.baseURL', 'ProviderConfig.options.apiKey', 'ProviderConfig.models'],
      failClosedOnMissingEvidence: true,
      notes: [
        'Target the legacy top-level provider.<id> shape with npm @ai-sdk/openai-compatible — verified live against installed opencode 1.19.5 and 1.19.6 (opencode debug config accepts provider.<id> and lists the managed models; the top-level providers/package shape is rejected by 1.19.6).',
        'The newer upstream top-level providers/package/settings shape is NOT accepted by installed releases; do not migrate until the installed CLI requires it. Current docs (opencode.ai/docs/providers) document only the new shape — a docs/upstream-vs-installed discrepancy to re-check on upgrade.'
      ]
    },
    versionEvidence: evidence(
      'https://github.com/sst/opencode.git',
      'ba5bbef82c9fc27e033a12ca50657f4ec8d629da',
      'medium',
      [
        'packages/core/src/v1/config/provider.ts (legacy ProviderConfig: options.apiKey, options.baseURL, models, npm)',
        'packages/core/src/config/normalize.ts (legacy provider.<id> migration into the current shape)',
        'packages/util/src/global.ts (global config dir: $XDG_CONFIG_HOME/opencode, OPENCODE_CONFIG_DIR override)',
        'packages/core/src/config/discovery.ts (config file names: opencode.json, opencode.jsonc)'
      ]
    ),
    limitations: [
      'Installed opencode releases accept the legacy provider shape; upstream config schema evolves quickly and must be re-verified on upgrade.',
      'The profile credential is persisted into the assistant config file at apply time (target-persisted-at-apply); restart OpenCode to pick up switches.'
    ]
  },
  {
    providerKey: 'gemini-cli',
    displayName: 'Gemini CLI',
    dialects: [{ dialect: 'google.gemini.generate_content', preferred: true }],
    targets: [{ id: 'gemini-gateway-env', format: 'environment', driver: 'environment-binding', environmentVariables: ['GOOGLE_GEMINI_BASE_URL', 'GEMINI_API_KEY'], priority: 1, requiresGuidance: true }],
    fields: [
      { field: 'baseUrl', path: 'GOOGLE_GEMINI_BASE_URL', valueKind: 'env-binding', requiredFor: ['google.gemini.generate_content'], support: 'automatic' },
      { field: 'apiKey', path: 'GEMINI_API_KEY', valueKind: 'env-binding', requiredFor: ['google.gemini.generate_content'], secret: true, support: 'automatic' }
    ],
    driver: 'environment-binding',
    support: 'automatic',
    tier: 'A',
    secretPolicy: 'target-persisted-at-apply',
    reload: 'restart-process',
    discovery: { cliCommands: ['gemini'], environmentOverrides: ['GOOGLE_GEMINI_BASE_URL'], notes: ['Switchboard writes the override to the CLI dotenv file; the running parent process environment is never mutated.'] },
    verification: { requiredFields: ['GOOGLE_GEMINI_BASE_URL'], exactUrlMatch: true, selectedProviderRequired: false, protocolRequired: true, notes: ['The env file value is verified on disk; active use still depends on launch-directory project .gemini/.env shadowing and restart.'] },
    drift: { sourceSymbols: ['AuthType.GATEWAY', 'GOOGLE_GEMINI_BASE_URL', 'createContentGeneratorConfig'], failClosedOnMissingEvidence: true, notes: ['Keep the dotenv target pinned to the CLI env-file loader.'] },
    versionEvidence: evidence('https://github.com/google-gemini/gemini-cli.git', '0bd1d439751478771c45d3d0895a6a9760554bf4', 'high', ['packages/core/src/core/contentGenerator.ts', 'packages/cli/src/config/auth.ts', 'docs/reference/configuration.md']),
    limitations: ['GOOGLE_VERTEX_BASE_URL (Vertex authentication) remains guided; file-based values are shadowed by project .gemini/.env / .env files.']
  },
  {
    providerKey: 'codegpt',
    displayName: 'CodeGPT',
    dialects: [{ dialect: 'openai.chat_completions', preferred: true }],
    targets: [{ id: 'codegpt-ui', format: 'ui', driver: 'guided-ui', priority: 1, requiresGuidance: true }],
    fields: [
      { field: 'baseUrl', path: 'Manage my AI Models', valueKind: 'ui-only', requiredFor: ['openai.chat_completions'], support: 'guided' },
      { field: 'apiKey', path: 'Manage my AI Models', valueKind: 'ui-only', requiredFor: ['openai.chat_completions'], secret: true, support: 'guided' }
    ],
    driver: 'guided-ui',
    support: 'guided',
    tier: 'B',
    secretPolicy: 'external-auth-store',
    reload: 'restart-extension',
    discovery: { extensionIds: ['DanielSanMedium.dscodegpt'], notes: ['Legacy public source does not prove current marketplace UI schema.'] },
    verification: { requiredFields: [], exactUrlMatch: false, selectedProviderRequired: true, protocolRequired: false, notes: ['Do not mutate arbitrary discovered settings.'] },
    drift: { sourceSymbols: ['package.json codegpt.apiKey', 'src/extension.ts'], failClosedOnMissingEvidence: true, notes: ['Current UI behavior requires separately captured evidence.'] },
    versionEvidence: evidence('https://github.com/timkmecl/codegpt.git', 'ffd460a5831c27839c50d62e68e1ab85b1dd41c0', 'low', ['package.json', 'src/extension.ts']),
    limitations: ['Current marketplace model-management behavior is not represented by the legacy public checkout.']
  },
  {
    providerKey: 'anythingllm',
    displayName: 'AnythingLLM',
    dialects: [{ dialect: 'openai.chat_completions', preferred: true }],
    targets: [{ id: 'anythingllm-ui', format: 'ui', driver: 'guided-ui', priority: 1, requiresGuidance: true }],
    fields: [
      { field: 'baseUrl', path: 'GenericOpenAiBasePath', valueKind: 'ui-only', requiredFor: ['openai.chat_completions'], support: 'guided' },
      { field: 'model', path: 'GenericOpenAiModelPref', valueKind: 'ui-only', requiredFor: ['openai.chat_completions'], support: 'guided' },
      { field: 'apiKey', path: 'GenericOpenAiApiKey', valueKind: 'ui-only', requiredFor: ['openai.chat_completions'], secret: true, support: 'guided' }
    ],
    driver: 'guided-ui',
    support: 'guided',
    tier: 'B',
    secretPolicy: 'external-auth-store',
    reload: 'restart-application',
    discovery: { notes: ['Desktop/server application; no local VS Code config target.'] },
    verification: { requiredFields: [], exactUrlMatch: false, selectedProviderRequired: true, protocolRequired: false, notes: ['Separate app detection from endpoint configuration verification.'] },
    drift: { sourceSymbols: ['GenericOpenAiOptions', 'GenericOpenAiBasePath', 'GenericOpenAiModelPref'], failClosedOnMissingEvidence: true, notes: ['Guidance should use the app UI or deployment environment.'] },
    versionEvidence: evidence('https://github.com/Mintplex-Labs/anything-llm.git', 'bc71392bea50f70a37da373375206e8d8e9df589', 'high', ['server/models/systemSettings.js', 'frontend/src/components/LLMSelection/GenericOpenAiOptions/index.jsx', 'server/utils/AiProviders/genericOpenAi/index.js']),
    limitations: ['Configuration is external to the VS Code extension.']
  },
  {
    providerKey: 'tabnine',
    displayName: 'Tabnine',
    dialects: [{ dialect: 'tabnine.proprietary', preferred: true }],
    targets: [{ id: 'tabnine-enterprise', format: 'ui', driver: 'guided-ui', settingKey: 'tabnineSelfHostedUpdater.serverUrl', priority: 1, requiresGuidance: true }],
    fields: [{ field: 'baseUrl', path: 'tabnineSelfHostedUpdater.serverUrl', valueKind: 'ui-only', requiredFor: ['tabnine.proprietary'], support: 'unsupported' }],
    driver: 'guided-ui',
    support: 'unsupported',
    tier: 'C',
    secretPolicy: 'none',
    reload: 'restart-extension',
    discovery: { extensionIds: ['TabNine.tabnine-vscode'], notes: ['Enterprise server URL is not an OpenAI endpoint.'] },
    verification: { requiredFields: [], exactUrlMatch: false, selectedProviderRequired: false, protocolRequired: true, notes: ['Do not map the enterprise server URL to AIdome.'] },
    drift: { sourceSymbols: ['SELF_HOSTED_SERVER_CONFIGURATION', 'serverUrl'], failClosedOnMissingEvidence: true, notes: ['Backend protocol remains proprietary.'] },
    versionEvidence: evidence('https://github.com/codota/tabnine-vscode.git', '6312d789b34f6c0e54f47ec2d3a7ffc2056cd000', 'high', ['src/enterprise/consts.ts', 'src/enterprise/update/serverUrl.ts', 'src/enterprise/extension.ts']),
    limitations: ['Only Tabnine Enterprise infrastructure can be configured.']
  }
];

const DESCRIPTOR_MAP = new Map(DESCRIPTORS.map(descriptor => [descriptor.providerKey, descriptor]));

/** Returns all provider descriptors in manifest order. */
export function getProviderConfigDescriptors(): readonly ProviderConfigDescriptor[] {
  return DESCRIPTORS;
}

/** Returns a descriptor by manifest/provider key. */
export function getProviderConfigDescriptor(providerKey: string): ProviderConfigDescriptor | undefined {
  return DESCRIPTOR_MAP.get(providerKey);
}

import { EndpointProfile } from '../profiles/profileTypes';
import { joinApiPath } from '../../util/apiUrl';
import { httpRequest } from '../../util/http';

/** Minimal model metadata safe to place in a provider's model catalog. */
export interface DiscoveredModel {
  id: string;
  name: string;
  contextWindow?: number;
  maxInputTokens?: number;
  capabilities?: string[];
}

/** Outcome of a model discovery attempt: a confirmed empty list is distinct from a failed request. */
export interface OpenAiModelDiscoveryResult {
  /** False when the request failed (timeout, network, malformed response). */
  ok: boolean;
  models: DiscoveredModel[];
  /** Why the request failed, for diagnostics only — never includes the token. */
  error?: string;
}

/**
 * Discovers models through the OpenAI-compatible API, distinguishing a
 * confirmed (successful) empty model list from a failed request. Callers that
 * must not treat a transient failure as an authoritative "no models" state
 * (e.g. catalog unbinding) use this variant.
 * The token is used only for this in-memory request and is never returned or
 * included in a configuration plan.
 */
export async function tryDiscoverOpenAiModels(
  baseUrl: string,
  apiKey?: string
): Promise<OpenAiModelDiscoveryResult> {
  try {
    const response = await httpRequest<{ data?: unknown[] }>(
      joinApiPath(baseUrl, '/v1/models'),
      {
        method: 'GET',
        headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
        timeout: 10_000,
        retries: 0
      }
    );

    if (!Array.isArray(response.body?.data)) {
      // A malformed response is a failed discovery, not an empty catalog.
      return { ok: false, models: [], error: 'malformed response: body.data is not an array' };
    }

    const models = response.body.data
      .map(toDiscoveredModel)
      .filter((model): model is DiscoveredModel => model !== undefined);
    // A non-empty array whose entries are ALL malformed (e.g. {"data":[{}]}
    // after an upstream schema change) is also a discovery failure, not a
    // confirmed empty catalog: collapsing it to [] would unbind a working
    // model_catalog_json that the previous apply left in place.
    if (response.body.data.length > 0 && models.length === 0) {
      return { ok: false, models: [], error: 'response entries are all malformed (no usable model ids)' };
    }

    return {
      ok: true,
      models
    };
  } catch (error) {
    // Observability: a swallowed error here previously made discovery
    // failures undiagnosable (round: merged Codex catalog debugging).
    const reason = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    return { ok: false, models: [], error: reason };
  }
}

/**
 * Discovers models through the Gemini-shaped `/v1beta/models` surface, which
 * is what Gemini CLI reaches through GOOGLE_GEMINI_BASE_URL. Distinguishes a
 * confirmed (successful) empty list from a failed request. The token is used
 * only for this in-memory request and is never returned or included in a
 * configuration plan.
 */
export async function tryDiscoverGeminiModels(
  baseUrl: string,
  apiKey?: string
): Promise<OpenAiModelDiscoveryResult> {
  try {
    const response = await httpRequest<{ models?: unknown[] }>(
      joinApiPath(baseUrl, '/v1beta/models'),
      {
        method: 'GET',
        headers: apiKey ? { 'x-goog-api-key': apiKey } : {},
        timeout: 10_000,
        retries: 0
      }
    );

    if (!Array.isArray(response.body?.models)) {
      return { ok: false, models: [], error: 'malformed response: body.models is not an array' };
    }

    const models = response.body.models
      .map(toGeminiDiscoveredModel)
      .filter((model): model is DiscoveredModel => model !== undefined);
    if (response.body.models.length > 0 && models.length === 0) {
      return { ok: false, models: [], error: 'response entries are all malformed (no usable model ids)' };
    }

    return {
      ok: true,
      models
    };
  } catch (error) {
    const reason = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    return { ok: false, models: [], error: reason };
  }
}

/** Maps one Gemini-shaped catalog entry; undefined when it has no usable id. */
function toGeminiDiscoveredModel(entry: unknown): DiscoveredModel | undefined {
  if (!isRecordModel(entry)) {
    return undefined;
  }
  const rawName = typeof entry.name === 'string' ? entry.name : '';
  const id = rawName.startsWith('models/') ? rawName.slice('models/'.length) : rawName;
  if (!id) {
    return undefined;
  }
  const name = typeof entry.displayName === 'string' && entry.displayName.trim()
    ? entry.displayName.trim()
    : id;
  const model: DiscoveredModel = { id, name };
  if (typeof entry.description === 'string' && entry.description.trim()) {
    model.capabilities = [entry.description.trim()];
  }
  return model;
}

function isRecordModel(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * Discovers models through the OpenAI-compatible API.
 * The token is used only for this in-memory request and is never returned or
 * included in a configuration plan.
 */
export async function discoverOpenAiModels(
  baseUrl: string,
  apiKey?: string
): Promise<DiscoveredModel[]> {
  return (await tryDiscoverOpenAiModels(baseUrl, apiKey)).models;
}

/** Uses cached verification data when a network lookup is not needed. */
export function getCachedOpenAiModels(profile: EndpointProfile): DiscoveredModel[] {
  return (profile.capabilitiesCache?.supportedModels ?? [])
    .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    .map(id => ({ id, name: id }));
}

function toDiscoveredModel(value: unknown): DiscoveredModel | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }

  const record = value as Record<string, unknown>;
  const id = typeof record.id === 'string' ? record.id.trim() : '';
  if (!id) {
    return undefined;
  }

  const model: DiscoveredModel = {
    id,
    name: typeof record.name === 'string' && record.name.trim().length > 0
      ? record.name.trim()
      : id
  };

  const contextWindow = readPositiveNumber(record.context_window ?? record.contextWindow);
  const maxInputTokens = readPositiveNumber(record.max_input_tokens ?? record.maxInputTokens);
  const capabilities = Array.isArray(record.capabilities)
    ? record.capabilities.filter((item): item is string => typeof item === 'string')
    : undefined;

  if (contextWindow !== undefined) {
    model.contextWindow = contextWindow;
  }
  if (maxInputTokens !== undefined) {
    model.maxInputTokens = maxInputTokens;
  }
  if (capabilities && capabilities.length > 0) {
    model.capabilities = capabilities;
  }

  return model;
}

function readPositiveNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : undefined;
}

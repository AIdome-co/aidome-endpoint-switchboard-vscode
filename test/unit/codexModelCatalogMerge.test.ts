import { describe, expect, it } from 'vitest';
import { buildCodexModelCatalog, buildGatewayModelEntries } from '../../src/adapters/codex/modelCatalog';
import { BUNDLED_CODEX_MODELS } from '../../src/adapters/codex/bundledModelCatalog';
import type { DiscoveredModel } from '../../src/core/providerConfig/modelDiscovery';

describe('merged Codex catalog (gateway + bundled built-ins)', () => {
  it('appends every bundled built-in after the gateway models with the not-served marker', () => {
    const models: DiscoveredModel[] = [
      { id: 'gateway-large', name: 'Gateway Large', contextWindow: 200_000 }
    ];

    const { models: entries } = buildCodexModelCatalog(models);

    // Gateway entries first, in discovery order.
    expect(entries.slice(0, 1).map(entry => entry.slug)).toEqual(['gateway-large']);
    // Every bundled built-in follows, in upstream order.
    expect(entries.slice(1).map(entry => entry.slug)).toEqual(
      BUNDLED_CODEX_MODELS.map(m => m.slug)
    );
    // Bundled entries carry the not-served marker so a failed selection is
    // self-explanatory.
    const bundled = entries.find(entry => entry.slug === 'gpt-6.2-sol');
    expect(bundled?.description).toContain('NOT served by the AIdome gateway');
    // Priorities are contiguous across the merged list.
    expect(entries.map(entry => entry.priority)).toEqual(
      entries.map((_, index) => index + 1)
    );
  });

  it('drops a bundled slug the gateway also serves — the gateway entry wins', () => {
    const { models: entries } = buildCodexModelCatalog([
      { id: 'gpt-6.2-sol', name: 'gpt-6.2-sol' }
    ]);
    const slugs = entries.map(entry => entry.slug);
    expect(slugs.filter(slug => slug === 'gpt-6.2-sol')).toHaveLength(1);
    expect(slugs[0]).toBe('gpt-6.2-sol');
    expect(entries[0].description).toContain('AIdome gateway model managed by the Endpoint Switchboard.');
  });

  it('keeps the gateway-only builder free of bundled entries for binding decisions', () => {
    const gatewayEntries = buildGatewayModelEntries([]);
    expect(gatewayEntries).toHaveLength(0);
    const { models: entries } = buildCodexModelCatalog([]);
    // The merged catalog still carries the built-ins, but the adapter binds
    // and selects only from the gateway-only list (so an empty gateway never
    // selects a bundled slug the gateway cannot serve).
    expect(entries.length).toBe(BUNDLED_CODEX_MODELS.length);
    expect(gatewayEntries).toHaveLength(0);
  });
});

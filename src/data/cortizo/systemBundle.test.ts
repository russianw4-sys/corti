import { describe, expect, it } from 'vitest';
import {
  CORTIZO_SYSTEM_BUNDLES,
  ROOF_ELEMENTS_CATEGORY_META,
  getCortizoSystemBundlesByCategory,
} from './systemBundleCatalog';
import { loadAllSystemBundlesFromDir } from './systemBundleFsLoader';
import {
  BLOCKED_PRODUCTION_OUTPUTS,
  evaluateSystemBundleReadiness,
  hasCompleteProvenance,
} from './systemBundleSchema';

describe('cortizo/system-bundles', () => {
  it('contains all 13 requested standalone system variants and an empty roof_elements category', () => {
    expect(getCortizoSystemBundlesByCategory('sliding').map((b) => b.name)).toEqual([
      'Cor Vision — Minimalistický posuvný systém',
      '2000 Corredera Perimetral',
      '4200 Corredera',
    ]);
    expect(getCortizoSystemBundlesByCategory('doors').map((b) => b.name)).toEqual([
      'Puerta Millennium 2000',
    ]);
    expect(getCortizoSystemBundlesByCategory('windows').map((b) => b.name)).toEqual([
      'COR 2000',
      'COR 60',
      'COR 70',
      'COR 70 Industrial',
      'COR 70 Industrial — skryté křídlo',
    ]);
    expect(getCortizoSystemBundlesByCategory('fanlights').map((b) => b.name)).toEqual([
      'COR 2000 — světlíkové profily',
      'COR 60 — světlíkové profily',
      'COR 70 — světlíkové profily',
      'COR 70 Industrial — světlíkové profily',
    ]);
    expect(getCortizoSystemBundlesByCategory('roof_elements')).toEqual([]);
    expect(ROOF_ELEMENTS_CATEGORY_META.structuralAssessmentSupported).toBe(false);
    expect(CORTIZO_SYSTEM_BUNDLES.length).toBe(13);
  });

  it('loads and validates all 13 YAML bundles from systems/*/bundle.yaml with zero invented values', () => {
    const loaded = loadAllSystemBundlesFromDir();
    expect(loaded.length).toBe(13);
    for (const item of loaded) {
      expect(item.ok, `Bundle ${item.systemId} errors: ${item.errors.join('; ')}`).toBe(true);
      expect(item.bundle).not.toBeNull();
      if (!item.bundle) continue;

      expect(item.bundle.verificationStatus).toBe('neovereno');
      expect(item.bundle.structuralAssessmentSupported).toBe(false);
      expect(item.bundle.barLengthsMm.value).toBeNull();
      expect(item.bundle.limits.maxSashWeightKg.value).toBeNull();
      for (const p of item.bundle.profiles) {
        expect(p.code).toBeNull();
        expect(p.provenance.status).toBe('missing');
      }

      const readiness = evaluateSystemBundleReadiness(item.bundle);
      expect(readiness.readyForProduction).toBe(false);
      expect(readiness.blockedOutputs).toEqual([...BLOCKED_PRODUCTION_OUTPUTS]);
      expect(readiness.missingFields.length).toBeGreaterThan(0);
    }
  });

  it('rejects automatic/AI verifiers in provenance checks', () => {
    expect(
      hasCompleteProvenance({
        catalogName: 'Cortizo COR 70',
        catalogRevision: '2025-01',
        page: 12,
        verifiedBy: 'ai',
        verifiedAt: '2026-01-01',
        status: 'verified',
        note: '',
      }),
    ).toBe(false);

    expect(
      hasCompleteProvenance({
        catalogName: 'Cortizo COR 70',
        catalogRevision: '2025-01',
        page: 12,
        verifiedBy: 'Jan Novák',
        verifiedAt: '2026-01-01',
        status: 'verified',
        note: '',
      }),
    ).toBe(true);
  });
});

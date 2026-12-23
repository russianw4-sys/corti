import { describe, expect, it } from 'vitest';
import { getCortizoSystemBundle } from '../cortizo/systemBundleCatalog';
import { evaluateSnowAndWindLoads } from '../../engineering/CzechNormsEngine';
import { loadSlotCatalogFromDir } from './allowancesFsLoader';
import { loadProductionMultimodalSystems } from '../systems/systemsFsLoader';
import {
  computeVerifiedCuts,
  evaluateProductionGate,
} from './productionGate';

describe('allowances/productionGate', () => {
  it('blocks cutting plan, glass order, BOM, and G-code for every unverified Cortizo system bundle', () => {
    const slotRes = loadSlotCatalogFromDir();
    expect(slotRes.ok).toBe(true);
    const prod = loadProductionMultimodalSystems();

    for (const systemId of [
      'cor2000_corredera_perimetral',
      'cor4200',
      'puerta_millennium_2000',
      'cor2000',
      'cor60',
      'cor70',
      'cor70_industrial',
      'cor70_industrial_hidden_sash',
      'cor2000_fanlight',
      'cor60_fanlight',
      'cor70_fanlight',
      'cor70_industrial_fanlight',
    ]) {
      const bundle = getCortizoSystemBundle(systemId);
      expect(bundle).not.toBeNull();
      if (!bundle) continue;

      const gate = evaluateProductionGate({
        bundle,
        allowanceSet: prod.systemsById[systemId]?.allowanceSet ?? null,
        slotCatalog: slotRes.catalog,
      });

      expect(gate.allowed).toBe(false);
      expect(gate.verificationStatus).toBe('neovereno');
      expect(gate.structuralAssessmentSupported).toBe(false);
      expect(gate.blockedOutputs).toEqual(['cutting_plan', 'glass_order', 'bom', 'gcode']);
      expect(gate.blockersCs.length).toBeGreaterThan(0);
    }
  });

  it('refuses to compute cuts with missing allowances instead of falling back to hardcoded ratios', () => {
    const slotRes = loadSlotCatalogFromDir();
    const prod = loadProductionMultimodalSystems();
    const allowSet = prod.systemsById.cor70?.allowanceSet;
    expect(allowSet).toBeDefined();
    if (!allowSet) return;

    const res = computeVerifiedCuts({
      systemId: 'cor70',
      frameOuterWidthMm: 1200,
      frameOuterHeightMm: 1500,
      frameSightWidthMm: null,
      sashSightWidthMm: null,
      allowanceSet: allowSet,
      slotCatalog: slotRes.catalog,
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.blockedOutputs).toEqual(['cutting_plan', 'glass_order', 'bom', 'gcode']);
      expect(res.missing).toContain('profile.frame.sightWidthMm');
      expect(res.missing).toContain('sash.clearance');
      expect(res.missing).toContain('stock.length');
      expect(res.missing).toContain('saw.kerf');
    }
  });

  it('never approves roof statics in CzechNormsEngine', () => {
    const res = evaluateSnowAndWindLoads(
      {
        widthMm: 4000,
        depthMm: 3000,
        frontHeightMm: 2200,
        ridgeHeightMm: 2650,
        rafterCount: 5,
        frontSliderSashes: 4,
        finish: 'ral-7016',
        glassType: 'triple-vsg',
      } as Parameters<typeof evaluateSnowAndWindLoads>[0],
      'II',
    );
    expect(res.structuralAssessmentSupported).toBe(false);
    expect(res.trafficLight).not.toBe('pass');
    expect(res.roofStaticsNoticeCs).toContain('neposuzuje ani neschvaluje');
  });
});

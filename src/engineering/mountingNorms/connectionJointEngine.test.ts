import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseSystemYaml } from '../../data/configurator/yamlParser';
import {
  DEFAULT_CONNECTION_JOINT_NORM_PACK,
  connectionJointNormPackSchema,
  evaluateConnectionJointAndDilation,
} from './connectionJointEngine';

describe('engineering/connectionJointEngine', () => {
  it('validates connection_joint_norms.v1.yaml matches browser default pack with zero invented norm values', () => {
    const filePath = path.resolve(
      process.cwd(),
      'standards/mounting_norms/connection_joint_norms.v1.yaml',
    );
    const parsed = parseSystemYaml(fs.readFileSync(filePath, 'utf8'));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const validated = connectionJointNormPackSchema.safeParse(parsed.data);
    expect(validated.success).toBe(true);
    if (!validated.success) return;

    expect(validated.data).toEqual(DEFAULT_CONNECTION_JOINT_NORM_PACK);
    for (const preset of validated.data.presets) {
      expect(preset.verificationStatus).toBe('unverified');
      expect(preset.alphaPerK).toBeNull();
      expect(preset.minJointWidthMm).toBeNull();
      expect(preset.maxJointWidthMm).toBeNull();
      expect(preset.maxSealantMovementPct).toBeNull();
    }
  });

  it('always returns "nelze posoudit" when unverified template norm preset is selected', () => {
    const preset = DEFAULT_CONNECTION_JOINT_NORM_PACK.presets[0]!;
    const res = evaluateConnectionJointAndDilation({
      systemId: 'cor70',
      profileLengthMm: 4000,
      nominalJointWidthMm: 15,
      eticsThicknessMm: 160,
      fixityMode: 'both_ends_free',
      preset,
    });

    expect(res.outcome).toBe('nelze_posoudit');
    expect(res.outcomeLabelCs).toBe('nelze posoudit');
    expect(res.expansionTotalMm).toBeNull();
    expect(res.missingItems.length).toBeGreaterThan(0);
    expect(res.findingsCs.some((f) => f.includes('neposuzuje ani neschvaluje'))).toBe(true);
  });

  it('computes exact ΔL = α · L₀ · ΔT and verifies joint movement once all norm parameters are manually verified', () => {
    const preset = DEFAULT_CONNECTION_JOINT_NORM_PACK.presets[0]!;
    // Synthetic test values ONLY for unit math verification:
    // L0 = 4000 mm, alpha = 23.4e-6 / K, T_install = 20°C, T_min = -20°C (ΔT_cool = 40K), T_max = 80°C (ΔT_heat = 60K)
    // expansionTotal = 23.4e-6 * 4000 * 60 = 5.616 mm
    // contractionTotal = 23.4e-6 * 4000 * 40 = 3.744 mm
    // both_ends_free → per joint: +2.808 mm / -1.872 mm
    const passRes = evaluateConnectionJointAndDilation({
      systemId: 'cor70',
      profileLengthMm: 4000,
      nominalJointWidthMm: 20,
      eticsThicknessMm: 160,
      fixityMode: 'both_ends_free',
      preset,
      manualAlphaPerK: 23.4e-6,
      manualTInstallC: 20,
      manualTMinC: -20,
      manualTMaxC: 80,
      manualMinJointWidthMm: 10,
      manualMaxJointWidthMm: 30,
      manualMaxSealantMovementPct: 25,
      manualSource: 'TEST-STD',
      manualEdition: '2026-01',
      manualEffectiveFrom: '2026-01-01',
      manualVerifiedBy: 'Jan Novák',
      manualVerifiedAt: '2026-02-01',
    });

    expect(passRes.expansionTotalMm).toBeCloseTo(5.616, 3);
    expect(passRes.contractionTotalMm).toBeCloseTo(3.744, 3);
    expect(passRes.expansionPerJointMm).toBeCloseTo(2.808, 3);
    expect(passRes.contractionPerJointMm).toBeCloseTo(1.872, 3);
    expect(passRes.minJointWidthActualMm).toBeCloseTo(17.192, 3);
    expect(passRes.maxJointWidthActualMm).toBeCloseTo(21.872, 3);
    expect(passRes.sealantMovementUsedPct).toBeCloseTo(23.4, 2);
    expect(passRes.outcome).toBe('vyhovuje');

    // Too narrow nominal joint fails sealant movement limit & min width
    const failRes = evaluateConnectionJointAndDilation({
      systemId: 'cor70',
      profileLengthMm: 4000,
      nominalJointWidthMm: 10,
      eticsThicknessMm: 160,
      fixityMode: 'one_end_fixed',
      preset,
      manualAlphaPerK: 23.4e-6,
      manualTInstallC: 20,
      manualTMinC: -20,
      manualTMaxC: 80,
      manualMinJointWidthMm: 8,
      manualMaxJointWidthMm: 30,
      manualMaxSealantMovementPct: 25,
      manualSource: 'TEST-STD',
      manualEdition: '2026-01',
      manualEffectiveFrom: '2026-01-01',
      manualVerifiedBy: 'Jan Novák',
      manualVerifiedAt: '2026-02-01',
    });
    expect(failRes.outcome).toBe('nevyhovuje');
    expect(failRes.minJointWidthActualMm).toBeCloseTo(4.384, 3);
  });

  it('rejects AI/automatic reviewer names as verification', () => {
    const preset = DEFAULT_CONNECTION_JOINT_NORM_PACK.presets[0]!;
    const res = evaluateConnectionJointAndDilation({
      systemId: 'cor70',
      profileLengthMm: 3000,
      nominalJointWidthMm: 15,
      eticsThicknessMm: 160,
      fixityMode: 'both_ends_free',
      preset,
      manualAlphaPerK: 23.4e-6,
      manualTInstallC: 20,
      manualTMinC: -10,
      manualTMaxC: 60,
      manualMinJointWidthMm: 10,
      manualMaxJointWidthMm: 30,
      manualMaxSealantMovementPct: 25,
      manualSource: 'TEST-STD',
      manualEdition: '2026-01',
      manualEffectiveFrom: '2026-01-01',
      manualVerifiedBy: 'ai',
      manualVerifiedAt: '2026-02-01',
    });
    expect(res.outcome).toBe('nelze_posoudit');
    expect(res.verificationStatus).toBe('unverified');
  });
});

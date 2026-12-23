import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseSystemYaml } from '../../data/configurator/yamlParser';
import {
  buildOrderMountingNormsSnapshot,
  isOrderAssessmentOutdated,
} from './evaluator';
import {
  DEFAULT_MOUNTING_NORMS_PACK,
  MOUNTING_NORM_CATEGORIES,
  mountingNormsPackSchema,
  type MountingNormsPack,
} from './schema';

describe('engineering/mountingNorms', () => {
  it('validates standards/mounting_norms/rules.v1.yaml and matches browser default pack with zero invented values', () => {
    const filePath = path.resolve(process.cwd(), 'standards/mounting_norms/rules.v1.yaml');
    const rawText = fs.readFileSync(filePath, 'utf8');
    const parsed = parseSystemYaml(rawText);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const validated = mountingNormsPackSchema.safeParse(parsed.data);
    expect(validated.success).toBe(true);
    if (!validated.success) return;

    expect(validated.data).toEqual(DEFAULT_MOUNTING_NORMS_PACK);
    for (const cat of MOUNTING_NORM_CATEGORIES) {
      expect(validated.data.rules.some((r) => r.category === cat)).toBe(true);
    }
    for (const rule of validated.data.rules) {
      expect(rule.value).toBeNull();
      expect(rule.source).toBeNull();
      expect(rule.edition).toBeNull();
      expect(rule.effectiveFrom).toBeNull();
      expect(rule.verificationStatus).toBe('unverified');
    }
  });

  it('always returns "nelze posoudit" when norm values or verification metadata are missing', () => {
    const snapshot = buildOrderMountingNormsSnapshot({
      'opening_survey.tolerance': 2,
      'anchoring.max_spacing': 500,
    });

    expect(snapshot.overallOutcome).toBe('nelze_posoudit');
    expect(snapshot.overallLabelCs).toBe('nelze posoudit');
    expect(snapshot.rulePackEdition).toBe('unverified-draft-v1');
    expect(snapshot.rulePackChecksum.length).toBe(8);
    for (const res of snapshot.ruleResults) {
      expect(res.outcome).toBe('nelze_posoudit');
      expect(res.outcomeLabelCs).toBe('nelze posoudit');
      expect(res.reasonCs).toContain('nelze posoudit');
    }
  });

  it('evaluates rules strictly once verified and detects outdated order editions', () => {
    const syntheticPack: MountingNormsPack = {
      schemaVersion: 1,
      packId: 'test_pack',
      edition: 'test-2026-01',
      effectiveFrom: '2026-01-01',
      rules: [
        {
          id: 'anchoring.max_spacing',
          category: 'anchoring',
          titleCs: 'Testovací rozteč',
          descriptionCs: 'Test',
          value: 700,
          unit: 'mm',
          operator: '<=',
          source: 'TEST-STD',
          edition: '2026-01',
          effectiveFrom: '2026-01-01',
          verificationStatus: 'verified',
          verifiedBy: 'Jan Novák',
          verifiedAt: '2026-01-05',
          noteCs: null,
        },
      ],
    };

    const passSnap = buildOrderMountingNormsSnapshot(
      { 'anchoring.max_spacing': 600 },
      syntheticPack,
    );
    expect(passSnap.overallOutcome).toBe('vyhovuje');
    expect(passSnap.rulePackEdition).toBe('test-2026-01');

    const failSnap = buildOrderMountingNormsSnapshot(
      { 'anchoring.max_spacing': 800 },
      syntheticPack,
    );
    expect(failSnap.overallOutcome).toBe('nevyhovuje');

    expect(isOrderAssessmentOutdated(passSnap, syntheticPack)).toBe(false);
    expect(isOrderAssessmentOutdated(passSnap, DEFAULT_MOUNTING_NORMS_PACK)).toBe(true);
  });
});

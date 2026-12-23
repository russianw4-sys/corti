import { describe, expect, it } from 'vitest';
import { DEFAULT_CONNECTION_JOINT_NORM_PACK, evaluateConnectionJointAndDilation } from '../../engineering/mountingNorms/connectionJointEngine';
import { buildOrderMountingNormsSnapshot } from '../../engineering/mountingNorms/evaluator';
import { DEFAULT_MOUNTING_NORMS_PACK } from '../../engineering/mountingNorms/schema';
import { getCortizoSystemBundle } from '../../data/cortizo/systemBundleCatalog';
import { evaluateSystemBundleReadiness } from '../../data/cortizo/systemBundleSchema';
import {
  applyCatalogRecordOverrides,
  isValidHumanReviewer,
  signOffBundleForProduction,
  signOffConnectionJointPreset,
  signOffMountingRule,
  stampHeaderProvenanceOnFilledRows,
  updateBundleBarLengths,
  updateBundleCatalogMeta,
  updateBundleCodeItem,
  updateBundleCutAngle,
  updateBundleGlazingRow,
  updateBundleLimitField,
  updateConnectionJointPreset,
  updateMountingPackMeta,
  updateMountingRule,
} from './verifiedCatalogStore';

function buildCompletelyFilledBundle(systemId: string) {
  let b = getCortizoSystemBundle(systemId)!;
  b = updateBundleCatalogMeta(b, {
    catalogName: 'Katalog Cortizo Test',
    catalogRevision: 'REV-2026-01',
    page: 14,
  });

  const sections = [
    'profiles',
    'gaskets',
    'brushes',
    'hardware',
    'cornerCleatsAndConnectors',
    'fasteners',
    'settingBlocks',
    'drainage',
    'mullionsAndTransoms',
  ] as const;

  for (const sec of sections) {
    for (const item of b[sec]) {
      b = updateBundleCodeItem(b, sec, item.key, {
        code: `TEST-${sec.toUpperCase()}-${item.key}`,
        page: 15,
      });
    }
  }

  for (const angle of b.cutAnglesAndDeductions) {
    b = updateBundleCutAngle(b, angle.jointKind, {
      angleStartDeg: 45,
      angleEndDeg: 45,
      deductionMm: 0,
      page: 18,
    });
  }

  for (const row of b.glazingTable) {
    b = updateBundleGlazingRow(b, row.id, {
      glassThicknessMinMm: 24,
      glassThicknessMaxMm: 36,
      glazingBeadCode: 'TEST-BEAD',
      outerGasketCode: 'TEST-OUTER',
      innerGasketCode: 'TEST-INNER',
      settingBlockCode: 'TEST-BLOCK',
      page: 20,
    });
  }

  b = updateBundleLimitField(b, 'maxSashWidthMm', { value: 1400, page: 22 });
  b = updateBundleLimitField(b, 'maxSashHeightMm', { value: 2400, page: 22 });
  b = updateBundleLimitField(b, 'maxSashWeightKg', { value: 150, page: 22 });
  b = updateBundleLimitField(b, 'maxGlassAreaM2', { value: 3.2, page: 22 });
  b = updateBundleBarLengths(b, { value: [6500], page: 4 });
  return b;
}

describe('verifiedCatalogStore — striktní ověřování systémů Cortizo a norem', () => {
  it('odmítá automatické, systémové a AI ověřovatele', () => {
    expect(isValidHumanReviewer('auto')).toBe(false);
    expect(isValidHumanReviewer('AI')).toBe(false);
    expect(isValidHumanReviewer('system')).toBe(false);
    expect(isValidHumanReviewer('bot')).toBe(false);
    expect(isValidHumanReviewer('a')).toBe(false);
    expect(isValidHumanReviewer('Ing. Jan Novák')).toBe(true);
  });

  it('nedovolí ověřit systém pro výrobu, pokud chybí jakýkoli údaj', () => {
    const base = getCortizoSystemBundle('cor70')!;
    const partial = updateBundleCatalogMeta(base, {
      catalogName: 'Katalog COR 70',
      catalogRevision: '2026-A',
      page: 5,
    });
    const signOff = signOffBundleForProduction(partial, 'Ing. Jan Novák', '2026-12-23');
    expect(signOff.ok).toBe(false);
    expect(signOff.bundle.verificationStatus).toBe('neovereno');
    expect(signOff.readiness.readyForProduction).toBe(false);
    expect(signOff.readiness.blockedOutputs).toEqual([
      'cutting_plan',
      'glass_order',
      'bom',
      'gcode',
    ]);
  });

  it('povolí ruční ověření systému až po doplnění všech polí + původu + lidského podpisu', () => {
    const filled = buildCompletelyFilledBundle('cor70');
    const stamped = stampHeaderProvenanceOnFilledRows(filled, 'Ing. Jan Novák', '2026-12-23');
    const signOff = signOffBundleForProduction(stamped, 'Ing. Jan Novák', '2026-12-23');

    expect(signOff.ok).toBe(true);
    expect(signOff.bundle.verificationStatus).toBe('overeno');
    expect(signOff.readiness.readyForProduction).toBe(true);
    expect(signOff.readiness.blockedOutputs).toEqual([]);

    // Jakákoli dodatečná úprava vrátí systém zpět do stavu neověřeno
    const editedAgain = updateBundleLimitField(signOff.bundle, 'maxSashWeightKg', { value: 140 });
    expect(editedAgain.verificationStatus).toBe('neovereno');
    expect(evaluateSystemBundleReadiness(editedAgain).readyForProduction).toBe(false);
  });

  it('nikdy nepovolí schválení ani statické posouzení pro střešní prvky', () => {
    const filled = buildCompletelyFilledBundle('cor70');
    const fakeRoof = {
      ...filled,
      category: 'roof_elements' as const,
      structuralAssessmentSupported: true,
    };
    const signOff = signOffBundleForProduction(fakeRoof, 'Ing. Jan Novák', '2026-12-23');
    expect(signOff.ok).toBe(false);
    expect(signOff.bundle.verificationStatus).toBe('neovereno');
    expect(signOff.bundle.structuralAssessmentSupported).toBe(false);
  });

  it('aplikuje platné záznamy z Cloud SQL a odmítne poškozený JSON', () => {
    const filled = stampHeaderProvenanceOnFilledRows(
      buildCompletelyFilledBundle('cor60'),
      'Ing. Petr Dvořák',
      '2026-12-23',
    );
    const verified = signOffBundleForProduction(filled, 'Ing. Petr Dvořák', '2026-12-23').bundle;

    const parsed = applyCatalogRecordOverrides([
      {
        id: 1,
        recordType: 'cortizo_bundle',
        recordKey: 'cor60',
        edition: 'REV-2026-01',
        verifiedBy: 'Ing. Petr Dvořák',
        verifiedAt: '2026-12-23',
        payloadJson: JSON.stringify(verified),
        updatedAt: '2026-12-23T12:00:00Z',
      },
      {
        id: 2,
        recordType: 'cortizo_bundle',
        recordKey: 'cor70',
        edition: 'bad',
        verifiedBy: '',
        verifiedAt: '',
        payloadJson: '{invalid-json',
        updatedAt: '2026-12-23T12:00:00Z',
      },
    ]);

    expect(parsed.rejectedCount).toBe(1);
    expect(parsed.bundleOverrides.cor60?.verificationStatus).toBe('overeno');
    expect(parsed.bundleOverrides.cor70).toBeUndefined();
  });

  it('umožní ověření pravidel Montáž a normy a odemkne vyhodnocení z „nelze posoudit“', () => {
    let pack = updateMountingPackMeta(DEFAULT_MOUNTING_NORMS_PACK, {
      edition: 'ČSN 74 6077 (2024)',
      effectiveFrom: '2024-07-01',
    });

    pack = updateMountingRule(pack, 'anchoring.max_spacing', {
      value: 700,
      unit: 'mm',
      operator: '<=',
      source: 'ČSN 74 6077',
      edition: '2024',
      effectiveFrom: '2024-07-01',
    });

    const badSign = signOffMountingRule(pack, 'anchoring.max_spacing', 'ai');
    expect(badSign.ok).toBe(false);

    const goodSign = signOffMountingRule(
      pack,
      'anchoring.max_spacing',
      'Ing. Jan Novák',
      '2026-12-23',
    );
    expect(goodSign.ok).toBe(true);

    const evalResult = buildOrderMountingNormsSnapshot(
      {
        'anchoring.max_spacing': 650,
      },
      goodSign.pack,
    );

    const anchoringRule = evalResult.ruleResults.find((r) => r.ruleId === 'anchoring.max_spacing');
    expect(anchoringRule?.outcome).toBe('vyhovuje');
    // Neověřená pravidla musí zůstat „nelze posoudit“
    expect(evalResult.overallOutcome).toBe('nelze_posoudit');
  });

  it('umožní ověření normy připojovací spáry a provede fyzikální posouzení dilatace', () => {
    let pack = updateConnectionJointPreset(DEFAULT_CONNECTION_JOINT_NORM_PACK, 'csn_74_6077', {
      source: 'ČSN 74 6077',
      edition: '2024-07',
      effectiveFrom: '2024-07-01',
      alphaPerK: 23.4e-6,
      tInstallC: 15,
      tMinC: -20,
      tMaxC: 65,
      minJointWidthMm: 10,
      maxJointWidthMm: 30,
      maxSealantMovementPct: 25,
    });

    const signed = signOffConnectionJointPreset(
      pack,
      'csn_74_6077',
      'Ing. Pavel Král',
      '2026-12-23',
    );
    expect(signed.ok).toBe(true);

    const preset = signed.pack.presets.find((p) => p.id === 'csn_74_6077')!;
    const assessment = evaluateConnectionJointAndDilation({
      systemId: 'cor70',
      profileLengthMm: 3000,
      nominalJointWidthMm: 20,
      eticsThicknessMm: 160,
      fixityMode: 'both_ends_free',
      preset,
    });

    expect(assessment.verificationStatus).toBe('verified');
    expect(assessment.outcome).toBe('vyhovuje');
    expect(assessment.deltaTTotalK).toBe(85);
    expect(assessment.totalMovementRangeMm).toBeCloseTo(23.4e-6 * 3000 * 85, 2);
  });
});

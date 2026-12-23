import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_WINTER_GARDEN_PARAMS } from '../../app/ui/CadShell';
import { CortizoCadKernelEngine } from '../../app/cortizoCadKernelEngine';
import {
  exportCncToIsoGCodeGuarded,
  exportCompleteOrderPackage,
  exportElevationToDxfGuarded,
  exportElevationToSvgGuarded,
  exportFusion360PythonScript,
} from '../../app/cortizoCadExport';
import { createDefaultQuoteSettings } from '../../app/cortizoOrderManager';
import {
  buildVerifiedManufacturingRelease,
  computeVerifiedGlassOrder,
  exportVerifiedCalculatorBomCsv,
  generateVerifiedCalculatorPython,
  generateVerifiedFusion360CortizoScript,
  optimizeVerifiedBarNesting,
  resolveBundleIdForSystemCode,
} from '../../app/cortizoProductionGuard';
import { getCortizoSystemBundle } from '../cortizo/systemBundleCatalog';
import {
  signOffBundleForProduction,
  stampHeaderProvenanceOnFilledRows,
  updateBundleBarLengths,
  updateBundleCatalogMeta,
  updateBundleCodeItem,
  updateBundleCutAngle,
  updateBundleGlazingRow,
  updateBundleLimitField,
} from '../../app/stores/verifiedCatalogStore';
import { buildCortizoAutoBom } from '../../extensions/manufacturing/cortizoAutoBomEngine';
import { solveCortizoTrigonometry } from '../../extensions/manufacturing/cortizoTrigonometricCore';
import {
  ALL_PRODUCTION_OUTPUTS,
  ProductionOutputBlockedError,
  assertProductionOutputAllowed,
  checkProductionOutputAccess,
} from './productionGate';

function createManuallyVerifiedBundle(systemId: string) {
  let b = getCortizoSystemBundle(systemId)!;
  b = updateBundleCatalogMeta(b, {
    catalogName: 'Katalog Cortizo Oficiální',
    catalogRevision: 'REV-2026',
    page: 12,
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
        code: `VER-${sec.toUpperCase()}-${item.key}`,
        page: 14,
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
      glazingBeadCode: 'VER-BEAD',
      outerGasketCode: 'VER-OUTER',
      innerGasketCode: 'VER-INNER',
      settingBlockCode: 'VER-BLOCK',
      page: 20,
    });
  }
  b = updateBundleLimitField(b, 'maxSashWidthMm', { value: 1400, page: 22 });
  b = updateBundleLimitField(b, 'maxSashHeightMm', { value: 2400, page: 22 });
  b = updateBundleLimitField(b, 'maxSashWeightKg', { value: 150, page: 22 });
  b = updateBundleLimitField(b, 'maxGlassAreaM2', { value: 3.2, page: 22 });
  b = updateBundleBarLengths(b, { value: [6500], page: 4 });

  const stamped = stampHeaderProvenanceOnFilledRows(b, 'Ing. Pavel Novotný', '2026-12-23');
  const signOff = signOffBundleForProduction(stamped, 'Ing. Pavel Novotný', '2026-12-23');
  expect(signOff.ok).toBe(true);
  return signOff.bundle;
}

describe('Krok 1: bez bankovního účtu/QR a jednotná blokace všech 7 výrobních výstupů', () => {
  it('neobsahuje výchozí bankovní účet 123456789/0100, IBAN, SPAYD ani QR platbu', () => {
    const defaults = createDefaultQuoteSettings() as unknown as Record<string, unknown>;
    expect(defaults).not.toHaveProperty('bankAccount');
    expect(JSON.stringify(defaults)).not.toContain('123456789/0100');

    const rootDir = process.cwd();
    const nzuFile = fs.readFileSync(path.join(rootDir, 'src/app/cortizoNzuAndSpayd.ts'), 'utf8');
    expect(nzuFile).not.toContain('buildSpaydString');
    expect(nzuFile).not.toContain('convertCzechAccountToIban');
    expect(nzuFile).not.toContain('123456789');
    expect(fs.existsSync(path.join(rootDir, 'src/app/ui/SpaydQrCode.tsx'))).toBe(false);
  });

  it('společná funkce blokuje všech 7 výrobních výstupů pro neověřené systémy, chybějící varianty i střešní prvky', async () => {
    expect(ALL_PRODUCTION_OUTPUTS).toEqual([
      'cutting_plan',
      'bom',
      'glass_order',
      'gcode',
      'manufacturing_release',
      'calculator',
      'fusion360_export',
    ]);

    const unverifiedCor70 = getCortizoSystemBundle('cor70');
    expect(unverifiedCor70).not.toBeNull();

    for (const outputKind of ALL_PRODUCTION_OUTPUTS) {
      const decision = checkProductionOutputAccess({
        outputKind,
        bundle: unverifiedCor70,
        systemCodeHint: 'COR-70',
      });
      expect(decision.allowed).toBe(false);
      expect(decision.verificationStatus).toBe('neovereno');
      expect(decision.blockedOutputs).toEqual([...ALL_PRODUCTION_OUTPUTS]);
      expect(decision.missingItems.length).toBeGreaterThan(0);
      expect(() =>
        assertProductionOutputAllowed({
          outputKind,
          bundle: unverifiedCor70,
          systemCodeHint: 'COR-70',
        }),
      ).toThrow(ProductionOutputBlockedError);

      // Chybějící/neexistující systém (např. Millennium Plus nesmí projít místo Millennium 2000)
      const missingDecision = checkProductionOutputAccess({
        outputKind,
        bundle: null,
        systemCodeHint: 'MILLENNIUM-PLUS-70',
      });
      expect(missingDecision.allowed).toBe(false);
      expect(missingDecision.missingItems).toContain('systemBundle');
    }

    // Všechny programové exportní funkce vyhodí ProductionOutputBlockedError pro neověřený systém
    const kernelSnap = new CortizoCadKernelEngine({
      profileQuery: 'COR 70',
      sirkaMm: 1200,
      delkaMm: 1500,
    }).getSnapshot();
    const trig = solveCortizoTrigonometry({
      systemId: 'COR-70-IND',
      shapeKind: 'rectangle',
      openingKind: 'turn_tilt',
      widthMm: 1200,
      heightMm: 1500,
      leftHeightMm: 1500,
      glassThicknessMm: 44,
      glassUgWPerM2K: 0.6,
      wallThicknessMm: 2.2,
    });
    const bom = buildCortizoAutoBom(trig, { stockBarLengthMm: 6000, sawKerfMm: 4.2 });

    expect(() => optimizeVerifiedBarNesting('cor70', [])).toThrow(ProductionOutputBlockedError);
    expect(() => computeVerifiedGlassOrder(DEFAULT_WINTER_GARDEN_PARAMS)).toThrow(
      ProductionOutputBlockedError,
    );
    expect(() => buildVerifiedManufacturingRelease(DEFAULT_WINTER_GARDEN_PARAMS)).toThrow(
      ProductionOutputBlockedError,
    );
    expect(() => exportVerifiedCalculatorBomCsv('COR-70-IND', trig, bom)).toThrow(
      ProductionOutputBlockedError,
    );
    expect(() => generateVerifiedCalculatorPython('COR-70-IND', trig, bom)).toThrow(
      ProductionOutputBlockedError,
    );
    expect(() => generateVerifiedFusion360CortizoScript(DEFAULT_WINTER_GARDEN_PARAMS)).toThrow(
      ProductionOutputBlockedError,
    );
    expect(() => exportElevationToDxfGuarded(kernelSnap)).toThrow(ProductionOutputBlockedError);
    expect(() => exportElevationToSvgGuarded(kernelSnap)).toThrow(ProductionOutputBlockedError);
    expect(() => exportCncToIsoGCodeGuarded(kernelSnap)).toThrow(ProductionOutputBlockedError);

    await expect(exportFusion360PythonScript(DEFAULT_WINTER_GARDEN_PARAMS)).rejects.toThrow(
      ProductionOutputBlockedError,
    );
    const dummyGroup = { updateMatrixWorld: () => undefined, traverse: () => undefined };
    await expect(
      exportCompleteOrderPackage(
        'Test',
        DEFAULT_WINTER_GARDEN_PARAMS,
        dummyGroup as unknown as Parameters<typeof exportCompleteOrderPackage>[2],
      ),
    ).rejects.toThrow(ProductionOutputBlockedError);
  });

  it('neslučuje COR 70 varianty, blokuje střešní prvky a po ručním ověření povolí všech 7 výstupů', async () => {
    expect(resolveBundleIdForSystemCode('COR-70')).toBe('cor70');
    expect(resolveBundleIdForSystemCode('COR-70-IND')).toBe('cor70_industrial');
    expect(resolveBundleIdForSystemCode('cor70_industrial_hidden_sash')).toBe(
      'cor70_industrial_hidden_sash',
    );
    expect(resolveBundleIdForSystemCode('COR-2000-FANLIGHT')).toBe('cor2000_fanlight');
    expect(resolveBundleIdForSystemCode('COR-60-FANLIGHT')).toBe('cor60_fanlight');
    expect(resolveBundleIdForSystemCode('COR-70-FANLIGHT')).toBe('cor70_fanlight');
    expect(resolveBundleIdForSystemCode('cor70_industrial_fanlight')).toBe(
      'cor70_industrial_fanlight',
    );
    expect(resolveBundleIdForSystemCode('MILLENNIUM-PLUS-70')).toBeNull();
    expect(resolveBundleIdForSystemCode('COR-2000-ROOF')).toBeNull();

    const verifiedCor70 = createManuallyVerifiedBundle('cor70');
    for (const outputKind of ALL_PRODUCTION_OUTPUTS) {
      const decision = checkProductionOutputAccess({
        outputKind,
        bundle: verifiedCor70,
      });
      expect(decision.allowed).toBe(true);
      expect(decision.verificationStatus).toBe('overeno');
    }

    const kernelSnap = new CortizoCadKernelEngine({
      profileQuery: 'COR 70',
      sirkaMm: 1200,
      delkaMm: 1500,
    }).getSnapshot();
    const gcode = exportCncToIsoGCodeGuarded(kernelSnap, verifiedCor70);
    expect(gcode).toContain('M30');
    const dxf = exportElevationToDxfGuarded(kernelSnap, verifiedCor70);
    expect(dxf).toContain('AC1009');
  });
});

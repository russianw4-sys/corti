import { useMemo } from 'react';
import {
  assertProductionOutputAllowed,
  checkProductionOutputAccess,
  guardProductionOutput,
  ProductionOutputBlockedError,
  type ProductionOutputAccessDecision,
  type ProductionOutputKind,
} from '../data/allowances/productionGate';
import { getCortizoSystemBundle } from '../data/cortizo/systemBundleCatalog';
import type { CortizoSystemBundle } from '../data/cortizo/systemBundleSchema';
import { useVerifiedCatalogStore } from './stores/verifiedCatalogStore';
import type { WinterGardenParams } from '../render/FusionSceneManager';
import {
  buildManufacturingReleasePackage,
  type DagCuttingOpNode,
  type ManufacturingReleasePackageData,
} from './cortizoDagProductionBridge';
import {
  computeGlazierGlassOrder,
  optimize6500MmBarNesting,
  type BarNesting6500Result,
  type GlazierGlassOrder,
} from './cortizoBarNestingEngine';
import { generateFusion360CortizoPythonScript } from './fusion360CortizoPythonGenerator';
import {
  exportCortizoBomToCsv,
  generateFusion360CortizoScript,
  type CortizoBomReport,
} from '../extensions/manufacturing/cortizoAutoBomEngine';
import type { CortizoTrigonometricResult } from '../extensions/manufacturing/cortizoTrigonometricCore';

export { ProductionOutputBlockedError };

/**
 * Namapuje kód nebo ID systému z CAD/kalkulátoru na klíč balíku v `CORTIZO_SYSTEM_BUNDLES`.
 * Neexistující, neověřené či sloučené varianty (např. COR-70-HO, COR-80-IND, ROOF) vrací `null` -> striktně blokováno.
 * COR 70 (`cor70`) a COR 70 Industrial (`cor70_industrial`) se záměrně neslučují ani nepřejmenovávají.
 */
export function resolveBundleIdForSystemCode(rawCode?: string | null): string | null {
  if (!rawCode) return null;
  const normalized = rawCode.trim();
  if (!normalized) return null;

  if (getCortizoSystemBundle(normalized)) {
    return normalized;
  }

  const upper = normalized.toUpperCase();
  if (upper.includes('ROOF') || upper.includes('STRECH')) return null;
  if (upper.includes('HO') || upper.includes('COR-80') || upper.includes('COR 80')) return null;
  if (upper.includes('MILLENNIUM') && upper.includes('PLUS')) return null;
  if (upper.includes('MILLENNIUM') && upper.includes('2000')) return 'puerta_millennium_2000';
  if (upper.includes('2000') && (upper.includes('PERIMETRAL') || upper.includes('CORREDERA') || upper.includes('2200'))) {
    return 'cor2000_corredera_perimetral';
  }
  if (upper.includes('VISION') || upper.includes('COR VISION') || upper.includes('COR-VISION')) return 'cor_vision';
  if (upper.includes('4200')) return 'cor4200';
  if (upper.includes('70') && upper.includes('IND') && upper.includes('SKRYT')) {
    return 'cor70_industrial_hidden_sash';
  }
  if (upper.includes('70') && upper.includes('FANLIGHT')) return 'cor70_fanlight';
  if (upper.includes('70') && upper.includes('IND')) return 'cor70_industrial';
  if (upper === 'COR-70' || upper === 'COR 70' || upper === 'COR70') return 'cor70';
  if (upper.includes('60') && upper.includes('FANLIGHT')) return 'cor60_fanlight';
  if (upper.includes('60')) return 'cor60';
  if (upper.includes('2000') && upper.includes('FANLIGHT')) return 'cor2000_fanlight';
  if (upper === 'COR-2000' || upper === 'COR 2000' || upper === 'COR2000') return 'cor2000';

  return null;
}

export function getLiveCortizoBundle(systemCodeOrId?: string | null): CortizoSystemBundle | null {
  const bundleId = resolveBundleIdForSystemCode(systemCodeOrId);
  if (!bundleId) return null;
  return useVerifiedCatalogStore.getState().getBundle(bundleId);
}

export function evaluateAppProductionOutput(
  outputKind: ProductionOutputKind,
  systemCodeOrId?: string | null,
  bundleOverride?: CortizoSystemBundle | null,
): ProductionOutputAccessDecision {
  const bundle =
    bundleOverride !== undefined ? bundleOverride : getLiveCortizoBundle(systemCodeOrId);
  return checkProductionOutputAccess({
    outputKind,
    bundle,
    systemCodeHint: systemCodeOrId ?? null,
  });
}

export function requireAppProductionOutput(
  outputKind: ProductionOutputKind,
  systemCodeOrId?: string | null,
  bundleOverride?: CortizoSystemBundle | null,
): ProductionOutputAccessDecision {
  const bundle =
    bundleOverride !== undefined ? bundleOverride : getLiveCortizoBundle(systemCodeOrId);
  return assertProductionOutputAllowed({
    outputKind,
    bundle,
    systemCodeHint: systemCodeOrId ?? null,
  });
}

export function runGuardedProductionOutput<T>(
  outputKind: ProductionOutputKind,
  systemCodeOrId: string | null | undefined,
  execute: () => T,
  bundleOverride?: CortizoSystemBundle | null,
): T {
  const bundle =
    bundleOverride !== undefined ? bundleOverride : getLiveCortizoBundle(systemCodeOrId);
  return guardProductionOutput(
    {
      outputKind,
      bundle,
      systemCodeHint: systemCodeOrId ?? null,
    },
    execute,
  );
}

export function optimizeVerifiedBarNesting(
  systemCodeOrId: string | null | undefined,
  pieces: readonly Pick<DagCuttingOpNode, 'targetProfileId' | 'targetPartName' | 'netLengthMm'>[],
  kerfMm = 4.0,
  minReusableRemnantMm = 100,
  bundleOverride?: CortizoSystemBundle | null,
): BarNesting6500Result {
  return runGuardedProductionOutput(
    'cutting_plan',
    systemCodeOrId,
    () => optimize6500MmBarNesting(pieces, kerfMm, minReusableRemnantMm),
    bundleOverride,
  );
}

export function computeVerifiedGlassOrder(
  params: WinterGardenParams,
  bundleOverride?: CortizoSystemBundle | null,
): GlazierGlassOrder {
  return runGuardedProductionOutput(
    'glass_order',
    params.selectedCortizoSystemId ?? 'cor70',
    () => computeGlazierGlassOrder(params),
    bundleOverride,
  );
}

export function buildVerifiedManufacturingRelease(
  params: WinterGardenParams,
  sawMachine: 'pressta-eisele' | 'graule-zs' = 'pressta-eisele',
  bundleOverride?: CortizoSystemBundle | null,
): ManufacturingReleasePackageData {
  return runGuardedProductionOutput(
    'manufacturing_release',
    params.selectedCortizoSystemId ?? 'cor70',
    () => buildManufacturingReleasePackage(params, sawMachine),
    bundleOverride,
  );
}

export function exportVerifiedCalculatorBomCsv(
  systemCodeOrId: string,
  trigResult: CortizoTrigonometricResult,
  bomReport: CortizoBomReport,
  bundleOverride?: CortizoSystemBundle | null,
): string {
  return runGuardedProductionOutput(
    'bom',
    systemCodeOrId,
    () => exportCortizoBomToCsv(trigResult, bomReport),
    bundleOverride,
  );
}

export function generateVerifiedCalculatorPython(
  systemCodeOrId: string,
  trigResult: CortizoTrigonometricResult,
  bomReport: CortizoBomReport,
  bundleOverride?: CortizoSystemBundle | null,
): string {
  return runGuardedProductionOutput(
    'fusion360_export',
    systemCodeOrId,
    () => generateFusion360CortizoScript(trigResult, bomReport),
    bundleOverride,
  );
}

export function generateVerifiedFusion360CortizoScript(
  params: WinterGardenParams,
  bundleOverride?: CortizoSystemBundle | null,
): string {
  return runGuardedProductionOutput(
    'fusion360_export',
    params.selectedCortizoSystemId ?? 'cor70',
    () => generateFusion360CortizoPythonScript(params),
    bundleOverride,
  );
}

export function useProductionOutputGuard(
  outputKind: ProductionOutputKind,
  systemCodeOrId?: string | null,
): ProductionOutputAccessDecision {
  const bundleOverrides = useVerifiedCatalogStore((s) => s.bundleOverrides);
  return useMemo(() => {
    const bundleId = resolveBundleIdForSystemCode(systemCodeOrId);
    const bundle = bundleId
      ? bundleOverrides[bundleId] ?? getCortizoSystemBundle(bundleId)
      : null;
    return checkProductionOutputAccess({
      outputKind,
      bundle,
      systemCodeHint: systemCodeOrId ?? null,
    });
  }, [bundleOverrides, outputKind, systemCodeOrId]);
}


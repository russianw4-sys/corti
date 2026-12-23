import {
  BLOCKED_OUTPUT_LABELS_CS,
  BLOCKED_PRODUCTION_OUTPUTS,
  evaluateSystemBundleReadiness,
  type BlockedProductionOutput,
  type CortizoSystemBundle,
  type MissingFieldDescriptor,
} from '../cortizo/systemBundleSchema';
import type { SlotCatalog } from './catalogValidator';
import { checkAllowanceCompleteness } from './completeness';
import type { SystemAllowanceSet } from './generatedSchemas';
import {
  resolveAllowance,
  type AllowanceResolutionContext,
} from './resolver';

/**
 * Sjednocený výrobní gate nad `src/data/allowances/resolver.ts` a datovým balíkem systému.
 * - Žádné výchozí hodnoty ani natvrdo zadané poměry (např. 82 % šířky rámu, 6500 mm, 4 mm).
 * - Chybí-li jakýkoli potřebný údaj nebo není-li systém ručně ověřen („overeno“),
 *   zablokuje nářezový plán, objednávku skel, seznam materiálu (BOM) i G-kód.
 */

export interface ProductionGateResult {
  readonly allowed: boolean;
  readonly systemId: string;
  readonly verificationStatus: 'neovereno' | 'overeno';
  readonly structuralAssessmentSupported: false;
  readonly blockedOutputs: readonly BlockedProductionOutput[];
  readonly missingAllowances: readonly string[];
  readonly missingBundleFields: readonly MissingFieldDescriptor[];
  readonly blockersCs: readonly string[];
  readonly summaryCs: string;
}

export interface EvaluateProductionGateInput {
  readonly bundle: CortizoSystemBundle;
  readonly allowanceSet: SystemAllowanceSet | null;
  readonly slotCatalog: SlotCatalog;
  readonly familyId?: string | null;
}

export function evaluateProductionGate(
  input: EvaluateProductionGateInput,
): ProductionGateResult {
  const { bundle, allowanceSet, slotCatalog } = input;
  const familyId = input.familyId ?? bundle.familyId ?? undefined;
  const bundleReadiness = evaluateSystemBundleReadiness(bundle);
  const missingAllowances = new Set<string>();
  const blockersCs: string[] = [];

  if (bundle.category === 'roof_elements') {
    blockersCs.push(
      'Střešní prvky: kategorie je prázdná a aplikace statiku střešních prvků neposuzuje ani neschvaluje.',
    );
  }

  if (bundle.verificationStatus !== 'overeno') {
    blockersCs.push(
      `Systém „${bundle.name}“ má stav „neověřeno“ — výrobní výstupy jsou blokovány do ručního schválení.`,
    );
  }

  if (!allowanceSet) {
    missingAllowances.add('allowances.yaml');
    blockersCs.push(`Chybí matice vůlí systems/${bundle.id}/allowances.yaml.`);
  } else {
    const exact = checkAllowanceCompleteness(
      bundle.id,
      'exact_cuts',
      slotCatalog,
      allowanceSet,
      familyId,
    );
    const glass = checkAllowanceCompleteness(
      bundle.id,
      'glass_order',
      slotCatalog,
      allowanceSet,
      familyId,
    );
    const saw = checkAllowanceCompleteness(
      bundle.id,
      'export_saw',
      slotCatalog,
      allowanceSet,
      familyId,
    );

    for (const slotId of [
      ...exact.missingSlots,
      ...exact.needsReviewSlots,
      ...exact.missingRoundingRules,
      ...glass.missingSlots,
      ...glass.needsReviewSlots,
      ...glass.missingRoundingRules,
      ...saw.missingSlots,
      ...saw.needsReviewSlots,
      ...saw.missingRoundingRules,
    ]) {
      missingAllowances.add(slotId);
    }

    if (allowanceSet.isFixture) {
      blockersCs.push('Testovací fixture matice vůlí nesmí odemknout produkční výstupy.');
    }
    if (!exact.ready || !glass.ready || !saw.ready) {
      blockersCs.push(
        `Chybějící / neověřené údaje v allowances.yaml: ${Array.from(missingAllowances).join(', ')}`,
      );
    }
  }

  for (const field of bundleReadiness.missingFields) {
    blockersCs.push(`${field.labelCs} (${field.path})`);
  }

  const allowed =
    bundle.category !== 'roof_elements' &&
    bundle.verificationStatus === 'overeno' &&
    bundleReadiness.readyForProduction &&
    allowanceSet !== null &&
    !allowanceSet.isFixture &&
    missingAllowances.size === 0;

  const blockedOutputs: readonly BlockedProductionOutput[] = allowed
    ? []
    : [...BLOCKED_PRODUCTION_OUTPUTS];

  return {
    allowed,
    systemId: bundle.id,
    verificationStatus: bundle.verificationStatus,
    structuralAssessmentSupported: false,
    blockedOutputs,
    missingAllowances: Array.from(missingAllowances).sort(),
    missingBundleFields: bundleReadiness.missingFields,
    blockersCs,
    summaryCs: allowed
      ? `Výrobní gate OTEVŘEN pro systém ${bundle.name} (stav: ověřeno).`
      : `Výroba BLOKOVÁNA pro „${bundle.name}“ (${bundle.verificationStatus}). Zablokované výstupy: ${blockedOutputs.map((o) => BLOCKED_OUTPUT_LABELS_CS[o]).join(', ')}. Počet blokujících položek: ${blockersCs.length}.`,
  };
}

export interface VerifiedCutsInput {
  readonly systemId: string;
  readonly frameOuterWidthMm: number;
  readonly frameOuterHeightMm: number;
  readonly frameSightWidthMm: number | null;
  readonly sashSightWidthMm: number | null;
  readonly allowanceSet: SystemAllowanceSet;
  readonly slotCatalog: SlotCatalog;
  readonly context?: AllowanceResolutionContext;
}

export interface VerifiedCutsSuccess {
  readonly ok: true;
  readonly systemId: string;
  readonly sashOuterWidthMm: number;
  readonly sashOuterHeightMm: number;
  readonly glassWidthMm: number;
  readonly glassHeightMm: number;
  readonly stockLengthMm: number;
  readonly sawKerfMm: number;
}

export interface VerifiedCutsBlocked {
  readonly ok: false;
  readonly systemId: string;
  readonly blockedOutputs: readonly BlockedProductionOutput[];
  readonly missing: readonly string[];
  readonly messageCs: string;
}

/**
 * Společné výpočtové jádro bez jakýchkoliv natvrdo zadaných poměrů (žádných 82 %, 6500 mm, 4 mm).
 * Každý odpočet, délka tyče i prořez musí projít přes `resolveAllowance`.
 */
export function computeVerifiedCuts(
  input: VerifiedCutsInput,
): VerifiedCutsSuccess | VerifiedCutsBlocked {
  const ctx = input.context ?? {};
  const missing: string[] = [];

  if (input.frameSightWidthMm === null || input.frameSightWidthMm <= 0) {
    missing.push('profile.frame.sightWidthMm');
  }
  if (input.sashSightWidthMm === null || input.sashSightWidthMm <= 0) {
    missing.push('profile.sash.sightWidthMm');
  }

  const rSashClear = resolveAllowance('sash.clearance', 'all', ctx, input.slotCatalog, input.allowanceSet);
  const rSashOverlap = resolveAllowance('sash.overlap', 'all', ctx, input.slotCatalog, input.allowanceSet);
  const rGlassEdge = resolveAllowance('glazing.edge_clearance', 'all', ctx, input.slotCatalog, input.allowanceSet);
  const rGlassBite = resolveAllowance('glass.bite', 'all', ctx, input.slotCatalog, input.allowanceSet);
  const rStockLen = resolveAllowance('stock.length', 'all', ctx, input.slotCatalog, input.allowanceSet);
  const rSawKerf = resolveAllowance('saw.kerf', 'all', ctx, input.slotCatalog, input.allowanceSet);

  const checks: ReadonlyArray<readonly [string, { ok: boolean }]> = [
    ['sash.clearance', rSashClear],
    ['sash.overlap', rSashOverlap],
    ['glazing.edge_clearance', rGlassEdge],
    ['glass.bite', rGlassBite],
    ['stock.length', rStockLen],
    ['saw.kerf', rSawKerf],
  ];
  for (const [id, res] of checks) {
    if (!res.ok) missing.push(id);
  }

  if (
    missing.length > 0 ||
    !rSashClear.ok ||
    !rSashOverlap.ok ||
    !rGlassEdge.ok ||
    !rGlassBite.ok ||
    !rStockLen.ok ||
    !rSawKerf.ok ||
    input.frameSightWidthMm === null ||
    input.sashSightWidthMm === null
  ) {
    return {
      ok: false,
      systemId: input.systemId,
      blockedOutputs: [...BLOCKED_PRODUCTION_OUTPUTS],
      missing,
      messageCs: `Výpočet pro systém „${input.systemId}“ byl zablokován — chybí údaje: ${missing.join(', ')}.`,
    };
  }

  const sashDeductPerSide = input.frameSightWidthMm - rSashOverlap.value + rSashClear.value;
  const sashOuterWidthMm = input.frameOuterWidthMm - 2 * sashDeductPerSide;
  const sashOuterHeightMm = input.frameOuterHeightMm - 2 * sashDeductPerSide;

  const glassDeductPerSide = input.sashSightWidthMm - rGlassBite.value + rGlassEdge.value;
  const glassWidthMm = sashOuterWidthMm - 2 * glassDeductPerSide;
  const glassHeightMm = sashOuterHeightMm - 2 * glassDeductPerSide;

  return {
    ok: true,
    systemId: input.systemId,
    sashOuterWidthMm,
    sashOuterHeightMm,
    glassWidthMm,
    glassHeightMm,
    stockLengthMm: rStockLen.value,
    sawKerfMm: rSawKerf.value,
  };
}

export const ALL_PRODUCTION_OUTPUTS = [
  'cutting_plan',
  'bom',
  'glass_order',
  'gcode',
  'manufacturing_release',
  'calculator',
  'fusion360_export',
] as const;

export type ProductionOutputKind = (typeof ALL_PRODUCTION_OUTPUTS)[number];

export const PRODUCTION_OUTPUT_LABELS_CS: Readonly<Record<ProductionOutputKind, string>> = {
  cutting_plan: 'Nářezový plán',
  bom: 'Seznam materiálu (BOM)',
  glass_order: 'Objednávka skel',
  gcode: 'G-kód / CNC',
  manufacturing_release: 'Uvolnění do výroby (MRP)',
  calculator: 'Inženýrský kalkulátor',
  fusion360_export: 'Export pro Fusion 360',
};

export interface ProductionOutputAccessInput {
  readonly outputKind: ProductionOutputKind;
  readonly bundle: CortizoSystemBundle | null | undefined;
  readonly allowanceSet?: SystemAllowanceSet | null;
  readonly slotCatalog?: SlotCatalog;
  readonly systemCodeHint?: string | null;
}

export interface ProductionOutputAccessDecision {
  readonly allowed: boolean;
  readonly outputKind: ProductionOutputKind;
  readonly outputLabelCs: string;
  readonly systemId: string;
  readonly systemNameCs: string;
  readonly verificationStatus: 'neovereno' | 'overeno';
  readonly blockedOutputs: readonly ProductionOutputKind[];
  readonly missingItems: readonly string[];
  readonly reasonsCs: readonly string[];
  readonly messageCs: string;
}

export class ProductionOutputBlockedError extends Error {
  readonly decision: ProductionOutputAccessDecision;

  constructor(decision: ProductionOutputAccessDecision) {
    super(decision.messageCs);
    this.name = 'ProductionOutputBlockedError';
    this.decision = decision;
  }
}

export function checkProductionOutputAccess(
  input: ProductionOutputAccessInput,
): ProductionOutputAccessDecision {
  const outputLabelCs = PRODUCTION_OUTPUT_LABELS_CS[input.outputKind];
  const bundle = input.bundle;

  if (!bundle) {
    const sys = input.systemCodeHint?.trim() || 'neznamy-system';
    const reasonsCs = [
      `Systém „${sys}“ nemá přiřazený datový balík Cortizo nebo není v ověřeném katalogu.`,
    ];
    return {
      allowed: false,
      outputKind: input.outputKind,
      outputLabelCs,
      systemId: sys,
      systemNameCs: sys,
      verificationStatus: 'neovereno',
      blockedOutputs: [...ALL_PRODUCTION_OUTPUTS],
      missingItems: ['systemBundle'],
      reasonsCs,
      messageCs: `${outputLabelCs} je ZABLOKOVÁN: ${reasonsCs[0]}`,
    };
  }

  if (input.allowanceSet !== undefined && input.slotCatalog !== undefined) {
    const gate = evaluateProductionGate({
      bundle,
      allowanceSet: input.allowanceSet,
      slotCatalog: input.slotCatalog,
    });
    const missingItems = Array.from(
      new Set([
        ...gate.missingAllowances,
        ...gate.missingBundleFields.map((f) => `${f.path}: ${f.labelCs}`),
      ]),
    );
    return {
      allowed: gate.allowed,
      outputKind: input.outputKind,
      outputLabelCs,
      systemId: gate.systemId,
      systemNameCs: bundle.name,
      verificationStatus: gate.verificationStatus,
      blockedOutputs: gate.allowed ? [] : [...ALL_PRODUCTION_OUTPUTS],
      missingItems,
      reasonsCs: gate.blockersCs,
      messageCs: gate.allowed
        ? `${outputLabelCs}: povoleno pro systém ${bundle.name} (stav: ověřeno).`
        : `${outputLabelCs} je ZABLOKOVÁN pro systém „${bundle.name}“ (${gate.verificationStatus}): ${gate.blockersCs.slice(0, 3).join(' | ')}`,
    };
  }

  const readiness = evaluateSystemBundleReadiness(bundle);
  const reasonsCs: string[] = [];
  if (bundle.category === 'roof_elements') {
    reasonsCs.push(
      'Střešní prvky: kategorie je prázdná a aplikace statiku střešních prvků neposuzuje ani neschvaluje.',
    );
  }
  if (bundle.verificationStatus !== 'overeno') {
    reasonsCs.push(
      `Systém „${bundle.name}“ má stav „neověřeno“ — bez ručního ověření jsou všechny výrobní výstupy blokovány.`,
    );
  }
  for (const field of readiness.missingFields) {
    reasonsCs.push(`${field.labelCs} (${field.path})`);
  }

  const allowed =
    bundle.category !== 'roof_elements' &&
    bundle.verificationStatus === 'overeno' &&
    readiness.readyForProduction;

  const missingItems = readiness.missingFields.map((f) => `${f.path}: ${f.labelCs}`);

  return {
    allowed,
    outputKind: input.outputKind,
    outputLabelCs,
    systemId: bundle.id,
    systemNameCs: bundle.name,
    verificationStatus: bundle.verificationStatus,
    blockedOutputs: allowed ? [] : [...ALL_PRODUCTION_OUTPUTS],
    missingItems,
    reasonsCs,
    messageCs: allowed
      ? `${outputLabelCs}: povoleno pro systém ${bundle.name} (stav: ověřeno).`
      : `${outputLabelCs} je ZABLOKOVÁN pro systém „${bundle.name}“ (${bundle.verificationStatus}). Chybí / neověřeno ${missingItems.length} položek${reasonsCs.length > 0 ? `: ${reasonsCs.slice(0, 2).join(' | ')}` : '.'}`,
  };
}

export function assertProductionOutputAllowed(
  input: ProductionOutputAccessInput,
): ProductionOutputAccessDecision {
  const decision = checkProductionOutputAccess(input);
  if (!decision.allowed) {
    throw new ProductionOutputBlockedError(decision);
  }
  return decision;
}

export function guardProductionOutput<T>(
  input: ProductionOutputAccessInput,
  execute: () => T,
): T {
  assertProductionOutputAllowed(input);
  return execute();
}


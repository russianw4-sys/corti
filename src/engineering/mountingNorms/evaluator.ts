import {
  DEFAULT_MOUNTING_NORMS_PACK,
  MOUNTING_NORM_CATEGORIES,
  computePackChecksum,
  type MountingNormCategory,
  type MountingNormRule,
  type MountingNormsPack,
  type NormEvaluationOutcome,
  type NormRuleEvaluationResult,
  type OrderMountingNormsSnapshot,
} from './schema';

/**
 * Vyhodnocovač modulu „Montáž a normy“.
 * Striktní pravidlo:
 * - Chybí-li ověřená hodnota, zdroj, vydání, datum účinnosti nebo lidské ověření,
 *   výsledek je vždy „nelze posoudit“.
 * - Žádné hodnoty norem se nevymýšlejí ani nedoplňují výchozím odhadem.
 */

export type MountingNormMeasurements = Readonly<Record<string, number | string | null | undefined>>;

function labelFor(outcome: NormEvaluationOutcome): 'vyhovuje' | 'nevyhovuje' | 'nelze posoudit' {
  if (outcome === 'vyhovuje') return 'vyhovuje';
  if (outcome === 'nevyhovuje') return 'nevyhovuje';
  return 'nelze posoudit';
}

function isRuleVerified(rule: MountingNormRule): { ok: true } | { ok: false; reasonCs: string } {
  if (rule.value === null) {
    return { ok: false, reasonCs: 'nelze posoudit — hodnota normy není zadána.' };
  }
  if (!rule.source) {
    return { ok: false, reasonCs: 'nelze posoudit — chybí zdroj / označení normy.' };
  }
  if (!rule.edition) {
    return { ok: false, reasonCs: 'nelze posoudit — chybí vydání normy.' };
  }
  if (!rule.effectiveFrom) {
    return { ok: false, reasonCs: 'nelze posoudit — chybí datum účinnosti normy.' };
  }
  if (rule.verificationStatus !== 'verified' || !rule.verifiedBy || !rule.verifiedAt) {
    return { ok: false, reasonCs: 'nelze posoudit — pravidlo není ručně ověřeno.' };
  }
  return { ok: true };
}

export function evaluateMountingNormRule(
  rule: MountingNormRule,
  measuredValue: number | string | null | undefined,
): NormRuleEvaluationResult {
  const verified = isRuleVerified(rule);
  if (!verified.ok) {
    return {
      ruleId: rule.id,
      category: rule.category,
      titleCs: rule.titleCs,
      outcome: 'nelze_posoudit',
      outcomeLabelCs: 'nelze posoudit',
      measuredValue: measuredValue ?? null,
      requiredValue: rule.value,
      unit: rule.unit,
      source: rule.source,
      edition: rule.edition,
      effectiveFrom: rule.effectiveFrom,
      verificationStatus: rule.verificationStatus,
      verifiedBy: rule.verifiedBy,
      reasonCs: verified.reasonCs,
    };
  }

  if (measuredValue === null || measuredValue === undefined || measuredValue === '') {
    return {
      ruleId: rule.id,
      category: rule.category,
      titleCs: rule.titleCs,
      outcome: 'nelze_posoudit',
      outcomeLabelCs: 'nelze posoudit',
      measuredValue: null,
      requiredValue: rule.value,
      unit: rule.unit,
      source: rule.source,
      edition: rule.edition,
      effectiveFrom: rule.effectiveFrom,
      verificationStatus: rule.verificationStatus,
      verifiedBy: rule.verifiedBy,
      reasonCs: 'nelze posoudit — chybí naměřená / zadaná hodnota zakázky.',
    };
  }

  let passes = false;
  if (rule.operator === '<=') {
    passes = Number(measuredValue) <= Number(rule.value);
  } else if (rule.operator === '>=') {
    passes = Number(measuredValue) >= Number(rule.value);
  } else if (rule.operator === 'equals') {
    passes = String(measuredValue) === String(rule.value);
  } else if (rule.operator === 'required') {
    passes = String(measuredValue).trim().length > 0;
  }

  const outcome: NormEvaluationOutcome = passes ? 'vyhovuje' : 'nevyhovuje';
  return {
    ruleId: rule.id,
    category: rule.category,
    titleCs: rule.titleCs,
    outcome,
    outcomeLabelCs: labelFor(outcome),
    measuredValue,
    requiredValue: rule.value,
    unit: rule.unit,
    source: rule.source,
    edition: rule.edition,
    effectiveFrom: rule.effectiveFrom,
    verificationStatus: rule.verificationStatus,
    verifiedBy: rule.verifiedBy,
    reasonCs: passes
      ? `Vyhovuje pravidlu ${rule.source} (${rule.edition}).`
      : `Nevyhovuje limitu ${rule.operator ?? ''} ${rule.value ?? ''} ${rule.unit ?? ''} dle ${rule.source} (${rule.edition}).`.trim(),
  };
}

function combineOutcomes(outcomes: readonly NormEvaluationOutcome[]): NormEvaluationOutcome {
  if (outcomes.length === 0) return 'nelze_posoudit';
  if (outcomes.includes('nevyhovuje')) return 'nevyhovuje';
  if (outcomes.includes('nelze_posoudit')) return 'nelze_posoudit';
  return 'vyhovuje';
}

export function buildOrderMountingNormsSnapshot(
  measurements: MountingNormMeasurements = {},
  pack: MountingNormsPack = DEFAULT_MOUNTING_NORMS_PACK,
  assessedAtIso = new Date().toISOString(),
): OrderMountingNormsSnapshot {
  const ruleResults = pack.rules.map((rule) =>
    evaluateMountingNormRule(rule, measurements[rule.id]),
  );

  const summaryByCategory = {} as Record<MountingNormCategory, NormEvaluationOutcome>;
  for (const cat of MOUNTING_NORM_CATEGORIES) {
    const catResults = ruleResults.filter((r) => r.category === cat).map((r) => r.outcome);
    summaryByCategory[cat] = combineOutcomes(catResults);
  }

  const overallOutcome = combineOutcomes(ruleResults.map((r) => r.outcome));

  return {
    rulePackId: pack.packId,
    rulePackEdition: pack.edition,
    rulePackEffectiveFrom: pack.effectiveFrom,
    rulePackChecksum: computePackChecksum(pack),
    assessedAtIso,
    overallOutcome,
    overallLabelCs: labelFor(overallOutcome),
    summaryByCategory,
    ruleResults,
  };
}

export function isOrderAssessmentOutdated(
  snapshot: OrderMountingNormsSnapshot | null | undefined,
  currentPack: MountingNormsPack = DEFAULT_MOUNTING_NORMS_PACK,
): boolean {
  if (!snapshot) return true;
  return snapshot.rulePackChecksum !== computePackChecksum(currentPack);
}

/**
 * Čistě klientský modul pro výpočet orientační dotace/úvěru Nová zelená úsporám (NZÚ) a ročních úspor tepla.
 */

export const NZU_RULES = {
  maxUwWindow: 0.9,
  maxUwDoor: 1.2,
  lightPerM2Czk: 8000,
  lightCapCzk: 250000,
  loanPerM2Czk: 12000,
  heritagePerM2Czk: 18000,
  defaultHeatingDegreeDays: 3400, // průměr ČR (dK/rok)
  defaultHeatingPricePerKwhCzk: 3.4,
  defaultOldUw: 2.6,
} as const;

export type NzuProgramId = 'light' | 'loan' | 'heritage';

export interface NzuCalculationInput {
  readonly areaM2: number;
  readonly uwWPerM2K: number;
  readonly oldUwWPerM2K?: number;
  readonly heatingPricePerKwhCzk?: number;
  readonly program: NzuProgramId;
  readonly isEntranceDoor?: boolean;
}

export interface NzuCalculationResult {
  readonly program: NzuProgramId;
  readonly programLabelCs: string;
  readonly eligible: boolean;
  readonly maxUwAllowed: number;
  readonly ratePerM2Czk: number;
  readonly supportCzk: number;
  readonly capped: boolean;
  readonly annualSavingsKwh: number;
  readonly annualSavingsCzk: number;
  readonly explanationCs: string;
}

export function computeNzuSubsidyAndSavings(
  input: NzuCalculationInput,
): NzuCalculationResult {
  const area = Math.max(0, input.areaM2);
  const maxUwAllowed = input.isEntranceDoor ? NZU_RULES.maxUwDoor : NZU_RULES.maxUwWindow;
  const eligible = area > 0 && input.uwWPerM2K <= maxUwAllowed + 1e-6;

  let programLabelCs = 'NZÚ – Bezúročný úvěr';
  let ratePerM2Czk: number = NZU_RULES.loanPerM2Czk;
  let cap = Number.POSITIVE_INFINITY;

  if (input.program === 'light') {
    programLabelCs = 'NZÚ Light (přímá dotace)';
    ratePerM2Czk = NZU_RULES.lightPerM2Czk;
    cap = NZU_RULES.lightCapCzk;
  } else if (input.program === 'heritage') {
    programLabelCs = 'NZÚ – Památkový objekt';
    ratePerM2Czk = NZU_RULES.heritagePerM2Czk;
  }

  const rawSupport = eligible ? Math.round(area * ratePerM2Czk) : 0;
  const capped = rawSupport > cap;
  const supportCzk = capped ? cap : rawSupport;

  const oldUw = Math.max(input.uwWPerM2K, input.oldUwWPerM2K ?? NZU_RULES.defaultOldUw);
  const deltaUw = Math.max(0, oldUw - input.uwWPerM2K);
  // Q = deltaUw * A * HDD * 24 / 1000 [kWh/rok]
  const annualSavingsKwh = Math.round(
    deltaUw * area * NZU_RULES.defaultHeatingDegreeDays * 0.024,
  );
  const pricePerKwh = Math.max(0.5, input.heatingPricePerKwhCzk ?? NZU_RULES.defaultHeatingPricePerKwhCzk);
  const annualSavingsCzk = Math.round(annualSavingsKwh * pricePerKwh);

  let explanationCs: string;
  if (area <= 0) {
    explanationCs = 'Pro výpočet podpory zadejte alespoň jednu pozici.';
  } else if (!eligible) {
    explanationCs = `Nesplňuje limit Uw ≤ ${maxUwAllowed.toFixed(2)} W/(m²·K) (aktuálně ${input.uwWPerM2K.toFixed(2)}). Zvolte trojsklo nebo hlubší profil.`;
  } else if (input.program === 'light') {
    explanationCs = `Splňuje limit Uw ≤ ${maxUwAllowed.toFixed(2)}. Orientační přímá dotace předem (pro nízkopříjmové domácnosti/seniory)${capped ? ', dosažen strop 250 000 Kč' : ''}.`;
  } else {
    explanationCs = `Splňuje limit Uw ≤ ${maxUwAllowed.toFixed(2)}. Orientační výše podpory formou bezúročného úvěru (úroky hradí stát).`;
  }

  return {
    program: input.program,
    programLabelCs,
    eligible,
    maxUwAllowed,
    ratePerM2Czk,
    supportCzk,
    capped,
    annualSavingsKwh,
    annualSavingsCzk,
    explanationCs,
  };
}


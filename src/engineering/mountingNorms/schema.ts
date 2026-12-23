import { z } from 'zod';

/**
 * Schéma modulu „Montáž a normy“.
 * - Každé pravidlo je čisté datum se zdrojem, vydáním, datem účinnosti a stavem ověření.
 * - Hodnoty norem se nikdy nevymýšlejí; bez ověřené hodnoty je stav vždy „nelze posoudit“.
 * - Statiku střešních prvků aplikace neposuzuje ani neschvaluje.
 */

export const MOUNTING_NORM_CATEGORIES = [
  'opening_survey',
  'window_position',
  'anchoring',
  'connection_joint',
  'expansion_joint',
  'sill',
  'safety_glazing',
] as const;

export type MountingNormCategory = (typeof MOUNTING_NORM_CATEGORIES)[number];

export const MOUNTING_NORM_CATEGORY_LABELS_CS: Readonly<Record<MountingNormCategory, string>> = {
  opening_survey: 'Zaměření otvoru',
  window_position: 'Poloha okna',
  anchoring: 'Kotvení',
  connection_joint: 'Připojovací spára',
  expansion_joint: 'Dilatace',
  sill: 'Parapet',
  safety_glazing: 'Bezpečnostní sklo',
};

export const NORM_VERIFICATION_STATUSES = ['unverified', 'needs_review', 'verified'] as const;
export type NormVerificationStatus = (typeof NORM_VERIFICATION_STATUSES)[number];

export const NORM_RULE_OPERATORS = ['<=', '>=', 'equals', 'required'] as const;

export const mountingNormRuleSchema = z
  .object({
    id: z.string().min(1),
    category: z.enum(MOUNTING_NORM_CATEGORIES),
    titleCs: z.string().min(1),
    descriptionCs: z.string().min(1),
    value: z.union([z.number().finite(), z.string().min(1)]).nullable(),
    unit: z.string().min(1).nullable(),
    operator: z.enum(NORM_RULE_OPERATORS).nullable(),
    source: z.string().min(1).nullable(),
    edition: z.string().min(1).nullable(),
    effectiveFrom: z.string().min(1).nullable(),
    verificationStatus: z.enum(NORM_VERIFICATION_STATUSES),
    verifiedBy: z.string().min(1).nullable(),
    verifiedAt: z.string().min(1).nullable(),
    noteCs: z.string().nullable(),
  })
  .strict();

export type MountingNormRule = z.infer<typeof mountingNormRuleSchema>;

export const mountingNormsPackSchema = z
  .object({
    schemaVersion: z.literal(1),
    packId: z.string().min(1),
    edition: z.string().min(1),
    effectiveFrom: z.string().min(1).nullable(),
    rules: z.array(mountingNormRuleSchema).min(1),
  })
  .strict();

export type MountingNormsPack = z.infer<typeof mountingNormsPackSchema>;

export type NormEvaluationOutcome = 'vyhovuje' | 'nevyhovuje' | 'nelze_posoudit';

export interface NormRuleEvaluationResult {
  readonly ruleId: string;
  readonly category: MountingNormCategory;
  readonly titleCs: string;
  readonly outcome: NormEvaluationOutcome;
  readonly outcomeLabelCs: 'vyhovuje' | 'nevyhovuje' | 'nelze posoudit';
  readonly measuredValue: number | string | null;
  readonly requiredValue: number | string | null;
  readonly unit: string | null;
  readonly source: string | null;
  readonly edition: string | null;
  readonly effectiveFrom: string | null;
  readonly verificationStatus: NormVerificationStatus;
  readonly verifiedBy: string | null;
  readonly reasonCs: string;
}

export interface OrderMountingNormsSnapshot {
  readonly rulePackId: string;
  readonly rulePackEdition: string;
  readonly rulePackEffectiveFrom: string | null;
  readonly rulePackChecksum: string;
  readonly assessedAtIso: string;
  readonly overallOutcome: NormEvaluationOutcome;
  readonly overallLabelCs: 'vyhovuje' | 'nevyhovuje' | 'nelze posoudit';
  readonly summaryByCategory: Readonly<Record<MountingNormCategory, NormEvaluationOutcome>>;
  readonly ruleResults: readonly NormRuleEvaluationResult[];
}

export function computePackChecksum(pack: MountingNormsPack): string {
  const text = JSON.stringify(pack);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * Výchozí prohlížečově bezpečná kopie `standards/mounting_norms/rules.v1.yaml`.
 * Neobsahuje žádné vymyšlené hodnoty norem — vše je `null` / `unverified`.
 */
export const DEFAULT_MOUNTING_NORMS_PACK: MountingNormsPack = {
  schemaVersion: 1,
  packId: 'cz_mounting_norms',
  edition: 'unverified-draft-v1',
  effectiveFrom: null,
  rules: [
    {
      id: 'opening_survey.tolerance',
      category: 'opening_survey',
      titleCs: 'Zaměření otvoru — tolerance rozměrů a rovinnosti',
      descriptionCs: 'Maximální přípustné odchylky šířky, výšky, úhlopříček a rovinnosti ostění.',
      value: null,
      unit: 'mm',
      operator: '<=',
      source: null,
      edition: null,
      effectiveFrom: null,
      verificationStatus: 'unverified',
      verifiedBy: null,
      verifiedAt: null,
      noteCs: 'Hodnotu normy je nutné ručně doplnit a ověřit.',
    },
    {
      id: 'window_position.isotherm_zone',
      category: 'window_position',
      titleCs: 'Poloha okna v ostění — tepelně-technická zóna',
      descriptionCs: 'Požadovaná poloha rámu vůči tepelné izolaci a průběhu izotermy.',
      value: null,
      unit: 'mm',
      operator: 'required',
      source: null,
      edition: null,
      effectiveFrom: null,
      verificationStatus: 'unverified',
      verifiedBy: null,
      verifiedAt: null,
      noteCs: 'Hodnotu normy je nutné ručně doplnit a ověřit.',
    },
    {
      id: 'anchoring.max_spacing',
      category: 'anchoring',
      titleCs: 'Kotvení — maximální rozteč kotev a vzdálenost od rohu',
      descriptionCs: 'Rozteč kotevních bodů, typ kotvení do podkladu a přenos svislého i vodorovného zatížení.',
      value: null,
      unit: 'mm',
      operator: '<=',
      source: null,
      edition: null,
      effectiveFrom: null,
      verificationStatus: 'unverified',
      verifiedBy: null,
      verifiedAt: null,
      noteCs: 'Hodnotu normy je nutné ručně doplnit a ověřit.',
    },
    {
      id: 'connection_joint.three_levels',
      category: 'connection_joint',
      titleCs: 'Připojovací spára — tři funkční roviny (parotěsnost, izolace, odolnost dešti)',
      descriptionCs:
        'Požadavky na interiérovou parotěsnou rovinu, tepelnou/akustickou izolaci a exteriérovou ochranu proti hnanému dešti.',
      value: null,
      unit: null,
      operator: 'required',
      source: null,
      edition: null,
      effectiveFrom: null,
      verificationStatus: 'unverified',
      verifiedBy: null,
      verifiedAt: null,
      noteCs: 'Hodnotu normy (vč. hodnot Sd a tlaku) je nutné ručně doplnit a ověřit.',
    },
    {
      id: 'expansion_joint.thermal_movement',
      category: 'expansion_joint',
      titleCs: 'Dilatace — tepelná roztažnost a šířka spáry',
      descriptionCs: 'Přípustná šířka připojovací/dilatační spáry s ohledem na barvu profilu a délku prvku.',
      value: null,
      unit: 'mm',
      operator: '>=',
      source: null,
      edition: null,
      effectiveFrom: null,
      verificationStatus: 'unverified',
      verifiedBy: null,
      verifiedAt: null,
      noteCs: 'Hodnotu normy je nutné ručně doplnit a ověřit.',
    },
    {
      id: 'sill.slope_and_overhang',
      category: 'sill',
      titleCs: 'Parapet — spád, přesah, vodotěsnost a napojení na rám',
      descriptionCs: 'Požadavky na sklon vnějšího parapetu, přesah přes líc fasády a koncovky.',
      value: null,
      unit: 'deg',
      operator: '>=',
      source: null,
      edition: null,
      effectiveFrom: null,
      verificationStatus: 'unverified',
      verifiedBy: null,
      verifiedAt: null,
      noteCs: 'Hodnotu normy je nutné ručně doplnit a ověřit.',
    },
    {
      id: 'safety_glazing.protection',
      category: 'safety_glazing',
      titleCs: 'Bezpečnostní sklo — ochrana proti propadnutí a poranění',
      descriptionCs: 'Požadavky na třídu a skladbu bezpečnostního zasklení podle výšky parapetu a způsobu užívání.',
      value: null,
      unit: null,
      operator: 'required',
      source: null,
      edition: null,
      effectiveFrom: null,
      verificationStatus: 'unverified',
      verifiedBy: null,
      verifiedAt: null,
      noteCs: 'Hodnotu normy je nutné ručně doplnit a ověřit. Statiku střešních prvků aplikace neposuzuje ani neschvaluje.',
    },
  ],
};

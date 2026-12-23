import { z } from 'zod';
import {
  NORM_VERIFICATION_STATUSES,
  type NormEvaluationOutcome,
  type NormVerificationStatus,
} from './schema.ts';

/**
 * Výpočtový modul detailu připojovací spáry a dilatace profilů Cortizo.
 * - Fyzikální vzorec lineární tepelné roztažnosti: ΔL = α · L₀ · ΔT.
 * - Žádná normová hodnota (α, T_min, T_max, T_install, min/max šířka spáry,
 *   přípustný pohyb těsnicího prvku) není natvrdo schválena ani vymyšlena.
 * - Bez kompletních a ručně ověřených parametrů vybrané normy je výsledek vždy „nelze posoudit“.
 * - Statiku střešních prvků aplikace neposuzuje ani neschvaluje.
 */

export const JOINT_FIXITY_MODES = ['both_ends_free', 'one_end_fixed'] as const;
export type JointFixityMode = (typeof JOINT_FIXITY_MODES)[number];

export const connectionJointNormPresetSchema = z
  .object({
    id: z.string().min(1),
    nameCs: z.string().min(1),
    source: z.string().min(1).nullable(),
    edition: z.string().min(1).nullable(),
    effectiveFrom: z.string().min(1).nullable(),
    verificationStatus: z.enum(NORM_VERIFICATION_STATUSES),
    verifiedBy: z.string().min(1).nullable(),
    verifiedAt: z.string().min(1).nullable(),
    /** Součinitel lineární teplotní roztažnosti [1/K] (např. 23.4e-6 při ručním zadání) */
    alphaPerK: z.number().finite().positive().nullable(),
    /** Montážní teplota [°C] */
    tInstallC: z.number().finite().nullable(),
    /** Minimální provozní povrchová teplota profilu [°C] */
    tMinC: z.number().finite().nullable(),
    /** Maximální provozní povrchová teplota profilu [°C] */
    tMaxC: z.number().finite().nullable(),
    /** Minimální přípustná šířka připojovací spáry [mm] */
    minJointWidthMm: z.number().finite().positive().nullable(),
    /** Maximální přípustná šířka připojovací spáry [mm] */
    maxJointWidthMm: z.number().finite().positive().nullable(),
    /** Přípustná deformační schopnost těsnicího materiálu [%] z nominální šířky b0 */
    maxSealantMovementPct: z.number().finite().positive().max(100).nullable(),
    noteCs: z.string().nullable(),
  })
  .strict();

export type ConnectionJointNormPreset = z.infer<typeof connectionJointNormPresetSchema>;

export const connectionJointNormPackSchema = z
  .object({
    schemaVersion: z.literal(1),
    packId: z.string().min(1),
    edition: z.string().min(1),
    effectiveFrom: z.string().min(1).nullable(),
    presets: z.array(connectionJointNormPresetSchema).min(1),
  })
  .strict();

export type ConnectionJointNormPack = z.infer<typeof connectionJointNormPackSchema>;

export const DEFAULT_CONNECTION_JOINT_NORM_PACK: ConnectionJointNormPack = {
  schemaVersion: 1,
  packId: 'connection_joint_and_dilation_norms',
  edition: 'unverified-draft-v1',
  effectiveFrom: null,
  presets: [
    {
      id: 'csn_74_6077',
      nameCs: 'ČSN 74 6077 — Okna a vnější dveře (šablona)',
      source: 'ČSN 74 6077',
      edition: null,
      effectiveFrom: null,
      verificationStatus: 'unverified',
      verifiedBy: null,
      verifiedAt: null,
      alphaPerK: null,
      tInstallC: null,
      tMinC: null,
      tMaxC: null,
      minJointWidthMm: null,
      maxJointWidthMm: null,
      maxSealantMovementPct: null,
      noteCs: 'Hodnoty normy ČSN 74 6077 nejsou vyplněny ani ručně ověřeny — do doplnění vrací „nelze posoudit“.',
    },
    {
      id: 'din_18542_ift',
      nameCs: 'DIN 18542 / ift Rosenheim — Spárové pásky (šablona)',
      source: 'DIN 18542 / ift Rosenheim',
      edition: null,
      effectiveFrom: null,
      verificationStatus: 'unverified',
      verifiedBy: null,
      verifiedAt: null,
      alphaPerK: null,
      tInstallC: null,
      tMinC: null,
      tMaxC: null,
      minJointWidthMm: null,
      maxJointWidthMm: null,
      maxSealantMovementPct: null,
      noteCs: 'Hodnoty DIN 18542 nejsou vyplněny ani ručně ověřeny — do doplnění vrací „nelze posoudit“.',
    },
    {
      id: 'en_aw_6060_cortizo_ref',
      nameCs: 'Cortizo / EN AW-6060 T66 — Katalogové parametry (šablona)',
      source: 'Katalog Cortizo / EN AW-6060',
      edition: null,
      effectiveFrom: null,
      verificationStatus: 'unverified',
      verifiedBy: null,
      verifiedAt: null,
      alphaPerK: null,
      tInstallC: null,
      tMinC: null,
      tMaxC: null,
      minJointWidthMm: null,
      maxJointWidthMm: null,
      maxSealantMovementPct: null,
      noteCs: 'Součinitel teplotní roztažnosti a teplotní rozsah doplnit ručně z ověřeného podkladu.',
    },
  ],
};

export interface ConnectionJointInput {
  readonly systemId: string;
  readonly profileLengthMm: number;
  readonly nominalJointWidthMm: number;
  readonly eticsThicknessMm: number;
  readonly fixityMode: JointFixityMode;
  readonly preset: ConnectionJointNormPreset;
  /** Volitelné ruční vstupy pro orientační fyzikální výpočet (oddělené od schválení normou) */
  readonly manualAlphaPerK?: number | null;
  readonly manualTInstallC?: number | null;
  readonly manualTMinC?: number | null;
  readonly manualTMaxC?: number | null;
  readonly manualMinJointWidthMm?: number | null;
  readonly manualMaxJointWidthMm?: number | null;
  readonly manualMaxSealantMovementPct?: number | null;
  /** Ruční potvrzení zdroje/vydání/ověřovatele přímo v panelu */
  readonly manualSource?: string | null;
  readonly manualEdition?: string | null;
  readonly manualEffectiveFrom?: string | null;
  readonly manualVerifiedBy?: string | null;
  readonly manualVerifiedAt?: string | null;
}

export interface JointLayerSpec {
  readonly level: 1 | 2 | 3;
  readonly nameCs: string;
  readonly functionCs: string;
  readonly widthAtMinTempMm: number | null;
  readonly widthNominalMm: number;
  readonly widthAtMaxTempMm: number | null;
}

export interface ConnectionJointAssessment {
  readonly systemId: string;
  readonly normId: string;
  readonly normNameCs: string;
  readonly source: string | null;
  readonly edition: string | null;
  readonly effectiveFrom: string | null;
  readonly verificationStatus: NormVerificationStatus;
  readonly verifiedBy: string | null;
  readonly assessedAtIso: string;
  readonly profileLengthMm: number;
  readonly nominalJointWidthMm: number;
  readonly eticsThicknessMm: number;
  readonly fixityMode: JointFixityMode;
  /** Efektivní fyzikální parametry použité pro výpočet (null pokud nebyly zadány) */
  readonly usedAlphaPerK: number | null;
  readonly deltaTHeatK: number | null;
  readonly deltaTCoolK: number | null;
  readonly deltaTTotalK: number | null;
  /** Celková tepelná roztažnost (+ prodloužení) a smrštění (- zkrácení) celého profilu [mm] */
  readonly expansionTotalMm: number | null;
  readonly contractionTotalMm: number | null;
  readonly totalMovementRangeMm: number | null;
  /** Pohyb na jednom uvažovaném konci v připojovací spáře [mm] */
  readonly expansionPerJointMm: number | null;
  readonly contractionPerJointMm: number | null;
  readonly minJointWidthActualMm: number | null;
  readonly maxJointWidthActualMm: number | null;
  readonly requiredMinJointWidthMm: number | null;
  readonly sealantMovementUsedPct: number | null;
  readonly outcome: NormEvaluationOutcome;
  readonly outcomeLabelCs: 'vyhovuje' | 'nevyhovuje' | 'nelze posoudit';
  readonly missingItems: readonly string[];
  readonly findingsCs: readonly string[];
  readonly layers: readonly JointLayerSpec[];
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

const FORBIDDEN_VERIFIERS = new Set([
  '',
  'auto',
  'automatic',
  'system',
  'bot',
  'ai',
  'llm',
  'script',
  'importer',
]);

function isValidHumanName(name: string | null | undefined): boolean {
  if (!name) return false;
  const trimmed = name.trim().toLowerCase();
  if (trimmed.length < 2) return false;
  return !FORBIDDEN_VERIFIERS.has(trimmed);
}

/**
 * Spočítá tepelné pohyby profilu Cortizo a posoudí navrženou připojovací spáru dle vybrané normy.
 * Striktní režim: bez kompletních parametrů a lidského ověření vrací vždy „nelze posoudit“.
 */
export function evaluateConnectionJointAndDilation(
  input: ConnectionJointInput,
  assessedAtIso = new Date().toISOString(),
): ConnectionJointAssessment {
  const { preset } = input;
  const safeLen = Math.max(0, Number.isFinite(input.profileLengthMm) ? input.profileLengthMm : 0);
  const safeB0 = Math.max(0, Number.isFinite(input.nominalJointWidthMm) ? input.nominalJointWidthMm : 0);
  const safeEtics = Math.max(0, Number.isFinite(input.eticsThicknessMm) ? input.eticsThicknessMm : 0);

  const alpha = input.manualAlphaPerK ?? preset.alphaPerK;
  const tInstall = input.manualTInstallC ?? preset.tInstallC;
  const tMin = input.manualTMinC ?? preset.tMinC;
  const tMax = input.manualTMaxC ?? preset.tMaxC;
  const minAllowed = input.manualMinJointWidthMm ?? preset.minJointWidthMm;
  const maxAllowed = input.manualMaxJointWidthMm ?? preset.maxJointWidthMm;
  const maxMovementPct = input.manualMaxSealantMovementPct ?? preset.maxSealantMovementPct;

  const source = (input.manualSource ?? preset.source)?.trim() || null;
  const edition = (input.manualEdition ?? preset.edition)?.trim() || null;
  const effectiveFrom = (input.manualEffectiveFrom ?? preset.effectiveFrom)?.trim() || null;
  const verifiedBy = (input.manualVerifiedBy ?? preset.verifiedBy)?.trim() || null;
  const verifiedAt = (input.manualVerifiedAt ?? preset.verifiedAt)?.trim() || null;

  const manualVerificationComplete =
    isValidHumanName(verifiedBy) && Boolean(verifiedAt) && Boolean(source) && Boolean(edition) && Boolean(effectiveFrom);

  const verificationStatus: NormVerificationStatus =
    preset.verificationStatus === 'verified' || manualVerificationComplete
      ? 'verified'
      : 'unverified';

  const missingItems: string[] = [];
  if (safeLen <= 0) missingItems.push('Délka profilu L₀ (mm)');
  if (safeB0 <= 0) missingItems.push('Navržená šířka spáry b₀ (mm)');
  if (alpha === null || !Number.isFinite(alpha) || alpha <= 0) missingItems.push('Součinitel roztažnosti α (1/K)');
  if (tInstall === null || !Number.isFinite(tInstall)) missingItems.push('Montážní teplota T_install (°C)');
  if (tMin === null || !Number.isFinite(tMin)) missingItems.push('Min. teplota profilu T_min (°C)');
  if (tMax === null || !Number.isFinite(tMax)) missingItems.push('Max. teplota profilu T_max (°C)');
  if (tMin !== null && tMax !== null && tMax <= tMin) missingItems.push('Neplatný rozsah teplot (T_max musí být > T_min)');
  if (minAllowed === null) missingItems.push('Min. přípustná šířka spáry dle normy (mm)');
  if (maxAllowed === null) missingItems.push('Max. přípustná šířka spáry dle normy (mm)');
  if (maxMovementPct === null) missingItems.push('Přípustná deformační schopnost pásky/tmelu (%)');
  if (!source) missingItems.push('Zdroj / označení normy');
  if (!edition) missingItems.push('Vydání normy');
  if (!effectiveFrom) missingItems.push('Datum účinnosti normy');
  if (verificationStatus !== 'verified') missingItems.push('Ruční ověření (ověřil + datum)');

  const canComputePhysics =
    safeLen > 0 &&
    alpha !== null &&
    alpha > 0 &&
    tInstall !== null &&
    tMin !== null &&
    tMax !== null &&
    tMax > tMin;

  const deltaTHeatK = canComputePhysics ? round3(Math.max(0, tMax - tInstall)) : null;
  const deltaTCoolK = canComputePhysics ? round3(Math.max(0, tInstall - tMin)) : null;
  const deltaTTotalK = canComputePhysics ? round3(tMax - tMin) : null;

  const expansionTotalMm =
    canComputePhysics && deltaTHeatK !== null ? round3(alpha * safeLen * deltaTHeatK) : null;
  const contractionTotalMm =
    canComputePhysics && deltaTCoolK !== null ? round3(alpha * safeLen * deltaTCoolK) : null;
  const totalMovementRangeMm =
    canComputePhysics && deltaTTotalK !== null ? round3(alpha * safeLen * deltaTTotalK) : null;

  const endFactor = input.fixityMode === 'both_ends_free' ? 0.5 : 1.0;
  const expansionPerJointMm = expansionTotalMm !== null ? round3(expansionTotalMm * endFactor) : null;
  const contractionPerJointMm = contractionTotalMm !== null ? round3(contractionTotalMm * endFactor) : null;

  // Při zahřátí se profil roztahuje → spára se zmenšuje; při ochlazení se zkracuje → spára se zvětšuje.
  const minJointWidthActualMm =
    expansionPerJointMm !== null && safeB0 > 0 ? round3(safeB0 - expansionPerJointMm) : null;
  const maxJointWidthActualMm =
    contractionPerJointMm !== null && safeB0 > 0 ? round3(safeB0 + contractionPerJointMm) : null;

  const movementPerJointRange =
    expansionPerJointMm !== null && contractionPerJointMm !== null
      ? round3(expansionPerJointMm + contractionPerJointMm)
      : null;

  const sealantMovementUsedPct =
    movementPerJointRange !== null && safeB0 > 0
      ? round3((movementPerJointRange / safeB0) * 100)
      : null;

  const requiredMinJointWidthMm =
    expansionPerJointMm !== null && minAllowed !== null
      ? round3(
          Math.max(
            minAllowed + expansionPerJointMm,
            maxMovementPct !== null && movementPerJointRange !== null
              ? (movementPerJointRange / (maxMovementPct / 100))
              : 0,
          ),
        )
      : null;

  const findingsCs: string[] = [];
  let outcome: NormEvaluationOutcome = 'nelze_posoudit';

  if (missingItems.length > 0) {
    outcome = 'nelze_posoudit';
    findingsCs.push(
      `nelze posoudit — chybí nebo nejsou ručně ověřeny: ${missingItems.join(', ')}.`,
    );
  } else if (
    minJointWidthActualMm !== null &&
    maxJointWidthActualMm !== null &&
    minAllowed !== null &&
    maxAllowed !== null &&
    maxMovementPct !== null &&
    sealantMovementUsedPct !== null
  ) {
    const failures: string[] = [];
    if (minJointWidthActualMm < minAllowed) {
      failures.push(
        `Minimální spára při zahřátí (${minJointWidthActualMm} mm) je menší než limit normy (${minAllowed} mm).`,
      );
    }
    if (maxJointWidthActualMm > maxAllowed) {
      failures.push(
        `Maximální spára při ochlazení (${maxJointWidthActualMm} mm) překračuje limit normy (${maxAllowed} mm).`,
      );
    }
    if (sealantMovementUsedPct > maxMovementPct) {
      failures.push(
        `Vyžadovaný pohyb těsnicího prvku (${sealantMovementUsedPct} %) překračuje jeho přípustnou schopnost (${maxMovementPct} %).`,
      );
    }
    if (failures.length === 0) {
      outcome = 'vyhovuje';
      findingsCs.push(
        `Připojovací spára b₀=${safeB0} mm vyhovuje normě ${source} (${edition}): rozsah pohybu ${minJointWidthActualMm}–${maxJointWidthActualMm} mm, využití dilatace ${sealantMovementUsedPct} % ≤ ${maxMovementPct} %.`,
      );
    } else {
      outcome = 'nevyhovuje';
      findingsCs.push(...failures);
    }
  }

  findingsCs.push('Statiku střešních prvků aplikace neposuzuje ani neschvaluje.');

  const layers: JointLayerSpec[] = [
    {
      level: 1,
      nameCs: 'Interiérová rovina (parotěsná)',
      functionCs: 'Ochrana spáry proti pronikání vodní páry z interiéru (těsnější než exteriér).',
      widthAtMinTempMm: maxJointWidthActualMm,
      widthNominalMm: safeB0,
      widthAtMaxTempMm: minJointWidthActualMm,
    },
    {
      level: 2,
      nameCs: 'Středová rovina (tepelně a akusticky izolační)',
      functionCs: 'Výplň spáry a přenos zatížení přes kotvení a podložky.',
      widthAtMinTempMm: maxJointWidthActualMm,
      widthNominalMm: safeB0,
      widthAtMaxTempMm: minJointWidthActualMm,
    },
    {
      level: 3,
      nameCs: 'Exteriérová rovina (odolná dešti, paropropustná)',
      functionCs: 'Ochrana proti hnanému dešti s možností vysychání vlhkosti ven.',
      widthAtMinTempMm: maxJointWidthActualMm,
      widthNominalMm: safeB0,
      widthAtMaxTempMm: minJointWidthActualMm,
    },
  ];

  return {
    systemId: input.systemId,
    normId: preset.id,
    normNameCs: preset.nameCs,
    source,
    edition,
    effectiveFrom,
    verificationStatus,
    verifiedBy,
    assessedAtIso,
    profileLengthMm: safeLen,
    nominalJointWidthMm: safeB0,
    eticsThicknessMm: safeEtics,
    fixityMode: input.fixityMode,
    usedAlphaPerK: alpha,
    deltaTHeatK,
    deltaTCoolK,
    deltaTTotalK,
    expansionTotalMm,
    contractionTotalMm,
    totalMovementRangeMm,
    expansionPerJointMm,
    contractionPerJointMm,
    minJointWidthActualMm,
    maxJointWidthActualMm,
    requiredMinJointWidthMm,
    sealantMovementUsedPct,
    outcome,
    outcomeLabelCs:
      outcome === 'vyhovuje'
        ? 'vyhovuje'
        : outcome === 'nevyhovuje'
          ? 'nevyhovuje'
          : 'nelze posoudit',
    missingItems,
    findingsCs,
    layers,
  };
}

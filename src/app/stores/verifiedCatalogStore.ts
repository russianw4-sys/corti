import { create } from 'zustand';
import {
  DEFAULT_CONNECTION_JOINT_NORM_PACK,
  connectionJointNormPackSchema,
  type ConnectionJointNormPack,
  type ConnectionJointNormPreset,
} from '../../engineering/mountingNorms/connectionJointEngine';
import {
  DEFAULT_MOUNTING_NORMS_PACK,
  mountingNormsPackSchema,
  type MountingNormRule,
  type MountingNormsPack,
  type NormVerificationStatus,
} from '../../engineering/mountingNorms/schema';
import {
  CORTIZO_SYSTEM_BUNDLES,
  getCortizoSystemBundle,
} from '../../data/cortizo/systemBundleCatalog';
import {
  createMissingProvenance,
  evaluateSystemBundleReadiness,
  hasCompleteProvenance,
  systemBundleSchema,
  type CatalogProvenance,
  type CortizoSystemBundle,
  type CutAngleEntry,
  type GlazingTableRow,
  type ItemProvenanceStatus,
  type SystemBundleReadinessReport,
  type TrackedCodeItem,
} from '../../data/cortizo/systemBundleSchema';
import {
  deleteSqlCatalogRecord,
  isUserSignedInForSql,
  listSqlCatalogRecords,
  saveSqlCatalogRecord,
  type SqlVerifiedCatalogRecordRow,
} from '../services/sqlCatalogClient';

const FORBIDDEN_HUMAN_VERIFIERS = new Set([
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

export function isValidHumanReviewer(name: string | null | undefined): boolean {
  if (!name) return false;
  const trimmed = name.trim().toLowerCase();
  if (trimmed.length < 2) return false;
  return !FORBIDDEN_HUMAN_VERIFIERS.has(trimmed);
}

export type TrackedCodeSectionKey =
  | 'profiles'
  | 'gaskets'
  | 'brushes'
  | 'hardware'
  | 'cornerCleatsAndConnectors'
  | 'fasteners'
  | 'settingBlocks'
  | 'drainage'
  | 'mullionsAndTransoms';

export interface ProvenancePatch {
  readonly catalogName?: string | null;
  readonly catalogRevision?: string | null;
  readonly page?: number | null;
  readonly verifiedBy?: string | null;
  readonly verifiedAt?: string | null;
  readonly status?: ItemProvenanceStatus;
  readonly note?: string;
}

function cleanStr(val: string | null | undefined): string | null {
  if (val === undefined || val === null) return null;
  const t = val.trim();
  return t.length > 0 ? t : null;
}

function cleanPosInt(val: number | null | undefined): number | null {
  if (val === undefined || val === null || !Number.isFinite(val)) return null;
  const rounded = Math.trunc(val);
  return rounded >= 1 ? rounded : null;
}

function mergeProvenance(
  prev: CatalogProvenance,
  patch: ProvenancePatch,
  hasValue: boolean,
): CatalogProvenance {
  const catalogName = patch.catalogName !== undefined ? cleanStr(patch.catalogName) : prev.catalogName;
  const catalogRevision =
    patch.catalogRevision !== undefined ? cleanStr(patch.catalogRevision) : prev.catalogRevision;
  const page = patch.page !== undefined ? cleanPosInt(patch.page) : prev.page;
  const verifiedBy = patch.verifiedBy !== undefined ? cleanStr(patch.verifiedBy) : prev.verifiedBy;
  const verifiedAt = patch.verifiedAt !== undefined ? cleanStr(patch.verifiedAt) : prev.verifiedAt;
  const note = patch.note !== undefined ? patch.note : prev.note;

  let status: ItemProvenanceStatus = patch.status ?? prev.status;
  if (!hasValue) {
    status = 'missing';
  } else if (patch.status === 'verified') {
    const candidate: CatalogProvenance = {
      catalogName,
      catalogRevision,
      page,
      verifiedBy,
      verifiedAt,
      status: 'verified',
      note,
    };
    status = hasCompleteProvenance(candidate) ? 'verified' : 'needs_review';
  } else if (patch.status === undefined) {
    status = hasValue ? 'needs_review' : 'missing';
  }

  return {
    catalogName,
    catalogRevision,
    page,
    verifiedBy,
    verifiedAt,
    status,
    note,
  };
}

export function updateBundleCatalogMeta(
  bundle: CortizoSystemBundle,
  patch: ProvenancePatch,
): CortizoSystemBundle {
  const hasAnyMeta = Boolean(
    (patch.catalogName !== undefined ? cleanStr(patch.catalogName) : bundle.catalog.catalogName) ||
      (patch.catalogRevision !== undefined
        ? cleanStr(patch.catalogRevision)
        : bundle.catalog.catalogRevision),
  );
  return {
    ...bundle,
    verificationStatus: 'neovereno',
    catalog: mergeProvenance(bundle.catalog, patch, hasAnyMeta),
  };
}

export function updateBundleCodeItem(
  bundle: CortizoSystemBundle,
  section: TrackedCodeSectionKey,
  itemKey: string,
  patch: ProvenancePatch & {
    readonly code?: string | null;
    readonly spec?: string | null;
    readonly unit?: string | null;
  },
): CortizoSystemBundle {
  const nextItems: TrackedCodeItem[] = bundle[section].map((item) => {
    if (item.key !== itemKey) return item;
    const code = patch.code !== undefined ? cleanStr(patch.code) : item.code;
    const spec = patch.spec !== undefined ? cleanStr(patch.spec) : (item.spec ?? null);
    const unit = patch.unit !== undefined ? cleanStr(patch.unit) : (item.unit ?? null);
    return {
      ...item,
      code,
      spec,
      unit,
      provenance: mergeProvenance(item.provenance, patch, Boolean(code)),
    };
  });

  return {
    ...bundle,
    verificationStatus: 'neovereno',
    [section]: nextItems,
  };
}

export function updateBundleCutAngle(
  bundle: CortizoSystemBundle,
  jointKind: string,
  patch: ProvenancePatch & {
    readonly angleStartDeg?: number | null;
    readonly angleEndDeg?: number | null;
    readonly deductionMm?: number | null;
  },
): CortizoSystemBundle {
  const nextEntries: CutAngleEntry[] = bundle.cutAnglesAndDeductions.map((entry) => {
    if (entry.jointKind !== jointKind) return entry;
    const angleStartDeg =
      patch.angleStartDeg !== undefined ? patch.angleStartDeg : entry.angleStartDeg;
    const angleEndDeg = patch.angleEndDeg !== undefined ? patch.angleEndDeg : entry.angleEndDeg;
    const deductionMm = patch.deductionMm !== undefined ? patch.deductionMm : entry.deductionMm;
    const complete =
      angleStartDeg !== null &&
      Number.isFinite(angleStartDeg) &&
      angleEndDeg !== null &&
      Number.isFinite(angleEndDeg) &&
      deductionMm !== null &&
      Number.isFinite(deductionMm);
    return {
      ...entry,
      angleStartDeg,
      angleEndDeg,
      deductionMm,
      provenance: mergeProvenance(entry.provenance, patch, complete),
    };
  });

  return {
    ...bundle,
    verificationStatus: 'neovereno',
    cutAnglesAndDeductions: nextEntries,
  };
}

export function updateBundleGlazingRow(
  bundle: CortizoSystemBundle,
  rowId: string,
  patch: ProvenancePatch & {
    readonly glassThicknessMinMm?: number | null;
    readonly glassThicknessMaxMm?: number | null;
    readonly glazingBeadCode?: string | null;
    readonly outerGasketCode?: string | null;
    readonly innerGasketCode?: string | null;
    readonly settingBlockCode?: string | null;
  },
): CortizoSystemBundle {
  const nextRows: GlazingTableRow[] = bundle.glazingTable.map((row) => {
    if (row.id !== rowId) return row;
    const glassThicknessMinMm =
      patch.glassThicknessMinMm !== undefined ? patch.glassThicknessMinMm : row.glassThicknessMinMm;
    const glassThicknessMaxMm =
      patch.glassThicknessMaxMm !== undefined ? patch.glassThicknessMaxMm : row.glassThicknessMaxMm;
    const glazingBeadCode =
      patch.glazingBeadCode !== undefined ? cleanStr(patch.glazingBeadCode) : row.glazingBeadCode;
    const outerGasketCode =
      patch.outerGasketCode !== undefined ? cleanStr(patch.outerGasketCode) : row.outerGasketCode;
    const innerGasketCode =
      patch.innerGasketCode !== undefined ? cleanStr(patch.innerGasketCode) : row.innerGasketCode;
    const settingBlockCode =
      patch.settingBlockCode !== undefined ? cleanStr(patch.settingBlockCode) : row.settingBlockCode;

    const complete = Boolean(
      glassThicknessMinMm !== null &&
        glassThicknessMinMm > 0 &&
        glassThicknessMaxMm !== null &&
        glassThicknessMaxMm >= glassThicknessMinMm &&
        glazingBeadCode &&
        outerGasketCode &&
        innerGasketCode,
    );

    return {
      ...row,
      glassThicknessMinMm,
      glassThicknessMaxMm,
      glazingBeadCode,
      outerGasketCode,
      innerGasketCode,
      settingBlockCode,
      provenance: mergeProvenance(row.provenance, patch, complete),
    };
  });

  return {
    ...bundle,
    verificationStatus: 'neovereno',
    glazingTable: nextRows,
  };
}

export function addBundleGlazingRow(bundle: CortizoSystemBundle): CortizoSystemBundle {
  const newId = `glazing_${bundle.glazingTable.length + 1}_${Date.now().toString(36)}`;
  const newRow: GlazingTableRow = {
    id: newId,
    glassThicknessMinMm: null,
    glassThicknessMaxMm: null,
    glazingBeadCode: null,
    outerGasketCode: null,
    innerGasketCode: null,
    settingBlockCode: null,
    provenance: createMissingProvenance('Doplnit z katalogu zasklení.'),
  };
  return {
    ...bundle,
    verificationStatus: 'neovereno',
    glazingTable: [...bundle.glazingTable, newRow],
  };
}

export function removeBundleGlazingRow(
  bundle: CortizoSystemBundle,
  rowId: string,
): CortizoSystemBundle {
  if (bundle.glazingTable.length <= 1) {
    return {
      ...bundle,
      verificationStatus: 'neovereno',
      glazingTable: [
        {
          id: 'default_unverified',
          glassThicknessMinMm: null,
          glassThicknessMaxMm: null,
          glazingBeadCode: null,
          outerGasketCode: null,
          innerGasketCode: null,
          settingBlockCode: null,
          provenance: createMissingProvenance('Doplnit zasklívací tabulku z katalogu systému.'),
        },
      ],
    };
  }
  return {
    ...bundle,
    verificationStatus: 'neovereno',
    glazingTable: bundle.glazingTable.filter((r) => r.id !== rowId),
  };
}

export function updateBundleLimitField(
  bundle: CortizoSystemBundle,
  fieldKey: keyof CortizoSystemBundle['limits'],
  patch: ProvenancePatch & { readonly value?: number | null },
): CortizoSystemBundle {
  const current = bundle.limits[fieldKey];
  const nextVal =
    patch.value !== undefined
      ? patch.value !== null && Number.isFinite(patch.value) && patch.value > 0
        ? patch.value
        : null
      : current.value;
  return {
    ...bundle,
    verificationStatus: 'neovereno',
    limits: {
      ...bundle.limits,
      [fieldKey]: {
        value: nextVal,
        provenance: mergeProvenance(current.provenance, patch, nextVal !== null),
      },
    },
  };
}

export function updateBundleBarLengths(
  bundle: CortizoSystemBundle,
  patch: ProvenancePatch & { readonly value?: readonly number[] | null },
): CortizoSystemBundle {
  const nextVal =
    patch.value !== undefined
      ? patch.value && patch.value.length > 0
        ? patch.value.filter((n) => Number.isFinite(n) && n > 0)
        : null
      : bundle.barLengthsMm.value;
  const normalizedVal = nextVal && nextVal.length > 0 ? [...nextVal] : null;
  return {
    ...bundle,
    verificationStatus: 'neovereno',
    barLengthsMm: {
      value: normalizedVal,
      provenance: mergeProvenance(bundle.barLengthsMm.provenance, patch, normalizedVal !== null),
    },
  };
}

const CODE_SECTIONS: readonly TrackedCodeSectionKey[] = [
  'profiles',
  'gaskets',
  'brushes',
  'hardware',
  'cornerCleatsAndConnectors',
  'fasteners',
  'settingBlocks',
  'drainage',
  'mullionsAndTransoms',
];

/**
 * Propíše metadata zdroje z hlavičky katalogu (název, revize, výchozí strana, ověřovatel)
 * výhradně u položek, které už mají vyplněnou hodnotu/kód. Nikdy nevymýšlí žádná čísla ani kódy!
 */
export function stampHeaderProvenanceOnFilledRows(
  bundle: CortizoSystemBundle,
  reviewerName: string,
  verifiedAtIso: string,
): CortizoSystemBundle {
  if (!isValidHumanReviewer(reviewerName)) return bundle;
  const catalogName = bundle.catalog.catalogName;
  const catalogRevision = bundle.catalog.catalogRevision;
  const fallbackPage = bundle.catalog.page;
  if (!catalogName || !catalogRevision || !fallbackPage) return bundle;

  const stampProv = (prev: CatalogProvenance, hasVal: boolean): CatalogProvenance => {
    if (!hasVal) return { ...prev, status: 'missing' };
    const nextPage = prev.page ?? fallbackPage;
    return {
      catalogName: prev.catalogName ?? catalogName,
      catalogRevision: prev.catalogRevision ?? catalogRevision,
      page: nextPage,
      verifiedBy: reviewerName.trim(),
      verifiedAt: verifiedAtIso,
      status: 'verified',
      note: prev.note,
    };
  };

  const next: CortizoSystemBundle = {
    ...bundle,
    verificationStatus: 'neovereno',
    catalog: {
      ...bundle.catalog,
      verifiedBy: reviewerName.trim(),
      verifiedAt: verifiedAtIso,
      status: 'verified',
    },
    cutAnglesAndDeductions: bundle.cutAnglesAndDeductions.map((entry) =>
      ({
        ...entry,
        provenance: stampProv(
          entry.provenance,
          entry.angleStartDeg !== null && entry.angleEndDeg !== null && entry.deductionMm !== null,
        ),
      }),
    ),
    glazingTable: bundle.glazingTable.map((row) =>
      ({
        ...row,
        provenance: stampProv(
          row.provenance,
          Boolean(
            row.glassThicknessMinMm !== null &&
              row.glassThicknessMaxMm !== null &&
              row.glazingBeadCode &&
              row.outerGasketCode &&
              row.innerGasketCode,
          ),
        ),
      }),
    ),
    limits: {
      maxSashWidthMm: {
        ...bundle.limits.maxSashWidthMm,
        provenance: stampProv(
          bundle.limits.maxSashWidthMm.provenance,
          bundle.limits.maxSashWidthMm.value !== null,
        ),
      },
      maxSashHeightMm: {
        ...bundle.limits.maxSashHeightMm,
        provenance: stampProv(
          bundle.limits.maxSashHeightMm.provenance,
          bundle.limits.maxSashHeightMm.value !== null,
        ),
      },
      maxSashWeightKg: {
        ...bundle.limits.maxSashWeightKg,
        provenance: stampProv(
          bundle.limits.maxSashWeightKg.provenance,
          bundle.limits.maxSashWeightKg.value !== null,
        ),
      },
      maxGlassAreaM2: {
        ...bundle.limits.maxGlassAreaM2,
        provenance: stampProv(
          bundle.limits.maxGlassAreaM2.provenance,
          bundle.limits.maxGlassAreaM2.value !== null,
        ),
      },
    },
    barLengthsMm: {
      ...bundle.barLengthsMm,
      provenance: stampProv(
        bundle.barLengthsMm.provenance,
        Boolean(bundle.barLengthsMm.value && bundle.barLengthsMm.value.length > 0),
      ),
    },
  };

  for (const sec of CODE_SECTIONS) {
    next[sec] = bundle[sec].map((item) => ({
      ...item,
      provenance: stampProv(item.provenance, Boolean(item.code)),
    }));
  }

  return next;
}

export interface BundleSignOffResult {
  readonly ok: boolean;
  readonly bundle: CortizoSystemBundle;
  readonly readiness: SystemBundleReadinessReport;
  readonly errorCs: string | null;
}

export function signOffBundleForProduction(
  bundle: CortizoSystemBundle,
  verifierName: string,
  verifiedAtIso = new Date().toISOString().slice(0, 10),
): BundleSignOffResult {
  if (bundle.category === 'roof_elements') {
    const blockedBundle: CortizoSystemBundle = {
      ...bundle,
      verificationStatus: 'neovereno',
      structuralAssessmentSupported: false,
    };
    const readiness = evaluateSystemBundleReadiness(blockedBundle);
    return {
      ok: false,
      bundle: blockedBundle,
      readiness,
      errorCs: 'Kategorii střešních prvků nelze ověřit — aplikace statiku střešních prvků neposuzuje ani neschvaluje.',
    };
  }

  if (!isValidHumanReviewer(verifierName)) {
    const readiness = evaluateSystemBundleReadiness(bundle);
    return {
      ok: false,
      bundle,
      readiness,
      errorCs: 'Zadejte platné jméno lidského ověřovatele (automatické ani AI podpisy nejsou povoleny).',
    };
  }

  const candidate: CortizoSystemBundle = {
    ...bundle,
    verificationStatus: 'overeno',
    catalog: {
      ...bundle.catalog,
      verifiedBy: verifierName.trim(),
      verifiedAt: verifiedAtIso.trim() || new Date().toISOString().slice(0, 10),
      status:
        bundle.catalog.catalogName && bundle.catalog.catalogRevision && bundle.catalog.page !== null
          ? 'verified'
          : bundle.catalog.status,
    },
  };

  const readiness = evaluateSystemBundleReadiness(candidate);
  if (!readiness.readyForProduction) {
    return {
      ok: false,
      bundle: { ...candidate, verificationStatus: 'neovereno' },
      readiness,
      errorCs: `Nelze schválit pro výrobu — chybí nebo není ověřeno ${readiness.missingFields.length} položek (${readiness.missingFields[0]?.labelCs ?? ''}).`,
    };
  }

  return {
    ok: true,
    bundle: candidate,
    readiness,
    errorCs: null,
  };
}

export function updateMountingPackMeta(
  pack: MountingNormsPack,
  patch: { readonly edition?: string; readonly effectiveFrom?: string | null },
): MountingNormsPack {
  return {
    ...pack,
    edition: patch.edition !== undefined ? patch.edition.trim() || 'unverified-draft-v1' : pack.edition,
    effectiveFrom: patch.effectiveFrom !== undefined ? cleanStr(patch.effectiveFrom) : pack.effectiveFrom,
  };
}

export function updateMountingRule(
  pack: MountingNormsPack,
  ruleId: string,
  patch: Partial<
    Pick<
      MountingNormRule,
      | 'value'
      | 'unit'
      | 'operator'
      | 'source'
      | 'edition'
      | 'effectiveFrom'
      | 'verifiedBy'
      | 'verifiedAt'
      | 'verificationStatus'
      | 'noteCs'
    >
  >,
): MountingNormsPack {
  return {
    ...pack,
    rules: pack.rules.map((rule) => {
      if (rule.id !== ruleId) return rule;
      const nextValue =
        patch.value !== undefined
          ? typeof patch.value === 'string'
            ? cleanStr(patch.value)
            : patch.value !== null && Number.isFinite(patch.value)
              ? patch.value
              : null
          : rule.value;
      const nextSource = patch.source !== undefined ? cleanStr(patch.source) : rule.source;
      const nextEdition = patch.edition !== undefined ? cleanStr(patch.edition) : rule.edition;
      const nextEffectiveFrom =
        patch.effectiveFrom !== undefined ? cleanStr(patch.effectiveFrom) : rule.effectiveFrom;
      const nextVerifiedBy =
        patch.verifiedBy !== undefined ? cleanStr(patch.verifiedBy) : rule.verifiedBy;
      const nextVerifiedAt =
        patch.verifiedAt !== undefined ? cleanStr(patch.verifiedAt) : rule.verifiedAt;
      const nextUnit = patch.unit !== undefined ? cleanStr(patch.unit) : rule.unit;
      const nextOperator = patch.operator !== undefined ? patch.operator : rule.operator;
      const nextNoteCs = patch.noteCs !== undefined ? cleanStr(patch.noteCs) : rule.noteCs;

      let status: NormVerificationStatus = patch.verificationStatus ?? rule.verificationStatus;
      if (nextValue === null) {
        status = 'unverified';
      } else if (patch.verificationStatus === 'verified') {
        const canVerify =
          Boolean(nextSource) &&
          Boolean(nextEdition) &&
          Boolean(nextEffectiveFrom) &&
          Boolean(nextVerifiedAt) &&
          isValidHumanReviewer(nextVerifiedBy);
        status = canVerify ? 'verified' : 'needs_review';
      } else if (patch.verificationStatus === undefined) {
        status = 'needs_review';
      }

      return {
        ...rule,
        value: nextValue,
        unit: nextUnit,
        operator: nextOperator,
        source: nextSource,
        edition: nextEdition,
        effectiveFrom: nextEffectiveFrom,
        verifiedBy: nextVerifiedBy,
        verifiedAt: nextVerifiedAt,
        verificationStatus: status,
        noteCs: nextNoteCs,
      };
    }),
  };
}

export function signOffMountingRule(
  pack: MountingNormsPack,
  ruleId: string,
  verifierName: string,
  verifiedAtIso = new Date().toISOString().slice(0, 10),
): { readonly ok: boolean; readonly pack: MountingNormsPack; readonly errorCs: string | null } {
  if (!isValidHumanReviewer(verifierName)) {
    return {
      ok: false,
      pack,
      errorCs: 'Zadejte platné jméno lidského ověřovatele normy.',
    };
  }
  const target = pack.rules.find((r) => r.id === ruleId);
  if (!target) {
    return { ok: false, pack, errorCs: 'Pravidlo nenalezeno.' };
  }
  if (
    target.value === null ||
    !target.source ||
    !target.edition ||
    !target.effectiveFrom
  ) {
    return {
      ok: false,
      pack,
      errorCs: `Pravidlo „${target.titleCs}“ nelze ověřit — doplňte hodnotu, zdroj, vydání a datum účinnosti.`,
    };
  }
  const nextPack = updateMountingRule(pack, ruleId, {
    verifiedBy: verifierName.trim(),
    verifiedAt: verifiedAtIso.trim() || new Date().toISOString().slice(0, 10),
    verificationStatus: 'verified',
  });
  return { ok: true, pack: nextPack, errorCs: null };
}

export function updateConnectionJointPackMeta(
  pack: ConnectionJointNormPack,
  patch: { readonly edition?: string; readonly effectiveFrom?: string | null },
): ConnectionJointNormPack {
  return {
    ...pack,
    edition: patch.edition !== undefined ? patch.edition.trim() || 'unverified-draft-v1' : pack.edition,
    effectiveFrom: patch.effectiveFrom !== undefined ? cleanStr(patch.effectiveFrom) : pack.effectiveFrom,
  };
}

export function updateConnectionJointPreset(
  pack: ConnectionJointNormPack,
  presetId: string,
  patch: Partial<
    Pick<
      ConnectionJointNormPreset,
      | 'source'
      | 'edition'
      | 'effectiveFrom'
      | 'verifiedBy'
      | 'verifiedAt'
      | 'verificationStatus'
      | 'alphaPerK'
      | 'tInstallC'
      | 'tMinC'
      | 'tMaxC'
      | 'minJointWidthMm'
      | 'maxJointWidthMm'
      | 'maxSealantMovementPct'
      | 'noteCs'
    >
  >,
): ConnectionJointNormPack {
  return {
    ...pack,
    presets: pack.presets.map((preset) => {
      if (preset.id !== presetId) return preset;
      const source = patch.source !== undefined ? cleanStr(patch.source) : preset.source;
      const edition = patch.edition !== undefined ? cleanStr(patch.edition) : preset.edition;
      const effectiveFrom =
        patch.effectiveFrom !== undefined ? cleanStr(patch.effectiveFrom) : preset.effectiveFrom;
      const verifiedBy =
        patch.verifiedBy !== undefined ? cleanStr(patch.verifiedBy) : preset.verifiedBy;
      const verifiedAt =
        patch.verifiedAt !== undefined ? cleanStr(patch.verifiedAt) : preset.verifiedAt;
      const alphaPerK = patch.alphaPerK !== undefined ? patch.alphaPerK : preset.alphaPerK;
      const tInstallC = patch.tInstallC !== undefined ? patch.tInstallC : preset.tInstallC;
      const tMinC = patch.tMinC !== undefined ? patch.tMinC : preset.tMinC;
      const tMaxC = patch.tMaxC !== undefined ? patch.tMaxC : preset.tMaxC;
      const minJointWidthMm =
        patch.minJointWidthMm !== undefined ? patch.minJointWidthMm : preset.minJointWidthMm;
      const maxJointWidthMm =
        patch.maxJointWidthMm !== undefined ? patch.maxJointWidthMm : preset.maxJointWidthMm;
      const maxSealantMovementPct =
        patch.maxSealantMovementPct !== undefined
          ? patch.maxSealantMovementPct
          : preset.maxSealantMovementPct;
      const noteCs = patch.noteCs !== undefined ? cleanStr(patch.noteCs) : preset.noteCs;

      const hasNumericValues =
        alphaPerK !== null &&
        alphaPerK > 0 &&
        tInstallC !== null &&
        tMinC !== null &&
        tMaxC !== null &&
        tMaxC > tMinC &&
        minJointWidthMm !== null &&
        minJointWidthMm > 0 &&
        maxJointWidthMm !== null &&
        maxJointWidthMm >= minJointWidthMm &&
        maxSealantMovementPct !== null &&
        maxSealantMovementPct > 0;

      let verificationStatus: NormVerificationStatus =
        patch.verificationStatus ?? preset.verificationStatus;
      if (!hasNumericValues) {
        verificationStatus = 'unverified';
      } else if (patch.verificationStatus === 'verified') {
        const canVerify =
          Boolean(source) &&
          Boolean(edition) &&
          Boolean(effectiveFrom) &&
          Boolean(verifiedAt) &&
          isValidHumanReviewer(verifiedBy);
        verificationStatus = canVerify ? 'verified' : 'needs_review';
      } else if (patch.verificationStatus === undefined) {
        verificationStatus = 'needs_review';
      }

      return {
        ...preset,
        source,
        edition,
        effectiveFrom,
        verifiedBy,
        verifiedAt,
        verificationStatus,
        alphaPerK,
        tInstallC,
        tMinC,
        tMaxC,
        minJointWidthMm,
        maxJointWidthMm,
        maxSealantMovementPct,
        noteCs,
      };
    }),
  };
}

export function signOffConnectionJointPreset(
  pack: ConnectionJointNormPack,
  presetId: string,
  verifierName: string,
  verifiedAtIso = new Date().toISOString().slice(0, 10),
): { readonly ok: boolean; readonly pack: ConnectionJointNormPack; readonly errorCs: string | null } {
  if (!isValidHumanReviewer(verifierName)) {
    return {
      ok: false,
      pack,
      errorCs: 'Zadejte platné jméno lidského ověřovatele normy spáry.',
    };
  }
  const target = pack.presets.find((p) => p.id === presetId);
  if (!target) {
    return { ok: false, pack, errorCs: 'Norma spáry nenalezena.' };
  }
  if (
    target.alphaPerK === null ||
    target.tInstallC === null ||
    target.tMinC === null ||
    target.tMaxC === null ||
    target.tMaxC <= target.tMinC ||
    target.minJointWidthMm === null ||
    target.maxJointWidthMm === null ||
    target.maxJointWidthMm < target.minJointWidthMm ||
    target.maxSealantMovementPct === null ||
    !target.source ||
    !target.edition ||
    !target.effectiveFrom
  ) {
    return {
      ok: false,
      pack,
      errorCs: `Normu „${target.nameCs}“ nelze ověřit — chybí fyzikální hodnoty nebo vydání/zdroj/účinnost.`,
    };
  }
  const nextPack = updateConnectionJointPreset(pack, presetId, {
    verifiedBy: verifierName.trim(),
    verifiedAt: verifiedAtIso.trim() || new Date().toISOString().slice(0, 10),
    verificationStatus: 'verified',
  });
  return { ok: true, pack: nextPack, errorCs: null };
}

export interface ParsedCatalogOverrides {
  readonly bundleOverrides: Readonly<Record<string, CortizoSystemBundle>>;
  readonly mountingNormsPack: MountingNormsPack | null;
  readonly connectionJointPack: ConnectionJointNormPack | null;
  readonly rejectedCount: number;
}

export function applyCatalogRecordOverrides(
  rows: readonly SqlVerifiedCatalogRecordRow[],
): ParsedCatalogOverrides {
  const bundleOverrides: Record<string, CortizoSystemBundle> = {};
  let mountingNormsPack: MountingNormsPack | null = null;
  let connectionJointPack: ConnectionJointNormPack | null = null;
  let rejectedCount = 0;

  for (const row of rows) {
    let raw: unknown;
    try {
      raw = JSON.parse(row.payloadJson);
    } catch {
      rejectedCount += 1;
      continue;
    }

    if (row.recordType === 'cortizo_bundle') {
      const parsed = systemBundleSchema.safeParse(raw);
      if (parsed.success && parsed.data.id === row.recordKey) {
        bundleOverrides[row.recordKey] =
          parsed.data.category === 'roof_elements'
            ? { ...parsed.data, verificationStatus: 'neovereno', structuralAssessmentSupported: false }
            : parsed.data;
      } else {
        rejectedCount += 1;
      }
    } else if (row.recordType === 'mounting_norms_pack') {
      const parsed = mountingNormsPackSchema.safeParse(raw);
      if (parsed.success) {
        mountingNormsPack = parsed.data;
      } else {
        rejectedCount += 1;
      }
    } else if (row.recordType === 'connection_joint_pack') {
      const parsed = connectionJointNormPackSchema.safeParse(raw);
      if (parsed.success) {
        connectionJointPack = parsed.data;
      } else {
        rejectedCount += 1;
      }
    }
  }

  return {
    bundleOverrides,
    mountingNormsPack,
    connectionJointPack,
    rejectedCount,
  };
}

export type CatalogSyncStatus = 'local_draft' | 'loading' | 'synced_cloud_sql' | 'error';

const LOCAL_DRAFT_STORAGE_KEY = 'cortizo.verifiedCatalogDraft.v1';

interface LocalDraftPayload {
  bundleOverrides: Record<string, CortizoSystemBundle>;
  mountingNormsPack: MountingNormsPack;
  connectionJointPack: ConnectionJointNormPack;
}

function loadLocalDraft(): Partial<LocalDraftPayload> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_DRAFT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<LocalDraftPayload>;
    const bundleOverrides: Record<string, CortizoSystemBundle> = {};
    if (parsed.bundleOverrides && typeof parsed.bundleOverrides === 'object') {
      for (const [key, val] of Object.entries(parsed.bundleOverrides)) {
        const res = systemBundleSchema.safeParse(val);
        if (res.success && res.data.id === key) {
          bundleOverrides[key] =
            res.data.category === 'roof_elements'
              ? { ...res.data, verificationStatus: 'neovereno', structuralAssessmentSupported: false }
              : res.data;
        }
      }
    }
    const mountingRes = parsed.mountingNormsPack
      ? mountingNormsPackSchema.safeParse(parsed.mountingNormsPack)
      : null;
    const jointRes = parsed.connectionJointPack
      ? connectionJointNormPackSchema.safeParse(parsed.connectionJointPack)
      : null;
    return {
      bundleOverrides,
      mountingNormsPack: mountingRes?.success ? mountingRes.data : undefined,
      connectionJointPack: jointRes?.success ? jointRes.data : undefined,
    };
  } catch {
    return {};
  }
}

function saveLocalDraft(payload: LocalDraftPayload): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(LOCAL_DRAFT_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

export interface VerifiedCatalogStoreState {
  readonly bundleOverrides: Readonly<Record<string, CortizoSystemBundle>>;
  readonly mountingNormsPack: MountingNormsPack;
  readonly connectionJointPack: ConnectionJointNormPack;
  readonly syncStatus: CatalogSyncStatus;
  readonly lastSyncError: string | null;
  readonly lastSyncedAt: string | null;

  getBundle: (systemId: string) => CortizoSystemBundle | null;
  getAllBundles: () => readonly CortizoSystemBundle[];
  setBundleDraft: (bundle: CortizoSystemBundle) => void;
  setMountingNormsPackDraft: (pack: MountingNormsPack) => void;
  setConnectionJointPackDraft: (pack: ConnectionJointNormPack) => void;

  loadFromSql: () => Promise<void>;
  persistBundle: (bundle: CortizoSystemBundle) => Promise<{ ok: boolean; savedToSql: boolean; errorCs?: string }>;
  persistMountingPack: (pack: MountingNormsPack) => Promise<{ ok: boolean; savedToSql: boolean; errorCs?: string }>;
  persistConnectionJointPack: (pack: ConnectionJointNormPack) => Promise<{ ok: boolean; savedToSql: boolean; errorCs?: string }>;
  resetBundleToDefault: (systemId: string) => Promise<void>;
  resetAllLocalDrafts: () => void;
}

const initialDraft = loadLocalDraft();

export const useVerifiedCatalogStore = create<VerifiedCatalogStoreState>((set, get) => ({
  bundleOverrides: initialDraft.bundleOverrides ?? {},
  mountingNormsPack: initialDraft.mountingNormsPack ?? DEFAULT_MOUNTING_NORMS_PACK,
  connectionJointPack: initialDraft.connectionJointPack ?? DEFAULT_CONNECTION_JOINT_NORM_PACK,
  syncStatus: 'local_draft',
  lastSyncError: null,
  lastSyncedAt: null,

  getBundle: (systemId: string) => {
    const override = get().bundleOverrides[systemId];
    if (override) return override;
    return getCortizoSystemBundle(systemId);
  },

  getAllBundles: () => {
    const overrides = get().bundleOverrides;
    return CORTIZO_SYSTEM_BUNDLES.map((base) => overrides[base.id] ?? base);
  },

  setBundleDraft: (bundle: CortizoSystemBundle) => {
    const safeBundle =
      bundle.category === 'roof_elements'
        ? { ...bundle, verificationStatus: 'neovereno' as const, structuralAssessmentSupported: false }
        : bundle;
    set((state) => {
      const nextOverrides = { ...state.bundleOverrides, [safeBundle.id]: safeBundle };
      saveLocalDraft({
        bundleOverrides: nextOverrides,
        mountingNormsPack: state.mountingNormsPack,
        connectionJointPack: state.connectionJointPack,
      });
      return { bundleOverrides: nextOverrides };
    });
  },

  setMountingNormsPackDraft: (pack: MountingNormsPack) => {
    set((state) => {
      saveLocalDraft({
        bundleOverrides: { ...state.bundleOverrides },
        mountingNormsPack: pack,
        connectionJointPack: state.connectionJointPack,
      });
      return { mountingNormsPack: pack };
    });
  },

  setConnectionJointPackDraft: (pack: ConnectionJointNormPack) => {
    set((state) => {
      saveLocalDraft({
        bundleOverrides: { ...state.bundleOverrides },
        mountingNormsPack: state.mountingNormsPack,
        connectionJointPack: pack,
      });
      return { connectionJointPack: pack };
    });
  },

  loadFromSql: async () => {
    const signedIn = await isUserSignedInForSql();
    if (!signedIn) {
      set({ syncStatus: 'local_draft', lastSyncError: null });
      return;
    }
    set({ syncStatus: 'loading', lastSyncError: null });
    try {
      const rows = await listSqlCatalogRecords();
      const parsed = applyCatalogRecordOverrides(rows);
      const nextState: LocalDraftPayload = {
        bundleOverrides: { ...get().bundleOverrides, ...parsed.bundleOverrides },
        mountingNormsPack: parsed.mountingNormsPack ?? get().mountingNormsPack,
        connectionJointPack: parsed.connectionJointPack ?? get().connectionJointPack,
      };
      saveLocalDraft(nextState);
      set({
        ...nextState,
        syncStatus: 'synced_cloud_sql',
        lastSyncError:
          parsed.rejectedCount > 0
            ? `${parsed.rejectedCount} poškozených záznamů v Cloud SQL bylo ignorováno.`
            : null,
        lastSyncedAt: new Date().toISOString(),
      });
    } catch (err) {
      set({
        syncStatus: 'error',
        lastSyncError: err instanceof Error ? err.message : 'Chyba synchronizace Cloud SQL.',
      });
    }
  },

  persistBundle: async (bundle: CortizoSystemBundle) => {
    get().setBundleDraft(bundle);
    const signedIn = await isUserSignedInForSql();
    if (!signedIn) {
      set({ syncStatus: 'local_draft', lastSyncError: null });
      return { ok: true, savedToSql: false };
    }
    try {
      await saveSqlCatalogRecord({
        recordType: 'cortizo_bundle',
        recordKey: bundle.id,
        edition: bundle.catalog.catalogRevision ?? 'neovereno',
        verifiedBy: bundle.catalog.verifiedBy ?? '',
        verifiedAt: bundle.catalog.verifiedAt ?? '',
        payload: bundle,
      });
      set({
        syncStatus: 'synced_cloud_sql',
        lastSyncError: null,
        lastSyncedAt: new Date().toISOString(),
      });
      return { ok: true, savedToSql: true };
    } catch (err) {
      const errorCs = err instanceof Error ? err.message : 'Uložení do Cloud SQL selhalo.';
      set({ syncStatus: 'error', lastSyncError: errorCs });
      return { ok: false, savedToSql: false, errorCs };
    }
  },

  persistMountingPack: async (pack: MountingNormsPack) => {
    get().setMountingNormsPackDraft(pack);
    const signedIn = await isUserSignedInForSql();
    if (!signedIn) {
      set({ syncStatus: 'local_draft', lastSyncError: null });
      return { ok: true, savedToSql: false };
    }
    const firstVerified = pack.rules.find((r) => r.verificationStatus === 'verified');
    try {
      await saveSqlCatalogRecord({
        recordType: 'mounting_norms_pack',
        recordKey: pack.packId,
        edition: pack.edition,
        verifiedBy: firstVerified?.verifiedBy ?? '',
        verifiedAt: firstVerified?.verifiedAt ?? '',
        payload: pack,
      });
      set({
        syncStatus: 'synced_cloud_sql',
        lastSyncError: null,
        lastSyncedAt: new Date().toISOString(),
      });
      return { ok: true, savedToSql: true };
    } catch (err) {
      const errorCs = err instanceof Error ? err.message : 'Uložení norem do Cloud SQL selhalo.';
      set({ syncStatus: 'error', lastSyncError: errorCs });
      return { ok: false, savedToSql: false, errorCs };
    }
  },

  persistConnectionJointPack: async (pack: ConnectionJointNormPack) => {
    get().setConnectionJointPackDraft(pack);
    const signedIn = await isUserSignedInForSql();
    if (!signedIn) {
      set({ syncStatus: 'local_draft', lastSyncError: null });
      return { ok: true, savedToSql: false };
    }
    const firstVerified = pack.presets.find((p) => p.verificationStatus === 'verified');
    try {
      await saveSqlCatalogRecord({
        recordType: 'connection_joint_pack',
        recordKey: pack.packId,
        edition: pack.edition,
        verifiedBy: firstVerified?.verifiedBy ?? '',
        verifiedAt: firstVerified?.verifiedAt ?? '',
        payload: pack,
      });
      set({
        syncStatus: 'synced_cloud_sql',
        lastSyncError: null,
        lastSyncedAt: new Date().toISOString(),
      });
      return { ok: true, savedToSql: true };
    } catch (err) {
      const errorCs = err instanceof Error ? err.message : 'Uložení norem spáry do Cloud SQL selhalo.';
      set({ syncStatus: 'error', lastSyncError: errorCs });
      return { ok: false, savedToSql: false, errorCs };
    }
  },

  resetBundleToDefault: async (systemId: string) => {
    set((state) => {
      const nextOverrides = { ...state.bundleOverrides };
      delete nextOverrides[systemId];
      saveLocalDraft({
        bundleOverrides: nextOverrides,
        mountingNormsPack: state.mountingNormsPack,
        connectionJointPack: state.connectionJointPack,
      });
      return { bundleOverrides: nextOverrides };
    });
    const signedIn = await isUserSignedInForSql();
    if (signedIn) {
      await deleteSqlCatalogRecord('cortizo_bundle', systemId).catch(() => false);
    }
  },

  resetAllLocalDrafts: () => {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(LOCAL_DRAFT_STORAGE_KEY);
    }
    set({
      bundleOverrides: {},
      mountingNormsPack: DEFAULT_MOUNTING_NORMS_PACK,
      connectionJointPack: DEFAULT_CONNECTION_JOINT_NORM_PACK,
      syncStatus: 'local_draft',
      lastSyncError: null,
    });
  },
}));

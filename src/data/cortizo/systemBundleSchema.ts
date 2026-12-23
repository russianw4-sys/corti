import { z } from 'zod';

/**
 * Jednotné schéma datového balíku systému Cortizo.
 * Striktní pravidla:
 * - Žádná hodnota, kód profilu ani příslušenství se nesmí vymýšlet ani přebírat z jiného systému.
 * - Každý údaj nese původ: název katalogu, revizi, stranu a kdo jej ručně ověřil.
 * - Chybějící údaj je vždy `null` / `status: 'missing'`.
 * - Systém je použitelný pro výrobu až po ručním ověření (`verificationStatus: 'overeno'`).
 * - Statiku střešních prvků aplikace neposuzuje ani neschvaluje (`structuralAssessmentSupported: false`).
 */

export const SYSTEM_CATEGORIES = [
  'sliding',
  'doors',
  'windows',
  'fanlights',
  'roof_elements',
] as const;

export type CortizoSystemCategory = (typeof SYSTEM_CATEGORIES)[number];

export const SYSTEM_CATEGORY_LABELS_CS: Readonly<Record<CortizoSystemCategory, string>> = {
  sliding: 'Posuvné',
  doors: 'Dveře',
  windows: 'Okna',
  fanlights: 'Světlíkové profily',
  roof_elements: 'Střešní prvky',
};

export const BUNDLE_VERIFICATION_STATUSES = ['neovereno', 'overeno'] as const;
export type BundleVerificationStatus = (typeof BUNDLE_VERIFICATION_STATUSES)[number];

export const ITEM_PROVENANCE_STATUSES = ['missing', 'needs_review', 'verified'] as const;
export type ItemProvenanceStatus = (typeof ITEM_PROVENANCE_STATUSES)[number];

export const BLOCKED_PRODUCTION_OUTPUTS = [
  'cutting_plan',
  'glass_order',
  'bom',
  'gcode',
] as const;
export type BlockedProductionOutput = (typeof BLOCKED_PRODUCTION_OUTPUTS)[number];

export const BLOCKED_OUTPUT_LABELS_CS: Readonly<Record<BlockedProductionOutput, string>> = {
  cutting_plan: 'Nářezový plán',
  glass_order: 'Objednávka skel',
  bom: 'Seznam materiálu (BOM)',
  gcode: 'G-kód / CNC',
};

export const catalogProvenanceSchema = z
  .object({
    catalogName: z.string().min(1).nullable(),
    catalogRevision: z.string().min(1).nullable(),
    page: z.number().int().min(1).nullable(),
    verifiedBy: z.string().min(1).nullable(),
    verifiedAt: z.string().min(1).nullable(),
    status: z.enum(ITEM_PROVENANCE_STATUSES),
    note: z.string(),
  })
  .strict();

export type CatalogProvenance = z.infer<typeof catalogProvenanceSchema>;

export function createMissingProvenance(note = 'Údaj chybí — čeká na ruční zadání z katalogu Cortizo.'): CatalogProvenance {
  return {
    catalogName: null,
    catalogRevision: null,
    page: null,
    verifiedBy: null,
    verifiedAt: null,
    status: 'missing',
    note,
  };
}

export function createTrackedFieldSchema<T extends z.ZodTypeAny>(valueSchema: T) {
  return z
    .object({
      value: valueSchema.nullable(),
      provenance: catalogProvenanceSchema,
    })
    .strict();
}

export const trackedCodeItemSchema = z
  .object({
    key: z.string().min(1),
    labelCs: z.string().min(1),
    code: z.string().min(1).nullable(),
    spec: z.string().nullable().optional(),
    unit: z.string().nullable().optional(),
    provenance: catalogProvenanceSchema,
  })
  .strict();

export type TrackedCodeItem = z.infer<typeof trackedCodeItemSchema>;

export const glazingTableRowSchema = z
  .object({
    id: z.string().min(1),
    glassThicknessMinMm: z.number().finite().positive().nullable(),
    glassThicknessMaxMm: z.number().finite().positive().nullable(),
    glazingBeadCode: z.string().min(1).nullable(),
    outerGasketCode: z.string().min(1).nullable(),
    innerGasketCode: z.string().min(1).nullable(),
    settingBlockCode: z.string().min(1).nullable(),
    provenance: catalogProvenanceSchema,
  })
  .strict();

export type GlazingTableRow = z.infer<typeof glazingTableRowSchema>;

export const cutAngleEntrySchema = z
  .object({
    jointKind: z.string().min(1),
    labelCs: z.string().min(1),
    angleStartDeg: z.number().finite().nullable(),
    angleEndDeg: z.number().finite().nullable(),
    deductionMm: z.number().finite().nullable(),
    provenance: catalogProvenanceSchema,
  })
  .strict();

export type CutAngleEntry = z.infer<typeof cutAngleEntrySchema>;

export const systemBundleSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: z.string().min(1).regex(/^[a-z0-9_]+$/),
    name: z.string().min(1),
    category: z.enum(SYSTEM_CATEGORIES),
    variant: z.string().nullable(),
    familyId: z.string().min(1).nullable(),
    verificationStatus: z.enum(BUNDLE_VERIFICATION_STATUSES),
    structuralAssessmentSupported: z.boolean(),
    allowanceSetRef: z.string().min(1).nullable(),
    systemDefRef: z.string().min(1).nullable(),
    catalog: catalogProvenanceSchema,
    profiles: z.array(trackedCodeItemSchema),
    cutAnglesAndDeductions: z.array(cutAngleEntrySchema),
    glazingTable: z.array(glazingTableRowSchema),
    gaskets: z.array(trackedCodeItemSchema),
    brushes: z.array(trackedCodeItemSchema),
    hardware: z.array(trackedCodeItemSchema),
    cornerCleatsAndConnectors: z.array(trackedCodeItemSchema),
    fasteners: z.array(trackedCodeItemSchema),
    settingBlocks: z.array(trackedCodeItemSchema),
    drainage: z.array(trackedCodeItemSchema),
    mullionsAndTransoms: z.array(trackedCodeItemSchema),
    limits: z
      .object({
        maxSashWidthMm: createTrackedFieldSchema(z.number().finite().positive()),
        maxSashHeightMm: createTrackedFieldSchema(z.number().finite().positive()),
        maxSashWeightKg: createTrackedFieldSchema(z.number().finite().positive()),
        maxGlassAreaM2: createTrackedFieldSchema(z.number().finite().positive()),
      })
      .strict(),
    barLengthsMm: createTrackedFieldSchema(z.array(z.number().finite().positive())),
  })
  .strict();

export type CortizoSystemBundle = z.infer<typeof systemBundleSchema>;

export interface MissingFieldDescriptor {
  readonly path: string;
  readonly labelCs: string;
  readonly reason: 'missing' | 'unverified' | 'missing_provenance';
}

export interface SystemBundleReadinessReport {
  readonly systemId: string;
  readonly systemName: string;
  readonly category: CortizoSystemCategory;
  readonly verificationStatus: BundleVerificationStatus;
  readonly structuralAssessmentSupported: boolean;
  readonly readyForProduction: boolean;
  readonly blockedOutputs: readonly BlockedProductionOutput[];
  readonly missingFields: readonly MissingFieldDescriptor[];
  readonly summaryCs: string;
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

export function hasCompleteProvenance(prov: CatalogProvenance): boolean {
  if (!prov.catalogName || !prov.catalogRevision || prov.page === null) return false;
  if (!prov.verifiedBy || !prov.verifiedAt) return false;
  if (FORBIDDEN_VERIFIERS.has(prov.verifiedBy.trim().toLowerCase())) return false;
  return prov.status === 'verified';
}

function checkCodeItems(
  section: string,
  items: readonly TrackedCodeItem[],
  out: MissingFieldDescriptor[],
): void {
  if (items.length === 0) {
    out.push({ path: section, labelCs: `Sekce ${section} nemá žádné položky`, reason: 'missing' });
    return;
  }
  for (const item of items) {
    if (!item.code || item.provenance.status === 'missing') {
      out.push({
        path: `${section}.${item.key}`,
        labelCs: `${item.labelCs} (kód chybí)`,
        reason: 'missing',
      });
    } else if (!hasCompleteProvenance(item.provenance)) {
      out.push({
        path: `${section}.${item.key}`,
        labelCs: `${item.labelCs} (neúplné ověření / zdroj)`,
        reason: item.provenance.status === 'verified' ? 'missing_provenance' : 'unverified',
      });
    }
  }
}

/**
 * Striktně vyhodnotí, zda je datový balík systému připraven pro výrobu.
 * Bez kompletního ručního ověření jsou vždy blokovány všechny 4 výstupy:
 * nářezový plán, objednávka skel, seznam materiálu (BOM) i G-kód.
 */
export function evaluateSystemBundleReadiness(
  bundle: CortizoSystemBundle,
): SystemBundleReadinessReport {
  const missing: MissingFieldDescriptor[] = [];

  if (bundle.category === 'roof_elements') {
    missing.push({
      path: 'category',
      labelCs: 'Střešní prvky: zatím prázdná kategorie (aplikace statiku neposuzuje ani neschvaluje)',
      reason: 'missing',
    });
  }

  if (bundle.verificationStatus !== 'overeno') {
    missing.push({
      path: 'verificationStatus',
      labelCs: 'Systém není ručně ověřen (stav: neověřeno)',
      reason: 'unverified',
    });
  }

  if (!hasCompleteProvenance(bundle.catalog)) {
    missing.push({
      path: 'catalog',
      labelCs: 'Chybí metadata katalogu (název, revize, strana, kdo a kdy ověřil)',
      reason: 'missing_provenance',
    });
  }

  checkCodeItems('profiles', bundle.profiles, missing);
  checkCodeItems('gaskets', bundle.gaskets, missing);
  checkCodeItems('brushes', bundle.brushes, missing);
  checkCodeItems('hardware', bundle.hardware, missing);
  checkCodeItems('cornerCleatsAndConnectors', bundle.cornerCleatsAndConnectors, missing);
  checkCodeItems('fasteners', bundle.fasteners, missing);
  checkCodeItems('settingBlocks', bundle.settingBlocks, missing);
  checkCodeItems('drainage', bundle.drainage, missing);
  checkCodeItems('mullionsAndTransoms', bundle.mullionsAndTransoms, missing);

  if (bundle.cutAnglesAndDeductions.length === 0) {
    missing.push({
      path: 'cutAnglesAndDeductions',
      labelCs: 'Řezné odpočty a úhly chybí',
      reason: 'missing',
    });
  } else {
    for (const entry of bundle.cutAnglesAndDeductions) {
      if (
        entry.angleStartDeg === null ||
        entry.angleEndDeg === null ||
        entry.deductionMm === null ||
        entry.provenance.status === 'missing'
      ) {
        missing.push({
          path: `cutAnglesAndDeductions.${entry.jointKind}`,
          labelCs: `${entry.labelCs} (úhel/odpočet chybí)`,
          reason: 'missing',
        });
      } else if (!hasCompleteProvenance(entry.provenance)) {
        missing.push({
          path: `cutAnglesAndDeductions.${entry.jointKind}`,
          labelCs: `${entry.labelCs} (neověřeno)`,
          reason: 'unverified',
        });
      }
    }
  }

  if (bundle.glazingTable.length === 0) {
    missing.push({
      path: 'glazingTable',
      labelCs: 'Zasklívací tabulka (tloušťka skla → lišta + těsnění) chybí',
      reason: 'missing',
    });
  } else {
    for (const row of bundle.glazingTable) {
      if (
        row.glassThicknessMinMm === null ||
        row.glassThicknessMaxMm === null ||
        !row.glazingBeadCode ||
        !row.outerGasketCode ||
        !row.innerGasketCode ||
        row.provenance.status === 'missing'
      ) {
        missing.push({
          path: `glazingTable.${row.id}`,
          labelCs: `Zasklívací tabulka (${row.id}) nemá kompletní kódy`,
          reason: 'missing',
        });
      } else if (!hasCompleteProvenance(row.provenance)) {
        missing.push({
          path: `glazingTable.${row.id}`,
          labelCs: `Zasklívací tabulka (${row.id}) není ověřena`,
          reason: 'unverified',
        });
      }
    }
  }

  const limitEntries: ReadonlyArray<readonly [string, string, { value: number | null; provenance: CatalogProvenance }]> = [
    ['limits.maxSashWidthMm', 'Maximální šířka křídla', bundle.limits.maxSashWidthMm],
    ['limits.maxSashHeightMm', 'Maximální výška křídla', bundle.limits.maxSashHeightMm],
    ['limits.maxSashWeightKg', 'Maximální hmotnost křídla', bundle.limits.maxSashWeightKg],
    ['limits.maxGlassAreaM2', 'Maximální plocha skla', bundle.limits.maxGlassAreaM2],
  ];
  for (const [p, labelCs, field] of limitEntries) {
    if (field.value === null || field.provenance.status === 'missing') {
      missing.push({ path: p, labelCs: `${labelCs} chybí`, reason: 'missing' });
    } else if (!hasCompleteProvenance(field.provenance)) {
      missing.push({ path: p, labelCs: `${labelCs} není ověřena`, reason: 'unverified' });
    }
  }

  if (
    !bundle.barLengthsMm.value ||
    bundle.barLengthsMm.value.length === 0 ||
    bundle.barLengthsMm.provenance.status === 'missing'
  ) {
    missing.push({ path: 'barLengthsMm', labelCs: 'Délky tyčí chybí', reason: 'missing' });
  } else if (!hasCompleteProvenance(bundle.barLengthsMm.provenance)) {
    missing.push({ path: 'barLengthsMm', labelCs: 'Délky tyčí nejsou ověřeny', reason: 'unverified' });
  }

  const readyForProduction = missing.length === 0 && bundle.verificationStatus === 'overeno';
  const blockedOutputs: readonly BlockedProductionOutput[] = readyForProduction
    ? []
    : [...BLOCKED_PRODUCTION_OUTPUTS];

  return {
    systemId: bundle.id,
    systemName: bundle.name,
    category: bundle.category,
    verificationStatus: bundle.verificationStatus,
    structuralAssessmentSupported: bundle.structuralAssessmentSupported,
    readyForProduction,
    blockedOutputs,
    missingFields: missing,
    summaryCs: readyForProduction
      ? `Systém ${bundle.name} je ručně ověřen a připraven pro výrobu.`
      : `Systém ${bundle.name} má stav „neověřeno“. Zablokováno: ${blockedOutputs.map((o) => BLOCKED_OUTPUT_LABELS_CS[o]).join(', ')}. Chybí/neověřeno: ${missing.length} položek.`,
  };
}

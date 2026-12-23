import {
  createMissingProvenance,
  type CortizoSystemBundle,
  type CortizoSystemCategory,
  type TrackedCodeItem,
} from './systemBundleSchema';

/**
 * Centrální registr všech požadovaných systémů Cortizo (každá varianta zvlášť).
 * Žádné číslo, kód profilu ani příslušenství není vymyšleno ani převzato z jiného systému.
 * Všechny systémy jsou výhradně ve stavu „neověřeno“ (chybějící údaje = `null` / `missing`).
 */

function missingItem(key: string, labelCs: string, unit: string | null = null): TrackedCodeItem {
  return {
    key,
    labelCs,
    code: null,
    spec: null,
    unit,
    provenance: createMissingProvenance(),
  };
}

function buildEmptyBundle(spec: {
  id: string;
  name: string;
  category: CortizoSystemCategory;
  variant: string | null;
  familyId: string | null;
  includeSash?: boolean;
  includeSliding?: boolean;
  includeDoorThreshold?: boolean;
}): CortizoSystemBundle {
  const profiles: TrackedCodeItem[] = [missingItem('frame', 'Obvodový rám', 'mm')];
  if (spec.includeSash !== false) {
    profiles.push(missingItem('sash', 'Křídlo', 'mm'));
  }
  profiles.push(missingItem('glazing_bead', 'Zasklívací lišta', 'mm'));
  if (spec.includeSliding) {
    profiles.push(missingItem('guide_rail', 'Vodicí kolejnice', 'mm'));
    profiles.push(missingItem('interlock', 'Středový zámkový profil (labyrint)', 'mm'));
    profiles.push(missingItem('stop', 'Dorazový profil', 'mm'));
  }
  if (spec.includeDoorThreshold) {
    profiles.push(missingItem('threshold', 'Dveřní práh', 'mm'));
  }

  return {
    schemaVersion: 1,
    id: spec.id,
    name: spec.name,
    category: spec.category,
    variant: spec.variant,
    familyId: spec.familyId,
    verificationStatus: 'neovereno',
    structuralAssessmentSupported: false,
    allowanceSetRef: `systems/${spec.id}/allowances.yaml`,
    systemDefRef: `systems/${spec.id}/system.yaml`,
    catalog: createMissingProvenance('Čeká na vložení oficiálního katalogu Cortizo a ruční ověření.'),
    profiles,
    cutAnglesAndDeductions: [
      {
        jointKind: 'frame_corner',
        labelCs: 'Roh rámu (úhel a řezný odpočet)',
        angleStartDeg: null,
        angleEndDeg: null,
        deductionMm: null,
        provenance: createMissingProvenance(),
      },
      ...(spec.includeSash !== false
        ? [
            {
              jointKind: 'sash_corner',
              labelCs: 'Roh křídla (úhel a řezný odpočet)',
              angleStartDeg: null,
              angleEndDeg: null,
              deductionMm: null,
              provenance: createMissingProvenance(),
            },
          ]
        : []),
      {
        jointKind: 'glazing_bead_cut',
        labelCs: 'Zasklívací lišta (úhel a řezný odpočet)',
        angleStartDeg: null,
        angleEndDeg: null,
        deductionMm: null,
        provenance: createMissingProvenance(),
      },
    ],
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
    gaskets: [
      missingItem('outer_glazing_gasket', 'Vnější zasklívací guma', 'm'),
      missingItem('inner_glazing_gasket', 'Vnitřní zasklívací guma', 'm'),
      missingItem('stop_gasket', 'Dorazové / středové těsnění', 'm'),
    ],
    brushes: [
      missingItem('brush_seal', 'Těsnicí kartáček', 'm'),
    ],
    hardware: [
      missingItem('primary_hardware', 'Hlavní kování / mechanismus', 'set'),
    ],
    cornerCleatsAndConnectors: [
      missingItem('frame_corner_cleat', 'Rohovník rámu', 'pcs'),
      missingItem('alignment_corner', 'Vyrovnávací roh / spojka', 'pcs'),
    ],
    fasteners: [
      missingItem('assembly_screws', 'Spojovací materiál (šrouby / nýty)', 'pcs'),
    ],
    settingBlocks: [
      missingItem('bearing_block', 'Nosná podložka pod sklo', 'pcs'),
      missingItem('distance_block', 'Distanční podložka pod sklo', 'pcs'),
    ],
    drainage: [
      missingItem('drainage_cap', 'Krytka odvodnění', 'pcs'),
      missingItem('drainage_slot_spec', 'Specifikace odvodňovacích drážek', 'mm'),
    ],
    mullionsAndTransoms: [
      missingItem('mullion', 'Sloupek', 'mm'),
      missingItem('transom', 'Příčník', 'mm'),
    ],
    limits: {
      maxSashWidthMm: { value: null, provenance: createMissingProvenance() },
      maxSashHeightMm: { value: null, provenance: createMissingProvenance() },
      maxSashWeightKg: { value: null, provenance: createMissingProvenance() },
      maxGlassAreaM2: { value: null, provenance: createMissingProvenance() },
    },
    barLengthsMm: { value: null, provenance: createMissingProvenance() },
  };
}

export const CORTIZO_SYSTEM_BUNDLES: readonly CortizoSystemBundle[] = [
  // Posuvné
  buildEmptyBundle({
    id: 'cor_vision',
    name: 'Cor Vision — Minimalistický posuvný systém',
    category: 'sliding',
    variant: 'minimalist_sliding',
    familyId: 'sliding_panoramic',
    includeSliding: true,
  }),
  buildEmptyBundle({
    id: 'cor2000_corredera_perimetral',
    name: '2000 Corredera Perimetral',
    category: 'sliding',
    variant: 'perimetral',
    familyId: 'sliding',
    includeSliding: true,
  }),
  buildEmptyBundle({
    id: 'cor4200',
    name: '4200 Corredera',
    category: 'sliding',
    variant: 'standard',
    familyId: 'sliding',
    includeSliding: true,
  }),

  // Dveře
  buildEmptyBundle({
    id: 'puerta_millennium_2000',
    name: 'Puerta Millennium 2000',
    category: 'doors',
    variant: 'standard',
    familyId: 'door_hinged',
    includeDoorThreshold: true,
  }),

  // Okna
  buildEmptyBundle({
    id: 'cor2000',
    name: 'COR 2000',
    category: 'windows',
    variant: 'standard',
    familyId: 'window_turn_tilt',
  }),
  buildEmptyBundle({
    id: 'cor60',
    name: 'COR 60',
    category: 'windows',
    variant: 'standard',
    familyId: 'window_turn_tilt',
  }),
  buildEmptyBundle({
    id: 'cor70',
    name: 'COR 70',
    category: 'windows',
    variant: 'standard',
    familyId: 'window_turn_tilt',
  }),
  buildEmptyBundle({
    id: 'cor70_industrial',
    name: 'COR 70 Industrial',
    category: 'windows',
    variant: 'industrial',
    familyId: 'window_turn_tilt',
  }),
  buildEmptyBundle({
    id: 'cor70_industrial_hidden_sash',
    name: 'COR 70 Industrial — skryté křídlo',
    category: 'windows',
    variant: 'industrial_hidden_sash',
    familyId: 'window_turn_tilt',
  }),

  // Světlíkové profily
  buildEmptyBundle({
    id: 'cor2000_fanlight',
    name: 'COR 2000 — světlíkové profily',
    category: 'fanlights',
    variant: 'fanlight',
    familyId: 'window_fixed',
    includeSash: false,
  }),
  buildEmptyBundle({
    id: 'cor60_fanlight',
    name: 'COR 60 — světlíkové profily',
    category: 'fanlights',
    variant: 'fanlight',
    familyId: 'window_fixed',
    includeSash: false,
  }),
  buildEmptyBundle({
    id: 'cor70_fanlight',
    name: 'COR 70 — světlíkové profily',
    category: 'fanlights',
    variant: 'fanlight',
    familyId: 'window_fixed',
    includeSash: false,
  }),
  buildEmptyBundle({
    id: 'cor70_industrial_fanlight',
    name: 'COR 70 Industrial — světlíkové profily',
    category: 'fanlights',
    variant: 'fanlight',
    familyId: 'window_fixed',
    includeSash: false,
  }),
];

/**
 * Kategorie Střešní prvky — záměrně prázdná.
 * Statiku střešních prvků aplikace neposuzuje ani neschvaluje.
 */
export const ROOF_ELEMENTS_CATEGORY_META = {
  category: 'roof_elements' as const,
  labelCs: 'Střešní prvky',
  systems: [] as readonly CortizoSystemBundle[],
  structuralAssessmentSupported: false,
  noticeCs:
    'Kategorie střešních prvků je zatím prázdná. Statiku střešních prvků aplikace neposuzuje ani neschvaluje.',
} as const;

export const CORTIZO_SYSTEM_BUNDLES_BY_ID: Readonly<Record<string, CortizoSystemBundle>> =
  Object.fromEntries(CORTIZO_SYSTEM_BUNDLES.map((b) => [b.id, b]));

export function getCortizoSystemBundle(systemId: string): CortizoSystemBundle | null {
  return CORTIZO_SYSTEM_BUNDLES_BY_ID[systemId] ?? null;
}

export function getCortizoSystemBundlesByCategory(
  category: CortizoSystemCategory,
): readonly CortizoSystemBundle[] {
  if (category === 'roof_elements') return [];
  return CORTIZO_SYSTEM_BUNDLES.filter((b) => b.category === category);
}

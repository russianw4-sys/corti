import fs from 'node:fs';
import path from 'node:path';
import {
  CORTIZO_SYSTEM_BUNDLES,
} from '../src/data/cortizo/systemBundleCatalog';
import type { CortizoSystemBundle } from '../src/data/cortizo/systemBundleSchema';

/**
 * Deterministicky vygeneruje:
 * - `systems/<id>/bundle.yaml` pro všech 12 požadovaných variant Cortizo (vše `null` / `missing` / `neovereno`)
 * - `systems/<id>/system.yaml` a `allowances.yaml` jen pokud ještě neexistují (stávající `cor4600`, `cor70evo`, `cor2000`, `cor4200`, `cor60` zůstávají nedotčené).
 */

function yamlVal(v: unknown): string {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'boolean' || typeof v === 'number') return String(v);
  if (typeof v === 'string') return JSON.stringify(v);
  if (Array.isArray(v)) {
    if (v.length === 0) return '[]';
    return `[${v.map(yamlVal).join(', ')}]`;
  }
  return JSON.stringify(v);
}

function toYaml(value: unknown, indent = 0): string {
  const pad = ' '.repeat(indent);
  if (value === null || value === undefined) return 'null';
  if (typeof value !== 'object') return yamlVal(value);
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    return value
      .map((item) => {
        if (item !== null && typeof item === 'object' && !Array.isArray(item)) {
          const entries = Object.entries(item as Record<string, unknown>);
          return entries
            .map(([k, v], idx) => {
              const prefix = idx === 0 ? `${pad}- ` : `${pad}  `;
              if (v !== null && typeof v === 'object' && (!Array.isArray(v) || v.length > 0)) {
                if (Array.isArray(v)) {
                  return `${prefix}${k}:\n${toYaml(v, indent + 4)}`;
                }
                const nested = Object.keys(v as Record<string, unknown>).length === 0
                  ? '{}'
                  : `\n${toYaml(v, indent + 4)}`;
                return `${prefix}${k}:${nested === '{}' ? ' {}' : nested}`;
              }
              return `${prefix}${k}: ${yamlVal(v)}`;
            })
            .join('\n');
        }
        return `${pad}- ${yamlVal(item)}`;
      })
      .join('\n');
  }
  return Object.entries(value as Record<string, unknown>)
    .map(([k, v]) => {
      if (v !== null && typeof v === 'object') {
        if (Array.isArray(v)) {
          return v.length === 0 ? `${pad}${k}: []` : `${pad}${k}:\n${toYaml(v, indent + 2)}`;
        }
        const keys = Object.keys(v as Record<string, unknown>);
        return keys.length === 0 ? `${pad}${k}: {}` : `${pad}${k}:\n${toYaml(v, indent + 2)}`;
      }
      return `${pad}${k}: ${yamlVal(v)}`;
    })
    .join('\n');
}

function buildSystemYaml(bundle: CortizoSystemBundle): string {
  const family = bundle.familyId ?? 'window_turn_tilt';
  const profileRoles: Record<string, unknown[]> = {
    frame: [
      {
        code: null,
        usage: `obvodový rám — kód doplnit z katalogu ${bundle.name}`,
        side: 'both',
        cutOrientation: 'outer_up',
        requiredFaceRefs: ['REF_MITER_OUTER'],
        note: 'Hodnota chybí — čeká na oficiální katalog Cortizo.',
      },
    ],
    glazing_bead: [
      {
        code: null,
        usage: `zasklívací lišta — kód doplnit z katalogu ${bundle.name}`,
        side: 'inner',
        cutOrientation: 'outer_up',
        requiredFaceRefs: ['REF_GLAZING_BASE'],
        note: 'Hodnota chybí.',
      },
    ],
  };

  if (family !== 'window_fixed') {
    profileRoles.sash = [
      {
        code: null,
        usage: `křídlo — kód doplnit z katalogu ${bundle.name}`,
        side: 'both',
        cutOrientation: 'outer_up',
        requiredFaceRefs: ['REF_MITER_OUTER'],
        note: 'Hodnota chybí.',
      },
    ];
  }
  if (family === 'sliding') {
    profileRoles.guide_rail = [{ code: null, usage: 'vodicí kolejnice', side: 'inner', cutOrientation: 'outer_up', requiredFaceRefs: ['REF_RAIL_AXIS'], note: 'Hodnota chybí.' }];
    profileRoles.interlock = [{ code: null, usage: 'středový zámkový profil', side: 'inner', cutOrientation: 'outer_up', requiredFaceRefs: ['REF_INTERLOCK'], note: 'Hodnota chybí.' }];
    profileRoles.stop = [{ code: null, usage: 'dorazový profil', side: 'inner', cutOrientation: 'outer_up', requiredFaceRefs: ['REF_STOP'], note: 'Hodnota chybí.' }];
    profileRoles.brush_seal = [{ code: null, usage: 'těsnicí kartáček', side: 'inner', cutOrientation: 'outer_up', requiredFaceRefs: ['REF_BRUSH_GROOVE'], note: 'Hodnota chybí.' }];
  }
  if (family === 'door_hinged') {
    profileRoles.threshold = [{ code: null, usage: 'dveřní práh', side: 'inner', cutOrientation: 'outer_up', requiredFaceRefs: ['REF_THRESHOLD_TOP'], note: 'Hodnota chybí.' }];
  }

  return `${toYaml({
    schemaVersion: 3,
    id: bundle.id,
    name: bundle.name,
    family,
    variant: bundle.variant,
    version: '0.0.0-template',
    isFixture: false,
    catalogStatus: 'unverified_awaiting_catalog',
    purposeNote: `Samostatný datový balík systému ${bundle.name}. Veškeré údaje doplnit ručně z oficiálního katalogu Cortizo — do té doby stav neověřeno.`,
    source: { document: null, pages: [], hash: null },
    frameDepth_mm: null,
    sashDepth_mm: null,
    profileRoles,
    allowanceSetRef: `systems/${bundle.id}/allowances.yaml`,
    stockLength_mm: { value: null, source: { document: null, pages: [], hash: null }, note: 'Doplnit z katalogu.' },
    sawKerf_mm: { value: null, source: { document: null, pages: [], hash: null }, note: 'Doplnit dle pily.' },
    constraints: {
      minWidth_mm: null,
      maxWidth_mm: null,
      minHeight_mm: null,
      maxHeight_mm: null,
      minSashWidth_mm: null,
      maxSashWidth_mm: null,
      minSashHeight_mm: null,
      maxSashHeight_mm: null,
      maxSashWeight_kg: null,
      maxGlassArea_m2: null,
      maxGlassWidth_mm: null,
      maxGlassHeight_mm: null,
      minGlassThickness_mm: null,
      maxGlassThickness_mm: null,
    },
    expressions: {},
    joints: [],
    meta: { migratedFrom: null, migratedAt: null },
  })}\n`;
}

function buildAllowancesYaml(bundle: CortizoSystemBundle): string {
  const family = bundle.familyId ?? 'window_turn_tilt';
  const baseSlots = [
    'glazing.edge_clearance',
    'glass.bite',
    'glass.size_tolerance',
    'bead.length_reduction',
    'mitre.cut_compensation',
    'stock.length',
    'saw.kerf',
    'cut.tolerance_length',
    'cut.tolerance_angle',
    'limit.max_dimension',
  ];
  const familySlots =
    family === 'window_fixed'
      ? baseSlots
      : family === 'sliding'
        ? [
            'sash.clearance',
            'sliding.carriage_height',
            'sliding.interlock_overlap',
            'sliding.rail_clearance',
            ...baseSlots,
            'limit.max_sash_weight',
          ]
        : ['sash.clearance', 'sash.overlap', ...baseSlots, 'limit.max_sash_weight'];

  const emptySource = { document: null, page: null, figure_or_table: null, fileHash: null };
  return `${toYaml({
    schemaVersion: 2,
    systemId: bundle.id,
    systemName: bundle.name,
    isFixture: false,
    fixtureWarning: null,
    profileMaxWidthHint_mm: null,
    rounding: {
      cutLength: { step: null, mode: null, unit: 'mm', source: emptySource, note: 'Doplnit pravidlo zaokrouhlení.' },
      cutAngle_deg: { step: null, mode: null, unit: 'deg', source: emptySource, note: 'Doplnit pravidlo zaokrouhlení.' },
      glassSize: { step: null, mode: null, unit: 'mm', source: emptySource, note: 'Doplnit pravidlo zaokrouhlení.' },
    },
    entries: familySlots.map((slotId) => ({
      slotId,
      side: slotId === 'sliding.carriage_height' ? 'bottom' : 'all',
      value: null,
      applicability: {},
      provenance: {
        status: 'missing',
        source: emptySource,
        enteredBy: null,
        enteredAt: null,
        overrideBy: null,
        note: `Čeká na katalog ${bundle.name}.`,
      },
    })),
    meta: { migratedFrom: null, migratedAt: null },
  })}\n`;
}

const systemsRoot = path.resolve(process.cwd(), 'systems');
let createdDirs = 0;
let writtenBundles = 0;

for (const bundle of CORTIZO_SYSTEM_BUNDLES) {
  const dir = path.join(systemsRoot, bundle.id);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    createdDirs += 1;
  }
  const sysPath = path.join(dir, 'system.yaml');
  if (!fs.existsSync(sysPath)) {
    fs.writeFileSync(sysPath, buildSystemYaml(bundle), 'utf8');
  }
  const allowPath = path.join(dir, 'allowances.yaml');
  if (!fs.existsSync(allowPath)) {
    fs.writeFileSync(allowPath, buildAllowancesYaml(bundle), 'utf8');
  }
  const bundlePath = path.join(dir, 'bundle.yaml');
  fs.writeFileSync(bundlePath, `${toYaml(bundle)}\n`, 'utf8');
  writtenBundles += 1;
}

console.log(`Scaffolded ${writtenBundles} bundle.yaml files (${createdDirs} new system directories).`);

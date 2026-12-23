import type { ProductionOutputAccessDecision } from '../../data/allowances/productionGate';

export const CRM_STAGE_ORDER = [
  'poptavka',
  'zamereni',
  'nabidka',
  'schvaleno',
  'vyroba',
  'montaz',
  'archiv',
  'zamitnuto',
] as const;

export type CrmDealStage = (typeof CRM_STAGE_ORDER)[number];

export const CRM_CUSTOMER_TYPES = ['b2b', 'b2c', 'developer'] as const;
export type CrmCustomerType = (typeof CRM_CUSTOMER_TYPES)[number];

export const CRM_ACTIVITY_KINDS = [
  'call',
  'email',
  'survey',
  'quote',
  'meeting',
  'service',
] as const;
export type CrmActivityKind = (typeof CRM_ACTIVITY_KINDS)[number];

export const CRM_EXTERNAL_PROVIDERS = [
  'raynet',
  'pipedrive',
  'hubspot',
  'pohoda',
  'custom',
] as const;
export type CrmExternalProvider = (typeof CRM_EXTERNAL_PROVIDERS)[number];

export interface CrmCustomerRecord {
  readonly id: number;
  readonly name: string;
  readonly company: string;
  readonly ico: string;
  readonly dic: string;
  readonly email: string;
  readonly phone: string;
  readonly address: string;
  readonly customerType: CrmCustomerType;
  readonly externalCrmId: string;
  readonly notes: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CrmDealRecord {
  readonly id: number;
  readonly customerId: number | null;
  readonly title: string;
  readonly stage: CrmDealStage;
  readonly cortizoSystemId: string;
  readonly normEdition: string;
  readonly quoteNumber: string;
  readonly valueExclVatCzk: number;
  readonly valueInclVatCzk: number;
  readonly marginPercent: number;
  readonly vatPercent: number;
  readonly currency: 'CZK' | 'EUR';
  readonly expectedCloseDate: string;
  readonly paramsJson: string;
  readonly jointCheckSummary: string;
  readonly productionReady: boolean;
  readonly externalDealId: string;
  readonly notes: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CrmActivityRecord {
  readonly id: number;
  readonly customerId: number | null;
  readonly dealId: number | null;
  readonly kind: CrmActivityKind;
  readonly summary: string;
  readonly dueDate: string;
  readonly completed: boolean;
  readonly createdAt: string;
}

export interface CrmWebhookConfigView {
  readonly provider: CrmExternalProvider;
  readonly webhookUrl: string;
  readonly authHeaderName: string;
  readonly hasAuthToken: boolean;
  readonly authTokenPreview: string;
  readonly enabled: boolean;
  readonly lastSyncAt: string;
  readonly lastSyncStatus: string;
  readonly updatedAt: string;
}

export const CRM_STAGE_META: Readonly<
  Record<
    CrmDealStage,
    {
      readonly labelCs: string;
      readonly shortCs: string;
      readonly badgeClass: string;
      readonly isActivePipeline: boolean;
    }
  >
> = {
  poptavka: {
    labelCs: '1. Poptávka',
    shortCs: 'Poptávka',
    badgeClass: 'border-[#64748b]/50 bg-[#1e293b] text-[#cbd5e1]',
    isActivePipeline: true,
  },
  zamereni: {
    labelCs: '2. Zaměření (stavba)',
    shortCs: 'Zaměření',
    badgeClass: 'border-[#38bdf8]/50 bg-[#0c2436] text-[#7dd3fc]',
    isActivePipeline: true,
  },
  nabidka: {
    labelCs: '3. Nabídka / PDF',
    shortCs: 'Nabídka',
    badgeClass: 'border-[#0098ff]/60 bg-[#102642] text-[#60a5fa]',
    isActivePipeline: true,
  },
  schvaleno: {
    labelCs: '4. Schváleno klientem',
    shortCs: 'Schváleno',
    badgeClass: 'border-[#a855f7]/50 bg-[#27143b] text-[#d8b4fe]',
    isActivePipeline: true,
  },
  vyroba: {
    labelCs: '5. Výroba (CAM / CNC)',
    shortCs: 'Výroba',
    badgeClass: 'border-[#f59e0b]/60 bg-[#2b2009] text-[#fbbf24]',
    isActivePipeline: true,
  },
  montaz: {
    labelCs: '6. Montáž & Předání',
    shortCs: 'Montáž',
    badgeClass: 'border-[#10b981]/60 bg-[#0d241c] text-[#6ee7b7]',
    isActivePipeline: true,
  },
  archiv: {
    labelCs: '7. Dokončeno / Archiv',
    shortCs: 'Archiv',
    badgeClass: 'border-[#10b981]/40 bg-[#0f1f19] text-[#34d399]',
    isActivePipeline: false,
  },
  zamitnuto: {
    labelCs: '8. Zamítnuto / Zrušeno',
    shortCs: 'Zamítnuto',
    badgeClass: 'border-[#ef4444]/50 bg-[#2b1215] text-[#fca5a5]',
    isActivePipeline: false,
  },
};

export const CRM_CUSTOMER_TYPE_LABELS: Readonly<Record<CrmCustomerType, string>> = {
  b2b: 'B2B Partner / Montážník',
  b2c: 'Koncový investor (B2C)',
  developer: 'Developer / Architekt',
};

export const CRM_ACTIVITY_KIND_LABELS: Readonly<Record<CrmActivityKind, string>> = {
  call: 'Telefonát',
  email: 'E-mail',
  survey: 'Zaměření na stavbě',
  quote: 'Odeslaná nabídka',
  meeting: 'Osobní jednání',
  service: 'Servis / Reklamace',
};

export const CRM_PROVIDER_LABELS: Readonly<Record<CrmExternalProvider, string>> = {
  raynet: 'Raynet CRM (CZ)',
  pipedrive: 'Pipedrive REST Webhook',
  hubspot: 'HubSpot CRM Webhook',
  pohoda: 'Stormware Pohoda / JSON Bridge',
  custom: 'Vlastní HTTPS Webhook (JSON)',
};

export interface IcoValidationResult {
  readonly valid: boolean;
  readonly normalized: string;
  readonly reasonCs?: string;
}

/**
 * Ověří formát a kontrolní součet českého IČO (8 číslic, vážený součet mod 11).
 * Prázdné IČO je povoleno (např. pro soukromou osobu B2C).
 */
export function validateCzechIco(rawIco: string): IcoValidationResult {
  const digits = rawIco.replace(/\s+/g, '');
  if (!digits) {
    return { valid: true, normalized: '' };
  }
  if (!/^\d{8}$/.test(digits)) {
    return {
      valid: false,
      normalized: digits,
      reasonCs: 'České IČO musí obsahovat přesně 8 číslic.',
    };
  }
  const weights = [8, 7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let i = 0; i < 7; i++) {
    sum += Number(digits[i]) * weights[i]!;
  }
  const mod = sum % 11;
  const checkDigit = mod === 0 ? 1 : mod === 1 ? 0 : 11 - mod;
  const lastDigit = Number(digits[7]);
  if (checkDigit !== lastDigit) {
    return {
      valid: false,
      normalized: digits,
      reasonCs: `Neplatný kontrolní součet IČO (očekávána koncová číslice ${checkDigit}).`,
    };
  }
  return { valid: true, normalized: digits };
}

export interface CrmPipelineStats {
  readonly totalDeals: number;
  readonly activeDealsCount: number;
  readonly activePipelineExclVatCzk: number;
  readonly activePipelineInclVatCzk: number;
  readonly productionDealsCount: number;
  readonly completedDealsCount: number;
  readonly openActivitiesCount: number;
  readonly overdueActivitiesCount: number;
  readonly byStage: Readonly<Record<CrmDealStage, { readonly count: number; readonly exclVatCzk: number }>>;
}

export function computeCrmPipelineStats(
  deals: readonly CrmDealRecord[],
  activities: readonly CrmActivityRecord[],
  todayIso: string = new Date().toISOString().slice(0, 10),
): CrmPipelineStats {
  const byStage = {} as Record<CrmDealStage, { count: number; exclVatCzk: number }>;
  for (const stage of CRM_STAGE_ORDER) {
    byStage[stage] = { count: 0, exclVatCzk: 0 };
  }

  let activeDealsCount = 0;
  let activePipelineExclVatCzk = 0;
  let activePipelineInclVatCzk = 0;
  let productionDealsCount = 0;
  let completedDealsCount = 0;

  for (const deal of deals) {
    const bucket = byStage[deal.stage] ?? byStage.poptavka;
    bucket.count += 1;
    bucket.exclVatCzk += deal.valueExclVatCzk;

    if (CRM_STAGE_META[deal.stage]?.isActivePipeline) {
      activeDealsCount += 1;
      activePipelineExclVatCzk += deal.valueExclVatCzk;
      activePipelineInclVatCzk += deal.valueInclVatCzk;
    }
    if (deal.stage === 'vyroba') {
      productionDealsCount += 1;
    }
    if (deal.stage === 'archiv') {
      completedDealsCount += 1;
    }
  }

  let openActivitiesCount = 0;
  let overdueActivitiesCount = 0;
  for (const act of activities) {
    if (!act.completed) {
      openActivitiesCount += 1;
      if (act.dueDate && act.dueDate < todayIso) {
        overdueActivitiesCount += 1;
      }
    }
  }

  return {
    totalDeals: deals.length,
    activeDealsCount,
    activePipelineExclVatCzk,
    activePipelineInclVatCzk,
    productionDealsCount,
    completedDealsCount,
    openActivitiesCount,
    overdueActivitiesCount,
    byStage,
  };
}

export interface DealStageTransitionCheck {
  readonly allowed: boolean;
  readonly blockerReasonCs?: string;
}

/**
 * Přísná pojistka přechodu zakázky do výroby:
 * Pokud katalog systému Cortizo nebo normy nejsou ověřeny, přechod do fáze `vyroba` je zablokován.
 */
export function canDealMoveToStage(
  targetStage: CrmDealStage,
  productionDecision: ProductionOutputAccessDecision | null,
): DealStageTransitionCheck {
  if (targetStage !== 'vyroba') {
    return { allowed: true };
  }
  if (!productionDecision || !productionDecision.allowed) {
    return {
      allowed: false,
      blockerReasonCs:
        productionDecision?.messageCs ||
        productionDecision?.reasonsCs[0] ||
        'Zakázku nelze přesunout do výroby: chybí ruční ověření systému Cortizo a norem ČSN v editoru katalogu.',
    };
  }
  return { allowed: true };
}

function escapeCsvCell(raw: string | number | boolean): string {
  let s = String(raw ?? '');
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\n\r;]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportCrmDealsToCsv(
  deals: readonly CrmDealRecord[],
  customers: readonly CrmCustomerRecord[],
): string {
  const customerMap = new Map<number, CrmCustomerRecord>();
  for (const c of customers) {
    customerMap.set(c.id, c);
  }

  const header = [
    'ID zakázky',
    'Název zakázky',
    'Fáze',
    'Zákazník',
    'Firma',
    'IČO',
    'Systém Cortizo',
    'Normy ČSN',
    'Číslo nabídky',
    'Cena bez DPH (CZK)',
    'Cena s DPH (CZK)',
    'Marže (%)',
    'DPH (%)',
    'Připraveno k výrobě',
    'Externí CRM ID',
    'Aktualizováno',
  ];

  const rows = deals.map((d) => {
    const cust = d.customerId ? customerMap.get(d.customerId) : undefined;
    return [
      d.id,
      d.title,
      CRM_STAGE_META[d.stage]?.labelCs ?? d.stage,
      cust?.name ?? '',
      cust?.company ?? '',
      cust?.ico ?? '',
      d.cortizoSystemId,
      d.normEdition,
      d.quoteNumber,
      d.valueExclVatCzk,
      d.valueInclVatCzk,
      d.marginPercent,
      d.vatPercent,
      d.productionReady ? 'ANO' : 'BLOKOVÁNO',
      d.externalDealId,
      d.updatedAt,
    ]
      .map(escapeCsvCell)
      .join(';');
  });

  return `\uFEFF${[header.map(escapeCsvCell).join(';'), ...rows].join('\r\n')}`;
}

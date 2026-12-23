import { create } from 'zustand';
import {
  canDealMoveToStage,
  validateCzechIco,
  type CrmActivityKind,
  type CrmActivityRecord,
  type CrmCustomerRecord,
  type CrmCustomerType,
  type CrmDealRecord,
  type CrmDealStage,
  type CrmExternalProvider,
  type CrmWebhookConfigView,
} from '../crm/crmModel';
import { evaluateAppProductionOutput } from '../cortizoProductionGuard';
import { auth } from '../firebase/firebaseClient';
import {
  createSqlCrmActivity,
  createSqlCrmCustomer,
  createSqlCrmDeal,
  deleteSqlCrmActivity,
  deleteSqlCrmCustomer,
  deleteSqlCrmDeal,
  dispatchSqlCrmWebhook,
  fetchSqlCrmOverview,
  saveSqlCrmWebhookConfig,
  updateSqlCrmActivity,
  updateSqlCrmCustomer,
  updateSqlCrmDeal,
  type UpsertCustomerPayload,
  type UpsertDealPayload,
} from '../services/sqlCrmClient';

const LOCAL_CRM_STORAGE_KEY = 'cortizo_crm_workspace_v1';

export type CrmSyncStatus = 'local_draft' | 'loading' | 'synced_cloud_sql' | 'error';

interface PersistedLocalCrmState {
  readonly customers: CrmCustomerRecord[];
  readonly deals: CrmDealRecord[];
  readonly activities: CrmActivityRecord[];
  readonly webhookConfig: CrmWebhookConfigView;
  readonly activeCustomerId: number | null;
  readonly activeDealId: number | null;
}

const DEFAULT_WEBHOOK_CONFIG: CrmWebhookConfigView = {
  provider: 'custom',
  webhookUrl: '',
  authHeaderName: 'Authorization',
  hasAuthToken: false,
  authTokenPreview: '',
  enabled: false,
  lastSyncAt: '',
  lastSyncStatus: '',
  updatedAt: new Date(0).toISOString(),
};

function readLocalCrmState(): PersistedLocalCrmState {
  if (typeof window === 'undefined') {
    return {
      customers: [],
      deals: [],
      activities: [],
      webhookConfig: DEFAULT_WEBHOOK_CONFIG,
      activeCustomerId: null,
      activeDealId: null,
    };
  }
  try {
    const raw = window.localStorage.getItem(LOCAL_CRM_STORAGE_KEY);
    if (!raw) {
      return {
        customers: [],
        deals: [],
        activities: [],
        webhookConfig: DEFAULT_WEBHOOK_CONFIG,
        activeCustomerId: null,
        activeDealId: null,
      };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedLocalCrmState>;
    return {
      customers: Array.isArray(parsed.customers) ? parsed.customers : [],
      deals: Array.isArray(parsed.deals) ? parsed.deals : [],
      activities: Array.isArray(parsed.activities) ? parsed.activities : [],
      webhookConfig: parsed.webhookConfig ?? DEFAULT_WEBHOOK_CONFIG,
      activeCustomerId: typeof parsed.activeCustomerId === 'number' ? parsed.activeCustomerId : null,
      activeDealId: typeof parsed.activeDealId === 'number' ? parsed.activeDealId : null,
    };
  } catch {
    return {
      customers: [],
      deals: [],
      activities: [],
      webhookConfig: DEFAULT_WEBHOOK_CONFIG,
      activeCustomerId: null,
      activeDealId: null,
    };
  }
}

function writeLocalCrmState(state: PersistedLocalCrmState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_CRM_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

function nextLocalId(items: readonly { readonly id: number }[]): number {
  let maxId = 0;
  for (const item of items) {
    if (item.id > maxId) maxId = item.id;
  }
  return maxId + 1;
}

export interface CrmMutationResult<T = unknown> {
  readonly ok: boolean;
  readonly savedToSql: boolean;
  readonly errorCs?: string;
  readonly item?: T;
}

interface CrmStoreState {
  readonly customers: readonly CrmCustomerRecord[];
  readonly deals: readonly CrmDealRecord[];
  readonly activities: readonly CrmActivityRecord[];
  readonly webhookConfig: CrmWebhookConfigView;
  readonly activeCustomerId: number | null;
  readonly activeDealId: number | null;
  readonly syncStatus: CrmSyncStatus;
  readonly lastSyncError: string | null;
  readonly lastSyncedAt: string | null;

  readonly setActiveCustomerId: (id: number | null) => void;
  readonly setActiveDealId: (id: number | null) => void;
  readonly loadFromSql: () => Promise<void>;

  readonly upsertCustomer: (
    payload: UpsertCustomerPayload,
    existingId?: number | null,
  ) => Promise<CrmMutationResult<CrmCustomerRecord>>;
  readonly removeCustomer: (id: number) => Promise<CrmMutationResult>;

  readonly upsertDeal: (
    payload: Omit<UpsertDealPayload, 'productionReady'>,
    existingId?: number | null,
  ) => Promise<CrmMutationResult<CrmDealRecord>>;
  readonly moveDealStage: (dealId: number, nextStage: CrmDealStage) => Promise<CrmMutationResult<CrmDealRecord>>;
  readonly removeDeal: (id: number) => Promise<CrmMutationResult>;

  readonly addActivity: (payload: {
    readonly customerId: number | null;
    readonly dealId: number | null;
    readonly kind: CrmActivityKind;
    readonly summary: string;
    readonly dueDate: string;
  }) => Promise<CrmMutationResult<CrmActivityRecord>>;
  readonly toggleActivityCompleted: (id: number) => Promise<CrmMutationResult<CrmActivityRecord>>;
  readonly removeActivity: (id: number) => Promise<CrmMutationResult>;

  readonly saveWebhookConfig: (payload: {
    readonly provider: CrmExternalProvider;
    readonly webhookUrl: string;
    readonly authHeaderName: string;
    readonly authTokenValue?: string;
    readonly clearAuthToken?: boolean;
    readonly enabled: boolean;
  }) => Promise<CrmMutationResult<CrmWebhookConfigView>>;
  readonly dispatchWebhook: (payload: {
    readonly eventType: 'crm.test.ping' | 'crm.deal.sync' | 'crm.customer.sync';
    readonly dealId?: number;
    readonly customerId?: number;
  }) => Promise<{ readonly ok: boolean; readonly messageCs: string }>;

  readonly syncQuoteToCrm: (input: {
    readonly projectName: string;
    readonly clientName: string;
    readonly quoteNumber: string;
    readonly cortizoSystemId: string;
    readonly normEdition: string;
    readonly jointCheckSummary: string;
    readonly valueExclVatCzk: number;
    readonly valueInclVatCzk: number;
    readonly marginPercent: number;
    readonly vatPercent: number;
    readonly currency: 'CZK' | 'EUR';
    readonly paramsJson: string;
  }) => Promise<CrmMutationResult<CrmDealRecord>>;
}

const initialLocal = readLocalCrmState();

function persistSnapshot(get: () => CrmStoreState): void {
  const s = get();
  writeLocalCrmState({
    customers: [...s.customers],
    deals: [...s.deals],
    activities: [...s.activities],
    webhookConfig: s.webhookConfig,
    activeCustomerId: s.activeCustomerId,
    activeDealId: s.activeDealId,
  });
}

async function canAttemptCloudSql(): Promise<boolean> {
  try {
    await auth.authStateReady();
    return Boolean(auth.currentUser);
  } catch {
    return false;
  }
}

export const useCrmStore = create<CrmStoreState>((set, get) => ({
  customers: initialLocal.customers,
  deals: initialLocal.deals,
  activities: initialLocal.activities,
  webhookConfig: initialLocal.webhookConfig,
  activeCustomerId: initialLocal.activeCustomerId,
  activeDealId: initialLocal.activeDealId,
  syncStatus: 'local_draft',
  lastSyncError: null,
  lastSyncedAt: null,

  setActiveCustomerId: (id) => {
    set({ activeCustomerId: id });
    persistSnapshot(get);
  },

  setActiveDealId: (id) => {
    set({ activeDealId: id });
    persistSnapshot(get);
  },

  loadFromSql: async () => {
    const signedIn = await canAttemptCloudSql();
    if (!signedIn) {
      set({ syncStatus: 'local_draft', lastSyncError: null });
      return;
    }
    set({ syncStatus: 'loading', lastSyncError: null });
    try {
      const overview = await fetchSqlCrmOverview();
      set({
        customers: overview.customers,
        deals: overview.deals,
        activities: overview.activities,
        webhookConfig: overview.webhookConfig,
        syncStatus: 'synced_cloud_sql',
        lastSyncError: null,
        lastSyncedAt: new Date().toISOString(),
      });
      persistSnapshot(get);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Chyba načtení CRM z Cloud SQL.';
      set({
        syncStatus: 'error',
        lastSyncError: msg,
      });
    }
  },

  upsertCustomer: async (payload, existingId = null) => {
    const name = payload.name.trim();
    if (!name) {
      return { ok: false, savedToSql: false, errorCs: 'Vyplňte jméno kontaktu / zákazníka.' };
    }
    const icoCheck = validateCzechIco(payload.ico);
    if (!icoCheck.valid) {
      return { ok: false, savedToSql: false, errorCs: icoCheck.reasonCs ?? 'Neplatné IČO.' };
    }
    const cleanPayload: UpsertCustomerPayload = {
      ...payload,
      name,
      company: payload.company.trim(),
      ico: icoCheck.normalized,
      dic: payload.dic.trim(),
      email: payload.email.trim(),
      phone: payload.phone.trim(),
      address: payload.address.trim(),
      customerType: payload.customerType as CrmCustomerType,
      externalCrmId: payload.externalCrmId.trim(),
      notes: payload.notes.trim(),
    };

    const signedIn = await canAttemptCloudSql();
    if (signedIn) {
      try {
        const saved = existingId
          ? await updateSqlCrmCustomer(existingId, cleanPayload)
          : await createSqlCrmCustomer(cleanPayload);
        const list = get().customers.filter((c) => c.id !== saved.id);
        set({
          customers: [saved, ...list],
          activeCustomerId: saved.id,
          syncStatus: 'synced_cloud_sql',
          lastSyncError: null,
          lastSyncedAt: new Date().toISOString(),
        });
        persistSnapshot(get);
        return { ok: true, savedToSql: true, item: saved };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Chyba zápisu do Cloud SQL.';
        return { ok: false, savedToSql: false, errorCs: msg };
      }
    }

    const nowIso = new Date().toISOString();
    const existing = existingId ? get().customers.find((c) => c.id === existingId) : undefined;
    const localRecord: CrmCustomerRecord = {
      id: existing ? existing.id : nextLocalId(get().customers),
      ...cleanPayload,
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };
    const nextCustomers = [
      localRecord,
      ...get().customers.filter((c) => c.id !== localRecord.id),
    ];
    set({
      customers: nextCustomers,
      activeCustomerId: localRecord.id,
      syncStatus: 'local_draft',
    });
    persistSnapshot(get);
    return { ok: true, savedToSql: false, item: localRecord };
  },

  removeCustomer: async (id) => {
    const signedIn = await canAttemptCloudSql();
    if (signedIn) {
      try {
        await deleteSqlCrmCustomer(id);
      } catch (err) {
        return {
          ok: false,
          savedToSql: false,
          errorCs: err instanceof Error ? err.message : 'Chyba smazání zákazníka.',
        };
      }
    }
    set((s) => ({
      customers: s.customers.filter((c) => c.id !== id),
      deals: s.deals.map((d) => (d.customerId === id ? { ...d, customerId: null } : d)),
      activities: s.activities.map((a) => (a.customerId === id ? { ...a, customerId: null } : a)),
      activeCustomerId: s.activeCustomerId === id ? null : s.activeCustomerId,
    }));
    persistSnapshot(get);
    return { ok: true, savedToSql: signedIn };
  },

  upsertDeal: async (payload, existingId = null) => {
    const title = payload.title.trim();
    if (!title) {
      return { ok: false, savedToSql: false, errorCs: 'Vyplňte název zakázky.' };
    }
    const gate = evaluateAppProductionOutput('manufacturing_release', payload.cortizoSystemId);
    const stageCheck = canDealMoveToStage(payload.stage, gate);
    if (!stageCheck.allowed) {
      return {
        ok: false,
        savedToSql: false,
        errorCs: stageCheck.blockerReasonCs,
      };
    }

    const fullPayload: UpsertDealPayload = {
      ...payload,
      title,
      productionReady: gate.allowed,
    };

    const signedIn = await canAttemptCloudSql();
    if (signedIn) {
      try {
        const saved = existingId
          ? await updateSqlCrmDeal(existingId, fullPayload)
          : await createSqlCrmDeal(fullPayload);
        const rest = get().deals.filter((d) => d.id !== saved.id);
        set({
          deals: [saved, ...rest],
          activeDealId: saved.id,
          syncStatus: 'synced_cloud_sql',
          lastSyncError: null,
          lastSyncedAt: new Date().toISOString(),
        });
        persistSnapshot(get);
        return { ok: true, savedToSql: true, item: saved };
      } catch (err) {
        return {
          ok: false,
          savedToSql: false,
          errorCs: err instanceof Error ? err.message : 'Chyba uložení zakázky do Cloud SQL.',
        };
      }
    }

    const nowIso = new Date().toISOString();
    const existing = existingId ? get().deals.find((d) => d.id === existingId) : undefined;
    const localDeal: CrmDealRecord = {
      id: existing ? existing.id : nextLocalId(get().deals),
      ...fullPayload,
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };
    set({
      deals: [localDeal, ...get().deals.filter((d) => d.id !== localDeal.id)],
      activeDealId: localDeal.id,
      syncStatus: 'local_draft',
    });
    persistSnapshot(get);
    return { ok: true, savedToSql: false, item: localDeal };
  },

  moveDealStage: async (dealId, nextStage) => {
    const existing = get().deals.find((d) => d.id === dealId);
    if (!existing) {
      return { ok: false, savedToSql: false, errorCs: 'Zakázka nebyla nalezena.' };
    }
    return get().upsertDeal(
      {
        customerId: existing.customerId,
        title: existing.title,
        stage: nextStage,
        cortizoSystemId: existing.cortizoSystemId,
        normEdition: existing.normEdition,
        quoteNumber: existing.quoteNumber,
        valueExclVatCzk: existing.valueExclVatCzk,
        valueInclVatCzk: existing.valueInclVatCzk,
        marginPercent: existing.marginPercent,
        vatPercent: existing.vatPercent,
        currency: existing.currency,
        expectedCloseDate: existing.expectedCloseDate,
        paramsJson: existing.paramsJson,
        jointCheckSummary: existing.jointCheckSummary,
        externalDealId: existing.externalDealId,
        notes: existing.notes,
      },
      dealId,
    );
  },

  removeDeal: async (id) => {
    const signedIn = await canAttemptCloudSql();
    if (signedIn) {
      try {
        await deleteSqlCrmDeal(id);
      } catch (err) {
        return {
          ok: false,
          savedToSql: false,
          errorCs: err instanceof Error ? err.message : 'Chyba smazání zakázky.',
        };
      }
    }
    set((s) => ({
      deals: s.deals.filter((d) => d.id !== id),
      activities: s.activities.filter((a) => a.dealId !== id),
      activeDealId: s.activeDealId === id ? null : s.activeDealId,
    }));
    persistSnapshot(get);
    return { ok: true, savedToSql: signedIn };
  },

  addActivity: async (payload) => {
    const summary = payload.summary.trim();
    if (!summary) {
      return { ok: false, savedToSql: false, errorCs: 'Vyplňte text aktivity / úkolu.' };
    }
    const signedIn = await canAttemptCloudSql();
    if (signedIn) {
      try {
        const created = await createSqlCrmActivity({
          ...payload,
          summary,
          completed: false,
        });
        set((s) => ({
          activities: [created, ...s.activities],
          syncStatus: 'synced_cloud_sql',
          lastSyncedAt: new Date().toISOString(),
        }));
        persistSnapshot(get);
        return { ok: true, savedToSql: true, item: created };
      } catch (err) {
        return {
          ok: false,
          savedToSql: false,
          errorCs: err instanceof Error ? err.message : 'Chyba zápisu aktivity do Cloud SQL.',
        };
      }
    }
    const localActivity: CrmActivityRecord = {
      id: nextLocalId(get().activities),
      customerId: payload.customerId,
      dealId: payload.dealId,
      kind: payload.kind,
      summary,
      dueDate: payload.dueDate,
      completed: false,
      createdAt: new Date().toISOString(),
    };
    set((s) => ({
      activities: [localActivity, ...s.activities],
      syncStatus: 'local_draft',
    }));
    persistSnapshot(get);
    return { ok: true, savedToSql: false, item: localActivity };
  },

  toggleActivityCompleted: async (id) => {
    const existing = get().activities.find((a) => a.id === id);
    if (!existing) {
      return { ok: false, savedToSql: false, errorCs: 'Aktivita nebyla nalezena.' };
    }
    const nextCompleted = !existing.completed;
    const signedIn = await canAttemptCloudSql();
    if (signedIn) {
      try {
        const updated = await updateSqlCrmActivity(id, { completed: nextCompleted });
        set((s) => ({
          activities: s.activities.map((a) => (a.id === id ? updated : a)),
          syncStatus: 'synced_cloud_sql',
          lastSyncedAt: new Date().toISOString(),
        }));
        persistSnapshot(get);
        return { ok: true, savedToSql: true, item: updated };
      } catch (err) {
        return {
          ok: false,
          savedToSql: false,
          errorCs: err instanceof Error ? err.message : 'Chyba aktualizace aktivity.',
        };
      }
    }
    const updatedLocal: CrmActivityRecord = { ...existing, completed: nextCompleted };
    set((s) => ({
      activities: s.activities.map((a) => (a.id === id ? updatedLocal : a)),
    }));
    persistSnapshot(get);
    return { ok: true, savedToSql: false, item: updatedLocal };
  },

  removeActivity: async (id) => {
    const signedIn = await canAttemptCloudSql();
    if (signedIn) {
      try {
        await deleteSqlCrmActivity(id);
      } catch (err) {
        return {
          ok: false,
          savedToSql: false,
          errorCs: err instanceof Error ? err.message : 'Chyba smazání aktivity.',
        };
      }
    }
    set((s) => ({
      activities: s.activities.filter((a) => a.id !== id),
    }));
    persistSnapshot(get);
    return { ok: true, savedToSql: signedIn };
  },

  saveWebhookConfig: async (payload) => {
    const signedIn = await canAttemptCloudSql();
    if (signedIn) {
      try {
        const saved = await saveSqlCrmWebhookConfig(payload);
        set({
          webhookConfig: saved,
          syncStatus: 'synced_cloud_sql',
          lastSyncedAt: new Date().toISOString(),
        });
        persistSnapshot(get);
        return { ok: true, savedToSql: true, item: saved };
      } catch (err) {
        return {
          ok: false,
          savedToSql: false,
          errorCs: err instanceof Error ? err.message : 'Chyba uložení webhooku.',
        };
      }
    }
    const trimmedUrl = payload.webhookUrl.trim();
    if (trimmedUrl && !trimmedUrl.startsWith('https://')) {
      return {
        ok: false,
        savedToSql: false,
        errorCs: 'Externí webhook musí používat protokol HTTPS (https://).',
      };
    }
    const localCfg: CrmWebhookConfigView = {
      provider: payload.provider,
      webhookUrl: trimmedUrl,
      authHeaderName: payload.authHeaderName.trim() || 'Authorization',
      hasAuthToken: payload.clearAuthToken
        ? false
        : Boolean(payload.authTokenValue?.trim()) || get().webhookConfig.hasAuthToken,
      authTokenPreview: payload.clearAuthToken
        ? ''
        : payload.authTokenValue?.trim()
          ? `••••${payload.authTokenValue.trim().slice(-4)}`
          : get().webhookConfig.authTokenPreview,
      enabled: payload.enabled,
      lastSyncAt: get().webhookConfig.lastSyncAt,
      lastSyncStatus: get().webhookConfig.lastSyncStatus,
      updatedAt: new Date().toISOString(),
    };
    set({ webhookConfig: localCfg, syncStatus: 'local_draft' });
    persistSnapshot(get);
    return { ok: true, savedToSql: false, item: localCfg };
  },

  dispatchWebhook: async (payload) => {
    const signedIn = await canAttemptCloudSql();
    if (!signedIn) {
      return {
        ok: false,
        messageCs:
          'Odeslání serverového CRM webhooku vyžaduje přihlášení povoleným účtem Google (Cloud SQL).',
      };
    }
    try {
      const res = await dispatchSqlCrmWebhook(payload);
      set({
        webhookConfig: res.webhookConfig,
        syncStatus: 'synced_cloud_sql',
        lastSyncedAt: res.syncedAt,
      });
      persistSnapshot(get);
      return {
        ok: res.ok,
        messageCs: res.ok
          ? `Webhook úspěšně odeslán (${res.statusSummary}).`
          : `Externí CRM vrátilo chybu: ${res.statusSummary}`,
      };
    } catch (err) {
      return {
        ok: false,
        messageCs: err instanceof Error ? err.message : 'Odeslání webhooku selhalo.',
      };
    }
  },

  syncQuoteToCrm: async (input) => {
    const clientLabel = input.clientName.trim() || 'B2B Investor';
    const existingCustomer = get().customers.find(
      (c) =>
        c.name.toLowerCase() === clientLabel.toLowerCase() ||
        c.company.toLowerCase() === clientLabel.toLowerCase(),
    );

    let customerId = existingCustomer?.id ?? get().activeCustomerId ?? null;
    if (!existingCustomer && !customerId) {
      const custRes = await get().upsertCustomer({
        name: clientLabel,
        company: clientLabel,
        ico: '',
        dic: '',
        email: '',
        phone: '',
        address: '',
        customerType: 'b2b',
        externalCrmId: '',
        notes: 'Automaticky vytvořeno z obchodní nabídky CAD.',
      });
      if (custRes.ok && custRes.item) {
        customerId = custRes.item.id;
      }
    }

    const existingDeal = get().deals.find(
      (d) =>
        (input.quoteNumber && d.quoteNumber === input.quoteNumber) ||
        d.id === get().activeDealId,
    );

    const dealRes = await get().upsertDeal(
      {
        customerId,
        title: input.projectName.trim() || 'Zakázka Cortizo',
        stage: existingDeal?.stage && existingDeal.stage !== 'poptavka' ? existingDeal.stage : 'nabidka',
        cortizoSystemId: input.cortizoSystemId || 'cor70',
        normEdition: input.normEdition,
        quoteNumber: input.quoteNumber,
        valueExclVatCzk: Math.round(input.valueExclVatCzk),
        valueInclVatCzk: Math.round(input.valueInclVatCzk),
        marginPercent: Math.round(input.marginPercent),
        vatPercent: Math.round(input.vatPercent),
        currency: input.currency,
        expectedCloseDate: existingDeal?.expectedCloseDate ?? '',
        paramsJson: input.paramsJson,
        jointCheckSummary: input.jointCheckSummary,
        externalDealId: existingDeal?.externalDealId ?? '',
        notes: existingDeal?.notes ?? '',
      },
      existingDeal?.id ?? null,
    );

    if (dealRes.ok && dealRes.item) {
      await get().addActivity({
        customerId,
        dealId: dealRes.item.id,
        kind: 'quote',
        summary: `Nabídka ${input.quoteNumber} (${Math.round(input.valueInclVatCzk).toLocaleString('cs-CZ')} Kč s DPH) uložena do CRM.`,
        dueDate: new Date().toISOString().slice(0, 10),
      });
    }

    return dealRes;
  },
}));

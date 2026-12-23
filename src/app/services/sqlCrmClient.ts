import { auth } from '../firebase/firebaseClient';
import type {
  CrmActivityKind,
  CrmActivityRecord,
  CrmCustomerRecord,
  CrmCustomerType,
  CrmDealRecord,
  CrmDealStage,
  CrmExternalProvider,
  CrmWebhookConfigView,
} from '../crm/crmModel';

export interface SqlCrmOverviewResponse {
  readonly customers: CrmCustomerRecord[];
  readonly deals: CrmDealRecord[];
  readonly activities: CrmActivityRecord[];
  readonly webhookConfig: CrmWebhookConfigView;
}

async function authFetchCrmSql(path: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Pro synchronizaci CRM s Cloud SQL se nejprve přihlaste účtem Google.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(path, { ...init, headers });
}

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  return body.error ?? fallback;
}

export async function fetchSqlCrmOverview(): Promise<SqlCrmOverviewResponse> {
  const res = await authFetchCrmSql('/api/sql/crm/overview');
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Nepodařilo se načíst CRM data z Cloud SQL.'));
  }
  return (await res.json()) as SqlCrmOverviewResponse;
}

export interface UpsertCustomerPayload {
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
}

export async function createSqlCrmCustomer(
  payload: UpsertCustomerPayload,
): Promise<CrmCustomerRecord> {
  const res = await authFetchCrmSql('/api/sql/crm/customers', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Nepodařilo se uložit zákazníka do Cloud SQL.'));
  }
  const data = (await res.json()) as { customer: CrmCustomerRecord };
  return data.customer;
}

export async function updateSqlCrmCustomer(
  id: number,
  payload: UpsertCustomerPayload,
): Promise<CrmCustomerRecord> {
  const res = await authFetchCrmSql(`/api/sql/crm/customers/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Nepodařilo se aktualizovat zákazníka v Cloud SQL.'));
  }
  const data = (await res.json()) as { customer: CrmCustomerRecord };
  return data.customer;
}

export async function deleteSqlCrmCustomer(id: number): Promise<boolean> {
  const res = await authFetchCrmSql(`/api/sql/crm/customers/${id}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Nepodařilo se odstranit zákazníka z Cloud SQL.'));
  }
  const data = (await res.json()) as { deleted?: boolean };
  return Boolean(data.deleted);
}

export interface UpsertDealPayload {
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
}

export async function createSqlCrmDeal(payload: UpsertDealPayload): Promise<CrmDealRecord> {
  const res = await authFetchCrmSql('/api/sql/crm/deals', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Nepodařilo se založit zakázku v Cloud SQL.'));
  }
  const data = (await res.json()) as { deal: CrmDealRecord };
  return data.deal;
}

export async function updateSqlCrmDeal(
  id: number,
  payload: UpsertDealPayload,
): Promise<CrmDealRecord> {
  const res = await authFetchCrmSql(`/api/sql/crm/deals/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Nepodařilo se upravit zakázku v Cloud SQL.'));
  }
  const data = (await res.json()) as { deal: CrmDealRecord };
  return data.deal;
}

export async function deleteSqlCrmDeal(id: number): Promise<boolean> {
  const res = await authFetchCrmSql(`/api/sql/crm/deals/${id}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Nepodařilo se smazat zakázku z Cloud SQL.'));
  }
  const data = (await res.json()) as { deleted?: boolean };
  return Boolean(data.deleted);
}

export async function createSqlCrmActivity(payload: {
  readonly customerId: number | null;
  readonly dealId: number | null;
  readonly kind: CrmActivityKind;
  readonly summary: string;
  readonly dueDate: string;
  readonly completed: boolean;
}): Promise<CrmActivityRecord> {
  const res = await authFetchCrmSql('/api/sql/crm/activities', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Nepodařilo se uložit aktivitu do Cloud SQL.'));
  }
  const data = (await res.json()) as { activity: CrmActivityRecord };
  return data.activity;
}

export async function updateSqlCrmActivity(
  id: number,
  patch: {
    readonly completed?: boolean;
    readonly summary?: string;
    readonly dueDate?: string;
    readonly kind?: CrmActivityKind;
  },
): Promise<CrmActivityRecord> {
  const res = await authFetchCrmSql(`/api/sql/crm/activities/${id}`, {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Nepodařilo se upravit aktivitu v Cloud SQL.'));
  }
  const data = (await res.json()) as { activity: CrmActivityRecord };
  return data.activity;
}

export async function deleteSqlCrmActivity(id: number): Promise<boolean> {
  const res = await authFetchCrmSql(`/api/sql/crm/activities/${id}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Nepodařilo se smazat aktivitu z Cloud SQL.'));
  }
  const data = (await res.json()) as { deleted?: boolean };
  return Boolean(data.deleted);
}

export async function saveSqlCrmWebhookConfig(payload: {
  readonly provider: CrmExternalProvider;
  readonly webhookUrl: string;
  readonly authHeaderName: string;
  readonly authTokenValue?: string;
  readonly clearAuthToken?: boolean;
  readonly enabled: boolean;
}): Promise<CrmWebhookConfigView> {
  const res = await authFetchCrmSql('/api/sql/crm/webhook', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await readErrorMessage(res, 'Nepodařilo se uložit konfiguraci CRM webhooku.'));
  }
  const data = (await res.json()) as { webhookConfig: CrmWebhookConfigView };
  return data.webhookConfig;
}

export async function dispatchSqlCrmWebhook(payload: {
  readonly eventType: 'crm.test.ping' | 'crm.deal.sync' | 'crm.customer.sync';
  readonly dealId?: number;
  readonly customerId?: number;
}): Promise<{
  readonly ok: boolean;
  readonly statusCode: number;
  readonly statusSummary: string;
  readonly syncedAt: string;
  readonly webhookConfig: CrmWebhookConfigView;
}> {
  const res = await authFetchCrmSql('/api/sql/crm/webhook-dispatch', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    statusCode?: number;
    statusSummary?: string;
    syncedAt?: string;
    webhookConfig?: CrmWebhookConfigView;
    error?: string;
  };
  if (!res.ok && !data.webhookConfig) {
    throw new Error(data.error ?? 'Odeslání webhooku selhalo.');
  }
  return {
    ok: Boolean(data.ok),
    statusCode: data.statusCode ?? res.status,
    statusSummary: data.statusSummary ?? data.error ?? `HTTP ${res.status}`,
    syncedAt: data.syncedAt ?? new Date().toISOString(),
    webhookConfig: data.webhookConfig!,
  };
}

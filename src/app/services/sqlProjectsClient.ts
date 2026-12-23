import { auth } from '../firebase/firebaseClient';
import type { WinterGardenParams } from '../../render/FusionSceneManager';
import type { CloudWinterGardenProject } from '../firebase/projectStore';

export interface SqlCadProjectRow {
  readonly id: number;
  readonly name: string;
  readonly clientName: string;
  readonly paramsJson: string;
  readonly createdAt?: string;
  readonly updatedAt: string;
}

async function authFetchSql(path: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Pro uložení do databáze Cloud SQL se nejprve přihlaste účtem Google.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(path, { ...init, headers });
}

export function parseSqlProjectId(projectId: string | null | undefined): number | null {
  if (!projectId) return null;
  if (projectId.startsWith('sql:')) {
    const n = Number(projectId.slice(4));
    return Number.isInteger(n) && n > 0 ? n : null;
  }
  const n = Number(projectId);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function rowToCloudProject(row: SqlCadProjectRow, uid: string, fallbackParams: WinterGardenParams): CloudWinterGardenProject {
  let parsedParams: Partial<WinterGardenParams> = {};
  try {
    const raw = JSON.parse(row.paramsJson) as unknown;
    if (raw && typeof raw === 'object') {
      parsedParams = raw as Partial<WinterGardenParams>;
    }
  } catch {
    parsedParams = {};
  }
  return {
    id: `sql:${row.id}`,
    ownerId: uid,
    projectName: row.name,
    clientName: row.clientName || 'Zákazník',
    status: 'draft',
    params: { ...fallbackParams, ...parsedParams },
    unitMarginPercent: 22,
    vatRatePercent: 21,
    currency: 'CZK',
    updatedAtMs: Date.parse(row.updatedAt) || Date.now(),
  };
}

export async function listSqlProjects(
  uid: string,
  fallbackParams: WinterGardenParams,
): Promise<CloudWinterGardenProject[]> {
  const res = await authFetchSql('/api/sql/projects');
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? 'Nepodařilo se načíst zakázky z databáze Cloud SQL.');
  }
  const data = (await res.json()) as { projects?: SqlCadProjectRow[] };
  return (data.projects ?? []).map((row) => rowToCloudProject(row, uid, fallbackParams));
}

export async function saveSqlProject(input: {
  readonly existingProjectId?: string | null;
  readonly name: string;
  readonly clientName: string;
  readonly params: WinterGardenParams;
}): Promise<SqlCadProjectRow> {
  const numericId = parseSqlProjectId(input.existingProjectId);
  const payload = JSON.stringify({
    name: input.name.trim() || 'Zakázka Cortizo',
    clientName: input.clientName.trim(),
    params: input.params,
  });

  const res = await authFetchSql(
    numericId ? `/api/sql/projects/${numericId}` : '/api/sql/projects',
    {
      method: numericId ? 'PUT' : 'POST',
      body: payload,
    },
  );
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? 'Nepodařilo se uložit zakázku do databáze Cloud SQL.');
  }
  const data = (await res.json()) as { project?: SqlCadProjectRow };
  if (!data.project) {
    throw new Error('Databáze Cloud SQL nevrátila uloženou zakázku.');
  }
  return data.project;
}

export async function deleteSqlProject(projectId: string): Promise<boolean> {
  const numericId = parseSqlProjectId(projectId);
  if (!numericId) return false;
  const res = await authFetchSql(`/api/sql/projects/${numericId}`, { method: 'DELETE' });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? 'Nepodařilo se smazat zakázku z databáze Cloud SQL.');
  }
  const data = (await res.json()) as { deleted?: boolean };
  return Boolean(data.deleted);
}

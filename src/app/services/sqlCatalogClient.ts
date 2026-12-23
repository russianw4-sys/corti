import { auth } from '../firebase/firebaseClient';

export type SqlCatalogRecordType =
  | 'cortizo_bundle'
  | 'mounting_norms_pack'
  | 'connection_joint_pack';

export interface SqlVerifiedCatalogRecordRow {
  readonly id: number;
  readonly recordType: string;
  readonly recordKey: string;
  readonly edition: string;
  readonly verifiedBy: string;
  readonly verifiedAt: string;
  readonly payloadJson: string;
  readonly updatedAt: string;
}

async function authFetchCatalogSql(path: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Pro uložení do Cloud SQL se nejprve přihlaste účtem Google.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(path, { ...init, headers });
}

export async function isUserSignedInForSql(): Promise<boolean> {
  await auth.authStateReady();
  return Boolean(auth.currentUser);
}

export async function listSqlCatalogRecords(): Promise<SqlVerifiedCatalogRecordRow[]> {
  const res = await authFetchCatalogSql('/api/sql/catalog-records');
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? 'Nepodařilo se načíst ověřené katalogy z Cloud SQL.');
  }
  const data = (await res.json()) as { records?: SqlVerifiedCatalogRecordRow[] };
  return data.records ?? [];
}

export async function saveSqlCatalogRecord(input: {
  readonly recordType: SqlCatalogRecordType;
  readonly recordKey: string;
  readonly edition: string;
  readonly verifiedBy: string;
  readonly verifiedAt: string;
  readonly payload: unknown;
}): Promise<SqlVerifiedCatalogRecordRow> {
  const res = await authFetchCatalogSql('/api/sql/catalog-records', {
    method: 'PUT',
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? 'Nepodařilo se uložit ověřený záznam do Cloud SQL.');
  }
  const data = (await res.json()) as { record?: SqlVerifiedCatalogRecordRow };
  if (!data.record) {
    throw new Error('Cloud SQL nevrátil uložený záznam katalogu.');
  }
  return data.record;
}

export async function deleteSqlCatalogRecord(
  recordType: SqlCatalogRecordType,
  recordKey: string,
): Promise<boolean> {
  const res = await authFetchCatalogSql(
    `/api/sql/catalog-records/${encodeURIComponent(recordType)}/${encodeURIComponent(recordKey)}`,
    { method: 'DELETE' },
  );
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? 'Nepodařilo se odstranit záznam z Cloud SQL.');
  }
  const data = (await res.json()) as { deleted?: boolean };
  return Boolean(data.deleted);
}

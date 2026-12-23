import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  aiAuditLogs,
  cadProjects,
  crmActivities,
  crmCustomers,
  crmDeals,
  crmWebhookConfigs,
  engineeringNotes,
  users,
  verifiedCatalogRecords,
} from './schema.ts';

export async function getOrCreateUser(uid: string, email: string, displayName = '') {
  try {
    const result = await db
      .insert(users)
      .values({ uid, email, displayName })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, displayName },
      })
      .returning();
    const row = result[0];
    if (!row) {
      throw new Error('User upsert returned no row.');
    }
    return row;
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function listCadProjectsByUid(uid: string) {
  try {
    return await db
      .select({
        id: cadProjects.id,
        name: cadProjects.name,
        clientName: cadProjects.clientName,
        paramsJson: cadProjects.paramsJson,
        createdAt: cadProjects.createdAt,
        updatedAt: cadProjects.updatedAt,
      })
      .from(cadProjects)
      .innerJoin(users, eq(cadProjects.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(cadProjects.updatedAt))
      .limit(50);
  } catch (error) {
    console.error('Database list projects failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function createCadProject(
  userId: number,
  input: { name: string; clientName: string; paramsJson: string },
) {
  try {
    const [row] = await db
      .insert(cadProjects)
      .values({
        userId,
        name: input.name.slice(0, 120),
        clientName: input.clientName.slice(0, 120),
        paramsJson: input.paramsJson.slice(0, 150000),
      })
      .returning();
    return row ?? null;
  } catch (error) {
    console.error('Database create project failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function updateCadProjectForUser(
  userId: number,
  projectId: number,
  input: { name: string; clientName: string; paramsJson: string },
) {
  try {
    const [row] = await db
      .update(cadProjects)
      .set({
        name: input.name.slice(0, 120),
        clientName: input.clientName.slice(0, 120),
        paramsJson: input.paramsJson.slice(0, 150000),
        updatedAt: new Date(),
      })
      .where(and(eq(cadProjects.id, projectId), eq(cadProjects.userId, userId)))
      .returning();
    return row ?? null;
  } catch (error) {
    console.error('Database update project failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteCadProjectForUser(userId: number, projectId: number) {
  try {
    const [deleted] = await db
      .delete(cadProjects)
      .where(and(eq(cadProjects.id, projectId), eq(cadProjects.userId, userId)))
      .returning();
    return Boolean(deleted);
  } catch (error) {
    console.error('Database delete project failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function listAiAuditLogsByUid(uid: string) {
  try {
    return await db
      .select({
        id: aiAuditLogs.id,
        kind: aiAuditLogs.kind,
        model: aiAuditLogs.model,
        promptSummary: aiAuditLogs.promptSummary,
        resultSummary: aiAuditLogs.resultSummary,
        metadataJson: aiAuditLogs.metadataJson,
        createdAt: aiAuditLogs.createdAt,
      })
      .from(aiAuditLogs)
      .innerJoin(users, eq(aiAuditLogs.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(aiAuditLogs.createdAt))
      .limit(40);
  } catch (error) {
    console.error('Database list audit logs failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function createAiAuditLog(
  userId: number,
  input: {
    kind: string;
    model: string;
    promptSummary: string;
    resultSummary: string;
    metadataJson?: string;
  },
) {
  try {
    const [row] = await db
      .insert(aiAuditLogs)
      .values({
        userId,
        kind: input.kind.slice(0, 40),
        model: input.model.slice(0, 80),
        promptSummary: input.promptSummary.slice(0, 400),
        resultSummary: input.resultSummary.slice(0, 1200),
        metadataJson: (input.metadataJson ?? '{}').slice(0, 10000),
      })
      .returning();
    return row ?? null;
  } catch (error) {
    console.error('Database create audit log failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function listEngineeringNotesByUid(uid: string) {
  try {
    return await db
      .select({
        id: engineeringNotes.id,
        title: engineeringNotes.title,
        content: engineeringNotes.content,
        category: engineeringNotes.category,
        sourceTranscript: engineeringNotes.sourceTranscript,
        createdAt: engineeringNotes.createdAt,
      })
      .from(engineeringNotes)
      .innerJoin(users, eq(engineeringNotes.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(engineeringNotes.createdAt))
      .limit(50);
  } catch (error) {
    console.error('Database list engineering notes failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function createEngineeringNote(
  userId: number,
  input: { title: string; content: string; category?: string; sourceTranscript?: string },
) {
  try {
    const [row] = await db
      .insert(engineeringNotes)
      .values({
        userId,
        title: input.title.slice(0, 140),
        content: input.content.slice(0, 4000),
        category: (input.category ?? 'general').slice(0, 40),
        sourceTranscript: (input.sourceTranscript ?? '').slice(0, 2000),
      })
      .returning();
    return row ?? null;
  } catch (error) {
    console.error('Database create engineering note failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteEngineeringNoteForUser(userId: number, noteId: number) {
  try {
    const [deleted] = await db
      .delete(engineeringNotes)
      .where(and(eq(engineeringNotes.id, noteId), eq(engineeringNotes.userId, userId)))
      .returning();
    return Boolean(deleted);
  } catch (error) {
    console.error('Database delete note failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function listVerifiedCatalogRecordsByUid(uid: string) {
  try {
    return await db
      .select({
        id: verifiedCatalogRecords.id,
        recordType: verifiedCatalogRecords.recordType,
        recordKey: verifiedCatalogRecords.recordKey,
        edition: verifiedCatalogRecords.edition,
        verifiedBy: verifiedCatalogRecords.verifiedBy,
        verifiedAt: verifiedCatalogRecords.verifiedAt,
        payloadJson: verifiedCatalogRecords.payloadJson,
        updatedAt: verifiedCatalogRecords.updatedAt,
      })
      .from(verifiedCatalogRecords)
      .innerJoin(users, eq(verifiedCatalogRecords.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(verifiedCatalogRecords.updatedAt))
      .limit(100);
  } catch (error) {
    console.error('Database list catalog records failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function upsertVerifiedCatalogRecord(
  userId: number,
  input: {
    recordType: string;
    recordKey: string;
    edition: string;
    verifiedBy: string;
    verifiedAt: string;
    payloadJson: string;
  },
) {
  try {
    const [row] = await db
      .insert(verifiedCatalogRecords)
      .values({
        userId,
        recordType: input.recordType.slice(0, 60),
        recordKey: input.recordKey.slice(0, 100),
        edition: input.edition.slice(0, 120),
        verifiedBy: input.verifiedBy.slice(0, 120),
        verifiedAt: input.verifiedAt.slice(0, 60),
        payloadJson: input.payloadJson.slice(0, 200000),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [verifiedCatalogRecords.userId, verifiedCatalogRecords.recordType, verifiedCatalogRecords.recordKey],
        set: {
          edition: input.edition.slice(0, 120),
          verifiedBy: input.verifiedBy.slice(0, 120),
          verifiedAt: input.verifiedAt.slice(0, 60),
          payloadJson: input.payloadJson.slice(0, 200000),
          updatedAt: new Date(),
        },
      })
      .returning();
    return row ?? null;
  } catch (error) {
    console.error('Database upsert catalog record failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteVerifiedCatalogRecordForUser(
  userId: number,
  recordType: string,
  recordKey: string,
) {
  try {
    const [deleted] = await db
      .delete(verifiedCatalogRecords)
      .where(
        and(
          eq(verifiedCatalogRecords.userId, userId),
          eq(verifiedCatalogRecords.recordType, recordType),
          eq(verifiedCatalogRecords.recordKey, recordKey),
        ),
      )
      .returning();
    return Boolean(deleted);
  } catch (error) {
    console.error('Database delete catalog record failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function listCrmCustomersByUserId(userId: number) {
  try {
    return await db
      .select({
        id: crmCustomers.id,
        name: crmCustomers.name,
        company: crmCustomers.company,
        ico: crmCustomers.ico,
        dic: crmCustomers.dic,
        email: crmCustomers.email,
        phone: crmCustomers.phone,
        address: crmCustomers.address,
        customerType: crmCustomers.customerType,
        externalCrmId: crmCustomers.externalCrmId,
        notes: crmCustomers.notes,
        createdAt: crmCustomers.createdAt,
        updatedAt: crmCustomers.updatedAt,
      })
      .from(crmCustomers)
      .where(eq(crmCustomers.userId, userId))
      .orderBy(desc(crmCustomers.updatedAt))
      .limit(200);
  } catch (error) {
    console.error('Database list CRM customers failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getCrmCustomerForUser(userId: number, customerId: number) {
  const [row] = await db
    .select()
    .from(crmCustomers)
    .where(and(eq(crmCustomers.id, customerId), eq(crmCustomers.userId, userId)))
    .limit(1);
  return row ?? null;
}

export async function createCrmCustomer(
  userId: number,
  input: {
    name: string;
    company?: string;
    ico?: string;
    dic?: string;
    email?: string;
    phone?: string;
    address?: string;
    customerType?: string;
    externalCrmId?: string;
    notes?: string;
  },
) {
  try {
    const [row] = await db
      .insert(crmCustomers)
      .values({
        userId,
        name: input.name.slice(0, 140),
        company: (input.company ?? '').slice(0, 160),
        ico: (input.ico ?? '').slice(0, 20),
        dic: (input.dic ?? '').slice(0, 24),
        email: (input.email ?? '').slice(0, 160),
        phone: (input.phone ?? '').slice(0, 40),
        address: (input.address ?? '').slice(0, 240),
        customerType: (input.customerType ?? 'b2b').slice(0, 24),
        externalCrmId: (input.externalCrmId ?? '').slice(0, 120),
        notes: (input.notes ?? '').slice(0, 2000),
        updatedAt: new Date(),
      })
      .returning();
    return row ?? null;
  } catch (error) {
    console.error('Database create CRM customer failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function updateCrmCustomerForUser(
  userId: number,
  customerId: number,
  input: {
    name: string;
    company?: string;
    ico?: string;
    dic?: string;
    email?: string;
    phone?: string;
    address?: string;
    customerType?: string;
    externalCrmId?: string;
    notes?: string;
  },
) {
  try {
    const [row] = await db
      .update(crmCustomers)
      .set({
        name: input.name.slice(0, 140),
        company: (input.company ?? '').slice(0, 160),
        ico: (input.ico ?? '').slice(0, 20),
        dic: (input.dic ?? '').slice(0, 24),
        email: (input.email ?? '').slice(0, 160),
        phone: (input.phone ?? '').slice(0, 40),
        address: (input.address ?? '').slice(0, 240),
        customerType: (input.customerType ?? 'b2b').slice(0, 24),
        externalCrmId: (input.externalCrmId ?? '').slice(0, 120),
        notes: (input.notes ?? '').slice(0, 2000),
        updatedAt: new Date(),
      })
      .where(and(eq(crmCustomers.id, customerId), eq(crmCustomers.userId, userId)))
      .returning();
    return row ?? null;
  } catch (error) {
    console.error('Database update CRM customer failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteCrmCustomerForUser(userId: number, customerId: number) {
  try {
    const [deleted] = await db
      .delete(crmCustomers)
      .where(and(eq(crmCustomers.id, customerId), eq(crmCustomers.userId, userId)))
      .returning();
    return Boolean(deleted);
  } catch (error) {
    console.error('Database delete CRM customer failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function listCrmDealsByUserId(userId: number) {
  try {
    return await db
      .select({
        id: crmDeals.id,
        customerId: crmDeals.customerId,
        title: crmDeals.title,
        stage: crmDeals.stage,
        cortizoSystemId: crmDeals.cortizoSystemId,
        normEdition: crmDeals.normEdition,
        quoteNumber: crmDeals.quoteNumber,
        valueExclVatCzk: crmDeals.valueExclVatCzk,
        valueInclVatCzk: crmDeals.valueInclVatCzk,
        marginPercent: crmDeals.marginPercent,
        vatPercent: crmDeals.vatPercent,
        currency: crmDeals.currency,
        expectedCloseDate: crmDeals.expectedCloseDate,
        paramsJson: crmDeals.paramsJson,
        jointCheckSummary: crmDeals.jointCheckSummary,
        productionReady: crmDeals.productionReady,
        externalDealId: crmDeals.externalDealId,
        notes: crmDeals.notes,
        createdAt: crmDeals.createdAt,
        updatedAt: crmDeals.updatedAt,
      })
      .from(crmDeals)
      .where(eq(crmDeals.userId, userId))
      .orderBy(desc(crmDeals.updatedAt))
      .limit(200);
  } catch (error) {
    console.error('Database list CRM deals failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getCrmDealForUser(userId: number, dealId: number) {
  const [row] = await db
    .select()
    .from(crmDeals)
    .where(and(eq(crmDeals.id, dealId), eq(crmDeals.userId, userId)))
    .limit(1);
  return row ?? null;
}

export async function createCrmDeal(
  userId: number,
  input: {
    customerId: number | null;
    title: string;
    stage: string;
    cortizoSystemId: string;
    normEdition: string;
    quoteNumber: string;
    valueExclVatCzk: number;
    valueInclVatCzk: number;
    marginPercent: number;
    vatPercent: number;
    currency: string;
    expectedCloseDate: string;
    paramsJson: string;
    jointCheckSummary: string;
    productionReady: boolean;
    externalDealId: string;
    notes: string;
  },
) {
  try {
    const [row] = await db
      .insert(crmDeals)
      .values({
        userId,
        customerId: input.customerId,
        title: input.title.slice(0, 160),
        stage: input.stage.slice(0, 30),
        cortizoSystemId: input.cortizoSystemId.slice(0, 60),
        normEdition: input.normEdition.slice(0, 120),
        quoteNumber: input.quoteNumber.slice(0, 60),
        valueExclVatCzk: Math.max(0, Math.round(input.valueExclVatCzk)),
        valueInclVatCzk: Math.max(0, Math.round(input.valueInclVatCzk)),
        marginPercent: Math.max(0, Math.min(150, Math.round(input.marginPercent))),
        vatPercent: Math.max(0, Math.min(30, Math.round(input.vatPercent))),
        currency: input.currency === 'EUR' ? 'EUR' : 'CZK',
        expectedCloseDate: input.expectedCloseDate.slice(0, 30),
        paramsJson: input.paramsJson.slice(0, 150000),
        jointCheckSummary: input.jointCheckSummary.slice(0, 400),
        productionReady: Boolean(input.productionReady),
        externalDealId: input.externalDealId.slice(0, 120),
        notes: input.notes.slice(0, 3000),
        updatedAt: new Date(),
      })
      .returning();
    return row ?? null;
  } catch (error) {
    console.error('Database create CRM deal failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function updateCrmDealForUser(
  userId: number,
  dealId: number,
  input: {
    customerId: number | null;
    title: string;
    stage: string;
    cortizoSystemId: string;
    normEdition: string;
    quoteNumber: string;
    valueExclVatCzk: number;
    valueInclVatCzk: number;
    marginPercent: number;
    vatPercent: number;
    currency: string;
    expectedCloseDate: string;
    paramsJson: string;
    jointCheckSummary: string;
    productionReady: boolean;
    externalDealId: string;
    notes: string;
  },
) {
  try {
    const [row] = await db
      .update(crmDeals)
      .set({
        customerId: input.customerId,
        title: input.title.slice(0, 160),
        stage: input.stage.slice(0, 30),
        cortizoSystemId: input.cortizoSystemId.slice(0, 60),
        normEdition: input.normEdition.slice(0, 120),
        quoteNumber: input.quoteNumber.slice(0, 60),
        valueExclVatCzk: Math.max(0, Math.round(input.valueExclVatCzk)),
        valueInclVatCzk: Math.max(0, Math.round(input.valueInclVatCzk)),
        marginPercent: Math.max(0, Math.min(150, Math.round(input.marginPercent))),
        vatPercent: Math.max(0, Math.min(30, Math.round(input.vatPercent))),
        currency: input.currency === 'EUR' ? 'EUR' : 'CZK',
        expectedCloseDate: input.expectedCloseDate.slice(0, 30),
        paramsJson: input.paramsJson.slice(0, 150000),
        jointCheckSummary: input.jointCheckSummary.slice(0, 400),
        productionReady: Boolean(input.productionReady),
        externalDealId: input.externalDealId.slice(0, 120),
        notes: input.notes.slice(0, 3000),
        updatedAt: new Date(),
      })
      .where(and(eq(crmDeals.id, dealId), eq(crmDeals.userId, userId)))
      .returning();
    return row ?? null;
  } catch (error) {
    console.error('Database update CRM deal failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteCrmDealForUser(userId: number, dealId: number) {
  try {
    const [deleted] = await db
      .delete(crmDeals)
      .where(and(eq(crmDeals.id, dealId), eq(crmDeals.userId, userId)))
      .returning();
    return Boolean(deleted);
  } catch (error) {
    console.error('Database delete CRM deal failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function listCrmActivitiesByUserId(userId: number) {
  try {
    return await db
      .select({
        id: crmActivities.id,
        customerId: crmActivities.customerId,
        dealId: crmActivities.dealId,
        kind: crmActivities.kind,
        summary: crmActivities.summary,
        dueDate: crmActivities.dueDate,
        completed: crmActivities.completed,
        createdAt: crmActivities.createdAt,
      })
      .from(crmActivities)
      .where(eq(crmActivities.userId, userId))
      .orderBy(desc(crmActivities.createdAt))
      .limit(200);
  } catch (error) {
    console.error('Database list CRM activities failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function createCrmActivity(
  userId: number,
  input: {
    customerId: number | null;
    dealId: number | null;
    kind: string;
    summary: string;
    dueDate: string;
    completed: boolean;
  },
) {
  try {
    const [row] = await db
      .insert(crmActivities)
      .values({
        userId,
        customerId: input.customerId,
        dealId: input.dealId,
        kind: input.kind.slice(0, 30),
        summary: input.summary.slice(0, 600),
        dueDate: input.dueDate.slice(0, 30),
        completed: Boolean(input.completed),
      })
      .returning();
    return row ?? null;
  } catch (error) {
    console.error('Database create CRM activity failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function updateCrmActivityForUser(
  userId: number,
  activityId: number,
  patch: { completed?: boolean; summary?: string; dueDate?: string; kind?: string },
) {
  try {
    const [existing] = await db
      .select()
      .from(crmActivities)
      .where(and(eq(crmActivities.id, activityId), eq(crmActivities.userId, userId)))
      .limit(1);
    if (!existing) return null;

    const [row] = await db
      .update(crmActivities)
      .set({
        completed: patch.completed !== undefined ? Boolean(patch.completed) : existing.completed,
        summary: patch.summary !== undefined ? patch.summary.slice(0, 600) : existing.summary,
        dueDate: patch.dueDate !== undefined ? patch.dueDate.slice(0, 30) : existing.dueDate,
        kind: patch.kind !== undefined ? patch.kind.slice(0, 30) : existing.kind,
      })
      .where(and(eq(crmActivities.id, activityId), eq(crmActivities.userId, userId)))
      .returning();
    return row ?? null;
  } catch (error) {
    console.error('Database update CRM activity failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteCrmActivityForUser(userId: number, activityId: number) {
  try {
    const [deleted] = await db
      .delete(crmActivities)
      .where(and(eq(crmActivities.id, activityId), eq(crmActivities.userId, userId)))
      .returning();
    return Boolean(deleted);
  } catch (error) {
    console.error('Database delete CRM activity failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getCrmWebhookConfigByUserId(userId: number) {
  try {
    const [row] = await db
      .select()
      .from(crmWebhookConfigs)
      .where(eq(crmWebhookConfigs.userId, userId))
      .limit(1);
    return row ?? null;
  } catch (error) {
    console.error('Database get CRM webhook config failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function upsertCrmWebhookConfigForUser(
  userId: number,
  input: {
    provider: string;
    webhookUrl: string;
    authHeaderName: string;
    authTokenValue?: string;
    clearAuthToken?: boolean;
    enabled: boolean;
  },
) {
  try {
    const existing = await getCrmWebhookConfigByUserId(userId);
    const nextToken = input.clearAuthToken
      ? ''
      : input.authTokenValue && input.authTokenValue.trim()
        ? input.authTokenValue.trim().slice(0, 512)
        : existing?.authTokenValue ?? '';

    const [row] = await db
      .insert(crmWebhookConfigs)
      .values({
        userId,
        provider: input.provider.slice(0, 40),
        webhookUrl: input.webhookUrl.slice(0, 1000),
        authHeaderName: input.authHeaderName.slice(0, 64),
        authTokenValue: nextToken,
        enabled: Boolean(input.enabled),
        lastSyncAt: existing?.lastSyncAt ?? '',
        lastSyncStatus: existing?.lastSyncStatus ?? '',
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: crmWebhookConfigs.userId,
        set: {
          provider: input.provider.slice(0, 40),
          webhookUrl: input.webhookUrl.slice(0, 1000),
          authHeaderName: input.authHeaderName.slice(0, 64),
          authTokenValue: nextToken,
          enabled: Boolean(input.enabled),
          updatedAt: new Date(),
        },
      })
      .returning();
    return row ?? null;
  } catch (error) {
    console.error('Database upsert CRM webhook config failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function updateCrmWebhookSyncStatusForUser(
  userId: number,
  lastSyncAt: string,
  lastSyncStatus: string,
) {
  try {
    const [row] = await db
      .update(crmWebhookConfigs)
      .set({
        lastSyncAt: lastSyncAt.slice(0, 60),
        lastSyncStatus: lastSyncStatus.slice(0, 300),
        updatedAt: new Date(),
      })
      .where(eq(crmWebhookConfigs.userId, userId))
      .returning();
    return row ?? null;
  } catch (error) {
    console.error('Database update CRM webhook sync status failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

import { relations } from 'drizzle-orm';
import { boolean, integer, pgTable, serial, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const cadProjects = pgTable('cad_projects', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  clientName: text('client_name').notNull().default(''),
  paramsJson: text('params_json').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const aiAuditLogs = pgTable('ai_audit_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  kind: text('kind').notNull(),
  model: text('model').notNull(),
  promptSummary: text('prompt_summary').notNull(),
  resultSummary: text('result_summary').notNull(),
  metadataJson: text('metadata_json').notNull().default('{}'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const engineeringNotes = pgTable('engineering_notes', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  content: text('content').notNull(),
  category: text('category').notNull().default('general'),
  sourceTranscript: text('source_transcript').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const verifiedCatalogRecords = pgTable(
  'verified_catalog_records',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    recordType: text('record_type').notNull(),
    recordKey: text('record_key').notNull(),
    edition: text('edition').notNull().default(''),
    verifiedBy: text('verified_by').notNull().default(''),
    verifiedAt: text('verified_at').notNull().default(''),
    payloadJson: text('payload_json').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('verified_catalog_records_user_type_key_idx').on(
      table.userId,
      table.recordType,
      table.recordKey,
    ),
  ],
);

export const crmCustomers = pgTable('crm_customers', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  company: text('company').notNull().default(''),
  ico: text('ico').notNull().default(''),
  dic: text('dic').notNull().default(''),
  email: text('email').notNull().default(''),
  phone: text('phone').notNull().default(''),
  address: text('address').notNull().default(''),
  customerType: text('customer_type').notNull().default('b2b'),
  externalCrmId: text('external_crm_id').notNull().default(''),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const crmDeals = pgTable('crm_deals', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  customerId: integer('customer_id').references(() => crmCustomers.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  stage: text('stage').notNull().default('poptavka'),
  cortizoSystemId: text('cortizo_system_id').notNull().default('cor70'),
  normEdition: text('norm_edition').notNull().default(''),
  quoteNumber: text('quote_number').notNull().default(''),
  valueExclVatCzk: integer('value_excl_vat_czk').notNull().default(0),
  valueInclVatCzk: integer('value_incl_vat_czk').notNull().default(0),
  marginPercent: integer('margin_percent').notNull().default(22),
  vatPercent: integer('vat_percent').notNull().default(21),
  currency: text('currency').notNull().default('CZK'),
  expectedCloseDate: text('expected_close_date').notNull().default(''),
  paramsJson: text('params_json').notNull().default('{}'),
  jointCheckSummary: text('joint_check_summary').notNull().default(''),
  productionReady: boolean('production_ready').notNull().default(false),
  externalDealId: text('external_deal_id').notNull().default(''),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const crmActivities = pgTable('crm_activities', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  customerId: integer('customer_id').references(() => crmCustomers.id, { onDelete: 'set null' }),
  dealId: integer('deal_id').references(() => crmDeals.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull().default('call'),
  summary: text('summary').notNull(),
  dueDate: text('due_date').notNull().default(''),
  completed: boolean('completed').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const crmWebhookConfigs = pgTable(
  'crm_webhook_configs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    provider: text('provider').notNull().default('custom'),
    webhookUrl: text('webhook_url').notNull().default(''),
    authHeaderName: text('auth_header_name').notNull().default('Authorization'),
    authTokenValue: text('auth_token_value').notNull().default(''),
    enabled: boolean('enabled').notNull().default(false),
    lastSyncAt: text('last_sync_at').notNull().default(''),
    lastSyncStatus: text('last_sync_status').notNull().default(''),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('crm_webhook_configs_user_id_idx').on(table.userId)],
);

export const usersRelations = relations(users, ({ many, one }) => ({
  projects: many(cadProjects),
  audits: many(aiAuditLogs),
  notes: many(engineeringNotes),
  catalogRecords: many(verifiedCatalogRecords),
  crmCustomers: many(crmCustomers),
  crmDeals: many(crmDeals),
  crmActivities: many(crmActivities),
  crmWebhookConfig: one(crmWebhookConfigs),
}));

export const cadProjectsRelations = relations(cadProjects, ({ one }) => ({
  owner: one(users, {
    fields: [cadProjects.userId],
    references: [users.id],
  }),
}));

export const aiAuditLogsRelations = relations(aiAuditLogs, ({ one }) => ({
  owner: one(users, {
    fields: [aiAuditLogs.userId],
    references: [users.id],
  }),
}));

export const engineeringNotesRelations = relations(engineeringNotes, ({ one }) => ({
  owner: one(users, {
    fields: [engineeringNotes.userId],
    references: [users.id],
  }),
}));

export const verifiedCatalogRecordsRelations = relations(verifiedCatalogRecords, ({ one }) => ({
  owner: one(users, {
    fields: [verifiedCatalogRecords.userId],
    references: [users.id],
  }),
}));

export const crmCustomersRelations = relations(crmCustomers, ({ one, many }) => ({
  owner: one(users, {
    fields: [crmCustomers.userId],
    references: [users.id],
  }),
  deals: many(crmDeals),
  activities: many(crmActivities),
}));

export const crmDealsRelations = relations(crmDeals, ({ one, many }) => ({
  owner: one(users, {
    fields: [crmDeals.userId],
    references: [users.id],
  }),
  customer: one(crmCustomers, {
    fields: [crmDeals.customerId],
    references: [crmCustomers.id],
  }),
  activities: many(crmActivities),
}));

export const crmActivitiesRelations = relations(crmActivities, ({ one }) => ({
  owner: one(users, {
    fields: [crmActivities.userId],
    references: [users.id],
  }),
  customer: one(crmCustomers, {
    fields: [crmActivities.customerId],
    references: [crmCustomers.id],
  }),
  deal: one(crmDeals, {
    fields: [crmActivities.dealId],
    references: [crmDeals.id],
  }),
}));

export const crmWebhookConfigsRelations = relations(crmWebhookConfigs, ({ one }) => ({
  owner: one(users, {
    fields: [crmWebhookConfigs.userId],
    references: [users.id],
  }),
}));

import type { BitcoinReconciliationEvidence, BitcoinReconciliationState } from '../lib/types.ts';
import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  bigint,
  check,
  doublePrecision,
  integer,
  index,
  jsonb,
  pgTable,
  serial,
  uniqueIndex,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const workspaces = pgTable('workspaces', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull()
    .unique(),
  stateJson: jsonb('state_json').notNull(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const ledgerTransactions = pgTable('ledger_transactions', {

  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  txRef: text('tx_ref').notNull(),
  timestamp: text('timestamp').notNull(),
  txType: text('tx_type').notNull(),
  asset: text('asset').notNull(),
  network: text('network').notNull(),
  amount: doublePrecision('amount').notNull(),
  usdValue: doublePrecision('usd_value'),
  usdValuationAt: text('usd_valuation_at'),
  usdValuationSource: text('usd_valuation_source'),
  fee: doublePrecision('fee').notNull(),
  counterparty: text('counterparty').notNull(),
  status: text('status').notNull(),
  note: text('note').notNull(),
  txHash: text('tx_hash'),
  isVerifiedOnChain: boolean('is_verified_on_chain').default(false),
  confirmationDepth: integer('confirmation_depth'),
  verifiedBlockHeight: integer('verified_block_height'),
  verifiedBlockHash: text('verified_block_hash'),
  verifiedAmountSats: bigint('verified_amount_sats', { mode: 'number' }),
  verifiedReceivingAddress: text('verified_receiving_address'),
  reconciliationEvidence: jsonb('reconciliation_evidence').$type<BitcoinReconciliationEvidence | null>(),
  reconciliationEvidenceFingerprint: text('reconciliation_evidence_fingerprint'),
  reconciliationObservedEvidenceFingerprint: text('reconciliation_observed_evidence_fingerprint'),
  reconciliationState: text('reconciliation_state').$type<BitcoinReconciliationState>(),
  reconciliationPendingSince: text('reconciliation_pending_since'),
  goalId: text('goal_id'),
  ventureId: text('venture_id'),
  createdAt: timestamp('created_at').defaultNow(),
}, (table) => ({
  userTxRefUnique: uniqueIndex('ledger_transactions_user_tx_ref_unique').on(table.userId, table.txRef),
}));


export const ledgerTransactionAttributionAudit = pgTable('ledger_transaction_attribution_audit', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'restrict' }).notNull(),
  txRef: text('tx_ref').notNull(),
  previousGoalId: text('previous_goal_id'),
  previousVentureId: text('previous_venture_id'),
  goalId: text('goal_id'),
  ventureId: text('venture_id'),
  journalEntryId: text('journal_entry_id').notNull(),
  action: text('action').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  ownerTransactionHistoryIndex: index('ledger_transaction_attribution_audit_owner_tx_idx')
    .on(table.userId, table.txRef, table.createdAt, table.id),
  validAction: check('ledger_transaction_attribution_audit_action_check',
    sql`${table.action} IN ('attributed','reassigned')`),
  hasTarget: check('ledger_transaction_attribution_audit_target_check',
    sql`${table.goalId} IS NOT NULL OR ${table.ventureId} IS NOT NULL`),
}));

export const reconciliationLeases = pgTable('reconciliation_leases', {
  leaseKey: text('lease_key').primaryKey(),
  owner: text('owner').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
}, (table) => ({
  expiresAtIdx: index('reconciliation_leases_expires_at_idx').on(table.expiresAt),
}));

export const idempotencyKeys = pgTable('idempotency_keys', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  key: text('key').notNull(),
  command: text('command').notNull(),
  responseJson: jsonb('response_json').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
}, (table) => ({
  userKeyUnique: uniqueIndex('idempotency_keys_user_key_unique').on(table.userId, table.key),
}));

export const taskExecutions = pgTable('task_executions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  executionId: text('execution_id').notNull().unique(),
  taskId: text('task_id').notNull(),
  idempotencyKey: text('idempotency_key').notNull(),
  status: text('status').notNull(),
  checkpoint: text('checkpoint').notNull(),
  resultJson: jsonb('result_json'),
  startedAt: timestamp('started_at').notNull(),
  completedAt: timestamp('completed_at'),
  updatedAt: timestamp('updated_at').notNull(),
}, (table) => ({
  userTaskIdempotencyUnique: uniqueIndex('task_executions_user_task_idempotency_unique')
    .on(table.userId, table.taskId, table.idempotencyKey),
}));

export const dailySummaryReports = pgTable('daily_summary_reports', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  reportDate: text('report_date').notNull(),
  headline: text('headline').notNull(),
  summaryText: text('summary_text').notNull(),
  dailyProfitUsd: doublePrecision('daily_profit_usd'),
  activeTasksCount: integer('active_tasks_count').notNull(),
  insightsCount: integer('insights_count').notNull(),
  chartDataJson: jsonb('chart_data_json').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});


export const storageObjects = pgTable('storage_objects', {
  id: text('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  objectKey: text('object_key').notNull().unique(),
  contentType: text('content_type').notNull(),
  fileName: text('file_name').notNull().default('file'),
  byteSize: integer('byte_size').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  ownerCreatedIndex: index('storage_objects_user_created_idx').on(table.userId, table.createdAt),
}));


export const deviceRegistrations = pgTable('device_registrations', {
  id: text('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  deviceId: text('device_id').notNull(),
  deviceName: text('device_name').notNull(),
  platform: text('platform').notNull(),
  exchangePublicKey: jsonb('exchange_public_key').notNull(),
  signingPublicKey: jsonb('signing_public_key'),
  status: text('status').notNull().default('pending'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
}, (table) => ({
  ownerDeviceUnique: uniqueIndex('device_registrations_owner_device_unique').on(table.userId, table.deviceId),
  ownerCreatedIndex: index('device_registrations_owner_created_idx').on(table.userId, table.createdAt),
}));

export const deviceRequestNonces = pgTable('device_request_nonces', {
  id: serial('id').primaryKey(),
  deviceRegistrationId: text('device_registration_id').references(() => deviceRegistrations.id, { onDelete: 'cascade' }).notNull(),
  nonce: text('nonce').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  consumedAt: timestamp('consumed_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  deviceNonceUnique: uniqueIndex('device_request_nonces_device_nonce_unique').on(table.deviceRegistrationId, table.nonce),
  expiryIndex: index('device_request_nonces_expiry_idx').on(table.expiresAt),
}));

export const deviceApprovalChallenges = pgTable('device_approval_challenges', {
  id: text('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  approverRegistrationId: text('approver_registration_id').references(() => deviceRegistrations.id, { onDelete: 'cascade' }).notNull(),
  targetRegistrationId: text('target_registration_id').references(() => deviceRegistrations.id, { onDelete: 'cascade' }).notNull(),
  nonce: text('nonce').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  consumedAt: timestamp('consumed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const deviceHttpRequestChallenges = pgTable('device_http_request_challenges', {
  id: text('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  deviceRegistrationId: text('device_registration_id').references(() => deviceRegistrations.id, { onDelete: 'cascade' }).notNull(),
  nonce: text('nonce').notNull().unique(),
  method: text('method').notNull(),
  path: text('path').notNull(),
  bodySha256: text('body_sha256').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  consumedAt: timestamp('consumed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const deviceMemoryKeyEnvelopes = pgTable('device_memory_key_envelopes', {
  id: text('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  deviceRegistrationId: text('device_registration_id').references(() => deviceRegistrations.id, { onDelete: 'cascade' }).notNull(),
  createdByDeviceRegistrationId: text('created_by_device_registration_id').references(() => deviceRegistrations.id, { onDelete: 'restrict' }).notNull(),
  keyVersion: integer('key_version').notNull(),
  envelopeVersion: integer('envelope_version').notNull(),
  algorithm: text('algorithm').notNull(),
  ephemeralPublicKey: jsonb('ephemeral_public_key').notNull(),
  salt: text('salt').notNull(),
  iv: text('iv').notNull(),
  ciphertext: text('ciphertext').notNull(),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
}, (table) => ({
  ownerDeviceVersionUnique: uniqueIndex('device_memory_key_envelopes_owner_device_version_unique')
    .on(table.userId, table.deviceRegistrationId, table.keyVersion),
  ownerCreatedIndex: index('device_memory_key_envelopes_owner_created_idx').on(table.userId, table.createdAt),
}));


export const memoryRecoveryEnvelopes = pgTable('memory_recovery_envelopes', {
  id: text('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  keyVersion: integer('key_version').notNull(),
  envelopeVersion: integer('envelope_version').notNull(),
  algorithm: text('algorithm').notNull(),
  salt: text('salt').notNull(),
  iv: text('iv').notNull(),
  ciphertext: text('ciphertext').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  ownerKeyVersionUnique: uniqueIndex('memory_recovery_envelopes_owner_key_version_unique').on(table.userId, table.keyVersion),
  ownerCreatedIndex: index('memory_recovery_envelopes_owner_created_idx').on(table.userId, table.createdAt),
}));

export const encryptedMemoryRecords = pgTable('encrypted_memory_records', {
  id: text('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  keyVersion: integer('key_version').notNull(),
  revision: integer('revision').notNull(),
  iv: text('iv').notNull(),
  ciphertext: text('ciphertext').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  ownerUpdatedIndex: index('encrypted_memory_records_owner_updated_idx').on(table.userId, table.updatedAt, table.id),
}));

export const memoryRotationCheckpoints = pgTable('memory_rotation_checkpoints', {
  id: text('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  rotationId: text('rotation_id').notNull(),
  fromKeyVersion: integer('from_key_version').notNull(),
  toKeyVersion: integer('to_key_version').notNull(),
  checkpointRevision: integer('checkpoint_revision').notNull().default(1),
  phase: text('phase').notNull(),
  checkpointJson: jsonb('checkpoint_json').notNull().$type<{
    schemaVersion: 1;
    rotationId: string;
    ownerUid: string;
    fromKeyVersion: number;
    toKeyVersion: number;
    phase: string;
    recordIds: string[];
    writtenRecordIds: string[];
    verifiedRecordIds: string[];
    createdAt: string;
    updatedAt: string;
  }>(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  ownerRotationUnique: uniqueIndex('memory_rotation_checkpoints_owner_rotation_unique').on(table.userId, table.rotationId),
  ownerUpdatedIndex: index('memory_rotation_checkpoints_owner_updated_idx').on(table.userId, table.updatedAt),
}));

export const memoryRotationSnapshots = pgTable('memory_rotation_snapshots', {
  id: text('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  rotationId: text('rotation_id').notNull(),
  fromKeyVersion: integer('from_key_version').notNull(),
  totalRecords: integer('total_records').notNull(),
  manifestSha256: text('manifest_sha256').notNull(),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
}, (table) => ({
  ownerRotationUnique: uniqueIndex('memory_rotation_snapshots_owner_rotation_unique').on(table.userId, table.rotationId),
  ownerCreatedIndex: index('memory_rotation_snapshots_owner_created_idx').on(table.userId, table.createdAt),
  oneActiveRotationPerOwner: uniqueIndex('memory_rotation_snapshots_one_active_owner_unique')
    .on(table.userId).where(sql`${table.status} = 'active'`),
}));

export const memoryRotationSnapshotRecords = pgTable('memory_rotation_snapshot_records', {
  id: text('id').primaryKey(),
  snapshotId: text('snapshot_id').references(() => memoryRotationSnapshots.id, { onDelete: 'cascade' }).notNull(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  ordinal: integer('ordinal').notNull(),
  recordId: text('record_id').notNull(),
  keyVersion: integer('key_version').notNull(),
  revision: integer('revision').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
}, (table) => ({
  snapshotOrdinalUnique: uniqueIndex('memory_rotation_snapshot_records_ordinal_unique').on(table.snapshotId, table.ordinal),
  snapshotRecordUnique: uniqueIndex('memory_rotation_snapshot_records_record_unique').on(table.snapshotId, table.recordId),
  ownerSnapshotIndex: index('memory_rotation_snapshot_records_owner_snapshot_idx').on(table.userId, table.snapshotId, table.ordinal),
}));


export const seoAuditRecords = pgTable('seo_audit_records', {
  id: text('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  pageUrl: text('page_url').notNull(),
  score: integer('score').notNull(),
  grade: text('grade').notNull(),
  evidenceCoverage: integer('evidence_coverage').notNull(),
  auditJson: jsonb('audit_json').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  ownerCreatedIndex: index('seo_audit_records_owner_created_idx').on(table.userId, table.createdAt, table.id),
  ownerUrlCreatedIndex: index('seo_audit_records_owner_url_created_idx').on(table.userId, table.pageUrl, table.createdAt),
}));


export const seoContentDraftRecords = pgTable('seo_content_draft_records', {
  id: text('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  topicId: text('topic_id').notNull(),
  primaryKeyword: text('primary_keyword').notNull(),
  title: text('title').notNull(),
  draftJson: jsonb('draft_json').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  ownerCreatedIndex: index('seo_content_draft_records_owner_created_idx').on(table.userId, table.createdAt, table.id),
  ownerKeywordIndex: index('seo_content_draft_records_owner_keyword_idx').on(table.userId, table.primaryKeyword, table.createdAt),
}));


export const seoContentDraftRevisions = pgTable('seo_content_draft_revisions', {
  id: text('id').primaryKey(),
  draftId: text('draft_id').references(() => seoContentDraftRecords.id, { onDelete: 'cascade' }).notNull(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  revisionNumber: integer('revision_number').notNull(),
  draftJson: jsonb('draft_json').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  draftRevisionUnique: uniqueIndex('seo_content_draft_revisions_draft_revision_uidx').on(table.draftId, table.revisionNumber),
  ownerDraftIndex: index('seo_content_draft_revisions_owner_draft_idx').on(table.userId, table.draftId, table.revisionNumber),
}));


export const seoContentEditorialEvents = pgTable('seo_content_editorial_events', {
  id: text('id').primaryKey(),
  draftId: text('draft_id').references(() => seoContentDraftRecords.id, { onDelete: 'cascade' }).notNull(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  actorUid: text('actor_uid').notNull(),
  eventType: text('event_type').notNull(),
  revisionNumber: integer('revision_number'),
  details: jsonb('details').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  ownerDraftEventIndex: index('seo_content_editorial_events_owner_draft_idx').on(table.userId, table.draftId, table.createdAt),
}));

export const seoPublishingOAuthStates = pgTable('seo_publishing_oauth_states', {
  stateHash: text('state_hash').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  ownerUid: text('owner_uid').notNull(),
  platform: text('platform').notNull(),
  redirectUri: text('redirect_uri').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  consumedAt: timestamp('consumed_at', { withTimezone: true }),
  connectionRecordedAt: timestamp('connection_recorded_at', { withTimezone: true }),
}, (table) => ({
  ownerExpiryIndex: index('seo_publishing_oauth_states_owner_expiry_idx').on(table.userId, table.expiresAt),
}));

export const seoPublishingConnections = pgTable('seo_publishing_connections', {
  id: text('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  platform: text('platform').notNull(),
  siteIdentifier: text('site_identifier').notNull(),
  grantedScopes: jsonb('granted_scopes').$type<string[]>().notNull().default([]),
  status: text('status').notNull(),
  tokenVaultRef: text('token_vault_ref'),
  tokenExpiresAt: timestamp('token_expires_at', { withTimezone: true }),
  lastVerifiedAt: timestamp('last_verified_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
}, (table) => ({
  grantedScopesArray: check('seo_publishing_connections_granted_scopes_array_check', sql`jsonb_typeof(${table.grantedScopes}) = 'array'`),
  ownerPlatformSiteUnique: uniqueIndex('seo_publishing_connections_owner_platform_site_uidx').on(table.userId, table.platform, table.siteIdentifier),
  ownerStatusIndex: index('seo_publishing_connections_owner_status_idx').on(table.userId, table.status, table.updatedAt),
}));

export const seoPublishingTokenVaultRecords = pgTable('seo_publishing_token_vault_records', {
  reference: text('reference').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  ownerUid: text('owner_uid').references(() => users.uid, { onDelete: 'cascade' }).notNull(),
  platform: text('platform').notNull(),
  connectionId: text('connection_id').notNull(),
  envelope: jsonb('envelope').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  ownerConnectionUnique: uniqueIndex('seo_publishing_token_vault_owner_connection_uidx').on(table.userId, table.platform, table.connectionId),
  ownerLookupIndex: index('seo_publishing_token_vault_owner_lookup_idx').on(table.userId, table.reference),
}));


export const seoPublishingVaultRotations = pgTable('seo_publishing_vault_rotations', {
  rotationId: text('rotation_id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  ownerUid: text('owner_uid').references(() => users.uid, { onDelete: 'cascade' }).notNull(),
  fromKeyVersion: integer('from_key_version').notNull(),
  toKeyVersion: integer('to_key_version').notNull(),
  status: text('status').notNull().default('running'),
  cursorReference: text('cursor_reference'),
  expectedRecordCount: integer('expected_record_count').notNull().default(0),
  processedCount: integer('processed_count').notNull().default(0),
  verifiedCount: integer('verified_count').notNull().default(0),
  lastErrorCode: text('last_error_code'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
}, (table) => ({
  ownerStatusIndex: index('seo_publishing_vault_rotations_owner_status_idx').on(table.userId, table.status, table.updatedAt),
  oneRunningRotationPerOwner: uniqueIndex('seo_publishing_vault_rotations_one_running_owner_uidx')
    .on(table.userId).where(sql`${table.status} = 'running'`),
  expectedCountCheck: check('seo_publishing_vault_rotations_expected_count_check', sql`${table.expectedRecordCount} >= 0`),
  versionCheck: check('seo_publishing_vault_rotations_version_check', sql`${table.fromKeyVersion} > 0 AND ${table.toKeyVersion} > 0 AND ${table.fromKeyVersion} <> ${table.toKeyVersion}`),
  statusCheck: check('seo_publishing_vault_rotations_status_check', sql`${table.status} IN ('running','completed','failed')`),
}));

export const seoPublishingVaultRotationEvents = pgTable('seo_publishing_vault_rotation_events', {
  id: text('id').primaryKey(),
  rotationId: text('rotation_id').references(() => seoPublishingVaultRotations.rotationId).notNull(),
  userId: integer('user_id').references(() => users.id).notNull(),
  ownerUid: text('owner_uid').references(() => users.uid).notNull(),
  eventType: text('event_type').notNull(),
  details: jsonb('details').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  ownerCreatedIndex: index('seo_publishing_vault_rotation_events_owner_created_idx').on(table.userId, table.createdAt),
  rotationCreatedIndex: index('seo_publishing_vault_rotation_events_rotation_created_idx').on(table.rotationId, table.createdAt),
  eventTypeCheck: check('seo_publishing_vault_rotation_events_type_check', sql`${table.eventType} IN ('rotation_started','batch_completed','rotation_completed','retry_eligibility_checked','retry_authorized','rotation_resumed','reconciliation_blocked')`),
}));

export const seoPublishingConnectionEvents = pgTable('seo_publishing_connection_events', {
  id: text('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  connectionId: text('connection_id').references(() => seoPublishingConnections.id, { onDelete: 'set null' }),
  platform: text('platform').notNull(),
  eventType: text('event_type').notNull(),
  details: jsonb('details').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  ownerCreatedIndex: index('seo_publishing_connection_events_owner_created_idx').on(table.userId, table.createdAt),
}));

export const memoryEntries = pgTable('memory_entries', {
  id: text('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  category: text('category').notNull(),
  memoryArea: text('memory_area').notNull().default('knowledge_experience'),
  title: text('title').notNull(),
  content: text('content').notNull(),
  outcome: text('outcome'),
  tags: jsonb('tags').$type<string[]>().notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const memoryEntriesRelations = relations(memoryEntries, ({ one }) => ({
  owner: one(users, { fields: [memoryEntries.userId], references: [users.id] }),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  workspace: one(workspaces, {
    fields: [users.id],
    references: [workspaces.userId],
  }),
  transactions: many(ledgerTransactions),
  dailySummaries: many(dailySummaryReports),
  idempotencyKeys: many(idempotencyKeys),
  taskExecutions: many(taskExecutions),
  memoryEntries: many(memoryEntries),
  encryptedMemoryRecords: many(encryptedMemoryRecords),
  storageObjects: many(storageObjects),
  deviceRegistrations: many(deviceRegistrations),
  deviceMemoryKeyEnvelopes: many(deviceMemoryKeyEnvelopes),
  memoryRecoveryEnvelopes: many(memoryRecoveryEnvelopes),
  memoryRotationCheckpoints: many(memoryRotationCheckpoints),
}));

export const workspacesRelations = relations(workspaces, ({ one }) => ({
  owner: one(users, {
    fields: [workspaces.userId],
    references: [users.id],
  }),
}));

export const idempotencyKeysRelations = relations(idempotencyKeys, ({ one }) => ({
  owner: one(users, { fields: [idempotencyKeys.userId], references: [users.id] }),
}));

export const taskExecutionsRelations = relations(taskExecutions, ({ one }) => ({
  owner: one(users, { fields: [taskExecutions.userId], references: [users.id] }),
}));

export const ledgerTransactionsRelations = relations(ledgerTransactions, ({ one }) => ({
  owner: one(users, {
    fields: [ledgerTransactions.userId],
    references: [users.id],
  }),
}));

export const dailySummaryReportsRelations = relations(dailySummaryReports, ({ one }) => ({
  owner: one(users, {
    fields: [dailySummaryReports.userId],
    references: [users.id],
  }),
}));

export const storageObjectsRelations = relations(storageObjects, ({ one }) => ({
  owner: one(users, { fields: [storageObjects.userId], references: [users.id] }),
}));

export const deviceRegistrationsRelations = relations(deviceRegistrations, ({ one }) => ({
  owner: one(users, { fields: [deviceRegistrations.userId], references: [users.id] }),
}));

import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  bigint,
  bigserial,
  doublePrecision,
  integer,
  index,
  foreignKey,
  jsonb,
  pgTable,
  serial,
  uniqueIndex,
  unique,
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
  createdAt: timestamp('created_at').defaultNow(),
}, (table) => ({
  userTxRefUnique: uniqueIndex('ledger_transactions_user_tx_ref_unique').on(table.userId, table.txRef),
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
  requestHash: text('request_hash'),
}, (table) => ({
  userTaskIdempotencyUnique: uniqueIndex('task_executions_user_task_idempotency_unique')
    .on(table.userId, table.taskId, table.idempotencyKey),
  userExecutionUnique: uniqueIndex('task_executions_user_execution_unique')
    .on(table.userId, table.executionId),
}));

export const taskExecutionEvents = pgTable('task_execution_events', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  executionId: text('execution_id').notNull(),
  taskId: text('task_id').notNull(),
  actorUid: text('actor_uid').notNull(),
  eventType: text('event_type').notNull(),
  fromStatus: text('from_status'),
  toStatus: text('to_status').notNull(),
  detailsJson: jsonb('details_json').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const jerryTaskExecutionQueue = pgTable('jerry_task_execution_queue', {
  queueId: text('queue_id').primaryKey(),
  ownerId: integer('owner_id').notNull().references(() => users.id),
  executionId: text('execution_id').notNull(),
  taskId: text('task_id').notNull(),
  executionKind: text('execution_kind').notNull(),
  idempotencyKey: text('idempotency_key').notNull(),
  requestHash: text('request_hash').notNull(),
  status: text('status').notNull().default('queued'),
  priority: integer('priority').notNull().default(0),
  attemptCount: integer('attempt_count').notNull().default(0),
  maxAttempts: integer('max_attempts').notNull().default(3),
  availableAt: timestamp('available_at', { withTimezone: true }).notNull().defaultNow(),
  leaseOwner: text('lease_owner'),
  leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
  heartbeatAt: timestamp('heartbeat_at', { withTimezone: true }),
  stopEpoch: bigint('stop_epoch', { mode: 'number' }).notNull(),
  resultJson: jsonb('result_json'),
  verificationJson: jsonb('verification_json'),
  lastError: text('last_error'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
}, (table) => ({
  ownerExecutionUnique: uniqueIndex('jerry_task_queue_execution_unique').on(table.ownerId, table.executionId),
  ownerQueueUnique: uniqueIndex('jerry_task_queue_owner_queue_unique').on(table.ownerId, table.queueId),
  ownerTaskIdempotencyUnique: uniqueIndex('jerry_task_queue_idempotency_unique').on(table.ownerId, table.taskId, table.idempotencyKey),
  claimIndex: index('jerry_task_execution_queue_claim_idx').on(table.priority.desc(), table.availableAt, table.createdAt).where(sql`status IN ('queued','retry_wait')`),
  expiredLeaseIndex: index('jerry_task_execution_queue_expired_lease_idx').on(table.leaseExpiresAt).where(sql`status = 'claimed'`),
  executionKindCheck: check('jerry_task_queue_execution_kind_check', sql`execution_kind = 'workspace_audit'`),
  requestHashCheck: check('jerry_task_queue_request_hash_check', sql`request_hash ~ '^[a-f0-9]{64}$'`),
  statusCheck: check('jerry_task_queue_status_check', sql`status IN ('queued','claimed','retry_wait','completed','failed','blocked','cancelled')`),
  priorityCheck: check('jerry_task_queue_priority_check', sql`priority BETWEEN -100 AND 100`),
  attemptsCheck: check('jerry_task_queue_attempts_check', sql`attempt_count >= 0 AND max_attempts BETWEEN 1 AND 10`),
  stopEpochCheck: check('jerry_task_queue_stop_epoch_check', sql`stop_epoch > 0`),
  resultJsonCheck: check('jerry_task_queue_result_json_check', sql`result_json IS NULL OR jsonb_typeof(result_json) = 'object'`),
  verificationJsonCheck: check('jerry_task_queue_verification_json_check', sql`verification_json IS NULL OR jsonb_typeof(verification_json) = 'object'`),
  leaseConsistencyCheck: check('jerry_task_queue_lease_consistency', sql`(status = 'claimed' AND lease_owner IS NOT NULL AND lease_expires_at IS NOT NULL AND heartbeat_at IS NOT NULL) OR (status <> 'claimed' AND lease_owner IS NULL AND lease_expires_at IS NULL AND heartbeat_at IS NULL)`),
  completionConsistencyCheck: check('jerry_task_queue_completion_consistency', sql`(status = 'completed' AND completed_at IS NOT NULL AND result_json IS NOT NULL AND verification_json IS NOT NULL) OR (status <> 'completed' AND completed_at IS NULL)`),
  executionForeignKey: foreignKey({
    name: 'jerry_task_queue_execution_id_fk',
    columns: [table.executionId],
    foreignColumns: [taskExecutions.executionId],
  }),
}));

export const jerryTaskExecutionQueueEvents = pgTable('jerry_task_execution_queue_events', {
  eventId: bigserial('event_id', { mode: 'number' }).primaryKey(),
  ownerId: integer('owner_id').notNull().references(() => users.id),
  queueId: text('queue_id').notNull(),
  executionId: text('execution_id').notNull(),
  actorId: text('actor_id').notNull(),
  eventType: text('event_type').notNull(),
  detailsJson: jsonb('details_json').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  ownerQueueIndex: index('jerry_task_execution_queue_events_owner_idx').on(table.ownerId, table.queueId, table.eventId),
  eventTypeCheck: check('jerry_task_queue_event_type_check',sql`event_type IN ('enqueued','claimed','heartbeat','lease_reclaimed','retry_scheduled','blocked','failed','verified','completed','cancelled')`),
  detailsJsonCheck: check('jerry_task_queue_event_details_json_check',sql`jsonb_typeof(details_json) = 'object'`),
  actorCheck: check('jerry_task_queue_event_actor_nonempty',sql`length(btrim(actor_id)) > 0`),
  queueIdForeignKey: foreignKey({
    name: 'jerry_task_queue_events_queue_id_fk',
    columns: [table.queueId],
    foreignColumns: [jerryTaskExecutionQueue.queueId],
  }),
  executionIdForeignKey: foreignKey({
    name: 'jerry_task_queue_events_execution_id_fk',
    columns: [table.executionId],
    foreignColumns: [taskExecutions.executionId],
  }),
}));

export const taskApprovalEvents = pgTable('task_approval_events', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  approvalId: text('approval_id').notNull(),
  subjectId: text('subject_id').notNull(),
  decision: text('decision').notNull(),
  actorUid: text('actor_uid').notNull(),
  commandKey: text('command_key').notNull(),
  occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
  previousEventHash: text('previous_event_hash'),
  eventHash: text('event_hash').notNull(),
  detailsJson: jsonb('details_json').notNull().default({}),
}, (table) => ({
  ownerApprovalUnique: uniqueIndex('task_approval_events_owner_approval_unique').on(table.userId, table.approvalId),
  ownerCommandUnique: uniqueIndex('task_approval_events_owner_command_unique').on(table.userId, table.commandKey),
  ownerOrderIndex: index('task_approval_events_owner_order_idx').on(table.userId, table.id),
}));

export const jerryWorkforceDispatchAttempts = pgTable('jerry_workforce_dispatch_attempts', {
  id: serial('id').primaryKey(),
  ownerId: integer('owner_id').references(() => users.id).notNull(),
  attemptId: text('attempt_id').notNull(),
  taskId: text('task_id').notNull(),
  executionId: text('execution_id').notNull(),
  agentId: text('agent_id').notNull(),
  capabilityVerificationId: text('capability_verification_id').notNull(),
  idempotencyKey: text('idempotency_key').notNull(),
  requestHash: text('request_hash').notNull(),
  executionEpoch: bigint('execution_epoch', { mode: 'number' }).notNull(),
  status: text('status').notNull().default('prepared'),
  adapterIdentity: text('adapter_identity'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  ownerAttemptUnique: unique('jerry_workforce_dispatch_attempt_owner_id_unique').on(table.ownerId, table.attemptId),
  ownerTaskIdempotencyUnique: uniqueIndex('jerry_workforce_dispatch_attempt_idempotency_unique').on(table.ownerId, table.taskId, table.idempotencyKey),
  ownerStatusIndex: index('jerry_workforce_dispatch_attempt_owner_status_idx').on(table.ownerId, table.status, table.updatedAt),
}));

export const jerryWorkforceDispatchEvents = pgTable('jerry_workforce_dispatch_events', {
  id: serial('id').primaryKey(),
  ownerId: integer('owner_id').notNull(),
  attemptId: text('attempt_id').notNull(),
  actorUid: text('actor_uid').notNull(),
  eventType: text('event_type').notNull(),
  fromStatus: text('from_status'),
  toStatus: text('to_status').notNull(),
  executionEpoch: doublePrecision('execution_epoch').notNull(),
  evidenceReference: text('evidence_reference'),
  detailsJson: jsonb('details_json').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  attemptIndex: index('jerry_workforce_dispatch_events_attempt_idx').on(table.ownerId, table.attemptId, table.id),
  attemptOwnerForeignKey: foreignKey({
    name: 'jerry_workforce_dispatch_events_attempt_fk',
    columns: [table.ownerId, table.attemptId],
    foreignColumns: [jerryWorkforceDispatchAttempts.ownerId, jerryWorkforceDispatchAttempts.attemptId],
  }),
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
`),
  statusCheck: check('jerry_task_queue_status_check',sql`status IN ('queued','claimed','retry_wait','completed','failed','blocked','cancelled')`),
  priorityCheck: check('jerry_task_queue_priority_check',sql`priority BETWEEN -100 AND 100`),
  attemptsCheck: check('jerry_task_queue_attempts_check',sql`attempt_count >= 0 AND max_attempts BETWEEN 1 AND 10`),
  stopEpochCheck: check('jerry_task_queue_stop_epoch_check',sql`stop_epoch > 0`),
  resultJsonCheck: check('jerry_task_queue_result_json_check',sql`result_json IS NULL OR jsonb_typeof(result_json) = 'object'`),
  verificationJsonCheck: check('jerry_task_queue_verification_json_check',sql`verification_json IS NULL OR jsonb_typeof(verification_json) = 'object'`),
  leaseConsistencyCheck: check('jerry_task_queue_lease_consistency',sql`(status = 'claimed' AND lease_owner IS NOT NULL AND lease_expires_at IS NOT NULL AND heartbeat_at IS NOT NULL) OR (status <> 'claimed' AND lease_owner IS NULL AND lease_expires_at IS NULL AND heartbeat_at IS NULL)`),
  completionConsistencyCheck: check('jerry_task_queue_completion_consistency',sql`(status = 'completed' AND completed_at IS NOT NULL AND result_json IS NOT NULL AND verification_json IS NOT NULL) OR (status <> 'completed' AND completed_at IS NULL)`),
  executionForeignKey: foreignKey({
    name: 'jerry_task_queue_execution_id_fk',
    columns: [table.executionId],
    foreignColumns: [taskExecutions.executionId],
  }),
}));

export const jerryTaskExecutionQueueEvents = pgTable('jerry_task_execution_queue_events', {
  eventId: serial('event_id').primaryKey(),
  ownerId: integer('owner_id').notNull().references(() => users.id),
  queueId: text('queue_id').notNull(),
  executionId: text('execution_id').notNull(),
  actorId: text('actor_id').notNull(),
  eventType: text('event_type').notNull(),
  detailsJson: jsonb('details_json').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  ownerQueueIndex: index('jerry_task_execution_queue_events_owner_idx').on(table.ownerId, table.queueId, table.eventId),
  queueIdForeignKey: foreignKey({
    name: 'jerry_task_queue_events_queue_id_fk',
    columns: [table.queueId],
    foreignColumns: [jerryTaskExecutionQueue.queueId],
  }),
  executionIdForeignKey: foreignKey({
    name: 'jerry_task_queue_events_execution_id_fk',
    columns: [table.executionId],
    foreignColumns: [taskExecutions.executionId],
  }),
}));

export const taskApprovalEvents = pgTable('task_approval_events', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  approvalId: text('approval_id').notNull(),
  subjectId: text('subject_id').notNull(),
  decision: text('decision').notNull(),
  actorUid: text('actor_uid').notNull(),
  commandKey: text('command_key').notNull(),
  occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
  previousEventHash: text('previous_event_hash'),
  eventHash: text('event_hash').notNull(),
  detailsJson: jsonb('details_json').notNull().default({}),
}, (table) => ({
  ownerApprovalUnique: uniqueIndex('task_approval_events_owner_approval_unique').on(table.userId, table.approvalId),
  ownerCommandUnique: uniqueIndex('task_approval_events_owner_command_unique').on(table.userId, table.commandKey),
  ownerOrderIndex: index('task_approval_events_owner_order_idx').on(table.userId, table.id),
}));

export const jerryWorkforceDispatchAttempts = pgTable('jerry_workforce_dispatch_attempts', {
  id: serial('id').primaryKey(),
  ownerId: integer('owner_id').references(() => users.id).notNull(),
  attemptId: text('attempt_id').notNull(),
  taskId: text('task_id').notNull(),
  executionId: text('execution_id').notNull(),
  agentId: text('agent_id').notNull(),
  capabilityVerificationId: text('capability_verification_id').notNull(),
  idempotencyKey: text('idempotency_key').notNull(),
  requestHash: text('request_hash').notNull(),
  executionEpoch: bigint('execution_epoch', { mode: 'number' }).notNull(),
  status: text('status').notNull().default('prepared'),
  adapterIdentity: text('adapter_identity'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  ownerAttemptUnique: unique('jerry_workforce_dispatch_attempt_owner_id_unique').on(table.ownerId, table.attemptId),
  ownerTaskIdempotencyUnique: uniqueIndex('jerry_workforce_dispatch_attempt_idempotency_unique').on(table.ownerId, table.taskId, table.idempotencyKey),
  ownerStatusIndex: index('jerry_workforce_dispatch_attempt_owner_status_idx').on(table.ownerId, table.status, table.updatedAt),
}));

export const jerryWorkforceDispatchEvents = pgTable('jerry_workforce_dispatch_events', {
  id: serial('id').primaryKey(),
  ownerId: integer('owner_id').notNull(),
  attemptId: text('attempt_id').notNull(),
  actorUid: text('actor_uid').notNull(),
  eventType: text('event_type').notNull(),
  fromStatus: text('from_status'),
  toStatus: text('to_status').notNull(),
  executionEpoch: doublePrecision('execution_epoch').notNull(),
  evidenceReference: text('evidence_reference'),
  detailsJson: jsonb('details_json').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  attemptIndex: index('jerry_workforce_dispatch_events_attempt_idx').on(table.ownerId, table.attemptId, table.id),
  attemptOwnerForeignKey: foreignKey({
    name: 'jerry_workforce_dispatch_events_attempt_fk',
    columns: [table.ownerId, table.attemptId],
    foreignColumns: [jerryWorkforceDispatchAttempts.ownerId, jerryWorkforceDispatchAttempts.attemptId],
  }),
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

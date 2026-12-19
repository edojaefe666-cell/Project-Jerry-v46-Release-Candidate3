import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const optedIn = process.env.JERRY_JOURNAL_TEST_DATABASE === '1';
const dbName = process.env.SQL_DB_NAME ?? '';

test('unverified sponsorship pledges and airdrop claims cannot change posted journal balances', {
  skip: !optedIn ? 'Set JERRY_JOURNAL_TEST_DATABASE=1 for a disposable PostgreSQL database.' : false,
}, async () => {
  assert.notEqual(process.env.NODE_ENV, 'production');
  assert.ok(process.env.SQL_HOST && process.env.SQL_USER && /test|tenant/i.test(dbName),
    'Opportunity journal integration requires a disposable test database.');
  const { createPool } = await import('./index.ts');
  const { getOrCreateUser } = await import('./users.ts');
  const { getJournalAccountBalances } = await import('./journal.ts');
  const { journalSponsorshipReceipt, journalVerifiedAirdropClaim } = await import('./opportunityJournal.ts');
  const pool = createPool();
  const uid = 'opportunity-journal-test-' + randomUUID();
  const email = uid + '@example.invalid';
  const user = await getOrCreateUser(uid, email);
  const sponsorshipId = randomUUID();
  const campaignId = randomUUID();
  const claimId = randomUUID();
  await pool.query(
    `INSERT INTO sponsorship_opportunities
      (id,user_id,idempotency_key,sponsor_name,program_name,source_url,opportunity_type,
       status,amount_minor_units,currency,owner_approval_audit_ref)
     VALUES ($1,$2,$3,'Test Sponsor','Test Grant','https://sponsor.example/grant',
       'grant','pledged',50000,'USD',$4)`,
    [sponsorshipId, user.id, 'sponsor-' + sponsorshipId, 'approval-not-consumed'],
  );
  await pool.query(
    `INSERT INTO airdrop_campaigns
      (id,user_id,idempotency_key,project_name,official_source_url,eligibility_status,
       status,source_verified_at)
     VALUES ($1,$2,$3,'Test Token','https://project.example/airdrop','eligible',
       'eligible',now())`,
    [campaignId, user.id, 'campaign-' + campaignId],
  );
  await pool.query(
    `INSERT INTO airdrop_claims
      (id,user_id,campaign_id,status,owner_authorization_audit_ref)
     VALUES ($1,$2,$3,'received_pending_verification','approval-not-consumed')`,
    [claimId, user.id, campaignId],
  );
  const before = await getJournalAccountBalances(uid);
  await assert.rejects(
    journalSponsorshipReceipt({ uid, opportunityId: sponsorshipId, approvalId: 'approval-not-consumed' }),
    /pledge, award or unreceived sponsorship/,
  );
  await assert.rejects(
    journalVerifiedAirdropClaim({ uid, claimId, approvalId: 'approval-not-consumed' }),
    /unverified or merely eligible airdrop/,
  );
  const after = await getJournalAccountBalances(uid);
  assert.deepEqual(after, before, 'Neither unverified opportunity may change any journal account balance.');
  const entries = await pool.query(
    'SELECT id FROM journal_entries WHERE user_id=$1 AND (idempotency_key LIKE $2 OR idempotency_key LIKE $3)',
    [user.id, 'sponsorship-receipt:%', 'airdrop-receipt:%'],
  );
  assert.equal(entries.rowCount, 0, 'No journal entries may be created for unverified opportunities.');
});

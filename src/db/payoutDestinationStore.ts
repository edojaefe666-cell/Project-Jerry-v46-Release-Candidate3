import { createHash } from 'node:crypto';
import { createPool } from './index.ts';

export async function persistVerifiedPayoutDestination(input: {
  ownerUid: string;
  providerAccountRef: string;
  beneficiaryId: string;
  currency: 'USD' | 'NGN';
  accountNumber: string;
  bankCode: string;
  beneficiaryName: string;
  bankName?: string;
  destinationDetailsSha256: string;
}): Promise<{ destinationTokenRef: string; verificationEvidenceSha256: string }> {
  if (!/^[1-9][0-9]*$/.test(input.beneficiaryId) ||
      !/^[a-f0-9]{64}$/.test(input.destinationDetailsSha256)) {
    throw new Error('Verified beneficiary identity or destination fingerprint is invalid.');
  }
  const environment = process.env.FLUTTERWAVE_MODE;
  if (environment !== 'test' && environment !== 'live') throw new Error('Flutterwave environment must be explicitly configured as test or live.');
  const evidence = createHash('sha256').update(JSON.stringify({
    provider: 'flutterwave', environment, providerAccountRef: input.providerAccountRef,
    beneficiaryId: input.beneficiaryId, accountNumber: input.accountNumber,
    bankCode: input.bankCode, beneficiaryName: input.beneficiaryName,
    bankName: input.bankName ?? null, currency: input.currency,
  })).digest('hex');
  const client = await createPool().connect();
  try {
    await client.query('BEGIN');
    const user = await client.query<{ id: number }>('SELECT id FROM users WHERE uid=$1', [input.ownerUid]);
    if (!user.rowCount) throw new Error('Payout owner account does not exist.');
    const userId = Number(user.rows[0].id);
    await client.query(
      `INSERT INTO payout_destination_tokens
        (user_id,destination_token_ref,provider,provider_account_ref,currency,status,
         verification_evidence_sha256,verified_at,destination_details_sha256,environment,updated_at)
       VALUES ($1,$2,'flutterwave',$3,$4,'verified',$5,now(),$6,$7,now())
       ON CONFLICT (user_id,destination_token_ref) DO UPDATE SET
         provider_account_ref=EXCLUDED.provider_account_ref,
         currency=EXCLUDED.currency,environment=EXCLUDED.environment,status='verified',
         verification_evidence_sha256=EXCLUDED.verification_evidence_sha256,
         verified_at=EXCLUDED.verified_at,
         destination_details_sha256=EXCLUDED.destination_details_sha256,
         updated_at=now()`,
      [userId, input.beneficiaryId, input.providerAccountRef, input.currency, evidence, input.destinationDetailsSha256, environment],
    );
    await client.query('COMMIT');
    return { destinationTokenRef: input.beneficiaryId, verificationEvidenceSha256: evidence };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally { client.release(); }
}

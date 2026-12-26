import { randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import {
  parsePersistedIncomeOpportunityQualificationCandidate,
  type PersistedIncomeOpportunityQualificationCandidate,
} from '../lib/incomeOpportunityQualificationCandidate.ts';

function requireOwner(uid: string): string {
  const owner = uid?.trim();
  if (!owner || owner.length > 200) throw new Error('Authenticated owner identity is required.');
  return owner;
}

/** Append one candidate only when all identities match the owner's latest persisted capture. */
export async function appendIncomeOpportunityQualificationCandidate(input: {
  uid: string;
  opportunityId: string;
  candidateIndex: number;
  qualification: PersistedIncomeOpportunityQualificationCandidate;
}): Promise<{ qualificationCandidateId: string; inserted: boolean }> {
  const uid = requireOwner(input.uid);
  if (!Number.isInteger(input.candidateIndex) || input.candidateIndex < 0 || input.candidateIndex >= 500) {
    throw new Error('Qualification candidate index is outside the supported range.');
  }
  const qualification = parsePersistedIncomeOpportunityQualificationCandidate(input.qualification);
  if (qualification.applicantCountryEvidence.ownerUid !== uid) {
    throw new Error('Applicant-country evidence must be declared by the authenticated owner.');
  }
  const client = await createPool().connect();
  try {
    await client.query('BEGIN');
    const opportunity = await client.query(
      'SELECT opportunity_id FROM jerry_income_opportunities WHERE owner_uid=$1 AND opportunity_id=$2 FOR UPDATE',
      [uid,input.opportunityId],
    );
    if (!opportunity.rowCount) throw new Error('Income opportunity was not found for this owner.');
    const latest = await client.query(
      `SELECT capture_id,content_sha256,captured_at,final_url
         FROM jerry_income_opportunity_source_captures
        WHERE owner_uid=$1 AND opportunity_id=$2
        ORDER BY captured_at DESC,created_at DESC
        LIMIT 1`,
      [uid,input.opportunityId],
    );
    if (!latest.rowCount) throw new Error('No source capture exists for this owner opportunity.');
    const capture = latest.rows[0];
    if (String(capture.capture_id) !== qualification.sourceCapture.captureId ||
        String(capture.content_sha256).trim() !== qualification.sourceCapture.contentSha256 ||
        new Date(capture.captured_at).toISOString() !== new Date(qualification.sourceCapture.capturedAt).toISOString() ||
        String(capture.final_url) !== qualification.sourceCapture.finalUrl) {
      throw new Error('Qualification candidate is detached from the latest canonical source capture.');
    }
    const id = randomUUID();
    const inserted = await client.query(
      `INSERT INTO jerry_income_opportunity_qualification_candidates
        (qualification_candidate_id,owner_uid,opportunity_id,capture_id,candidate_index,
         schema_version,source_sha256,candidate_json)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb)
       ON CONFLICT(owner_uid,capture_id,candidate_index) DO NOTHING
       RETURNING qualification_candidate_id`,
      [id,uid,input.opportunityId,qualification.sourceCapture.captureId,input.candidateIndex,
       qualification.schemaVersion,qualification.sourceCapture.contentSha256,JSON.stringify(qualification)],
    );
    if (inserted.rowCount) {
      await client.query('COMMIT');
      return { qualificationCandidateId: String(inserted.rows[0].qualification_candidate_id), inserted: true };
    }
    const existing = await client.query(
      `SELECT qualification_candidate_id,source_sha256,(candidate_json=$4::jsonb) AS same_candidate
         FROM jerry_income_opportunity_qualification_candidates
        WHERE owner_uid=$1 AND capture_id=$2 AND candidate_index=$3`,
      [uid,qualification.sourceCapture.captureId,input.candidateIndex,JSON.stringify(qualification)],
    );
    if (!existing.rowCount ||
        String(existing.rows[0].source_sha256).trim() !== qualification.sourceCapture.contentSha256 ||
        existing.rows[0].same_candidate !== true) {
      throw new Error('Qualification candidate index already contains different immutable evidence.');
    }
    await client.query('COMMIT');
    return { qualificationCandidateId: String(existing.rows[0].qualification_candidate_id), inserted: false };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/** Read only the current source-capture generation for this authenticated owner and opportunity. */
export async function readIncomeOpportunityQualificationCandidates(input: {
  uid: string;
  opportunityId: string;
}): Promise<PersistedIncomeOpportunityQualificationCandidate[]> {
  const uid = requireOwner(input.uid);
  const result = await createPool().query(
    `SELECT q.candidate_json,c.capture_id,c.content_sha256,c.captured_at,c.final_url
       FROM jerry_income_opportunity_qualification_candidates q
       JOIN jerry_income_opportunity_source_captures c
         ON c.owner_uid=q.owner_uid AND c.capture_id=q.capture_id
       JOIN jerry_income_opportunities o
         ON o.owner_uid=q.owner_uid AND o.opportunity_id=q.opportunity_id
      WHERE q.owner_uid=$1 AND q.opportunity_id=$2
        AND c.capture_id=(
          SELECT latest.capture_id FROM jerry_income_opportunity_source_captures latest
           WHERE latest.owner_uid=q.owner_uid AND latest.opportunity_id=q.opportunity_id
           ORDER BY latest.captured_at DESC,latest.created_at DESC LIMIT 1
        )
      ORDER BY q.candidate_index ASC LIMIT 500`,
    [uid,input.opportunityId],
  );
  return result.rows.map(row => {
    const parsed = parsePersistedIncomeOpportunityQualificationCandidate(row.candidate_json);
    if (parsed.applicantCountryEvidence.ownerUid !== uid) {
      throw new Error('Persisted applicant-country evidence is detached from the authenticated owner.');
    }
    if (parsed.sourceCapture.captureId !== String(row.capture_id) ||
        parsed.sourceCapture.contentSha256 !== String(row.content_sha256).trim() ||
        new Date(parsed.sourceCapture.capturedAt).toISOString() !== new Date(row.captured_at).toISOString() ||
        parsed.sourceCapture.finalUrl !== String(row.final_url)) {
      throw new Error('Persisted qualification candidate failed canonical source evidence verification.');
    }
    return parsed;
  });
}

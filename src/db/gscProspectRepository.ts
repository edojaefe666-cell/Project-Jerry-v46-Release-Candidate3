import { createHash, createHmac, randomUUID } from 'node:crypto';
import type { GscPostgresPool } from './gscCompetitorObservationRepository.ts';
import { assessGscProspectQualification, type GscProspectQualificationAssessment } from '../lib/gscProspectQualificationPolicy.ts';

export type GscProspectSource = 'public_web' | 'inbound' | 'referral' | 'interview' | 'partner' | 'community';
export type GscProspectStage = 'researched' | 'qualified' | 'engaged' | 'opportunity' | 'disqualified';
export type GscContactPermission = 'unknown' | 'opted_in' | 'opted_out' | 'public_business_contact';

export interface GscProspectInput {
  sourceType: GscProspectSource;
  sourceReference: string;
  sourceObservedAt: string;
  evidenceSummary: string;
  confidenceScore: number;
  countryCode: string;
  customerSegment: string;
  buyerProblem: string;
  contactEmail?: string;
  contactPermissionStatus?: GscContactPermission;
  contactPermissionEvidenceRef?: string;
  contactPermissionRecordedAt?: string;
  nextAction?: string;
}

export interface GscProspectRecordedAssessment extends GscProspectQualificationAssessment {
  evidenceFingerprint: string;
  assessedAt: string;
}

export interface GscProspectRecord {
  id: string;
  sourceType: GscProspectSource;
  sourceReference: string;
  sourceObservedAt: string;
  evidenceSummary: string;
  confidenceScore: number;
  countryCode: string;
  customerSegment: string;
  buyerProblem: string;
  stage: GscProspectStage;
  contactPermissionStatus: GscContactPermission;
  suppressed: boolean;
  nextAction: string | null;
  createdAt: string;
  updatedAt: string;
}

function text(value: unknown, min: number, max: number, field: string): string {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) {
    throw new Error(`${field} is invalid.`);
  }
  return value.trim();
}

function isoDate(value: unknown, field: string): string {
  const result = text(value, 20, 40, field);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(result) || !Number.isFinite(Date.parse(result))) {
    throw new Error(`${field} must be a canonical UTC ISO timestamp.`);
  }
  return result;
}

/** Owner-scoped prospect acquisition in the existing GSC pipeline; no messaging or spending is performed. */
export class PostgresGscProspectRepository {
  private readonly ownerUid: string;

  constructor(
    private readonly pool: GscPostgresPool,
    ownerUid: string,
    private readonly emailHmacSecret: string,
  ) {
    this.ownerUid = text(ownerUid, 1, 256, 'Authenticated owner UID');
    if (!pool || typeof pool.connect !== 'function') throw new Error('A PostgreSQL pool is required.');
    if (Buffer.byteLength(emailHmacSecret, 'utf8') < 32) throw new Error('A customer email HMAC secret of at least 32 bytes is required.');
  }

  async create(input: GscProspectInput): Promise<GscProspectRecord> {
    const allowedSources = new Set<GscProspectSource>(['public_web','inbound','referral','interview','partner','community']);
    if (!input || !allowedSources.has(input.sourceType)) throw new Error('Prospect source type is invalid.');
    const sourceReference = text(input.sourceReference, 1, 2048, 'Source reference');
    if (/^http:\/\//i.test(sourceReference) || (/^https:\/\//i.test(sourceReference) && !/^https:\/\/[^\s]+$/i.test(sourceReference))) {
      throw new Error('Source reference must be an HTTPS URL or a bounded non-URL evidence identifier.');
    }
    const sourceObservedAt = isoDate(input.sourceObservedAt, 'Source observed at');
    const evidenceSummary = text(input.evidenceSummary, 12, 2000, 'Evidence summary');
    if (!Number.isInteger(input.confidenceScore) || input.confidenceScore < 0 || input.confidenceScore > 100) {
      throw new Error('Confidence score must be an integer from 0 to 100.');
    }
    const countryCode = text(input.countryCode, 2, 2, 'Country code');
    if (!/^[A-Z]{2}$/.test(countryCode)) throw new Error('Country code must be ISO alpha-2 uppercase.');
    const customerSegment = text(input.customerSegment, 1, 160, 'Customer segment');
    const buyerProblem = text(input.buyerProblem, 8, 1000, 'Buyer problem');
    const nextAction = input.nextAction === undefined ? null : text(input.nextAction, 1, 500, 'Next action');
    const permission = input.contactPermissionStatus ?? 'unknown';
    if (!['unknown','opted_in','opted_out','public_business_contact'].includes(permission)) {
      throw new Error('Contact permission status is invalid.');
    }
    let permissionRef: string | null = null;
    let permissionAt: string | null = null;
    if (permission === 'opted_in') {
      permissionRef = text(input.contactPermissionEvidenceRef, 1, 256, 'Contact permission evidence reference');
      permissionAt = isoDate(input.contactPermissionRecordedAt, 'Contact permission recorded at');
    }
    if (permission !== 'opted_in' && (input.contactPermissionEvidenceRef || input.contactPermissionRecordedAt)) {
      throw new Error('Permission evidence timestamps may only accompany an explicit opt-in.');
    }
    let emailHmac: string | null = null;
    if (input.contactEmail !== undefined) {
      const email = text(input.contactEmail, 3, 254, 'Contact email').toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Contact email is invalid.');
      emailHmac = createHmac('sha256', this.emailHmacSecret).update(email, 'utf8').digest('hex');
    }
    const id = randomUUID();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query<GscProspectRecord>(
        `INSERT INTO jerry_gsc_prospects
          (owner_uid,prospect_id,source_type,source_reference,source_observed_at,evidence_summary,
           confidence_score,country_code,customer_segment,buyer_problem,contact_email_hmac_sha256,
           contact_permission_status,contact_permission_evidence_ref,contact_permission_recorded_at,
           suppressed,next_action)
         VALUES ($1,$2,$3,$4,$5::timestamptz,$6,$7,$8,$9,$10,$11,$12,$13,$14::timestamptz,$15,$16)
         RETURNING prospect_id AS id,source_type AS "sourceType",source_reference AS "sourceReference",
           source_observed_at AS "sourceObservedAt",evidence_summary AS "evidenceSummary",
           confidence_score AS "confidenceScore",country_code AS "countryCode",
           customer_segment AS "customerSegment",buyer_problem AS "buyerProblem",stage,
           contact_permission_status AS "contactPermissionStatus",suppressed,next_action AS "nextAction",
           created_at AS "createdAt",updated_at AS "updatedAt"`,
        [this.ownerUid,id,input.sourceType,sourceReference,sourceObservedAt,evidenceSummary,
         input.confidenceScore,countryCode,customerSegment,buyerProblem,emailHmac,permission,
         permissionRef,permissionAt,permission === 'opted_out',nextAction],
      );
      await client.query(
        `INSERT INTO jerry_gsc_prospect_events
          (event_id,owner_uid,prospect_id,event_type,actor_uid,evidence_reference,details)
         VALUES ($1,$2,$3,'researched',$2,$4,$5::jsonb)`,
        [randomUUID(),this.ownerUid,id,sourceReference,JSON.stringify({sourceType:input.sourceType,confidenceScore:input.confidenceScore})],
      );
      if (permission !== 'unknown') {
        await client.query(
          `INSERT INTO jerry_gsc_prospect_events
            (event_id,owner_uid,prospect_id,event_type,actor_uid,evidence_reference,details)
           VALUES ($1,$2,$3,$4,$2,$5,$6::jsonb)`,
          [randomUUID(),this.ownerUid,id,permission === 'opted_out' ? 'suppressed' : 'permission_recorded',
           permissionRef ?? sourceReference,JSON.stringify({permissionStatus:permission})],
        );
      }
      await client.query('COMMIT');
      return result.rows[0];
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Read-only qualification assessment over this authenticated owner's researched
   * prospects. No contact fields are selected, and no prospect rows are mutated.
   */
  async listQualificationAssessments(
    now = Date.now(),
    maxEvidenceAgeMs = 30 * 24 * 60 * 60 * 1000,
    limit = 100,
  ): Promise<GscProspectQualificationAssessment[]> {
    const prospects = await this.list('researched', limit);
    return prospects.map(prospect => assessGscProspectQualification({
      id: prospect.id,
      stage: prospect.stage,
      sourceObservedAt: prospect.sourceObservedAt,
      confidenceScore: prospect.confidenceScore,
      customerSegment: prospect.customerSegment,
      buyerProblem: prospect.buyerProblem,
      contactPermissionStatus: prospect.contactPermissionStatus,
      suppressed: prospect.suppressed,
    }, now, maxEvidenceAgeMs));
  }

  /** Persist an append-only assessment snapshot for each researched prospect owned by this repository. */
  async assessAndRecordQualification(
    now = Date.now(),
    maxEvidenceAgeMs = 30 * 24 * 60 * 60 * 1000,
    limit = 100,
  ): Promise<GscProspectRecordedAssessment[]> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new Error('Limit must be between 1 and 200.');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const selected = await client.query<GscProspectRecord>(
        `SELECT prospect_id AS id,source_type AS "sourceType",source_reference AS "sourceReference",
          source_observed_at AS "sourceObservedAt",evidence_summary AS "evidenceSummary",
          confidence_score AS "confidenceScore",country_code AS "countryCode",
          customer_segment AS "customerSegment",buyer_problem AS "buyerProblem",stage,
          contact_permission_status AS "contactPermissionStatus",suppressed,next_action AS "nextAction",
          created_at AS "createdAt",updated_at AS "updatedAt"
         FROM jerry_gsc_prospects WHERE owner_uid=$1 AND stage=$2
         ORDER BY updated_at DESC,prospect_id LIMIT $3 FOR SHARE`,
        [this.ownerUid,'researched',limit],
      );
      const recorded: GscProspectRecordedAssessment[] = [];
      for (const prospect of selected.rows) {
        const assessment = assessGscProspectQualification({
          id: prospect.id, stage: prospect.stage, sourceObservedAt: prospect.sourceObservedAt,
          confidenceScore: prospect.confidenceScore, customerSegment: prospect.customerSegment,
          buyerProblem: prospect.buyerProblem, contactPermissionStatus: prospect.contactPermissionStatus,
          suppressed: prospect.suppressed,
        }, now, maxEvidenceAgeMs);
        const evidenceFingerprint = createHash('sha256').update(JSON.stringify({
          id: prospect.id, sourceType: prospect.sourceType, sourceReference: prospect.sourceReference,
          sourceObservedAt: prospect.sourceObservedAt, evidenceSummary: prospect.evidenceSummary,
          confidenceScore: prospect.confidenceScore, customerSegment: prospect.customerSegment,
          buyerProblem: prospect.buyerProblem, stage: prospect.stage,
          contactPermissionStatus: prospect.contactPermissionStatus, suppressed: prospect.suppressed,
        })).digest('hex');
        const inserted = await client.query<{assessedAt:string}>(
          `INSERT INTO jerry_gsc_prospect_qualification_assessments
            (assessment_id,owner_uid,prospect_id,evidence_fingerprint,decision,evidence_status,qualification_score,assessment_json,assessed_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,to_timestamp($9 / 1000.0))
           RETURNING assessed_at AS "assessedAt"`,
          [randomUUID(),this.ownerUid,prospect.id,evidenceFingerprint,assessment.decision,
           assessment.evidenceStatus,assessment.qualificationScore,JSON.stringify(assessment),now],
        );
        recorded.push({...assessment,evidenceFingerprint,assessedAt:inserted.rows[0]?.assessedAt ?? new Date(now).toISOString()});
      }
      await client.query('COMMIT');
      return recorded;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  /** Record owner-supplied refreshed research evidence; this method performs no web fetch or outreach. */
  async refreshResearchEvidence(
    prospectIdInput: string,
    evidence: Pick<GscProspectInput, 'sourceType' | 'sourceReference' | 'sourceObservedAt' | 'evidenceSummary' | 'confidenceScore'>,
  ): Promise<GscProspectRecord> {
    const prospectId = text(prospectIdInput, 1, 80, 'Prospect ID');
    const allowedSources = new Set<GscProspectSource>(['public_web','inbound','referral','interview','partner','community']);
    if (!evidence || !allowedSources.has(evidence.sourceType)) throw new Error('Prospect source type is invalid.');
    const sourceReference = text(evidence.sourceReference, 1, 2048, 'Source reference');
    if (/^http:\/\//i.test(sourceReference) || (/^https:\/\//i.test(sourceReference) && !/^https:\/\/[^\\s]+$/i.test(sourceReference))) {
      throw new Error('Source reference must be an HTTPS URL or a bounded non-URL evidence identifier.');
    }
    const sourceObservedAt = isoDate(evidence.sourceObservedAt, 'Source observed at');
    const evidenceSummary = text(evidence.evidenceSummary, 12, 2000, 'Evidence summary');
    if (!Number.isInteger(evidence.confidenceScore) || evidence.confidenceScore < 0 || evidence.confidenceScore > 100) {
      throw new Error('Confidence score must be an integer from 0 to 100.');
    }
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query<{stage:GscProspectStage;suppressed:boolean;sourceReference:string}>(
        'SELECT stage,suppressed,source_reference AS "sourceReference" FROM jerry_gsc_prospects WHERE owner_uid=$1 AND prospect_id=$2 FOR UPDATE',
        [this.ownerUid,prospectId],
      );
      const row = current.rows[0];
      if (!row) throw new Error('Prospect was not found in this owner account.');
      if (row.stage !== 'researched') throw new Error('Only researched prospects can receive a research evidence refresh.');
      if (row.suppressed) throw new Error('Suppressed prospects cannot be refreshed through the acquisition workflow.');
      const updated = await client.query<GscProspectRecord>(
        `UPDATE jerry_gsc_prospects SET source_type=$3,source_reference=$4,source_observed_at=$5::timestamptz,
          evidence_summary=$6,confidence_score=$7,updated_at=now()
         WHERE owner_uid=$1 AND prospect_id=$2
         RETURNING prospect_id AS id,source_type AS "sourceType",source_reference AS "sourceReference",
          source_observed_at AS "sourceObservedAt",evidence_summary AS "evidenceSummary",
          confidence_score AS "confidenceScore",country_code AS "countryCode",customer_segment AS "customerSegment",
          buyer_problem AS "buyerProblem",stage,contact_permission_status AS "contactPermissionStatus",
          suppressed,next_action AS "nextAction",created_at AS "createdAt",updated_at AS "updatedAt"`,
        [this.ownerUid,prospectId,evidence.sourceType,sourceReference,sourceObservedAt,evidenceSummary,evidence.confidenceScore],
      );
      await client.query(
        `INSERT INTO jerry_gsc_prospect_events
          (event_id,owner_uid,prospect_id,event_type,actor_uid,evidence_reference,details)
         VALUES ($1,$2,$3,'updated',$2,$4,$5::jsonb)`,
        [randomUUID(),this.ownerUid,prospectId,sourceReference,JSON.stringify({
          changeType:'research_evidence_refresh',previousSourceReference:row.sourceReference,
          sourceType:evidence.sourceType,sourceObservedAt,evidenceSummary,confidenceScore:evidence.confidenceScore,
        })],
      );
      await client.query('COMMIT');
      return updated.rows[0];
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async get(prospectIdInput: string): Promise<GscProspectRecord | null> {
    const prospectId = text(prospectIdInput, 1, 80, 'Prospect ID');
    const result = await this.pool.query<GscProspectRecord>(
      `SELECT prospect_id AS id,source_type AS "sourceType",source_reference AS "sourceReference",
        source_observed_at AS "sourceObservedAt",evidence_summary AS "evidenceSummary",
        confidence_score AS "confidenceScore",country_code AS "countryCode",
        customer_segment AS "customerSegment",buyer_problem AS "buyerProblem",stage,
        contact_permission_status AS "contactPermissionStatus",suppressed,next_action AS "nextAction",
        created_at AS "createdAt",updated_at AS "updatedAt"
       FROM jerry_gsc_prospects WHERE owner_uid=$1 AND prospect_id=$2 LIMIT 1`,
      [this.ownerUid,prospectId],
    );
    return result.rows[0] ?? null;
  }

  async advanceStage(prospectIdInput: string, stage: GscProspectStage, evidenceReferenceInput?: string): Promise<GscProspectRecord> {
    const prospectId = text(prospectIdInput, 1, 80, 'Prospect ID');
    if (!['researched','qualified','engaged','opportunity','disqualified'].includes(stage)) throw new Error('Prospect stage is invalid.');
    const evidenceReference = evidenceReferenceInput === undefined ? null : text(evidenceReferenceInput, 1, 256, 'Stage evidence reference');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query<{stage:GscProspectStage;suppressed:boolean}>(
        'SELECT stage,suppressed FROM jerry_gsc_prospects WHERE owner_uid=$1 AND prospect_id=$2 FOR UPDATE',
        [this.ownerUid,prospectId],
      );
      const row = current.rows[0];
      if (!row) throw new Error('Prospect was not found in this owner account.');
      if (row.suppressed) throw new Error('A suppressed prospect cannot advance through the contact funnel.');
      const allowed: Record<GscProspectStage,GscProspectStage[]> = {
        researched:['qualified','disqualified'],
        qualified:['engaged','disqualified'],
        engaged:['opportunity','disqualified'],
        opportunity:['disqualified'],
        disqualified:[],
      };
      if (!allowed[row.stage].includes(stage)) throw new Error('Prospect stage transition is not allowed.');
      const updated = await client.query<GscProspectRecord>(
        `UPDATE jerry_gsc_prospects SET stage=$3,updated_at=now()
          WHERE owner_uid=$1 AND prospect_id=$2
          RETURNING prospect_id AS id,source_type AS "sourceType",source_reference AS "sourceReference",
           source_observed_at AS "sourceObservedAt",evidence_summary AS "evidenceSummary",
           confidence_score AS "confidenceScore",country_code AS "countryCode",
           customer_segment AS "customerSegment",buyer_problem AS "buyerProblem",stage,
           contact_permission_status AS "contactPermissionStatus",suppressed,next_action AS "nextAction",
           created_at AS "createdAt",updated_at AS "updatedAt"`,
        [this.ownerUid,prospectId,stage],
      );
      await client.query(
        `INSERT INTO jerry_gsc_prospect_events
          (event_id,owner_uid,prospect_id,event_type,actor_uid,evidence_reference,details)
         VALUES ($1,$2,$3,$4,$2,$5,$6::jsonb)`,
        [randomUUID(),this.ownerUid,prospectId,stage,evidenceReference,JSON.stringify({previousStage:row.stage,newStage:stage})],
      );
      await client.query('COMMIT');
      return updated.rows[0];
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  /** Apply a recipient-originated one-click unsubscribe. Replays are idempotent and never re-enable contact. */
  async suppressFromRecipient(prospectIdInput: string, evidenceReferenceInput: string): Promise<{ suppressed: boolean; alreadySuppressed: boolean }> {
    const prospectId = text(prospectIdInput, 1, 80, 'Prospect ID');
    const evidenceReference = text(evidenceReferenceInput, 1, 256, 'Unsubscribe evidence reference');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query<{ suppressed: boolean; contactPermissionStatus: GscContactPermission }>(
        `SELECT suppressed,contact_permission_status AS "contactPermissionStatus"
           FROM jerry_gsc_prospects WHERE owner_uid=$1 AND prospect_id=$2 FOR UPDATE`,
        [this.ownerUid, prospectId],
      );
      if (!current.rows[0]) throw new Error('Prospect was not found in this owner account.');
      if (current.rows[0].suppressed || current.rows[0].contactPermissionStatus === 'opted_out') {
        await client.query('COMMIT');
        return { suppressed: true, alreadySuppressed: true };
      }
      await client.query(
        `UPDATE jerry_gsc_prospects SET contact_permission_status='opted_out',suppressed=true,updated_at=now()
          WHERE owner_uid=$1 AND prospect_id=$2`,
        [this.ownerUid, prospectId],
      );
      await client.query(
        `INSERT INTO jerry_gsc_prospect_events
          (event_id,owner_uid,prospect_id,event_type,actor_uid,evidence_reference,details)
         VALUES ($1,$2,$3,'suppressed','recipient-unsubscribe',$4,'{"permissionStatus":"opted_out","source":"one_click"}'::jsonb)`,
        [randomUUID(), this.ownerUid, prospectId, evidenceReference],
      );
      await client.query('COMMIT');
      return { suppressed: true, alreadySuppressed: false };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async suppress(prospectIdInput: string, evidenceReferenceInput: string): Promise<GscProspectRecord> {
    const prospectId = text(prospectIdInput, 1, 80, 'Prospect ID');
    const evidenceReference = text(evidenceReferenceInput, 1, 256, 'Suppression evidence reference');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const updated = await client.query<GscProspectRecord>(
        `UPDATE jerry_gsc_prospects
            SET contact_permission_status='opted_out',suppressed=true,updated_at=now()
          WHERE owner_uid=$1 AND prospect_id=$2
          RETURNING prospect_id AS id,source_type AS "sourceType",source_reference AS "sourceReference",
           source_observed_at AS "sourceObservedAt",evidence_summary AS "evidenceSummary",
           confidence_score AS "confidenceScore",country_code AS "countryCode",
           customer_segment AS "customerSegment",buyer_problem AS "buyerProblem",stage,
           contact_permission_status AS "contactPermissionStatus",suppressed,next_action AS "nextAction",
           created_at AS "createdAt",updated_at AS "updatedAt"`,
        [this.ownerUid,prospectId],
      );
      if (!updated.rows[0]) throw new Error('Prospect was not found in this owner account.');
      await client.query(
        `INSERT INTO jerry_gsc_prospect_events
          (event_id,owner_uid,prospect_id,event_type,actor_uid,evidence_reference,details)
         VALUES ($1,$2,$3,'suppressed',$2,$4,'{"permissionStatus":"opted_out"}'::jsonb)`,
        [randomUUID(),this.ownerUid,prospectId,evidenceReference],
      );
      await client.query('COMMIT');
      return updated.rows[0];
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async list(stageInput?: string, limit = 100): Promise<GscProspectRecord[]> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new Error('Limit must be between 1 and 200.');
    if (stageInput !== undefined && !['researched','qualified','engaged','opportunity','converted','disqualified'].includes(stageInput)) {
      throw new Error('Prospect stage filter is invalid.');
    }
    const result = await this.pool.query<GscProspectRecord>(
      `SELECT prospect_id AS id,source_type AS "sourceType",source_reference AS "sourceReference",
        source_observed_at AS "sourceObservedAt",evidence_summary AS "evidenceSummary",
        confidence_score AS "confidenceScore",country_code AS "countryCode",
        customer_segment AS "customerSegment",buyer_problem AS "buyerProblem",stage,
        contact_permission_status AS "contactPermissionStatus",suppressed,next_action AS "nextAction",
        created_at AS "createdAt",updated_at AS "updatedAt"
       FROM jerry_gsc_prospects WHERE owner_uid=$1 AND ($2::text IS NULL OR stage=$2)
       ORDER BY updated_at DESC,prospect_id LIMIT $3`,
      [this.ownerUid,stageInput ?? null,limit],
    );
    return result.rows;
  }
}

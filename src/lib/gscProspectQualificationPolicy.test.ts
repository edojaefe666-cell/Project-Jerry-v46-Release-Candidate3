import test from 'node:test';
import assert from 'node:assert/strict';
import { assessGscProspectQualification } from './gscProspectQualificationPolicy.ts';

const now = Date.parse('2026-12-21T12:00:00.000Z');
const prospect = () => ({
  id: 'prospect-1',
  stage: 'researched' as const,
  sourceObservedAt: '2026-12-20T12:00:00.000Z',
  confidenceScore: 82,
  customerSegment: 'Small professional services firms',
  buyerProblem: 'Manual intake and follow-up consume billable staff time.',
  contactPermissionStatus: 'unknown' as const,
  suppressed: false,
});

test('fresh high-confidence research becomes a qualification candidate without outreach', () => {
  const result = assessGscProspectQualification(prospect(), now);
  assert.equal(result.decision, 'qualify_candidate');
  assert.equal(result.evidenceStatus, 'fresh');
  assert.equal(result.contactActionAllowed, false);
  assert.ok(result.reasons.some(reason => /permission is unknown/i.test(reason)));
});

test('stale, future-dated and invalid evidence is held for refresh', () => {
  assert.equal(assessGscProspectQualification({ ...prospect(), sourceObservedAt: '2026-11-01T00:00:00.000Z' }, now).decision, 'refresh_evidence');
  assert.equal(assessGscProspectQualification({ ...prospect(), sourceObservedAt: '2026-12-22T00:00:00.000Z' }, now).evidenceStatus, 'future_dated');
  assert.equal(assessGscProspectQualification({ ...prospect(), sourceObservedAt: 'not-a-date' }, now).evidenceStatus, 'invalid_date');
});

test('low-confidence evidence requires manual review', () => {
  assert.equal(assessGscProspectQualification({ ...prospect(), confidenceScore: 69 }, now).decision, 'manual_review');
});

test('suppressed and opted-out prospects are blocked regardless of evidence quality', () => {
  assert.equal(assessGscProspectQualification({ ...prospect(), suppressed: true, contactPermissionStatus: 'opted_in' }, now).decision, 'suppressed');
  assert.equal(assessGscProspectQualification({ ...prospect(), contactPermissionStatus: 'opted_out' }, now).decision, 'suppressed');
});

test('already advanced prospects are reported without stage mutation', () => {
  const result = assessGscProspectQualification({ ...prospect(), stage: 'qualified' }, now);
  assert.equal(result.decision, 'already_advanced');
});

test('all permission classes remain non-contacting and invalid confidence is rejected', () => {
  for (const status of ['unknown', 'opted_in', 'opted_out', 'public_business_contact'] as const) {
    assert.equal(assessGscProspectQualification({ ...prospect(), contactPermissionStatus: status }, now).contactActionAllowed, false);
  }
  assert.throws(() => assessGscProspectQualification({ ...prospect(), confidenceScore: 101 }, now), /confidence/i);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { appendIncomeOpportunityQualificationCandidate } from './incomeOpportunityQualificationStore.ts';

test('qualification persistence rejects missing owner and invalid candidate index before database access', async () => {
  const qualification = {} as never;
  await assert.rejects(appendIncomeOpportunityQualificationCandidate({
    uid:'',opportunityId:'opportunity',candidateIndex:0,qualification,
  }), /Authenticated owner/);
  await assert.rejects(appendIncomeOpportunityQualificationCandidate({
    uid:'owner',opportunityId:'opportunity',candidateIndex:-1,qualification,
  }), /candidate index/);
  await assert.rejects(appendIncomeOpportunityQualificationCandidate({
    uid:'owner',opportunityId:'opportunity',candidateIndex:500,qualification,
  }), /candidate index/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSeoDraftHistoryLimit } from './seoContentDraftStore.ts';

test('SEO draft history limit defaults and bounds are strict',()=>{
 assert.equal(normalizeSeoDraftHistoryLimit(undefined),10);
 assert.equal(normalizeSeoDraftHistoryLimit('1'),1);
 assert.equal(normalizeSeoDraftHistoryLimit('50'),50);
 for (const value of ['0','51','1.5','abc','']) assert.equal(normalizeSeoDraftHistoryLimit(value),null);
});

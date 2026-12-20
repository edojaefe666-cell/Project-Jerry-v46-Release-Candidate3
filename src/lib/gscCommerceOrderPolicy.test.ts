import test from 'node:test';
import assert from 'node:assert/strict';
import { validateGscOrderTransition } from './gscCommerceOrderPolicy.ts';

const owner = { ownerUid: 'owner-1', actorUid: 'owner-1' };

test('requires owner identity and explicit proposal approval', () => {
  assert.throws(() => validateGscOrderTransition('proposal_draft','proposal_approved',{...owner,actorUid:'other'}), /authenticated configured owner/);
  assert.throws(() => validateGscOrderTransition('proposal_draft','proposal_approved',owner), /owner approval reference/);
  assert.doesNotThrow(() => validateGscOrderTransition('proposal_draft','proposal_approved',{...owner,ownerApprovalRef:'approval-1'}));
});

test('does not allow payment request before proposal approval evidence', () => {
  assert.throws(() => validateGscOrderTransition('proposal_approved','awaiting_payment',owner), /Approved proposal evidence/);
  assert.doesNotThrow(() => validateGscOrderTransition('proposal_approved','awaiting_payment',{...owner,ownerApprovalRef:'approval-1'}));
});

test('only verified settled payment can mark an order paid', () => {
  assert.throws(() => validateGscOrderTransition('awaiting_payment','paid',{...owner,paymentReference:'provider-1'}), /verified payment settlement/);
  assert.throws(() => validateGscOrderTransition('awaiting_payment','paid',{...owner,paymentVerified:true}), /verified payment settlement/);
  assert.doesNotThrow(() => validateGscOrderTransition('awaiting_payment','paid',{...owner,paymentVerified:true,paymentReference:'provider-1'}));
});

test('requires durable delivery and customer acceptance evidence', () => {
  assert.throws(() => validateGscOrderTransition('in_fulfillment','delivered',owner), /deliverable reference/);
  assert.doesNotThrow(() => validateGscOrderTransition('in_fulfillment','delivered',{...owner,deliveryReference:'private-object-1'}));
  assert.throws(() => validateGscOrderTransition('delivered','accepted',owner), /Customer acceptance/);
  assert.doesNotThrow(() => validateGscOrderTransition('delivered','accepted',{...owner,customerAcceptanceReference:'acceptance-1'}));
});

test('requires verified refund and rejects terminal or out-of-order transitions', () => {
  assert.throws(() => validateGscOrderTransition('paid','refunded',{...owner,refundReference:'refund-1'}), /verified refunds/);
  assert.doesNotThrow(() => validateGscOrderTransition('paid','refunded',{...owner,refundVerified:true,refundReference:'refund-1'}));
  assert.throws(() => validateGscOrderTransition('proposal_draft','paid',{...owner,paymentVerified:true,paymentReference:'p-1'}), /not permitted/);
  assert.throws(() => validateGscOrderTransition('cancelled','proposal_draft',owner), /not permitted/);
});

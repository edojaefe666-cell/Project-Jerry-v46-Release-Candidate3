import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import {
  createTrustedProviderReceiptKeyRegistry,
  serializeTrustedProviderReceipt,
  type SignedProviderReceipt,
} from './taskExecutionTrustedReceipt.ts';

const NOW='2026-11-29T12:00:00.000Z';
const {publicKey,privateKey}=generateKeyPairSync('ed25519');
const registry=createTrustedProviderReceiptKeyRegistry();
registry.register({
  providerName:'test-provider',keyId:'test-key-1',
  publicKeyPem:publicKey.export({type:'spki',format:'pem'}).toString(),
  actions:['outgoing_payment','contract'],
  notBefore:'2026-11-01T00:00:00.000Z',
  notAfter:'2027-01-01T00:00:00.000Z',
});
const expected={providerName:'test-provider',executionId:'execution-123',idempotencyKey:'idem-123',action:'contract',now:new Date(NOW)};
function receipt(overrides:Partial<SignedProviderReceipt>={}):SignedProviderReceipt {
  return {
    schemaVersion:1,providerName:'test-provider',keyId:'test-key-1',
    receiptId:'receipt-123',executionId:'execution-123',
    idempotencyKey:'idem-123',action:'contract',outcome:'settled',
    externalReference:'provider-ref-123',
    issuedAt:'2026-11-29T11:59:00.000Z',
    expiresAt:'2026-11-29T12:05:00.000Z',
    ...overrides,
  };
}
function signature(value:SignedProviderReceipt):string {
  return sign(null,Buffer.from(serializeTrustedProviderReceipt(value),'utf8'),privateKey).toString('hex');
}

test('verifies correctly signed Ed25519 receipt bound to exact execution and idempotency key',()=>{
  const value=receipt();
  const result=registry.verify(value,signature(value),expected);
  assert.equal(result.verified,true);
  if(result.verified) assert.equal(result.outcome,'settled');
});

test('rejects receipt altered after signing',()=>{
  const value=receipt();
  const signed=signature(value);
  assert.deepEqual(registry.verify({...value,outcome:'not_found'},signed,expected),{verified:false,reason:'invalid_signature'});
});

test('rejects a correctly signed receipt for a different execution or idempotency key',()=>{
  const value=receipt();
  assert.deepEqual(registry.verify(value,signature(value),{...expected,executionId:'other-execution'}),{verified:false,reason:'receipt_binding_mismatch'});
  assert.deepEqual(registry.verify(value,signature(value),{...expected,idempotencyKey:'other-idempotency'}),{verified:false,reason:'receipt_binding_mismatch'});
});

test('rejects expired and excessively long-lived receipts',()=>{
  const expired=receipt({expiresAt:'2026-11-29T11:59:59.000Z'});
  assert.deepEqual(registry.verify(expired,signature(expired),expected),{verified:false,reason:'expired_receipt'});
  const long=receipt({expiresAt:'2026-11-29T12:20:00.000Z'});
  assert.deepEqual(registry.verify(long,signature(long),expected),{verified:false,reason:'invalid_time_window'});
});

test('rejects future-issued receipt outside clock-skew allowance',()=>{
  const future=receipt({issuedAt:'2026-11-29T12:06:00.000Z',expiresAt:'2026-11-29T12:10:00.000Z'});
  assert.deepEqual(registry.verify(future,signature(future),expected),{verified:false,reason:'future_receipt'});
});

test('rejects unregistered providers, unapproved actions and malformed signatures',()=>{
  const value=receipt();
  assert.deepEqual(registry.verify(value,signature(value),{...expected,providerName:'unknown-provider'}),{verified:false,reason:'provider_mismatch'});
  const action=receipt({action:'bitcoin_transfer'});
  assert.deepEqual(registry.verify(action,signature(action),{...expected,action:'bitcoin_transfer'}),{verified:false,reason:'action_not_allowed'});
  assert.deepEqual(registry.verify(value,'not-a-signature',expected),{verified:false,reason:'invalid_receipt'});
});

test('registry rejects duplicate trust roots and non-Ed25519 public keys',()=>{
  assert.throws(()=>registry.register({
    providerName:'test-provider',keyId:'test-key-1',
    publicKeyPem:publicKey.export({type:'spki',format:'pem'}).toString(),
    actions:['contract'],notBefore:'2026-11-01T00:00:00.000Z',notAfter:'2027-01-01T00:00:00.000Z',
  }),/already exists/);
  const rsa=generateKeyPairSync('rsa',{modulusLength:2048});
  assert.throws(()=>createTrustedProviderReceiptKeyRegistry().register({
    providerName:'rsa-provider',keyId:'rsa-key',
    publicKeyPem:rsa.publicKey.export({type:'spki',format:'pem'}).toString(),
    actions:['contract'],notBefore:'2026-11-01T00:00:00.000Z',notAfter:'2027-01-01T00:00:00.000Z',
  }),/Ed25519/);
});

test('rejects keys revoked before verification time',()=>{
  const revoked=createTrustedProviderReceiptKeyRegistry();
  revoked.register({
    providerName:'test-provider',keyId:'revoked-key',
    publicKeyPem:publicKey.export({type:'spki',format:'pem'}).toString(),
    actions:['contract'],notBefore:'2026-11-01T00:00:00.000Z',
    notAfter:'2027-01-01T00:00:00.000Z',revokedAt:'2026-11-29T11:59:00.000Z',
  });
  const value=receipt({keyId:'revoked-key'});
  assert.deepEqual(revoked.verify(value,signature(value),expected),{verified:false,reason:'revoked_key'});
});

test('receipt issue time must fall inside the trusted key validity window',()=>{
  const futureKey=createTrustedProviderReceiptKeyRegistry();
  futureKey.register({
    providerName:'test-provider',keyId:'future-key',
    publicKeyPem:publicKey.export({type:'spki',format:'pem'}).toString(),
    actions:['contract'],notBefore:'2026-11-29T11:59:30.000Z',
    notAfter:'2027-01-01T00:00:00.000Z',
  });
  const value=receipt({keyId:'future-key',issuedAt:'2026-11-29T11:59:00.000Z'});
  assert.deepEqual(futureKey.verify(value,signature(value),expected),{verified:false,reason:'key_not_yet_valid'});
});

test('supports deliberate key rotation and immediate revocation',()=>{
  const rotated=createTrustedProviderReceiptKeyRegistry();
  rotated.register({
    providerName:'test-provider',keyId:'old-key',
    publicKeyPem:publicKey.export({type:'spki',format:'pem'}).toString(),
    actions:['contract'],notBefore:'2026-11-01T00:00:00.000Z',
    notAfter:'2027-01-01T00:00:00.000Z',
  });
  const next=generateKeyPairSync('ed25519');
  rotated.rotate({
    providerName:'test-provider',keyId:'new-key',
    publicKeyPem:next.publicKey.export({type:'spki',format:'pem'}).toString(),
    actions:['contract'],notBefore:'2026-11-29T00:00:00.000Z',
    notAfter:'2027-01-01T00:00:00.000Z',
  });
  const oldReceipt=receipt({keyId:'old-key'});
  assert.equal(rotated.verify(oldReceipt,signature(oldReceipt),expected).verified,true);
  rotated.revoke('test-provider','old-key','2026-11-29T11:59:30.000Z');
  assert.deepEqual(rotated.verify(oldReceipt,signature(oldReceipt),expected),{verified:false,reason:'revoked_key'});
  const newReceipt=receipt({keyId:'new-key'});
  const newSignature=sign(null,Buffer.from(serializeTrustedProviderReceipt(newReceipt),'utf8'),next.privateKey).toString('hex');
  assert.equal(rotated.verify(newReceipt,newSignature,expected).verified,true);
});

test('registry is empty by default and never trusts self-submitted keys',()=>{
  const empty=createTrustedProviderReceiptKeyRegistry();
  const value=receipt();
  assert.deepEqual(empty.verify(value,signature(value),expected),{verified:false,reason:'unknown_key'});
});

test('in-memory trust-root revocation rejects future-dated timestamps',()=>{
  const guarded=createTrustedProviderReceiptKeyRegistry();
  guarded.register({
    providerName:'test-provider',keyId:'future-revoke-key',
    publicKeyPem:publicKey.export({type:'spki',format:'pem'}).toString(),
    actions:['contract'],notBefore:'2026-11-01T00:00:00.000Z',
    notAfter:'2027-01-01T00:00:00.000Z',
  });
  assert.throws(()=>guarded.revoke('test-provider','future-revoke-key',new Date(Date.now()+60*60*1000).toISOString()),/future-dated/);
});

test('in-memory trust-root revocation rejects duplicate revocation attempts',()=>{
  const guarded=createTrustedProviderReceiptKeyRegistry();
  guarded.register({
    providerName:'test-provider',keyId:'duplicate-revoke-key',
    publicKeyPem:publicKey.export({type:'spki',format:'pem'}).toString(),
    actions:['contract'],notBefore:'2026-11-01T00:00:00.000Z',
    notAfter:'2027-01-01T00:00:00.000Z',
  });
  guarded.revoke('test-provider','duplicate-revoke-key',new Date(Date.now()-1000).toISOString());
  assert.throws(()=>guarded.revoke('test-provider','duplicate-revoke-key',new Date(Date.now()).toISOString()),/already revoked/);
});

test('registry rejects reintroducing identical public-key material under a new key ID',()=>{
  const guarded=createTrustedProviderReceiptKeyRegistry();
  const publicKeyPem=publicKey.export({type:'spki',format:'pem'}).toString();
  const common={providerName:'test-provider',publicKeyPem,actions:['contract'],notBefore:'2026-11-01T00:00:00.000Z',notAfter:'2027-01-01T00:00:00.000Z'};
  guarded.register({...common,keyId:'first-identity'});
  assert.throws(()=>guarded.register({...common,keyId:'replacement-identity'}),/already exists under another trust identity/);
});

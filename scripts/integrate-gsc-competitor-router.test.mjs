import assert from 'node:assert/strict';
import test from 'node:test';
import { integrateGscCompetitorRouter } from './integrate-gsc-competitor-router.mjs';

const fixture = `import express from 'express';
const app = express();
app.use(express.json({ limit: '12mb' }));
runIdempotentWorkspaceCommand(uid, email, key, command, (current) => { const journalBtcSatoshis = await loadValue(); });
app.get('/health', (_req, res) => res.json({ ok: true }));
`;

test('mounts the authenticated GSC router after JSON parsing', () => {
  const result = integrateGscCompetitorRouter(fixture);
  const parser = result.indexOf("app.use(express.json({ limit: '12mb' }));");
  const mount = result.indexOf("app.use('/api/gsc', gscCompetitorRouter);");
  const importPosition = result.indexOf("import { gscCompetitorRouter } from './src/routes/gscCompetitorsRuntime.ts';");
  assert.ok(importPosition >= 0 && importPosition < result.indexOf('const app = express();'));
  assert.ok(parser >= 0 && mount > parser);
});


test('repairs the archived async callback that contains await', () => {
  const result = integrateGscCompetitorRouter(fixture);
  assert.ok(result.includes('runIdempotentWorkspaceCommand(uid, email, key, command, async (current) => {'));
  assert.ok(!result.includes('runIdempotentWorkspaceCommand(uid, email, key, command, (current) => {'));
});

test('integration is idempotent', () => {
  const once = integrateGscCompetitorRouter(fixture);
  assert.equal(integrateGscCompetitorRouter(once), once);
});

test('refuses a server with ambiguous or missing insertion anchors', () => {
  assert.throws(() => integrateGscCompetitorRouter('const app = express();'), /exactly one Express app/);
  assert.throws(() => integrateGscCompetitorRouter(fixture + "\n" + "const app = express();"), /exactly one Express app/);
});

test('refuses partial or duplicated prior integration', () => {
  const partial = fixture + "\napp.use('/api/gsc', gscCompetitorRouter);";
  assert.throws(() => integrateGscCompetitorRouter(partial), /partially present or duplicated/);
  const duplicate = fixture + "\n" + "import { gscCompetitorRouter } from './src/routes/gscCompetitorsRuntime.ts';";
  assert.throws(() => integrateGscCompetitorRouter(duplicate), /partially present or duplicated/);
});

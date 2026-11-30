import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createEngineeringTenantStore } from './engineeringTenantStore.ts';

 test('engineering storage is isolated by authenticated owner and survives store recreation', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jerry-engineering-tenants-'));
  try {
    const options = { workspaceRoot: path.join(root, 'workspaces'), dataRoot: path.join(root, 'data') };
    const store = createEngineeringTenantStore(options);
    const alice = store('owner-alice');
    const bob = store('owner-bob');
    const project = alice.createProject({ name: 'Alice project', kind: 'new', description: 'Private engineering workspace for Alice.' });
    assert.equal(alice.listProjects().length, 1);
    assert.equal(bob.listProjects().length, 0);
    assert.notEqual(alice.root, bob.root);
    assert.ok(!alice.root.includes('owner-alice'));
    assert.ok(!bob.root.includes('owner-bob'));

    const restartedStore = createEngineeringTenantStore(options);
    assert.equal(restartedStore('owner-alice').getProject(project.id)?.name, 'Alice project');
    assert.equal(restartedStore('owner-bob').listProjects().length, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('engineering tenant store rejects missing or oversized owner identifiers', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jerry-engineering-invalid-owner-'));
  try {
    const store = createEngineeringTenantStore({ workspaceRoot: path.join(root, 'workspaces'), dataRoot: path.join(root, 'data') });
    assert.throws(() => store(''), /authenticated owner/i);
    assert.throws(() => store('x'.repeat(257)), /authenticated owner/i);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

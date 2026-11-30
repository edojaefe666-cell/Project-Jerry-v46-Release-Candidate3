import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EngineeringControlPlane } from './engineeringControlPlane.ts';
import { createIntegratedEngineeringPlan, createEngineeringWorkBreakdown } from './multidisciplinaryIntelligence.ts';
import { materializeEngineeringWorkBreakdown } from './engineeringOrchestrationAdapter.ts';

test('materializes a multidisciplinary plan as persistent control-plane work with dependencies', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jerry-orchestration-'));
  const store = new EngineeringControlPlane(path.join(dir, 'db.sqlite'), path.join(dir, 'workspaces'));
  const project = store.createProject({ name: 'Jerry Orchestration', kind: 'new', description: 'Validate orchestration persistence.' });
  const plan = createIntegratedEngineeringPlan({ title: 'Build a secure AI cloud service', description: 'Build cloud infrastructure, APIs, AI models, data pipelines and cybersecurity controls.' });
  const breakdown = createEngineeringWorkBreakdown(plan);
  const result = materializeEngineeringWorkBreakdown(store, project.id, breakdown);
  assert.equal(result.createdCount, breakdown.items.length);
  assert.equal(store.listWorkItems(project.id).length, breakdown.items.length);
  const byKey = new Map(result.items.map(item => [item.key, item]));
  assert.deepEqual(store.listWorkDependencies(byKey.get('architecture')!.workItem.id), [byKey.get('requirements')!.workItem.id]);
  assert.ok(store.listWorkDependencies(byKey.get('integration-verification')!.workItem.id).includes(byKey.get('security-review')!.workItem.id));
  assert.ok(result.items.every(item => item.workItem.status === 'queued'));
  assert.ok(result.items.every(item => !item.workItem.approvalRequired));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('rejects unknown dependencies before creating work items', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jerry-orchestration-invalid-'));
  const store = new EngineeringControlPlane(path.join(dir, 'db.sqlite'), path.join(dir, 'workspaces'));
  const project = store.createProject({ name: 'Invalid Plan', kind: 'new', description: 'Validate dependency rejection.' });
  const breakdown = createEngineeringWorkBreakdown(createIntegratedEngineeringPlan({ title: 'Simple', description: 'No technical details.' }));
  breakdown.items[1].dependsOn = ['missing-key'];
  assert.throws(() => materializeEngineeringWorkBreakdown(store, project.id, breakdown), /Unknown dependency/);
  assert.equal(store.listWorkItems(project.id).length, 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('rejects cyclic work breakdowns before creating any work items', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jerry-orchestration-cycle-'));
  const store = new EngineeringControlPlane(path.join(dir, 'db.sqlite'), path.join(dir, 'workspaces'));
  const project = store.createProject({ name: 'Cyclic Plan', kind: 'new', description: 'Validate cycle rejection.' });
  const breakdown = createEngineeringWorkBreakdown(createIntegratedEngineeringPlan({ title: 'Simple', description: 'No technical details.' }));
  breakdown.items[0].dependsOn = [breakdown.items[1].key];
  breakdown.items[1].dependsOn = [breakdown.items[0].key];
  assert.throws(() => materializeEngineeringWorkBreakdown(store, project.id, breakdown), /contain a cycle/);
  assert.equal(store.listWorkItems(project.id).length, 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { assessTechnicalTask, createEngineeringWorkBreakdown, getTechnicalDiscipline, TECHNICAL_DISCIPLINES } from './multidisciplinaryIntelligence.ts';

test('registers all seven requested technical disciplines', () => {
  assert.equal(TECHNICAL_DISCIPLINES.length, 7);
  assert.ok(TECHNICAL_DISCIPLINES.some((d) => d.id === 'interdisciplinary_computing'));
  assert.ok(getTechnicalDiscipline('interdisciplinary_computing')?.foundations.includes('financial computing'));
});

test('captures systems, networks, operating systems and cloud foundations', () => {
  const systems = getTechnicalDiscipline('systems_networks_cloud');
  assert.ok(systems?.foundations.includes('operating systems'));
  assert.ok(systems?.foundations.includes('distributed computing'));
  assert.ok(systems?.foundations.includes('cloud infrastructure'));
});

test('captures robotics, sensors, control systems and mechanics', () => {
  const robotics = getTechnicalDiscipline('robotics_autonomous_systems');
  assert.ok(robotics?.foundations.includes('sensors'));
  assert.ok(robotics?.foundations.includes('control systems'));
  assert.ok(robotics?.foundations.includes('mechanics'));
});

test('captures software lifecycle, security, data and AI capabilities', () => {
  assert.ok(getTechnicalDiscipline('software_engineering')?.capabilities.includes('automated and integration testing'));
  assert.ok(getTechnicalDiscipline('cybersecurity_information_assurance')?.foundations.includes('cryptography'));
  assert.ok(getTechnicalDiscipline('data_science_big_data')?.foundations.includes('statistics'));
  assert.ok(getTechnicalDiscipline('artificial_intelligence_machine_learning')?.foundations.includes('natural language processing'));
});

test('identifies interdisciplinary work that needs multiple collaborating disciplines', () => {
  const result = assessTechnicalTask({
    title: 'Build a secure cloud AI platform',
    description: 'Design distributed infrastructure, machine learning models, APIs and cybersecurity controls.',
  });
  assert.ok(result.primary.length > 0);
  assert.ok(result.supporting.length > 0);
  assert.equal(result.collaborationRequired, true);
});

test('does not pretend an unrecognized task has a known specialist', () => {
  const result = assessTechnicalTask({ title: 'Unclear request', description: 'Something new.' });
  assert.deepEqual(result.primary, []);
  assert.match(result.rationale, /ask clarifying questions/);
});

import { assessTechnicalKnowledge, createIntegratedEngineeringPlan } from './multidisciplinaryIntelligence.ts';

test('creates integrated cross-disciplinary workstreams and shared validation checks', () => {
  const plan = createIntegratedEngineeringPlan({
    title: 'Model an autonomous electric vehicle fleet',
    description: 'Combine physics, mathematics, sensors, control systems, AI, cloud networks, cybersecurity and financial computing.',
  });
  assert.ok(plan.disciplines.includes('interdisciplinary_computing'));
  assert.ok(plan.disciplines.includes('robotics_autonomous_systems'));
  assert.ok(plan.disciplines.includes('artificial_intelligence_machine_learning'));
  assert.ok(plan.disciplines.includes('cybersecurity_information_assurance'));
  assert.equal(plan.workstreams.length, plan.disciplines.length);
  assert.ok(plan.integrationChecks.length >= 4);
  assert.ok(plan.ownerApprovalBoundaries.some((item) => item.includes('emergency stop')));
});

test('preserves owner-selected disciplines even when task wording does not infer them', () => {
  const plan = createIntegratedEngineeringPlan(
    { title: 'Build a useful tool', description: 'Create a prototype.' },
    ['data_science_big_data', 'software_engineering'],
  );
  assert.ok(plan.disciplines.includes('software_engineering'));
  assert.ok(!plan.disciplines.includes('financial_computing' as never));
});

test('labels knowledge verified only with traceable evidence and independent reproduction', () => {
  const verified = assessTechnicalKnowledge({
    claim: 'The encryption implementation passes the documented test vectors.',
    evidence: ['CI test report and reproducible test-vector results'],
    confidence: 0.95,
    independentlyReproduced: true,
  });
  assert.equal(verified.status, 'verified');
  const provisional = assessTechnicalKnowledge({
    claim: 'The proposed model should generalize to production traffic.',
    evidence: ['Initial offline benchmark results'],
    confidence: 0.82,
    independentlyReproduced: false,
  });
  assert.equal(provisional.status, 'provisional');
  const unverified = assessTechnicalKnowledge({
    claim: 'This approach is the fastest.',
    evidence: [],
    confidence: 0.99,
    independentlyReproduced: true,
  });
  assert.equal(unverified.status, 'unverified');
});


test('converts an integrated plan into coordinated, dependency-aware engineering work items', () => {
  const plan = createIntegratedEngineeringPlan({
    title: 'Build a secure AI cloud service',
    description: 'Implement cloud infrastructure, AI models, data pipelines, APIs and cybersecurity controls.',
  });
  const breakdown = createEngineeringWorkBreakdown(plan);
  const byKey = new Map(breakdown.items.map(item => [item.key, item]));
  assert.ok(byKey.has('requirements'));
  assert.ok(byKey.has('architecture'));
  assert.ok(byKey.has('security-review'));
  assert.ok(byKey.has('integration-verification'));
  assert.ok(byKey.has('handover'));
  assert.deepEqual(byKey.get('architecture')?.dependsOn, ['requirements']);
  assert.ok(byKey.get('integration-verification')?.dependsOn.includes('security-review'));
  assert.ok(byKey.get('handover')?.dependsOn.includes('integration-verification'));
  assert.ok(breakdown.items.every(item => item.executionMode === 'coordinated_role' && item.approvalRequired === false));
  assert.ok(breakdown.items.every(item => item.specialistRole.length > 0));
  assert.ok(breakdown.executionNotes.some(note => note.includes('not implied')));
});

test('creates a safe minimal workflow when no technical discipline is inferred', () => {
  const plan = createIntegratedEngineeringPlan({ title: 'Unclear task', description: 'A task without technical details.' });
  const breakdown = createEngineeringWorkBreakdown(plan);
  assert.deepEqual(breakdown.items.map(item => item.key), [
    'requirements', 'architecture', 'security-review', 'integration-verification', 'handover',
  ]);
  assert.deepEqual(breakdown.items.find(item => item.key === 'security-review')?.dependsOn, ['architecture']);
});

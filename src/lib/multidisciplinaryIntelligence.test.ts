import test from 'node:test';
import assert from 'node:assert/strict';
import { assessTechnicalTask, getTechnicalDiscipline, TECHNICAL_DISCIPLINES } from './multidisciplinaryIntelligence.ts';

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

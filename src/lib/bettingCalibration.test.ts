import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCalibrationReport, wilsonLowerBound, type SettledPrediction } from './bettingCalibration.ts';

const evidence = ['https://results.example.test/season'];
const rows = (wins: number, losses: number, extras: Partial<SettledPrediction>[] = []): SettledPrediction[] => [
  ...Array.from({ length: wins }, (_, i) => ({
    id: `w-${i}`, event: 'Home vs Away', market: 'Over 1.5', pick: 'Over 1.5',
    result: 'win' as const, settledAt: '2026-12-01T12:00:00Z', evidenceUrls: evidence,
  })),
  ...Array.from({ length: losses }, (_, i) => ({
    id: `l-${i}`, event: 'Home vs Away', market: 'Over 1.5', pick: 'Over 1.5',
    result: 'loss' as const, settledAt: '2026-12-01T12:00:00Z', evidenceUrls: evidence,
  })),
  ...extras.map((extra, i) => ({
    id: `x-${i}`, event: 'Cup match', market: '1X2', pick: 'Draw',
    result: 'push' as const, settledAt: '2026-12-01T12:00:00Z', ...extra,
  })),
];

test('reports win/loss sample and keeps pushes and voids out of denominator', () => {
  const report = buildCalibrationReport(rows(24, 6, [
    { id: 'push-1', result: 'push' },
    { id: 'void-1', result: 'void' },
  ]));
  assert.equal(report.totalSettled, 32);
  assert.equal(report.sampleSize, 30);
  assert.equal(report.hitRatePct, 80);
  assert.equal(report.pushes, 1);
  assert.equal(report.voids, 1);
  assert.equal(report.qualifiesForHistoricalThreshold, false);
});

test('does not pass a 70% threshold from a small or weak sample', () => {
  assert.equal(buildCalibrationReport(rows(29, 1)).qualifiesForHistoricalThreshold, false);
  assert.equal(buildCalibrationReport(rows(22, 8)).qualifiesForHistoricalThreshold, false);
});

test('requires auditable evidence before a historical threshold can pass', () => {
  const noEvidence = rows(30, 0).map((row) => ({ ...row, evidenceUrls: [] }));
  const report = buildCalibrationReport(noEvidence, { thresholdPct: 50, minimumSampleSize: 30 });
  assert.equal(report.qualifiesForHistoricalThreshold, false);
  assert.ok(report.warnings.some((warning) => warning.includes('No valid evidence URL')));
});

test('supports date windows and ignores outcomes outside the window', () => {
  const data = [
    ...rows(10, 0),
    { ...rows(1, 0)[0], id: 'later', settledAt: '2026-12-10T12:00:00Z' },
  ];
  const report = buildCalibrationReport(data, { from: '2026-12-01', to: '2026-12-02' });
  assert.equal(report.sampleSize, 10);
  assert.equal(report.totalSettled, 10);
});

test('rejects duplicate ids, invalid windows and invalid counts', () => {
  assert.throws(() => buildCalibrationReport([rows(1, 0)[0], rows(1, 0)[0]]), /unique/);
  assert.throws(() => buildCalibrationReport([], { from: '2026-12-03', to: '2026-12-01' }), /not be after/);
  assert.throws(() => wilsonLowerBound(3, 2), /valid non-negative integers/);
});

test('computes a conservative lower bound below the observed hit rate', () => {
  const lower = wilsonLowerBound(24, 30, 0.95);
  assert.ok(lower !== null && lower < 80 && lower > 60);
});

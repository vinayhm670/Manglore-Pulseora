import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePersonalBaseline,
  estimateCycleWindow,
  evaluateEarlyWarning,
} from './healthEngine.ts';
import type { MenstrualCycleEntry, VitalReading, WomenCareSymptomLog } from '../types/pulseora.ts';

function makeVital(overrides: Partial<VitalReading> & { id: string; timestamp: string }): VitalReading {
  return {
    userId: 'user-ananya',
    heartRate: 72,
    spo2: 98,
    temperature: 36.7,
    systolicBp: 116,
    diastolicBp: 76,
    sleepHours: 7.4,
    steps: 6800,
    activityContext: 'resting',
    symptoms: [],
    source: 'Manual Entry',
    isSampleData: false,
    ...overrides,
  };
}

test('computes 14-day rolling personal baseline and flags Critical SpO2 / HR + symptoms', () => {
  const now = Date.parse('2026-11-27T10:00:00Z');
  const history: VitalReading[] = Array.from({ length: 10 }, (_, idx) =>
    makeVital({
      id: `v-${idx}`,
      timestamp: new Date(now - (idx + 1) * 24 * 60 * 60 * 1000).toISOString(),
      heartRate: 70 + (idx % 3),
      spo2: 98,
      temperature: 36.7,
    })
  );

  const baseline = computePersonalBaseline(history, new Date(now).toISOString());
  assert.equal(baseline.heartRate.sufficient, true);
  assert.ok(baseline.heartRate.mean >= 70 && baseline.heartRate.mean <= 72);

  const normalReading = makeVital({ id: 'v-normal', timestamp: new Date(now).toISOString(), heartRate: 73, spo2: 98 });
  assert.equal(evaluateEarlyWarning(normalReading, baseline, history), null);

  const criticalReading = makeVital({
    id: 'v-crit',
    timestamp: new Date(now).toISOString(),
    heartRate: 132,
    spo2: 89,
    temperature: 38.6,
    symptoms: ['shortness of breath', 'dizziness'],
  });
  const alert = evaluateEarlyWarning(criticalReading, baseline, history);
  assert.ok(alert);
  assert.equal(alert.severity, 'Critical');
  assert.match(alert.recommendedNextStep, /112/);
  assert.match(alert.disclaimer, /not a medical diagnosis/i);
});

test('estimates cycle window and detects WomenCare red-flag symptoms', () => {
  const cycles: MenstrualCycleEntry[] = [
    { id: 'c1', userId: 'u1', startDate: '2026-09-25', endDate: '2026-09-29' },
    { id: 'c2', userId: 'u1', startDate: '2026-10-24', endDate: '2026-10-28' },
  ];
  const symptoms: WomenCareSymptomLog[] = [
    {
      id: 's1',
      userId: 'u1',
      date: '2026-11-26',
      bleeding: 'Heavy',
      crampsSeverity: 9,
      pelvicPainSuddenSevere: true,
      feverWithPelvicPain: true,
      faintingOrDizziness: false,
      moodChange: 'Irritable',
      fatigueLevel: 4,
      sleepChange: 'Disrupted',
    },
  ];
  const est = estimateCycleWindow(cycles, symptoms, '2026-11-27');
  assert.equal(est.averageCycleLength, 29);
  assert.equal(est.estimatedNextPeriodStart, '2026-11-22');
  assert.equal(est.redFlagDetected, true);
  assert.ok(est.redFlagReasons.length >= 2);
});

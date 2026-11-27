import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateMedicationSchedule,
  predictAdherenceAndOptimalTimes,
} from './medicationEngine.ts';
import type { MedicationDoseLog, MedicationItem } from '../types/pulseora.ts';

const meds: MedicationItem[] = [
  {
    id: 'm1',
    userId: 'u1',
    name: 'Amlodipine 5mg',
    dosage: '1 tablet',
    appearance: 'Small white octagonal tablet',
    purposePlain: 'Helps maintain healthy blood pressure',
    mealTiming: 'After food',
    scheduledTimes: ['08:00', '20:00'],
    graceMinutes: 30,
    criticalMedication: true,
    notifyCaregiverOnMiss: true,
  },
];

test('detects Due Soon, Taken, and Missed tablet slots accurately', () => {
  const now = new Date(2026, 10, 27, 9, 0, 0); // 09:00 local
  const logs: MedicationDoseLog[] = [];
  const eval1 = evaluateMedicationSchedule(meds, logs, now);
  assert.equal(eval1[0].scheduledTime, '08:00');
  assert.equal(eval1[0].status, 'Missed'); // 60m past 08:00 (> 30m grace)
  assert.equal(eval1[1].scheduledTime, '20:00');
  assert.equal(eval1[1].status, 'Upcoming');

  const dueSoonNow = new Date(2026, 10, 27, 19, 40, 0); // 19:40 -> 20m before 20:00
  const eval2 = evaluateMedicationSchedule(meds, [
    { id: 'l1', userId: 'u1', medicationId: 'm1', date: '2026-11-27', scheduledTime: '08:00', status: 'Taken', loggedAt: '2026-11-27T08:05:00Z' },
  ], dueSoonNow);
  const evening = eval2.find((e) => e.scheduledTime === '20:00');
  const morning = eval2.find((e) => e.scheduledTime === '08:00');
  assert.equal(evening?.status, 'Due Soon');
  assert.equal(morning?.status, 'Taken');
});

test('predicts high missed-dose risk for evening window and shifts nudge earlier', () => {
  const history: MedicationDoseLog[] = [
    { id: '1', userId: 'u1', medicationId: 'm1', date: '2026-11-24', scheduledTime: '08:00', status: 'Taken', loggedAt: '2026-11-24T08:05:00Z', delayMinutes: 5 },
    { id: '2', userId: 'u1', medicationId: 'm1', date: '2026-11-25', scheduledTime: '08:00', status: 'Taken', loggedAt: '2026-11-25T08:04:00Z', delayMinutes: 4 },
    { id: '3', userId: 'u1', medicationId: 'm1', date: '2026-11-24', scheduledTime: '20:00', status: 'Missed', loggedAt: '2026-11-24T21:00:00Z' },
    { id: '4', userId: 'u1', medicationId: 'm1', date: '2026-11-25', scheduledTime: '20:00', status: 'Missed', loggedAt: '2026-11-25T21:00:00Z' },
  ];

  const predictions = predictAdherenceAndOptimalTimes(meds, history);
  const morningPred = predictions.find((p) => p.windowLabel.startsWith('Morning'));
  const eveningPred = predictions.find((p) => p.windowLabel.startsWith('Evening'));

  assert.equal(morningPred?.riskLevel, 'Low');
  assert.equal(eveningPred?.riskLevel, 'High');
  assert.equal(eveningPred?.recommendedNudgeTime, '19:35'); // 25 min before 20:00
});

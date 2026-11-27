import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateRoutineSafety, filterPatientDataForRole } from './safetyEngine.ts';
import type {
  ConsentSettings,
  RoutineSafetyConfig,
  SafePassageJourney,
  UserProfile,
} from '../types/pulseora.ts';

const baseConfig: RoutineSafetyConfig = {
  userId: 'user-ananya',
  enabled: true,
  paused: false,
  consentGranted: true,
  allowOptedInLocation: true,
  allowPlannedJourneys: true,
  allowWearableActivity: true,
  checkInWindowMinutes: 15,
  escalationTimeoutMinutes: 10,
  demoMode: true,
  updatedAt: '2026-11-27T10:00:00Z',
};

const activeJourney: SafePassageJourney = {
  id: 'j1',
  userId: 'user-ananya',
  destination: 'Indiranagar Metro',
  startedAt: '2026-11-27T09:00:00Z',
  expectedArrivalAt: '2026-11-27T09:30:00Z',
  checkInIntervalMinutes: 15,
  lastCheckInAt: '2026-11-27T09:15:00Z',
  missedCheckIns: 1,
  trustedContactIds: ['c1'],
  status: 'Active',
  inactivityMinutes: 20,
};

test('Routine-Aware Safety enforces consent and never escalates on a single isolated signal', () => {
  const pausedRes = evaluateRoutineSafety(
    { ...baseConfig, paused: true },
    activeJourney,
    null,
    ['Meera Rao'],
    '2026-11-27T09:50:00Z'
  );
  assert.equal(pausedRes.triggered, false);

  const singleSignalJourney: SafePassageJourney = {
    ...activeJourney,
    expectedArrivalAt: '2026-11-27T10:30:00Z',
    missedCheckIns: 1,
    inactivityMinutes: 5,
  };
  const singleRes = evaluateRoutineSafety(
    baseConfig,
    singleSignalJourney,
    null,
    ['Meera Rao'],
    '2026-11-27T09:50:00Z'
  );
  assert.equal(singleRes.triggered, false);
  assert.equal(singleRes.signals.length, 1);

  const multiRes = evaluateRoutineSafety(
    baseConfig,
    activeJourney,
    null,
    ['Meera Rao'],
    '2026-11-27T09:50:00Z',
    true
  );
  assert.equal(multiRes.triggered, true);
  assert.ok(multiRes.signals.length >= 2);
  assert.equal(multiRes.eventDraft?.status, 'Awaiting Check-In');
});

test('RBAC and consent strictly isolate WomenCare menstrual data and unlinked patients', () => {
  const caregiver: UserProfile = {
    id: 'user-meera',
    email: 'meera@pulseora.in',
    name: 'Meera Rao',
    role: 'caregiver',
    preferredLanguage: 'en',
    linkedPatientIds: ['user-ananya'],
    createdAt: '2026-11-01T00:00:00Z',
  };
  const unlinkedDoctor: UserProfile = {
    id: 'user-other',
    email: 'other@pulseora.in',
    name: 'Other Doc',
    role: 'doctor',
    preferredLanguage: 'en',
    linkedPatientIds: [],
    createdAt: '2026-11-01T00:00:00Z',
  };
  const consent: ConsentSettings = {
    userId: 'user-ananya',
    shareVitalsWithCaregiver: true,
    shareAlertsWithCaregiver: true,
    shareMenstrualWithCaregiver: false,
    shareVitalsWithDoctor: true,
    shareAlertsWithDoctor: true,
    shareMenstrualWithDoctor: false,
    allowAiHealthContext: true,
    routineSafetyConsent: true,
    updatedAt: '2026-11-27T00:00:00Z',
  };
  const bundle = {
    patientId: 'user-ananya',
    vitals: [
      {
        id: 'v1',
        userId: 'user-ananya',
        timestamp: '2026-11-27T08:00:00Z',
        heartRate: 72,
        spo2: 98,
        temperature: 36.7,
        activityContext: 'resting' as const,
        symptoms: [],
        source: 'Manual Entry' as const,
        isSampleData: false,
      },
    ],
    cycles: [{ id: 'c1', userId: 'user-ananya', startDate: '2026-11-01' }],
    symptoms: [],
  };

  const cgView = filterPatientDataForRole(caregiver, 'user-ananya', consent, bundle);
  assert.equal(cgView.allowed, true);
  assert.equal(cgView.vitals.length, 1);
  assert.equal(cgView.cycles.length, 0); // Private by default!

  const unlinkedView = filterPatientDataForRole(unlinkedDoctor, 'user-ananya', consent, bundle);
  assert.equal(unlinkedView.allowed, false);
  assert.equal(unlinkedView.vitals.length, 0);
});

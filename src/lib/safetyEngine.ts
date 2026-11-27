import type {
  ConsentSettings,
  MenstrualCycleEntry,
  RoutineSafetyConfig,
  RoutineSafetyEvent,
  SafePassageJourney,
  UserProfile,
  VitalReading,
  WomenCareSymptomLog,
} from '../types/pulseora.ts';

export interface RoutineEvaluationResult {
  triggered: boolean;
  reason: string;
  signals: string[];
  eventDraft?: Omit<RoutineSafetyEvent, 'id'>;
}

/**
 * Evaluates Routine-Aware Safety using ONLY explicitly permitted signals.
 * Single isolated signal never triggers an automatic SOS or emergency call.
 * Requires >= 2 combined signals (or overdue arrival + missed check-in) to create a discreet check-in event.
 */
export function evaluateRoutineSafety(
  config: RoutineSafetyConfig,
  activeJourney: SafePassageJourney | null,
  latestVital: VitalReading | null,
  trustedContactNames: string[],
  nowIso: string = new Date().toISOString(),
  isSimulatedDemo = false
): RoutineEvaluationResult {
  if (!config.consentGranted || !config.enabled || config.paused) {
    return {
      triggered: false,
      reason: !config.consentGranted
        ? 'Explicit consent is not granted.'
        : config.paused
          ? 'Routine-Aware Safety is paused by user.'
          : 'Routine-Aware Safety is disabled.',
      signals: [],
    };
  }

  const signals: string[] = [];
  const nowMs = Date.parse(nowIso);

  if (config.allowPlannedJourneys && activeJourney && activeJourney.status !== 'Arrived') {
    const expectedMs = Date.parse(activeJourney.expectedArrivalAt);
    if (!Number.isNaN(expectedMs) && nowMs > expectedMs + 5 * 60 * 1000) {
      const overdueMin = Math.round((nowMs - expectedMs) / 60000);
      signals.push(`Expected arrival overdue by ${overdueMin} min`);
    }

    if (activeJourney.missedCheckIns >= 1) {
      signals.push(`${activeJourney.missedCheckIns} missed Safe Passage check-in(s)`);
    }

    if (
      config.allowOptedInLocation &&
      activeJourney.routeDeviationDetected
    ) {
      signals.push('Unexpected route deviation reported during planned journey');
    }

    if (
      typeof activeJourney.inactivityMinutes === 'number' &&
      activeJourney.inactivityMinutes >= config.checkInWindowMinutes
    ) {
      signals.push(`Prolonged inactivity (${activeJourney.inactivityMinutes} min) during journey`);
    }
  }

  if (
    config.allowWearableActivity &&
    latestVital &&
    activeJourney &&
    activeJourney.status !== 'Arrived' &&
    latestVital.heartRate >= 120 &&
    latestVital.activityContext === 'resting'
  ) {
    signals.push(`Elevated heart rate (${latestVital.heartRate} bpm) with no movement`);
  }

  // Never treat 1 isolated signal as proof of danger
  if (signals.length < 2) {
    return {
      triggered: false,
      reason:
        signals.length === 1
          ? `Single signal (${signals[0]}) noted; waiting for corroborating signal or scheduled reminder rather than escalating.`
          : 'All routine patterns appear normal.',
      signals,
    };
  }

  return {
    triggered: true,
    reason: 'Multiple opted-in routine signals crossed configured safety thresholds.',
    signals,
    eventDraft: {
      userId: config.userId,
      detectedAt: nowIso,
      signals,
      summary: `Routine check-in requested: ${signals.join('; ')}.`,
      status: 'Awaiting Check-In',
      escalatedToContacts: trustedContactNames,
      isSimulatedDemo,
    },
  };
}

export interface PatientRecordBundle {
  patientId: string;
  vitals: VitalReading[];
  cycles: MenstrualCycleEntry[];
  symptoms: WomenCareSymptomLog[];
}

export function filterPatientDataForRole(
  viewer: UserProfile,
  patientId: string,
  consent: ConsentSettings,
  bundle: PatientRecordBundle
): { allowed: boolean; vitals: VitalReading[]; cycles: MenstrualCycleEntry[]; symptoms: WomenCareSymptomLog[]; reason?: string } {
  if (viewer.id === patientId && viewer.role === 'patient') {
    return {
      allowed: true,
      vitals: bundle.vitals,
      cycles: bundle.cycles,
      symptoms: bundle.symptoms,
    };
  }

  const isLinked = viewer.linkedPatientIds.includes(patientId);
  if (!isLinked) {
    return {
      allowed: false,
      vitals: [],
      cycles: [],
      symptoms: [],
      reason: 'Access denied: user is not an authorized caregiver or doctor for this patient.',
    };
  }

  if (viewer.role === 'caregiver') {
    return {
      allowed: consent.shareVitalsWithCaregiver,
      vitals: consent.shareVitalsWithCaregiver ? bundle.vitals : [],
      cycles: consent.shareMenstrualWithCaregiver ? bundle.cycles : [],
      symptoms: consent.shareMenstrualWithCaregiver ? bundle.symptoms : [],
      reason: consent.shareVitalsWithCaregiver ? undefined : 'Caregiver vitals sharing is disabled by patient consent.',
    };
  }

  if (viewer.role === 'doctor') {
    return {
      allowed: consent.shareVitalsWithDoctor,
      vitals: consent.shareVitalsWithDoctor ? bundle.vitals : [],
      cycles: consent.shareMenstrualWithDoctor ? bundle.cycles : [],
      symptoms: consent.shareMenstrualWithDoctor ? bundle.symptoms : [],
      reason: consent.shareVitalsWithDoctor ? undefined : 'Doctor vitals sharing is disabled by patient consent.',
    };
  }

  return {
    allowed: false,
    vitals: [],
    cycles: [],
    symptoms: [],
    reason: 'Unauthorized role access.',
  };
}

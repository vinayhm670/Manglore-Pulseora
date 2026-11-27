import type {
  AlertSeverity,
  CycleEstimation,
  HealthAlert,
  MenstrualCycleEntry,
  MetricBaseline,
  PersonalBaseline,
  VitalReading,
  WomenCareSymptomLog,
} from '../types/pulseora.ts';

function computeMetricStats(values: number[]): MetricBaseline {
  if (values.length === 0) {
    return {
      mean: 0,
      stdDev: 0,
      min: 0,
      max: 0,
      sampleCount: 0,
      sufficient: false,
    };
  }
  const sum = values.reduce((acc, v) => acc + v, 0);
  const mean = Number((sum / values.length).toFixed(1));
  const variance =
    values.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / Math.max(1, values.length);
  const stdDev = Number(Math.sqrt(variance).toFixed(2));
  return {
    mean,
    stdDev,
    min: Math.min(...values),
    max: Math.max(...values),
    sampleCount: values.length,
    sufficient: values.length >= 5,
  };
}

export function computePersonalBaseline(
  vitals: VitalReading[],
  referenceIso?: string,
  windowDays = 14
): PersonalBaseline {
  const refMs = referenceIso ? Date.parse(referenceIso) : Date.now();
  const cutoffMs = refMs - windowDays * 24 * 60 * 60 * 1000;

  // Exclude acute crisis spikes (>=125 bpm at rest or SpO2 <=91) from healthy baseline if enough normal history exists
  const windowReadings = vitals.filter((v) => {
    const t = Date.parse(v.timestamp);
    return !Number.isNaN(t) && t >= cutoffMs && t <= refMs;
  });

  const nonAcute = windowReadings.filter(
    (v) => !(v.activityContext === 'resting' && v.heartRate >= 125) && v.spo2 > 91
  );
  const source = nonAcute.length >= 5 ? nonAcute : windowReadings;

  return {
    windowDays,
    computedAt: new Date(refMs).toISOString(),
    heartRate: computeMetricStats(source.map((v) => v.heartRate)),
    spo2: computeMetricStats(source.map((v) => v.spo2)),
    temperature: computeMetricStats(source.map((v) => v.temperature)),
    systolicBp: computeMetricStats(
      source.map((v) => v.systolicBp).filter((x): x is number => typeof x === 'number')
    ),
    sleepHours: computeMetricStats(
      source.map((v) => v.sleepHours).filter((x): x is number => typeof x === 'number')
    ),
    steps: computeMetricStats(
      source.map((v) => v.steps).filter((x): x is number => typeof x === 'number')
    ),
  };
}

const HIGH_RISK_SYMPTOMS = [
  'chest discomfort',
  'chest tightness',
  'shortness of breath',
  'dizziness',
  'fainting',
  'confusion',
  'severe headache',
];

export function evaluateEarlyWarning(
  reading: VitalReading,
  baseline: PersonalBaseline,
  recentHistory: VitalReading[] = []
): Omit<HealthAlert, 'id' | 'caregiverNotificationAttempted' | 'caregiverNotificationConfirmed'> | null {
  const signals: { metric: string; weight: number; detail: string; baselineNote?: string; observed: string }[] = [];

  // 1. SpO2 deterministic clinical & baseline check
  if (reading.spo2 <= 90) {
    signals.push({
      metric: 'Blood Oxygen (SpO₂)',
      weight: 4,
      detail: `SpO₂ dropped to ${reading.spo2}% (critical low threshold ≤ 90%).`,
      baselineNote: baseline.spo2.sufficient ? `${baseline.spo2.mean}%` : undefined,
      observed: `${reading.spo2}%`,
    });
  } else if (reading.spo2 <= 93) {
    signals.push({
      metric: 'Blood Oxygen (SpO₂)',
      weight: 3,
      detail: `SpO₂ is ${reading.spo2}%, below safe resting oxygen band (95–100%).`,
      baselineNote: baseline.spo2.sufficient ? `${baseline.spo2.mean}%` : undefined,
      observed: `${reading.spo2}%`,
    });
  } else if (baseline.spo2.sufficient && baseline.spo2.mean - reading.spo2 >= 3) {
    signals.push({
      metric: 'Blood Oxygen (SpO₂)',
      weight: 2,
      detail: `SpO₂ (${reading.spo2}%) is ${(baseline.spo2.mean - reading.spo2).toFixed(1)}% below personal baseline (${baseline.spo2.mean}%).`,
      baselineNote: `${baseline.spo2.mean}%`,
      observed: `${reading.spo2}%`,
    });
  }

  // 2. Heart rate context-aware baseline check
  const isResting = reading.activityContext === 'resting' || reading.activityContext === 'sleeping';
  const hrBaseline = baseline.heartRate.sufficient ? baseline.heartRate.mean : 72;
  const hrDelta = reading.heartRate - hrBaseline;

  if (isResting && (reading.heartRate >= 130 || reading.heartRate <= 42)) {
    signals.push({
      metric: 'Heart Rate',
      weight: 4,
      detail: `Resting heart rate of ${reading.heartRate} bpm is critically outside safe resting limits (baseline ${hrBaseline} bpm).`,
      baselineNote: `${hrBaseline} bpm`,
      observed: `${reading.heartRate} bpm`,
    });
  } else if (isResting && (reading.heartRate >= 110 || hrDelta >= 28 || reading.heartRate <= 48)) {
    signals.push({
      metric: 'Heart Rate',
      weight: 3,
      detail: `Resting heart rate (${reading.heartRate} bpm) is ${hrDelta >= 0 ? `+${hrDelta.toFixed(0)}` : hrDelta.toFixed(0)} bpm vs. your 14-day baseline (${hrBaseline} bpm).`,
      baselineNote: `${hrBaseline} bpm`,
      observed: `${reading.heartRate} bpm`,
    });
  } else if (isResting && baseline.heartRate.sufficient && Math.abs(hrDelta) >= 18) {
    signals.push({
      metric: 'Heart Rate',
      weight: 1,
      detail: `Resting heart rate (${reading.heartRate} bpm) shifted ${Math.abs(hrDelta).toFixed(0)} bpm from your personal baseline (${hrBaseline} bpm).`,
      baselineNote: `${hrBaseline} bpm`,
      observed: `${reading.heartRate} bpm`,
    });
  }

  // 3. Temperature check
  const tempBase = baseline.temperature.sufficient ? baseline.temperature.mean : 36.7;
  if (reading.temperature >= 39.4 || reading.temperature <= 35.0) {
    signals.push({
      metric: 'Body Temperature',
      weight: 3,
      detail: `Body temperature is ${reading.temperature.toFixed(1)}°C (high fever / hypothermia range vs. baseline ${tempBase}°C).`,
      baselineNote: `${tempBase}°C`,
      observed: `${reading.temperature.toFixed(1)}°C`,
    });
  } else if (reading.temperature >= 38.0) {
    signals.push({
      metric: 'Body Temperature',
      weight: 2,
      detail: `Elevated temperature (${reading.temperature.toFixed(1)}°C), +${(reading.temperature - tempBase).toFixed(1)}°C above personal baseline (${tempBase}°C).`,
      baselineNote: `${tempBase}°C`,
      observed: `${reading.temperature.toFixed(1)}°C`,
    });
  }

  // 4. Blood pressure check
  if (typeof reading.systolicBp === 'number' && typeof reading.diastolicBp === 'number') {
    if (reading.systolicBp >= 180 || reading.diastolicBp >= 120) {
      signals.push({
        metric: 'Blood Pressure',
        weight: 4,
        detail: `Blood pressure ${reading.systolicBp}/${reading.diastolicBp} mmHg exceeds urgent threshold (≥180/120 mmHg).`,
        observed: `${reading.systolicBp}/${reading.diastolicBp} mmHg`,
      });
    } else if (reading.systolicBp >= 145 || reading.diastolicBp >= 95 || reading.systolicBp < 88) {
      signals.push({
        metric: 'Blood Pressure',
        weight: 2,
        detail: `Blood pressure ${reading.systolicBp}/${reading.diastolicBp} mmHg is outside typical resting range.`,
        observed: `${reading.systolicBp}/${reading.diastolicBp} mmHg`,
      });
    }
  }

  // 5. Symptom & repeated reading duration check
  const matchingRedSymptoms = reading.symptoms.filter((s) =>
    HIGH_RISK_SYMPTOMS.some((r) => s.toLowerCase().includes(r))
  );
  if (matchingRedSymptoms.length > 0) {
    signals.push({
      metric: 'Reported Symptoms',
      weight: 2,
      detail: `User reported high-attention symptom(s): ${matchingRedSymptoms.join(', ')}.`,
      observed: matchingRedSymptoms.join(', '),
    });
  }

  // Repeated unusual readings in last 24h
  const recentAbnormalCount = recentHistory.filter(
    (r) =>
      r.id !== reading.id &&
      (r.spo2 <= 94 || (r.activityContext === 'resting' && r.heartRate >= 105) || r.temperature >= 38.0)
  ).length;

  const totalWeight =
    signals.reduce((acc, s) => acc + s.weight, 0) + (recentAbnormalCount >= 2 && signals.length > 0 ? 1 : 0);

  if (signals.length === 0) {
    return null;
  }

  let severity: AlertSeverity = 'Monitor';
  if (totalWeight >= 5 || signals.some((s) => s.weight >= 4)) {
    severity = 'Critical';
  } else if (totalWeight >= 3) {
    severity = 'High Risk';
  } else {
    severity = 'Monitor';
  }

  const primary = signals.slice().sort((a, b) => b.weight - a.weight)[0];
  const recommendedNextStep =
    severity === 'Critical'
      ? 'Sit or lie down safely, avoid exertion, notify your caregiver immediately, and seek urgent medical evaluation or dial 112 if symptoms worsen.'
      : severity === 'High Risk'
        ? 'Rest quietly for 15 minutes, hydrate, re-check your reading, and consult a healthcare professional or notify your caregiver.'
        : 'Rest, stay hydrated, and re-measure in 30–60 minutes to confirm whether the trend returns to your personal baseline.';

  return {
    userId: reading.userId,
    severity,
    status: 'Alert generated',
    triggerMetric: signals.map((s) => s.metric).join(' + '),
    whatChanged: primary.detail,
    whyFlagged:
      signals.map((s) => s.detail).join(' ') +
      (recentAbnormalCount >= 2 ? ` Repeated unusual readings (${recentAbnormalCount}) observed recently.` : ''),
    recommendedNextStep,
    baselineValue: primary.baselineNote,
    observedValue: primary.observed,
    triggeredAt: reading.timestamp,
    disclaimer:
      'Early-warning decision support only — not a medical diagnosis or replacement for emergency clinical care.',
    isSampleData: reading.isSampleData,
  };
}

export function estimateCycleWindow(
  cycles: MenstrualCycleEntry[],
  recentSymptoms: WomenCareSymptomLog[] = [],
  todayIso?: string
): CycleEstimation {
  const redFlagReasons: string[] = [];
  for (const s of recentSymptoms.slice(0, 7)) {
    if (s.pelvicPainSuddenSevere) {
      redFlagReasons.push(`Sudden severe pelvic pain logged on ${s.date}.`);
    }
    if (s.feverWithPelvicPain) {
      redFlagReasons.push(`Fever alongside pelvic pain logged on ${s.date}.`);
    }
    if (s.faintingOrDizziness) {
      redFlagReasons.push(`Fainting or severe dizziness logged on ${s.date}.`);
    }
    if (s.bleeding === 'Heavy' && s.crampsSeverity >= 8) {
      redFlagReasons.push(`Unusually heavy bleeding with severe cramps (${s.crampsSeverity}/10) on ${s.date}.`);
    }
  }

  if (cycles.length === 0) {
    return {
      averageCycleLength: 28,
      estimatedNextPeriodStart: null,
      estimatedWindowStart: null,
      estimatedWindowEnd: null,
      currentCycleDay: null,
      currentPhaseLabel: 'No cycle history yet',
      confidenceNote: 'Log at least one period start date to compute cycle estimates.',
      redFlagDetected: redFlagReasons.length > 0,
      redFlagReasons,
    };
  }

  const sorted = [...cycles].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const lengths: number[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const prev = Date.parse(sorted[i - 1].startDate);
    const curr = Date.parse(sorted[i].startDate);
    const diff = Math.round((curr - prev) / (24 * 60 * 60 * 1000));
    if (diff >= 18 && diff <= 45) {
      lengths.push(diff);
    }
  }

  const averageCycleLength =
    lengths.length > 0
      ? Math.round(lengths.reduce((a, b) => a + b, 0) / lengths.length)
      : sorted[sorted.length - 1].cycleLengthDays ?? 28;

  const latestStart = sorted[sorted.length - 1].startDate;
  const latestStartMs = Date.parse(latestStart);
  const nextMs = latestStartMs + averageCycleLength * 24 * 60 * 60 * 1000;
  const winStartMs = nextMs - 2 * 24 * 60 * 60 * 1000;
  const winEndMs = nextMs + 2 * 24 * 60 * 60 * 1000;

  const refDateMs = todayIso ? Date.parse(todayIso) : Date.now();
  const cycleDay = Math.max(1, Math.floor((refDateMs - latestStartMs) / (24 * 60 * 60 * 1000)) + 1);

  let phaseLabel = 'Luteal Phase (Estimate)';
  if (cycleDay <= 5) phaseLabel = 'Menstrual Phase';
  else if (cycleDay <= Math.max(12, averageCycleLength - 16)) phaseLabel = 'Follicular Phase (Estimate)';
  else if (cycleDay <= Math.max(16, averageCycleLength - 12)) phaseLabel = 'Mid-Cycle Window (Estimate)';

  const fmt = (ms: number) => new Date(ms).toISOString().slice(0, 10);

  return {
    averageCycleLength,
    estimatedNextPeriodStart: fmt(nextMs),
    estimatedWindowStart: fmt(winStartMs),
    estimatedWindowEnd: fmt(winEndMs),
    currentCycleDay: cycleDay,
    currentPhaseLabel: phaseLabel,
    confidenceNote:
      'Estimates only based on prior logged dates (±2 days window). Not medical certainty or contraception advice.',
    redFlagDetected: redFlagReasons.length > 0,
    redFlagReasons,
  };
}

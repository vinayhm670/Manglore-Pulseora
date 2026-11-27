import type {
  DoseStatus,
  MedicationDoseLog,
  MedicationItem,
  MedicationSlotEvaluation,
  MedicationTimeWindowPrediction,
} from '../types/pulseora.ts';

function parseHHMMToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

function formatMinutesToHHMM(totalMin: number): string {
  const wrapped = ((totalMin % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getTimeWindowLabel(
  hhmm: string
): MedicationTimeWindowPrediction['windowLabel'] {
  const mins = parseHHMMToMinutes(hhmm);
  if (mins >= 300 && mins < 720) return 'Morning (05:00–11:59)';
  if (mins >= 720 && mins < 1020) return 'Afternoon (12:00–16:59)';
  if (mins >= 1020 && mins < 1260) return 'Evening (17:00–20:59)';
  return 'Night (21:00–04:59)';
}

/**
 * Deterministic schedule evaluator: detects Due Soon (30 min ahead), Missed (past grace),
 * Taken, Skipped, or Upcoming doses for the current day.
 */
export function evaluateMedicationSchedule(
  medications: MedicationItem[],
  doseLogs: MedicationDoseLog[],
  now: Date = new Date()
): MedicationSlotEvaluation[] {
  const todayDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const evaluations: MedicationSlotEvaluation[] = [];

  for (const med of medications) {
    for (const slot of med.scheduledTimes) {
      const slotMinutes = parseHHMMToMinutes(slot);
      const minutesDelta = nowMinutes - slotMinutes;

      const todayLog = doseLogs.find(
        (l) => l.medicationId === med.id && l.date === todayDate && l.scheduledTime === slot
      );

      let status: DoseStatus;
      let earlyWarningReason: string | undefined;

      if (todayLog?.status === 'Taken') {
        status = 'Taken';
      } else if (todayLog?.status === 'Skipped') {
        status = 'Skipped';
      } else if (minutesDelta > med.graceMinutes) {
        status = 'Missed';
        earlyWarningReason = `Past ${slot} (+${minutesDelta} min, grace ${med.graceMinutes} min).`;
      } else if (minutesDelta >= -30) {
        status = 'Due Soon';
        earlyWarningReason =
          minutesDelta <= 0
            ? `Upcoming in ${Math.abs(minutesDelta)} min (${med.mealTiming}).`
            : `Due now (+${minutesDelta} min inside ${med.graceMinutes}-min grace window).`;
      } else {
        status = 'Upcoming';
      }

      evaluations.push({
        medication: med,
        scheduledTime: slot,
        status,
        minutesDelta,
        loggedAt: todayLog?.loggedAt,
        earlyWarningReason,
      });
    }
  }

  const priority: Record<DoseStatus, number> = {
    Missed: 0,
    'Due Soon': 1,
    Upcoming: 2,
    Taken: 3,
    Skipped: 4,
  };

  return evaluations.sort((a, b) => {
    const pDiff = priority[a.status] - priority[b.status];
    if (pDiff !== 0) return pDiff;
    return parseHHMMToMinutes(a.scheduledTime) - parseHHMMToMinutes(b.scheduledTime);
  });
}

/**
 * Predicts which time-of-day window is at highest risk of forgotten/delayed tablets
 * based on recent adherence history, and computes an earlier optimal nudge time.
 */
export function predictAdherenceAndOptimalTimes(
  medications: MedicationItem[],
  doseLogs: MedicationDoseLog[]
): MedicationTimeWindowPrediction[] {
  const windows: MedicationTimeWindowPrediction['windowLabel'][] = [
    'Morning (05:00–11:59)',
    'Afternoon (12:00–16:59)',
    'Evening (17:00–20:59)',
    'Night (21:00–04:59)',
  ];

  const results: MedicationTimeWindowPrediction[] = [];

  for (const w of windows) {
    const windowMeds = medications.filter((m) =>
      m.scheduledTimes.some((t) => getTimeWindowLabel(t) === w)
    );
    if (windowMeds.length === 0) continue;

    const matchingLogs = doseLogs.filter((l) => getTimeWindowLabel(l.scheduledTime) === w);
    const total = matchingLogs.length;
    const missed = matchingLogs.filter((l) => l.status === 'Missed' || l.status === 'Skipped').length;
    const takenLogs = matchingLogs.filter((l) => l.status === 'Taken');
    const avgDelay =
      takenLogs.length > 0
        ? Math.round(
            takenLogs.reduce((acc, l) => acc + Math.max(0, l.delayMinutes ?? 0), 0) / takenLogs.length
          )
        : 0;
    const adherenceRatePercent = total > 0 ? Math.round(((total - missed) / total) * 100) : 100;

    let riskLevel: 'Low' | 'Watch' | 'High' = 'Low';
    if (missed >= 2 || adherenceRatePercent < 75) {
      riskLevel = 'High';
    } else if (missed === 1 || avgDelay >= 25) {
      riskLevel = 'Watch';
    }

    const firstSlot = windowMeds
      .flatMap((m) => m.scheduledTimes)
      .filter((t) => getTimeWindowLabel(t) === w)
      .sort()[0];

    const nudgeLeadMinutes = riskLevel === 'High' ? 25 : riskLevel === 'Watch' ? 15 : 10;
    const recommendedNudgeTime = firstSlot
      ? formatMinutesToHHMM(parseHHMMToMinutes(firstSlot) - nudgeLeadMinutes)
      : undefined;

    const insight =
      riskLevel === 'High'
        ? `Frequent missed or delayed doses in ${w.split(' ')[0]} (${adherenceRatePercent}% adherence). Early reminder shifted ${nudgeLeadMinutes} min earlier (${recommendedNudgeTime}) with caregiver alert enabled.`
        : riskLevel === 'Watch'
          ? `Slight delay pattern (+${avgDelay} min average) in ${w.split(' ')[0]}. Sending a gentle ${nudgeLeadMinutes}-min pre-dose nudge at ${recommendedNudgeTime}.`
          : `Consistent ${adherenceRatePercent}% adherence in ${w.split(' ')[0]} slot.`;

    results.push({
      windowLabel: w,
      adherenceRatePercent,
      averageDelayMinutes: avgDelay,
      missedCount: missed,
      riskLevel,
      recommendedNudgeTime,
      insight,
    });
  }

  return results;
}

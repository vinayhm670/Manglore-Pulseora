import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Brain,
  CalendarHeart,
  Droplets,
  HeartPulse,
  PhoneCall,
  Pill,
  ShieldAlert,
  Sparkles,
  Thermometer,
} from 'lucide-react';
import { VitalsTrendChart } from './VitalsTrendChart.tsx';
import type {
  CycleEstimation,
  HealthAlert,
  MedicationSlotEvaluation,
  MedicationTimeWindowPrediction,
  MentalWellnessEntry,
  PersonalBaseline,
  UserProfile,
  VitalReading,
} from '../types/pulseora.ts';

interface DashboardOverviewProps {
  user: UserProfile;
  patientName: string;
  vitals: VitalReading[];
  baseline: PersonalBaseline;
  alerts: HealthAlert[];
  wellness: MentalWellnessEntry[];
  cycleEstimation: CycleEstimation | null;
  womenCareVisible: boolean;
  medicationEvaluations?: MedicationSlotEvaluation[];
  medicationPredictions?: MedicationTimeWindowPrediction[];
  onNavigate: (tab: string) => void;
  onQuickWater?: () => void;
}

function getTimeGreeting(date: Date): string {
  const h = date.getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  user,
  patientName,
  vitals,
  baseline,
  alerts,
  wellness,
  cycleEstimation,
  womenCareVisible,
  medicationEvaluations = [],
  medicationPredictions = [],
  onNavigate,
  onQuickWater,
}) => {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);

  const latest = vitals[0];
  const previous = vitals[1];
  const activeAlerts = alerts.filter((a) => a.status !== 'Resolved');
  const topAlert = activeAlerts[0];
  const latestWellness = wellness[0];

  const greeting = getTimeGreeting(now);
  const formattedDate = now.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const formattedTime = now.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const overallStatus = topAlert?.severity ?? 'Normal';
  const statusStyles =
    overallStatus === 'Critical'
      ? 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
      : overallStatus === 'High Risk'
        ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
        : overallStatus === 'Monitor'
          ? 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]'
          : 'bg-[#ECFDF5] text-[#166534] border-[#BBF7D0]';

  const healthCoachTips = [
    latest && (latest.hydrationMl ?? 0) < 2000
      ? `Hydration reminder: ${latest.hydrationMl ?? 0} ml logged today — sip 250 ml of water over the next hour.`
      : 'Hydration on track for today. Keep steady sips through the evening.',
    latest && (latest.sleepHours ?? 7) < 6.8
      ? `Sleep was ${latest.sleepHours} hrs vs. your ${baseline.sleepHours.mean || 7.2} hr baseline — consider a 15-minute wind-down tonight.`
      : 'Sleep duration aligns well with your 14-day personal baseline.',
    cycleEstimation?.currentPhaseLabel && womenCareVisible
      ? `WomenCare note: Currently in ${cycleEstimation.currentPhaseLabel}. Light stretching and iron-rich meals can support comfort.`
      : 'Take a 3-minute posture & breathing break away from screens.',
  ];

  return (
    <div className="space-y-6 min-w-0">
      {/* Greeting & Overall Status Header */}
      <section className="bg-white border border-[#E6DDD0] rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-[#6B5E62]">
              {formattedDate} · <span className="font-mono tabular-nums">{formattedTime}</span>
            </p>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-semibold text-[#1F1A1C]">
              {greeting}, {user.name}
            </h1>
            <p className="mt-1 text-sm text-[#574B4F]">
              {user.role === 'patient'
                ? 'Your preventive vitals, wellness reflections, and SHAKTI safety readiness at a glance.'
                : `Viewing authorized health summary for ${patientName}.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className={`px-3 py-2 rounded-xl border text-xs font-semibold whitespace-nowrap ${statusStyles}`}>
              Status: {overallStatus}
            </div>
            <a
              href="tel:112"
              className="px-3 py-2 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <PhoneCall className="w-3.5 h-3.5" />
              Emergency 112
            </a>
          </div>
        </div>

        {/* Quick Actions Strip */}
        <div className="mt-5 pt-4 border-t border-[#EFE7DA] flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('physical')}
            className="px-3.5 py-2 rounded-lg bg-[#721B2E] hover:bg-[#5A1423] text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            Log Vitals
          </button>
          <button
            type="button"
            onClick={() => onNavigate('medications')}
            className="px-3.5 py-2 rounded-lg border border-[#D8CEC0] bg-[#FAF7F2] hover:border-[#721B2E] text-xs font-semibold text-[#721B2E] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Pill className="w-3.5 h-3.5" />
            Tablets & Meds
          </button>
          <button
            type="button"
            onClick={() => onNavigate('wellness')}
            className="px-3.5 py-2 rounded-lg border border-[#D8CEC0] bg-[#FAF7F2] hover:border-[#721B2E] text-xs font-medium text-[#1F1A1C] transition-colors whitespace-nowrap"
          >
            Daily Mood Check-in
          </button>
          <button
            type="button"
            onClick={() => onNavigate('shakti')}
            className="px-3.5 py-2 rounded-lg border border-[#D8CEC0] bg-[#FAF7F2] hover:border-[#721B2E] text-xs font-medium text-[#1F1A1C] transition-colors whitespace-nowrap"
          >
            Start Safe Passage
          </button>
          {onQuickWater && (
            <button
              type="button"
              onClick={onQuickWater}
              className="px-3.5 py-2 rounded-lg border border-[#D8CEC0] bg-[#FAF7F2] hover:border-[#1D6F72] text-xs font-medium text-[#1D6F72] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Droplets className="w-3.5 h-3.5" />
              +250 ml Water
            </button>
          )}
        </div>
      </section>

      {/* 4 Key Vitals Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E6DDD0] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-[#6B5E62]">
            <span>Heart Rate</span>
            <HeartPulse className="w-4 h-4 text-[#721B2E]" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-mono tabular-nums text-2xl font-semibold text-[#1F1A1C]">
              {latest ? latest.heartRate : '--'}
            </span>
            <span className="text-xs text-[#6B5E62]">bpm</span>
          </div>
          <p className="mt-1.5 text-xs text-[#574B4F]">
            Baseline: <span className="font-mono tabular-nums">{baseline.heartRate.mean || '--'}</span> bpm
            {previous ? ` · Prev: ${previous.heartRate}` : ''}
          </p>
        </div>

        <div className="bg-white border border-[#E6DDD0] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-[#6B5E62]">
            <span>Blood Oxygen (SpO₂)</span>
            <Activity className="w-4 h-4 text-[#1D6F72]" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-mono tabular-nums text-2xl font-semibold text-[#1F1A1C]">
              {latest ? latest.spo2 : '--'}
            </span>
            <span className="text-xs text-[#6B5E62]">%</span>
          </div>
          <p className="mt-1.5 text-xs text-[#574B4F]">
            Baseline: <span className="font-mono tabular-nums">{baseline.spo2.mean || '--'}</span>%
          </p>
        </div>

        <div className="bg-white border border-[#E6DDD0] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-[#6B5E62]">
            <span>Body Temperature</span>
            <Thermometer className="w-4 h-4 text-[#B45309]" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-mono tabular-nums text-2xl font-semibold text-[#1F1A1C]">
              {latest ? latest.temperature.toFixed(1) : '--'}
            </span>
            <span className="text-xs text-[#6B5E62]">°C</span>
          </div>
          <p className="mt-1.5 text-xs text-[#574B4F]">
            Baseline: <span className="font-mono tabular-nums">{baseline.temperature.mean || '--'}</span>°C
          </p>
        </div>

        <div className="bg-white border border-[#E6DDD0] rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-[#6B5E62]">
            <span>Sleep & Activity</span>
            <Brain className="w-4 h-4 text-[#1E5B8C]" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-mono tabular-nums text-2xl font-semibold text-[#1F1A1C]">
              {latest?.sleepHours ?? '--'}
            </span>
            <span className="text-xs text-[#6B5E62]">hrs</span>
          </div>
          <p className="mt-1.5 text-xs text-[#574B4F]">
            Steps: <span className="font-mono tabular-nums">{latest?.steps?.toLocaleString('en-IN') ?? '--'}</span>
          </p>
        </div>
      </section>

      {latest?.isSampleData && (
        <p className="text-xs text-[#6B5E62] px-1">
          Note: Baseline trend currently includes clearly labelled <span className="font-semibold">Sample / Simulated Demo</span> readings for demonstration until you log live measurements.
        </p>
      )}

      {/* Trend Chart + AI Health Coach */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-8 min-w-0">
          <VitalsTrendChart vitals={vitals} baseline={baseline} title="14-Day Personal Baseline & Trend" />
        </div>

        <div className="xl:col-span-4 bg-white border border-[#E6DDD0] rounded-xl p-5 flex flex-col justify-between min-w-0">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-[#721B2E]">
              <Sparkles className="w-4 h-4" />
              <span>PULSEORA Health Coach</span>
            </div>
            <p className="mt-1 text-xs text-[#6B5E62]">Proactive preventive guidance (non-diagnostic)</p>
            <ul className="mt-4 space-y-3 text-sm text-[#3E3538]">
              {healthCoachTips.map((tip, i) => (
                <li key={i} className="pb-3 border-b border-[#EFE7DA] last:border-b-0 last:pb-0 leading-relaxed">
                  {tip}
                </li>
              ))}
            </ul>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('warnings')}
            className="mt-4 w-full py-2 px-3 rounded-lg border border-[#E6DDD0] bg-[#FAF7F2] hover:border-[#721B2E] text-xs font-semibold text-[#1F1A1C] transition-colors"
          >
            Inspect Early Warning Engine
          </button>
        </div>
      </div>

      {/* Module Summaries: SeniorCare Tablets, Mental Wellness, WomenCare, SHAKTI */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E6DDD0] rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#1F1A1C]">SeniorCare Tablets</h3>
              <Pill className="w-4 h-4 text-[#721B2E]" />
            </div>
            <p className="mt-2 text-sm text-[#574B4F]">
              {medicationEvaluations.length === 0
                ? 'No daily tablets scheduled yet.'
                : medicationEvaluations[0].status === 'Missed'
                  ? `Missed: ${medicationEvaluations[0].medication.name} (${medicationEvaluations[0].scheduledTime}).`
                  : medicationEvaluations[0].status === 'Due Soon'
                    ? `Due soon: ${medicationEvaluations[0].medication.name} (${medicationEvaluations[0].scheduledTime} · ${medicationEvaluations[0].medication.mealTiming}).`
                    : `Next: ${medicationEvaluations[0].medication.name} at ${medicationEvaluations[0].scheduledTime}.`}
              {medicationPredictions.some((p) => p.riskLevel === 'High') &&
                ` High forgetfulness risk in ${medicationPredictions.find((p) => p.riskLevel === 'High')?.windowLabel.split(' ')[0]}.`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('medications')}
            className="mt-4 text-left text-xs font-semibold text-[#721B2E] hover:underline"
          >
            Open Tablets & AI Guide →
          </button>
        </div>
        <div className="bg-white border border-[#E6DDD0] rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#1F1A1C]">Mental Wellness</h3>
              <Brain className="w-4 h-4 text-[#1D6F72]" />
            </div>
            <p className="mt-2 text-sm text-[#574B4F]">
              {latestWellness
                ? `Latest check-in: ${latestWellness.moodLabel} · Stress ${latestWellness.stressLevel}/10 · Energy ${latestWellness.energyLevel}/10`
                : 'No mood entry logged yet.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('wellness')}
            className="mt-4 text-left text-xs font-semibold text-[#721B2E] hover:underline"
          >
            Open Mental Wellness & Breathing →
          </button>
        </div>

        <div className="bg-white border border-[#E6DDD0] rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#1F1A1C]">WomenCare / CycleSense</h3>
              <CalendarHeart className="w-4 h-4 text-[#721B2E]" />
            </div>
            <p className="mt-2 text-sm text-[#574B4F]">
              {!womenCareVisible
                ? 'Private by default. Explicit patient consent is required to view menstrual data.'
                : cycleEstimation?.estimatedNextPeriodStart
                  ? `${cycleEstimation.currentPhaseLabel} · Next estimate: ${cycleEstimation.estimatedWindowStart} to ${cycleEstimation.estimatedWindowEnd}`
                  : 'Log period dates to view cycle estimates.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('womencare')}
            className="mt-4 text-left text-xs font-semibold text-[#721B2E] hover:underline"
          >
            Open WomenCare →
          </button>
        </div>

        <div className="bg-white border border-[#E6DDD0] rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#1F1A1C]">Recent Alerts & SHAKTI</h3>
              {topAlert ? (
                <AlertTriangle className="w-4 h-4 text-[#B45309]" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-[#1D6F72]" />
              )}
            </div>
            <p className="mt-2 text-sm text-[#574B4F]">
              {topAlert
                ? `${topAlert.severity}: ${topAlert.whatChanged}`
                : 'No active high-risk health warnings. SHAKTI & Routine-Aware Safety ready.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('shakti')}
            className="mt-4 text-left text-xs font-semibold text-[#721B2E] hover:underline"
          >
            Open SHAKTI Safety Ecosystem →
          </button>
        </div>
      </section>
    </div>
  );
};

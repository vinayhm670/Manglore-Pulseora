import React, { useMemo, useState } from 'react';
import { AlertTriangle, CalendarHeart, Lock, Plus } from 'lucide-react';
import type {
  BleedingIntensity,
  CycleEstimation,
  MenstrualCycleEntry,
  WomenCareSymptomLog,
} from '../types/pulseora.ts';

interface WomenCareViewProps {
  visible: boolean;
  canEdit: boolean;
  cycles: MenstrualCycleEntry[];
  symptoms: WomenCareSymptomLog[];
  estimation: CycleEstimation | null;
  onAddCycle: (payload: { startDate: string; endDate?: string; notes?: string }) => Promise<void>;
  onAddSymptom: (payload: Record<string, unknown>) => Promise<void>;
}

export const WomenCareView: React.FC<WomenCareViewProps> = ({
  visible,
  canEdit,
  cycles,
  symptoms,
  estimation,
  onAddCycle,
  onAddSymptom,
}) => {
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState('');
  const [bleeding, setBleeding] = useState<BleedingIntensity>('Moderate');
  const [crampsSeverity, setCrampsSeverity] = useState(3);
  const [pelvicPainSuddenSevere, setPelvicPainSuddenSevere] = useState(false);
  const [feverWithPelvicPain, setFeverWithPelvicPain] = useState(false);
  const [faintingOrDizziness, setFaintingOrDizziness] = useState(false);
  const [moodChange, setMoodChange] = useState('Steady');
  const [fatigueLevel, setFatigueLevel] = useState(2);
  const [sleepChange, setSleepChange] = useState('Normal');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const calendarDays = useMemo(() => {
    const today = new Date();
    const year = today.getFullYear();
    const month = today.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const periodDates = new Set<string>();

    for (const c of cycles) {
      const s = Date.parse(c.startDate);
      const e = c.endDate ? Date.parse(c.endDate) : s + 4 * 86400000;
      for (let t = s; t <= e; t += 86400000) {
        periodDates.add(new Date(t).toISOString().slice(0, 10));
      }
    }

    return Array.from({ length: daysInMonth }, (_, idx) => {
      const d = new Date(year, month, idx + 1);
      const iso = d.toISOString().slice(0, 10);
      const isEstimatedWindow =
        estimation?.estimatedWindowStart &&
        estimation?.estimatedWindowEnd &&
        iso >= estimation.estimatedWindowStart &&
        iso <= estimation.estimatedWindowEnd;
      return {
        day: idx + 1,
        iso,
        isPeriod: periodDates.has(iso),
        isEstimatedWindow: Boolean(isEstimatedWindow),
        isToday: iso === today.toISOString().slice(0, 10),
      };
    });
  }, [cycles, estimation]);

  if (!visible) {
    return (
      <div className="bg-white border border-[#E6DDD0] rounded-2xl p-8 text-center space-y-3">
        <Lock className="w-8 h-8 text-[#721B2E] mx-auto" />
        <h1 className="font-display text-xl font-semibold text-[#1F1A1C]">WomenCare / CycleSense Is Private</h1>
        <p className="text-sm text-[#574B4F] max-w-md mx-auto">
          Menstrual cycle and reproductive health entries remain private by default. The patient must grant explicit sharing consent in Privacy & Consent before caregivers or doctors can view this module.
        </p>
      </div>
    );
  }

  const handleAddCycle = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await onAddCycle({ startDate, endDate: endDate || undefined });
      setNotice('Period dates saved and cycle estimate updated.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddSymptom = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await onAddSymptom({
        date: new Date().toISOString().slice(0, 10),
        bleeding,
        crampsSeverity,
        pelvicPainSuddenSevere,
        feverWithPelvicPain,
        faintingOrDizziness,
        moodChange,
        fatigueLevel,
        sleepChange,
      });
      setNotice('WomenCare symptoms logged privately.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#1F1A1C]">WomenCare / CycleSense</h1>
          <p className="text-sm text-[#574B4F]">
            Menstrual calendar, cycle estimates, symptom tracking, and pelvic safety guidance.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D6F72]">
          <Lock className="w-3.5 h-3.5" /> Private by default · Explicit consent required to share
        </span>
      </div>

      {estimation?.redFlagDetected && (
        <div role="alert" className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] space-y-1.5">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <AlertTriangle className="w-4 h-4" />
            <span>Urgent Gynaecological Evaluation Recommended</span>
          </div>
          <p className="text-xs">
            Red-flag symptoms detected ({estimation.redFlagReasons.join(' ')}). Severe or sudden pelvic pain, fainting, unusually heavy bleeding, or fever with pelvic pain warrants prompt medical care (or dial 112 if acute).
          </p>
        </div>
      )}

      {/* Cycle Summary & Monthly Calendar */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-5 bg-white border border-[#E6DDD0] rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <CalendarHeart className="w-4 h-4 text-[#721B2E]" />
            <h2 className="text-base font-semibold text-[#1F1A1C]">Cycle Overview</h2>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-[#FAF7F2] border border-[#EFE7DA]">
              <span className="text-[#6B5E62] block">Average Cycle</span>
              <span className="font-mono text-lg font-semibold text-[#1F1A1C]">
                {estimation?.averageCycleLength ?? 28} days
              </span>
            </div>
            <div className="p-3 rounded-lg bg-[#FAF7F2] border border-[#EFE7DA]">
              <span className="text-[#6B5E62] block">Current Phase</span>
              <span className="text-sm font-semibold text-[#721B2E]">
                {estimation?.currentPhaseLabel ?? 'Not logged'}
              </span>
            </div>
          </div>

          <div className="p-3.5 rounded-lg bg-[#F5EFE6] border border-[#E6DDD0] text-xs space-y-1">
            <p className="font-semibold text-[#1F1A1C]">
              Estimated Next Period Window:{' '}
              <span className="font-mono">
                {estimation?.estimatedWindowStart && estimation?.estimatedWindowEnd
                  ? `${estimation.estimatedWindowStart} to ${estimation.estimatedWindowEnd}`
                  : 'Need period log'}
              </span>
            </p>
            <p className="text-[#574B4F]">{estimation?.confidenceNote}</p>
          </div>

          <div className="text-xs text-[#574B4F] space-y-1">
            <p className="font-semibold text-[#1F1A1C]">Self-Care Guidance</p>
            <p>
              Stay hydrated, include iron- and magnesium-rich foods (spinach, ragi, dates), apply gentle warmth for cramps, and favour restorative rest when fatigue rises.
            </p>
          </div>
        </section>

        <section className="xl:col-span-7 bg-white border border-[#E6DDD0] rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-semibold text-[#1F1A1C]">
              {new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })} Calendar
            </h2>
            <div className="flex items-center gap-3 text-[11px] text-[#6B5E62]">
              <span>● Period logged</span>
              <span className="text-[#1D6F72]">◌ Estimated window</span>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-xs">
            {calendarDays.map((d) => (
              <div
                key={d.iso}
                className={`py-2 rounded-lg font-mono border ${
                  d.isPeriod
                    ? 'bg-[#721B2E] text-white border-[#721B2E] font-semibold'
                    : d.isEstimatedWindow
                      ? 'bg-[#E6F4F4] text-[#1D6F72] border-[#99D5D6] font-semibold'
                      : d.isToday
                        ? 'bg-[#FAF7F2] border-[#721B2E] text-[#1F1A1C] font-semibold'
                        : 'bg-[#FAF7F2]/60 border-[#EFE7DA] text-[#574B4F]'
                }`}
              >
                {d.day}
              </div>
            ))}
          </div>
        </section>
      </div>

      {notice && (
        <div className="p-3 rounded-lg bg-[#ECFDF5] border border-[#BBF7D0] text-xs text-[#166534]">{notice}</div>
      )}

      {/* Forms */}
      {canEdit && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form onSubmit={handleAddCycle} className="bg-white border border-[#E6DDD0] rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#1F1A1C]">Log Period Dates</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="cyc-start" className="block text-xs text-[#574B4F] mb-1">Start Date</label>
                <input id="cyc-start" type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0] text-xs font-mono" />
              </div>
              <div>
                <label htmlFor="cyc-end" className="block text-xs text-[#574B4F] mb-1">End Date (Optional)</label>
                <input id="cyc-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0] text-xs font-mono" />
              </div>
            </div>
            <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-[#721B2E] text-white text-xs font-semibold inline-flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5" /> Save Period Entry
            </button>
          </form>

          <form onSubmit={handleAddSymptom} className="bg-white border border-[#E6DDD0] rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#1F1A1C]">Log Today’s Symptoms</h2>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label htmlFor="wc-bleed" className="block text-[#574B4F] mb-1">Bleeding Intensity</label>
                <select id="wc-bleed" value={bleeding} onChange={(e) => setBleeding(e.target.value as BleedingIntensity)} className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0] bg-white">
                  <option value="None">None</option>
                  <option value="Spotting">Spotting</option>
                  <option value="Light">Light</option>
                  <option value="Moderate">Moderate</option>
                  <option value="Heavy">Heavy</option>
                </select>
              </div>
              <div>
                <label htmlFor="wc-cramps" className="block text-[#574B4F] mb-1">Cramps ({crampsSeverity}/10)</label>
                <input id="wc-cramps" type="range" min={0} max={10} value={crampsSeverity} onChange={(e) => setCrampsSeverity(Number(e.target.value))} className="w-full accent-[#721B2E]" />
              </div>
              <div>
                <label htmlFor="wc-mood" className="block text-[#574B4F] mb-1">Mood Change</label>
                <input id="wc-mood" type="text" value={moodChange} onChange={(e) => setMoodChange(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0]" />
              </div>
              <div>
                <label htmlFor="wc-sleep" className="block text-[#574B4F] mb-1">Sleep Change</label>
                <input id="wc-sleep" type="text" value={sleepChange} onChange={(e) => setSleepChange(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0]" />
              </div>
            </div>

            <div className="flex flex-wrap gap-3 text-xs text-[#574B4F]">
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={pelvicPainSuddenSevere} onChange={(e) => setPelvicPainSuddenSevere(e.target.checked)} className="accent-[#B91C1C]" />
                Sudden severe pelvic pain
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={feverWithPelvicPain} onChange={(e) => setFeverWithPelvicPain(e.target.checked)} className="accent-[#B91C1C]" />
                Fever with pelvic pain
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={faintingOrDizziness} onChange={(e) => setFaintingOrDizziness(e.target.checked)} className="accent-[#B91C1C]" />
                Fainting / severe dizziness
              </label>
            </div>

            <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-[#1D6F72] text-white text-xs font-semibold">
              Save Symptom Log
            </button>
          </form>
        </div>
      )}

      {/* History */}
      <section className="bg-white border border-[#E6DDD0] rounded-xl p-5">
        <h2 className="text-sm font-semibold text-[#1F1A1C] mb-3">Previous Cycles & Symptom Logs</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="space-y-2">
            <h3 className="font-semibold text-[#574B4F]">Cycle History</h3>
            {cycles.map((c) => (
              <div key={c.id} className="p-2.5 rounded-lg bg-[#FAF7F2] border border-[#EFE7DA] flex justify-between">
                <span className="font-mono">{c.startDate} → {c.endDate || 'Ongoing'}</span>
                <span className="text-[#6B5E62]">{c.isSampleData ? 'Sample' : 'Logged'}</span>
              </div>
            ))}
          </div>
          <div className="space-y-2">
            <h3 className="font-semibold text-[#574B4F]">Recent Symptoms</h3>
            {symptoms.map((s) => (
              <div key={s.id} className="p-2.5 rounded-lg bg-[#FAF7F2] border border-[#EFE7DA]">
                <div className="flex justify-between font-medium">
                  <span>{s.date} · Bleeding: {s.bleeding}</span>
                  <span>Cramps: {s.crampsSeverity}/10</span>
                </div>
                <p className="text-[#6B5E62] mt-0.5">Mood: {s.moodChange} · Sleep: {s.sleepChange}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};

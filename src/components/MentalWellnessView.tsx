import React, { useEffect, useState } from 'react';
import { Brain, HeartHandshake, PhoneCall, Play, Square, Wind } from 'lucide-react';
import type { MentalWellnessEntry } from '../types/pulseora.ts';

interface MentalWellnessViewProps {
  entries: MentalWellnessEntry[];
  onLogWellness: (payload: Record<string, unknown>) => Promise<void>;
}

const MOOD_LABELS: MentalWellnessEntry['moodLabel'][] = ['Calm', 'Content', 'Stressed', 'Low', 'Overwhelmed'];

export const MentalWellnessView: React.FC<MentalWellnessViewProps> = ({ entries, onLogWellness }) => {
  const [moodLabel, setMoodLabel] = useState<MentalWellnessEntry['moodLabel']>('Calm');
  const [moodScore, setMoodScore] = useState(4);
  const [stressLevel, setStressLevel] = useState(4);
  const [energyLevel, setEnergyLevel] = useState(7);
  const [sleepQuality, setSleepQuality] = useState(4);
  const [journalNote, setJournalNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Interactive 4-7-8 Breathing Timer
  const [breathingActive, setBreathingActive] = useState(false);
  const [breathSec, setBreathSec] = useState(0);

  useEffect(() => {
    if (!breathingActive) return;
    const id = setInterval(() => {
      setBreathSec((s) => (s + 1) % 19);
    }, 1000);
    return () => clearInterval(id);
  }, [breathingActive]);

  const breathPhase =
    breathSec < 4
      ? { label: 'Inhale slowly through nose', count: 4 - breathSec }
      : breathSec < 11
        ? { label: 'Hold gently', count: 11 - breathSec }
        : { label: 'Exhale softly through mouth', count: 19 - breathSec };

  const hasCrisisWarning =
    entries.some((e) => e.selfHarmFlag) ||
    /\b(kill myself|end my life|suicide|self harm|hurt myself|want to die)\b/i.test(journalNote);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(null);
    try {
      await onLogWellness({ moodLabel, moodScore, stressLevel, energyLevel, sleepQuality, journalNote });
      setJournalNote('');
      setSavedNotice('Check-in recorded privately. Thank you for checking in with yourself today.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 min-w-0">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[#1F1A1C]">Mental Wellness & Calm</h1>
        <p className="text-sm text-[#574B4F]">
          Non-judgmental daily mood, stress & energy tracking, guided breathing, and grounding exercises.
        </p>
      </div>

      {hasCrisisWarning && (
        <div role="alert" className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] space-y-2">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <HeartHandshake className="w-5 h-5" />
            <span>Immediate Human Support Is Available</span>
          </div>
          <p className="text-xs leading-relaxed">
            If you are feeling overwhelmed or thinking about hurting yourself, please reach out to someone who can support you right now. You do not have to carry this alone.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <a href="tel:14416" className="px-3 py-1.5 rounded-lg bg-[#991B1B] text-white text-xs font-semibold inline-flex items-center gap-1.5">
              <PhoneCall className="w-3.5 h-3.5" /> Tele-MANAS India: 14416
            </a>
            <a href="tel:112" className="px-3 py-1.5 rounded-lg bg-white border border-[#FECACA] text-[#991B1B] text-xs font-semibold inline-flex items-center gap-1.5">
              Emergency Services: 112
            </a>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Daily Check-in Form */}
        <section className="xl:col-span-7 bg-white border border-[#E6DDD0] rounded-xl p-5">
          <div className="flex items-center gap-2 mb-4">
            <Brain className="w-4 h-4 text-[#1D6F72]" />
            <h2 className="text-base font-semibold text-[#1F1A1C]">Daily Mood & Stress Check-In</h2>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <span className="block text-xs font-medium text-[#574B4F] mb-1.5">How are you feeling right now?</span>
              <div className="flex flex-wrap gap-2">
                {MOOD_LABELS.map((m, idx) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setMoodLabel(m);
                      setMoodScore(5 - idx);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      moodLabel === m
                        ? 'bg-[#1D6F72] text-white border-[#1D6F72]'
                        : 'bg-[#FAF7F2] text-[#574B4F] border-[#D8CEC0] hover:border-[#1D6F72]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="mw-stress" className="block text-xs font-medium text-[#574B4F] mb-1">
                  Stress Level: <span className="font-mono">{stressLevel}/10</span>
                </label>
                <input id="mw-stress" type="range" min={1} max={10} value={stressLevel} onChange={(e) => setStressLevel(Number(e.target.value))} className="w-full accent-[#721B2E]" />
              </div>
              <div>
                <label htmlFor="mw-energy" className="block text-xs font-medium text-[#574B4F] mb-1">
                  Energy Level: <span className="font-mono">{energyLevel}/10</span>
                </label>
                <input id="mw-energy" type="range" min={1} max={10} value={energyLevel} onChange={(e) => setEnergyLevel(Number(e.target.value))} className="w-full accent-[#1D6F72]" />
              </div>
              <div>
                <label htmlFor="mw-sleep" className="block text-xs font-medium text-[#574B4F] mb-1">
                  Sleep Quality: <span className="font-mono">{sleepQuality}/5</span>
                </label>
                <input id="mw-sleep" type="range" min={1} max={5} value={sleepQuality} onChange={(e) => setSleepQuality(Number(e.target.value))} className="w-full accent-[#1E5B8C]" />
              </div>
            </div>

            <div>
              <label htmlFor="mw-journal" className="block text-xs font-medium text-[#574B4F] mb-1">
                Private Emotional Journal (never shared with caregivers or doctors)
              </label>
              <textarea
                id="mw-journal"
                rows={3}
                value={journalNote}
                onChange={(e) => setJournalNote(e.target.value)}
                placeholder="Write anything on your mind..."
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#D8CEC0] bg-[#FAF7F2] text-sm focus:outline-none focus:border-[#1D6F72]"
              />
            </div>

            {savedNotice && (
              <p className="text-xs text-[#166534] bg-[#ECFDF5] border border-[#BBF7D0] rounded-lg p-2.5">{savedNotice}</p>
            )}

            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-[#1D6F72] hover:bg-[#16575A] text-white text-xs font-semibold transition-colors disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Wellness Check-In'}
            </button>
          </form>
        </section>

        {/* Guided Breathing & 5-4-3-2-1 Grounding */}
        <section className="xl:col-span-5 space-y-4">
          <div className="bg-white border border-[#E6DDD0] rounded-xl p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Wind className="w-4 h-4 text-[#1D6F72]" />
                <h2 className="text-base font-semibold text-[#1F1A1C]">4-7-8 Guided Breathing</h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBreathSec(0);
                  setBreathingActive((a) => !a);
                }}
                className="px-3 py-1.5 rounded-lg bg-[#721B2E] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                {breathingActive ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
                {breathingActive ? 'Stop' : 'Start'}
              </button>
            </div>

            <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#EFE7DA] text-center">
              <div className="font-mono text-3xl font-semibold text-[#721B2E] tabular-nums">
                {breathingActive ? `${breathPhase.count}s` : '4 · 7 · 8'}
              </div>
              <p className="mt-1 text-xs font-medium text-[#574B4F]">
                {breathingActive ? breathPhase.label : 'Press Start for a calm 19-second breath cycle'}
              </p>
            </div>
          </div>

          <div className="bg-white border border-[#E6DDD0] rounded-xl p-5 text-xs space-y-2">
            <h3 className="text-sm font-semibold text-[#1F1A1C]">5-4-3-2-1 Grounding & Sleep Hygiene</h3>
            <p className="text-[#574B4F]">Notice 5 things you see, 4 you can touch, 3 you hear, 2 you smell, and 1 slow breath.</p>
            <p className="text-[#574B4F]">For restful sleep: dim screens 45 minutes before bed and keep a consistent wake time.</p>
          </div>
        </section>
      </div>

      {/* Mood History */}
      <section className="bg-white border border-[#E6DDD0] rounded-xl p-5">
        <h2 className="text-sm font-semibold text-[#1F1A1C] mb-3">Recent Mood & Stress History</h2>
        <div className="divide-y divide-[#EFE7DA]">
          {entries.map((e) => (
            <div key={e.id} className="py-3 flex flex-wrap items-start justify-between gap-2 text-xs">
              <div className="space-y-1 max-w-2xl">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[#1F1A1C]">{e.moodLabel}</span>
                  <span className="text-[#6B5E62]">
                    · Stress <span className="font-mono">{e.stressLevel}/10</span> · Energy <span className="font-mono">{e.energyLevel}/10</span>
                  </span>
                  {e.isSampleData && <span className="text-[#6B5E62]">· Sample</span>}
                </div>
                {e.journalNote && <p className="text-[#574B4F]">{e.journalNote}</p>}
              </div>
              <span className="font-mono text-[#6B5E62]">{new Date(e.timestamp).toLocaleDateString('en-IN')}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

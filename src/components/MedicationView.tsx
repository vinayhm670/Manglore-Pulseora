import React, { useCallback, useRef, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Clock,
  Pill,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
  Square,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { LANGUAGE_CAPABILITIES } from '../lib/language.ts';
import type {
  LanguagePreference,
  MealTiming,
  MedicationItem,
  MedicationSlotEvaluation,
  MedicationTimeWindowPrediction,
  SupportedLanguageCode,
} from '../types/pulseora.ts';

interface MedicationViewProps {
  patientId: string;
  patientName: string;
  canEdit: boolean;
  soundEnabled: boolean;
  medications: MedicationItem[];
  evaluations: MedicationSlotEvaluation[];
  predictions: MedicationTimeWindowPrediction[];
  onLogDose: (payload: {
    medicationId: string;
    scheduledTime: string;
    status: 'Taken' | 'Skipped';
    note?: string;
  }) => Promise<void>;
  onAddMedication: (payload: {
    name: string;
    dosage: string;
    appearance: string;
    purposePlain: string;
    mealTiming: MealTiming;
    scheduledTimes: string[];
    graceMinutes: number;
    criticalMedication: boolean;
    notifyCaregiverOnMiss: boolean;
  }) => Promise<void>;
  onDeleteMedication: (medId: string) => Promise<void>;
  onCheckReminders: () => Promise<{
    missedCount: number;
    dueSoonCount: number;
    caregiverNotified: boolean;
    createdNotifications: { id: string; title: string; message: string }[];
  }>;
}

const SENIOR_PROMPTS: { label: string; lang: LanguagePreference; query: string }[] = [
  {
    label: 'Which tablet before food?',
    lang: 'en',
    query: 'Which tablet do I take in the morning before food, and what does it look like?',
  },
  {
    label: 'Forgot evening tablet',
    lang: 'en',
    query: 'I forgot to take my evening tablet on time. What should I do safely?',
  },
  {
    label: 'हिन्दी · मेरी शाम की गोली',
    lang: 'hi',
    query: 'मेरी शाम की गोली कौन सी है और खाना खाने के बाद कब लेनी है?',
  },
  {
    label: 'ಕನ್ನಡ · ಬೆಳಗಿನ ಮಾತ್ರೆ',
    lang: 'kn',
    query: 'ನಾನು ಬೆಳಗಿನ ಮಾತ್ರೆ ಮರೆತಿದ್ದೇನೆ, ಯಾವ ಮಾತ್ರೆ ಯಾವ ಸಮಯಕ್ಕೆ ತೆಗೆದುಕೊಳ್ಳಬೇಕು?',
  },
];

function playGentleChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(528, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(660, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.46);
    setTimeout(() => void ctx.close().catch(() => {}), 600);
  } catch {
    // Ignore autoplay blocks
  }
}

export const MedicationView: React.FC<MedicationViewProps> = ({
  patientId,
  patientName,
  canEdit,
  soundEnabled,
  medications,
  evaluations,
  predictions,
  onLogDose,
  onAddMedication,
  onDeleteMedication,
  onCheckReminders,
}) => {
  const { apiFetch } = useAuth();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reminderBanner, setReminderBanner] = useState<string | null>(null);

  // AI "Which Tablet & When?" state
  const [aiLang, setAiLang] = useState<LanguagePreference>('auto');
  const [aiQuery, setAiQuery] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<{
    answer: string;
    detectedLanguage: SupportedLanguageCode;
    disclaimer: string;
  } | null>(null);

  // TTS Playback state
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Add New Tablet Form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState('');
  const [dosage, setDosage] = useState('1 tablet');
  const [appearance, setAppearance] = useState('');
  const [purposePlain, setPurposePlain] = useState('');
  const [mealTiming, setMealTiming] = useState<MealTiming>('After food');
  const [scheduledTime, setScheduledTime] = useState('09:00');
  const [graceMinutes, setGraceMinutes] = useState(30);
  const [criticalMedication, setCriticalMedication] = useState(true);
  const [notifyCaregiverOnMiss, setNotifyCaregiverOnMiss] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  const stopSpeech = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingKey(null);
  }, []);

  const speakText = useCallback(
    async (text: string, lang: SupportedLanguageCode, key: string) => {
      if (speakingKey === key) {
        stopSpeech();
        return;
      }
      stopSpeech();
      const cap = LANGUAGE_CAPABILITIES[lang];
      if (cap.ttsSupport === 'unavailable') {
        setAiError(cap.notes);
        return;
      }

      setSpeakingKey(key);
      try {
        const res = await apiFetch<{
          supported: boolean;
          audioBase64?: string;
          mimeType?: string;
          message?: string;
        }>('/api/companion/tts', {
          method: 'POST',
          body: JSON.stringify({
            text,
            language: lang,
            speakingStyle: 'Clear, calm, slower pace suitable for elderly listeners',
          }),
        });

        if (res.supported && res.audioBase64) {
          const audio = new Audio(`data:${res.mimeType || 'audio/wav'};base64,${res.audioBase64}`);
          audioRef.current = audio;
          audio.onended = () => setSpeakingKey(null);
          audio.onerror = () => setSpeakingKey(null);
          await audio.play();
          return;
        }
      } catch {
        // Fallback strictly to verified same-locale browser voice if available
      }

      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const voices = window.speechSynthesis.getVoices();
        const prefix = lang === 'hi' ? 'hi' : lang === 'kn' ? 'kn' : 'en';
        const exact =
          voices.find((v) => v.lang.toLowerCase() === cap.locale.toLowerCase()) ||
          voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
        if (exact) {
          const utter = new SpeechSynthesisUtterance(text);
          utter.voice = exact;
          utter.lang = exact.lang;
          utter.rate = 0.92;
          utter.onend = () => setSpeakingKey(null);
          utter.onerror = () => setSpeakingKey(null);
          window.speechSynthesis.speak(utter);
          return;
        }
      }
      setSpeakingKey(null);
    },
    [apiFetch, speakingKey, stopSpeech]
  );

  const handleCheckRemindersClick = async () => {
    setBusyId('check-reminders');
    try {
      const res = await onCheckReminders();
      if (soundEnabled && (res.missedCount > 0 || res.dueSoonCount > 0)) {
        playGentleChime();
      }
      setReminderBanner(
        `Reminder check complete: ${res.missedCount} missed alert(s), ${res.dueSoonCount} due soon, ${res.createdNotifications.length} notification(s) sent${
          res.caregiverNotified ? ' + linked caregiver notified.' : '.'
        }`
      );
    } catch (err) {
      setReminderBanner(err instanceof Error ? err.message : 'Could not run reminder check.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAskAi = async (customQuery?: string, customLang?: LanguagePreference) => {
    const q = (customQuery ?? aiQuery).trim();
    const lang = customLang ?? aiLang;
    if (!q) return;
    if (customQuery) setAiQuery(q);
    if (customLang) setAiLang(lang);

    setAiLoading(true);
    setAiError(null);
    try {
      const res = await apiFetch<{
        answer: string;
        detectedLanguage: SupportedLanguageCode;
        disclaimer: string;
      }>(`/api/medications/${patientId}/ai-guide`, {
        method: 'POST',
        body: JSON.stringify({ query: q, preferredLanguage: lang }),
      });
      setAiResult(res);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Could not get tablet guidance right now.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!name.trim() || !dosage.trim() || !scheduledTime) {
      setFormError('Please enter tablet name, dosage, and reminder time.');
      return;
    }
    setBusyId('add-med');
    try {
      await onAddMedication({
        name: name.trim(),
        dosage: dosage.trim(),
        appearance: appearance.trim() || 'Standard tablet (verify strip label)',
        purposePlain: purposePlain.trim() || 'Daily tablet reminder',
        mealTiming,
        scheduledTimes: [scheduledTime],
        graceMinutes,
        criticalMedication,
        notifyCaregiverOnMiss,
      });
      setName('');
      setAppearance('');
      setPurposePlain('');
      setShowAddForm(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save tablet.');
    } finally {
      setBusyId(null);
    }
  };

  const prioritySlot = evaluations[0] ?? null;
  const missedSlots = evaluations.filter((e) => e.status === 'Missed');
  const dueSoonSlots = evaluations.filter((e) => e.status === 'Due Soon');
  const takenCount = evaluations.filter((e) => e.status === 'Taken').length;

  return (
    <div className="space-y-6 min-w-0">
      {/* SeniorCare Header + Instant Reminder Trigger */}
      <section className="bg-white border border-[#E6DDD0] rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#721B2E]">
              <Pill className="w-4 h-4" />
              <span>SENIORCARE TABLET & ADHERENCE ASSISTANT</span>
            </div>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-semibold text-[#1F1A1C]">
              Tablets & Smart Reminders — {patientName}
            </h1>
            <p className="mt-1 text-sm text-[#574B4F]">
              Large-print daily schedule, early missed-dose notifications, adherence timing prediction, and multilingual AI tablet help.
            </p>
          </div>

          {canEdit && (
            <button
              type="button"
              disabled={busyId === 'check-reminders'}
              onClick={() => void handleCheckRemindersClick()}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#721B2E] hover:bg-[#5A1423] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0 transition-colors"
            >
              <BellRing className="w-4 h-4" />
              <span>{busyId === 'check-reminders' ? 'Checking...' : 'Check & Send Due/Missed Alerts'}</span>
            </button>
          )}
        </div>

        <div className="mt-4 grid grid-cols-3 gap-3 text-center">
          <div className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E6DDD0]">
            <div className="text-[11px] font-medium text-[#6B5E62]">Taken Today</div>
            <div className="mt-0.5 font-mono tabular-nums text-xl font-semibold text-[#166534]">
              {takenCount}/{evaluations.length}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-[#FEF3C7]/60 border border-[#FDE68A]">
            <div className="text-[11px] font-medium text-[#92400E]">Due Soon</div>
            <div className="mt-0.5 font-mono tabular-nums text-xl font-semibold text-[#92400E]">
              {dueSoonSlots.length}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-[#FEF2F2]/70 border border-[#FECACA]">
            <div className="text-[11px] font-medium text-[#991B1B]">Missed Today</div>
            <div className="mt-0.5 font-mono tabular-nums text-xl font-semibold text-[#991B1B]">
              {missedSlots.length}
            </div>
          </div>
        </div>

        {reminderBanner && (
          <div
            role="status"
            className="mt-4 p-3 rounded-xl bg-[#ECFDF5] border border-[#BBF7D0] text-xs sm:text-sm text-[#166534] font-medium"
          >
            {reminderBanner}
          </div>
        )}
      </section>

      {/* Primary Action Card: Take Now / Next Tablet */}
      {prioritySlot && (
        <section
          className={`rounded-2xl border p-5 sm:p-6 ${
            prioritySlot.status === 'Missed'
              ? 'bg-[#FEF2F2] border-[#FECACA]'
              : prioritySlot.status === 'Due Soon'
                ? 'bg-[#FEF3C7]/70 border-[#FDE68A]'
                : 'bg-white border-[#E6DDD0]'
          }`}
        >
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span
                  className={
                    prioritySlot.status === 'Missed'
                      ? 'text-[#991B1B]'
                      : prioritySlot.status === 'Due Soon'
                        ? 'text-[#92400E]'
                        : 'text-[#1D6F72]'
                  }
                >
                  {prioritySlot.status === 'Missed'
                    ? 'FORGOTTEN / OVERDUE TABLET'
                    : prioritySlot.status === 'Due Soon'
                      ? 'DUE SOON — PREPARE TABLET'
                      : prioritySlot.status === 'Taken'
                        ? 'ALL DUE TABLETS COMPLETED'
                        : 'NEXT SCHEDULED TABLET'}
                </span>
                <span className="font-mono text-[#574B4F]">· {prioritySlot.scheduledTime} · {prioritySlot.medication.mealTiming}</span>
              </div>

              <h2 className="font-display text-2xl font-semibold text-[#1F1A1C]">
                {prioritySlot.medication.name} <span className="text-base font-normal text-[#574B4F]">({prioritySlot.medication.dosage})</span>
              </h2>
              <p className="text-sm sm:text-base text-[#1F1A1C]">
                <strong>Look for:</strong> {prioritySlot.medication.appearance} — {prioritySlot.medication.purposePlain}
              </p>
              {prioritySlot.earlyWarningReason && (
                <p className="text-xs sm:text-sm text-[#574B4F]">
                  {prioritySlot.earlyWarningReason}{' '}
                  {prioritySlot.status === 'Missed' && 'Do not double a missed dose without checking your doctor or pharmacist.'}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() =>
                  void speakText(
                    `Reminder for ${prioritySlot.medication.name}, ${prioritySlot.medication.dosage}, scheduled at ${prioritySlot.scheduledTime} ${prioritySlot.medication.mealTiming}. Look for the ${prioritySlot.medication.appearance}.`,
                    'en',
                    `slot-${prioritySlot.medication.id}-${prioritySlot.scheduledTime}`
                  )
                }
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D8CEC0] bg-white hover:border-[#721B2E] text-xs sm:text-sm font-semibold text-[#1F1A1C] inline-flex items-center gap-2"
              >
                {speakingKey === `slot-${prioritySlot.medication.id}-${prioritySlot.scheduledTime}` ? (
                  <>
                    <Square className="w-4 h-4 text-[#721B2E]" /> Stop Audio
                  </>
                ) : (
                  <>
                    <Volume2 className="w-4 h-4 text-[#721B2E]" /> Speak Reminder
                  </>
                )}
              </button>

              {canEdit && prioritySlot.status !== 'Taken' && (
                <>
                  <button
                    type="button"
                    disabled={busyId === `take-${prioritySlot.medication.id}-${prioritySlot.scheduledTime}`}
                    onClick={async () => {
                      setBusyId(`take-${prioritySlot.medication.id}-${prioritySlot.scheduledTime}`);
                      try {
                        await onLogDose({
                          medicationId: prioritySlot.medication.id,
                          scheduledTime: prioritySlot.scheduledTime,
                          status: 'Taken',
                        });
                      } finally {
                        setBusyId(null);
                      }
                    }}
                    className="min-h-[44px] px-5 py-2 rounded-xl bg-[#1D6F72] hover:bg-[#16575A] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4" /> Mark Taken
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      void onLogDose({
                        medicationId: prioritySlot.medication.id,
                        scheduledTime: prioritySlot.scheduledTime,
                        status: 'Skipped',
                      })
                    }
                    className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#D8CEC0] bg-white hover:border-[#991B1B] text-xs font-medium text-[#574B4F]"
                  >
                    Skip
                  </button>
                </>
              )}
            </div>
          </div>
        </section>
      )}

      {/* AI "Which Tablet & When?" Helper + Early Detection & Optimal Timing Prediction */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* AI Tablet Helper */}
        <section className="xl:col-span-7 bg-white border border-[#E6DDD0] rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-[#721B2E]">
                <Sparkles className="w-4 h-4" />
                <span>AI TABLET IDENTIFIER & TIMING PREDICTOR</span>
              </div>
              <h2 className="mt-1 font-display text-xl font-semibold text-[#1F1A1C]">
                Forgot a tablet or unsure which tablet to take?
              </h2>
            </div>

            <select
              aria-label="Tablet assistant language"
              value={aiLang}
              onChange={(e) => setAiLang(e.target.value as LanguagePreference)}
              className="px-3 py-2 rounded-lg border border-[#D8CEC0] bg-[#FAF7F2] text-xs font-semibold text-[#1F1A1C]"
            >
              <option value="auto">Auto Language</option>
              <option value="en">English</option>
              <option value="kn">ಕನ್ನಡ (Kannada)</option>
              <option value="hi">हिन्दी (Hindi)</option>
              <option value="tcy">ತುಳು (Tulu · Text)</option>
            </select>
          </div>

          <div className="flex flex-wrap gap-2">
            {SENIOR_PROMPTS.map((p) => (
              <button
                key={p.label}
                type="button"
                disabled={aiLoading}
                onClick={() => void handleAskAi(p.query, p.lang)}
                className="px-3 py-2 rounded-lg border border-[#E6DDD0] bg-[#FAF7F2] hover:border-[#721B2E] text-xs font-medium text-[#1F1A1C] transition-colors text-left"
              >
                {p.label}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAskAi();
            }}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <input
              type="text"
              value={aiQuery}
              onChange={(e) => setAiQuery(e.target.value)}
              placeholder="Ask e.g. 'Which tiny peach tablet is before food?' or 'I forgot my evening tablet'"
              className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl border border-[#D8CEC0] bg-[#FAF7F2] text-sm text-[#1F1A1C] focus:outline-none focus:border-[#721B2E]"
            />
            <button
              type="submit"
              disabled={aiLoading || !aiQuery.trim()}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#721B2E] hover:bg-[#5A1423] disabled:opacity-50 text-white text-sm font-semibold whitespace-nowrap"
            >
              {aiLoading ? 'Asking AI...' : 'Ask Tablet AI'}
            </button>
          </form>

          {aiError && (
            <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
              {aiError}
            </div>
          )}

          {aiResult && (
            <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD0] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#721B2E]">
                  PULSEORA SeniorCare Answer ({LANGUAGE_CAPABILITIES[aiResult.detectedLanguage].nativeName})
                </span>
                {LANGUAGE_CAPABILITIES[aiResult.detectedLanguage].ttsSupport !== 'unavailable' && (
                  <button
                    type="button"
                    onClick={() => void speakText(aiResult.answer, aiResult.detectedLanguage, 'ai-answer')}
                    className="px-2.5 py-1 rounded-lg border border-[#D8CEC0] bg-white text-xs font-semibold text-[#1F1A1C] inline-flex items-center gap-1"
                  >
                    <Volume2 className="w-3.5 h-3.5 text-[#721B2E]" />
                    <span>{speakingKey === 'ai-answer' ? 'Stop' : 'Listen'}</span>
                  </button>
                )}
              </div>
              <div className="text-sm sm:text-base text-[#1F1A1C] whitespace-pre-wrap leading-relaxed">
                {aiResult.answer}
              </div>
              <p className="text-[11px] text-[#6B5E62] border-t border-[#E6DDD0] pt-2">
                {aiResult.disclaimer}
              </p>
            </div>
          )}
        </section>

        {/* Early Detection & Optimal Timing Prediction */}
        <section className="xl:col-span-5 bg-white border border-[#E6DDD0] rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#1D6F72]">
            <Clock className="w-4 h-4" />
            <span>EARLY TIME & FORGETFULNESS PREDICTION</span>
          </div>
          <h2 className="font-display text-xl font-semibold text-[#1F1A1C]">
            Adherence Risk & Earlier Nudge Slots
          </h2>
          <p className="text-xs text-[#574B4F]">
            Analyses past delays & skipped doses to predict high-risk hours and shift reminders earlier.
          </p>

          <div className="space-y-3 pt-1">
            {predictions.map((p) => {
              const riskColor =
                p.riskLevel === 'High'
                  ? 'border-[#FECACA] bg-[#FEF2F2]/70'
                  : p.riskLevel === 'Watch'
                    ? 'border-[#FDE68A] bg-[#FEF3C7]/60'
                    : 'border-[#E6DDD0] bg-[#FAF7F2]';
              const riskText =
                p.riskLevel === 'High'
                  ? 'text-[#991B1B]'
                  : p.riskLevel === 'Watch'
                    ? 'text-[#92400E]'
                    : 'text-[#166534]';

              return (
                <div key={p.windowLabel} className={`p-3.5 rounded-xl border ${riskColor} space-y-1.5`}>
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                    <span className="text-[#1F1A1C]">{p.windowLabel}</span>
                    <span className={riskText}>{p.riskLevel} Risk · {p.adherenceRatePercent}% Adherence</span>
                  </div>
                  <p className="text-xs text-[#3E3538] leading-relaxed">{p.insight}</p>
                  {p.recommendedNudgeTime && (
                    <div className="text-[11px] font-mono text-[#574B4F]">
                      Optimal early nudge: <strong className="text-[#1F1A1C]">{p.recommendedNudgeTime}</strong> · Avg delay +{p.averageDelayMinutes} min
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Today's Full Dose Checklist */}
      <section className="bg-white border border-[#E6DDD0] rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#1F1A1C]">Today’s Tablet Checklist</h2>
            <p className="text-xs text-[#6B5E62]">Every dose shows tablet shape/colour, food rule, and one-tap confirmation.</p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#721B2E] text-[#721B2E] hover:bg-[#721B2E] hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-4 h-4" /> Add New Tablet
            </button>
          )}
        </div>

        {showAddForm && canEdit && (
          <form onSubmit={(e) => void handleAddSubmit(e)} className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E6DDD0] space-y-3">
            <h3 className="text-sm font-semibold text-[#1F1A1C]">Add Scheduled Tablet</h3>
            {formError && <p className="text-xs text-[#991B1B]">{formError}</p>}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <label className="text-xs text-[#574B4F] space-y-1">
                <span>Tablet Name *</span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Telmisartan 40 mg"
                  className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0] bg-white text-sm text-[#1F1A1C]"
                />
              </label>
              <label className="text-xs text-[#574B4F] space-y-1">
                <span>Dosage *</span>
                <input
                  type="text"
                  required
                  value={dosage}
                  onChange={(e) => setDosage(e.target.value)}
                  placeholder="e.g. 1 tablet (40 mg)"
                  className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0] bg-white text-sm text-[#1F1A1C]"
                />
              </label>
              <label className="text-xs text-[#574B4F] space-y-1">
                <span>Tablet Look (Colour / Shape)</span>
                <input
                  type="text"
                  value={appearance}
                  onChange={(e) => setAppearance(e.target.value)}
                  placeholder="e.g. Small pink oblong tablet"
                  className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0] bg-white text-sm text-[#1F1A1C]"
                />
              </label>
              <label className="text-xs text-[#574B4F] space-y-1">
                <span>Purpose (Plain words)</span>
                <input
                  type="text"
                  value={purposePlain}
                  onChange={(e) => setPurposePlain(e.target.value)}
                  placeholder="e.g. Morning blood pressure"
                  className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0] bg-white text-sm text-[#1F1A1C]"
                />
              </label>
              <label className="text-xs text-[#574B4F] space-y-1">
                <span>Meal Timing</span>
                <select
                  value={mealTiming}
                  onChange={(e) => setMealTiming(e.target.value as MealTiming)}
                  className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0] bg-white text-sm text-[#1F1A1C]"
                >
                  <option value="Before food">Before food</option>
                  <option value="After food">After food</option>
                  <option value="With water">With water</option>
                  <option value="Bedtime">Bedtime</option>
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-[#574B4F] space-y-1">
                  <span>Time (24h)</span>
                  <input
                    type="time"
                    required
                    value={scheduledTime}
                    onChange={(e) => setScheduledTime(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-[#D8CEC0] bg-white text-sm text-[#1F1A1C]"
                  />
                </label>
                <label className="text-xs text-[#574B4F] space-y-1">
                  <span>Grace (min)</span>
                  <input
                    type="number"
                    min={10}
                    max={180}
                    value={graceMinutes}
                    onChange={(e) => setGraceMinutes(Number(e.target.value))}
                    className="w-full px-2.5 py-2 rounded-lg border border-[#D8CEC0] bg-white text-sm text-[#1F1A1C]"
                  />
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-[#1F1A1C]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={criticalMedication}
                  onChange={(e) => setCriticalMedication(e.target.checked)}
                />
                <span>Critical daily tablet</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyCaregiverOnMiss}
                  onChange={(e) => setNotifyCaregiverOnMiss(e.target.checked)}
                />
                <span>Notify linked caregiver if missed</span>
              </label>
            </div>

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busyId === 'add-med'}
                className="px-4 py-2 rounded-lg bg-[#721B2E] text-white text-xs font-semibold"
              >
                {busyId === 'add-med' ? 'Saving...' : 'Save Tablet'}
              </button>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-4 py-2 rounded-lg border border-[#D8CEC0] bg-white text-xs font-medium"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        <div className="divide-y divide-[#EFE7DA]">
          {evaluations.map((slot) => {
            const statusStyle =
              slot.status === 'Taken'
                ? 'text-[#166534] bg-[#ECFDF5] border-[#BBF7D0]'
                : slot.status === 'Missed'
                  ? 'text-[#991B1B] bg-[#FEF2F2] border-[#FECACA]'
                  : slot.status === 'Due Soon'
                    ? 'text-[#92400E] bg-[#FEF3C7] border-[#FDE68A]'
                    : 'text-[#574B4F] bg-[#FAF7F2] border-[#E6DDD0]';

            return (
              <div
                key={`${slot.medication.id}-${slot.scheduledTime}`}
                className="py-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-[#1F1A1C]">{slot.scheduledTime}</span>
                    <span className="text-base font-semibold text-[#1F1A1C]">{slot.medication.name}</span>
                    <span className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${statusStyle}`}>
                      {slot.status}
                    </span>
                    {slot.medication.isSampleData && (
                      <span className="text-[11px] text-[#6B5E62]">(Sample)</span>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-[#574B4F]">
                    {slot.medication.dosage} · <strong>{slot.medication.mealTiming}</strong> · Look for: {slot.medication.appearance}
                  </p>
                  <p className="text-xs text-[#6B5E62]">{slot.medication.purposePlain}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {canEdit && slot.status !== 'Taken' && (
                    <button
                      type="button"
                      onClick={() =>
                        void onLogDose({
                          medicationId: slot.medication.id,
                          scheduledTime: slot.scheduledTime,
                          status: 'Taken',
                        })
                      }
                      className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-[#1D6F72] hover:bg-[#16575A] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Take Now
                    </button>
                  )}
                  {canEdit && (
                    <button
                      type="button"
                      aria-label={`Remove ${slot.medication.name}`}
                      onClick={() => void onDeleteMedication(slot.medication.id)}
                      className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-[#E6DDD0] hover:border-[#991B1B] text-[#6B5E62] hover:text-[#991B1B] text-xs inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {evaluations.length === 0 && (
            <p className="py-4 text-sm text-[#6B5E62]">No tablets scheduled yet. Use Add New Tablet to create a daily reminder schedule.</p>
          )}
        </div>

        <div className="pt-2 border-t border-[#EFE7DA] flex items-start gap-2 text-xs text-[#6B5E62]">
          <ShieldCheck className="w-4 h-4 text-[#1D6F72] shrink-0 mt-0.5" />
          <span>
            Safety reminder: PULSEORA helps track saved prescriptions and detect missed doses early. Never change doses or double a missed tablet without consulting your doctor or pharmacist.
            {medications.some((m) => m.notifyCaregiverOnMiss) && ' Caregiver missed-dose notices respect your Privacy & Consent settings.'}
          </span>
        </div>
      </section>
    </div>
  );
};

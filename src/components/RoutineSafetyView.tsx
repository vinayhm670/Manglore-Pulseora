import React, { useState } from 'react';
import { BellRing, Lock, Pause, Play, Shield, Trash2 } from 'lucide-react';
import type { RoutineSafetyConfig, RoutineSafetyEvent, TrustedContact } from '../types/pulseora.ts';

interface RoutineSafetyViewProps {
  config: RoutineSafetyConfig | null;
  events: RoutineSafetyEvent[];
  trustedContacts: TrustedContact[];
  onUpdateConfig: (patch: Partial<RoutineSafetyConfig>) => Promise<void>;
  onEvaluateDemo: () => Promise<void>;
  onRespondEvent: (eventId: string, response: "I'm safe" | 'I need help' | 'Call me' | 'Not now' | 'Timeout') => Promise<void>;
  onDeleteData: () => Promise<void>;
}

export const RoutineSafetyView: React.FC<RoutineSafetyViewProps> = ({
  config,
  events,
  trustedContacts,
  onUpdateConfig,
  onEvaluateDemo,
  onRespondEvent,
  onDeleteData,
}) => {
  const [busy, setBusy] = useState(false);

  if (!config) {
    return (
      <div className="bg-white border border-[#E6DDD0] rounded-xl p-6 text-sm text-[#574B4F]">
        Routine-Aware Safety controls are available exclusively to the account owner.
      </div>
    );
  }

  const pendingEvent = events.find((e) => e.status === 'Awaiting Check-In');

  const toggle = async (patch: Partial<RoutineSafetyConfig>) => {
    setBusy(true);
    try {
      await onUpdateConfig(patch);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[#721B2E]">PULSEORA SIGNATURE INNOVATION</p>
          <h1 className="font-display text-2xl font-semibold text-[#1F1A1C]">Routine-Aware Safety</h1>
          <p className="text-sm text-[#574B4F]">
            Consent-based multi-signal safety check-ins when a user may be unable to press SOS manually.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void toggle({ paused: !config.paused })}
            className="px-3.5 py-2 rounded-lg border border-[#D8CEC0] bg-white text-xs font-semibold text-[#1F1A1C] inline-flex items-center gap-1.5"
          >
            {config.paused ? <Play className="w-3.5 h-3.5 text-[#15803D]" /> : <Pause className="w-3.5 h-3.5 text-[#B45309]" />}
            {config.paused ? 'Resume Monitoring' : 'Pause Monitoring'}
          </button>

          <button
            type="button"
            disabled={busy || !config.enabled || !config.consentGranted || config.paused}
            onClick={() => void onEvaluateDemo()}
            className="px-3.5 py-2 rounded-lg bg-[#721B2E] hover:bg-[#5A1423] text-white text-xs font-semibold disabled:opacity-40"
          >
            Simulate Multi-Signal Anomaly (Demo)
          </button>
        </div>
      </div>

      {/* Active Discreet Check-In Prompt */}
      {pendingEvent && (
        <section role="alert" className="bg-[#FEF3C7] border border-[#F59E0B] rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#92400E]">
              <BellRing className="w-5 h-5" />
              <span>Discreet Routine Safety Check-In</span>
            </div>
            {pendingEvent.isSimulatedDemo && (
              <span className="text-xs font-medium text-[#92400E]">Simulated Demo Event</span>
            )}
          </div>
          <p className="text-xs text-[#78350F]">{pendingEvent.summary}</p>
          <div className="flex flex-wrap gap-2 pt-1">
            {(["I'm safe", 'I need help', 'Call me', 'Not now'] as const).map((resp) => (
              <button
                key={resp}
                type="button"
                onClick={() => void onRespondEvent(pendingEvent.id, resp)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  resp === "I'm safe"
                    ? 'bg-[#15803D] text-white'
                    : resp === 'I need help'
                      ? 'bg-[#B91C1C] text-white'
                      : 'bg-white border border-[#D97706] text-[#92400E]'
                }`}
              >
                {resp}
              </button>
            ))}
            <button
              type="button"
              onClick={() => void onRespondEvent(pendingEvent.id, 'Timeout')}
              className="px-3 py-2 rounded-lg text-xs text-[#78350F] underline"
            >
              Test Timeout Policy → Escalate
            </button>
          </div>
        </section>
      )}

      {/* Consent, Data Permissions & Escalation Policy */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-6 bg-white border border-[#E6DDD0] rounded-xl p-5 space-y-3 text-xs">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#1F1A1C]">
            <Lock className="w-4 h-4 text-[#721B2E]" />
            <span>Explicit Consent & Data Permissions</span>
          </div>

          <label className="flex items-center justify-between p-2.5 rounded-lg bg-[#FAF7F2] border border-[#EFE7DA]">
            <span className="font-medium text-[#1F1A1C]">Grant Explicit Routine-Aware Consent</span>
            <input type="checkbox" checked={config.consentGranted} onChange={(e) => void toggle({ consentGranted: e.target.checked })} className="accent-[#721B2E]" />
          </label>

          <label className="flex items-center justify-between p-2.5 rounded-lg bg-[#FAF7F2] border border-[#EFE7DA]">
            <span className="font-medium text-[#1F1A1C]">Enable Routine-Aware Safety</span>
            <input type="checkbox" checked={config.enabled} onChange={(e) => void toggle({ enabled: e.target.checked })} className="accent-[#721B2E]" />
          </label>

          <label className="flex items-center justify-between p-2.5 rounded-lg bg-[#FAF7F2] border border-[#EFE7DA]">
            <span>Use Planned Journeys & Expected Arrival</span>
            <input type="checkbox" checked={config.allowPlannedJourneys} onChange={(e) => void toggle({ allowPlannedJourneys: e.target.checked })} className="accent-[#1D6F72]" />
          </label>

          <label className="flex items-center justify-between p-2.5 rounded-lg bg-[#FAF7F2] border border-[#EFE7DA]">
            <span>Use Opted-In Location & Route Deviation</span>
            <input type="checkbox" checked={config.allowOptedInLocation} onChange={(e) => void toggle({ allowOptedInLocation: e.target.checked })} className="accent-[#1D6F72]" />
          </label>

          <label className="flex items-center justify-between p-2.5 rounded-lg bg-[#FAF7F2] border border-[#EFE7DA]">
            <span>Use Connected Wearable Activity</span>
            <input type="checkbox" checked={config.allowWearableActivity} onChange={(e) => void toggle({ allowWearableActivity: e.target.checked })} className="accent-[#1D6F72]" />
          </label>
        </section>

        <section className="lg:col-span-6 bg-white border border-[#E6DDD0] rounded-xl p-5 space-y-4 text-xs">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#1F1A1C]">
            <Shield className="w-4 h-4 text-[#1D6F72]" />
            <span>Safeguards & Escalation Windows</span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="rs-checkin" className="block text-[#574B4F] mb-1">Check-in Window (min)</label>
              <input
                id="rs-checkin"
                type="number"
                min={5}
                max={60}
                value={config.checkInWindowMinutes}
                onChange={(e) => void toggle({ checkInWindowMinutes: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0] font-mono"
              />
            </div>
            <div>
              <label htmlFor="rs-timeout" className="block text-[#574B4F] mb-1">Escalation Timeout (min)</label>
              <input
                id="rs-timeout"
                type="number"
                min={3}
                max={60}
                value={config.escalationTimeoutMinutes}
                onChange={(e) => void toggle({ escalationTimeoutMinutes: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0] font-mono"
              />
            </div>
          </div>

          <ul className="space-y-1 text-[#574B4F] list-disc pl-4">
            <li>No silent microphone or camera recording — ever.</li>
            <li>No automatic 112/emergency-service call based solely on AI suspicion or non-response.</li>
            <li>Single unusual signal never triggers escalation; requires ≥2 corroborating signals.</li>
            <li>Test contacts configured: {trustedContacts.map((c) => c.name).join(', ') || 'None'}.</li>
          </ul>

          <button
            type="button"
            onClick={() => void onDeleteData()}
            className="px-3.5 py-2 rounded-lg border border-[#FECACA] text-[#991B1B] hover:bg-[#FEF2F2] font-semibold inline-flex items-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete Routine Safety Data & Revoke
          </button>
        </section>
      </div>

      {/* Event History */}
      <section className="bg-white border border-[#E6DDD0] rounded-xl p-5">
        <h2 className="text-sm font-semibold text-[#1F1A1C] mb-3">Routine Safety Event History</h2>
        {events.length === 0 ? (
          <p className="text-xs text-[#6B5E62]">No routine anomalies detected. Use “Simulate Multi-Signal Anomaly (Demo)” to test the discreet check-in flow.</p>
        ) : (
          <div className="divide-y divide-[#EFE7DA] text-xs">
            {events.map((ev) => (
              <div key={ev.id} className="py-3 flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-[#1F1A1C]">
                    {ev.status} {ev.userResponse ? `(${ev.userResponse})` : ''} {ev.isSimulatedDemo ? '· Demo Simulation' : ''}
                  </div>
                  <p className="text-[#574B4F] mt-0.5">{ev.summary}</p>
                </div>
                <span className="font-mono text-[#6B5E62]">{new Date(ev.detectedAt).toLocaleString('en-IN')}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

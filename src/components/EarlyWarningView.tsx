import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, PhoneCall, ShieldAlert } from 'lucide-react';
import type { HealthAlert, UserRole } from '../types/pulseora.ts';

interface EarlyWarningViewProps {
  alerts: HealthAlert[];
  userRole: UserRole;
  onAcknowledge: (alertId: string, status: 'Acknowledged' | 'Assistance in progress' | 'Resolved', notes?: string) => Promise<void>;
}

const SEVERITY_STYLE: Record<HealthAlert['severity'], string> = {
  Normal: 'bg-[#ECFDF5] text-[#166534] border-[#BBF7D0]',
  Monitor: 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]',
  'High Risk': 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
  Critical: 'bg-[#991B1B] text-white border-[#7F1D1D]',
};

export const EarlyWarningView: React.FC<EarlyWarningViewProps> = ({ alerts, userRole, onAcknowledge }) => {
  const [doctorNotes, setDoctorNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleAction = async (
    alertId: string,
    status: 'Acknowledged' | 'Assistance in progress' | 'Resolved'
  ) => {
    setBusyId(alertId);
    try {
      await onAcknowledge(alertId, status, doctorNotes[alertId]);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6 min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#1F1A1C]">
            Deterministic Early Health Warning Engine
          </h1>
          <p className="text-sm text-[#574B4F]">
            Rule-based alert classification comparing vital measurements, personal baseline deltas, duration, and symptoms.
          </p>
        </div>

        <a
          href="tel:112"
          className="px-3.5 py-2 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <PhoneCall className="w-3.5 h-3.5" />
          Call India Emergency 112
        </a>
      </div>

      <div className="p-4 rounded-xl bg-[#F5EFE6] border border-[#E6DDD0] text-xs text-[#574B4F] flex items-start gap-2.5">
        <ShieldAlert className="w-4 h-4 text-[#721B2E] shrink-0 mt-0.5" />
        <p>
          <strong className="text-[#1F1A1C]">Safety Boundary:</strong> Alert severities (Normal, Monitor, High Risk, Critical)
          are computed strictly by validated deterministic rules — never guessed by an LLM, and never claiming a diagnosis of heart attack or stroke.
          Caregiver/doctor delivery is never marked confirmed until explicit acknowledgement occurs.
        </p>
      </div>

      {alerts.length === 0 ? (
        <div className="bg-white border border-[#E6DDD0] rounded-xl p-8 text-center">
          <CheckCircle2 className="w-8 h-8 text-[#15803D] mx-auto mb-2" />
          <p className="text-sm font-semibold text-[#1F1A1C]">All readings within personal baseline</p>
          <p className="text-xs text-[#6B5E62] mt-1">
            No active health warnings. Log a new vital reading in Physical Health to test real-time baseline evaluation.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {alerts.map((alert) => (
            <article key={alert.id} className="bg-white border border-[#E6DDD0] rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2.5 py-1 rounded-md border text-xs font-semibold ${SEVERITY_STYLE[alert.severity]}`}>
                      {alert.severity}
                    </span>
                    <span className="text-xs font-medium text-[#574B4F]">
                      Workflow: <strong className="text-[#1F1A1C]">{alert.status}</strong>
                    </span>
                    {alert.isSampleData && (
                      <span className="text-[11px] text-[#6B5E62]">· Sample Demo Alert</span>
                    )}
                  </div>
                  <h2 className="text-base font-semibold text-[#1F1A1C]">{alert.triggerMetric}</h2>
                </div>

                <span className="font-mono text-xs text-[#6B5E62]">
                  {new Date(alert.triggeredAt).toLocaleString('en-IN')}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-[#FAF7F2] rounded-lg p-3.5 border border-[#EFE7DA]">
                <div>
                  <span className="font-semibold text-[#574B4F] block">What changed</span>
                  <p className="mt-0.5 text-[#1F1A1C]">{alert.whatChanged}</p>
                </div>
                <div>
                  <span className="font-semibold text-[#574B4F] block">Why flagged (Personal Baseline)</span>
                  <p className="mt-0.5 text-[#1F1A1C]">
                    {alert.whyFlagged} {alert.baselineValue ? `(Baseline: ${alert.baselineValue} → Observed: ${alert.observedValue})` : ''}
                  </p>
                </div>
              </div>

              <div className="text-xs space-y-1.5">
                <p className="text-[#1F1A1C]">
                  <strong>Recommended next step:</strong> {alert.recommendedNextStep}
                </p>
                <div className="flex flex-wrap gap-4 text-[#6B5E62]">
                  <span>
                    Caregiver Notification:{' '}
                    <strong className="text-[#1F1A1C]">
                      {alert.caregiverNotificationConfirmed
                        ? `Confirmed (${alert.acknowledgedBy || 'Caregiver'})`
                        : alert.caregiverNotificationAttempted
                          ? 'Attempted (awaiting caregiver confirmation)'
                          : 'Not triggered'}
                    </strong>
                  </span>
                  {alert.doctorReviewedBy && (
                    <span>
                      Doctor Review: <strong className="text-[#1E5B8C]">{alert.doctorReviewedBy}</strong>
                    </span>
                  )}
                </div>
                {alert.doctorNotes && (
                  <p className="p-2.5 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E3A8A]">
                    Clinical note: {alert.doctorNotes}
                  </p>
                )}
              </div>

              {userRole === 'doctor' && alert.status !== 'Resolved' && (
                <div>
                  <label htmlFor={`doc-note-${alert.id}`} className="block text-xs font-medium text-[#574B4F] mb-1">
                    Doctor Clinical Review Note
                  </label>
                  <input
                    id={`doc-note-${alert.id}`}
                    type="text"
                    value={doctorNotes[alert.id] ?? ''}
                    onChange={(e) => setDoctorNotes((prev) => ({ ...prev, [alert.id]: e.target.value }))}
                    placeholder="Add review note before acknowledging..."
                    className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0] text-xs"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#EFE7DA]">
                <span className="text-[11px] text-[#6B5E62] flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 text-[#B45309]" />
                  {alert.disclaimer}
                </span>

                <div className="flex flex-wrap items-center gap-2">
                  {alert.status !== 'Acknowledged' && alert.status !== 'Resolved' && (
                    <button
                      type="button"
                      disabled={busyId === alert.id}
                      onClick={() => void handleAction(alert.id, 'Acknowledged')}
                      className="px-3 py-1.5 rounded-lg bg-[#1D6F72] hover:bg-[#16575A] text-white text-xs font-semibold"
                    >
                      Acknowledge
                    </button>
                  )}
                  {alert.status !== 'Resolved' && (
                    <button
                      type="button"
                      disabled={busyId === alert.id}
                      onClick={() => void handleAction(alert.id, 'Resolved')}
                      className="px-3 py-1.5 rounded-lg border border-[#D8CEC0] bg-white hover:border-[#15803D] text-xs font-semibold text-[#15803D]"
                    >
                      Mark Resolved
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};

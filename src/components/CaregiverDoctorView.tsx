import React, { useState } from 'react';
import { CheckCircle2, Lock, Pill, Stethoscope, Users } from 'lucide-react';
import { VitalsTrendChart } from './VitalsTrendChart.tsx';
import type {
  ConsentSettings,
  HealthAlert,
  MedicationSlotEvaluation,
  MedicationTimeWindowPrediction,
  PersonalBaseline,
  SosIncident,
  UserProfile,
  VitalReading,
} from '../types/pulseora.ts';

interface CaregiverDoctorViewProps {
  viewer: UserProfile;
  linkedPatients: UserProfile[];
  activePatientId: string;
  onSelectPatient: (id: string) => void;
  patientName: string;
  consent: ConsentSettings;
  vitals: VitalReading[];
  baseline: PersonalBaseline;
  alerts: HealthAlert[];
  sosIncidents: SosIncident[];
  womenCareVisible: boolean;
  medicationEvaluations?: MedicationSlotEvaluation[];
  medicationPredictions?: MedicationTimeWindowPrediction[];
  onAcknowledgeAlert: (alertId: string, status: 'Acknowledged' | 'Resolved', notes?: string) => Promise<void>;
  onAcknowledgeSos: (sosId: string, status: 'Acknowledged' | 'Resolved') => Promise<void>;
}

export const CaregiverDoctorView: React.FC<CaregiverDoctorViewProps> = ({
  viewer,
  linkedPatients,
  activePatientId,
  onSelectPatient,
  patientName,
  consent,
  vitals,
  baseline,
  alerts,
  sosIncidents,
  womenCareVisible,
  medicationEvaluations = [],
  medicationPredictions = [],
  onAcknowledgeAlert,
  onAcknowledgeSos,
}) => {
  const [note, setNote] = useState('');

  if (viewer.role === 'patient') {
    return (
      <div className="bg-white border border-[#E6DDD0] rounded-xl p-6 space-y-3">
        <h1 className="font-display text-xl font-semibold text-[#1F1A1C]">Caregiver & Doctor Access Overview</h1>
        <p className="text-sm text-[#574B4F]">
          You are currently signed in as a Patient ({viewer.name}). Only explicitly linked caregivers or doctors can view authorized summaries according to your consent toggles.
        </p>
        <p className="text-xs text-[#6B5E62]">
          To test Role-Based Access Control (RBAC), sign out and select <strong className="text-[#1F1A1C]">Meera Rao (Caregiver)</strong> or <strong className="text-[#1F1A1C]">Dr. Kavitha Nair (Doctor)</strong>.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#1E5B8C]">
            {viewer.role === 'doctor' ? <Stethoscope className="w-4 h-4" /> : <Users className="w-4 h-4" />}
            <span>{viewer.role === 'doctor' ? 'DOCTOR CLINICAL WORKSPACE' : 'CAREGIVER SUPPORT WORKSPACE'}</span>
          </div>
          <h1 className="font-display text-2xl font-semibold text-[#1F1A1C]">
            Authorized Care View — {patientName}
          </h1>
        </div>

        {linkedPatients.length > 0 && (
          <select
            aria-label="Select authorized patient"
            value={activePatientId}
            onChange={(e) => onSelectPatient(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[#D8CEC0] bg-white text-xs font-semibold"
          >
            {linkedPatients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.city || 'Patient'})
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="p-3.5 rounded-xl bg-[#F5EFE6] border border-[#E6DDD0] text-xs text-[#574B4F] flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5">
          <Lock className="w-3.5 h-3.5 text-[#721B2E]" />
          RBAC Scope: Only linked patient records are accessible. WomenCare menstrual data:{' '}
          <strong className="text-[#1F1A1C]">{womenCareVisible ? 'Consented' : 'Hidden (Private by default)'}</strong>.
        </span>
        <span>
          Vitals sharing: <strong>{viewer.role === 'doctor' ? (consent.shareVitalsWithDoctor ? 'Enabled' : 'Disabled') : consent.shareVitalsWithCaregiver ? 'Enabled' : 'Disabled'}</strong>
        </span>
      </div>

      <VitalsTrendChart vitals={vitals} baseline={baseline} title={`${patientName} — Clinical Vitals Trend`} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white border border-[#E6DDD0] rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#1F1A1C]">Patient Early Warnings & Acknowledgement</h2>
          {alerts.length === 0 ? (
            <p className="text-xs text-[#6B5E62]">No active or recent alerts shared.</p>
          ) : (
            alerts.map((a) => (
              <div key={a.id} className="p-3.5 rounded-lg bg-[#FAF7F2] border border-[#EFE7DA] text-xs space-y-2">
                <div className="flex justify-between font-semibold">
                  <span className="text-[#721B2E]">{a.severity} · {a.triggerMetric}</span>
                  <span>{a.status}</span>
                </div>
                <p className="text-[#574B4F]">{a.whatChanged}</p>
                {viewer.role === 'doctor' && (
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Optional clinical review note..."
                    className="w-full px-2.5 py-1.5 rounded border border-[#D8CEC0] bg-white"
                  />
                )}
                {a.status !== 'Resolved' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void onAcknowledgeAlert(a.id, 'Acknowledged', note)}
                      className="px-3 py-1.5 rounded bg-[#1D6F72] text-white font-semibold inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Acknowledge
                    </button>
                    <button
                      type="button"
                      onClick={() => void onAcknowledgeAlert(a.id, 'Resolved', note)}
                      className="px-3 py-1.5 rounded border border-[#D8CEC0] bg-white font-semibold"
                    >
                      Resolve
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </section>

        <section className="bg-white border border-[#E6DDD0] rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#1F1A1C]">SHAKTI Emergency Events</h2>
          {sosIncidents.length === 0 ? (
            <p className="text-xs text-[#6B5E62]">No active SOS incidents.</p>
          ) : (
            sosIncidents.map((s) => (
              <div key={s.id} className="p-3.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs space-y-2">
                <div className="font-semibold text-[#991B1B]">{s.status} · {s.locationLabel}</div>
                {s.status === 'Active' && (
                  <button
                    type="button"
                    onClick={() => void onAcknowledgeSos(s.id, 'Acknowledged')}
                    className="px-3 py-1.5 rounded bg-[#991B1B] text-white font-semibold"
                  >
                    Acknowledge SOS
                  </button>
                )}
              </div>
            ))
          )}
        </section>
      </div>

      <section className="bg-white border border-[#E6DDD0] rounded-xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Pill className="w-4 h-4 text-[#721B2E]" />
          <h2 className="text-sm font-semibold text-[#1F1A1C]">SeniorCare Tablet Adherence & Missed Doses</h2>
        </div>
        {medicationEvaluations.length === 0 ? (
          <p className="text-xs text-[#6B5E62]">No medication schedule shared or available under current consent settings.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {medicationEvaluations.map((slot) => (
              <div
                key={`${slot.medication.id}-${slot.scheduledTime}`}
                className={`p-3 rounded-lg border ${
                  slot.status === 'Missed'
                    ? 'bg-[#FEF2F2] border-[#FECACA]'
                    : slot.status === 'Taken'
                      ? 'bg-[#ECFDF5]/60 border-[#BBF7D0]'
                      : 'bg-[#FAF7F2] border-[#EFE7DA]'
                }`}
              >
                <div className="flex justify-between font-semibold">
                  <span>{slot.medication.name} ({slot.scheduledTime})</span>
                  <span>{slot.status}</span>
                </div>
                <p className="text-[#574B4F] mt-1">
                  {slot.medication.appearance} · {slot.medication.mealTiming}
                </p>
              </div>
            ))}
          </div>
        )}
        {medicationPredictions.some((p) => p.riskLevel === 'High') && (
          <p className="text-xs text-[#991B1B] font-medium">
            Adherence Prediction:{' '}
            {medicationPredictions
              .filter((p) => p.riskLevel === 'High')
              .map((p) => p.insight)
              .join(' ')}
          </p>
        )}
      </section>
    </div>
  );
};

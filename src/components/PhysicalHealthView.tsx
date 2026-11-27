import React, { useState } from 'react';
import { Bluetooth, Droplets, HeartPulse, Plus, CheckCircle2, AlertTriangle } from 'lucide-react';
import { VitalsTrendChart } from './VitalsTrendChart.tsx';
import type { HealthAlert, PersonalBaseline, VitalReading } from '../types/pulseora.ts';

interface PhysicalHealthViewProps {
  patientId: string;
  vitals: VitalReading[];
  baseline: PersonalBaseline;
  isOnline: boolean;
  canEdit: boolean;
  onLogVital: (payload: Record<string, unknown>) => Promise<{ alert?: HealthAlert | null; queued?: boolean }>;
}

const SYMPTOM_OPTIONS = [
  'Mild fatigue',
  'Headache',
  'Dizziness',
  'Shortness of breath',
  'Chest discomfort',
  'Feverish / chills',
  'Nausea',
];

export const PhysicalHealthView: React.FC<PhysicalHealthViewProps> = ({
  vitals,
  baseline,
  isOnline,
  canEdit,
  onLogVital,
}) => {
  const latest = vitals[0];
  const previous = vitals[1];

  const [heartRate, setHeartRate] = useState('74');
  const [spo2, setSpo2] = useState('98');
  const [temperature, setTemperature] = useState('36.7');
  const [systolicBp, setSystolicBp] = useState('118');
  const [diastolicBp, setDiastolicBp] = useState('76');
  const [sleepHours, setSleepHours] = useState('7.2');
  const [steps, setSteps] = useState('6400');
  const [hydrationMl, setHydrationMl] = useState('1800');
  const [activityContext, setActivityContext] = useState<VitalReading['activityContext']>('resting');
  const [selectedSymptoms, setSelectedSymptoms] = useState<string[]>([]);
  const [bleStatus, setBleStatus] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  const toggleSymptom = (s: string) => {
    setSelectedSymptoms((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
  };

  const handleBluetoothConnect = async () => {
    setBleStatus(null);
    const nav = navigator as Navigator & {
      bluetooth?: {
        requestDevice: (opts: { filters: { services: number[] }[] }) => Promise<{
          name?: string;
          gatt?: {
            connect: () => Promise<{
              getPrimaryService: (svc: number) => Promise<{
                getCharacteristic: (c: number) => Promise<{
                  startNotifications: () => Promise<void>;
                  addEventListener: (ev: string, cb: (e: Event) => void) => void;
                }>;
              }>;
            }>;
          };
        }>;
      };
    };

    if (!nav.bluetooth) {
      setBleStatus(
        'Web Bluetooth is unavailable in this browser/environment. Connect via Chrome on Android/Desktop with a BLE Heart Rate (0x180D) wearable, or enter measurements manually.'
      );
      return;
    }

    try {
      setBleStatus('Scanning for Bluetooth Heart Rate Service (0x180D)...');
      const device = await nav.bluetooth.requestDevice({ filters: [{ services: [0x180d] }] });
      const server = await device.gatt?.connect();
      const service = await server?.getPrimaryService(0x180d);
      const char = await service?.getCharacteristic(0x2a37);
      if (char) {
        await char.startNotifications();
        char.addEventListener('characteristicvaluechanged', (event: Event) => {
          const target = event.target as unknown as { value?: DataView };
          if (target?.value) {
            const flags = target.value.getUint8(0);
            const hr = flags & 1 ? target.value.getUint16(1, true) : target.value.getUint8(1);
            setHeartRate(String(hr));
            setBleStatus(`Live BLE reading from ${device.name || 'Wearable'}: ${hr} bpm`);
          }
        });
      }
    } catch (err) {
      setBleStatus(err instanceof Error ? err.message : 'Bluetooth scan cancelled or no compatible BLE wearable found.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await onLogVital({
        heartRate: Number(heartRate),
        spo2: Number(spo2),
        temperature: Number(temperature),
        systolicBp: systolicBp ? Number(systolicBp) : undefined,
        diastolicBp: diastolicBp ? Number(diastolicBp) : undefined,
        sleepHours: sleepHours ? Number(sleepHours) : undefined,
        steps: steps ? Number(steps) : undefined,
        hydrationMl: hydrationMl ? Number(hydrationMl) : undefined,
        activityContext,
        symptoms: selectedSymptoms,
        source: bleStatus?.startsWith('Live BLE') ? 'Web Bluetooth HR' : 'Manual Entry',
        isSampleData: false,
      });

      if (res.queued) {
        setFeedback({ type: 'warn', text: 'Offline mode: Vital reading queued locally and will sync automatically.' });
      } else if (res.alert) {
        setFeedback({
          type: 'warn',
          text: `${res.alert.severity} Early Warning generated: ${res.alert.whatChanged}`,
        });
      } else {
        setFeedback({ type: 'ok', text: 'Measurement saved and evaluated against your 14-day personal baseline (Normal).' });
      }
      setSelectedSymptoms([]);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Could not save vital measurement.' });
    } finally {
      setSubmitting(false);
    }
  };

  const dailyAvgHr = vitals.length
    ? (vitals.slice(0, 3).reduce((a, b) => a + b.heartRate, 0) / Math.min(3, vitals.length)).toFixed(0)
    : '--';

  return (
    <div className="space-y-6 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-[#1F1A1C]">Physical Health Monitoring</h1>
          <p className="text-sm text-[#574B4F]">
            14-day rolling personal baseline comparison, vital trends, hydration & wearable boundary.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleBluetoothConnect()}
          className="px-3.5 py-2 rounded-lg border border-[#D8CEC0] bg-white hover:border-[#1E5B8C] text-xs font-semibold text-[#1E5B8C] inline-flex items-center gap-2 transition-colors"
        >
          <Bluetooth className="w-4 h-4" />
          Connect BLE Wearable
        </button>
      </div>

      {bleStatus && (
        <div className="p-3.5 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-xs text-[#1E3A8A]">
          {bleStatus}
        </div>
      )}

      {/* Detailed Baseline Comparison Table */}
      <section className="bg-white border border-[#E6DDD0] rounded-xl p-5 overflow-x-auto">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-[#1F1A1C]">Personal Baseline & Latest Readings</h2>
          <span className="text-xs text-[#6B5E62]">
            {latest ? `Source: ${latest.source} · ${new Date(latest.timestamp).toLocaleString('en-IN')}` : 'No data'}
          </span>
        </div>

        <table className="w-full text-left text-sm border-collapse min-w-[540px]">
          <thead>
            <tr className="border-b border-[#E6DDD0] text-xs text-[#6B5E62]">
              <th className="py-2 pr-4 font-medium">Measurement</th>
              <th className="py-2 px-3 font-medium text-right">Current</th>
              <th className="py-2 px-3 font-medium text-right">Previous</th>
              <th className="py-2 px-3 font-medium text-right">Recent Avg</th>
              <th className="py-2 pl-3 font-medium text-right">14-Day Personal Baseline</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFE7DA] font-mono tabular-nums text-xs sm:text-sm">
            <tr>
              <td className="py-2.5 pr-4 font-sans font-medium text-[#1F1A1C]">Heart Rate (bpm)</td>
              <td className="py-2.5 px-3 text-right font-semibold">{latest?.heartRate ?? '--'}</td>
              <td className="py-2.5 px-3 text-right text-[#6B5E62]">{previous?.heartRate ?? '--'}</td>
              <td className="py-2.5 px-3 text-right text-[#6B5E62]">{dailyAvgHr}</td>
              <td className="py-2.5 pl-3 text-right text-[#1D6F72]">
                {baseline.heartRate.sufficient ? `${baseline.heartRate.mean} (${baseline.heartRate.min}–${baseline.heartRate.max})` : 'Learning...'}
              </td>
            </tr>
            <tr>
              <td className="py-2.5 pr-4 font-sans font-medium text-[#1F1A1C]">Blood Oxygen SpO₂ (%)</td>
              <td className="py-2.5 px-3 text-right font-semibold">{latest?.spo2 ?? '--'}</td>
              <td className="py-2.5 px-3 text-right text-[#6B5E62]">{previous?.spo2 ?? '--'}</td>
              <td className="py-2.5 px-3 text-right text-[#6B5E62]">{baseline.spo2.mean || '--'}</td>
              <td className="py-2.5 pl-3 text-right text-[#1D6F72]">
                {baseline.spo2.sufficient ? `${baseline.spo2.mean}%` : 'Learning...'}
              </td>
            </tr>
            <tr>
              <td className="py-2.5 pr-4 font-sans font-medium text-[#1F1A1C]">Body Temperature (°C)</td>
              <td className="py-2.5 px-3 text-right font-semibold">{latest?.temperature.toFixed(1) ?? '--'}</td>
              <td className="py-2.5 px-3 text-right text-[#6B5E62]">{previous?.temperature.toFixed(1) ?? '--'}</td>
              <td className="py-2.5 px-3 text-right text-[#6B5E62]">{baseline.temperature.mean || '--'}</td>
              <td className="py-2.5 pl-3 text-right text-[#1D6F72]">
                {baseline.temperature.sufficient ? `${baseline.temperature.mean}°C` : 'Learning...'}
              </td>
            </tr>
            <tr>
              <td className="py-2.5 pr-4 font-sans font-medium text-[#1F1A1C]">Blood Pressure (mmHg)</td>
              <td className="py-2.5 px-3 text-right font-semibold">
                {latest?.systolicBp ? `${latest.systolicBp}/${latest.diastolicBp}` : '--'}
              </td>
              <td className="py-2.5 px-3 text-right text-[#6B5E62]">
                {previous?.systolicBp ? `${previous.systolicBp}/${previous.diastolicBp}` : '--'}
              </td>
              <td className="py-2.5 px-3 text-right text-[#6B5E62]">
                {baseline.systolicBp.mean ? `~${baseline.systolicBp.mean} sys` : '--'}
              </td>
              <td className="py-2.5 pl-3 text-right text-[#1D6F72]">
                {baseline.systolicBp.sufficient ? `${baseline.systolicBp.mean} sys` : 'Learning...'}
              </td>
            </tr>
            <tr>
              <td className="py-2.5 pr-4 font-sans font-medium text-[#1F1A1C]">Sleep & Steps</td>
              <td className="py-2.5 px-3 text-right font-semibold">{latest?.sleepHours ?? '--'}h</td>
              <td className="py-2.5 px-3 text-right text-[#6B5E62]">{previous?.sleepHours ?? '--'}h</td>
              <td className="py-2.5 px-3 text-right text-[#6B5E62]">{latest?.steps?.toLocaleString('en-IN') ?? '--'}</td>
              <td className="py-2.5 pl-3 text-right text-[#1D6F72]">
                {baseline.sleepHours.mean ? `${baseline.sleepHours.mean}h · ${baseline.steps.mean} steps` : 'Learning...'}
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <VitalsTrendChart vitals={vitals} baseline={baseline} title="Weekly & 14-Day Vital Measurements" />

      {/* Log Measurement Form */}
      {canEdit && (
        <section className="bg-white border border-[#E6DDD0] rounded-xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <HeartPulse className="w-4 h-4 text-[#721B2E]" />
              <h2 className="text-base font-semibold text-[#1F1A1C]">Log Vital Measurement</h2>
            </div>
            {!isOnline && (
              <span className="text-xs font-medium text-[#B45309]">Offline — will queue locally</span>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label htmlFor="vital-hr" className="block text-xs font-medium text-[#574B4F] mb-1">Heart Rate (bpm)</label>
                <input id="vital-hr" type="number" min={25} max={240} required value={heartRate} onChange={(e) => setHeartRate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0] bg-[#FAF7F2] font-mono text-sm" />
              </div>
              <div>
                <label htmlFor="vital-spo2" className="block text-xs font-medium text-[#574B4F] mb-1">SpO₂ (%)</label>
                <input id="vital-spo2" type="number" min={50} max={100} required value={spo2} onChange={(e) => setSpo2(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0] bg-[#FAF7F2] font-mono text-sm" />
              </div>
              <div>
                <label htmlFor="vital-temp" className="block text-xs font-medium text-[#574B4F] mb-1">Temperature (°C)</label>
                <input id="vital-temp" type="number" step="0.1" min={32} max={43} required value={temperature} onChange={(e) => setTemperature(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0] bg-[#FAF7F2] font-mono text-sm" />
              </div>
              <div>
                <label htmlFor="vital-context" className="block text-xs font-medium text-[#574B4F] mb-1">Activity Context</label>
                <select id="vital-context" value={activityContext} onChange={(e) => setActivityContext(e.target.value as VitalReading['activityContext'])} className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0] bg-[#FAF7F2] text-sm">
                  <option value="resting">Resting</option>
                  <option value="light_walk">Light Walk</option>
                  <option value="exercise">Exercise</option>
                  <option value="post_meal">Post Meal</option>
                  <option value="sleeping">Sleeping</option>
                </select>
              </div>
              <div>
                <label htmlFor="vital-sys" className="block text-xs font-medium text-[#574B4F] mb-1">Systolic BP</label>
                <input id="vital-sys" type="number" min={60} max={250} value={systolicBp} onChange={(e) => setSystolicBp(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0] bg-[#FAF7F2] font-mono text-sm" />
              </div>
              <div>
                <label htmlFor="vital-dia" className="block text-xs font-medium text-[#574B4F] mb-1">Diastolic BP</label>
                <input id="vital-dia" type="number" min={40} max={160} value={diastolicBp} onChange={(e) => setDiastolicBp(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0] bg-[#FAF7F2] font-mono text-sm" />
              </div>
              <div>
                <label htmlFor="vital-sleep" className="block text-xs font-medium text-[#574B4F] mb-1">Sleep (hrs)</label>
                <input id="vital-sleep" type="number" step="0.1" min={0} max={16} value={sleepHours} onChange={(e) => setSleepHours(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0] bg-[#FAF7F2] font-mono text-sm" />
              </div>
              <div>
                <label htmlFor="vital-water" className="block text-xs font-medium text-[#574B4F] mb-1 flex items-center gap-1">
                  <Droplets className="w-3 h-3 text-[#1D6F72]" /> Water (ml)
                </label>
                <input id="vital-water" type="number" step="50" min={0} max={6000} value={hydrationMl} onChange={(e) => setHydrationMl(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0] bg-[#FAF7F2] font-mono text-sm" />
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-[#574B4F] mb-1.5">Current Symptoms (used by Early Warning Engine)</span>
              <div className="flex flex-wrap gap-2">
                {SYMPTOM_OPTIONS.map((sym) => {
                  const active = selectedSymptoms.includes(sym);
                  return (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => toggleSymptom(sym)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        active
                          ? 'bg-[#721B2E] text-white border-[#721B2E]'
                          : 'bg-[#FAF7F2] text-[#574B4F] border-[#D8CEC0] hover:border-[#721B2E]'
                      }`}
                    >
                      {sym}
                    </button>
                  );
                })}
              </div>
            </div>

            {feedback && (
              <div
                role="status"
                className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
                  feedback.type === 'ok'
                    ? 'bg-[#ECFDF5] border-[#BBF7D0] text-[#166534]'
                    : feedback.type === 'warn'
                      ? 'bg-[#FEF3C7] border-[#FDE68A] text-[#92400E]'
                      : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                }`}
              >
                {feedback.type === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setHeartRate('130');
                  setSpo2('90');
                  setTemperature('38.7');
                  setActivityContext('resting');
                  setSelectedSymptoms(['Dizziness', 'Shortness of breath']);
                }}
                className="text-xs text-[#721B2E] hover:underline font-medium"
              >
                Prefill Critical Alert Test Case
              </button>

              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2.5 rounded-lg bg-[#721B2E] hover:bg-[#5A1423] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                {submitting ? 'Saving & Evaluating...' : 'Save & Evaluate Measurement'}
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { Compass, MapPin, Navigation, PhoneCall, ShieldAlert, ShieldCheck, Building2 } from 'lucide-react';
import type {
  HelpPoint,
  SafePassageJourney,
  SafeSpaceReport,
  SosIncident,
  TrustedContact,
} from '../types/pulseora.ts';

interface ShaktiSafetyViewProps {
  canEdit: boolean;
  trustedContacts: TrustedContact[];
  sosIncidents: SosIncident[];
  helpPoints: HelpPoint[];
  passages: SafePassageJourney[];
  safeSpaceReports: SafeSpaceReport[];
  onTriggerSos: (payload: Record<string, unknown>) => Promise<void>;
  onUpdateSosStatus: (sosId: string, status: 'Cancelled' | 'Acknowledged' | 'Resolved') => Promise<void>;
  onStartPassage: (payload: Record<string, unknown>) => Promise<void>;
  onPassageAction: (passageId: string, action: 'checkin' | 'arrive' | 'miss_checkin' | 'help') => Promise<void>;
  onCreateSafeSpace: (payload: Record<string, unknown>) => Promise<void>;
}

export const ShaktiSafetyView: React.FC<ShaktiSafetyViewProps> = ({
  canEdit,
  trustedContacts,
  sosIncidents,
  helpPoints,
  passages,
  safeSpaceReports,
  onTriggerSos,
  onUpdateSosStatus,
  onStartPassage,
  onPassageAction,
  onCreateSafeSpace,
}) => {
  const [sosCountdown, setSosCountdown] = useState<number | null>(null);
  const [selectedContacts, setSelectedContacts] = useState<string[]>(() => trustedContacts.map((c) => c.id));
  const [selectedHelpPoint, setSelectedHelpPoint] = useState<string>('');
  const [geoStatus, setGeoStatus] = useState<string>('Ready to capture browser GPS when SOS is initiated.');

  // Safe Passage form
  const [destination, setDestination] = useState('Indiranagar Metro Station');
  const [etaMinutes, setEtaMinutes] = useState('30');
  const [checkInInterval, setCheckInInterval] = useState('15');

  // SafeSpace form
  const [ssCategory, setSsCategory] = useState<SafeSpaceReport['category']>('Broken Streetlight');
  const [ssArea, setSsArea] = useState('');
  const [ssDesc, setSsDesc] = useState('');
  const [ssNotice, setSsNotice] = useState<string | null>(null);

  useEffect(() => {
    if (sosCountdown === null) return;
    if (sosCountdown <= 0) {
      setSosCountdown(null);
      const dispatch = (lat?: number, lng?: number, acc?: number, label?: string) => {
        void onTriggerSos({
          trustedContactIds: selectedContacts,
          requestedHelpPointId: selectedHelpPoint || undefined,
          latitude: lat,
          longitude: lng,
          accuracyMeters: acc,
          locationLabel: label,
        });
      };

      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setGeoStatus(`GPS captured (±${Math.round(pos.coords.accuracy)}m)`);
            dispatch(
              pos.coords.latitude,
              pos.coords.longitude,
              Math.round(pos.coords.accuracy),
              `${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)} (±${Math.round(pos.coords.accuracy)}m)`
            );
          },
          () => {
            setGeoStatus('Location permission unavailable — logged without GPS coordinates.');
            dispatch(undefined, undefined, undefined, 'Location permission unavailable (manual SOS)');
          },
          { timeout: 4000 }
        );
      } else {
        dispatch(undefined, undefined, undefined, 'Geolocation unsupported in this browser');
      }
      return;
    }
    const id = setTimeout(() => setSosCountdown((c) => (c !== null ? c - 1 : null)), 1000);
    return () => clearTimeout(id);
  }, [onTriggerSos, selectedContacts, selectedHelpPoint, sosCountdown]);

  const handleStartPassage = async (e: React.FormEvent) => {
    e.preventDefault();
    await onStartPassage({
      destination,
      etaMinutes: Number(etaMinutes),
      checkInIntervalMinutes: Number(checkInInterval),
      trustedContactIds: selectedContacts,
    });
  };

  const handleSafeSpaceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ssArea.trim() || !ssDesc.trim()) return;
    await onCreateSafeSpace({ category: ssCategory, areaName: ssArea, description: ssDesc });
    setSsArea('');
    setSsDesc('');
    setSsNotice('Report submitted under moderation review. Unverified reports are never shown as confirmed crimes.');
  };

  return (
    <div className="space-y-6 min-w-0">
      <div>
        <p className="text-xs font-semibold text-[#721B2E]">PREVENT → PROTECT → RESPOND → IMPROVE</p>
        <h1 className="font-display text-2xl font-semibold text-[#1F1A1C]">SHAKTI Women’s Safety Ecosystem</h1>
        <p className="text-sm text-[#574B4F]">
          Discreet SOS with accidental-tap cancel, Safe Passage check-ins, Verified Help Points (demo), and SafeSpace community reporting.
        </p>
      </div>

      {/* RESPOND: Discreet SOS */}
      <section className="bg-white border border-[#E6DDD0] rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-xs font-semibold text-[#B91C1C]">RESPOND LAYER</span>
            <h2 className="text-lg font-semibold text-[#1F1A1C]">Discreet SOS & Emergency Dispatch</h2>
          </div>

          <a
            href="tel:112"
            className="px-3.5 py-2 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <PhoneCall className="w-3.5 h-3.5" /> Dial 112 (India Emergency)
          </a>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          <div className="lg:col-span-5 flex flex-col gap-3">
            {sosCountdown !== null ? (
              <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-center space-y-2">
                <p className="text-sm font-semibold text-[#991B1B]">
                  Sending Discreet SOS in <span className="font-mono text-lg">{sosCountdown}s</span>...
                </p>
                <button
                  type="button"
                  onClick={() => setSosCountdown(null)}
                  className="px-4 py-2 rounded-lg bg-white border border-[#B91C1C] text-[#991B1B] text-xs font-semibold"
                >
                  Cancel Accidental Activation
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => setSosCountdown(5)}
                className="w-full py-3.5 px-4 rounded-xl bg-[#721B2E] hover:bg-[#5A1423] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                <ShieldAlert className="w-5 h-5" />
                Activate Discreet SOS (5s Safe Cancel)
              </button>
            )}
            <p className="text-[11px] text-[#6B5E62]">
              {geoStatus} Browser apps cannot send silent carrier SMS without an external telecom gateway; alerts update linked dashboards immediately.
            </p>
          </div>

          <div className="lg:col-span-7 space-y-2 text-xs">
            <span className="font-semibold text-[#574B4F] block">Trusted Contacts & Optional Help Point</span>
            <div className="flex flex-wrap gap-2">
              {trustedContacts.map((c) => {
                const active = selectedContacts.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      setSelectedContacts((prev) =>
                        prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                      )
                    }
                    className={`px-3 py-1.5 rounded-lg border font-medium ${
                      active ? 'bg-[#721B2E] text-white border-[#721B2E]' : 'bg-[#FAF7F2] border-[#D8CEC0] text-[#574B4F]'
                    }`}
                  >
                    {c.name}
                  </button>
                );
              })}
            </div>
            <select
              aria-label="Optional nearby Help Point request"
              value={selectedHelpPoint}
              onChange={(e) => setSelectedHelpPoint(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0] bg-[#FAF7F2]"
            >
              <option value="">Optional: Attach nearby Help Point (Demo)</option>
              {helpPoints.map((hp) => (
                <option key={hp.id} value={hp.id}>
                  {hp.name} ({hp.distanceKm} km)
                </option>
              ))}
            </select>
          </div>
        </div>

        {sosIncidents.length > 0 && (
          <div className="pt-3 border-t border-[#EFE7DA] space-y-2">
            <h3 className="text-xs font-semibold text-[#574B4F]">SOS Incident Timeline</h3>
            {sosIncidents.map((inc) => (
              <div key={inc.id} className="p-3 rounded-xl bg-[#FAF7F2] border border-[#E6DDD0] text-xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#1F1A1C]">
                    Status: {inc.status} · {inc.locationLabel}
                  </span>
                  <div className="flex gap-2">
                    {inc.status === 'Active' && (
                      <>
                        <button
                          type="button"
                          onClick={() => void onUpdateSosStatus(inc.id, 'Cancelled')}
                          className="px-2.5 py-1 rounded border border-[#D8CEC0] bg-white text-[#574B4F]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => void onUpdateSosStatus(inc.id, 'Resolved')}
                          className="px-2.5 py-1 rounded bg-[#15803D] text-white font-semibold"
                        >
                          Mark Resolved
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <p className="text-[#6B5E62]">{inc.deliveryNote}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* PROTECT: Safe Passage + PREVENT: Help Point Network */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-6 bg-white border border-[#E6DDD0] rounded-xl p-5 space-y-4">
          <div>
            <span className="text-xs font-semibold text-[#1D6F72]">PROTECT LAYER</span>
            <h2 className="text-base font-semibold text-[#1F1A1C]">Safe Passage Journey Check-Ins</h2>
          </div>

          {canEdit && (
            <form onSubmit={handleStartPassage} className="space-y-3 text-xs">
              <div>
                <label htmlFor="sp-dest" className="block text-[#574B4F] mb-1">Destination</label>
                <input id="sp-dest" type="text" required value={destination} onChange={(e) => setDestination(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0] bg-[#FAF7F2]" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sp-eta" className="block text-[#574B4F] mb-1">Expected Arrival (mins)</label>
                  <input id="sp-eta" type="number" min={5} max={480} value={etaMinutes} onChange={(e) => setEtaMinutes(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0] font-mono" />
                </div>
                <div>
                  <label htmlFor="sp-int" className="block text-[#574B4F] mb-1">Check-in Interval (mins)</label>
                  <input id="sp-int" type="number" min={5} max={120} value={checkInInterval} onChange={(e) => setCheckInInterval(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0] font-mono" />
                </div>
              </div>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#1D6F72] text-white font-semibold inline-flex items-center gap-1.5">
                <Navigation className="w-3.5 h-3.5" /> Start Safe Passage
              </button>
            </form>
          )}

          <div className="space-y-2.5">
            {passages.map((p) => (
              <div key={p.id} className="p-3 rounded-lg bg-[#FAF7F2] border border-[#E6DDD0] text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#1F1A1C]">{p.destination}</span>
                  <span className="font-medium text-[#721B2E]">{p.status}</span>
                </div>
                <p className="text-[#6B5E62]">
                  ETA: <span className="font-mono">{new Date(p.expectedArrivalAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span> · Missed check-ins: <span className="font-mono">{p.missedCheckIns}</span>
                </p>
                {p.status !== 'Arrived' && canEdit && (
                  <div className="flex flex-wrap gap-1.5">
                    <button type="button" onClick={() => void onPassageAction(p.id, 'checkin')} className="px-2.5 py-1 rounded bg-[#15803D] text-white font-semibold">Check In Safe</button>
                    <button type="button" onClick={() => void onPassageAction(p.id, 'arrive')} className="px-2.5 py-1 rounded bg-[#1D6F72] text-white font-semibold">Confirm Arrival</button>
                    <button type="button" onClick={() => void onPassageAction(p.id, 'miss_checkin')} className="px-2.5 py-1 rounded border border-[#D8CEC0] bg-white text-[#92400E]">Simulate Missed Check-In</button>
                    <button type="button" onClick={() => void onPassageAction(p.id, 'help')} className="px-2.5 py-1 rounded bg-[#B91C1C] text-white font-semibold">Need Help</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="xl:col-span-6 bg-white border border-[#E6DDD0] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-semibold text-[#1E5B8C]">PREVENT LAYER</span>
              <h2 className="text-base font-semibold text-[#1F1A1C]">Verified Help Point Network (Demo Data)</h2>
            </div>
            <Building2 className="w-4 h-4 text-[#1E5B8C]" />
          </div>
          <p className="text-xs text-[#6B5E62]">
            Sample Bengaluru locations clearly marked as demo data — never representing real live partnerships without verified onboarding.
          </p>

          <div className="space-y-2.5">
            {helpPoints.map((hp) => (
              <div key={hp.id} className="p-3 rounded-lg bg-[#FAF7F2] border border-[#EFE7DA] text-xs flex items-start justify-between gap-3">
                <div>
                  <div className="font-semibold text-[#1F1A1C]">{hp.name}</div>
                  <div className="text-[#574B4F] mt-0.5">{hp.category} · {hp.address}</div>
                  <div className="text-[#1D6F72] mt-1 font-medium">
                    {hp.verificationStatus} {hp.open24x7 ? '· Open 24×7' : ''}
                  </div>
                </div>
                <span className="font-mono font-semibold text-[#1F1A1C] shrink-0">{hp.distanceKm} km</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* IMPROVE: SafeSpace Reporting */}
      <section className="bg-white border border-[#E6DDD0] rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <MapPin className="w-4 h-4 text-[#721B2E]" />
          <div>
            <span className="text-xs font-semibold text-[#574B4F]">IMPROVE LAYER</span>
            <h2 className="text-base font-semibold text-[#1F1A1C]">SafeSpace Infrastructure & Safety Reporting</h2>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form onSubmit={handleSafeSpaceSubmit} className="lg:col-span-5 space-y-3 text-xs">
            <div>
              <label htmlFor="ss-cat" className="block text-[#574B4F] mb-1">Issue Category</label>
              <select id="ss-cat" value={ssCategory} onChange={(e) => setSsCategory(e.target.value as SafeSpaceReport['category'])} className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0] bg-white">
                <option value="Broken Streetlight">Broken Streetlight</option>
                <option value="Unsafe Route">Unsafe Route</option>
                <option value="Isolated Area">Isolated Area</option>
                <option value="Unsafe Transport Stop">Unsafe Transport Stop</option>
                <option value="Harassment Concern">Harassment Concern</option>
                <option value="Other Safety Issue">Other Safety Issue</option>
              </select>
            </div>
            <div>
              <label htmlFor="ss-area" className="block text-[#574B4F] mb-1">Area / Landmark</label>
              <input id="ss-area" type="text" required value={ssArea} onChange={(e) => setSsArea(e.target.value)} placeholder="e.g., 100ft Rd Junction" className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0] bg-[#FAF7F2]" />
            </div>
            <div>
              <label htmlFor="ss-desc" className="block text-[#574B4F] mb-1">Description (anonymized, moderated)</label>
              <textarea id="ss-desc" rows={2} required value={ssDesc} onChange={(e) => setSsDesc(e.target.value)} placeholder="Describe lighting or infrastructure concern..." className="w-full px-3 py-2 rounded-lg border border-[#D8CEC0] bg-[#FAF7F2]" />
            </div>
            {ssNotice && <p className="text-[#166534] bg-[#ECFDF5] p-2 rounded border border-[#BBF7D0]">{ssNotice}</p>}
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#721B2E] text-white font-semibold inline-flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5" /> Submit SafeSpace Report
            </button>
          </form>

          <div className="lg:col-span-7 space-y-2.5">
            {safeSpaceReports.map((r) => (
              <div key={r.id} className="p-3 rounded-lg bg-[#FAF7F2] border border-[#EFE7DA] text-xs space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#1F1A1C]">{r.category} · {r.areaName}</span>
                  <span className="text-[#1D6F72] font-medium inline-flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" /> {r.moderationStatus}
                  </span>
                </div>
                <p className="text-[#574B4F]">{r.description}</p>
                <p className="text-[11px] text-[#6B5E62]">{r.privacyNote} {r.isDemoData ? '· Demo data' : ''}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};

import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  Brain,
  CalendarHeart,
  Download,
  HeartPulse,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareHeart,
  Pill,
  ShieldAlert,
  ShieldCheck,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { AuthScreen } from './components/AuthScreen.tsx';
import { DashboardOverview } from './components/DashboardOverview.tsx';
import { PhysicalHealthView } from './components/PhysicalHealthView.tsx';
import { EarlyWarningView } from './components/EarlyWarningView.tsx';
import { MentalWellnessView } from './components/MentalWellnessView.tsx';
import { WomenCareView } from './components/WomenCareView.tsx';
import { ShaktiSafetyView } from './components/ShaktiSafetyView.tsx';
import { RoutineSafetyView } from './components/RoutineSafetyView.tsx';
import { CaregiverDoctorView } from './components/CaregiverDoctorView.tsx';
import { NotificationsPrivacyView } from './components/NotificationsPrivacyView.tsx';
import { MedicationView } from './components/MedicationView.tsx';
import { PulseoraCompanion } from './components/PulseoraCompanion.tsx';
import { useOfflineQueue, useOnlineStatus, usePWAInstall } from './hooks/usePWA.ts';
import type {
  AppNotification,
  AuditLogEntry,
  ConsentSettings,
  CycleEstimation,
  HealthAlert,
  HelpPoint,
  MedicationDoseLog,
  MedicationItem,
  MedicationSlotEvaluation,
  MedicationTimeWindowPrediction,
  MenstrualCycleEntry,
  MentalWellnessEntry,
  PersonalBaseline,
  RoutineSafetyConfig,
  RoutineSafetyEvent,
  SafePassageJourney,
  SafeSpaceReport,
  SosIncident,
  TrustedContact,
  UserProfile,
  VitalReading,
  WomenCareSymptomLog,
} from './types/pulseora.ts';

type ModuleTab =
  | 'overview'
  | 'physical'
  | 'medications'
  | 'warnings'
  | 'wellness'
  | 'womencare'
  | 'shakti'
  | 'routine'
  | 'care'
  | 'notifications'
  | 'companion';

interface DashboardPayload {
  patient: UserProfile;
  consent: ConsentSettings;
  vitals: VitalReading[];
  baseline: PersonalBaseline;
  alerts: HealthAlert[];
  wellness: MentalWellnessEntry[];
  cycleEstimation: CycleEstimation | null;
  cycles: MenstrualCycleEntry[];
  womenSymptoms: WomenCareSymptomLog[];
  womenCareVisible: boolean;
  trustedContacts: TrustedContact[];
  sosIncidents: SosIncident[];
  passages: SafePassageJourney[];
  helpPoints: HelpPoint[];
  safeSpaceReports: SafeSpaceReport[];
  routineConfig: RoutineSafetyConfig | null;
  routineEvents: RoutineSafetyEvent[];
  medications: MedicationItem[];
  doseLogs: MedicationDoseLog[];
  medicationEvaluations: MedicationSlotEvaluation[];
  medicationPredictions: MedicationTimeWindowPrediction[];
  notifications: AppNotification[];
}

const NAV_ITEMS: { id: Exclude<ModuleTab, 'companion'>; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'physical', label: 'Physical Health', icon: Activity },
  { id: 'medications', label: 'Tablets & Meds', icon: Pill },
  { id: 'warnings', label: 'Early Warnings', icon: AlertTriangle },
  { id: 'wellness', label: 'Mental Wellness', icon: Brain },
  { id: 'womencare', label: 'WomenCare', icon: CalendarHeart },
  { id: 'shakti', label: 'SHAKTI Safety', icon: ShieldAlert },
  { id: 'routine', label: 'Routine Safety', icon: ShieldCheck },
  { id: 'care', label: 'Care & Doctor', icon: Users },
  { id: 'notifications', label: 'Alerts & Privacy', icon: Bell },
];

const PulseoraWorkspace: React.FC = () => {
  const { user, logout, apiFetch } = useAuth();
  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const [activeTab, setActiveTab] = useState<ModuleTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [tabletDrawerOpen, setTabletDrawerOpen] = useState(false);
  const [showIOSInstall, setShowIOSInstall] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const [linkedPatients, setLinkedPatients] = useState<UserProfile[]>([]);
  const [activePatientId, setActivePatientId] = useState<string>(() =>
    user?.role === 'patient' ? user.id : user?.linkedPatientIds[0] || ''
  );
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    if (!user) return;
    setLoadError(null);
    try {
      const careRes = await apiFetch<{ patients: UserProfile[] }>('/api/care/patients');
      setLinkedPatients(careRes.patients);
      const targetId =
        activePatientId && (user.id === activePatientId || user.linkedPatientIds.includes(activePatientId))
          ? activePatientId
          : user.role === 'patient'
            ? user.id
            : careRes.patients[0]?.id || user.id;

      if (targetId !== activePatientId) {
        setActivePatientId(targetId);
      }

      const [dash, logsRes] = await Promise.all([
        apiFetch<DashboardPayload>(`/api/dashboard/${targetId}`),
        apiFetch<{ logs: AuditLogEntry[] }>('/api/privacy/audit-logs'),
      ]);
      setData(dash);
      setAuditLogs(logsRes.logs);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load PULSEORA workspace.');
    }
  }, [activePatientId, apiFetch, user]);

  const { queue: offlineQueue, enqueue: enqueueOffline, flushQueue } = useOfflineQueue(
    isOnline,
    soundEnabled,
    apiFetch,
    () => void loadWorkspace()
  );

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  if (!user) return <AuthScreen />;

  const canEdit = user.id === activePatientId;
  const unreadCount = data?.notifications.filter((n) => !n.read).length ?? 0;

  const handleLogVital = async (payload: Record<string, unknown>) => {
    if (!isOnline) {
      enqueueOffline({
        endpoint: `/api/vitals/${activePatientId}`,
        method: 'POST',
        body: payload,
        label: 'Vital reading',
      });
      return { queued: true };
    }
    const res = await apiFetch<{ alert?: HealthAlert | null }>(`/api/vitals/${activePatientId}`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await loadWorkspace();
    return { alert: res.alert };
  };

  const handleQuickWater = async () => {
    const latest = data?.vitals[0];
    if (!latest || !canEdit) return;
    await handleLogVital({
      heartRate: latest.heartRate,
      spo2: latest.spo2,
      temperature: latest.temperature,
      systolicBp: latest.systolicBp,
      diastolicBp: latest.diastolicBp,
      sleepHours: latest.sleepHours,
      steps: latest.steps,
      hydrationMl: (latest.hydrationMl ?? 1500) + 250,
      activityContext: latest.activityContext,
      symptoms: latest.symptoms,
      source: 'Manual Entry',
      isSampleData: false,
    });
  };

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-[#FAF7F2] text-[#1F1A1C] flex flex-col">
      {/* Top Bar (Strict 3-Zone Contract) */}
      <header className="h-14 lg:h-16 sticky top-0 z-30 bg-[#FAF7F2]/95 backdrop-blur border-b border-[#E6DDD0] px-4 lg:px-6 flex items-center justify-between gap-4 sm:gap-8 shrink-0">
        {/* Zone 1: Brand Wordmark */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            className="lg:hidden p-2 -ml-2 rounded-lg text-[#574B4F] hover:text-[#1F1A1C]"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <span className="h-8 w-8 rounded-lg bg-[#721B2E] text-[#FAF7F2] flex items-center justify-center">
              <HeartPulse className="w-4 h-4" />
            </span>
            <span className="font-display text-xl font-semibold tracking-tight text-[#721B2E]">PULSEORA</span>
          </button>
        </div>

        {/* Zone 2: Concise Single-Line Top Nav Links */}
        <nav aria-label="Primary sections" className="hidden md:flex items-center gap-6 text-sm font-medium text-[#574B4F]">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`whitespace-nowrap shrink-0 hover:text-[#721B2E] transition-colors ${activeTab === 'overview' ? 'text-[#721B2E] font-semibold' : ''}`}
          >
            Dashboard
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('physical')}
            className={`whitespace-nowrap shrink-0 hover:text-[#721B2E] transition-colors ${activeTab === 'physical' ? 'text-[#721B2E] font-semibold' : ''}`}
          >
            Vitals
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('medications')}
            className={`whitespace-nowrap shrink-0 hover:text-[#721B2E] transition-colors ${activeTab === 'medications' ? 'text-[#721B2E] font-semibold' : ''}`}
          >
            Tablets
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('womencare')}
            className={`whitespace-nowrap shrink-0 hover:text-[#721B2E] transition-colors ${activeTab === 'womencare' ? 'text-[#721B2E] font-semibold' : ''}`}
          >
            WomenCare
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('shakti')}
            className={`whitespace-nowrap shrink-0 hover:text-[#721B2E] transition-colors ${activeTab === 'shakti' ? 'text-[#721B2E] font-semibold' : ''}`}
          >
            SHAKTI
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('routine')}
            className={`whitespace-nowrap shrink-0 hover:text-[#721B2E] transition-colors ${activeTab === 'routine' ? 'text-[#721B2E] font-semibold' : ''}`}
          >
            Routine Safety
          </button>
        </nav>

        {/* Zone 3: Single Primary Contextual Action */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setTabletDrawerOpen(true)}
            className="hidden md:inline-flex lg:hidden px-3 py-1.5 rounded-lg bg-[#721B2E] text-white text-xs font-semibold items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <MessageSquareHeart className="w-3.5 h-3.5" /> Companion
          </button>

          <button
            type="button"
            onClick={logout}
            className="px-3.5 py-2 rounded-lg border border-[#D8CEC0] bg-white hover:border-[#721B2E] text-xs font-semibold text-[#1F1A1C] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5 text-[#721B2E]" />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div className="w-64 bg-[#FAF7F2] border-r border-[#E6DDD0] p-4 space-y-1.5 overflow-y-auto">
            <div className="pb-3 mb-2 border-b border-[#E6DDD0]">
              <p className="text-xs font-semibold text-[#1F1A1C]">{user.name}</p>
              <p className="text-[11px] text-[#6B5E62] capitalize">{user.role}</p>
            </div>
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors ${
                    active ? 'bg-[#721B2E] text-white' : 'text-[#574B4F] hover:bg-[#EFE7DA]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            aria-label="Close navigation menu"
            className="flex-1 bg-black/30"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Tablet Slide-Over Companion Drawer */}
      {tabletDrawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex justify-end">
          <button
            type="button"
            aria-label="Close companion backdrop"
            className="flex-1 bg-black/35"
            onClick={() => setTabletDrawerOpen(false)}
          />
          <div className="w-full max-w-md h-full bg-white border-l border-[#E6DDD0] shadow-xl">
            <PulseoraCompanion variant="drawer" onCloseDrawer={() => setTabletDrawerOpen(false)} />
          </div>
        </div>
      )}

      {/* Main 3-Column Desktop Grid (Sidebar + Main Viewport + Layout-Locked Right Companion) */}
      <div className="flex-1 w-full max-w-[1600px] mx-auto grid grid-cols-1 lg:grid-cols-[224px_minmax(0,1fr)_360px] xl:grid-cols-[236px_minmax(0,1fr)_390px] lg:h-[calc(100vh-4rem)] lg:overflow-hidden">
        {/* Left Navigation Sidebar (Desktop) */}
        <aside className="hidden lg:flex flex-col justify-between border-r border-[#E6DDD0] bg-[#F5EFE6]/70 p-3.5 overflow-y-auto pulseora-scroll min-w-0">
          <div className="space-y-1">
            <div className="px-3 py-2 mb-2 border-b border-[#E6DDD0]">
              <div className="text-xs font-semibold text-[#1F1A1C] truncate">{user.name}</div>
              <div className="text-[11px] text-[#6B5E62] capitalize">{user.role} · {user.city || 'India'}</div>
            </div>

            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    active ? 'bg-[#721B2E] text-white' : 'text-[#574B4F] hover:bg-[#EAE0D0]/60 hover:text-[#1F1A1C]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === 'notifications' && unreadCount > 0 && (
                    <span className={`font-mono text-[11px] ${active ? 'text-white' : 'text-[#721B2E] font-semibold'}`}>
                      {unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="pt-4 border-t border-[#E6DDD0] space-y-2">
            {!isOnline && (
              <div className="p-2.5 rounded-lg bg-[#FEF3C7] border border-[#FDE68A] text-[11px] text-[#92400E] flex items-center gap-1.5">
                <WifiOff className="w-3.5 h-3.5 shrink-0" />
                <span>Offline ({offlineQueue.length} queued)</span>
              </div>
            )}

            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={() => void install()}
                className="w-full py-2 px-3 rounded-lg bg-[#1D6F72] hover:bg-[#16575A] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> Install PULSEORA PWA
              </button>
            )}

            {!isInstalled && isIOS && !isInstallable && (
              <button
                type="button"
                onClick={() => setShowIOSInstall(true)}
                className="w-full py-2 px-3 rounded-lg border border-[#D8CEC0] bg-white text-xs font-medium text-[#1F1A1C]"
              >
                Install on iPhone / iPad
              </button>
            )}
          </div>
        </aside>

        {/* Center Main Content Area */}
        <main
          className={`min-w-0 lg:overflow-y-auto pulseora-scroll ${
            activeTab === 'companion' ? 'p-0 pb-16 lg:px-7 lg:py-6 lg:pb-8' : 'px-4 sm:px-6 lg:px-7 py-6 pb-24 lg:pb-8'
          }`}
        >
          {!isOnline && (
            <div className="mb-4 p-3 rounded-xl bg-[#FEF3C7] border border-[#FDE68A] text-xs text-[#92400E] flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2">
                <WifiOff className="w-4 h-4 shrink-0" />
                Offline Mode — Showing cached workspace. Queued updates: {offlineQueue.length}
              </span>
            </div>
          )}

          {loadError && (
            <div role="alert" className="mb-4 p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
              {loadError}
            </div>
          )}

          {activeTab === 'companion' ? (
            <div className="lg:hidden">
              <PulseoraCompanion variant="mobile-page" />
            </div>
          ) : !data ? (
            <div className="space-y-4">
              <div className="h-32 rounded-2xl bg-[#EFE7DA] animate-pulse" />
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="h-24 rounded-xl bg-[#EFE7DA] animate-pulse" />
                <div className="h-24 rounded-xl bg-[#EFE7DA] animate-pulse" />
                <div className="h-24 rounded-xl bg-[#EFE7DA] animate-pulse" />
                <div className="h-24 rounded-xl bg-[#EFE7DA] animate-pulse" />
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <DashboardOverview
                  user={user}
                  patientName={data.patient.name}
                  vitals={data.vitals}
                  baseline={data.baseline}
                  alerts={data.alerts}
                  wellness={data.wellness}
                  cycleEstimation={data.cycleEstimation}
                  womenCareVisible={data.womenCareVisible}
                  medicationEvaluations={data.medicationEvaluations}
                  medicationPredictions={data.medicationPredictions}
                  onNavigate={(tab) => setActiveTab(tab as ModuleTab)}
                  onQuickWater={canEdit ? () => void handleQuickWater() : undefined}
                />
              )}

              {activeTab === 'physical' && (
                <PhysicalHealthView
                  patientId={activePatientId}
                  vitals={data.vitals}
                  baseline={data.baseline}
                  isOnline={isOnline}
                  canEdit={canEdit}
                  onLogVital={handleLogVital}
                />
              )}

              {activeTab === 'medications' && (
                <MedicationView
                  patientId={activePatientId}
                  patientName={data.patient.name}
                  canEdit={canEdit}
                  soundEnabled={soundEnabled}
                  medications={data.medications}
                  evaluations={data.medicationEvaluations}
                  predictions={data.medicationPredictions}
                  onLogDose={async (payload) => {
                    await apiFetch(`/api/medications/${activePatientId}/log-dose`, {
                      method: 'POST',
                      body: JSON.stringify(payload),
                    });
                    await loadWorkspace();
                  }}
                  onAddMedication={async (payload) => {
                    await apiFetch(`/api/medications/${activePatientId}`, {
                      method: 'POST',
                      body: JSON.stringify(payload),
                    });
                    await loadWorkspace();
                  }}
                  onDeleteMedication={async (medId) => {
                    await apiFetch(`/api/medications/${activePatientId}/${medId}`, {
                      method: 'DELETE',
                    });
                    await loadWorkspace();
                  }}
                  onCheckReminders={async () => {
                    const res = await apiFetch<{
                      missedCount: number;
                      dueSoonCount: number;
                      caregiverNotified: boolean;
                      createdNotifications: { id: string; title: string; message: string }[];
                    }>(`/api/medications/${activePatientId}/check-reminders`, {
                      method: 'POST',
                    });
                    await loadWorkspace();
                    return res;
                  }}
                />
              )}

              {activeTab === 'warnings' && (
                <EarlyWarningView
                  alerts={data.alerts}
                  userRole={user.role}
                  onAcknowledge={async (alertId, status, doctorNotes) => {
                    await apiFetch(`/api/alerts/${alertId}/acknowledge`, {
                      method: 'POST',
                      body: JSON.stringify({ status, doctorNotes }),
                    });
                    await loadWorkspace();
                  }}
                />
              )}

              {activeTab === 'wellness' && (
                <MentalWellnessView
                  entries={data.wellness}
                  onLogWellness={async (payload) => {
                    await apiFetch(`/api/wellness/${activePatientId}`, {
                      method: 'POST',
                      body: JSON.stringify(payload),
                    });
                    await loadWorkspace();
                  }}
                />
              )}

              {activeTab === 'womencare' && (
                <WomenCareView
                  visible={data.womenCareVisible}
                  canEdit={canEdit}
                  cycles={data.cycles}
                  symptoms={data.womenSymptoms}
                  estimation={data.cycleEstimation}
                  onAddCycle={async (payload) => {
                    await apiFetch(`/api/womencare/${activePatientId}/cycle`, {
                      method: 'POST',
                      body: JSON.stringify(payload),
                    });
                    await loadWorkspace();
                  }}
                  onAddSymptom={async (payload) => {
                    await apiFetch(`/api/womencare/${activePatientId}/symptom`, {
                      method: 'POST',
                      body: JSON.stringify(payload),
                    });
                    await loadWorkspace();
                  }}
                />
              )}

              {activeTab === 'shakti' && (
                <ShaktiSafetyView
                  canEdit={canEdit}
                  trustedContacts={data.trustedContacts}
                  sosIncidents={data.sosIncidents}
                  helpPoints={data.helpPoints}
                  passages={data.passages}
                  safeSpaceReports={data.safeSpaceReports}
                  onTriggerSos={async (payload) => {
                    await apiFetch(`/api/shakti/${activePatientId}/sos`, {
                      method: 'POST',
                      body: JSON.stringify(payload),
                    });
                    await loadWorkspace();
                  }}
                  onUpdateSosStatus={async (sosId, status) => {
                    await apiFetch(`/api/shakti/sos/${sosId}/status`, {
                      method: 'POST',
                      body: JSON.stringify({ status }),
                    });
                    await loadWorkspace();
                  }}
                  onStartPassage={async (payload) => {
                    await apiFetch(`/api/shakti/${activePatientId}/passage`, {
                      method: 'POST',
                      body: JSON.stringify(payload),
                    });
                    await loadWorkspace();
                  }}
                  onPassageAction={async (passageId, action) => {
                    await apiFetch(`/api/shakti/passage/${passageId}/action`, {
                      method: 'POST',
                      body: JSON.stringify({ action }),
                    });
                    await loadWorkspace();
                  }}
                  onCreateSafeSpace={async (payload) => {
                    await apiFetch('/api/shakti/safespace', {
                      method: 'POST',
                      body: JSON.stringify(payload),
                    });
                    await loadWorkspace();
                  }}
                />
              )}

              {activeTab === 'routine' && (
                <RoutineSafetyView
                  config={data.routineConfig}
                  events={data.routineEvents}
                  trustedContacts={data.trustedContacts}
                  onUpdateConfig={async (patch) => {
                    await apiFetch(`/api/routine/${activePatientId}/config`, {
                      method: 'PUT',
                      body: JSON.stringify(patch),
                    });
                    await loadWorkspace();
                  }}
                  onEvaluateDemo={async () => {
                    await apiFetch(`/api/routine/${activePatientId}/evaluate`, {
                      method: 'POST',
                      body: JSON.stringify({ simulateDemo: true }),
                    });
                    await loadWorkspace();
                  }}
                  onRespondEvent={async (eventId, response) => {
                    await apiFetch(`/api/routine/events/${eventId}/respond`, {
                      method: 'POST',
                      body: JSON.stringify({ response }),
                    });
                    await loadWorkspace();
                  }}
                  onDeleteData={async () => {
                    await apiFetch(`/api/routine/${activePatientId}/data`, {
                      method: 'DELETE',
                    });
                    await loadWorkspace();
                  }}
                />
              )}

              {activeTab === 'care' && (
                <CaregiverDoctorView
                  viewer={user}
                  linkedPatients={linkedPatients}
                  activePatientId={activePatientId}
                  onSelectPatient={(id) => setActivePatientId(id)}
                  patientName={data.patient.name}
                  consent={data.consent}
                  vitals={data.vitals}
                  baseline={data.baseline}
                  alerts={data.alerts}
                  sosIncidents={data.sosIncidents}
                  womenCareVisible={data.womenCareVisible}
                  medicationEvaluations={data.medicationEvaluations}
                  medicationPredictions={data.medicationPredictions}
                  onAcknowledgeAlert={async (alertId, status, doctorNotes) => {
                    await apiFetch(`/api/alerts/${alertId}/acknowledge`, {
                      method: 'POST',
                      body: JSON.stringify({ status, doctorNotes }),
                    });
                    await loadWorkspace();
                  }}
                  onAcknowledgeSos={async (sosId, status) => {
                    await apiFetch(`/api/shakti/sos/${sosId}/status`, {
                      method: 'POST',
                      body: JSON.stringify({ status }),
                    });
                    await loadWorkspace();
                  }}
                />
              )}

              {activeTab === 'notifications' && (
                <NotificationsPrivacyView
                  notifications={data.notifications}
                  consent={data.consent}
                  auditLogs={auditLogs}
                  offlineQueue={offlineQueue}
                  isOnline={isOnline}
                  soundEnabled={soundEnabled}
                  canEditConsent={canEdit}
                  onToggleSound={() => setSoundEnabled((s) => !s)}
                  onMarkRead={async (id) => {
                    await apiFetch(`/api/notifications/${id}/read`, { method: 'POST' });
                    await loadWorkspace();
                  }}
                  onUpdateConsent={async (patch) => {
                    await apiFetch('/api/privacy/consent', {
                      method: 'PUT',
                      body: JSON.stringify(patch),
                    });
                    await loadWorkspace();
                  }}
                  onRetrySync={flushQueue}
                />
              )}
            </>
          )}
        </main>

        {/* Right-Side PULSEORA Companion Column (Desktop — strictly aligned & bounded inside grid) */}
        <div className="hidden lg:flex flex-col min-w-0 w-full h-full max-h-[calc(100vh-4rem)] border-l border-[#E6DDD0] bg-white overflow-hidden">
          <PulseoraCompanion variant="sidebar" />
        </div>
      </div>

      {/* Mobile Bottom Thumb-Zone Tab Bar (<md) */}
      <nav
        aria-label="Mobile quick tabs"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-[#FAF7F2]/95 backdrop-blur border-t border-[#E6DDD0] grid grid-cols-5 items-center px-1"
      >
        {[
          { id: 'overview' as const, label: 'Home', icon: LayoutDashboard },
          { id: 'physical' as const, label: 'Health', icon: Activity },
          { id: 'shakti' as const, label: 'SHAKTI', icon: ShieldAlert },
          { id: 'companion' as const, label: 'Voice AI', icon: MessageSquareHeart },
          { id: 'womencare' as const, label: 'Cycle', icon: CalendarHeart },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                active ? 'text-[#721B2E] font-semibold' : 'text-[#574B4F]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* iOS PWA Install Guide Modal */}
      {showIOSInstall && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-3 border border-[#E6DDD0]">
            <h2 className="font-display text-lg font-semibold text-[#1F1A1C]">Install PULSEORA on iPhone / iPad</h2>
            <p className="text-xs text-[#574B4F] leading-relaxed">
              1. Tap the <strong>Share</strong> icon in Safari.<br />
              2. Scroll down and select <strong>Add to Home Screen</strong>.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSInstall(false)}
              className="w-full py-2 rounded-lg bg-[#721B2E] text-white text-xs font-semibold"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <PulseoraWorkspace />
    </AuthProvider>
  );
}

import React from 'react';
import { Bell, Check, Lock, RefreshCw, ShieldCheck, Volume2 } from 'lucide-react';
import type { QueuedOfflineItem } from '../hooks/usePWA.ts';
import type { AppNotification, AuditLogEntry, ConsentSettings } from '../types/pulseora.ts';

interface NotificationsPrivacyViewProps {
  notifications: AppNotification[];
  consent: ConsentSettings;
  auditLogs: AuditLogEntry[];
  offlineQueue: QueuedOfflineItem[];
  isOnline: boolean;
  soundEnabled: boolean;
  canEditConsent: boolean;
  onToggleSound: () => void;
  onMarkRead: (id: string) => Promise<void>;
  onUpdateConsent: (patch: Partial<ConsentSettings>) => Promise<void>;
  onRetrySync: () => Promise<void>;
}

export const NotificationsPrivacyView: React.FC<NotificationsPrivacyViewProps> = ({
  notifications,
  consent,
  auditLogs,
  offlineQueue,
  isOnline,
  soundEnabled,
  canEditConsent,
  onToggleSound,
  onMarkRead,
  onUpdateConsent,
  onRetrySync,
}) => {
  return (
    <div className="space-y-6 min-w-0">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[#1F1A1C]">Notifications, Offline Sync & Privacy</h1>
        <p className="text-sm text-[#574B4F]">
          Unified alert feed, PWA offline queue controls, granular consent settings, and security audit trail.
        </p>
      </div>

      {/* Offline Queue & Sound Controls */}
      <section className="bg-white border border-[#E6DDD0] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="text-xs space-y-1">
          <div className="font-semibold text-sm text-[#1F1A1C]">
            Connectivity: {isOnline ? 'Online (Live Server Sync)' : 'Offline Mode — Cached Shell Active'}
          </div>
          <p className="text-[#574B4F]">
            Queued unsent updates: <span className="font-mono font-semibold">{offlineQueue.length}</span> · Note: Browser push notifications, SMS, and background GPS do not work reliably offline.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleSound}
            className="px-3 py-2 rounded-lg border border-[#D8CEC0] bg-[#FAF7F2] text-xs font-medium inline-flex items-center gap-1.5"
          >
            <Volume2 className="w-3.5 h-3.5 text-[#721B2E]" />
            Local Alert Sound: {soundEnabled ? 'On' : 'Off'}
          </button>

          {offlineQueue.length > 0 && (
            <button
              type="button"
              onClick={() => void onRetrySync()}
              disabled={!isOnline}
              className="px-3 py-2 rounded-lg bg-[#1D6F72] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Retry Sync ({offlineQueue.length})
            </button>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Notification Centre */}
        <section className="xl:col-span-6 bg-white border border-[#E6DDD0] rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#721B2E]" />
            <h2 className="text-base font-semibold text-[#1F1A1C]">Notification Centre</h2>
          </div>
          <div className="divide-y divide-[#EFE7DA] text-xs max-h-96 overflow-y-auto pulseora-scroll">
            {notifications.map((n) => (
              <div key={n.id} className={`py-3 flex items-start justify-between gap-3 ${n.read ? 'opacity-70' : ''}`}>
                <div>
                  <div className="font-semibold text-[#1F1A1C]">
                    {n.category} · {n.title}
                  </div>
                  <p className="text-[#574B4F] mt-0.5">{n.message}</p>
                  <p className="text-[11px] text-[#6B5E62] mt-1 font-mono">
                    {new Date(n.createdAt).toLocaleString('en-IN')} · {n.deliveryState}
                  </p>
                </div>
                {!n.read && (
                  <button
                    type="button"
                    onClick={() => void onMarkRead(n.id)}
                    aria-label={`Mark ${n.title} read`}
                    className="shrink-0 px-2.5 py-1 rounded border border-[#D8CEC0] hover:border-[#1D6F72] text-[11px] inline-flex items-center gap-1"
                  >
                    <Check className="w-3 h-3" /> Read
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Consent Management */}
        <section className="xl:col-span-6 bg-white border border-[#E6DDD0] rounded-xl p-5 space-y-3 text-xs">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#1D6F72]" />
            <h2 className="text-base font-semibold text-[#1F1A1C]">Consent & Privacy Controls</h2>
          </div>

          <div className="space-y-2">
            {[
              { key: 'shareVitalsWithCaregiver', label: 'Share Physical Vitals with Linked Caregiver' },
              { key: 'shareAlertsWithCaregiver', label: 'Notify Linked Caregiver on High Risk / Critical Alerts' },
              { key: 'shareMenstrualWithCaregiver', label: 'Share WomenCare Cycle Data with Caregiver (Private by default)' },
              { key: 'shareVitalsWithDoctor', label: 'Share Vitals & Trends with Linked Doctor' },
              { key: 'shareMenstrualWithDoctor', label: 'Share WomenCare Cycle Data with Doctor (Private by default)' },
              { key: 'allowAiHealthContext', label: 'Include Non-Menstrual Vitals Summary in AI Companion Context' },
            ].map((item) => {
              const k = item.key as keyof ConsentSettings;
              return (
                <label
                  key={item.key}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-[#FAF7F2] border border-[#EFE7DA]"
                >
                  <span className="text-[#1F1A1C] font-medium">{item.label}</span>
                  <input
                    type="checkbox"
                    disabled={!canEditConsent}
                    checked={Boolean(consent[k])}
                    onChange={(e) => void onUpdateConsent({ [k]: e.target.checked })}
                    className="accent-[#721B2E]"
                  />
                </label>
              );
            })}
          </div>
        </section>
      </div>

      {/* Audit Log */}
      <section className="bg-white border border-[#E6DDD0] rounded-xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#1E5B8C]" />
          <h2 className="text-sm font-semibold text-[#1F1A1C]">Security & Access Audit Log</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse min-w-[520px]">
            <thead>
              <tr className="border-b border-[#E6DDD0] text-[#6B5E62]">
                <th className="py-2 pr-3 font-medium">Timestamp</th>
                <th className="py-2 px-3 font-medium">Actor</th>
                <th className="py-2 px-3 font-medium">Action</th>
                <th className="py-2 px-3 font-medium">Resource</th>
                <th className="py-2 pl-3 font-medium text-right">Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE7DA]">
              {auditLogs.slice(0, 12).map((log) => (
                <tr key={log.id}>
                  <td className="py-2 pr-3 font-mono text-[#6B5E62]">{new Date(log.timestamp).toLocaleString('en-IN')}</td>
                  <td className="py-2 px-3">{log.actorRole}</td>
                  <td className="py-2 px-3 font-mono">{log.action}</td>
                  <td className="py-2 px-3 truncate max-w-[220px]">{log.resource}</td>
                  <td className={`py-2 pl-3 text-right font-semibold ${log.outcome === 'Allowed' ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
                    {log.outcome}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

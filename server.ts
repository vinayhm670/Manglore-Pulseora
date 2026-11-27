import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createServer as createViteServer } from 'vite';
import {
  createAuthMiddleware,
  hashPassword,
  signSessionToken,
  verifyPassword,
  type AuthenticatedRequest,
} from './server/auth.ts';
import { store } from './server/store.ts';
import {
  generateCompanionReply,
  generateMedicationGuidance,
  synthesizeCompanionSpeech,
  transcribeCompanionAudio,
} from './server/ai.ts';
import {
  computePersonalBaseline,
  estimateCycleWindow,
  evaluateEarlyWarning,
} from './src/lib/healthEngine.ts';
import { evaluateRoutineSafety, filterPatientDataForRole } from './src/lib/safetyEngine.ts';
import {
  evaluateMedicationSchedule,
  predictAdherenceAndOptimalTimes,
} from './src/lib/medicationEngine.ts';
import { LANGUAGE_CAPABILITIES } from './src/lib/language.ts';
import type {
  ConsentSettings,
  LanguagePreference,
  MealTiming,
  MedicationDoseLog,
  MedicationItem,
  MenstrualCycleEntry,
  MentalWellnessEntry,
  RoutineSafetyConfig,
  SafePassageJourney,
  SafeSpaceReport,
  SosIncident,
  SupportedLanguageCode,
  UserRole,
  VitalReading,
  WomenCareSymptomLog,
} from './src/types/pulseora.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  const requireAuth = createAuthMiddleware((id) => store.getUserById(id));

  function checkPatientScope(
    req: AuthenticatedRequest,
    patientId: string,
    scope: 'vitals' | 'alerts' | 'menstrual' | 'safety' | 'wellness' | 'selfOnly'
  ): { ok: boolean; status: number; error?: string } {
    const user = req.authUser;
    if (!user) return { ok: false, status: 401, error: 'Authentication required.' };
    if (user.id === patientId) return { ok: true, status: 200 };

    if (scope === 'selfOnly') {
      store.logAudit(user.id, user.role, 'ACCESS_SELF_ONLY', patientId, 'Denied');
      return { ok: false, status: 403, error: 'Private action reserved for account owner.' };
    }

    if (!user.linkedPatientIds.includes(patientId)) {
      store.logAudit(user.id, user.role, `ACCESS_${scope.toUpperCase()}`, patientId, 'Denied');
      return { ok: false, status: 403, error: 'Forbidden: you are not linked to this patient.' };
    }

    const consent = store.getConsent(patientId);
    if (user.role === 'caregiver') {
      if (scope === 'menstrual' && !consent.shareMenstrualWithCaregiver) {
        return { ok: false, status: 403, error: 'Menstrual data is private by default.' };
      }
      if (scope === 'vitals' && !consent.shareVitalsWithCaregiver) {
        return { ok: false, status: 403, error: 'Caregiver vitals access is disabled by patient consent.' };
      }
      if (scope === 'alerts' && !consent.shareAlertsWithCaregiver) {
        return { ok: false, status: 403, error: 'Caregiver alert access is disabled by patient consent.' };
      }
      if (scope === 'wellness') {
        return { ok: false, status: 403, error: 'Mental wellness journal entries remain private to the user.' };
      }
    }

    if (user.role === 'doctor') {
      if (scope === 'menstrual' && !consent.shareMenstrualWithDoctor) {
        return { ok: false, status: 403, error: 'Menstrual data is private by default.' };
      }
      if (scope === 'vitals' && !consent.shareVitalsWithDoctor) {
        return { ok: false, status: 403, error: 'Doctor vitals access is disabled by patient consent.' };
      }
      if (scope === 'alerts' && !consent.shareAlertsWithDoctor) {
        return { ok: false, status: 403, error: 'Doctor alert access is disabled by patient consent.' };
      }
      if (scope === 'wellness') {
        return { ok: false, status: 403, error: 'Private emotional journal entries remain private to the user.' };
      }
    }

    return { ok: true, status: 200 };
  }

  // --- Health & Capabilities ---
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'PULSEORA',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
      languages: LANGUAGE_CAPABILITIES,
    });
  });

  // --- Authentication ---
  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const stored = store.getStoredUserByEmail(email);
    if (!stored || !verifyPassword(password, stored.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const user = store.getPublicUser(stored);
    const token = signSessionToken(user);
    store.logAudit(user.id, user.role, 'AUTH_LOGIN', user.email, 'Allowed');
    res.json({ token, user });
  });

  app.post('/api/auth/demo-login', (req, res) => {
    const { email } = req.body ?? {};
    const targetEmail = typeof email === 'string' && email.trim() ? email.trim() : 'ananya@pulseora.in';
    const stored = store.getStoredUserByEmail(targetEmail);
    if (!stored) {
      res.status(404).json({ error: 'Demo profile not found.' });
      return;
    }
    const user = store.getPublicUser(stored);
    const token = signSessionToken(user);
    store.logAudit(user.id, user.role, 'AUTH_DEMO_LOGIN', user.email, 'Allowed');
    res.json({ token, user });
  });

  app.post('/api/auth/register', (req, res) => {
    const { name, email, password, role, city } = req.body ?? {};
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      typeof email !== 'string' ||
      !email.includes('@') ||
      typeof password !== 'string' ||
      password.length < 6
    ) {
      res.status(400).json({ error: 'Valid name, email, and password (min 6 chars) are required.' });
      return;
    }
    if (store.getStoredUserByEmail(email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    const validRole: UserRole = role === 'caregiver' || role === 'doctor' ? role : 'patient';
    const userId = `user-${crypto.randomUUID().slice(0, 8)}`;
    const newUser = {
      id: userId,
      email: email.trim().toLowerCase(),
      name: name.trim(),
      role: validRole,
      city: typeof city === 'string' ? city.trim() : 'Bengaluru',
      preferredLanguage: 'auto' as LanguagePreference,
      linkedPatientIds: validRole === 'patient' ? [userId] : [],
      createdAt: new Date().toISOString(),
      passwordHash: hashPassword(password),
    };
    store.data.users.push(newUser);
    store.save();
    store.getConsent(userId);
    const pub = store.getPublicUser(newUser);
    const token = signSessionToken(pub);
    store.logAudit(userId, validRole, 'AUTH_REGISTER', pub.email, 'Allowed');
    res.status(201).json({ token, user: pub });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser });
  });

  // --- Unified Patient Snapshot / Dashboard ---
  app.get('/api/dashboard/:patientId', requireAuth, (req: AuthenticatedRequest, res) => {
    const patientId = String(req.params.patientId);
    const viewer = req.authUser!;
    const patient = store.getUserById(patientId);
    if (!patient) {
      res.status(404).json({ error: 'Patient profile not found.' });
      return;
    }

    const vitalsCheck = checkPatientScope(req, patientId, 'vitals');
    const alertsCheck = checkPatientScope(req, patientId, 'alerts');
    if (!vitalsCheck.ok && !alertsCheck.ok && viewer.id !== patientId) {
      res.status(403).json({ error: vitalsCheck.error || 'Access denied.' });
      return;
    }

    const consent = store.getConsent(patientId);
    const allPatientVitals = store.data.vitals
      .filter((v) => v.userId === patientId)
      .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
    const allCycles = store.data.cycles.filter((c) => c.userId === patientId);
    const allSymptoms = store.data.womenSymptoms.filter((s) => s.userId === patientId);

    const filtered = filterPatientDataForRole(viewer, patientId, consent, {
      patientId,
      vitals: allPatientVitals,
      cycles: allCycles,
      symptoms: allSymptoms,
    });

    const baseline = computePersonalBaseline(filtered.vitals);
    const alerts = (alertsCheck.ok ? store.data.alerts.filter((a) => a.userId === patientId) : []).sort(
      (a, b) => Date.parse(b.triggeredAt) - Date.parse(a.triggeredAt)
    );
    const wellness =
      viewer.id === patientId
        ? store.data.wellness
            .filter((w) => w.userId === patientId)
            .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
        : [];
    const cycleEstimation =
      filtered.cycles.length > 0 || viewer.id === patientId
        ? estimateCycleWindow(filtered.cycles, filtered.symptoms)
        : null;

    const notifications = store.data.notifications
      .filter((n) => n.userId === viewer.id || n.userId === patientId)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    const canSeeMedications =
      viewer.id === patientId ||
      (viewer.role === 'caregiver'
        ? consent.shareAlertsWithCaregiver || consent.shareVitalsWithCaregiver
        : consent.shareAlertsWithDoctor || consent.shareVitalsWithDoctor);

    const medications = canSeeMedications
      ? store.data.medications.filter((m) => m.userId === patientId)
      : [];
    const doseLogs = canSeeMedications
      ? store.data.doseLogs
          .filter((d) => d.userId === patientId)
          .sort((a, b) => Date.parse(b.loggedAt) - Date.parse(a.loggedAt))
      : [];
    const medicationEvaluations = evaluateMedicationSchedule(medications, doseLogs, new Date());
    const medicationPredictions = predictAdherenceAndOptimalTimes(medications, doseLogs);

    res.json({
      patient,
      consent,
      vitals: filtered.vitals,
      baseline,
      alerts,
      wellness,
      cycleEstimation,
      cycles: filtered.cycles,
      womenSymptoms: filtered.symptoms,
      womenCareVisible: viewer.id === patientId || (viewer.role === 'caregiver' ? consent.shareMenstrualWithCaregiver : consent.shareMenstrualWithDoctor),
      trustedContacts: viewer.id === patientId ? store.data.trustedContacts[patientId] ?? [] : [],
      sosIncidents: store.data.sosIncidents.filter((s) => s.userId === patientId),
      passages: store.data.passages.filter((p) => p.userId === patientId),
      helpPoints: store.data.helpPoints,
      safeSpaceReports: store.data.safeSpaceReports,
      routineConfig: viewer.id === patientId ? store.getRoutineConfig(patientId) : null,
      routineEvents: store.data.routineEvents.filter((e) => e.userId === patientId),
      medications,
      doseLogs,
      medicationEvaluations,
      medicationPredictions,
      notifications,
      languageCapabilities: LANGUAGE_CAPABILITIES,
    });
  });

  // --- Physical Health Vitals & Deterministic Early Warning ---
  app.post('/api/vitals/:patientId', requireAuth, (req: AuthenticatedRequest, res) => {
    const patientId = String(req.params.patientId);
    const scope = checkPatientScope(req, patientId, 'selfOnly');
    if (!scope.ok) {
      res.status(scope.status).json({ error: scope.error });
      return;
    }

    const body = req.body ?? {};
    const heartRate = Number(body.heartRate);
    const spo2 = Number(body.spo2);
    const temperature = Number(body.temperature);
    if (
      !Number.isFinite(heartRate) ||
      heartRate < 25 ||
      heartRate > 240 ||
      !Number.isFinite(spo2) ||
      spo2 < 50 ||
      spo2 > 100 ||
      !Number.isFinite(temperature) ||
      temperature < 32 ||
      temperature > 43
    ) {
      res.status(400).json({ error: 'Valid heartRate (25–240), spo2 (50–100), and temperature (32–43°C) are required.' });
      return;
    }

    const reading: VitalReading = {
      id: `vital-${crypto.randomUUID().slice(0, 8)}`,
      userId: patientId,
      timestamp: typeof body.timestamp === 'string' ? body.timestamp : new Date().toISOString(),
      heartRate,
      spo2,
      temperature: Number(temperature.toFixed(1)),
      systolicBp: Number.isFinite(Number(body.systolicBp)) ? Number(body.systolicBp) : undefined,
      diastolicBp: Number.isFinite(Number(body.diastolicBp)) ? Number(body.diastolicBp) : undefined,
      sleepHours: Number.isFinite(Number(body.sleepHours)) ? Number(body.sleepHours) : undefined,
      sleepQuality: body.sleepQuality,
      steps: Number.isFinite(Number(body.steps)) ? Number(body.steps) : undefined,
      hydrationMl: Number.isFinite(Number(body.hydrationMl)) ? Number(body.hydrationMl) : undefined,
      activityContext: body.activityContext || 'resting',
      symptoms: Array.isArray(body.symptoms) ? body.symptoms.map(String) : [],
      source: body.source || 'Manual Entry',
      isSampleData: Boolean(body.isSampleData),
    };

    const existing = store.data.vitals.filter((v) => v.userId === patientId);
    const baseline = computePersonalBaseline(existing, reading.timestamp);
    store.data.vitals.unshift(reading);

    const alertDraft = evaluateEarlyWarning(reading, baseline, existing.slice(0, 8));
    let createdAlert = null;
    if (alertDraft) {
      const consent = store.getConsent(patientId);
      const notifyCaregiver =
        (alertDraft.severity === 'High Risk' || alertDraft.severity === 'Critical') &&
        consent.shareAlertsWithCaregiver;

      createdAlert = {
        ...alertDraft,
        id: `alert-${crypto.randomUUID().slice(0, 8)}`,
        status: notifyCaregiver ? ('Notification attempted' as const) : ('Alert generated' as const),
        caregiverNotificationAttempted: notifyCaregiver,
        caregiverNotificationConfirmed: false,
      };
      store.data.alerts.unshift(createdAlert);
      store.data.notifications.unshift({
        id: `notif-${crypto.randomUUID().slice(0, 8)}`,
        userId: patientId,
        category: 'Health Warning',
        title: `${createdAlert.severity}: ${createdAlert.triggerMetric}`,
        message: createdAlert.whatChanged,
        createdAt: new Date().toISOString(),
        read: false,
        deliveryState: notifyCaregiver ? 'Attempted' : 'Delivered',
      });
    }

    store.save();
    store.logAudit(req.authUser!.id, req.authUser!.role, 'VITAL_LOGGED', reading.id, 'Allowed');

    res.status(201).json({
      reading,
      baseline: computePersonalBaseline(store.data.vitals.filter((v) => v.userId === patientId)),
      alert: createdAlert,
    });
  });

  app.post('/api/alerts/:alertId/acknowledge', requireAuth, (req: AuthenticatedRequest, res) => {
    const alert = store.data.alerts.find((a) => a.id === req.params.alertId);
    if (!alert) {
      res.status(404).json({ error: 'Alert not found.' });
      return;
    }
    const scope = checkPatientScope(req, alert.userId, 'alerts');
    if (!scope.ok) {
      res.status(scope.status).json({ error: scope.error });
      return;
    }

    const nextStatus = req.body?.status === 'Resolved' ? 'Resolved' : req.body?.status === 'Assistance in progress' ? 'Assistance in progress' : 'Acknowledged';
    alert.status = nextStatus;
    alert.acknowledgedBy = `${req.authUser!.name} (${req.authUser!.role})`;
    alert.acknowledgedAt = new Date().toISOString();
    if (req.authUser!.role === 'caregiver') {
      alert.caregiverNotificationConfirmed = true;
    }
    if (req.authUser!.role === 'doctor') {
      alert.doctorReviewedBy = req.authUser!.name;
      if (typeof req.body?.doctorNotes === 'string' && req.body.doctorNotes.trim()) {
        alert.doctorNotes = req.body.doctorNotes.trim();
      }
    }

    store.data.notifications.unshift({
      id: `notif-${crypto.randomUUID().slice(0, 8)}`,
      userId: alert.userId,
      category: 'Caregiver',
      title: `Alert ${nextStatus.toLowerCase()} by ${req.authUser!.name}`,
      message: `${alert.triggerMetric} marked as ${nextStatus}.`,
      createdAt: new Date().toISOString(),
      read: false,
      deliveryState: 'Delivered',
    });

    store.save();
    store.logAudit(req.authUser!.id, req.authUser!.role, `ALERT_${nextStatus.toUpperCase()}`, alert.id, 'Allowed');
    res.json({ alert });
  });

  // --- Mental Wellness ---
  app.post('/api/wellness/:patientId', requireAuth, (req: AuthenticatedRequest, res) => {
    const patientId = String(req.params.patientId);
    const scope = checkPatientScope(req, patientId, 'selfOnly');
    if (!scope.ok) {
      res.status(scope.status).json({ error: scope.error });
      return;
    }
    const body = req.body ?? {};
    const journalNote = typeof body.journalNote === 'string' ? body.journalNote.trim() : '';
    const selfHarmFlag = /\b(kill myself|end my life|suicide|self harm|hurt myself|want to die)\b/i.test(journalNote);

    const entry: MentalWellnessEntry = {
      id: `mw-${crypto.randomUUID().slice(0, 8)}`,
      userId: patientId,
      timestamp: new Date().toISOString(),
      moodScore: Math.min(5, Math.max(1, Number(body.moodScore) || 3)),
      moodLabel: body.moodLabel || 'Calm',
      stressLevel: Math.min(10, Math.max(1, Number(body.stressLevel) || 4)),
      energyLevel: Math.min(10, Math.max(1, Number(body.energyLevel) || 6)),
      sleepQuality: Math.min(5, Math.max(1, Number(body.sleepQuality) || 4)),
      journalNote,
      selfHarmFlag,
    };

    store.data.wellness.unshift(entry);
    store.save();
    store.logAudit(req.authUser!.id, req.authUser!.role, 'WELLNESS_LOGGED', entry.id, 'Allowed');
    res.status(201).json({ entry });
  });

  // --- WomenCare / CycleSense ---
  app.post('/api/womencare/:patientId/cycle', requireAuth, (req: AuthenticatedRequest, res) => {
    const patientId = String(req.params.patientId);
    const scope = checkPatientScope(req, patientId, 'selfOnly');
    if (!scope.ok) {
      res.status(scope.status).json({ error: scope.error });
      return;
    }
    const { startDate, endDate, notes } = req.body ?? {};
    if (typeof startDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      res.status(400).json({ error: 'Valid startDate (YYYY-MM-DD) is required.' });
      return;
    }
    const entry: MenstrualCycleEntry = {
      id: `cyc-${crypto.randomUUID().slice(0, 8)}`,
      userId: patientId,
      startDate,
      endDate: typeof endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(endDate) ? endDate : undefined,
      notes: typeof notes === 'string' ? notes.trim() : undefined,
    };
    store.data.cycles.push(entry);
    store.save();
    const cycles = store.data.cycles.filter((c) => c.userId === patientId);
    const symptoms = store.data.womenSymptoms.filter((s) => s.userId === patientId);
    store.logAudit(req.authUser!.id, req.authUser!.role, 'WOMENCARE_CYCLE_ADDED', entry.id, 'Allowed');
    res.status(201).json({ entry, cycleEstimation: estimateCycleWindow(cycles, symptoms) });
  });

  app.post('/api/womencare/:patientId/symptom', requireAuth, (req: AuthenticatedRequest, res) => {
    const patientId = String(req.params.patientId);
    const scope = checkPatientScope(req, patientId, 'selfOnly');
    if (!scope.ok) {
      res.status(scope.status).json({ error: scope.error });
      return;
    }
    const body = req.body ?? {};
    const log: WomenCareSymptomLog = {
      id: `ws-${crypto.randomUUID().slice(0, 8)}`,
      userId: patientId,
      date: typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : new Date().toISOString().slice(0, 10),
      bleeding: body.bleeding || 'None',
      crampsSeverity: Math.min(10, Math.max(0, Number(body.crampsSeverity) || 0)),
      pelvicPainSuddenSevere: Boolean(body.pelvicPainSuddenSevere),
      feverWithPelvicPain: Boolean(body.feverWithPelvicPain),
      faintingOrDizziness: Boolean(body.faintingOrDizziness),
      moodChange: typeof body.moodChange === 'string' ? body.moodChange.trim() : 'Steady',
      fatigueLevel: Math.min(5, Math.max(1, Number(body.fatigueLevel) || 2)),
      sleepChange: typeof body.sleepChange === 'string' ? body.sleepChange.trim() : 'Normal',
      notes: typeof body.notes === 'string' ? body.notes.trim() : undefined,
    };
    store.data.womenSymptoms.unshift(log);
    store.save();
    const cycles = store.data.cycles.filter((c) => c.userId === patientId);
    const symptoms = store.data.womenSymptoms.filter((s) => s.userId === patientId);
    store.logAudit(req.authUser!.id, req.authUser!.role, 'WOMENCARE_SYMPTOM_LOGGED', log.id, 'Allowed');
    res.status(201).json({ log, cycleEstimation: estimateCycleWindow(cycles, symptoms) });
  });

  // --- SHAKTI Safety Ecosystem ---
  app.post('/api/shakti/:patientId/sos', requireAuth, (req: AuthenticatedRequest, res) => {
    const patientId = String(req.params.patientId);
    const scope = checkPatientScope(req, patientId, 'selfOnly');
    if (!scope.ok) {
      res.status(scope.status).json({ error: scope.error });
      return;
    }
    const body = req.body ?? {};
    const contacts = store.data.trustedContacts[patientId] ?? [];
    const selectedIds: string[] = Array.isArray(body.trustedContactIds) ? body.trustedContactIds : contacts.map((c) => c.id);
    const notifiedNames = contacts.filter((c) => selectedIds.includes(c.id)).map((c) => c.name);
    const now = new Date().toISOString();

    const incident: SosIncident = {
      id: `sos-${crypto.randomUUID().slice(0, 8)}`,
      userId: patientId,
      status: 'Active',
      triggeredAt: now,
      latitude: Number.isFinite(Number(body.latitude)) ? Number(body.latitude) : undefined,
      longitude: Number.isFinite(Number(body.longitude)) ? Number(body.longitude) : undefined,
      accuracyMeters: Number.isFinite(Number(body.accuracyMeters)) ? Number(body.accuracyMeters) : undefined,
      locationLabel: typeof body.locationLabel === 'string' && body.locationLabel.trim() ? body.locationLabel.trim() : 'Browser location unavailable / manual dispatch',
      notifiedContacts: notifiedNames,
      deliveryNote:
        'In-app SOS event logged & shared with linked dashboard contacts. Silent carrier SMS/auto-calling requires native mobile or telecom gateway integration; use the 112 dial action for immediate emergency services.',
      requestedHelpPointId: typeof body.requestedHelpPointId === 'string' ? body.requestedHelpPointId : undefined,
      timeline: [
        { time: now, event: 'Discreet SOS confirmed by user' },
        { time: now, event: `In-app alert queued for ${notifiedNames.length} trusted contact(s)` },
      ],
    };
    store.data.sosIncidents.unshift(incident);
    store.data.notifications.unshift({
      id: `notif-${crypto.randomUUID().slice(0, 8)}`,
      userId: patientId,
      category: 'SOS',
      title: 'SHAKTI SOS Activated',
      message: `Location: ${incident.locationLabel}. Contacts notified in-app: ${notifiedNames.join(', ') || 'None selected'}.`,
      createdAt: now,
      read: false,
      deliveryState: 'Delivered',
    });
    store.save();
    store.logAudit(req.authUser!.id, req.authUser!.role, 'SHAKTI_SOS_ACTIVATED', incident.id, 'Allowed');
    res.status(201).json({ incident });
  });

  app.post('/api/shakti/sos/:sosId/status', requireAuth, (req: AuthenticatedRequest, res) => {
    const incident = store.data.sosIncidents.find((s) => s.id === req.params.sosId);
    if (!incident) {
      res.status(404).json({ error: 'SOS incident not found.' });
      return;
    }
    const scope = checkPatientScope(req, incident.userId, 'safety');
    if (!scope.ok) {
      res.status(scope.status).json({ error: scope.error });
      return;
    }
    const nextStatus = req.body?.status;
    if (!['Cancelled', 'Acknowledged', 'Resolved'].includes(nextStatus)) {
      res.status(400).json({ error: 'Invalid SOS status.' });
      return;
    }
    incident.status = nextStatus;
    incident.timeline.push({
      time: new Date().toISOString(),
      event: `Marked ${nextStatus} by ${req.authUser!.name} (${req.authUser!.role})`,
    });
    store.save();
    store.logAudit(req.authUser!.id, req.authUser!.role, `SHAKTI_SOS_${nextStatus.toUpperCase()}`, incident.id, 'Allowed');
    res.json({ incident });
  });

  app.post('/api/shakti/:patientId/passage', requireAuth, (req: AuthenticatedRequest, res) => {
    const patientId = String(req.params.patientId);
    const scope = checkPatientScope(req, patientId, 'selfOnly');
    if (!scope.ok) {
      res.status(scope.status).json({ error: scope.error });
      return;
    }
    const body = req.body ?? {};
    if (typeof body.destination !== 'string' || !body.destination.trim()) {
      res.status(400).json({ error: 'Destination is required for Safe Passage.' });
      return;
    }
    const etaMinutes = Math.max(5, Math.min(480, Number(body.etaMinutes) || 30));
    const now = Date.now();
    const journey: SafePassageJourney = {
      id: `pass-${crypto.randomUUID().slice(0, 8)}`,
      userId: patientId,
      destination: body.destination.trim(),
      startedAt: new Date(now).toISOString(),
      expectedArrivalAt: new Date(now + etaMinutes * 60 * 1000).toISOString(),
      checkInIntervalMinutes: Math.max(5, Math.min(120, Number(body.checkInIntervalMinutes) || 15)),
      lastCheckInAt: new Date(now).toISOString(),
      missedCheckIns: 0,
      trustedContactIds: Array.isArray(body.trustedContactIds) ? body.trustedContactIds : [],
      status: 'Active',
    };
    store.data.passages.unshift(journey);
    store.save();
    store.logAudit(req.authUser!.id, req.authUser!.role, 'SAFE_PASSAGE_STARTED', journey.id, 'Allowed');
    res.status(201).json({ journey });
  });

  app.post('/api/shakti/passage/:passageId/action', requireAuth, (req: AuthenticatedRequest, res) => {
    const journey = store.data.passages.find((p) => p.id === req.params.passageId);
    if (!journey) {
      res.status(404).json({ error: 'Journey not found.' });
      return;
    }
    const scope = checkPatientScope(req, journey.userId, 'selfOnly');
    if (!scope.ok) {
      res.status(scope.status).json({ error: scope.error });
      return;
    }
    const action = req.body?.action;
    if (action === 'checkin') {
      journey.lastCheckInAt = new Date().toISOString();
      journey.status = 'Active';
      journey.missedCheckIns = 0;
    } else if (action === 'arrive') {
      journey.status = 'Arrived';
    } else if (action === 'miss_checkin') {
      journey.missedCheckIns += 1;
      journey.status = journey.missedCheckIns >= 2 ? 'Escalated' : 'Reminder Sent';
      store.data.notifications.unshift({
        id: `notif-${crypto.randomUUID().slice(0, 8)}`,
        userId: journey.userId,
        category: 'Safe Passage',
        title: journey.missedCheckIns >= 2 ? 'Safe Passage escalated to trusted contact' : 'Safe Passage check-in reminder',
        message: `Destination: ${journey.destination}. A missed check-in prompts a gentle check — not proof of danger.`,
        createdAt: new Date().toISOString(),
        read: false,
        deliveryState: 'Delivered',
      });
    } else if (action === 'help') {
      journey.status = 'Help Requested';
    } else {
      res.status(400).json({ error: 'Unknown Safe Passage action.' });
      return;
    }
    store.save();
    res.json({ journey });
  });

  app.post('/api/shakti/safespace', requireAuth, (req: AuthenticatedRequest, res) => {
    const body = req.body ?? {};
    if (typeof body.areaName !== 'string' || !body.areaName.trim() || typeof body.description !== 'string' || !body.description.trim()) {
      res.status(400).json({ error: 'Area name and description are required.' });
      return;
    }
    const report: SafeSpaceReport = {
      id: `ss-${crypto.randomUUID().slice(0, 8)}`,
      userId: req.authUser!.id,
      category: body.category || 'Other Safety Issue',
      areaName: body.areaName.trim(),
      description: body.description.trim(),
      reportedAt: new Date().toISOString(),
      moderationStatus: 'Under Moderation Review',
      privacyNote: 'Submitted privately; unverified reports undergo moderation before community advisory display.',
    };
    store.data.safeSpaceReports.unshift(report);
    store.save();
    store.logAudit(req.authUser!.id, req.authUser!.role, 'SAFESPACE_REPORT_CREATED', report.id, 'Allowed');
    res.status(201).json({ report });
  });

  // --- Routine-Aware Safety (Signature Innovation) ---
  app.put('/api/routine/:patientId/config', requireAuth, (req: AuthenticatedRequest, res) => {
    const patientId = String(req.params.patientId);
    const scope = checkPatientScope(req, patientId, 'selfOnly');
    if (!scope.ok) {
      res.status(scope.status).json({ error: scope.error });
      return;
    }
    const current = store.getRoutineConfig(patientId);
    const body = req.body ?? {};
    const updated: RoutineSafetyConfig = {
      ...current,
      enabled: typeof body.enabled === 'boolean' ? body.enabled : current.enabled,
      paused: typeof body.paused === 'boolean' ? body.paused : current.paused,
      consentGranted: typeof body.consentGranted === 'boolean' ? body.consentGranted : current.consentGranted,
      allowOptedInLocation: typeof body.allowOptedInLocation === 'boolean' ? body.allowOptedInLocation : current.allowOptedInLocation,
      allowPlannedJourneys: typeof body.allowPlannedJourneys === 'boolean' ? body.allowPlannedJourneys : current.allowPlannedJourneys,
      allowWearableActivity: typeof body.allowWearableActivity === 'boolean' ? body.allowWearableActivity : current.allowWearableActivity,
      checkInWindowMinutes: Number.isFinite(Number(body.checkInWindowMinutes)) ? Number(body.checkInWindowMinutes) : current.checkInWindowMinutes,
      escalationTimeoutMinutes: Number.isFinite(Number(body.escalationTimeoutMinutes)) ? Number(body.escalationTimeoutMinutes) : current.escalationTimeoutMinutes,
      updatedAt: new Date().toISOString(),
    };
    const idx = store.data.routineConfigs.findIndex((c) => c.userId === patientId);
    if (idx >= 0) store.data.routineConfigs[idx] = updated;
    else store.data.routineConfigs.push(updated);
    store.save();
    store.logAudit(req.authUser!.id, req.authUser!.role, 'ROUTINE_CONFIG_UPDATED', patientId, 'Allowed');
    res.json({ config: updated });
  });

  app.post('/api/routine/:patientId/evaluate', requireAuth, (req: AuthenticatedRequest, res) => {
    const patientId = String(req.params.patientId);
    const scope = checkPatientScope(req, patientId, 'selfOnly');
    if (!scope.ok) {
      res.status(scope.status).json({ error: scope.error });
      return;
    }
    const config = store.getRoutineConfig(patientId);
    const simulateDemo = Boolean(req.body?.simulateDemo);
    const activeJourney = store.data.passages.find((p) => p.userId === patientId && p.status !== 'Arrived') ?? null;
    const latestVital = store.data.vitals.find((v) => v.userId === patientId) ?? null;
    const contactNames = (store.data.trustedContacts[patientId] ?? []).map((c) => c.name);

    const syntheticJourney: SafePassageJourney | null = simulateDemo
      ? {
          id: 'demo-journey',
          userId: patientId,
          destination: 'Koramangala Home (Demo Simulation)',
          startedAt: new Date(Date.now() - 55 * 60000).toISOString(),
          expectedArrivalAt: new Date(Date.now() - 18 * 60000).toISOString(),
          checkInIntervalMinutes: 15,
          lastCheckInAt: new Date(Date.now() - 35 * 60000).toISOString(),
          missedCheckIns: 2,
          trustedContactIds: ['tc-1'],
          status: 'Active',
          inactivityMinutes: Math.max(20, config.checkInWindowMinutes + 5),
        }
      : activeJourney;

    const evalResult = evaluateRoutineSafety(
      config,
      syntheticJourney,
      latestVital,
      contactNames,
      new Date().toISOString(),
      simulateDemo
    );

    let createdEvent = null;
    if (evalResult.triggered && evalResult.eventDraft) {
      createdEvent = {
        ...evalResult.eventDraft,
        id: `rse-${crypto.randomUUID().slice(0, 8)}`,
      };
      store.data.routineEvents.unshift(createdEvent);
      store.data.notifications.unshift({
        id: `notif-${crypto.randomUUID().slice(0, 8)}`,
        userId: patientId,
        category: 'Routine Safety',
        title: 'Discreet Routine Safety Check-In',
        message: createdEvent.summary,
        createdAt: new Date().toISOString(),
        read: false,
        deliveryState: 'Delivered',
      });
      store.save();
    }

    res.json({ evaluation: evalResult, event: createdEvent });
  });

  app.post('/api/routine/events/:eventId/respond', requireAuth, (req: AuthenticatedRequest, res) => {
    const ev = store.data.routineEvents.find((e) => e.id === req.params.eventId);
    if (!ev) {
      res.status(404).json({ error: 'Routine Safety Event not found.' });
      return;
    }
    const scope = checkPatientScope(req, ev.userId, 'selfOnly');
    if (!scope.ok) {
      res.status(scope.status).json({ error: scope.error });
      return;
    }
    const response = req.body?.response;
    const statusMap: Record<string, typeof ev.status> = {
      "I'm safe": 'User Safe',
      'I need help': 'Help Requested',
      'Call me': 'Call Requested',
      'Not now': 'Deferred',
      Timeout: 'Escalated',
    };
    if (!statusMap[response]) {
      res.status(400).json({ error: 'Invalid response option.' });
      return;
    }
    ev.status = statusMap[response];
    if (response !== 'Timeout') {
      ev.userResponse = response;
    }
    ev.respondedAt = new Date().toISOString();
    store.save();
    store.logAudit(req.authUser!.id, req.authUser!.role, 'ROUTINE_EVENT_RESPONSE', `${ev.id}:${response}`, 'Allowed');
    res.json({ event: ev });
  });

  app.delete('/api/routine/:patientId/data', requireAuth, (req: AuthenticatedRequest, res) => {
    const patientId = String(req.params.patientId);
    const scope = checkPatientScope(req, patientId, 'selfOnly');
    if (!scope.ok) {
      res.status(scope.status).json({ error: scope.error });
      return;
    }
    store.data.routineEvents = store.data.routineEvents.filter((e) => e.userId !== patientId);
    const cfg = store.getRoutineConfig(patientId);
    cfg.enabled = false;
    cfg.consentGranted = false;
    cfg.allowOptedInLocation = false;
    cfg.updatedAt = new Date().toISOString();
    store.save();
    store.logAudit(req.authUser!.id, req.authUser!.role, 'ROUTINE_DATA_DELETED', patientId, 'Allowed');
    res.json({ ok: true, config: cfg });
  });

  // --- Caregiver & Doctor Authorized Patients ---
  app.get('/api/care/patients', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    if (user.role === 'patient') {
      res.json({ patients: [user] });
      return;
    }
    const linked = user.linkedPatientIds
      .map((id) => store.getUserById(id))
      .filter((u): u is NonNullable<typeof u> => Boolean(u));
    res.json({ patients: linked });
  });

  // --- SeniorCare Tablet Reminders & Adherence Prediction ---
  app.post('/api/medications/:patientId', requireAuth, (req: AuthenticatedRequest, res) => {
    const patientId = String(req.params.patientId);
    const scope = checkPatientScope(req, patientId, 'selfOnly');
    if (!scope.ok) {
      res.status(scope.status).json({ error: scope.error });
      return;
    }
    const body = req.body ?? {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const dosage = typeof body.dosage === 'string' ? body.dosage.trim() : '';
    const appearance = typeof body.appearance === 'string' ? body.appearance.trim() : '';
    const purposePlain = typeof body.purposePlain === 'string' ? body.purposePlain.trim() : '';
    const allowedMealTimings: MealTiming[] = ['Before food', 'After food', 'With water', 'Bedtime'];
    const mealTiming: MealTiming = allowedMealTimings.includes(body.mealTiming) ? body.mealTiming : 'After food';
    const rawSlots: unknown[] = Array.isArray(body.scheduledTimes) ? body.scheduledTimes : [body.scheduledTimes];
    const scheduledTimes = rawSlots
      .map((s) => (typeof s === 'string' ? s.trim() : ''))
      .filter((s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s));

    if (!name || !dosage || scheduledTimes.length === 0) {
      res.status(400).json({
        error: 'Tablet name, dosage, and at least one valid HH:MM scheduled time are required.',
      });
      return;
    }

    const graceMinutes = Math.min(180, Math.max(10, Number(body.graceMinutes) || 30));
    const item: MedicationItem = {
      id: `med-${crypto.randomUUID().slice(0, 8)}`,
      userId: patientId,
      name,
      dosage,
      appearance: appearance || 'Standard tablet (verify strip label)',
      purposePlain: purposePlain || 'Daily scheduled tablet',
      mealTiming,
      scheduledTimes: Array.from(new Set(scheduledTimes)).sort(),
      graceMinutes,
      criticalMedication: Boolean(body.criticalMedication),
      notifyCaregiverOnMiss: Boolean(body.notifyCaregiverOnMiss),
      prescribedBy: typeof body.prescribedBy === 'string' && body.prescribedBy.trim() ? body.prescribedBy.trim() : undefined,
      isSampleData: false,
    };

    store.data.medications.unshift(item);
    store.save();
    store.logAudit(req.authUser!.id, req.authUser!.role, 'MEDICATION_ADDED', item.name, 'Allowed');

    const meds = store.data.medications.filter((m) => m.userId === patientId);
    const logs = store.data.doseLogs.filter((l) => l.userId === patientId);
    res.status(201).json({
      medication: item,
      evaluations: evaluateMedicationSchedule(meds, logs, new Date()),
      predictions: predictAdherenceAndOptimalTimes(meds, logs),
    });
  });

  app.delete('/api/medications/:patientId/:medId', requireAuth, (req: AuthenticatedRequest, res) => {
    const patientId = String(req.params.patientId);
    const medId = String(req.params.medId);
    const scope = checkPatientScope(req, patientId, 'selfOnly');
    if (!scope.ok) {
      res.status(scope.status).json({ error: scope.error });
      return;
    }
    const existing = store.data.medications.find((m) => m.id === medId && m.userId === patientId);
    if (!existing) {
      res.status(404).json({ error: 'Medication not found.' });
      return;
    }
    store.data.medications = store.data.medications.filter((m) => !(m.id === medId && m.userId === patientId));
    store.data.doseLogs = store.data.doseLogs.filter((l) => !(l.medicationId === medId && l.userId === patientId));
    store.save();
    store.logAudit(req.authUser!.id, req.authUser!.role, 'MEDICATION_REMOVED', existing.name, 'Allowed');
    res.json({ ok: true });
  });

  app.post('/api/medications/:patientId/log-dose', requireAuth, (req: AuthenticatedRequest, res) => {
    const patientId = String(req.params.patientId);
    const scope = checkPatientScope(req, patientId, 'selfOnly');
    if (!scope.ok) {
      res.status(scope.status).json({ error: scope.error });
      return;
    }
    const body = req.body ?? {};
    const medicationId = typeof body.medicationId === 'string' ? body.medicationId.trim() : '';
    const scheduledTime = typeof body.scheduledTime === 'string' ? body.scheduledTime.trim() : '';
    const status = body.status === 'Skipped' ? 'Skipped' : body.status === 'Taken' ? 'Taken' : null;
    if (!medicationId || !/^([01]\d|2[0-3]):[0-5]\d$/.test(scheduledTime) || !status) {
      res.status(400).json({ error: 'Valid medicationId, scheduledTime (HH:MM), and status (Taken/Skipped) are required.' });
      return;
    }
    const med = store.data.medications.find((m) => m.id === medicationId && m.userId === patientId);
    if (!med) {
      res.status(404).json({ error: 'Medication not found.' });
      return;
    }

    const now = new Date();
    const todayDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const targetDate = typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : todayDate;

    const [sH, sM] = scheduledTime.split(':').map(Number);
    const scheduledMin = sH * 60 + sM;
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const delayMinutes = status === 'Taken' ? Math.max(0, nowMin - scheduledMin) : undefined;

    const existingIdx = store.data.doseLogs.findIndex(
      (l) => l.userId === patientId && l.medicationId === medicationId && l.date === targetDate && l.scheduledTime === scheduledTime
    );

    const logEntry: MedicationDoseLog = {
      id: existingIdx >= 0 ? store.data.doseLogs[existingIdx].id : `dl-${crypto.randomUUID().slice(0, 8)}`,
      userId: patientId,
      medicationId,
      date: targetDate,
      scheduledTime,
      status,
      loggedAt: now.toISOString(),
      delayMinutes,
      note: typeof body.note === 'string' && body.note.trim() ? body.note.trim() : undefined,
    };

    if (existingIdx >= 0) {
      store.data.doseLogs[existingIdx] = logEntry;
    } else {
      store.data.doseLogs.unshift(logEntry);
    }

    store.data.notifications.unshift({
      id: `notif-${crypto.randomUUID().slice(0, 8)}`,
      userId: patientId,
      category: 'Medication',
      title: status === 'Taken' ? `Tablet taken: ${med.name}` : `Tablet skipped: ${med.name}`,
      message:
        status === 'Taken'
          ? `Confirmed ${med.dosage} (${med.scheduledTimes.includes(scheduledTime) ? scheduledTime : med.scheduledTimes[0]} · ${med.mealTiming}).`
          : `Marked ${scheduledTime} dose as skipped. Monitor and consult your doctor if missed twice.`,
      createdAt: now.toISOString(),
      read: false,
      deliveryState: 'Delivered',
    });

    store.save();
    store.logAudit(req.authUser!.id, req.authUser!.role, `MEDICATION_${status.toUpperCase()}`, `${med.name}@${scheduledTime}`, 'Allowed');

    const meds = store.data.medications.filter((m) => m.userId === patientId);
    const logs = store.data.doseLogs.filter((l) => l.userId === patientId);
    res.json({
      log: logEntry,
      evaluations: evaluateMedicationSchedule(meds, logs, new Date()),
      predictions: predictAdherenceAndOptimalTimes(meds, logs),
    });
  });

  app.post('/api/medications/:patientId/check-reminders', requireAuth, (req: AuthenticatedRequest, res) => {
    const patientId = String(req.params.patientId);
    const scope = checkPatientScope(req, patientId, 'selfOnly');
    if (!scope.ok) {
      res.status(scope.status).json({ error: scope.error });
      return;
    }

    const now = new Date();
    const meds = store.data.medications.filter((m) => m.userId === patientId);
    const logs = store.data.doseLogs.filter((l) => l.userId === patientId);
    const evaluations = evaluateMedicationSchedule(meds, logs, now);
    const predictions = predictAdherenceAndOptimalTimes(meds, logs);
    const consent = store.getConsent(patientId);
    const patient = store.getUserById(patientId);

    const createdNotifications: typeof store.data.notifications = [];
    let caregiverNotified = false;

    const missed = evaluations.filter((e) => e.status === 'Missed');
    const dueSoon = evaluations.filter((e) => e.status === 'Due Soon');
    const highRiskWindows = predictions.filter((p) => p.riskLevel === 'High');

    for (const m of missed.slice(0, 3)) {
      const notif = {
        id: `notif-${crypto.randomUUID().slice(0, 8)}`,
        userId: patientId,
        category: 'Medication' as const,
        title: `Missed tablet alert: ${m.medication.name} (${m.scheduledTime})`,
        message: `${m.medication.appearance} · ${m.medication.mealTiming}. Never double your dose without checking your doctor.`,
        createdAt: now.toISOString(),
        read: false,
        deliveryState: 'Delivered' as const,
      };
      store.data.notifications.unshift(notif);
      createdNotifications.push(notif);

      if (m.medication.notifyCaregiverOnMiss && consent.shareAlertsWithCaregiver) {
        const linkedCaregivers = store.data.users.filter(
          (u) => u.role === 'caregiver' && u.linkedPatientIds.includes(patientId)
        );
        for (const cg of linkedCaregivers) {
          caregiverNotified = true;
          store.data.notifications.unshift({
            id: `notif-${crypto.randomUUID().slice(0, 8)}`,
            userId: cg.id,
            category: 'Medication',
            title: `SeniorCare missed-tablet notice: ${patient?.name || 'Patient'}`,
            message: `${m.medication.name} (${m.scheduledTime}) was not marked taken (+${m.minutesDelta} min past schedule).`,
            createdAt: now.toISOString(),
            read: false,
            deliveryState: 'Delivered',
          });
        }
      }
    }

    for (const d of dueSoon.slice(0, 2)) {
      const notif = {
        id: `notif-${crypto.randomUUID().slice(0, 8)}`,
        userId: patientId,
        category: 'Medication' as const,
        title: `Time for tablet soon: ${d.medication.name} (${d.scheduledTime})`,
        message: `${d.medication.dosage} — ${d.medication.appearance} (${d.medication.mealTiming}).`,
        createdAt: now.toISOString(),
        read: false,
        deliveryState: 'Delivered' as const,
      };
      store.data.notifications.unshift(notif);
      createdNotifications.push(notif);
    }

    for (const hw of highRiskWindows) {
      const notif = {
        id: `notif-${crypto.randomUUID().slice(0, 8)}`,
        userId: patientId,
        category: 'Medication' as const,
        title: `Early timing prediction: ${hw.windowLabel}`,
        message: hw.insight,
        createdAt: now.toISOString(),
        read: false,
        deliveryState: 'Delivered' as const,
      };
      store.data.notifications.unshift(notif);
      createdNotifications.push(notif);
    }

    store.save();
    store.logAudit(
      req.authUser!.id,
      req.authUser!.role,
      'MEDICATION_REMINDER_CHECK',
      `missed=${missed.length}, dueSoon=${dueSoon.length}, highRisk=${highRiskWindows.length}`,
      'Allowed'
    );

    res.json({
      checkedAt: now.toISOString(),
      missedCount: missed.length,
      dueSoonCount: dueSoon.length,
      highRiskWindows,
      createdNotifications,
      caregiverNotified,
    });
  });

  app.post('/api/medications/:patientId/ai-guide', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const patientId = String(req.params.patientId);
      const viewer = req.authUser!;
      const alertsScope = checkPatientScope(req, patientId, 'alerts');
      const vitalsScope = checkPatientScope(req, patientId, 'vitals');
      if (viewer.id !== patientId && !alertsScope.ok && !vitalsScope.ok) {
        res.status(403).json({ error: 'Not authorized to query this patient tablet schedule.' });
        return;
      }

      const { query, preferredLanguage } = req.body ?? {};
      if (typeof query !== 'string' || !query.trim()) {
        res.status(400).json({ error: 'Please ask a question about your tablet or timing.' });
        return;
      }

      const meds = store.data.medications.filter((m) => m.userId === patientId);
      const logs = store.data.doseLogs.filter((l) => l.userId === patientId);
      const evaluations = evaluateMedicationSchedule(meds, logs, new Date());
      const predictions = predictAdherenceAndOptimalTimes(meds, logs);
      const patient = store.getUserById(patientId);

      const result = await generateMedicationGuidance({
        query,
        preferredLanguage: preferredLanguage || 'auto',
        userName: patient?.name || viewer.name,
        medications: meds,
        evaluations,
        predictions,
      });

      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Tablet AI guide error';
      if (msg === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured on the server. Configure it in Settings > Secrets.',
        });
        return;
      }
      res.status(502).json({ error: `Tablet guidance service error: ${msg}` });
    }
  });

  // --- Notifications & Privacy / Consent / Audit ---
  app.post('/api/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
    const notif = store.data.notifications.find((n) => n.id === req.params.id);
    if (notif && (notif.userId === req.authUser!.id || req.authUser!.linkedPatientIds.includes(notif.userId))) {
      notif.read = true;
      store.save();
    }
    res.json({ ok: true });
  });

  app.put('/api/privacy/consent', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.authUser!.id;
    const current = store.getConsent(userId);
    const body = req.body ?? {};
    const updated: ConsentSettings = {
      ...current,
      shareVitalsWithCaregiver: typeof body.shareVitalsWithCaregiver === 'boolean' ? body.shareVitalsWithCaregiver : current.shareVitalsWithCaregiver,
      shareAlertsWithCaregiver: typeof body.shareAlertsWithCaregiver === 'boolean' ? body.shareAlertsWithCaregiver : current.shareAlertsWithCaregiver,
      shareMenstrualWithCaregiver: typeof body.shareMenstrualWithCaregiver === 'boolean' ? body.shareMenstrualWithCaregiver : current.shareMenstrualWithCaregiver,
      shareVitalsWithDoctor: typeof body.shareVitalsWithDoctor === 'boolean' ? body.shareVitalsWithDoctor : current.shareVitalsWithDoctor,
      shareAlertsWithDoctor: typeof body.shareAlertsWithDoctor === 'boolean' ? body.shareAlertsWithDoctor : current.shareAlertsWithDoctor,
      shareMenstrualWithDoctor: typeof body.shareMenstrualWithDoctor === 'boolean' ? body.shareMenstrualWithDoctor : current.shareMenstrualWithDoctor,
      allowAiHealthContext: typeof body.allowAiHealthContext === 'boolean' ? body.allowAiHealthContext : current.allowAiHealthContext,
      routineSafetyConsent: typeof body.routineSafetyConsent === 'boolean' ? body.routineSafetyConsent : current.routineSafetyConsent,
      updatedAt: new Date().toISOString(),
    };
    const idx = store.data.consents.findIndex((c) => c.userId === userId);
    if (idx >= 0) store.data.consents[idx] = updated;
    else store.data.consents.push(updated);
    store.save();
    store.logAudit(userId, req.authUser!.role, 'CONSENT_UPDATED', 'Privacy Preferences', 'Allowed');
    res.json({ consent: updated });
  });

  app.get('/api/privacy/audit-logs', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const logs = store.data.auditLogs.filter(
      (l) => l.actorId === user.id || user.linkedPatientIds.includes(l.actorId)
    );
    res.json({ logs: logs.slice(0, 40) });
  });

  // --- Multilingual AI Companion Routes ---
  app.post('/api/companion/chat', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { message, preferredLanguage, conversationHistory } = req.body ?? {};
      if (typeof message !== 'string' || !message.trim()) {
        res.status(400).json({ error: 'Message text is required.' });
        return;
      }

      const user = req.authUser!;
      const targetPatientId = user.role === 'patient' ? user.id : user.linkedPatientIds[0] || user.id;
      const consent = store.getConsent(targetPatientId);

      let authorizedSummary: string | undefined;
      if (consent.allowAiHealthContext) {
        const latestVital = store.data.vitals.find((v) => v.userId === targetPatientId);
        const latestAlert = store.data.alerts.find((a) => a.userId === targetPatientId && a.status !== 'Resolved');
        const meds = store.data.medications.filter((m) => m.userId === targetPatientId);
        const logs = store.data.doseLogs.filter((l) => l.userId === targetPatientId);
        const medEvals = evaluateMedicationSchedule(meds, logs, new Date());
        const parts: string[] = [`User Name: ${user.name}`];
        if (latestVital) {
          parts.push(
            `Latest reading (${latestVital.source}): HR ${latestVital.heartRate} bpm, SpO2 ${latestVital.spo2}%, Temp ${latestVital.temperature}°C, Sleep ${latestVital.sleepHours ?? 'N/A'} hrs.`
          );
        }
        if (latestAlert) {
          parts.push(`Active alert: ${latestAlert.severity} (${latestAlert.triggerMetric}).`);
        }
        if (meds.length > 0) {
          const medSummary = medEvals
            .map((e) => `${e.medication.name} ${e.scheduledTime} (${e.status}, ${e.medication.appearance}, ${e.medication.mealTiming})`)
            .join('; ');
          parts.push(`Saved tablets: ${medSummary}.`);
        }
        authorizedSummary = parts.join(' ');
      }

      const result = await generateCompanionReply({
        message,
        preferredLanguage: preferredLanguage || 'auto',
        conversationHistory: Array.isArray(conversationHistory) ? conversationHistory : [],
        authorizedHealthSummary: authorizedSummary,
      });

      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI request failed';
      if (msg === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured on the server. Configure it in Settings > Secrets.',
        });
        return;
      }
      res.status(502).json({ error: `AI service error: ${msg}` });
    }
  });

  app.post('/api/companion/transcribe', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { audioBase64, mimeType, preferredLanguage } = req.body ?? {};
      if (typeof audioBase64 !== 'string' || !audioBase64.trim()) {
        res.status(400).json({ error: 'Audio payload is required for transcription.' });
        return;
      }
      const result = await transcribeCompanionAudio({
        audioBase64,
        mimeType: typeof mimeType === 'string' ? mimeType : 'audio/webm',
        preferredLanguage: preferredLanguage || 'auto',
      });
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Transcription failed';
      if (msg === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured for server transcription. You can use browser speech recognition or text input.',
        });
        return;
      }
      res.status(502).json({ error: `Transcription error: ${msg}` });
    }
  });

  app.post('/api/companion/tts', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { text, language, voiceName, speakingStyle } = req.body ?? {};
      if (typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Text is required for speech synthesis.' });
        return;
      }
      const lang: SupportedLanguageCode =
        language === 'kn' || language === 'hi' || language === 'tcy' ? language : 'en';
      const result = await synthesizeCompanionSpeech({
        text,
        language: lang,
        voiceName,
        speakingStyle,
      });
      if (!result.supported) {
        const statusCode = result.code === 'TTS_UNAVAILABLE' ? 422 : 200;
        res.status(statusCode).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'TTS synthesis failed';
      if (msg === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured for server TTS.',
        });
        return;
      }
      res.status(502).json({ error: `TTS service error: ${msg}` });
    }
  });

  // --- Vite / Static Production Serving ---
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PULSEORA server listening on http://localhost:${PORT}`);
  });
}

startServer();

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { hashPassword } from './auth.ts';
import type {
  AppNotification,
  AuditLogEntry,
  ConsentSettings,
  HealthAlert,
  HelpPoint,
  MedicationDoseLog,
  MedicationItem,
  MenstrualCycleEntry,
  MentalWellnessEntry,
  RoutineSafetyConfig,
  RoutineSafetyEvent,
  SafePassageJourney,
  SafeSpaceReport,
  SosIncident,
  TrustedContact,
  UserProfile,
  VitalReading,
  WomenCareSymptomLog,
} from '../src/types/pulseora.ts';

export interface StoredUser extends UserProfile {
  passwordHash: string;
}

export interface PulseoraDatabase {
  users: StoredUser[];
  consents: ConsentSettings[];
  vitals: VitalReading[];
  alerts: HealthAlert[];
  wellness: MentalWellnessEntry[];
  cycles: MenstrualCycleEntry[];
  womenSymptoms: WomenCareSymptomLog[];
  trustedContacts: Record<string, TrustedContact[]>;
  sosIncidents: SosIncident[];
  helpPoints: HelpPoint[];
  passages: SafePassageJourney[];
  safeSpaceReports: SafeSpaceReport[];
  routineConfigs: RoutineSafetyConfig[];
  routineEvents: RoutineSafetyEvent[];
  medications: MedicationItem[];
  doseLogs: MedicationDoseLog[];
  notifications: AppNotification[];
  auditLogs: AuditLogEntry[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'pulseora-db.json');

function createSeedMedications(now = Date.now()): {
  medications: MedicationItem[];
  doseLogs: MedicationDoseLog[];
} {
  const dateDaysAgo = (days: number) => new Date(now - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const isoDaysAgo = (days: number, hour = 9, minute = 15) => {
    const d = new Date(now - days * 24 * 60 * 60 * 1000);
    d.setHours(hour, minute, 0, 0);
    return d.toISOString();
  };

  const medications: MedicationItem[] = [
    {
      id: 'med-thyroid-am',
      userId: 'user-ananya',
      name: 'Thyronorm 50 mcg',
      dosage: '1 tablet (50 mcg)',
      appearance: 'Tiny pale peach round tablet',
      purposePlain: 'Morning thyroid balance tablet (empty stomach)',
      mealTiming: 'Before food',
      scheduledTimes: ['07:00'],
      graceMinutes: 45,
      criticalMedication: true,
      notifyCaregiverOnMiss: true,
      prescribedBy: 'Dr. Kavitha Nair',
      isSampleData: true,
    },
    {
      id: 'med-bp-am',
      userId: 'user-ananya',
      name: 'Amlodipine 5 mg',
      dosage: '1 tablet (5 mg)',
      appearance: 'Small white octagonal tablet',
      purposePlain: 'Daily blood pressure support tablet',
      mealTiming: 'After food',
      scheduledTimes: ['08:30'],
      graceMinutes: 45,
      criticalMedication: true,
      notifyCaregiverOnMiss: true,
      prescribedBy: 'Dr. Kavitha Nair',
      isSampleData: true,
    },
    {
      id: 'med-sugar-eve',
      userId: 'user-ananya',
      name: 'Metformin SR 500 mg',
      dosage: '1 tablet (500 mg)',
      appearance: 'Medium white oval tablet',
      purposePlain: 'Evening blood sugar control after dinner/tea',
      mealTiming: 'After food',
      scheduledTimes: ['19:30'],
      graceMinutes: 30,
      criticalMedication: true,
      notifyCaregiverOnMiss: true,
      prescribedBy: 'Dr. Kavitha Nair',
      isSampleData: true,
    },
    {
      id: 'med-calcium-night',
      userId: 'user-ananya',
      name: 'Shelcal 500 + Vit D3',
      dosage: '1 tablet (500 mg)',
      appearance: 'Large cream-white capsule-shaped tablet',
      purposePlain: 'Bone strength & vitamin D night supplement',
      mealTiming: 'Bedtime',
      scheduledTimes: ['21:30'],
      graceMinutes: 45,
      criticalMedication: false,
      notifyCaregiverOnMiss: false,
      prescribedBy: 'Dr. Kavitha Nair',
      isSampleData: true,
    },
  ];

  // 5-day adherence history: consistent in morning, frequent delays/misses in evening
  const doseLogs: MedicationDoseLog[] = [
    { id: 'dl-1', userId: 'user-ananya', medicationId: 'med-thyroid-am', date: dateDaysAgo(4), scheduledTime: '07:00', status: 'Taken', loggedAt: isoDaysAgo(4, 7, 5), delayMinutes: 5 },
    { id: 'dl-2', userId: 'user-ananya', medicationId: 'med-thyroid-am', date: dateDaysAgo(3), scheduledTime: '07:00', status: 'Taken', loggedAt: isoDaysAgo(3, 7, 10), delayMinutes: 10 },
    { id: 'dl-3', userId: 'user-ananya', medicationId: 'med-thyroid-am', date: dateDaysAgo(2), scheduledTime: '07:00', status: 'Taken', loggedAt: isoDaysAgo(2, 7, 4), delayMinutes: 4 },
    { id: 'dl-4', userId: 'user-ananya', medicationId: 'med-thyroid-am', date: dateDaysAgo(1), scheduledTime: '07:00', status: 'Taken', loggedAt: isoDaysAgo(1, 7, 8), delayMinutes: 8 },
    { id: 'dl-5', userId: 'user-ananya', medicationId: 'med-bp-am', date: dateDaysAgo(3), scheduledTime: '08:30', status: 'Taken', loggedAt: isoDaysAgo(3, 8, 35), delayMinutes: 5 },
    { id: 'dl-6', userId: 'user-ananya', medicationId: 'med-bp-am', date: dateDaysAgo(2), scheduledTime: '08:30', status: 'Taken', loggedAt: isoDaysAgo(2, 8, 40), delayMinutes: 10 },
    { id: 'dl-7', userId: 'user-ananya', medicationId: 'med-bp-am', date: dateDaysAgo(1), scheduledTime: '08:30', status: 'Taken', loggedAt: isoDaysAgo(1, 8, 36), delayMinutes: 6 },
    { id: 'dl-8', userId: 'user-ananya', medicationId: 'med-sugar-eve', date: dateDaysAgo(4), scheduledTime: '19:30', status: 'Missed', loggedAt: isoDaysAgo(4, 21, 0) },
    { id: 'dl-9', userId: 'user-ananya', medicationId: 'med-sugar-eve', date: dateDaysAgo(3), scheduledTime: '19:30', status: 'Taken', loggedAt: isoDaysAgo(3, 20, 12), delayMinutes: 42 },
    { id: 'dl-10', userId: 'user-ananya', medicationId: 'med-sugar-eve', date: dateDaysAgo(2), scheduledTime: '19:30', status: 'Missed', loggedAt: isoDaysAgo(2, 21, 15) },
    { id: 'dl-11', userId: 'user-ananya', medicationId: 'med-sugar-eve', date: dateDaysAgo(1), scheduledTime: '19:30', status: 'Taken', loggedAt: isoDaysAgo(1, 20, 5), delayMinutes: 35 },
    { id: 'dl-12', userId: 'user-ananya', medicationId: 'med-calcium-night', date: dateDaysAgo(2), scheduledTime: '21:30', status: 'Taken', loggedAt: isoDaysAgo(2, 21, 58), delayMinutes: 28 },
    { id: 'dl-13', userId: 'user-ananya', medicationId: 'med-calcium-night', date: dateDaysAgo(1), scheduledTime: '21:30', status: 'Taken', loggedAt: isoDaysAgo(1, 21, 55), delayMinutes: 25 },
  ];

  return { medications, doseLogs };
}

function createSeedDatabase(): PulseoraDatabase {
  const now = Date.now();
  const isoDaysAgo = (days: number, hour = 9) => {
    const d = new Date(now - days * 24 * 60 * 60 * 1000);
    d.setHours(hour, 15, 0, 0);
    return d.toISOString();
  };
  const dateDaysAgo = (days: number) => new Date(now - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const demoPasswordHash = hashPassword('pulseora-demo');

  const users: StoredUser[] = [
    {
      id: 'user-ananya',
      email: 'ananya@pulseora.in',
      name: 'Ananya Rao',
      role: 'patient',
      age: 27,
      city: 'Bengaluru',
      preferredLanguage: 'auto',
      linkedPatientIds: ['user-ananya'],
      createdAt: isoDaysAgo(45),
      passwordHash: demoPasswordHash,
    },
    {
      id: 'user-meera',
      email: 'meera@pulseora.in',
      name: 'Meera Rao',
      role: 'caregiver',
      age: 54,
      city: 'Bengaluru',
      preferredLanguage: 'kn',
      linkedPatientIds: ['user-ananya'],
      createdAt: isoDaysAgo(45),
      passwordHash: demoPasswordHash,
    },
    {
      id: 'user-kavitha',
      email: 'kavitha@pulseora.in',
      name: 'Dr. Kavitha Nair',
      role: 'doctor',
      city: 'Bengaluru',
      preferredLanguage: 'en',
      linkedPatientIds: ['user-ananya'],
      createdAt: isoDaysAgo(60),
      passwordHash: demoPasswordHash,
    },
    {
      id: 'user-rohan',
      email: 'rohan@pulseora.in',
      name: 'Rohan Verma',
      role: 'patient',
      age: 31,
      city: 'Pune',
      preferredLanguage: 'hi',
      linkedPatientIds: ['user-rohan'],
      createdAt: isoDaysAgo(20),
      passwordHash: demoPasswordHash,
    },
  ];

  const consents: ConsentSettings[] = [
    {
      userId: 'user-ananya',
      shareVitalsWithCaregiver: true,
      shareAlertsWithCaregiver: true,
      shareMenstrualWithCaregiver: false, // Private by default!
      shareVitalsWithDoctor: true,
      shareAlertsWithDoctor: true,
      shareMenstrualWithDoctor: false, // Private by default!
      allowAiHealthContext: true,
      routineSafetyConsent: true,
      updatedAt: isoDaysAgo(2),
    },
    {
      userId: 'user-rohan',
      shareVitalsWithCaregiver: false,
      shareAlertsWithCaregiver: false,
      shareMenstrualWithCaregiver: false,
      shareVitalsWithDoctor: false,
      shareAlertsWithDoctor: false,
      shareMenstrualWithDoctor: false,
      allowAiHealthContext: true,
      routineSafetyConsent: false,
      updatedAt: isoDaysAgo(5),
    },
  ];

  // 14-day rolling sample vitals for Ananya Rao (clearly marked isSampleData: true)
  const vitals: VitalReading[] = Array.from({ length: 14 }, (_, idx) => {
    const dayOffset = 13 - idx;
    const isRecentMildDip = dayOffset === 0;
    return {
      id: `vital-seed-${idx + 1}`,
      userId: 'user-ananya',
      timestamp: isoDaysAgo(dayOffset, 8),
      heartRate: isRecentMildDip ? 78 : 70 + (idx % 5),
      spo2: isRecentMildDip ? 97 : 98 + (idx % 2 === 0 ? 1 : 0),
      temperature: Number((36.6 + (idx % 3) * 0.1).toFixed(1)),
      systolicBp: 114 + (idx % 6),
      diastolicBp: 74 + (idx % 4),
      sleepHours: Number((6.9 + (idx % 4) * 0.35).toFixed(1)),
      sleepQuality: idx % 4 === 0 ? 'Fair' : 'Good',
      steps: 5800 + (idx % 5) * 720,
      hydrationMl: 1650 + (idx % 4) * 200,
      activityContext: 'resting',
      symptoms: isRecentMildDip ? ['mild evening fatigue'] : [],
      source: 'Sample / Simulated Demo',
      isSampleData: true,
    };
  });

  vitals.push({
    id: 'vital-rohan-1',
    userId: 'user-rohan',
    timestamp: isoDaysAgo(0, 9),
    heartRate: 74,
    spo2: 98,
    temperature: 36.8,
    systolicBp: 120,
    diastolicBp: 78,
    sleepHours: 7.2,
    sleepQuality: 'Good',
    steps: 7100,
    hydrationMl: 2000,
    activityContext: 'resting',
    symptoms: [],
    source: 'Sample / Simulated Demo',
    isSampleData: true,
  });

  const alerts: HealthAlert[] = [
    {
      id: 'alert-seed-1',
      userId: 'user-ananya',
      severity: 'Monitor',
      status: 'Acknowledged',
      triggerMetric: 'Sleep Duration & Resting HR',
      whatChanged: 'Sleep duration averaged 6.1 hrs over 2 nights alongside +7 bpm resting HR shift.',
      whyFlagged: 'Mild deviation from your 14-day personal baseline (72 bpm, 7.4 hrs sleep).',
      recommendedNextStep: 'Prioritize hydration (500 ml water), an earlier bedtime, and a light breathing session.',
      baselineValue: '72 bpm · 7.4 hrs',
      observedValue: '79 bpm · 6.1 hrs',
      triggeredAt: isoDaysAgo(1, 21),
      caregiverNotificationAttempted: true,
      caregiverNotificationConfirmed: true,
      acknowledgedBy: 'Meera Rao (Caregiver)',
      acknowledgedAt: isoDaysAgo(1, 21),
      disclaimer: 'Early-warning decision support only — not a medical diagnosis.',
      isSampleData: true,
    },
  ];

  const wellness: MentalWellnessEntry[] = [
    {
      id: 'mw-1',
      userId: 'user-ananya',
      timestamp: isoDaysAgo(4, 20),
      moodScore: 4,
      moodLabel: 'Content',
      stressLevel: 3,
      energyLevel: 7,
      sleepQuality: 4,
      journalNote: 'Morning walk in Cubbon Park helped clear my head before work.',
      selfHarmFlag: false,
      isSampleData: true,
    },
    {
      id: 'mw-2',
      userId: 'user-ananya',
      timestamp: isoDaysAgo(2, 21),
      moodScore: 3,
      moodLabel: 'Stressed',
      stressLevel: 6,
      energyLevel: 5,
      sleepQuality: 3,
      journalNote: 'Tight project deadlines; practiced 4-7-8 breathing before bed.',
      selfHarmFlag: false,
      isSampleData: true,
    },
    {
      id: 'mw-3',
      userId: 'user-ananya',
      timestamp: isoDaysAgo(0, 8),
      moodScore: 4,
      moodLabel: 'Calm',
      stressLevel: 4,
      energyLevel: 7,
      sleepQuality: 4,
      journalNote: 'Slept better and drank warm water on waking.',
      selfHarmFlag: false,
      isSampleData: true,
    },
  ];

  const cycles: MenstrualCycleEntry[] = [
    { id: 'cyc-1', userId: 'user-ananya', startDate: dateDaysAgo(82), endDate: dateDaysAgo(78), cycleLengthDays: 29, isSampleData: true },
    { id: 'cyc-2', userId: 'user-ananya', startDate: dateDaysAgo(53), endDate: dateDaysAgo(49), cycleLengthDays: 28, isSampleData: true },
    { id: 'cyc-3', userId: 'user-ananya', startDate: dateDaysAgo(25), endDate: dateDaysAgo(21), cycleLengthDays: 28, isSampleData: true },
  ];

  const womenSymptoms: WomenCareSymptomLog[] = [
    {
      id: 'ws-1',
      userId: 'user-ananya',
      date: dateDaysAgo(24),
      bleeding: 'Moderate',
      crampsSeverity: 4,
      pelvicPainSuddenSevere: false,
      feverWithPelvicPain: false,
      faintingOrDizziness: false,
      moodChange: 'Mild fatigue',
      fatigueLevel: 3,
      sleepChange: 'Needed extra rest',
      notes: 'Warm compress helped ease mild cramping.',
    },
    {
      id: 'ws-2',
      userId: 'user-ananya',
      date: dateDaysAgo(1),
      bleeding: 'None',
      crampsSeverity: 1,
      pelvicPainSuddenSevere: false,
      feverWithPelvicPain: false,
      faintingOrDizziness: false,
      moodChange: 'Steady',
      fatigueLevel: 2,
      sleepChange: 'Normal',
    },
  ];

  const trustedContacts: Record<string, TrustedContact[]> = {
    'user-ananya': [
      { id: 'tc-1', name: 'Meera Rao (Mother)', relationship: 'Mother · Caregiver', phone: '+91-98000-11223 (Test)', priority: 1, verifiedTestContact: true },
      { id: 'tc-2', name: 'Kavya Hegde (Sister)', relationship: 'Sister', phone: '+91-98000-44556 (Test)', priority: 2, verifiedTestContact: true },
    ],
  };

  const helpPoints: HelpPoint[] = [
    {
      id: 'hp-1',
      name: 'MedPlus 24x7 Pharmacy — Indiranagar 100ft Rd',
      category: 'Pharmacy',
      address: '100 Feet Rd, HAL 2nd Stage, Bengaluru',
      distanceKm: 0.4,
      verificationStatus: 'Verified Partner (Demo)',
      open24x7: true,
      isDemoData: true,
    },
    {
      id: 'hp-2',
      name: 'Manipal Urgent Care & Women Help Desk',
      category: 'Hospital',
      address: 'Old Airport Rd, Bengaluru',
      distanceKm: 1.6,
      verificationStatus: 'Verified Partner (Demo)',
      open24x7: true,
      isDemoData: true,
    },
    {
      id: 'hp-3',
      name: 'Namma Metro Security Help Point — Indiranagar',
      category: 'Transport Desk',
      address: 'CMH Road Metro Concourse, Bengaluru',
      distanceKm: 0.7,
      verificationStatus: 'Verified Partner (Demo)',
      open24x7: false,
      isDemoData: true,
    },
    {
      id: 'hp-4',
      name: 'Shakti Community Support Desk — Koramangala',
      category: 'Support Centre',
      address: '80 Feet Rd, Koramangala 4th Block, Bengaluru',
      distanceKm: 2.9,
      verificationStatus: 'Community Listed (Demo)',
      open24x7: false,
      isDemoData: true,
    },
  ];

  const safeSpaceReports: SafeSpaceReport[] = [
    {
      id: 'ss-1',
      userId: 'user-ananya',
      category: 'Broken Streetlight',
      areaName: '12th Main Service Lane, Indiranagar',
      description: 'Three consecutive streetlights non-functional near pedestrian crossing after 7:30 PM.',
      reportedAt: isoDaysAgo(2, 20),
      moderationStatus: 'Community Advisory Verified',
      privacyNote: 'Reporter identity anonymized; infrastructure issue only.',
      isDemoData: true,
    },
    {
      id: 'ss-2',
      userId: 'user-ananya',
      category: 'Unsafe Transport Stop',
      areaName: 'Domlur Flyover Bus Bay',
      description: 'Poor visibility and low evening footfall; recommended waiting near main lighted kiosk.',
      reportedAt: isoDaysAgo(5, 21),
      moderationStatus: 'Under Moderation Review',
      privacyNote: 'Unverified report held under moderation notice; not displayed as confirmed incident.',
      isDemoData: true,
    },
  ];

  const routineConfigs: RoutineSafetyConfig[] = [
    {
      userId: 'user-ananya',
      enabled: true,
      paused: false,
      consentGranted: true,
      allowOptedInLocation: true,
      allowPlannedJourneys: true,
      allowWearableActivity: true,
      checkInWindowMinutes: 15,
      escalationTimeoutMinutes: 10,
      demoMode: true,
      updatedAt: isoDaysAgo(1),
    },
  ];

  const notifications: AppNotification[] = [
    {
      id: 'notif-1',
      userId: 'user-ananya',
      category: 'Wellness',
      title: 'Afternoon hydration check',
      message: 'You have logged 1,650 ml today. Aim for another 400 ml before evening.',
      createdAt: isoDaysAgo(0, 11),
      read: false,
      deliveryState: 'Delivered',
    },
    {
      id: 'notif-2',
      userId: 'user-ananya',
      category: 'Caregiver',
      title: 'Meera Rao acknowledged sleep monitor note',
      message: 'Your linked caregiver reviewed yesterday’s mild resting heart rate note.',
      createdAt: isoDaysAgo(1, 21),
      read: false,
      deliveryState: 'Delivered',
    },
    {
      id: 'notif-3',
      userId: 'user-ananya',
      category: 'Cycle',
      title: 'CycleSense estimated window approaching',
      message: 'Based on your logged history, your estimated next period window starts in ~3 days (±2 days).',
      createdAt: isoDaysAgo(0, 7),
      read: true,
      deliveryState: 'Delivered',
    },
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      id: 'aud-1',
      actorId: 'user-ananya',
      actorRole: 'patient',
      action: 'CONSENT_UPDATED',
      resource: 'WomenCare menstrual sharing kept private (caregiver=false, doctor=false)',
      timestamp: isoDaysAgo(2, 10),
      outcome: 'Allowed',
    },
    {
      id: 'aud-2',
      actorId: 'user-meera',
      actorRole: 'caregiver',
      action: 'ALERT_ACKNOWLEDGED',
      resource: 'alert-seed-1',
      timestamp: isoDaysAgo(1, 21),
      outcome: 'Allowed',
    },
  ];

  const medSeed = createSeedMedications(now);

  return {
    users,
    consents,
    vitals,
    alerts,
    wellness,
    cycles,
    womenSymptoms,
    trustedContacts,
    sosIncidents: [],
    helpPoints,
    passages: [],
    safeSpaceReports,
    routineConfigs,
    routineEvents: [],
    medications: medSeed.medications,
    doseLogs: medSeed.doseLogs,
    notifications,
    auditLogs,
  };
}

class PulseoraStore {
  private db: PulseoraDatabase;

  constructor() {
    this.db = this.load();
  }

  private load(): PulseoraDatabase {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        const parsed = JSON.parse(raw) as Partial<PulseoraDatabase>;
        if (!Array.isArray(parsed.medications) || !Array.isArray(parsed.doseLogs)) {
          const medSeed = createSeedMedications();
          const hydrated: PulseoraDatabase = {
            ...(parsed as PulseoraDatabase),
            medications: Array.isArray(parsed.medications) ? parsed.medications : medSeed.medications,
            doseLogs: Array.isArray(parsed.doseLogs) ? parsed.doseLogs : medSeed.doseLogs,
          };
          this.save(hydrated);
          return hydrated;
        }
        return parsed as PulseoraDatabase;
      }
    } catch {
      // Fallback to fresh seed if corrupted
    }
    const seed = createSeedDatabase();
    this.save(seed);
    return seed;
  }

  public save(nextDb: PulseoraDatabase = this.db): void {
    this.db = nextDb;
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${DB_FILE}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.db, null, 2), 'utf8');
    fs.renameSync(tmp, DB_FILE);
  }

  public get data(): PulseoraDatabase {
    return this.db;
  }

  public getPublicUser(user: StoredUser): UserProfile {
    const { passwordHash: _ignored, ...rest } = user;
    return rest;
  }

  public getUserById(id: string): UserProfile | undefined {
    const found = this.db.users.find((u) => u.id === id);
    return found ? this.getPublicUser(found) : undefined;
  }

  public getStoredUserByEmail(email: string): StoredUser | undefined {
    return this.db.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
  }

  public getConsent(userId: string): ConsentSettings {
    let c = this.db.consents.find((x) => x.userId === userId);
    if (!c) {
      c = {
        userId,
        shareVitalsWithCaregiver: false,
        shareAlertsWithCaregiver: false,
        shareMenstrualWithCaregiver: false,
        shareVitalsWithDoctor: false,
        shareAlertsWithDoctor: false,
        shareMenstrualWithDoctor: false,
        allowAiHealthContext: true,
        routineSafetyConsent: false,
        updatedAt: new Date().toISOString(),
      };
      this.db.consents.push(c);
      this.save();
    }
    return c;
  }

  public getRoutineConfig(userId: string): RoutineSafetyConfig {
    let cfg = this.db.routineConfigs.find((x) => x.userId === userId);
    if (!cfg) {
      cfg = {
        userId,
        enabled: false,
        paused: false,
        consentGranted: false,
        allowOptedInLocation: false,
        allowPlannedJourneys: true,
        allowWearableActivity: false,
        checkInWindowMinutes: 15,
        escalationTimeoutMinutes: 10,
        demoMode: true,
        updatedAt: new Date().toISOString(),
      };
      this.db.routineConfigs.push(cfg);
      this.save();
    }
    return cfg;
  }

  public logAudit(
    actorId: string,
    actorRole: UserProfile['role'],
    action: string,
    resource: string,
    outcome: 'Allowed' | 'Denied' = 'Allowed'
  ): void {
    this.db.auditLogs.unshift({
      id: `aud-${crypto.randomUUID().slice(0, 8)}`,
      actorId,
      actorRole,
      action,
      resource,
      timestamp: new Date().toISOString(),
      outcome,
    });
    if (this.db.auditLogs.length > 250) {
      this.db.auditLogs = this.db.auditLogs.slice(0, 250);
    }
    this.save();
  }
}

export const store = new PulseoraStore();

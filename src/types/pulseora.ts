export type UserRole = 'patient' | 'caregiver' | 'doctor';

export type SupportedLanguageCode = 'en' | 'kn' | 'hi' | 'tcy';
export type LanguagePreference = 'auto' | SupportedLanguageCode;
export type SupportLevel = 'supported' | 'best_effort' | 'unavailable';

export interface LanguageCapability {
  code: SupportedLanguageCode;
  name: string;
  nativeName: string;
  locale: string;
  script: string;
  textUnderstanding: SupportLevel;
  textGeneration: SupportLevel;
  asrSupport: SupportLevel;
  ttsSupport: SupportLevel;
  verifiedVoiceIds: string[];
  notes: string;
}

export interface LanguageDetectionResult {
  language: SupportedLanguageCode;
  confidence: number;
  method: 'explicit_selection' | 'script_unicode' | 'lexical_pattern' | 'context_fallback' | 'ambiguous';
  isMixedLanguage: boolean;
  needsClarification: boolean;
  detectedLocale: string;
  capabilities: LanguageCapability;
}

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  age?: number;
  city?: string;
  preferredLanguage: LanguagePreference;
  linkedPatientIds: string[];
  createdAt: string;
}

export interface ConsentSettings {
  userId: string;
  shareVitalsWithCaregiver: boolean;
  shareAlertsWithCaregiver: boolean;
  shareMenstrualWithCaregiver: boolean;
  shareVitalsWithDoctor: boolean;
  shareAlertsWithDoctor: boolean;
  shareMenstrualWithDoctor: boolean;
  allowAiHealthContext: boolean;
  routineSafetyConsent: boolean;
  updatedAt: string;
}

export type AlertSeverity = 'Normal' | 'Monitor' | 'High Risk' | 'Critical';

export type AlertWorkflowStatus =
  | 'Alert generated'
  | 'Notification attempted'
  | 'Delivery confirmed'
  | 'Acknowledged'
  | 'Assistance in progress'
  | 'Resolved';

export interface VitalReading {
  id: string;
  userId: string;
  timestamp: string;
  heartRate: number;
  spo2: number;
  temperature: number; // Celsius
  systolicBp?: number;
  diastolicBp?: number;
  sleepHours?: number;
  sleepQuality?: 'Poor' | 'Fair' | 'Good' | 'Restorative';
  steps?: number;
  hydrationMl?: number;
  activityContext: 'resting' | 'light_walk' | 'exercise' | 'post_meal' | 'sleeping';
  symptoms: string[];
  source: 'Manual Entry' | 'Web Bluetooth HR' | 'Sample / Simulated Demo';
  isSampleData: boolean;
}

export interface MetricBaseline {
  mean: number;
  stdDev: number;
  min: number;
  max: number;
  sampleCount: number;
  sufficient: boolean;
}

export interface PersonalBaseline {
  windowDays: number;
  computedAt: string;
  heartRate: MetricBaseline;
  spo2: MetricBaseline;
  temperature: MetricBaseline;
  systolicBp: MetricBaseline;
  sleepHours: MetricBaseline;
  steps: MetricBaseline;
}

export interface HealthAlert {
  id: string;
  userId: string;
  severity: AlertSeverity;
  status: AlertWorkflowStatus;
  triggerMetric: string;
  whatChanged: string;
  whyFlagged: string;
  recommendedNextStep: string;
  baselineValue?: string;
  observedValue: string;
  triggeredAt: string;
  caregiverNotificationAttempted: boolean;
  caregiverNotificationConfirmed: boolean;
  acknowledgedBy?: string;
  acknowledgedAt?: string;
  doctorReviewedBy?: string;
  doctorNotes?: string;
  disclaimer: string;
  isSampleData?: boolean;
}

export interface MentalWellnessEntry {
  id: string;
  userId: string;
  timestamp: string;
  moodScore: number; // 1-5
  moodLabel: 'Calm' | 'Content' | 'Stressed' | 'Low' | 'Overwhelmed';
  stressLevel: number; // 1-10
  energyLevel: number; // 1-10
  sleepQuality: number; // 1-5
  journalNote: string;
  selfHarmFlag: boolean;
  isSampleData?: boolean;
}

export type BleedingIntensity = 'None' | 'Spotting' | 'Light' | 'Moderate' | 'Heavy';

export interface MenstrualCycleEntry {
  id: string;
  userId: string;
  startDate: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  cycleLengthDays?: number;
  notes?: string;
  isSampleData?: boolean;
}

export interface WomenCareSymptomLog {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD
  bleeding: BleedingIntensity;
  crampsSeverity: number; // 0-10
  pelvicPainSuddenSevere: boolean;
  feverWithPelvicPain: boolean;
  faintingOrDizziness: boolean;
  moodChange: string;
  fatigueLevel: number; // 1-5
  sleepChange: string;
  notes?: string;
}

export interface CycleEstimation {
  averageCycleLength: number;
  estimatedNextPeriodStart: string | null;
  estimatedWindowStart: string | null;
  estimatedWindowEnd: string | null;
  currentCycleDay: number | null;
  currentPhaseLabel: string;
  confidenceNote: string;
  redFlagDetected: boolean;
  redFlagReasons: string[];
}

export interface TrustedContact {
  id: string;
  name: string;
  relationship: string;
  phone: string;
  priority: number;
  verifiedTestContact: boolean;
}

export interface SosIncident {
  id: string;
  userId: string;
  status: 'Countdown' | 'Active' | 'Cancelled' | 'Acknowledged' | 'Resolved';
  triggeredAt: string;
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
  locationLabel: string;
  notifiedContacts: string[];
  deliveryNote: string;
  requestedHelpPointId?: string;
  timeline: { time: string; event: string }[];
}

export interface HelpPoint {
  id: string;
  name: string;
  category: 'Pharmacy' | 'Hospital' | 'Clinic' | 'College Security' | 'Shop' | 'Transport Desk' | 'Support Centre';
  address: string;
  distanceKm: number;
  verificationStatus: 'Verified Partner (Demo)' | 'Community Listed (Demo)';
  open24x7: boolean;
  isDemoData: true;
}

export interface SafePassageJourney {
  id: string;
  userId: string;
  destination: string;
  startedAt: string;
  expectedArrivalAt: string;
  checkInIntervalMinutes: number;
  lastCheckInAt: string;
  missedCheckIns: number;
  trustedContactIds: string[];
  status: 'Active' | 'Reminder Sent' | 'Escalated' | 'Arrived' | 'Help Requested';
  routeDeviationDetected?: boolean;
  inactivityMinutes?: number;
}

export interface SafeSpaceReport {
  id: string;
  userId: string;
  category:
    | 'Broken Streetlight'
    | 'Unsafe Route'
    | 'Isolated Area'
    | 'Unsafe Transport Stop'
    | 'Harassment Concern'
    | 'Other Safety Issue';
  areaName: string;
  description: string;
  reportedAt: string;
  moderationStatus: 'Under Moderation Review' | 'Community Advisory Verified';
  privacyNote: string;
  isDemoData?: boolean;
}

export interface RoutineSafetyConfig {
  userId: string;
  enabled: boolean;
  paused: boolean;
  consentGranted: boolean;
  allowOptedInLocation: boolean;
  allowPlannedJourneys: boolean;
  allowWearableActivity: boolean;
  checkInWindowMinutes: number;
  escalationTimeoutMinutes: number;
  demoMode: boolean;
  updatedAt: string;
}

export interface RoutineSafetyEvent {
  id: string;
  userId: string;
  detectedAt: string;
  signals: string[];
  summary: string;
  status: 'Awaiting Check-In' | 'User Safe' | 'Help Requested' | 'Call Requested' | 'Deferred' | 'Escalated';
  userResponse?: "I'm safe" | 'I need help' | 'Call me' | 'Not now';
  respondedAt?: string;
  escalatedToContacts: string[];
  isSimulatedDemo: boolean;
}

export interface AppNotification {
  id: string;
  userId: string;
  category: 'Health Warning' | 'Wellness' | 'Cycle' | 'Safe Passage' | 'SOS' | 'Caregiver' | 'Routine Safety' | 'Medication';
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
  deliveryState: 'Delivered' | 'Queued Offline' | 'Attempted';
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorRole: UserRole;
  action: string;
  resource: string;
  timestamp: string;
  outcome: 'Allowed' | 'Denied';
}

export type VoiceAssistantState =
  | 'Idle'
  | 'Listening'
  | 'Transcribing'
  | 'Thinking'
  | 'Speaking'
  | 'Completed';

export interface CompanionMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  language: SupportedLanguageCode;
  detectedMethod?: LanguageDetectionResult['method'];
  isMixedLanguage?: boolean;
  ttsSupported?: boolean;
  ttsNotice?: string;
}

export type MealTiming = 'Before food' | 'After food' | 'With water' | 'Bedtime';
export type DoseStatus = 'Taken' | 'Due Soon' | 'Upcoming' | 'Missed' | 'Skipped';

export interface MedicationItem {
  id: string;
  userId: string;
  name: string;
  dosage: string;
  appearance: string; // e.g. "Small white round tablet"
  purposePlain: string; // plain-language reason from prescription
  mealTiming: MealTiming;
  scheduledTimes: string[]; // "HH:MM" 24-hour local slots
  graceMinutes: number;
  criticalMedication: boolean;
  notifyCaregiverOnMiss: boolean;
  prescribedBy?: string;
  isSampleData?: boolean;
}

export interface MedicationDoseLog {
  id: string;
  userId: string;
  medicationId: string;
  date: string; // YYYY-MM-DD
  scheduledTime: string; // HH:MM
  status: 'Taken' | 'Missed' | 'Skipped';
  loggedAt: string;
  delayMinutes?: number;
  note?: string;
}

export interface MedicationSlotEvaluation {
  medication: MedicationItem;
  scheduledTime: string;
  status: DoseStatus;
  minutesDelta: number; // negative = minutes until due; positive = minutes past scheduled
  loggedAt?: string;
  earlyWarningReason?: string;
}

export interface MedicationTimeWindowPrediction {
  windowLabel: 'Morning (05:00–11:59)' | 'Afternoon (12:00–16:59)' | 'Evening (17:00–20:59)' | 'Night (21:00–04:59)';
  adherenceRatePercent: number;
  averageDelayMinutes: number;
  missedCount: number;
  riskLevel: 'Low' | 'Watch' | 'High';
  recommendedNudgeTime?: string;
  insight: string;
}


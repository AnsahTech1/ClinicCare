export type Language = 'en' | 'fr';
export type ThemeMode = 'light' | 'dark';
export type PortalView = 'patient' | 'clinic';
export type ClinicSection =
  | 'reception'
  | 'triage'
  | 'waiting-room'
  | 'consultation'
  | 'referrals'
  | 'admissions'
  | 'audit';

export type StaffRole =
  | 'RECEPTION_CLERK'
  | 'TRIAGE_NURSE'
  | 'GENERAL_DOCTOR'
  | 'SPECIALIST'
  | 'OPD_SUPERVISOR';

export type AcuityLevel = 'EMERGENCY' | 'URGENT' | 'ROUTINE';

export type AppointmentStatus =
  | 'BOOKED'
  | 'ARRIVED'
  | 'WAITING'
  | 'IN_TRIAGE'
  | 'READY_FOR_DOCTOR'
  | 'WITH_DOCTOR'
  | 'ESCALATED'
  | 'COMPLETED'
  | 'NO_SHOW'
  | 'CANCELLED';

export type VisitOutcome =
  | 'ROUTINE_COMPLETE'
  | 'SPECIALIST_REFERRAL'
  | 'ADMISSION_REQUEST';

export type ReferralStatus =
  | 'PENDING_SPECIALIST'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'COMPLETED';

export type SyncState = 'synced' | 'pending' | 'failed' | 'conflict';

export interface Department {
  id: string;
  code: string;
  nameEn: string;
  nameFr: string;
  slotCapacity: number;
}

export interface StaffProfile {
  staffId: string;
  displayName: string;
  role: StaffRole;
  departmentId: string;
  departmentName: string;
  shiftId: string;
  shiftLabel: string;
  isOnShift: boolean;
  isOnCall: boolean;
  specialty?: string;
}

export interface MasterPatient {
  mrn: string;
  mrnStatus: 'ACTIVE' | 'UNVERIFIED' | 'TEMPORARY_EMERGENCY';
  fullName: string;
  dob: string;
  sex: 'M' | 'F';
  phone: string;
  preferredLanguage: Language;
  allergies: string[];
  identityLocked: boolean;
  verifiedBy?: string;
  verifiedAt?: string;
  documentType?: string;
  documentRef?: string;
}

export interface TriageVitals {
  bpSystolic: number;
  bpDiastolic: number;
  temperatureC: number;
  pulseBpm: number;
  weightKg: number;
  spo2Pct: number;
  symptoms: string;
  recordedBy: string;
  recordedByRole: StaffRole;
  recordedAt: string;
  thresholdWarnings: string[];
  amendmentReason?: string;
  amendedAt?: string;
}

export interface Appointment {
  id: string;
  bookingRef: string;
  patientId: string;
  mrnRef: string | null;
  mrnStatus: 'UNVERIFIED' | 'ACTIVE' | 'TEMPORARY_EMERGENCY';
  isTempEmergency: boolean;
  needsIdentityReconciliation: boolean;
  patientName: string;
  dob: string;
  sex: 'M' | 'F';
  phone: string;
  preferredLanguage: Language;
  identityLocked: boolean;
  allergies: string[];
  idDocType: string | null;
  idDocName: string | null;
  departmentId: string;
  departmentName: string;
  doctorId: string;
  doctorName: string;
  scheduledDate: string;
  scheduledTime: string;
  reasonForVisit: string;
  symptomNote: string;
  consentGiven: boolean;
  queueNumber: string | null;
  provisionalQueueNumber: string | null;
  status: AppointmentStatus;
  acuity: AcuityLevel | null;
  arrivedAt: string | null;
  claimedByDoctorId: string | null;
  claimedByDoctorName: string | null;
  notificationDemoStatus: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface Consultation {
  id: string;
  appointmentId: string;
  mrnRef: string | null;
  triageVitals: TriageVitals | null;
  acuity: AcuityLevel;
  generalDoctorId: string | null;
  generalDoctorName: string | null;
  clinicalNotes: string;
  provisionalDiagnosis: string;
  icd10Code: string;
  icd10Label: string;
  visitOutcome: VisitOutcome | null;
  diagnosticHandoffRef: string;
  prescriptionHandoffRef: string;
  specialistId: string | null;
  specialistName: string | null;
  referralStatus: 'NONE' | ReferralStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface ReferralTimelineEntry {
  status: string;
  timestamp: string;
  actor: string;
  note: string;
}

export interface SpecialistReferral {
  id: string;
  consultationId: string;
  appointmentId: string;
  mrnRef: string | null;
  patientName: string;
  specialty: string;
  reason: string;
  urgency: AcuityLevel;
  provisionalDiagnosis: string;
  diagnosticOrderRefs: string;
  assignedSpecialistId: string | null;
  assignedSpecialistName: string | null;
  routingMode: 'ON_CALL_SPECIALIST' | 'SPECIALTY_CLINIC_QUEUE_FALLBACK';
  status: ReferralStatus;
  declineReason: string | null;
  requiresHighRiskApproval: boolean;
  isSurgicalBooking: boolean;
  approvalReviewerId: string | null;
  approvalReviewerName: string | null;
  approvalTimestamp: string | null;
  approvalAuditNote: string | null;
  timeoutSeconds: number;
  expiresAt: string;
  timeoutAlertAcknowledged: boolean;
  timeline: ReferralTimelineEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface AdmissionHandoff {
  id: string;
  consultationId: string;
  appointmentId: string;
  mrnRef: string | null;
  patientName: string;
  provisionalDiagnosis: string;
  vitalsSummary: string;
  urgency: AcuityLevel;
  requestingClinicianId: string;
  requestingClinicianName: string;
  handoffStatus: 'PENDING_TRACK3_ACK' | 'SENT_TO_INPATIENT';
  adapterTarget: string;
  createdAt: string;
  updatedAt: string;
}

export interface PatientHealthLog {
  id: string;
  mrnRef: string | null;
  bookingRef: string | null;
  patientName: string;
  vitals: {
    bpSystolic?: number;
    bpDiastolic?: number;
    temperatureC?: number;
    pulseBpm?: number;
    spo2Pct?: number;
    note?: string;
  };
  sourceTag: 'PATIENT_REPORTED_HOME';
  recordedTime: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorId: string;
  actorRole: StaffRole | 'PATIENT_SELF';
  departmentId: string;
  shiftId: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
}

export interface SlotAvailability {
  time: string;
  bookedCount: number;
  capacity: number;
  isFull: boolean;
}

export interface WaitEstimate {
  supported: boolean;
  estimatedMinutes: number | null;
  activeWaitingCount: number;
  updatedAt: string;
  departmentName?: string;
}

export interface ICD10Code {
  code: string;
  labelEn: string;
  labelFr: string;
}

export type SmsMode = 'sandbox' | 'simulated';
export type SmsDeliveryState = 'SIMULATED_QUEUED' | 'SANDBOX_DISPATCHED' | 'SANDBOX_UNREACHABLE_QUEUED' | 'SKIPPED_INACTIVE';
export type SmsTemplateType = 'CONFIRMED' | 'RESCHEDULED' | 'CANCELLED' | 'NEARLY_NEXT';

export interface SmsPreviewRecord {
  id: string;
  bookingRef: string;
  phone: string;
  templateType: SmsTemplateType;
  language: Language;
  body: string;
  encoding: 'GSM-7' | 'UCS-2';
  charCount: number;
  segmentCount: number;
  smsMode: SmsMode;
  deliveryState: SmsDeliveryState;
  idempotencyKey: string;
  reused?: boolean;
  createdAt: string;
}

export interface SlotHold {
  id: string;
  departmentId: string;
  scheduledDate: string;
  scheduledTime: string;
  sessionToken: string;
  expiresAt: string;
  createdAt: string;
}

export interface OfflineSyncItem {
  localId: string;
  type:
    | 'PRE_REGISTRATION_DRAFT'
    | 'WALK_IN_DRAFT'
    | 'TRIAGE_DRAFT'
    | 'CONSULTATION_DRAFT'
    | 'HOME_LOG_DRAFT'
    | 'SMS_NEARLY_NEXT_DRAFT';
  label: string;
  provisionalToken?: string;
  serverToken?: string;
  syncState: SyncState;
  errorMessage?: string;
  conflictData?: {
    serverRecord: unknown;
    message: string;
  };
  payload: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

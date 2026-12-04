import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AdmissionHandoff,
  Appointment,
  AuditLogEntry,
  Consultation,
  MasterPatient,
  PatientHealthLog,
  SpecialistReferral,
} from '../src/types/opd.ts';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = process.env.OPD_DB_PATH
  ? path.resolve(process.env.OPD_DB_PATH)
  : path.join(dataDir, 'cliniccare_opd.db');
const dbParentDir = path.dirname(dbPath);
if (!fs.existsSync(dbParentDir)) {
  fs.mkdirSync(dbParentDir, { recursive: true });
}
export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS master_patients (
    mrn TEXT PRIMARY KEY,
    mrn_status TEXT NOT NULL,
    full_name TEXT NOT NULL,
    dob TEXT NOT NULL,
    sex TEXT NOT NULL,
    phone TEXT NOT NULL,
    preferred_language TEXT NOT NULL,
    allergies_json TEXT NOT NULL,
    identity_locked INTEGER NOT NULL DEFAULT 0,
    verified_by TEXT,
    verified_at TEXT,
    document_type TEXT,
    document_ref TEXT
  );

  CREATE TABLE IF NOT EXISTS appointments (
    id TEXT PRIMARY KEY,
    booking_ref TEXT UNIQUE NOT NULL,
    patient_id TEXT NOT NULL,
    mrn_ref TEXT,
    mrn_status TEXT NOT NULL,
    is_temp_emergency INTEGER NOT NULL DEFAULT 0,
    needs_identity_reconciliation INTEGER NOT NULL DEFAULT 0,
    patient_name TEXT NOT NULL,
    dob TEXT NOT NULL,
    sex TEXT NOT NULL,
    phone TEXT NOT NULL,
    preferred_language TEXT NOT NULL,
    identity_locked INTEGER NOT NULL DEFAULT 0,
    allergies_json TEXT NOT NULL DEFAULT '[]',
    id_doc_type TEXT,
    id_doc_name TEXT,
    department_id TEXT NOT NULL,
    department_name TEXT NOT NULL,
    doctor_id TEXT NOT NULL,
    doctor_name TEXT NOT NULL,
    scheduled_date TEXT NOT NULL,
    scheduled_time TEXT NOT NULL,
    reason_for_visit TEXT NOT NULL,
    symptom_note TEXT NOT NULL DEFAULT '',
    consent_given INTEGER NOT NULL DEFAULT 1,
    queue_number TEXT,
    provisional_queue_number TEXT,
    status TEXT NOT NULL,
    acuity TEXT,
    arrived_at TEXT,
    claimed_by_doctor_id TEXT,
    claimed_by_doctor_name TEXT,
    notification_demo_status TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS consultations (
    id TEXT PRIMARY KEY,
    appointment_id TEXT UNIQUE NOT NULL,
    mrn_ref TEXT,
    triage_vitals_json TEXT,
    acuity TEXT NOT NULL,
    general_doctor_id TEXT,
    general_doctor_name TEXT,
    clinical_notes TEXT NOT NULL DEFAULT '',
    provisional_diagnosis TEXT NOT NULL DEFAULT '',
    icd10_code TEXT NOT NULL DEFAULT '',
    icd10_label TEXT NOT NULL DEFAULT '',
    visit_outcome TEXT,
    diagnostic_handoff_ref TEXT NOT NULL DEFAULT '',
    prescription_handoff_ref TEXT NOT NULL DEFAULT '',
    specialist_id TEXT,
    specialist_name TEXT,
    referral_status TEXT NOT NULL DEFAULT 'NONE',
    version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS specialist_referrals (
    id TEXT PRIMARY KEY,
    consultation_id TEXT NOT NULL,
    appointment_id TEXT NOT NULL,
    mrn_ref TEXT,
    patient_name TEXT NOT NULL,
    specialty TEXT NOT NULL,
    reason TEXT NOT NULL,
    urgency TEXT NOT NULL,
    provisional_diagnosis TEXT NOT NULL,
    diagnostic_order_refs TEXT NOT NULL DEFAULT '',
    assigned_specialist_id TEXT,
    assigned_specialist_name TEXT,
    routing_mode TEXT NOT NULL,
    status TEXT NOT NULL,
    decline_reason TEXT,
    requires_high_risk_approval INTEGER NOT NULL DEFAULT 0,
    is_surgical_booking INTEGER NOT NULL DEFAULT 0,
    approval_reviewer_id TEXT,
    approval_reviewer_name TEXT,
    approval_timestamp TEXT,
    approval_audit_note TEXT,
    timeout_seconds INTEGER NOT NULL DEFAULT 900,
    expires_at TEXT NOT NULL,
    timeout_alert_acknowledged INTEGER NOT NULL DEFAULT 0,
    timeline_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admission_handoffs (
    id TEXT PRIMARY KEY,
    consultation_id TEXT NOT NULL,
    appointment_id TEXT NOT NULL,
    mrn_ref TEXT,
    patient_name TEXT NOT NULL,
    provisional_diagnosis TEXT NOT NULL,
    vitals_summary TEXT NOT NULL,
    urgency TEXT NOT NULL,
    requesting_clinician_id TEXT NOT NULL,
    requesting_clinician_name TEXT NOT NULL,
    handoff_status TEXT NOT NULL,
    adapter_target TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS patient_health_logs (
    id TEXT PRIMARY KEY,
    mrn_ref TEXT,
    booking_ref TEXT,
    patient_name TEXT NOT NULL,
    vitals_json TEXT NOT NULL,
    source_tag TEXT NOT NULL,
    recorded_time TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS track1_audit_log (
    id TEXT PRIMARY KEY,
    timestamp TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    department_id TEXT NOT NULL,
    shift_id TEXT NOT NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    summary TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS queue_sequences (
    dept_date_key TEXT PRIMARY KEY,
    last_seq INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS idempotency_keys (
    idem_key TEXT PRIMARY KEY,
    response_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS slot_holds (
    id TEXT PRIMARY KEY,
    department_id TEXT NOT NULL,
    scheduled_date TEXT NOT NULL,
    scheduled_time TEXT NOT NULL,
    session_token TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sms_messages (
    id TEXT PRIMARY KEY,
    booking_ref TEXT NOT NULL,
    phone TEXT NOT NULL,
    template_type TEXT NOT NULL,
    language TEXT NOT NULL,
    body TEXT NOT NULL,
    encoding TEXT NOT NULL,
    char_count INTEGER NOT NULL,
    segment_count INTEGER NOT NULL,
    sms_mode TEXT NOT NULL,
    delivery_state TEXT NOT NULL,
    idempotency_key TEXT UNIQUE NOT NULL,
    created_at TEXT NOT NULL
  );
`);

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function appendAuditLog(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): AuditLogEntry {
  const id = `AUD-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const timestamp = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO track1_audit_log (
      id, timestamp, actor_id, actor_role, department_id, shift_id, action, entity_type, entity_id, summary
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run(
    id,
    timestamp,
    entry.actorId,
    entry.actorRole,
    entry.departmentId,
    entry.shiftId,
    entry.action,
    entry.entityType,
    entry.entityId,
    entry.summary
  );
  return { id, timestamp, ...entry };
}

export function mapAppointmentRow(row: Record<string, unknown>): Appointment {
  return {
    id: String(row.id),
    bookingRef: String(row.booking_ref),
    patientId: String(row.patient_id),
    mrnRef: row.mrn_ref ? String(row.mrn_ref) : null,
    mrnStatus: row.mrn_status as Appointment['mrnStatus'],
    isTempEmergency: Boolean(row.is_temp_emergency),
    needsIdentityReconciliation: Boolean(row.needs_identity_reconciliation),
    patientName: String(row.patient_name),
    dob: String(row.dob),
    sex: row.sex as 'M' | 'F',
    phone: String(row.phone),
    preferredLanguage: row.preferred_language as 'en' | 'fr',
    identityLocked: Boolean(row.identity_locked),
    allergies: JSON.parse(String(row.allergies_json || '[]')),
    idDocType: row.id_doc_type ? String(row.id_doc_type) : null,
    idDocName: row.id_doc_name ? String(row.id_doc_name) : null,
    departmentId: String(row.department_id),
    departmentName: String(row.department_name),
    doctorId: String(row.doctor_id),
    doctorName: String(row.doctor_name),
    scheduledDate: String(row.scheduled_date),
    scheduledTime: String(row.scheduled_time),
    reasonForVisit: String(row.reason_for_visit),
    symptomNote: String(row.symptom_note || ''),
    consentGiven: Boolean(row.consent_given),
    queueNumber: row.queue_number ? String(row.queue_number) : null,
    provisionalQueueNumber: row.provisional_queue_number ? String(row.provisional_queue_number) : null,
    status: row.status as Appointment['status'],
    acuity: row.acuity ? (String(row.acuity) as Appointment['acuity']) : null,
    arrivedAt: row.arrived_at ? String(row.arrived_at) : null,
    claimedByDoctorId: row.claimed_by_doctor_id ? String(row.claimed_by_doctor_id) : null,
    claimedByDoctorName: row.claimed_by_doctor_name ? String(row.claimed_by_doctor_name) : null,
    notificationDemoStatus: String(row.notification_demo_status),
    version: Number(row.version),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapMasterPatientRow(row: Record<string, unknown>): MasterPatient {
  return {
    mrn: String(row.mrn),
    mrnStatus: row.mrn_status as MasterPatient['mrnStatus'],
    fullName: String(row.full_name),
    dob: String(row.dob),
    sex: row.sex as 'M' | 'F',
    phone: String(row.phone),
    preferredLanguage: row.preferred_language as 'en' | 'fr',
    allergies: JSON.parse(String(row.allergies_json || '[]')),
    identityLocked: Boolean(row.identity_locked),
    verifiedBy: row.verified_by ? String(row.verified_by) : undefined,
    verifiedAt: row.verified_at ? String(row.verified_at) : undefined,
    documentType: row.document_type ? String(row.document_type) : undefined,
    documentRef: row.document_ref ? String(row.document_ref) : undefined,
  };
}

export function mapConsultationRow(row: Record<string, unknown>): Consultation {
  return {
    id: String(row.id),
    appointmentId: String(row.appointment_id),
    mrnRef: row.mrn_ref ? String(row.mrn_ref) : null,
    triageVitals: row.triage_vitals_json ? JSON.parse(String(row.triage_vitals_json)) : null,
    acuity: row.acuity as Consultation['acuity'],
    generalDoctorId: row.general_doctor_id ? String(row.general_doctor_id) : null,
    generalDoctorName: row.general_doctor_name ? String(row.general_doctor_name) : null,
    clinicalNotes: String(row.clinical_notes || ''),
    provisionalDiagnosis: String(row.provisional_diagnosis || ''),
    icd10Code: String(row.icd10_code || ''),
    icd10Label: String(row.icd10_label || ''),
    visitOutcome: row.visit_outcome ? (String(row.visit_outcome) as Consultation['visitOutcome']) : null,
    diagnosticHandoffRef: String(row.diagnostic_handoff_ref || ''),
    prescriptionHandoffRef: String(row.prescription_handoff_ref || ''),
    specialistId: row.specialist_id ? String(row.specialist_id) : null,
    specialistName: row.specialist_name ? String(row.specialist_name) : null,
    referralStatus: String(row.referral_status || 'NONE') as Consultation['referralStatus'],
    version: Number(row.version),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapReferralRow(row: Record<string, unknown>): SpecialistReferral {
  return {
    id: String(row.id),
    consultationId: String(row.consultation_id),
    appointmentId: String(row.appointment_id),
    mrnRef: row.mrn_ref ? String(row.mrn_ref) : null,
    patientName: String(row.patient_name),
    specialty: String(row.specialty),
    reason: String(row.reason),
    urgency: row.urgency as SpecialistReferral['urgency'],
    provisionalDiagnosis: String(row.provisional_diagnosis),
    diagnosticOrderRefs: String(row.diagnostic_order_refs || ''),
    assignedSpecialistId: row.assigned_specialist_id ? String(row.assigned_specialist_id) : null,
    assignedSpecialistName: row.assigned_specialist_name ? String(row.assigned_specialist_name) : null,
    routingMode: row.routing_mode as SpecialistReferral['routingMode'],
    status: row.status as SpecialistReferral['status'],
    declineReason: row.decline_reason ? String(row.decline_reason) : null,
    requiresHighRiskApproval: Boolean(row.requires_high_risk_approval),
    isSurgicalBooking: Boolean(row.is_surgical_booking),
    approvalReviewerId: row.approval_reviewer_id ? String(row.approval_reviewer_id) : null,
    approvalReviewerName: row.approval_reviewer_name ? String(row.approval_reviewer_name) : null,
    approvalTimestamp: row.approval_timestamp ? String(row.approval_timestamp) : null,
    approvalAuditNote: row.approval_audit_note ? String(row.approval_audit_note) : null,
    timeoutSeconds: Number(row.timeout_seconds),
    expiresAt: String(row.expires_at),
    timeoutAlertAcknowledged: Boolean(row.timeout_alert_acknowledged),
    timeline: JSON.parse(String(row.timeline_json || '[]')),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapAdmissionRow(row: Record<string, unknown>): AdmissionHandoff {
  return {
    id: String(row.id),
    consultationId: String(row.consultation_id),
    appointmentId: String(row.appointment_id),
    mrnRef: row.mrn_ref ? String(row.mrn_ref) : null,
    patientName: String(row.patient_name),
    provisionalDiagnosis: String(row.provisional_diagnosis),
    vitalsSummary: String(row.vitals_summary),
    urgency: row.urgency as AdmissionHandoff['urgency'],
    requestingClinicianId: String(row.requesting_clinician_id),
    requestingClinicianName: String(row.requesting_clinician_name),
    handoffStatus: row.handoff_status as AdmissionHandoff['handoffStatus'],
    adapterTarget: String(row.adapter_target),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapHealthLogRow(row: Record<string, unknown>): PatientHealthLog {
  return {
    id: String(row.id),
    mrnRef: row.mrn_ref ? String(row.mrn_ref) : null,
    bookingRef: row.booking_ref ? String(row.booking_ref) : null,
    patientName: String(row.patient_name),
    vitals: JSON.parse(String(row.vitals_json || '{}')),
    sourceTag: 'PATIENT_REPORTED_HOME',
    recordedTime: String(row.recorded_time),
    createdAt: String(row.created_at),
  };
}

export function mapAuditRow(row: Record<string, unknown>): AuditLogEntry {
  return {
    id: String(row.id),
    timestamp: String(row.timestamp),
    actorId: String(row.actor_id),
    actorRole: row.actor_role as AuditLogEntry['actorRole'],
    departmentId: String(row.department_id),
    shiftId: String(row.shift_id),
    action: String(row.action),
    entityType: String(row.entity_type),
    entityId: String(row.entity_id),
    summary: String(row.summary),
  };
}

export function seedDatabaseIfEmpty(): void {
  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM appointments').get() as { cnt: number };
  if (countRow.cnt > 0) return;

  const today = todayIsoDate();
  const now = new Date().toISOString();
  const earlier15 = new Date(Date.now() - 18 * 60000).toISOString();
  const earlier10 = new Date(Date.now() - 12 * 60000).toISOString();
  const earlier5 = new Date(Date.now() - 6 * 60000).toISOString();

  // Fictional, anonymized Track 1 Master Patients
  const insertMaster = db.prepare(`
    INSERT INTO master_patients (
      mrn, mrn_status, full_name, dob, sex, phone, preferred_language,
      allergies_json, identity_locked, verified_by, verified_at, document_type, document_ref
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertMaster.run(
    'MRN-SP-2026-1001',
    'ACTIVE',
    'Patient 1',
    '1988-04-12',
    'F',
    '+237600000101',
    'en',
    JSON.stringify(['Penicillin']),
    1,
    'STAFF-REC-01',
    earlier15,
    'National ID',
    'CM-ID-DEMO-1001'
  );
  insertMaster.run(
    'MRN-SP-2026-1002',
    'ACTIVE',
    'Patient 2',
    '1975-09-23',
    'M',
    '+237600000102',
    'fr',
    JSON.stringify([]),
    1,
    'STAFF-REC-01',
    earlier10,
    'National ID',
    'CM-ID-DEMO-1002'
  );
  insertMaster.run(
    'MRN-SP-2026-1003',
    'ACTIVE',
    'Patient 3',
    '2018-02-05',
    'F',
    '+237600000103',
    'en',
    JSON.stringify(['Sulfonamides']),
    1,
    'STAFF-REC-01',
    earlier5,
    'Birth Certificate',
    'CM-BC-DEMO-1003'
  );

  const insertAppt = db.prepare(`
    INSERT INTO appointments (
      id, booking_ref, patient_id, mrn_ref, mrn_status, is_temp_emergency,
      needs_identity_reconciliation, patient_name, dob, sex, phone, preferred_language,
      identity_locked, allergies_json, id_doc_type, id_doc_name, department_id,
      department_name, doctor_id, doctor_name, scheduled_date, scheduled_time,
      reason_for_visit, symptom_note, consent_given, queue_number, provisional_queue_number,
      status, acuity, arrived_at, claimed_by_doctor_id, claimed_by_doctor_name,
      notification_demo_status, version, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // 1. Booked patient awaiting reception check-in (duplicate match against MRN-SP-2026-1001 can be tested)
  insertAppt.run(
    'APT-1001',
    'OPD-2026-0101',
    'PREREG-1001',
    null,
    'UNVERIFIED',
    0,
    0,
    'Patient 1',
    '1988-04-12',
    'F',
    '+237600000101',
    'en',
    0,
    JSON.stringify(['Penicillin']),
    'National ID',
    'id_card_patient1.jpg',
    'DEPT-GM',
    'General Medicine',
    'STAFF-DOC-01',
    'Doctor 1',
    today,
    '09:00',
    'Persistent fever and fatigue for 3 days',
    'Intermittent chills at night',
    1,
    null,
    null,
    'BOOKED',
    null,
    null,
    null,
    null,
    'Demo SMS queued (not dispatched — Track 1/4 gateway unavailable)',
    1,
    earlier15,
    earlier15
  );

  // 2. Checked-in & waiting for triage
  insertAppt.run(
    'APT-1002',
    'OPD-2026-0102',
    'MRN-SP-2026-1002',
    'MRN-SP-2026-1002',
    'ACTIVE',
    0,
    0,
    'Patient 2',
    '1975-09-23',
    'M',
    '+237600000102',
    'fr',
    1,
    JSON.stringify([]),
    'National ID',
    'cni_patient2.jpg',
    'DEPT-GM',
    'General Medicine',
    'STAFF-DOC-01',
    'Doctor 1',
    today,
    '08:30',
    'Suivi tension artérielle et céphalées',
    'Vertiges ce matin',
    1,
    'GM-001',
    null,
    'WAITING',
    'ROUTINE',
    earlier10,
    null,
    null,
    'Demo WhatsApp queued (not dispatched — Track 1/4 gateway unavailable)',
    1,
    earlier15,
    earlier10
  );

  // 3. Triaged & Ready for General Doctor (with prior consultation history + patient-reported home vitals)
  insertAppt.run(
    'APT-1003',
    'OPD-2026-0103',
    'MRN-SP-2026-1003',
    'MRN-SP-2026-1003',
    'ACTIVE',
    0,
    0,
    'Patient 3',
    '2018-02-05',
    'F',
    '+237600000103',
    'en',
    1,
    JSON.stringify(['Sulfonamides']),
    'Birth Certificate',
    'birth_cert_patient3.pdf',
    'DEPT-PED',
    'Pediatrics',
    'STAFF-DOC-04',
    'Doctor 4',
    today,
    '08:00',
    'Cough and elevated temperature',
    'Dry cough since yesterday evening',
    1,
    'PED-001',
    null,
    'READY_FOR_DOCTOR',
    'URGENT',
    earlier5,
    null,
    null,
    'Demo SMS queued (not dispatched — Track 1/4 gateway unavailable)',
    1,
    earlier10,
    earlier5
  );

  // 4. Historical completed visit for Patient 2 (clinician-verified history)
  insertAppt.run(
    'APT-0998',
    'OPD-2026-0098',
    'MRN-SP-2026-1002',
    'MRN-SP-2026-1002',
    'ACTIVE',
    0,
    0,
    'Patient 2',
    '1975-09-23',
    'M',
    '+237600000102',
    'fr',
    1,
    JSON.stringify([]),
    'National ID',
    'cni_patient2.jpg',
    'DEPT-GM',
    'General Medicine',
    'STAFF-DOC-01',
    'Doctor 1',
    '2026-11-18',
    '10:00',
    'Routine blood pressure check',
    '',
    1,
    'GM-004',
    null,
    'COMPLETED',
    'ROUTINE',
    '2026-11-18T09:50:00.000Z',
    'STAFF-DOC-01',
    'Doctor 1',
    'Demo SMS queued (not dispatched)',
    1,
    '2026-11-18T09:40:00.000Z',
    '2026-11-18T10:35:00.000Z'
  );

  db.prepare(`INSERT INTO queue_sequences (dept_date_key, last_seq) VALUES (?, ?)`).run(`GM:${today}`, 1);
  db.prepare(`INSERT INTO queue_sequences (dept_date_key, last_seq) VALUES (?, ?)`).run(`PED:${today}`, 1);

  const insertConsult = db.prepare(`
    INSERT INTO consultations (
      id, appointment_id, mrn_ref, triage_vitals_json, acuity, general_doctor_id,
      general_doctor_name, clinical_notes, provisional_diagnosis, icd10_code,
      icd10_label, visit_outcome, diagnostic_handoff_ref, prescription_handoff_ref,
      specialist_id, specialist_name, referral_status, version, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Consultation for APT-1003 (triaged, awaiting doctor claim)
  insertConsult.run(
    'CON-1003',
    'APT-1003',
    'MRN-SP-2026-1003',
    JSON.stringify({
      bpSystolic: 102,
      bpDiastolic: 66,
      temperatureC: 38.7,
      pulseBpm: 118,
      weightKg: 24.5,
      spo2Pct: 96,
      symptoms: 'Persistent cough, fever 38.7°C measured at triage',
      recordedBy: 'Triage Nurse 1',
      recordedByRole: 'TRIAGE_NURSE',
      recordedAt: earlier5,
      thresholdWarnings: ['Clinic threshold notice: Temperature (38.7°C) is >= 38.5°C'],
    }),
    'URGENT',
    null,
    null,
    '',
    '',
    '',
    '',
    null,
    '',
    '',
    null,
    null,
    'NONE',
    1,
    earlier5,
    earlier5
  );

  // Historical completed consultation for Patient 2
  insertConsult.run(
    'CON-0998',
    'APT-0998',
    'MRN-SP-2026-1002',
    JSON.stringify({
      bpSystolic: 152,
      bpDiastolic: 94,
      temperatureC: 36.8,
      pulseBpm: 78,
      weightKg: 81.0,
      spo2Pct: 98,
      symptoms: 'Occasional morning headache',
      recordedBy: 'Triage Nurse 1',
      recordedByRole: 'TRIAGE_NURSE',
      recordedAt: '2026-11-18T09:55:00.000Z',
      thresholdWarnings: [],
    }),
    'ROUTINE',
    'STAFF-DOC-01',
    'Doctor 1',
    'Clinician-verified previous visit: BP mildly elevated; advised lifestyle follow-up.',
    'Essential (primary) hypertension',
    'I10',
    'Essential (primary) hypertension',
    'ROUTINE_COMPLETE',
    'LAB-REF-2026-0098',
    'RX-REF-2026-0098',
    'STAFF-SPEC-02',
    'Doctor 2 (Cardiology)',
    'PENDING_SPECIALIST',
    1,
    '2026-11-18T10:05:00.000Z',
    '2026-11-18T10:35:00.000Z'
  );

  // Patient-reported home logs (strictly separate from clinician vitals)
  const insertHomeLog = db.prepare(`
    INSERT INTO patient_health_logs (
      id, mrn_ref, booking_ref, patient_name, vitals_json, source_tag, recorded_time, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertHomeLog.run(
    'PHL-1002',
    'MRN-SP-2026-1002',
    'OPD-2026-0102',
    'Patient 2',
    JSON.stringify({
      bpSystolic: 162,
      bpDiastolic: 98,
      pulseBpm: 84,
      note: 'Home cuff reading before breakfast',
    }),
    'PATIENT_REPORTED_HOME',
    new Date(Date.now() - 95 * 60000).toISOString(),
    earlier15
  );
  insertHomeLog.run(
    'PHL-1003',
    'MRN-SP-2026-1003',
    'OPD-2026-0103',
    'Patient 3',
    JSON.stringify({
      temperatureC: 38.4,
      note: 'Parent home thermometer reading at 06:30',
    }),
    'PATIENT_REPORTED_HOME',
    new Date(Date.now() - 120 * 60000).toISOString(),
    earlier10
  );

  // Sample pending specialist referral with active countdown
  db.prepare(`
    INSERT INTO specialist_referrals (
      id, consultation_id, appointment_id, mrn_ref, patient_name, specialty, reason, urgency,
      provisional_diagnosis, diagnostic_order_refs, assigned_specialist_id, assigned_specialist_name,
      routing_mode, status, decline_reason, requires_high_risk_approval, is_surgical_booking,
      approval_reviewer_id, approval_reviewer_name, approval_timestamp, approval_audit_note,
      timeout_seconds, expires_at, timeout_alert_acknowledged, timeline_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'REF-2026-001',
    'CON-0998',
    'APT-0998',
    'MRN-SP-2026-1002',
    'Patient 2',
    'Cardiology',
    'Cardiology review for persistent elevated blood pressure',
    'URGENT',
    'Essential (primary) hypertension (I10)',
    'LAB-REF-2026-0098',
    'STAFF-SPEC-02',
    'Doctor 2 (Cardiology)',
    'ON_CALL_SPECIALIST',
    'PENDING_SPECIALIST',
    null,
    1,
    0,
    null,
    null,
    null,
    null,
    300,
    new Date(Date.now() + 300 * 1000).toISOString(),
    0,
    JSON.stringify([
      {
        status: 'PENDING_SPECIALIST',
        timestamp: earlier10,
        actor: 'Doctor 1',
        note: 'Routed via Track 1 On-Call Adapter to Doctor 2 (Cardiology)',
      },
    ]),
    earlier10,
    earlier10
  );

  appendAuditLog({
    actorId: 'STAFF-REC-01',
    actorRole: 'RECEPTION_CLERK',
    departmentId: 'DEPT-GM',
    shiftId: 'SHIFT-AM-01',
    action: 'SEED_INITIALIZED',
    entityType: 'OPD_WORKSPACE',
    entityId: 'OPD-BAMENDA',
    summary: 'Initialized anonymized Santé Plus Bamenda OPD demo records',
  });
}

seedDatabaseIfEmpty();

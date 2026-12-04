import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { createServer as createViteServer } from 'vite';
import {
  ICD10_OPD_CATALOG,
  OP_TIME_SLOTS,
  SPECIALTIES,
  TRACK1_DEMO_ROSTER,
  TRACK1_DEPARTMENTS,
  evaluateClinicThresholds,
  getDoctorsForDepartment,
  lookupActiveOnCallSpecialist,
} from './server/adapters.ts';
import {
  appendAuditLog,
  db,
  mapAdmissionRow,
  mapAppointmentRow,
  mapAuditRow,
  mapConsultationRow,
  mapHealthLogRow,
  mapMasterPatientRow,
  mapReferralRow,
  todayIsoDate,
} from './server/db.ts';
import { dispatchOpdSms, getSmsMode, listSmsForBooking } from './server/smsAdapter.ts';
import type {
  AcuityLevel,
  Appointment,
  StaffProfile,
  TriageVitals,
  VisitOutcome,
} from './src/types/opd.ts';

const PORT = Number(process.env.PORT || 3000);

function computeDemoVerificationCode(bookingRef: string): string {
  let hash = 0;
  for (let i = 0; i < bookingRef.length; i += 1) {
    hash = (hash * 31 + bookingRef.charCodeAt(i)) % 9000;
  }
  return String(1000 + hash);
}

function pruneExpiredSlotHolds(): void {
  db.prepare('DELETE FROM slot_holds WHERE expires_at <= ?').run(new Date().toISOString());
}

function initFirebaseAdminAuth() {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (!fs.existsSync(cfgPath)) return null;
  const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
  if (!raw.projectId || raw.projectId === 'remixed-project-id') return null;
  const adminApp = getApps().length ? getApp() : initializeApp({ projectId: raw.projectId });
  return getAuth(adminApp);
}

const adminAuth = initFirebaseAdminAuth();

interface AuthedRequest extends express.Request {
  firebaseUid?: string;
  firebaseEmail?: string;
}

async function requireFirebaseStaffAuth(
  req: AuthedRequest,
  res: express.Response,
  next: express.NextFunction
) {
  if (!adminAuth) {
    res.status(503).json({ error: 'Firebase Authentication is not configured on the server.' });
    return;
  }
  const authHeader = String(req.header('authorization') || '');
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Firebase Authentication sign-in required for clinic staff endpoints.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing Firebase ID token.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUid = decoded.uid;
    req.firebaseEmail = decoded.email;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired Firebase ID token. Please sign in again.' });
  }
}

function getStaffActor(req: AuthedRequest): StaffProfile {
  const staffId = String(req.header('x-staff-id') || 'STAFF-REC-01');
  const found = TRACK1_DEMO_ROSTER.find((s) => s.staffId === staffId) ?? TRACK1_DEMO_ROSTER[0];
  return {
    ...found,
    staffId: req.firebaseUid ? `${found.staffId} (${req.firebaseUid.slice(0, 6)})` : found.staffId,
  };
}

function isValidCameroonPhone(phone: string): boolean {
  const cleaned = phone.replace(/\s+/g, '');
  return /^\+237[26]\d{8}$/.test(cleaned);
}

function normalizePhone(phone: string): string {
  const cleaned = phone.replace(/\s+/g, '');
  if (cleaned.startsWith('+237')) return cleaned;
  return cleaned;
}

function generateBookingRef(): string {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM appointments').get() as { cnt: number };
  const seq = row.cnt + 101;
  return `OPD-2026-${String(seq).padStart(4, '0')}`;
}

function issueSequentialQueueToken(deptCode: string, dateStr: string): string {
  const key = `${deptCode}:${dateStr}`;
  const existing = db.prepare('SELECT last_seq FROM queue_sequences WHERE dept_date_key = ?').get(key) as
    | { last_seq: number }
    | undefined;
  const nextSeq = existing ? existing.last_seq + 1 : 1;
  if (existing) {
    db.prepare('UPDATE queue_sequences SET last_seq = ? WHERE dept_date_key = ?').run(nextSeq, key);
  } else {
    db.prepare('INSERT INTO queue_sequences (dept_date_key, last_seq) VALUES (?, ?)').run(key, nextSeq);
  }
  return `${deptCode}-${String(nextSeq).padStart(3, '0')}`;
}

function allocateNextMrn(): string {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM master_patients').get() as { cnt: number };
  const num = 1001 + row.cnt;
  let candidate = `MRN-SP-2026-${num}`;
  let guard = 0;
  while (db.prepare('SELECT 1 FROM master_patients WHERE mrn = ?').get(candidate) && guard < 100) {
    guard += 1;
    candidate = `MRN-SP-2026-${num + guard}`;
  }
  return candidate;
}

function checkIdempotency(idemKey: string | undefined): Record<string, unknown> | null {
  if (!idemKey) return null;
  const row = db.prepare('SELECT response_json FROM idempotency_keys WHERE idem_key = ?').get(idemKey) as
    | { response_json: string }
    | undefined;
  if (!row) return null;
  return JSON.parse(row.response_json);
}

function saveIdempotency(idemKey: string | undefined, payload: unknown): void {
  if (!idemKey) return;
  db.prepare('INSERT OR REPLACE INTO idempotency_keys (idem_key, response_json, created_at) VALUES (?, ?, ?)').run(
    idemKey,
    JSON.stringify(payload),
    new Date().toISOString()
  );
}

function acuityRank(acuity: string | null): number {
  if (acuity === 'EMERGENCY') return 0;
  if (acuity === 'URGENT') return 1;
  return 2;
}

export function createApiApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // ============================================================================
  // PUBLIC PATIENT PORTAL ROUTES (Separated from internal clinic staff routes)
  // ============================================================================

  app.get('/api/public/metadata', (_req, res) => {
    const today = todayIsoDate();
    const activeWaitingRows = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM appointments
         WHERE scheduled_date = ? AND status IN ('ARRIVED', 'WAITING', 'IN_TRIAGE', 'READY_FOR_DOCTOR')`
      )
      .get(today) as { cnt: number };

    const activeCount = activeWaitingRows.cnt;
    res.json({
      departments: TRACK1_DEPARTMENTS,
      doctors: TRACK1_DEMO_ROSTER.filter((s) => s.role === 'GENERAL_DOCTOR' || s.role === 'SPECIALIST'),
      slots: OP_TIME_SLOTS,
      specialties: SPECIALTIES,
      icd10Catalog: ICD10_OPD_CATALOG,
      smsMode: getSmsMode(),
      waitEstimate: {
        supported: activeCount > 0,
        estimatedMinutes: activeCount > 0 ? Math.max(10, activeCount * 12) : null,
        activeWaitingCount: activeCount,
        updatedAt: new Date().toISOString(),
      },
    });
  });

  app.get('/api/public/slots', (req, res) => {
    pruneExpiredSlotHolds();
    const departmentId = String(req.query.departmentId || 'DEPT-GM');
    const date = String(req.query.date || todayIsoDate());
    const sessionToken = String(req.query.sessionToken || '').trim();
    const dept = TRACK1_DEPARTMENTS.find((d) => d.id === departmentId) ?? TRACK1_DEPARTMENTS[0];

    const rows = db
      .prepare(
        `SELECT scheduled_time, COUNT(*) AS cnt
         FROM appointments
         WHERE department_id = ? AND scheduled_date = ? AND status NOT IN ('CANCELLED', 'NO_SHOW')
         GROUP BY scheduled_time`
      )
      .all(dept.id, date) as Array<{ scheduled_time: string; cnt: number }>;

    const holdRows = db
      .prepare(
        `SELECT scheduled_time, COUNT(*) AS cnt
         FROM slot_holds
         WHERE department_id = ? AND scheduled_date = ? AND expires_at > ? AND session_token != ?
         GROUP BY scheduled_time`
      )
      .all(dept.id, date, new Date().toISOString(), sessionToken) as Array<{
      scheduled_time: string;
      cnt: number;
    }>;

    const countMap = new Map<string, number>();
    for (const r of rows) countMap.set(r.scheduled_time, r.cnt);
    for (const h of holdRows) countMap.set(h.scheduled_time, (countMap.get(h.scheduled_time) ?? 0) + h.cnt);

    const availability = OP_TIME_SLOTS.map((time) => {
      const bookedCount = countMap.get(time) ?? 0;
      return {
        time,
        bookedCount,
        capacity: dept.slotCapacity,
        isFull: bookedCount >= dept.slotCapacity,
      };
    });

    res.json({ departmentId: dept.id, date, slots: availability });
  });

  app.post('/api/public/holds', (req, res) => {
    const body = req.body ?? {};
    const departmentId = String(body.departmentId || '').trim();
    const scheduledDate = String(body.scheduledDate || '').trim();
    const scheduledTime = String(body.scheduledTime || '').trim();
    const sessionToken = String(body.sessionToken || '').trim() || `SESS-${Date.now()}`;
    const holdSeconds = Math.max(1, Math.min(300, Number(body.holdSeconds || 300)));

    const dept = TRACK1_DEPARTMENTS.find((d) => d.id === departmentId);
    if (!dept || !scheduledDate || !scheduledTime) {
      res.status(400).json({ error: 'Department, date, and slot time are required to hold a slot.' });
      return;
    }

    try {
      db.exec('BEGIN IMMEDIATE');
      pruneExpiredSlotHolds();
      db.prepare('DELETE FROM slot_holds WHERE session_token = ?').run(sessionToken);

      const apptRow = db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM appointments
           WHERE department_id = ? AND scheduled_date = ? AND scheduled_time = ? AND status NOT IN ('CANCELLED', 'NO_SHOW')`
        )
        .get(dept.id, scheduledDate, scheduledTime) as { cnt: number };

      const holdRow = db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM slot_holds
           WHERE department_id = ? AND scheduled_date = ? AND scheduled_time = ? AND expires_at > ?`
        )
        .get(dept.id, scheduledDate, scheduledTime, new Date().toISOString()) as { cnt: number };

      if (apptRow.cnt + holdRow.cnt >= dept.slotCapacity) {
        db.exec('ROLLBACK');
        res.status(409).json({ error: 'Selected time slot is currently full or held by another patient.' });
        return;
      }

      const id = `HOLD-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
      const now = new Date().toISOString();
      const expiresAt = new Date(Date.now() + holdSeconds * 1000).toISOString();
      db.prepare(
        `INSERT INTO slot_holds (id, department_id, scheduled_date, scheduled_time, session_token, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(id, dept.id, scheduledDate, scheduledTime, sessionToken, expiresAt, now);

      db.exec('COMMIT');
      res.status(201).json({
        hold: {
          id,
          departmentId: dept.id,
          scheduledDate,
          scheduledTime,
          sessionToken,
          expiresAt,
          createdAt: now,
        },
      });
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      console.error('Error creating slot hold:', err);
      res.status(500).json({ error: 'Unable to hold slot.' });
    }
  });

  app.delete('/api/public/holds/:holdId', (req, res) => {
    const holdId = req.params.holdId;
    db.prepare('DELETE FROM slot_holds WHERE id = ?').run(holdId);
    res.json({ released: true, holdId });
  });

  app.post('/api/public/match-check', (req, res) => {
    const fullName = String(req.body?.fullName || '').trim();
    const dob = String(req.body?.dob || '').trim();
    const phone = normalizePhone(String(req.body?.phone || '').trim());

    if (!phone && !fullName) {
      res.json({ matches: [] });
      return;
    }

    const masterMatches = db
      .prepare(
        `SELECT mrn, mrn_status, full_name, dob, sex, phone, preferred_language, identity_locked
         FROM master_patients
         WHERE phone = ? OR (LOWER(full_name) = LOWER(?) AND dob = ?)`
      )
      .all(phone, fullName, dob) as Array<Record<string, unknown>>;

    const formatted = masterMatches.map((m) => ({
      source: 'TRACK1_MASTER_INDEX',
      mrn: String(m.mrn),
      fullName: String(m.full_name),
      dob: String(m.dob),
      sex: String(m.sex),
      phoneMasked: String(m.phone).replace(/(\+237\d{2})\d{4}(\d{3})/, '$1****$2'),
      identityLocked: Boolean(m.identity_locked),
    }));

    res.json({ matches: formatted });
  });

  app.post('/api/public/appointments', async (req, res) => {
    const idemKey = String(req.header('x-idempotency-key') || req.body?.idempotencyKey || '').trim() || undefined;
    const cached = checkIdempotency(idemKey);
    if (cached) {
      res.status(200).json(cached);
      return;
    }

    const body = req.body ?? {};
    const patientName = String(body.patientName || '').trim();
    const dob = String(body.dob || '').trim();
    const sex = body.sex === 'M' || body.sex === 'F' ? body.sex : null;
    const phone = normalizePhone(String(body.phone || '').trim());
    const preferredLanguage = body.preferredLanguage === 'fr' ? 'fr' : 'en';
    const departmentId = String(body.departmentId || '').trim();
    const doctorId = String(body.doctorId || '').trim();
    const scheduledDate = String(body.scheduledDate || '').trim();
    const scheduledTime = String(body.scheduledTime || '').trim();
    const reasonForVisit = String(body.reasonForVisit || '').trim();
    const symptomNote = String(body.symptomNote || '').trim();
    const consentGiven = Boolean(body.consentGiven);
    const idDocType = body.idDocType ? String(body.idDocType).trim() : null;
    const idDocName = body.idDocName ? String(body.idDocName).trim() : null;
    const selectedExistingMrn = body.selectedExistingMrn ? String(body.selectedExistingMrn).trim() : null;
    const holdId = body.holdId ? String(body.holdId).trim() : null;

    if (!patientName || !dob || !sex || !departmentId || !scheduledDate || !scheduledTime || !reasonForVisit) {
      res.status(400).json({ error: 'All required pre-registration fields must be completed.' });
      return;
    }
    if (!isValidCameroonPhone(phone)) {
      res.status(400).json({ error: 'Phone number must be a valid Cameroon number (+237 followed by 9 digits).' });
      return;
    }
    if (!consentGiven) {
      res.status(400).json({ error: 'Data-use consent is required before booking.' });
      return;
    }

    const dept = TRACK1_DEPARTMENTS.find((d) => d.id === departmentId);
    if (!dept) {
      res.status(400).json({ error: 'Invalid department selected.' });
      return;
    }
    const availableDocs = getDoctorsForDepartment(dept.id);
    const doc = availableDocs.find((d) => d.staffId === doctorId) ?? availableDocs[0];

    let createdId = '';
    let createdBookingRef = '';
    try {
      db.exec('BEGIN IMMEDIATE');
      pruneExpiredSlotHolds();

      // 1. Check slot capacity including active holds by other sessions
      const slotRow = db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM appointments
           WHERE department_id = ? AND scheduled_date = ? AND scheduled_time = ? AND status NOT IN ('CANCELLED', 'NO_SHOW')`
        )
        .get(dept.id, scheduledDate, scheduledTime) as { cnt: number };

      const otherHoldRow = db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM slot_holds
           WHERE department_id = ? AND scheduled_date = ? AND scheduled_time = ? AND expires_at > ? AND id != ?`
        )
        .get(dept.id, scheduledDate, scheduledTime, new Date().toISOString(), holdId || '') as {
        cnt: number;
      };

      if (slotRow.cnt + otherHoldRow.cnt >= dept.slotCapacity) {
        db.exec('ROLLBACK');
        res.status(409).json({ error: 'Selected time slot is full. Please choose another available slot.' });
        return;
      }

      // 2. Prevent overlapping booking for same patient (phone + date + time)
      const overlapRow = db
        .prepare(
          `SELECT booking_ref FROM appointments
           WHERE phone = ? AND scheduled_date = ? AND scheduled_time = ? AND status NOT IN ('CANCELLED', 'NO_SHOW')`
        )
        .get(phone, scheduledDate, scheduledTime) as { booking_ref: string } | undefined;

      if (overlapRow) {
        db.exec('ROLLBACK');
        res.status(409).json({
          error: `An active booking (${overlapRow.booking_ref}) already exists for this patient at ${scheduledDate} ${scheduledTime}.`,
        });
        return;
      }

      if (holdId) {
        db.prepare('DELETE FROM slot_holds WHERE id = ?').run(holdId);
      }

      createdId = `APT-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      createdBookingRef = generateBookingRef();
      const now = new Date().toISOString();
      const patientId = selectedExistingMrn ? `CANDIDATE:${selectedExistingMrn}` : `PREREG-${Date.now()}`;
      const smsMode = getSmsMode();
      const notificationDemoStatus =
        smsMode === 'sandbox'
          ? `MTN sandbox SMS queued for ${phone}`
          : `Simulated SMS queued for ${phone}`;

      db.prepare(
        `INSERT INTO appointments (
          id, booking_ref, patient_id, mrn_ref, mrn_status, is_temp_emergency,
          needs_identity_reconciliation, patient_name, dob, sex, phone, preferred_language,
          identity_locked, allergies_json, id_doc_type, id_doc_name, department_id,
          department_name, doctor_id, doctor_name, scheduled_date, scheduled_time,
          reason_for_visit, symptom_note, consent_given, queue_number, provisional_queue_number,
          status, acuity, arrived_at, claimed_by_doctor_id, claimed_by_doctor_name,
          notification_demo_status, version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        createdId,
        createdBookingRef,
        patientId,
        null,
        'UNVERIFIED',
        0,
        0,
        patientName,
        dob,
        sex,
        phone,
        preferredLanguage,
        0,
        '[]',
        idDocType,
        idDocName,
        dept.id,
        preferredLanguage === 'fr' ? dept.nameFr : dept.nameEn,
        doc.staffId,
        doc.displayName,
        scheduledDate,
        scheduledTime,
        reasonForVisit,
        symptomNote,
        1,
        null,
        null,
        'BOOKED',
        null,
        null,
        null,
        null,
        notificationDemoStatus,
        1,
        now,
        now
      );

      appendAuditLog({
        actorId: patientId,
        actorRole: 'PATIENT_SELF',
        departmentId: dept.id,
        shiftId: 'PUBLIC_PORTAL',
        action: 'APPOINTMENT_BOOKED',
        entityType: 'APPOINTMENT',
        entityId: createdBookingRef,
        summary: `Pre-registration booked for ${dept.code} on ${scheduledDate} ${scheduledTime}; awaiting ID verification`,
      });

      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      console.error('Error creating public appointment:', err);
      res.status(500).json({ error: 'Unable to save booking on the clinic server.' });
      return;
    }

    const smsPreview = await dispatchOpdSms({
      bookingRef: createdBookingRef,
      phone,
      templateType: 'CONFIRMED',
      language: preferredLanguage,
      scheduledDate,
      scheduledTime,
      departmentName: preferredLanguage === 'fr' ? dept.nameFr : dept.nameEn,
      consentGiven: true,
      idempotencyKey: `SMS-CONF-${idemKey || createdBookingRef}`,
      departmentId: dept.id,
    });

    const createdRow = db.prepare('SELECT * FROM appointments WHERE id = ?').get(createdId) as Record<string, unknown>;
    const responsePayload = {
      appointment: mapAppointmentRow(createdRow),
      smsPreview,
    };
    saveIdempotency(idemKey, responsePayload);
    res.status(201).json(responsePayload);
  });

  app.get('/api/public/appointments/lookup', (req, res) => {
    const bookingRef = String(req.query.bookingRef || '').trim().toUpperCase();
    const phone = String(req.query.phone || '').trim();

    if (!bookingRef) {
      res.status(400).json({ error: 'Booking reference is required.' });
      return;
    }

    const row = db.prepare('SELECT * FROM appointments WHERE UPPER(booking_ref) = ?').get(bookingRef) as
      | Record<string, unknown>
      | undefined;

    if (!row) {
      res.status(404).json({ error: 'No booking found for that reference.' });
      return;
    }

    const appt = mapAppointmentRow(row);
    if (phone && normalizePhone(phone) !== normalizePhone(appt.phone)) {
      res.status(403).json({ error: 'Phone number does not match this booking reference.' });
      return;
    }

    let queueAheadCount = 0;
    if (appt.queueNumber && ['WAITING', 'IN_TRIAGE', 'READY_FOR_DOCTOR'].includes(appt.status)) {
      const peers = db
        .prepare(
          `SELECT id, acuity, arrived_at, created_at FROM appointments
           WHERE scheduled_date = ? AND department_id = ? AND status IN ('WAITING', 'IN_TRIAGE', 'READY_FOR_DOCTOR')`
        )
        .all(appt.scheduledDate, appt.departmentId) as Array<{
        id: string;
        acuity: string | null;
        arrived_at: string | null;
        created_at: string;
      }>;

      peers.sort((a, b) => {
        const diff = acuityRank(a.acuity) - acuityRank(b.acuity);
        if (diff !== 0) return diff;
        return String(a.arrived_at || a.created_at).localeCompare(String(b.arrived_at || b.created_at));
      });
      const idx = peers.findIndex((p) => p.id === appt.id);
      queueAheadCount = idx > 0 ? idx : 0;
    }

    const healthLogs = db
      .prepare(
        `SELECT * FROM patient_health_logs
         WHERE booking_ref = ? OR (mrn_ref IS NOT NULL AND mrn_ref = ?)
         ORDER BY recorded_time DESC`
      )
      .all(appt.bookingRef, appt.mrnRef || '')
      .map((r) => mapHealthLogRow(r as Record<string, unknown>));

    res.json({
      appointment: appt,
      queueAheadCount,
      healthLogs,
      smsMessages: listSmsForBooking(appt.bookingRef),
      demoVerificationCode: computeDemoVerificationCode(appt.bookingRef),
    });
  });

  app.patch('/api/public/appointments/:id/reschedule', async (req, res) => {
    const id = req.params.id;
    const scheduledDate = String(req.body?.scheduledDate || '').trim();
    const scheduledTime = String(req.body?.scheduledTime || '').trim();
    const departmentId = String(req.body?.departmentId || '').trim();

    const row = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    const appt = mapAppointmentRow(row);
    if (appt.status !== 'BOOKED') {
      res.status(400).json({ error: 'Only appointments with status BOOKED can be rescheduled online.' });
      return;
    }

    const dept = TRACK1_DEPARTMENTS.find((d) => d.id === (departmentId || appt.departmentId)) ?? TRACK1_DEPARTMENTS[0];
    const doc = getDoctorsForDepartment(dept.id)[0];

    pruneExpiredSlotHolds();
    const slotRow = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM appointments
         WHERE department_id = ? AND scheduled_date = ? AND scheduled_time = ?
           AND status NOT IN ('CANCELLED', 'NO_SHOW') AND id != ?`
      )
      .get(dept.id, scheduledDate, scheduledTime, id) as { cnt: number };

    if (slotRow.cnt >= dept.slotCapacity) {
      res.status(409).json({ error: 'Selected slot is already full.' });
      return;
    }

    const now = new Date().toISOString();
    const deptLabel = appt.preferredLanguage === 'fr' ? dept.nameFr : dept.nameEn;
    db.prepare(
      `UPDATE appointments
       SET department_id = ?, department_name = ?, doctor_id = ?, doctor_name = ?,
           scheduled_date = ?, scheduled_time = ?, version = version + 1, updated_at = ?
       WHERE id = ?`
    ).run(dept.id, deptLabel, doc.staffId, doc.displayName, scheduledDate, scheduledTime, now, id);

    appendAuditLog({
      actorId: appt.patientId,
      actorRole: 'PATIENT_SELF',
      departmentId: dept.id,
      shiftId: 'PUBLIC_PORTAL',
      action: 'APPOINTMENT_RESCHEDULED',
      entityType: 'APPOINTMENT',
      entityId: appt.bookingRef,
      summary: `Rescheduled to ${dept.code} ${scheduledDate} ${scheduledTime}`,
    });

    const smsPreview = await dispatchOpdSms({
      bookingRef: appt.bookingRef,
      phone: appt.phone,
      templateType: 'RESCHEDULED',
      language: appt.preferredLanguage,
      scheduledDate,
      scheduledTime,
      departmentName: deptLabel,
      consentGiven: true,
      idempotencyKey: `SMS-RESCHED-${appt.id}-${scheduledDate}-${scheduledTime}-${Date.now()}`,
      departmentId: dept.id,
    });

    const updated = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as Record<string, unknown>;
    res.json({ appointment: mapAppointmentRow(updated), smsPreview });
  });

  app.post('/api/public/appointments/:id/cancel', async (req, res) => {
    const id = req.params.id;
    const row = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    const appt = mapAppointmentRow(row);
    if (appt.status === 'COMPLETED' || appt.status === 'CANCELLED') {
      res.status(400).json({ error: 'This appointment can no longer be cancelled.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(`UPDATE appointments SET status = 'CANCELLED', version = version + 1, updated_at = ? WHERE id = ?`).run(
      now,
      id
    );

    appendAuditLog({
      actorId: appt.patientId,
      actorRole: 'PATIENT_SELF',
      departmentId: appt.departmentId,
      shiftId: 'PUBLIC_PORTAL',
      action: 'APPOINTMENT_CANCELLED',
      entityType: 'APPOINTMENT',
      entityId: appt.bookingRef,
      summary: 'Booking cancelled via patient lookup portal',
    });

    const smsPreview = await dispatchOpdSms({
      bookingRef: appt.bookingRef,
      phone: appt.phone,
      templateType: 'CANCELLED',
      language: appt.preferredLanguage,
      scheduledDate: appt.scheduledDate,
      scheduledTime: appt.scheduledTime,
      departmentName: appt.departmentName,
      consentGiven: true,
      idempotencyKey: `SMS-CANCEL-${appt.id}-${appt.version}`,
      departmentId: appt.departmentId,
    });

    const updated = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as Record<string, unknown>;
    res.json({ appointment: mapAppointmentRow(updated), smsPreview });
  });

  app.post('/api/public/sms/nearly-next', async (req, res) => {
    const idemKey = String(req.header('x-idempotency-key') || req.body?.idempotencyKey || '').trim();
    const bookingRef = String(req.body?.bookingRef || '').trim().toUpperCase();
    const consentGiven = Boolean(req.body?.consentGiven);

    if (!bookingRef || !idemKey) {
      res.status(400).json({ error: 'bookingRef and idempotencyKey are required.' });
      return;
    }
    if (!consentGiven) {
      res.status(400).json({ error: 'Explicit SMS consent is required before sending.' });
      return;
    }

    const row = db.prepare('SELECT * FROM appointments WHERE UPPER(booking_ref) = ?').get(bookingRef) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }

    const appt = mapAppointmentRow(row);
    const activeStatuses = ['BOOKED', 'ARRIVED', 'WAITING', 'IN_TRIAGE', 'READY_FOR_DOCTOR'];
    if (!activeStatuses.includes(appt.status)) {
      res.status(409).json({
        error: `Booking ${appt.bookingRef} is ${appt.status}; nearly-next SMS only sends for active bookings.`,
        skippedInactive: true,
      });
      return;
    }

    const smsPreview = await dispatchOpdSms({
      bookingRef: appt.bookingRef,
      phone: appt.phone,
      templateType: 'NEARLY_NEXT',
      language: req.body?.language === 'fr' ? 'fr' : appt.preferredLanguage,
      queueToken: appt.queueNumber || appt.bookingRef,
      consentGiven: true,
      idempotencyKey: idemKey,
      departmentId: appt.departmentId,
    });

    res.status(smsPreview.reused ? 200 : 201).json({ smsPreview });
  });

  app.post('/api/public/health-logs', (req, res) => {
    const body = req.body ?? {};
    const bookingRef = body.bookingRef ? String(body.bookingRef).trim().toUpperCase() : null;
    const mrnRef = body.mrnRef ? String(body.mrnRef).trim() : null;
    const patientName = String(body.patientName || '').trim() || 'Patient';
    const vitals = body.vitals ?? {};
    const recordedTime = String(body.recordedTime || new Date().toISOString());

    if (!bookingRef && !mrnRef) {
      res.status(400).json({ error: 'Booking reference or MRN is required.' });
      return;
    }

    const id = `PHL-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO patient_health_logs (
        id, mrn_ref, booking_ref, patient_name, vitals_json, source_tag, recorded_time, created_at
      ) VALUES (?, ?, ?, ?, ?, 'PATIENT_REPORTED_HOME', ?, ?)`
    ).run(id, mrnRef, bookingRef, patientName, JSON.stringify(vitals), recordedTime, now);

    appendAuditLog({
      actorId: mrnRef || bookingRef || 'PATIENT',
      actorRole: 'PATIENT_SELF',
      departmentId: 'PUBLIC_HOME',
      shiftId: 'PUBLIC_PORTAL',
      action: 'PATIENT_HOME_LOG_RECORDED',
      entityType: 'PATIENT_HEALTH_LOG',
      entityId: id,
      summary: 'Patient-reported home vitals saved separately from clinician triage vitals',
    });

    const created = db.prepare('SELECT * FROM patient_health_logs WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json({ healthLog: mapHealthLogRow(created) });
  });

  // ============================================================================
  // INTERNAL CLINIC STAFF ROUTES (Track 1 Context & Append-Only Audit Enforced)
  // ============================================================================

  app.get('/api/clinic/context', (_req, res) => {
    res.json({
      roster: TRACK1_DEMO_ROSTER,
      departments: TRACK1_DEPARTMENTS,
      specialties: SPECIALTIES,
      icd10Catalog: ICD10_OPD_CATALOG,
      slots: OP_TIME_SLOTS,
    });
  });

  app.use('/api/clinic', requireFirebaseStaffAuth);
  app.use('/api/adapters', requireFirebaseStaffAuth);
  app.use('/api/audit', requireFirebaseStaffAuth);

  app.get('/api/clinic/dashboard', (_req, res) => {
    const appointments = db
      .prepare('SELECT * FROM appointments ORDER BY created_at DESC')
      .all()
      .map((r) => mapAppointmentRow(r as Record<string, unknown>));

    const consultations = db
      .prepare('SELECT * FROM consultations ORDER BY updated_at DESC')
      .all()
      .map((r) => mapConsultationRow(r as Record<string, unknown>));

    const referrals = db
      .prepare('SELECT * FROM specialist_referrals ORDER BY created_at DESC')
      .all()
      .map((r) => mapReferralRow(r as Record<string, unknown>));

    const admissions = db
      .prepare('SELECT * FROM admission_handoffs ORDER BY created_at DESC')
      .all()
      .map((r) => mapAdmissionRow(r as Record<string, unknown>));

    const healthLogs = db
      .prepare('SELECT * FROM patient_health_logs ORDER BY recorded_time DESC')
      .all()
      .map((r) => mapHealthLogRow(r as Record<string, unknown>));

    const masterPatients = db
      .prepare('SELECT * FROM master_patients ORDER BY mrn ASC')
      .all()
      .map((r) => mapMasterPatientRow(r as Record<string, unknown>));

    const auditLogs = db
      .prepare('SELECT * FROM track1_audit_log ORDER BY timestamp DESC LIMIT 120')
      .all()
      .map((r) => mapAuditRow(r as Record<string, unknown>));

    res.json({
      appointments,
      consultations,
      referrals,
      admissions,
      healthLogs,
      masterPatients,
      auditLogs,
      serverTime: new Date().toISOString(),
    });
  });

  app.post('/api/clinic/audit/open-record', (req, res) => {
    const actor = getStaffActor(req);
    const entityType = String(req.body?.entityType || 'PATIENT_RECORD');
    const entityId = String(req.body?.entityId || 'UNKNOWN');
    const entry = appendAuditLog({
      actorId: actor.staffId,
      actorRole: actor.role,
      departmentId: actor.departmentId,
      shiftId: actor.shiftId,
      action: 'RECORD_OPENED',
      entityType,
      entityId,
      summary: `Opened ${entityType} ${entityId}`,
    });
    res.json({ auditEntry: entry });
  });

  app.post('/api/clinic/appointments/:id/verify-checkin', (req, res) => {
    const actor = getStaffActor(req);
    if (actor.role !== 'RECEPTION_CLERK' && actor.role !== 'OPD_SUPERVISOR') {
      res.status(403).json({ error: 'Only Reception Clerks or OPD Supervisors can verify identity and issue tokens.' });
      return;
    }

    const idemKey = String(req.header('x-idempotency-key') || req.body?.idempotencyKey || '').trim() || undefined;
    const cached = checkIdempotency(idemKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const id = req.params.id;
    const idConfirmed = Boolean(req.body?.identityDocumentVerified);
    const documentType = String(req.body?.documentType || 'National ID').trim();
    const documentRef = String(req.body?.documentRef || 'DOC-VERIFIED').trim();
    const linkExistingMrn = req.body?.linkExistingMrn ? String(req.body.linkExistingMrn).trim() : null;
    const provisionalToken = req.body?.provisionalToken ? String(req.body.provisionalToken).trim() : null;

    if (!idConfirmed) {
      res.status(400).json({ error: 'Explicit identity document verification confirmation is required.' });
      return;
    }

    try {
      db.exec('BEGIN IMMEDIATE');
      const row = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as Record<string, unknown> | undefined;
      if (!row) {
        db.exec('ROLLBACK');
        res.status(404).json({ error: 'Appointment not found.' });
        return;
      }

      const appt = mapAppointmentRow(row);
      const dept = TRACK1_DEPARTMENTS.find((d) => d.id === appt.departmentId) ?? TRACK1_DEPARTMENTS[0];
      const now = new Date().toISOString();

      // Idempotent guard: if already checked in with MRN and queue token, return existing!
      if (appt.mrnRef && appt.queueNumber && !appt.needsIdentityReconciliation) {
        db.exec('COMMIT');
        const payload = { appointment: appt, reusedExisting: true };
        saveIdempotency(idemKey, payload);
        res.json(payload);
        return;
      }

      let mrn = appt.mrnRef;
      if (!mrn) {
        if (linkExistingMrn) {
          const existingMaster = db.prepare('SELECT * FROM master_patients WHERE mrn = ?').get(linkExistingMrn) as
            | Record<string, unknown>
            | undefined;
          if (!existingMaster) {
            db.exec('ROLLBACK');
            res.status(404).json({ error: 'Selected Track 1 Master MRN not found.' });
            return;
          }
          mrn = String(existingMaster.mrn);
        } else {
          mrn = allocateNextMrn();
          db.prepare(
            `INSERT INTO master_patients (
              mrn, mrn_status, full_name, dob, sex, phone, preferred_language,
              allergies_json, identity_locked, verified_by, verified_at, document_type, document_ref
            ) VALUES (?, 'ACTIVE', ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`
          ).run(
            mrn,
            appt.patientName,
            appt.dob,
            appt.sex,
            appt.phone,
            appt.preferredLanguage,
            JSON.stringify(appt.allergies),
            actor.staffId,
            now,
            documentType,
            documentRef
          );
        }
      }

      const queueNumber = appt.queueNumber || issueSequentialQueueToken(dept.code, appt.scheduledDate);
      const nextStatus = appt.needsIdentityReconciliation ? appt.status : 'WAITING';

      db.prepare(
        `UPDATE appointments
         SET patient_id = ?, mrn_ref = ?, mrn_status = 'ACTIVE', is_temp_emergency = 0,
             needs_identity_reconciliation = 0, identity_locked = 1,
             id_doc_type = ?, id_doc_name = ?,
             queue_number = ?, provisional_queue_number = COALESCE(?, provisional_queue_number),
             status = ?, acuity = COALESCE(acuity, 'ROUTINE'),
             arrived_at = COALESCE(arrived_at, ?),
             version = version + 1, updated_at = ?
         WHERE id = ?`
      ).run(
        mrn,
        mrn,
        documentType,
        documentRef,
        queueNumber,
        provisionalToken,
        nextStatus,
        now,
        now,
        id
      );

      db.prepare('UPDATE consultations SET mrn_ref = ? WHERE appointment_id = ?').run(mrn, id);

      appendAuditLog({
        actorId: actor.staffId,
        actorRole: actor.role,
        departmentId: appt.departmentId,
        shiftId: actor.shiftId,
        action: appt.needsIdentityReconciliation ? 'EMERGENCY_IDENTITY_RECONCILED' : 'IDENTITY_VERIFIED_MRN_ACTIVATED',
        entityType: 'APPOINTMENT',
        entityId: appt.bookingRef,
        summary: `Verified ID (${documentType}), activated ${mrn}, locked DOB/Sex, issued token ${queueNumber}`,
      });

      const updatedRow = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as Record<string, unknown>;
      const payload = { appointment: mapAppointmentRow(updatedRow), mrn, queueNumber };
      saveIdempotency(idemKey, payload);
      db.exec('COMMIT');
      res.json(payload);
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      console.error('Verify check-in failed:', err);
      res.status(500).json({ error: 'Identity verification and token issuance failed.' });
    }
  });

  app.post('/api/clinic/appointments/walk-in', (req, res) => {
    const actor = getStaffActor(req);
    if (actor.role !== 'RECEPTION_CLERK' && actor.role !== 'OPD_SUPERVISOR') {
      res.status(403).json({ error: 'Only Reception Clerks or OPD Supervisors can register walk-ins.' });
      return;
    }

    const idemKey = String(req.header('x-idempotency-key') || req.body?.idempotencyKey || '').trim() || undefined;
    const cached = checkIdempotency(idemKey);
    if (cached) {
      res.status(200).json(cached);
      return;
    }

    const body = req.body ?? {};
    const patientName = String(body.patientName || '').trim();
    const dob = String(body.dob || '').trim();
    const sex = body.sex === 'M' || body.sex === 'F' ? body.sex : null;
    const phone = normalizePhone(String(body.phone || '').trim());
    const preferredLanguage = body.preferredLanguage === 'fr' ? 'fr' : 'en';
    const departmentId = String(body.departmentId || 'DEPT-GM').trim();
    const reasonForVisit = String(body.reasonForVisit || '').trim();
    const documentType = String(body.documentType || 'National ID').trim();
    const documentRef = String(body.documentRef || 'WALKIN-ID').trim();
    const identityVerified = Boolean(body.identityDocumentVerified);
    const linkExistingMrn = body.linkExistingMrn ? String(body.linkExistingMrn).trim() : null;
    const provisionalToken = body.provisionalToken ? String(body.provisionalToken).trim() : null;

    if (!patientName || !dob || !sex || !reasonForVisit || !isValidCameroonPhone(phone)) {
      res.status(400).json({ error: 'Valid name, DOB, sex, +237 phone, and visit reason are required.' });
      return;
    }
    if (!identityVerified) {
      res.status(400).json({ error: 'Reception must verify identity before activating MRN for walk-in.' });
      return;
    }

    const dept = TRACK1_DEPARTMENTS.find((d) => d.id === departmentId) ?? TRACK1_DEPARTMENTS[0];
    const doc = getDoctorsForDepartment(dept.id)[0];
    const today = todayIsoDate();
    const now = new Date().toISOString();

    try {
      db.exec('BEGIN IMMEDIATE');

      let mrn = linkExistingMrn;
      if (!mrn) {
        mrn = allocateNextMrn();
        db.prepare(
          `INSERT INTO master_patients (
            mrn, mrn_status, full_name, dob, sex, phone, preferred_language,
            allergies_json, identity_locked, verified_by, verified_at, document_type, document_ref
          ) VALUES (?, 'ACTIVE', ?, ?, ?, ?, ?, '[]', 1, ?, ?, ?, ?)`
        ).run(mrn, patientName, dob, sex, phone, preferredLanguage, actor.staffId, now, documentType, documentRef);
      }

      const id = `APT-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const bookingRef = generateBookingRef();
      const queueNumber = issueSequentialQueueToken(dept.code, today);

      db.prepare(
        `INSERT INTO appointments (
          id, booking_ref, patient_id, mrn_ref, mrn_status, is_temp_emergency,
          needs_identity_reconciliation, patient_name, dob, sex, phone, preferred_language,
          identity_locked, allergies_json, id_doc_type, id_doc_name, department_id,
          department_name, doctor_id, doctor_name, scheduled_date, scheduled_time,
          reason_for_visit, symptom_note, consent_given, queue_number, provisional_queue_number,
          status, acuity, arrived_at, claimed_by_doctor_id, claimed_by_doctor_name,
          notification_demo_status, version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'ACTIVE', 0, 0, ?, ?, ?, ?, ?, 1, '[]', ?, ?, ?, ?, ?, ?, ?, ?, ?, '', 1, ?, ?, 'WAITING', 'ROUTINE', ?, NULL, NULL, 'Walk-in checked in at reception', 1, ?, ?)`
      ).run(
        id,
        bookingRef,
        mrn,
        mrn,
        patientName,
        dob,
        sex,
        phone,
        preferredLanguage,
        documentType,
        documentRef,
        dept.id,
        dept.nameEn,
        doc.staffId,
        doc.displayName,
        today,
        new Date().toTimeString().slice(0, 5),
        reasonForVisit,
        queueNumber,
        provisionalToken,
        now,
        now,
        now
      );

      appendAuditLog({
        actorId: actor.staffId,
        actorRole: actor.role,
        departmentId: dept.id,
        shiftId: actor.shiftId,
        action: 'WALKIN_REGISTERED_AND_VERIFIED',
        entityType: 'APPOINTMENT',
        entityId: bookingRef,
        summary: `Walk-in verified (${documentType}), MRN ${mrn} activated, token ${queueNumber} issued`,
      });

      const created = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as Record<string, unknown>;
      const payload = { appointment: mapAppointmentRow(created) };
      saveIdempotency(idemKey, payload);
      db.exec('COMMIT');
      res.status(201).json(payload);
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      console.error('Walk-in registration error:', err);
      res.status(500).json({ error: 'Unable to register walk-in patient.' });
    }
  });

  app.post('/api/clinic/appointments/:id/correct-identity', (req, res) => {
    const actor = getStaffActor(req);
    if (actor.role !== 'OPD_SUPERVISOR') {
      res.status(403).json({
        error: 'Context-aware permission denied: Only an OPD Supervisor can modify locked DOB or Sex after verification.',
      });
      return;
    }

    const id = req.params.id;
    const newDob = String(req.body?.dob || '').trim();
    const newSex = req.body?.sex === 'M' || req.body?.sex === 'F' ? req.body.sex : null;
    const reason = String(req.body?.reason || '').trim();

    if (!newDob || !newSex || reason.length < 5) {
      res.status(400).json({ error: 'New DOB, Sex, and an audit correction reason (min 5 chars) are required.' });
      return;
    }

    const row = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    const appt = mapAppointmentRow(row);
    const now = new Date().toISOString();

    db.prepare(`UPDATE appointments SET dob = ?, sex = ?, version = version + 1, updated_at = ? WHERE id = ?`).run(
      newDob,
      newSex,
      now,
      id
    );
    if (appt.mrnRef) {
      db.prepare(`UPDATE master_patients SET dob = ?, sex = ? WHERE mrn = ?`).run(newDob, newSex, appt.mrnRef);
    }

    appendAuditLog({
      actorId: actor.staffId,
      actorRole: actor.role,
      departmentId: actor.departmentId,
      shiftId: actor.shiftId,
      action: 'IDENTITY_CORRECTION',
      entityType: 'APPOINTMENT',
      entityId: appt.bookingRef,
      summary: `Authorized correction of locked DOB/Sex (${appt.dob}/${appt.sex} -> ${newDob}/${newSex}). Reason: ${reason}`,
    });

    const updated = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as Record<string, unknown>;
    res.json({ appointment: mapAppointmentRow(updated) });
  });

  app.post('/api/clinic/appointments/:id/no-show', (req, res) => {
    const actor = getStaffActor(req);
    const id = req.params.id;
    const row = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    const appt = mapAppointmentRow(row);
    const now = new Date().toISOString();
    db.prepare(`UPDATE appointments SET status = 'NO_SHOW', version = version + 1, updated_at = ? WHERE id = ?`).run(
      now,
      id
    );
    appendAuditLog({
      actorId: actor.staffId,
      actorRole: actor.role,
      departmentId: actor.departmentId,
      shiftId: actor.shiftId,
      action: 'APPOINTMENT_NO_SHOW',
      entityType: 'APPOINTMENT',
      entityId: appt.bookingRef,
      summary: 'Marked booked appointment as NO_SHOW at reception',
    });
    const updated = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as Record<string, unknown>;
    res.json({ appointment: mapAppointmentRow(updated) });
  });

  app.post('/api/clinic/triage/emergency-temp', (req, res) => {
    const actor = getStaffActor(req);
    if (actor.role !== 'TRIAGE_NURSE' && actor.role !== 'GENERAL_DOCTOR' && actor.role !== 'OPD_SUPERVISOR') {
      res.status(403).json({ error: 'Clinical staff context required to initiate temporary emergency triage.' });
      return;
    }

    const tempLabel = String(req.body?.tempLabel || 'Unidentified Emergency Patient').trim();
    const departmentId = String(req.body?.departmentId || 'DEPT-GM').trim();
    const symptoms = String(req.body?.symptoms || 'Acute emergency presentation').trim();
    const dept = TRACK1_DEPARTMENTS.find((d) => d.id === departmentId) ?? TRACK1_DEPARTMENTS[0];
    const doc = getDoctorsForDepartment(dept.id)[0];
    const today = todayIsoDate();
    const now = new Date().toISOString();

    try {
      db.exec('BEGIN IMMEDIATE');
      const id = `APT-EM-${Date.now()}`;
      const bookingRef = `EM-${today.replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;
      const queueNumber = issueSequentialQueueToken(dept.code, today);

      db.prepare(
        `INSERT INTO appointments (
          id, booking_ref, patient_id, mrn_ref, mrn_status, is_temp_emergency,
          needs_identity_reconciliation, patient_name, dob, sex, phone, preferred_language,
          identity_locked, allergies_json, id_doc_type, id_doc_name, department_id,
          department_name, doctor_id, doctor_name, scheduled_date, scheduled_time,
          reason_for_visit, symptom_note, consent_given, queue_number, provisional_queue_number,
          status, acuity, arrived_at, claimed_by_doctor_id, claimed_by_doctor_name,
          notification_demo_status, version, created_at, updated_at
        ) VALUES (?, ?, ?, NULL, 'TEMPORARY_EMERGENCY', 1, 1, ?, 'UNKNOWN', 'M', '+237600000000', 'en', 0, '[]', NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, NULL, 'IN_TRIAGE', 'EMERGENCY', ?, NULL, NULL, 'Temporary emergency record — pending ID reconciliation', 1, ?, ?)`
      ).run(
        id,
        bookingRef,
        `TEMP-${bookingRef}`,
        tempLabel,
        dept.id,
        dept.nameEn,
        doc.staffId,
        doc.displayName,
        today,
        new Date().toTimeString().slice(0, 5),
        symptoms,
        symptoms,
        queueNumber,
        now,
        now,
        now
      );

      appendAuditLog({
        actorId: actor.staffId,
        actorRole: actor.role,
        departmentId: dept.id,
        shiftId: actor.shiftId,
        action: 'TEMP_EMERGENCY_TRIAGE_STARTED',
        entityType: 'APPOINTMENT',
        entityId: bookingRef,
        summary: `Temporary emergency record created (${queueNumber}); flagged for reception identity reconciliation`,
      });

      const created = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id) as Record<string, unknown>;
      db.exec('COMMIT');
      res.status(201).json({ appointment: mapAppointmentRow(created) });
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      console.error('Temp emergency error:', err);
      res.status(500).json({ error: 'Unable to create temporary emergency record.' });
    }
  });

  app.post('/api/clinic/triage', (req, res) => {
    const actor = getStaffActor(req);
    if (actor.role !== 'TRIAGE_NURSE' && actor.role !== 'GENERAL_DOCTOR' && actor.role !== 'OPD_SUPERVISOR') {
      res.status(403).json({ error: 'Only Triage Nurses or Doctors can record triage vitals.' });
      return;
    }

    const body = req.body ?? {};
    const appointmentId = String(body.appointmentId || '').trim();
    const bpSystolic = Number(body.bpSystolic);
    const bpDiastolic = Number(body.bpDiastolic);
    const temperatureC = Number(body.temperatureC);
    const pulseBpm = Number(body.pulseBpm);
    const weightKg = Number(body.weightKg);
    const spo2Pct = Number(body.spo2Pct);
    const symptoms = String(body.symptoms || '').trim();
    const acuity = body.acuity as AcuityLevel;
    const amendmentReason = body.amendmentReason ? String(body.amendmentReason).trim() : undefined;
    const expectedVersion = body.expectedVersion !== undefined ? Number(body.expectedVersion) : undefined;

    if (!appointmentId || !symptoms || !['EMERGENCY', 'URGENT', 'ROUTINE'].includes(acuity)) {
      res.status(400).json({ error: 'Appointment, symptoms, and valid acuity (EMERGENCY, URGENT, ROUTINE) are required.' });
      return;
    }
    if (
      Number.isNaN(bpSystolic) || bpSystolic < 50 || bpSystolic > 260 ||
      Number.isNaN(bpDiastolic) || bpDiastolic < 30 || bpDiastolic > 160 ||
      Number.isNaN(temperatureC) || temperatureC < 32 || temperatureC > 43 ||
      Number.isNaN(pulseBpm) || pulseBpm < 30 || pulseBpm > 240 ||
      Number.isNaN(weightKg) || weightKg < 0.5 || weightKg > 300 ||
      Number.isNaN(spo2Pct) || spo2Pct < 50 || spo2Pct > 100
    ) {
      res.status(400).json({ error: 'One or more vital signs are outside valid physiological input bounds.' });
      return;
    }

    const row = db.prepare('SELECT * FROM appointments WHERE id = ?').get(appointmentId) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    const appt = mapAppointmentRow(row);

    if (expectedVersion !== undefined && appt.version !== expectedVersion) {
      res.status(409).json({
        error: 'Record version conflict: another clinician updated this patient on the clinic server.',
        serverRecord: appt,
      });
      return;
    }

    const existingCon = db
      .prepare('SELECT * FROM consultations WHERE appointment_id = ?')
      .get(appointmentId) as Record<string, unknown> | undefined;

    if (existingCon && !amendmentReason) {
      res.status(400).json({ error: 'An auditable amendment reason is required to modify saved triage vitals.' });
      return;
    }

    const now = new Date().toISOString();
    const thresholdWarnings = evaluateClinicThresholds({
      bpSystolic,
      bpDiastolic,
      temperatureC,
      pulseBpm,
      spo2Pct,
    });

    const vitals: TriageVitals = {
      bpSystolic,
      bpDiastolic,
      temperatureC,
      pulseBpm,
      weightKg,
      spo2Pct,
      symptoms,
      recordedBy: actor.displayName,
      recordedByRole: actor.role,
      recordedAt: now,
      thresholdWarnings,
      ...(existingCon ? { amendmentReason, amendedAt: now } : {}),
    };

    if (existingCon) {
      db.prepare(
        `UPDATE consultations
         SET triage_vitals_json = ?, acuity = ?, version = version + 1, updated_at = ?
         WHERE appointment_id = ?`
      ).run(JSON.stringify(vitals), acuity, now, appointmentId);
    } else {
      const conId = `CON-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      db.prepare(
        `INSERT INTO consultations (
          id, appointment_id, mrn_ref, triage_vitals_json, acuity,
          general_doctor_id, general_doctor_name, clinical_notes, provisional_diagnosis,
          icd10_code, icd10_label, visit_outcome, diagnostic_handoff_ref,
          prescription_handoff_ref, specialist_id, specialist_name, referral_status,
          version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, NULL, NULL, '', '', '', '', NULL, '', '', NULL, NULL, 'NONE', 1, ?, ?)`
      ).run(conId, appointmentId, appt.mrnRef, JSON.stringify(vitals), acuity, now, now);
    }

    const nextApptStatus = appt.status === 'WITH_DOCTOR' ? 'WITH_DOCTOR' : 'READY_FOR_DOCTOR';
    db.prepare(
      `UPDATE appointments
       SET acuity = ?, status = ?, version = version + 1, updated_at = ?
       WHERE id = ?`
    ).run(acuity, nextApptStatus, now, appointmentId);

    appendAuditLog({
      actorId: actor.staffId,
      actorRole: actor.role,
      departmentId: appt.departmentId,
      shiftId: actor.shiftId,
      action: existingCon ? 'TRIAGE_AMENDED' : 'TRIAGE_RECORDED',
      entityType: 'APPOINTMENT',
      entityId: appt.bookingRef,
      summary: existingCon
        ? `Amended triage vitals; acuity=${acuity}. Reason: ${amendmentReason}`
        : `Recorded triage vitals; acuity=${acuity}; thresholds=${thresholdWarnings.length}`,
    });

    const updatedAppt = db.prepare('SELECT * FROM appointments WHERE id = ?').get(appointmentId) as Record<string, unknown>;
    const updatedCon = db.prepare('SELECT * FROM consultations WHERE appointment_id = ?').get(appointmentId) as Record<string, unknown>;
    res.json({
      appointment: mapAppointmentRow(updatedAppt),
      consultation: mapConsultationRow(updatedCon),
    });
  });

  app.post('/api/clinic/queue/call-next', (req, res) => {
    const actor = getStaffActor(req);
    const stage = String(req.body?.stage || 'TRIAGE'); // 'TRIAGE' or 'DOCTOR'
    const departmentId = req.body?.departmentId ? String(req.body.departmentId) : null;

    const sourceStatus = stage === 'DOCTOR' ? 'READY_FOR_DOCTOR' : 'WAITING';
    const targetStatus = stage === 'DOCTOR' ? 'WITH_DOCTOR' : 'IN_TRIAGE';

    const rows = departmentId
      ? (db
          .prepare(`SELECT * FROM appointments WHERE status = ? AND department_id = ?`)
          .all(sourceStatus, departmentId) as Array<Record<string, unknown>>)
      : (db.prepare(`SELECT * FROM appointments WHERE status = ?`).all(sourceStatus) as Array<Record<string, unknown>>);

    if (rows.length === 0) {
      res.status(404).json({ error: `No patients currently in ${sourceStatus} queue.` });
      return;
    }

    const candidates = rows.map(mapAppointmentRow);
    candidates.sort((a: Appointment, b: Appointment) => {
      const diff = acuityRank(a.acuity) - acuityRank(b.acuity);
      if (diff !== 0) return diff;
      return String(a.arrivedAt || a.createdAt).localeCompare(String(b.arrivedAt || b.createdAt));
    });

    const nextPatient = candidates[0];
    const now = new Date().toISOString();

    if (stage === 'DOCTOR') {
      db.prepare(
        `UPDATE appointments
         SET status = ?, claimed_by_doctor_id = ?, claimed_by_doctor_name = ?, version = version + 1, updated_at = ?
         WHERE id = ?`
      ).run(targetStatus, actor.staffId, actor.displayName, now, nextPatient.id);
      db.prepare(
        `UPDATE consultations
         SET general_doctor_id = ?, general_doctor_name = ?, updated_at = ?
         WHERE appointment_id = ?`
      ).run(actor.staffId, actor.displayName, now, nextPatient.id);
    } else {
      db.prepare(`UPDATE appointments SET status = ?, version = version + 1, updated_at = ? WHERE id = ?`).run(
        targetStatus,
        now,
        nextPatient.id
      );
    }

    appendAuditLog({
      actorId: actor.staffId,
      actorRole: actor.role,
      departmentId: nextPatient.departmentId,
      shiftId: actor.shiftId,
      action: 'QUEUE_ADVANCED',
      entityType: 'APPOINTMENT',
      entityId: nextPatient.bookingRef,
      summary: `Called queue token ${nextPatient.queueNumber || nextPatient.bookingRef} (${nextPatient.acuity || 'ROUTINE'}) -> ${targetStatus}`,
    });

    const updated = db.prepare('SELECT * FROM appointments WHERE id = ?').get(nextPatient.id) as Record<string, unknown>;
    res.json({ called: mapAppointmentRow(updated) });
  });

  app.post('/api/clinic/consultation/claim', (req, res) => {
    const actor = getStaffActor(req);
    if (!actor.isOnShift || (actor.role !== 'GENERAL_DOCTOR' && actor.role !== 'SPECIALIST' && actor.role !== 'OPD_SUPERVISOR')) {
      res.status(403).json({ error: 'Only an on-shift doctor can claim an eligible patient.' });
      return;
    }

    const appointmentId = String(req.body?.appointmentId || '').trim();
    const row = db.prepare('SELECT * FROM appointments WHERE id = ?').get(appointmentId) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Patient appointment not found.' });
      return;
    }
    const appt = mapAppointmentRow(row);
    if (appt.status !== 'READY_FOR_DOCTOR' && appt.status !== 'WITH_DOCTOR') {
      res.status(400).json({ error: 'Patient must complete triage before being claimed for consultation.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE appointments
       SET status = 'WITH_DOCTOR', claimed_by_doctor_id = ?, claimed_by_doctor_name = ?, version = version + 1, updated_at = ?
       WHERE id = ?`
    ).run(actor.staffId, actor.displayName, now, appointmentId);

    db.prepare(
      `UPDATE consultations
       SET general_doctor_id = ?, general_doctor_name = ?, updated_at = ?
       WHERE appointment_id = ?`
    ).run(actor.staffId, actor.displayName, now, appointmentId);

    appendAuditLog({
      actorId: actor.staffId,
      actorRole: actor.role,
      departmentId: appt.departmentId,
      shiftId: actor.shiftId,
      action: 'PATIENT_CLAIMED',
      entityType: 'APPOINTMENT',
      entityId: appt.bookingRef,
      summary: `On-shift clinician ${actor.displayName} claimed token ${appt.queueNumber || appt.bookingRef}`,
    });

    const updated = db.prepare('SELECT * FROM appointments WHERE id = ?').get(appointmentId) as Record<string, unknown>;
    res.json({ appointment: mapAppointmentRow(updated) });
  });

  app.post('/api/clinic/consultation/save', (req, res) => {
    const actor = getStaffActor(req);
    if (actor.role !== 'GENERAL_DOCTOR' && actor.role !== 'SPECIALIST' && actor.role !== 'OPD_SUPERVISOR') {
      res.status(403).json({ error: 'Only clinicians can save consultation notes and outcomes.' });
      return;
    }

    const body = req.body ?? {};
    const appointmentId = String(body.appointmentId || '').trim();
    const clinicalNotes = String(body.clinicalNotes || '').trim();
    const provisionalDiagnosis = String(body.provisionalDiagnosis || '').trim();
    const icd10Code = String(body.icd10Code || '').trim();
    const icd10Label = String(body.icd10Label || '').trim();
    const visitOutcome = body.visitOutcome as VisitOutcome;
    const diagnosticHandoffRef = String(body.diagnosticHandoffRef || '').trim();
    const prescriptionHandoffRef = String(body.prescriptionHandoffRef || '').trim();
    const expectedVersion = body.expectedVersion !== undefined ? Number(body.expectedVersion) : undefined;

    if (!appointmentId || !provisionalDiagnosis || !['ROUTINE_COMPLETE', 'SPECIALIST_REFERRAL', 'ADMISSION_REQUEST'].includes(visitOutcome)) {
      res.status(400).json({ error: 'Provisional diagnosis and valid visit outcome are required.' });
      return;
    }

    const conRow = db.prepare('SELECT * FROM consultations WHERE appointment_id = ?').get(appointmentId) as
      | Record<string, unknown>
      | undefined;
    const apptRow = db.prepare('SELECT * FROM appointments WHERE id = ?').get(appointmentId) as
      | Record<string, unknown>
      | undefined;

    if (!conRow || !apptRow) {
      res.status(404).json({ error: 'Consultation or appointment record not found.' });
      return;
    }

    const appt = mapAppointmentRow(apptRow);
    const con = mapConsultationRow(conRow);
    if (expectedVersion !== undefined && con.version !== expectedVersion) {
      res.status(409).json({
        error: 'Consultation version conflict: server has a newer update.',
        serverRecord: con,
      });
      return;
    }

    const now = new Date().toISOString();
    const nextApptStatus = visitOutcome === 'ROUTINE_COMPLETE' ? 'COMPLETED' : 'ESCALATED';

    db.prepare(
      `UPDATE consultations
       SET general_doctor_id = COALESCE(general_doctor_id, ?),
           general_doctor_name = COALESCE(general_doctor_name, ?),
           clinical_notes = ?,
           provisional_diagnosis = ?,
           icd10_code = ?,
           icd10_label = ?,
           visit_outcome = ?,
           diagnostic_handoff_ref = ?,
           prescription_handoff_ref = ?,
           version = version + 1,
           updated_at = ?
       WHERE appointment_id = ?`
    ).run(
      actor.staffId,
      actor.displayName,
      clinicalNotes,
      provisionalDiagnosis,
      icd10Code,
      icd10Label,
      visitOutcome,
      diagnosticHandoffRef,
      prescriptionHandoffRef,
      now,
      appointmentId
    );

    db.prepare(`UPDATE appointments SET status = ?, version = version + 1, updated_at = ? WHERE id = ?`).run(
      nextApptStatus,
      now,
      appointmentId
    );

    appendAuditLog({
      actorId: actor.staffId,
      actorRole: actor.role,
      departmentId: appt.departmentId,
      shiftId: actor.shiftId,
      action: 'CONSULTATION_SAVED',
      entityType: 'CONSULTATION',
      entityId: con.id,
      summary: `Saved consultation outcome=${visitOutcome} for ${appt.bookingRef} (notes redacted from audit log)`,
    });

    const updatedCon = db.prepare('SELECT * FROM consultations WHERE appointment_id = ?').get(appointmentId) as Record<string, unknown>;
    const updatedAppt = db.prepare('SELECT * FROM appointments WHERE id = ?').get(appointmentId) as Record<string, unknown>;
    res.json({
      consultation: mapConsultationRow(updatedCon),
      appointment: mapAppointmentRow(updatedAppt),
    });
  });

  app.post('/api/clinic/referrals', (req, res) => {
    const actor = getStaffActor(req);
    const body = req.body ?? {};
    const consultationId = String(body.consultationId || '').trim();
    const appointmentId = String(body.appointmentId || '').trim();
    const specialty = String(body.specialty || '').trim();
    const reason = String(body.reason || '').trim();
    const urgency = (['ROUTINE', 'URGENT', 'EMERGENCY'].includes(body.urgency) ? body.urgency : 'URGENT') as AcuityLevel;
    const provisionalDiagnosis = String(body.provisionalDiagnosis || '').trim();
    const diagnosticOrderRefs = String(body.diagnosticOrderRefs || '').trim();
    const isSurgicalBooking = Boolean(body.isSurgicalBooking);
    const requiresHighRiskApproval = Boolean(body.requiresHighRiskApproval) || isSurgicalBooking;
    const timeoutSeconds = Math.max(15, Math.min(7200, Number(body.timeoutSeconds || 300)));

    if (!consultationId || !appointmentId || !specialty || !reason || !provisionalDiagnosis) {
      res.status(400).json({ error: 'Specialty, reason, and provisional diagnosis are required.' });
      return;
    }

    const apptRow = db.prepare('SELECT * FROM appointments WHERE id = ?').get(appointmentId) as
      | Record<string, unknown>
      | undefined;
    if (!apptRow) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    const appt = mapAppointmentRow(apptRow);

    const onCallSpecialist = lookupActiveOnCallSpecialist(specialty);
    const routingMode = onCallSpecialist ? 'ON_CALL_SPECIALIST' : 'SPECIALTY_CLINIC_QUEUE_FALLBACK';
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + timeoutSeconds * 1000).toISOString();
    const id = `REF-2026-${Math.floor(100 + Math.random() * 900)}`;

    const timeline = [
      {
        status: 'PENDING_SPECIALIST',
        timestamp: now,
        actor: actor.displayName,
        note: onCallSpecialist
          ? `Routed via Track 1 On-Call Adapter to ${onCallSpecialist.displayName}`
          : `No active on-call specialist for ${specialty}; placed in Specialty Clinic Queue Fallback`,
      },
    ];

    db.prepare(
      `INSERT INTO specialist_referrals (
        id, consultation_id, appointment_id, mrn_ref, patient_name, specialty, reason, urgency,
        provisional_diagnosis, diagnostic_order_refs, assigned_specialist_id, assigned_specialist_name,
        routing_mode, status, decline_reason, requires_high_risk_approval, is_surgical_booking,
        approval_reviewer_id, approval_reviewer_name, approval_timestamp, approval_audit_note,
        timeout_seconds, expires_at, timeout_alert_acknowledged, timeline_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_SPECIALIST', NULL, ?, ?, NULL, NULL, NULL, NULL, ?, ?, 0, ?, ?, ?)`
    ).run(
      id,
      consultationId,
      appointmentId,
      appt.mrnRef,
      appt.patientName,
      specialty,
      reason,
      urgency,
      provisionalDiagnosis,
      diagnosticOrderRefs,
      onCallSpecialist?.staffId ?? null,
      onCallSpecialist?.displayName ?? `${specialty} Clinic Queue`,
      routingMode,
      requiresHighRiskApproval ? 1 : 0,
      isSurgicalBooking ? 1 : 0,
      timeoutSeconds,
      expiresAt,
      JSON.stringify(timeline),
      now,
      now
    );

    db.prepare(
      `UPDATE consultations
       SET specialist_id = ?, specialist_name = ?, referral_status = 'PENDING_SPECIALIST', updated_at = ?
       WHERE id = ?`
    ).run(onCallSpecialist?.staffId ?? null, onCallSpecialist?.displayName ?? `${specialty} Queue`, now, consultationId);

    appendAuditLog({
      actorId: actor.staffId,
      actorRole: actor.role,
      departmentId: appt.departmentId,
      shiftId: actor.shiftId,
      action: 'REFERRAL_CREATED',
      entityType: 'SPECIALIST_REFERRAL',
      entityId: id,
      summary: `Referral to ${specialty} (${routingMode}), timeout=${timeoutSeconds}s`,
    });

    const created = db.prepare('SELECT * FROM specialist_referrals WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json({ referral: mapReferralRow(created) });
  });

  app.post('/api/clinic/referrals/:id/respond', (req, res) => {
    const actor = getStaffActor(req);
    if (actor.role !== 'SPECIALIST' && actor.role !== 'OPD_SUPERVISOR') {
      res.status(403).json({ error: 'Only a Specialist or OPD Supervisor can accept, decline, or sign off referrals.' });
      return;
    }

    const id = req.params.id;
    const action = String(req.body?.action || '').toUpperCase(); // ACCEPT, DECLINE, COMPLETE
    const declineReason = String(req.body?.declineReason || '').trim();
    const approvalAuditNote = String(req.body?.approvalAuditNote || '').trim();

    const row = db.prepare('SELECT * FROM specialist_referrals WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Referral not found.' });
      return;
    }
    const ref = mapReferralRow(row);
    const now = new Date().toISOString();
    const timeline = [...ref.timeline];

    if (action === 'DECLINE') {
      if (declineReason.length < 4) {
        res.status(400).json({ error: 'A clear reason is required when declining a referral.' });
        return;
      }
      timeline.push({
        status: 'DECLINED',
        timestamp: now,
        actor: actor.displayName,
        note: `Declined: ${declineReason}`,
      });
      db.prepare(
        `UPDATE specialist_referrals
         SET status = 'DECLINED', decline_reason = ?, timeline_json = ?, updated_at = ?
         WHERE id = ?`
      ).run(declineReason, JSON.stringify(timeline), now, id);
      db.prepare(`UPDATE consultations SET referral_status = 'DECLINED', updated_at = ? WHERE id = ?`).run(
        now,
        ref.consultationId
      );
      appendAuditLog({
        actorId: actor.staffId,
        actorRole: actor.role,
        departmentId: actor.departmentId,
        shiftId: actor.shiftId,
        action: 'REFERRAL_DECLINED',
        entityType: 'SPECIALIST_REFERRAL',
        entityId: id,
        summary: `Specialist declined referral (${declineReason})`,
      });
    } else if (action === 'ACCEPT') {
      timeline.push({
        status: 'ACCEPTED',
        timestamp: now,
        actor: actor.displayName,
        note: `Accepted for specialist evaluation by ${actor.displayName}`,
      });
      db.prepare(
        `UPDATE specialist_referrals
         SET status = 'ACCEPTED', assigned_specialist_id = ?, assigned_specialist_name = ?, timeline_json = ?, updated_at = ?
         WHERE id = ?`
      ).run(actor.staffId, actor.displayName, JSON.stringify(timeline), now, id);
      db.prepare(`UPDATE consultations SET referral_status = 'ACCEPTED', updated_at = ? WHERE id = ?`).run(
        now,
        ref.consultationId
      );
      appendAuditLog({
        actorId: actor.staffId,
        actorRole: actor.role,
        departmentId: actor.departmentId,
        shiftId: actor.shiftId,
        action: 'REFERRAL_ACCEPTED',
        entityType: 'SPECIALIST_REFERRAL',
        entityId: id,
        summary: `Specialist ${actor.displayName} accepted referral`,
      });
    } else if (action === 'COMPLETE') {
      if ((ref.requiresHighRiskApproval || ref.isSurgicalBooking) && approvalAuditNote.length < 5) {
        res.status(400).json({
          error: 'Surgical bookings and high-risk plans require an explicit specialist approval audit note.',
        });
        return;
      }
      timeline.push({
        status: 'COMPLETED',
        timestamp: now,
        actor: actor.displayName,
        note:
          ref.requiresHighRiskApproval || ref.isSurgicalBooking
            ? `Specialist Sign-Off Approved: ${approvalAuditNote}`
            : `Specialist review completed by ${actor.displayName}`,
      });
      db.prepare(
        `UPDATE specialist_referrals
         SET status = 'COMPLETED',
             approval_reviewer_id = ?,
             approval_reviewer_name = ?,
             approval_timestamp = ?,
             approval_audit_note = ?,
             timeline_json = ?,
             updated_at = ?
         WHERE id = ?`
      ).run(
        actor.staffId,
        actor.displayName,
        now,
        approvalAuditNote || 'Standard specialist review complete',
        JSON.stringify(timeline),
        now,
        id
      );
      db.prepare(`UPDATE consultations SET referral_status = 'COMPLETED', updated_at = ? WHERE id = ?`).run(
        now,
        ref.consultationId
      );
      db.prepare(`UPDATE appointments SET status = 'COMPLETED', updated_at = ? WHERE id = ?`).run(
        now,
        ref.appointmentId
      );
      appendAuditLog({
        actorId: actor.staffId,
        actorRole: actor.role,
        departmentId: actor.departmentId,
        shiftId: actor.shiftId,
        action: 'SPECIALIST_SIGNOFF',
        entityType: 'SPECIALIST_REFERRAL',
        entityId: id,
        summary: `Specialist completed/signed off referral (${ref.isSurgicalBooking ? 'Surgical Booking' : 'Standard/High-Risk'})`,
      });
    } else {
      res.status(400).json({ error: 'Unsupported referral action.' });
      return;
    }

    const updated = db.prepare('SELECT * FROM specialist_referrals WHERE id = ?').get(id) as Record<string, unknown>;
    res.json({ referral: mapReferralRow(updated) });
  });

  app.post('/api/clinic/referrals/:id/reassign', (req, res) => {
    const actor = getStaffActor(req);
    if (actor.role !== 'GENERAL_DOCTOR' && actor.role !== 'SPECIALIST' && actor.role !== 'OPD_SUPERVISOR') {
      res.status(403).json({ error: 'Clinician confirmation is required to reassign an expired referral.' });
      return;
    }

    const id = req.params.id;
    const confirmedByClinician = Boolean(req.body?.confirmedByClinician);
    const targetName = String(req.body?.targetName || '').trim();
    const note = String(req.body?.note || '').trim();

    if (!confirmedByClinician || !targetName || note.length < 4) {
      res.status(400).json({ error: 'Explicit clinician confirmation, target queue/specialist, and reason are required.' });
      return;
    }

    const row = db.prepare('SELECT * FROM specialist_referrals WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Referral not found.' });
      return;
    }
    const ref = mapReferralRow(row);
    const now = new Date().toISOString();
    const newExpiry = new Date(Date.now() + ref.timeoutSeconds * 1000).toISOString();
    const timeline = [
      ...ref.timeline,
      {
        status: 'REASSIGNED_WITH_CONFIRMATION',
        timestamp: now,
        actor: actor.displayName,
        note: `Clinician-confirmed reassignment to ${targetName}: ${note}`,
      },
    ];

    db.prepare(
      `UPDATE specialist_referrals
       SET assigned_specialist_name = ?,
           routing_mode = 'SPECIALTY_CLINIC_QUEUE_FALLBACK',
           status = 'PENDING_SPECIALIST',
           expires_at = ?,
           timeout_alert_acknowledged = 1,
           timeline_json = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(targetName, newExpiry, JSON.stringify(timeline), now, id);

    appendAuditLog({
      actorId: actor.staffId,
      actorRole: actor.role,
      departmentId: actor.departmentId,
      shiftId: actor.shiftId,
      action: 'REFERRAL_REASSIGNED',
      entityType: 'SPECIALIST_REFERRAL',
      entityId: id,
      summary: `Clinician-confirmed reassignment to ${targetName} after timeout alert`,
    });

    const updated = db.prepare('SELECT * FROM specialist_referrals WHERE id = ?').get(id) as Record<string, unknown>;
    res.json({ referral: mapReferralRow(updated) });
  });

  // ============================================================================
  // TRACK 3 INPATIENT ADMISSION HANDOFF ADAPTER
  // ============================================================================

  app.post('/api/adapters/track3/admissions', (req, res) => {
    const actor = getStaffActor(req);
    if (actor.role !== 'GENERAL_DOCTOR' && actor.role !== 'SPECIALIST' && actor.role !== 'OPD_SUPERVISOR') {
      res.status(403).json({ error: 'Only authorized clinicians can send inpatient admission handoffs.' });
      return;
    }

    const body = req.body ?? {};
    const consultationId = String(body.consultationId || '').trim();
    const appointmentId = String(body.appointmentId || '').trim();
    const provisionalDiagnosis = String(body.provisionalDiagnosis || '').trim();
    const vitalsSummary = String(body.vitalsSummary || '').trim();
    const urgency = (['ROUTINE', 'URGENT', 'EMERGENCY'].includes(body.urgency) ? body.urgency : 'URGENT') as AcuityLevel;

    if (!consultationId || !appointmentId || !provisionalDiagnosis || !vitalsSummary) {
      res.status(400).json({ error: 'Provisional diagnosis and relevant vitals summary are required for Track 3 handoff.' });
      return;
    }

    const apptRow = db.prepare('SELECT * FROM appointments WHERE id = ?').get(appointmentId) as
      | Record<string, unknown>
      | undefined;
    if (!apptRow) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    const appt = mapAppointmentRow(apptRow);
    const id = `ADM-TRK3-${Date.now()}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO admission_handoffs (
        id, consultation_id, appointment_id, mrn_ref, patient_name,
        provisional_diagnosis, vitals_summary, urgency, requesting_clinician_id,
        requesting_clinician_name, handoff_status, adapter_target, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SENT_TO_INPATIENT', 'TRACK3_INPATIENT_ADAPTER_DEMO', ?, ?)`
    ).run(
      id,
      consultationId,
      appointmentId,
      appt.mrnRef,
      appt.patientName,
      provisionalDiagnosis,
      vitalsSummary,
      urgency,
      actor.staffId,
      actor.displayName,
      now,
      now
    );

    db.prepare(`UPDATE appointments SET status = 'ESCALATED', updated_at = ? WHERE id = ?`).run(now, appointmentId);

    appendAuditLog({
      actorId: actor.staffId,
      actorRole: actor.role,
      departmentId: appt.departmentId,
      shiftId: actor.shiftId,
      action: 'ADMISSION_HANDOFF_SENT',
      entityType: 'ADMISSION_HANDOFF',
      entityId: id,
      summary: `Sent inpatient admission request via Track 3 adapter (${urgency}) for ${appt.mrnRef || appt.bookingRef}`,
    });

    const created = db.prepare('SELECT * FROM admission_handoffs WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json({ admission: mapAdmissionRow(created) });
  });

  app.get('/api/audit', (_req, res) => {
    const logs = db
      .prepare('SELECT * FROM track1_audit_log ORDER BY timestamp DESC LIMIT 150')
      .all()
      .map((r) => mapAuditRow(r as Record<string, unknown>));
    res.json({ auditLogs: logs });
  });

  return app;
}

async function startServer() {
  const app = createApiApp();

  // ============================================================================
  // VITE / STATIC SPA SERVING
  // ============================================================================
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Santé Plus Clinic Care OPD server listening on http://0.0.0.0:${PORT}`);
  });
}

if (process.env.OPD_NO_LISTEN !== '1') {
  startServer();
}


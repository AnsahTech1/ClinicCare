import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type DocumentData,
  type QuerySnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  apiRequest,
  db,
  isApiBaseConfigured,
  isFirebaseConfigured,
  reportSnapshotMetadata,
  storage,
} from '../lib/firebase';
import type { SemanticBadgeTone } from '../types/rbac';

// ============================================================================
// SHARED ERROR & FIRESTORE HELPERS
// ============================================================================

export class WardLockedForbiddenError extends Error {
  public readonly status = 403;
  public readonly code = 'permission-denied';

  constructor(
    message = '403 Forbidden: Firestore Security Rules blocked access outside your assigned demographic ward or active shift.'
  ) {
    super(message);
    this.name = 'WardLockedForbiddenError';
  }
}

export function isWardLockedError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof WardLockedForbiddenError) return true;
  if (typeof err === 'object') {
    const record = err as { code?: string; status?: number; message?: string };
    if (record.code === 'permission-denied' || record.status === 403) return true;
    if (
      typeof record.message === 'string' &&
      (record.message.toLowerCase().includes('permission-denied') ||
        record.message.toLowerCase().includes('missing or insufficient permissions') ||
        record.message.includes('403'))
    ) {
      return true;
    }
  }
  return false;
}

export function normalizeServiceError(err: unknown, fallbackMessage: string): Error {
  if (isWardLockedError(err)) {
    const msg = err instanceof Error ? err.message : fallbackMessage;
    return new WardLockedForbiddenError(msg);
  }
  if (err instanceof Error) return err;
  return new Error(fallbackMessage);
}

function requireFirestore() {
  if (!isFirebaseConfigured || !db) {
    throw new Error(
      'Firebase is not configured. Add VITE_FIREBASE_* keys to .env to connect to live Firestore.'
    );
  }
  return db;
}

function requireStorage() {
  if (!isFirebaseConfigured || !storage) {
    throw new Error(
      'Firebase Storage is not configured. Add VITE_FIREBASE_STORAGE_BUCKET to .env.'
    );
  }
  return storage;
}

function formatNowTimeLabel(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatNowDateStamp(): string {
  const now = new Date();
  const datePart = now.toISOString().slice(0, 10);
  const timePart = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return `${datePart} ${timePart}`;
}

function mapSnapshotDocs<T>(
  snapshot: QuerySnapshot<DocumentData>,
  mapper: (id: string, data: DocumentData) => T
): T[] {
  return snapshot.docs.map((docSnap) => mapper(docSnap.id, docSnap.data()));
}

async function uploadToClinicStorage(path: string, file: File): Promise<string> {
  const storageInstance = requireStorage();
  const storageRef = ref(storageInstance, path);
  const result = await uploadBytes(storageRef, file, {
    contentType: file.type || 'application/octet-stream',
  });
  return getDownloadURL(result.ref);
}

// ============================================================================
// DOMAIN TYPES & PURE CLINICAL / DEMOGRAPHIC CONSTANTS
// ============================================================================

export type BiologicalSex = 'Female' | 'Male' | 'Intersex';

export type BloodGroup = 'O+' | 'O-' | 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'Unknown';

export type VerificationDocType = 'National ID' | 'Birth Certificate' | 'Passport';

export type AdmissionDocKey =
  | 'admission_slip'
  | 'identity_doc'
  | 'informed_consent'
  | 'insurance_guarantee'
  | 'guardian_consent';

export interface AdmissionDocumentItem {
  key: AdmissionDocKey;
  code: string;
  label: string;
  verified: boolean;
  uploadedFileName: string | null;
  uploadedFileUrl?: string | null;
  verifiedAt: string | null;
  verifiedBy: string | null;
}

export interface PatientRecord {
  id: string;
  uid?: string | null;
  email?: string | null;
  tempId: string;
  permanentMrn: string | null;
  identityLocked: boolean;
  identityVerifiedAt: string | null;
  identityVerifiedBy: string | null;
  verificationDocType: VerificationDocType | null;
  verificationDocNumber: string | null;
  fullName: string;
  dob: string;
  biologicalSex: BiologicalSex;
  bloodGroup: BloodGroup;
  phone: string;
  address: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  allergies: string[];
  wardAssignment: string;
  bedAssignment: string | null;
  admittingDoctor: string;
  statusLabel: string;
  statusTone: SemanticBadgeTone;
  registeredAt: string;
  guardianName: string;
  guardianIdUploaded: boolean;
  guardianSignatureCaptured: boolean;
  documents: Record<AdmissionDocKey, AdmissionDocumentItem>;
}

export interface PublicRegistrationPayload {
  uid?: string;
  email?: string;
  fullName: string;
  dob: string;
  biologicalSex: BiologicalSex;
  bloodGroup: BloodGroup;
  phone: string;
  address: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
}

export interface VerifyMrnPayload {
  patientId: string;
  verificationDocType: VerificationDocType;
  verificationDocNumber: string;
  legalName: string;
  dob: string;
  biologicalSex: BiologicalSex;
  bloodGroup: BloodGroup;
  verifierName: string;
}

export interface ThermalWristbandPayload {
  hospitalName: string;
  patientName: string;
  displayMrn: string;
  isTemporaryId: boolean;
  ageYears: number;
  biologicalSex: BiologicalSex;
  bloodGroup: BloodGroup;
  wardAndBed: string;
  allergies: string[];
  printedAt: string;
}

export function buildDefaultDocuments(
  overrides?: Partial<Record<AdmissionDocKey, Partial<AdmissionDocumentItem>>>
): Record<AdmissionDocKey, AdmissionDocumentItem> {
  const base: Record<AdmissionDocKey, AdmissionDocumentItem> = {
    admission_slip: {
      key: 'admission_slip',
      code: 'a',
      label: 'Physician Admission Authorization Slip',
      verified: false,
      uploadedFileName: null,
      uploadedFileUrl: null,
      verifiedAt: null,
      verifiedBy: null,
    },
    identity_doc: {
      key: 'identity_doc',
      code: 'b',
      label: 'National ID / Passport / Birth Certificate',
      verified: false,
      uploadedFileName: null,
      uploadedFileUrl: null,
      verifiedAt: null,
      verifiedBy: null,
    },
    informed_consent: {
      key: 'informed_consent',
      code: 'c',
      label: 'Signed Informed Consent',
      verified: false,
      uploadedFileName: null,
      uploadedFileUrl: null,
      verifiedAt: null,
      verifiedBy: null,
    },
    insurance_guarantee: {
      key: 'insurance_guarantee',
      code: 'd',
      label: 'Insurance Guarantee / Financial Undertaking',
      verified: false,
      uploadedFileName: null,
      uploadedFileUrl: null,
      verifiedAt: null,
      verifiedBy: null,
    },
    guardian_consent: {
      key: 'guardian_consent',
      code: 'e',
      label: 'Parent/Guardian ID & Signed Consent',
      verified: false,
      uploadedFileName: null,
      uploadedFileUrl: null,
      verifiedAt: null,
      verifiedBy: null,
    },
  };

  if (!overrides) return base;

  (Object.keys(overrides) as AdmissionDocKey[]).forEach((key) => {
    const patch = overrides[key];
    if (patch) {
      base[key] = { ...base[key], ...patch };
    }
  });

  return base;
}

function hydratePatientRecord(id: string, data: DocumentData): PatientRecord {
  return {
    id,
    uid: (data.uid as string | null) ?? null,
    email: (data.email as string | null) ?? null,
    tempId: String(data.tempId ?? `TMP-${id.slice(0, 8).toUpperCase()}`),
    permanentMrn: (data.permanentMrn as string | null) ?? null,
    identityLocked: Boolean(data.identityLocked),
    identityVerifiedAt: (data.identityVerifiedAt as string | null) ?? null,
    identityVerifiedBy: (data.identityVerifiedBy as string | null) ?? null,
    verificationDocType: (data.verificationDocType as VerificationDocType | null) ?? null,
    verificationDocNumber: (data.verificationDocNumber as string | null) ?? null,
    fullName: String(data.fullName ?? 'Unnamed Patient'),
    dob: String(data.dob ?? '2000-01-01'),
    biologicalSex: (data.biologicalSex as BiologicalSex) ?? 'Female',
    bloodGroup: (data.bloodGroup as BloodGroup) ?? 'Unknown',
    phone: String(data.phone ?? ''),
    address: String(data.address ?? ''),
    emergencyContactName: String(data.emergencyContactName ?? ''),
    emergencyContactPhone: String(data.emergencyContactPhone ?? ''),
    allergies: Array.isArray(data.allergies) ? (data.allergies as string[]) : [],
    wardAssignment: String(data.wardAssignment ?? 'OPD Intake'),
    bedAssignment: (data.bedAssignment as string | null) ?? null,
    admittingDoctor: String(data.admittingDoctor ?? 'Pending Desk Routing'),
    statusLabel: String(data.statusLabel ?? 'Pending'),
    statusTone: (data.statusTone as SemanticBadgeTone) ?? 'warning',
    registeredAt: String(data.registeredAt ?? new Date().toISOString()),
    guardianName: String(data.guardianName ?? ''),
    guardianIdUploaded: Boolean(data.guardianIdUploaded),
    guardianSignatureCaptured: Boolean(data.guardianSignatureCaptured),
    documents: buildDefaultDocuments(
      data.documents as Partial<Record<AdmissionDocKey, Partial<AdmissionDocumentItem>>> | undefined
    ),
  };
}

export function calculateAgeYears(dob: string): number {
  const birth = new Date(dob);
  if (Number.isNaN(birth.getTime())) return 0;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const monthDiff = today.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
    age -= 1;
  }
  return Math.max(0, age);
}

// ============================================================================
// MODULE 2: PATIENTS, REGISTRATION & RECEPTIONIST FRONT-DESK (FIRESTORE + STORAGE)
// ============================================================================

export async function createPatientPreRegistrationProfile(
  payload: PublicRegistrationPayload
): Promise<PatientRecord> {
  if (!payload.fullName.trim()) throw new Error('Full Name is required.');
  if (!payload.dob.trim()) throw new Error('Date of Birth is required.');
  if (!payload.phone.trim()) throw new Error('Phone Number is required.');
  if (!payload.address.trim()) throw new Error('Residential Address is required.');
  if (!payload.emergencyContactName.trim() || !payload.emergencyContactPhone.trim()) {
    throw new Error('Emergency Contact Name and Phone are required.');
  }

  const firestore = requireFirestore();
  const serial = Math.floor(1000 + Math.random() * 8999);
  const year = new Date().getFullYear();
  const tempId = `TMP-${year}-${serial}`;
  const isMinor = calculateAgeYears(payload.dob) < 18;
  const docId = payload.uid ? `pat-${payload.uid}` : `pat-${Date.now()}`;

  const record: PatientRecord = {
    id: docId,
    uid: payload.uid ?? null,
    email: payload.email ?? null,
    tempId,
    permanentMrn: null,
    identityLocked: false,
    identityVerifiedAt: null,
    identityVerifiedBy: null,
    verificationDocType: null,
    verificationDocNumber: null,
    fullName: payload.fullName.trim(),
    dob: payload.dob,
    biologicalSex: payload.biologicalSex,
    bloodGroup: payload.bloodGroup,
    phone: payload.phone.trim(),
    address: payload.address.trim(),
    emergencyContactName: payload.emergencyContactName.trim(),
    emergencyContactPhone: payload.emergencyContactPhone.trim(),
    allergies: [],
    wardAssignment: isMinor ? 'OPD Pediatric Pre-Registration' : 'OPD Pre-Registration',
    bedAssignment: null,
    admittingDoctor: 'Pending Desk Routing',
    statusLabel: 'Pending',
    statusTone: 'warning',
    registeredAt: new Date().toISOString(),
    guardianName: isMinor ? payload.emergencyContactName.trim() : '',
    guardianIdUploaded: false,
    guardianSignatureCaptured: false,
    documents: buildDefaultDocuments(),
  };

  try {
    await setDoc(doc(firestore, 'patients', docId), {
      ...record,
      updatedAt: serverTimestamp(),
    });
    return record;
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to save patient pre-registration profile.');
  }
}

export function subscribePatients(
  onData: (patients: PatientRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!isFirebaseConfigured || !db) {
    onData([]);
    return () => {};
  }

  const q = query(collection(db, 'patients'), orderBy('registeredAt', 'desc'));
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      reportSnapshotMetadata('patients', snapshot.metadata);
      onData(mapSnapshotDocs(snapshot, hydratePatientRecord));
    },
    (err) => {
      onError?.(normalizeServiceError(err, 'Unable to stream patient directory.'));
    }
  );
}

export async function searchPatients(searchQuery: string): Promise<PatientRecord[]> {
  const firestore = requireFirestore();
  try {
    const snapshot = await getDocs(collection(firestore, 'patients'));
    reportSnapshotMetadata('patients', snapshot.metadata);
    const records = mapSnapshotDocs(snapshot, hydratePatientRecord);
    const q = searchQuery.trim().toLowerCase();
    if (!q) return records;

    return records.filter((p) => {
      const mrnMatch = p.permanentMrn?.toLowerCase().includes(q) ?? false;
      const tempMatch = p.tempId.toLowerCase().includes(q);
      const nameMatch = p.fullName.toLowerCase().includes(q);
      const phoneMatch = p.phone.replace(/\s+/g, '').toLowerCase().includes(q.replace(/\s+/g, ''));
      return mrnMatch || tempMatch || nameMatch || phoneMatch;
    });
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to search patient directory.');
  }
}

export async function getPatientByIdentifier(identifier: string): Promise<PatientRecord | null> {
  const firestore = requireFirestore();
  try {
    const q = identifier.trim().toLowerCase();
    if (!q) return null;

    const directSnap = await getDoc(doc(firestore, 'patients', identifier.trim()));
    if (directSnap.exists()) {
      return hydratePatientRecord(directSnap.id, directSnap.data());
    }

    const snapshot = await getDocs(collection(firestore, 'patients'));
    const records = mapSnapshotDocs(snapshot, hydratePatientRecord);
    return (
      records.find(
        (p) =>
          p.id.toLowerCase() === q ||
          p.uid?.toLowerCase() === q ||
          p.email?.toLowerCase() === q ||
          p.tempId.toLowerCase() === q ||
          (p.permanentMrn && p.permanentMrn.toLowerCase() === q)
      ) ?? null
    );
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to load patient record.');
  }
}

export async function verifyAndLockPatientMrn(payload: VerifyMrnPayload): Promise<PatientRecord> {
  if (!payload.verificationDocNumber.trim()) {
    throw new Error('Enter the National ID, Birth Certificate, or Passport reference number.');
  }

  const firestore = requireFirestore();
  try {
    if (isApiBaseConfigured) {
      return await apiRequest<PatientRecord>(
        `/api/patients/${encodeURIComponent(payload.patientId)}/verify-mrn`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
    }

    const allSnap = await getDocs(collection(firestore, 'patients'));
    const allRecords = mapSnapshotDocs(allSnap, hydratePatientRecord);
    const existing = allRecords.find((p) => p.id === payload.patientId);
    if (!existing) throw new Error('Patient record not found.');
    if (existing.identityLocked && existing.permanentMrn) return existing;

    const year = new Date().getFullYear();
    const prefix = `CC-${year}-`;
    const verifiedNums = allRecords
      .map((r) => r.permanentMrn)
      .filter((mrn): mrn is string => Boolean(mrn && mrn.startsWith(prefix)))
      .map((mrn) => parseInt(mrn.replace(prefix, ''), 10))
      .filter((n) => !Number.isNaN(n));
    const nextSeq = verifiedNums.length > 0 ? Math.max(...verifiedNums) + 1 : 41;
    const permanentMrn = `${prefix}${String(nextSeq).padStart(4, '0')}`;
    const nowIso = new Date().toISOString();

    const updated: PatientRecord = {
      ...existing,
      permanentMrn,
      identityLocked: true,
      identityVerifiedAt: nowIso,
      identityVerifiedBy: payload.verifierName,
      verificationDocType: payload.verificationDocType,
      verificationDocNumber: payload.verificationDocNumber.trim().toUpperCase(),
      fullName: payload.legalName.trim() || existing.fullName,
      dob: payload.dob || existing.dob,
      biologicalSex: payload.biologicalSex,
      bloodGroup: payload.bloodGroup,
      statusLabel: existing.bedAssignment ? 'Assigned Ward & Bed' : 'Synced',
      statusTone: existing.bedAssignment ? 'info' : 'success',
      documents: {
        ...existing.documents,
        identity_doc: {
          ...existing.documents.identity_doc,
          verified: true,
          uploadedFileName:
            existing.documents.identity_doc.uploadedFileName ??
            `${payload.verificationDocType.toLowerCase().replace(/\s+/g, '_')}_${permanentMrn}.pdf`,
          verifiedAt: nowIso,
          verifiedBy: payload.verifierName,
        },
      },
    };

    await updateDoc(doc(firestore, 'patients', existing.id), {
      permanentMrn: updated.permanentMrn,
      identityLocked: true,
      identityVerifiedAt: updated.identityVerifiedAt,
      identityVerifiedBy: updated.identityVerifiedBy,
      verificationDocType: updated.verificationDocType,
      verificationDocNumber: updated.verificationDocNumber,
      fullName: updated.fullName,
      dob: updated.dob,
      biologicalSex: updated.biologicalSex,
      bloodGroup: updated.bloodGroup,
      statusLabel: updated.statusLabel,
      statusTone: updated.statusTone,
      documents: updated.documents,
      updatedAt: serverTimestamp(),
    });

    await addDoc(collection(firestore, 'audit_logs'), {
      timestamp: formatNowDateStamp(),
      staffName: payload.verifierName,
      staffId: payload.verifierName,
      role: 'Receptionist',
      assignedWard: existing.wardAssignment,
      targetPatientMrn: permanentMrn,
      actionPerformed: `Identity Verified & Permanent MRN ${permanentMrn} Locked`,
      terminalDeviceId: 'DESK-RECEPTION-01',
      is_emergency_override: false,
      overrideJustification: null,
      createdAt: serverTimestamp(),
    });

    return updated;
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to verify identity and issue Permanent MRN.');
  }
}

export async function updateAdmissionDocumentStatus(
  patientId: string,
  docKey: AdmissionDocKey,
  verified: boolean,
  verifierName: string,
  uploadedFileName?: string | null,
  file?: File
): Promise<PatientRecord> {
  const firestore = requireFirestore();
  try {
    const patientRef = doc(firestore, 'patients', patientId);
    const snap = await getDoc(patientRef);
    if (!snap.exists()) throw new Error('Patient record not found.');

    const existing = hydratePatientRecord(snap.id, snap.data());
    const nowIso = new Date().toISOString();
    const currentDoc = existing.documents[docKey];
    const mrnOrTemp = existing.permanentMrn ?? existing.tempId;

    let uploadedFileUrl = currentDoc.uploadedFileUrl ?? null;
    let resolvedFileName =
      uploadedFileName !== undefined ? uploadedFileName : currentDoc.uploadedFileName;

    if (file) {
      const storagePath = `documents/${mrnOrTemp}/${docKey}_${Date.now()}_${file.name}`;
      uploadedFileUrl = await uploadToClinicStorage(storagePath, file);
      resolvedFileName = file.name;

      await addDoc(collection(firestore, 'documents_prints'), {
        recordType: 'document_upload',
        patientId: existing.id,
        mrn: mrnOrTemp,
        docKey,
        fileName: file.name,
        storagePath,
        downloadUrl: uploadedFileUrl,
        uploadedBy: verifierName,
        uploadedAt: nowIso,
        createdAt: serverTimestamp(),
      });
    }

    const updatedDoc: AdmissionDocumentItem = {
      ...currentDoc,
      verified,
      uploadedFileName: resolvedFileName,
      uploadedFileUrl,
      verifiedAt: verified ? nowIso : null,
      verifiedBy: verified ? verifierName : null,
    };

    const nextDocs = {
      ...existing.documents,
      [docKey]: updatedDoc,
    };

    await updateDoc(patientRef, {
      documents: nextDocs,
      updatedAt: serverTimestamp(),
    });

    return {
      ...existing,
      documents: nextDocs,
    };
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to update admission document verification.');
  }
}

export async function updateMinorGuardianGate(
  patientId: string,
  patch: {
    guardianName?: string;
    guardianIdUploaded?: boolean;
    guardianSignatureCaptured?: boolean;
  },
  verifierName: string
): Promise<PatientRecord> {
  const firestore = requireFirestore();
  try {
    const patientRef = doc(firestore, 'patients', patientId);
    const snap = await getDoc(patientRef);
    if (!snap.exists()) throw new Error('Patient record not found.');

    const existing = hydratePatientRecord(snap.id, snap.data());
    const guardianName =
      patch.guardianName !== undefined ? patch.guardianName : existing.guardianName;
    const guardianIdUploaded =
      patch.guardianIdUploaded !== undefined
        ? patch.guardianIdUploaded
        : existing.guardianIdUploaded;
    const guardianSignatureCaptured =
      patch.guardianSignatureCaptured !== undefined
        ? patch.guardianSignatureCaptured
        : existing.guardianSignatureCaptured;

    const isGuardianVerified = Boolean(
      guardianName.trim() && guardianIdUploaded && guardianSignatureCaptured
    );
    const nowIso = new Date().toISOString();

    const nextDocs: Record<AdmissionDocKey, AdmissionDocumentItem> = {
      ...existing.documents,
      guardian_consent: {
        ...existing.documents.guardian_consent,
        verified: isGuardianVerified,
        uploadedFileName: guardianIdUploaded
          ? existing.documents.guardian_consent.uploadedFileName ??
            `guardian_consent_${existing.permanentMrn ?? existing.tempId}.pdf`
          : null,
        verifiedAt: isGuardianVerified ? nowIso : null,
        verifiedBy: isGuardianVerified ? verifierName : null,
      },
    };

    await updateDoc(patientRef, {
      guardianName,
      guardianIdUploaded,
      guardianSignatureCaptured,
      documents: nextDocs,
      updatedAt: serverTimestamp(),
    });

    return {
      ...existing,
      guardianName,
      guardianIdUploaded,
      guardianSignatureCaptured,
      documents: nextDocs,
    };
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to update pediatric guardian verification.');
  }
}

export async function updatePatientAllergies(
  patientId: string,
  allergies: string[]
): Promise<PatientRecord> {
  const firestore = requireFirestore();
  try {
    const cleaned = allergies.map((a) => a.trim()).filter(Boolean);
    const patientRef = doc(firestore, 'patients', patientId);
    await updateDoc(patientRef, {
      allergies: cleaned,
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(patientRef);
    if (!snap.exists()) throw new Error('Patient record not found.');
    return hydratePatientRecord(snap.id, snap.data());
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to update patient allergy alert.');
  }
}

export async function getWristbandPayload(patientId: string): Promise<ThermalWristbandPayload> {
  const firestore = requireFirestore();
  try {
    const snap = await getDoc(doc(firestore, 'patients', patientId));
    if (!snap.exists()) throw new Error('Patient record not found for wristband printing.');
    const patient = hydratePatientRecord(snap.id, snap.data());

    const payload: ThermalWristbandPayload = {
      hospitalName: 'Clinic Care · Local Clinic',
      patientName: patient.fullName,
      displayMrn: patient.permanentMrn ?? patient.tempId,
      isTemporaryId: !patient.permanentMrn,
      ageYears: calculateAgeYears(patient.dob),
      biologicalSex: patient.biologicalSex,
      bloodGroup: patient.bloodGroup,
      wardAndBed: patient.bedAssignment
        ? `${patient.wardAssignment} · ${patient.bedAssignment}`
        : patient.wardAssignment,
      allergies: patient.allergies,
      printedAt: new Date().toLocaleString(),
    };

    await addDoc(collection(firestore, 'documents_prints'), {
      recordType: 'thermal_wristband',
      patientId: patient.id,
      mrn: payload.displayMrn,
      wardAndBed: payload.wardAndBed,
      printedAt: new Date().toISOString(),
      createdAt: serverTimestamp(),
    });

    return payload;
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to generate thermal wristband payload.');
  }
}

// ============================================================================
// MODULE 3: TRIAGE, GENERAL DOCTOR OPD & SPECIALIST ESCALATION
// ============================================================================

export type TriageAcuity = 'ROUTINE' | 'URGENT' | 'EMERGENCY';

export type ClinicalQueueStage = 'waiting_triage' | 'doctor_queue' | 'consult_completed';

export interface TriageVitalsRecord {
  bloodPressure: string;
  temperatureC: number;
  pulseBpm: number;
  weightKg: number;
  spo2Percent: number;
  recordedAt: string;
  recordedBy: string;
}

export interface HomeVitalPoint {
  dateLabel: string;
  systolic: number;
  diastolic: number;
  pulseBpm: number;
  spo2Percent: number;
  temperatureC: number;
  sourceNote: string;
}

export interface ConsultDiagnosis {
  id: string;
  icd10Code: string;
  description: string;
  notes: string;
  loggedAt: string;
  loggedBy: string;
}

export interface ConsultPrescription {
  id: string;
  drugName: string;
  dosage: string;
  frequency: string;
  duration: string;
  orderedAt: string;
  orderedBy: string;
}

export interface DiagnosticOrderItem {
  id: string;
  testName: string;
  category: 'Lab' | 'Radiology';
  priority: 'Routine' | 'STAT';
  orderedAt: string;
  orderedBy: string;
}

export interface InpatientAdmissionRequest {
  requested: boolean;
  targetWard: string;
  reason: string;
  requestedAt: string;
  requestedBy: string;
}

export interface ClinicalEncounter {
  patientId: string;
  patientName: string;
  mrnOrTempId: string;
  ageYears: number;
  biologicalSex: BiologicalSex;
  bloodGroup: BloodGroup;
  allergies: string[];
  arrivalTime: string;
  chiefComplaint: string;
  highRiskMaternity: boolean;
  queueStage: ClinicalQueueStage;
  acuity: TriageAcuity | null;
  pinnedTop: boolean;
  triageVitals: TriageVitalsRecord | null;
  verifiedMedicalHistory: string[];
  homeVitalsSeries: HomeVitalPoint[];
  diagnoses: ConsultDiagnosis[];
  prescriptions: ConsultPrescription[];
  diagnosticOrders: DiagnosticOrderItem[];
  admissionRequest: InpatientAdmissionRequest | null;
}

export interface OnCallSpecialistProfile {
  id: string;
  fullName: string;
  specialty: string;
  tier: 'Primary' | 'Backup';
  slaMinutes: number;
  remainingSlaMinutes: number;
  availableNow: boolean;
  location: string;
}

export type SpecialistReferralStatus =
  | 'Pending'
  | 'Accepted'
  | 'Co-Managing'
  | 'Surgery Authorized';

export interface SurgicalAuthorization {
  procedureName: string;
  priority: 'Elective' | 'Urgent' | 'Emergency STAT';
  theaterSlot: string;
  authorizedAt: string;
  authorizedBy: string;
}

export interface SpecialistReferral {
  id: string;
  patientId: string;
  patientName: string;
  mrnOrTempId: string;
  ageYears: number;
  biologicalSex: BiologicalSex;
  allergies: string[];
  acuity: TriageAcuity;
  referringDoctor: string;
  targetSpecialistId: string;
  targetSpecialistName: string;
  targetSpecialty: string;
  tier: 'Primary' | 'Backup';
  slaMinutes: number;
  slaRemainingMinutes: number;
  referralReason: string;
  attachedDiagnostics: string[];
  triageVitalsSnapshot: TriageVitalsRecord | null;
  status: SpecialistReferralStatus;
  submittedAt: string;
  acceptedAt: string | null;
  coManagementPlan: string | null;
  surgicalAuthorization: SurgicalAuthorization | null;
}

export const ICD10_QUICK_CATALOG: Array<{ code: string; description: string }> = [
  { code: 'J06.9', description: 'Acute upper respiratory infection, unspecified' },
  { code: 'I10', description: 'Essential (primary) hypertension' },
  { code: 'B54', description: 'Unspecified malaria' },
  { code: 'O14.9', description: 'Pre-eclampsia, unspecified' },
  { code: 'R07.9', description: 'Chest pain, unspecified' },
  { code: 'J18.9', description: 'Pneumonia, unspecified organism' },
  { code: 'E11.9', description: 'Type 2 diabetes mellitus without complications' },
  { code: 'K52.9', description: 'Noninfective gastroenteritis and colitis' },
];

export const DIAGNOSTIC_ORDER_CATALOG: Array<{
  testName: string;
  category: 'Lab' | 'Radiology';
  defaultPriority: 'Routine' | 'STAT';
}> = [
  { testName: 'Complete Blood Count (CBC)', category: 'Lab', defaultPriority: 'Routine' },
  { testName: 'Troponin-I Quantitative (STAT)', category: 'Lab', defaultPriority: 'STAT' },
  { testName: 'Basic Metabolic Panel (BMP)', category: 'Lab', defaultPriority: 'Routine' },
  { testName: 'Malaria Rapid Diagnostic Test (RDT)', category: 'Lab', defaultPriority: 'Routine' },
  { testName: 'Urinalysis & Urine Protein', category: 'Lab', defaultPriority: 'Routine' },
  { testName: '12-Lead Electrocardiogram (ECG)', category: 'Radiology', defaultPriority: 'STAT' },
  { testName: 'Chest X-Ray (PA / Lateral)', category: 'Radiology', defaultPriority: 'Routine' },
  { testName: 'Obstetric / Pelvic Ultrasound', category: 'Radiology', defaultPriority: 'Routine' },
];

function hydrateEncounter(id: string, data: DocumentData): ClinicalEncounter {
  return {
    patientId: String(data.patientId ?? id),
    patientName: String(data.patientName ?? 'Unknown Patient'),
    mrnOrTempId: String(data.mrnOrTempId ?? id),
    ageYears: Number(data.ageYears ?? 0),
    biologicalSex: (data.biologicalSex as BiologicalSex) ?? 'Female',
    bloodGroup: (data.bloodGroup as BloodGroup) ?? 'Unknown',
    allergies: Array.isArray(data.allergies) ? (data.allergies as string[]) : [],
    arrivalTime: String(data.arrivalTime ?? '--:--'),
    chiefComplaint: String(data.chiefComplaint ?? ''),
    highRiskMaternity: Boolean(data.highRiskMaternity),
    queueStage: (data.queueStage as ClinicalQueueStage) ?? 'waiting_triage',
    acuity: (data.acuity as TriageAcuity | null) ?? null,
    pinnedTop: Boolean(data.pinnedTop),
    triageVitals: (data.triageVitals as TriageVitalsRecord | null) ?? null,
    verifiedMedicalHistory: Array.isArray(data.verifiedMedicalHistory)
      ? (data.verifiedMedicalHistory as string[])
      : [],
    homeVitalsSeries: Array.isArray(data.homeVitalsSeries)
      ? (data.homeVitalsSeries as HomeVitalPoint[])
      : [],
    diagnoses: Array.isArray(data.diagnoses) ? (data.diagnoses as ConsultDiagnosis[]) : [],
    prescriptions: Array.isArray(data.prescriptions)
      ? (data.prescriptions as ConsultPrescription[])
      : [],
    diagnosticOrders: Array.isArray(data.diagnosticOrders)
      ? (data.diagnosticOrders as DiagnosticOrderItem[])
      : [],
    admissionRequest: (data.admissionRequest as InpatientAdmissionRequest | null) ?? null,
  };
}

function hydrateReferral(id: string, data: DocumentData): SpecialistReferral {
  return {
    id,
    patientId: String(data.patientId ?? ''),
    patientName: String(data.patientName ?? 'Unknown Patient'),
    mrnOrTempId: String(data.mrnOrTempId ?? ''),
    ageYears: Number(data.ageYears ?? 0),
    biologicalSex: (data.biologicalSex as BiologicalSex) ?? 'Female',
    allergies: Array.isArray(data.allergies) ? (data.allergies as string[]) : [],
    acuity: (data.acuity as TriageAcuity) ?? 'URGENT',
    referringDoctor: String(data.referringDoctor ?? ''),
    targetSpecialistId: String(data.targetSpecialistId ?? ''),
    targetSpecialistName: String(data.targetSpecialistName ?? ''),
    targetSpecialty: String(data.targetSpecialty ?? ''),
    tier: (data.tier as 'Primary' | 'Backup') ?? 'Primary',
    slaMinutes: Number(data.slaMinutes ?? 15),
    slaRemainingMinutes: Number(data.slaRemainingMinutes ?? 15),
    referralReason: String(data.referralReason ?? ''),
    attachedDiagnostics: Array.isArray(data.attachedDiagnostics)
      ? (data.attachedDiagnostics as string[])
      : [],
    triageVitalsSnapshot: (data.triageVitalsSnapshot as TriageVitalsRecord | null) ?? null,
    status: (data.status as SpecialistReferralStatus) ?? 'Pending',
    submittedAt: String(data.submittedAt ?? '--:--'),
    acceptedAt: (data.acceptedAt as string | null) ?? null,
    coManagementPlan: (data.coManagementPlan as string | null) ?? null,
    surgicalAuthorization: (data.surgicalAuthorization as SurgicalAuthorization | null) ?? null,
  };
}

function sortDoctorQueue(encounters: ClinicalEncounter[]): ClinicalEncounter[] {
  const rank: Record<TriageAcuity, number> = {
    EMERGENCY: 0,
    URGENT: 1,
    ROUTINE: 2,
  };
  return [...encounters].sort((a, b) => {
    if (a.pinnedTop !== b.pinnedTop) return a.pinnedTop ? -1 : 1;
    const rankA = a.acuity ? rank[a.acuity] : 3;
    const rankB = b.acuity ? rank[b.acuity] : 3;
    if (rankA !== rankB) return rankA - rankB;
    return a.arrivalTime.localeCompare(b.arrivalTime);
  });
}

async function resolveEncounterDocRef(patientId: string) {
  const firestore = requireFirestore();
  const directRef = doc(firestore, 'consultations', patientId);
  const directSnap = await getDoc(directRef);
  if (directSnap.exists()) {
    return { ref: directRef, snap: directSnap };
  }
  const q = query(collection(firestore, 'consultations'), where('patientId', '==', patientId));
  const matches = await getDocs(q);
  const encounterDoc = matches.docs.find((d) => {
    const rt = d.data().recordType;
    return !rt || rt === 'encounter';
  });
  if (!encounterDoc) throw new Error('Patient encounter not found.');
  return { ref: encounterDoc.ref, snap: encounterDoc };
}

export function subscribeClinicalEncounterQueue(
  onData: (encounters: ClinicalEncounter[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!isFirebaseConfigured || !db) {
    onData([]);
    return () => {};
  }

  return onSnapshot(
    collection(db, 'consultations'),
    { includeMetadataChanges: true },
    (snapshot) => {
      reportSnapshotMetadata('consultations', snapshot.metadata);
      const encounters = snapshot.docs
        .filter((d) => {
          const rt = d.data().recordType;
          return !rt || rt === 'encounter';
        })
        .map((d) => hydrateEncounter(d.id, d.data()));
      onData(sortDoctorQueue(encounters));
    },
    (err) => {
      onError?.(normalizeServiceError(err, 'Unable to stream triage & OPD consultation queue.'));
    }
  );
}

export async function fetchClinicalEncounterQueue(): Promise<ClinicalEncounter[]> {
  const firestore = requireFirestore();
  try {
    const snapshot = await getDocs(collection(firestore, 'consultations'));
    reportSnapshotMetadata('consultations', snapshot.metadata);
    const encounters = snapshot.docs
      .filter((d) => {
        const rt = d.data().recordType;
        return !rt || rt === 'encounter';
      })
      .map((d) => hydrateEncounter(d.id, d.data()));
    return sortDoctorQueue(encounters);
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to load clinical encounter queue.');
  }
}

export async function submitTriageAssessment(payload: {
  patientId: string;
  bloodPressure: string;
  temperatureC: number;
  pulseBpm: number;
  weightKg: number;
  spo2Percent: number;
  acuity: TriageAcuity;
  chiefComplaint: string;
  highRiskMaternity: boolean;
  nurseName: string;
}): Promise<ClinicalEncounter> {
  if (!payload.bloodPressure.trim()) {
    throw new Error('Blood Pressure reading is required (e.g., 120/80).');
  }
  if (Number.isNaN(payload.temperatureC) || payload.temperatureC < 30 || payload.temperatureC > 45) {
    throw new Error('Enter a valid Temperature in °C (30.0 – 45.0).');
  }
  if (Number.isNaN(payload.pulseBpm) || payload.pulseBpm < 25 || payload.pulseBpm > 240) {
    throw new Error('Enter a valid Pulse in bpm (25 – 240).');
  }
  if (Number.isNaN(payload.weightKg) || payload.weightKg <= 0) {
    throw new Error('Enter a valid Weight in kg.');
  }
  if (Number.isNaN(payload.spo2Percent) || payload.spo2Percent < 50 || payload.spo2Percent > 100) {
    throw new Error('Enter a valid SpO2 percentage (50 – 100).');
  }

  try {
    if (isApiBaseConfigured) {
      return await apiRequest<ClinicalEncounter>('/api/triage/assess', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }

    const { ref: encRef, snap } = await resolveEncounterDocRef(payload.patientId);
    const existing = hydrateEncounter(snap.id, snap.data());
    const vitals: TriageVitalsRecord = {
      bloodPressure: payload.bloodPressure.trim(),
      temperatureC: Number(payload.temperatureC.toFixed(1)),
      pulseBpm: Math.round(payload.pulseBpm),
      weightKg: Number(payload.weightKg.toFixed(1)),
      spo2Percent: Math.round(payload.spo2Percent),
      recordedAt: formatNowTimeLabel(),
      recordedBy: payload.nurseName,
    };

    const updated: ClinicalEncounter = {
      ...existing,
      chiefComplaint: payload.chiefComplaint.trim() || existing.chiefComplaint,
      highRiskMaternity: payload.highRiskMaternity,
      acuity: payload.acuity,
      pinnedTop: payload.acuity === 'EMERGENCY',
      queueStage: 'doctor_queue',
      triageVitals: vitals,
    };

    await updateDoc(encRef, {
      chiefComplaint: updated.chiefComplaint,
      highRiskMaternity: updated.highRiskMaternity,
      acuity: updated.acuity,
      pinnedTop: updated.pinnedTop,
      queueStage: updated.queueStage,
      triageVitals: updated.triageVitals,
      updatedAt: serverTimestamp(),
    });

    return updated;
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to submit triage assessment.');
  }
}

export async function getDoctorOnSeatStatus(): Promise<boolean> {
  if (!isFirebaseConfigured || !db) return true;
  try {
    const snap = await getDoc(doc(db, 'departments_wards', 'general_opd'));
    if (!snap.exists()) return true;
    return snap.data().doctorOnSeat !== false;
  } catch {
    return true;
  }
}

export async function setDoctorOnSeatStatus(onSeat: boolean): Promise<boolean> {
  const firestore = requireFirestore();
  try {
    await setDoc(
      doc(firestore, 'departments_wards', 'general_opd'),
      { doctorOnSeat: onSeat, updatedAt: serverTimestamp() },
      { merge: true }
    );
    return onSeat;
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to update OPD On-Seat status.');
  }
}

export async function addConsultDiagnosis(
  patientId: string,
  icd10Code: string,
  description: string,
  notes: string,
  doctorName: string
): Promise<ClinicalEncounter> {
  if (!icd10Code.trim() || !description.trim()) {
    throw new Error('ICD-10 code and diagnosis description are required.');
  }
  try {
    const { ref: encRef, snap } = await resolveEncounterDocRef(patientId);
    const existing = hydrateEncounter(snap.id, snap.data());
    const newEntry: ConsultDiagnosis = {
      id: `DX-${Date.now().toString().slice(-4)}`,
      icd10Code: icd10Code.trim().toUpperCase(),
      description: description.trim(),
      notes: notes.trim(),
      loggedAt: formatNowTimeLabel(),
      loggedBy: doctorName,
    };
    const nextDiagnoses = [newEntry, ...existing.diagnoses];
    await updateDoc(encRef, {
      diagnoses: nextDiagnoses,
      updatedAt: serverTimestamp(),
    });
    return { ...existing, diagnoses: nextDiagnoses };
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to log ICD-10 diagnosis.');
  }
}

export async function addConsultPrescription(
  patientId: string,
  drugName: string,
  dosage: string,
  frequency: string,
  duration: string,
  doctorName: string
): Promise<ClinicalEncounter> {
  if (!drugName.trim() || !dosage.trim()) {
    throw new Error('Medication name and dosage are required.');
  }
  const firestore = requireFirestore();
  try {
    const { ref: encRef, snap } = await resolveEncounterDocRef(patientId);
    const existing = hydrateEncounter(snap.id, snap.data());
    const newRx: ConsultPrescription = {
      id: `RX-${Date.now().toString().slice(-4)}`,
      drugName: drugName.trim(),
      dosage: dosage.trim(),
      frequency: frequency.trim() || 'BID',
      duration: duration.trim() || '5 days',
      orderedAt: formatNowTimeLabel(),
      orderedBy: doctorName,
    };
    const nextRx = [newRx, ...existing.prescriptions];

    await updateDoc(encRef, {
      prescriptions: nextRx,
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(firestore, 'orders_prescriptions', newRx.id), {
      recordType: 'pharmacy_rx',
      id: newRx.id,
      patientId: existing.patientId,
      patientName: existing.patientName,
      mrn: existing.mrnOrTempId,
      ageYears: existing.ageYears,
      weightKg: existing.triageVitals?.weightKg ?? 65,
      biologicalSex: existing.biologicalSex,
      allergies: existing.allergies,
      prescribingDoctor: doctorName,
      orderedAt: newRx.orderedAt,
      batchId: '',
      drugName: newRx.drugName,
      drugClass: newRx.drugName,
      prescribedDosageText: `${newRx.dosage} · ${newRx.frequency} · ${newRx.duration}`,
      singleDoseMg: parseFloat(newRx.dosage) || 0,
      prescribedUnits: 10,
      dispensedUnits: 0,
      unitLabel: 'tablets',
      status: 'Pending',
      dispensedAt: null,
      dispensedBy: null,
      createdAt: serverTimestamp(),
    });

    return { ...existing, prescriptions: nextRx };
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to issue e-prescription.');
  }
}

export async function orderBaselineDiagnostics(
  patientId: string,
  selectedTests: Array<{
    testName: string;
    category: 'Lab' | 'Radiology';
    priority: 'Routine' | 'STAT';
  }>,
  doctorName: string
): Promise<ClinicalEncounter> {
  if (selectedTests.length === 0) {
    throw new Error('Select at least one baseline Lab or Radiology test.');
  }
  const firestore = requireFirestore();
  try {
    const { ref: encRef, snap } = await resolveEncounterDocRef(patientId);
    const existing = hydrateEncounter(snap.id, snap.data());
    const nowTime = formatNowTimeLabel();

    const added: DiagnosticOrderItem[] = selectedTests.map((t, i) => ({
      id: `ORD-${Date.now().toString().slice(-4)}-${i}`,
      testName: t.testName,
      category: t.category,
      priority: t.priority,
      orderedAt: nowTime,
      orderedBy: doctorName,
    }));

    const nextOrders = [...added, ...existing.diagnosticOrders];
    await updateDoc(encRef, {
      diagnosticOrders: nextOrders,
      updatedAt: serverTimestamp(),
    });

    await Promise.all(
      added.map((item) =>
        setDoc(doc(firestore, 'orders_prescriptions', item.id), {
          recordType: 'diagnostic_order',
          id: item.id,
          specimenCode: `SPC-${new Date().getFullYear()}-${item.id.slice(-4)}`,
          patientId: existing.patientId,
          patientName: existing.patientName,
          mrn: existing.mrnOrTempId,
          ageYears: existing.ageYears,
          biologicalSex: existing.biologicalSex,
          orderingDoctor: doctorName,
          modality: item.category,
          testName: item.testName,
          priority: item.priority,
          orderedAt: nowTime,
          status: 'Ordered',
          specimenPrintedAt: null,
          analytes: [],
          hasAbnormalValues: false,
          doctorAlertSentAt: null,
          doctorAlertSentBy: null,
          radiologyNotes: '',
          radiologyImpression: '',
          radiologyAttachment: null,
          verifiedAt: null,
          verifiedBy: null,
          createdAt: serverTimestamp(),
        })
      )
    );

    return { ...existing, diagnosticOrders: nextOrders };
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to dispatch diagnostic orders.');
  }
}

export async function requestInpatientAdmission(
  patientId: string,
  targetWard: string,
  reason: string,
  doctorName: string
): Promise<ClinicalEncounter> {
  if (!targetWard.trim() || !reason.trim()) {
    throw new Error('Target ward and admission indication are required.');
  }
  try {
    const { ref: encRef, snap } = await resolveEncounterDocRef(patientId);
    const existing = hydrateEncounter(snap.id, snap.data());
    const admissionRequest: InpatientAdmissionRequest = {
      requested: true,
      targetWard: targetWard.trim(),
      reason: reason.trim(),
      requestedAt: formatNowTimeLabel(),
      requestedBy: doctorName,
    };
    await updateDoc(encRef, {
      admissionRequest,
      updatedAt: serverTimestamp(),
    });
    return { ...existing, admissionRequest };
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to submit inpatient admission request.');
  }
}

export async function fetchOnCallSpecialists(): Promise<OnCallSpecialistProfile[]> {
  const firestore = requireFirestore();
  try {
    const snapshot = await getDocs(collection(firestore, 'staff'));
    return snapshot.docs
      .filter((d) => {
        const data = d.data();
        return data.isSpecialist === true || data.role === 'specialist';
      })
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          fullName: String(data.fullName ?? 'Specialist Clinician'),
          specialty: String(data.specialty ?? 'General Specialty'),
          tier: (data.tier as 'Primary' | 'Backup') ?? 'Primary',
          slaMinutes: Number(data.slaMinutes ?? 15),
          remainingSlaMinutes: Number(data.remainingSlaMinutes ?? data.slaMinutes ?? 15),
          availableNow: data.availableNow !== false,
          location: String(data.location ?? 'Specialist Consult Suite'),
        };
      });
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to load on-call specialist directory.');
  }
}

export function subscribeSpecialistReferrals(
  onData: (referrals: SpecialistReferral[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!isFirebaseConfigured || !db) {
    onData([]);
    return () => {};
  }

  return onSnapshot(
    collection(db, 'consultations'),
    { includeMetadataChanges: true },
    (snapshot) => {
      reportSnapshotMetadata('referrals', snapshot.metadata);
      const referrals = snapshot.docs
        .filter((d) => d.data().recordType === 'referral')
        .map((d) => hydrateReferral(d.id, d.data()));
      onData(referrals);
    },
    (err) => {
      onError?.(normalizeServiceError(err, 'Unable to stream specialist referrals.'));
    }
  );
}

export async function fetchSpecialistReferrals(): Promise<SpecialistReferral[]> {
  const firestore = requireFirestore();
  try {
    const snapshot = await getDocs(collection(firestore, 'consultations'));
    reportSnapshotMetadata('referrals', snapshot.metadata);
    return snapshot.docs
      .filter((d) => d.data().recordType === 'referral')
      .map((d) => hydrateReferral(d.id, d.data()));
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to load specialist referrals.');
  }
}

export async function submitSpecialistEscalation(payload: {
  encounter: ClinicalEncounter;
  targetSpecialistId: string;
  acuity: TriageAcuity;
  referralReason: string;
  attachedDiagnostics: string[];
  referringDoctor: string;
}): Promise<SpecialistReferral> {
  if (!payload.referralReason.trim()) {
    throw new Error('Enter a clinical reason for specialist escalation.');
  }
  const firestore = requireFirestore();
  try {
    const specialists = await fetchOnCallSpecialists();
    const specialist =
      specialists.find((s) => s.id === payload.targetSpecialistId) ??
      specialists[0] ?? {
        id: payload.targetSpecialistId,
        fullName: 'On-Call Specialist',
        specialty: 'Specialist Consult',
        tier: 'Primary' as const,
        slaMinutes: 15,
        remainingSlaMinutes: 15,
        availableNow: true,
        location: 'Consult Suite',
      };

    const refId = `REF-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;
    const newReferral: SpecialistReferral = {
      id: refId,
      patientId: payload.encounter.patientId,
      patientName: payload.encounter.patientName,
      mrnOrTempId: payload.encounter.mrnOrTempId,
      ageYears: payload.encounter.ageYears,
      biologicalSex: payload.encounter.biologicalSex,
      allergies: payload.encounter.allergies,
      acuity: payload.acuity,
      referringDoctor: payload.referringDoctor,
      targetSpecialistId: specialist.id,
      targetSpecialistName: specialist.fullName,
      targetSpecialty: specialist.specialty,
      tier: specialist.tier,
      slaMinutes: specialist.slaMinutes,
      slaRemainingMinutes: specialist.slaMinutes,
      referralReason: payload.referralReason.trim(),
      attachedDiagnostics: payload.attachedDiagnostics,
      triageVitalsSnapshot: payload.encounter.triageVitals,
      status: 'Pending',
      submittedAt: formatNowTimeLabel(),
      acceptedAt: null,
      coManagementPlan: null,
      surgicalAuthorization: null,
    };

    await setDoc(doc(firestore, 'consultations', refId), {
      recordType: 'referral',
      ...newReferral,
      createdAt: serverTimestamp(),
    });
    return newReferral;
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to submit specialist escalation.');
  }
}

export async function acceptSpecialistReferral(referralId: string): Promise<SpecialistReferral> {
  const firestore = requireFirestore();
  try {
    const refDoc = doc(firestore, 'consultations', referralId);
    const snap = await getDoc(refDoc);
    if (!snap.exists()) throw new Error('Referral not found.');
    const existing = hydrateReferral(snap.id, snap.data());

    const status: SpecialistReferralStatus = existing.surgicalAuthorization
      ? 'Surgery Authorized'
      : existing.coManagementPlan
        ? 'Co-Managing'
        : 'Accepted';
    const acceptedAt = formatNowTimeLabel();

    await updateDoc(refDoc, {
      status,
      acceptedAt,
      updatedAt: serverTimestamp(),
    });
    return { ...existing, status, acceptedAt };
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to accept specialist referral.');
  }
}

export async function saveSpecialistCoManagementPlan(
  referralId: string,
  planNote: string
): Promise<SpecialistReferral> {
  if (!planNote.trim()) {
    throw new Error('Enter inpatient co-management directives before saving.');
  }
  const firestore = requireFirestore();
  try {
    const refDoc = doc(firestore, 'consultations', referralId);
    const snap = await getDoc(refDoc);
    if (!snap.exists()) throw new Error('Referral not found.');
    const existing = hydrateReferral(snap.id, snap.data());

    const status: SpecialistReferralStatus = existing.surgicalAuthorization
      ? 'Surgery Authorized'
      : 'Co-Managing';
    const acceptedAt = existing.acceptedAt ?? formatNowTimeLabel();
    const coManagementPlan = planNote.trim();

    await updateDoc(refDoc, {
      status,
      acceptedAt,
      coManagementPlan,
      updatedAt: serverTimestamp(),
    });

    return { ...existing, status, acceptedAt, coManagementPlan };
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to save co-management plan.');
  }
}

export async function authorizeSurgicalBooking(
  referralId: string,
  procedureName: string,
  priority: 'Elective' | 'Urgent' | 'Emergency STAT',
  theaterSlot: string,
  specialistName: string
): Promise<SpecialistReferral> {
  if (!procedureName.trim() || !theaterSlot.trim()) {
    throw new Error('Procedure name and OR theater slot are required.');
  }
  const firestore = requireFirestore();
  try {
    const refDoc = doc(firestore, 'consultations', referralId);
    const snap = await getDoc(refDoc);
    if (!snap.exists()) throw new Error('Referral not found.');
    const existing = hydrateReferral(snap.id, snap.data());

    const acceptedAt = existing.acceptedAt ?? formatNowTimeLabel();
    const surgicalAuthorization: SurgicalAuthorization = {
      procedureName: procedureName.trim(),
      priority,
      theaterSlot: theaterSlot.trim(),
      authorizedAt: formatNowTimeLabel(),
      authorizedBy: specialistName,
    };

    await updateDoc(refDoc, {
      status: 'Surgery Authorized',
      acceptedAt,
      surgicalAuthorization,
      updatedAt: serverTimestamp(),
    });

    return {
      ...existing,
      status: 'Surgery Authorized',
      acceptedAt,
      surgicalAuthorization,
    };
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to authorize surgical booking.');
  }
}

// ============================================================================
// MODULE 4: WORKFORCE ROSTER, PRIORITY CHAIN & IMMUTABLE AUDIT LOG
// ============================================================================

export type RosterDayKey = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';

export type RosterShiftType = 'Morning' | 'Afternoon' | 'Night';

export type DemographicWard =
  | 'Male Ward'
  | 'Female Ward'
  | 'Maternity/Obstetrics'
  | 'Pediatric/NICU';

export const ROSTER_DAYS: RosterDayKey[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const ROSTER_SHIFTS: Array<{
  shift: RosterShiftType;
  windowLabel: string;
}> = [
  { shift: 'Morning', windowLabel: '07:00 – 15:00' },
  { shift: 'Afternoon', windowLabel: '15:00 – 23:00' },
  { shift: 'Night', windowLabel: '23:00 – 07:00' },
];

export const DEMOGRAPHIC_WARDS: DemographicWard[] = [
  'Male Ward',
  'Female Ward',
  'Maternity/Obstetrics',
  'Pediatric/NICU',
];

export const MAX_CONSECUTIVE_NIGHT_SHIFTS = 2;

export interface RosterStaffMember {
  id: string;
  staffCode: string;
  fullName: string;
  roleLabel: string;
  isNurse: boolean;
  homeWard: DemographicWard;
}

export interface RosterAssignment {
  id: string;
  day: RosterDayKey;
  shift: RosterShiftType;
  staffId: string;
  staffName: string;
  staffCode: string;
  roleLabel: string;
  isNurse: boolean;
  demographicWard: DemographicWard;
  isFloatPool: boolean;
}

export interface NightShiftGuardrailViolation {
  staffId: string;
  staffName: string;
  staffCode: string;
  consecutiveNights: number;
  days: RosterDayKey[];
}

export type SpecialistSpecialtyKey =
  | 'Surgery'
  | 'Obstetrics/Maternity'
  | 'Pediatrics'
  | 'Internal Medicine';

export interface SpecialistCandidate {
  id: string;
  fullName: string;
  code: string;
  specialty: SpecialistSpecialtyKey;
  pagerExt: string;
}

export interface SpecialistPriorityChain {
  specialty: SpecialistSpecialtyKey;
  primarySpecialistId: string;
  backupSpecialistId: string;
  activeShiftWindow: string;
  slaMinutes: number;
  updatedAt: string;
  updatedBy: string;
}

export interface SecurityAuditLogEntry {
  id: string;
  timestamp: string;
  staffName: string;
  staffId: string;
  role: string;
  assignedWard: string;
  targetPatientMrn: string;
  actionPerformed: string;
  terminalDeviceId: string;
  is_emergency_override: boolean;
  overrideJustification: string | null;
}

export function computeNightShiftGuardrailViolations(
  assignments: RosterAssignment[]
): NightShiftGuardrailViolation[] {
  const nightsByStaff = new Map<
    string,
    { staffName: string; staffCode: string; days: Set<RosterDayKey> }
  >();

  assignments.forEach((item) => {
    if (item.shift !== 'Night' || !item.isNurse) return;
    const entry = nightsByStaff.get(item.staffId) ?? {
      staffName: item.staffName,
      staffCode: item.staffCode,
      days: new Set<RosterDayKey>(),
    };
    entry.days.add(item.day);
    nightsByStaff.set(item.staffId, entry);
  });

  const violations: NightShiftGuardrailViolation[] = [];

  nightsByStaff.forEach((info, staffId) => {
    let currentStreak: RosterDayKey[] = [];
    let longestStreak: RosterDayKey[] = [];

    ROSTER_DAYS.forEach((day) => {
      if (info.days.has(day)) {
        currentStreak.push(day);
        if (currentStreak.length > longestStreak.length) {
          longestStreak = [...currentStreak];
        }
      } else {
        currentStreak = [];
      }
    });

    if (longestStreak.length > MAX_CONSECUTIVE_NIGHT_SHIFTS) {
      violations.push({
        staffId,
        staffName: info.staffName,
        staffCode: info.staffCode,
        consecutiveNights: longestStreak.length,
        days: longestStreak,
      });
    }
  });

  return violations;
}

function hydrateRosterAssignment(id: string, data: DocumentData): RosterAssignment {
  return {
    id,
    day: (data.day as RosterDayKey) ?? 'Mon',
    shift: (data.shift as RosterShiftType) ?? 'Morning',
    staffId: String(data.staffId ?? ''),
    staffName: String(data.staffName ?? 'Staff Member'),
    staffCode: String(data.staffCode ?? ''),
    roleLabel: String(data.roleLabel ?? 'Ward Nurse'),
    isNurse: Boolean(data.isNurse),
    demographicWard: (data.demographicWard as DemographicWard) ?? 'Male Ward',
    isFloatPool: Boolean(data.isFloatPool),
  };
}

export async function fetchStaffDirectory(): Promise<RosterStaffMember[]> {
  const firestore = requireFirestore();
  try {
    const snapshot = await getDocs(collection(firestore, 'staff'));
    reportSnapshotMetadata('staff', snapshot.metadata);
    return snapshot.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        staffCode: String(data.staffCode ?? data.employeeCode ?? d.id),
        fullName: String(data.fullName ?? 'Staff Member'),
        roleLabel: String(data.roleLabel ?? data.role ?? 'Clinician'),
        isNurse: Boolean(data.isNurse ?? String(data.role ?? '').includes('nurse')),
        homeWard: (data.homeWard as DemographicWard) ?? 'Male Ward',
      };
    });
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to load clinical staff directory.');
  }
}

export async function fetchSpecialistCandidates(): Promise<SpecialistCandidate[]> {
  const firestore = requireFirestore();
  try {
    const snapshot = await getDocs(collection(firestore, 'staff'));
    return snapshot.docs
      .filter((d) => {
        const data = d.data();
        return data.isSpecialist === true || data.role === 'specialist';
      })
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          fullName: String(data.fullName ?? 'Specialist'),
          code: String(data.code ?? data.staffCode ?? d.id),
          specialty: (data.specialtyKey as SpecialistSpecialtyKey) ?? 'Internal Medicine',
          pagerExt: String(data.pagerExt ?? 'Ext. 0000'),
        };
      });
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to load specialist candidate roster.');
  }
}

export function subscribeShiftRoster(
  onData: (payload: {
    assignments: RosterAssignment[];
    violations: NightShiftGuardrailViolation[];
  }) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!isFirebaseConfigured || !db) {
    onData({ assignments: [], violations: [] });
    return () => {};
  }

  return onSnapshot(
    collection(db, 'shift_rosters'),
    { includeMetadataChanges: true },
    (snapshot) => {
      reportSnapshotMetadata('shift_rosters', snapshot.metadata);
      const assignments = mapSnapshotDocs(snapshot, hydrateRosterAssignment);
      onData({
        assignments,
        violations: computeNightShiftGuardrailViolations(assignments),
      });
    },
    (err) => {
      onError?.(normalizeServiceError(err, 'Unable to stream workforce shift roster.'));
    }
  );
}

export async function fetchShiftRoster(): Promise<{
  assignments: RosterAssignment[];
  violations: NightShiftGuardrailViolation[];
}> {
  const firestore = requireFirestore();
  try {
    const snapshot = await getDocs(collection(firestore, 'shift_rosters'));
    reportSnapshotMetadata('shift_rosters', snapshot.metadata);
    const assignments = mapSnapshotDocs(snapshot, hydrateRosterAssignment);
    return {
      assignments,
      violations: computeNightShiftGuardrailViolations(assignments),
    };
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to load workforce shift roster.');
  }
}

export async function upsertShiftRosterAssignment(payload: {
  day: RosterDayKey;
  shift: RosterShiftType;
  staffId: string;
  demographicWard: DemographicWard;
  isFloatPool: boolean;
  replaceAssignmentId?: string;
}): Promise<{
  assignments: RosterAssignment[];
  violations: NightShiftGuardrailViolation[];
}> {
  const firestore = requireFirestore();
  try {
    const staffSnap = await getDoc(doc(firestore, 'staff', payload.staffId));
    if (!staffSnap.exists()) {
      throw new Error('Selected staff member not found in staff directory.');
    }
    const staffData = staffSnap.data();
    const isNurse = Boolean(staffData.isNurse ?? String(staffData.role ?? '').includes('nurse'));
    const docId = payload.replaceAssignmentId ?? `rst-${Date.now()}`;

    await setDoc(doc(firestore, 'shift_rosters', docId), {
      day: payload.day,
      shift: payload.shift,
      staffId: staffSnap.id,
      staffName: String(staffData.fullName ?? 'Staff Member'),
      staffCode: String(staffData.staffCode ?? staffData.employeeCode ?? staffSnap.id),
      roleLabel: String(staffData.roleLabel ?? staffData.role ?? 'Clinician'),
      isNurse,
      demographicWard: payload.demographicWard,
      isFloatPool: isNurse ? payload.isFloatPool : false,
      updatedAt: serverTimestamp(),
    });

    return fetchShiftRoster();
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to save shift roster assignment.');
  }
}

export async function toggleRosterFloatPool(assignmentId: string): Promise<{
  assignments: RosterAssignment[];
  violations: NightShiftGuardrailViolation[];
}> {
  const firestore = requireFirestore();
  try {
    const assignmentRef = doc(firestore, 'shift_rosters', assignmentId);
    const snap = await getDoc(assignmentRef);
    if (!snap.exists()) throw new Error('Roster assignment not found.');
    const current = hydrateRosterAssignment(snap.id, snap.data());
    if (current.isNurse) {
      await updateDoc(assignmentRef, {
        isFloatPool: !current.isFloatPool,
        updatedAt: serverTimestamp(),
      });
    }
    return fetchShiftRoster();
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to toggle Float Pool access.');
  }
}

export async function fetchSpecialistPriorityChains(): Promise<SpecialistPriorityChain[]> {
  const firestore = requireFirestore();
  try {
    const snapshot = await getDocs(collection(firestore, 'departments_wards'));
    return snapshot.docs
      .filter((d) => d.data().recordType === 'priority_chain')
      .map((d) => {
        const data = d.data();
        return {
          specialty: data.specialty as SpecialistSpecialtyKey,
          primarySpecialistId: String(data.primarySpecialistId ?? ''),
          backupSpecialistId: String(data.backupSpecialistId ?? ''),
          activeShiftWindow: String(data.activeShiftWindow ?? '07:00 – 19:00'),
          slaMinutes: Number(data.slaMinutes ?? 15),
          updatedAt: String(data.updatedAtLabel ?? '--:--'),
          updatedBy: String(data.updatedBy ?? 'System'),
        };
      });
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to fetch specialist priority chains.');
  }
}

export async function updateSpecialistPriorityChain(payload: {
  specialty: SpecialistSpecialtyKey;
  primarySpecialistId: string;
  backupSpecialistId: string;
  updatedBy: string;
}): Promise<SpecialistPriorityChain[]> {
  if (payload.primarySpecialistId === payload.backupSpecialistId) {
    throw new Error('Primary (#1) and Backup (#2) On-Call Specialists must be different clinicians.');
  }
  const firestore = requireFirestore();
  try {
    const docId = `priority_chain_${payload.specialty.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
    await setDoc(
      doc(firestore, 'departments_wards', docId),
      {
        recordType: 'priority_chain',
        specialty: payload.specialty,
        primarySpecialistId: payload.primarySpecialistId,
        backupSpecialistId: payload.backupSpecialistId,
        updatedAtLabel: formatNowTimeLabel(),
        updatedBy: payload.updatedBy,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    return fetchSpecialistPriorityChains();
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to update specialist priority chain.');
  }
}

function hydrateAuditLog(id: string, data: DocumentData): SecurityAuditLogEntry {
  return {
    id,
    timestamp: String(data.timestamp ?? ''),
    staffName: String(data.staffName ?? ''),
    staffId: String(data.staffId ?? ''),
    role: String(data.role ?? ''),
    assignedWard: String(data.assignedWard ?? ''),
    targetPatientMrn: String(data.targetPatientMrn ?? ''),
    actionPerformed: String(data.actionPerformed ?? ''),
    terminalDeviceId: String(data.terminalDeviceId ?? 'CLINIC-WEB'),
    is_emergency_override: Boolean(data.is_emergency_override),
    overrideJustification: (data.overrideJustification as string | null) ?? null,
  };
}

export function subscribeImmutableAuditLogs(
  onData: (logs: SecurityAuditLogEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!isFirebaseConfigured || !db) {
    onData([]);
    return () => {};
  }

  const q = query(collection(db, 'audit_logs'), orderBy('timestamp', 'desc'));
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      reportSnapshotMetadata('audit_logs', snapshot.metadata);
      onData(mapSnapshotDocs(snapshot, hydrateAuditLog));
    },
    (err) => {
      onError?.(normalizeServiceError(err, 'Unable to stream immutable audit logs.'));
    }
  );
}

export async function fetchImmutableAuditLogs(): Promise<SecurityAuditLogEntry[]> {
  const firestore = requireFirestore();
  try {
    const q = query(collection(firestore, 'audit_logs'), orderBy('timestamp', 'desc'));
    const snapshot = await getDocs(q);
    reportSnapshotMetadata('audit_logs', snapshot.metadata);
    return mapSnapshotDocs(snapshot, hydrateAuditLog);
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to fetch immutable audit logs.');
  }
}

// ============================================================================
// MODULE 5: DEMOGRAPHIC WARD ADMISSION, BEDSIDE TABLET MAR & DISCHARGE
// ============================================================================

export type BedStatus = 'AVAILABLE' | 'OCCUPIED' | 'CLEANING' | 'MAINTENANCE';

export interface WardBed {
  id: string;
  bedCode: string;
  ward: DemographicWard;
  wingLocation: string;
  status: BedStatus;
  occupantPatientId: string | null;
  occupantName: string | null;
  occupantMrn: string | null;
  occupantAgeYears: number | null;
  note: string;
}

export interface DemographicWardPolicy {
  ageYears: number;
  biologicalSex: BiologicalSex;
  eligibleWards: DemographicWard[];
  blockedWards: DemographicWard[];
  requiresGuardianConsent: boolean;
  ruleSummary: string;
}

export type MarDoseStatus = 'Due' | 'Given' | 'Held' | 'Refused';

export interface MarMedicationItem {
  id: string;
  drugName: string;
  dosage: string;
  route: 'IV' | 'PO' | 'IM' | 'SC' | 'Neb';
  scheduledTime: string;
  frequency: string;
  highAlert: boolean;
  status: MarDoseStatus;
  administeredAt: string | null;
  administeredBy: string | null;
  notes: string;
}

export interface BedsideVitalEntry {
  id: string;
  bloodPressure: string;
  temperatureC: number;
  pulseBpm: number;
  spo2Percent: number;
  respRate: number;
  painScore: number;
  recordedAt: string;
  recordedBy: string;
}

export interface InpatientBillingClearance {
  invoiceNumber: string;
  totalChargesUsd: number;
  paidUsd: number;
  remainingBalanceUsd: number;
  insuranceCleared: boolean;
  insurerName: string | null;
  clearedAt: string | null;
}

export interface InpatientChartRecord {
  patientId: string;
  mrn: string;
  fullName: string;
  ageYears: number;
  biologicalSex: BiologicalSex;
  bloodGroup: BloodGroup;
  allergies: string[];
  ward: DemographicWard;
  bedCode: string;
  admittedAt: string;
  admittingDoctor: string;
  primaryDiagnosis: string;
  dischargeStatus: 'Admitted' | 'Discharged';
  dischargedAt: string | null;
  marItems: MarMedicationItem[];
  bedsideVitals: BedsideVitalEntry[];
  billing: InpatientBillingClearance;
  dischargeSummary: {
    instructions: string;
    followUpDate: string;
    dischargeMedications: string[];
  };
}

export function getDemographicWardPolicy(
  ageYears: number,
  biologicalSex: BiologicalSex
): DemographicWardPolicy {
  if (ageYears < 18) {
    return {
      ageYears,
      biologicalSex,
      eligibleWards: ['Pediatric/NICU'],
      blockedWards: ['Male Ward', 'Female Ward', 'Maternity/Obstetrics'],
      requiresGuardianConsent: true,
      ruleSummary:
        'Age < 18: Demographic routing restricts bed allocation strictly to Pediatric/NICU and blocks Male/Female adult wards. Guardian ID & Signed Consent must be verified before finalizing.',
    };
  }

  if (biologicalSex === 'Male') {
    return {
      ageYears,
      biologicalSex,
      eligibleWards: ['Male Ward'],
      blockedWards: ['Female Ward', 'Maternity/Obstetrics', 'Pediatric/NICU'],
      requiresGuardianConsent: false,
      ruleSummary:
        'Male ≥ 18: Eligible strictly for Male Ward beds. Female, Maternity, and Pediatric/NICU beds are blocked.',
    };
  }

  return {
    ageYears,
    biologicalSex,
    eligibleWards: ['Female Ward', 'Maternity/Obstetrics'],
    blockedWards: ['Male Ward', 'Pediatric/NICU'],
    requiresGuardianConsent: false,
    ruleSummary:
      'Female ≥ 18: Eligible for Female Ward or Maternity/Obstetrics beds. Male and Pediatric/NICU wards are blocked.',
  };
}

function hydrateWardBed(id: string, data: DocumentData): WardBed {
  return {
    id,
    bedCode: String(data.bedCode ?? id),
    ward: (data.ward as DemographicWard) ?? 'Male Ward',
    wingLocation: String(data.wingLocation ?? ''),
    status: (data.status as BedStatus) ?? 'AVAILABLE',
    occupantPatientId: (data.occupantPatientId as string | null) ?? null,
    occupantName: (data.occupantName as string | null) ?? null,
    occupantMrn: (data.occupantMrn as string | null) ?? null,
    occupantAgeYears:
      data.occupantAgeYears !== null && data.occupantAgeYears !== undefined
        ? Number(data.occupantAgeYears)
        : null,
    note: String(data.note ?? ''),
  };
}

function hydrateInpatientChart(id: string, data: DocumentData): InpatientChartRecord {
  const billingData = (data.billing ?? {}) as Partial<InpatientBillingClearance>;
  const dischargeSummaryData = (data.dischargeSummary ?? {}) as Partial<
    InpatientChartRecord['dischargeSummary']
  >;
  return {
    patientId: String(data.patientId ?? id),
    mrn: String(data.mrn ?? ''),
    fullName: String(data.fullName ?? 'Unnamed Inpatient'),
    ageYears: Number(data.ageYears ?? 0),
    biologicalSex: (data.biologicalSex as BiologicalSex) ?? 'Female',
    bloodGroup: (data.bloodGroup as BloodGroup) ?? 'Unknown',
    allergies: Array.isArray(data.allergies) ? (data.allergies as string[]) : [],
    ward: (data.ward as DemographicWard) ?? 'Male Ward',
    bedCode: String(data.bedCode ?? ''),
    admittedAt: String(data.admittedAt ?? ''),
    admittingDoctor: String(data.admittingDoctor ?? ''),
    primaryDiagnosis: String(data.primaryDiagnosis ?? ''),
    dischargeStatus: (data.dischargeStatus as 'Admitted' | 'Discharged') ?? 'Admitted',
    dischargedAt: (data.dischargedAt as string | null) ?? null,
    marItems: Array.isArray(data.marItems) ? (data.marItems as MarMedicationItem[]) : [],
    bedsideVitals: Array.isArray(data.bedsideVitals)
      ? (data.bedsideVitals as BedsideVitalEntry[])
      : [],
    billing: {
      invoiceNumber: String(billingData.invoiceNumber ?? 'PENDING'),
      totalChargesUsd: Number(billingData.totalChargesUsd ?? 0),
      paidUsd: Number(billingData.paidUsd ?? 0),
      remainingBalanceUsd: Number(billingData.remainingBalanceUsd ?? 0),
      insuranceCleared: Boolean(billingData.insuranceCleared),
      insurerName: billingData.insurerName ?? null,
      clearedAt: billingData.clearedAt ?? null,
    },
    dischargeSummary: {
      instructions: String(dischargeSummaryData.instructions ?? ''),
      followUpDate: String(dischargeSummaryData.followUpDate ?? ''),
      dischargeMedications: Array.isArray(dischargeSummaryData.dischargeMedications)
        ? (dischargeSummaryData.dischargeMedications as string[])
        : [],
    },
  };
}

export function subscribeWardBeds(
  onData: (beds: WardBed[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!isFirebaseConfigured || !db) {
    onData([]);
    return () => {};
  }
  return onSnapshot(
    collection(db, 'beds'),
    { includeMetadataChanges: true },
    (snapshot) => {
      reportSnapshotMetadata('beds', snapshot.metadata);
      onData(mapSnapshotDocs(snapshot, hydrateWardBed));
    },
    (err) => {
      onError?.(normalizeServiceError(err, 'Unable to stream hospital ward beds.'));
    }
  );
}

export function subscribeInpatientCharts(
  onData: (charts: InpatientChartRecord[]) => void,
  onError?: (err: Error) => void,
  wardFilter?: string | null
): Unsubscribe {
  if (!isFirebaseConfigured || !db) {
    onData([]);
    return () => {};
  }

  const colRef = collection(db, 'admissions');
  const q = wardFilter ? query(colRef, where('ward', '==', wardFilter)) : colRef;

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      reportSnapshotMetadata('admissions', snapshot.metadata);
      onData(mapSnapshotDocs(snapshot, hydrateInpatientChart));
    },
    (err) => {
      onError?.(normalizeServiceError(err, 'Unable to stream inpatient MAR charts.'));
    }
  );
}

export async function fetchWardBeds(): Promise<WardBed[]> {
  const firestore = requireFirestore();
  try {
    const snapshot = await getDocs(collection(firestore, 'beds'));
    reportSnapshotMetadata('beds', snapshot.metadata);
    return mapSnapshotDocs(snapshot, hydrateWardBed);
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to load ward bed inventory.');
  }
}

export async function fetchInpatientCharts(): Promise<InpatientChartRecord[]> {
  const firestore = requireFirestore();
  try {
    const snapshot = await getDocs(collection(firestore, 'admissions'));
    reportSnapshotMetadata('admissions', snapshot.metadata);
    return mapSnapshotDocs(snapshot, hydrateInpatientChart);
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to load inpatient charts.');
  }
}

export async function finalizeDemographicAdmission(payload: {
  patientId: string;
  targetWard: DemographicWard;
  bedCode: string;
  admittingDoctor: string;
  finalizedBy: string;
}): Promise<{
  patient: PatientRecord;
  beds: WardBed[];
  inpatientChart: InpatientChartRecord;
}> {
  const firestore = requireFirestore();
  try {
    if (isApiBaseConfigured) {
      return await apiRequest<{
        patient: PatientRecord;
        beds: WardBed[];
        inpatientChart: InpatientChartRecord;
      }>('/api/admissions/finalize', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }

    const patientRef = doc(firestore, 'patients', payload.patientId);
    const patSnap = await getDoc(patientRef);
    if (!patSnap.exists()) throw new Error('Patient record not found.');

    const patient = hydratePatientRecord(patSnap.id, patSnap.data());
    const ageYears = calculateAgeYears(patient.dob);
    const policy = getDemographicWardPolicy(ageYears, patient.biologicalSex);

    if (!policy.eligibleWards.includes(payload.targetWard)) {
      throw new Error(
        `Demographic policy violation: ${payload.targetWard} is blocked for ${ageYears}y ${patient.biologicalSex}.`
      );
    }

    if (policy.requiresGuardianConsent) {
      const guardianReady =
        Boolean(patient.guardianName.trim()) &&
        patient.guardianIdUploaded &&
        patient.guardianSignatureCaptured;
      if (!guardianReady) {
        throw new Error(
          'Pediatric admission locked: Guardian ID upload and signed Guardian Consent must be verified first.'
        );
      }
    }

    const bedsSnap = await getDocs(collection(firestore, 'beds'));
    const bedDoc = bedsSnap.docs.find((d) => {
      const data = d.data();
      return data.bedCode === payload.bedCode && data.ward === payload.targetWard;
    });
    if (!bedDoc) {
      throw new Error(`Bed ${payload.bedCode} was not found in ${payload.targetWard}.`);
    }
    const targetBed = hydrateWardBed(bedDoc.id, bedDoc.data());
    if (targetBed.status !== 'AVAILABLE') {
      throw new Error(
        `Bed ${payload.bedCode} is currently ${targetBed.status}. Select an AVAILABLE bed.`
      );
    }

    const displayMrn = patient.permanentMrn ?? patient.tempId;
    const nowStamp = formatNowDateStamp();
    const chartRef = doc(firestore, 'admissions', patient.id);

    const chartRecord = await runTransaction(firestore, async (transaction) => {
      const freshBed = await transaction.get(bedDoc.ref);
      if (!freshBed.exists() || freshBed.data().status !== 'AVAILABLE') {
        throw new Error(`Bed ${payload.bedCode} is no longer available.`);
      }

      const existingChartSnap = await transaction.get(chartRef);
      const updatedAdmittingDoctor = payload.admittingDoctor.trim() || patient.admittingDoctor;

      transaction.update(patientRef, {
        wardAssignment: payload.targetWard,
        bedAssignment: payload.bedCode,
        admittingDoctor: updatedAdmittingDoctor,
        statusLabel: 'Assigned Ward & Bed',
        statusTone: 'info',
        updatedAt: serverTimestamp(),
      });

      transaction.update(bedDoc.ref, {
        status: 'OCCUPIED',
        occupantPatientId: patient.id,
        occupantName: patient.fullName,
        occupantMrn: displayMrn,
        occupantAgeYears: ageYears,
        note: `Admitted by ${payload.finalizedBy}`,
        updatedAt: serverTimestamp(),
      });

      const nextChart: InpatientChartRecord = existingChartSnap.exists()
        ? {
            ...hydrateInpatientChart(existingChartSnap.id, existingChartSnap.data()),
            mrn: displayMrn,
            ward: payload.targetWard,
            bedCode: payload.bedCode,
            admittingDoctor: updatedAdmittingDoctor,
            dischargeStatus: 'Admitted',
            dischargedAt: null,
          }
        : {
            patientId: patient.id,
            mrn: displayMrn,
            fullName: patient.fullName,
            ageYears,
            biologicalSex: patient.biologicalSex,
            bloodGroup: patient.bloodGroup,
            allergies: patient.allergies,
            ward: payload.targetWard,
            bedCode: payload.bedCode,
            admittedAt: nowStamp,
            admittingDoctor: updatedAdmittingDoctor,
            primaryDiagnosis:
              ageYears < 18 ? 'Pediatric Inpatient Observation' : 'Acute Inpatient Care',
            dischargeStatus: 'Admitted',
            dischargedAt: null,
            marItems: [],
            bedsideVitals: [],
            billing: {
              invoiceNumber: `INV-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`,
              totalChargesUsd: 0,
              paidUsd: 0,
              remainingBalanceUsd: 0,
              insuranceCleared: patient.documents.insurance_guarantee.verified,
              insurerName: patient.documents.insurance_guarantee.verified
                ? 'Verified HMO Guarantee'
                : null,
              clearedAt: patient.documents.insurance_guarantee.verified ? nowStamp : null,
            },
            dischargeSummary: {
              instructions:
                'Follow ward physician discharge care plan and attend outpatient review.',
              followUpDate: 'Outpatient Follow-Up TBD',
              dischargeMedications: [],
            },
          };

      transaction.set(chartRef, {
        ...nextChart,
        updatedAt: serverTimestamp(),
      });

      return nextChart;
    });

    const updatedPatient: PatientRecord = {
      ...patient,
      wardAssignment: payload.targetWard,
      bedAssignment: payload.bedCode,
      admittingDoctor: payload.admittingDoctor.trim() || patient.admittingDoctor,
      statusLabel: 'Assigned Ward & Bed',
      statusTone: 'info',
    };

    const nextBeds = await fetchWardBeds();
    return { patient: updatedPatient, beds: nextBeds, inpatientChart: chartRecord };
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to finalize demographic ward admission.');
  }
}

export async function recordMarAdministration(payload: {
  patientId: string;
  marItemId: string;
  status: MarDoseStatus;
  nurseName: string;
  note?: string;
}): Promise<InpatientChartRecord> {
  const firestore = requireFirestore();
  try {
    const chartRef = doc(firestore, 'admissions', payload.patientId);
    const snap = await getDoc(chartRef);
    if (!snap.exists()) throw new Error('Inpatient chart not found.');

    const existing = hydrateInpatientChart(snap.id, snap.data());
    const nowTime = formatNowTimeLabel();
    const nextMarItems = existing.marItems.map((item) =>
      item.id === payload.marItemId
        ? {
            ...item,
            status: payload.status,
            administeredAt: payload.status === 'Due' ? null : nowTime,
            administeredBy: payload.status === 'Due' ? null : payload.nurseName,
            notes: payload.note?.trim() ? payload.note.trim() : item.notes,
          }
        : item
    );

    await updateDoc(chartRef, {
      marItems: nextMarItems,
      updatedAt: serverTimestamp(),
    });

    return { ...existing, marItems: nextMarItems };
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to record MAR medication administration.');
  }
}

export async function recordBedsideVitals(payload: {
  patientId: string;
  bloodPressure: string;
  temperatureC: number;
  pulseBpm: number;
  spo2Percent: number;
  respRate: number;
  painScore: number;
  nurseName: string;
}): Promise<InpatientChartRecord> {
  if (!payload.bloodPressure.trim()) {
    throw new Error('Blood Pressure is required (e.g., 120/78).');
  }
  const firestore = requireFirestore();
  try {
    const chartRef = doc(firestore, 'admissions', payload.patientId);
    const snap = await getDoc(chartRef);
    if (!snap.exists()) throw new Error('Inpatient chart not found.');

    const existing = hydrateInpatientChart(snap.id, snap.data());
    const entry: BedsideVitalEntry = {
      id: `bv-${Date.now()}`,
      bloodPressure: payload.bloodPressure.trim(),
      temperatureC: Number(payload.temperatureC.toFixed(1)),
      pulseBpm: Math.round(payload.pulseBpm),
      spo2Percent: Math.round(payload.spo2Percent),
      respRate: Math.round(payload.respRate),
      painScore: Math.max(0, Math.min(10, Math.round(payload.painScore))),
      recordedAt: formatNowTimeLabel(),
      recordedBy: payload.nurseName,
    };

    const nextVitals = [entry, ...existing.bedsideVitals];
    await updateDoc(chartRef, {
      bedsideVitals: nextVitals,
      updatedAt: serverTimestamp(),
    });

    return { ...existing, bedsideVitals: nextVitals };
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to record bedside vitals.');
  }
}

export async function invokeBreakGlassWardOverride(payload: {
  patient: InpatientChartRecord;
  staffName: string;
  staffId: string;
  roleLabel: string;
  assignedWard: string;
  reason: string;
  terminalDeviceId?: string;
}): Promise<SecurityAuditLogEntry> {
  const trimmedReason = payload.reason.trim();
  if (trimmedReason.length < 10) {
    throw new Error(
      'Enter a detailed clinical emergency justification (minimum 10 characters) to invoke Break-Glass Override.'
    );
  }

  const firestore = requireFirestore();
  try {
    if (isApiBaseConfigured) {
      return await apiRequest<SecurityAuditLogEntry>(
        `/api/admissions/${encodeURIComponent(payload.patient.patientId)}/break-glass`,
        {
          method: 'POST',
          body: JSON.stringify({
            staffName: payload.staffName,
            staffId: payload.staffId,
            roleLabel: payload.roleLabel,
            assignedWard: payload.assignedWard,
            targetPatientMrn: payload.patient.mrn,
            targetWard: payload.patient.ward,
            bedCode: payload.patient.bedCode,
            reason: trimmedReason,
            terminalDeviceId: payload.terminalDeviceId ?? 'TAB-WARD-08',
          }),
        }
      );
    }

    const now = new Date();
    const timestamp = `${now.toISOString().slice(0, 10)} ${now.toTimeString().slice(0, 8)}`;
    const entryPayload = {
      timestamp,
      staffName: payload.staffName,
      staffId: payload.staffId,
      role: payload.roleLabel,
      assignedWard: payload.assignedWard,
      targetPatientMrn: payload.patient.mrn,
      actionPerformed: `Break-Glass Chart Access · ${payload.patient.ward} (${payload.patient.bedCode})`,
      terminalDeviceId: payload.terminalDeviceId ?? 'TAB-WARD-08',
      is_emergency_override: true,
      overrideJustification: `Break-Glass Override: ${trimmedReason}`,
      createdAt: serverTimestamp(),
    };

    const createdRef = await addDoc(collection(firestore, 'audit_logs'), entryPayload);
    return {
      id: createdRef.id,
      ...entryPayload,
    };
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to record Break-Glass Override in audit log.');
  }
}

export async function completeBillingGatedDischarge(payload: {
  patientId: string;
  nurseName: string;
  instructions?: string;
}): Promise<{ chart: InpatientChartRecord; beds: WardBed[] }> {
  const firestore = requireFirestore();
  try {
    if (isApiBaseConfigured) {
      return await apiRequest<{ chart: InpatientChartRecord; beds: WardBed[] }>(
        `/api/admissions/${encodeURIComponent(payload.patientId)}/discharge`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
    }

    const chartRef = doc(firestore, 'admissions', payload.patientId);
    const snap = await getDoc(chartRef);
    if (!snap.exists()) throw new Error('Inpatient chart not found.');

    const chart = hydrateInpatientChart(snap.id, snap.data());
    if (chart.billing.remainingBalanceUsd > 0 && !chart.billing.insuranceCleared) {
      throw new Error(
        `Billing Clearance Required: Outstanding balance $${chart.billing.remainingBalanceUsd.toFixed(
          2
        )} without Insurance Clearance.`
      );
    }

    const nowStamp = formatNowDateStamp();
    const updatedChart: InpatientChartRecord = {
      ...chart,
      dischargeStatus: 'Discharged',
      dischargedAt: nowStamp,
      dischargeSummary: {
        ...chart.dischargeSummary,
        instructions: payload.instructions?.trim()
          ? payload.instructions.trim()
          : chart.dischargeSummary.instructions,
      },
    };

    await updateDoc(chartRef, {
      dischargeStatus: 'Discharged',
      dischargedAt: nowStamp,
      dischargeSummary: updatedChart.dischargeSummary,
      updatedAt: serverTimestamp(),
    });

    const bedsSnap = await getDocs(
      query(collection(firestore, 'beds'), where('bedCode', '==', chart.bedCode))
    );
    await Promise.all(
      bedsSnap.docs.map((bedDoc) =>
        updateDoc(bedDoc.ref, {
          status: 'CLEANING',
          occupantPatientId: null,
          occupantName: null,
          occupantMrn: null,
          occupantAgeYears: null,
          note: `Discharged by ${payload.nurseName} · Sanitizing`,
          updatedAt: serverTimestamp(),
        })
      )
    );

    const beds = await fetchWardBeds();
    return { chart: updatedChart, beds };
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to finalize billing-gated discharge.');
  }
}

// ============================================================================
// MODULE 6: ANCILLARY (LAB/RADIOLOGY & PHARMACY) & BILLING/INSURANCE CASHIER
// ============================================================================

export type DiagnosticModality = 'Lab' | 'Radiology';

export type DiagnosticWorkStatus = 'Ordered' | 'Collected' | 'Completed';

export interface LabAnalyteEntry {
  id: string;
  name: string;
  unit: string;
  minNormal: number;
  maxNormal: number;
  value: string;
  isAbnormal: boolean;
}

export interface RadiologyAttachment {
  fileName: string;
  fileType: 'DICOM' | 'PDF' | 'IMAGE';
  sizeLabel: string;
  uploadedAt: string;
  downloadUrl?: string | null;
}

export interface DiagnosticWorkOrder {
  id: string;
  specimenCode: string;
  patientId: string;
  patientName: string;
  mrn: string;
  ageYears: number;
  biologicalSex: BiologicalSex;
  orderingDoctor: string;
  modality: DiagnosticModality;
  testName: string;
  priority: 'STAT' | 'Routine';
  orderedAt: string;
  status: DiagnosticWorkStatus;
  specimenPrintedAt: string | null;
  analytes: LabAnalyteEntry[];
  hasAbnormalValues: boolean;
  doctorAlertSentAt: string | null;
  doctorAlertSentBy: string | null;
  radiologyNotes: string;
  radiologyImpression: string;
  radiologyAttachment: RadiologyAttachment | null;
  verifiedAt: string | null;
  verifiedBy: string | null;
}

export function evaluateAnalyteAbnormal(
  rawValue: string,
  minNormal: number,
  maxNormal: number
): boolean {
  const trimmed = rawValue.trim();
  if (!trimmed) return false;
  const num = Number(trimmed);
  if (Number.isNaN(num)) return false;
  return num < minNormal || num > maxNormal;
}

function hydrateDiagnosticOrder(id: string, data: DocumentData): DiagnosticWorkOrder {
  return {
    id,
    specimenCode: String(data.specimenCode ?? `SPC-${id.slice(-4)}`),
    patientId: String(data.patientId ?? ''),
    patientName: String(data.patientName ?? 'Unknown Patient'),
    mrn: String(data.mrn ?? ''),
    ageYears: Number(data.ageYears ?? 0),
    biologicalSex: (data.biologicalSex as BiologicalSex) ?? 'Female',
    orderingDoctor: String(data.orderingDoctor ?? ''),
    modality: (data.modality as DiagnosticModality) ?? 'Lab',
    testName: String(data.testName ?? ''),
    priority: (data.priority as 'STAT' | 'Routine') ?? 'Routine',
    orderedAt: String(data.orderedAt ?? ''),
    status: (data.status as DiagnosticWorkStatus) ?? 'Ordered',
    specimenPrintedAt: (data.specimenPrintedAt as string | null) ?? null,
    analytes: Array.isArray(data.analytes) ? (data.analytes as LabAnalyteEntry[]) : [],
    hasAbnormalValues: Boolean(data.hasAbnormalValues),
    doctorAlertSentAt: (data.doctorAlertSentAt as string | null) ?? null,
    doctorAlertSentBy: (data.doctorAlertSentBy as string | null) ?? null,
    radiologyNotes: String(data.radiologyNotes ?? ''),
    radiologyImpression: String(data.radiologyImpression ?? ''),
    radiologyAttachment: (data.radiologyAttachment as RadiologyAttachment | null) ?? null,
    verifiedAt: (data.verifiedAt as string | null) ?? null,
    verifiedBy: (data.verifiedBy as string | null) ?? null,
  };
}

export function subscribeDiagnosticWorkOrders(
  onData: (orders: DiagnosticWorkOrder[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!isFirebaseConfigured || !db) {
    onData([]);
    return () => {};
  }
  return onSnapshot(
    collection(db, 'orders_prescriptions'),
    { includeMetadataChanges: true },
    (snapshot) => {
      reportSnapshotMetadata('orders_prescriptions', snapshot.metadata);
      const orders = snapshot.docs
        .filter((d) => d.data().recordType !== 'pharmacy_rx')
        .map((d) => hydrateDiagnosticOrder(d.id, d.data()));
      onData(orders);
    },
    (err) => {
      onError?.(normalizeServiceError(err, 'Unable to stream diagnostic work orders.'));
    }
  );
}

export async function fetchDiagnosticWorkOrders(): Promise<DiagnosticWorkOrder[]> {
  const firestore = requireFirestore();
  try {
    const snapshot = await getDocs(collection(firestore, 'orders_prescriptions'));
    reportSnapshotMetadata('orders_prescriptions', snapshot.metadata);
    return snapshot.docs
      .filter((d) => d.data().recordType !== 'pharmacy_rx')
      .map((d) => hydrateDiagnosticOrder(d.id, d.data()));
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to load diagnostic work orders.');
  }
}

export async function markSpecimenBarcodePrinted(orderId: string): Promise<DiagnosticWorkOrder> {
  const firestore = requireFirestore();
  try {
    const orderRef = doc(firestore, 'orders_prescriptions', orderId);
    const snap = await getDoc(orderRef);
    if (!snap.exists()) throw new Error('Diagnostic order not found.');
    const existing = hydrateDiagnosticOrder(snap.id, snap.data());

    const specimenPrintedAt = formatNowTimeLabel();
    const status: DiagnosticWorkStatus =
      existing.status === 'Ordered' ? 'Collected' : existing.status;

    await updateDoc(orderRef, {
      status,
      specimenPrintedAt,
      updatedAt: serverTimestamp(),
    });

    await addDoc(collection(firestore, 'documents_prints'), {
      recordType: 'specimen_barcode',
      orderId,
      specimenCode: existing.specimenCode,
      mrn: existing.mrn,
      printedAt: new Date().toISOString(),
      createdAt: serverTimestamp(),
    });

    return { ...existing, status, specimenPrintedAt };
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to mark specimen barcode printed.');
  }
}

export async function submitStructuredLabResults(payload: {
  orderId: string;
  analyteValues: Record<string, string>;
  alertOrderingDoctor: boolean;
  technicianName: string;
}): Promise<DiagnosticWorkOrder> {
  const firestore = requireFirestore();
  try {
    const orderRef = doc(firestore, 'orders_prescriptions', payload.orderId);
    const snap = await getDoc(orderRef);
    if (!snap.exists()) throw new Error('Lab order not found.');
    const order = hydrateDiagnosticOrder(snap.id, snap.data());

    const updatedAnalytes = order.analytes.map((a) => {
      const val = payload.analyteValues[a.id] ?? a.value;
      const isAbnormal = evaluateAnalyteAbnormal(val, a.minNormal, a.maxNormal);
      return { ...a, value: val.trim(), isAbnormal };
    });

    if (updatedAnalytes.some((a) => !a.value)) {
      throw new Error('Enter numeric values for all analytes before releasing the lab report.');
    }

    const hasAbnormalValues = updatedAnalytes.some((a) => a.isAbnormal);
    const nowTime = formatNowTimeLabel();
    const doctorAlertSentAt =
      hasAbnormalValues && payload.alertOrderingDoctor ? nowTime : order.doctorAlertSentAt;
    const doctorAlertSentBy =
      hasAbnormalValues && payload.alertOrderingDoctor
        ? payload.technicianName
        : order.doctorAlertSentBy;

    await updateDoc(orderRef, {
      analytes: updatedAnalytes,
      hasAbnormalValues,
      status: 'Completed',
      verifiedAt: nowTime,
      verifiedBy: payload.technicianName,
      doctorAlertSentAt,
      doctorAlertSentBy,
      updatedAt: serverTimestamp(),
    });

    return {
      ...order,
      analytes: updatedAnalytes,
      hasAbnormalValues,
      status: 'Completed',
      verifiedAt: nowTime,
      verifiedBy: payload.technicianName,
      doctorAlertSentAt,
      doctorAlertSentBy,
    };
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to submit structured lab results.');
  }
}

export async function submitRadiologyReport(payload: {
  orderId: string;
  notes: string;
  impression: string;
  attachment: RadiologyAttachment | null;
  file?: File | null;
  technicianName: string;
}): Promise<DiagnosticWorkOrder> {
  if (!payload.notes.trim() || !payload.impression.trim()) {
    throw new Error('Enter imaging interpretation notes and final diagnostic impression.');
  }
  const firestore = requireFirestore();
  try {
    const orderRef = doc(firestore, 'orders_prescriptions', payload.orderId);
    const snap = await getDoc(orderRef);
    if (!snap.exists()) throw new Error('Radiology order not found.');
    const existing = hydrateDiagnosticOrder(snap.id, snap.data());

    let attachmentToSave = payload.attachment;
    if (payload.file) {
      const ext = payload.file.name.split('.').pop()?.toLowerCase() ?? '';
      const fileType: RadiologyAttachment['fileType'] =
        ext === 'dcm' || ext === 'dicom' ? 'DICOM' : ext === 'pdf' ? 'PDF' : 'IMAGE';
      const sizeKb = Math.max(1, Math.round(payload.file.size / 1024));
      const storagePath = `documents/${existing.mrn}/radiology_${existing.id}_${Date.now()}_${payload.file.name}`;
      const downloadUrl = await uploadToClinicStorage(storagePath, payload.file);

      attachmentToSave = {
        fileName: payload.file.name,
        fileType,
        sizeLabel: sizeKb >= 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`,
        uploadedAt: formatNowTimeLabel(),
        downloadUrl,
      };

      await addDoc(collection(firestore, 'documents_prints'), {
        recordType: 'radiology_attachment',
        orderId: existing.id,
        mrn: existing.mrn,
        fileName: payload.file.name,
        fileType,
        storagePath,
        downloadUrl,
        uploadedBy: payload.technicianName,
        uploadedAt: new Date().toISOString(),
        createdAt: serverTimestamp(),
      });
    }

    const nowTime = formatNowTimeLabel();
    await updateDoc(orderRef, {
      radiologyNotes: payload.notes.trim(),
      radiologyImpression: payload.impression.trim(),
      radiologyAttachment: attachmentToSave,
      status: 'Completed',
      verifiedAt: nowTime,
      verifiedBy: payload.technicianName,
      updatedAt: serverTimestamp(),
    });

    return {
      ...existing,
      radiologyNotes: payload.notes.trim(),
      radiologyImpression: payload.impression.trim(),
      radiologyAttachment: attachmentToSave,
      status: 'Completed',
      verifiedAt: nowTime,
      verifiedBy: payload.technicianName,
    };
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to release radiology report.');
  }
}

// --- 6.2 Clinical Pharmacy Dispensing & Safety APIs ---

export type PharmacyUnitLabel = 'tablets' | 'capsules' | 'mL' | 'ampoules';

export interface PharmacyInventoryBatch {
  id: string;
  skuCode: string;
  drugName: string;
  drugClass: string;
  strength: string;
  batchNumber: string;
  expiryDate: string;
  isExpired: boolean;
  unitLabel: PharmacyUnitLabel;
  availableUnits: number;
  reorderThresholdUnits: number;
  unitPriceUsd: number;
  pediatricMaxMgPerKgDose: number | null;
  doseMgPerUnit: number;
}

export interface PharmacyPrescriptionOrder {
  id: string;
  patientId: string;
  patientName: string;
  mrn: string;
  ageYears: number;
  weightKg: number;
  biologicalSex: BiologicalSex;
  allergies: string[];
  prescribingDoctor: string;
  orderedAt: string;
  batchId: string;
  drugName: string;
  drugClass: string;
  prescribedDosageText: string;
  singleDoseMg: number;
  prescribedUnits: number;
  dispensedUnits: number;
  unitLabel: PharmacyUnitLabel;
  status: 'Pending' | 'Dispensed' | 'Blocked';
  dispensedAt: string | null;
  dispensedBy: string | null;
}

export interface PharmacySafetyEvaluation {
  hasAllergyConflict: boolean;
  allergyConflictReason: string | null;
  isExpiredBatch: boolean;
  expiredBatchReason: string | null;
  hasPediatricDosingWarning: boolean;
  pediatricDosingMessage: string | null;
  stockTone: SemanticBadgeTone;
  stockBadgeLabel: string;
  dispenseBlocked: boolean;
}

export function evaluatePharmacySafety(
  rx: PharmacyPrescriptionOrder,
  batch: PharmacyInventoryBatch | undefined
): PharmacySafetyEvaluation {
  const lowerAllergies = rx.allergies.map((a) => a.toLowerCase());
  const drugMeta = `${rx.drugName} ${rx.drugClass}`.toLowerCase();
  const matchedAllergy = rx.allergies.find((_, idx) => {
    const token = lowerAllergies[idx];
    if (!token) return false;
    if (token.includes('penicillin')) {
      return (
        drugMeta.includes('penicillin') ||
        drugMeta.includes('amoxicillin') ||
        drugMeta.includes('ampicillin')
      );
    }
    if (token.includes('sulfa')) {
      return drugMeta.includes('sulfa') || drugMeta.includes('cotrimoxazole');
    }
    return drugMeta.includes(token);
  });

  const hasAllergyConflict = Boolean(matchedAllergy);
  const allergyConflictReason = matchedAllergy
    ? `DRUG-ALLERGY CONFLICT: Patient has documented "${matchedAllergy}" allergy incompatible with ${rx.drugName}. Dispensing blocked.`
    : null;

  const isExpiredBatch = Boolean(batch?.isExpired);
  const expiredBatchReason =
    isExpiredBatch && batch
      ? `EXPIRED BATCH BLOCKED: Batch #${batch.batchNumber} expired on ${batch.expiryDate}. Quarantine and select a valid FEFO batch.`
      : null;

  let hasPediatricDosingWarning = false;
  let pediatricDosingMessage: string | null = null;

  if (rx.ageYears < 18) {
    const maxPerKg = batch?.pediatricMaxMgPerKgDose ?? null;
    if (maxPerKg !== null) {
      const maxSafeMg = Number((maxPerKg * rx.weightKg).toFixed(1));
      if (rx.singleDoseMg > maxSafeMg) {
        hasPediatricDosingWarning = true;
        pediatricDosingMessage = `PEDIATRIC DOSE CHECK (<18y · ${rx.weightKg} kg): Prescribed ${rx.singleDoseMg} mg/dose exceeds ${maxPerKg} mg/kg limit (Max safe: ${maxSafeMg} mg/dose).`;
      } else {
        pediatricDosingMessage = `Pediatric weight-based check (${rx.weightKg} kg): ${rx.singleDoseMg} mg/dose is within safe limit (≤ ${maxSafeMg} mg/dose).`;
      }
    } else {
      hasPediatricDosingWarning = true;
      pediatricDosingMessage = `PEDIATRIC CAUTION (<18y · ${rx.weightKg} kg): Verify age/weight dosing protocol before dispensing.`;
    }
  }

  let stockTone: SemanticBadgeTone = 'success';
  let stockBadgeLabel = 'Stock OK';
  if (!batch || batch.isExpired) {
    stockTone = 'danger';
    stockBadgeLabel = 'Expired';
  } else if (batch.availableUnits <= 0) {
    stockTone = 'danger';
    stockBadgeLabel = 'Out of Stock';
  } else if (batch.availableUnits <= batch.reorderThresholdUnits) {
    stockTone = 'warning';
    stockBadgeLabel = `Low Stock (${batch.availableUnits} ${batch.unitLabel})`;
  } else {
    stockTone = 'success';
    stockBadgeLabel = `Stock OK (${batch.availableUnits} ${batch.unitLabel})`;
  }

  return {
    hasAllergyConflict,
    allergyConflictReason,
    isExpiredBatch,
    expiredBatchReason,
    hasPediatricDosingWarning,
    pediatricDosingMessage,
    stockTone,
    stockBadgeLabel,
    dispenseBlocked: hasAllergyConflict || isExpiredBatch || !batch || batch.availableUnits <= 0,
  };
}

function hydrateInventoryBatch(id: string, data: DocumentData): PharmacyInventoryBatch {
  const expiryDate = String(data.expiryDate ?? '2099-12-31');
  const todayIso = new Date().toISOString().slice(0, 10);
  return {
    id,
    skuCode: String(data.skuCode ?? id),
    drugName: String(data.drugName ?? ''),
    drugClass: String(data.drugClass ?? ''),
    strength: String(data.strength ?? ''),
    batchNumber: String(data.batchNumber ?? ''),
    expiryDate,
    isExpired: Boolean(data.isExpired) || expiryDate < todayIso,
    unitLabel: (data.unitLabel as PharmacyUnitLabel) ?? 'tablets',
    availableUnits: Number(data.availableUnits ?? 0),
    reorderThresholdUnits: Number(data.reorderThresholdUnits ?? 10),
    unitPriceUsd: Number(data.unitPriceUsd ?? 0),
    pediatricMaxMgPerKgDose:
      data.pediatricMaxMgPerKgDose !== null && data.pediatricMaxMgPerKgDose !== undefined
        ? Number(data.pediatricMaxMgPerKgDose)
        : null,
    doseMgPerUnit: Number(data.doseMgPerUnit ?? 0),
  };
}

function hydratePharmacyRx(id: string, data: DocumentData): PharmacyPrescriptionOrder {
  return {
    id,
    patientId: String(data.patientId ?? ''),
    patientName: String(data.patientName ?? 'Unknown Patient'),
    mrn: String(data.mrn ?? ''),
    ageYears: Number(data.ageYears ?? 0),
    weightKg: Number(data.weightKg ?? 65),
    biologicalSex: (data.biologicalSex as BiologicalSex) ?? 'Female',
    allergies: Array.isArray(data.allergies) ? (data.allergies as string[]) : [],
    prescribingDoctor: String(data.prescribingDoctor ?? ''),
    orderedAt: String(data.orderedAt ?? ''),
    batchId: String(data.batchId ?? ''),
    drugName: String(data.drugName ?? ''),
    drugClass: String(data.drugClass ?? ''),
    prescribedDosageText: String(data.prescribedDosageText ?? ''),
    singleDoseMg: Number(data.singleDoseMg ?? 0),
    prescribedUnits: Number(data.prescribedUnits ?? 0),
    dispensedUnits: Number(data.dispensedUnits ?? 0),
    unitLabel: (data.unitLabel as PharmacyUnitLabel) ?? 'tablets',
    status: (data.status as 'Pending' | 'Dispensed' | 'Blocked') ?? 'Pending',
    dispensedAt: (data.dispensedAt as string | null) ?? null,
    dispensedBy: (data.dispensedBy as string | null) ?? null,
  };
}

export function subscribePharmacyWorkspaceData(
  onData: (payload: {
    prescriptions: PharmacyPrescriptionOrder[];
    batches: PharmacyInventoryBatch[];
  }) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!isFirebaseConfigured || !db) {
    onData({ prescriptions: [], batches: [] });
    return () => {};
  }

  let latestPrescriptions: PharmacyPrescriptionOrder[] = [];
  let latestBatches: PharmacyInventoryBatch[] = [];

  const unsubRx = onSnapshot(
    query(collection(db, 'orders_prescriptions'), where('recordType', '==', 'pharmacy_rx')),
    { includeMetadataChanges: true },
    (snapshot) => {
      reportSnapshotMetadata('pharmacy_rx', snapshot.metadata);
      latestPrescriptions = mapSnapshotDocs(snapshot, hydratePharmacyRx);
      onData({ prescriptions: latestPrescriptions, batches: latestBatches });
    },
    (err) => {
      onError?.(normalizeServiceError(err, 'Unable to stream pharmacy prescription queue.'));
    }
  );

  const unsubBatches = onSnapshot(
    collection(db, 'inventory_items'),
    { includeMetadataChanges: true },
    (snapshot) => {
      reportSnapshotMetadata('inventory_items', snapshot.metadata);
      latestBatches = mapSnapshotDocs(snapshot, hydrateInventoryBatch);
      onData({ prescriptions: latestPrescriptions, batches: latestBatches });
    },
    (err) => {
      onError?.(normalizeServiceError(err, 'Unable to stream pharmacy inventory batches.'));
    }
  );

  return () => {
    unsubRx();
    unsubBatches();
  };
}

export async function fetchPharmacyWorkspaceData(): Promise<{
  prescriptions: PharmacyPrescriptionOrder[];
  batches: PharmacyInventoryBatch[];
}> {
  const firestore = requireFirestore();
  try {
    const [rxSnap, batchSnap] = await Promise.all([
      getDocs(
        query(collection(firestore, 'orders_prescriptions'), where('recordType', '==', 'pharmacy_rx'))
      ),
      getDocs(collection(firestore, 'inventory_items')),
    ]);
    reportSnapshotMetadata('pharmacy_rx', rxSnap.metadata);
    reportSnapshotMetadata('inventory_items', batchSnap.metadata);
    return {
      prescriptions: mapSnapshotDocs(rxSnap, hydratePharmacyRx),
      batches: mapSnapshotDocs(batchSnap, hydrateInventoryBatch),
    };
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to load pharmacy queue and batch inventory.');
  }
}

export async function dispensePharmacyUnits(payload: {
  rxId: string;
  unitsToDispense: number;
  pharmacistName: string;
  pediatricDoseAdjustedConfirmed?: boolean;
}): Promise<{
  prescriptions: PharmacyPrescriptionOrder[];
  batches: PharmacyInventoryBatch[];
}> {
  const firestore = requireFirestore();
  try {
    if (isApiBaseConfigured) {
      return await apiRequest<{
        prescriptions: PharmacyPrescriptionOrder[];
        batches: PharmacyInventoryBatch[];
      }>('/api/pharmacy/dispense', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }

    const rxRef = doc(firestore, 'orders_prescriptions', payload.rxId);
    const rxSnap = await getDoc(rxRef);
    if (!rxSnap.exists()) throw new Error('Prescription order not found.');
    const rx = hydratePharmacyRx(rxSnap.id, rxSnap.data());

    const batchRef = doc(firestore, 'inventory_items', rx.batchId);
    await runTransaction(firestore, async (transaction) => {
      const freshRxSnap = await transaction.get(rxRef);
      const freshBatchSnap = await transaction.get(batchRef);
      if (!freshRxSnap.exists()) throw new Error('Prescription order not found.');
      if (!freshBatchSnap.exists()) throw new Error('Linked medication batch not found.');

      const freshRx = hydratePharmacyRx(freshRxSnap.id, freshRxSnap.data());
      const freshBatch = hydrateInventoryBatch(freshBatchSnap.id, freshBatchSnap.data());

      const safety = evaluatePharmacySafety(freshRx, freshBatch);
      if (safety.hasAllergyConflict) {
        throw new Error(safety.allergyConflictReason ?? 'Drug-allergy conflict detected.');
      }
      if (safety.isExpiredBatch) {
        throw new Error(safety.expiredBatchReason ?? 'Expired medication batch is blocked.');
      }
      if (safety.hasPediatricDosingWarning && !payload.pediatricDoseAdjustedConfirmed) {
        throw new Error(
          'Pediatric weight-based dosing alert requires pharmacist dose-adjustment confirmation before dispensing.'
        );
      }
      if (!Number.isFinite(payload.unitsToDispense) || payload.unitsToDispense <= 0) {
        throw new Error(`Enter a valid unit quantity (${freshBatch.unitLabel}) to dispense.`);
      }
      if (payload.unitsToDispense > freshBatch.availableUnits) {
        throw new Error(
          `Insufficient batch stock: requested ${payload.unitsToDispense} ${freshBatch.unitLabel}, only ${freshBatch.availableUnits} available.`
        );
      }

      transaction.update(batchRef, {
        availableUnits: freshBatch.availableUnits - payload.unitsToDispense,
        updatedAt: serverTimestamp(),
      });
      transaction.update(rxRef, {
        dispensedUnits: freshRx.dispensedUnits + payload.unitsToDispense,
        status: 'Dispensed',
        dispensedAt: formatNowTimeLabel(),
        dispensedBy: payload.pharmacistName,
        updatedAt: serverTimestamp(),
      });
    });

    return fetchPharmacyWorkspaceData();
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to dispense pharmacy units.');
  }
}

// --- 6.3 Billing & Insurance Co-Pay Split Cashier APIs ---

export type BillingItemCategory = 'Consultation' | 'Ward Bed' | 'Lab / Radiology' | 'Pharmacy';

export type PaymentMethodType = 'Cash' | 'MTN MoMo' | 'Orange Money';

export interface InvoiceLineItem {
  id: string;
  dedupeKey: string;
  category: BillingItemCategory;
  description: string;
  quantityLabel: string;
  unitPriceUsd: number;
  lineTotalUsd: number;
}

export interface CashierInvoiceRecord {
  id: string;
  invoiceNumber: string;
  patientId: string;
  patientName: string;
  mrn: string;
  wardSummary: string;
  insurerName: string | null;
  insuranceCoveragePercent: number;
  lineItems: InvoiceLineItem[];
  totalAmountUsd: number;
  insuranceCoveredUsd: number;
  patientPayableUsd: number;
  paidAmountUsd: number;
  status: 'PENDING' | 'PAID / INSURANCE_CLEARED';
  paymentMethod: PaymentMethodType | null;
  paymentReference: string | null;
  settledAt: string | null;
  collectedBy: string | null;
}

function deduplicateInvoiceLines(items: InvoiceLineItem[]): InvoiceLineItem[] {
  const seen = new Set<string>();
  const out: InvoiceLineItem[] = [];
  for (const item of items) {
    if (seen.has(item.dedupeKey)) continue;
    seen.add(item.dedupeKey);
    out.push(item);
  }
  return out;
}

function buildInvoiceAmounts(lineItems: InvoiceLineItem[], coveragePercent: number) {
  const deduped = deduplicateInvoiceLines(lineItems);
  const totalAmountUsd = Number(deduped.reduce((sum, l) => sum + l.lineTotalUsd, 0).toFixed(2));
  const clampedPct = Math.max(0, Math.min(100, coveragePercent));
  const insuranceCoveredUsd = Number(((totalAmountUsd * clampedPct) / 100).toFixed(2));
  const patientPayableUsd = Number(Math.max(0, totalAmountUsd - insuranceCoveredUsd).toFixed(2));
  return {
    lineItems: deduped,
    totalAmountUsd,
    insuranceCoveredUsd,
    patientPayableUsd,
  };
}

function hydrateCashierInvoice(id: string, data: DocumentData): CashierInvoiceRecord {
  const rawItems = Array.isArray(data.lineItems) ? (data.lineItems as InvoiceLineItem[]) : [];
  const pct = Number(data.insuranceCoveragePercent ?? 0);
  const computed = buildInvoiceAmounts(rawItems, pct);
  return {
    id,
    invoiceNumber: String(data.invoiceNumber ?? id),
    patientId: String(data.patientId ?? ''),
    patientName: String(data.patientName ?? 'Unknown Patient'),
    mrn: String(data.mrn ?? ''),
    wardSummary: String(data.wardSummary ?? ''),
    insurerName: (data.insurerName as string | null) ?? null,
    insuranceCoveragePercent: pct,
    ...computed,
    paidAmountUsd: Number(data.paidAmountUsd ?? 0),
    status: (data.status as 'PENDING' | 'PAID / INSURANCE_CLEARED') ?? 'PENDING',
    paymentMethod: (data.paymentMethod as PaymentMethodType | null) ?? null,
    paymentReference: (data.paymentReference as string | null) ?? null,
    settledAt: (data.settledAt as string | null) ?? null,
    collectedBy: (data.collectedBy as string | null) ?? null,
  };
}

export function subscribeCashierInvoices(
  onData: (invoices: CashierInvoiceRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!isFirebaseConfigured || !db) {
    onData([]);
    return () => {};
  }
  return onSnapshot(
    collection(db, 'billing_invoices'),
    { includeMetadataChanges: true },
    (snapshot) => {
      reportSnapshotMetadata('billing_invoices', snapshot.metadata);
      onData(mapSnapshotDocs(snapshot, hydrateCashierInvoice));
    },
    (err) => {
      onError?.(normalizeServiceError(err, 'Unable to stream cashier billing invoices.'));
    }
  );
}

export async function fetchCashierInvoices(): Promise<CashierInvoiceRecord[]> {
  const firestore = requireFirestore();
  try {
    const snapshot = await getDocs(collection(firestore, 'billing_invoices'));
    reportSnapshotMetadata('billing_invoices', snapshot.metadata);
    return mapSnapshotDocs(snapshot, hydrateCashierInvoice);
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to fetch cashier billing invoices.');
  }
}

export async function updateInvoiceCoPaySplit(payload: {
  invoiceId: string;
  insurerName: string | null;
  insuranceCoveragePercent: number;
}): Promise<CashierInvoiceRecord> {
  const firestore = requireFirestore();
  try {
    const invRef = doc(firestore, 'billing_invoices', payload.invoiceId);
    const snap = await getDoc(invRef);
    if (!snap.exists()) throw new Error('Invoice not found.');

    const existing = hydrateCashierInvoice(snap.id, snap.data());
    const clampedPct = Math.max(0, Math.min(100, payload.insuranceCoveragePercent));
    const amounts = buildInvoiceAmounts(existing.lineItems, clampedPct);

    await updateDoc(invRef, {
      insurerName: payload.insurerName,
      insuranceCoveragePercent: clampedPct,
      ...amounts,
      updatedAt: serverTimestamp(),
    });

    return {
      ...existing,
      insurerName: payload.insurerName,
      insuranceCoveragePercent: clampedPct,
      ...amounts,
    };
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to update insurance co-pay split.');
  }
}

export async function settleCashierInvoicePayment(payload: {
  invoiceId: string;
  paymentMethod: PaymentMethodType;
  paymentReference: string;
  cashierName: string;
}): Promise<CashierInvoiceRecord> {
  if (
    (payload.paymentMethod === 'MTN MoMo' || payload.paymentMethod === 'Orange Money') &&
    !payload.paymentReference.trim()
  ) {
    throw new Error(
      `Enter the ${payload.paymentMethod} transaction reference or subscriber phone.`
    );
  }

  const firestore = requireFirestore();
  try {
    if (isApiBaseConfigured) {
      return await apiRequest<CashierInvoiceRecord>('/api/billing/settle', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }

    const invRef = doc(firestore, 'billing_invoices', payload.invoiceId);
    const snap = await getDoc(invRef);
    if (!snap.exists()) throw new Error('Invoice not found.');
    const existing = hydrateCashierInvoice(snap.id, snap.data());

    const nowStamp = formatNowDateStamp();
    const resolvedRef =
      payload.paymentReference.trim() || `CASH-${Math.floor(10000 + Math.random() * 90000)}`;

    await updateDoc(invRef, {
      paidAmountUsd: existing.patientPayableUsd,
      status: 'PAID / INSURANCE_CLEARED',
      paymentMethod: payload.paymentMethod,
      paymentReference: resolvedRef,
      settledAt: nowStamp,
      collectedBy: payload.cashierName,
      updatedAt: serverTimestamp(),
    });

    const admissionRef = doc(firestore, 'admissions', existing.patientId);
    const admissionSnap = await getDoc(admissionRef);
    if (admissionSnap.exists()) {
      const admData = admissionSnap.data();
      const existingBilling = (admData.billing ?? {}) as Partial<InpatientBillingClearance>;
      await updateDoc(admissionRef, {
        billing: {
          ...existingBilling,
          invoiceNumber: existing.invoiceNumber,
          totalChargesUsd: existing.totalAmountUsd,
          paidUsd: existing.totalAmountUsd,
          remainingBalanceUsd: 0,
          insuranceCleared: existing.insuranceCoveragePercent > 0,
          insurerName: existing.insurerName,
          clearedAt: nowStamp,
        },
        updatedAt: serverTimestamp(),
      });
    }

    return {
      ...existing,
      paidAmountUsd: existing.patientPayableUsd,
      status: 'PAID / INSURANCE_CLEARED',
      paymentMethod: payload.paymentMethod,
      paymentReference: resolvedRef,
      settledAt: nowStamp,
      collectedBy: payload.cashierName,
    };
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to settle invoice payment.');
  }
}

// ============================================================================
// MODULE 7: PUBLIC PATIENT SELF-SERVICE PORTAL (FIRESTORE + STORAGE)
// ============================================================================

export type PatientAppointmentDepartment =
  | 'General OPD'
  | 'Maternity/ANC'
  | 'Pediatrics'
  | 'Specialist Clinic';

export interface PatientAppointmentBooking {
  id: string;
  patientId: string;
  mrnOrTempId: string;
  patientName: string;
  department: PatientAppointmentDepartment;
  preferredDate: string;
  preferredTime: string;
  reason: string;
  queueToken: string;
  deskOrRoom: string;
  assignedClinician: string;
  status: 'Confirmed' | 'Checked In';
  bookedAt: string;
}

export interface HomeVitalDiaryEntry {
  id: string;
  patientId: string;
  dateLabel: string;
  timestampLabel: string;
  systolic: number;
  diastolic: number;
  bloodGlucoseMgDl: number;
  temperatureC: number;
  symptoms: string;
  sourceLabel: 'Patient-Reported';
}

export interface PatientSelfServiceBundle {
  patient: PatientRecord;
  clinicalDiagnoses: string[];
  appointments: PatientAppointmentBooking[];
  homeVitalsDiary: HomeVitalDiaryEntry[];
  diagnosticReports: DiagnosticWorkOrder[];
  invoices: CashierInvoiceRecord[];
}

function hydrateAppointment(id: string, data: DocumentData): PatientAppointmentBooking {
  return {
    id,
    patientId: String(data.patientId ?? ''),
    mrnOrTempId: String(data.mrnOrTempId ?? ''),
    patientName: String(data.patientName ?? ''),
    department: (data.department as PatientAppointmentDepartment) ?? 'General OPD',
    preferredDate: String(data.preferredDate ?? ''),
    preferredTime: String(data.preferredTime ?? ''),
    reason: String(data.reason ?? ''),
    queueToken: String(data.queueToken ?? ''),
    deskOrRoom: String(data.deskOrRoom ?? ''),
    assignedClinician: String(data.assignedClinician ?? ''),
    status: (data.status as 'Confirmed' | 'Checked In') ?? 'Confirmed',
    bookedAt: String(data.bookedAt ?? ''),
  };
}

function hydrateHomeVital(id: string, data: DocumentData): HomeVitalDiaryEntry {
  return {
    id,
    patientId: String(data.patientId ?? ''),
    dateLabel: String(data.dateLabel ?? ''),
    timestampLabel: String(data.timestampLabel ?? ''),
    systolic: Number(data.systolic ?? 120),
    diastolic: Number(data.diastolic ?? 80),
    bloodGlucoseMgDl: Number(data.bloodGlucoseMgDl ?? 95),
    temperatureC: Number(data.temperatureC ?? 36.8),
    symptoms: String(data.symptoms ?? ''),
    sourceLabel: 'Patient-Reported',
  };
}

export async function fetchPatientSelfServiceBundle(
  identifier: string
): Promise<PatientSelfServiceBundle> {
  const firestore = requireFirestore();
  try {
    const matched = await getPatientByIdentifier(identifier);
    if (!matched) {
      throw new Error(
        'No patient profile linked to this account yet. Complete self-registration or visit Reception.'
      );
    }

    const mrnOrTemp = matched.permanentMrn ?? matched.tempId;

    const [consultSnap, vitalsSnap, ordersSnap, invoicesSnap] = await Promise.all([
      getDocs(query(collection(firestore, 'consultations'), where('patientId', '==', matched.id))),
      getDocs(
        query(collection(firestore, 'patient_health_logs'), where('patientId', '==', matched.id))
      ),
      getDocs(
        query(collection(firestore, 'orders_prescriptions'), where('patientId', '==', matched.id))
      ),
      getDocs(
        query(collection(firestore, 'billing_invoices'), where('patientId', '==', matched.id))
      ),
    ]);

    const clinicalDiagnoses: string[] = [];
    const appointments: PatientAppointmentBooking[] = [];

    consultSnap.docs.forEach((d) => {
      const data = d.data();
      if (data.recordType === 'appointment') {
        appointments.push(hydrateAppointment(d.id, data));
      } else if (!data.recordType || data.recordType === 'encounter') {
        const enc = hydrateEncounter(d.id, data);
        enc.diagnoses.forEach((dx) => {
          clinicalDiagnoses.push(`${dx.icd10Code} · ${dx.description}`);
        });
      }
    });

    const homeVitalsDiary = mapSnapshotDocs(vitalsSnap, hydrateHomeVital);
    const diagnosticReports = ordersSnap.docs
      .filter((d) => d.data().recordType !== 'pharmacy_rx')
      .map((d) => hydrateDiagnosticOrder(d.id, d.data()));
    const invoices = mapSnapshotDocs(invoicesSnap, hydrateCashierInvoice);

    if (clinicalDiagnoses.length === 0 && matched.statusLabel) {
      clinicalDiagnoses.push(`Portal Status · ${matched.wardAssignment} (${mrnOrTemp})`);
    }

    return {
      patient: matched,
      clinicalDiagnoses,
      appointments,
      homeVitalsDiary,
      diagnosticReports,
      invoices,
    };
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to load patient portal bundle.');
  }
}

export async function updatePatientSelfServiceContact(payload: {
  patientId: string;
  phone: string;
  address: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
}): Promise<PatientRecord> {
  if (!payload.phone.trim()) throw new Error('Phone Number cannot be empty.');
  if (!payload.address.trim()) throw new Error('Home Address cannot be empty.');
  if (!payload.emergencyContactName.trim() || !payload.emergencyContactPhone.trim()) {
    throw new Error('Emergency Contact Name and Phone are required.');
  }

  const firestore = requireFirestore();
  try {
    const patientRef = doc(firestore, 'patients', payload.patientId);
    await updateDoc(patientRef, {
      phone: payload.phone.trim(),
      address: payload.address.trim(),
      emergencyContactName: payload.emergencyContactName.trim(),
      emergencyContactPhone: payload.emergencyContactPhone.trim(),
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(patientRef);
    if (!snap.exists()) throw new Error('Patient profile not found.');
    return hydratePatientRecord(snap.id, snap.data());
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to update patient contact details.');
  }
}

const DEPARTMENT_BOOKING_META: Record<
  PatientAppointmentDepartment,
  { prefix: string; deskOrRoom: string; clinician: string }
> = {
  'General OPD': {
    prefix: 'OPD',
    deskOrRoom: 'General OPD Consult Room 3',
    clinician: 'On-Duty OPD Clinician',
  },
  'Maternity/ANC': {
    prefix: 'MAT',
    deskOrRoom: 'Maternity & ANC Suite 1',
    clinician: 'On-Duty Obstetric Clinician',
  },
  Pediatrics: {
    prefix: 'PED',
    deskOrRoom: 'Pediatric Clinic Room 2',
    clinician: 'On-Duty Pediatric Clinician',
  },
  'Specialist Clinic': {
    prefix: 'SPC',
    deskOrRoom: 'Specialist Consult Wing B',
    clinician: 'On-Call Specialist',
  },
};

export async function bookPatientAppointment(payload: {
  patientId: string;
  department: PatientAppointmentDepartment;
  preferredDate: string;
  preferredTime: string;
  reason: string;
}): Promise<PatientAppointmentBooking> {
  if (!payload.preferredDate.trim() || !payload.preferredTime.trim()) {
    throw new Error('Select both a preferred date and time slot.');
  }
  const firestore = requireFirestore();
  try {
    const patSnap = await getDoc(doc(firestore, 'patients', payload.patientId));
    if (!patSnap.exists()) throw new Error('Patient profile not found.');
    const patient = hydratePatientRecord(patSnap.id, patSnap.data());

    const meta = DEPARTMENT_BOOKING_META[payload.department];
    const tokenNum = Math.floor(10 + Math.random() * 89);
    const queueToken = `Q-${meta.prefix}-${tokenNum}`;
    const bookingId = `APT-${Date.now().toString().slice(-6)}`;

    const booking: PatientAppointmentBooking = {
      id: bookingId,
      patientId: patient.id,
      mrnOrTempId: patient.permanentMrn ?? patient.tempId,
      patientName: patient.fullName,
      department: payload.department,
      preferredDate: payload.preferredDate,
      preferredTime: payload.preferredTime,
      reason: payload.reason.trim() || `${payload.department} follow-up consultation`,
      queueToken,
      deskOrRoom: meta.deskOrRoom,
      assignedClinician: meta.clinician,
      status: 'Confirmed',
      bookedAt: formatNowDateStamp(),
    };

    await setDoc(doc(firestore, 'consultations', bookingId), {
      recordType: 'appointment',
      ...booking,
      createdAt: serverTimestamp(),
    });

    return booking;
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to book patient appointment.');
  }
}

export async function uploadPatientPortalDocument(payload: {
  patientId: string;
  docKey: 'identity_doc' | 'insurance_guarantee' | 'guardian_consent';
  fileName: string;
  file?: File;
  guardianName?: string;
}): Promise<PatientRecord> {
  if (!payload.file && !payload.fileName.trim()) {
    throw new Error('Select a document file to upload.');
  }
  const firestore = requireFirestore();
  try {
    const patientRef = doc(firestore, 'patients', payload.patientId);
    const snap = await getDoc(patientRef);
    if (!snap.exists()) throw new Error('Patient profile not found.');
    const existing = hydratePatientRecord(snap.id, snap.data());

    const mrnOrTemp = existing.permanentMrn ?? existing.tempId;
    let uploadedFileUrl = existing.documents[payload.docKey].uploadedFileUrl ?? null;
    const resolvedName = payload.file ? payload.file.name : payload.fileName.trim();

    if (payload.file) {
      const storagePath = `documents/${mrnOrTemp}/${payload.docKey}_${Date.now()}_${payload.file.name}`;
      uploadedFileUrl = await uploadToClinicStorage(storagePath, payload.file);

      await addDoc(collection(firestore, 'documents_prints'), {
        recordType: 'patient_portal_upload',
        patientId: existing.id,
        mrn: mrnOrTemp,
        docKey: payload.docKey,
        fileName: payload.file.name,
        storagePath,
        downloadUrl: uploadedFileUrl,
        uploadedBy: existing.fullName,
        uploadedAt: new Date().toISOString(),
        createdAt: serverTimestamp(),
      });
    }

    const updatedDoc: AdmissionDocumentItem = {
      ...existing.documents[payload.docKey],
      uploadedFileName: resolvedName,
      uploadedFileUrl,
      verified: false,
      verifiedAt: null,
      verifiedBy: null,
    };

    const nextGuardianName =
      payload.docKey === 'guardian_consent' && payload.guardianName?.trim()
        ? payload.guardianName.trim()
        : existing.guardianName;
    const nextGuardianIdUploaded =
      payload.docKey === 'guardian_consent' ? true : existing.guardianIdUploaded;
    const nextGuardianSig =
      payload.docKey === 'guardian_consent' ? true : existing.guardianSignatureCaptured;
    const nextDocuments = {
      ...existing.documents,
      [payload.docKey]: updatedDoc,
    };

    await updateDoc(patientRef, {
      guardianName: nextGuardianName,
      guardianIdUploaded: nextGuardianIdUploaded,
      guardianSignatureCaptured: nextGuardianSig,
      documents: nextDocuments,
      updatedAt: serverTimestamp(),
    });

    return {
      ...existing,
      guardianName: nextGuardianName,
      guardianIdUploaded: nextGuardianIdUploaded,
      guardianSignatureCaptured: nextGuardianSig,
      documents: nextDocuments,
    };
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to upload pre-admission document.');
  }
}

export async function logPatientHomeVitalEntry(payload: {
  patientId: string;
  systolic: number;
  diastolic: number;
  bloodGlucoseMgDl: number;
  temperatureC: number;
  symptoms: string;
}): Promise<HomeVitalDiaryEntry[]> {
  if (
    Number.isNaN(payload.systolic) ||
    payload.systolic < 70 ||
    payload.systolic > 250 ||
    Number.isNaN(payload.diastolic) ||
    payload.diastolic < 40 ||
    payload.diastolic > 160
  ) {
    throw new Error('Enter a valid Blood Pressure (e.g., 124 / 80 mmHg).');
  }
  if (
    Number.isNaN(payload.bloodGlucoseMgDl) ||
    payload.bloodGlucoseMgDl < 30 ||
    payload.bloodGlucoseMgDl > 600
  ) {
    throw new Error('Enter a valid Blood Glucose reading (30 – 600 mg/dL).');
  }
  if (Number.isNaN(payload.temperatureC) || payload.temperatureC < 34 || payload.temperatureC > 43) {
    throw new Error('Enter a valid Temperature in °C (34.0 – 43.0).');
  }

  const firestore = requireFirestore();
  try {
    const nowTime = formatNowTimeLabel();
    const todayShort = new Date().toLocaleDateString([], { month: 'short', day: '2-digit' });
    const dateLabel = `${todayShort} (${nowTime})`;
    const entryId = `hv-${Date.now().toString().slice(-6)}`;

    const newEntry: HomeVitalDiaryEntry = {
      id: entryId,
      patientId: payload.patientId,
      dateLabel,
      timestampLabel: `${todayShort} · ${nowTime}`,
      systolic: Math.round(payload.systolic),
      diastolic: Math.round(payload.diastolic),
      bloodGlucoseMgDl: Math.round(payload.bloodGlucoseMgDl),
      temperatureC: Number(payload.temperatureC.toFixed(1)),
      symptoms: payload.symptoms.trim() || 'No acute symptoms reported',
      sourceLabel: 'Patient-Reported',
    };

    await setDoc(doc(firestore, 'patient_health_logs', entryId), {
      ...newEntry,
      createdAt: serverTimestamp(),
    });

    // Also append into active consultation encounter homeVitalsSeries if present
    try {
      const { ref: encRef, snap } = await resolveEncounterDocRef(payload.patientId);
      const enc = hydrateEncounter(snap.id, snap.data());
      const nextSeries: HomeVitalPoint[] = [
        ...enc.homeVitalsSeries,
        {
          dateLabel,
          systolic: newEntry.systolic,
          diastolic: newEntry.diastolic,
          pulseBpm: 80,
          spo2Percent: 98,
          temperatureC: newEntry.temperatureC,
          sourceNote: `Portal Diary · Glucose ${newEntry.bloodGlucoseMgDl} mg/dL`,
        },
      ];
      await updateDoc(encRef, {
        homeVitalsSeries: nextSeries,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // No active consultation encounter yet; patient_health_logs still saved
    }

    const allSnap = await getDocs(
      query(collection(firestore, 'patient_health_logs'), where('patientId', '==', payload.patientId))
    );
    return mapSnapshotDocs(allSnap, hydrateHomeVital);
  } catch (err) {
    throw normalizeServiceError(err, 'Unable to record home vital log.');
  }
}

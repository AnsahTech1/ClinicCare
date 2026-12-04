import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  FileUp,
  FlaskConical,
  HeartPulse,
  Lock,
  LogOut,
  MapPin,
  Phone,
  Printer,
  QrCode,
  Receipt,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { ItemizedReceiptPrintModal } from '../components/ItemizedReceiptPrintModal';
import { PatientHomeVitalsDiary } from '../components/PatientHomeVitalsDiary';
import { VerifiedLabReportPrintModal } from '../components/VerifiedLabReportPrintModal';
import { useSession } from '../context/SessionContext';
import {
  bookPatientAppointment,
  calculateAgeYears,
  fetchPatientSelfServiceBundle,
  logPatientHomeVitalEntry,
  updatePatientSelfServiceContact,
  uploadPatientPortalDocument,
  type CashierInvoiceRecord,
  type DiagnosticWorkOrder,
  type PatientAppointmentDepartment,
  type PatientSelfServiceBundle,
} from '../services/dataService';

const DEPARTMENTS: Array<{
  id: PatientAppointmentDepartment;
  subtitle: string;
}> = [
  { id: 'General OPD', subtitle: 'Walk-in medical review & triage' },
  { id: 'Maternity/ANC', subtitle: 'Antenatal, postnatal & OB care' },
  { id: 'Pediatrics', subtitle: 'Infants, children & adolescents' },
  { id: 'Specialist Clinic', subtitle: 'Cardiology, surgery & referrals' },
];

const TIME_SLOTS = ['08:30 AM', '09:30 AM', '11:00 AM', '02:00 PM', '03:30 PM'];

export const PatientPortalWorkspaceView: React.FC = () => {
  const {
    activeSession,
    activeRouteId,
    navigateToRoute,
    signOutActivePortal,
    syncState,
  } = useSession();

  const [bundle, setBundle] = useState<PatientSelfServiceBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Editable Contact Form State
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');
  const [savingContact, setSavingContact] = useState(false);

  // Appointment Booking State
  const [selectedDept, setSelectedDept] = useState<PatientAppointmentDepartment>('General OPD');
  const [preferredDate, setPreferredDate] = useState('2026-12-09');
  const [preferredTime, setPreferredTime] = useState('09:30 AM');
  const [visitReason, setVisitReason] = useState('');
  const [bookingBusy, setBookingBusy] = useState(false);

  // Document Upload State
  const [guardianNameInput, setGuardianNameInput] = useState('');
  const [uploadingDocKey, setUploadingDocKey] = useState<string | null>(null);

  // Home Vitals Submit State
  const [loggingVital, setLoggingVital] = useState(false);

  // Print/PDF Preview Modals
  const [previewLabReport, setPreviewLabReport] = useState<DiagnosticWorkOrder | null>(null);
  const [previewReceiptInvoice, setPreviewReceiptInvoice] = useState<CashierInvoiceRecord | null>(
    null
  );

  const loadBundle = useCallback(async () => {
    setLoading(true);
    setActionError(null);
    try {
      const identifier = activeSession.mrn ?? activeSession.uid ?? activeSession.sub;
      const data = await fetchPatientSelfServiceBundle(identifier);
      setBundle(data);
      setPhone(data.patient.phone);
      setAddress(data.patient.address);
      setEmergencyContactName(data.patient.emergencyContactName);
      setEmergencyContactPhone(data.patient.emergencyContactPhone);
      setGuardianNameInput(data.patient.guardianName || data.patient.emergencyContactName);
    } catch (err) {
      setBundle(null);
      setActionError(
        err instanceof Error
          ? err.message
          : 'Unable to load your ClinicCare patient profile from Firebase.'
      );
    } finally {
      setLoading(false);
    }
  }, [activeSession.mrn, activeSession.uid, activeSession.sub]);

  useEffect(() => {
    loadBundle();
  }, [loadBundle]);

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle) return;
    setActionError(null);
    setActionMessage(null);
    setSavingContact(true);
    try {
      const updatedPatient = await updatePatientSelfServiceContact({
        patientId: bundle.patient.id,
        phone,
        address,
        emergencyContactName,
        emergencyContactPhone,
      });
      setBundle((prev) => (prev ? { ...prev, patient: updatedPatient } : prev));
      setActionMessage(
        'Contact phone, home address, and emergency contact updated. Locked clinical fields remain protected.'
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save contact details.');
    } finally {
      setSavingContact(false);
    }
  };

  const handleBookAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle) return;
    setActionError(null);
    setActionMessage(null);
    setBookingBusy(true);
    try {
      const created = await bookPatientAppointment({
        patientId: bundle.patient.id,
        department: selectedDept,
        preferredDate,
        preferredTime,
        reason: visitReason,
      });
      setBundle((prev) =>
        prev ? { ...prev, appointments: [created, ...prev.appointments] } : prev
      );
      setVisitReason('');
      setActionMessage(
        `Appointment confirmed for ${created.department} on ${created.preferredDate} at ${created.preferredTime}. Queue Token: ${created.queueToken}.`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to book appointment.');
    } finally {
      setBookingBusy(false);
    }
  };

  const handleUploadPortalDoc = async (
    docKey: 'identity_doc' | 'insurance_guarantee' | 'guardian_consent',
    file: File
  ) => {
    if (!bundle) return;
    setActionError(null);
    setActionMessage(null);
    setUploadingDocKey(docKey);
    try {
      const updatedPatient = await uploadPatientPortalDocument({
        patientId: bundle.patient.id,
        docKey,
        fileName: file.name,
        file,
        guardianName: guardianNameInput,
      });
      setBundle((prev) => (prev ? { ...prev, patient: updatedPatient } : prev));
      setActionMessage(
        `Uploaded "${file.name}" to Firebase Storage. Status is now Pending Verification by Front-Desk Reception.`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to upload document.');
    } finally {
      setUploadingDocKey(null);
    }
  };

  const handleLogHomeVital = async (payload: {
    systolic: number;
    diastolic: number;
    bloodGlucoseMgDl: number;
    temperatureC: number;
    symptoms: string;
  }) => {
    if (!bundle) return;
    setLoggingVital(true);
    try {
      const updatedEntries = await logPatientHomeVitalEntry({
        patientId: bundle.patient.id,
        ...payload,
      });
      setBundle((prev) => (prev ? { ...prev, homeVitalsDiary: updatedEntries } : prev));
    } finally {
      setLoggingVital(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading Patient Self-Service Portal">
        <div className="clinic-surface rounded-xl p-6 space-y-3">
          <div
            className="h-6 w-56 rounded-md animate-pulse"
            style={{ backgroundColor: 'var(--bg-subtle)' }}
          />
          <div
            className="h-4 w-80 max-w-full rounded-md animate-pulse"
            style={{ backgroundColor: 'var(--bg-subtle)' }}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {[0, 1].map((idx) => (
            <div key={idx} className="clinic-surface rounded-xl p-6 h-40 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (!bundle) {
    return (
      <div className="clinic-surface rounded-xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" style={{ color: '#FF4D4F' }} />
          <div className="space-y-1">
            <h1 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
              Patient Record Unavailable
            </h1>
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              {actionError ??
                'No matching patient document was found for your authenticated session. Please complete registration or contact Front-Desk Reception.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadBundle}
            className="px-4 py-2 rounded-lg text-xs font-semibold text-white clinic-focus"
            style={{ backgroundColor: '#1668DC' }}
          >
            Retry Sync
          </button>
          <button
            type="button"
            onClick={signOutActivePortal}
            className="px-4 py-2 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 clinic-focus"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-default)',
              color: 'var(--text-primary)',
            }}
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    );
  }

  const { patient, clinicalDiagnoses, appointments, homeVitalsDiary, diagnosticReports, invoices } =
    bundle;
  const ageYears = calculateAgeYears(patient.dob);
  const isMinor = ageYears < 18;
  const displayId = patient.permanentMrn ?? patient.tempId;
  const isPermanentMrn = Boolean(patient.permanentMrn && patient.identityLocked);

  const verifiedLabsCount = diagnosticReports.filter(
    (r) => r.status === 'Completed' && Boolean(r.verifiedAt)
  ).length;
  const paidInvoicesCount = invoices.filter((i) => i.status === 'PAID / INSURANCE_CLEARED').length;
  const latestHomeVital = homeVitalsDiary[homeVitalsDiary.length - 1];

  const portalDocsConfig: Array<{
    docKey: 'identity_doc' | 'insurance_guarantee' | 'guardian_consent';
    title: string;
    subtitle: string;
    guardianRequiredNote?: boolean;
  }> = [
    {
      docKey: 'identity_doc',
      title: 'National ID / Passport / Birth Certificate',
      subtitle: 'Required at Reception to issue or verify your Permanent MRN.',
    },
    {
      docKey: 'insurance_guarantee',
      title: 'Insurance Guarantee Letter',
      subtitle: 'HMO / insurer pre-authorization or financial undertaking letter.',
    },
    {
      docKey: 'guardian_consent',
      title: 'Signed Guardian Consent Form',
      subtitle: isMinor
        ? 'Mandatory for pediatric patients (<18 yrs) prior to ward admission.'
        : 'Optional guardian / next-of-kin proxy authorization form.',
      guardianRequiredNote: isMinor,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Mobile-First Patient Portal Header Banner */}
      <section className="clinic-surface rounded-xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <div
              className="flex flex-wrap items-center gap-2 text-xs font-medium"
              style={{ color: 'var(--text-secondary)' }}
            >
              <span>Public Patient Self-Service Portal</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono font-bold" style={{ color: '#1668DC' }}>
                {displayId}
              </span>
              <span aria-hidden="true">·</span>
              <span>{syncState === 'online' ? 'Real-Time Sync' : 'Offline Cached'}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <h1
                className="text-xl sm:text-2xl font-bold tracking-tight"
                style={{ color: 'var(--text-primary)' }}
              >
                {patient.fullName}
              </h1>
              <span
                className="status-badge"
                style={{
                  backgroundColor: isPermanentMrn ? '#ECFDF3' : '#FFFBEB',
                  color: isPermanentMrn ? '#15803D' : '#B45309',
                }}
              >
                <span
                  className="status-badge-dot"
                  style={{ backgroundColor: isPermanentMrn ? '#22C55E' : '#F59E0B' }}
                />
                {isPermanentMrn ? 'Permanent MRN Verified' : 'Temporary Pre-Reg ID'}
              </span>
              {isMinor && (
                <span
                  className="status-badge"
                  style={{ backgroundColor: '#FFFBEB', color: '#B45309' }}
                >
                  <span className="status-badge-dot" style={{ backgroundColor: '#F59E0B' }} />
                  Pediatric Minor ({ageYears}y · Guardian Mode)
                </span>
              )}
            </div>

            <p className="text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
              {patient.wardAssignment}
              {patient.bedAssignment ? ` · ${patient.bedAssignment}` : ''} · Attending:{' '}
              {patient.admittingDoctor}
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={signOutActivePortal}
              className="px-3 py-2 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 clinic-focus"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-default)',
                color: 'var(--text-secondary)',
              }}
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </section>

      {/* Global Inline Feedback Banners */}
      {actionError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2"
          style={{ backgroundColor: '#FFF1F0', borderColor: '#FF4D4F', color: '#CF1322' }}
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {actionMessage && (
        <div
          role="status"
          className="p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2"
          style={{ backgroundColor: '#ECFDF3', borderColor: '#16A34A', color: '#15803D' }}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{actionMessage}</span>
        </div>
      )}

      {/* =================================================================== */}
      {/* ROUTE 1: PROFILE & CARE SUMMARY (DEFAULT LANDING)                   */}
      {/* =================================================================== */}
      {activeRouteId === 'patient-home' && (
        <div className="space-y-6">
          {/* Mobile-First Quick Action Summary Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <button
              type="button"
              onClick={() => navigateToRoute('patient-visits')}
              className="clinic-surface rounded-xl p-4 text-left space-y-2 transition-transform active:scale-[0.99] clinic-focus"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  Appointments & Docs
                </span>
                <QrCode className="w-4 h-4" style={{ color: '#1668DC' }} />
              </div>
              <div className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                {appointments[0] ? appointments[0].queueToken : 'Book Visit'}
              </div>
              <div className="flex items-center justify-between text-xs" style={{ color: '#1668DC' }}>
                <span>
                  {appointments[0]
                    ? `${appointments[0].department} · ${appointments[0].preferredDate}`
                    : 'Schedule OPD or ANC'}
                </span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigateToRoute('patient-vitals')}
              className="clinic-surface rounded-xl p-4 text-left space-y-2 transition-transform active:scale-[0.99] clinic-focus"
              style={{ borderColor: '#00B8D9' }}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold" style={{ color: '#007A99' }}>
                  Home Vitals Diary
                </span>
                <HeartPulse className="w-4 h-4" style={{ color: '#00B8D9' }} />
              </div>
              <div
                className="text-lg font-bold font-mono tabular-nums"
                style={{ color: 'var(--text-primary)' }}
              >
                {latestHomeVital
                  ? `${latestHomeVital.systolic}/${latestHomeVital.diastolic} mmHg`
                  : 'Log Reading'}
              </div>
              <div className="flex items-center justify-between text-xs" style={{ color: '#007A99' }}>
                <span>Patient-Reported · {homeVitalsDiary.length} logs</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigateToRoute('patient-labs')}
              className="clinic-surface rounded-xl p-4 text-left space-y-2 transition-transform active:scale-[0.99] clinic-focus"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  Verified Lab PDFs
                </span>
                <FlaskConical className="w-4 h-4" style={{ color: '#16A34A' }} />
              </div>
              <div className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                {verifiedLabsCount} Ready
              </div>
              <div className="flex items-center justify-between text-xs" style={{ color: '#15803D' }}>
                <span>{diagnosticReports.length - verifiedLabsCount} pending lab sign-off</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigateToRoute('patient-billing')}
              className="clinic-surface rounded-xl p-4 text-left space-y-2 transition-transform active:scale-[0.99] clinic-focus"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  Paid Invoices PDF
                </span>
                <Receipt className="w-4 h-4" style={{ color: '#1668DC' }} />
              </div>
              <div className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                {paidInvoicesCount} Cleared
              </div>
              <div className="flex items-center justify-between text-xs" style={{ color: '#1668DC' }}>
                <span>{invoices.length - paidInvoicesCount} pending cashier payment</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </div>
            </button>
          </section>

          {/* 1. Patient Profile & Verified Record Guardrails */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Strictly Read-Only Verified Hospital Record */}
            <div className="lg:col-span-6 clinic-surface rounded-xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 shrink-0" style={{ color: '#1668DC' }} />
                  <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                    Locked Identity & Clinical Summary
                  </h2>
                </div>
                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold"
                  style={{ backgroundColor: '#ECFDF3', color: '#15803D' }}
                >
                  <Lock className="w-3 h-3 shrink-0" />
                  <span>Verified Hospital Record — Visit Reception with ID to Update</span>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div
                  className="p-3 rounded-lg border space-y-1"
                  style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-default)' }}
                >
                  <div className="flex items-center justify-between text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    <span>Legal Name</span>
                    <Lock className="w-3 h-3" style={{ color: 'var(--text-secondary)' }} />
                  </div>
                  <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                    {patient.fullName}
                  </div>
                </div>

                <div
                  className="p-3 rounded-lg border space-y-1"
                  style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-default)' }}
                >
                  <div className="flex items-center justify-between text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    <span>Date of Birth</span>
                    <Lock className="w-3 h-3" style={{ color: 'var(--text-secondary)' }} />
                  </div>
                  <div className="text-sm font-bold font-mono" style={{ color: 'var(--text-primary)' }}>
                    {patient.dob} ({ageYears} yrs)
                  </div>
                </div>

                <div
                  className="p-3 rounded-lg border space-y-1"
                  style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-default)' }}
                >
                  <div className="flex items-center justify-between text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    <span>Biological Sex</span>
                    <Lock className="w-3 h-3" style={{ color: 'var(--text-secondary)' }} />
                  </div>
                  <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                    {patient.biologicalSex}
                  </div>
                </div>

                <div
                  className="p-3 rounded-lg border space-y-1"
                  style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-default)' }}
                >
                  <div className="flex items-center justify-between text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    <span>Blood Group</span>
                    <Lock className="w-3 h-3" style={{ color: 'var(--text-secondary)' }} />
                  </div>
                  <div className="text-sm font-bold font-mono" style={{ color: '#CF1322' }}>
                    {patient.bloodGroup}
                  </div>
                </div>
              </div>

              <div
                className="p-3.5 rounded-lg border space-y-2"
                style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-default)' }}
              >
                <div className="flex items-center justify-between text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  <span>Clinical Diagnoses (Read-Only)</span>
                  <Lock className="w-3.5 h-3.5" style={{ color: 'var(--text-secondary)' }} />
                </div>
                <ul className="space-y-1.5">
                  {clinicalDiagnoses.map((dx) => (
                    <li
                      key={dx}
                      className="text-xs font-semibold px-2.5 py-2 rounded-md border"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-default)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {dx}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Editable Patient Contact & Emergency Info */}
            <form
              onSubmit={handleSaveContact}
              className="lg:col-span-6 clinic-surface rounded-xl p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                    Editable Contact & Emergency Details
                  </h2>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    You can update your mobile number, home address, and emergency contact anytime.
                  </p>
                </div>
                <span
                  className="status-badge"
                  style={{ backgroundColor: '#E6FAFD', color: '#007A99' }}
                >
                  <span className="status-badge-dot" style={{ backgroundColor: '#00B8D9' }} />
                  Self-Editable
                </span>
              </div>

              <div className="space-y-3">
                <div className="space-y-1">
                  <label
                    htmlFor="portal-phone"
                    className="text-xs font-semibold flex items-center gap-1.5"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <Phone className="w-3.5 h-3.5" style={{ color: '#1668DC' }} />
                    <span>Phone Number</span>
                  </label>
                  <input
                    id="portal-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    required
                    className="w-full h-11 px-3.5 rounded-lg border text-sm font-mono clinic-focus"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-default)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="portal-address"
                    className="text-xs font-semibold flex items-center gap-1.5"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <MapPin className="w-3.5 h-3.5" style={{ color: '#1668DC' }} />
                    <span>Home Address</span>
                  </label>
                  <input
                    id="portal-address"
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    required
                    className="w-full h-11 px-3.5 rounded-lg border text-sm clinic-focus"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-default)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="portal-ec-name"
                      className="text-xs font-semibold flex items-center gap-1.5"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <UserCheck className="w-3.5 h-3.5" style={{ color: '#1668DC' }} />
                      <span>Emergency Contact Name</span>
                    </label>
                    <input
                      id="portal-ec-name"
                      type="text"
                      value={emergencyContactName}
                      onChange={(e) => setEmergencyContactName(e.target.value)}
                      required
                      className="w-full h-11 px-3.5 rounded-lg border text-sm clinic-focus"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-default)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="portal-ec-phone"
                      className="text-xs font-semibold block"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      Emergency Contact Phone
                    </label>
                    <input
                      id="portal-ec-phone"
                      type="tel"
                      value={emergencyContactPhone}
                      onChange={(e) => setEmergencyContactPhone(e.target.value)}
                      required
                      className="w-full h-11 px-3.5 rounded-lg border text-sm font-mono clinic-focus"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-default)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={savingContact}
                className="w-full h-11 px-4 rounded-lg text-sm font-bold text-white inline-flex items-center justify-center gap-2 transition-opacity disabled:opacity-60 clinic-focus"
                style={{ backgroundColor: '#1668DC' }}
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{savingContact ? 'Saving Contact Info...' : 'Save Contact Details'}</span>
              </button>
            </form>
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* ROUTE 2: APPOINTMENT BOOKING & PRE-ADMISSION DOCUMENT UPLOADER      */}
      {/* =================================================================== */}
      {activeRouteId === 'patient-visits' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Mobile-Friendly Appointment Booking Flow */}
          <div className="lg:col-span-6 space-y-5">
            <form
              onSubmit={handleBookAppointment}
              className="clinic-surface rounded-xl p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                    Book Clinic Appointment
                  </h2>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    Select a clinic department and preferred slot to receive your live queue token.
                  </p>
                </div>
                <CalendarCheck className="w-5 h-5 shrink-0" style={{ color: '#1668DC' }} />
              </div>

              {/* Department Selector Cards */}
              <div className="space-y-2">
                <span className="text-xs font-semibold block" style={{ color: 'var(--text-primary)' }}>
                  1. Select Department
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {DEPARTMENTS.map((dept) => {
                    const active = selectedDept === dept.id;
                    return (
                      <button
                        key={dept.id}
                        type="button"
                        onClick={() => setSelectedDept(dept.id)}
                        className="p-3 rounded-xl border text-left transition-colors clinic-focus"
                        style={{
                          backgroundColor: active ? '#1668DC' : 'var(--bg-subtle)',
                          borderColor: active ? '#1668DC' : 'var(--border-default)',
                          color: active ? '#FFFFFF' : 'var(--text-primary)',
                        }}
                      >
                        <div className="text-xs font-bold">{dept.id}</div>
                        <div
                          className="text-[11px] mt-0.5"
                          style={{
                            color: active ? '#FFFFFF' : 'var(--text-secondary)',
                            opacity: active ? 0.9 : 1,
                          }}
                        >
                          {dept.subtitle}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Date & Time Slot */}
              <div className="space-y-2">
                <label
                  htmlFor="appt-date"
                  className="text-xs font-semibold block"
                  style={{ color: 'var(--text-primary)' }}
                >
                  2. Preferred Date & Time
                </label>
                <input
                  id="appt-date"
                  type="date"
                  value={preferredDate}
                  onChange={(e) => setPreferredDate(e.target.value)}
                  required
                  className="w-full h-11 px-3.5 rounded-lg border text-sm font-mono clinic-focus"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                  }}
                />
                <div className="flex flex-wrap gap-2 pt-1">
                  {TIME_SLOTS.map((slot) => {
                    const active = preferredTime === slot;
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setPreferredTime(slot)}
                        className="px-3 py-2 rounded-lg border text-xs font-mono font-bold clinic-focus"
                        style={{
                          backgroundColor: active ? '#1668DC' : 'var(--bg-subtle)',
                          borderColor: active ? '#1668DC' : 'var(--border-default)',
                          color: active ? '#FFFFFF' : 'var(--text-primary)',
                        }}
                      >
                        {slot}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="appt-reason"
                  className="text-xs font-semibold block"
                  style={{ color: 'var(--text-primary)' }}
                >
                  3. Visit Reason (Optional)
                </label>
                <input
                  id="appt-reason"
                  type="text"
                  value={visitReason}
                  onChange={(e) => setVisitReason(e.target.value)}
                  placeholder="e.g. Antenatal follow-up, medication refill, fever check..."
                  className="w-full h-11 px-3.5 rounded-lg border text-sm clinic-focus"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <button
                type="submit"
                disabled={bookingBusy}
                className="w-full h-11 px-4 rounded-lg text-sm font-bold text-white inline-flex items-center justify-center gap-2 transition-opacity disabled:opacity-60 clinic-focus"
                style={{ backgroundColor: '#1668DC' }}
              >
                <QrCode className="w-4 h-4" />
                <span>
                  {bookingBusy ? 'Generating Queue Token...' : 'Confirm Appointment & Get Queue Token'}
                </span>
              </button>
            </form>

            {/* Queue Confirmation List */}
            <div className="clinic-surface rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                  Your Confirmed Queue Passes ({appointments.length})
                </h3>
                <span
                  className="status-badge"
                  style={{ backgroundColor: '#ECFDF3', color: '#15803D' }}
                >
                  <span className="status-badge-dot" style={{ backgroundColor: '#22C55E' }} />
                  Live Queue Sync
                </span>
              </div>

              {appointments.length === 0 ? (
                <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  No upcoming appointments yet. Book a visit above to receive a queue token.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {appointments.map((apt) => (
                    <div
                      key={apt.id}
                      className="p-3.5 rounded-xl border space-y-2"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-default)',
                      }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="px-2.5 py-1 rounded-md text-xs font-mono font-bold text-white"
                            style={{ backgroundColor: '#1668DC' }}
                          >
                            {apt.queueToken}
                          </span>
                          <span className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                            {apt.department}
                          </span>
                        </div>
                        <span
                          className="status-badge"
                          style={{ backgroundColor: '#ECFDF3', color: '#15803D' }}
                        >
                          <span className="status-badge-dot" style={{ backgroundColor: '#22C55E' }} />
                          {apt.status}
                        </span>
                      </div>
                      <div className="text-xs" style={{ color: 'var(--text-primary)' }}>
                        <span className="font-mono font-semibold">{apt.preferredDate}</span> ·{' '}
                        <span className="font-mono font-semibold">{apt.preferredTime}</span> ·{' '}
                        {apt.deskOrRoom}
                      </div>
                      <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                        {apt.assignedClinician} · {apt.reason}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Pre-Admission Document Uploader */}
          <div className="lg:col-span-6 clinic-surface rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                  Pre-Admission Document Uploader
                </h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  Upload ID, insurance guarantee, or pediatric guardian consent ahead of arrival so
                  Reception can verify faster.
                </p>
              </div>
              <FileUp className="w-5 h-5 shrink-0" style={{ color: '#1668DC' }} />
            </div>

            {isMinor && (
              <div
                className="p-3.5 rounded-xl border space-y-2"
                style={{ backgroundColor: '#FFFBEB', borderColor: '#F59E0B' }}
              >
                <div className="text-xs font-bold" style={{ color: '#B45309' }}>
                  Pediatric Guardian Requirement (Patient Age {ageYears} yrs)
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="portal-guardian-name"
                    className="text-xs font-semibold block"
                    style={{ color: '#0B1B36' }}
                  >
                    Parent / Legal Guardian Full Name
                  </label>
                  <input
                    id="portal-guardian-name"
                    type="text"
                    value={guardianNameInput}
                    onChange={(e) => setGuardianNameInput(e.target.value)}
                    placeholder="e.g. Evelyn Mensah (Mother)"
                    className="w-full h-10 px-3 rounded-lg border text-xs clinic-focus"
                    style={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#D6E4FF',
                      color: '#0B1B36',
                    }}
                  />
                </div>
              </div>
            )}

            <div className="space-y-3">
              {portalDocsConfig.map((item) => {
                const doc = patient.documents[item.docKey];
                const isVerified = doc.verified;
                const isPendingVerification = !doc.verified && Boolean(doc.uploadedFileName);
                const busy = uploadingDocKey === item.docKey;

                return (
                  <div
                    key={item.docKey}
                    className="p-4 rounded-xl border space-y-3"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: item.guardianRequiredNote && !isVerified ? '#F59E0B' : 'var(--border-default)',
                    }}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5 min-w-0">
                        <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                          {item.title}
                        </div>
                        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                          {item.subtitle}
                        </p>
                      </div>

                      {isVerified ? (
                        <span
                          className="status-badge"
                          style={{ backgroundColor: '#ECFDF3', color: '#15803D' }}
                        >
                          <span className="status-badge-dot" style={{ backgroundColor: '#22C55E' }} />
                          Verified
                        </span>
                      ) : isPendingVerification ? (
                        <span
                          className="status-badge"
                          style={{ backgroundColor: '#FFFBEB', color: '#B45309' }}
                        >
                          <span className="status-badge-dot" style={{ backgroundColor: '#F59E0B' }} />
                          Pending Verification
                        </span>
                      ) : (
                        <span
                          className="status-badge"
                          style={{ backgroundColor: '#FFFBEB', color: '#B45309' }}
                        >
                          <span className="status-badge-dot" style={{ backgroundColor: '#F59E0B' }} />
                          Pending Upload
                        </span>
                      )}
                    </div>

                    {doc.uploadedFileName && (
                      <div
                        className="px-3 py-2 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-default)',
                        }}
                      >
                        <span className="font-mono font-semibold truncate" style={{ color: '#1668DC' }}>
                          {doc.uploadedFileName}
                        </span>
                        <span style={{ color: 'var(--text-secondary)' }}>
                          {doc.verified && doc.verifiedBy
                            ? `Verified by ${doc.verifiedBy}`
                            : 'Queued for Reception review'}
                        </span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <label
                        className="px-3.5 py-2 rounded-lg text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer clinic-focus"
                        style={{ backgroundColor: '#1668DC' }}
                      >
                        <FileUp className="w-3.5 h-3.5" />
                        <span>{busy ? 'Uploading to Storage...' : 'Upload File (PDF / Image)'}</span>
                        <input
                          type="file"
                          accept=".pdf,.png,.jpg,.jpeg"
                          className="sr-only"
                          disabled={busy}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              handleUploadPortalDoc(item.docKey, file);
                              e.target.value = '';
                            }
                          }}
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* ROUTE 3: HOME VITALS & SYMPTOM DIARY                                */}
      {/* =================================================================== */}
      {activeRouteId === 'patient-vitals' && (
        <PatientHomeVitalsDiary
          entries={homeVitalsDiary}
          submitting={loggingVital}
          onLogEntry={handleLogHomeVital}
        />
      )}

      {/* =================================================================== */}
      {/* ROUTE 4: VERIFIED LAB RESULTS PDF DOWNLOADS                         */}
      {/* =================================================================== */}
      {activeRouteId === 'patient-labs' && (
        <section className="clinic-surface rounded-xl overflow-hidden">
          <div
            className="p-5 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            style={{ borderColor: 'var(--border-default)' }}
          >
            <div>
              <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                Verified Lab Results & Diagnostic Reports
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                Only pathologist-verified reports can be previewed and downloaded as PDF. Unverified
                or in-progress orders remain locked until clinical sign-off.
              </p>
            </div>
            <span
              className="status-badge self-start sm:self-auto"
              style={{ backgroundColor: '#ECFDF3', color: '#15803D' }}
            >
              <span className="status-badge-dot" style={{ backgroundColor: '#22C55E' }} />
              {verifiedLabsCount} Verified · {diagnosticReports.length - verifiedLabsCount} Pending
            </span>
          </div>

          <div className="divide-y" style={{ borderColor: 'var(--border-default)' }}>
            {diagnosticReports.length === 0 ? (
              <div className="p-6 text-center text-xs" style={{ color: 'var(--text-secondary)' }}>
                No laboratory or radiology orders found for this patient record.
              </div>
            ) : (
              diagnosticReports.map((report) => {
                const isVerified = report.status === 'Completed' && Boolean(report.verifiedAt);
                return (
                  <div
                    key={report.id}
                    className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                    style={{ borderColor: 'var(--border-default)' }}
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold" style={{ color: '#1668DC' }}>
                          {report.id} · {report.specimenCode}
                        </span>
                        {isVerified ? (
                          <span
                            className="status-badge"
                            style={{ backgroundColor: '#ECFDF3', color: '#15803D' }}
                          >
                            <span className="status-badge-dot" style={{ backgroundColor: '#22C55E' }} />
                            Verified
                          </span>
                        ) : (
                          <span
                            className="status-badge"
                            style={{ backgroundColor: '#FFFBEB', color: '#B45309' }}
                          >
                            <span className="status-badge-dot" style={{ backgroundColor: '#F59E0B' }} />
                            Unverified ({report.status})
                          </span>
                        )}
                        {isVerified && report.hasAbnormalValues && (
                          <span
                            className="status-badge"
                            style={{ backgroundColor: '#FFF1F0', color: '#CF1322' }}
                          >
                            <span className="status-badge-dot" style={{ backgroundColor: '#FF4D4F' }} />
                            Abnormal Flagged · Doctor Alerted
                          </span>
                        )}
                      </div>

                      <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                        {report.testName}
                      </div>

                      <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                        Ordered by {report.orderingDoctor} · {report.orderedAt}
                        {isVerified && report.verifiedBy ? ` · Signed by ${report.verifiedBy}` : ''}
                      </div>
                    </div>

                    <div className="shrink-0">
                      {isVerified ? (
                        <button
                          type="button"
                          onClick={() => setPreviewLabReport(report)}
                          className="w-full md:w-auto px-4 py-2.5 rounded-lg text-xs font-bold text-white inline-flex items-center justify-center gap-2 clinic-focus"
                          style={{ backgroundColor: '#1668DC' }}
                        >
                          <Download className="w-4 h-4" />
                          <span>Print / Download PDF</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled
                          title="Unverified results cannot be downloaded until Pathology sign-off."
                          className="w-full md:w-auto px-4 py-2.5 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-2 opacity-75 cursor-not-allowed"
                          style={{
                            backgroundColor: '#FFFBEB',
                            borderColor: '#F59E0B',
                            color: '#B45309',
                          }}
                        >
                          <Clock className="w-4 h-4" />
                          <span>Awaiting Verification (Locked)</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* =================================================================== */}
      {/* ROUTE 5: BILLING & PAID INVOICES PDF DOWNLOADS                      */}
      {/* =================================================================== */}
      {activeRouteId === 'patient-billing' && (
        <section className="clinic-surface rounded-xl overflow-hidden">
          <div
            className="p-5 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            style={{ borderColor: 'var(--border-default)' }}
          >
            <div>
              <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                Billing Statements & Paid Receipt PDFs
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                Download A4 itemized receipts for settled bills. Pending statements must be cleared
                at Cashier before official receipt download unlocks.
              </p>
            </div>
            <span
              className="status-badge self-start sm:self-auto"
              style={{ backgroundColor: '#ECFDF3', color: '#15803D' }}
            >
              <span className="status-badge-dot" style={{ backgroundColor: '#22C55E' }} />
              {paidInvoicesCount} Paid Receipts Available
            </span>
          </div>

          <div className="divide-y" style={{ borderColor: 'var(--border-default)' }}>
            {invoices.length === 0 ? (
              <div className="p-6 text-center text-xs" style={{ color: 'var(--text-secondary)' }}>
                No billing statements recorded yet for this patient account.
              </div>
            ) : (
              invoices.map((inv) => {
                const isPaid = inv.status === 'PAID / INSURANCE_CLEARED';
                return (
                  <div
                    key={inv.id}
                    className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                    style={{ borderColor: 'var(--border-default)' }}
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold" style={{ color: '#1668DC' }}>
                          {inv.invoiceNumber}
                        </span>
                        {isPaid ? (
                          <span
                            className="status-badge"
                            style={{ backgroundColor: '#ECFDF3', color: '#15803D' }}
                          >
                            <span className="status-badge-dot" style={{ backgroundColor: '#22C55E' }} />
                            PAID / INSURANCE_CLEARED
                          </span>
                        ) : (
                          <span
                            className="status-badge"
                            style={{ backgroundColor: '#FFFBEB', color: '#B45309' }}
                          >
                            <span className="status-badge-dot" style={{ backgroundColor: '#F59E0B' }} />
                            PENDING PAYMENT
                          </span>
                        )}
                      </div>

                      <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                        {inv.wardSummary}
                      </div>

                      <div className="text-xs flex flex-wrap gap-x-3 gap-y-1" style={{ color: 'var(--text-secondary)' }}>
                        <span>
                          Total:{' '}
                          <strong className="font-mono" style={{ color: 'var(--text-primary)' }}>
                            ${inv.totalAmountUsd.toFixed(2)}
                          </strong>
                        </span>
                        <span>
                          Insurance ({inv.insuranceCoveragePercent}%):{' '}
                          <strong className="font-mono" style={{ color: '#1668DC' }}>
                            -${inv.insuranceCoveredUsd.toFixed(2)}
                          </strong>
                        </span>
                        <span>
                          Patient Co-Pay:{' '}
                          <strong
                            className="font-mono"
                            style={{ color: isPaid ? '#15803D' : '#B45309' }}
                          >
                            ${inv.patientPayableUsd.toFixed(2)}
                          </strong>
                        </span>
                      </div>
                    </div>

                    <div className="shrink-0">
                      {isPaid ? (
                        <button
                          type="button"
                          onClick={() => setPreviewReceiptInvoice(inv)}
                          className="w-full md:w-auto px-4 py-2.5 rounded-lg text-xs font-bold text-white inline-flex items-center justify-center gap-2 clinic-focus"
                          style={{ backgroundColor: '#1668DC' }}
                        >
                          <Printer className="w-4 h-4" />
                          <span>Download Paid Receipt (PDF)</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled
                          title="Settle co-pay at Cashier to unlock official paid PDF receipt."
                          className="w-full md:w-auto px-4 py-2.5 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-2 opacity-75 cursor-not-allowed"
                          style={{
                            backgroundColor: '#FFFBEB',
                            borderColor: '#F59E0B',
                            color: '#B45309',
                          }}
                        >
                          <FileCheck2 className="w-4 h-4" />
                          <span>Payable at Cashier (${inv.patientPayableUsd.toFixed(2)})</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* A4 Print / PDF Preview Modals */}
      <VerifiedLabReportPrintModal
        open={Boolean(previewLabReport)}
        report={previewLabReport}
        onClose={() => setPreviewLabReport(null)}
      />

      <ItemizedReceiptPrintModal
        open={Boolean(previewReceiptInvoice)}
        invoice={previewReceiptInvoice}
        onClose={() => setPreviewReceiptInvoice(null)}
      />
    </div>
  );
};

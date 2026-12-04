import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  FileCheck2,
  Lock,
  Printer,
  Search,
  ShieldAlert,
  ShieldCheck,
  Upload,
  UserRound,
} from 'lucide-react';
import { SemanticBadge } from '../components/SemanticBadge';
import { ThermalWristbandModal } from '../components/ThermalWristbandModal';
import { useSession } from '../context/SessionContext';
import {
  calculateAgeYears,
  getWristbandPayload,
  subscribePatients,
  updateAdmissionDocumentStatus,
  updateMinorGuardianGate,
  updatePatientAllergies,
  verifyAndLockPatientMrn,
  type AdmissionDocKey,
  type BiologicalSex,
  type BloodGroup,
  type PatientRecord,
  type ThermalWristbandPayload,
  type VerificationDocType,
} from '../services/dataService';

export const ReceptionistWorkspaceView: React.FC = () => {
  const { activeSession, activeRouteId } = useSession();

  const [searchQuery, setSearchQuery] = useState('');
  const [allPatients, setAllPatients] = useState<PatientRecord[]>([]);
  const [searching, setSearching] = useState(true);
  const [selectedPatientId, setSelectedPatientId] = useState<string>('');

  // MRN Verification & Identity Lock draft form state
  const [docType, setDocType] = useState<VerificationDocType>('National ID');
  const [docNumber, setDocNumber] = useState('');
  const [legalNameDraft, setLegalNameDraft] = useState('');
  const [dobDraft, setDobDraft] = useState('');
  const [sexDraft, setSexDraft] = useState<BiologicalSex>('Female');
  const [bloodDraft, setBloodDraft] = useState<BloodGroup>('O+');
  const [allergyInput, setAllergyInput] = useState('');
  const [verifyingMrn, setVerifyingMrn] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{
    tone: 'success' | 'danger';
    message: string;
  } | null>(null);

  // Thermal Wristband Modal state
  const [wristbandOpen, setWristbandOpen] = useState(false);
  const [wristbandPayload, setWristbandPayload] = useState<ThermalWristbandPayload | null>(null);

  useEffect(() => {
    setSearching(true);
    const unsub = subscribePatients(
      (results) => {
        setAllPatients(results);
        if (results.length > 0) {
          setSelectedPatientId((prev) =>
            results.some((p) => p.id === prev) ? prev : results[0].id
          );
        }
        setSearching(false);
      },
      (err) => {
        setActionFeedback({ tone: 'danger', message: err.message });
        setSearching(false);
      }
    );
    return unsub;
  }, []);

  const patients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allPatients;
    return allPatients.filter((p) => {
      const mrnMatch = p.permanentMrn?.toLowerCase().includes(q) ?? false;
      const tempMatch = p.tempId.toLowerCase().includes(q);
      const nameMatch = p.fullName.toLowerCase().includes(q);
      const phoneMatch = p.phone.replace(/\s+/g, '').toLowerCase().includes(q.replace(/\s+/g, ''));
      return mrnMatch || tempMatch || nameMatch || phoneMatch;
    });
  }, [allPatients, searchQuery]);

  const activePatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) ?? patients[0] ?? null,
    [patients, selectedPatientId]
  );

  // Sync verification draft fields whenever activePatient changes
  useEffect(() => {
    if (!activePatient) return;
    setLegalNameDraft(activePatient.fullName);
    setDobDraft(activePatient.dob);
    setSexDraft(activePatient.biologicalSex);
    setBloodDraft(activePatient.bloodGroup);
    setDocType(activePatient.verificationDocType ?? 'National ID');
    setDocNumber(activePatient.verificationDocNumber ?? '');
    setAllergyInput(activePatient.allergies.join(', '));
    setActionFeedback(null);
  }, [activePatient?.id]);

  const activeAge = useMemo(
    () => (activePatient ? calculateAgeYears(activePatient.dob) : 0),
    [activePatient]
  );
  const isMinor = activePatient ? activeAge < 18 : false;

  const mandatoryDocsSummary = useMemo(() => {
    if (!activePatient) return { verifiedCount: 0, totalRequired: 4, allReady: false };
    const coreKeys: AdmissionDocKey[] = [
      'admission_slip',
      'identity_doc',
      'informed_consent',
      'insurance_guarantee',
    ];
    const requiredKeys: AdmissionDocKey[] = isMinor
      ? [...coreKeys, 'guardian_consent']
      : coreKeys;
    const verifiedCount = requiredKeys.filter((key) => activePatient.documents[key].verified).length;
    return {
      verifiedCount,
      totalRequired: requiredKeys.length,
      allReady: verifiedCount === requiredKeys.length && activePatient.identityLocked,
    };
  }, [activePatient, isMinor]);

  const replacePatientInState = (updated: PatientRecord) => {
    setAllPatients((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  const handleVerifyAndLockMrn = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!activePatient) return;
    setVerifyingMrn(true);
    setActionFeedback(null);
    try {
      const updated = await verifyAndLockPatientMrn({
        patientId: activePatient.id,
        verificationDocType: docType,
        verificationDocNumber: docNumber,
        legalName: legalNameDraft,
        dob: dobDraft,
        biologicalSex: sexDraft,
        bloodGroup: bloodDraft,
        verifierName: `${activeSession.displayName} (${activeSession.sub})`,
      });
      replacePatientInState(updated);
      setActionFeedback({
        tone: 'success',
        message: `Permanent MRN ${updated.permanentMrn} issued and demographic identity locked.`,
      });
    } catch (err) {
      setActionFeedback({
        tone: 'danger',
        message: err instanceof Error ? err.message : 'Could not verify identity.',
      });
    } finally {
      setVerifyingMrn(false);
    }
  };

  const handleToggleDocument = async (
    docKey: AdmissionDocKey,
    nextVerified: boolean,
    uploadedFileName?: string | null,
    file?: File
  ) => {
    if (!activePatient) return;
    try {
      const updated = await updateAdmissionDocumentStatus(
        activePatient.id,
        docKey,
        nextVerified,
        activeSession.displayName,
        uploadedFileName,
        file
      );
      replacePatientInState(updated);
      if (file) {
        setActionFeedback({
          tone: 'success',
          message: `Uploaded "${file.name}" to Firebase Storage and verified checklist item.`,
        });
      }
    } catch (err) {
      setActionFeedback({
        tone: 'danger',
        message: err instanceof Error ? err.message : 'Unable to upload or verify document.',
      });
    }
  };

  const handleGuardianPatch = async (patch: {
    guardianName?: string;
    guardianIdUploaded?: boolean;
    guardianSignatureCaptured?: boolean;
  }) => {
    if (!activePatient) return;
    const updated = await updateMinorGuardianGate(
      activePatient.id,
      patch,
      activeSession.displayName
    );
    replacePatientInState(updated);
  };

  const handleSaveAllergies = async () => {
    if (!activePatient) return;
    const list = allergyInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const updated = await updatePatientAllergies(activePatient.id, list);
    replacePatientInState(updated);
    setActionFeedback({
      tone: 'success',
      message: list.length > 0 ? `Allergy alert updated: ${list.join(', ')}` : 'Cleared to NKDA.',
    });
  };

  const handleOpenWristbandModal = async () => {
    if (!activePatient) return;
    const payload = await getWristbandPayload(activePatient.id);
    setWristbandPayload(payload);
    setWristbandOpen(true);
  };

  const routeSubtitle =
    activeRouteId === 'intake-desk'
      ? 'Search Temporary Pre-Registrations and Permanent MRN walk-ins across Clinic Care.'
      : activeRouteId === 'mrn-verification'
        ? 'Verify legal identity documents, lock Permanent MRNs, and print thermal MRN wristbands.'
        : activeRouteId === 'visitor-passes'
          ? 'Review verified inpatient MRN records, guardian verification, and admission clearance.'
          : 'Search arrivals, upgrade Temporary IDs to Permanent MRNs, verify intake documents, and print thermal wristbands.';

  return (
    <div className="space-y-6">
      {/* Patient Search Bar & Registry Strip */}
      <section className="clinic-surface rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div
              className="flex flex-wrap items-center gap-2 text-xs font-medium"
              style={{ color: 'var(--text-secondary)' }}
            >
              <span>Receptionist Front-Desk Workspace</span>
              <span aria-hidden="true">·</span>
              <span>{activeSession.wardScope ?? 'OPD Lobby Desk A'}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
              Patient Intake, MRN Verification & Document Gate
            </h1>
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              {routeSubtitle}
            </p>
          </div>

          <div className="w-full lg:w-[400px] shrink-0">
            <label htmlFor="reception-patient-search" className="sr-only">
              Search by Temporary ID, Permanent MRN, Phone Number, or Name
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--text-secondary)' }}
              />
              <input
                id="reception-patient-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Temp ID, Permanent MRN (CC-2026-...), Phone, or Name"
                className="w-full h-11 pl-10 pr-4 rounded-lg border text-sm clinic-focus"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-default)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          </div>
        </div>

        {/* Instant Search Match Selector Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {searching && patients.length === 0 ? (
            <div
              className="col-span-full p-4 rounded-lg border text-xs"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-default)',
                color: 'var(--text-secondary)',
              }}
            >
              Searching patient registry...
            </div>
          ) : patients.length === 0 ? (
            <div
              className="col-span-full p-4 rounded-lg border flex items-center justify-between gap-3 text-xs"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-default)',
                color: 'var(--text-secondary)',
              }}
            >
              <span>No patient matched "{searchQuery}".</span>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="px-3 py-1.5 rounded-md font-semibold text-white clinic-focus"
                style={{ backgroundColor: '#1668DC' }}
              >
                Show All Patients
              </button>
            </div>
          ) : (
            patients.map((patient) => {
              const selected = activePatient?.id === patient.id;
              const age = calculateAgeYears(patient.dob);
              return (
                <button
                  key={patient.id}
                  type="button"
                  onClick={() => setSelectedPatientId(patient.id)}
                  className="text-left p-3.5 rounded-xl border transition-colors clinic-focus space-y-2"
                  style={{
                    backgroundColor: selected ? 'var(--bg-subtle)' : 'var(--bg-surface)',
                    borderColor: selected ? '#1668DC' : 'var(--border-default)',
                    boxShadow: selected ? '0 0 0 1px #1668DC' : 'none',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="text-xs font-mono font-semibold truncate"
                      style={{ color: '#1668DC' }}
                    >
                      {patient.permanentMrn ?? patient.tempId}
                    </span>
                    <SemanticBadge
                      label={patient.identityLocked ? 'Locked MRN' : 'Temp ID'}
                      tone={patient.identityLocked ? 'success' : 'warning'}
                    />
                  </div>
                  <div className="text-sm font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                    {patient.fullName}
                  </div>
                  <div
                    className="text-[11px] flex items-center justify-between gap-2"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <span className="truncate font-mono">{patient.phone}</span>
                    <span className="shrink-0 font-mono">{age}y · {patient.biologicalSex[0]}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </section>

      {activePatient && (
        <>
          {/* Active Patient Banner (Inspired by Reference Attachment) */}
          <section
            aria-label="Active Patient Banner"
            className="clinic-surface rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
          >
            <div className="flex items-start sm:items-center gap-4 min-w-0">
              <div
                className="w-14 h-14 rounded-full border-2 flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-default)',
                  color: '#1668DC',
                }}
              >
                <UserRound className="w-7 h-7" />
              </div>

              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                    {activePatient.fullName}
                  </h2>

                  <span
                    className="px-2.5 py-0.5 rounded-full text-xs font-mono font-semibold"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      color: activePatient.permanentMrn ? '#1668DC' : '#B45309',
                      border: '1px solid var(--border-default)',
                    }}
                  >
                    {activePatient.permanentMrn
                      ? `MRN: ${activePatient.permanentMrn}`
                      : `TEMP ID: ${activePatient.tempId}`}
                  </span>

                  {activePatient.identityLocked && (
                    <SemanticBadge label="Identity Locked" tone="success" />
                  )}

                  {activePatient.allergies.length > 0 && (
                    <span
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold"
                      style={{
                        backgroundColor: '#FFF1F0',
                        color: '#CF1322',
                      }}
                    >
                      <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Allergy: {activePatient.allergies.join(', ')}</span>
                    </span>
                  )}
                </div>

                <div
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <span>
                    Age: <strong style={{ color: 'var(--text-primary)' }}>{activeAge} yrs</strong>
                    {isMinor ? ' (Minor < 18)' : ''}
                  </span>
                  <span>
                    Sex: <strong style={{ color: 'var(--text-primary)' }}>{activePatient.biologicalSex}</strong>
                  </span>
                  <span>
                    Blood: <strong style={{ color: 'var(--text-primary)' }}>{activePatient.bloodGroup}</strong>
                  </span>
                  <span>
                    Ward/Bed:{' '}
                    <strong style={{ color: 'var(--text-primary)' }}>
                      {activePatient.bedAssignment
                        ? `${activePatient.wardAssignment} · ${activePatient.bedAssignment}`
                        : activePatient.wardAssignment}
                    </strong>
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleOpenWristbandModal}
                className="px-4 py-2.5 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors clinic-focus"
                style={{ backgroundColor: '#1668DC' }}
              >
                <Printer className="w-4 h-4" />
                <span>Print Thermal MRN Wristband</span>
              </button>
            </div>
          </section>

          {/* Intake Progression Stepper */}
          <section aria-label="Reception Intake Progress" className="clinic-surface rounded-xl p-4 sm:p-5">
            <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <li className="flex items-center gap-3">
                <span
                  className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                  style={{ backgroundColor: '#16A34A' }}
                >
                  <Check className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold" style={{ color: '#15803D' }}>
                    Step 1 · Captured
                  </div>
                  <div className="text-xs font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                    Pre-Registration ({activePatient.tempId})
                  </div>
                </div>
              </li>

              <li className="flex items-center gap-3">
                <span
                  className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                  style={{
                    backgroundColor: activePatient.identityLocked ? '#16A34A' : '#F59E0B',
                    color: activePatient.identityLocked ? '#FFFFFF' : '#0B1B36',
                  }}
                >
                  {activePatient.identityLocked ? <Check className="w-4 h-4" /> : '2'}
                </span>
                <div className="min-w-0">
                  <div
                    className="text-[11px] font-semibold"
                    style={{ color: activePatient.identityLocked ? '#15803D' : '#B45309' }}
                  >
                    {activePatient.identityLocked ? 'Step 2 · Locked' : 'Step 2 · In Progress'}
                  </div>
                  <div className="text-xs font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                    MRN Verification & Lock
                  </div>
                </div>
              </li>

              <li className="flex items-center gap-3">
                <span
                  className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                  style={{
                    backgroundColor:
                      mandatoryDocsSummary.verifiedCount === mandatoryDocsSummary.totalRequired
                        ? '#16A34A'
                        : '#FFFBEB',
                    color:
                      mandatoryDocsSummary.verifiedCount === mandatoryDocsSummary.totalRequired
                        ? '#FFFFFF'
                        : '#B45309',
                    border:
                      mandatoryDocsSummary.verifiedCount === mandatoryDocsSummary.totalRequired
                        ? 'none'
                        : '1px solid #F59E0B',
                  }}
                >
                  {mandatoryDocsSummary.verifiedCount === mandatoryDocsSummary.totalRequired ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    '3'
                  )}
                </span>
                <div className="min-w-0">
                  <div
                    className="text-[11px] font-semibold"
                    style={{
                      color:
                        mandatoryDocsSummary.verifiedCount === mandatoryDocsSummary.totalRequired
                          ? '#15803D'
                          : '#B45309',
                    }}
                  >
                    Step 3 · {mandatoryDocsSummary.verifiedCount}/{mandatoryDocsSummary.totalRequired} Docs
                  </div>
                  <div className="text-xs font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                    Admission Document Gate
                  </div>
                </div>
              </li>

              <li className="flex items-center gap-3">
                <span
                  className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                  style={{
                    backgroundColor: mandatoryDocsSummary.allReady ? '#E6FAFD' : 'var(--bg-subtle)',
                    color: mandatoryDocsSummary.allReady ? '#007A99' : 'var(--text-secondary)',
                    border: '1px solid var(--border-default)',
                  }}
                >
                  4
                </span>
                <div className="min-w-0">
                  <div
                    className="text-[11px] font-semibold"
                    style={{
                      color: mandatoryDocsSummary.allReady ? '#007A99' : 'var(--text-secondary)',
                    }}
                  >
                    {mandatoryDocsSummary.allReady ? 'Step 4 · Ready' : 'Step 4 · Pending'}
                  </div>
                  <div className="text-xs font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                    Thermal Wristband Print
                  </div>
                </div>
              </li>
            </ol>
          </section>

          {actionFeedback && (
            <div
              role="status"
              className="p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2"
              style={{
                backgroundColor:
                  actionFeedback.tone === 'success' ? '#ECFDF3' : 'var(--brand-coral-tint)',
                borderColor:
                  actionFeedback.tone === 'success' ? '#16A34A' : 'var(--brand-coral)',
                color: actionFeedback.tone === 'success' ? '#15803D' : '#CF1322',
              }}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{actionFeedback.message}</span>
            </div>
          )}

          {/* Main 12-Column Clinical Split */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Left 6 Cols: MRN Verification & Identity Lock Panel */}
            <section className="xl:col-span-6 clinic-surface rounded-xl p-6 space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                    MRN Verification & Identity Lock Panel
                  </h3>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    {activePatient.identityLocked
                      ? `Verified ${activePatient.verificationDocType} (${activePatient.verificationDocNumber}) · Read-only lock active.`
                      : 'Verify physical National ID or Birth Certificate to upgrade Temporary ID to Permanent MRN.'}
                  </p>
                </div>
                {activePatient.identityLocked ? (
                  <span
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold shrink-0"
                    style={{ backgroundColor: '#ECFDF3', color: '#15803D' }}
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Identity Locked</span>
                  </span>
                ) : (
                  <SemanticBadge label="Unverified Temp ID" tone="warning" />
                )}
              </div>

              <form onSubmit={handleVerifyAndLockMrn} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="verify-doc-type"
                      className="block text-xs font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      Verification Document Type
                    </label>
                    <select
                      id="verify-doc-type"
                      disabled={activePatient.identityLocked}
                      value={docType}
                      onChange={(e) => setDocType(e.target.value as VerificationDocType)}
                      className="w-full h-10 px-3 rounded-lg border text-sm clinic-focus disabled:opacity-75"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-default)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <option value="National ID">National ID</option>
                      <option value="Birth Certificate">Birth Certificate</option>
                      <option value="Passport">Passport</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="verify-doc-num"
                      className="block text-xs font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      Document Reference Number
                    </label>
                    <input
                      id="verify-doc-num"
                      type="text"
                      disabled={activePatient.identityLocked}
                      required
                      value={docNumber}
                      onChange={(e) => setDocNumber(e.target.value)}
                      placeholder="e.g. NIN-88291044"
                      className="w-full h-10 px-3 rounded-lg border text-sm font-mono uppercase clinic-focus disabled:opacity-75"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-default)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>
                </div>

                {/* Locked / Editable Core Identity Fields */}
                <div
                  className="p-4 rounded-xl border space-y-4"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-default)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Core Legal Demographics
                    </span>
                    {activePatient.identityLocked && (
                      <span
                        className="inline-flex items-center gap-1 font-mono text-[11px]"
                        style={{ color: '#15803D' }}
                      >
                        <Lock className="w-3 h-3" />
                        <span>Read-Only Lock</span>
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="sm:col-span-2 space-y-1">
                      <label
                        htmlFor="lock-legal-name"
                        className="flex items-center justify-between text-xs font-semibold"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <span>Legal Full Name</span>
                        {activePatient.identityLocked && <Lock className="w-3 h-3" />}
                      </label>
                      <input
                        id="lock-legal-name"
                        type="text"
                        readOnly={activePatient.identityLocked}
                        value={legalNameDraft}
                        onChange={(e) => setLegalNameDraft(e.target.value)}
                        className="w-full h-10 px-3 rounded-lg border text-sm font-semibold clinic-focus"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-default)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="lock-dob"
                        className="flex items-center justify-between text-xs font-semibold"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <span>Date of Birth</span>
                        {activePatient.identityLocked && <Lock className="w-3 h-3" />}
                      </label>
                      <input
                        id="lock-dob"
                        type="date"
                        readOnly={activePatient.identityLocked}
                        value={dobDraft}
                        onChange={(e) => setDobDraft(e.target.value)}
                        className="w-full h-10 px-3 rounded-lg border text-sm font-mono clinic-focus"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-default)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="lock-sex"
                        className="flex items-center justify-between text-xs font-semibold"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <span>Biological Sex</span>
                        {activePatient.identityLocked && <Lock className="w-3 h-3" />}
                      </label>
                      <select
                        id="lock-sex"
                        disabled={activePatient.identityLocked}
                        value={sexDraft}
                        onChange={(e) => setSexDraft(e.target.value as BiologicalSex)}
                        className="w-full h-10 px-3 rounded-lg border text-sm clinic-focus"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-default)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <option value="Female">Female</option>
                        <option value="Male">Male</option>
                        <option value="Intersex">Intersex</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="lock-blood"
                        className="flex items-center justify-between text-xs font-semibold"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <span>Blood Group</span>
                        {activePatient.identityLocked && <Lock className="w-3 h-3" />}
                      </label>
                      <select
                        id="lock-blood"
                        disabled={activePatient.identityLocked}
                        value={bloodDraft}
                        onChange={(e) => setBloodDraft(e.target.value as BloodGroup)}
                        className="w-full h-10 px-3 rounded-lg border text-sm clinic-focus"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-default)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        {(['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'Unknown'] as BloodGroup[]).map(
                          (bg) => (
                            <option key={bg} value={bg}>
                              {bg}
                            </option>
                          )
                        )}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <span
                        className="block text-xs font-semibold"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        Permanent MRN
                      </span>
                      <div
                        className="h-10 px-3 rounded-lg border flex items-center justify-between text-sm font-mono font-semibold"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-default)',
                          color: activePatient.permanentMrn ? '#1668DC' : 'var(--text-secondary)',
                        }}
                      >
                        <span>{activePatient.permanentMrn ?? 'Pending Upgrade'}</span>
                        {activePatient.identityLocked && <ShieldCheck className="w-4 h-4" style={{ color: '#16A34A' }} />}
                      </div>
                    </div>
                  </div>
                </div>

                {!activePatient.identityLocked ? (
                  <button
                    type="submit"
                    disabled={verifyingMrn}
                    className="w-full h-11 rounded-lg text-sm font-semibold text-white inline-flex items-center justify-center gap-2 clinic-focus"
                    style={{ backgroundColor: '#1668DC' }}
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>
                      {verifyingMrn
                        ? 'Issuing Permanent MRN...'
                        : 'Verify Identity & Issue Permanent MRN'}
                    </span>
                  </button>
                ) : (
                  <div
                    className="p-3 rounded-lg border text-xs flex items-center justify-between gap-2"
                    style={{
                      backgroundColor: '#ECFDF3',
                      borderColor: '#16A34A',
                      color: '#15803D',
                    }}
                  >
                    <span className="font-semibold">
                      Locked by {activePatient.identityVerifiedBy ?? 'Receptionist'}
                    </span>
                    <span className="font-mono">
                      {activePatient.identityVerifiedAt
                        ? new Date(activePatient.identityVerifiedAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'Verified'}
                    </span>
                  </div>
                )}
              </form>

              {/* Allergy Alert Tagging for Thermal Wristband */}
              <div
                className="pt-4 border-t space-y-2"
                style={{ borderColor: 'var(--border-default)' }}
              >
                <label
                  htmlFor="intake-allergies"
                  className="block text-xs font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Allergy Alert Strip (prints in #FF4D4F on thermal wristband)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="intake-allergies"
                    type="text"
                    value={allergyInput}
                    onChange={(e) => setAllergyInput(e.target.value)}
                    placeholder="e.g. Penicillin, Latex (comma-separated, blank for NKDA)"
                    className="flex-1 h-10 px-3 rounded-lg border text-xs clinic-focus"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-default)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={handleSaveAllergies}
                    className="h-10 px-3.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 clinic-focus"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-default)',
                      color: 'var(--brand-blue)',
                    }}
                  >
                    Update Alert
                  </button>
                </div>
              </div>
            </section>

            {/* Right 6 Cols: Mandatory Admission Document Intake Checklist */}
            <section className="xl:col-span-6 clinic-surface rounded-xl p-6 space-y-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                    Mandatory Admission Document Intake Checklist
                  </h3>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    Upload and verify required intake records prior to inpatient bed assignment.
                  </p>
                </div>
                <SemanticBadge
                  label={`${mandatoryDocsSummary.verifiedCount} / ${mandatoryDocsSummary.totalRequired} Verified`}
                  tone={
                    mandatoryDocsSummary.verifiedCount === mandatoryDocsSummary.totalRequired
                      ? 'success'
                      : 'warning'
                  }
                />
              </div>

              <div className="space-y-3">
                {(
                  [
                    'admission_slip',
                    'identity_doc',
                    'informed_consent',
                    'insurance_guarantee',
                  ] as AdmissionDocKey[]
                ).map((docKey) => {
                  const doc = activePatient.documents[docKey];
                  return (
                    <div
                      key={doc.key}
                      className="p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: doc.verified ? '#16A34A' : 'var(--border-default)',
                      }}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-5 h-5 rounded-md text-[11px] font-mono font-bold flex items-center justify-center shrink-0"
                            style={{
                              backgroundColor: doc.verified ? '#16A34A' : 'var(--bg-surface)',
                              color: doc.verified ? '#FFFFFF' : 'var(--text-secondary)',
                              border: doc.verified ? 'none' : '1px solid var(--border-default)',
                            }}
                          >
                            {doc.code}
                          </span>
                          <span className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                            {doc.label}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono truncate pl-7" style={{ color: 'var(--text-secondary)' }}>
                          {doc.uploadedFileName ? `File: ${doc.uploadedFileName}` : 'No scan attached yet'}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 pl-7 sm:pl-0">
                        <label
                          className="h-8 px-2.5 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer clinic-focus"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-default)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          <Upload className="w-3 h-3" />
                          <span>Upload</span>
                          <input
                            type="file"
                            accept=".pdf,.png,.jpg,.jpeg"
                            className="sr-only"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                handleToggleDocument(doc.key, true, file.name, file);
                                e.target.value = '';
                              }
                            }}
                          />
                        </label>

                        <button
                          type="button"
                          onClick={() => handleToggleDocument(doc.key, !doc.verified)}
                          className="h-8 px-3 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap clinic-focus"
                          style={{
                            backgroundColor: doc.verified ? '#ECFDF3' : '#FFFBEB',
                            color: doc.verified ? '#15803D' : '#B45309',
                            border: `1px solid ${doc.verified ? '#16A34A' : '#F59E0B'}`,
                          }}
                        >
                          <FileCheck2 className="w-3.5 h-3.5" />
                          <span>{doc.verified ? 'Verified' : 'Mark Verified'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}

                {/* (e) Parent/Guardian ID & Signed Consent — Automatically highlighted REQUIRED if age < 18 */}
                {(() => {
                  const guardianDoc = activePatient.documents.guardian_consent;
                  const highlightRequired = isMinor;
                  return (
                    <div
                      className="p-4 rounded-xl border space-y-3"
                      style={{
                        backgroundColor: highlightRequired
                          ? guardianDoc.verified
                            ? '#ECFDF3'
                            : '#FFF1F0'
                          : 'var(--bg-subtle)',
                        borderColor: highlightRequired
                          ? guardianDoc.verified
                            ? '#16A34A'
                            : '#FF4D4F'
                          : 'var(--border-default)',
                      }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-5 h-5 rounded-md text-[11px] font-mono font-bold flex items-center justify-center shrink-0"
                            style={{
                              backgroundColor: highlightRequired
                                ? guardianDoc.verified
                                  ? '#16A34A'
                                  : '#FF4D4F'
                                : 'var(--bg-surface)',
                              color: highlightRequired ? '#FFFFFF' : 'var(--text-secondary)',
                              border: highlightRequired ? 'none' : '1px solid var(--border-default)',
                            }}
                          >
                            e
                          </span>
                          <span
                            className="text-xs font-bold"
                            style={{
                              color: highlightRequired
                                ? guardianDoc.verified
                                  ? '#15803D'
                                  : '#CF1322'
                                : 'var(--text-primary)',
                            }}
                          >
                            Parent/Guardian ID & Signed Consent
                          </span>
                        </div>

                        {highlightRequired ? (
                          <SemanticBadge
                            label={guardianDoc.verified ? 'Guardian Verified' : 'REQUIRED (Age < 18)'}
                            tone={guardianDoc.verified ? 'success' : 'danger'}
                          />
                        ) : (
                          <span
                            className="text-[11px] font-semibold"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            Optional (Patient Age {activeAge} ≥ 18)
                          </span>
                        )}
                      </div>

                      {highlightRequired ? (
                        <div className="space-y-3">
                          <p className="text-xs" style={{ color: guardianDoc.verified ? '#15803D' : '#CF1322' }}>
                            <ShieldAlert className="w-3.5 h-3.5 inline mr-1.5" />
                            Patient is {activeAge} years old. Parent/Guardian ID and signed consent are mandatory before bed allocation.
                          </p>

                          <input
                            type="text"
                            value={activePatient.guardianName}
                            onChange={(e) =>
                              handleGuardianPatch({ guardianName: e.target.value })
                            }
                            placeholder="Parent or Legal Guardian Full Name"
                            aria-label="Parent or Legal Guardian Full Name"
                            className="w-full h-9 px-3 rounded-lg border text-xs clinic-focus"
                            style={{
                              backgroundColor: '#FFFFFF',
                              borderColor: guardianDoc.verified ? '#16A34A' : '#FF4D4F',
                              color: '#0B1B36',
                            }}
                          />

                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <label
                              className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer"
                              style={{ color: guardianDoc.verified ? '#15803D' : '#CF1322' }}
                            >
                              <input
                                type="checkbox"
                                checked={activePatient.guardianIdUploaded}
                                onChange={(e) =>
                                  handleGuardianPatch({ guardianIdUploaded: e.target.checked })
                                }
                                className="rounded"
                              />
                              <span>Guardian ID Uploaded</span>
                            </label>

                            <label
                              className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer"
                              style={{ color: guardianDoc.verified ? '#15803D' : '#CF1322' }}
                            >
                              <input
                                type="checkbox"
                                checked={activePatient.guardianSignatureCaptured}
                                onChange={(e) =>
                                  handleGuardianPatch({
                                    guardianSignatureCaptured: e.target.checked,
                                  })
                                }
                                className="rounded"
                              />
                              <span>Signature Captured</span>
                            </label>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span style={{ color: 'var(--text-secondary)' }}>
                            Adult patient may sign Informed Consent (c) directly.
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleToggleDocument('guardian_consent', !guardianDoc.verified)
                            }
                            className="px-2.5 py-1 rounded-md border text-[11px] font-semibold clinic-focus"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              borderColor: 'var(--border-default)',
                              color: 'var(--text-primary)',
                            }}
                          >
                            {guardianDoc.verified ? 'Attached (Toggle)' : 'Attach Proxy'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </section>
          </div>
        </>
      )}

      <ThermalWristbandModal
        open={wristbandOpen}
        payload={wristbandPayload}
        onClose={() => setWristbandOpen(false)}
      />
    </div>
  );
};

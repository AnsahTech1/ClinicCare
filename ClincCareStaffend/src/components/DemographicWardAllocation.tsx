import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Baby,
  BedDouble,
  CheckCircle2,
  FileCheck2,
  Lock,
  Printer,
  ShieldAlert,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { SemanticBadge } from './SemanticBadge';
import { ThermalWristbandModal } from './ThermalWristbandModal';
import {
  calculateAgeYears,
  DEMOGRAPHIC_WARDS,
  finalizeDemographicAdmission,
  getDemographicWardPolicy,
  getWristbandPayload,
  subscribePatients,
  subscribeWardBeds,
  updateMinorGuardianGate,
  type DemographicWard,
  type PatientRecord,
  type ThermalWristbandPayload,
  type WardBed,
} from '../services/dataService';

interface DemographicWardAllocationProps {
  staffName: string;
  onAdmissionCompleted?: (patient: PatientRecord) => void;
}

export const DemographicWardAllocation: React.FC<DemographicWardAllocationProps> = ({
  staffName,
  onAdmissionCompleted,
}) => {
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [beds, setBeds] = useState<WardBed[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string>('');
  const [activeWard, setActiveWard] = useState<DemographicWard>('Pediatric/NICU');
  const [selectedBedCode, setSelectedBedCode] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [guardianSaving, setGuardianSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; message: string } | null>(
    null
  );
  const [wristbandOpen, setWristbandOpen] = useState(false);
  const [wristbandPayload, setWristbandPayload] = useState<ThermalWristbandPayload | null>(null);

  useEffect(() => {
    setLoading(true);
    let patientsLoaded = false;
    let bedsLoaded = false;
    const markReady = () => {
      if (patientsLoaded && bedsLoaded) setLoading(false);
    };

    const unsubPatients = subscribePatients(
      (patList) => {
        setPatients(patList);
        setSelectedPatientId((prev) => {
          if (prev && patList.some((p) => p.id === prev)) return prev;
          const minor = patList.find((p) => calculateAgeYears(p.dob) < 18) ?? patList[0];
          return minor ? minor.id : '';
        });
        patientsLoaded = true;
        markReady();
      },
      (err) => {
        setFeedback({ tone: 'danger', message: err.message });
        patientsLoaded = true;
        markReady();
      }
    );

    const unsubBeds = subscribeWardBeds(
      (bedList) => {
        setBeds(bedList);
        bedsLoaded = true;
        markReady();
      },
      (err) => {
        setFeedback({ tone: 'danger', message: err.message });
        bedsLoaded = true;
        markReady();
      }
    );

    return () => {
      unsubPatients();
      unsubBeds();
    };
  }, []);

  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) ?? patients[0] ?? null,
    [patients, selectedPatientId]
  );

  const ageYears = useMemo(
    () => (selectedPatient ? calculateAgeYears(selectedPatient.dob) : 0),
    [selectedPatient]
  );

  const policy = useMemo(
    () =>
      selectedPatient
        ? getDemographicWardPolicy(ageYears, selectedPatient.biologicalSex)
        : null,
    [selectedPatient, ageYears]
  );

  // Sync active ward tab automatically when patient or demographic policy changes
  useEffect(() => {
    if (!policy) return;
    if (!policy.eligibleWards.includes(activeWard)) {
      setActiveWard(policy.eligibleWards[0]);
      setSelectedBedCode('');
    }
  }, [policy, activeWard]);

  // Keep selected bed valid for active ward
  useEffect(() => {
    if (!selectedBedCode) return;
    const match = beds.find(
      (b) => b.bedCode === selectedBedCode && b.ward === activeWard && b.status === 'AVAILABLE'
    );
    if (!match) {
      setSelectedBedCode('');
    }
  }, [beds, activeWard, selectedBedCode]);

  const bedsInActiveWard = useMemo(
    () => beds.filter((b) => b.ward === activeWard),
    [beds, activeWard]
  );

  const availableCount = bedsInActiveWard.filter((b) => b.status === 'AVAILABLE').length;

  const guardianVerified = useMemo(() => {
    if (!selectedPatient) return false;
    if (!policy?.requiresGuardianConsent) return true;
    return Boolean(
      selectedPatient.guardianName.trim() &&
        selectedPatient.guardianIdUploaded &&
        selectedPatient.guardianSignatureCaptured
    );
  }, [selectedPatient, policy]);

  const canFinalize = Boolean(
    selectedPatient &&
      policy &&
      policy.eligibleWards.includes(activeWard) &&
      selectedBedCode &&
      guardianVerified &&
      !submitting
  );

  const handleToggleGuardianField = async (patch: {
    guardianName?: string;
    guardianIdUploaded?: boolean;
    guardianSignatureCaptured?: boolean;
  }) => {
    if (!selectedPatient) return;
    setGuardianSaving(true);
    setFeedback(null);
    try {
      const updated = await updateMinorGuardianGate(selectedPatient.id, patch, staffName);
      setPatients((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err instanceof Error ? err.message : 'Unable to update guardian verification.',
      });
    } finally {
      setGuardianSaving(false);
    }
  };

  const handleFinalizeAdmission = async () => {
    if (!selectedPatient || !selectedBedCode) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await finalizeDemographicAdmission({
        patientId: selectedPatient.id,
        targetWard: activeWard,
        bedCode: selectedBedCode,
        admittingDoctor: selectedPatient.admittingDoctor,
        finalizedBy: staffName,
      });
      setPatients((prev) => prev.map((p) => (p.id === res.patient.id ? res.patient : p)));
      setBeds(res.beds);
      setSelectedBedCode('');
      setFeedback({
        tone: 'success',
        message: `Admission finalized: ${res.patient.fullName} assigned to ${activeWard} · Bed ${res.patient.bedAssignment}.`,
      });
      onAdmissionCompleted?.(res.patient);
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err instanceof Error ? err.message : 'Unable to finalize demographic admission.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenWristband = async () => {
    if (!selectedPatient) return;
    const payload = await getWristbandPayload(selectedPatient.id);
    setWristbandPayload(payload);
    setWristbandOpen(true);
  };

  if (loading) {
    return (
      <div className="clinic-surface rounded-xl p-6 text-sm" style={{ color: 'var(--text-secondary)' }}>
        Loading demographic ward router and live bed matrix...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Patient Selector Strip */}
      <section className="clinic-surface rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
              Demographic Ward & Bed Allocation Queue
            </h2>
            <p className="text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
              Select a patient to automatically filter eligible wards by age and biological sex.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SemanticBadge label="AVAILABLE" tone="success" />
            <span
              className="status-badge"
              style={{ backgroundColor: '#1668DC', color: '#FFFFFF' }}
            >
              <span className="status-badge-dot" style={{ backgroundColor: '#FFFFFF' }} />
              <span>OCCUPIED</span>
            </span>
            <SemanticBadge label="CLEANING" tone="warning" />
            <span
              className="status-badge"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                color: 'var(--text-secondary)',
                border: '1px solid var(--border-default)',
              }}
            >
              <span>MAINTENANCE</span>
            </span>
          </div>
        </div>

        {patients.length === 0 ? (
          <div className="rounded-xl border p-4 text-xs" style={{ borderColor: 'var(--border-default)', color: 'var(--text-secondary)' }}>
            No patients currently found in the Firestore `patients` collection.
          </div>
        ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {patients.map((pat) => {
            const age = calculateAgeYears(pat.dob);
            const active = pat.id === selectedPatient?.id;
            const mrn = pat.permanentMrn ?? pat.tempId;
            return (
              <button
                key={pat.id}
                type="button"
                onClick={() => {
                  setSelectedPatientId(pat.id);
                  setFeedback(null);
                  setSelectedBedCode('');
                }}
                className="text-left rounded-xl border p-3.5 transition-all clinic-focus"
                style={{
                  backgroundColor: active ? 'var(--bg-subtle)' : 'var(--bg-surface)',
                  borderColor: active ? '#1668DC' : 'var(--border-default)',
                  boxShadow: active ? '0 0 0 1px #1668DC' : 'none',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                    {pat.fullName}
                  </span>
                  <span
                    className="text-[11px] font-mono font-semibold shrink-0"
                    style={{ color: '#1668DC' }}
                  >
                    {age}y · {pat.biologicalSex === 'Male' ? 'M' : pat.biologicalSex === 'Female' ? 'F' : 'X'}
                  </span>
                </div>
                <div
                  className="text-[11px] font-mono mt-1 truncate"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {mrn}
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <SemanticBadge
                    label={
                      pat.bedAssignment
                        ? `${pat.wardAssignment} · ${pat.bedAssignment}`
                        : age < 18
                          ? 'Pediatric Gate'
                          : 'Awaiting Bed'
                    }
                    tone={pat.bedAssignment ? 'info' : 'warning'}
                  />
                </div>
              </button>
            );
          })}
        </div>
        )}
      </section>

      {selectedPatient && policy && (
        <>
          {/* Selected Patient Summary Banner */}
          <section className="clinic-surface rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-4 min-w-0">
              <div
                className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0 border"
                style={{
                  backgroundColor: '#E6FAFD',
                  borderColor: '#00B8D9',
                  color: '#007A99',
                }}
              >
                {ageYears < 18 ? <Baby className="w-6 h-6" /> : <UserCheck className="w-6 h-6" />}
              </div>
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                    {selectedPatient.fullName}
                  </h3>
                  <span
                    className="px-2.5 py-0.5 rounded-md text-xs font-mono font-semibold"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      color: '#1668DC',
                      border: '1px solid var(--border-default)',
                    }}
                  >
                    {selectedPatient.permanentMrn ?? selectedPatient.tempId}
                  </span>
                  {selectedPatient.allergies.length > 0 && (
                    <SemanticBadge
                      label={`Allergy: ${selectedPatient.allergies.join(', ')}`}
                      tone="danger"
                    />
                  )}
                </div>
                <div
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <span>
                    Age: <strong style={{ color: 'var(--text-primary)' }}>{ageYears} yrs</strong>
                  </span>
                  <span>
                    Biological Sex:{' '}
                    <strong style={{ color: 'var(--text-primary)' }}>
                      {selectedPatient.biologicalSex}
                    </strong>
                  </span>
                  <span>
                    Blood Group:{' '}
                    <strong style={{ color: 'var(--text-primary)' }}>
                      {selectedPatient.bloodGroup}
                    </strong>
                  </span>
                  <span>
                    Admitting MD:{' '}
                    <strong style={{ color: 'var(--text-primary)' }}>
                      {selectedPatient.admittingDoctor}
                    </strong>
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleOpenWristband}
                className="px-3.5 py-2 rounded-lg border text-xs font-semibold inline-flex items-center gap-2 clinic-focus"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-default)',
                  color: 'var(--text-primary)',
                }}
              >
                <Printer className="w-3.5 h-3.5" style={{ color: '#1668DC' }} />
                <span>Print MRN Wristband</span>
              </button>
            </div>
          </section>

          {feedback && (
            <div
              role="status"
              className="rounded-xl border p-4 flex items-center gap-3 text-xs sm:text-sm font-semibold"
              style={{
                backgroundColor: feedback.tone === 'success' ? '#ECFDF3' : '#FFF1F0',
                borderColor: feedback.tone === 'success' ? '#16A34A' : '#FF4D4F',
                color: feedback.tone === 'success' ? '#15803D' : '#CF1322',
              }}
            >
              {feedback.tone === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{feedback.message}</span>
            </div>
          )}

          {/* Main 2-Column Admission Grid */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Left: Demographic Ward Tabs & Real-Time Bed Grid */}
            <section className="xl:col-span-7 clinic-surface rounded-xl p-5 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                    Demographic Ward Router & Bed Matrix
                  </h3>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    {policy.ruleSummary}
                  </p>
                </div>
                <SemanticBadge label={`${availableCount} Beds Available`} tone="info" />
              </div>

              {/* 4 Demographic Ward Tabs with Enforcement Locks */}
              <div
                role="tablist"
                aria-label="Demographic Wards"
                className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-1.5 rounded-xl border"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-default)',
                }}
              >
                {DEMOGRAPHIC_WARDS.map((ward) => {
                  const isEligible = policy.eligibleWards.includes(ward);
                  const isSelected = activeWard === ward;
                  return (
                    <button
                      key={ward}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      disabled={!isEligible}
                      title={
                        isEligible
                          ? `Select ${ward}`
                          : `Blocked by demographic policy for ${ageYears}y ${selectedPatient.biologicalSex}`
                      }
                      onClick={() => {
                        if (!isEligible) return;
                        setActiveWard(ward);
                        setSelectedBedCode('');
                      }}
                      className={`px-3 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors clinic-focus ${
                        !isEligible ? 'cursor-not-allowed opacity-60' : ''
                      }`}
                      style={{
                        backgroundColor: isSelected
                          ? '#1668DC'
                          : isEligible
                            ? 'var(--bg-surface)'
                            : 'var(--bg-subtle)',
                        color: isSelected
                          ? '#FFFFFF'
                          : isEligible
                            ? 'var(--text-primary)'
                            : 'var(--text-secondary)',
                        border: isSelected
                          ? '1px solid #1668DC'
                          : '1px solid var(--border-default)',
                      }}
                    >
                      {!isEligible && <Lock className="w-3.5 h-3.5 shrink-0" />}
                      <span className="truncate">{ward}</span>
                    </button>
                  );
                })}
              </div>

              {/* Real-Time Visual Bed Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {bedsInActiveWard.map((bed) => {
                  const isAvailable = bed.status === 'AVAILABLE';
                  const isOccupied = bed.status === 'OCCUPIED';
                  const isCleaning = bed.status === 'CLEANING';
                  const isMaintenance = bed.status === 'MAINTENANCE';
                  const isSelected = selectedBedCode === bed.bedCode;

                  let cardBg = 'var(--bg-subtle)';
                  let cardBorder = 'var(--border-default)';
                  let titleColor = 'var(--text-primary)';
                  let subColor = 'var(--text-secondary)';
                  let statusBg = 'var(--bg-surface)';
                  let statusText = 'var(--text-secondary)';

                  if (isAvailable) {
                    cardBg = '#ECFDF3';
                    cardBorder = isSelected ? '#1668DC' : '#16A34A';
                    titleColor = '#0B1B36';
                    subColor = '#15803D';
                    statusBg = isSelected ? '#1668DC' : '#FFFFFF';
                    statusText = isSelected ? '#FFFFFF' : '#15803D';
                  } else if (isOccupied) {
                    cardBg = '#1668DC';
                    cardBorder = '#1668DC';
                    titleColor = '#FFFFFF';
                    subColor = '#E6FAFD';
                    statusBg = '#FFFFFF';
                    statusText = '#1668DC';
                  } else if (isCleaning) {
                    cardBg = '#FFFBEB';
                    cardBorder = '#F59E0B';
                    titleColor = '#0B1B36';
                    subColor = '#B45309';
                    statusBg = '#FFFFFF';
                    statusText = '#B45309';
                  }

                  const cardBody = (
                    <>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span
                          className="font-mono text-sm font-bold tabular-nums inline-flex items-center gap-1.5"
                          style={{ color: titleColor }}
                        >
                          {isMaintenance ? (
                            <Wrench className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <BedDouble className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{bed.bedCode}</span>
                        </span>
                        <span
                          className="px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide shrink-0"
                          style={{
                            backgroundColor: statusBg,
                            color: statusText,
                          }}
                        >
                          {isSelected ? 'SELECTED' : bed.status}
                        </span>
                      </div>

                      <div className="text-[11px] font-medium" style={{ color: subColor }}>
                        {bed.wingLocation}
                      </div>

                      <div
                        className="text-xs font-semibold mt-1.5 truncate"
                        style={{ color: titleColor }}
                      >
                        {isOccupied && bed.occupantName
                          ? `${bed.occupantName} (${bed.occupantAgeYears}y)`
                          : bed.note}
                      </div>

                      {isOccupied && bed.occupantMrn && (
                        <div className="text-[11px] font-mono mt-0.5" style={{ color: subColor }}>
                          {bed.occupantMrn}
                        </div>
                      )}
                    </>
                  );

                  if (isAvailable) {
                    return (
                      <button
                        key={bed.id}
                        type="button"
                        onClick={() =>
                          setSelectedBedCode((prev) => (prev === bed.bedCode ? '' : bed.bedCode))
                        }
                        className="text-left rounded-xl p-4 transition-all clinic-focus"
                        style={{
                          backgroundColor: cardBg,
                          border: isSelected ? '2px solid #1668DC' : `1px solid ${cardBorder}`,
                          boxShadow: isSelected ? '0 0 0 2px #1668DC' : 'none',
                        }}
                      >
                        {cardBody}
                      </button>
                    );
                  }

                  return (
                    <div
                      key={bed.id}
                      className="rounded-xl p-4"
                      style={{
                        backgroundColor: cardBg,
                        border: `1px solid ${cardBorder}`,
                      }}
                    >
                      {cardBody}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Right: Document & Pediatric Guardian Gate + Finalize Action */}
            <section className="xl:col-span-5 clinic-surface rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileCheck2 className="w-4 h-4" style={{ color: '#1668DC' }} />
                  <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                    Admission & Guardian Gate
                  </h3>
                </div>
                <SemanticBadge
                  label={selectedBedCode ? `Bed: ${selectedBedCode}` : 'Select Available Bed'}
                  tone={selectedBedCode ? 'info' : 'warning'}
                />
              </div>

              {/* Mandatory Admission Document Status Summary */}
              <div className="space-y-2">
                {(
                  [
                    selectedPatient.documents.admission_slip,
                    selectedPatient.documents.identity_doc,
                    selectedPatient.documents.informed_consent,
                    selectedPatient.documents.insurance_guarantee,
                  ] as const
                ).map((doc) => (
                  <div
                    key={doc.key}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-default)',
                    }}
                  >
                    <span className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                      ({doc.code}) {doc.label}
                    </span>
                    <SemanticBadge
                      label={doc.verified ? 'Verified' : 'Pending'}
                      tone={doc.verified ? 'success' : 'warning'}
                    />
                  </div>
                ))}
              </div>

              {/* Pediatric Guardian Consent Lock */}
              {policy.requiresGuardianConsent ? (
                <div
                  className="rounded-xl border p-4 space-y-3"
                  style={{
                    backgroundColor: guardianVerified ? '#ECFDF3' : '#FFF1F0',
                    borderColor: guardianVerified ? '#16A34A' : '#FF4D4F',
                    color: guardianVerified ? '#15803D' : '#CF1322',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-xs font-bold">
                      {guardianVerified ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      ) : (
                        <ShieldAlert className="w-4 h-4 shrink-0" />
                      )}
                      <span>Pediatric Guardian Consent Lock (Age {ageYears} &lt; 18)</span>
                    </span>
                    <SemanticBadge
                      label={guardianVerified ? 'Unlocked' : 'REQUIRED'}
                      tone={guardianVerified ? 'success' : 'danger'}
                    />
                  </div>

                  <p className="text-xs leading-relaxed">
                    {guardianVerified
                      ? 'Parent/Guardian ID and signed consent verified. Pediatric bed allocation is unlocked.'
                      : 'Minor patient cannot be admitted until Parent/Guardian ID and Signed Consent are verified.'}
                  </p>

                  <div className="space-y-2">
                    <label className="block text-[11px] font-bold">
                      Parent / Guardian Full Name
                      <input
                        type="text"
                        value={selectedPatient.guardianName}
                        onChange={(e) =>
                          setPatients((prev) =>
                            prev.map((p) =>
                              p.id === selectedPatient.id ? { ...p, guardianName: e.target.value } : p
                            )
                          )
                        }
                        onBlur={(e) => handleToggleGuardianField({ guardianName: e.target.value })}
                        placeholder="e.g., Kwame Boateng (Father)"
                        className="mt-1 w-full h-10 px-3 rounded-lg border text-xs font-medium clinic-focus"
                        style={{
                          backgroundColor: '#FFFFFF',
                          borderColor: guardianVerified ? '#16A34A' : '#FF4D4F',
                          color: '#0B1B36',
                        }}
                      />
                    </label>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={guardianSaving}
                        onClick={() =>
                          handleToggleGuardianField({
                            guardianIdUploaded: !selectedPatient.guardianIdUploaded,
                          })
                        }
                        className="min-h-[42px] px-3 py-2 rounded-lg border text-xs font-semibold flex items-center justify-between gap-2 clinic-focus"
                        style={{
                          backgroundColor: '#FFFFFF',
                          borderColor: selectedPatient.guardianIdUploaded ? '#16A34A' : '#FF4D4F',
                          color: selectedPatient.guardianIdUploaded ? '#15803D' : '#CF1322',
                        }}
                      >
                        <span>Guardian ID Verified</span>
                        <span>{selectedPatient.guardianIdUploaded ? 'Yes' : 'No'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={guardianSaving}
                        onClick={() =>
                          handleToggleGuardianField({
                            guardianSignatureCaptured: !selectedPatient.guardianSignatureCaptured,
                          })
                        }
                        className="min-h-[42px] px-3 py-2 rounded-lg border text-xs font-semibold flex items-center justify-between gap-2 clinic-focus"
                        style={{
                          backgroundColor: '#FFFFFF',
                          borderColor: selectedPatient.guardianSignatureCaptured
                            ? '#16A34A'
                            : '#FF4D4F',
                          color: selectedPatient.guardianSignatureCaptured ? '#15803D' : '#CF1322',
                        }}
                      >
                        <span>Signed Consent</span>
                        <span>{selectedPatient.guardianSignatureCaptured ? 'Yes' : 'No'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  className="rounded-xl border p-3.5 text-xs flex items-center gap-2.5"
                  style={{
                    backgroundColor: '#E6FAFD',
                    borderColor: '#00B8D9',
                    color: '#007A99',
                  }}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Adult patient (≥ 18 yrs): Guardian consent lock not required. Select an AVAILABLE{' '}
                    {policy.eligibleWards.join(' or ')} bed to finalize.
                  </span>
                </div>
              )}

              {/* Finalize Admission CTA */}
              <button
                type="button"
                disabled={!canFinalize}
                onClick={handleFinalizeAdmission}
                className={`w-full min-h-[48px] px-4 py-3 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors clinic-focus ${
                  !canFinalize ? 'cursor-not-allowed' : ''
                }`}
                style={{
                  backgroundColor: canFinalize ? '#1668DC' : 'var(--bg-subtle)',
                  color: canFinalize ? '#FFFFFF' : 'var(--text-secondary)',
                  border: canFinalize ? '1px solid #1668DC' : '1px solid var(--border-default)',
                }}
              >
                {canFinalize ? <CheckCircle2 className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                <span>
                  {submitting
                    ? 'Finalizing Admission...'
                    : !guardianVerified
                      ? 'Finalize Admission Locked (Guardian Verification Required)'
                      : !selectedBedCode
                        ? 'Select an Available Bed to Finalize Admission'
                        : `Finalize Admission · Assign ${selectedBedCode}`}
                </span>
              </button>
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

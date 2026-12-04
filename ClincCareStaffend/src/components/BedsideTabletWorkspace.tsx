import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  HeartPulse,
  Lock,
  Minus,
  Pill,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Tablet,
} from 'lucide-react';
import { BreakGlassOverrideModal } from './BreakGlassOverrideModal';
import { SemanticBadge } from './SemanticBadge';
import {
  invokeBreakGlassWardOverride,
  isWardLockedError,
  recordBedsideVitals,
  recordMarAdministration,
  subscribeInpatientCharts,
  type DemographicWard,
  type InpatientChartRecord,
  type MarDoseStatus,
  type SecurityAuditLogEntry,
} from '../services/dataService';

interface BedsideTabletWorkspaceProps {
  nurseName: string;
  nurseId: string;
  roleLabel: string;
  shiftLabel: string;
  assignedWard: DemographicWard | null;
  isFloatPool: boolean;
  onJumpToDischarge?: (patientId: string) => void;
}

export const BedsideTabletWorkspace: React.FC<BedsideTabletWorkspaceProps> = ({
  nurseName,
  nurseId,
  roleLabel,
  shiftLabel,
  assignedWard,
  isFloatPool,
  onJumpToDischarge,
}) => {
  const [charts, setCharts] = useState<InpatientChartRecord[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [wardLockError, setWardLockError] = useState<string | null>(null);
  const [marBusyId, setMarBusyId] = useState<string | null>(null);
  const [vitalsSaving, setVitalsSaving] = useState(false);

  // Break-Glass Ward-Lock state (per-session unlocked patient IDs -> audit entry)
  const [overrideAuditByPatient, setOverrideAuditByPatient] = useState<
    Record<string, SecurityAuditLogEntry>
  >({});
  const [overrideModalOpen, setOverrideModalOpen] = useState(false);
  const [overrideSubmitting, setOverrideSubmitting] = useState(false);
  const [overrideError, setOverrideError] = useState<string | null>(null);

  // Touch-friendly bedside vitals form state
  const [bloodPressure, setBloodPressure] = useState('120/78');
  const [temperatureC, setTemperatureC] = useState(36.8);
  const [pulseBpm, setPulseBpm] = useState(78);
  const [spo2Percent, setSpo2Percent] = useState(98);
  const [respRate, setRespRate] = useState(16);
  const [painScore, setPainScore] = useState(1);

  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; message: string } | null>(
    null
  );

  useEffect(() => {
    setLoading(true);
    setWardLockError(null);
    const unsub = subscribeInpatientCharts(
      (list) => {
        setCharts(list);
        setSelectedPatientId((prev) => {
          if (prev && list.some((c) => c.patientId === prev)) return prev;
          const preferred =
            (assignedWard && list.find((c) => c.ward === assignedWard)) ?? list[0];
          return preferred ? preferred.patientId : '';
        });
        setLoading(false);
      },
      (err) => {
        if (isWardLockedError(err)) {
          setWardLockError(err.message);
        } else {
          setFeedback({ tone: 'danger', message: err.message });
        }
        setLoading(false);
      },
      isFloatPool ? null : assignedWard
    );
    return unsub;
  }, [assignedWard, isFloatPool]);

  const selectedPatient = useMemo(
    () => charts.find((c) => c.patientId === selectedPatientId) ?? charts[0] ?? null,
    [charts, selectedPatientId]
  );

  // Sync bedside vitals defaults to selected patient's latest reading
  useEffect(() => {
    if (!selectedPatient) return;
    const latest = selectedPatient.bedsideVitals[0];
    if (latest) {
      setBloodPressure(latest.bloodPressure);
      setTemperatureC(latest.temperatureC);
      setPulseBpm(latest.pulseBpm);
      setSpo2Percent(latest.spo2Percent);
      setRespRate(latest.respRate);
      setPainScore(latest.painScore);
    }
  }, [selectedPatient?.patientId]);

  const assignedWardPatients = useMemo(
    () => (assignedWard ? charts.filter((c) => c.ward === assignedWard) : charts),
    [charts, assignedWard]
  );

  const crossWardPatients = useMemo(
    () => (assignedWard ? charts.filter((c) => c.ward !== assignedWard) : []),
    [charts, assignedWard]
  );

  const activeOverrideEntry = selectedPatient
    ? overrideAuditByPatient[selectedPatient.patientId] ?? null
    : null;

  const isChartAccessible = useMemo(() => {
    if (!selectedPatient) return false;
    if (isFloatPool) return true;
    if (!assignedWard || selectedPatient.ward === assignedWard) return true;
    return Boolean(activeOverrideEntry);
  }, [selectedPatient, isFloatPool, assignedWard, activeOverrideEntry]);

  const handleMarUpdate = async (marItemId: string, status: MarDoseStatus) => {
    if (!selectedPatient) return;
    setMarBusyId(marItemId);
    setFeedback(null);
    try {
      const updated = await recordMarAdministration({
        patientId: selectedPatient.patientId,
        marItemId,
        status,
        nurseName,
      });
      setCharts((prev) => prev.map((c) => (c.patientId === updated.patientId ? updated : c)));
      setFeedback({
        tone: 'success',
        message: `MAR updated to "${status}" for ${selectedPatient.fullName}.`,
      });
    } catch (err) {
      if (isWardLockedError(err)) {
        setWardLockError(
          err instanceof Error ? err.message : '403 Ward-Locked Access Restricted'
        );
      }
      setFeedback({
        tone: 'danger',
        message: err instanceof Error ? err.message : 'Unable to update MAR.',
      });
    } finally {
      setMarBusyId(null);
    }
  };

  const handleSaveBedsideVitals = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPatient) return;
    setVitalsSaving(true);
    setFeedback(null);
    try {
      const updated = await recordBedsideVitals({
        patientId: selectedPatient.patientId,
        bloodPressure,
        temperatureC,
        pulseBpm,
        spo2Percent,
        respRate,
        painScore,
        nurseName,
      });
      setCharts((prev) => prev.map((c) => (c.patientId === updated.patientId ? updated : c)));
      setFeedback({
        tone: 'success',
        message: `Bedside vitals recorded at ${updated.bedsideVitals[0]?.recordedAt} for ${selectedPatient.fullName}.`,
      });
    } catch (err) {
      if (isWardLockedError(err)) {
        setWardLockError(
          err instanceof Error ? err.message : '403 Ward-Locked Access Restricted'
        );
      }
      setFeedback({
        tone: 'danger',
        message: err instanceof Error ? err.message : 'Unable to record bedside vitals.',
      });
    } finally {
      setVitalsSaving(false);
    }
  };

  const handleConfirmBreakGlass = async (reason: string) => {
    if (!selectedPatient) return;
    setOverrideSubmitting(true);
    setOverrideError(null);
    try {
      const auditEntry = await invokeBreakGlassWardOverride({
        patient: selectedPatient,
        staffName: nurseName,
        staffId: nurseId,
        roleLabel,
        assignedWard: assignedWard ?? 'Unassigned',
        reason,
        terminalDeviceId: 'TAB-BEDSIDE-08',
      });
      setOverrideAuditByPatient((prev) => ({
        ...prev,
        [selectedPatient.patientId]: auditEntry,
      }));
      setOverrideModalOpen(false);
      setFeedback({
        tone: 'danger',
        message: `Break-Glass Emergency Override logged (${auditEntry.id}). Cross-ward chart temporarily unlocked for ${selectedPatient.fullName}.`,
      });
    } catch (err) {
      setOverrideError(
        err instanceof Error ? err.message : 'Unable to complete Break-Glass Emergency Override.'
      );
    } finally {
      setOverrideSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="clinic-surface rounded-xl p-6 text-sm" style={{ color: 'var(--text-secondary)' }}>
        Loading bedside tablet MAR and inpatient flowsheet...
      </div>
    );
  }

  if (wardLockError && !selectedPatient) {
    return (
      <section
        role="alert"
        className="clinic-surface rounded-xl border-2 p-6 sm:p-10 text-center space-y-4"
        style={{ borderColor: '#FF4D4F', backgroundColor: 'var(--bg-surface)' }}
      >
        <div
          className="w-14 h-14 mx-auto rounded-2xl flex items-center justify-center border"
          style={{ backgroundColor: '#FFF1F0', borderColor: '#FF4D4F', color: '#CF1322' }}
        >
          <ShieldAlert className="w-7 h-7" style={{ color: '#FF4D4F' }} />
        </div>
        <div
          className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono font-bold"
          style={{ backgroundColor: '#FFF1F0', color: '#CF1322', border: '1px solid #FF4D4F' }}
        >
          HTTP 403 · FIRESTORE WARD-LOCK ENFORCED
        </div>
        <h2 className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
          403 Ward-Locked Access Restricted
        </h2>
        <p className="text-sm max-w-xl mx-auto" style={{ color: 'var(--text-secondary)' }}>
          {wardLockError}
        </p>
      </section>
    );
  }

  if (!selectedPatient) {
    return (
      <div className="clinic-surface rounded-xl p-6 space-y-2">
        <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
          No Active Inpatient Charts in {isFloatPool ? 'Hospital Wards' : assignedWard ?? 'Assigned Ward'}
        </h2>
        <p className="text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
          {feedback?.message ??
            'No admitted patient charts are currently assigned to this ward. Finalize an admission in the Demographic Ward & Beds tab to populate bedside MAR charts.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Prominent Top Ward-Lock Banner (Aqua #E6FAFD / #007A99) */}
      <section
        aria-label="Active Ward Lock Banner"
        className="rounded-xl border-2 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3"
        style={{
          backgroundColor: '#E6FAFD',
          borderColor: '#00B8D9',
          color: '#007A99',
        }}
      >
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div
            className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: '#FFFFFF', border: '1px solid #00B8D9', color: '#007A99' }}
          >
            <Tablet className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <div className="text-sm sm:text-base font-bold leading-tight">
              {isFloatPool
                ? 'Active Shift: Float Pool (Multi-Ward Coverage)'
                : `Active Shift: ${assignedWard ?? 'Ward Station'}`}
            </div>
            <div className="text-xs font-medium mt-0.5">
              {nurseName} ({nurseId}) · {shiftLabel} · Optimized for 8–10&quot; Touch Tablets
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span
            className="status-badge"
            style={{
              backgroundColor: '#FFFFFF',
              color: '#007A99',
              border: '1px solid #00B8D9',
            }}
          >
            <span className="status-badge-dot" style={{ backgroundColor: '#00B8D9' }} />
            <span>
              {isFloatPool ? 'Float Pool Multi-Ward Access' : `Ward-Lock Enforced: ${assignedWard}`}
            </span>
          </span>
        </div>
      </section>

      {/* Patient Selector + Cross-Ward Test Selector */}
      <section className="clinic-surface rounded-xl p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 space-y-2">
            <div className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
              {isFloatPool
                ? 'All Inpatient Ward Charts (Float Pool)'
                : `Assigned Ward Patients (${assignedWard})`}
            </div>
            <div className="flex flex-wrap gap-2">
              {assignedWardPatients.map((pat) => {
                const active = pat.patientId === selectedPatient.patientId;
                return (
                  <button
                    key={pat.patientId}
                    type="button"
                    onClick={() => {
                      setSelectedPatientId(pat.patientId);
                      setFeedback(null);
                    }}
                    className="min-h-[48px] px-3.5 py-2 rounded-xl border text-left transition-colors clinic-focus"
                    style={{
                      backgroundColor: active ? '#1668DC' : 'var(--bg-subtle)',
                      borderColor: active ? '#1668DC' : 'var(--border-default)',
                      color: active ? '#FFFFFF' : 'var(--text-primary)',
                    }}
                  >
                    <div className="text-xs font-bold">
                      {pat.bedCode} · {pat.fullName}
                    </div>
                    <div
                      className="text-[11px] font-mono"
                      style={{ color: active ? '#E6FAFD' : 'var(--text-secondary)' }}
                    >
                      {pat.mrn} · {pat.ward}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Cross-Ward Test Selector */}
          {crossWardPatients.length > 0 && (
            <div className="lg:col-span-5 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold" style={{ color: '#CF1322' }}>
                <Lock className="w-3.5 h-3.5" />
                <span>Cross-Ward Chart Test Selector (Ward-Lock Check)</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {crossWardPatients.map((pat) => {
                  const active = pat.patientId === selectedPatient.patientId;
                  const unlocked = Boolean(overrideAuditByPatient[pat.patientId]);
                  return (
                    <button
                      key={pat.patientId}
                      type="button"
                      onClick={() => {
                        setSelectedPatientId(pat.patientId);
                        setFeedback(null);
                      }}
                      className="min-h-[48px] px-3.5 py-2 rounded-xl border text-left transition-colors clinic-focus"
                      style={{
                        backgroundColor: active ? '#FFF1F0' : 'var(--bg-subtle)',
                        borderColor: active ? '#FF4D4F' : 'var(--border-default)',
                        color: active ? '#CF1322' : 'var(--text-primary)',
                      }}
                    >
                      <div className="text-xs font-bold inline-flex items-center gap-1.5">
                        {unlocked ? (
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0" style={{ color: '#FF4D4F' }} />
                        ) : (
                          <Lock className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>
                          {pat.fullName} ({pat.ward})
                        </span>
                      </div>
                      <div
                        className="text-[11px] font-mono"
                        style={{ color: active ? '#CF1322' : 'var(--text-secondary)' }}
                      >
                        {pat.bedCode} · {unlocked ? 'Override Active' : 'Ward-Locked'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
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
            <ShieldAlert className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* 403 WARD-LOCKED ACCESS RESTRICTED GATE OR BEDSIDE CHART */}
      {wardLockError || !isChartAccessible ? (
        <section
          role="alert"
          className="clinic-surface rounded-xl border-2 p-6 sm:p-10 text-center space-y-5"
          style={{
            borderColor: '#FF4D4F',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          <div
            className="w-16 h-16 mx-auto rounded-2xl flex items-center justify-center border"
            style={{
              backgroundColor: '#FFF1F0',
              borderColor: '#FF4D4F',
              color: '#CF1322',
            }}
          >
            <ShieldAlert className="w-8 h-8" style={{ color: '#FF4D4F' }} />
          </div>

          <div className="space-y-2 max-w-xl mx-auto">
            <div
              className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-mono font-bold"
              style={{ backgroundColor: '#FFF1F0', color: '#CF1322', border: '1px solid #FF4D4F' }}
            >
              HTTP 403 · DEMOGRAPHIC WARD-LOCK ENFORCED
            </div>
            <h2 className="text-xl sm:text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
              403 Ward-Locked Access Restricted
            </h2>
            <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {wardLockError ? (
                wardLockError
              ) : (
                <>
                  <strong>{nurseName}</strong> is scoped to{' '}
                  <strong>{assignedWard}</strong> and is <strong>not enrolled in the Float Pool</strong>{' '}
                  for this shift. Access to <strong>{selectedPatient.fullName}</strong> (
                  {selectedPatient.ward} · Bed {selectedPatient.bedCode}) is blocked by RBAC policy.
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setOverrideError(null);
                setOverrideModalOpen(true);
              }}
              className="min-h-[52px] px-6 py-3 rounded-xl text-sm font-bold text-white inline-flex items-center gap-2.5 clinic-focus"
              style={{ backgroundColor: '#FF4D4F' }}
            >
              <ShieldAlert className="w-5 h-5" />
              <span>Invoke Break-Glass Emergency Override</span>
            </button>
          </div>
        </section>
      ) : (
        <div className="space-y-5">
          {/* Active Break-Glass Audit Banner if unlocked via Override */}
          {activeOverrideEntry && (
            <div
              className="rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              style={{
                backgroundColor: '#FFF1F0',
                borderColor: '#FF4D4F',
                color: '#CF1322',
              }}
            >
              <div className="flex items-start gap-2.5 text-xs">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" style={{ color: '#FF4D4F' }} />
                <div>
                  <div className="font-bold">
                    Break-Glass Emergency Override Active ({activeOverrideEntry.id})
                  </div>
                  <div className="mt-0.5">{activeOverrideEntry.overrideJustification}</div>
                </div>
              </div>
              <SemanticBadge label="Logged in Audit Ledger" tone="danger" />
            </div>
          )}

          {/* Patient Bedside Header Strip */}
          <section className="clinic-surface rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
                  {selectedPatient.fullName}
                </h2>
                <SemanticBadge
                  label={`${selectedPatient.ward} · ${selectedPatient.bedCode}`}
                  tone="info"
                />
                {selectedPatient.allergies.length > 0 ? (
                  <SemanticBadge
                    label={`Allergy: ${selectedPatient.allergies.join(', ')}`}
                    tone="danger"
                  />
                ) : (
                  <SemanticBadge label="NKDA" tone="success" />
                )}
              </div>
              <div
                className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs"
                style={{ color: 'var(--text-secondary)' }}
              >
                <span className="font-mono font-semibold">{selectedPatient.mrn}</span>
                <span>
                  {selectedPatient.ageYears}y {selectedPatient.biologicalSex} · Blood{' '}
                  {selectedPatient.bloodGroup}
                </span>
                <span>Dx: {selectedPatient.primaryDiagnosis}</span>
              </div>
            </div>

            {onJumpToDischarge && (
              <button
                type="button"
                onClick={() => onJumpToDischarge(selectedPatient.patientId)}
                className="min-h-[46px] px-4 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-2 shrink-0 clinic-focus"
                style={{
                  backgroundColor:
                    selectedPatient.billing.remainingBalanceUsd > 0 &&
                    !selectedPatient.billing.insuranceCleared
                      ? '#FFF1F0'
                      : '#ECFDF3',
                  borderColor:
                    selectedPatient.billing.remainingBalanceUsd > 0 &&
                    !selectedPatient.billing.insuranceCleared
                      ? '#FF4D4F'
                      : '#16A34A',
                  color:
                    selectedPatient.billing.remainingBalanceUsd > 0 &&
                    !selectedPatient.billing.insuranceCleared
                      ? '#CF1322'
                      : '#15803D',
                }}
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {selectedPatient.billing.remainingBalanceUsd > 0 &&
                  !selectedPatient.billing.insuranceCleared
                    ? `Billing Pending ($${selectedPatient.billing.remainingBalanceUsd.toFixed(2)}) · Open Discharge Gate`
                    : 'Billing Cleared · Open Discharge & A4 Print'}
                </span>
              </button>
            )}
          </section>

          {/* 8–10" Tablet 2-Column Touch Layout: MAR Checklist + Bedside Vitals */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left (7 cols): Touch-Friendly MAR Checklist */}
            <section className="lg:col-span-7 clinic-surface rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Pill className="w-5 h-5" style={{ color: '#1668DC' }} />
                  <div>
                    <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                      Medication Administration Record (MAR)
                    </h3>
                    <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                      Large touch controls for 8–10&quot; bedside tablet charting.
                    </p>
                  </div>
                </div>
                <SemanticBadge
                  label={`${selectedPatient.marItems.filter((m) => m.status === 'Due').length} Due`}
                  tone={
                    selectedPatient.marItems.some((m) => m.status === 'Due') ? 'warning' : 'success'
                  }
                />
              </div>

              <div className="space-y-3">
                {selectedPatient.marItems.map((med) => {
                  const busy = marBusyId === med.id;
                  const statusTone =
                    med.status === 'Given'
                      ? 'success'
                      : med.status === 'Held'
                        ? 'warning'
                        : med.status === 'Refused'
                          ? 'danger'
                          : 'info';

                  return (
                    <div
                      key={med.id}
                      className="rounded-xl border p-4 space-y-3"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: med.highAlert ? '#F59E0B' : 'var(--border-default)',
                      }}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="text-sm sm:text-base font-bold"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {med.drugName}
                            </span>
                            <span
                              className="px-2 py-0.5 rounded-md text-[11px] font-mono font-bold"
                              style={{
                                backgroundColor: 'var(--bg-surface)',
                                border: '1px solid var(--border-default)',
                                color: '#1668DC',
                              }}
                            >
                              {med.dosage} · {med.route}
                            </span>
                            {med.highAlert && (
                              <SemanticBadge label="High-Alert Med" tone="warning" />
                            )}
                          </div>
                          <div
                            className="flex flex-wrap items-center gap-3 text-xs mt-1"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            <span className="inline-flex items-center gap-1 font-mono">
                              <Clock className="w-3.5 h-3.5" />
                              Sched {med.scheduledTime} ({med.frequency})
                            </span>
                            <span>{med.notes}</span>
                          </div>
                        </div>

                        <SemanticBadge label={med.status} tone={statusTone} />
                      </div>

                      {med.administeredAt && (
                        <div className="text-[11px] font-medium" style={{ color: '#15803D' }}>
                          Recorded {med.status} at {med.administeredAt} by {med.administeredBy}
                        </div>
                      )}

                      {/* Large Tablet Tap Targets */}
                      <div className="grid grid-cols-3 gap-2.5 pt-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleMarUpdate(med.id, 'Given')}
                          className="min-h-[48px] px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold transition-colors clinic-focus"
                          style={{
                            backgroundColor: med.status === 'Given' ? '#16A34A' : '#ECFDF3',
                            borderColor: '#16A34A',
                            color: med.status === 'Given' ? '#FFFFFF' : '#15803D',
                          }}
                        >
                          Mark Given
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleMarUpdate(med.id, 'Held')}
                          className="min-h-[48px] px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold transition-colors clinic-focus"
                          style={{
                            backgroundColor: med.status === 'Held' ? '#F59E0B' : '#FFFBEB',
                            borderColor: '#F59E0B',
                            color: med.status === 'Held' ? '#FFFFFF' : '#B45309',
                          }}
                        >
                          Hold Dose
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleMarUpdate(med.id, 'Refused')}
                          className="min-h-[48px] px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold transition-colors clinic-focus"
                          style={{
                            backgroundColor: med.status === 'Refused' ? '#FF4D4F' : '#FFF1F0',
                            borderColor: '#FF4D4F',
                            color: med.status === 'Refused' ? '#FFFFFF' : '#CF1322',
                          }}
                        >
                          Refused
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Right (5 cols): Touch-Friendly Bedside Vitals Entry Form */}
            <section className="lg:col-span-5 clinic-surface rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <HeartPulse className="w-5 h-5" style={{ color: '#00B8D9' }} />
                <div>
                  <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                    Bedside Vitals Entry
                  </h3>
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Tap +/- steppers or fields to record round vitals.
                  </p>
                </div>
              </div>

              <form onSubmit={handleSaveBedsideVitals} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                    Blood Pressure (mmHg)
                    <input
                      type="text"
                      required
                      value={bloodPressure}
                      onChange={(e) => setBloodPressure(e.target.value)}
                      className="mt-1 w-full min-h-[48px] px-3 rounded-xl border text-sm font-mono font-bold clinic-focus"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-default)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </label>

                  <div className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                    <span>Temperature (°C)</span>
                    <div className="mt-1 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setTemperatureC((v) => Number((v - 0.1).toFixed(1)))}
                        className="w-12 h-12 rounded-xl border flex items-center justify-center shrink-0 clinic-focus"
                        style={{
                          backgroundColor: 'var(--bg-subtle)',
                          borderColor: 'var(--border-default)',
                        }}
                        aria-label="Decrease temperature"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        type="number"
                        step="0.1"
                        value={temperatureC}
                        onChange={(e) => setTemperatureC(Number(e.target.value))}
                        className="w-full min-h-[48px] px-2 text-center rounded-xl border text-sm font-mono font-bold clinic-focus"
                        style={{
                          backgroundColor: 'var(--bg-subtle)',
                          borderColor: 'var(--border-default)',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => setTemperatureC((v) => Number((v + 0.1).toFixed(1)))}
                        className="w-12 h-12 rounded-xl border flex items-center justify-center shrink-0 clinic-focus"
                        style={{
                          backgroundColor: 'var(--bg-subtle)',
                          borderColor: 'var(--border-default)',
                        }}
                        aria-label="Increase temperature"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                    <span>Pulse (bpm)</span>
                    <div className="mt-1 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPulseBpm((v) => Math.max(30, v - 2))}
                        className="w-12 h-12 rounded-xl border flex items-center justify-center shrink-0 clinic-focus"
                        style={{
                          backgroundColor: 'var(--bg-subtle)',
                          borderColor: 'var(--border-default)',
                        }}
                        aria-label="Decrease pulse"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        type="number"
                        value={pulseBpm}
                        onChange={(e) => setPulseBpm(Number(e.target.value))}
                        className="w-full min-h-[48px] px-2 text-center rounded-xl border text-sm font-mono font-bold clinic-focus"
                        style={{
                          backgroundColor: 'var(--bg-subtle)',
                          borderColor: 'var(--border-default)',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => setPulseBpm((v) => Math.min(220, v + 2))}
                        className="w-12 h-12 rounded-xl border flex items-center justify-center shrink-0 clinic-focus"
                        style={{
                          backgroundColor: 'var(--bg-subtle)',
                          borderColor: 'var(--border-default)',
                        }}
                        aria-label="Increase pulse"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                    <span>SpO2 (%)</span>
                    <div className="mt-1 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSpo2Percent((v) => Math.max(60, v - 1))}
                        className="w-12 h-12 rounded-xl border flex items-center justify-center shrink-0 clinic-focus"
                        style={{
                          backgroundColor: 'var(--bg-subtle)',
                          borderColor: 'var(--border-default)',
                        }}
                        aria-label="Decrease SpO2"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        type="number"
                        value={spo2Percent}
                        onChange={(e) => setSpo2Percent(Number(e.target.value))}
                        className="w-full min-h-[48px] px-2 text-center rounded-xl border text-sm font-mono font-bold clinic-focus"
                        style={{
                          backgroundColor: 'var(--bg-subtle)',
                          borderColor: 'var(--border-default)',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => setSpo2Percent((v) => Math.min(100, v + 1))}
                        className="w-12 h-12 rounded-xl border flex items-center justify-center shrink-0 clinic-focus"
                        style={{
                          backgroundColor: 'var(--bg-subtle)',
                          borderColor: 'var(--border-default)',
                        }}
                        aria-label="Increase SpO2"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Resp Rate + Touch Pain Scale */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                    Resp Rate (/min)
                    <input
                      type="number"
                      value={respRate}
                      onChange={(e) => setRespRate(Number(e.target.value))}
                      className="mt-1 w-full min-h-[48px] px-3 rounded-xl border text-sm font-mono font-bold clinic-focus"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-default)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </label>

                  <div className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                    <span>Pain Score (0–10)</span>
                    <div className="mt-1 grid grid-cols-6 gap-1">
                      {[0, 2, 4, 6, 8, 10].map((val) => {
                        const active = painScore === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setPainScore(val)}
                            className="min-h-[48px] rounded-xl border text-xs font-mono font-bold clinic-focus"
                            style={{
                              backgroundColor: active ? '#1668DC' : 'var(--bg-subtle)',
                              borderColor: active ? '#1668DC' : 'var(--border-default)',
                              color: active ? '#FFFFFF' : 'var(--text-primary)',
                            }}
                          >
                            {val}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={vitalsSaving}
                  className="w-full min-h-[52px] px-4 py-3 rounded-xl text-sm font-bold text-white inline-flex items-center justify-center gap-2 clinic-focus"
                  style={{ backgroundColor: '#1668DC' }}
                >
                  <Activity className="w-4 h-4" />
                  <span>{vitalsSaving ? 'Saving Vitals...' : 'Record Bedside Vitals'}</span>
                </button>
              </form>

              {/* Recent Bedside Vitals Log */}
              <div className="pt-2 space-y-2">
                <div className="text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
                  Recent Bedside Flowsheet Entries
                </div>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {selectedPatient.bedsideVitals.map((v) => (
                    <div
                      key={v.id}
                      className="rounded-lg border p-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-default)',
                      }}
                    >
                      <span className="font-mono font-semibold" style={{ color: 'var(--text-primary)' }}>
                        BP {v.bloodPressure} · {v.temperatureC}°C · HR {v.pulseBpm} · SpO2{' '}
                        {v.spo2Percent}% · Pain {v.painScore}/10
                      </span>
                      <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        {v.recordedAt} · {v.recordedBy}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      <BreakGlassOverrideModal
        open={overrideModalOpen}
        patient={selectedPatient}
        nurseName={nurseName}
        nurseId={nurseId}
        assignedWard={assignedWard ?? 'Ward Station'}
        submitting={overrideSubmitting}
        error={overrideError}
        onClose={() => setOverrideModalOpen(false)}
        onConfirm={handleConfirmBreakGlass}
      />
    </div>
  );
};

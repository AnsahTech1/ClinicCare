import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Baby,
  CheckCircle2,
  Minus,
  PackageCheck,
  Pill,
  Plus,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import { SemanticBadge } from '../components/SemanticBadge';
import { useSession } from '../context/SessionContext';
import {
  dispensePharmacyUnits,
  evaluatePharmacySafety,
  subscribePharmacyWorkspaceData,
  type PharmacyInventoryBatch,
  type PharmacyPrescriptionOrder,
} from '../services/dataService';

export const PharmacyDispensingWorkspaceView: React.FC = () => {
  const { activeRole, activeSession } = useSession();
  const [prescriptions, setPrescriptions] = useState<PharmacyPrescriptionOrder[]>([]);
  const [batches, setBatches] = useState<PharmacyInventoryBatch[]>([]);
  const [selectedRxId, setSelectedRxId] = useState<string>('');
  const [unitsToDispense, setUnitsToDispense] = useState<number>(1);
  const [pediatricDoseConfirmed, setPediatricDoseConfirmed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [dispensing, setDispensing] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; message: string } | null>(
    null
  );

  useEffect(() => {
    setLoading(true);
    const unsub = subscribePharmacyWorkspaceData(
      (data) => {
        setPrescriptions(data.prescriptions);
        setBatches(data.batches);
        setSelectedRxId((prev) =>
          prev && data.prescriptions.some((r) => r.id === prev)
            ? prev
            : data.prescriptions[0]?.id ?? ''
        );
        setLoading(false);
      },
      (err) => {
        setFeedback({ tone: 'danger', message: err.message });
        setLoading(false);
      }
    );
    return unsub;
  }, []);

  const selectedRx = useMemo(
    () => prescriptions.find((r) => r.id === selectedRxId) ?? prescriptions[0] ?? null,
    [prescriptions, selectedRxId]
  );

  const selectedBatch = useMemo(
    () => (selectedRx ? batches.find((b) => b.id === selectedRx.batchId) : undefined),
    [batches, selectedRx]
  );

  const safety = useMemo(
    () => (selectedRx ? evaluatePharmacySafety(selectedRx, selectedBatch) : null),
    [selectedRx, selectedBatch]
  );

  useEffect(() => {
    if (!selectedRx) return;
    const remaining = Math.max(1, selectedRx.prescribedUnits - selectedRx.dispensedUnits);
    setUnitsToDispense(remaining);
    setPediatricDoseConfirmed(false);
  }, [selectedRx?.id]);

  const handleDispense = async () => {
    if (!selectedRx) return;
    setDispensing(true);
    setFeedback(null);
    try {
      const res = await dispensePharmacyUnits({
        rxId: selectedRx.id,
        unitsToDispense,
        pharmacistName: activeSession.displayName,
        pediatricDoseAdjustedConfirmed: pediatricDoseConfirmed,
      });
      setPrescriptions(res.prescriptions);
      setBatches(res.batches);
      setFeedback({
        tone: 'success',
        message: `Dispensed ${unitsToDispense} ${selectedRx.unitLabel} of ${selectedRx.drugName} for ${selectedRx.patientName}. Stock deducted in real time.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err instanceof Error ? err.message : 'Unable to dispense medication.',
      });
    } finally {
      setDispensing(false);
    }
  };

  if (loading) {
    return (
      <div className="clinic-surface rounded-xl p-6 text-sm" style={{ color: 'var(--text-secondary)' }}>
        Loading pharmacy e-prescription queue and FEFO batch ledger...
      </div>
    );
  }

  if (!selectedRx || !safety) {
    return (
      <div className="clinic-surface rounded-xl p-6 space-y-2">
        <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
          Pharmacy E-Prescription Queue Empty
        </h2>
        <p className="text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
          {feedback?.message ??
            'New e-prescriptions ordered by General Doctors or Specialists will appear here in real time.'}
        </p>
      </div>
    );
  }

  const canDispense =
    !dispensing &&
    !safety.dispenseBlocked &&
    (!safety.hasPediatricDosingWarning || pediatricDoseConfirmed) &&
    unitsToDispense > 0 &&
    Boolean(selectedBatch && unitsToDispense <= selectedBatch.availableUnits);

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="clinic-surface rounded-xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold" style={{ color: '#1668DC' }}>
            <Pill className="w-4 h-4" />
            <span>{activeRole.department}</span>
            <span aria-hidden="true">·</span>
            <span>{activeSession.displayName} ({activeSession.sub})</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
            Clinical Pharmacy Dispensing & Safety Console
          </h1>
          <p className="text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
            Enforces drug-allergy checks, pediatric weight-based dosing guardrails, expired-batch blocks, and individual unit dispensing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <SemanticBadge label="FEFO Active" tone="success" />
          <SemanticBadge
            label={`${batches.filter((b) => b.isExpired).length} Expired Blocked`}
            tone="danger"
          />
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

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left (5 cols): E-Prescription Queue */}
        <section className="xl:col-span-5 clinic-surface rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              E-Prescription Queue
            </h2>
            <SemanticBadge label={`${prescriptions.length} Orders`} tone="info" />
          </div>

          <div className="space-y-3">
            {prescriptions.map((rx) => {
              const batch = batches.find((b) => b.id === rx.batchId);
              const evalSafety = evaluatePharmacySafety(rx, batch);
              const active = rx.id === selectedRx.id;
              const hasAlert =
                evalSafety.hasAllergyConflict ||
                evalSafety.isExpiredBatch ||
                evalSafety.hasPediatricDosingWarning;

              return (
                <button
                  key={rx.id}
                  type="button"
                  onClick={() => {
                    setSelectedRxId(rx.id);
                    setFeedback(null);
                  }}
                  className="w-full text-left rounded-xl border p-3.5 space-y-2 transition-all clinic-focus"
                  style={{
                    backgroundColor: active ? 'var(--bg-subtle)' : 'var(--bg-surface)',
                    borderColor: active
                      ? hasAlert
                        ? '#FF4D4F'
                        : '#1668DC'
                      : 'var(--border-default)',
                    boxShadow: active ? `0 0 0 1px ${hasAlert ? '#FF4D4F' : '#1668DC'}` : 'none',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                      {rx.patientName} ({rx.ageYears}y · {rx.weightKg} kg)
                    </span>
                    <SemanticBadge
                      label={rx.status === 'Dispensed' ? 'Dispensed' : hasAlert ? 'Safety Guardrail' : rx.status}
                      tone={rx.status === 'Dispensed' ? 'success' : hasAlert ? 'danger' : 'warning'}
                    />
                  </div>

                  <div className="text-xs font-semibold" style={{ color: '#1668DC' }}>
                    {rx.drugName} · {rx.prescribedUnits} {rx.unitLabel}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span style={{ color: rx.allergies.length > 0 ? '#CF1322' : '#15803D' }}>
                      Allergy: {rx.allergies.length > 0 ? rx.allergies.join(', ') : 'NKDA'}
                    </span>
                    <SemanticBadge label={evalSafety.stockBadgeLabel} tone={evalSafety.stockTone} />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right (7 cols): Patient Safety Header + Guardrails + Unit-Level Dispense */}
        <section className="xl:col-span-7 space-y-5">
          {/* Patient Allergies + Age/Weight Top Banner */}
          <div className="clinic-surface rounded-xl p-5 space-y-4">
            <div
              className="rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              style={{
                backgroundColor: selectedRx.allergies.length > 0 ? '#FFF1F0' : '#ECFDF3',
                borderColor: selectedRx.allergies.length > 0 ? '#FF4D4F' : '#16A34A',
                color: selectedRx.allergies.length > 0 ? '#CF1322' : '#15803D',
              }}
            >
              <div className="flex items-start sm:items-center gap-3">
                {selectedRx.ageYears < 18 ? (
                  <Baby className="w-5 h-5 shrink-0" />
                ) : (
                  <UserCheck className="w-5 h-5 shrink-0" />
                )}
                <div>
                  <div className="text-sm font-bold">
                    {selectedRx.patientName} · Age {selectedRx.ageYears} yrs · Weight{' '}
                    {selectedRx.weightKg} kg ({selectedRx.biologicalSex})
                  </div>
                  <div className="text-xs font-bold mt-0.5">
                    {selectedRx.allergies.length > 0
                      ? `DOCUMENTED ALLERGIES: ${selectedRx.allergies.join(', ').toUpperCase()}`
                      : 'NO KNOWN DRUG ALLERGIES (NKDA)'}
                  </div>
                </div>
              </div>
              <span className="text-xs font-mono font-bold shrink-0">{selectedRx.mrn}</span>
            </div>

            {/* Active Safety Guardrail Banners */}
            {safety.hasAllergyConflict && (
              <div
                role="alert"
                className="rounded-xl border-2 p-4 flex items-start gap-3 text-xs sm:text-sm font-bold"
                style={{
                  backgroundColor: '#FFF1F0',
                  borderColor: '#FF4D4F',
                  color: '#CF1322',
                }}
              >
                <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" style={{ color: '#FF4D4F' }} />
                <span>{safety.allergyConflictReason}</span>
              </div>
            )}

            {safety.isExpiredBatch && (
              <div
                role="alert"
                className="rounded-xl border-2 p-4 flex items-start gap-3 text-xs sm:text-sm font-bold"
                style={{
                  backgroundColor: '#FFF1F0',
                  borderColor: '#FF4D4F',
                  color: '#CF1322',
                }}
              >
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" style={{ color: '#FF4D4F' }} />
                <span>{safety.expiredBatchReason}</span>
              </div>
            )}

            {safety.pediatricDosingMessage && (
              <div
                className="rounded-xl border p-4 space-y-2.5 text-xs"
                style={{
                  backgroundColor: safety.hasPediatricDosingWarning ? '#FFF1F0' : '#E6FAFD',
                  borderColor: safety.hasPediatricDosingWarning ? '#FF4D4F' : '#00B8D9',
                  color: safety.hasPediatricDosingWarning ? '#CF1322' : '#007A99',
                }}
              >
                <div className="flex items-start gap-2.5 font-bold">
                  <Baby className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{safety.pediatricDosingMessage}</span>
                </div>
                {safety.hasPediatricDosingWarning && (
                  <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pediatricDoseConfirmed}
                      onChange={(e) => setPediatricDoseConfirmed(e.target.checked)}
                    />
                    <span>
                      Pharmacist weight-based dose adjustment verified with prescriber (cap at ≤510 mg/dose)
                    </span>
                  </label>
                )}
              </div>
            )}

            {/* Prescription Details & Batch Stock */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div className="clinic-subtle rounded-xl p-4 space-y-1.5">
                <div className="text-[11px] font-bold" style={{ color: 'var(--text-secondary)' }}>
                  Prescribed Order ({selectedRx.id})
                </div>
                <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                  {selectedRx.drugName}
                </div>
                <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {selectedRx.prescribedDosageText}
                </div>
                <div className="text-[11px] pt-1" style={{ color: '#1668DC' }}>
                  Ordered by {selectedRx.prescribingDoctor} at {selectedRx.orderedAt}
                </div>
              </div>

              {selectedBatch && (
                <div className="clinic-subtle rounded-xl p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold" style={{ color: 'var(--text-secondary)' }}>
                      Batch #{selectedBatch.batchNumber}
                    </span>
                    <SemanticBadge label={safety.stockBadgeLabel} tone={safety.stockTone} />
                  </div>
                  <div className="text-sm font-bold font-mono" style={{ color: 'var(--text-primary)' }}>
                    {selectedBatch.availableUnits} {selectedBatch.unitLabel} on shelf
                  </div>
                  <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Expiry: <strong className="font-mono">{selectedBatch.expiryDate}</strong> · $
                    {selectedBatch.unitPriceUsd.toFixed(2)}/{selectedBatch.unitLabel.slice(0, -1)}
                  </div>
                </div>
              )}
            </div>

            {/* Unit-Level Dispensing Controls */}
            <div
              className="rounded-xl border p-4 space-y-3"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-default)',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                    Unit-Level Dispensing Control ({selectedRx.unitLabel})
                  </div>
                  <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Dispense exact individual {selectedRx.unitLabel} — stock deducts immediately upon confirmation.
                  </div>
                </div>
                <div className="text-xs font-mono font-bold" style={{ color: '#1668DC' }}>
                  Dispensed so far: {selectedRx.dispensedUnits} / {selectedRx.prescribedUnits}{' '}
                  {selectedRx.unitLabel}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safety.dispenseBlocked}
                    onClick={() => setUnitsToDispense((v) => Math.max(1, v - 1))}
                    className="w-10 h-10 rounded-lg border flex items-center justify-center clinic-focus"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-default)',
                    }}
                    aria-label="Decrease dispense units"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={selectedBatch?.availableUnits ?? 999}
                    disabled={safety.dispenseBlocked}
                    value={unitsToDispense}
                    onChange={(e) => setUnitsToDispense(Math.max(1, Number(e.target.value)))}
                    aria-label="Units to dispense"
                    className="w-24 h-10 px-3 text-center rounded-lg border text-sm font-mono font-bold clinic-focus"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-default)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="button"
                    disabled={safety.dispenseBlocked}
                    onClick={() =>
                      setUnitsToDispense((v) =>
                        Math.min(selectedBatch?.availableUnits ?? 999, v + 1)
                      )
                    }
                    className="w-10 h-10 rounded-lg border flex items-center justify-center clinic-focus"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-default)',
                    }}
                    aria-label="Increase dispense units"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                  <span className="text-xs font-semibold ml-1" style={{ color: 'var(--text-secondary)' }}>
                    {selectedRx.unitLabel}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={!canDispense}
                  onClick={handleDispense}
                  className={`flex-1 min-h-[44px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 clinic-focus ${
                    !canDispense ? 'cursor-not-allowed opacity-65' : ''
                  }`}
                  style={{
                    backgroundColor: canDispense ? '#1668DC' : 'var(--bg-surface)',
                    color: canDispense ? '#FFFFFF' : 'var(--text-secondary)',
                    border: canDispense ? '1px solid #1668DC' : '1px solid var(--border-default)',
                  }}
                >
                  <PackageCheck className="w-4 h-4" />
                  <span>
                    {dispensing
                      ? 'Deducting Stock...'
                      : safety.dispenseBlocked
                        ? 'Dispensing Blocked by Safety Guardrail'
                        : `Confirm & Dispense ${unitsToDispense} ${selectedRx.unitLabel}`}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Live Batch & Expiry Ledger */}
          <div className="clinic-surface rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
              FEFO Pharmacy Stock & Expiry Ledger
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {batches.map((b) => (
                <div
                  key={b.id}
                  className="rounded-xl border p-3 flex items-center justify-between gap-2"
                  style={{
                    backgroundColor: b.isExpired ? '#FFF1F0' : 'var(--bg-subtle)',
                    borderColor: b.isExpired ? '#FF4D4F' : 'var(--border-default)',
                  }}
                >
                  <div className="min-w-0">
                    <div
                      className="text-xs font-bold truncate"
                      style={{ color: b.isExpired ? '#CF1322' : 'var(--text-primary)' }}
                    >
                      {b.drugName}
                    </div>
                    <div
                      className="text-[11px] font-mono"
                      style={{ color: b.isExpired ? '#CF1322' : 'var(--text-secondary)' }}
                    >
                      #{b.batchNumber} · Exp {b.expiryDate}
                    </div>
                  </div>
                  <SemanticBadge
                    label={
                      b.isExpired
                        ? 'Expired'
                        : b.availableUnits <= b.reorderThresholdUnits
                          ? `Low (${b.availableUnits})`
                          : `${b.availableUnits} ${b.unitLabel}`
                    }
                    tone={
                      b.isExpired
                        ? 'danger'
                        : b.availableUnits <= b.reorderThresholdUnits
                          ? 'warning'
                          : 'success'
                    }
                  />
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};

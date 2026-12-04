import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  Printer,
  Receipt,
} from 'lucide-react';
import { DischargeSummaryPrintModal } from './DischargeSummaryPrintModal';
import { SemanticBadge } from './SemanticBadge';
import {
  completeBillingGatedDischarge,
  subscribeInpatientCharts,
  type InpatientChartRecord,
} from '../services/dataService';

interface BillingGatedDischargePanelProps {
  nurseName: string;
  assignedWard: string | null;
  isFloatPool: boolean;
  initialPatientId?: string;
  onDischargeCompleted?: () => void;
}

export const BillingGatedDischargePanel: React.FC<BillingGatedDischargePanelProps> = ({
  nurseName,
  assignedWard,
  isFloatPool,
  initialPatientId,
  onDischargeCompleted,
}) => {
  const [charts, setCharts] = useState<InpatientChartRecord[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string>('');
  const [instructions, setInstructions] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; message: string } | null>(
    null
  );
  const [printOpen, setPrintOpen] = useState(false);

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeInpatientCharts(
      (list) => {
        setCharts(list);
        setSelectedPatientId((prev) => {
          if (initialPatientId && list.some((c) => c.patientId === initialPatientId)) {
            return initialPatientId;
          }
          if (prev && list.some((c) => c.patientId === prev)) return prev;
          return list[0]?.patientId ?? '';
        });
        setLoading(false);
      },
      (err) => {
        setFeedback({ tone: 'danger', message: err.message });
        setLoading(false);
      },
      isFloatPool ? null : assignedWard
    );
    return unsub;
  }, [initialPatientId, isFloatPool, assignedWard]);

  const wardFilteredCharts = useMemo(() => {
    if (isFloatPool || !assignedWard) return charts;
    return charts.filter((c) => c.ward === assignedWard);
  }, [charts, isFloatPool, assignedWard]);

  const selectedChart = useMemo(
    () =>
      wardFilteredCharts.find((c) => c.patientId === selectedPatientId) ??
      wardFilteredCharts[0] ??
      charts[0] ??
      null,
    [wardFilteredCharts, charts, selectedPatientId]
  );

  useEffect(() => {
    if (selectedChart) {
      setInstructions(selectedChart.dischargeSummary.instructions);
    }
  }, [selectedChart?.patientId]);

  const isBillingCleared = useMemo(() => {
    if (!selectedChart) return false;
    return selectedChart.billing.remainingBalanceUsd <= 0 || selectedChart.billing.insuranceCleared;
  }, [selectedChart]);

  const handleCompleteDischarge = async () => {
    if (!selectedChart || !isBillingCleared) return;
    setProcessing(true);
    setFeedback(null);
    try {
      const res = await completeBillingGatedDischarge({
        patientId: selectedChart.patientId,
        nurseName,
        instructions,
      });
      setCharts((prev) => prev.map((c) => (c.patientId === res.chart.patientId ? res.chart : c)));
      setPrintOpen(true);
      setFeedback({
        tone: 'success',
        message: `${res.chart.fullName} discharged from Bed ${res.chart.bedCode} (now marked CLEANING). A4 Discharge Summary ready.`,
      });
      onDischargeCompleted?.();
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err instanceof Error ? err.message : 'Unable to complete discharge.',
      });
    } finally {
      setProcessing(false);
    }
  };

  if (loading) {
    return (
      <div className="clinic-surface rounded-xl p-6 text-sm" style={{ color: 'var(--text-secondary)' }}>
        Loading inpatient billing clearance and discharge queue...
      </div>
    );
  }

  if (!selectedChart) {
    return (
      <div className="clinic-surface rounded-xl p-6 space-y-2">
        <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
          No Inpatient Discharge Records in {isFloatPool ? 'Hospital Wards' : assignedWard ?? 'Assigned Ward'}
        </h2>
        <p className="text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
          {feedback?.message ??
            'Admitted patients for this ward will appear here automatically for billing-gated discharge.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Patient Discharge Selector */}
      <section className="clinic-surface rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
              Billing-Gated Inpatient Discharge & A4 Summary
            </h2>
            <p className="text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
              Discharge is locked whenever an unpaid balance remains without Insurance Clearance.
            </p>
          </div>
          <SemanticBadge
            label={isFloatPool ? 'Float Pool Scope' : `Scoped: ${assignedWard ?? 'Ward'}`}
            tone="info"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {wardFilteredCharts.map((chart) => {
            const cleared =
              chart.billing.remainingBalanceUsd <= 0 || chart.billing.insuranceCleared;
            const active = chart.patientId === selectedChart.patientId;
            return (
              <button
                key={chart.patientId}
                type="button"
                onClick={() => {
                  setSelectedPatientId(chart.patientId);
                  setFeedback(null);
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
                    {chart.fullName}
                  </span>
                  <span className="text-xs font-mono font-bold" style={{ color: '#1668DC' }}>
                    {chart.bedCode}
                  </span>
                </div>
                <div className="text-[11px] font-mono mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  {chart.mrn} · {chart.ward}
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <SemanticBadge
                    label={
                      chart.dischargeStatus === 'Discharged'
                        ? 'Discharged'
                        : cleared
                          ? 'Billing Cleared'
                          : `Unpaid $${chart.billing.remainingBalanceUsd.toFixed(2)}`
                    }
                    tone={
                      chart.dischargeStatus === 'Discharged'
                        ? 'info'
                        : cleared
                          ? 'success'
                          : 'danger'
                    }
                  />
                </div>
              </button>
            );
          })}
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

      {/* Main Billing Gate & Discharge Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Billing Clearance Status */}
        <section className="lg:col-span-6 clinic-surface rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Receipt className="w-4 h-4" style={{ color: '#1668DC' }} />
              <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                Billing & Insurance Clearance Gate
              </h3>
            </div>
            <span className="text-xs font-mono font-semibold" style={{ color: 'var(--text-secondary)' }}>
              {selectedChart.billing.invoiceNumber}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="clinic-subtle rounded-lg p-3">
              <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Total Charges
              </div>
              <div className="text-base font-bold font-mono mt-0.5" style={{ color: 'var(--text-primary)' }}>
                ${selectedChart.billing.totalChargesUsd.toFixed(2)}
              </div>
            </div>
            <div className="clinic-subtle rounded-lg p-3">
              <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Paid / Covered
              </div>
              <div className="text-base font-bold font-mono mt-0.5" style={{ color: '#15803D' }}>
                ${selectedChart.billing.paidUsd.toFixed(2)}
              </div>
            </div>
            <div className="clinic-subtle rounded-lg p-3">
              <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Remaining Due
              </div>
              <div
                className="text-base font-bold font-mono mt-0.5"
                style={{
                  color: selectedChart.billing.remainingBalanceUsd > 0 ? '#CF1322' : '#15803D',
                }}
              >
                ${selectedChart.billing.remainingBalanceUsd.toFixed(2)}
              </div>
            </div>
          </div>

          {/* Unpaid / Blocked Coral Warning Banner OR Cleared Emerald Banner */}
          {!isBillingCleared ? (
            <div
              role="alert"
              className="rounded-xl border p-4 space-y-3"
              style={{
                backgroundColor: '#FFF1F0',
                borderColor: '#FF4D4F',
                color: '#CF1322',
              }}
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" style={{ color: '#FF4D4F' }} />
                <div className="space-y-1">
                  <div className="text-sm font-bold">
                    Discharge Blocked — Unpaid Balance (${selectedChart.billing.remainingBalanceUsd.toFixed(2)}) Without Insurance Clearance
                  </div>
                  <p className="text-xs leading-relaxed">
                    Patient must settle the remaining balance at the Billing Cashier Desk or receive verified HMO/Insurance Clearance before discharge and A4 summary printing can proceed. Real-time clearance updates automatically once Cashier records payment.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div
              className="rounded-xl border p-4 flex items-start gap-2.5"
              style={{
                backgroundColor: '#ECFDF3',
                borderColor: '#16A34A',
                color: '#15803D',
              }}
            >
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="space-y-0.5 text-xs">
                <div className="text-sm font-bold">Billing Clearance Confirmed</div>
                <div>
                  {selectedChart.billing.insurerName
                    ? `Covered by ${selectedChart.billing.insurerName} · Cleared ${selectedChart.billing.clearedAt ?? 'Today'}`
                    : `Full balance settled · Cleared ${selectedChart.billing.clearedAt ?? 'Today'}`}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Right: Discharge Instructions & A4 Summary Print Trigger */}
        <section className="lg:col-span-6 clinic-surface rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                Discharge Care Summary & Sign-Off
              </h3>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                {selectedChart.fullName} · {selectedChart.ward} ({selectedChart.bedCode})
              </p>
            </div>
            <SemanticBadge
              label={selectedChart.dischargeStatus}
              tone={selectedChart.dischargeStatus === 'Discharged' ? 'info' : 'success'}
            />
          </div>

          <div className="space-y-3 text-xs">
            <div className="clinic-subtle rounded-lg p-3 space-y-1">
              <div className="font-bold" style={{ color: 'var(--text-secondary)' }}>
                Primary Diagnosis
              </div>
              <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                {selectedChart.primaryDiagnosis}
              </div>
            </div>

            <label className="block">
              <span className="font-bold" style={{ color: 'var(--text-primary)' }}>
                Discharge Nursing Instructions
              </span>
              <textarea
                rows={3}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                className="mt-1.5 w-full p-3 rounded-xl border text-xs sm:text-sm clinic-focus"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-default)',
                  color: 'var(--text-primary)',
                }}
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={!isBillingCleared || processing}
              onClick={handleCompleteDischarge}
              className={`flex-1 min-h-[50px] px-4 py-3 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors clinic-focus ${
                !isBillingCleared || processing ? 'cursor-not-allowed' : ''
              }`}
              style={{
                backgroundColor: isBillingCleared ? '#1668DC' : 'var(--bg-subtle)',
                color: isBillingCleared ? '#FFFFFF' : 'var(--text-secondary)',
                border: isBillingCleared ? '1px solid #1668DC' : '1px solid var(--border-default)',
              }}
            >
              {isBillingCleared ? (
                <Printer className="w-4 h-4 shrink-0" />
              ) : (
                <Lock className="w-4 h-4 shrink-0" />
              )}
              <span>
                {processing
                  ? 'Completing Discharge...'
                  : 'Complete Discharge & Print A4 Summary'}
              </span>
            </button>
          </div>
        </section>
      </div>

      <DischargeSummaryPrintModal
        open={printOpen}
        chart={selectedChart}
        nurseName={nurseName}
        onClose={() => setPrintOpen(false)}
      />
    </div>
  );
};

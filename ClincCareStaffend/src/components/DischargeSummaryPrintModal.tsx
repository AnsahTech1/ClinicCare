import React, { useEffect } from 'react';
import { CheckCircle2, Printer, X } from 'lucide-react';
import type { InpatientChartRecord } from '../services/dataService';

interface DischargeSummaryPrintModalProps {
  open: boolean;
  chart: InpatientChartRecord | null;
  nurseName: string;
  onClose: () => void;
}

export const DischargeSummaryPrintModal: React.FC<DischargeSummaryPrintModalProps> = ({
  open,
  chart,
  nurseName,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.classList.remove('printing-a4-discharge');
    };
  }, [open, onClose]);

  if (!open || !chart) return null;

  const handlePrintA4 = () => {
    document.body.classList.add('printing-a4-discharge');
    const cleanup = () => {
      document.body.classList.remove('printing-a4-discharge');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.setTimeout(() => {
      window.print();
      window.setTimeout(cleanup, 1200);
    }, 60);
  };

  const latestVitals = chart.bedsideVitals[0] ?? null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="a4-discharge-modal-title"
    >
      <div
        className="no-print fixed inset-0"
        style={{ backgroundColor: 'rgba(8, 15, 30, 0.65)' }}
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        className="relative z-10 w-full max-w-3xl max-h-[92vh] flex flex-col rounded-xl border overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-default)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div
          className="no-print px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-default)' }}
        >
          <div>
            <h2
              id="a4-discharge-modal-title"
              className="text-base font-bold"
              style={{ color: 'var(--text-primary)' }}
            >
              A4 Inpatient Discharge Summary Preview
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Formatted for A4 portrait clinical documentation with Billing Clearance verification stamp.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrintA4}
              className="px-4 py-2 rounded-lg text-xs font-bold text-white inline-flex items-center gap-2 clinic-focus"
              style={{ backgroundColor: '#1668DC' }}
            >
              <Printer className="w-4 h-4" />
              <span>Print A4 Summary</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-lg border flex items-center justify-center clinic-focus"
              style={{
                borderColor: 'var(--border-default)',
                color: 'var(--text-primary)',
              }}
              aria-label="Close A4 discharge summary preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable A4 Sheet Preview */}
        <div className="p-5 sm:p-6 overflow-y-auto" style={{ backgroundColor: 'var(--bg-subtle)' }}>
          <div
            id="a4-discharge-print-target"
            className="mx-auto bg-white rounded-lg border p-6 sm:p-8 space-y-6"
            style={{
              backgroundColor: '#FFFFFF',
              borderColor: '#D6E4FF',
              color: '#0B1B36',
            }}
          >
            {/* Hospital Header */}
            <div
              className="pb-4 border-b-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              style={{ borderColor: '#1668DC' }}
            >
              <div className="flex items-center gap-3">
                <img
                  src="/assets/aistudio/IMG-20261204-WA0000_21bf3c10.jpg"
                  alt="Clinic Care Local Clinic logo"
                  className="w-11 h-11 rounded-lg object-contain border p-0.5"
                  style={{ borderColor: '#D6E4FF', backgroundColor: '#FFFFFF' }}
                />
                <div>
                  <div className="text-base font-bold" style={{ color: '#1668DC' }}>
                    CLINIC CARE · LOCAL CLINIC
                  </div>
                  <div className="text-xs font-semibold" style={{ color: '#526484' }}>
                    Official Inpatient Discharge Summary & Clinical Handover
                  </div>
                </div>
              </div>

              <div className="text-left sm:text-right text-xs space-y-0.5">
                <div className="font-mono font-bold" style={{ color: '#0B1B36' }}>
                  MRN: {chart.mrn}
                </div>
                <div style={{ color: '#526484' }}>
                  Invoice: <span className="font-mono">{chart.billing.invoiceNumber}</span>
                </div>
                <div
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold mt-1"
                  style={{ backgroundColor: '#ECFDF3', color: '#15803D' }}
                >
                  <CheckCircle2 className="w-3 h-3" />
                  <span>BILLING / INSURANCE CLEARED</span>
                </div>
              </div>
            </div>

            {/* Patient & Admission Metadata */}
            <div
              className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-lg border text-xs"
              style={{ backgroundColor: '#F5F8FF', borderColor: '#D6E4FF' }}
            >
              <div>
                <div style={{ color: '#526484' }}>Patient Name</div>
                <div className="font-bold text-sm mt-0.5">{chart.fullName}</div>
              </div>
              <div>
                <div style={{ color: '#526484' }}>Demographics</div>
                <div className="font-bold mt-0.5">
                  {chart.ageYears}y · {chart.biologicalSex} · {chart.bloodGroup}
                </div>
              </div>
              <div>
                <div style={{ color: '#526484' }}>Ward & Bed</div>
                <div className="font-bold mt-0.5">
                  {chart.ward} ({chart.bedCode})
                </div>
              </div>
              <div>
                <div style={{ color: '#526484' }}>Admitting Physician</div>
                <div className="font-bold mt-0.5">{chart.admittingDoctor}</div>
              </div>
              <div>
                <div style={{ color: '#526484' }}>Admitted At</div>
                <div className="font-mono font-semibold mt-0.5">{chart.admittedAt}</div>
              </div>
              <div>
                <div style={{ color: '#526484' }}>Discharged At</div>
                <div className="font-mono font-semibold mt-0.5">
                  {chart.dischargedAt ?? '2026-12-04 (Ready)'}
                </div>
              </div>
              <div className="col-span-2">
                <div style={{ color: '#526484' }}>Allergies</div>
                <div
                  className="font-bold mt-0.5"
                  style={{ color: chart.allergies.length > 0 ? '#CF1322' : '#15803D' }}
                >
                  {chart.allergies.length > 0
                    ? chart.allergies.join(', ').toUpperCase()
                    : 'No Known Drug Allergies (NKDA)'}
                </div>
              </div>
            </div>

            {/* Diagnosis & Discharge Vitals */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-lg border space-y-1.5" style={{ borderColor: '#D6E4FF' }}>
                <div className="font-bold text-[11px] uppercase tracking-wide" style={{ color: '#1668DC' }}>
                  Primary Inpatient Diagnosis
                </div>
                <div className="font-semibold text-sm">{chart.primaryDiagnosis}</div>
              </div>

              <div className="p-4 rounded-lg border space-y-1.5" style={{ borderColor: '#D6E4FF' }}>
                <div className="font-bold text-[11px] uppercase tracking-wide" style={{ color: '#1668DC' }}>
                  Latest Bedside Discharge Vitals
                </div>
                {latestVitals ? (
                  <div className="font-mono font-semibold">
                    BP {latestVitals.bloodPressure} · Temp {latestVitals.temperatureC}°C · HR{' '}
                    {latestVitals.pulseBpm} bpm · SpO2 {latestVitals.spo2Percent}%
                  </div>
                ) : (
                  <div style={{ color: '#526484' }}>Baseline vitals recorded in flowsheet</div>
                )}
              </div>
            </div>

            {/* Discharge Medications & Care Instructions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-lg border space-y-2" style={{ borderColor: '#D6E4FF' }}>
                <div className="font-bold text-[11px] uppercase tracking-wide" style={{ color: '#1668DC' }}>
                  Discharge Medications
                </div>
                <ul className="list-disc pl-4 space-y-1">
                  {chart.dischargeSummary.dischargeMedications.map((med) => (
                    <li key={med} className="font-medium">
                      {med}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="p-4 rounded-lg border space-y-2" style={{ borderColor: '#D6E4FF' }}>
                <div className="font-bold text-[11px] uppercase tracking-wide" style={{ color: '#1668DC' }}>
                  Care Instructions & Follow-Up
                </div>
                <p className="leading-relaxed">{chart.dischargeSummary.instructions}</p>
                <div className="font-semibold pt-1" style={{ color: '#1668DC' }}>
                  Follow-Up: {chart.dischargeSummary.followUpDate}
                </div>
              </div>
            </div>

            {/* Billing Clearance & Sign-off Footer */}
            <div
              className="pt-4 border-t grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs"
              style={{ borderColor: '#D6E4FF' }}
            >
              <div>
                <div className="font-bold" style={{ color: '#526484' }}>
                  Financial & Insurance Clearance
                </div>
                <div className="mt-1 font-mono">
                  Total ${chart.billing.totalChargesUsd.toFixed(2)} · Paid $
                  {chart.billing.paidUsd.toFixed(2)} · Balance $
                  {chart.billing.remainingBalanceUsd.toFixed(2)}
                </div>
                {chart.billing.insurerName && (
                  <div className="mt-0.5 font-semibold" style={{ color: '#15803D' }}>
                    Insurer: {chart.billing.insurerName}
                  </div>
                )}
              </div>
              <div className="sm:text-right">
                <div className="font-bold" style={{ color: '#526484' }}>
                  Discharging Ward Nurse Sign-Off
                </div>
                <div className="mt-1 font-bold">{nurseName}</div>
                <div className="text-[11px]" style={{ color: '#526484' }}>
                  Electronically signed via Clinic Care Inpatient Station
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

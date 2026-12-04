import React, { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Printer, ShieldCheck, X } from 'lucide-react';
import type { DiagnosticWorkOrder } from '../services/dataService';

interface VerifiedLabReportPrintModalProps {
  open: boolean;
  report: DiagnosticWorkOrder | null;
  onClose: () => void;
}

export const VerifiedLabReportPrintModal: React.FC<VerifiedLabReportPrintModalProps> = ({
  open,
  report,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.classList.remove('printing-a4-lab-report');
    };
  }, [open, onClose]);

  if (!open || !report || report.status !== 'Completed' || !report.verifiedAt) {
    return null;
  }

  const handlePrintPdf = () => {
    document.body.classList.add('printing-a4-lab-report');
    const cleanup = () => {
      document.body.classList.remove('printing-a4-lab-report');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.setTimeout(() => {
      window.print();
      window.setTimeout(cleanup, 1200);
    }, 60);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="a4-lab-report-modal-title"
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
          className="no-print px-4 sm:px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-default)' }}
        >
          <div>
            <h2
              id="a4-lab-report-modal-title"
              className="text-base font-bold"
              style={{ color: 'var(--text-primary)' }}
            >
              Verified Laboratory Report · A4 PDF Preview
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Pathologist-verified diagnostic report ready for print or Save as PDF.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePrintPdf}
              className="px-3.5 sm:px-4 py-2 rounded-lg text-xs font-bold text-white inline-flex items-center gap-2 clinic-focus"
              style={{ backgroundColor: '#1668DC' }}
            >
              <Printer className="w-4 h-4" />
              <span>Print / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-lg border flex items-center justify-center clinic-focus"
              style={{ borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
              aria-label="Close lab report preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto" style={{ backgroundColor: 'var(--bg-subtle)' }}>
          <div
            id="a4-lab-report-print-target"
            className="mx-auto rounded-lg border p-5 sm:p-8 space-y-5"
            style={{
              backgroundColor: '#FFFFFF',
              borderColor: '#D6E4FF',
              color: '#0B1B36',
            }}
          >
            {/* Header */}
            <div
              className="pb-4 border-b-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              style={{ borderColor: '#1668DC' }}
            >
              <div className="flex items-center gap-3">
                <img
                  src="/assets/aistudio/IMG-20261204-WA0000_21bf3c10.jpg"
                  alt="Clinic Care Local Clinic emblem"
                  className="w-11 h-11 rounded-lg object-contain border p-0.5"
                  style={{ borderColor: '#D6E4FF', backgroundColor: '#FFFFFF' }}
                />
                <div>
                  <div className="text-base font-bold" style={{ color: '#1668DC' }}>
                    CLINIC CARE · LOCAL CLINIC
                  </div>
                  <div className="text-xs font-semibold" style={{ color: '#526484' }}>
                    Certified Pathology & Diagnostic Laboratory Report
                  </div>
                </div>
              </div>

              <div className="sm:text-right text-xs space-y-1">
                <div className="font-mono font-bold">{report.id} · {report.specimenCode}</div>
                <div style={{ color: '#526484' }}>
                  Verified: <span className="font-mono">{report.verifiedAt}</span>
                </div>
                <div
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                  style={{ backgroundColor: '#ECFDF3', color: '#15803D' }}
                >
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Verified & Released</span>
                </div>
              </div>
            </div>

            {/* Patient & Specimen Summary */}
            <div
              className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-lg border text-xs"
              style={{ backgroundColor: '#F5F8FF', borderColor: '#D6E4FF' }}
            >
              <div>
                <div style={{ color: '#526484' }}>Patient Name</div>
                <div className="font-bold mt-0.5">{report.patientName}</div>
              </div>
              <div>
                <div style={{ color: '#526484' }}>MRN</div>
                <div className="font-mono font-bold mt-0.5">{report.mrn}</div>
              </div>
              <div>
                <div style={{ color: '#526484' }}>Age / Sex</div>
                <div className="font-semibold mt-0.5">
                  {report.ageYears}y · {report.biologicalSex}
                </div>
              </div>
              <div>
                <div style={{ color: '#526484' }}>Ordering Clinician</div>
                <div className="font-semibold mt-0.5">{report.orderingDoctor}</div>
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold" style={{ color: '#526484' }}>
                Diagnostic Panel
              </div>
              <h3 className="text-base font-bold mt-0.5" style={{ color: '#0B1B36' }}>
                {report.testName}
              </h3>
            </div>

            {/* Structured Results Table */}
            {report.modality === 'Lab' ? (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr
                      className="border-b"
                      style={{ backgroundColor: '#F5F8FF', borderColor: '#D6E4FF', color: '#526484' }}
                    >
                      <th className="py-2.5 px-3">Analyte</th>
                      <th className="py-2.5 px-3">Result</th>
                      <th className="py-2.5 px-3">Reference Range</th>
                      <th className="py-2.5 px-3">Flag</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: '#D6E4FF' }}>
                    {report.analytes.map((analyte) => (
                      <tr key={analyte.id}>
                        <td className="py-2.5 px-3 font-semibold">{analyte.name}</td>
                        <td
                          className="py-2.5 px-3 font-mono font-bold"
                          style={{ color: analyte.isAbnormal ? '#CF1322' : '#0B1B36' }}
                        >
                          {analyte.value} {analyte.unit}
                        </td>
                        <td className="py-2.5 px-3 font-mono" style={{ color: '#526484' }}>
                          {analyte.minNormal} – {analyte.maxNormal} {analyte.unit}
                        </td>
                        <td className="py-2.5 px-3">
                          {analyte.isAbnormal ? (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold"
                              style={{ backgroundColor: '#FFF1F0', color: '#CF1322' }}
                            >
                              <AlertTriangle className="w-3 h-3" />
                              ABNORMAL
                            </span>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold"
                              style={{ backgroundColor: '#ECFDF3', color: '#15803D' }}
                            >
                              NORMAL
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div
                className="p-4 rounded-lg border space-y-2 text-xs"
                style={{ backgroundColor: '#F5F8FF', borderColor: '#D6E4FF' }}
              >
                <div className="font-bold">Radiology Interpretation</div>
                <p style={{ color: '#0B1B36' }}>{report.radiologyNotes || 'Report released.'}</p>
                {report.radiologyImpression && (
                  <p className="font-semibold" style={{ color: '#1668DC' }}>
                    Impression: {report.radiologyImpression}
                  </p>
                )}
              </div>
            )}

            {/* Sign-off Footer */}
            <div
              className="pt-4 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              style={{ borderColor: '#D6E4FF', color: '#526484' }}
            >
              <div className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: '#16A34A' }} />
                <span>
                  Digitally signed by <strong style={{ color: '#0B1B36' }}>{report.verifiedBy}</strong>
                </span>
              </div>
              <span className="font-mono">Document ID: {report.specimenCode}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

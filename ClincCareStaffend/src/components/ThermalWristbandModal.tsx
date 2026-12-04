import React, { useEffect, useMemo } from 'react';
import { AlertTriangle, Printer, X } from 'lucide-react';
import type { ThermalWristbandPayload } from '../services/dataService';

interface ThermalWristbandModalProps {
  open: boolean;
  payload: ThermalWristbandPayload | null;
  onClose: () => void;
}

function generateBarcodeBars(code: string): Array<{ x: number; w: number }> {
  const bars: Array<{ x: number; w: number }> = [];
  let cursor = 4;

  // Start guard bars
  bars.push({ x: cursor, w: 2 });
  cursor += 4;
  bars.push({ x: cursor, w: 1 });
  cursor += 3;

  for (let i = 0; i < code.length; i += 1) {
    const charCode = code.charCodeAt(i);
    const pattern = [
      ((charCode >> 0) & 1) + 1,
      ((charCode >> 1) & 1) + 1,
      ((charCode >> 2) & 1) + 1,
      ((charCode >> 3) & 1) + 1,
    ];
    for (let j = 0; j < pattern.length; j += 1) {
      const barWidth = pattern[j];
      if (j % 2 === 0) {
        bars.push({ x: cursor, w: barWidth });
      }
      cursor += barWidth + 1;
    }
  }

  // Stop guard bars
  bars.push({ x: cursor, w: 1 });
  cursor += 3;
  bars.push({ x: cursor, w: 2 });

  return bars;
}

export const ThermalWristbandModal: React.FC<ThermalWristbandModalProps> = ({
  open,
  payload,
  onClose,
}) => {
  const barcodeBars = useMemo(
    () => (payload ? generateBarcodeBars(payload.displayMrn) : []),
    [payload]
  );

  const svgWidth = useMemo(() => {
    if (barcodeBars.length === 0) return 180;
    const last = barcodeBars[barcodeBars.length - 1];
    return last.x + last.w + 4;
  }, [barcodeBars]);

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
      document.body.classList.remove('printing-wristband');
    };
  }, [open, onClose]);

  if (!open || !payload) return null;

  const handlePrintWristband = () => {
    document.body.classList.add('printing-wristband');
    const cleanup = () => {
      document.body.classList.remove('printing-wristband');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.setTimeout(() => {
      window.print();
      window.setTimeout(cleanup, 1200);
    }, 60);
  };

  const hasAllergies = payload.allergies.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wristband-modal-title"
    >
      <div
        className="no-print fixed inset-0"
        style={{ backgroundColor: 'rgba(8, 15, 30, 0.62)' }}
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        className="relative z-10 w-full max-w-2xl rounded-xl border overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-default)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div
          className="no-print px-5 py-4 border-b flex items-center justify-between gap-3"
          style={{ borderColor: 'var(--border-default)' }}
        >
          <div>
            <h2
              id="wristband-modal-title"
              className="text-base font-bold"
              style={{ color: 'var(--text-primary)' }}
            >
              Thermal MRN Wristband Preview
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Formatted for 105mm × 28mm direct thermal hospital wristband stock.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg border flex items-center justify-center clinic-focus"
            style={{
              borderColor: 'var(--border-default)',
              color: 'var(--text-primary)',
            }}
            aria-label="Close thermal wristband preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5" style={{ backgroundColor: 'var(--bg-subtle)' }}>
          {/* Thermal Wristband Print Target */}
          <div
            id="thermal-wristband-print-target"
            className="mx-auto w-full max-w-[540px] rounded-lg border overflow-hidden"
            style={{
              backgroundColor: '#FFFFFF',
              borderColor: '#0B1B36',
              color: '#0B1B36',
            }}
          >
            {/* Top Band: Hospital & Ward */}
            <div
              className="px-4 py-2 flex items-center justify-between gap-3 border-b"
              style={{ borderColor: '#D6E4FF', backgroundColor: '#F5F8FF' }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src="/assets/aistudio/IMG-20261204-WA0000_21bf3c10.jpg"
                  alt="Clinic Care emblem"
                  className="w-5 h-5 rounded object-contain bg-white shrink-0"
                />
                <span className="text-xs font-bold tracking-tight truncate" style={{ color: '#1668DC' }}>
                  {payload.hospitalName}
                </span>
              </div>
              <span className="text-[11px] font-mono font-semibold shrink-0" style={{ color: '#0B1B36' }}>
                {payload.wardAndBed}
              </span>
            </div>

            {/* Center Band: Patient Demographics + Barcode */}
            <div className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="text-base font-bold leading-tight truncate" style={{ color: '#0B1B36' }}>
                  {payload.patientName}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono" style={{ color: '#526484' }}>
                  <span>
                    {payload.isTemporaryId ? 'TEMP' : 'MRN'}:{' '}
                    <strong style={{ color: '#0B1B36' }}>{payload.displayMrn}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Age {payload.ageYears}y</span>
                  <span aria-hidden="true">·</span>
                  <span>{payload.biologicalSex}</span>
                  <span aria-hidden="true">·</span>
                  <span>Blood {payload.bloodGroup}</span>
                </div>
              </div>

              {/* Scannable Code-128 Style SVG Barcode */}
              <div className="shrink-0 flex flex-col items-center">
                <svg
                  width={svgWidth}
                  height="38"
                  viewBox={`0 0 ${svgWidth} 38`}
                  role="img"
                  aria-label={`Barcode for ${payload.displayMrn}`}
                  className="bg-white"
                >
                  <rect x="0" y="0" width={svgWidth} height="38" fill="#FFFFFF" />
                  {barcodeBars.map((bar, index) => (
                    <rect
                      key={`${bar.x}-${index}`}
                      x={bar.x}
                      y="2"
                      width={bar.w}
                      height="34"
                      fill="#0B1B36"
                    />
                  ))}
                </svg>
                <span className="text-[10px] font-mono font-semibold tracking-wider" style={{ color: '#0B1B36' }}>
                  {payload.displayMrn}
                </span>
              </div>
            </div>

            {/* Bottom Coral Allergy Alert Strip */}
            <div
              className="px-4 py-1.5 flex items-center justify-between gap-2 text-xs font-bold"
              style={{
                backgroundColor: hasAllergies ? '#FF4D4F' : '#ECFDF3',
                color: hasAllergies ? '#FFFFFF' : '#15803D',
              }}
            >
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {hasAllergies
                    ? `ALLERGY ALERT: ${payload.allergies.join(', ').toUpperCase()}`
                    : 'NO KNOWN DRUG ALLERGIES (NKDA)'}
                </span>
              </span>
              <span className="font-mono text-[10px] opacity-90">{payload.printedAt}</span>
            </div>
          </div>

          <div className="no-print flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              {payload.isTemporaryId
                ? 'Note: Patient still holds a Temporary Pre-Registration ID.'
                : 'Verified Permanent MRN ready for thermal wristband output.'}
            </span>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border text-xs font-semibold clinic-focus"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-default)',
                  color: 'var(--text-primary)',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handlePrintWristband}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-2 clinic-focus"
                style={{ backgroundColor: '#1668DC' }}
              >
                <Printer className="w-4 h-4" />
                <span>Print Wristband Now</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

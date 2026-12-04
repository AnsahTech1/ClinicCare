import React, { useEffect, useMemo } from 'react';
import { Printer, X } from 'lucide-react';
import type { DiagnosticWorkOrder } from '../services/dataService';

interface SpecimenBarcodeModalProps {
  open: boolean;
  order: DiagnosticWorkOrder | null;
  onClose: () => void;
}

function generateSpecimenBars(code: string): Array<{ x: number; w: number }> {
  const bars: Array<{ x: number; w: number }> = [];
  let cursor = 4;
  bars.push({ x: cursor, w: 2 });
  cursor += 4;
  bars.push({ x: cursor, w: 1 });
  cursor += 3;

  for (let i = 0; i < code.length; i += 1) {
    const c = code.charCodeAt(i);
    const widths = [((c >> 0) & 1) + 1, ((c >> 1) & 1) + 1, ((c >> 2) & 1) + 1, ((c >> 3) & 1) + 1];
    for (let j = 0; j < widths.length; j += 1) {
      if (j % 2 === 0) bars.push({ x: cursor, w: widths[j] });
      cursor += widths[j] + 1;
    }
  }

  bars.push({ x: cursor, w: 1 });
  cursor += 3;
  bars.push({ x: cursor, w: 2 });
  return bars;
}

export const SpecimenBarcodeModal: React.FC<SpecimenBarcodeModalProps> = ({
  open,
  order,
  onClose,
}) => {
  const bars = useMemo(() => (order ? generateSpecimenBars(order.specimenCode) : []), [order]);
  const svgWidth = useMemo(() => {
    if (bars.length === 0) return 180;
    const last = bars[bars.length - 1];
    return last.x + last.w + 4;
  }, [bars]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.classList.remove('printing-specimen-sticker');
    };
  }, [open, onClose]);

  if (!open || !order) return null;

  const handlePrintSticker = () => {
    document.body.classList.add('printing-specimen-sticker');
    const cleanup = () => {
      document.body.classList.remove('printing-specimen-sticker');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.setTimeout(() => {
      window.print();
      window.setTimeout(cleanup, 1200);
    }, 60);
  };

  const isStat = order.priority === 'STAT';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="specimen-sticker-title"
    >
      <div
        className="no-print fixed inset-0"
        style={{ backgroundColor: 'rgba(8, 15, 30, 0.62)' }}
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        className="relative z-10 w-full max-w-lg rounded-xl border overflow-hidden"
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
              id="specimen-sticker-title"
              className="text-base font-bold"
              style={{ color: 'var(--text-primary)' }}
            >
              Thermal Specimen Barcode Sticker
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Formatted for 65mm × 30mm laboratory specimen tube / imaging requisition label.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg border flex items-center justify-center clinic-focus"
            style={{ borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
            aria-label="Close specimen barcode preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5" style={{ backgroundColor: 'var(--bg-subtle)' }}>
          <div
            id="specimen-barcode-print-target"
            className="mx-auto w-full max-w-[380px] rounded-lg border overflow-hidden"
            style={{
              backgroundColor: '#FFFFFF',
              borderColor: '#0B1B36',
              color: '#0B1B36',
            }}
          >
            <div
              className="px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] font-bold"
              style={{
                backgroundColor: isStat ? '#FF4D4F' : '#1668DC',
                color: '#FFFFFF',
              }}
            >
              <span>CLINIC CARE LAB · {order.modality.toUpperCase()}</span>
              <span className="font-mono">{order.priority}</span>
            </div>

            <div className="px-3.5 py-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-bold truncate">{order.patientName}</div>
                <div className="text-[11px] font-mono font-semibold shrink-0">{order.mrn}</div>
              </div>
              <div className="text-[11px] font-medium truncate" style={{ color: '#526484' }}>
                {order.testName}
              </div>

              <div className="pt-1 flex flex-col items-center border-t" style={{ borderColor: '#D6E4FF' }}>
                <svg
                  width={svgWidth}
                  height="34"
                  viewBox={`0 0 ${svgWidth} 34`}
                  role="img"
                  aria-label={`Specimen barcode ${order.specimenCode}`}
                >
                  <rect x="0" y="0" width={svgWidth} height="34" fill="#FFFFFF" />
                  {bars.map((b, i) => (
                    <rect key={`${b.x}-${i}`} x={b.x} y="2" width={b.w} height="30" fill="#0B1B36" />
                  ))}
                </svg>
                <div className="text-[11px] font-mono font-bold tracking-wider">
                  {order.specimenCode}
                </div>
              </div>

              <div
                className="flex items-center justify-between text-[10px]"
                style={{ color: '#526484' }}
              >
                <span>Ord: {order.orderingDoctor}</span>
                <span>
                  {order.ageYears}y {order.biologicalSex === 'Male' ? 'M' : 'F'}
                </span>
              </div>
            </div>
          </div>

          <div className="no-print flex items-center justify-end gap-2.5">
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
              Close
            </button>
            <button
              type="button"
              onClick={handlePrintSticker}
              className="px-4 py-2 rounded-lg text-xs font-bold text-white inline-flex items-center gap-2 clinic-focus"
              style={{ backgroundColor: '#1668DC' }}
            >
              <Printer className="w-4 h-4" />
              <span>Print Thermal Sticker</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

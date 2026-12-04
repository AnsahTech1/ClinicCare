import React, { useEffect } from 'react';
import { CheckCircle2, Printer, X } from 'lucide-react';
import type { CashierInvoiceRecord } from '../services/dataService';

interface ItemizedReceiptPrintModalProps {
  open: boolean;
  invoice: CashierInvoiceRecord | null;
  onClose: () => void;
}

export const ItemizedReceiptPrintModal: React.FC<ItemizedReceiptPrintModalProps> = ({
  open,
  invoice,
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
      document.body.classList.remove('printing-a4-receipt');
    };
  }, [open, onClose]);

  if (!open || !invoice) return null;

  const handlePrintA4Receipt = () => {
    document.body.classList.add('printing-a4-receipt');
    const cleanup = () => {
      document.body.classList.remove('printing-a4-receipt');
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="a4-receipt-modal-title"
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
              id="a4-receipt-modal-title"
              className="text-base font-bold"
              style={{ color: 'var(--text-primary)' }}
            >
              A4 Itemized Hospital Receipt Preview
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Official A4 itemized billing statement & payment confirmation receipt.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrintA4Receipt}
              className="px-4 py-2 rounded-lg text-xs font-bold text-white inline-flex items-center gap-2 clinic-focus"
              style={{ backgroundColor: '#1668DC' }}
            >
              <Printer className="w-4 h-4" />
              <span>Print A4 Receipt</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-lg border flex items-center justify-center clinic-focus"
              style={{ borderColor: 'var(--border-default)', color: 'var(--text-primary)' }}
              aria-label="Close receipt preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto" style={{ backgroundColor: 'var(--bg-subtle)' }}>
          <div
            id="a4-receipt-print-target"
            className="mx-auto bg-white rounded-lg border p-6 sm:p-8 space-y-5"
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
                    Official Itemized Billing Statement & Cashier Receipt
                  </div>
                </div>
              </div>

              <div className="sm:text-right text-xs space-y-1">
                <div className="font-mono font-bold">{invoice.invoiceNumber}</div>
                <div style={{ color: '#526484' }}>
                  Settled: <span className="font-mono">{invoice.settledAt ?? 'Pending'}</span>
                </div>
                <div
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                  style={{
                    backgroundColor:
                      invoice.status === 'PAID / INSURANCE_CLEARED' ? '#ECFDF3' : '#FFFBEB',
                    color: invoice.status === 'PAID / INSURANCE_CLEARED' ? '#15803D' : '#B45309',
                  }}
                >
                  <CheckCircle2 className="w-3 h-3" />
                  <span>{invoice.status}</span>
                </div>
              </div>
            </div>

            {/* Patient & Coverage Meta */}
            <div
              className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-lg border text-xs"
              style={{ backgroundColor: '#F5F8FF', borderColor: '#D6E4FF' }}
            >
              <div>
                <div style={{ color: '#526484' }}>Patient Name</div>
                <div className="font-bold mt-0.5">{invoice.patientName}</div>
              </div>
              <div>
                <div style={{ color: '#526484' }}>MRN</div>
                <div className="font-mono font-bold mt-0.5">{invoice.mrn}</div>
              </div>
              <div>
                <div style={{ color: '#526484' }}>Encounter / Ward</div>
                <div className="font-semibold mt-0.5">{invoice.wardSummary}</div>
              </div>
              <div>
                <div style={{ color: '#526484' }}>Insurance Plan</div>
                <div className="font-semibold mt-0.5">
                  {invoice.insurerName ?? 'Self-Pay (0% Split)'}
                </div>
              </div>
            </div>

            {/* Itemized Charges Table */}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr
                    className="border-b"
                    style={{ backgroundColor: '#F5F8FF', borderColor: '#D6E4FF', color: '#526484' }}
                  >
                    <th className="py-2.5 px-3">Category</th>
                    <th className="py-2.5 px-3">Description</th>
                    <th className="py-2.5 px-3">Qty</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: '#D6E4FF' }}>
                  {invoice.lineItems.map((line) => (
                    <tr key={line.id}>
                      <td className="py-2.5 px-3 font-semibold">{line.category}</td>
                      <td className="py-2.5 px-3">{line.description}</td>
                      <td className="py-2.5 px-3 font-mono">{line.quantityLabel}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold">
                        ${line.lineTotalUsd.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Co-Pay Split & Payment Totals */}
            <div
              className="p-4 rounded-lg border grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs"
              style={{ backgroundColor: '#F5F8FF', borderColor: '#D6E4FF' }}
            >
              <div>
                <div style={{ color: '#526484' }}>Total Charges</div>
                <div className="text-base font-mono font-bold mt-0.5">
                  ${invoice.totalAmountUsd.toFixed(2)}
                </div>
              </div>
              <div>
                <div style={{ color: '#526484' }}>
                  Insurance Covered ({invoice.insuranceCoveragePercent}%)
                </div>
                <div className="text-base font-mono font-bold mt-0.5" style={{ color: '#1668DC' }}>
                  -${invoice.insuranceCoveredUsd.toFixed(2)}
                </div>
              </div>
              <div>
                <div style={{ color: '#526484' }}>Patient Payable Paid</div>
                <div className="text-base font-mono font-bold mt-0.5" style={{ color: '#15803D' }}>
                  ${invoice.patientPayableUsd.toFixed(2)}
                </div>
              </div>
            </div>

            {/* Payment Channel Footer */}
            <div
              className="pt-4 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              style={{ borderColor: '#D6E4FF', color: '#526484' }}
            >
              <div>
                Payment Channel:{' '}
                <strong style={{ color: '#0B1B36' }}>{invoice.paymentMethod ?? 'Pending'}</strong>
                {invoice.paymentReference && (
                  <span>
                    {' '}
                    · Ref: <span className="font-mono">{invoice.paymentReference}</span>
                  </span>
                )}
              </div>
              <div>
                Cashier: <strong style={{ color: '#0B1B36' }}>{invoice.collectedBy ?? '—'}</strong>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

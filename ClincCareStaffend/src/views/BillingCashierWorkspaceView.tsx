import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Printer,
  Receipt,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { ItemizedReceiptPrintModal } from '../components/ItemizedReceiptPrintModal';
import { SemanticBadge } from '../components/SemanticBadge';
import { useSession } from '../context/SessionContext';
import {
  settleCashierInvoicePayment,
  subscribeCashierInvoices,
  updateInvoiceCoPaySplit,
  type CashierInvoiceRecord,
  type PaymentMethodType,
} from '../services/dataService';

const INSURANCE_SPLIT_PRESETS: Array<{ label: string; insurerName: string | null; pct: number }> = [
  { label: 'Self-Pay (0%)', insurerName: null, pct: 0 },
  { label: 'NHIS Standard (80%)', insurerName: 'NHIS Standard HMO (80% Split)', pct: 80 },
  { label: 'Axa Mansard (85%)', insurerName: 'Axa Mansard HMO (85% Split)', pct: 85 },
  { label: 'Gold Tier (100%)', insurerName: 'NHIS Gold Tier Guarantee (100%)', pct: 100 },
];

export const BillingCashierWorkspaceView: React.FC = () => {
  const { activeRole, activeSession } = useSession();
  const [invoices, setInvoices] = useState<CashierInvoiceRecord[]>([]);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodType>('MTN MoMo');
  const [paymentReference, setPaymentReference] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [settling, setSettling] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; message: string } | null>(
    null
  );

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeCashierInvoices(
      (list) => {
        setInvoices(list);
        setSelectedInvoiceId((prev) =>
          prev && list.some((inv) => inv.id === prev) ? prev : list[0]?.id ?? ''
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

  const selectedInvoice = useMemo(
    () => invoices.find((inv) => inv.id === selectedInvoiceId) ?? invoices[0] ?? null,
    [invoices, selectedInvoiceId]
  );

  useEffect(() => {
    if (!selectedInvoice) return;
    setPaymentReference(
      selectedInvoice.paymentReference ??
        (paymentMethod === 'MTN MoMo'
          ? 'MOMO-234-809-4412'
          : paymentMethod === 'Orange Money'
            ? 'OM-225-074-8821'
            : '')
    );
  }, [selectedInvoice?.id, paymentMethod]);

  const handleCoPaySplitChange = async (insurerName: string | null, pct: number) => {
    if (!selectedInvoice) return;
    try {
      const updated = await updateInvoiceCoPaySplit({
        invoiceId: selectedInvoice.id,
        insurerName,
        insuranceCoveragePercent: pct,
      });
      setInvoices((prev) => prev.map((inv) => (inv.id === updated.id ? updated : inv)));
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err instanceof Error ? err.message : 'Unable to recalculate co-pay split.',
      });
    }
  };

  const handleSettlePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoice) return;
    setSettling(true);
    setFeedback(null);
    try {
      const updated = await settleCashierInvoicePayment({
        invoiceId: selectedInvoice.id,
        paymentMethod,
        paymentReference,
        cashierName: activeSession.displayName,
      });
      setInvoices((prev) => prev.map((inv) => (inv.id === updated.id ? updated : inv)));
      setFeedback({
        tone: 'success',
        message: `Settlement recorded via ${paymentMethod} for ${updated.invoiceNumber}. Status updated to PAID / INSURANCE_CLEARED.`,
      });
      setReceiptOpen(true);
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err instanceof Error ? err.message : 'Unable to record settlement.',
      });
    } finally {
      setSettling(false);
    }
  };

  if (loading) {
    return (
      <div className="clinic-surface rounded-xl p-6 text-sm" style={{ color: 'var(--text-secondary)' }}>
        Loading patient invoices and insurance co-pay ledger...
      </div>
    );
  }

  if (!selectedInvoice) {
    return (
      <div className="clinic-surface rounded-xl p-6 space-y-2">
        <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
          No Patient Invoices Found
        </h2>
        <p className="text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
          {feedback?.message ??
            'Encounter billing invoices from Firestore will stream here automatically for co-pay split calculation and settlement.'}
        </p>
      </div>
    );
  }

  const isSettled = selectedInvoice.status === 'PAID / INSURANCE_CLEARED';

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="clinic-surface rounded-xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold" style={{ color: '#1668DC' }}>
            <Receipt className="w-4 h-4" />
            <span>{activeRole.department}</span>
            <span aria-hidden="true">·</span>
            <span>{activeSession.displayName} ({activeSession.sub})</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
            Billing & Insurance Co-Pay Split Cashier
          </h1>
          <p className="text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
            Deduplicated encounter invoicing across consultations, multi-day demographic ward beds, diagnostics, and pharmacy units with Cash, MTN MoMo, and Orange Money collection.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <SemanticBadge
            label={`${invoices.filter((i) => i.status === 'PENDING').length} Pending`}
            tone="warning"
          />
          <SemanticBadge
            label={`${invoices.filter((i) => i.status === 'PAID / INSURANCE_CLEARED').length} Cleared`}
            tone="success"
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
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Invoice Selector Strip */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {invoices.map((inv) => {
          const active = inv.id === selectedInvoice.id;
          const settled = inv.status === 'PAID / INSURANCE_CLEARED';
          return (
            <button
              key={inv.id}
              type="button"
              onClick={() => {
                setSelectedInvoiceId(inv.id);
                setFeedback(null);
              }}
              className="text-left clinic-surface rounded-xl p-4 space-y-2 transition-all clinic-focus"
              style={{
                borderColor: active ? '#1668DC' : 'var(--border-default)',
                boxShadow: active ? '0 0 0 1px #1668DC' : 'var(--shadow-card)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                  {inv.patientName}
                </span>
                <span className="text-xs font-mono font-bold" style={{ color: '#1668DC' }}>
                  {inv.invoiceNumber}
                </span>
              </div>
              <div className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                {inv.mrn} · {inv.wardSummary}
              </div>
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-xs font-mono font-bold" style={{ color: 'var(--text-primary)' }}>
                  Patient Due: ${inv.patientPayableUsd.toFixed(2)}
                </span>
                <SemanticBadge
                  label={settled ? 'PAID / INSURANCE_CLEARED' : 'Pending'}
                  tone={settled ? 'success' : 'warning'}
                />
              </div>
            </button>
          );
        })}
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left (7 cols): Itemized Deduplicated Invoice Table */}
        <section className="xl:col-span-7 clinic-surface rounded-xl overflow-hidden">
          <div
            className="p-5 border-b flex flex-wrap items-center justify-between gap-3"
            style={{ borderColor: 'var(--border-default)' }}
          >
            <div>
              <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                Itemized Invoice ({selectedInvoice.invoiceNumber})
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                {selectedInvoice.patientName} · {selectedInvoice.wardSummary} · Duplicate-free aggregation
              </p>
            </div>
            <SemanticBadge
              label={selectedInvoice.status}
              tone={isSettled ? 'success' : 'warning'}
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr
                  className="border-b text-[11px] font-semibold"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <th className="py-3 px-4">Service Category</th>
                  <th className="py-3 px-4">Itemized Description</th>
                  <th className="py-3 px-4">Qty / Duration</th>
                  <th className="py-3 px-4 text-right">Line Total</th>
                </tr>
              </thead>
              <tbody className="divide-y text-xs" style={{ borderColor: 'var(--border-default)' }}>
                {selectedInvoice.lineItems.map((line) => (
                  <tr key={line.id}>
                    <td className="py-3.5 px-4 font-bold whitespace-nowrap" style={{ color: '#1668DC' }}>
                      {line.category}
                    </td>
                    <td className="py-3.5 px-4" style={{ color: 'var(--text-primary)' }}>
                      {line.description}
                    </td>
                    <td className="py-3.5 px-4 font-mono whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                      {line.quantityLabel}
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-right whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>
                      ${line.lineTotalUsd.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr
                  className="border-t text-sm font-bold"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <td colSpan={3} className="py-3.5 px-4 text-right">
                    Total Encounter Charges
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono">
                    ${selectedInvoice.totalAmountUsd.toFixed(2)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        {/* Right (5 cols): Interactive Insurance Co-Pay Split & Payment Collection */}
        <section className="xl:col-span-5 clinic-surface rounded-xl p-5 space-y-5">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" style={{ color: '#1668DC' }} />
              <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                Insurance Co-Pay Split Calculator
              </h2>
            </div>

            {/* Preset Insurance Plans */}
            <div className="grid grid-cols-2 gap-2">
              {INSURANCE_SPLIT_PRESETS.map((preset) => {
                const active = selectedInvoice.insuranceCoveragePercent === preset.pct;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={isSettled}
                    onClick={() => handleCoPaySplitChange(preset.insurerName, preset.pct)}
                    className={`px-3 py-2 rounded-lg border text-xs font-semibold text-left transition-colors clinic-focus ${
                      isSettled ? 'opacity-65 cursor-not-allowed' : ''
                    }`}
                    style={{
                      backgroundColor: active ? '#1668DC' : 'var(--bg-subtle)',
                      borderColor: active ? '#1668DC' : 'var(--border-default)',
                      color: active ? '#FFFFFF' : 'var(--text-primary)',
                    }}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {/* Interactive Custom Co-Pay Slider */}
            <label className="block text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Insurance Coverage Split: <strong style={{ color: '#1668DC' }}>{selectedInvoice.insuranceCoveragePercent}%</strong> / Patient Co-Pay:{' '}
              <strong style={{ color: 'var(--text-primary)' }}>{100 - selectedInvoice.insuranceCoveragePercent}%</strong>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                disabled={isSettled}
                value={selectedInvoice.insuranceCoveragePercent}
                onChange={(e) =>
                  handleCoPaySplitChange(
                    Number(e.target.value) > 0
                      ? selectedInvoice.insurerName ?? `HMO Coverage (${e.target.value}% Split)`
                      : null,
                    Number(e.target.value)
                  )
                }
                className="mt-2 w-full accent-[#1668DC]"
              />
            </label>

            {/* 3-Metric Split Breakdown */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="clinic-subtle rounded-xl p-3">
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Total Amount
                </div>
                <div className="text-sm sm:text-base font-mono font-bold mt-0.5" style={{ color: 'var(--text-primary)' }}>
                  ${selectedInvoice.totalAmountUsd.toFixed(2)}
                </div>
              </div>
              <div className="clinic-subtle rounded-xl p-3">
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Insurance Portion
                </div>
                <div className="text-sm sm:text-base font-mono font-bold mt-0.5" style={{ color: '#1668DC' }}>
                  ${selectedInvoice.insuranceCoveredUsd.toFixed(2)}
                </div>
              </div>
              <div
                className="rounded-xl border p-3"
                style={{
                  backgroundColor: isSettled ? '#ECFDF3' : '#FFFBEB',
                  borderColor: isSettled ? '#16A34A' : '#F59E0B',
                  color: isSettled ? '#15803D' : '#B45309',
                }}
              >
                <div className="text-[11px] font-semibold">Patient Payable</div>
                <div className="text-sm sm:text-base font-mono font-bold mt-0.5">
                  ${selectedInvoice.patientPayableUsd.toFixed(2)}
                </div>
              </div>
            </div>
          </div>

          {/* Payment Collection Controls */}
          <form onSubmit={handleSettlePayment} className="space-y-4 pt-3 border-t" style={{ borderColor: 'var(--border-default)' }}>
            <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
              Payment Collection Channel
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(['Cash', 'MTN MoMo', 'Orange Money'] as const).map((method) => {
                const active = paymentMethod === method;
                return (
                  <button
                    key={method}
                    type="button"
                    disabled={isSettled}
                    onClick={() => setPaymentMethod(method)}
                    className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors clinic-focus ${
                      isSettled ? 'opacity-65 cursor-not-allowed' : ''
                    }`}
                    style={{
                      backgroundColor: active ? '#1668DC' : 'var(--bg-subtle)',
                      borderColor: active ? '#1668DC' : 'var(--border-default)',
                      color: active ? '#FFFFFF' : 'var(--text-primary)',
                    }}
                  >
                    {method === 'Cash' ? (
                      <Banknote className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Smartphone className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span className="truncate">{method}</span>
                  </button>
                );
              })}
            </div>

            <label className="block text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
              {paymentMethod === 'Cash'
                ? 'Cashier Till Receipt Note (Optional)'
                : `${paymentMethod} Transaction Reference / Mobile Number *`}
              <input
                type="text"
                disabled={isSettled}
                required={paymentMethod !== 'Cash'}
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
                placeholder={
                  paymentMethod === 'Cash'
                    ? 'e.g., Till Drawer #2'
                    : `Enter ${paymentMethod} Txn ID`
                }
                className="mt-1.5 w-full h-10 px-3 rounded-xl border text-xs font-mono clinic-focus"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-default)',
                  color: 'var(--text-primary)',
                }}
              />
            </label>

            {isSettled ? (
              <div className="space-y-3">
                <div
                  className="rounded-xl border p-3.5 flex items-center justify-between gap-2 text-xs font-bold"
                  style={{
                    backgroundColor: '#ECFDF3',
                    borderColor: '#16A34A',
                    color: '#15803D',
                  }}
                >
                  <span className="inline-flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>PAID / INSURANCE_CLEARED ({selectedInvoice.paymentMethod})</span>
                  </span>
                  <span className="font-mono">{selectedInvoice.settledAt}</span>
                </div>

                <button
                  type="button"
                  onClick={() => setReceiptOpen(true)}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl text-sm font-bold text-white inline-flex items-center justify-center gap-2 clinic-focus"
                  style={{ backgroundColor: '#1668DC' }}
                >
                  <Printer className="w-4 h-4" />
                  <span>Print A4 Itemized Receipt</span>
                </button>
              </div>
            ) : (
              <button
                type="submit"
                disabled={settling}
                className="w-full min-h-[48px] px-4 py-3 rounded-xl text-sm font-bold text-white inline-flex items-center justify-center gap-2 clinic-focus"
                style={{ backgroundColor: '#1668DC' }}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {settling
                    ? 'Recording Settlement...'
                    : `Record ${paymentMethod} Settlement ($${selectedInvoice.patientPayableUsd.toFixed(2)}) & Print A4 Receipt`}
                </span>
              </button>
            )}
          </form>
        </section>
      </div>

      <ItemizedReceiptPrintModal
        open={receiptOpen}
        invoice={selectedInvoice}
        onClose={() => setReceiptOpen(false)}
      />
    </div>
  );
};

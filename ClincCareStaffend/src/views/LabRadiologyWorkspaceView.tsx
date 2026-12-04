import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  BellRing,
  CheckCircle2,
  FileText,
  FlaskConical,
  Paperclip,
  ScanLine,
  Upload,
} from 'lucide-react';
import { SemanticBadge } from '../components/SemanticBadge';
import { SpecimenBarcodeModal } from '../components/SpecimenBarcodeModal';
import { useSession } from '../context/SessionContext';
import {
  evaluateAnalyteAbnormal,
  markSpecimenBarcodePrinted,
  submitRadiologyReport,
  submitStructuredLabResults,
  subscribeDiagnosticWorkOrders,
  type DiagnosticModality,
  type DiagnosticWorkOrder,
  type RadiologyAttachment,
} from '../services/dataService';

export const LabRadiologyWorkspaceView: React.FC = () => {
  const { activeRole, activeSession, activeRouteId } = useSession();
  const [orders, setOrders] = useState<DiagnosticWorkOrder[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<string>('');
  const [modalityFilter, setModalityFilter] = useState<'ALL' | DiagnosticModality>('ALL');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Structured Lab entry values
  const [analyteValues, setAnalyteValues] = useState<Record<string, string>>({});
  const [alertOrderingDoctor, setAlertOrderingDoctor] = useState(true);

  // Radiology entry state
  const [radNotes, setRadNotes] = useState('');
  const [radImpression, setRadImpression] = useState('');
  const [radAttachment, setRadAttachment] = useState<RadiologyAttachment | null>(null);
  const [radFile, setRadFile] = useState<File | null>(null);

  // Barcode modal
  const [barcodeOrder, setBarcodeOrder] = useState<DiagnosticWorkOrder | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; message: string } | null>(
    null
  );

  useEffect(() => {
    if (activeRouteId === 'radiology-uploads') {
      setModalityFilter('Radiology');
    } else if (activeRouteId === 'diagnostic-worklist') {
      setModalityFilter('ALL');
    }
  }, [activeRouteId]);

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeDiagnosticWorkOrders(
      (list) => {
        setOrders(list);
        setSelectedOrderId((prev) =>
          prev && list.some((o) => o.id === prev) ? prev : list[0]?.id ?? ''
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

  const filteredOrders = useMemo(() => {
    if (modalityFilter === 'ALL') return orders;
    return orders.filter((o) => o.modality === modalityFilter);
  }, [orders, modalityFilter]);

  const selectedOrder = useMemo(
    () =>
      filteredOrders.find((o) => o.id === selectedOrderId) ??
      filteredOrders[0] ??
      orders[0] ??
      null,
    [filteredOrders, orders, selectedOrderId]
  );

  useEffect(() => {
    if (!selectedOrder) return;
    const nextValues: Record<string, string> = {};
    selectedOrder.analytes.forEach((a) => {
      nextValues[a.id] = a.value;
    });
    setAnalyteValues(nextValues);
    setAlertOrderingDoctor(true);
    setRadNotes(selectedOrder.radiologyNotes);
    setRadImpression(selectedOrder.radiologyImpression);
    setRadAttachment(selectedOrder.radiologyAttachment);
    setRadFile(null);
  }, [selectedOrder?.id]);

  const liveAbnormalAnalyteIds = useMemo(() => {
    if (!selectedOrder || selectedOrder.modality !== 'Lab') return new Set<string>();
    const set = new Set<string>();
    selectedOrder.analytes.forEach((a) => {
      const raw = analyteValues[a.id] ?? '';
      if (evaluateAnalyteAbnormal(raw, a.minNormal, a.maxNormal)) {
        set.add(a.id);
      }
    });
    return set;
  }, [selectedOrder, analyteValues]);

  const hasAnyLiveAbnormal = liveAbnormalAnalyteIds.size > 0;

  const handlePrintBarcode = async (order: DiagnosticWorkOrder) => {
    try {
      const updated = await markSpecimenBarcodePrinted(order.id);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      setBarcodeOrder(updated);
    } catch {
      setBarcodeOrder(order);
    }
  };

  const handleSubmitLab = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await submitStructuredLabResults({
        orderId: selectedOrder.id,
        analyteValues,
        alertOrderingDoctor,
        technicianName: activeSession.displayName,
      });
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      setFeedback({
        tone: updated.hasAbnormalValues ? 'danger' : 'success',
        message: updated.hasAbnormalValues
          ? `Lab results released with ABNORMAL values. Critical alert dispatched to ${updated.orderingDoctor}.`
          : `Lab results verified and released for ${updated.patientName}.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err instanceof Error ? err.message : 'Unable to save lab results.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const fileType: RadiologyAttachment['fileType'] =
      ext === 'dcm' || ext === 'dicom' ? 'DICOM' : ext === 'pdf' ? 'PDF' : 'IMAGE';
    const sizeKb = Math.max(1, Math.round(file.size / 1024));
    setRadFile(file);
    setRadAttachment({
      fileName: file.name,
      fileType,
      sizeLabel: sizeKb >= 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`,
      uploadedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    });
  };

  const handleSubmitRadiology = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await submitRadiologyReport({
        orderId: selectedOrder.id,
        notes: radNotes,
        impression: radImpression,
        attachment: radAttachment,
        file: radFile,
        technicianName: activeSession.displayName,
      });
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      setRadAttachment(updated.radiologyAttachment);
      setRadFile(null);
      setFeedback({
        tone: 'success',
        message: `Radiology interpretation & attachment released for ${updated.patientName}.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err instanceof Error ? err.message : 'Unable to save radiology report.',
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="clinic-surface rounded-xl p-6 text-sm" style={{ color: 'var(--text-secondary)' }}>
        Loading laboratory and radiology diagnostic bench...
      </div>
    );
  }

  if (!selectedOrder) {
    return (
      <div className="clinic-surface rounded-xl p-6 text-sm space-y-2" style={{ color: 'var(--text-secondary)' }}>
        <div className="font-bold" style={{ color: 'var(--text-primary)' }}>
          Laboratory & Radiology Diagnostics Workspace
        </div>
        <p>No diagnostic work orders in Firestore yet. Orders placed by General Doctors appear here automatically.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="clinic-surface rounded-xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold" style={{ color: '#1668DC' }}>
            <FlaskConical className="w-4 h-4" />
            <span>{activeRole.department}</span>
            <span aria-hidden="true">·</span>
            <span>{activeSession.displayName} ({activeSession.sub})</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
            Laboratory & Radiology Diagnostics Workspace
          </h1>
          <p className="text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
            Print thermal specimen barcode stickers, enter structured lab analytes with automatic abnormal alerts, and attach DICOM/PDF imaging reports.
          </p>
        </div>

        <div
          className="inline-flex p-1 rounded-xl border gap-1 self-start lg:self-auto"
          style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-default)' }}
        >
          {(['ALL', 'Lab', 'Radiology'] as const).map((mod) => {
            const active = modalityFilter === mod;
            return (
              <button
                key={mod}
                type="button"
                onClick={() => setModalityFilter(mod)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap clinic-focus"
                style={{
                  backgroundColor: active ? '#1668DC' : 'transparent',
                  color: active ? '#FFFFFF' : 'var(--text-secondary)',
                }}
              >
                {mod === 'ALL' ? `All Orders (${orders.length})` : mod}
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
            <BellRing className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left (5 cols): Incoming Diagnostic Order Queue */}
        <section className="xl:col-span-5 clinic-surface rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Incoming Diagnostic Order Queue
            </h2>
            <SemanticBadge label={`${filteredOrders.length} Orders`} tone="info" />
          </div>

          <div className="space-y-3">
            {filteredOrders.map((order) => {
              const active = order.id === selectedOrder.id;
              return (
                <div
                  key={order.id}
                  className="rounded-xl border p-3.5 space-y-2.5 transition-all"
                  style={{
                    backgroundColor: active ? 'var(--bg-subtle)' : 'var(--bg-surface)',
                    borderColor: active ? '#1668DC' : 'var(--border-default)',
                    boxShadow: active ? '0 0 0 1px #1668DC' : 'none',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedOrderId(order.id);
                      setFeedback(null);
                    }}
                    className="w-full text-left space-y-1.5 clinic-focus"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                        {order.patientName}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <SemanticBadge
                          label={order.priority}
                          tone={order.priority === 'STAT' ? 'danger' : 'info'}
                        />
                        <SemanticBadge
                          label={order.status}
                          tone={
                            order.status === 'Completed'
                              ? 'success'
                              : order.status === 'Collected'
                                ? 'info'
                                : 'warning'
                          }
                        />
                      </div>
                    </div>

                    <div className="text-xs font-semibold" style={{ color: '#1668DC' }}>
                      {order.modality} · {order.testName}
                    </div>

                    <div
                      className="flex flex-wrap items-center gap-2 text-[11px] font-mono"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <span>{order.mrn}</span>
                      <span aria-hidden="true">·</span>
                      <span>{order.specimenCode}</span>
                      <span aria-hidden="true">·</span>
                      <span>{order.orderingDoctor}</span>
                    </div>
                  </button>

                  <div
                    className="pt-2 border-t flex items-center justify-between gap-2"
                    style={{ borderColor: 'var(--border-default)' }}
                  >
                    <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      {order.specimenPrintedAt
                        ? `Sticker printed ${order.specimenPrintedAt}`
                        : `Ordered ${order.orderedAt}`}
                    </span>

                    <button
                      type="button"
                      onClick={() => handlePrintBarcode(order)}
                      className="px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 clinic-focus"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-default)',
                        color: '#1668DC',
                      }}
                    >
                      <Barcode className="w-3.5 h-3.5" />
                      <span>Print Specimen Barcode Sticker</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right (7 cols): Structured Lab Result Form OR Radiology Panel */}
        <section className="xl:col-span-7 clinic-surface rounded-xl p-5 space-y-5">
          <div
            className="pb-4 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            style={{ borderColor: 'var(--border-default)' }}
          >
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                  {selectedOrder.testName}
                </h2>
                <SemanticBadge label={selectedOrder.modality} tone="info" />
              </div>
              <div className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                Patient: <strong style={{ color: 'var(--text-primary)' }}>{selectedOrder.patientName}</strong> ({selectedOrder.mrn}) · Ordering MD:{' '}
                <strong style={{ color: 'var(--text-primary)' }}>{selectedOrder.orderingDoctor}</strong>
              </div>
            </div>

            <button
              type="button"
              onClick={() => handlePrintBarcode(selectedOrder)}
              className="px-3.5 py-2 rounded-lg text-xs font-bold text-white inline-flex items-center gap-1.5 shrink-0 clinic-focus"
              style={{ backgroundColor: '#1668DC' }}
            >
              <Barcode className="w-3.5 h-3.5" />
              <span>Print Specimen Barcode Sticker</span>
            </button>
          </div>

          {selectedOrder.modality === 'Lab' ? (
            <form onSubmit={handleSubmitLab} className="space-y-4">
              {hasAnyLiveAbnormal && (
                <div
                  role="alert"
                  className="rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  style={{
                    backgroundColor: '#FFF1F0',
                    borderColor: '#FF4D4F',
                    color: '#CF1322',
                  }}
                >
                  <div className="flex items-start gap-2.5 text-xs">
                    <BellRing className="w-4 h-4 shrink-0 mt-0.5" style={{ color: '#FF4D4F' }} />
                    <div>
                      <div className="font-bold text-sm">
                        ABNORMAL RESULT DETECTED — Alert Ordering Doctor ({selectedOrder.orderingDoctor})
                      </div>
                      <div className="mt-0.5">
                        One or more analytes fall outside normal reference ranges and are flagged in Vivid Coral.
                      </div>
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-bold shrink-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={alertOrderingDoctor}
                      onChange={(e) => setAlertOrderingDoctor(e.target.checked)}
                    />
                    <span>Send STAT Doctor Alert</span>
                  </label>
                </div>
              )}

              <div className="space-y-3">
                {selectedOrder.analytes.map((analyte) => {
                  const val = analyteValues[analyte.id] ?? '';
                  const isAbn = liveAbnormalAnalyteIds.has(analyte.id);
                  return (
                    <div
                      key={analyte.id}
                      className="rounded-xl border p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center transition-colors"
                      style={{
                        backgroundColor: isAbn ? '#FFF1F0' : 'var(--bg-subtle)',
                        borderColor: isAbn ? '#FF4D4F' : 'var(--border-default)',
                        color: isAbn ? '#CF1322' : 'var(--text-primary)',
                      }}
                    >
                      <div className="sm:col-span-5">
                        <div className="text-sm font-bold">{analyte.name}</div>
                        <div
                          className="text-xs font-mono mt-0.5"
                          style={{ color: isAbn ? '#CF1322' : 'var(--text-secondary)' }}
                        >
                          Ref Range: {analyte.minNormal} – {analyte.maxNormal} {analyte.unit}
                        </div>
                      </div>

                      <div className="sm:col-span-4">
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            step="any"
                            required
                            value={val}
                            onChange={(e) =>
                              setAnalyteValues((prev) => ({
                                ...prev,
                                [analyte.id]: e.target.value,
                              }))
                            }
                            placeholder={`Enter (${analyte.unit})`}
                            aria-label={analyte.name}
                            className="w-full h-10 px-3 rounded-lg border text-sm font-mono font-bold clinic-focus"
                            style={{
                              backgroundColor: '#FFFFFF',
                              borderColor: isAbn ? '#FF4D4F' : 'var(--border-default)',
                              color: isAbn ? '#CF1322' : '#0B1B36',
                            }}
                          />
                          <span className="text-xs font-mono shrink-0">{analyte.unit}</span>
                        </div>
                      </div>

                      <div className="sm:col-span-3 flex sm:justify-end">
                        {isAbn ? (
                          <span
                            className="status-badge"
                            style={{
                              backgroundColor: '#FFFFFF',
                              color: '#CF1322',
                              border: '1px solid #FF4D4F',
                            }}
                          >
                            <span className="status-badge-dot" style={{ backgroundColor: '#FF4D4F' }} />
                            <span>ABNORMAL</span>
                          </span>
                        ) : val.trim() ? (
                          <SemanticBadge label="In Range" tone="success" />
                        ) : (
                          <SemanticBadge label="Awaiting Entry" tone="warning" />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {selectedOrder.doctorAlertSentAt
                    ? `Doctor alert dispatched at ${selectedOrder.doctorAlertSentAt} by ${selectedOrder.doctorAlertSentBy}`
                    : 'Values outside reference ranges automatically flag ABNORMAL.'}
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-white inline-flex items-center gap-2 clinic-focus"
                  style={{ backgroundColor: hasAnyLiveAbnormal ? '#FF4D4F' : '#1668DC' }}
                >
                  {hasAnyLiveAbnormal ? (
                    <AlertTriangle className="w-4 h-4" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>
                    {saving
                      ? 'Releasing Results...'
                      : hasAnyLiveAbnormal
                        ? 'Release ABNORMAL Report & Alert Doctor'
                        : 'Verify & Release Lab Results'}
                  </span>
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSubmitRadiology} className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-bold" style={{ color: '#007A99' }}>
                <ScanLine className="w-4 h-4" />
                <span>Radiology Interpretation & DICOM / PDF Attachment Panel</span>
              </div>

              <label className="block text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                Imaging Interpretation Notes
                <textarea
                  rows={4}
                  required
                  value={radNotes}
                  onChange={(e) => setRadNotes(e.target.value)}
                  placeholder="Document radiographic findings, anatomical landmarks, and interval comparisons..."
                  className="mt-1.5 w-full p-3 rounded-xl border text-xs sm:text-sm clinic-focus"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                  }}
                />
              </label>

              <label className="block text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                Diagnostic Impression
                <input
                  type="text"
                  required
                  value={radImpression}
                  onChange={(e) => setRadImpression(e.target.value)}
                  placeholder="e.g., Resolving right lower lobe pneumonia; no acute effusion."
                  className="mt-1.5 w-full h-10 px-3 rounded-xl border text-xs sm:text-sm clinic-focus"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                  }}
                />
              </label>

              {/* PDF / DICOM Attachment Upload */}
              <div
                className="rounded-xl border p-4 space-y-3"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-default)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold inline-flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
                    <Paperclip className="w-3.5 h-3.5" style={{ color: '#1668DC' }} />
                    <span>PDF / DICOM Study Attachment (Firebase Storage)</span>
                  </span>
                </div>

                <label
                  className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-dashed cursor-pointer text-xs font-semibold clinic-focus"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: '#1668DC',
                    color: '#1668DC',
                  }}
                >
                  <Upload className="w-4 h-4" />
                  <span>Upload .PDF or .DCM (DICOM) Imaging File</span>
                  <input
                    type="file"
                    accept=".pdf,.dcm,.dicom,.png,.jpg"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </label>

                {radAttachment && (
                  <div
                    className="rounded-lg border px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    style={{
                      backgroundColor: '#ECFDF3',
                      borderColor: '#16A34A',
                      color: '#15803D',
                    }}
                  >
                    <span className="inline-flex items-center gap-2 font-semibold truncate">
                      <FileText className="w-4 h-4 shrink-0" />
                      <span>
                        {radAttachment.fileName} ({radAttachment.fileType} · {radAttachment.sizeLabel})
                      </span>
                    </span>
                    <SemanticBadge label={`Attached ${radAttachment.uploadedAt}`} tone="success" />
                  </div>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-white inline-flex items-center gap-2 clinic-focus"
                  style={{ backgroundColor: '#1668DC' }}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{saving ? 'Saving Study...' : 'Release Radiology Report'}</span>
                </button>
              </div>
            </form>
          )}
        </section>
      </div>

      <SpecimenBarcodeModal
        open={Boolean(barcodeOrder)}
        order={barcodeOrder}
        onClose={() => setBarcodeOrder(null)}
      />
    </div>
  );
};

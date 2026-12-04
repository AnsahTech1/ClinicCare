import React, { useEffect, useState } from 'react';
import { BellRing, Clock, FlaskConical, Send, X } from 'lucide-react';
import { SemanticBadge } from './SemanticBadge';
import {
  DIAGNOSTIC_ORDER_CATALOG,
  fetchOnCallSpecialists,
  submitSpecialistEscalation,
  type ClinicalEncounter,
  type OnCallSpecialistProfile,
  type SpecialistReferral,
  type TriageAcuity,
} from '../services/dataService';

interface SpecialistEscalationModalProps {
  open: boolean;
  encounter: ClinicalEncounter | null;
  referringDoctor: string;
  onClose: () => void;
  onEscalated: (referral: SpecialistReferral) => void;
}

export const SpecialistEscalationModal: React.FC<SpecialistEscalationModalProps> = ({
  open,
  encounter,
  referringDoctor,
  onClose,
  onEscalated,
}) => {
  const [specialists, setSpecialists] = useState<OnCallSpecialistProfile[]>([]);
  const [selectedSpecialistId, setSelectedSpecialistId] = useState<string>('spc-cardio-1');
  const [acuity, setAcuity] = useState<TriageAcuity>('URGENT');
  const [referralReason, setReferralReason] = useState('');
  const [attachedDiagnostics, setAttachedDiagnostics] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !encounter) return;
    setAcuity(encounter.acuity ?? 'URGENT');
    setReferralReason(
      encounter.chiefComplaint
        ? `Escalating ${encounter.patientName} (${encounter.ageYears}y ${encounter.biologicalSex}): ${encounter.chiefComplaint}.`
        : ''
    );
    const existingOrders = encounter.diagnosticOrders.map((o) => o.testName);
    setAttachedDiagnostics(
      existingOrders.length > 0
        ? Array.from(new Set(existingOrders))
        : ['12-Lead Electrocardiogram (ECG)', 'Complete Blood Count (CBC)']
    );
    setError(null);

    fetchOnCallSpecialists().then((list) => {
      setSpecialists(list);
      if (encounter.highRiskMaternity) {
        const obgyn = list.find((s) => s.id === 'spc-obgyn-1');
        if (obgyn) setSelectedSpecialistId(obgyn.id);
      } else if (list.length > 0) {
        setSelectedSpecialistId(list[0].id);
      }
    });
  }, [open, encounter]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !encounter) return null;

  const toggleDiagnostic = (testName: string) => {
    setAttachedDiagnostics((prev) =>
      prev.includes(testName) ? prev.filter((item) => item !== testName) : [...prev, testName]
    );
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const referral = await submitSpecialistEscalation({
        encounter,
        targetSpecialistId: selectedSpecialistId,
        acuity,
        referralReason,
        attachedDiagnostics,
        referringDoctor,
      });
      onEscalated(referral);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit specialist escalation.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="escalation-modal-title"
    >
      <div
        className="fixed inset-0"
        style={{ backgroundColor: 'rgba(8, 15, 30, 0.62)' }}
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        className="relative z-10 w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-xl border"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-default)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div
          className="sticky top-0 z-10 px-6 py-4 border-b flex items-center justify-between gap-3"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-default)',
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
              style={{ backgroundColor: '#FFF1F0', color: '#CF1322' }}
            >
              <BellRing className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="escalation-modal-title"
                className="text-base font-bold truncate"
                style={{ color: 'var(--text-primary)' }}
              >
                Specialist Referral & On-Call Escalation
              </h2>
              <p className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
                Patient: {encounter.patientName} ({encounter.mrnOrTempId}) · Referring: {referringDoctor}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg border flex items-center justify-center clinic-focus shrink-0"
            style={{
              borderColor: 'var(--border-default)',
              color: 'var(--text-primary)',
            }}
            aria-label="Close escalation modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-lg border text-xs font-semibold"
              style={{
                backgroundColor: '#FFF1F0',
                borderColor: '#FF4D4F',
                color: '#CF1322',
              }}
            >
              {error}
            </div>
          )}

          {/* Active Primary & Backup On-Call Specialists with SLA Timers */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                Active On-Call Specialists (Primary & Backup)
              </span>
              <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Select target clinician for internal referral
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {specialists.map((spec) => {
                const selected = selectedSpecialistId === spec.id;
                return (
                  <button
                    key={spec.id}
                    type="button"
                    onClick={() => setSelectedSpecialistId(spec.id)}
                    className="text-left p-3.5 rounded-xl border transition-colors clinic-focus space-y-2"
                    style={{
                      backgroundColor: selected ? 'var(--bg-subtle)' : 'var(--bg-surface)',
                      borderColor: selected ? '#1668DC' : 'var(--border-default)',
                      boxShadow: selected ? '0 0 0 1px #1668DC' : 'none',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <SemanticBadge
                        label={`${spec.tier} On-Call`}
                        tone={spec.tier === 'Primary' ? 'info' : 'warning'}
                      />
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold"
                        style={{
                          backgroundColor: spec.remainingSlaMinutes <= 12 ? '#FFF1F0' : '#ECFDF3',
                          color: spec.remainingSlaMinutes <= 12 ? '#CF1322' : '#15803D',
                        }}
                      >
                        <Clock className="w-3 h-3" />
                        <span>SLA {spec.remainingSlaMinutes}m / {spec.slaMinutes}m</span>
                      </span>
                    </div>
                    <div>
                      <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                        {spec.fullName}
                      </div>
                      <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                        {spec.specialty} · {spec.location}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Escalation Priority */}
          <div className="space-y-2">
            <span className="block text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
              Escalation Urgency
            </span>
            <div className="flex flex-wrap gap-2">
              {(['ROUTINE', 'URGENT', 'EMERGENCY'] as TriageAcuity[]).map((level) => {
                const active = acuity === level;
                const tone =
                  level === 'EMERGENCY' ? 'danger' : level === 'URGENT' ? 'warning' : 'success';
                return (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setAcuity(level)}
                    className="px-3 py-2 rounded-lg border flex items-center gap-2 transition-colors clinic-focus"
                    style={{
                      backgroundColor: active ? 'var(--bg-subtle)' : 'var(--bg-surface)',
                      borderColor: active ? '#1668DC' : 'var(--border-default)',
                    }}
                  >
                    <SemanticBadge label={level} tone={tone} />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Referral Reason */}
          <div className="space-y-1.5">
            <label
              htmlFor="escalation-reason"
              className="block text-xs font-bold"
              style={{ color: 'var(--text-primary)' }}
            >
              Clinical Referral Summary & Question
            </label>
            <textarea
              id="escalation-reason"
              rows={3}
              required
              value={referralReason}
              onChange={(e) => setReferralReason(e.target.value)}
              placeholder="Summarize clinical findings, current vitals, and specific specialist action requested..."
              className="w-full p-3 rounded-lg border text-sm clinic-focus"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-default)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          {/* Attach Baseline Diagnostic Orders */}
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
              <FlaskConical className="w-4 h-4" style={{ color: '#1668DC' }} />
              <span>Attach Baseline Diagnostic Orders</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {DIAGNOSTIC_ORDER_CATALOG.map((item) => {
                const checked = attachedDiagnostics.includes(item.testName);
                return (
                  <label
                    key={item.testName}
                    className="p-2.5 rounded-lg border flex items-center justify-between gap-2 text-xs cursor-pointer"
                    style={{
                      backgroundColor: checked ? 'var(--bg-subtle)' : 'var(--bg-surface)',
                      borderColor: checked ? '#1668DC' : 'var(--border-default)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDiagnostic(item.testName)}
                        className="rounded"
                      />
                      <span className="truncate font-medium">{item.testName}</span>
                    </span>
                    <span
                      className="text-[10px] font-mono font-semibold shrink-0"
                      style={{
                        color: item.defaultPriority === 'STAT' ? '#CF1322' : 'var(--text-secondary)',
                      }}
                    >
                      {item.defaultPriority}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-end gap-3 border-t" style={{ borderColor: 'var(--border-default)' }}>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border text-xs font-semibold clinic-focus"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-default)',
                color: 'var(--text-primary)',
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-2 clinic-focus"
              style={{ backgroundColor: '#1668DC' }}
            >
              <Send className="w-3.5 h-3.5" />
              <span>{submitting ? 'Sending Referral...' : 'Submit Specialist Escalation'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

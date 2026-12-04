import React, { useEffect, useState } from 'react';
import { AlertTriangle, ShieldAlert, X } from 'lucide-react';
import type { InpatientChartRecord } from '../services/dataService';

interface BreakGlassOverrideModalProps {
  open: boolean;
  patient: InpatientChartRecord | null;
  nurseName: string;
  nurseId: string;
  assignedWard: string;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}

const QUICK_EMERGENCY_REASONS = [
  'Code Blue / Acute cardiopulmonary distress requiring immediate bedside intervention.',
  'Severe anaphylaxis risk — urgent allergy & MAR verification prior to STAT medication.',
  'Acute hemorrhage / hemodynamic instability while assigned ward nurse is scrubbed.',
];

export const BreakGlassOverrideModal: React.FC<BreakGlassOverrideModalProps> = ({
  open,
  patient,
  nurseName,
  nurseId,
  assignedWard,
  submitting,
  error,
  onClose,
  onConfirm,
}) => {
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (!open) return;
    setReason('');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !patient) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="break-glass-title"
    >
      <div
        className="fixed inset-0"
        style={{ backgroundColor: 'rgba(8, 15, 30, 0.65)' }}
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        className="relative z-10 w-full max-w-xl rounded-xl border overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: '#FF4D4F',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        {/* Coral Emergency Header */}
        <div
          className="px-5 py-4 border-b flex items-center justify-between gap-3"
          style={{
            backgroundColor: '#FFF1F0',
            borderColor: '#FF4D4F',
            color: '#CF1322',
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldAlert className="w-5 h-5 shrink-0" style={{ color: '#FF4D4F' }} />
            <div>
              <h2 id="break-glass-title" className="text-base font-bold leading-tight">
                Break-Glass Emergency Ward Override
              </h2>
              <p className="text-xs opacity-90">
                Cross-ward chart access triggers an immutable high-priority security audit entry.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg border flex items-center justify-center clinic-focus"
            style={{
              backgroundColor: '#FFFFFF',
              borderColor: '#FF4D4F',
              color: '#CF1322',
            }}
            aria-label="Close Break-Glass modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onConfirm(reason);
          }}
          className="p-5 space-y-4"
        >
          {/* Context Summary */}
          <div
            className="rounded-xl border p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-default)',
            }}
          >
            <div>
              <div style={{ color: 'var(--text-secondary)' }}>Requesting Clinician</div>
              <div className="font-bold mt-0.5" style={{ color: 'var(--text-primary)' }}>
                {nurseName} ({nurseId})
              </div>
              <div className="text-[11px] mt-0.5" style={{ color: '#007A99' }}>
                Assigned Scope: {assignedWard}
              </div>
            </div>
            <div>
              <div style={{ color: 'var(--text-secondary)' }}>Restricted Target Chart</div>
              <div className="font-bold mt-0.5" style={{ color: 'var(--text-primary)' }}>
                {patient.fullName} ({patient.mrn})
              </div>
              <div className="text-[11px] font-semibold mt-0.5" style={{ color: '#CF1322' }}>
                Target Ward: {patient.ward} · Bed {patient.bedCode}
              </div>
            </div>
          </div>

          {/* Quick Emergency Reason Presets */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Quick Clinical Emergency Templates
            </div>
            <div className="flex flex-col gap-1.5">
              {QUICK_EMERGENCY_REASONS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReason(preset)}
                  className="text-left px-3 py-2 rounded-lg border text-xs transition-colors clinic-focus"
                  style={{
                    backgroundColor: reason === preset ? '#FFF1F0' : 'var(--bg-subtle)',
                    borderColor: reason === preset ? '#FF4D4F' : 'var(--border-default)',
                    color: reason === preset ? '#CF1322' : 'var(--text-primary)',
                  }}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {/* Mandatory Clinical Reason Input */}
          <div>
            <label
              htmlFor="break-glass-reason-input"
              className="block text-xs font-bold mb-1.5"
              style={{ color: 'var(--text-primary)' }}
            >
              Mandatory Clinical Emergency Justification *
            </label>
            <textarea
              id="break-glass-reason-input"
              rows={3}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Document the urgent clinical necessity for overriding demographic ward-lock (min. 10 characters)..."
              className="w-full p-3 rounded-xl border text-xs sm:text-sm clinic-focus"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-default)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border p-3 flex items-center gap-2 text-xs font-semibold"
              style={{
                backgroundColor: '#FFF1F0',
                borderColor: '#FF4D4F',
                color: '#CF1322',
              }}
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-xl border text-xs font-semibold clinic-focus"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-default)',
                color: 'var(--text-primary)',
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || reason.trim().length < 10}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold text-white inline-flex items-center gap-2 clinic-focus ${
                submitting || reason.trim().length < 10 ? 'opacity-60 cursor-not-allowed' : ''
              }`}
              style={{ backgroundColor: '#FF4D4F' }}
            >
              <ShieldAlert className="w-4 h-4" />
              <span>
                {submitting
                  ? 'Logging Audit & Unlocking...'
                  : 'Confirm Break-Glass Override & Log Audit'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

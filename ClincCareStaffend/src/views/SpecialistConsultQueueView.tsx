import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FlaskConical,
  Scissors,
  Stethoscope,
} from 'lucide-react';
import { SemanticBadge } from '../components/SemanticBadge';
import { useSession } from '../context/SessionContext';
import {
  acceptSpecialistReferral,
  authorizeSurgicalBooking,
  fetchOnCallSpecialists,
  saveSpecialistCoManagementPlan,
  subscribeSpecialistReferrals,
  type OnCallSpecialistProfile,
  type SpecialistReferral,
  type SpecialistReferralStatus,
} from '../services/dataService';

function getReferralStatusTone(
  status: SpecialistReferralStatus
): 'warning' | 'info' | 'success' | 'danger' {
  if (status === 'Pending') return 'warning';
  if (status === 'Accepted') return 'info';
  if (status === 'Co-Managing') return 'success';
  return 'danger';
}

export const SpecialistConsultQueueView: React.FC = () => {
  const { activeSession } = useSession();

  const [specialists, setSpecialists] = useState<OnCallSpecialistProfile[]>([]);
  const [referrals, setReferrals] = useState<SpecialistReferral[]>([]);
  const [selectedReferralId, setSelectedReferralId] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | SpecialistReferralStatus>('all');
  const [loading, setLoading] = useState(true);

  // Specialist action inputs
  const [coManageNote, setCoManageNote] = useState('');
  const [procedureName, setProcedureName] = useState('');
  const [surgicalPriority, setSurgicalPriority] = useState<'Elective' | 'Urgent' | 'Emergency STAT'>(
    'Urgent'
  );
  const [theaterSlot, setTheaterSlot] = useState('OR Suite 2 · Today 14:30');
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'danger';
    message: string;
  } | null>(null);

  useEffect(() => {
    setLoading(true);
    fetchOnCallSpecialists()
      .then(setSpecialists)
      .catch(() => setSpecialists([]));

    const unsub = subscribeSpecialistReferrals(
      (refs) => {
        setReferrals(refs);
        setSelectedReferralId((prev) =>
          refs.some((r) => r.id === prev) ? prev : refs[0]?.id ?? ''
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

  const filteredReferrals = useMemo(() => {
    if (statusFilter === 'all') return referrals;
    return referrals.filter((r) => r.status === statusFilter);
  }, [referrals, statusFilter]);

  const selectedReferral = useMemo(
    () =>
      referrals.find((r) => r.id === selectedReferralId) ?? filteredReferrals[0] ?? null,
    [referrals, filteredReferrals, selectedReferralId]
  );

  useEffect(() => {
    if (!selectedReferral) return;
    setCoManageNote(selectedReferral.coManagementPlan ?? '');
    setProcedureName(selectedReferral.surgicalAuthorization?.procedureName ?? '');
    setSurgicalPriority(selectedReferral.surgicalAuthorization?.priority ?? 'Urgent');
    setTheaterSlot(selectedReferral.surgicalAuthorization?.theaterSlot ?? 'OR Suite 2 · Today 14:30');
    setFeedback(null);
  }, [selectedReferral?.id]);

  const replaceReferral = (updated: SpecialistReferral) => {
    setReferrals((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
  };

  const handleAccept = async () => {
    if (!selectedReferral) return;
    const updated = await acceptSpecialistReferral(selectedReferral.id);
    replaceReferral(updated);
    setFeedback({
      tone: 'success',
      message: `Referral ${updated.id} accepted within SLA (${updated.acceptedAt}).`,
    });
  };

  const handleSaveCoManagement = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedReferral) return;
    try {
      const updated = await saveSpecialistCoManagementPlan(selectedReferral.id, coManageNote);
      replaceReferral(updated);
      setFeedback({
        tone: 'success',
        message: `Inpatient co-management plan saved for ${updated.patientName}.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err instanceof Error ? err.message : 'Unable to save co-management plan.',
      });
    }
  };

  const handleAuthorizeSurgery = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedReferral) return;
    try {
      const updated = await authorizeSurgicalBooking(
        selectedReferral.id,
        procedureName,
        surgicalPriority,
        theaterSlot,
        activeSession.displayName
      );
      replaceReferral(updated);
      setFeedback({
        tone: 'success',
        message: `Surgical booking authorized (${updated.surgicalAuthorization?.procedureName}) for ${updated.patientName}.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err instanceof Error ? err.message : 'Unable to authorize surgical booking.',
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* On-Call Roster & SLA Timer Strip */}
      <section className="clinic-surface rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div
              className="flex flex-wrap items-center gap-2 text-xs font-medium"
              style={{ color: 'var(--text-secondary)' }}
            >
              <span>Specialist On-Call Console</span>
              <span aria-hidden="true">·</span>
              <span>{activeSession.displayName}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
              Specialist Consult Queue & On-Call Escalations
            </h1>
          </div>

          <SemanticBadge
            label={`${referrals.filter((r) => r.status === 'Pending').length} Pending SLA`}
            tone="danger"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {specialists.map((spec) => (
            <div
              key={spec.id}
              className="p-3.5 rounded-xl border space-y-1.5"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-default)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <SemanticBadge
                  label={spec.tier}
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
                  <span>SLA {spec.remainingSlaMinutes}m</span>
                </span>
              </div>
              <div className="text-sm font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                {spec.fullName}
              </div>
              <div className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
                {spec.specialty}
              </div>
            </div>
          ))}
        </div>
      </section>

      {feedback && (
        <div
          role="status"
          className="p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2"
          style={{
            backgroundColor: feedback.tone === 'success' ? '#ECFDF3' : '#FFF1F0',
            borderColor: feedback.tone === 'success' ? '#16A34A' : '#FF4D4F',
            color: feedback.tone === 'success' ? '#15803D' : '#CF1322',
          }}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Main Split: Referral Queue (5 cols) + Specialist Action Desk (7 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-5 clinic-surface rounded-xl overflow-hidden">
          <div
            className="p-5 border-b space-y-3"
            style={{ borderColor: 'var(--border-default)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                Incoming Escalations
              </h2>
              <span className="text-xs font-mono" style={{ color: 'var(--text-secondary)' }}>
                {filteredReferrals.length} total
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                ['all', 'Pending', 'Accepted', 'Co-Managing', 'Surgery Authorized'] as const
              ).map((tab) => {
                const active = statusFilter === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setStatusFilter(tab)}
                    className="px-2.5 py-1 rounded-md border text-[11px] font-semibold whitespace-nowrap clinic-focus"
                    style={{
                      backgroundColor: active ? '#1668DC' : 'var(--bg-subtle)',
                      borderColor: active ? '#1668DC' : 'var(--border-default)',
                      color: active ? '#FFFFFF' : 'var(--text-secondary)',
                    }}
                  >
                    {tab === 'all' ? 'All' : tab}
                  </button>
                );
              })}
            </div>
          </div>

          {loading ? (
            <div className="p-6 text-xs" style={{ color: 'var(--text-secondary)' }}>
              Loading specialist referrals...
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--border-default)' }}>
              {filteredReferrals.map((ref) => {
                const selected = selectedReferral?.id === ref.id;
                return (
                  <button
                    key={ref.id}
                    type="button"
                    onClick={() => setSelectedReferralId(ref.id)}
                    className="w-full text-left p-4 space-y-2 transition-colors clinic-focus"
                    style={{
                      backgroundColor: selected ? 'var(--bg-subtle)' : 'var(--bg-surface)',
                      borderColor: 'var(--border-default)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono font-semibold" style={{ color: '#1668DC' }}>
                        {ref.id} · {ref.mrnOrTempId}
                      </span>
                      <SemanticBadge label={ref.status} tone={getReferralStatusTone(ref.status)} />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                        {ref.patientName} ({ref.ageYears}y {ref.biologicalSex[0]})
                      </span>
                      <SemanticBadge
                        label={ref.acuity}
                        tone={
                          ref.acuity === 'EMERGENCY'
                            ? 'danger'
                            : ref.acuity === 'URGENT'
                              ? 'warning'
                              : 'success'
                        }
                      />
                    </div>
                    <p className="text-xs line-clamp-2" style={{ color: 'var(--text-secondary)' }}>
                      {ref.referralReason}
                    </p>
                    <div className="text-[11px] font-mono" style={{ color: 'var(--text-secondary)' }}>
                      To: {ref.targetSpecialistName} ({ref.tier}) · SLA {ref.slaRemainingMinutes}m
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Specialist Action Console */}
        <section className="xl:col-span-7 clinic-surface rounded-xl p-6 space-y-5">
          {selectedReferral ? (
            <>
              <div
                className="pb-4 border-b flex flex-wrap items-start justify-between gap-3"
                style={{ borderColor: 'var(--border-default)' }}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                      {selectedReferral.patientName}
                    </h2>
                    <span className="text-xs font-mono" style={{ color: '#1668DC' }}>
                      {selectedReferral.mrnOrTempId}
                    </span>
                    <SemanticBadge
                      label={selectedReferral.status}
                      tone={getReferralStatusTone(selectedReferral.status)}
                    />
                  </div>
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Referred by {selectedReferral.referringDoctor} at {selectedReferral.submittedAt} ·
                    Assigned to {selectedReferral.targetSpecialistName} ({selectedReferral.tier} On-Call)
                  </p>
                </div>

                {selectedReferral.status === 'Pending' && (
                  <button
                    type="button"
                    onClick={handleAccept}
                    className="px-4 py-2 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-2 whitespace-nowrap shrink-0 clinic-focus"
                    style={{ backgroundColor: '#1668DC' }}
                  >
                    <ClipboardCheck className="w-4 h-4" />
                    <span>Accept Referral</span>
                  </button>
                )}
              </div>

              {/* Referral Context + Attached Diagnostics + Vitals Snapshot */}
              <div className="space-y-3">
                <div
                  className="p-4 rounded-xl border space-y-2"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-default)',
                  }}
                >
                  <div className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                    Referral Summary
                  </div>
                  <p className="text-sm" style={{ color: 'var(--text-primary)' }}>
                    {selectedReferral.referralReason}
                  </p>
                  {selectedReferral.triageVitalsSnapshot && (
                    <div className="pt-1 text-xs font-mono" style={{ color: 'var(--text-secondary)' }}>
                      Vitals: BP {selectedReferral.triageVitalsSnapshot.bloodPressure} · HR{' '}
                      {selectedReferral.triageVitalsSnapshot.pulseBpm} bpm · SpO2{' '}
                      {selectedReferral.triageVitalsSnapshot.spo2Percent}% · Temp{' '}
                      {selectedReferral.triageVitalsSnapshot.temperatureC}°C
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                    <FlaskConical className="w-3.5 h-3.5" style={{ color: '#1668DC' }} />
                    <span>Attached Baseline Diagnostic Orders</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selectedReferral.attachedDiagnostics.map((diag) => (
                      <span
                        key={diag}
                        className="px-2.5 py-1 rounded-md border text-xs font-medium"
                        style={{
                          backgroundColor: 'var(--bg-subtle)',
                          borderColor: 'var(--border-default)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        {diag}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Co-Manage Inpatient Plan */}
              <form
                onSubmit={handleSaveCoManagement}
                className="p-4 rounded-xl border space-y-3"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-default)',
                }}
              >
                <div className="flex items-center gap-2 text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                  <Stethoscope className="w-4 h-4" style={{ color: '#1668DC' }} />
                  <span>Co-Manage Inpatient Plan</span>
                </div>
                <textarea
                  rows={2}
                  value={coManageNote}
                  onChange={(e) => setCoManageNote(e.target.value)}
                  placeholder="Enter specialist inpatient directives, telemetry orders, or medication titration plan..."
                  className="w-full p-3 rounded-lg border text-xs clinic-focus"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                  }}
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg text-xs font-semibold text-white clinic-focus"
                    style={{ backgroundColor: '#1668DC' }}
                  >
                    Save Co-Management Plan
                  </button>
                </div>
              </form>

              {/* Authorize Surgical Booking */}
              <form
                onSubmit={handleAuthorizeSurgery}
                className="p-4 rounded-xl border space-y-3"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: selectedReferral.surgicalAuthorization
                    ? '#FF4D4F'
                    : 'var(--border-default)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                    <Scissors className="w-4 h-4" style={{ color: '#FF4D4F' }} />
                    <span>Authorize Surgical Booking</span>
                  </div>
                  {selectedReferral.surgicalAuthorization && (
                    <SemanticBadge label="Surgery Authorized" tone="danger" />
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    value={procedureName}
                    onChange={(e) => setProcedureName(e.target.value)}
                    placeholder="Procedure name (e.g. Emergency Cesarean / Laparoscopy)"
                    aria-label="Surgical Procedure Name"
                    className="sm:col-span-2 h-10 px-3 rounded-lg border text-xs clinic-focus"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-default)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <select
                    value={surgicalPriority}
                    onChange={(e) =>
                      setSurgicalPriority(
                        e.target.value as 'Elective' | 'Urgent' | 'Emergency STAT'
                      )
                    }
                    aria-label="Surgical Priority"
                    className="h-10 px-3 rounded-lg border text-xs clinic-focus"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-default)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="Elective">Elective</option>
                    <option value="Urgent">Urgent</option>
                    <option value="Emergency STAT">Emergency STAT</option>
                  </select>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <input
                    type="text"
                    required
                    value={theaterSlot}
                    onChange={(e) => setTheaterSlot(e.target.value)}
                    aria-label="Operating Theater Slot"
                    className="flex-1 h-10 px-3 rounded-lg border text-xs font-mono clinic-focus"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-default)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="submit"
                    className="h-10 px-4 rounded-lg text-xs font-semibold text-white whitespace-nowrap shrink-0 clinic-focus"
                    style={{ backgroundColor: '#1668DC' }}
                  >
                    Authorize Surgical Booking
                  </button>
                </div>
              </form>
            </>
          ) : (
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              No referrals match the selected status filter.
            </p>
          )}
        </section>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BedDouble,
  CheckCircle2,
  Clock,
  FileSignature,
  ShieldAlert,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import type { AcuityLevel, SpecialistReferral } from '../../types/opd.ts';
import { AcuityBadge } from '../StatusIndicators.tsx';

export const ReferralsView: React.FC = () => {
  const {
    lang,
    t,
    referrals,
    consultations,
    appointments,
    specialties,
    activeStaff,
    isOffline,
    apiFetch,
    refreshClinicDashboard,
    logRecordOpen,
  } = useApp();

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [selectedRef, setSelectedRef] = useState<SpecialistReferral | null>(null);
  const [declineReason, setDeclineReason] = useState('');
  const [signOffNote, setSignOffNote] = useState('');
  const [reassignTarget, setReassignTarget] = useState('Specialty Clinic Queue Fallback');
  const [reassignNote, setReassignNote] = useState('');
  const [reassignConfirm, setReassignConfirm] = useState(false);

  // New standalone referral form
  const [newOpen, setNewOpen] = useState(false);
  const [newConId, setNewConId] = useState('');
  const [newSpecialty, setNewSpecialty] = useState('General Surgery');
  const [newReason, setNewReason] = useState('');
  const [newDiag, setNewDiag] = useState('');
  const [newDiagRefs, setNewDiagRefs] = useState('');
  const [newUrgency, setNewUrgency] = useState<AcuityLevel>('URGENT');
  const [newSurgical, setNewSurgical] = useState(true);
  const [newTimeoutSec, setNewTimeoutSec] = useState('20');

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (selectedRef) {
      const updated = referrals.find((r) => r.id === selectedRef.id);
      if (updated) setSelectedRef(updated);
    } else if (referrals.length > 0) {
      setSelectedRef(referrals[0]);
    }
  }, [referrals, selectedRef]);

  const handleRespond = async (action: 'ACCEPT' | 'DECLINE' | 'COMPLETE') => {
    if (!selectedRef) return;
    setMsg(null);
    setBusy(true);
    try {
      await apiFetch(`/api/clinic/referrals/${selectedRef.id}/respond`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          declineReason: action === 'DECLINE' ? declineReason : undefined,
          approvalAuditNote: action === 'COMPLETE' ? signOffNote : undefined,
        }),
      });
      await refreshClinicDashboard();
      setDeclineReason('');
      setSignOffNote('');
      setMsg({ type: 'ok', text: `Referral ${selectedRef.id} updated (${action}).` });
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Unable to update referral.' });
    } finally {
      setBusy(false);
    }
  };

  const handleManualReassign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRef) return;
    setMsg(null);
    setBusy(true);
    try {
      await apiFetch(`/api/clinic/referrals/${selectedRef.id}/reassign`, {
        method: 'POST',
        body: JSON.stringify({
          confirmedByClinician: reassignConfirm,
          targetName: reassignTarget,
          note: reassignNote,
        }),
      });
      await refreshClinicDashboard();
      setReassignConfirm(false);
      setReassignNote('');
      setMsg({ type: 'ok', text: 'Clinician-confirmed reassignment completed.' });
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Reassignment failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    const con = consultations.find((c) => c.id === newConId) ?? consultations[0];
    if (!con) return;
    setMsg(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ referral: SpecialistReferral }>('/api/clinic/referrals', {
        method: 'POST',
        body: JSON.stringify({
          consultationId: con.id,
          appointmentId: con.appointmentId,
          specialty: newSpecialty,
          reason: newReason,
          urgency: newUrgency,
          provisionalDiagnosis: newDiag || con.provisionalDiagnosis || 'Pending specialist review',
          diagnosticOrderRefs: newDiagRefs,
          isSurgicalBooking: newSurgical,
          requiresHighRiskApproval: newSurgical,
          timeoutSeconds: Number(newTimeoutSec),
        }),
      });
      await refreshClinicDashboard();
      setNewOpen(false);
      setSelectedRef(res.referral);
      setMsg({ type: 'ok', text: `Referral ${res.referral.id} created (${res.referral.routingMode}).` });
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed to create referral.' });
    } finally {
      setBusy(false);
    }
  };

  const remainingSeconds = selectedRef
    ? Math.floor((new Date(selectedRef.expiresAt).getTime() - nowMs) / 1000)
    : 0;
  const isExpired =
    selectedRef?.status === 'PENDING_SPECIALIST' && remainingSeconds <= 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">{t('referralsTitle')}</h1>
          <p className="text-sm text-[#526484] dark:text-[#9AB0D4]">
            Track 1 On-Call Lookup Adapter · Configurable timeout alerts without automatic reassignment.
          </p>
        </div>

        <button
          type="button"
          disabled={isOffline || consultations.length === 0}
          onClick={() => {
            setNewConId(consultations[0]?.id || '');
            setNewOpen(!newOpen);
          }}
          className="min-h-[44px] px-4 rounded-lg bg-[#1668DC] hover:bg-[#1D74F5] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
        >
          {t('createReferral')}
        </button>
      </div>

      {msg && (
        <div
          className={`rounded-lg p-3.5 text-sm border ${
            msg.type === 'ok'
              ? 'bg-[#ECFDF3] dark:bg-[#0D2E1B] border-[#BBF7D0] text-[#15803D] dark:text-[#4ADE80]'
              : 'bg-[#FFF1F0] dark:bg-[#3A1618] border-[#FFCCC7] text-[#CF1322] dark:text-[#FF7875]'
          }`}
        >
          {msg.text}
        </div>
      )}

      {newOpen && (
        <form
          onSubmit={handleCreateReferral}
          className="bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl p-5 space-y-3 text-sm"
        >
          <div className="font-bold">New Specialist Referral (Track 1 On-Call Routing)</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={newConId}
              onChange={(e) => setNewConId(e.target.value)}
              className="min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A]"
            >
              {consultations.map((c) => {
                const appt = appointments.find((a) => a.id === c.appointmentId);
                return (
                  <option key={c.id} value={c.id}>
                    {appt?.patientName || c.mrnRef || c.id} ({c.id})
                  </option>
                );
              })}
            </select>
            <select
              value={newSpecialty}
              onChange={(e) => setNewSpecialty(e.target.value)}
              className="min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A]"
            >
              {specialties.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              value={newTimeoutSec}
              onChange={(e) => setNewTimeoutSec(e.target.value)}
              className="min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A]"
            >
              <option value="15">15 sec timeout (Fast alert test)</option>
              <option value="300">5 min timeout</option>
              <option value="900">15 min timeout</option>
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              placeholder="Provisional diagnosis"
              value={newDiag}
              onChange={(e) => setNewDiag(e.target.value)}
              className="min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A]"
            />
            <input
              type="text"
              required
              placeholder="Reason for referral"
              value={newReason}
              onChange={(e) => setNewReason(e.target.value)}
              className="min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A]"
            />
            <input
              type="text"
              placeholder="Track 4 Diagnostic Ref (optional)"
              value={newDiagRefs}
              onChange={(e) => setNewDiagRefs(e.target.value)}
              className="min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] font-mono text-xs"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={newSurgical}
                onChange={(e) => setNewSurgical(e.target.checked)}
              />
              <span>Surgical Booking / High-Risk Plan (requires Specialist Sign-Off)</span>
            </label>
            <div className="flex gap-2">
              <select
                value={newUrgency}
                onChange={(e) => setNewUrgency(e.target.value as AcuityLevel)}
                className="min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-xs"
              >
                <option value="ROUTINE">ROUTINE</option>
                <option value="URGENT">URGENT</option>
                <option value="EMERGENCY">EMERGENCY</option>
              </select>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[44px] px-5 rounded-lg bg-[#1668DC] text-white text-xs font-semibold cursor-pointer"
              >
                Route Referral
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-5 bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl divide-y divide-[#D6E4FF] dark:divide-[#223866]">
          {referrals.length === 0 ? (
            <div className="p-6 text-center text-sm text-[#526484] dark:text-[#9AB0D4]">
              No specialist referrals created yet.
            </div>
          ) : (
            referrals.map((r) => {
              const secLeft = Math.floor((new Date(r.expiresAt).getTime() - nowMs) / 1000);
              const expired = r.status === 'PENDING_SPECIALIST' && secLeft <= 0;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setSelectedRef(r);
                    logRecordOpen('SPECIALIST_REFERRAL', r.id);
                  }}
                  className={`w-full text-left p-4 space-y-1.5 cursor-pointer hover:bg-[#F5F8FF] dark:hover:bg-[#17274A] ${
                    selectedRef?.id === r.id ? 'bg-[#F0F5FF] dark:bg-[#17274A]' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-xs text-[#1668DC] dark:text-[#60A5FA] tabular-nums">
                      {r.id} · {r.specialty}
                    </span>
                    <AcuityBadge acuity={r.urgency} lang={lang} />
                  </div>
                  <div className="font-semibold text-sm">{r.patientName}</div>
                  <div className="text-xs text-[#526484] dark:text-[#9AB0D4] flex flex-wrap gap-2">
                    <span>{r.status}</span>
                    <span>·</span>
                    <span>
                      {r.routingMode === 'SPECIALTY_CLINIC_QUEUE_FALLBACK'
                        ? 'Specialty Queue Fallback'
                        : r.assignedSpecialistName}
                    </span>
                  </div>
                  {expired && (
                    <div className="text-xs font-bold text-[#CF1322] dark:text-[#FF7875]">
                      TIMEOUT EXPIRED — Manual clinician review required
                    </div>
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Right Detail, Timeline & Specialist Sign-Off */}
        <div className="xl:col-span-7 bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl p-5 space-y-5">
          {!selectedRef ? (
            <div className="p-6 text-center text-sm text-[#526484] dark:text-[#9AB0D4]">
              Select a referral to review timeline, timeout alerts, or specialist sign-off.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#D6E4FF] dark:border-[#223866] pb-3">
                <div>
                  <div className="text-xs text-[#526484] dark:text-[#9AB0D4] tabular-nums">
                    {selectedRef.id} · {selectedRef.mrnRef || 'Temp ID'} · {selectedRef.specialty}
                  </div>
                  <h2 className="text-lg font-bold">{selectedRef.patientName}</h2>
                </div>
                <span className="px-3 py-1 rounded-md text-xs font-bold bg-[#F5F8FF] dark:bg-[#17274A] border border-[#D6E4FF] dark:border-[#223866]">
                  {selectedRef.status}
                </span>
              </div>

              {/* Timeout Countdown / Expired Alert (NO auto-reassignment) */}
              {selectedRef.status === 'PENDING_SPECIALIST' && (
                <div
                  className={`rounded-xl p-4 border text-sm space-y-2 ${
                    isExpired
                      ? 'bg-[#FFF1F0] dark:bg-[#3A1618] border-[#FFCCC7] dark:border-[#7A2729] text-[#CF1322] dark:text-[#FF7875]'
                      : 'bg-[#FFFBEB] dark:bg-[#332409] border-[#FDE68A] dark:border-[#785312] text-[#B45309] dark:text-[#FBBF24]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-bold">
                    <span className="flex items-center gap-2">
                      <Clock className="w-4 h-4" aria-hidden="true" />
                      <span>
                        {isExpired
                          ? t('timeoutExpiredAlert')
                          : `Specialist Response Countdown: ${Math.max(0, remainingSeconds)}s remaining`}
                      </span>
                    </span>
                  </div>

                  {isExpired && (
                    <form onSubmit={handleManualReassign} className="pt-2 border-t border-[#FFCCC7] dark:border-[#7A2729] space-y-2 text-xs text-[#0B1B36] dark:text-white">
                      <div className="font-semibold">Manual Reassignment (Clinician Confirmation Required):</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={reassignTarget}
                          onChange={(e) => setReassignTarget(e.target.value)}
                          className="min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-white dark:bg-[#101C36]"
                        />
                        <input
                          type="text"
                          required
                          placeholder="Reason for reassignment"
                          value={reassignNote}
                          onChange={(e) => setReassignNote(e.target.value)}
                          className="min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-white dark:bg-[#101C36]"
                        />
                      </div>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={reassignConfirm}
                          onChange={(e) => setReassignConfirm(e.target.checked)}
                          required
                        />
                        <span>I confirm manual clinical reassignment (automatic reassignment is disabled).</span>
                      </label>
                      <button
                        type="submit"
                        disabled={busy || isOffline}
                        className="min-h-[44px] px-4 rounded-lg bg-[#FF4D4F] text-white font-semibold cursor-pointer"
                      >
                        {t('reassignWithConfirm')}
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* Clinical Referral Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm bg-[#F5F8FF] dark:bg-[#17274A] p-4 rounded-xl border border-[#D6E4FF] dark:border-[#223866]">
                <div>
                  <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">Routing (Track 1 On-Call Adapter)</div>
                  <div className="font-semibold">
                    {selectedRef.routingMode === 'ON_CALL_SPECIALIST'
                      ? `On-Call: ${selectedRef.assignedSpecialistName}`
                      : `Specialty Queue Fallback (${selectedRef.assignedSpecialistName})`}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">Provisional Diagnosis</div>
                  <div className="font-semibold">{selectedRef.provisionalDiagnosis}</div>
                </div>
                <div className="sm:col-span-2">
                  <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">Referral Reason</div>
                  <div>{selectedRef.reason}</div>
                </div>
                {selectedRef.diagnosticOrderRefs && (
                  <div className="sm:col-span-2 text-xs font-mono">
                    Diagnostic Refs (Track 4): {selectedRef.diagnosticOrderRefs}
                  </div>
                )}
                {(selectedRef.requiresHighRiskApproval || selectedRef.isSurgicalBooking) && (
                  <div className="sm:col-span-2 text-xs font-bold text-[#B45309] dark:text-[#FBBF24]">
                    Surgical / High-Risk Clinical Plan — Mandatory Specialist Approval & Audit Sign-Off Required
                  </div>
                )}
              </div>

              {/* Status Timeline */}
              <div className="space-y-2">
                <div className="text-xs font-bold">Status Timeline</div>
                <div className="space-y-2">
                  {selectedRef.timeline.map((ev, i) => (
                    <div
                      key={i}
                      className="flex items-start justify-between gap-3 p-3 rounded-lg bg-[#F5F8FF] dark:bg-[#17274A] border border-[#D6E4FF] dark:border-[#223866] text-xs"
                    >
                      <div>
                        <span className="font-bold text-[#1668DC] dark:text-[#60A5FA]">{ev.status}</span> ·{' '}
                        <span>{ev.actor}</span>
                        <div className="text-[#526484] dark:text-[#9AB0D4] mt-0.5">{ev.note}</div>
                      </div>
                      <div className="tabular-nums text-[#526484] dark:text-[#9AB0D4] shrink-0">
                        {new Date(ev.timestamp).toLocaleTimeString()}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Specialist Review & Sign-Off Actions */}
              {selectedRef.status !== 'COMPLETED' && selectedRef.status !== 'DECLINED' && (
                <div className="border-t border-[#D6E4FF] dark:border-[#223866] pt-4 space-y-3">
                  <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">
                    Specialist Actions (Active Role: <strong>{activeStaff?.role}</strong> — Requires SPECIALIST or OPD_SUPERVISOR)
                  </div>

                  {selectedRef.status === 'PENDING_SPECIALIST' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <button
                        type="button"
                        disabled={busy || isOffline}
                        onClick={() => handleRespond('ACCEPT')}
                        className="min-h-[44px] px-4 rounded-lg bg-[#1668DC] hover:bg-[#1D74F5] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <UserCheck className="w-4 h-4" aria-hidden="true" />
                        <span>{t('acceptReferral')}</span>
                      </button>

                      <div className="flex gap-2">
                        <input
                          type="text"
                          placeholder="Reason for declining *"
                          value={declineReason}
                          onChange={(e) => setDeclineReason(e.target.value)}
                          className="flex-1 min-h-[44px] px-3 rounded-lg border border-[#FFCCC7] dark:border-[#7A2729] bg-[#FFF1F0] dark:bg-[#3A1618] text-xs"
                        />
                        <button
                          type="button"
                          disabled={busy || isOffline}
                          onClick={() => handleRespond('DECLINE')}
                          className="min-h-[44px] px-3 rounded-lg bg-[#FF4D4F] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <XCircle className="w-4 h-4" aria-hidden="true" />
                          <span>Decline</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {selectedRef.status === 'ACCEPTED' && (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={signOffNote}
                        onChange={(e) => setSignOffNote(e.target.value)}
                        placeholder={
                          selectedRef.requiresHighRiskApproval || selectedRef.isSurgicalBooking
                            ? 'Mandatory specialist surgical/high-risk sign-off audit note *'
                            : 'Specialist completion note'
                        }
                        className="w-full min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-sm"
                      />
                      <button
                        type="button"
                        disabled={busy || isOffline}
                        onClick={() => handleRespond('COMPLETE')}
                        className="min-h-[44px] px-5 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                      >
                        <FileSignature className="w-4 h-4" aria-hidden="true" />
                        <span>{t('completeSignOff')}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {selectedRef.approvalReviewerName && (
                <div className="rounded-lg bg-[#ECFDF3] dark:bg-[#0D2E1B] border border-[#BBF7D0] dark:border-[#1E5C38] p-3.5 text-xs space-y-1">
                  <div className="font-bold text-[#15803D] dark:text-[#4ADE80] flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    <span>Specialist Approval Recorded</span>
                  </div>
                  <div>
                    Reviewer: <strong>{selectedRef.approvalReviewerName}</strong> ·{' '}
                    {selectedRef.approvalTimestamp && new Date(selectedRef.approvalTimestamp).toLocaleString()}
                  </div>
                  <div>Audit Note: {selectedRef.approvalAuditNote}</div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export const AdmissionsView: React.FC = () => {
  const {
    lang,
    t,
    admissions,
    appointments,
    consultations,
    isOffline,
    apiFetch,
    refreshClinicDashboard,
  } = useApp();

  const [apptId, setApptId] = useState('');
  const [diag, setDiag] = useState('');
  const [vitalsSum, setVitalsSum] = useState('');
  const [urgency, setUrgency] = useState<AcuityLevel>('URGENT');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const eligibleAppts = appointments.filter((a) => a.status !== 'CANCELLED' && a.status !== 'NO_SHOW');

  useEffect(() => {
    if (!apptId && eligibleAppts.length > 0) {
      setApptId(eligibleAppts[0].id);
    }
  }, [eligibleAppts, apptId]);

  useEffect(() => {
    const con = consultations.find((c) => c.appointmentId === apptId);
    if (con) {
      if (con.provisionalDiagnosis) setDiag(con.provisionalDiagnosis);
      if (con.triageVitals) {
        const tv = con.triageVitals;
        setVitalsSum(
          `BP ${tv.bpSystolic}/${tv.bpDiastolic} mmHg, Temp ${tv.temperatureC}°C, Pulse ${tv.pulseBpm} bpm, SpO2 ${tv.spo2Pct}%`
        );
      }
      setUrgency(con.acuity);
    }
  }, [apptId, consultations]);

  const handleSendAdmission = async (e: React.FormEvent) => {
    e.preventDefault();
    const con = consultations.find((c) => c.appointmentId === apptId);
    setBusy(true);
    setMsg(null);
    try {
      await apiFetch('/api/adapters/track3/admissions', {
        method: 'POST',
        body: JSON.stringify({
          consultationId: con?.id || `CON-ADHOC-${Date.now()}`,
          appointmentId: apptId,
          provisionalDiagnosis: diag,
          vitalsSummary: vitalsSum,
          urgency,
        }),
      });
      await refreshClinicDashboard();
      setMsg('Admission request sent through Track 3 Inpatient Handoff Adapter.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Unable to send admission request.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">{t('admissionsTitle')}</h1>
        <p className="text-sm text-[#526484] dark:text-[#9AB0D4]">
          Sends provisional diagnosis, relevant vitals, urgency, and requesting clinician to Track 3 Inpatient. Bed allocation and ward management remain in Track 3.
        </p>
      </div>

      {msg && (
        <div className="rounded-lg bg-[#ECFDF3] dark:bg-[#0D2E1B] border border-[#BBF7D0] p-3.5 text-sm text-[#15803D] dark:text-[#4ADE80]">
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSendAdmission}
          className="xl:col-span-5 bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl p-5 space-y-3 text-sm"
        >
          <div className="font-bold flex items-center gap-2">
            <BedDouble className="w-4 h-4 text-[#1668DC]" aria-hidden="true" />
            <span>Initiate Track 3 Admission Handoff</span>
          </div>
          <select
            value={apptId}
            onChange={(e) => setApptId(e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A]"
          >
            {eligibleAppts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.patientName} ({a.mrnRef || a.bookingRef})
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            placeholder="Provisional Diagnosis *"
            value={diag}
            onChange={(e) => setDiag(e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A]"
          />
          <textarea
            rows={2}
            required
            placeholder="Relevant Vitals Summary *"
            value={vitalsSum}
            onChange={(e) => setVitalsSum(e.target.value)}
            className="w-full p-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A]"
          />
          <select
            value={urgency}
            onChange={(e) => setUrgency(e.target.value as AcuityLevel)}
            className="w-full min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A]"
          >
            <option value="EMERGENCY">EMERGENCY</option>
            <option value="URGENT">URGENT</option>
            <option value="ROUTINE">ROUTINE</option>
          </select>
          <button
            type="submit"
            disabled={busy || isOffline}
            className="w-full min-h-[44px] rounded-lg bg-[#1668DC] hover:bg-[#1D74F5] disabled:opacity-50 text-white font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
            <span>{t('sendAdmissionHandoff')}</span>
          </button>
        </form>

        <div className="xl:col-span-7 bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl overflow-hidden">
          <div className="px-4 py-3 bg-[#F5F8FF] dark:bg-[#17274A] border-b border-[#D6E4FF] dark:border-[#223866] text-xs font-semibold">
            OPD Admission Requests Sent ({admissions.length})
          </div>
          <div className="divide-y divide-[#D6E4FF] dark:divide-[#223866]">
            {admissions.length === 0 ? (
              <div className="p-6 text-center text-sm text-[#526484] dark:text-[#9AB0D4]">
                No admission handoffs dispatched yet.
              </div>
            ) : (
              admissions.map((adm) => (
                <div key={adm.id} className="p-4 space-y-2 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-xs text-[#1668DC] dark:text-[#60A5FA] tabular-nums">
                        {adm.id}
                      </span>{' '}
                      · <strong>{adm.patientName}</strong> ({adm.mrnRef || 'Unreconciled'})
                    </div>
                    <AcuityBadge acuity={adm.urgency} lang={lang} />
                  </div>
                  <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">
                    Diagnosis: <strong>{adm.provisionalDiagnosis}</strong> · Vitals: {adm.vitalsSummary}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
                    <span className="px-2.5 py-1 rounded bg-[#ECFDF3] dark:bg-[#0D2E1B] text-[#15803D] dark:text-[#4ADE80] font-semibold">
                      {adm.handoffStatus} ({adm.adapterTarget})
                    </span>
                    <span className="text-[#526484] dark:text-[#9AB0D4] tabular-nums">
                      Requested by {adm.requestingClinicianName} · {new Date(adm.createdAt).toLocaleString()}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

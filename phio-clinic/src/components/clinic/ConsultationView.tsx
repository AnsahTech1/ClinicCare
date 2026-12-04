import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  HeartPulse,
  History,
  Send,
  Stethoscope,
  UserCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import type { AcuityLevel, Appointment, VisitOutcome } from '../../types/opd.ts';
import { AcuityBadge } from '../StatusIndicators.tsx';

export const ConsultationView: React.FC = () => {
  const {
    lang,
    t,
    appointments,
    consultations,
    healthLogs,
    icd10Catalog,
    specialties,
    activeStaff,
    isOffline,
    apiFetch,
    refreshClinicDashboard,
    enqueueOfflineItem,
    logRecordOpen,
    setClinicSection,
  } = useApp();

  const eligibleOrActive = appointments.filter(
    (a) => a.status === 'READY_FOR_DOCTOR' || a.status === 'WITH_DOCTOR'
  );
  const [selectedId, setSelectedId] = useState<string>('');
  const activeAppt =
    eligibleOrActive.find((a) => a.id === selectedId) ?? eligibleOrActive[0] ?? null;
  const activeCon = activeAppt
    ? consultations.find((c) => c.appointmentId === activeAppt.id) ?? null
    : null;

  const [notes, setNotes] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [icdQuery, setIcdQuery] = useState('');
  const [icdCode, setIcdCode] = useState('');
  const [icdLabel, setIcdLabel] = useState('');
  const [outcome, setOutcome] = useState<VisitOutcome>('ROUTINE_COMPLETE');
  const [diagRef, setDiagRef] = useState('');
  const [rxRef, setRxRef] = useState('');

  // Inline Referral / Admission sub-fields when outcome requires handoff
  const [refSpecialty, setRefSpecialty] = useState('Cardiology');
  const [refReason, setRefReason] = useState('');
  const [refSurgical, setRefSurgical] = useState(false);
  const [refTimeoutSec, setRefTimeoutSec] = useState('300');

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!activeAppt || !activeCon) return;
    setNotes(activeCon.clinicalNotes || '');
    setDiagnosis(activeCon.provisionalDiagnosis || '');
    setIcdCode(activeCon.icd10Code || '');
    setIcdLabel(activeCon.icd10Label || '');
    setOutcome(activeCon.visitOutcome || 'ROUTINE_COMPLETE');
    setDiagRef(activeCon.diagnosticHandoffRef || '');
    setRxRef(activeCon.prescriptionHandoffRef || '');
  }, [activeAppt?.id, activeCon?.id]);

  // Verified historical visits for same MRN (excluding current appointment)
  const verifiedHistory = activeAppt?.mrnRef
    ? consultations.filter(
        (c) =>
          c.mrnRef === activeAppt.mrnRef &&
          c.appointmentId !== activeAppt.id &&
          c.visitOutcome !== null
      )
    : [];

  // Patient-reported home logs (separate section, never merged into clinical vitals)
  const patientHomeLogs = activeAppt
    ? healthLogs.filter(
        (h) =>
          (activeAppt.mrnRef && h.mrnRef === activeAppt.mrnRef) ||
          h.bookingRef === activeAppt.bookingRef
      )
    : [];

  const filteredIcd = icd10Catalog.filter((c) => {
    if (!icdQuery.trim()) return true;
    const q = icdQuery.toLowerCase();
    return (
      c.code.toLowerCase().includes(q) ||
      c.labelEn.toLowerCase().includes(q) ||
      c.labelFr.toLowerCase().includes(q)
    );
  });

  const handleClaimNext = async () => {
    setMsg(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ called: Appointment }>('/api/clinic/queue/call-next', {
        method: 'POST',
        body: JSON.stringify({ stage: 'DOCTOR' }),
      });
      await refreshClinicDashboard();
      setSelectedId(res.called.id);
      logRecordOpen('CONSULTATION', res.called.bookingRef);
      setMsg({
        type: 'ok',
        text: `Claimed ${res.called.queueNumber || res.called.bookingRef} (${res.called.patientName})`,
      });
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'No eligible patients to claim.' });
    } finally {
      setBusy(false);
    }
  };

  const handleClaimSpecific = async (appt: Appointment) => {
    setMsg(null);
    setBusy(true);
    try {
      await apiFetch('/api/clinic/consultation/claim', {
        method: 'POST',
        body: JSON.stringify({ appointmentId: appt.id }),
      });
      await refreshClinicDashboard();
      setSelectedId(appt.id);
      logRecordOpen('CONSULTATION', appt.bookingRef);
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Unable to claim patient.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveConsultation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAppt || !activeCon) return;
    setMsg(null);

    const payload = {
      appointmentId: activeAppt.id,
      clinicalNotes: notes,
      provisionalDiagnosis: diagnosis.trim(),
      icd10Code: icdCode,
      icd10Label: icdLabel,
      visitOutcome: outcome,
      diagnosticHandoffRef: diagRef.trim(),
      prescriptionHandoffRef: rxRef.trim(),
      expectedVersion: activeCon.version,
    };

    if (isOffline) {
      enqueueOfflineItem({
        type: 'CONSULTATION_DRAFT',
        label: `Consultation · ${activeAppt.patientName} (${outcome})`,
        payload,
      });
      setMsg({ type: 'ok', text: t('syncPending') });
      return;
    }

    setBusy(true);
    try {
      await apiFetch('/api/clinic/consultation/save', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (outcome === 'SPECIALIST_REFERRAL') {
        await apiFetch('/api/clinic/referrals', {
          method: 'POST',
          body: JSON.stringify({
            consultationId: activeCon.id,
            appointmentId: activeAppt.id,
            specialty: refSpecialty,
            reason: refReason || diagnosis,
            urgency: (activeAppt.acuity || 'URGENT') as AcuityLevel,
            provisionalDiagnosis: icdCode ? `${diagnosis} (${icdCode})` : diagnosis,
            diagnosticOrderRefs: diagRef,
            isSurgicalBooking: refSurgical,
            requiresHighRiskApproval: refSurgical,
            timeoutSeconds: Number(refTimeoutSec || 300),
          }),
        });
      } else if (outcome === 'ADMISSION_REQUEST') {
        const tv = activeCon.triageVitals;
        const vitalsSummary = tv
          ? `BP ${tv.bpSystolic}/${tv.bpDiastolic} mmHg, Temp ${tv.temperatureC}°C, Pulse ${tv.pulseBpm} bpm, SpO2 ${tv.spo2Pct}%`
          : 'See triage intake';
        await apiFetch('/api/adapters/track3/admissions', {
          method: 'POST',
          body: JSON.stringify({
            consultationId: activeCon.id,
            appointmentId: activeAppt.id,
            provisionalDiagnosis: icdCode ? `${diagnosis} (${icdCode})` : diagnosis,
            vitalsSummary,
            urgency: activeAppt.acuity || 'URGENT',
          }),
        });
      }

      await refreshClinicDashboard();
      setMsg({
        type: 'ok',
        text:
          outcome === 'SPECIALIST_REFERRAL'
            ? 'Consultation saved & Specialist Referral created.'
            : outcome === 'ADMISSION_REQUEST'
            ? 'Consultation saved & Inpatient Admission Request sent via Track 3 Adapter.'
            : 'Consultation completed and saved.',
      });
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Unable to save consultation.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">{t('doctorTitle')}</h1>
          <p className="text-sm text-[#526484] dark:text-[#9AB0D4]">
            Active Clinician Shift (Track 1 Roster Adapter):{' '}
            <strong>{activeStaff?.displayName}</strong> · {activeStaff?.shiftLabel}
          </p>
        </div>

        <button
          type="button"
          disabled={busy || isOffline}
          onClick={handleClaimNext}
          className="min-h-[44px] px-5 rounded-lg bg-[#1668DC] hover:bg-[#1D74F5] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
        >
          <UserCheck className="w-4 h-4" aria-hidden="true" />
          <span>{t('claimNextPatient')}</span>
        </button>
      </div>

      {msg && (
        <div
          role="status"
          className={`rounded-lg p-3.5 text-sm border flex items-center justify-between gap-3 ${
            msg.type === 'ok'
              ? 'bg-[#ECFDF3] dark:bg-[#0D2E1B] border-[#BBF7D0] text-[#15803D] dark:text-[#4ADE80]'
              : 'bg-[#FFF1F0] dark:bg-[#3A1618] border-[#FFCCC7] text-[#CF1322] dark:text-[#FF7875]'
          }`}
        >
          <span>{msg.text}</span>
          {outcome === 'SPECIALIST_REFERRAL' && (
            <button
              type="button"
              onClick={() => setClinicSection('referrals')}
              className="underline text-xs font-semibold cursor-pointer"
            >
              Open Referrals
            </button>
          )}
          {outcome === 'ADMISSION_REQUEST' && (
            <button
              type="button"
              onClick={() => setClinicSection('admissions')}
              className="underline text-xs font-semibold cursor-pointer"
            >
              Open Admissions
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Eligible / Claimed Patients List */}
        <div className="xl:col-span-4 bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl overflow-hidden">
          <div className="px-4 py-3 bg-[#F5F8FF] dark:bg-[#17274A] border-b border-[#D6E4FF] dark:border-[#223866] text-xs font-semibold">
            Triaged & Active Consultations ({eligibleOrActive.length})
          </div>
          <div className="divide-y divide-[#D6E4FF] dark:divide-[#223866]">
            {eligibleOrActive.length === 0 ? (
              <div className="p-6 text-center text-sm text-[#526484] dark:text-[#9AB0D4]">
                No triaged patients waiting for doctor consultation.
              </div>
            ) : (
              eligibleOrActive.map((appt) => (
                <div
                  key={appt.id}
                  onClick={() => {
                    setSelectedId(appt.id);
                    logRecordOpen('CONSULTATION', appt.bookingRef);
                  }}
                  className={`p-4 space-y-2 cursor-pointer hover:bg-[#F5F8FF] dark:hover:bg-[#17274A] ${
                    activeAppt?.id === appt.id ? 'bg-[#F0F5FF] dark:bg-[#17274A]' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#1668DC] dark:text-[#60A5FA] tabular-nums">
                      {appt.queueNumber || appt.bookingRef}
                    </span>
                    <AcuityBadge acuity={appt.acuity || 'ROUTINE'} lang={lang} />
                  </div>
                  <div className="font-semibold text-sm">{appt.patientName}</div>
                  <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">
                    {appt.departmentName} · {appt.status}
                  </div>
                  {appt.status === 'READY_FOR_DOCTOR' && (
                    <button
                      type="button"
                      disabled={busy || isOffline}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleClaimSpecific(appt);
                      }}
                      className="min-h-[40px] px-3 rounded-lg bg-[#1668DC] text-white text-xs font-semibold cursor-pointer"
                    >
                      {t('claimPatient')}
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Consultation Workspace */}
        <div className="xl:col-span-8 space-y-5">
          {!activeAppt ? (
            <div className="bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl p-8 text-center text-sm text-[#526484] dark:text-[#9AB0D4]">
              Select or claim a triaged patient to view clinical summary and record consultation.
            </div>
          ) : (
            <>
              {/* Section 1: Verified Patient Identity & Allergy Flag */}
              <div className="bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs text-[#526484] dark:text-[#9AB0D4] tabular-nums">
                      {activeAppt.mrnRef || 'TEMPORARY EMERGENCY RECORD'} · {activeAppt.dob} · Sex {activeAppt.sex}
                    </div>
                    <h2 className="text-lg font-bold">{activeAppt.patientName}</h2>
                  </div>
                  {activeAppt.allergies.length > 0 ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold bg-[#FFF1F0] text-[#CF1322] border border-[#FFCCC7] dark:bg-[#3A1618] dark:text-[#FF7875] dark:border-[#7A2729]">
                      <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                      <span>
                        {t('allergyFlag')}: {activeAppt.allergies.join(', ')}
                      </span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#ECFDF3] text-[#15803D] border border-[#BBF7D0] dark:bg-[#0D2E1B] dark:text-[#4ADE80] dark:border-[#1E5C38]">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('noKnownAllergies')}</span>
                    </span>
                  )}
                </div>

                {/* Section 2: Today's Clinician-Recorded Triage Vitals */}
                <div className="border-t border-[#D6E4FF] dark:border-[#223866] pt-3 space-y-2">
                  <div className="text-xs font-bold flex items-center gap-1.5">
                    <Stethoscope className="w-4 h-4 text-[#1668DC]" aria-hidden="true" />
                    <span>{t('clinicianTriageSection')}</span>
                  </div>
                  {activeCon?.triageVitals ? (
                    <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs bg-[#F5F8FF] dark:bg-[#17274A] p-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] tabular-nums">
                      <div>
                        <span className="text-[#526484] dark:text-[#9AB0D4] block">BP</span>
                        <strong>
                          {activeCon.triageVitals.bpSystolic}/{activeCon.triageVitals.bpDiastolic}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#526484] dark:text-[#9AB0D4] block">Temp</span>
                        <strong>{activeCon.triageVitals.temperatureC}°C</strong>
                      </div>
                      <div>
                        <span className="text-[#526484] dark:text-[#9AB0D4] block">Pulse</span>
                        <strong>{activeCon.triageVitals.pulseBpm} bpm</strong>
                      </div>
                      <div>
                        <span className="text-[#526484] dark:text-[#9AB0D4] block">SpO2</span>
                        <strong>{activeCon.triageVitals.spo2Pct}%</strong>
                      </div>
                      <div>
                        <span className="text-[#526484] dark:text-[#9AB0D4] block">Weight</span>
                        <strong>{activeCon.triageVitals.weightKg} kg</strong>
                      </div>
                      <div>
                        <span className="text-[#526484] dark:text-[#9AB0D4] block">Recorded By</span>
                        <strong>{activeCon.triageVitals.recordedBy}</strong>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-[#526484] dark:text-[#9AB0D4]">Triage vitals not recorded yet.</p>
                  )}
                </div>
              </div>

              {/* Section 3 & 4: Verified History vs Patient-Reported Home Logs (Strictly Separate) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl p-4 space-y-2">
                  <div className="text-xs font-bold flex items-center gap-1.5">
                    <History className="w-4 h-4 text-[#1668DC]" aria-hidden="true" />
                    <span>{t('clinicianHistorySection')}</span>
                  </div>
                  {verifiedHistory.length === 0 ? (
                    <p className="text-xs text-[#526484] dark:text-[#9AB0D4]">No prior verified OPD visits found.</p>
                  ) : (
                    verifiedHistory.map((h) => (
                      <div key={h.id} className="p-2.5 rounded-lg bg-[#F5F8FF] dark:bg-[#17274A] text-xs space-y-1">
                        <div className="font-semibold">
                          {h.provisionalDiagnosis} {h.icd10Code ? `(${h.icd10Code})` : ''}
                        </div>
                        <div className="text-[#526484] dark:text-[#9AB0D4]">{h.clinicalNotes}</div>
                        <div className="text-[11px] text-[#526484] dark:text-[#9AB0D4] tabular-nums">
                          {h.generalDoctorName} · {new Date(h.updatedAt).toLocaleDateString()}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="rounded-xl bg-[#E6FAFD] dark:bg-[#0B2D36] border border-[#00B8D9]/40 p-4 space-y-2">
                  <div className="text-xs font-bold flex items-center gap-1.5">
                    <HeartPulse className="w-4 h-4 text-[#00B8D9]" aria-hidden="true" />
                    <span>{t('patientReportedSection')}</span>
                  </div>
                  {patientHomeLogs.length === 0 ? (
                    <p className="text-xs text-[#526484] dark:text-[#9AB0D4]">No patient-reported home logs.</p>
                  ) : (
                    patientHomeLogs.map((log) => (
                      <div key={log.id} className="p-2.5 rounded-lg bg-white dark:bg-[#101C36] text-xs space-y-1">
                        <div className="font-semibold text-[#007B91] dark:text-[#4DD8F0]">
                          {log.sourceTag} · {new Date(log.recordedTime).toLocaleString()}
                        </div>
                        <div className="tabular-nums">
                          {log.vitals.bpSystolic ? `BP ${log.vitals.bpSystolic}/${log.vitals.bpDiastolic} · ` : ''}
                          {log.vitals.temperatureC ? `${log.vitals.temperatureC}°C · ` : ''}
                          {log.vitals.pulseBpm ? `${log.vitals.pulseBpm} bpm · ` : ''}
                          {log.vitals.note || ''}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Clinician Consultation Entry Form */}
              <form
                onSubmit={handleSaveConsultation}
                className="bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl p-5 space-y-4"
              >
                <div className="flex items-center gap-2 text-sm font-bold">
                  <ClipboardList className="w-4 h-4 text-[#1668DC]" aria-hidden="true" />
                  <span>Clinician Entry (No AI Diagnosis or Dose Calculation)</span>
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">{t('consultationNotes')}</label>
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Clinician assessment, physical examination findings, and care plan..."
                    className="w-full p-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1">{t('provisionalDiagnosis')} *</label>
                    <input
                      type="text"
                      required
                      value={diagnosis}
                      onChange={(e) => setDiagnosis(e.target.value)}
                      placeholder="Enter clinician provisional diagnosis"
                      className="w-full min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">{t('icd10Search')}</label>
                    <input
                      type="text"
                      value={icdQuery}
                      onChange={(e) => setIcdQuery(e.target.value)}
                      placeholder="Search ICD-10 (e.g., B50.9, Malaria, I10)..."
                      className="w-full min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-sm"
                    />
                    {icdQuery.trim() && (
                      <div className="mt-1 max-h-32 overflow-y-auto rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-white dark:bg-[#101C36] divide-y divide-[#D6E4FF] dark:divide-[#223866] text-xs">
                        {filteredIcd.map((c) => (
                          <button
                            key={c.code}
                            type="button"
                            onClick={() => {
                              setIcdCode(c.code);
                              setIcdLabel(lang === 'fr' ? c.labelFr : c.labelEn);
                              if (!diagnosis) setDiagnosis(lang === 'fr' ? c.labelFr : c.labelEn);
                              setIcdQuery('');
                            }}
                            className="w-full text-left px-3 py-2 hover:bg-[#F5F8FF] dark:hover:bg-[#17274A] cursor-pointer"
                          >
                            <strong>{c.code}</strong> · {lang === 'fr' ? c.labelFr : c.labelEn}
                          </button>
                        ))}
                      </div>
                    )}
                    {icdCode && (
                      <div className="text-xs text-[#1668DC] dark:text-[#60A5FA] mt-1">
                        Selected ICD-10: {icdCode} — {icdLabel}
                      </div>
                    )}
                  </div>
                </div>

                {/* Track 4 Optional Reference Stubs */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-xs font-medium mb-1">
                      Track 4 Diagnostic Order Ref (Optional Stub)
                    </label>
                    <input
                      type="text"
                      value={diagRef}
                      onChange={(e) => setDiagRef(e.target.value)}
                      placeholder="e.g., LAB-REF-2026-014"
                      className="w-full min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">
                      Track 4 Prescription Handoff Ref (Optional Stub)
                    </label>
                    <input
                      type="text"
                      value={rxRef}
                      onChange={(e) => setRxRef(e.target.value)}
                      placeholder="e.g., RX-REF-2026-014"
                      className="w-full min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-xs font-mono"
                    />
                  </div>
                </div>

                <div>
                  <div className="text-xs font-medium mb-1.5">{t('visitOutcome')} *</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {[
                      { val: 'ROUTINE_COMPLETE' as VisitOutcome, label: t('outcomeRoutine') },
                      { val: 'SPECIALIST_REFERRAL' as VisitOutcome, label: t('outcomeReferral') },
                      { val: 'ADMISSION_REQUEST' as VisitOutcome, label: t('outcomeAdmission') },
                    ].map((opt) => (
                      <button
                        key={opt.val}
                        type="button"
                        onClick={() => setOutcome(opt.val)}
                        className={`min-h-[44px] px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                          outcome === opt.val
                            ? 'bg-[#1668DC] text-white border-[#1668DC]'
                            : 'bg-[#F5F8FF] dark:bg-[#17274A] border-[#D6E4FF] dark:border-[#223866]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {outcome === 'SPECIALIST_REFERRAL' && (
                  <div className="rounded-lg bg-[#FFFBEB] dark:bg-[#332409] border border-[#FDE68A] dark:border-[#785312] p-3.5 space-y-3 text-xs">
                    <div className="font-bold text-[#B45309] dark:text-[#FBBF24]">
                      Specialist Referral Routing Details (Track 1 On-Call Adapter)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <select
                        value={refSpecialty}
                        onChange={(e) => setRefSpecialty(e.target.value)}
                        className="min-h-[44px] px-2.5 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-white dark:bg-[#101C36]"
                      >
                        {specialties.map((sp) => (
                          <option key={sp} value={sp}>
                            {sp}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        placeholder="Referral reason"
                        value={refReason}
                        onChange={(e) => setRefReason(e.target.value)}
                        className="min-h-[44px] px-2.5 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-white dark:bg-[#101C36]"
                      />
                      <select
                        value={refTimeoutSec}
                        onChange={(e) => setRefTimeoutSec(e.target.value)}
                        aria-label="Timeout countdown preset"
                        className="min-h-[44px] px-2.5 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-white dark:bg-[#101C36]"
                      >
                        <option value="20">Timeout: 20 sec (Demo test)</option>
                        <option value="300">Timeout: 5 min</option>
                        <option value="900">Timeout: 15 min</option>
                      </select>
                    </div>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={refSurgical}
                        onChange={(e) => setRefSurgical(e.target.checked)}
                      />
                      <span>Surgical booking or high-risk clinical plan (requires specialist sign-off)</span>
                    </label>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[44px] rounded-lg bg-[#1668DC] hover:bg-[#1D74F5] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                  <span>{isOffline ? 'Save Consultation Draft Offline' : t('saveConsultation')}</span>
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

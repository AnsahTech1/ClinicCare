import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  HeartPulse,
  Megaphone,
  ShieldAlert,
  Stethoscope,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import type { AcuityLevel, Appointment } from '../../types/opd.ts';
import { AcuityBadge } from '../StatusIndicators.tsx';
import { AnimatePresence, motion } from 'motion/react';
import { CLINICAL_EASE, VitalPulseWaveform } from '../HealthcareMotion.tsx';

function acuityOrder(acuity: AcuityLevel | null): number {
  if (acuity === 'EMERGENCY') return 0;
  if (acuity === 'URGENT') return 1;
  return 2;
}

export const TriageQueueView: React.FC<{ waitingRoomOnly?: boolean }> = ({
  waitingRoomOnly = false,
}) => {
  const {
    lang,
    t,
    appointments,
    consultations,
    healthLogs,
    departments,
    isOffline,
    apiFetch,
    refreshClinicDashboard,
    enqueueOfflineItem,
    logRecordOpen,
    provisionalTokenMap,
  } = useApp();

  const [selectedId, setSelectedId] = useState<string>('');
  const [bpSys, setBpSys] = useState('120');
  const [bpDia, setBpDia] = useState('80');
  const [tempC, setTempC] = useState('37.0');
  const [pulse, setPulse] = useState('76');
  const [weight, setWeight] = useState('68');
  const [spo2, setSpo2] = useState('98');
  const [symptoms, setSymptoms] = useState('');
  const [acuity, setAcuity] = useState<AcuityLevel>('ROUTINE');
  const [amendmentReason, setAmendmentReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Emergency temporary triage modal
  const [tempEmOpen, setTempEmOpen] = useState(false);
  const [tempLabel, setTempLabel] = useState('Unidentified Emergency Patient');
  const [tempDept, setTempDept] = useState('DEPT-GM');
  const [tempSymptoms, setTempSymptoms] = useState('Acute respiratory distress / unverified identity');

  // Sort queue strictly: EMERGENCY -> URGENT -> ROUTINE, preserving arrival order within each level
  const activeQueue = appointments
    .filter((a) => ['ARRIVED', 'WAITING', 'IN_TRIAGE', 'READY_FOR_DOCTOR'].includes(a.status))
    .sort((a, b) => {
      const diff = acuityOrder(a.acuity) - acuityOrder(b.acuity);
      if (diff !== 0) return diff;
      return String(a.arrivedAt || a.createdAt).localeCompare(String(b.arrivedAt || b.createdAt));
    });

  const selectedAppt = activeQueue.find((a) => a.id === selectedId) ?? activeQueue[0] ?? null;
  const existingCon = selectedAppt
    ? consultations.find((c) => c.appointmentId === selectedAppt.id) ?? null
    : null;

  useEffect(() => {
    if (!selectedAppt) return;
    if (existingCon?.triageVitals) {
      const v = existingCon.triageVitals;
      setBpSys(String(v.bpSystolic));
      setBpDia(String(v.bpDiastolic));
      setTempC(String(v.temperatureC));
      setPulse(String(v.pulseBpm));
      setWeight(String(v.weightKg));
      setSpo2(String(v.spo2Pct));
      setSymptoms(v.symptoms);
      setAcuity(existingCon.acuity);
      setAmendmentReason('');
    } else {
      setBpSys('120');
      setBpDia('80');
      setTempC('37.0');
      setPulse('76');
      setWeight('68');
      setSpo2('98');
      setSymptoms(selectedAppt.reasonForVisit || '');
      setAcuity(selectedAppt.acuity || 'ROUTINE');
      setAmendmentReason('');
    }
  }, [selectedAppt?.id]);

  const patientHomeLogs = selectedAppt
    ? healthLogs.filter(
        (h) =>
          (selectedAppt.mrnRef && h.mrnRef === selectedAppt.mrnRef) ||
          h.bookingRef === selectedAppt.bookingRef
      )
    : [];

  const handleCallNext = async (stage: 'TRIAGE' | 'DOCTOR') => {
    setMsg(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ called: Appointment }>('/api/clinic/queue/call-next', {
        method: 'POST',
        body: JSON.stringify({ stage }),
      });
      await refreshClinicDashboard();
      setMsg({
        type: 'ok',
        text: `Called ${res.called.queueNumber || res.called.bookingRef} (${res.called.acuity || 'ROUTINE'}) -> ${res.called.status}`,
      });
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Unable to advance queue.' });
    } finally {
      setBusy(false);
    }
  };

  const handleStartTempEmergency = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ appointment: Appointment }>('/api/clinic/triage/emergency-temp', {
        method: 'POST',
        body: JSON.stringify({
          tempLabel,
          departmentId: tempDept,
          symptoms: tempSymptoms,
        }),
      });
      await refreshClinicDashboard();
      setTempEmOpen(false);
      setSelectedId(res.appointment.id);
      setMsg({
        type: 'ok',
        text: `Temporary emergency record ${res.appointment.queueNumber} started. Flagged for identity reconciliation.`,
      });
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTriage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAppt) return;
    setMsg(null);

    const payload = {
      appointmentId: selectedAppt.id,
      bpSystolic: Number(bpSys),
      bpDiastolic: Number(bpDia),
      temperatureC: Number(tempC),
      pulseBpm: Number(pulse),
      weightKg: Number(weight),
      spo2Pct: Number(spo2),
      symptoms: symptoms.trim(),
      acuity,
      amendmentReason: existingCon?.triageVitals ? amendmentReason.trim() : undefined,
      expectedVersion: selectedAppt.version,
    };

    if (isOffline) {
      enqueueOfflineItem({
        type: 'TRIAGE_DRAFT',
        label: `Triage · ${selectedAppt.queueNumber || selectedAppt.bookingRef} (${acuity})`,
        payload,
      });
      setMsg({ type: 'ok', text: t('syncPending') });
      return;
    }

    setBusy(true);
    try {
      const res = await apiFetch<{ appointment: Appointment }>('/api/clinic/triage', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await refreshClinicDashboard();
      setAmendmentReason('');
      setMsg({
        type: 'ok',
        text: `Triage saved for ${res.appointment.queueNumber || res.appointment.bookingRef} (${acuity})`,
      });
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Unable to save triage vitals.' });
    } finally {
      setBusy(false);
    }
  };

  // WAITING ROOM DISPLAY VIEW (Queue numbers only — NO patient names!)
  if (waitingRoomOnly) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <VitalPulseWaveform className="w-10 h-5 shrink-0" />
              <h1 className="text-xl font-bold">{t('waitingRoomTitle')}</h1>
            </div>
            <p className="text-sm text-[#526484] dark:text-[#9AB0D4]">{t('waitingRoomPrivacyNote')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || isOffline}
              onClick={() => handleCallNext('TRIAGE')}
              className="min-h-[44px] px-4 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Megaphone className="w-4 h-4" aria-hidden="true" />
              <span>{t('callNextTriage')}</span>
            </button>
            <button
              type="button"
              disabled={busy || isOffline}
              onClick={() => handleCallNext('DOCTOR')}
              className="min-h-[44px] px-4 rounded-lg bg-[#1668DC] hover:bg-[#1D74F5] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
              <span>{t('callNextDoctor')}</span>
            </button>
          </div>
        </div>

        <AnimatePresence>
          {msg && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: CLINICAL_EASE }}
              className={`p-3.5 rounded-lg text-sm border ${
                msg.type === 'ok'
                  ? 'bg-[#ECFDF3] dark:bg-[#0D2E1B] border-[#BBF7D0] text-[#15803D] dark:text-[#4ADE80]'
                  : 'bg-[#FFF1F0] dark:bg-[#3A1618] border-[#FFCCC7] text-[#CF1322] dark:text-[#FF7875]'
              }`}
            >
              {msg.text}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {activeQueue.length === 0 ? (
            <div className="col-span-full bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl p-8 text-center text-sm text-[#526484] dark:text-[#9AB0D4]">
              No active queue tokens waiting.
            </div>
          ) : (
            activeQueue.map((item, idx) => (
              <motion.div
                layout="position"
                key={item.id}
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.2, ease: CLINICAL_EASE }}
                className="bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl p-5 flex items-center justify-between"
              >
                <div>
                  <div className="text-xs text-[#526484] dark:text-[#9AB0D4] tabular-nums">
                    Position #{idx + 1} · {item.departmentName}
                  </div>
                  <div className="text-3xl font-bold tabular-nums text-[#1668DC] dark:text-[#60A5FA] mt-1">
                    {item.queueNumber || item.provisionalQueueNumber || 'PENDING'}
                  </div>
                  <div className="text-xs font-semibold mt-1">{item.status}</div>
                </div>
                <AcuityBadge acuity={item.acuity} lang={lang} />
              </motion.div>
            ))
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">{t('triageTitle')}</h1>
          <p className="text-sm text-[#526484] dark:text-[#9AB0D4]">
            {lang === 'fr'
              ? 'Tri par priorité : URGENCE VITALE > URGENT > ROUTINE, avec ordre d’arrivée conservé.'
              : 'Priority order enforced: EMERGENCY first, then URGENT, then ROUTINE (arrival order preserved).'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy || isOffline}
            onClick={() => handleCallNext('TRIAGE')}
            className="min-h-[44px] px-4 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-white dark:bg-[#101C36] text-xs font-semibold cursor-pointer"
          >
            {t('callNextTriage')}
          </button>
          <button
            type="button"
            disabled={isOffline}
            onClick={() => setTempEmOpen(true)}
            className="min-h-[44px] px-4 rounded-lg bg-[#FF4D4F] hover:bg-[#E04345] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ShieldAlert className="w-4 h-4" aria-hidden="true" />
            <span>{t('startEmergencyTemp')}</span>
          </button>
        </div>
      </div>

      {Object.keys(provisionalTokenMap).length > 0 && (
        <div className="rounded-xl bg-[#E6FAFD] dark:bg-[#0B2D36] border border-[#00B8D9]/40 p-3.5 text-xs">
          <strong>Provisional Token Mapping Preserved:</strong>{' '}
          {Object.entries(provisionalTokenMap)
            .map(([prov, srv]) => `${prov} -> ${srv}`)
            .join(' · ')}
        </div>
      )}

      {msg && (
        <div
          role="status"
          className={`rounded-lg p-3.5 text-sm border ${
            msg.type === 'ok'
              ? 'bg-[#ECFDF3] dark:bg-[#0D2E1B] border-[#BBF7D0] text-[#15803D] dark:text-[#4ADE80]'
              : 'bg-[#FFF1F0] dark:bg-[#3A1618] border-[#FFCCC7] text-[#CF1322] dark:text-[#FF7875]'
          }`}
        >
          {msg.text}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Acuity Queue List */}
        <div className="xl:col-span-5 bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl overflow-hidden">
          <div className="px-4 py-3 bg-[#F5F8FF] dark:bg-[#17274A] border-b border-[#D6E4FF] dark:border-[#223866] text-xs font-semibold flex items-center justify-between gap-2">
            <span>Active Acuity Queue ({activeQueue.length})</span>
            <VitalPulseWaveform className="w-9 h-4 shrink-0" strokeClassName="stroke-[#1668DC] dark:stroke-[#60A5FA]" />
          </div>
          <div className="divide-y divide-[#D6E4FF] dark:divide-[#223866]">
            {activeQueue.length === 0 ? (
              <div className="p-6 text-center text-sm text-[#526484] dark:text-[#9AB0D4]">
                No patients currently waiting for triage.
              </div>
            ) : (
              activeQueue.map((item) => (
                <motion.button
                  layout="position"
                  key={item.id}
                  type="button"
                  transition={{ duration: 0.18, ease: CLINICAL_EASE }}
                  onClick={() => {
                    setSelectedId(item.id);
                    logRecordOpen('TRIAGE_RECORD', item.bookingRef);
                  }}
                  className={`w-full text-left p-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-[#F5F8FF] dark:hover:bg-[#17274A] transition-colors ${
                    selectedAppt?.id === item.id ? 'bg-[#F0F5FF] dark:bg-[#17274A]' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[#1668DC] dark:text-[#60A5FA] tabular-nums">
                        {item.queueNumber || item.bookingRef}
                      </span>
                      <span className="font-semibold truncate">{item.patientName}</span>
                    </div>
                    <div className="text-xs text-[#526484] dark:text-[#9AB0D4] tabular-nums mt-0.5">
                      {item.departmentName} · {item.status} · Arrived{' '}
                      {item.arrivedAt
                        ? new Date(item.arrivedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                        : 'Now'}
                    </div>
                    {item.needsIdentityReconciliation && (
                      <div className="text-[11px] font-semibold text-[#CF1322] dark:text-[#FF7875] mt-0.5">
                        Temporary Emergency Record — Pending Reception ID Reconciliation
                      </div>
                    )}
                  </div>
                  <AcuityBadge acuity={item.acuity || 'ROUTINE'} lang={lang} />
                </motion.button>
              ))
            )}
          </div>
        </div>

        {/* Triage Vitals Form + Separate Patient-Reported Logs */}
        <div className="xl:col-span-7 space-y-5">
          {!selectedAppt ? (
            <div className="bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl p-8 text-center text-sm text-[#526484] dark:text-[#9AB0D4]">
              Select a patient from the queue to record triage vitals.
            </div>
          ) : (
            <>
              <form
                onSubmit={handleSaveTriage}
                className="bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D6E4FF] dark:border-[#223866] pb-3">
                  <div>
                    <div className="text-xs text-[#526484] dark:text-[#9AB0D4] tabular-nums">
                      {selectedAppt.queueNumber || selectedAppt.bookingRef} · {selectedAppt.mrnRef || 'TEMP EMERGENCY'}
                    </div>
                    <h2 className="text-lg font-bold flex items-center gap-2">
                      <Stethoscope className="w-4 h-4 text-[#1668DC]" aria-hidden="true" />
                      <span>{selectedAppt.patientName}</span>
                    </h2>
                  </div>
                  <AcuityBadge acuity={acuity} lang={lang} />
                </div>

                {existingCon?.triageVitals?.thresholdWarnings &&
                  existingCon.triageVitals.thresholdWarnings.length > 0 && (
                    <div className="rounded-lg bg-[#FFFBEB] dark:bg-[#332409] border border-[#FDE68A] dark:border-[#785312] p-3 text-xs space-y-1">
                      {existingCon.triageVitals.thresholdWarnings.map((w, i) => (
                        <div key={i} className="flex items-center gap-1.5 font-medium text-[#B45309] dark:text-[#FBBF24]">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{w}</span>
                        </div>
                      ))}
                    </div>
                  )}

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                  <div>
                    <label className="block text-xs font-medium mb-1">BP Systolic (mmHg) *</label>
                    <input
                      type="number"
                      min={50}
                      max={260}
                      required
                      value={bpSys}
                      onChange={(e) => setBpSys(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">BP Diastolic (mmHg) *</label>
                    <input
                      type="number"
                      min={30}
                      max={160}
                      required
                      value={bpDia}
                      onChange={(e) => setBpDia(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Temperature (°C) *</label>
                    <input
                      type="number"
                      step="0.1"
                      min={32}
                      max={43}
                      required
                      value={tempC}
                      onChange={(e) => setTempC(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Pulse (bpm) *</label>
                    <input
                      type="number"
                      min={30}
                      max={240}
                      required
                      value={pulse}
                      onChange={(e) => setPulse(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Weight (kg) *</label>
                    <input
                      type="number"
                      step="0.1"
                      min={0.5}
                      max={300}
                      required
                      value={weight}
                      onChange={(e) => setWeight(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">SpO2 (%) *</label>
                    <input
                      type="number"
                      min={50}
                      max={100}
                      required
                      value={spo2}
                      onChange={(e) => setSpo2(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Presenting Symptoms *</label>
                  <textarea
                    rows={2}
                    required
                    value={symptoms}
                    onChange={(e) => setSymptoms(e.target.value)}
                    className="w-full p-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-sm"
                  />
                </div>

                <div>
                  <div className="text-xs font-medium mb-1.5">Clinician-Selected Acuity *</div>
                  <div className="grid grid-cols-3 gap-2">
                    {(['EMERGENCY', 'URGENT', 'ROUTINE'] as AcuityLevel[]).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setAcuity(lvl)}
                        className={`min-h-[44px] px-3 rounded-lg border text-xs font-bold cursor-pointer ${
                          acuity === lvl
                            ? lvl === 'EMERGENCY'
                              ? 'bg-[#FF4D4F] text-white border-[#FF4D4F]'
                              : lvl === 'URGENT'
                              ? 'bg-[#F59E0B] text-white border-[#F59E0B]'
                              : 'bg-[#16A34A] text-white border-[#16A34A]'
                            : 'bg-[#F5F8FF] dark:bg-[#17274A] border-[#D6E4FF] dark:border-[#223866]'
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>

                {existingCon?.triageVitals && (
                  <div>
                    <label className="block text-xs font-medium mb-1 text-[#B45309] dark:text-[#FBBF24]">
                      Mandatory Audit Reason to Amend Saved Triage Vitals *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={4}
                      value={amendmentReason}
                      onChange={(e) => setAmendmentReason(e.target.value)}
                      placeholder="e.g., Re-checked SpO2 after oxygen probe repositioned"
                      className="w-full min-h-[44px] px-3 rounded-lg border border-[#FDE68A] dark:border-[#785312] bg-[#FFFBEB] dark:bg-[#332409] text-sm"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[44px] rounded-lg bg-[#1668DC] hover:bg-[#1D74F5] text-white text-sm font-semibold cursor-pointer"
                >
                  {isOffline
                    ? 'Save Triage Draft Offline'
                    : existingCon?.triageVitals
                    ? t('amendVitals')
                    : t('recordVitals')}
                </button>
              </form>

              {/* Separate Read-Only Patient-Reported Home Vitals */}
              <div className="rounded-xl bg-[#E6FAFD] dark:bg-[#0B2D36] border border-[#00B8D9]/40 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold">
                    <HeartPulse className="w-4 h-4 text-[#00B8D9]" aria-hidden="true" />
                    <span>{t('patientReportedSection')}</span>
                  </div>
                  <span className="text-[11px] font-semibold text-[#007B91] dark:text-[#4DD8F0]">
                    Separate from clinician triage vitals
                  </span>
                </div>
                {patientHomeLogs.length === 0 ? (
                  <p className="text-xs text-[#526484] dark:text-[#9AB0D4]">
                    No patient-reported home logs submitted for this patient.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {patientHomeLogs.map((log) => (
                      <div
                        key={log.id}
                        className="p-3 rounded-lg bg-white dark:bg-[#101C36] border border-[#00B8D9]/30 text-xs flex flex-wrap justify-between gap-2"
                      >
                        <div className="tabular-nums">
                          <span className="font-semibold">{log.sourceTag}</span> ·{' '}
                          {log.vitals.bpSystolic ? `BP ${log.vitals.bpSystolic}/${log.vitals.bpDiastolic} · ` : ''}
                          {log.vitals.temperatureC ? `${log.vitals.temperatureC}°C · ` : ''}
                          {log.vitals.pulseBpm ? `${log.vitals.pulseBpm} bpm · ` : ''}
                          {log.vitals.note || ''}
                        </div>
                        <div className="text-[#526484] dark:text-[#9AB0D4] tabular-nums">
                          {new Date(log.recordedTime).toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Temporary Emergency Modal */}
      <AnimatePresence>
        {tempEmOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.18, ease: CLINICAL_EASE }}
              onSubmit={handleStartTempEmergency}
              className="max-w-md w-full bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl p-5 space-y-4"
            >
              <h3 className="font-bold text-base text-[#CF1322] dark:text-[#FF7875] flex items-center gap-2">
                <ShieldAlert className="w-5 h-5" aria-hidden="true" />
                <span>{t('startEmergencyTemp')}</span>
              </h3>
              <p className="text-xs text-[#526484] dark:text-[#9AB0D4]">
                Creates a temporary EMERGENCY record before identity verification and flags it for Reception reconciliation.
              </p>
              <input
                type="text"
                required
                value={tempLabel}
                onChange={(e) => setTempLabel(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-sm"
              />
              <select
                value={tempDept}
                onChange={(e) => setTempDept(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-sm"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nameEn}
                  </option>
                ))}
              </select>
              <textarea
                rows={2}
                required
                value={tempSymptoms}
                onChange={(e) => setTempSymptoms(e.target.value)}
                className="w-full p-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTempEmOpen(false)}
                  className="min-h-[44px] px-4 rounded-lg border border-[#D6E4FF] dark:border-[#223866] text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[44px] px-4 rounded-lg bg-[#FF4D4F] text-white text-xs font-semibold cursor-pointer"
                >
                  Start Emergency Triage
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

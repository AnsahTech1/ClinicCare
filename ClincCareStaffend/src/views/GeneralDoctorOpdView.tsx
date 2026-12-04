import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BedDouble,
  BellRing,
  CheckCircle2,
  ClipboardPlus,
  FlaskConical,
  Lock,
  Pill,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import { HomeVitalsTrendChart } from '../components/HomeVitalsTrendChart';
import { SemanticBadge } from '../components/SemanticBadge';
import { SpecialistEscalationModal } from '../components/SpecialistEscalationModal';
import { useSession } from '../context/SessionContext';
import {
  addConsultDiagnosis,
  addConsultPrescription,
  DIAGNOSTIC_ORDER_CATALOG,
  getDoctorOnSeatStatus,
  ICD10_QUICK_CATALOG,
  orderBaselineDiagnostics,
  requestInpatientAdmission,
  setDoctorOnSeatStatus,
  subscribeClinicalEncounterQueue,
  type ClinicalEncounter,
  type SpecialistReferral,
  type TriageAcuity,
} from '../services/dataService';

type ConsultActionTab = 'diagnosis' | 'rx' | 'diagnostics' | 'admission';

function getAcuityTone(acuity: TriageAcuity | null): 'danger' | 'warning' | 'success' {
  if (acuity === 'EMERGENCY') return 'danger';
  if (acuity === 'URGENT') return 'warning';
  return 'success';
}

export const GeneralDoctorOpdView: React.FC = () => {
  const { activeSession, activeRouteId } = useSession();

  const [encounters, setEncounters] = useState<ClinicalEncounter[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string>('');
  const [onSeat, setOnSeat] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(true);

  // Consultation Action Bar active drawer tab
  const [activeActionTab, setActiveActionTab] = useState<ConsultActionTab>('diagnosis');
  const [escalationOpen, setEscalationOpen] = useState<boolean>(false);

  // Form states for the 4 inline consult actions
  const [icd10Code, setIcd10Code] = useState('R07.9');
  const [icd10Desc, setIcd10Desc] = useState('Chest pain, unspecified');
  const [dxNotes, setDxNotes] = useState('');

  const [drugName, setDrugName] = useState('Amoxicillin');
  const [dosage, setDosage] = useState('500mg');
  const [frequency, setFrequency] = useState('TID');
  const [duration, setDuration] = useState('7 days');

  const [selectedDiagTests, setSelectedDiagTests] = useState<string[]>([
    'Complete Blood Count (CBC)',
    '12-Lead Electrocardiogram (ECG)',
  ]);

  const [targetWard, setTargetWard] = useState('Male Ward');
  const [admissionReason, setAdmissionReason] = useState('');

  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'danger';
    message: string;
    showSpecialistLink?: boolean;
  } | null>(null);

  useEffect(() => {
    setLoading(true);
    getDoctorOnSeatStatus().then(setOnSeat);
    const unsub = subscribeClinicalEncounterQueue(
      (queue) => {
        const doctorQueue = queue.filter((e) => e.queueStage === 'doctor_queue');
        const resolvedList = doctorQueue.length > 0 ? doctorQueue : queue;
        setEncounters(resolvedList);
        setSelectedPatientId((prev) =>
          resolvedList.some((e) => e.patientId === prev) ? prev : resolvedList[0]?.patientId ?? ''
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

  useEffect(() => {
    if (activeRouteId === 'diagnostic-orders' || activeRouteId === 'orders-review') {
      setActiveActionTab('diagnostics');
    } else if (activeRouteId === 'active-consult' || activeRouteId === 'clinical-notes') {
      setActiveActionTab('diagnosis');
    }
  }, [activeRouteId]);

  const selectedEncounter = useMemo(
    () => encounters.find((e) => e.patientId === selectedPatientId) ?? encounters[0] ?? null,
    [encounters, selectedPatientId]
  );

  const replaceEncounter = (updated: ClinicalEncounter) => {
    setEncounters((prev) => prev.map((e) => (e.patientId === updated.patientId ? updated : e)));
  };

  const handleToggleOnSeat = async () => {
    const next = await setDoctorOnSeatStatus(!onSeat);
    setOnSeat(next);
  };

  const handleLogDiagnosis = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedEncounter) return;
    setFeedback(null);
    try {
      const updated = await addConsultDiagnosis(
        selectedEncounter.patientId,
        icd10Code,
        icd10Desc,
        dxNotes,
        activeSession.displayName
      );
      replaceEncounter(updated);
      setDxNotes('');
      setFeedback({
        tone: 'success',
        message: `Logged ICD-10 diagnosis ${icd10Code} for ${updated.patientName}.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err instanceof Error ? err.message : 'Unable to log diagnosis.',
      });
    }
  };

  const handleAddPrescription = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedEncounter) return;
    setFeedback(null);
    try {
      const updated = await addConsultPrescription(
        selectedEncounter.patientId,
        drugName,
        dosage,
        frequency,
        duration,
        activeSession.displayName
      );
      replaceEncounter(updated);
      setFeedback({
        tone: 'success',
        message: `Added e-Prescription (${drugName} ${dosage}) for ${updated.patientName}.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err instanceof Error ? err.message : 'Unable to add e-Prescription.',
      });
    }
  };

  const handleOrderDiagnostics = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedEncounter) return;
    setFeedback(null);
    try {
      const items = DIAGNOSTIC_ORDER_CATALOG.filter((d) =>
        selectedDiagTests.includes(d.testName)
      ).map((d) => ({
        testName: d.testName,
        category: d.category,
        priority: d.defaultPriority,
      }));
      const updated = await orderBaselineDiagnostics(
        selectedEncounter.patientId,
        items,
        activeSession.displayName
      );
      replaceEncounter(updated);
      setFeedback({
        tone: 'success',
        message: `Dispatched ${items.length} baseline diagnostic order(s) for ${updated.patientName}.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err instanceof Error ? err.message : 'Unable to order diagnostics.',
      });
    }
  };

  const handleRequestAdmission = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedEncounter) return;
    setFeedback(null);
    try {
      const updated = await requestInpatientAdmission(
        selectedEncounter.patientId,
        targetWard,
        admissionReason,
        activeSession.displayName
      );
      replaceEncounter(updated);
      setAdmissionReason('');
      setFeedback({
        tone: 'success',
        message: `Inpatient admission requested (${targetWard}) for ${updated.patientName}.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err instanceof Error ? err.message : 'Unable to request admission.',
      });
    }
  };

  const handleEscalated = (referral: SpecialistReferral) => {
    setFeedback({
      tone: 'success',
      message: `Escalated ${referral.patientName} to ${referral.targetSpecialistName} (${referral.id} · SLA ${referral.slaMinutes}m).`,
      showSpecialistLink: true,
    });
  };

  return (
    <div className="space-y-6">
      {/* Active Shift Indicator ("On Seat" & Receiving Walk-Ins) + Queue Selector */}
      <section className="clinic-surface rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div
              className="flex flex-wrap items-center gap-2 text-xs font-medium"
              style={{ color: 'var(--text-secondary)' }}
            >
              <span>General Doctor OPD Consultation</span>
              <span aria-hidden="true">·</span>
              <span>{activeSession.wardScope ?? 'Consult Room 4'}</span>
              <span aria-hidden="true">·</span>
              <span>{activeSession.displayName}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
              Outpatient EHR & Consultation Desk
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div
              className="px-3.5 py-2 rounded-xl border flex items-center gap-3"
              style={{
                backgroundColor: onSeat ? '#ECFDF3' : '#FFFBEB',
                borderColor: onSeat ? '#16A34A' : '#F59E0B',
              }}
            >
              <SemanticBadge
                label={onSeat ? 'On Seat · Receiving Walk-Ins' : 'Away / Shift Paused'}
                tone={onSeat ? 'success' : 'warning'}
              />
              <button
                type="button"
                onClick={handleToggleOnSeat}
                className="text-xs font-bold underline whitespace-nowrap clinic-focus"
                style={{ color: onSeat ? '#15803D' : '#B45309' }}
              >
                {onSeat ? 'Pause Walk-Ins' : 'Resume On Seat'}
              </button>
            </div>
          </div>
        </div>

        {/* Doctor Queue Strip (EMERGENCY pinned at top) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Triaged OPD Queue (Emergency cases pinned first)
            </span>
            <span className="font-mono" style={{ color: 'var(--text-secondary)' }}>
              {encounters.length} active patient(s)
            </span>
          </div>

          {loading ? (
            <div className="text-xs py-2" style={{ color: 'var(--text-secondary)' }}>
              Loading OPD queue...
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {encounters.map((enc) => {
                const selected = selectedEncounter?.patientId === enc.patientId;
                return (
                  <button
                    key={enc.patientId}
                    type="button"
                    onClick={() => setSelectedPatientId(enc.patientId)}
                    className="text-left p-3.5 rounded-xl border transition-colors clinic-focus space-y-1.5"
                    style={{
                      backgroundColor: selected ? 'var(--bg-subtle)' : 'var(--bg-surface)',
                      borderColor: selected ? '#1668DC' : 'var(--border-default)',
                      boxShadow: selected ? '0 0 0 1px #1668DC' : 'none',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono font-semibold" style={{ color: '#1668DC' }}>
                        {enc.mrnOrTempId}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {enc.pinnedTop && (
                          <span
                            className="text-[10px] font-bold px-1.5 py-0.5 rounded"
                            style={{ backgroundColor: '#FF4D4F', color: '#FFFFFF' }}
                          >
                            PINNED TOP
                          </span>
                        )}
                        <SemanticBadge
                          label={enc.acuity ?? 'TRIAGED'}
                          tone={getAcuityTone(enc.acuity)}
                        />
                      </div>
                    </div>

                    <div className="text-sm font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                      {enc.patientName} ({enc.ageYears}y {enc.biologicalSex[0]})
                    </div>
                    <div className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
                      {enc.chiefComplaint}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {feedback && (
        <div
          role="status"
          className="p-3.5 rounded-xl border text-xs font-semibold flex flex-wrap items-center justify-between gap-3"
          style={{
            backgroundColor: feedback.tone === 'success' ? '#ECFDF3' : '#FFF1F0',
            borderColor: feedback.tone === 'success' ? '#16A34A' : '#FF4D4F',
            color: feedback.tone === 'success' ? '#15803D' : '#CF1322',
          }}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback.message}</span>
          </span>
        </div>
      )}

      {selectedEncounter && (
        <>
          {/* Split EHR Workspace: Left = Clinician-Verified EHR | Right = Patient-Reported Home Vitals */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* LEFT PANEL (7 cols): Clinician-Verified Medical History, Allergies & Triage Vitals */}
            <section className="xl:col-span-7 clinic-surface rounded-xl p-6 space-y-5">
              <div
                className="pb-4 border-b flex flex-wrap items-center justify-between gap-3"
                style={{ borderColor: 'var(--border-default)' }}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <ShieldCheck className="w-4 h-4" style={{ color: '#1668DC' }} />
                    <span className="text-xs font-bold" style={{ color: '#1668DC' }}>
                      Clinician-Verified EHR Record
                    </span>
                    <SemanticBadge label="Immutable Clinical Record" tone="success" />
                  </div>
                  <h2 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                    {selectedEncounter.patientName} · {selectedEncounter.mrnOrTempId}
                  </h2>
                </div>

                {selectedEncounter.allergies.length > 0 ? (
                  <SemanticBadge
                    label={`Allergy: ${selectedEncounter.allergies.join(', ')}`}
                    tone="danger"
                  />
                ) : (
                  <SemanticBadge label="NKDA" tone="success" />
                )}
              </div>

              {/* Current Clinician Triage Vitals */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold" style={{ color: 'var(--text-primary)' }}>
                    Current Triage Vitals
                  </span>
                  {selectedEncounter.triageVitals && (
                    <span className="font-mono" style={{ color: 'var(--text-secondary)' }}>
                      Recorded {selectedEncounter.triageVitals.recordedAt} by{' '}
                      {selectedEncounter.triageVitals.recordedBy}
                    </span>
                  )}
                </div>

                {selectedEncounter.triageVitals ? (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    {[
                      { label: 'BP (mmHg)', val: selectedEncounter.triageVitals.bloodPressure },
                      { label: 'Temp (°C)', val: `${selectedEncounter.triageVitals.temperatureC}°` },
                      { label: 'Pulse (bpm)', val: String(selectedEncounter.triageVitals.pulseBpm) },
                      { label: 'Weight (kg)', val: String(selectedEncounter.triageVitals.weightKg) },
                      { label: 'SpO2 (%)', val: `${selectedEncounter.triageVitals.spo2Percent}%` },
                    ].map((stat) => (
                      <div
                        key={stat.label}
                        className="p-3 rounded-lg border"
                        style={{
                          backgroundColor: 'var(--bg-subtle)',
                          borderColor: 'var(--border-default)',
                        }}
                      >
                        <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                          {stat.label}
                        </div>
                        <div
                          className="text-base font-bold font-mono tabular-nums mt-0.5"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {stat.val}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div
                    className="p-3 rounded-lg border text-xs"
                    style={{
                      backgroundColor: '#FFFBEB',
                      borderColor: '#F59E0B',
                      color: '#B45309',
                    }}
                  >
                    Triage vitals pending capture by Triage Nurse.
                  </div>
                )}
              </div>

              {/* Verified Medical History */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                  Clinician-Verified Medical History
                </h3>
                <ul className="space-y-1.5">
                  {selectedEncounter.verifiedMedicalHistory.map((line) => (
                    <li
                      key={line}
                      className="px-3 py-2 rounded-lg border text-xs"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-default)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {line}
                    </li>
                  ))}
                </ul>
              </div>

              {/* Active Encounter Summary (Logged Dx / Rx / Diagnostics / Admission) */}
              {(selectedEncounter.diagnoses.length > 0 ||
                selectedEncounter.prescriptions.length > 0 ||
                selectedEncounter.diagnosticOrders.length > 0 ||
                selectedEncounter.admissionRequest) && (
                <div
                  className="pt-4 border-t space-y-3"
                  style={{ borderColor: 'var(--border-default)' }}
                >
                  <h3 className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                    Active Consultation Entries
                  </h3>

                  {selectedEncounter.diagnoses.map((dx) => (
                    <div
                      key={dx.id}
                      className="p-2.5 rounded-lg border text-xs flex items-center justify-between gap-2"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-default)',
                      }}
                    >
                      <span>
                        <strong className="font-mono" style={{ color: '#1668DC' }}>
                          {dx.icd10Code}
                        </strong>{' '}
                        · {dx.description}
                        {dx.notes ? ` — ${dx.notes}` : ''}
                      </span>
                      <span className="font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        {dx.loggedAt}
                      </span>
                    </div>
                  ))}

                  {selectedEncounter.prescriptions.map((rx) => (
                    <div
                      key={rx.id}
                      className="p-2.5 rounded-lg border text-xs flex items-center justify-between gap-2"
                      style={{
                        backgroundColor: '#ECFDF3',
                        borderColor: '#16A34A',
                        color: '#15803D',
                      }}
                    >
                      <span className="font-semibold">
                        Rx: {rx.drugName} {rx.dosage} · {rx.frequency} × {rx.duration}
                      </span>
                      <span className="font-mono text-[11px]">{rx.orderedAt}</span>
                    </div>
                  ))}

                  {selectedEncounter.diagnosticOrders.map((ord) => (
                    <div
                      key={ord.id}
                      className="p-2.5 rounded-lg border text-xs flex items-center justify-between gap-2"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-default)',
                      }}
                    >
                      <span>
                        {ord.category}: <strong>{ord.testName}</strong>
                      </span>
                      <SemanticBadge
                        label={ord.priority}
                        tone={ord.priority === 'STAT' ? 'danger' : 'info'}
                      />
                    </div>
                  ))}

                  {selectedEncounter.admissionRequest && (
                    <div
                      className="p-3 rounded-lg border text-xs flex items-center justify-between gap-2"
                      style={{
                        backgroundColor: '#E6FAFD',
                        borderColor: '#00B8D9',
                        color: '#007A99',
                      }}
                    >
                      <span className="font-semibold">
                        Admission Requested: {selectedEncounter.admissionRequest.targetWard} —{' '}
                        {selectedEncounter.admissionRequest.reason}
                      </span>
                      <SemanticBadge label="Admission Queued" tone="info" />
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* RIGHT PANEL (5 cols): Patient-Reported Home Vitals (Fresh Aqua #00B8D9) */}
            <section
              className="xl:col-span-5 rounded-xl border p-6 space-y-4"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: '#00B8D9',
                boxShadow: 'var(--shadow-card)',
              }}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Activity className="w-4 h-4" style={{ color: '#00B8D9' }} />
                    <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                      Patient-Reported Home Vitals
                    </h2>
                  </div>
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Read-only self-tracked trend. Separated from clinician EHR records.
                  </p>
                </div>
                <SemanticBadge label="Home Log · Read-Only" tone="info" />
              </div>

              <div
                className="px-3 py-2 rounded-lg border flex items-center gap-2 text-[11px] font-semibold"
                style={{
                  backgroundColor: '#E6FAFD',
                  borderColor: '#00B8D9',
                  color: '#007A99',
                }}
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>Self-reported entries never overwrite clinician-verified triage vitals.</span>
              </div>

              <HomeVitalsTrendChart points={selectedEncounter.homeVitalsSeries} />
            </section>
          </div>

          {/* Consultation Action Bar */}
          <section className="clinic-surface rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'diagnosis', label: 'Log ICD-10 Diagnosis', icon: ClipboardPlus },
                    { id: 'rx', label: 'Add e-Prescription', icon: Pill },
                    { id: 'diagnostics', label: 'Order Lab / Radiology', icon: FlaskConical },
                    { id: 'admission', label: 'Request Inpatient Admission', icon: BedDouble },
                  ] as const
                ).map((tab) => {
                  const active = activeActionTab === tab.id;
                  const Icon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveActionTab(tab.id)}
                      className="px-3.5 py-2 rounded-lg border text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors clinic-focus"
                      style={{
                        backgroundColor: active ? '#1668DC' : 'var(--bg-subtle)',
                        borderColor: active ? '#1668DC' : 'var(--border-default)',
                        color: active ? '#FFFFFF' : 'var(--text-primary)',
                      }}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setEscalationOpen(true)}
                className="px-4 py-2.5 rounded-lg text-xs font-bold text-white inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors clinic-focus"
                style={{ backgroundColor: '#FF4D4F' }}
              >
                <BellRing className="w-4 h-4" />
                <span>Escalate to Specialist</span>
              </button>
            </div>

            {/* Active Action Panel */}
            {activeActionTab === 'diagnosis' && (
              <form
                onSubmit={handleLogDiagnosis}
                className="p-4 rounded-xl border grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-default)',
                }}
              >
                <div className="sm:col-span-5 space-y-1">
                  <label
                    htmlFor="dx-icd-select"
                    className="block text-xs font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    ICD-10 Diagnosis
                  </label>
                  <select
                    id="dx-icd-select"
                    value={icd10Code}
                    onChange={(e) => {
                      const code = e.target.value;
                      setIcd10Code(code);
                      const found = ICD10_QUICK_CATALOG.find((c) => c.code === code);
                      if (found) setIcd10Desc(found.description);
                    }}
                    className="w-full h-10 px-3 rounded-lg border text-xs clinic-focus"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-default)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {ICD10_QUICK_CATALOG.map((item) => (
                      <option key={item.code} value={item.code}>
                        {item.code} — {item.description}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-5 space-y-1">
                  <label
                    htmlFor="dx-notes"
                    className="block text-xs font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Clinical Encounter Note
                  </label>
                  <input
                    id="dx-notes"
                    type="text"
                    value={dxNotes}
                    onChange={(e) => setDxNotes(e.target.value)}
                    placeholder="Differential, physical exam findings..."
                    className="w-full h-10 px-3 rounded-lg border text-xs clinic-focus"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-default)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>

                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    className="w-full h-10 rounded-lg text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 clinic-focus"
                    style={{ backgroundColor: '#1668DC' }}
                  >
                    <Stethoscope className="w-3.5 h-3.5" />
                    <span>Log Dx</span>
                  </button>
                </div>
              </form>
            )}

            {activeActionTab === 'rx' && (
              <form
                onSubmit={handleAddPrescription}
                className="p-4 rounded-xl border grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-default)',
                }}
              >
                <div className="sm:col-span-4 space-y-1">
                  <label
                    htmlFor="rx-drug"
                    className="block text-xs font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Medication Name
                  </label>
                  <input
                    id="rx-drug"
                    type="text"
                    required
                    value={drugName}
                    onChange={(e) => setDrugName(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border text-xs clinic-focus"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-default)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <label
                    htmlFor="rx-dose"
                    className="block text-xs font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Dosage
                  </label>
                  <input
                    id="rx-dose"
                    type="text"
                    required
                    value={dosage}
                    onChange={(e) => setDosage(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border text-xs font-mono clinic-focus"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-default)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <label
                    htmlFor="rx-freq"
                    className="block text-xs font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Frequency
                  </label>
                  <input
                    id="rx-freq"
                    type="text"
                    value={frequency}
                    onChange={(e) => setFrequency(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border text-xs font-mono clinic-focus"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-default)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <label
                    htmlFor="rx-dur"
                    className="block text-xs font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Duration
                  </label>
                  <input
                    id="rx-dur"
                    type="text"
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border text-xs font-mono clinic-focus"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-default)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    className="w-full h-10 rounded-lg text-xs font-semibold text-white clinic-focus"
                    style={{ backgroundColor: '#1668DC' }}
                  >
                    Sign e-Rx
                  </button>
                </div>
              </form>
            )}

            {activeActionTab === 'diagnostics' && (
              <form
                onSubmit={handleOrderDiagnostics}
                className="p-4 rounded-xl border space-y-3"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-default)',
                }}
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {DIAGNOSTIC_ORDER_CATALOG.map((item) => {
                    const checked = selectedDiagTests.includes(item.testName);
                    return (
                      <label
                        key={item.testName}
                        className="p-2.5 rounded-lg border flex items-center justify-between gap-2 text-xs cursor-pointer"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: checked ? '#1668DC' : 'var(--border-default)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedDiagTests((prev) =>
                                prev.includes(item.testName)
                                  ? prev.filter((x) => x !== item.testName)
                                  : [...prev, item.testName]
                              )
                            }
                            className="rounded"
                          />
                          <span className="truncate font-medium">{item.testName}</span>
                        </span>
                        <span
                          className="text-[10px] font-mono shrink-0"
                          style={{
                            color: item.defaultPriority === 'STAT' ? '#CF1322' : 'var(--text-secondary)',
                          }}
                        >
                          {item.category}
                        </span>
                      </label>
                    );
                  })}
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="h-10 px-4 rounded-lg text-xs font-semibold text-white clinic-focus"
                    style={{ backgroundColor: '#1668DC' }}
                  >
                    Dispatch Selected Lab / Radiology Orders
                  </button>
                </div>
              </form>
            )}

            {activeActionTab === 'admission' && (
              <form
                onSubmit={handleRequestAdmission}
                className="p-4 rounded-xl border grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-default)',
                }}
              >
                <div className="sm:col-span-4 space-y-1">
                  <label
                    htmlFor="adm-ward"
                    className="block text-xs font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Target Inpatient Ward
                  </label>
                  <select
                    id="adm-ward"
                    value={targetWard}
                    onChange={(e) => setTargetWard(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border text-xs clinic-focus"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-default)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="Male Ward">Male Ward</option>
                    <option value="Female Ward">Female Ward</option>
                    <option value="Pediatric Ward">Pediatric Ward</option>
                    <option value="Maternity Ward">Maternity Ward</option>
                    <option value="Acute Telemetry Bay">Acute Telemetry Bay</option>
                  </select>
                </div>
                <div className="sm:col-span-6 space-y-1">
                  <label
                    htmlFor="adm-reason"
                    className="block text-xs font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Clinical Indication for Admission
                  </label>
                  <input
                    id="adm-reason"
                    type="text"
                    required
                    value={admissionReason}
                    onChange={(e) => setAdmissionReason(e.target.value)}
                    placeholder="e.g. Continuous telemetry & serial Troponin monitoring"
                    className="w-full h-10 px-3 rounded-lg border text-xs clinic-focus"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-default)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    className="w-full h-10 rounded-lg text-xs font-semibold text-white clinic-focus"
                    style={{ backgroundColor: '#1668DC' }}
                  >
                    Request Bed
                  </button>
                </div>
              </form>
            )}
          </section>
        </>
      )}

      <SpecialistEscalationModal
        open={escalationOpen}
        encounter={selectedEncounter}
        referringDoctor={activeSession.displayName}
        onClose={() => setEscalationOpen(false)}
        onEscalated={handleEscalated}
      />
    </div>
  );
};

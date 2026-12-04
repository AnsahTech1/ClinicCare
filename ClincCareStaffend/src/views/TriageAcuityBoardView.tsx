import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  HeartPulse,
  Send,
  Thermometer,
} from 'lucide-react';
import { SemanticBadge } from '../components/SemanticBadge';
import { useSession } from '../context/SessionContext';
import {
  subscribeClinicalEncounterQueue,
  submitTriageAssessment,
  type ClinicalEncounter,
  type TriageAcuity,
} from '../services/dataService';

function getAcuityBadgeProps(acuity: TriageAcuity | null): {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'info';
} {
  if (acuity === 'EMERGENCY') return { label: 'EMERGENCY', tone: 'danger' };
  if (acuity === 'URGENT') return { label: 'URGENT', tone: 'warning' };
  if (acuity === 'ROUTINE') return { label: 'ROUTINE', tone: 'success' };
  return { label: 'Awaiting Vitals', tone: 'warning' };
}

export const TriageAcuityBoardView: React.FC = () => {
  const { activeSession, activeRouteId } = useSession();

  const [encounters, setEncounters] = useState<ClinicalEncounter[]>([]);
  const [loading, setLoading] = useState(true);
  const [queueFilter, setQueueFilter] = useState<'waiting' | 'all'>('waiting');
  const [selectedPatientId, setSelectedPatientId] = useState<string>('');

  // Vitals & Acuity form state
  const [bloodPressure, setBloodPressure] = useState('176/102');
  const [temperatureC, setTemperatureC] = useState('37.2');
  const [pulseBpm, setPulseBpm] = useState('104');
  const [weightKg, setWeightKg] = useState('78.0');
  const [spo2Percent, setSpo2Percent] = useState('92');
  const [acuity, setAcuity] = useState<TriageAcuity>('EMERGENCY');
  const [chiefComplaint, setChiefComplaint] = useState('');
  const [highRiskMaternity, setHighRiskMaternity] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'danger';
    message: string;
  } | null>(null);

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeClinicalEncounterQueue(
      (list) => {
        setEncounters(list);
        setSelectedPatientId((prev) =>
          list.some((e) => e.patientId === prev) ? prev : list[0]?.patientId ?? ''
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
    if (activeRouteId === 'maternity-alerts') {
      setQueueFilter('all');
    }
  }, [activeRouteId]);

  const visibleQueue = useMemo(() => {
    if (activeRouteId === 'maternity-alerts') {
      return encounters.filter((e) => e.highRiskMaternity || e.biologicalSex === 'Female');
    }
    if (queueFilter === 'waiting') {
      const waiting = encounters.filter((e) => e.queueStage === 'waiting_triage');
      return waiting.length > 0 ? waiting : encounters;
    }
    return encounters;
  }, [encounters, queueFilter, activeRouteId]);

  const selectedEncounter = useMemo(
    () =>
      encounters.find((e) => e.patientId === selectedPatientId) ?? visibleQueue[0] ?? null,
    [encounters, visibleQueue, selectedPatientId]
  );

  // Populate vitals form when selecting a patient
  useEffect(() => {
    if (!selectedEncounter) return;
    setChiefComplaint(selectedEncounter.chiefComplaint);
    setHighRiskMaternity(selectedEncounter.highRiskMaternity);
    if (selectedEncounter.triageVitals) {
      setBloodPressure(selectedEncounter.triageVitals.bloodPressure);
      setTemperatureC(String(selectedEncounter.triageVitals.temperatureC));
      setPulseBpm(String(selectedEncounter.triageVitals.pulseBpm));
      setWeightKg(String(selectedEncounter.triageVitals.weightKg));
      setSpo2Percent(String(selectedEncounter.triageVitals.spo2Percent));
      setAcuity(selectedEncounter.acuity ?? 'ROUTINE');
    } else if (selectedEncounter.patientId === 'pat-triage-1') {
      setBloodPressure('176/102');
      setTemperatureC('37.1');
      setPulseBpm('104');
      setWeightKg('81.5');
      setSpo2Percent('92');
      setAcuity('EMERGENCY');
    } else if (selectedEncounter.patientId === 'pat-triage-2') {
      setBloodPressure('148/94');
      setTemperatureC('36.9');
      setPulseBpm('94');
      setWeightKg('74.0');
      setSpo2Percent('97');
      setAcuity('URGENT');
    } else {
      setBloodPressure('120/80');
      setTemperatureC('36.8');
      setPulseBpm('78');
      setWeightKg('68.0');
      setSpo2Percent('98');
      setAcuity('ROUTINE');
    }
  }, [selectedEncounter?.patientId]);

  const waitingCount = encounters.filter((e) => e.queueStage === 'waiting_triage').length;
  const emergencyCount = encounters.filter((e) => e.acuity === 'EMERGENCY').length;
  const maternityCount = encounters.filter((e) => e.highRiskMaternity).length;

  const handleSendToDoctorQueue = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedEncounter) return;
    setFeedback(null);
    setSubmitting(true);
    try {
      const updated = await submitTriageAssessment({
        patientId: selectedEncounter.patientId,
        bloodPressure,
        temperatureC: parseFloat(temperatureC),
        pulseBpm: parseFloat(pulseBpm),
        weightKg: parseFloat(weightKg),
        spo2Percent: parseFloat(spo2Percent),
        acuity,
        chiefComplaint,
        highRiskMaternity,
        nurseName: activeSession.displayName,
      });

      setFeedback({
        tone: 'success',
        message:
          updated.acuity === 'EMERGENCY'
            ? `${updated.patientName} scored EMERGENCY and pinned to the top of the General Doctor queue.`
            : `${updated.patientName} triaged as ${updated.acuity} and sent to General Doctor queue.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err instanceof Error ? err.message : 'Unable to save triage vitals.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="clinic-surface rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div
            className="flex flex-wrap items-center gap-2 text-xs font-medium"
            style={{ color: 'var(--text-secondary)' }}
          >
            <span>Triage Nurse Station</span>
            <span aria-hidden="true">·</span>
            <span>{activeSession.wardScope ?? 'Triage Bay 1–3'}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
            Triage Acuity Board & Baseline Vitals
          </h1>
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            Record baseline vitals, assign clinical acuity, and dispatch patients to the General Doctor OPD queue.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <SemanticBadge label={`${waitingCount} Waiting Triage`} tone="warning" />
          <SemanticBadge label={`${emergencyCount} Emergency Pinned`} tone="danger" />
          <SemanticBadge label={`${maternityCount} High-Risk Maternity`} tone="danger" />
        </div>
      </section>

      {feedback && (
        <div
          role="status"
          className="p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3"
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

      {/* Main Split: Waiting Room Queue (5 cols) + Baseline Vitals & Acuity Form (7 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Live Waiting Room Queue */}
        <section className="xl:col-span-5 clinic-surface rounded-xl overflow-hidden">
          <div
            className="p-5 border-b flex items-center justify-between gap-3"
            style={{ borderColor: 'var(--border-default)' }}
          >
            <div>
              <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                Live Waiting Room Queue
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                Select a patient to record baseline vitals
              </p>
            </div>

            <div
              className="inline-flex p-0.5 rounded-lg border"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-default)',
              }}
            >
              <button
                type="button"
                onClick={() => setQueueFilter('waiting')}
                className="px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap clinic-focus"
                style={{
                  backgroundColor: queueFilter === 'waiting' ? '#1668DC' : 'transparent',
                  color: queueFilter === 'waiting' ? '#FFFFFF' : 'var(--text-secondary)',
                }}
              >
                Waiting
              </button>
              <button
                type="button"
                onClick={() => setQueueFilter('all')}
                className="px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap clinic-focus"
                style={{
                  backgroundColor: queueFilter === 'all' ? '#1668DC' : 'transparent',
                  color: queueFilter === 'all' ? '#FFFFFF' : 'var(--text-secondary)',
                }}
              >
                All Today
              </button>
            </div>
          </div>

          {loading ? (
            <div className="p-6 text-xs" style={{ color: 'var(--text-secondary)' }}>
              Loading triage queue...
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--border-default)' }}>
              {visibleQueue.map((item) => {
                const selected = selectedEncounter?.patientId === item.patientId;
                const badge = getAcuityBadgeProps(item.acuity);
                return (
                  <button
                    key={item.patientId}
                    type="button"
                    onClick={() => setSelectedPatientId(item.patientId)}
                    className="w-full text-left p-4 transition-colors clinic-focus space-y-2"
                    style={{
                      backgroundColor: selected ? 'var(--bg-subtle)' : 'var(--bg-surface)',
                      borderColor: 'var(--border-default)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono font-semibold" style={{ color: '#1668DC' }}>
                          {item.mrnOrTempId}
                        </span>
                        <span style={{ color: 'var(--text-secondary)' }}>·</span>
                        <span className="font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                          {item.arrivalTime}
                        </span>
                      </div>
                      <SemanticBadge label={badge.label} tone={badge.tone} />
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                        {item.patientName}
                      </span>
                      <span className="text-xs font-mono" style={{ color: 'var(--text-secondary)' }}>
                        {item.ageYears}y · {item.biologicalSex[0]}
                      </span>
                    </div>

                    <p className="text-xs line-clamp-2" style={{ color: 'var(--text-secondary)' }}>
                      {item.chiefComplaint}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {item.highRiskMaternity && (
                        <SemanticBadge label="High-Risk Maternity" tone="danger" />
                      )}
                      {item.queueStage === 'doctor_queue' && (
                        <span className="text-[11px] font-semibold" style={{ color: '#15803D' }}>
                          Sent to Doctor Queue
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Baseline Vitals Form & Acuity Selector */}
        <section className="xl:col-span-7 clinic-surface rounded-xl p-6 space-y-6">
          {selectedEncounter ? (
            <form onSubmit={handleSendToDoctorQueue} className="space-y-5">
              <div
                className="pb-4 border-b flex flex-wrap items-center justify-between gap-3"
                style={{ borderColor: 'var(--border-default)' }}
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                      {selectedEncounter.patientName}
                    </h2>
                    <span
                      className="text-xs font-mono font-semibold px-2 py-0.5 rounded-md"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        color: '#1668DC',
                      }}
                    >
                      {selectedEncounter.mrnOrTempId}
                    </span>
                    {selectedEncounter.allergies.length > 0 && (
                      <SemanticBadge
                        label={`Allergy: ${selectedEncounter.allergies.join(', ')}`}
                        tone="danger"
                      />
                    )}
                  </div>
                  <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                    Age {selectedEncounter.ageYears} yrs · {selectedEncounter.biologicalSex} · Blood{' '}
                    {selectedEncounter.bloodGroup}
                  </p>
                </div>

                <HeartPulse className="w-6 h-6 shrink-0" style={{ color: '#1668DC' }} />
              </div>

              {/* 5 Baseline Vitals Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="triage-bp"
                    className="block text-xs font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Blood Pressure (mmHg)
                  </label>
                  <input
                    id="triage-bp"
                    type="text"
                    required
                    value={bloodPressure}
                    onChange={(e) => setBloodPressure(e.target.value)}
                    placeholder="120/80"
                    className="w-full h-10 px-3 rounded-lg border text-sm font-mono tabular-nums clinic-focus"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-default)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="triage-temp"
                    className="block text-xs font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Temperature (°C)
                  </label>
                  <div className="relative">
                    <Thermometer
                      className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      style={{ color: 'var(--text-secondary)' }}
                    />
                    <input
                      id="triage-temp"
                      type="number"
                      step="0.1"
                      min="30"
                      max="45"
                      required
                      value={temperatureC}
                      onChange={(e) => setTemperatureC(e.target.value)}
                      className="w-full h-10 pl-8 pr-3 rounded-lg border text-sm font-mono tabular-nums clinic-focus"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-default)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="triage-pulse"
                    className="block text-xs font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Pulse (bpm)
                  </label>
                  <div className="relative">
                    <Activity
                      className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      style={{ color: 'var(--text-secondary)' }}
                    />
                    <input
                      id="triage-pulse"
                      type="number"
                      min="25"
                      max="240"
                      required
                      value={pulseBpm}
                      onChange={(e) => setPulseBpm(e.target.value)}
                      className="w-full h-10 pl-8 pr-3 rounded-lg border text-sm font-mono tabular-nums clinic-focus"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-default)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="triage-weight"
                    className="block text-xs font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Weight (kg)
                  </label>
                  <input
                    id="triage-weight"
                    type="number"
                    step="0.1"
                    min="1"
                    max="350"
                    required
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border text-sm font-mono tabular-nums clinic-focus"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-default)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="triage-spo2"
                    className="block text-xs font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    SpO2 (%)
                  </label>
                  <input
                    id="triage-spo2"
                    type="number"
                    min="50"
                    max="100"
                    required
                    value={spo2Percent}
                    onChange={(e) => setSpo2Percent(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border text-sm font-mono tabular-nums clinic-focus"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-default)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>

                <div className="flex items-end pb-1">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={highRiskMaternity}
                      onChange={(e) => setHighRiskMaternity(e.target.checked)}
                      className="rounded"
                    />
                    <span style={{ color: highRiskMaternity ? '#CF1322' : 'var(--text-primary)' }}>
                      Flag High-Risk Maternity
                    </span>
                  </label>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="triage-complaint"
                  className="block text-xs font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Triage Chief Complaint & Assessment Notes
                </label>
                <input
                  id="triage-complaint"
                  type="text"
                  value={chiefComplaint}
                  onChange={(e) => setChiefComplaint(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border text-sm clinic-focus"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              {/* Acuity Selector: ROUTINE / URGENT / EMERGENCY */}
              <div className="space-y-2.5">
                <span className="block text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                  Acuity Selector
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {(
                    [
                      {
                        level: 'ROUTINE' as TriageAcuity,
                        tone: 'success' as const,
                        desc: 'Standard OPD sequence',
                        activeBorder: '#16A34A',
                        activeBg: '#ECFDF3',
                      },
                      {
                        level: 'URGENT' as TriageAcuity,
                        tone: 'warning' as const,
                        desc: 'Priority clinical review',
                        activeBorder: '#F59E0B',
                        activeBg: '#FFFBEB',
                      },
                      {
                        level: 'EMERGENCY' as TriageAcuity,
                        tone: 'danger' as const,
                        desc: 'Pins to top of Doctor queue',
                        activeBorder: '#FF4D4F',
                        activeBg: '#FFF1F0',
                      },
                    ] as const
                  ).map((opt) => {
                    const selected = acuity === opt.level;
                    return (
                      <button
                        key={opt.level}
                        type="button"
                        onClick={() => setAcuity(opt.level)}
                        className="text-left p-3.5 rounded-xl border transition-colors clinic-focus space-y-1.5"
                        style={{
                          backgroundColor: selected ? opt.activeBg : 'var(--bg-surface)',
                          borderColor: selected ? opt.activeBorder : 'var(--border-default)',
                          boxShadow: selected ? `0 0 0 1px ${opt.activeBorder}` : 'none',
                        }}
                      >
                        <SemanticBadge label={opt.level} tone={opt.tone} />
                        <div
                          className="text-[11px] font-medium"
                          style={{
                            color: selected
                              ? opt.level === 'EMERGENCY'
                                ? '#CF1322'
                                : opt.level === 'URGENT'
                                  ? '#B45309'
                                  : '#15803D'
                              : 'var(--text-secondary)',
                          }}
                        >
                          {opt.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {acuity === 'EMERGENCY' && (
                  <div
                    className="p-3 rounded-lg border flex items-center gap-2 text-xs font-semibold"
                    style={{
                      backgroundColor: '#FFF1F0',
                      borderColor: '#FF4D4F',
                      color: '#CF1322',
                    }}
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      EMERGENCY priority will immediately pin {selectedEncounter.patientName} to the top of the General Doctor queue.
                    </span>
                  </div>
                )}
              </div>

              {/* Warm Amber (#F59E0B, text #FFFFFF) Send to Doctor Queue Button */}
              <div className="pt-2 flex items-center justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="h-11 px-6 rounded-lg text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors clinic-focus"
                  style={{
                    backgroundColor: '#F59E0B',
                    color: '#FFFFFF',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = '#D97706';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = '#F59E0B';
                  }}
                >
                  <Send className="w-4 h-4" />
                  <span>{submitting ? 'Dispatching...' : 'Send to Doctor Queue'}</span>
                </button>
              </div>
            </form>
          ) : (
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              No patient selected.
            </p>
          )}
        </section>
      </div>
    </div>
  );
};

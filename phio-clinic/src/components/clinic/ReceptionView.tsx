import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Lock,
  QrCode,
  Search,
  ShieldAlert,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import type { Appointment, AppointmentStatus } from '../../types/opd.ts';
import { AcuityBadge } from '../StatusIndicators.tsx';

export const ReceptionView: React.FC = () => {
  const {
    lang,
    t,
    appointments,
    masterPatients,
    departments,
    activeStaff,
    isOffline,
    apiFetch,
    refreshClinicDashboard,
    enqueueOfflineItem,
    logRecordOpen,
  } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [deptFilter, setDeptFilter] = useState<string>('ALL');
  const [selectedAppt, setSelectedAppt] = useState<Appointment | null>(null);

  // Verification state
  const [idVerifiedCheck, setIdVerifiedCheck] = useState(false);
  const [docType, setDocType] = useState('National ID');
  const [docRef, setDocRef] = useState('CM-ID-VERIFIED-01');
  const [selectedLinkMrn, setSelectedLinkMrn] = useState<string>('');
  const [verifyIdemKey, setVerifyIdemKey] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  // Supervisor identity correction state
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const [corrDob, setCorrDob] = useState('');
  const [corrSex, setCorrSex] = useState<'M' | 'F'>('F');
  const [corrReason, setCorrReason] = useState('');

  // QR lookup state
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [manualQrRef, setManualQrRef] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Walk-in registration state
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [wiName, setWiName] = useState('');
  const [wiDob, setWiDob] = useState('');
  const [wiSex, setWiSex] = useState<'M' | 'F'>('M');
  const [wiPhone, setWiPhone] = useState('+2376');
  const [wiDept, setWiDept] = useState('DEPT-GM');
  const [wiReason, setWiReason] = useState('');
  const [wiDocType, setWiDocType] = useState('National ID');
  const [wiDocRef, setWiDocRef] = useState('WALKIN-ID-01');
  const [wiVerified, setWiVerified] = useState(false);
  const [wiSelectedMrn, setWiSelectedMrn] = useState<string>('');

  const statusCounts = {
    BOOKED: appointments.filter((a) => a.status === 'BOOKED').length,
    ARRIVED: appointments.filter((a) => a.status === 'ARRIVED').length,
    WAITING: appointments.filter((a) => a.status === 'WAITING').length,
    IN_TRIAGE: appointments.filter((a) => a.status === 'IN_TRIAGE').length,
    WITH_DOCTOR: appointments.filter((a) => a.status === 'WITH_DOCTOR').length,
    ESCALATED: appointments.filter((a) => a.status === 'ESCALATED').length,
    NO_SHOW: appointments.filter((a) => a.status === 'NO_SHOW').length,
  };

  const filtered = appointments.filter((a) => {
    if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
    if (deptFilter !== 'ALL' && a.departmentId !== deptFilter) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    return (
      a.patientName.toLowerCase().includes(q) ||
      a.phone.toLowerCase().includes(q) ||
      (a.mrnRef && a.mrnRef.toLowerCase().includes(q)) ||
      a.bookingRef.toLowerCase().includes(q) ||
      (a.queueNumber && a.queueNumber.toLowerCase().includes(q))
    );
  });

  const openPatientDrawer = (appt: Appointment) => {
    setSelectedAppt(appt);
    setIdVerifiedCheck(false);
    setDocType(appt.idDocType || 'National ID');
    setDocRef(appt.idDocName || 'ID-CHECKED-AT-DESK');
    setSelectedLinkMrn(
      appt.patientId.startsWith('CANDIDATE:') ? appt.patientId.replace('CANDIDATE:', '') : ''
    );
    setVerifyIdemKey(`IDEM-VERIFY-${appt.id}-${Date.now()}`);
    setCorrectionOpen(false);
    setCorrDob(appt.dob !== 'UNKNOWN' ? appt.dob : '');
    setCorrSex(appt.sex);
    setCorrReason('');
    setFeedback(null);
    logRecordOpen('APPOINTMENT', appt.bookingRef);
  };

  useEffect(() => {
    if (selectedAppt) {
      const latest = appointments.find((a) => a.id === selectedAppt.id);
      if (latest) setSelectedAppt(latest);
    }
  }, [appointments, selectedAppt]);

  // Stop camera stream on close
  useEffect(() => {
    const videoEl = videoRef.current;
    return () => {
      if (videoEl?.srcObject) {
        const stream = videoEl.srcObject as MediaStream;
        stream.getTracks().forEach((tr) => tr.stop());
      }
    };
  }, [qrModalOpen]);

  const startQrCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        lang === 'fr'
          ? 'Caméra non disponible dans ce navigateur. Utilisez la saisie manuelle.'
          : 'Camera API unavailable in this browser. Use manual reference entry below.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch {
      setCameraError(
        lang === 'fr'
          ? 'Accès caméra refusé ou absent. Utilisez la saisie manuelle ci-dessous.'
          : 'Camera access denied or unavailable. Use manual reference entry below.'
      );
    }
  };

  const handleQrLookupSubmit = (refVal: string) => {
    const target = refVal.trim().toUpperCase();
    const match = appointments.find((a) => a.bookingRef.toUpperCase() === target);
    if (!match) {
      setCameraError(`No booking found for ${target}`);
      return;
    }
    setQrModalOpen(false);
    setSearchQuery(target);
    openPatientDrawer(match);
  };

  const handleVerifyAndCheckIn = async () => {
    if (!selectedAppt) return;
    setFeedback(null);
    if (!idVerifiedCheck) {
      setFeedback({ type: 'err', msg: t('identityVerifiedCheckbox') });
      return;
    }
    setActionBusy(true);
    try {
      const res = await apiFetch<{ appointment: Appointment; mrn: string; queueNumber: string }>(
        `/api/clinic/appointments/${selectedAppt.id}/verify-checkin`,
        {
          method: 'POST',
          headers: { 'X-Idempotency-Key': verifyIdemKey },
          body: JSON.stringify({
            identityDocumentVerified: true,
            documentType: docType,
            documentRef: docRef,
            linkExistingMrn: selectedLinkMrn || null,
          }),
        }
      );
      await refreshClinicDashboard();
      setFeedback({
        type: 'ok',
        msg:
          lang === 'fr'
            ? `Identité vérifiée · MRN activé (${res.appointment.mrnRef}) · Ticket ${res.appointment.queueNumber}`
            : `Identity verified · MRN activated (${res.appointment.mrnRef}) · Token ${res.appointment.queueNumber}`,
      });
    } catch (err) {
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : 'Check-in failed.' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleSupervisorCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAppt) return;
    setActionBusy(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/clinic/appointments/${selectedAppt.id}/correct-identity`, {
        method: 'POST',
        body: JSON.stringify({ dob: corrDob, sex: corrSex, reason: corrReason }),
      });
      await refreshClinicDashboard();
      setCorrectionOpen(false);
      setFeedback({
        type: 'ok',
        msg: lang === 'fr' ? 'Correction d’identité journalisée.' : 'Identity correction saved and audited.',
      });
    } catch (err) {
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : 'Correction denied.' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleMarkNoShow = async (appt: Appointment) => {
    setActionBusy(true);
    try {
      await apiFetch(`/api/clinic/appointments/${appt.id}/no-show`, { method: 'POST' });
      await refreshClinicDashboard();
      setFeedback({ type: 'ok', msg: `${appt.bookingRef} marked NO_SHOW.` });
    } catch (err) {
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : 'Failed.' });
    } finally {
      setActionBusy(false);
    }
  };

  // Duplicate check for Walk-In
  const walkInDuplicates = masterPatients.filter((mp) => {
    const cleanPhone = wiPhone.replace(/\s+/g, '');
    return (
      (cleanPhone.length >= 9 && mp.phone === cleanPhone) ||
      (wiName.trim().length >= 3 && mp.fullName.toLowerCase() === wiName.trim().toLowerCase())
    );
  });

  const handleWalkInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const payload = {
      patientName: wiName.trim(),
      dob: wiDob,
      sex: wiSex,
      phone: wiPhone.replace(/\s+/g, ''),
      preferredLanguage: lang,
      departmentId: wiDept,
      reasonForVisit: wiReason.trim(),
      documentType: wiDocType,
      documentRef: wiDocRef,
      identityDocumentVerified: wiVerified,
      linkExistingMrn: wiSelectedMrn || null,
    };

    if (isOffline) {
      const deptCode = departments.find((d) => d.id === wiDept)?.code || 'GM';
      const provToken = `PROV-${deptCode}-${String(Math.floor(10 + Math.random() * 89))}`;
      enqueueOfflineItem({
        type: 'WALK_IN_DRAFT',
        label: `Walk-in ${payload.patientName}`,
        provisionalToken: provToken,
        payload,
      });
      setWalkInOpen(false);
      setFeedback({
        type: 'ok',
        msg: `${t('syncPending')} · Provisional token ${provToken} (not server-confirmed; no MRN fabricated offline).`,
      });
      return;
    }

    setActionBusy(true);
    try {
      const res = await apiFetch<{ appointment: Appointment }>('/api/clinic/appointments/walk-in', {
        method: 'POST',
        headers: { 'X-Idempotency-Key': `IDEM-WI-${Date.now()}` },
        body: JSON.stringify(payload),
      });
      await refreshClinicDashboard();
      setWalkInOpen(false);
      setWiName('');
      setWiDob('');
      setWiReason('');
      setWiVerified(false);
      setFeedback({
        type: 'ok',
        msg: `Walk-in checked in · ${res.appointment.mrnRef} · Token ${res.appointment.queueNumber}`,
      });
    } catch (err) {
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : 'Walk-in failed.' });
    } finally {
      setActionBusy(false);
    }
  };

  // Possible matches in Master Patient index for selected appointment
  const candidateMatches = selectedAppt
    ? masterPatients.filter(
        (mp) =>
          mp.mrn !== selectedAppt.mrnRef &&
          (mp.phone === selectedAppt.phone ||
            (mp.fullName.toLowerCase() === selectedAppt.patientName.toLowerCase() &&
              mp.dob === selectedAppt.dob))
      )
    : [];

  return (
    <div className="space-y-6">
      {/* Header & Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">{t('receptionTitle')}</h1>
          <p className="text-sm text-[#526484] dark:text-[#9AB0D4]">
            {lang === 'fr'
              ? 'Vérification d’identité, activation du MRN permanent et émission unique de ticket par service.'
              : 'Verify patient identity documents, activate permanent MRN, and issue sequential queue tokens.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setQrModalOpen(true)}
            className="min-h-[44px] px-4 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-white dark:bg-[#101C36] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer hover:border-[#1668DC]"
          >
            <QrCode className="w-4 h-4 text-[#1668DC]" aria-hidden="true" />
            <span>{t('qrLookup')}</span>
          </button>
          <button
            type="button"
            onClick={() => setWalkInOpen(true)}
            className="min-h-[44px] px-4 rounded-lg bg-[#1668DC] hover:bg-[#1D74F5] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" aria-hidden="true" />
            <span>{t('registerWalkIn')}</span>
          </button>
        </div>
      </div>

      {/* Status KPI Filter Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
        <button
          type="button"
          onClick={() => setStatusFilter('ALL')}
          className={`min-h-[60px] p-3 rounded-xl border text-left cursor-pointer ${
            statusFilter === 'ALL'
              ? 'bg-[#1668DC] text-white border-[#1668DC]'
              : 'bg-white dark:bg-[#101C36] border-[#D6E4FF] dark:border-[#223866]'
          }`}
        >
          <div className="text-xs opacity-80">ALL</div>
          <div className="text-lg font-bold tabular-nums">{appointments.length}</div>
        </button>
        {(Object.keys(statusCounts) as Array<keyof typeof statusCounts>).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`min-h-[60px] p-3 rounded-xl border text-left cursor-pointer ${
              statusFilter === st
                ? 'bg-[#1668DC] text-white border-[#1668DC]'
                : 'bg-white dark:bg-[#101C36] border-[#D6E4FF] dark:border-[#223866]'
            }`}
          >
            <div className="text-[11px] font-medium truncate">{st}</div>
            <div className="text-lg font-bold tabular-nums">{statusCounts[st]}</div>
          </button>
        ))}
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-lg p-3.5 text-sm border flex items-center justify-between gap-2 ${
            feedback.type === 'ok'
              ? 'bg-[#ECFDF3] dark:bg-[#0D2E1B] border-[#BBF7D0] dark:border-[#1E5C38] text-[#15803D] dark:text-[#4ADE80]'
              : 'bg-[#FFF1F0] dark:bg-[#3A1618] border-[#FFCCC7] dark:border-[#7A2729] text-[#CF1322] dark:text-[#FF7875]'
          }`}
        >
          <span>{feedback.msg}</span>
          <button type="button" onClick={() => setFeedback(null)} className="min-h-[36px] min-w-[36px] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search & Department Filter */}
      <div className="bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#526484] absolute left-3.5 top-3.5" aria-hidden="true" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('searchPlaceholder')}
            className="w-full min-h-[44px] pl-10 pr-4 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-sm"
          />
        </div>
        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          aria-label="Filter by department"
          className="min-h-[44px] px-3.5 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-sm"
        >
          <option value="ALL">{lang === 'fr' ? 'Tous les services' : 'All Departments'}</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {lang === 'fr' ? d.nameFr : d.nameEn}
            </option>
          ))}
        </select>
      </div>

      {/* Main Split: Appointments Table + Check-In Verification Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#F5F8FF] dark:bg-[#17274A] border-b border-[#D6E4FF] dark:border-[#223866] text-xs font-semibold text-[#526484] dark:text-[#9AB0D4]">
                  <th className="py-3 px-4">Ref / Token</th>
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D6E4FF] dark:divide-[#223866]">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-[#526484] dark:text-[#9AB0D4]">
                      {lang === 'fr' ? 'Aucun dossier correspondant.' : 'No matching OPD records found.'}
                    </td>
                  </tr>
                ) : (
                  filtered.map((appt) => (
                    <tr
                      key={appt.id}
                      onClick={() => openPatientDrawer(appt)}
                      className={`cursor-pointer hover:bg-[#F5F8FF] dark:hover:bg-[#17274A] transition-colors ${
                        selectedAppt?.id === appt.id ? 'bg-[#F0F5FF] dark:bg-[#17274A]' : ''
                      }`}
                    >
                      <td className="py-3 px-4 tabular-nums">
                        <div className="font-semibold text-[#1668DC] dark:text-[#60A5FA]">
                          {appt.queueNumber || appt.bookingRef}
                        </div>
                        <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">
                          {appt.mrnRef || (appt.isTempEmergency ? 'TEMP-EM' : 'Unverified')}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium flex items-center gap-1.5">
                          <span>{appt.patientName}</span>
                          {appt.needsIdentityReconciliation && (
                            <span className="text-[11px] font-semibold text-[#CF1322] dark:text-[#FF7875]">
                              · Reconcile ID
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#526484] dark:text-[#9AB0D4] tabular-nums">{appt.phone}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div>{appt.departmentName}</div>
                        <div className="text-xs text-[#526484] dark:text-[#9AB0D4] tabular-nums">
                          {appt.scheduledDate} · {appt.scheduledTime}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="space-y-1">
                          <span className="text-xs font-semibold">{appt.status}</span>
                          <div>
                            <AcuityBadge acuity={appt.acuity} lang={lang} />
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openPatientDrawer(appt);
                          }}
                          className="min-h-[40px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] text-xs font-semibold hover:border-[#1668DC] cursor-pointer"
                        >
                          {appt.mrnRef && !appt.needsIdentityReconciliation ? 'Open' : t('verifyAndCheckIn')}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Detail / Verification Drawer */}
        <div className="xl:col-span-5 bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl p-5 space-y-4">
          {!selectedAppt ? (
            <div className="py-10 text-center text-sm text-[#526484] dark:text-[#9AB0D4] space-y-2">
              <UserCheck className="w-8 h-8 mx-auto text-[#1668DC]" aria-hidden="true" />
              <p>
                {lang === 'fr'
                  ? 'Sélectionnez un patient à gauche pour vérifier son identité, activer le MRN ou émettre un ticket.'
                  : 'Select an appointment on the left to verify identity, activate MRN, or issue a queue token.'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-[#D6E4FF] dark:border-[#223866] pb-3">
                <div>
                  <div className="text-xs text-[#526484] dark:text-[#9AB0D4] tabular-nums">
                    {selectedAppt.bookingRef} · {selectedAppt.status}
                  </div>
                  <h2 className="text-lg font-bold">{selectedAppt.patientName}</h2>
                </div>
                {selectedAppt.identityLocked && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold bg-[#ECFDF3] text-[#15803D] border border-[#BBF7D0] dark:bg-[#0D2E1B] dark:text-[#4ADE80] dark:border-[#1E5C38]">
                    <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t('lockedIdentityBadge')}</span>
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm bg-[#F5F8FF] dark:bg-[#17274A] p-3.5 rounded-lg border border-[#D6E4FF] dark:border-[#223866]">
                <div>
                  <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">MRN</div>
                  <div className="font-bold tabular-nums">
                    {selectedAppt.mrnRef || (selectedAppt.isTempEmergency ? 'TEMP EMERGENCY' : 'Not yet activated')}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">Queue Token</div>
                  <div className="font-bold text-[#1668DC] dark:text-[#60A5FA] tabular-nums">
                    {selectedAppt.queueNumber || 'Pending check-in'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">{t('dob')}</div>
                  <div className="font-medium tabular-nums">{selectedAppt.dob}</div>
                </div>
                <div>
                  <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">{t('sex')}</div>
                  <div className="font-medium">{selectedAppt.sex}</div>
                </div>
                <div className="col-span-2">
                  <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">{t('reasonForVisit')}</div>
                  <div className="font-medium">{selectedAppt.reasonForVisit}</div>
                </div>
                {selectedAppt.idDocName && (
                  <div className="col-span-2 text-xs text-[#526484] dark:text-[#9AB0D4]">
                    Pre-reg document: {selectedAppt.idDocType} ({selectedAppt.idDocName})
                  </div>
                )}
              </div>

              {/* Candidate Duplicate Match Review */}
              {candidateMatches.length > 0 && (!selectedAppt.mrnRef || selectedAppt.needsIdentityReconciliation) && (
                <div className="rounded-lg bg-[#FFFBEB] dark:bg-[#332409] border border-[#FDE68A] dark:border-[#785312] p-3.5 space-y-2 text-xs">
                  <div className="font-semibold flex items-center gap-1.5 text-[#B45309] dark:text-[#FBBF24]">
                    <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                    <span>Possible Master Patient Match (Review Required)</span>
                  </div>
                  {candidateMatches.map((m) => (
                    <label key={m.mrn} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="recMatch"
                        checked={selectedLinkMrn === m.mrn}
                        onChange={() => setSelectedLinkMrn(m.mrn)}
                      />
                      <span>
                        Link existing <strong>{m.mrn}</strong> ({m.fullName}, {m.dob}, {m.sex})
                      </span>
                    </label>
                  ))}
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="recMatch"
                      checked={selectedLinkMrn === ''}
                      onChange={() => setSelectedLinkMrn('')}
                    />
                    <span>Create new permanent MRN after verification</span>
                  </label>
                </div>
              )}

              {/* Identity Verification & Check-In Form */}
              {(!selectedAppt.mrnRef || selectedAppt.needsIdentityReconciliation || !selectedAppt.queueNumber) && (
                <div className="space-y-3 border-t border-[#D6E4FF] dark:border-[#223866] pt-3">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-xs font-medium mb-1">ID Document Type</label>
                      <select
                        value={docType}
                        onChange={(e) => setDocType(e.target.value)}
                        className="w-full min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-xs"
                      >
                        <option value="National ID">National ID / CNI</option>
                        <option value="Passport">Passport</option>
                        <option value="Birth Certificate">Birth Certificate</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">Document Ref #</label>
                      <input
                        type="text"
                        value={docRef}
                        onChange={(e) => setDocRef(e.target.value)}
                        className="w-full min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-xs"
                      />
                    </div>
                  </div>

                  <label className="flex items-start gap-2.5 p-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={idVerifiedCheck}
                      onChange={(e) => setIdVerifiedCheck(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[#1668DC]"
                    />
                    <span>{t('identityVerifiedCheckbox')}</span>
                  </label>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={actionBusy || isOffline}
                      onClick={handleVerifyAndCheckIn}
                      className="flex-1 min-h-[44px] px-4 rounded-lg bg-[#1668DC] hover:bg-[#1D74F5] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                    >
                      {selectedAppt.needsIdentityReconciliation ? t('reconcileEmergency') : t('activateMrn')}
                    </button>
                    {selectedAppt.status === 'BOOKED' && (
                      <button
                        type="button"
                        disabled={actionBusy || isOffline}
                        onClick={() => handleMarkNoShow(selectedAppt)}
                        className="min-h-[44px] px-3 rounded-lg border border-[#FFCCC7] dark:border-[#7A2729] text-[#CF1322] dark:text-[#FF7875] text-xs font-semibold cursor-pointer"
                      >
                        {t('markNoShow')}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Authorized Supervisor Correction Flow */}
              {selectedAppt.identityLocked && (
                <div className="border-t border-[#D6E4FF] dark:border-[#223866] pt-3 space-y-2">
                  <button
                    type="button"
                    onClick={() => setCorrectionOpen(!correctionOpen)}
                    className="min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ShieldAlert className="w-4 h-4 text-[#F59E0B]" aria-hidden="true" />
                    <span>{t('requestIdentityCorrection')}</span>
                  </button>

                  {correctionOpen && (
                    <form onSubmit={handleSupervisorCorrection} className="p-3.5 rounded-lg bg-[#F5F8FF] dark:bg-[#17274A] space-y-2.5 text-xs">
                      <div className="text-[#526484] dark:text-[#9AB0D4]">
                        Active Role: <strong>{activeStaff?.role}</strong> (Requires OPD_SUPERVISOR)
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="date"
                          value={corrDob}
                          onChange={(e) => setCorrDob(e.target.value)}
                          required
                          className="min-h-[44px] px-2.5 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-white dark:bg-[#101C36]"
                        />
                        <select
                          value={corrSex}
                          onChange={(e) => setCorrSex(e.target.value as 'M' | 'F')}
                          className="min-h-[44px] px-2.5 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-white dark:bg-[#101C36]"
                        >
                          <option value="F">F</option>
                          <option value="M">M</option>
                        </select>
                      </div>
                      <input
                        type="text"
                        required
                        minLength={5}
                        placeholder="Mandatory audit reason (e.g., typo on birth certificate)"
                        value={corrReason}
                        onChange={(e) => setCorrReason(e.target.value)}
                        className="w-full min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-white dark:bg-[#101C36]"
                      />
                      <button
                        type="submit"
                        disabled={actionBusy}
                        className="min-h-[44px] px-4 rounded-lg bg-[#F59E0B] text-white font-semibold cursor-pointer"
                      >
                        Apply Auditable Correction
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* QR Lookup Modal */}
      {qrModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">{t('qrLookup')}</h3>
              <button type="button" onClick={() => setQrModalOpen(false)} className="min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <button
                type="button"
                onClick={startQrCamera}
                className="w-full min-h-[44px] px-4 rounded-lg border border-[#1668DC] text-[#1668DC] dark:text-[#60A5FA] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Camera className="w-4 h-4" aria-hidden="true" />
                <span>Enable Camera QR Scanner</span>
              </button>
              {cameraActive && (
                <video ref={videoRef} autoPlay playsInline className="w-full h-44 rounded-lg bg-black object-cover" />
              )}
              {cameraError && <p className="text-xs text-[#CF1322] dark:text-[#FF7875]">{cameraError}</p>}
            </div>

            <div className="border-t border-[#D6E4FF] dark:border-[#223866] pt-3 space-y-2">
              <label className="block text-xs font-medium">Manual Booking Reference Fallback</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={manualQrRef}
                  onChange={(e) => setManualQrRef(e.target.value)}
                  placeholder="OPD-2026-0101"
                  className="flex-1 min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-sm font-mono uppercase"
                />
                <button
                  type="button"
                  onClick={() => handleQrLookupSubmit(manualQrRef)}
                  className="min-h-[44px] px-4 rounded-lg bg-[#1668DC] text-white text-xs font-semibold cursor-pointer"
                >
                  Find
                </button>
              </div>
              <button
                type="button"
                onClick={() => handleQrLookupSubmit('OPD-2026-0101')}
                className="w-full min-h-[40px] rounded-lg bg-[#F5F8FF] dark:bg-[#17274A] border border-[#D6E4FF] dark:border-[#223866] text-xs font-medium cursor-pointer"
              >
                Simulate QR Scan: OPD-2026-0101
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Walk-In Registration Modal */}
      {walkInOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="max-w-lg w-full bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">{t('registerWalkIn')}</h3>
              <button type="button" onClick={() => setWalkInOpen(false)} className="min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleWalkInSubmit} className="space-y-3 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Full Name (e.g., Patient 5)"
                  value={wiName}
                  onChange={(e) => setWiName(e.target.value)}
                  className="min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A]"
                />
                <input
                  type="tel"
                  required
                  placeholder="+237600000105"
                  value={wiPhone}
                  onChange={(e) => setWiPhone(e.target.value)}
                  className="min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] tabular-nums"
                />
                <input
                  type="date"
                  required
                  value={wiDob}
                  onChange={(e) => setWiDob(e.target.value)}
                  className="min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A]"
                />
                <select
                  value={wiSex}
                  onChange={(e) => setWiSex(e.target.value as 'M' | 'F')}
                  className="min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A]"
                >
                  <option value="M">{t('male')}</option>
                  <option value="F">{t('female')}</option>
                </select>
                <select
                  value={wiDept}
                  onChange={(e) => setWiDept(e.target.value)}
                  className="min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A]"
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {lang === 'fr' ? d.nameFr : d.nameEn}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  placeholder={t('reasonForVisit')}
                  value={wiReason}
                  onChange={(e) => setWiReason(e.target.value)}
                  className="min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A]"
                />
              </div>

              {walkInDuplicates.length > 0 && (
                <div className="rounded-lg bg-[#FFFBEB] dark:bg-[#332409] border border-[#FDE68A] dark:border-[#785312] p-3 space-y-2 text-xs">
                  <div className="font-semibold text-[#B45309] dark:text-[#FBBF24]">
                    Possible Duplicate Master Patient Found (Never auto-merged)
                  </div>
                  {walkInDuplicates.map((d) => (
                    <label key={d.mrn} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="wiDup"
                        checked={wiSelectedMrn === d.mrn}
                        onChange={() => setWiSelectedMrn(d.mrn)}
                      />
                      <span>
                        Use existing {d.mrn} ({d.fullName}, {d.dob})
                      </span>
                    </label>
                  ))}
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="wiDup"
                      checked={wiSelectedMrn === ''}
                      onChange={() => setWiSelectedMrn('')}
                    />
                    <span>Register as distinct new patient</span>
                  </label>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={wiDocType}
                  onChange={(e) => setWiDocType(e.target.value)}
                  className="min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-xs"
                >
                  <option value="National ID">National ID / CNI</option>
                  <option value="Passport">Passport</option>
                  <option value="Birth Certificate">Birth Certificate</option>
                </select>
                <input
                  type="text"
                  value={wiDocRef}
                  onChange={(e) => setWiDocRef(e.target.value)}
                  className="min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-xs"
                />
              </div>

              <label className="flex items-start gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={wiVerified}
                  onChange={(e) => setWiVerified(e.target.checked)}
                  required={!isOffline}
                  className="mt-0.5 w-4 h-4 accent-[#1668DC]"
                />
                <span>{t('identityVerifiedCheckbox')}</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setWalkInOpen(false)}
                  className="min-h-[44px] px-4 rounded-lg border border-[#D6E4FF] dark:border-[#223866] text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionBusy}
                  className="min-h-[44px] px-5 rounded-lg bg-[#1668DC] hover:bg-[#1D74F5] text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>{isOffline ? 'Save Offline Walk-In Draft' : 'Register & Issue Token'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

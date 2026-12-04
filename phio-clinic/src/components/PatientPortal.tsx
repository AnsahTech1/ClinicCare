import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  FileCheck,
  HeartPulse,
  Lock,
  MessageSquare,
  Moon,
  Search,
  Smartphone,
  Sun,
  UserCheck,
  WifiOff,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import type {
  Appointment,
  Department,
  Language,
  PatientHealthLog,
  SlotAvailability,
  SlotHold,
  SmsMode,
  SmsPreviewRecord,
  StaffProfile,
  WaitEstimate,
} from '../types/opd.ts';
import { BrandLogo } from './BrandLogo.tsx';
import { QrCodeBox } from './QrCodeBox.tsx';
import { ConnectivityPill, SyncStateTag } from './StatusIndicators.tsx';
import { motion } from 'motion/react';
import {
  CLINICAL_EASE,
  ClinicalStageTransition,
  SlotHoldScaleBar,
  SmsIncomingMotion,
  TactileClinicalCard,
  VitalPulseWaveform,
} from './HealthcareMotion.tsx';

const HERO_IMAGE_URL = '/src/assets/images/mayo_opd_hero_1796375254819.jpg';
const CONSULT_IMAGE_URL = '/src/assets/images/mayo_care_consultation_1796375255143.jpg';

const SmsHandsetPreview: React.FC<{
  preview: SmsPreviewRecord;
  title: string;
  lang: Language;
}> = ({ preview, title, lang }) => {
  const modeLabel =
    preview.smsMode === 'sandbox'
      ? lang === 'fr'
        ? 'Mode SMS : MTN sandbox'
        : 'SMS mode: MTN sandbox'
      : lang === 'fr'
      ? 'Mode SMS : simulé'
      : 'SMS mode: simulated';

  return (
    <SmsIncomingMotion messageKey={`${preview.idempotencyKey}-${preview.deliveryState}-${preview.body.length}`}>
      <div className="rounded-2xl border-2 border-[#0B1B36] dark:border-[#3A568C] bg-[#0B1B36] p-3.5 text-white max-w-sm">
        <div className="flex items-center justify-between text-xs text-[#9AB0D4] pb-2 border-b border-white/15">
          <span className="inline-flex items-center gap-1.5 font-semibold text-white">
            <Smartphone className="w-3.5 h-3.5 text-[#4DD8F0]" aria-hidden="true" />
            Clinic Care · {title}
          </span>
          <span className="tabular-nums">{preview.phone}</span>
        </div>
        <div className="py-3">
          <div className="rounded-xl rounded-tl-sm bg-[#17274A] border border-[#2C4780] p-3 text-sm leading-relaxed text-white">
            {preview.body}
          </div>
        </div>
        <div className="pt-2 border-t border-white/15 flex flex-wrap items-center justify-between gap-2 text-xs text-[#9AB0D4] tabular-nums">
          <span>{modeLabel}</span>
          <span>
            {preview.segmentCount} {preview.segmentCount === 1 ? 'segment' : 'segments'} ({preview.encoding})
          </span>
        </div>
        <div className="pt-1 text-xs text-[#4DD8F0] tabular-nums">
          {lang === 'fr' ? 'État d’envoi' : 'Delivery state'}: {preview.deliveryState}
        </div>
        {preview.smsMode === 'sandbox' && (
          <div className="pt-1 text-xs text-[#FBBF24]">
            {lang === 'fr'
              ? 'Sandbox : les messages peuvent ne pas atteindre un vrai téléphone.'
              : 'Sandbox: messages may not reach a real phone.'}
          </div>
        )}
      </div>
    </SmsIncomingMotion>
  );
};

type PatientMode = 'landing' | 'book' | 'lookup';

interface MatchCandidate {
  source: string;
  mrn: string;
  fullName: string;
  dob: string;
  sex: string;
  phoneMasked: string;
  identityLocked: boolean;
}

export const PatientPortal: React.FC = () => {
  const {
    theme,
    toggleTheme,
    lang,
    setLang,
    t,
    setPortalView,
    isOffline,
    simulateOffline,
    setSimulateOffline,
    offlineQueue,
    enqueueOfflineItem,
    syncSingleItem,
    syncAllPending,
  } = useApp();

  const [mode, setMode] = useState<PatientMode>('landing');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [doctors, setDoctors] = useState<StaffProfile[]>([]);
  const [waitEstimate, setWaitEstimate] = useState<WaitEstimate | null>(null);
  const [smsMode, setSmsMode] = useState<SmsMode>('simulated');
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [sessionToken] = useState(() => `SESS-${Date.now()}-${Math.floor(Math.random() * 10000)}`);
  const [heroImgError, setHeroImgError] = useState(false);
  const [consultImgError, setConsultImgError] = useState(false);

  // Booking wizard state
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [patientName, setPatientName] = useState('');
  const [dob, setDob] = useState('');
  const [sex, setSex] = useState<'M' | 'F'>('F');
  const [phone, setPhone] = useState('+2376');
  const [preferredLanguage, setPreferredLanguage] = useState<Language>(lang);
  const [reasonForVisit, setReasonForVisit] = useState('');
  const [symptomNote, setSymptomNote] = useState('');
  const [idDocType, setIdDocType] = useState('National ID');
  const [idDocName, setIdDocName] = useState('');

  // Duplicate / match check state
  const [matches, setMatches] = useState<MatchCandidate[]>([]);
  const [selectedExistingMrn, setSelectedExistingMrn] = useState<string | null>(null);
  const [matchChecked, setMatchChecked] = useState(false);

  // Slot selection & 5-minute hold state
  const [departmentId, setDepartmentId] = useState('DEPT-GM');
  const [doctorId, setDoctorId] = useState('STAFF-DOC-01');
  const [scheduledDate, setScheduledDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [scheduledTime, setScheduledTime] = useState('');
  const [slots, setSlots] = useState<SlotAvailability[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [activeHold, setActiveHold] = useState<SlotHold | null>(null);
  const [holdSecondsLeft, setHoldSecondsLeft] = useState(0);
  const [holdExpiredNotice, setHoldExpiredNotice] = useState<string | null>(null);
  const [holdingSlot, setHoldingSlot] = useState(false);

  // Consent & result state
  const [consentGiven, setConsentGiven] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [bookError, setBookError] = useState<string | null>(null);
  const [confirmedAppt, setConfirmedAppt] = useState<Appointment | null>(null);
  const [confirmedSmsPreview, setConfirmedSmsPreview] = useState<SmsPreviewRecord | null>(null);
  const [offlineSavedId, setOfflineSavedId] = useState<string | null>(null);
  const [submitIdemKey, setSubmitIdemKey] = useState(() => `IDEM-BOOK-${Date.now()}`);

  // Lookup, Demo verification & home log state
  const [lookupRef, setLookupRef] = useState('OPD-2026-0101');
  const [lookupPhone, setLookupPhone] = useState('+237600000101');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<{
    appointment: Appointment;
    queueAheadCount: number;
    healthLogs: PatientHealthLog[];
    smsMessages?: SmsPreviewRecord[];
    demoVerificationCode?: string;
  } | null>(null);
  const [demoCodeInput, setDemoCodeInput] = useState('');
  const [demoVerified, setDemoVerified] = useState(false);
  const [demoVerifyError, setDemoVerifyError] = useState<string | null>(null);

  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [reschedDate, setReschedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reschedTime, setReschedTime] = useState('');
  const [reschedSlots, setReschedSlots] = useState<SlotAvailability[]>([]);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionSmsPreview, setActionSmsPreview] = useState<SmsPreviewRecord | null>(null);

  // Nearly-next SMS alert state
  const [nearlyNextConsent, setNearlyNextConsent] = useState(false);
  const [nearlyNextBusy, setNearlyNextBusy] = useState(false);
  const [nearlyNextError, setNearlyNextError] = useState<string | null>(null);
  const [nearlyNextSmsPreview, setNearlyNextSmsPreview] = useState<SmsPreviewRecord | null>(null);
  const [nearlyNextIdemKey, setNearlyNextIdemKey] = useState(() => `IDEM-NEXT-${Date.now()}`);

  // Patient-reported home vitals
  const [homeBpSys, setHomeBpSys] = useState('');
  const [homeBpDia, setHomeBpDia] = useState('');
  const [homeTemp, setHomeTemp] = useState('');
  const [homePulse, setHomePulse] = useState('');
  const [homeSpo2, setHomeSpo2] = useState('');
  const [homeNote, setHomeNote] = useState('');
  const [homeLogMsg, setHomeLogMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOffline) {
      setLoadingMeta(false);
      return;
    }
    setLoadingMeta(true);
    fetch('/api/public/metadata')
      .then((r) => r.json())
      .then((data) => {
        setDepartments(data.departments || []);
        setDoctors(data.doctors || []);
        setWaitEstimate(data.waitEstimate || null);
        if (data.smsMode === 'sandbox' || data.smsMode === 'simulated') {
          setSmsMode(data.smsMode);
        }
      })
      .catch(() => {
        setWaitEstimate(null);
      })
      .finally(() => setLoadingMeta(false));
  }, [isOffline, mode]);

  const fetchSlotsForBooking = (dept = departmentId, dt = scheduledDate) => {
    if (isOffline || !dept || !dt) return;
    setLoadingSlots(true);
    fetch(
      `/api/public/slots?departmentId=${encodeURIComponent(dept)}&date=${encodeURIComponent(
        dt
      )}&sessionToken=${encodeURIComponent(sessionToken)}`
    )
      .then((r) => r.json())
      .then((data) => {
        setSlots(data.slots || []);
      })
      .catch(() => setSlots([]))
      .finally(() => setLoadingSlots(false));
  };

  useEffect(() => {
    fetchSlotsForBooking(departmentId, scheduledDate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [departmentId, scheduledDate, isOffline, step]);

  // Live 5-minute slot hold countdown & automatic release on expiry
  useEffect(() => {
    if (!activeHold) {
      setHoldSecondsLeft(0);
      return;
    }

    const updateRemaining = () => {
      const ms = new Date(activeHold.expiresAt).getTime() - Date.now();
      const secs = Math.max(0, Math.ceil(ms / 1000));
      setHoldSecondsLeft(secs);
      if (secs <= 0) {
        const expiredId = activeHold.id;
        setActiveHold(null);
        setScheduledTime('');
        setHoldExpiredNotice(t('slotHoldExpired'));
        setStep((prev) => (prev === 3 ? 2 : prev));
        if (!isOffline) {
          fetch(`/api/public/holds/${encodeURIComponent(expiredId)}`, { method: 'DELETE' }).catch(() => {});
          fetchSlotsForBooking(activeHold.departmentId, activeHold.scheduledDate);
        }
      }
    };

    updateRemaining();
    const timer = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeHold, isOffline]);

  const releaseActiveHold = async () => {
    if (!activeHold) return;
    const idToRelease = activeHold.id;
    setActiveHold(null);
    setHoldSecondsLeft(0);
    if (!isOffline) {
      try {
        await fetch(`/api/public/holds/${encodeURIComponent(idToRelease)}`, { method: 'DELETE' });
      } catch {
        // ignore network error
      }
    }
  };

  useEffect(() => {
    if (!rescheduleOpen || !lookupResult || isOffline) return;
    fetch(
      `/api/public/slots?departmentId=${encodeURIComponent(
        lookupResult.appointment.departmentId
      )}&date=${encodeURIComponent(reschedDate)}`
    )
      .then((r) => r.json())
      .then((data) => setReschedSlots(data.slots || []))
      .catch(() => setReschedSlots([]));
  }, [rescheduleOpen, reschedDate, lookupResult, isOffline]);

  const deptDoctors = doctors.filter((d) => d.departmentId === departmentId);
  const selectableDoctors =
    deptDoctors.length > 0 ? deptDoctors : doctors.filter((d) => d.role === 'GENERAL_DOCTOR');

  useEffect(() => {
    if (selectableDoctors.length > 0 && !selectableDoctors.some((d) => d.staffId === doctorId)) {
      setDoctorId(selectableDoctors[0].staffId);
    }
  }, [departmentId, doctors, doctorId, selectableDoctors]);

  const patientDrafts = offlineQueue.filter(
    (q) =>
      q.type === 'PRE_REGISTRATION_DRAFT' ||
      q.type === 'HOME_LOG_DRAFT' ||
      q.type === 'SMS_NEARLY_NEXT_DRAFT'
  );

  const navigateLandingAnchor = (elementId: string) => {
    if (mode !== 'landing') {
      void releaseActiveHold();
      setMode('landing');
      window.setTimeout(() => {
        document.getElementById(elementId)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      document.getElementById(elementId)?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const startBookingWithDepartment = (deptId?: string) => {
    resetBookingWizard();
    if (deptId) {
      setDepartmentId(deptId);
    }
    setMode('book');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const validateStep1 = (): string | null => {
    if (!patientName.trim()) return lang === 'fr' ? 'Le nom complet est requis.' : 'Full name is required.';
    if (!dob) return lang === 'fr' ? 'La date de naissance est requise.' : 'Date of birth is required.';
    const cleanedPhone = phone.replace(/\s+/g, '');
    if (!/^\+237[26]\d{8}$/.test(cleanedPhone)) {
      return lang === 'fr'
        ? 'Numéro camerounais invalide (+237 suivi de 9 chiffres).'
        : 'Enter a valid Cameroon phone number (+237 followed by 9 digits).';
    }
    if (!reasonForVisit.trim()) {
      return lang === 'fr' ? 'Le motif de visite est requis.' : 'Reason for visit is required.';
    }
    return null;
  };

  const handleStep1Next = async () => {
    const err = validateStep1();
    if (err) {
      setBookError(err);
      return;
    }
    setBookError(null);
    if (!isOffline) {
      try {
        const res = await fetch('/api/public/match-check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fullName: patientName, dob, phone }),
        });
        const data = await res.json();
        setMatches(data.matches || []);
        setMatchChecked(true);
      } catch {
        setMatches([]);
      }
    }
    setStep(2);
  };

  const handleSelectSlot = async (slotTime: string) => {
    setBookError(null);
    setHoldExpiredNotice(null);
    if (isOffline) {
      setScheduledTime(slotTime);
      return;
    }
    setHoldingSlot(true);
    try {
      const res = await fetch('/api/public/holds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          departmentId,
          scheduledDate,
          scheduledTime: slotTime,
          sessionToken,
          holdSeconds: 300,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Unable to hold slot.');
      }
      setActiveHold(data.hold);
      setScheduledTime(slotTime);
      fetchSlotsForBooking(departmentId, scheduledDate);
    } catch (err) {
      setBookError(err instanceof Error ? err.message : 'Unable to hold slot.');
      fetchSlotsForBooking(departmentId, scheduledDate);
    } finally {
      setHoldingSlot(false);
    }
  };

  const handleConfirmBooking = async () => {
    setBookError(null);
    if (!consentGiven) {
      setBookError(
        lang === 'fr'
          ? 'Veuillez accepter l’utilisation des données pour continuer.'
          : 'Please accept the data-use consent to continue.'
      );
      return;
    }

    const payload = {
      patientName: patientName.trim(),
      dob,
      sex,
      phone: phone.replace(/\s+/g, ''),
      preferredLanguage,
      departmentId,
      doctorId,
      scheduledDate,
      scheduledTime,
      reasonForVisit: reasonForVisit.trim(),
      symptomNote: symptomNote.trim(),
      consentGiven: true,
      idDocType: idDocName ? idDocType : null,
      idDocName: idDocName || null,
      selectedExistingMrn,
      holdId: activeHold?.id || null,
    };

    if (isOffline) {
      const saved = enqueueOfflineItem({
        type: 'PRE_REGISTRATION_DRAFT',
        label: `${payload.patientName} · ${scheduledDate} ${scheduledTime}`,
        payload,
      });
      setOfflineSavedId(saved.localId);
      setConfirmedAppt(null);
      setConfirmedSmsPreview(null);
      setStep(4);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/public/appointments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Idempotency-Key': submitIdemKey,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Booking failed');
      }
      setActiveHold(null);
      setHoldSecondsLeft(0);
      setConfirmedAppt(data.appointment);
      setConfirmedSmsPreview(data.smsPreview || null);
      setOfflineSavedId(null);
      setStep(4);
    } catch (err) {
      setBookError(err instanceof Error ? err.message : 'Unable to confirm booking.');
    } finally {
      setSubmitting(false);
    }
  };

  const fetchLookupData = async (preserveVerified: boolean) => {
    const cleanRef = lookupRef.trim();
    const cleanPhone = lookupPhone.trim();
    if (!cleanRef || !cleanPhone) {
      setLookupError(
        lang === 'fr'
          ? 'La référence et le numéro de téléphone (+237) sont requis.'
          : 'Both booking reference and Cameroon phone number (+237) are required.'
      );
      return;
    }
    setLookupLoading(true);
    setLookupError(null);
    if (!preserveVerified) {
      setActionMsg(null);
      setActionSmsPreview(null);
      setNearlyNextSmsPreview(null);
      setNearlyNextError(null);
    }
    try {
      const url = `/api/public/appointments/lookup?bookingRef=${encodeURIComponent(
        cleanRef
      )}&phone=${encodeURIComponent(cleanPhone)}`;
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Not found');
      setLookupResult(data);
      if (!preserveVerified) {
        setDemoVerified(false);
        setDemoCodeInput('');
        setDemoVerifyError(null);
        setNearlyNextIdemKey(`IDEM-NEXT-${cleanRef}-${Date.now()}`);
      }
    } catch (err) {
      setLookupResult(null);
      setLookupError(err instanceof Error ? err.message : 'Booking lookup failed.');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleLookup = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isOffline) {
      setLookupError(
        lang === 'fr'
          ? 'Recherche indisponible hors ligne.'
          : 'Booking lookup requires an online connection to the clinic server.'
      );
      return;
    }
    await fetchLookupData(false);
  };

  const handleVerifyDemoCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupResult) return;
    if (demoCodeInput.trim() === lookupResult.demoVerificationCode) {
      setDemoVerified(true);
      setDemoVerifyError(null);
    } else {
      setDemoVerifyError(
        lang === 'fr'
          ? 'Le code démo saisi ne correspond pas au code affiché.'
          : 'Demo verification code does not match the code shown on screen.'
      );
    }
  };

  const handleNearlyNextSms = async () => {
    if (!lookupResult) return;
    setNearlyNextError(null);
    if (!nearlyNextConsent) {
      setNearlyNextError(
        lang === 'fr'
          ? 'Veuillez cocher le consentement SMS avant l’envoi.'
          : 'Please check the SMS consent box before sending.'
      );
      return;
    }

    if (isOffline) {
      enqueueOfflineItem({
        type: 'SMS_NEARLY_NEXT_DRAFT',
        label: `${t('smsNearlyNextBtn')} · ${lookupResult.appointment.bookingRef}`,
        payload: {
          bookingRef: lookupResult.appointment.bookingRef,
          consentGiven: true,
          language: lang,
        },
      });
      setActionMsg(t('syncPending'));
      return;
    }

    setNearlyNextBusy(true);
    try {
      const res = await fetch('/api/public/sms/nearly-next', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Idempotency-Key': nearlyNextIdemKey,
        },
        body: JSON.stringify({
          bookingRef: lookupResult.appointment.bookingRef,
          consentGiven: true,
          language: lang,
          idempotencyKey: nearlyNextIdemKey,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'SMS alert failed.');
      setNearlyNextSmsPreview(data.smsPreview);
      await fetchLookupData(true);
    } catch (err) {
      setNearlyNextError(err instanceof Error ? err.message : 'Unable to send SMS alert.');
    } finally {
      setNearlyNextBusy(false);
    }
  };

  const handleRescheduleSubmit = async () => {
    if (!lookupResult || !reschedTime) return;
    setLookupError(null);
    try {
      const res = await fetch(`/api/public/appointments/${lookupResult.appointment.id}/reschedule`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scheduledDate: reschedDate,
          scheduledTime: reschedTime,
          departmentId: lookupResult.appointment.departmentId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Reschedule failed');
      setRescheduleOpen(false);
      setActionMsg(
        lang === 'fr'
          ? `Rendez-vous reporté au ${reschedDate} à ${reschedTime}.`
          : `Appointment rescheduled to ${reschedDate} at ${reschedTime}.`
      );
      setActionSmsPreview(data.smsPreview || null);
      await fetchLookupData(true);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Unable to reschedule.');
    }
  };

  const handleCancelBooking = async () => {
    if (!lookupResult) return;
    setLookupError(null);
    try {
      const res = await fetch(`/api/public/appointments/${lookupResult.appointment.id}/cancel`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Cancel failed');
      setCancelConfirmOpen(false);
      setActionMsg(lang === 'fr' ? 'Rendez-vous annulé.' : 'Appointment cancelled.');
      setActionSmsPreview(data.smsPreview || null);
      await fetchLookupData(true);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Unable to cancel booking.');
    }
  };

  const handleSaveHomeLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupResult) return;
    setHomeLogMsg(null);
    const vitals = {
      ...(homeBpSys ? { bpSystolic: Number(homeBpSys) } : {}),
      ...(homeBpDia ? { bpDiastolic: Number(homeBpDia) } : {}),
      ...(homeTemp ? { temperatureC: Number(homeTemp) } : {}),
      ...(homePulse ? { pulseBpm: Number(homePulse) } : {}),
      ...(homeSpo2 ? { spo2Pct: Number(homeSpo2) } : {}),
      ...(homeNote.trim() ? { note: homeNote.trim() } : {}),
    };
    if (Object.keys(vitals).length === 0) {
      setHomeLogMsg(lang === 'fr' ? 'Saisissez au moins une mesure.' : 'Enter at least one home reading or note.');
      return;
    }

    const payload = {
      bookingRef: lookupResult.appointment.bookingRef,
      mrnRef: lookupResult.appointment.mrnRef,
      patientName: lookupResult.appointment.patientName,
      vitals,
      recordedTime: new Date().toISOString(),
    };

    if (isOffline) {
      enqueueOfflineItem({
        type: 'HOME_LOG_DRAFT',
        label: `Home vitals · ${lookupResult.appointment.bookingRef}`,
        payload,
      });
      setHomeLogMsg(t('syncPending'));
      return;
    }

    try {
      const res = await fetch('/api/public/health-logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save');
      setHomeBpSys('');
      setHomeBpDia('');
      setHomeTemp('');
      setHomePulse('');
      setHomeSpo2('');
      setHomeNote('');
      setHomeLogMsg(
        lang === 'fr'
          ? 'Mesure à domicile enregistrée (séparée du triage clinique).'
          : 'Home reading recorded under Patient-Reported Home Logs.'
      );
      await fetchLookupData(true);
    } catch (err) {
      setHomeLogMsg(err instanceof Error ? err.message : 'Unable to save reading.');
    }
  };

  const resetBookingWizard = () => {
    void releaseActiveHold();
    setStep(1);
    setConfirmedAppt(null);
    setConfirmedSmsPreview(null);
    setOfflineSavedId(null);
    setConsentGiven(false);
    setBookError(null);
    setHoldExpiredNotice(null);
    setMatches([]);
    setMatchChecked(false);
    setSelectedExistingMrn(null);
    setScheduledTime('');
    setSubmitIdemKey(`IDEM-BOOK-${Date.now()}`);
  };

  const activeDept = departments.find((d) => d.id === departmentId);

  return (
    <div className="min-h-screen bg-[#F0F5FF] dark:bg-[#080F1E] text-[#0B1B36] dark:text-white flex flex-col">
      {/* Mayo-inspired single-row navigation header using original Clinic Care palette */}
      <header className="bg-white dark:bg-[#101C36] border-b border-[#D6E4FF] dark:border-[#223866]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              void releaseActiveHold();
              setMode('landing');
            }}
            className="text-left min-h-[44px] flex items-center cursor-pointer shrink-0"
          >
            <BrandLogo variant="light" />
          </button>

          <nav
            aria-label="Primary outpatient navigation"
            className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#0B1B36] dark:text-[#D6E4FF]"
          >
            <button
              type="button"
              onClick={() => navigateLandingAnchor('care-pathway')}
              className="min-h-[44px] whitespace-nowrap shrink-0 hover:text-[#1668DC] dark:hover:text-[#60A5FA] hover:underline underline-offset-4 cursor-pointer"
            >
              {lang === 'fr' ? 'Parcours OPD' : 'Care Pathway'}
            </button>
            <button
              type="button"
              onClick={() => navigateLandingAnchor('opd-departments')}
              className="min-h-[44px] whitespace-nowrap shrink-0 hover:text-[#1668DC] dark:hover:text-[#60A5FA] hover:underline underline-offset-4 cursor-pointer"
            >
              {lang === 'fr' ? 'Services' : 'Departments'}
            </button>
            <button
              type="button"
              onClick={() => startBookingWithDepartment()}
              className={`min-h-[44px] whitespace-nowrap shrink-0 hover:text-[#1668DC] dark:hover:text-[#60A5FA] hover:underline underline-offset-4 cursor-pointer ${
                mode === 'book' ? 'text-[#1668DC] dark:text-[#60A5FA] underline underline-offset-4' : ''
              }`}
            >
              {t('bookAppointment')}
            </button>
            <button
              type="button"
              onClick={() => setMode('lookup')}
              className={`min-h-[44px] whitespace-nowrap shrink-0 hover:text-[#1668DC] dark:hover:text-[#60A5FA] hover:underline underline-offset-4 cursor-pointer ${
                mode === 'lookup' ? 'text-[#1668DC] dark:text-[#60A5FA] underline underline-offset-4' : ''
              }`}
            >
              {lang === 'fr' ? 'Gérer mon RDV' : 'Manage Booking'}
            </button>
          </nav>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <ConnectivityPill
              isOffline={isOffline}
              label={
                simulateOffline
                  ? t('offlineSimulated')
                  : isOffline
                  ? t('offlineBrowser')
                  : t('online')
              }
            />

            <button
              type="button"
              onClick={() => setSimulateOffline(!simulateOffline)}
              className="min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-xs font-medium text-[#0B1B36] dark:text-white hover:border-[#1668DC] cursor-pointer whitespace-nowrap shrink-0"
            >
              {simulateOffline ? t('goOnline') : t('simulateOffline')}
            </button>

            <div
              className="inline-flex rounded-lg border border-[#D6E4FF] dark:border-[#223866] overflow-hidden shrink-0"
              role="group"
              aria-label="Language switcher"
            >
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`min-h-[44px] px-3 text-xs font-semibold cursor-pointer ${
                  lang === 'en'
                    ? 'bg-[#1668DC] text-white'
                    : 'bg-white dark:bg-[#101C36] text-[#526484] dark:text-[#9AB0D4]'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang('fr')}
                className={`min-h-[44px] px-3 text-xs font-semibold cursor-pointer ${
                  lang === 'fr'
                    ? 'bg-[#1668DC] text-white'
                    : 'bg-white dark:bg-[#101C36] text-[#526484] dark:text-[#9AB0D4]'
                }`}
              >
                FR
              </button>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle light or dark theme"
              className="min-h-[44px] min-w-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-white dark:bg-[#101C36] text-[#0B1B36] dark:text-white inline-flex items-center justify-center gap-1.5 text-xs font-medium cursor-pointer shrink-0"
            >
              {theme === 'light' ? (
                <Moon className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Sun className="w-4 h-4" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">{theme === 'light' ? t('darkMode') : t('lightMode')}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full">
        {/* Offline Draft Sync Queue Banner when drafts exist */}
        {patientDrafts.length > 0 && (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-6">
            <section className="bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <WifiOff className="w-4 h-4 text-[#F59E0B]" aria-hidden="true" />
                  <span>
                    {lang === 'fr'
                      ? 'Brouillons locaux sur cet appareil'
                      : 'Local Device Drafts & Sync Queue'}
                  </span>
                </div>
                {!isOffline && patientDrafts.some((d) => d.syncState === 'pending' || d.syncState === 'failed') && (
                  <button
                    type="button"
                    onClick={() => syncAllPending()}
                    className="min-h-[44px] px-4 rounded-lg bg-[#1668DC] hover:bg-[#1D74F5] text-white text-xs font-semibold cursor-pointer"
                  >
                    {t('syncNow')}
                  </button>
                )}
              </div>
              <div className="divide-y divide-[#D6E4FF] dark:divide-[#223866]">
                {patientDrafts.map((item) => (
                  <div key={item.localId} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <div>
                      <div className="font-medium">{item.label}</div>
                      <div className="text-xs text-[#526484] dark:text-[#9AB0D4] tabular-nums">
                        {new Date(item.createdAt).toLocaleString()}
                        {item.errorMessage ? ` · ${item.errorMessage}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <SyncStateTag
                        state={item.syncState}
                        label={
                          item.syncState === 'pending'
                            ? t('syncPending')
                            : item.syncState === 'synced'
                            ? t('syncSynced')
                            : item.syncState === 'conflict'
                            ? t('syncConflict')
                            : t('syncFailed')
                        }
                      />
                      {!isOffline && (item.syncState === 'pending' || item.syncState === 'failed') && (
                        <button
                          type="button"
                          onClick={() => syncSingleItem(item.localId)}
                          className="min-h-[44px] px-3 rounded-lg border border-[#1668DC] text-[#1668DC] dark:text-[#60A5FA] text-xs font-semibold cursor-pointer"
                        >
                          {t('syncNow')}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        <ClinicalStageTransition stageKey={mode}>
        {/* LANDING VIEW — Mayo Clinic Layout with Original Clinic Care Palette */}
        {mode === 'landing' && (
          <div>
            {/* Band 1: Authoritative Clinical Split Hero */}
            <section className="bg-white dark:bg-[#101C36] border-b border-[#D6E4FF] dark:border-[#223866]">
              <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 lg:py-14 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
                <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
                  <div className="space-y-4">
                    <p className="text-sm font-medium text-[#1668DC] dark:text-[#60A5FA]">
                      {t('clinicName')} · {t('cityCountry')}
                    </p>
                    <h1 className="text-[28px] sm:text-[32px] lg:text-[48px] font-bold leading-[1.12] tracking-tight text-[#0B1B36] dark:text-white text-balance">
                      {t('landingHeadline')}
                    </h1>
                    <p className="text-[16px] sm:text-[18px] text-[#526484] dark:text-[#9AB0D4] leading-relaxed max-w-xl">
                      {lang === 'fr'
                        ? 'Pré-inscrivez vos informations légales, choisissez un service et un créneau disponible, puis recevez une référence scannable pour votre accueil à la clinique.'
                        : 'Complete quick pre-registration before arrival, select an available clinic slot, and bring your reference code to Reception for identity verification and queue check-in.'}
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3 pt-1">
                    <motion.button
                      type="button"
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.99 }}
                      transition={{ duration: 0.14, ease: CLINICAL_EASE }}
                      onClick={() => startBookingWithDepartment()}
                      className="min-h-[48px] px-7 rounded-lg bg-[#1668DC] hover:bg-[#1D74F5] text-white font-semibold text-base inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <Calendar className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{t('bookAppointment')}</span>
                    </motion.button>

                    <motion.button
                      type="button"
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.99 }}
                      transition={{ duration: 0.14, ease: CLINICAL_EASE }}
                      onClick={() => setMode('lookup')}
                      className="min-h-[48px] px-6 rounded-lg border border-[#1668DC] dark:border-[#60A5FA] bg-[#F5F8FF] dark:bg-[#17274A] hover:bg-[#EBF2FF] dark:hover:bg-[#1E335E] text-[#1668DC] dark:text-[#60A5FA] font-semibold text-base inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{t('alreadyHaveBooking')}</span>
                    </motion.button>
                  </div>

                  {/* Estimate hides completely when offline or when no queue data exists */}
                  {!loadingMeta && !isOffline && waitEstimate?.supported && (
                    <motion.div
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2, ease: CLINICAL_EASE }}
                      className="pt-4 border-t border-[#D6E4FF] dark:border-[#223866] flex flex-wrap items-center gap-x-4 gap-y-1 text-sm"
                      data-testid="wait-estimate-card"
                    >
                      <VitalPulseWaveform className="w-10 h-5 shrink-0" />
                      <span className="font-semibold text-[#0B1B36] dark:text-white">
                        {t('estimatedWaitLabel')}:
                      </span>
                      <span className="text-xl font-bold tabular-nums text-[#0086A3] dark:text-[#4DD8F0]">
                        ~{waitEstimate.estimatedMinutes} {t('minutesShort')}
                      </span>
                      <span className="text-xs text-[#526484] dark:text-[#9AB0D4] tabular-nums">
                        {waitEstimate.activeWaitingCount} {t('patientsWaiting')} · {t('waitEstimateDisclaimer')}:{' '}
                        {new Date(waitEstimate.updatedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </motion.div>
                  )}
                </div>

                <div className="lg:col-span-6">
                  {!heroImgError ? (
                    <motion.div
                      initial={false}
                      animate={{ opacity: 1, scale: 1 }}
                      whileHover={{ scale: 1.008 }}
                      transition={{ duration: 0.28, ease: CLINICAL_EASE }}
                      className="h-64 sm:h-80 lg:h-full rounded-xl overflow-hidden border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A]"
                    >
                      <img
                        src={HERO_IMAGE_URL}
                        alt={
                          lang === 'fr'
                            ? 'Accueil et consultation externe à la Polyclinique Santé Plus'
                            : 'Outpatient clinician welcoming a patient at Santé Plus Polyclinic'
                        }
                        referrerPolicy="no-referrer"
                        onError={() => setHeroImgError(true)}
                        className="w-full h-full object-cover"
                      />
                    </motion.div>
                  ) : (
                    <div className="h-64 sm:h-80 lg:h-full rounded-xl border border-[#D6E4FF] dark:border-[#223866] bg-[#0B1B36] text-white p-8 flex flex-col justify-end">
                      <p className="text-sm text-[#9AB0D4]">{t('clinicName')}</p>
                      <p className="text-xl font-bold">{t('cityCountry')}</p>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Band 2: Care Pathway (Mayo Clinic Clean 3-Column Editorial Strip) */}
            <section
              id="care-pathway"
              className="bg-[#F0F5FF] dark:bg-[#080F1E] border-b border-[#D6E4FF] dark:border-[#223866]"
            >
              <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 space-y-8">
                <div className="max-w-2xl space-y-2">
                  <h2 className="text-[24px] sm:text-[30px] font-bold text-[#0B1B36] dark:text-white leading-tight text-balance">
                    {lang === 'fr'
                      ? 'Les soins externes à la Polyclinique Santé Plus'
                      : 'Care at Santé Plus Polyclinic'}
                  </h2>
                  <p className="text-[16px] text-[#526484] dark:text-[#9AB0D4]">
                    {lang === 'fr'
                      ? 'Un parcours coordonné en trois étapes pour éviter la recherche de dossiers papier et prioriser les urgences.'
                      : 'A coordinated three-step outpatient pathway designed to replace paper folder searches and prioritize clinical acuity.'}
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <TactileClinicalCard className="bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl p-6 space-y-3 transition-colors hover:border-[#1668DC]/50">
                    <div className="text-sm font-bold text-[#1668DC] dark:text-[#60A5FA] tabular-nums">
                      01. {lang === 'fr' ? 'Pré-inscription en ligne' : 'Online pre-registration'}
                    </div>
                    <p className="text-[16px] text-[#526484] dark:text-[#9AB0D4] leading-relaxed">
                      {lang === 'fr'
                        ? 'Réservez un créneau disponible en moins de deux minutes avec maintien du créneau pendant 5 minutes.'
                        : 'Reserve an available department slot with a live 5-minute slot hold and confirm your visit before leaving home.'}
                    </p>
                  </TactileClinicalCard>

                  <TactileClinicalCard className="bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl p-6 space-y-3 transition-colors hover:border-[#1668DC]/50">
                    <div className="text-sm font-bold text-[#1668DC] dark:text-[#60A5FA] tabular-nums">
                      02. {lang === 'fr' ? 'Vérification & ticket de file' : 'ID verification & queue token'}
                    </div>
                    <p className="text-[16px] text-[#526484] dark:text-[#9AB0D4] leading-relaxed">
                      {lang === 'fr'
                        ? 'Présentez votre code QR et votre pièce d’identité à l’accueil pour activer votre MRN permanent et votre ticket.'
                        : 'Present your booking reference or QR code and ID at Reception to activate your permanent MRN and sequential queue token.'}
                    </p>
                  </TactileClinicalCard>

                  <TactileClinicalCard className="bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl p-6 space-y-3 transition-colors hover:border-[#1668DC]/50">
                    <div className="text-sm font-bold text-[#1668DC] dark:text-[#60A5FA] tabular-nums">
                      03. {lang === 'fr' ? 'Triage & consultation' : 'Acuity triage & consultation'}
                    </div>
                    <p className="text-[16px] text-[#526484] dark:text-[#9AB0D4] leading-relaxed">
                      {lang === 'fr'
                        ? 'Les infirmiers saisissent vos constantes avant la consultation médicale et l’orientation vers un spécialiste si nécessaire.'
                        : 'Triage nurses record clinical vitals and route urgent cases immediately, followed by general consultation or specialist referral.'}
                    </p>
                  </TactileClinicalCard>
                </div>
              </div>
            </section>

            {/* Band 3: Outpatient Departments Directory & Patient Preparation Split */}
            <section id="opd-departments" className="bg-white dark:bg-[#101C36]">
              <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
                <div className="lg:col-span-7 space-y-6">
                  <div className="space-y-2">
                    <h2 className="text-[24px] sm:text-[30px] font-bold text-[#0B1B36] dark:text-white leading-tight">
                      {lang === 'fr'
                        ? 'Services de consultation externe'
                        : 'Outpatient Departments & Clinics'}
                    </h2>
                    <p className="text-[16px] text-[#526484] dark:text-[#9AB0D4]">
                      {lang === 'fr'
                        ? 'Sélectionnez un service pour consulter les créneaux disponibles et démarrer votre réservation.'
                        : 'Choose a clinical department below to view open appointment slots and start your pre-registration.'}
                    </p>
                  </div>

                  <div className="divide-y divide-[#D6E4FF] dark:divide-[#223866] border-y border-[#D6E4FF] dark:border-[#223866]">
                    {departments.map((dept) => (
                      <button
                        key={dept.id}
                        type="button"
                        onClick={() => startBookingWithDepartment(dept.id)}
                        className="w-full py-4 px-2 flex items-center justify-between gap-4 text-left hover:bg-[#F5F8FF] dark:hover:bg-[#17274A] transition-colors cursor-pointer group"
                      >
                        <div>
                          <div className="text-base font-bold text-[#0B1B36] dark:text-white group-hover:text-[#1668DC] dark:group-hover:text-[#60A5FA] transition-colors">
                            {lang === 'fr' ? dept.nameFr : dept.nameEn}
                          </div>
                          <div className="text-xs text-[#526484] dark:text-[#9AB0D4] tabular-nums">
                            {dept.code} · {dept.slotCapacity}{' '}
                            {lang === 'fr' ? 'places par créneau' : 'appointments per slot'}
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1668DC] dark:text-[#60A5FA] whitespace-nowrap shrink-0">
                          <span>{lang === 'fr' ? 'Choisir' : 'Select'}</span>
                          <ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-1" aria-hidden="true" />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <aside className="lg:col-span-5 bg-[#F5F8FF] dark:bg-[#17274A] border border-[#D6E4FF] dark:border-[#223866] rounded-xl overflow-hidden">
                  {!consultImgError && (
                    <div className="aspect-[4/3] w-full overflow-hidden border-b border-[#D6E4FF] dark:border-[#223866]">
                      <img
                        src={CONSULT_IMAGE_URL}
                        alt={
                          lang === 'fr'
                            ? 'Consultation médicale externe avec un médecin'
                            : 'General doctor reviewing care details with a patient'
                        }
                        referrerPolicy="no-referrer"
                        onError={() => setConsultImgError(true)}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  <div className="p-6 space-y-3">
                    <h3 className="text-lg font-bold text-[#0B1B36] dark:text-white">{t('whatToBring')}</h3>
                    <p className="text-[16px] text-[#526484] dark:text-[#9AB0D4] leading-relaxed">
                      {t('whatToBringDesc')}
                    </p>
                  </div>
                </aside>
              </div>
            </section>

            {/* Band 4: Deep Navy Institutional Returning-Patient Action Callout */}
            <section className="bg-[#0B1B36] dark:bg-[#0D2040] text-white border-t border-[#223866]">
              <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
                <div className="space-y-1.5 max-w-xl">
                  <h2 className="text-[22px] sm:text-[26px] font-bold leading-tight">
                    {lang === 'fr'
                      ? 'Suivez votre file d’attente ou modifiez votre rendez-vous'
                      : 'Check your live queue status or manage an existing booking'}
                  </h2>
                  <p className="text-[16px] text-[#D6E4FF]">
                    {lang === 'fr'
                      ? 'Consultez votre numéro de ticket, activez les alertes SMS ou enregistrez vos constantes à domicile.'
                      : 'Look up your reference with your phone number to view queue position, request a nearly-next SMS, or reschedule.'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => setMode('lookup')}
                    className="min-h-[48px] px-6 rounded-lg bg-[#1668DC] hover:bg-[#1D74F5] text-white font-semibold text-base inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <Search className="w-4 h-4" aria-hidden="true" />
                    <span>{t('alreadyHaveBooking')}</span>
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* BOOKING WIZARD VIEW */}
        {mode === 'book' && (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
            <section className="bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D6E4FF] dark:border-[#223866] pb-4">
                <button
                  type="button"
                  onClick={() => {
                    void releaseActiveHold();
                    setMode('landing');
                  }}
                  className="min-h-[44px] px-3 rounded-lg text-sm font-medium text-[#1668DC] dark:text-[#60A5FA] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                  <span>{lang === 'fr' ? 'Retour' : 'Back'}</span>
                </button>

                {/* Progress-only numbered steps: non-clickable so patients cannot skip ahead */}
                <ol
                  aria-label="Booking progress"
                  className="flex flex-wrap gap-2 text-xs font-semibold list-none p-0 m-0"
                >
                  {[
                    { n: 1, label: t('stepDetails') },
                    { n: 2, label: t('stepSlotShort') },
                    { n: 3, label: t('stepReviewShort') },
                    { n: 4, label: t('stepConfirmationShort') },
                  ].map((s) => (
                    <li
                      key={s.n}
                      aria-current={step === s.n ? 'step' : undefined}
                      className={`px-3 py-1.5 rounded-md border select-none ${
                        step === s.n
                          ? 'bg-[#1668DC] text-white border-[#1668DC]'
                          : step > s.n
                          ? 'bg-[#ECFDF3] text-[#15803D] border-[#BBF7D0] dark:bg-[#0D2E1B] dark:text-[#4ADE80] dark:border-[#1E5C38]'
                          : 'bg-[#F5F8FF] dark:bg-[#17274A] text-[#526484] dark:text-[#9AB0D4] border-[#D6E4FF] dark:border-[#223866]'
                      }`}
                    >
                      {s.label}
                    </li>
                  ))}
                </ol>
              </div>

              {activeHold && (step === 2 || step === 3) && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18, ease: CLINICAL_EASE }}
                  role="status"
                  className="rounded-lg bg-[#E6FAFD] dark:bg-[#0B2D36] border border-[#00B8D9]/40 px-4 py-2.5 text-sm"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 font-medium">
                      <Clock className="w-4 h-4 text-[#00B8D9]" aria-hidden="true" />
                      <span>
                        {t('slotHeldFor')} {scheduledDate} · {activeHold.scheduledTime}
                      </span>
                    </span>
                    <span className="font-bold tabular-nums text-[#0B1B36] dark:text-white">
                      {String(Math.floor(holdSecondsLeft / 60)).padStart(2, '0')}:
                      {String(holdSecondsLeft % 60).padStart(2, '0')}
                    </span>
                  </div>
                  <SlotHoldScaleBar secondsLeft={holdSecondsLeft} totalSeconds={300} />
                </motion.div>
              )}

              {holdExpiredNotice && (
                <div
                  role="alert"
                  className="rounded-lg bg-[#FFFBEB] dark:bg-[#332409] border border-[#FDE68A] dark:border-[#785312] p-3.5 text-sm text-[#B45309] dark:text-[#FBBF24] flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{holdExpiredNotice}</span>
                </div>
              )}

              {bookError && (
                <div
                  role="alert"
                  className="rounded-lg bg-[#FFF1F0] dark:bg-[#3A1618] border border-[#FFCCC7] dark:border-[#7A2729] p-3.5 text-sm text-[#CF1322] dark:text-[#FF7875] flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{bookError}</span>
                </div>
              )}

              <ClinicalStageTransition stageKey={step}>
              {/* Step 1: Pre-Registration */}
              {step === 1 && (
                <div className="space-y-5">
                  <div className="rounded-lg bg-[#E6FAFD] dark:bg-[#0B2D36] border border-[#00B8D9]/40 p-3.5 text-xs text-[#0B1B36] dark:text-white">
                    {t('dobSexLockNotice')}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium mb-1.5" htmlFor="p-name">
                        {t('fullName')} *
                      </label>
                      <input
                        id="p-name"
                        type="text"
                        value={patientName}
                        onChange={(e) => setPatientName(e.target.value)}
                        placeholder="e.g., Patient 4"
                        className="w-full min-h-[44px] px-3.5 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium mb-1.5" htmlFor="p-phone">
                        {t('phoneCameroon')} *
                      </label>
                      <input
                        id="p-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+237600000104"
                        className="w-full min-h-[44px] px-3.5 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-sm tabular-nums"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium mb-1.5" htmlFor="p-dob">
                        {t('dob')} *
                      </label>
                      <input
                        id="p-dob"
                        type="date"
                        value={dob}
                        onChange={(e) => setDob(e.target.value)}
                        className="w-full min-h-[44px] px-3.5 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-sm tabular-nums"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-sm font-medium mb-1.5" htmlFor="p-sex">
                          {t('sex')} *
                        </label>
                        <select
                          id="p-sex"
                          value={sex}
                          onChange={(e) => setSex(e.target.value as 'M' | 'F')}
                          className="w-full min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-sm"
                        >
                          <option value="F">{t('female')}</option>
                          <option value="M">{t('male')}</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-sm font-medium mb-1.5" htmlFor="p-lang">
                          {t('preferredLang')}
                        </label>
                        <select
                          id="p-lang"
                          value={preferredLanguage}
                          onChange={(e) => setPreferredLanguage(e.target.value as Language)}
                          className="w-full min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-sm"
                        >
                          <option value="en">English</option>
                          <option value="fr">Français</option>
                        </select>
                      </div>
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-sm font-medium mb-1.5" htmlFor="p-reason">
                        {t('reasonForVisit')} *
                      </label>
                      <input
                        id="p-reason"
                        type="text"
                        value={reasonForVisit}
                        onChange={(e) => setReasonForVisit(e.target.value)}
                        placeholder={
                          lang === 'fr'
                            ? 'Ex: Fièvre persistante, contrôle tension...'
                            : 'e.g., Persistent fever, blood pressure follow-up'
                        }
                        className="w-full min-h-[44px] px-3.5 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium mb-1.5" htmlFor="p-symptom">
                        {t('symptomNote')}
                      </label>
                      <textarea
                        id="p-symptom"
                        rows={2}
                        value={symptomNote}
                        onChange={(e) => setSymptomNote(e.target.value)}
                        className="w-full p-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-sm"
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="block text-sm font-medium" htmlFor="p-idfile">
                        {t('idUploadLabel')}
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <select
                          value={idDocType}
                          onChange={(e) => setIdDocType(e.target.value)}
                          aria-label="Document type"
                          className="min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-sm"
                        >
                          <option value="National ID">National ID / CNI</option>
                          <option value="Passport">Passport</option>
                          <option value="Birth Certificate">Birth Certificate</option>
                        </select>
                        <input
                          id="p-idfile"
                          type="file"
                          accept="image/*,.pdf"
                          onChange={(e) => setIdDocName(e.target.files?.[0]?.name || '')}
                          className="min-h-[44px] text-xs file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-[#1668DC] file:text-white"
                        />
                      </div>
                      {idDocName && (
                        <div className="text-xs text-[#16A34A] dark:text-[#4ADE80]">
                          {idDocType}: {idDocName}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleStep1Next}
                      className="min-h-[44px] px-6 rounded-lg bg-[#1668DC] hover:bg-[#1D74F5] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <span>{lang === 'fr' ? 'Continuer' : 'Continue'}</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}

              {/* Step 2: Match Review + Department & Slot */}
              {step === 2 && (
                <div className="space-y-6">
                  {matchChecked && matches.length > 0 && (
                    <div className="rounded-xl bg-[#FFFBEB] dark:bg-[#332409] border border-[#FDE68A] dark:border-[#785312] p-4 space-y-3">
                      <div className="flex items-center gap-2 font-semibold text-sm text-[#B45309] dark:text-[#FBBF24]">
                        <UserCheck className="w-4 h-4" aria-hidden="true" />
                        <span>{t('possibleMatchesFound')}</span>
                      </div>
                      <p className="text-xs text-[#526484] dark:text-[#9AB0D4]">{t('possibleMatchesDesc')}</p>
                      <div className="space-y-2">
                        {matches.map((m) => (
                          <label
                            key={m.mrn}
                            className="flex items-center gap-3 p-3 rounded-lg bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] cursor-pointer text-sm"
                          >
                            <input
                              type="radio"
                              name="matchChoice"
                              checked={selectedExistingMrn === m.mrn}
                              onChange={() => setSelectedExistingMrn(m.mrn)}
                            />
                            <div>
                              <div className="font-semibold">
                                {m.fullName} · {m.dob} · {m.sex}
                              </div>
                              <div className="text-xs text-[#526484] dark:text-[#9AB0D4] tabular-nums">
                                {m.mrn} · {m.phoneMasked} · {t('useExistingProfile')}
                              </div>
                            </div>
                          </label>
                        ))}
                        <label className="flex items-center gap-3 p-3 rounded-lg bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] cursor-pointer text-sm">
                          <input
                            type="radio"
                            name="matchChoice"
                            checked={selectedExistingMrn === null}
                            onChange={() => setSelectedExistingMrn(null)}
                          />
                          <span>{t('createNewPreReg')}</span>
                        </label>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-sm font-medium mb-1.5" htmlFor="b-dept">
                        {t('department')}
                      </label>
                      <select
                        id="b-dept"
                        value={departmentId}
                        onChange={(e) => {
                          void releaseActiveHold();
                          setDepartmentId(e.target.value);
                          setScheduledTime('');
                        }}
                        className="w-full min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-sm"
                      >
                        {departments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {lang === 'fr' ? d.nameFr : d.nameEn}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-sm font-medium mb-1.5" htmlFor="b-doc">
                        {t('doctor')} (Track 1 Roster Adapter)
                      </label>
                      <select
                        id="b-doc"
                        value={doctorId}
                        onChange={(e) => setDoctorId(e.target.value)}
                        className="w-full min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-sm"
                      >
                        {selectableDoctors.map((doc) => (
                          <option key={doc.staffId} value={doc.staffId}>
                            {doc.displayName} ({doc.shiftLabel})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-sm font-medium mb-1.5" htmlFor="b-date">
                        {t('selectDate')}
                      </label>
                      <input
                        id="b-date"
                        type="date"
                        min={new Date().toISOString().slice(0, 10)}
                        value={scheduledDate}
                        onChange={(e) => {
                          void releaseActiveHold();
                          setScheduledDate(e.target.value);
                          setScheduledTime('');
                        }}
                        className="w-full min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-sm tabular-nums"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="text-sm font-medium mb-2">{t('selectSlot')}</div>
                    {isOffline ? (
                      <div className="space-y-3">
                        <p className="text-xs text-[#B45309] dark:text-[#FBBF24]">
                          {lang === 'fr'
                            ? 'Hors ligne : sélectionnez un horaire souhaité pour enregistrer le brouillon localement.'
                            : 'Offline: pick a requested time to save as an unconfirmed local draft.'}
                        </p>
                        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                          {['08:00', '09:00', '10:00', '11:00', '14:00', '15:00'].map((tm) => (
                            <button
                              key={tm}
                              type="button"
                              onClick={() => handleSelectSlot(tm)}
                              className={`min-h-[44px] rounded-lg border text-sm font-semibold tabular-nums cursor-pointer ${
                                scheduledTime === tm
                                  ? 'bg-[#1668DC] text-white border-[#1668DC]'
                                  : 'bg-[#F5F8FF] dark:bg-[#17274A] border-[#D6E4FF] dark:border-[#223866]'
                              }`}
                            >
                              {tm}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : loadingSlots ? (
                      <div className="h-24 rounded-lg bg-[#F5F8FF] dark:bg-[#17274A] animate-pulse" />
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                        {slots.map((slot) => (
                          <button
                            key={slot.time}
                            type="button"
                            disabled={slot.isFull || holdingSlot}
                            onClick={() => handleSelectSlot(slot.time)}
                            className={`min-h-[52px] px-3 py-2 rounded-lg border text-left transition-colors ${
                              slot.isFull
                                ? 'bg-[#FFF1F0] dark:bg-[#3A1618] border-[#FFCCC7] dark:border-[#7A2729] text-[#CF1322] dark:text-[#FF7875] cursor-not-allowed opacity-80'
                                : scheduledTime === slot.time
                                ? 'bg-[#1668DC] text-white border-[#1668DC] cursor-pointer'
                                : 'bg-[#F5F8FF] dark:bg-[#17274A] border-[#D6E4FF] dark:border-[#223866] hover:border-[#1668DC] cursor-pointer'
                            }`}
                          >
                            <div className="text-sm font-bold tabular-nums">{slot.time}</div>
                            <div className="text-[11px] tabular-nums">
                              {slot.isFull
                                ? t('slotFull')
                                : `${slot.capacity - slot.bookedCount}/${slot.capacity} ${t('slotAvailable')}`}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex justify-between pt-2">
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="min-h-[44px] px-5 rounded-lg border border-[#D6E4FF] dark:border-[#223866] text-sm font-medium cursor-pointer"
                    >
                      {lang === 'fr' ? 'Précédent' : 'Previous'}
                    </button>
                    <button
                      type="button"
                      disabled={!scheduledTime}
                      onClick={() => {
                        setBookError(null);
                        setStep(3);
                      }}
                      className="min-h-[44px] px-6 rounded-lg bg-[#1668DC] hover:bg-[#1D74F5] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
                    >
                      {lang === 'fr' ? 'Vérifier le résumé' : 'Review Summary'}
                    </button>
                  </div>
                </div>
              )}

              {/* Step 3: Review & Consent */}
              {step === 3 && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-xl bg-[#F5F8FF] dark:bg-[#17274A] border border-[#D6E4FF] dark:border-[#223866] p-4 text-sm">
                    <div>
                      <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">{t('fullName')}</div>
                      <div className="font-semibold">{patientName}</div>
                    </div>
                    <div>
                      <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">
                        {t('dob')} · {t('sex')}
                      </div>
                      <div className="font-semibold tabular-nums">
                        {dob} · {sex}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">{t('phoneCameroon')}</div>
                      <div className="font-semibold tabular-nums">{phone}</div>
                    </div>
                    <div>
                      <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">{t('department')}</div>
                      <div className="font-semibold">
                        {activeDept ? (lang === 'fr' ? activeDept.nameFr : activeDept.nameEn) : departmentId}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">
                        {t('selectDate')} & {t('selectSlot')}
                      </div>
                      <div className="font-semibold tabular-nums">
                        {scheduledDate} · {scheduledTime}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">{t('reasonForVisit')}</div>
                      <div className="font-semibold">{reasonForVisit}</div>
                    </div>
                  </div>

                  <label className="flex items-start gap-3 p-4 rounded-xl border border-[#D6E4FF] dark:border-[#223866] cursor-pointer text-sm">
                    <input
                      type="checkbox"
                      checked={consentGiven}
                      onChange={(e) => setConsentGiven(e.target.checked)}
                      className="mt-1 w-5 h-5 accent-[#1668DC]"
                    />
                    <span>{t('consentText')}</span>
                  </label>

                  <div className="flex justify-between">
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="min-h-[44px] px-5 rounded-lg border border-[#D6E4FF] dark:border-[#223866] text-sm font-medium cursor-pointer"
                    >
                      {lang === 'fr' ? 'Modifier le créneau' : 'Change Slot'}
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleConfirmBooking}
                      className="min-h-[44px] px-6 rounded-lg bg-[#1668DC] hover:bg-[#1D74F5] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
                    >
                      {submitting
                        ? lang === 'fr'
                          ? 'Enregistrement...'
                          : 'Submitting...'
                        : isOffline
                        ? lang === 'fr'
                          ? 'Enregistrer brouillon hors ligne'
                          : 'Save Offline Draft'
                        : t('confirmBooking')}
                    </button>
                  </div>
                </div>
              )}

              {/* Step 4: Confirmation OR Local Offline Draft Notice */}
              {step === 4 && (
                <div className="space-y-5">
                  {offlineSavedId ? (
                    <div className="rounded-xl bg-[#FFFBEB] dark:bg-[#332409] border border-[#FDE68A] dark:border-[#785312] p-5 space-y-3">
                      <div className="flex items-center gap-2 font-bold text-[#B45309] dark:text-[#FBBF24]">
                        <Clock className="w-5 h-5" aria-hidden="true" />
                        <span>{t('syncPending')}</span>
                      </div>
                      <p className="text-sm">
                        {lang === 'fr'
                          ? 'Votre pré-inscription a été enregistrée localement sur cet appareil. Elle N’EST PAS encore confirmée par le serveur de la clinique. Revenez en ligne et cliquez sur Synchroniser.'
                          : 'Your pre-registration is stored locally on this device and is NOT yet confirmed by the clinic server. Restore connectivity and click Sync Now to obtain a server booking reference.'}
                      </p>
                    </div>
                  ) : confirmedAppt ? (
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                      <div className="md:col-span-8 space-y-4">
                        <div className="rounded-xl bg-[#ECFDF3] dark:bg-[#0D2E1B] border border-[#BBF7D0] dark:border-[#1E5C38] p-4 flex items-center gap-3">
                          <CheckCircle2 className="w-5 h-5 text-[#16A34A] dark:text-[#4ADE80] shrink-0" aria-hidden="true" />
                          <div>
                            <div className="font-bold text-sm text-[#15803D] dark:text-[#4ADE80]">
                              {t('awaitingVerification')}
                            </div>
                            <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">
                              {confirmedAppt.notificationDemoStatus}
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4 rounded-xl bg-[#F5F8FF] dark:bg-[#17274A] border border-[#D6E4FF] dark:border-[#223866] p-4 text-sm">
                          <div>
                            <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">{t('bookingRefLabel')}</div>
                            <div className="text-lg font-bold tabular-nums text-[#1668DC] dark:text-[#60A5FA]">
                              {confirmedAppt.bookingRef}
                            </div>
                          </div>
                          <div>
                            <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">{t('selectDate')}</div>
                            <div className="font-semibold tabular-nums">
                              {confirmedAppt.scheduledDate} · {confirmedAppt.scheduledTime}
                            </div>
                          </div>
                          <div>
                            <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">{t('department')}</div>
                            <div className="font-semibold">{confirmedAppt.departmentName}</div>
                          </div>
                          <div>
                            <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">{t('doctor')}</div>
                            <div className="font-semibold">{confirmedAppt.doctorName}</div>
                          </div>
                        </div>

                        <div className="rounded-lg border border-[#D6E4FF] dark:border-[#223866] p-4 text-sm space-y-1">
                          <div className="font-semibold flex items-center gap-2">
                            <FileCheck className="w-4 h-4 text-[#1668DC]" aria-hidden="true" />
                            <span>{t('whatToBring')}</span>
                          </div>
                          <p className="text-[#526484] dark:text-[#9AB0D4] text-xs">{t('whatToBringDesc')}</p>
                        </div>

                        {confirmedSmsPreview && (
                          <SmsHandsetPreview
                            preview={confirmedSmsPreview}
                            title={t('handsetPreviewTitle')}
                            lang={lang}
                          />
                        )}
                      </div>

                      <div className="md:col-span-4 flex flex-col items-center justify-center rounded-xl bg-[#F5F8FF] dark:bg-[#17274A] border border-[#D6E4FF] dark:border-[#223866] p-5 space-y-3">
                        <QrCodeBox value={confirmedAppt.bookingRef} size={156} />
                        <div className="text-xs font-mono text-[#526484] dark:text-[#9AB0D4] tabular-nums">
                          {confirmedAppt.bookingRef}
                        </div>
                      </div>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap gap-3">
                    {confirmedAppt && (
                      <button
                        type="button"
                        onClick={() => {
                          setLookupRef(confirmedAppt.bookingRef);
                          setLookupPhone(confirmedAppt.phone);
                          setMode('lookup');
                        }}
                        className="min-h-[44px] px-5 rounded-lg bg-[#1668DC] hover:bg-[#1D74F5] text-white text-sm font-semibold cursor-pointer"
                      >
                        {t('lookupTitle')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setMode('landing')}
                      className="min-h-[44px] px-5 rounded-lg border border-[#D6E4FF] dark:border-[#223866] text-sm font-medium cursor-pointer"
                    >
                      {lang === 'fr' ? 'Accueil Patient' : 'Patient Home'}
                    </button>
                  </div>
                </div>
              )}
              </ClinicalStageTransition>
            </section>
          </div>
        )}

        {/* LOOKUP & HOME VITALS VIEW */}
        {mode === 'lookup' && (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
            <section className="bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl p-6 sm:p-8 space-y-6">
              <div className="flex items-center justify-between border-b border-[#D6E4FF] dark:border-[#223866] pb-4">
                <div>
                  <h1 className="text-[28px] sm:text-[32px] font-bold leading-tight text-[#0B1B36] dark:text-white">
                    {t('lookupTitle')}
                  </h1>
                  <p className="text-[16px] text-[#526484] dark:text-[#9AB0D4]">{t('lookupDesc')}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setMode('landing')}
                  className="min-h-[44px] px-3 rounded-lg text-sm font-medium text-[#1668DC] dark:text-[#60A5FA] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                  <span>{lang === 'fr' ? 'Retour' : 'Back'}</span>
                </button>
              </div>

              <form onSubmit={handleLookup} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-xs font-medium mb-1" htmlFor="l-ref">
                    {t('bookingRefLabel')} *
                  </label>
                  <input
                    id="l-ref"
                    type="text"
                    required
                    value={lookupRef}
                    onChange={(e) => setLookupRef(e.target.value)}
                    placeholder="OPD-2026-0101"
                    className="w-full min-h-[44px] px-3.5 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-sm font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1" htmlFor="l-phone">
                    {t('phoneCameroon')} *
                  </label>
                  <input
                    id="l-phone"
                    type="tel"
                    required
                    value={lookupPhone}
                    onChange={(e) => setLookupPhone(e.target.value)}
                    placeholder="+237600000101"
                    className="w-full min-h-[44px] px-3.5 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-sm tabular-nums"
                  />
                </div>
                <button
                  type="submit"
                  disabled={lookupLoading}
                  className="min-h-[44px] px-5 rounded-lg bg-[#1668DC] hover:bg-[#1D74F5] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Search className="w-4 h-4" aria-hidden="true" />
                  <span>{lookupLoading ? '...' : t('searchBooking')}</span>
                </button>
              </form>

              {lookupError && (
                <div className="rounded-lg bg-[#FFF1F0] dark:bg-[#3A1618] border border-[#FFCCC7] dark:border-[#7A2729] p-3.5 text-sm text-[#CF1322] dark:text-[#FF7875]">
                  {lookupError}
                </div>
              )}

              {actionMsg && (
                <div className="rounded-lg bg-[#ECFDF3] dark:bg-[#0D2E1B] border border-[#BBF7D0] dark:border-[#1E5C38] p-3.5 text-sm text-[#15803D] dark:text-[#4ADE80]">
                  {actionMsg}
                </div>
              )}

              {actionSmsPreview && (
                <SmsHandsetPreview preview={actionSmsPreview} title={t('handsetPreviewTitle')} lang={lang} />
              )}

              {lookupResult && !demoVerified && (
                <div className="rounded-xl bg-[#FFFBEB] dark:bg-[#332409] border border-[#FDE68A] dark:border-[#785312] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-sm text-[#B45309] dark:text-[#FBBF24]">
                      <Lock className="w-4 h-4" aria-hidden="true" />
                      <span>{t('demoVerificationTitle')}</span>
                    </div>
                    <span className="text-xs font-semibold px-2.5 py-1 rounded bg-white dark:bg-[#101C36] border border-[#FDE68A] dark:border-[#785312] text-[#B45309] dark:text-[#FBBF24]">
                      {t('demoVerificationNotice')}
                    </span>
                  </div>
                  <p className="text-sm text-[#0B1B36] dark:text-white">
                    {lang === 'fr'
                      ? `Entrez le code de vérification démo affiché ci-dessous pour gérer ${lookupResult.appointment.bookingRef} :`
                      : `Enter the demo verification code displayed below to unlock Manage Booking & Queue Status for ${lookupResult.appointment.bookingRef}:`}
                  </p>
                  <div className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] font-mono text-lg font-bold tabular-nums">
                    {lookupResult.demoVerificationCode}
                  </div>
                  <form onSubmit={handleVerifyDemoCode} className="flex flex-wrap items-end gap-3">
                    <div>
                      <label className="block text-xs font-medium mb-1" htmlFor="demo-code-in">
                        {t('demoVerificationTitle')}
                      </label>
                      <input
                        id="demo-code-in"
                        type="text"
                        value={demoCodeInput}
                        onChange={(e) => setDemoCodeInput(e.target.value)}
                        placeholder={lookupResult.demoVerificationCode}
                        className="min-h-[44px] px-3.5 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-white dark:bg-[#101C36] text-sm font-mono tabular-nums"
                      />
                    </div>
                    <button
                      type="submit"
                      className="min-h-[44px] px-5 rounded-lg bg-[#1668DC] hover:bg-[#1D74F5] text-white text-sm font-semibold cursor-pointer"
                    >
                      {lang === 'fr' ? 'Déverrouiller le rendez-vous' : 'Unlock Booking'}
                    </button>
                  </form>
                  {demoVerifyError && (
                    <div className="text-xs font-medium text-[#CF1322] dark:text-[#FF7875]">{demoVerifyError}</div>
                  )}
                </div>
              )}

              {lookupResult && demoVerified && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-7 space-y-4">
                    <div className="rounded-xl bg-[#F5F8FF] dark:bg-[#17274A] border border-[#D6E4FF] dark:border-[#223866] p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">
                            {lookupResult.appointment.bookingRef}
                          </div>
                          <h2 className="text-lg font-bold">{lookupResult.appointment.patientName}</h2>
                        </div>
                        <span className="text-xs font-semibold text-[#1668DC] dark:text-[#60A5FA]">
                          {lookupResult.appointment.status}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                        <div>
                          <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">{t('department')}</div>
                          <div className="font-medium">{lookupResult.appointment.departmentName}</div>
                        </div>
                        <div>
                          <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">{t('selectDate')}</div>
                          <div className="font-medium tabular-nums">
                            {lookupResult.appointment.scheduledDate} · {lookupResult.appointment.scheduledTime}
                          </div>
                        </div>
                        <div>
                          <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">
                            {lang === 'fr' ? 'Ticket de file' : 'Queue Token'}
                          </div>
                          <div className="font-bold text-[#1668DC] dark:text-[#60A5FA] tabular-nums">
                            {lookupResult.appointment.queueNumber || t('awaitingVerification')}
                          </div>
                        </div>
                      </div>

                      {lookupResult.appointment.queueNumber && (
                        <div className="rounded-lg bg-[#E6FAFD] dark:bg-[#0B2D36] border border-[#00B8D9]/40 p-3 text-sm flex items-center gap-3">
                          <VitalPulseWaveform className="w-10 h-5 shrink-0" />
                          <span className="tabular-nums font-medium">
                            {lang === 'fr'
                              ? `Patients devant vous dans la file d’acuité : ${lookupResult.queueAheadCount}`
                              : `Patients currently ahead in acuity queue: ${lookupResult.queueAheadCount}`}
                          </span>
                        </div>
                      )}

                      {/* SMS me when I am nearly next */}
                      {['BOOKED', 'ARRIVED', 'WAITING', 'IN_TRIAGE', 'READY_FOR_DOCTOR'].includes(
                        lookupResult.appointment.status
                      ) && (
                        <div className="rounded-lg bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] p-4 space-y-3">
                          <label className="flex items-start gap-2.5 text-xs text-[#526484] dark:text-[#9AB0D4] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={nearlyNextConsent}
                              onChange={(e) => setNearlyNextConsent(e.target.checked)}
                              className="mt-0.5 w-4 h-4 accent-[#1668DC]"
                            />
                            <span>{t('smsNearlyNextConsent')}</span>
                          </label>
                          <button
                            type="button"
                            disabled={nearlyNextBusy}
                            onClick={handleNearlyNextSms}
                            className="min-h-[44px] px-4 rounded-lg bg-[#0086A3] hover:bg-[#00738C] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                          >
                            <MessageSquare className="w-4 h-4" aria-hidden="true" />
                            <span>{nearlyNextBusy ? '...' : t('smsNearlyNextBtn')}</span>
                          </button>
                          {nearlyNextError && (
                            <div className="text-xs text-[#CF1322] dark:text-[#FF7875]">{nearlyNextError}</div>
                          )}
                          {nearlyNextSmsPreview && (
                            <SmsHandsetPreview
                              preview={nearlyNextSmsPreview}
                              title={t('handsetPreviewTitle')}
                              lang={lang}
                            />
                          )}
                        </div>
                      )}

                      {lookupResult.appointment.status === 'BOOKED' && (
                        <div className="flex flex-wrap gap-3 pt-2">
                          <button
                            type="button"
                            onClick={() => setRescheduleOpen(!rescheduleOpen)}
                            className="min-h-[44px] px-4 rounded-lg bg-[#1668DC] hover:bg-[#1D74F5] text-white text-xs font-semibold cursor-pointer"
                          >
                            {t('reschedule')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setCancelConfirmOpen(true)}
                            className="min-h-[44px] px-4 rounded-lg border border-[#FFCCC7] dark:border-[#7A2729] text-[#CF1322] dark:text-[#FF7875] text-xs font-semibold cursor-pointer"
                          >
                            {t('cancelBooking')}
                          </button>
                        </div>
                      )}

                      {rescheduleOpen && (
                        <div className="border-t border-[#D6E4FF] dark:border-[#223866] pt-4 space-y-3">
                          <div className="flex flex-wrap gap-3 items-center">
                            <input
                              type="date"
                              value={reschedDate}
                              min={new Date().toISOString().slice(0, 10)}
                              onChange={(e) => {
                                setReschedDate(e.target.value);
                                setReschedTime('');
                              }}
                              className="min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-white dark:bg-[#101C36] text-sm"
                            />
                          </div>
                          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                            {reschedSlots.map((s) => (
                              <button
                                key={s.time}
                                type="button"
                                disabled={s.isFull}
                                onClick={() => setReschedTime(s.time)}
                                className={`min-h-[44px] rounded-lg border text-xs font-semibold tabular-nums ${
                                  s.isFull
                                    ? 'opacity-40 cursor-not-allowed'
                                    : reschedTime === s.time
                                    ? 'bg-[#1668DC] text-white border-[#1668DC]'
                                    : 'bg-white dark:bg-[#101C36] border-[#D6E4FF] dark:border-[#223866] cursor-pointer'
                                }`}
                              >
                                {s.time}
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            disabled={!reschedTime}
                            onClick={handleRescheduleSubmit}
                            className="min-h-[44px] px-4 rounded-lg bg-[#1668DC] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                          >
                            {t('confirmBooking')}
                          </button>
                        </div>
                      )}

                      {cancelConfirmOpen && (
                        <div className="rounded-lg bg-[#FFF1F0] dark:bg-[#3A1618] border border-[#FFCCC7] dark:border-[#7A2729] p-4 space-y-3">
                          <p className="text-sm font-medium text-[#CF1322] dark:text-[#FF7875]">
                            {lang === 'fr'
                              ? 'Confirmez-vous l’annulation de ce rendez-vous ?'
                              : 'Are you sure you want to cancel this appointment?'}
                          </p>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={handleCancelBooking}
                              className="min-h-[44px] px-4 rounded-lg bg-[#FF4D4F] text-white text-xs font-semibold cursor-pointer"
                            >
                              {t('confirmCancel')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setCancelConfirmOpen(false)}
                              className="min-h-[44px] px-4 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-white dark:bg-[#101C36] text-xs font-medium cursor-pointer"
                            >
                              {lang === 'fr' ? 'Annuler' : 'Keep Booking'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Patient-Reported Home Health Logs */}
                  <div className="lg:col-span-5 rounded-xl bg-[#E6FAFD] dark:bg-[#0B2D36] border border-[#00B8D9]/40 p-5 space-y-4">
                    <div className="flex items-center gap-2 font-bold text-sm">
                      <HeartPulse className="w-4 h-4 text-[#00B8D9]" aria-hidden="true" />
                      <span>{t('logHomeVitals')}</span>
                    </div>
                    <p className="text-xs text-[#526484] dark:text-[#9AB0D4]">{t('homeVitalsDisclaimer')}</p>

                    <form onSubmit={handleSaveHomeLog} className="grid grid-cols-2 gap-2.5 text-sm">
                      <input
                        type="number"
                        placeholder="BP Sys (mmHg)"
                        value={homeBpSys}
                        onChange={(e) => setHomeBpSys(e.target.value)}
                        className="min-h-[44px] px-3 rounded-lg border border-[#00B8D9]/40 bg-white dark:bg-[#101C36] text-xs"
                      />
                      <input
                        type="number"
                        placeholder="BP Dia (mmHg)"
                        value={homeBpDia}
                        onChange={(e) => setHomeBpDia(e.target.value)}
                        className="min-h-[44px] px-3 rounded-lg border border-[#00B8D9]/40 bg-white dark:bg-[#101C36] text-xs"
                      />
                      <input
                        type="number"
                        step="0.1"
                        placeholder="Temp (°C)"
                        value={homeTemp}
                        onChange={(e) => setHomeTemp(e.target.value)}
                        className="min-h-[44px] px-3 rounded-lg border border-[#00B8D9]/40 bg-white dark:bg-[#101C36] text-xs"
                      />
                      <input
                        type="number"
                        placeholder="Pulse (bpm)"
                        value={homePulse}
                        onChange={(e) => setHomePulse(e.target.value)}
                        className="min-h-[44px] px-3 rounded-lg border border-[#00B8D9]/40 bg-white dark:bg-[#101C36] text-xs"
                      />
                      <input
                        type="number"
                        placeholder="SpO2 (%)"
                        value={homeSpo2}
                        onChange={(e) => setHomeSpo2(e.target.value)}
                        className="min-h-[44px] px-3 rounded-lg border border-[#00B8D9]/40 bg-white dark:bg-[#101C36] text-xs"
                      />
                      <input
                        type="text"
                        placeholder={lang === 'fr' ? 'Note à domicile' : 'Home note'}
                        value={homeNote}
                        onChange={(e) => setHomeNote(e.target.value)}
                        className="min-h-[44px] px-3 rounded-lg border border-[#00B8D9]/40 bg-white dark:bg-[#101C36] text-xs"
                      />
                      <button
                        type="submit"
                        className="col-span-2 min-h-[44px] rounded-lg bg-[#0086A3] hover:bg-[#00738C] text-white text-xs font-semibold cursor-pointer"
                      >
                        {t('logHomeVitals')}
                      </button>
                    </form>

                    {homeLogMsg && (
                      <div className="text-xs font-medium text-[#0B1B36] dark:text-white">{homeLogMsg}</div>
                    )}

                    {lookupResult.healthLogs.length > 0 && (
                      <div className="border-t border-[#00B8D9]/30 pt-3 space-y-2">
                        <div className="text-xs font-semibold">{t('patientReportedSection')}</div>
                        {lookupResult.healthLogs.map((log) => (
                          <div
                            key={log.id}
                            className="p-2.5 rounded-lg bg-white dark:bg-[#101C36] border border-[#00B8D9]/30 text-xs space-y-1"
                          >
                            <div className="flex justify-between font-medium tabular-nums">
                              <span>{log.sourceTag}</span>
                              <span>{new Date(log.recordedTime).toLocaleString()}</span>
                            </div>
                            <div className="text-[#526484] dark:text-[#9AB0D4] tabular-nums">
                              {log.vitals.bpSystolic ? `BP ${log.vitals.bpSystolic}/${log.vitals.bpDiastolic} · ` : ''}
                              {log.vitals.temperatureC ? `${log.vitals.temperatureC}°C · ` : ''}
                              {log.vitals.pulseBpm ? `${log.vitals.pulseBpm} bpm · ` : ''}
                              {log.vitals.spo2Pct ? `SpO2 ${log.vitals.spo2Pct}% · ` : ''}
                              {log.vitals.note || ''}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}
        </ClinicalStageTransition>
      </main>

      <footer className="bg-white dark:bg-[#101C36] border-t border-[#D6E4FF] dark:border-[#223866] py-5 px-4 sm:px-6 text-xs text-[#526484] dark:text-[#9AB0D4]">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <span>
              {t('clinicName')} · {t('cityCountry')}
            </span>
            <button
              type="button"
              onClick={() => setPortalView('clinic')}
              className="text-xs font-medium text-[#1668DC] dark:text-[#60A5FA] hover:underline cursor-pointer"
            >
              {t('switchToClinic')}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-3 tabular-nums">
            <span>{smsMode === 'sandbox' ? t('smsModeSandbox') : t('smsModeSimulated')}</span>
            {smsMode === 'sandbox' && <span>{t('sandboxDisclaimer')}</span>}
          </div>
        </div>
      </footer>
    </div>
  );
};

import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  UserPlus,
  UserRoundCheck,
} from 'lucide-react';
import type { ConfirmationResult } from 'firebase/auth';
import { SemanticBadge } from '../components/SemanticBadge';
import { useAuth } from '../context/AuthContext';
import {
  createPatientPreRegistrationProfile,
  type BiologicalSex,
  type BloodGroup,
} from '../services/dataService';

export const PortalAuthGate: React.FC = () => {
  const {
    isFirebaseConfigured,
    missingFirebaseEnvKeys,
    portalGatePreference,
    setPortalGatePreference,
    signInStaffWithEmail,
    sendPatientPhoneOtp,
    confirmPatientPhoneOtp,
    sendPatientEmailOtpLink,
  } = useAuth();

  const isPublic = portalGatePreference === 'public';

  // Staff Firebase Email + Password Login State
  const [staffEmail, setStaffEmail] = useState('');
  const [password, setPassword] = useState('');
  const [staffLoading, setStaffLoading] = useState(false);
  const [staffError, setStaffError] = useState<string | null>(null);

  // Public Patient Phone/Email OTP Auth & Self-Registration State
  const [publicTab, setPublicTab] = useState<'register' | 'mfa_login'>('register');
  const [otpMethod, setOtpMethod] = useState<'phone' | 'email'>('phone');
  const [fullName, setFullName] = useState('');
  const [dob, setDob] = useState('');
  const [biologicalSex, setBiologicalSex] = useState<BiologicalSex>('Female');
  const [bloodGroup, setBloodGroup] = useState<BloodGroup>('O+');
  const [phone, setPhone] = useState('');
  const [patientEmail, setPatientEmail] = useState('');
  const [address, setAddress] = useState('');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [phoneConfirmation, setPhoneConfirmation] = useState<ConfirmationResult | null>(null);
  const [otpStatusHint, setOtpStatusHint] = useState<string | null>(null);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [publicLoading, setPublicLoading] = useState(false);
  const [publicError, setPublicError] = useState<string | null>(null);

  const handleStaffSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setStaffError(null);
    setStaffLoading(true);
    try {
      await signInStaffWithEmail(staffEmail, password);
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Unable to sign in with staff credentials.');
    } finally {
      setStaffLoading(false);
    }
  };

  const handleSendPhoneOtp = async () => {
    setPublicError(null);
    setOtpStatusHint(null);
    setSendingOtp(true);
    try {
      const confirmation = await sendPatientPhoneOtp(phone, 'patient-recaptcha-container');
      setPhoneConfirmation(confirmation);
      setOtpStatusHint(
        `SMS verification code dispatched to ${phone}. Enter the 6-digit OTP received on your device.`
      );
    } catch (err) {
      setPublicError(err instanceof Error ? err.message : 'Unable to send Firebase Phone OTP.');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleSendEmailOtpLink = async () => {
    setPublicError(null);
    setOtpStatusHint(null);
    setSendingOtp(true);
    try {
      await sendPatientEmailOtpLink(patientEmail);
      setOtpStatusHint(
        `One-time sign-in link sent to ${patientEmail}. Open the link in your inbox to enter the Patient Portal.`
      );
    } catch (err) {
      setPublicError(err instanceof Error ? err.message : 'Unable to send email OTP link.');
    } finally {
      setSendingOtp(false);
    }
  };

  const handlePublicRegisterSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setPublicError(null);
    if (!phoneConfirmation) {
      setPublicError('Send and verify your mobile Phone OTP code before submitting pre-registration.');
      return;
    }
    setPublicLoading(true);
    try {
      const session = await confirmPatientPhoneOtp(phoneConfirmation, otpCode);
      await createPatientPreRegistrationProfile({
        uid: session.uid,
        email: session.email ?? undefined,
        fullName,
        dob,
        biologicalSex,
        bloodGroup,
        phone,
        address,
        emergencyContactName,
        emergencyContactPhone,
      });
    } catch (err) {
      setPublicError(err instanceof Error ? err.message : 'Unable to complete self-registration.');
    } finally {
      setPublicLoading(false);
    }
  };

  const handleReturningPatientSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setPublicError(null);
    if (otpMethod === 'email') {
      await handleSendEmailOtpLink();
      return;
    }
    if (!phoneConfirmation) {
      setPublicError('Send an SMS OTP code to your registered mobile phone first.');
      return;
    }
    setPublicLoading(true);
    try {
      await confirmPatientPhoneOtp(phoneConfirmation, otpCode);
    } catch (err) {
      setPublicError(err instanceof Error ? err.message : 'Unable to verify SMS OTP code.');
    } finally {
      setPublicLoading(false);
    }
  };

  const configWarningBanner = !isFirebaseConfigured ? (
    <div
      role="alert"
      className="max-w-4xl mx-auto mb-4 p-4 rounded-xl border text-xs space-y-1.5"
      style={{
        backgroundColor: '#FFFBEB',
        borderColor: '#F59E0B',
        color: '#B45309',
      }}
    >
      <div className="font-bold flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 shrink-0" style={{ color: '#F59E0B' }} />
        <span>Firebase Environment Variables Required</span>
      </div>
      <p>
        Configure your team&apos;s existing Firebase project credentials in <span className="font-mono">.env</span> before signing in:{' '}
        <span className="font-mono font-semibold">{missingFirebaseEnvKeys.join(', ')}</span>
      </p>
    </div>
  ) : null;

  if (!isPublic) {
    /* Staff Firebase Email/Password Login Card */
    return (
      <div className="max-w-4xl mx-auto py-4 sm:py-8">
        {configWarningBanner}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-7 clinic-surface rounded-xl p-6 sm:p-8 space-y-6">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div
                  className="inline-flex items-center rounded-lg border overflow-hidden px-2.5 py-1.5"
                  style={{
                    backgroundColor: '#FFFFFF',
                    borderColor: 'var(--border-default)',
                  }}
                >
                  <img
                    src="/assets/aistudio/IMG-20261204-WA0001_6203ed03.jpg"
                    alt="Clinic Care — Local Clinic"
                    className="h-10 w-auto object-contain"
                  />
                </div>
                <SemanticBadge label="Firebase Auth RBAC" tone="info" />
              </div>
              <span className="block text-xs font-semibold" style={{ color: 'var(--brand-blue)' }}>
                Staff Authentication · Custom Token Claims
              </span>
              <h1
                className="text-xl sm:text-2xl font-bold tracking-tight"
                style={{ color: 'var(--text-primary)' }}
              >
                Staff Portal Sign In
              </h1>
              <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                Sign in with your Clinic Care Firebase account. Your role, assigned ward, and shift window are verified from your ID token claims.
              </p>
            </div>

            {staffError && (
              <div
                role="alert"
                className="p-3 rounded-lg border text-xs font-medium"
                style={{
                  backgroundColor: 'var(--brand-coral-tint)',
                  borderColor: 'var(--brand-coral)',
                  color: '#CF1322',
                }}
              >
                {staffError}
              </div>
            )}

            <form onSubmit={handleStaffSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="staff-email"
                  className="block text-xs font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Staff Email
                </label>
                <input
                  id="staff-email"
                  type="email"
                  autoComplete="email"
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  placeholder="clinician@cliniccare.org"
                  required
                  className="w-full h-11 px-3.5 rounded-lg border text-sm clinic-focus"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="staff-password"
                  className="block text-xs font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Password
                </label>
                <input
                  id="staff-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="w-full h-11 px-3.5 rounded-lg border text-sm clinic-focus"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <button
                type="submit"
                disabled={staffLoading || !isFirebaseConfigured}
                className="w-full h-11 rounded-lg text-sm font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors clinic-focus disabled:opacity-60"
                style={{ backgroundColor: '#1668DC' }}
              >
                <KeyRound className="w-4 h-4" />
                <span>{staffLoading ? 'Verifying Firebase Session...' : 'Sign In & Start Shift'}</span>
              </button>
            </form>

            <div
              className="pt-4 border-t flex items-center justify-between gap-3"
              style={{ borderColor: 'var(--border-default)' }}
            >
              <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Patient or visitor?
              </span>
              <button
                type="button"
                onClick={() => setPortalGatePreference('public')}
                className="text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap clinic-focus"
                style={{ color: 'var(--brand-blue)' }}
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>Open Public Patient Self-Registration</span>
              </button>
            </div>
          </section>

          {/* Firebase Claims Enforcement Info Panel */}
          <aside className="lg:col-span-5 clinic-surface rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                Ward-Locked RBAC Gate
              </h2>
              <SemanticBadge label="JWT Claims Enforced" tone="success" />
            </div>

            <div className="space-y-3 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              <div
                className="p-3.5 rounded-lg border space-y-1.5"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-default)',
                }}
              >
                <div className="font-semibold flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
                  <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: 'var(--brand-blue)' }} />
                  <span>Token-Scoped Routing</span>
                </div>
                <p>
                  After sign-in, <span className="font-mono">getIdTokenResult()</span> reads your{' '}
                  <span className="font-mono">role</span>, <span className="font-mono">assigned_ward_id</span>,{' '}
                  <span className="font-mono">is_float_nurse</span>, and shift bounds directly from Firebase Auth.
                </p>
              </div>

              <div
                className="p-3.5 rounded-lg border space-y-1.5"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-default)',
                }}
              >
                <div className="font-semibold flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
                  <Lock className="w-4 h-4 shrink-0" style={{ color: 'var(--brand-cyan)' }} />
                  <span>Bedside Offline Persistence</span>
                </div>
                <p>
                  Ward tablet queries persist locally in IndexedDB so medication MAR charts remain accessible during transient Wi-Fi drops and sync automatically on reconnect.
                </p>
              </div>
            </div>
          </aside>
        </div>
      </div>
    );
  }

  /* Public Patient Self-Registration & Firebase Phone / Email OTP Sign In */
  return (
    <div className="max-w-4xl mx-auto py-4 sm:py-6">
      {configWarningBanner}
      <div className="clinic-surface rounded-xl p-6 sm:p-8 space-y-6">
        <div id="patient-recaptcha-container" />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2.5">
            <div
              className="inline-flex items-center rounded-lg border overflow-hidden px-2.5 py-1.5"
              style={{
                backgroundColor: '#FFFFFF',
                borderColor: 'var(--border-default)',
              }}
            >
              <img
                src="/assets/aistudio/IMG-20261204-WA0001_6203ed03.jpg"
                alt="Clinic Care — Local Clinic"
                className="h-10 w-auto object-contain"
              />
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--brand-blue)' }}>
              <span>Clinic Care · Public Patient Access</span>
              <span aria-hidden="true">·</span>
              <span>Firebase OTP Protected</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
              Patient Self-Registration & OTP Sign In
            </h1>
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              Pre-register with SMS OTP verification to receive a Temporary Pre-Registration ID, or sign in via Phone OTP or Email Sign-In Link.
            </p>
          </div>

          <div
            className="inline-flex p-1 rounded-lg border shrink-0"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-default)',
            }}
          >
            <button
              type="button"
              onClick={() => {
                setPublicTab('register');
                setPublicError(null);
              }}
              className="px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors clinic-focus"
              style={{
                backgroundColor: publicTab === 'register' ? '#1668DC' : 'transparent',
                color: publicTab === 'register' ? '#FFFFFF' : 'var(--text-secondary)',
              }}
            >
              Self-Registration
            </button>
            <button
              type="button"
              onClick={() => {
                setPublicTab('mfa_login');
                setPublicError(null);
              }}
              className="px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors clinic-focus"
              style={{
                backgroundColor: publicTab === 'mfa_login' ? '#1668DC' : 'transparent',
                color: publicTab === 'mfa_login' ? '#FFFFFF' : 'var(--text-secondary)',
              }}
            >
              OTP Sign In
            </button>
          </div>
        </div>

        {publicError && (
          <div
            role="alert"
            className="p-3 rounded-lg border text-xs font-medium"
            style={{
              backgroundColor: 'var(--brand-coral-tint)',
              borderColor: 'var(--brand-coral)',
              color: '#CF1322',
            }}
          >
            {publicError}
          </div>
        )}

        {otpStatusHint && (
          <div
            role="status"
            className="p-3 rounded-lg border text-xs font-medium flex items-center justify-between gap-2"
            style={{
              backgroundColor: 'var(--brand-green-tint)',
              borderColor: 'var(--brand-green)',
              color: '#15803D',
            }}
          >
            <span>{otpStatusHint}</span>
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          </div>
        )}

        {publicTab === 'register' ? (
          <form onSubmit={handlePublicRegisterSubmit} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="sm:col-span-2 lg:col-span-1 space-y-1.5">
                <label
                  htmlFor="reg-fullname"
                  className="block text-xs font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Full Name
                </label>
                <input
                  id="reg-fullname"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Legal full name"
                  className="w-full h-10 px-3 rounded-lg border text-sm clinic-focus"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="reg-dob"
                  className="block text-xs font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Date of Birth
                </label>
                <input
                  id="reg-dob"
                  type="date"
                  required
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border text-sm font-mono clinic-focus"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="reg-sex"
                  className="block text-xs font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Biological Sex
                </label>
                <select
                  id="reg-sex"
                  value={biologicalSex}
                  onChange={(e) => setBiologicalSex(e.target.value as BiologicalSex)}
                  className="w-full h-10 px-3 rounded-lg border text-sm clinic-focus"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                  <option value="Intersex">Intersex</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="reg-blood"
                  className="block text-xs font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Blood Group
                </label>
                <select
                  id="reg-blood"
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value as BloodGroup)}
                  className="w-full h-10 px-3 rounded-lg border text-sm clinic-focus"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {(['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'Unknown'] as BloodGroup[]).map(
                    (bg) => (
                      <option key={bg} value={bg}>
                        {bg}
                      </option>
                    )
                  )}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="reg-phone"
                  className="block text-xs font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Mobile Phone (E.164 format)
                </label>
                <input
                  id="reg-phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+2348035550140"
                  className="w-full h-10 px-3 rounded-lg border text-sm font-mono clinic-focus"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-1 space-y-1.5">
                <label
                  htmlFor="reg-address"
                  className="block text-xs font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Residential Address
                </label>
                <input
                  id="reg-address"
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Street, city, district"
                  className="w-full h-10 px-3 rounded-lg border text-sm clinic-focus"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="reg-emergency-name"
                  className="block text-xs font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Emergency Contact Name
                </label>
                <input
                  id="reg-emergency-name"
                  type="text"
                  required
                  value={emergencyContactName}
                  onChange={(e) => setEmergencyContactName(e.target.value)}
                  placeholder="Name & relationship"
                  className="w-full h-10 px-3 rounded-lg border text-sm clinic-focus"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="reg-emergency-phone"
                  className="block text-xs font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Emergency Contact Phone
                </label>
                <input
                  id="reg-emergency-phone"
                  type="tel"
                  required
                  value={emergencyContactPhone}
                  onChange={(e) => setEmergencyContactPhone(e.target.value)}
                  placeholder="+2348000000000"
                  className="w-full h-10 px-3 rounded-lg border text-sm font-mono clinic-focus"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-default)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="reg-mfa"
                  className="block text-xs font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  SMS OTP Verification Code
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="reg-mfa"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder="6-digit OTP"
                    className="w-full h-10 px-3 rounded-lg border text-sm font-mono clinic-focus"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-default)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={handleSendPhoneOtp}
                    disabled={sendingOtp || !isFirebaseConfigured}
                    className="h-10 px-3 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 clinic-focus disabled:opacity-60"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-default)',
                      color: 'var(--brand-blue)',
                    }}
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>{sendingOtp ? 'Sending...' : 'Send OTP'}</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
              <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
                <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: 'var(--brand-green)' }} />
                <span>Creates your live Firestore profile and issues a Temporary Pre-Registration ID for desk MRN verification.</span>
              </div>

              <button
                type="submit"
                disabled={publicLoading || !isFirebaseConfigured}
                className="h-11 px-5 rounded-lg text-sm font-semibold text-white inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 clinic-focus disabled:opacity-60"
                style={{ backgroundColor: '#1668DC' }}
              >
                <UserPlus className="w-4 h-4" />
                <span>
                  {publicLoading ? 'Creating Pre-Registration...' : 'Submit Self-Registration'}
                </span>
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleReturningPatientSubmit} className="space-y-4 max-w-md">
            <div className="inline-flex p-1 rounded-lg border gap-1" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-default)' }}>
              <button
                type="button"
                onClick={() => {
                  setOtpMethod('phone');
                  setPublicError(null);
                  setOtpStatusHint(null);
                }}
                className="px-3 py-1 rounded-md text-xs font-semibold"
                style={{
                  backgroundColor: otpMethod === 'phone' ? '#1668DC' : 'transparent',
                  color: otpMethod === 'phone' ? '#FFFFFF' : 'var(--text-secondary)',
                }}
              >
                Phone SMS OTP
              </button>
              <button
                type="button"
                onClick={() => {
                  setOtpMethod('email');
                  setPublicError(null);
                  setOtpStatusHint(null);
                }}
                className="px-3 py-1 rounded-md text-xs font-semibold"
                style={{
                  backgroundColor: otpMethod === 'email' ? '#1668DC' : 'transparent',
                  color: otpMethod === 'email' ? '#FFFFFF' : 'var(--text-secondary)',
                }}
              >
                Email OTP Link
              </button>
            </div>

            {otpMethod === 'phone' ? (
              <>
                <div className="space-y-1.5">
                  <label
                    htmlFor="returning-phone"
                    className="block text-xs font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Registered Mobile Phone Number (E.164)
                  </label>
                  <input
                    id="returning-phone"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+2348035550194"
                    className="w-full h-10 px-3 rounded-lg border text-sm font-mono clinic-focus"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-default)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="login-mfa"
                    className="block text-xs font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    6-Digit SMS OTP Code
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="login-mfa"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      placeholder="Enter SMS OTP"
                      className="w-full h-10 px-3 rounded-lg border text-sm font-mono clinic-focus"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-default)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleSendPhoneOtp}
                      disabled={sendingOtp || !isFirebaseConfigured}
                      className="h-10 px-3 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 clinic-focus disabled:opacity-60"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-default)',
                        color: 'var(--brand-blue)',
                      }}
                    >
                      {sendingOtp ? 'Sending...' : 'Send OTP'}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={publicLoading || !isFirebaseConfigured}
                  className="w-full h-11 rounded-lg text-sm font-semibold text-white inline-flex items-center justify-center gap-2 clinic-focus disabled:opacity-60"
                  style={{ backgroundColor: '#1668DC' }}
                >
                  <UserRoundCheck className="w-4 h-4" />
                  <span>{publicLoading ? 'Verifying...' : 'Verify OTP & Enter Portal'}</span>
                </button>
              </>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label
                    htmlFor="returning-email"
                    className="block text-xs font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    Patient Email Address
                  </label>
                  <input
                    id="returning-email"
                    type="email"
                    required
                    value={patientEmail}
                    onChange={(e) => setPatientEmail(e.target.value)}
                    placeholder="patient@example.com"
                    className="w-full h-10 px-3 rounded-lg border text-sm clinic-focus"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-default)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>

                <button
                  type="submit"
                  disabled={sendingOtp || !isFirebaseConfigured}
                  className="w-full h-11 rounded-lg text-sm font-semibold text-white inline-flex items-center justify-center gap-2 clinic-focus disabled:opacity-60"
                  style={{ backgroundColor: '#1668DC' }}
                >
                  <Mail className="w-4 h-4" />
                  <span>{sendingOtp ? 'Sending Link...' : 'Send Email OTP Sign-In Link'}</span>
                </button>
              </>
            )}
          </form>
        )}

        <div
          className="pt-4 border-t flex items-center justify-between gap-3"
          style={{ borderColor: 'var(--border-default)' }}
        >
          <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            Clinic staff member?
          </span>
          <button
            type="button"
            onClick={() => setPortalGatePreference('internal')}
            className="text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap clinic-focus"
            style={{ color: 'var(--brand-blue)' }}
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>Open Staff Portal Sign In</span>
          </button>
        </div>
      </div>
    </div>
  );
};

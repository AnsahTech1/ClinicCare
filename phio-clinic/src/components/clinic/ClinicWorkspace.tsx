import React, { useState } from 'react';
import {
  Activity,
  BedDouble,
  ClipboardCheck,
  GitPullRequest,
  LogIn,
  LogOut,
  Menu,
  Monitor,
  Moon,
  RefreshCw,
  ShieldCheck,
  Stethoscope,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import type { ClinicSection } from '../../types/opd.ts';
import { BrandLogo } from '../BrandLogo.tsx';
import { ConnectivityPill } from '../StatusIndicators.tsx';
import { AnimatePresence, motion } from 'motion/react';
import { CLINICAL_EASE, ClinicalStageTransition } from '../HealthcareMotion.tsx';
import { AuditAndSyncPanel } from './AuditAndSyncPanel.tsx';
import { ConsultationView } from './ConsultationView.tsx';
import { ReceptionView } from './ReceptionView.tsx';
import { AdmissionsView, ReferralsView } from './ReferralsAndAdmissionsView.tsx';
import { TriageQueueView } from './TriageQueueView.tsx';

export const ClinicWorkspace: React.FC = () => {
  const {
    theme,
    toggleTheme,
    lang,
    setLang,
    t,
    setPortalView,
    clinicSection,
    setClinicSection,
    isOffline,
    simulateOffline,
    setSimulateOffline,
    offlineQueue,
    syncAllPending,
    firebaseUser,
    authReady,
    authError,
    signInStaffWithGoogle,
    signOutStaff,
    roster,
    activeStaff,
    setActiveStaffId,
    accessLogNotice,
    refreshClinicDashboard,
    loadingDashboard,
  } = useApp();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const navItems: Array<{ id: ClinicSection; label: string; icon: React.ReactNode }> = [
    { id: 'reception', label: t('navReception'), icon: <Users className="w-4 h-4" /> },
    { id: 'triage', label: t('navTriage'), icon: <Activity className="w-4 h-4" /> },
    { id: 'waiting-room', label: t('navWaitingRoom'), icon: <Monitor className="w-4 h-4" /> },
    { id: 'consultation', label: t('navConsultation'), icon: <Stethoscope className="w-4 h-4" /> },
    { id: 'referrals', label: t('navReferrals'), icon: <GitPullRequest className="w-4 h-4" /> },
    { id: 'admissions', label: t('navAdmissions'), icon: <BedDouble className="w-4 h-4" /> },
    { id: 'audit', label: t('navAudit'), icon: <ClipboardCheck className="w-4 h-4" /> },
  ];

  const pendingSyncCount = offlineQueue.filter((i) => i.syncState !== 'synced').length;

  // Firebase Auth Gate for Internal Clinic Staff Workspace
  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F0F5FF] dark:bg-[#080F1E]">
        <div className="text-sm text-[#526484] dark:text-[#9AB0D4]">
          Initializing Firebase Authentication...
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <div className="min-h-screen flex flex-col bg-[#F0F5FF] dark:bg-[#080F1E] text-[#0B1B36] dark:text-white">
        <header className="bg-white dark:bg-[#101C36] border-b border-[#D6E4FF] dark:border-[#223866] px-6 py-3 flex items-center justify-between gap-4">
          <BrandLogo variant="light" />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="min-h-[44px] min-w-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] inline-flex items-center justify-center cursor-pointer"
              aria-label="Toggle theme"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setPortalView('patient')}
              className="min-h-[44px] px-4 rounded-lg border border-[#D6E4FF] dark:border-[#223866] text-xs font-semibold cursor-pointer"
            >
              {t('switchToPatient')}
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-2.5 text-[#1668DC] dark:text-[#60A5FA]">
              <ShieldCheck className="w-6 h-6 shrink-0" aria-hidden="true" />
              <h1 className="text-xl font-bold">{t('clinicWorkspace')}</h1>
            </div>
            <p className="text-sm text-[#526484] dark:text-[#9AB0D4] leading-relaxed">
              {lang === 'fr'
                ? 'Connectez-vous avec Firebase Authentication (Google) pour accéder aux écrans internes de réception, triage, consultation, références et journal d’audit.'
                : 'Sign in with Firebase Authentication (Google) to access internal OPD Reception, Triage, Consultation, Specialist Referrals, and Admission Handoff.'}
            </p>
            {authError && (
              <div className="rounded-lg bg-[#FFF1F0] dark:bg-[#3A1618] border border-[#FFCCC7] p-3 text-xs text-[#CF1322] dark:text-[#FF7875]">
                {authError}
              </div>
            )}
            <button
              type="button"
              onClick={signInStaffWithGoogle}
              className="w-full min-h-[48px] px-5 rounded-lg bg-[#1668DC] hover:bg-[#1D74F5] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogIn className="w-4 h-4" aria-hidden="true" />
              <span>
                {lang === 'fr'
                  ? 'Connexion Personnel via Google (Firebase)'
                  : 'Sign in with Google (Firebase Auth)'}
              </span>
            </button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-[#F0F5FF] dark:bg-[#080F1E] text-[#0B1B36] dark:text-white">
      {/* Vivid Blue Sidebar (Desktop) */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-[#1668DC] text-white shrink-0 justify-between">
        <div className="p-4 space-y-6">
          <BrandLogo variant="on-blue" />

          <nav className="space-y-1" aria-label="Clinic OPD navigation">
            {navItems.map((item) => {
              const active = clinicSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setClinicSection(item.id)}
                  className={`w-full min-h-[44px] px-3.5 rounded-lg flex items-center gap-3 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-white text-[#1668DC] font-semibold'
                      : 'text-[#E6F0FF] hover:bg-[#1D74F5]'
                  }`}
                >
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                  {item.id === 'audit' && pendingSyncCount > 0 && (
                    <span className="ml-auto px-1.5 py-0.5 rounded bg-[#F59E0B] text-white text-[11px] font-bold tabular-nums">
                      {pendingSyncCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Track 1 Staff & Firebase Session Context */}
        <div className="p-4 border-t border-white/20 space-y-3 text-xs">
          <div className="text-[#D6E4FF]">
            <div className="font-semibold text-white truncate">{firebaseUser.displayName || firebaseUser.email}</div>
            <div className="truncate opacity-85">{firebaseUser.email}</div>
          </div>

          <div>
            <label className="block text-[11px] text-[#D6E4FF] mb-1" htmlFor="staff-role-select">
              Track 1 Demo Shift Adapter:
            </label>
            <select
              id="staff-role-select"
              value={activeStaff?.staffId || ''}
              onChange={(e) => setActiveStaffId(e.target.value)}
              className="w-full min-h-[40px] px-2.5 rounded-lg bg-[#0E4FA8] text-white border border-white/25 text-xs"
            >
              {roster.map((s) => (
                <option key={s.staffId} value={s.staffId}>
                  {s.displayName} ({s.role})
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={signOutStaff}
            className="w-full min-h-[40px] px-3 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      <AnimatePresence>
        {mobileNavOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.2, ease: CLINICAL_EASE }}
              className="w-72 bg-[#1668DC] text-white p-4 flex flex-col justify-between relative z-10"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <BrandLogo variant="on-blue" />
                  <button
                    type="button"
                    onClick={() => setMobileNavOpen(false)}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <nav className="space-y-1">
                  {navItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setClinicSection(item.id);
                        setMobileNavOpen(false);
                      }}
                      className={`w-full min-h-[44px] px-3.5 rounded-lg flex items-center gap-3 text-sm font-medium ${
                        clinicSection === item.id ? 'bg-white text-[#1668DC] font-semibold' : 'text-white'
                      }`}
                    >
                      {item.icon}
                      <span>{item.label}</span>
                    </button>
                  ))}
                </nav>
              </div>
              <button
                type="button"
                onClick={signOutStaff}
                className="min-h-[44px] px-3 rounded-lg bg-white/15 text-white text-xs font-semibold"
              >
                Sign Out ({firebaseUser.email})
              </button>
            </motion.div>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="flex-1 bg-black/40"
              onClick={() => setMobileNavOpen(false)}
            />
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white dark:bg-[#101C36] border-b border-[#D6E4FF] dark:border-[#223866] px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden min-h-[44px] min-w-[44px] rounded-lg border border-[#D6E4FF] dark:border-[#223866] flex items-center justify-center"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="text-xs text-[#526484] dark:text-[#9AB0D4]">
              <span className="font-semibold text-[#0B1B36] dark:text-white">{t('clinicWorkspace')}</span>
              <span className="mx-1.5">·</span>
              <span>{t('demoTrack1Notice')}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {accessLogNotice && (
              <span className="text-xs text-[#16A34A] dark:text-[#4ADE80] font-medium tabular-nums hidden xl:inline">
                {accessLogNotice}
              </span>
            )}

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
              className="min-h-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] bg-[#F5F8FF] dark:bg-[#17274A] text-xs font-medium cursor-pointer"
            >
              {simulateOffline ? t('goOnline') : t('simulateOffline')}
            </button>

            {!isOffline && pendingSyncCount > 0 && (
              <button
                type="button"
                onClick={() => syncAllPending()}
                className="min-h-[44px] px-3 rounded-lg bg-[#F59E0B] text-white text-xs font-semibold cursor-pointer"
              >
                {t('syncNow')} ({pendingSyncCount})
              </button>
            )}

            <button
              type="button"
              disabled={isOffline || loadingDashboard}
              onClick={() => refreshClinicDashboard()}
              aria-label="Refresh OPD workspace"
              className="min-h-[44px] min-w-[44px] rounded-lg border border-[#D6E4FF] dark:border-[#223866] inline-flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loadingDashboard ? 'animate-spin' : ''}`} />
            </button>

            <div className="inline-flex rounded-lg border border-[#D6E4FF] dark:border-[#223866] overflow-hidden">
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`min-h-[44px] px-3 text-xs font-semibold cursor-pointer ${
                  lang === 'en' ? 'bg-[#1668DC] text-white' : 'bg-white dark:bg-[#101C36]'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang('fr')}
                className={`min-h-[44px] px-3 text-xs font-semibold cursor-pointer ${
                  lang === 'fr' ? 'bg-[#1668DC] text-white' : 'bg-white dark:bg-[#101C36]'
                }`}
              >
                FR
              </button>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="min-h-[44px] min-w-[44px] px-3 rounded-lg border border-[#D6E4FF] dark:border-[#223866] inline-flex items-center justify-center cursor-pointer"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setPortalView('patient')}
              className="min-h-[44px] px-3.5 rounded-lg border border-[#1668DC] text-[#1668DC] dark:text-[#60A5FA] text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              {t('switchToPatient')}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          <ClinicalStageTransition stageKey={clinicSection}>
            {clinicSection === 'reception' && <ReceptionView />}
            {clinicSection === 'triage' && <TriageQueueView />}
            {clinicSection === 'waiting-room' && <TriageQueueView waitingRoomOnly />}
            {clinicSection === 'consultation' && <ConsultationView />}
            {clinicSection === 'referrals' && <ReferralsView />}
            {clinicSection === 'admissions' && <AdmissionsView />}
            {clinicSection === 'audit' && <AuditAndSyncPanel />}
          </ClinicalStageTransition>
        </main>
      </div>
    </div>
  );
};

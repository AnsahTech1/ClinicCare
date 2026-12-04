import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  type User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  OperationType,
  auth,
  db as firestoreDb,
  googleProvider,
  handleFirestoreError,
} from '../firebase.ts';
import { translations, type TranslationKey } from '../i18n/translations.ts';
import type {
  AdmissionHandoff,
  Appointment,
  AuditLogEntry,
  ClinicSection,
  Consultation,
  Department,
  ICD10Code,
  Language,
  MasterPatient,
  OfflineSyncItem,
  PatientHealthLog,
  PortalView,
  SpecialistReferral,
  StaffProfile,
  ThemeMode,
} from '../types/opd.ts';

interface AppContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  lang: Language;
  setLang: (l: Language) => void;
  t: (key: TranslationKey) => string;
  portalView: PortalView;
  setPortalView: (view: PortalView) => void;
  clinicSection: ClinicSection;
  setClinicSection: (sec: ClinicSection) => void;
  isOffline: boolean;
  simulateOffline: boolean;
  setSimulateOffline: (val: boolean) => void;
  offlineQueue: OfflineSyncItem[];
  enqueueOfflineItem: (
    item: Omit<OfflineSyncItem, 'localId' | 'createdAt' | 'updatedAt' | 'syncState'>
  ) => OfflineSyncItem;
  syncSingleItem: (localId: string) => Promise<boolean>;
  syncAllPending: () => Promise<void>;
  discardOfflineItem: (localId: string) => void;
  // Firebase Authentication
  firebaseUser: User | null;
  authReady: boolean;
  authError: string | null;
  signInStaffWithGoogle: () => Promise<void>;
  signOutStaff: () => Promise<void>;
  // Staff shift/role context
  roster: StaffProfile[];
  activeStaff: StaffProfile | null;
  setActiveStaffId: (staffId: string) => void;
  departments: Department[];
  specialties: string[];
  icd10Catalog: ICD10Code[];
  appointments: Appointment[];
  consultations: Consultation[];
  referrals: SpecialistReferral[];
  admissions: AdmissionHandoff[];
  healthLogs: PatientHealthLog[];
  masterPatients: MasterPatient[];
  auditLogs: AuditLogEntry[];
  loadingDashboard: boolean;
  dashboardError: string | null;
  refreshClinicDashboard: () => Promise<void>;
  apiFetch: <T>(url: string, options?: RequestInit) => Promise<T>;
  accessLogNotice: string | null;
  logRecordOpen: (entityType: string, entityId: string) => Promise<void>;
  provisionalTokenMap: Record<string, string>;
}

const AppContext = createContext<AppContextValue | null>(null);

const OFFLINE_STORAGE_KEY = 'cliniccare_offline_queue_v1';
const TOKEN_MAP_STORAGE_KEY = 'cliniccare_provisional_token_map_v1';

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem('cliniccare_theme');
      if (saved === 'light' || saved === 'dark') return saved;
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [lang, setLangState] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem('cliniccare_lang');
      return saved === 'fr' ? 'fr' : 'en';
    } catch {
      return 'en';
    }
  });

  const [portalView, setPortalViewState] = useState<PortalView>(() => {
    const hash = window.location.hash;
    return hash.startsWith('#/clinic') ? 'clinic' : 'patient';
  });

  const [clinicSection, setClinicSectionState] = useState<ClinicSection>(() => {
    const hash = window.location.hash;
    if (hash.startsWith('#/clinic/')) {
      const sec = hash.replace('#/clinic/', '') as ClinicSection;
      const valid: ClinicSection[] = [
        'reception',
        'triage',
        'waiting-room',
        'consultation',
        'referrals',
        'admissions',
        'audit',
      ];
      if (valid.includes(sec)) return sec;
    }
    return 'reception';
  });

  const [browserOnline, setBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [simulateOffline, setSimulateOffline] = useState<boolean>(false);
  const isOffline = !browserOnline || simulateOffline;

  const [offlineQueue, setOfflineQueue] = useState<OfflineSyncItem[]>(() => {
    try {
      const raw = localStorage.getItem(OFFLINE_STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [provisionalTokenMap, setProvisionalTokenMap] = useState<Record<string, string>>(() => {
    try {
      const raw = localStorage.getItem(TOKEN_MAP_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [roster, setRoster] = useState<StaffProfile[]>([]);
  const [activeStaffId, setActiveStaffIdState] = useState<string>(() => {
    try {
      return localStorage.getItem('cliniccare_demo_staff_id') || 'STAFF-REC-01';
    } catch {
      return 'STAFF-REC-01';
    }
  });
  const [departments, setDepartments] = useState<Department[]>([]);
  const [specialties, setSpecialties] = useState<string[]>([]);
  const [icd10Catalog, setIcd10Catalog] = useState<ICD10Code[]>([]);

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [consultations, setConsultations] = useState<Consultation[]>([]);
  const [referrals, setReferrals] = useState<SpecialistReferral[]>([]);
  const [admissions, setAdmissions] = useState<AdmissionHandoff[]>([]);
  const [healthLogs, setHealthLogs] = useState<PatientHealthLog[]>([]);
  const [masterPatients, setMasterPatients] = useState<MasterPatient[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loadingDashboard, setLoadingDashboard] = useState<boolean>(false);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [accessLogNotice, setAccessLogNotice] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('cliniccare_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem('cliniccare_lang', lang);
      document.documentElement.lang = lang;
    } catch {
      // ignore
    }
  }, [lang]);

  useEffect(() => {
    try {
      localStorage.setItem(OFFLINE_STORAGE_KEY, JSON.stringify(offlineQueue));
    } catch {
      // ignore
    }
  }, [offlineQueue]);

  useEffect(() => {
    try {
      localStorage.setItem(TOKEN_MAP_STORAGE_KEY, JSON.stringify(provisionalTokenMap));
    } catch {
      // ignore
    }
  }, [provisionalTokenMap]);

  useEffect(() => {
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Listen to Firebase Auth state & synchronize Firestore user profile securely
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user && user.emailVerified) {
        const publicPath = `users/${user.uid}`;
        const privatePath = `users/${user.uid}/private/info`;
        try {
          const publicRef = doc(firestoreDb, 'users', user.uid);
          const snap = await getDoc(publicRef);
          const safeDisplayName = (user.displayName || 'Clinic Staff').slice(0, 100);
          if (!snap.exists()) {
            await setDoc(publicRef, {
              uid: user.uid,
              displayName: safeDisplayName,
              activeShiftId: 'SHIFT-AM-01',
              activeDepartmentId: 'DEPT-GM',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            await updateDoc(publicRef, {
              displayName: safeDisplayName,
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          try {
            handleFirestoreError(err, OperationType.WRITE, publicPath);
          } catch {
            // Surface cleanly without crashing the whole UI if offline
          }
        }

        if (user.email) {
          try {
            const privateRef = doc(firestoreDb, 'users', user.uid, 'private', 'info');
            const privSnap = await getDoc(privateRef);
            const safeEmail = user.email.slice(0, 200);
            if (!privSnap.exists()) {
              await setDoc(privateRef, {
                uid: user.uid,
                email: safeEmail,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } else {
              await updateDoc(privateRef, {
                email: safeEmail,
                updatedAt: serverTimestamp(),
              });
            }
          } catch (err) {
            try {
              handleFirestoreError(err, OperationType.WRITE, privatePath);
            } catch {
              // ignore when offline
            }
          }
        }
      }
    });
    return () => unsub();
  }, []);

  const signInStaffWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Firebase Google sign-in failed.';
      setAuthError(msg);
    }
  }, []);

  const signOutStaff = useCallback(async () => {
    await signOut(auth);
    setAppointments([]);
    setConsultations([]);
    setReferrals([]);
    setAdmissions([]);
    setAuditLogs([]);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const setLang = useCallback((l: Language) => {
    setLangState(l);
  }, []);

  const t = useCallback(
    (key: TranslationKey): string => {
      return translations[lang][key] ?? translations.en[key];
    },
    [lang]
  );

  const setPortalView = useCallback(
    (view: PortalView) => {
      setPortalViewState(view);
      window.location.hash = view === 'clinic' ? `#/clinic/${clinicSection}` : '#/patient';
    },
    [clinicSection]
  );

  const setClinicSection = useCallback((sec: ClinicSection) => {
    setClinicSectionState(sec);
    setPortalViewState('clinic');
    window.location.hash = `#/clinic/${sec}`;
  }, []);

  const setActiveStaffId = useCallback(
    (id: string) => {
      setActiveStaffIdState(id);
      try {
        localStorage.setItem('cliniccare_demo_staff_id', id);
      } catch {
        // ignore
      }
      const selected = roster.find((s) => s.staffId === id);
      if (selected && firebaseUser?.emailVerified) {
        const publicRef = doc(firestoreDb, 'users', firebaseUser.uid);
        updateDoc(publicRef, {
          activeShiftId: selected.shiftId,
          activeDepartmentId: selected.departmentId,
          updatedAt: serverTimestamp(),
        }).catch(() => {
          // non-blocking shift preference sync
        });
      }
    },
    [roster, firebaseUser]
  );

  const activeStaff = roster.find((s) => s.staffId === activeStaffId) ?? roster[0] ?? null;

  const apiFetch = useCallback(
    async <T,>(url: string, options: RequestInit = {}): Promise<T> => {
      if (isOffline) {
        throw new Error('OFFLINE_MODE');
      }
      const headers = new Headers(options.headers || {});
      if (!headers.has('Content-Type') && options.body) {
        headers.set('Content-Type', 'application/json');
      }
      if (firebaseUser) {
        const token = await firebaseUser.getIdToken();
        headers.set('Authorization', `Bearer ${token}`);
      }
      if (activeStaff) {
        headers.set('X-Staff-Id', activeStaff.staffId);
        headers.set('X-Staff-Role', activeStaff.role);
        headers.set('X-Department-Id', activeStaff.departmentId);
        headers.set('X-Shift-Id', activeStaff.shiftId);
      }

      const res = await fetch(url, { ...options, headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(data.error || `Request failed (${res.status})`) as Error & {
          status?: number;
          serverRecord?: unknown;
        };
        err.status = res.status;
        err.serverRecord = data.serverRecord;
        throw err;
      }
      return data as T;
    },
    [isOffline, activeStaff, firebaseUser]
  );

  useEffect(() => {
    let mounted = true;
    fetch('/api/clinic/context')
      .then((r) => r.json())
      .then((data) => {
        if (!mounted) return;
        setRoster(data.roster || []);
        setDepartments(data.departments || []);
        setSpecialties(data.specialties || []);
        setIcd10Catalog(data.icd10Catalog || []);
      })
      .catch(() => {
        // Offline at boot; gracefully handled
      });
    return () => {
      mounted = false;
    };
  }, []);

  const refreshClinicDashboard = useCallback(async () => {
    if (isOffline || !firebaseUser) return;
    setLoadingDashboard(true);
    setDashboardError(null);
    try {
      const data = await apiFetch<{
        appointments: Appointment[];
        consultations: Consultation[];
        referrals: SpecialistReferral[];
        admissions: AdmissionHandoff[];
        healthLogs: PatientHealthLog[];
        masterPatients: MasterPatient[];
        auditLogs: AuditLogEntry[];
      }>('/api/clinic/dashboard');
      setAppointments(data.appointments);
      setConsultations(data.consultations);
      setReferrals(data.referrals);
      setAdmissions(data.admissions);
      setHealthLogs(data.healthLogs);
      setMasterPatients(data.masterPatients);
      setAuditLogs(data.auditLogs);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load OPD workspace.';
      if (msg !== 'OFFLINE_MODE') setDashboardError(msg);
    } finally {
      setLoadingDashboard(false);
    }
  }, [apiFetch, isOffline, firebaseUser]);

  useEffect(() => {
    if (!isOffline && authReady && firebaseUser) {
      refreshClinicDashboard();
    }
  }, [isOffline, authReady, firebaseUser, refreshClinicDashboard]);

  const logRecordOpen = useCallback(
    async (entityType: string, entityId: string) => {
      if (isOffline || !activeStaff || !firebaseUser) return;
      try {
        await apiFetch('/api/clinic/audit/open-record', {
          method: 'POST',
          body: JSON.stringify({ entityType, entityId }),
        });
        const hhmm = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        setAccessLogNotice(`${t('accessLogged')} · ${hhmm} · ${activeStaff.role}`);
      } catch {
        // Ignore silent audit notification error when offline
      }
    },
    [apiFetch, activeStaff, isOffline, firebaseUser, t]
  );

  const enqueueOfflineItem = useCallback(
    (item: Omit<OfflineSyncItem, 'localId' | 'createdAt' | 'updatedAt' | 'syncState'>): OfflineSyncItem => {
      const now = new Date().toISOString();
      const created: OfflineSyncItem = {
        ...item,
        localId: `LOCAL-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        syncState: 'pending',
        createdAt: now,
        updatedAt: now,
      };
      setOfflineQueue((prev) => [created, ...prev]);
      return created;
    },
    []
  );

  const syncSingleItem = useCallback(
    async (localId: string): Promise<boolean> => {
      const item = offlineQueue.find((q) => q.localId === localId);
      if (!item || isOffline) return false;

      try {
        let serverToken: string | undefined;
        if (item.type === 'PRE_REGISTRATION_DRAFT') {
          await apiFetch('/api/public/appointments', {
            method: 'POST',
            headers: { 'X-Idempotency-Key': item.localId },
            body: JSON.stringify(item.payload),
          });
        } else if (item.type === 'WALK_IN_DRAFT') {
          const res = await apiFetch<{ appointment: Appointment }>('/api/clinic/appointments/walk-in', {
            method: 'POST',
            headers: { 'X-Idempotency-Key': item.localId },
            body: JSON.stringify({
              ...item.payload,
              provisionalToken: item.provisionalToken,
            }),
          });
          serverToken = res.appointment.queueNumber ?? undefined;
        } else if (item.type === 'TRIAGE_DRAFT') {
          const res = await apiFetch<{ appointment: Appointment }>('/api/clinic/triage', {
            method: 'POST',
            body: JSON.stringify(item.payload),
          });
          serverToken = res.appointment.queueNumber ?? undefined;
        } else if (item.type === 'CONSULTATION_DRAFT') {
          await apiFetch('/api/clinic/consultation/save', {
            method: 'POST',
            body: JSON.stringify(item.payload),
          });
        } else if (item.type === 'HOME_LOG_DRAFT') {
          await apiFetch('/api/public/health-logs', {
            method: 'POST',
            body: JSON.stringify(item.payload),
          });
        } else if (item.type === 'SMS_NEARLY_NEXT_DRAFT') {
          await apiFetch('/api/public/sms/nearly-next', {
            method: 'POST',
            headers: { 'X-Idempotency-Key': item.localId },
            body: JSON.stringify({
              ...item.payload,
              idempotencyKey: item.localId,
            }),
          });
        }

        if (item.provisionalToken && serverToken) {
          setProvisionalTokenMap((prev) => ({
            ...prev,
            [item.provisionalToken!]: serverToken!,
          }));
        }

        setOfflineQueue((prev) =>
          prev.map((q) =>
            q.localId === localId
              ? {
                  ...q,
                  syncState: 'synced',
                  serverToken: serverToken ?? q.serverToken,
                  errorMessage: undefined,
                  conflictData: undefined,
                  updatedAt: new Date().toISOString(),
                }
              : q
          )
        );
        await refreshClinicDashboard();
        return true;
      } catch (err) {
        const typed = err as Error & { status?: number; serverRecord?: unknown };
        if (typed.status === 409) {
          setOfflineQueue((prev) =>
            prev.map((q) =>
              q.localId === localId
                ? {
                    ...q,
                    syncState: 'conflict',
                    errorMessage: typed.message,
                    conflictData: {
                      serverRecord: typed.serverRecord,
                      message: typed.message,
                    },
                    updatedAt: new Date().toISOString(),
                  }
                : q
            )
          );
        } else {
          setOfflineQueue((prev) =>
            prev.map((q) =>
              q.localId === localId
                ? {
                    ...q,
                    syncState: 'failed',
                    errorMessage: typed.message,
                    updatedAt: new Date().toISOString(),
                  }
                : q
            )
          );
        }
        return false;
      }
    },
    [offlineQueue, isOffline, apiFetch, refreshClinicDashboard]
  );

  const syncAllPending = useCallback(async () => {
    const targets = offlineQueue.filter((q) => q.syncState === 'pending' || q.syncState === 'failed');
    for (const item of targets) {
      await syncSingleItem(item.localId);
    }
  }, [offlineQueue, syncSingleItem]);

  useEffect(() => {
    if (isOffline) return;
    const pendingSms = offlineQueue.filter(
      (q) => q.type === 'SMS_NEARLY_NEXT_DRAFT' && q.syncState === 'pending'
    );
    if (pendingSms.length === 0) return;
    void (async () => {
      for (const item of pendingSms) {
        await syncSingleItem(item.localId);
      }
    })();
  }, [isOffline, offlineQueue, syncSingleItem]);

  const discardOfflineItem = useCallback((localId: string) => {
    setOfflineQueue((prev) => prev.filter((q) => q.localId !== localId));
  }, []);

  return (
    <AppContext.Provider
      value={{
        theme,
        toggleTheme,
        lang,
        setLang,
        t,
        portalView,
        setPortalView,
        clinicSection,
        setClinicSection,
        isOffline,
        simulateOffline,
        setSimulateOffline,
        offlineQueue,
        enqueueOfflineItem,
        syncSingleItem,
        syncAllPending,
        discardOfflineItem,
        firebaseUser,
        authReady,
        authError,
        signInStaffWithGoogle,
        signOutStaff,
        roster,
        activeStaff,
        setActiveStaffId,
        departments,
        specialties,
        icd10Catalog,
        appointments,
        consultations,
        referrals,
        admissions,
        healthLogs,
        masterPatients,
        auditLogs,
        loadingDashboard,
        dashboardError,
        refreshClinicDashboard,
        apiFetch,
        accessLogNotice,
        logRecordOpen,
        provisionalTokenMap,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

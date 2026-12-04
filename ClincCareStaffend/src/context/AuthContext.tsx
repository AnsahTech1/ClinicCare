import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  isSignInWithEmailLink,
  onIdTokenChanged,
  RecaptchaVerifier,
  sendSignInLinkToEmail,
  signInWithEmailAndPassword,
  signInWithEmailLink,
  signInWithPhoneNumber,
  signOut,
  type ConfirmationResult,
  type User,
} from 'firebase/auth';
import {
  apiRequest,
  API_BASE_URL,
  auth,
  isFirebaseConfigured,
  missingFirebaseEnvKeys,
  requireAuth,
  subscribeLiveSyncTelemetry,
  type LiveSyncTelemetry,
} from '../lib/firebase';
import {
  getRoleDefinition,
  isValidRoleId,
  normalizeAssignedWardLabel,
  normalizeClaimRoleToRoleId,
} from '../types/roleCatalog';
import type {
  AuthenticatedSession,
  FirebaseAuthClaims,
  RoleDefinition,
  RoleId,
  SyncState,
  ThemeMode,
} from '../types/rbac';

const STORAGE_THEME_KEY = 'clinic_care_theme_v1';
const STORAGE_EMAIL_LINK_KEY = 'clinic_care_pending_email_link_v1';

function readInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(STORAGE_THEME_KEY);
    if (saved === 'dark' || saved === 'light') {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'light';
}

function parseHashRoute(): { roleId?: RoleId; routeId?: string } {
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  if (!raw) return {};
  const [maybeRole, maybeRoute] = raw.split('/');
  if (isValidRoleId(maybeRole)) {
    return { roleId: maybeRole, routeId: maybeRoute };
  }
  return {};
}

function buildUnauthenticatedSession(portalPreference: 'internal' | 'public'): AuthenticatedSession {
  const roleId: RoleId = portalPreference === 'public' ? 'patient_portal' : 'receptionist';
  const def = getRoleDefinition(roleId);
  return {
    tokenId: 'unauthenticated',
    uid: '',
    sub: '',
    displayName: 'Not Signed In',
    email: null,
    phoneNumber: null,
    roleId: def.id,
    roleLabel: def.label,
    portal: def.portal,
    department: def.department,
    shiftLabel: def.shiftLabel,
    wardScope: def.wardScope,
    assignedWardId: null,
    isFloatNurse: false,
    shiftStart: null,
    shiftEnd: null,
    mrn: null,
    permissions: [],
    issuedAt: '',
    expiresAt: '',
    authenticated: false,
    rawClaims: {},
  };
}

function buildSessionFromFirebase(
  user: User,
  claims: FirebaseAuthClaims,
  tokenId: string,
  issuedAt: string,
  expiresAt: string
): AuthenticatedSession {
  const isFloatNurse = Boolean(claims.is_float_nurse);
  const assignedWardId = normalizeAssignedWardLabel(claims.assigned_ward_id);
  const roleId = normalizeClaimRoleToRoleId(claims.role, isFloatNurse, assignedWardId);
  const roleDef = getRoleDefinition(roleId);

  const shiftStart = typeof claims.shift_start === 'string' ? claims.shift_start : null;
  const shiftEnd = typeof claims.shift_end === 'string' ? claims.shift_end : null;
  const mrn = typeof claims.mrn === 'string' ? claims.mrn : null;
  const staffCode =
    (typeof claims.employee_code === 'string' && claims.employee_code) ||
    (typeof claims.staff_id === 'string' && claims.staff_id) ||
    null;

  const shiftLabel =
    shiftStart && shiftEnd
      ? `${shiftStart} – ${shiftEnd}`
      : roleDef.shiftLabel;

  const displayName =
    (typeof claims.full_name === 'string' && claims.full_name) ||
    user.displayName ||
    user.email ||
    user.phoneNumber ||
    'Authenticated User';

  const sub =
    roleDef.portal === 'public'
      ? mrn || user.phoneNumber || user.email || user.uid
      : staffCode || user.email || user.uid;

  return {
    tokenId: tokenId.slice(0, 18),
    uid: user.uid,
    sub,
    displayName,
    email: user.email,
    phoneNumber: user.phoneNumber,
    roleId: roleDef.id,
    roleLabel: roleDef.label,
    portal: roleDef.portal,
    department: roleDef.department,
    shiftLabel,
    wardScope: isFloatNurse
      ? 'Multi-Ward Float Pool'
      : assignedWardId ?? roleDef.wardScope,
    assignedWardId,
    isFloatNurse,
    shiftStart,
    shiftEnd,
    mrn,
    permissions: roleDef.permissions,
    issuedAt,
    expiresAt,
    authenticated: true,
    rawClaims: claims,
  };
}

export interface AuthContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  syncState: SyncState;
  syncTelemetry: LiveSyncTelemetry;
  pendingSyncCount: number;
  authLoading: boolean;
  isFirebaseConfigured: boolean;
  missingFirebaseEnvKeys: string[];
  portalGatePreference: 'internal' | 'public';
  setPortalGatePreference: (portal: 'internal' | 'public') => void;
  activeRole: RoleDefinition;
  activeRouteId: string;
  unauthorizedRouteAttempt: string | null;
  activeSession: AuthenticatedSession;
  firebaseUser: User | null;
  navigateToRoute: (routeId: string) => void;
  clearUnauthorizedAttempt: () => void;
  signInStaffWithEmail: (email: string, password: string) => Promise<AuthenticatedSession>;
  sendPatientPhoneOtp: (
    phoneNumber: string,
    recaptchaContainerId: string
  ) => Promise<ConfirmationResult>;
  confirmPatientPhoneOtp: (
    confirmation: ConfirmationResult,
    otpCode: string
  ) => Promise<AuthenticatedSession>;
  sendPatientEmailOtpLink: (email: string) => Promise<void>;
  refreshTokenClaims: () => Promise<void>;
  signOutActivePortal: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);
  const [syncTelemetry, setSyncTelemetry] = useState<LiveSyncTelemetry>({
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
    hasPendingWrites: false,
    fromCache: false,
    pendingSourceCount: 0,
  });

  const [authLoading, setAuthLoading] = useState<boolean>(isFirebaseConfigured);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authenticatedSession, setAuthenticatedSession] = useState<AuthenticatedSession | null>(null);
  const [portalGatePreference, setPortalGatePreference] = useState<'internal' | 'public'>(() => {
    const hash = parseHashRoute();
    return hash.roleId === 'patient_portal' ? 'public' : 'internal';
  });
  const [routeByRole, setRouteByRole] = useState<Partial<Record<RoleId, string>>>(() => {
    const hash = parseHashRoute();
    return hash.roleId && hash.routeId ? { [hash.roleId]: hash.routeId } : {};
  });
  const [unauthorizedRouteAttempt, setUnauthorizedRouteAttempt] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    return subscribeLiveSyncTelemetry(setSyncTelemetry);
  }, []);

  // Complete Firebase Email Link sign-in if redirected back from email OTP link
  useEffect(() => {
    if (!auth) return;
    if (isSignInWithEmailLink(auth, window.location.href)) {
      let savedEmail = '';
      try {
        savedEmail = localStorage.getItem(STORAGE_EMAIL_LINK_KEY) ?? '';
      } catch {
        // Ignore storage error
      }
      if (savedEmail) {
        signInWithEmailLink(auth, savedEmail, window.location.href)
          .then(() => {
            try {
              localStorage.removeItem(STORAGE_EMAIL_LINK_KEY);
            } catch {
              // Ignore
            }
            window.history.replaceState(null, '', `${window.location.pathname}#/patient_portal/patient-home`);
          })
          .catch(() => {
            // Invalid or expired link surfaced through auth gate
          });
      }
    }
  }, []);

  const hydrateUserClaims = useCallback(async (user: User, forceRefresh = false): Promise<AuthenticatedSession> => {
    const tokenResult = await user.getIdTokenResult(forceRefresh);
    const claims = tokenResult.claims as FirebaseAuthClaims;
    const session = buildSessionFromFirebase(
      user,
      claims,
      tokenResult.token,
      tokenResult.issuedAtTime,
      tokenResult.expirationTime
    );
    setAuthenticatedSession(session);
    return session;
  }, []);

  useEffect(() => {
    if (!auth) {
      setAuthLoading(false);
      return;
    }

    const unsubscribe = onIdTokenChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setAuthenticatedSession(null);
        setAuthLoading(false);
        return;
      }

      try {
        await hydrateUserClaims(user, false);
      } catch {
        setAuthenticatedSession(null);
      } finally {
        setAuthLoading(false);
      }
    });

    return () => unsubscribe();
  }, [hydrateUserClaims]);

  const activeSession = useMemo<AuthenticatedSession>(
    () => authenticatedSession ?? buildUnauthenticatedSession(portalGatePreference),
    [authenticatedSession, portalGatePreference]
  );

  const activeRole = useMemo(
    () => getRoleDefinition(activeSession.roleId),
    [activeSession.roleId]
  );

  const activeRouteId = useMemo(() => {
    const requested = routeByRole[activeRole.id];
    const allowed = activeRole.navItems.some((item) => item.id === requested);
    return allowed && requested ? requested : activeRole.defaultRouteId;
  }, [activeRole, routeByRole]);

  // Keep URL hash strictly locked to the authenticated user's claimed role
  useEffect(() => {
    if (!activeSession.authenticated) return;
    const targetHash = `#/${activeRole.id}/${activeRouteId}`;
    if (window.location.hash !== targetHash) {
      window.history.replaceState(null, '', targetHash);
    }
  }, [activeSession.authenticated, activeRole.id, activeRouteId]);

  // Enforce real RBAC guard on manual URL hash edits
  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseHashRoute();
      if (!parsed.roleId) return;

      if (!activeSession.authenticated) {
        setPortalGatePreference(parsed.roleId === 'patient_portal' ? 'public' : 'internal');
        return;
      }

      if (parsed.roleId !== activeRole.id) {
        setUnauthorizedRouteAttempt(`/${parsed.roleId}/${parsed.routeId ?? ''}`);
        const enforcedHash = `#/${activeRole.id}/${activeRouteId}`;
        window.history.replaceState(null, '', enforcedHash);
        return;
      }

      const isRouteAllowed =
        !parsed.routeId || activeRole.navItems.some((item) => item.id === parsed.routeId);
      if (!isRouteAllowed && parsed.routeId) {
        setUnauthorizedRouteAttempt(`/${parsed.roleId}/${parsed.routeId}`);
        return;
      }

      setUnauthorizedRouteAttempt(null);
      if (parsed.routeId) {
        setRouteByRole((prev) => ({ ...prev, [activeRole.id]: parsed.routeId }));
      }
    };

    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [activeSession.authenticated, activeRole, activeRouteId]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const navigateToRoute = useCallback(
    (routeId: string) => {
      const allowed = activeRole.navItems.some((item) => item.id === routeId);
      if (!allowed) {
        setUnauthorizedRouteAttempt(`/${activeRole.id}/${routeId}`);
        return;
      }
      setUnauthorizedRouteAttempt(null);
      setRouteByRole((prev) => ({
        ...prev,
        [activeRole.id]: routeId,
      }));
    },
    [activeRole]
  );

  const clearUnauthorizedAttempt = useCallback(() => {
    setUnauthorizedRouteAttempt(null);
  }, []);

  const signInStaffWithEmail = useCallback(
    async (email: string, password: string): Promise<AuthenticatedSession> => {
      const authClient = requireAuth();
      const credential = await signInWithEmailAndPassword(authClient, email.trim(), password);
      const session = await hydrateUserClaims(credential.user, true);
      setUnauthorizedRouteAttempt(null);
      return session;
    },
    [hydrateUserClaims]
  );

  const sendPatientPhoneOtp = useCallback(
    async (phoneNumber: string, recaptchaContainerId: string): Promise<ConfirmationResult> => {
      const authClient = requireAuth();
      const cleaned = phoneNumber.trim();
      if (!cleaned.startsWith('+') || cleaned.length < 8) {
        throw new Error('Enter phone number in international format (e.g., +2348035550194).');
      }
      const verifier = new RecaptchaVerifier(authClient, recaptchaContainerId, {
        size: 'invisible',
      });
      try {
        return await signInWithPhoneNumber(authClient, cleaned, verifier);
      } catch (err) {
        verifier.clear();
        throw err;
      }
    },
    []
  );

  const confirmPatientPhoneOtp = useCallback(
    async (confirmation: ConfirmationResult, otpCode: string): Promise<AuthenticatedSession> => {
      const credential = await confirmation.confirm(otpCode.trim());
      // If Track 1 REST auth service is configured, allow it to stamp patient custom claims
      if (API_BASE_URL) {
        try {
          await apiRequest('/api/auth/patient/claim-sync', { method: 'POST' });
        } catch {
          // Proceed with token refresh even if optional REST endpoint is unavailable
        }
      }
      const session = await hydrateUserClaims(credential.user, true);
      setUnauthorizedRouteAttempt(null);
      return session;
    },
    [hydrateUserClaims]
  );

  const sendPatientEmailOtpLink = useCallback(async (email: string): Promise<void> => {
    const authClient = requireAuth();
    const cleaned = email.trim();
    if (!cleaned || !cleaned.includes('@')) {
      throw new Error('Enter a valid email address for OTP sign-in link.');
    }
    const actionCodeSettings = {
      url: `${window.location.origin}${window.location.pathname}#/patient_portal/patient-home`,
      handleCodeInApp: true,
    };
    await sendSignInLinkToEmail(authClient, cleaned, actionCodeSettings);
    try {
      localStorage.setItem(STORAGE_EMAIL_LINK_KEY, cleaned);
    } catch {
      // Ignore storage error
    }
  }, []);

  const refreshTokenClaims = useCallback(async (): Promise<void> => {
    if (!auth?.currentUser) return;
    await hydrateUserClaims(auth.currentUser, true);
  }, [hydrateUserClaims]);

  const signOutActivePortal = useCallback(async (): Promise<void> => {
    setUnauthorizedRouteAttempt(null);
    if (auth) {
      await signOut(auth);
    }
    setAuthenticatedSession(null);
    setFirebaseUser(null);
  }, []);

  const syncState: SyncState =
    !syncTelemetry.isOnline || syncTelemetry.hasPendingWrites ? 'offline' : 'online';

  const value = useMemo<AuthContextValue>(
    () => ({
      theme,
      toggleTheme,
      syncState,
      syncTelemetry,
      pendingSyncCount: syncTelemetry.pendingSourceCount,
      authLoading,
      isFirebaseConfigured,
      missingFirebaseEnvKeys,
      portalGatePreference,
      setPortalGatePreference,
      activeRole,
      activeRouteId,
      unauthorizedRouteAttempt,
      activeSession,
      firebaseUser,
      navigateToRoute,
      clearUnauthorizedAttempt,
      signInStaffWithEmail,
      sendPatientPhoneOtp,
      confirmPatientPhoneOtp,
      sendPatientEmailOtpLink,
      refreshTokenClaims,
      signOutActivePortal,
    }),
    [
      theme,
      toggleTheme,
      syncState,
      syncTelemetry,
      authLoading,
      portalGatePreference,
      activeRole,
      activeRouteId,
      unauthorizedRouteAttempt,
      activeSession,
      firebaseUser,
      navigateToRoute,
      clearUnauthorizedAttempt,
      signInStaffWithEmail,
      sendPatientPhoneOtp,
      confirmPatientPhoneOtp,
      sendPatientEmailOtpLink,
      refreshTokenClaims,
      signOutActivePortal,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}

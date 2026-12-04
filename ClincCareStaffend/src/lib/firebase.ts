import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import {
  enableIndexedDbPersistence,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';

const ENV_MAP = {
  VITE_FIREBASE_API_KEY: import.meta.env.VITE_FIREBASE_API_KEY?.trim() ?? '',
  VITE_FIREBASE_AUTH_DOMAIN: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() ?? '',
  VITE_FIREBASE_PROJECT_ID: import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim() ?? '',
  VITE_FIREBASE_STORAGE_BUCKET: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() ?? '',
  VITE_FIREBASE_MESSAGING_SENDER_ID:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() ?? '',
  VITE_FIREBASE_APP_ID: import.meta.env.VITE_FIREBASE_APP_ID?.trim() ?? '',
} as const;

export const missingFirebaseEnvKeys: string[] = Object.entries(ENV_MAP)
  .filter(([, value]) => !value || value.startsWith('YOUR_'))
  .map(([key]) => key);

export const isFirebaseConfigured = missingFirebaseEnvKeys.length === 0;

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL?.trim() ?? '').replace(/\/+$/, '');
export const isApiBaseConfigured = Boolean(API_BASE_URL);

let firebaseApp: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let storageInstance: FirebaseStorage | null = null;

if (isFirebaseConfigured) {
  const firebaseConfig = {
    apiKey: ENV_MAP.VITE_FIREBASE_API_KEY,
    authDomain: ENV_MAP.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: ENV_MAP.VITE_FIREBASE_PROJECT_ID,
    storageBucket: ENV_MAP.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: ENV_MAP.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: ENV_MAP.VITE_FIREBASE_APP_ID,
  };

  firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  authInstance = getAuth(firebaseApp);

  try {
    dbInstance = initializeFirestore(firebaseApp, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch {
    dbInstance = getFirestore(firebaseApp);
    enableIndexedDbPersistence(dbInstance).catch(() => {
      // Multi-tab or already-initialized persistence handled safely
    });
  }

  storageInstance = getStorage(firebaseApp);
}

export const app = firebaseApp;
export const auth = authInstance;
export const db = dbInstance;
export const storage = storageInstance;

export function requireAuth(): Auth {
  if (!authInstance) {
    throw new Error(
      `Firebase Auth is not configured. Add ${missingFirebaseEnvKeys.join(', ')} to your .env file.`
    );
  }
  return authInstance;
}

export function requireDb(): Firestore {
  if (!dbInstance) {
    throw new Error(
      `Firebase Firestore is not configured. Add ${missingFirebaseEnvKeys.join(', ')} to your .env file.`
    );
  }
  return dbInstance;
}

export function requireStorage(): FirebaseStorage {
  if (!storageInstance) {
    throw new Error(
      `Firebase Storage is not configured. Add ${missingFirebaseEnvKeys.join(', ')} to your .env file.`
    );
  }
  return storageInstance;
}

// ============================================================================
// Live Firestore Metadata & Network Sync Observer
// ============================================================================

export interface LiveSyncTelemetry {
  isOnline: boolean;
  hasPendingWrites: boolean;
  fromCache: boolean;
  pendingSourceCount: number;
}

type SyncListener = (state: LiveSyncTelemetry) => void;

const syncListeners = new Set<SyncListener>();
const activePendingSources = new Map<string, { hasPendingWrites: boolean; fromCache: boolean }>();

let currentOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;

function emitSyncTelemetry(): void {
  let hasPendingWrites = false;
  let fromCache = false;
  let pendingSourceCount = 0;

  activePendingSources.forEach((entry) => {
    if (entry.hasPendingWrites) {
      hasPendingWrites = true;
      pendingSourceCount += 1;
    }
    if (entry.fromCache) {
      fromCache = true;
    }
  });

  const payload: LiveSyncTelemetry = {
    isOnline: currentOnline,
    hasPendingWrites,
    fromCache,
    pendingSourceCount,
  };
  syncListeners.forEach((listener) => listener(payload));
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    currentOnline = true;
    emitSyncTelemetry();
  });
  window.addEventListener('offline', () => {
    currentOnline = false;
    emitSyncTelemetry();
  });
}

export function reportSnapshotMetadata(
  sourceKey: string,
  metadata: { hasPendingWrites: boolean; fromCache: boolean }
): void {
  activePendingSources.set(sourceKey, {
    hasPendingWrites: metadata.hasPendingWrites,
    fromCache: metadata.fromCache,
  });
  emitSyncTelemetry();
}

export function clearSnapshotMetadata(sourceKey: string): void {
  if (activePendingSources.delete(sourceKey)) {
    emitSyncTelemetry();
  }
}

export function getLiveSyncTelemetry(): LiveSyncTelemetry {
  let hasPendingWrites = false;
  let fromCache = false;
  let pendingSourceCount = 0;
  activePendingSources.forEach((entry) => {
    if (entry.hasPendingWrites) {
      hasPendingWrites = true;
      pendingSourceCount += 1;
    }
    if (entry.fromCache) {
      fromCache = true;
    }
  });
  return {
    isOnline: currentOnline,
    hasPendingWrites,
    fromCache,
    pendingSourceCount,
  };
}

export function subscribeLiveSyncTelemetry(listener: SyncListener): () => void {
  syncListeners.add(listener);
  listener(getLiveSyncTelemetry());
  return () => {
    syncListeners.delete(listener);
  };
}

// ============================================================================
// Optional Backend REST Client with Firebase Bearer ID Token
// ============================================================================

export async function getFirebaseIdToken(forceRefresh = false): Promise<string | null> {
  if (!authInstance?.currentUser) return null;
  return authInstance.currentUser.getIdToken(forceRefresh);
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  if (!API_BASE_URL) {
    throw new Error('VITE_API_BASE_URL is not configured.');
  }
  const idToken = await getFirebaseIdToken();
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (idToken) {
    headers.set('Authorization', `Bearer ${idToken}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    try {
      const json = (await response.json()) as { error?: string; message?: string };
      detail = json.error || json.message || detail;
    } catch {
      // Ignore non-JSON error body
    }
    const err = new Error(detail) as Error & { status?: number };
    err.status = response.status;
    throw err;
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

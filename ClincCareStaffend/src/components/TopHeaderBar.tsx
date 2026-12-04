import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  KeyRound,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Sun,
  UserRound,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface TopHeaderBarProps {
  sidebarCollapsed: boolean;
  onToggleSidebarCollapse: () => void;
  onOpenMobileDrawer: () => void;
}

export const TopHeaderBar: React.FC<TopHeaderBarProps> = ({
  sidebarCollapsed,
  onToggleSidebarCollapse,
  onOpenMobileDrawer,
}) => {
  const {
    theme,
    toggleTheme,
    syncState,
    syncTelemetry,
    pendingSyncCount,
    activeRole,
    activeSession,
    refreshTokenClaims,
    signOutActivePortal,
  } = useAuth();

  const [claimsOpen, setClaimsOpen] = useState(false);
  const [refreshingClaims, setRefreshingClaims] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setClaimsOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setClaimsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const isInternalPortal = activeRole.portal === 'internal';

  const handleRefreshClaims = async () => {
    setRefreshingClaims(true);
    try {
      await refreshTokenClaims();
    } finally {
      setRefreshingClaims(false);
    }
  };

  return (
    <header
      className="no-print sticky top-0 z-30 h-16 px-4 lg:px-6 flex items-center justify-between gap-4 border-b transition-colors"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-default)',
      }}
    >
      {/* Left Zone: Sidebar Controls + Brand Context */}
      <div className="flex items-center gap-3 min-w-0">
        {activeSession.authenticated && isInternalPortal && (
          <>
            <button
              type="button"
              onClick={onOpenMobileDrawer}
              className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border transition-colors clinic-focus"
              style={{
                borderColor: 'var(--border-default)',
                backgroundColor: 'var(--bg-subtle)',
                color: 'var(--text-primary)',
              }}
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={onToggleSidebarCollapse}
              className="hidden lg:inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-colors clinic-focus"
              style={{
                borderColor: 'var(--border-default)',
                backgroundColor: 'var(--bg-subtle)',
                color: 'var(--text-primary)',
              }}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          </>
        )}

        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-9 h-9 rounded-lg border overflow-hidden flex items-center justify-center shrink-0"
            style={{
              backgroundColor: '#FFFFFF',
              borderColor: 'var(--border-default)',
            }}
          >
            <img
              src="/assets/aistudio/IMG-20261204-WA0000_21bf3c10.jpg"
              alt="Clinic Care Local Clinic emblem"
              className="w-full h-full object-contain p-0.5"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className="text-base font-bold tracking-tight whitespace-nowrap shrink-0"
                style={{ color: 'var(--text-primary)' }}
              >
                Clinic Care
              </span>
              <span
                className="hidden sm:inline text-xs font-medium whitespace-nowrap shrink-0"
                style={{ color: 'var(--text-secondary)' }}
              >
                · Local Clinic ·{' '}
                {!activeSession.authenticated
                  ? 'Portal Sign In'
                  : isInternalPortal
                    ? 'Staff Workspace'
                    : 'Patient Portal'}
              </span>
            </div>
            <p
              className="hidden md:block text-xs truncate max-w-xs lg:max-w-md"
              style={{ color: 'var(--text-secondary)' }}
            >
              {activeSession.authenticated
                ? `${activeRole.department}${
                    activeSession.wardScope ? ` · ${activeSession.wardScope}` : ''
                  }`
                : 'Firebase Authenticated Clinical Workspace'}
            </p>
          </div>
        </div>
      </div>

      {/* Right Zone: Live Firestore/Network Sync Badge + Authenticated Session Claims + Theme Toggle */}
      <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
        {/* Live Online / Offline + Firestore Snapshot Sync Status */}
        <div
          role="status"
          aria-live="polite"
          title={
            syncTelemetry.isOnline
              ? syncTelemetry.hasPendingWrites
                ? 'Syncing local offline mutations to Firestore...'
                : 'Connected to live Firestore'
              : 'Network offline — Firestore IndexedDB persistence active'
          }
          className={`status-badge ${
            syncState === 'online' ? 'status-badge--success' : 'status-badge--warning'
          }`}
        >
          <span className="status-badge-dot" aria-hidden="true" />
          {syncState === 'online' ? (
            <>
              <Wifi className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Online · Synced</span>
              <span className="sm:hidden">Synced</span>
            </>
          ) : (
            <>
              <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">
                {syncTelemetry.isOnline
                  ? `Syncing (${pendingSyncCount || 1} pending)`
                  : `Offline (Saved Locally)${pendingSyncCount > 0 ? ` · ${pendingSyncCount}` : ''}`}
              </span>
              <span className="sm:hidden">Offline</span>
            </>
          )}
        </div>

        {/* Authenticated User & Read-Only Firebase Token Claims Inspector */}
        {activeSession.authenticated && (
          <div className="relative" ref={popoverRef}>
            <button
              type="button"
              onClick={() => setClaimsOpen((prev) => !prev)}
              aria-expanded={claimsOpen}
              className="h-10 px-3 rounded-lg border flex items-center gap-2 text-left transition-colors clinic-focus"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: claimsOpen ? 'var(--brand-blue)' : 'var(--border-default)',
                color: 'var(--text-primary)',
              }}
            >
              <span
                className="w-6 h-6 rounded-md flex items-center justify-center text-white shrink-0"
                style={{
                  backgroundColor: isInternalPortal ? 'var(--brand-blue)' : 'var(--brand-cyan)',
                }}
              >
                {isInternalPortal ? (
                  <KeyRound className="w-3.5 h-3.5" />
                ) : (
                  <UserRound className="w-3.5 h-3.5" />
                )}
              </span>
              <span className="hidden md:flex flex-col leading-tight min-w-0">
                <span className="text-xs font-semibold whitespace-nowrap truncate max-w-[165px]">
                  {activeRole.label}
                </span>
                <span
                  className="text-[11px] font-mono whitespace-nowrap truncate max-w-[165px]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {activeSession.sub} · Verified
                </span>
              </span>
              <span className="md:hidden text-xs font-semibold whitespace-nowrap">
                {activeRole.shortLabel}
              </span>
              <ChevronDown
                className={`w-4 h-4 shrink-0 transition-transform ${claimsOpen ? 'rotate-180' : ''}`}
                style={{ color: 'var(--text-secondary)' }}
              />
            </button>

            {claimsOpen && (
              <div
                role="dialog"
                aria-label="Authenticated Firebase Session Claims"
                className="absolute right-0 mt-2 w-[320px] sm:w-[360px] rounded-xl border overflow-hidden z-50"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-default)',
                  boxShadow: 'var(--shadow-card)',
                }}
              >
                <div
                  className="p-3.5 border-b flex items-center justify-between gap-2"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-default)',
                  }}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {activeSession.displayName}
                    </div>
                    <p
                      className="text-[11px] font-mono truncate mt-0.5"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {activeSession.email ?? activeSession.phoneNumber ?? activeSession.uid}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleRefreshClaims}
                      disabled={refreshingClaims}
                      title="Refresh Firebase ID token custom claims"
                      className="p-1.5 rounded-md border clinic-focus"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-default)',
                        color: 'var(--brand-blue)',
                      }}
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${refreshingClaims ? 'animate-spin' : ''}`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setClaimsOpen(false);
                        signOutActivePortal();
                      }}
                      title="Sign out"
                      className="px-2.5 py-1 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 clinic-focus"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-default)',
                        color: 'var(--brand-coral)',
                      }}
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>

                <div
                  className="p-3.5 text-[11px] font-mono space-y-1.5"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <div className="flex justify-between gap-2">
                    <span style={{ color: 'var(--text-secondary)' }}>role claim:</span>
                    <span>{String(activeSession.rawClaims.role ?? activeRole.id)}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span style={{ color: 'var(--text-secondary)' }}>assigned_ward_id:</span>
                    <span>{activeSession.assignedWardId ?? 'None'}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span style={{ color: 'var(--text-secondary)' }}>is_float_nurse:</span>
                    <span>{activeSession.isFloatNurse ? 'true' : 'false'}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span style={{ color: 'var(--text-secondary)' }}>shift window:</span>
                    <span className="truncate">{activeSession.shiftLabel}</span>
                  </div>
                  {activeSession.mrn && (
                    <div className="flex justify-between gap-2">
                      <span style={{ color: 'var(--text-secondary)' }}>mrn:</span>
                      <span>{activeSession.mrn}</span>
                    </div>
                  )}
                  <div className="pt-1 border-t" style={{ borderColor: 'var(--border-default)' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>scopes: </span>
                    <span>{activeSession.permissions.join(', ')}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Light / Dark Mode Toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          className="h-10 px-3 rounded-lg border inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors clinic-focus"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-default)',
            color: 'var(--text-primary)',
          }}
        >
          {theme === 'light' ? (
            <>
              <Moon className="w-4 h-4" style={{ color: 'var(--brand-blue)' }} />
              <span className="hidden sm:inline">Dark</span>
            </>
          ) : (
            <>
              <Sun className="w-4 h-4" style={{ color: 'var(--brand-amber)' }} />
              <span className="hidden sm:inline">Light</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
};

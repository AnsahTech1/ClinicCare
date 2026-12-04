import React, { useState } from 'react';
import { LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { InternalSidebar } from './InternalSidebar';
import { RoleIcon } from './RoleIcon';
import { TopHeaderBar } from './TopHeaderBar';

interface AppShellProps {
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ children }) => {
  const {
    activeRole,
    activeRouteId,
    activeSession,
    navigateToRoute,
    signOutActivePortal,
  } = useAuth();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const isPublicPortal = activeRole.portal === 'public';

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}
    >
      <TopHeaderBar
        sidebarCollapsed={sidebarCollapsed}
        onToggleSidebarCollapse={() => setSidebarCollapsed((prev) => !prev)}
        onOpenMobileDrawer={() => setMobileDrawerOpen(true)}
      />

      {!activeSession.authenticated ? (
        <main className="flex-1 px-4 lg:px-8 py-6 lg:py-8">
          <div className="max-w-5xl mx-auto">{children}</div>
        </main>
      ) : isPublicPortal ? (
        /* Public Patient Self-Service Portal Layout */
        <div className="flex-1 flex flex-col">
          <nav
            aria-label="Patient self-service navigation"
            className="no-print border-b px-4 lg:px-8"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-default)',
            }}
          >
            <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3 py-2.5">
              <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
                {activeRole.navItems.map((item) => {
                  const isActive = item.id === activeRouteId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigateToRoute(item.id)}
                      className="px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors clinic-focus"
                      style={{
                        backgroundColor: isActive ? '#1668DC' : 'transparent',
                        color: isActive ? '#FFFFFF' : 'var(--text-secondary)',
                      }}
                    >
                      <RoleIcon name={item.iconName} className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={signOutActivePortal}
                className="px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors clinic-focus"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-default)',
                  color: 'var(--brand-coral)',
                }}
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>Sign Out</span>
              </button>
            </div>
          </nav>

          <main className="flex-1 px-4 lg:px-8 py-6 lg:py-8">
            <div className="max-w-6xl mx-auto">
              <div className="print-only-header">
                <div>
                  <h1 className="text-lg font-bold" style={{ color: '#0B1B36' }}>
                    Clinic Care · Patient Self-Service Summary
                  </h1>
                  <p className="text-xs" style={{ color: '#526484' }}>
                    {activeSession.displayName} · {activeSession.sub}
                  </p>
                </div>
                <span className="text-xs font-mono" style={{ color: '#526484' }}>
                  Printed {new Date().toLocaleDateString()}
                </span>
              </div>
              {children}
            </div>
          </main>
        </div>
      ) : (
        /* Internal Hospital Workspace Layout */
        <div className="flex-1 flex min-h-0">
          <InternalSidebar
            collapsed={sidebarCollapsed}
            mobileOpen={mobileDrawerOpen}
            onCloseMobile={() => setMobileDrawerOpen(false)}
          />

          <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-6">
            <div className="max-w-7xl mx-auto">
              <div className="print-only-header">
                <div>
                  <h1 className="text-lg font-bold" style={{ color: '#0B1B36' }}>
                    Clinic Care · {activeRole.department}
                  </h1>
                  <p className="text-xs" style={{ color: '#526484' }}>
                    Prepared by {activeSession.displayName} ({activeRole.label}) · {activeSession.sub}
                  </p>
                </div>
                <span className="text-xs font-mono" style={{ color: '#526484' }}>
                  Printed {new Date().toLocaleDateString()}
                </span>
              </div>
              {children}
            </div>
          </main>
        </div>
      )}
    </div>
  );
};

import React from 'react';
import { LogOut, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { RoleIcon } from './RoleIcon';

interface InternalSidebarProps {
  collapsed: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const InternalSidebar: React.FC<InternalSidebarProps> = ({
  collapsed,
  mobileOpen,
  onCloseMobile,
}) => {
  const {
    activeRole,
    activeRouteId,
    activeSession,
    navigateToRoute,
    signOutActivePortal,
  } = useAuth();

  const renderSidebarContent = (isCompact: boolean) => (
    <div className="flex flex-col h-full">
      {/* Staff Shift Identity Card */}
      <div className="p-3.5 border-b" style={{ borderColor: 'var(--border-default)' }}>
        {isCompact ? (
          <div
            className="w-10 h-10 mx-auto rounded-lg flex items-center justify-center text-xs font-bold text-white"
            style={{ backgroundColor: 'var(--brand-blue)' }}
            title={`${activeRole.label} · ${activeSession.displayName}`}
          >
            {activeSession.displayName
              .split(' ')
              .map((part) => part[0])
              .slice(0, 2)
              .join('')}
          </div>
        ) : (
          <div
            className="rounded-lg p-3 space-y-1"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              border: '1px solid var(--border-default)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-xs font-semibold truncate"
                style={{ color: 'var(--text-primary)' }}
              >
                {activeSession.displayName}
              </span>
              <span
                className="text-[11px] font-mono shrink-0"
                style={{ color: 'var(--brand-blue)' }}
              >
                {activeSession.sub}
              </span>
            </div>
            <div className="text-xs font-medium truncate" style={{ color: 'var(--text-secondary)' }}>
              {activeRole.label}
            </div>
            <div className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
              {activeSession.shiftLabel}
            </div>
          </div>
        )}
      </div>

      {/* Role-Scoped Navigation */}
      <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Role navigation">
        {!isCompact && (
          <div
            className="px-2.5 pb-1.5 text-[11px] font-semibold"
            style={{ color: 'var(--text-secondary)' }}
          >
            {activeRole.shortLabel} Workspace
          </div>
        )}

        {activeRole.navItems.map((item) => {
          const isActive = item.id === activeRouteId;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                navigateToRoute(item.id);
                onCloseMobile();
              }}
              title={isCompact ? item.label : undefined}
              className={`w-full rounded-lg flex items-center transition-colors clinic-focus ${
                isCompact ? 'justify-center px-2 py-2.5' : 'justify-between px-3 py-2.5'
              }`}
              style={{
                backgroundColor: isActive ? '#1668DC' : 'transparent',
                color: isActive ? '#FFFFFF' : 'var(--text-primary)',
              }}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <RoleIcon name={item.iconName} className="w-4 h-4 shrink-0" />
                {!isCompact && (
                  <span className="text-sm font-medium whitespace-nowrap truncate">
                    {item.label}
                  </span>
                )}
              </span>

              {!isCompact && typeof item.badgeCount === 'number' && (
                <span
                  className="text-[11px] font-mono font-semibold px-1.5 py-0.5 rounded-md tabular-nums shrink-0"
                  style={{
                    backgroundColor: isActive ? 'rgba(255, 255, 255, 0.2)' : 'var(--bg-subtle)',
                    color: isActive ? '#FFFFFF' : 'var(--text-secondary)',
                  }}
                >
                  {item.badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Active Scopes & Sign Out Footer */}
      <div className="p-3 border-t space-y-2" style={{ borderColor: 'var(--border-default)' }}>
        {!isCompact && (
          <div
            className="flex items-center gap-2 px-2 text-[11px]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--brand-green)' }} />
            <span className="truncate">{activeSession.permissions.length} RBAC scopes active</span>
          </div>
        )}

        {activeSession.authenticated && (
          <button
            type="button"
            onClick={() => {
              signOutActivePortal();
              onCloseMobile();
            }}
            title={isCompact ? 'Sign Out' : undefined}
            className={`w-full rounded-lg border py-2 px-2.5 text-xs font-semibold transition-colors clinic-focus ${
              isCompact ? 'flex items-center justify-center' : 'flex items-center justify-center gap-2'
            }`}
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-default)',
              color: 'var(--brand-coral)',
            }}
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            {!isCompact && <span className="whitespace-nowrap">Sign Out Shift</span>}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`no-print hidden lg:flex flex-col shrink-0 border-r transition-all duration-200 ${
          collapsed ? 'w-[76px]' : 'w-[264px]'
        }`}
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-default)',
        }}
      >
        {renderSidebarContent(collapsed)}
      </aside>

      {/* Mobile Slide-Over Sidebar Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0"
            style={{ backgroundColor: 'rgba(8, 15, 30, 0.55)' }}
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside
            className="relative z-10 w-[276px] max-w-[85vw] h-full flex flex-col border-r"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-default)',
            }}
          >
            <div
              className="h-16 px-4 flex items-center justify-between border-b"
              style={{ borderColor: 'var(--border-default)' }}
            >
              <span className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                Clinic Care Navigation
              </span>
              <button
                type="button"
                onClick={onCloseMobile}
                className="w-9 h-9 rounded-lg border flex items-center justify-center clinic-focus"
                style={{
                  borderColor: 'var(--border-default)',
                  color: 'var(--text-primary)',
                }}
                aria-label="Close navigation menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-hidden">{renderSidebarContent(false)}</div>
          </aside>
        </div>
      )}
    </>
  );
};

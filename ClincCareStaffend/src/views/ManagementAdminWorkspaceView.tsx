import React from 'react';
import { Printer } from 'lucide-react';
import { ManagementRosterCalendar } from '../components/ManagementRosterCalendar';
import { SecurityAuditLogViewer } from '../components/SecurityAuditLogViewer';
import { SpecialistPriorityChainManager } from '../components/SpecialistPriorityChainManager';
import { useSession } from '../context/SessionContext';

export const ManagementAdminWorkspaceView: React.FC = () => {
  const { activeSession, activeRouteId, navigateToRoute } = useSession();

  const showRoster = activeRouteId === 'executive-overview' || activeRouteId === 'shift-roster';
  const showAudit = activeRouteId === 'executive-overview' || activeRouteId === 'rbac-audit';

  return (
    <div className="print-area space-y-6">
      {/* Executive Governance Header */}
      <section className="clinic-surface rounded-xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div
            className="flex flex-wrap items-center gap-2 text-xs font-medium"
            style={{ color: 'var(--text-secondary)' }}
          >
            <span>Management Admin Console</span>
            <span aria-hidden="true">·</span>
            <span>{activeSession.displayName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{activeSession.sub}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
            Workforce Roster, On-Call Routing & Security Audit
          </h1>
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            Manage demographic ward coverage, Float Pool multi-ward flags, specialist escalation chains, and break-glass audit compliance.
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2.5 shrink-0">
          <div
            className="inline-flex p-1 rounded-lg border"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-default)',
            }}
          >
            {(
              [
                { id: 'executive-overview', label: 'All Governance' },
                { id: 'shift-roster', label: 'Roster & On-Call' },
                { id: 'rbac-audit', label: 'Audit Log' },
              ] as const
            ).map((tab) => {
              const active = activeRouteId === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => navigateToRoute(tab.id)}
                  className="px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors clinic-focus"
                  style={{
                    backgroundColor: active ? '#1668DC' : 'transparent',
                    color: active ? '#FFFFFF' : 'var(--text-secondary)',
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-2 whitespace-nowrap clinic-focus"
            style={{ backgroundColor: '#1668DC' }}
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Report</span>
          </button>
        </div>
      </section>

      {showRoster && (
        <>
          <ManagementRosterCalendar />
          <SpecialistPriorityChainManager />
        </>
      )}

      {showAudit && <SecurityAuditLogViewer />}
    </div>
  );
};

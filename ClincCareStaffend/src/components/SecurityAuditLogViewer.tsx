import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Lock, Search, ShieldAlert, ShieldCheck } from 'lucide-react';
import { SemanticBadge } from './SemanticBadge';
import {
  subscribeImmutableAuditLogs,
  type SecurityAuditLogEntry,
} from '../services/dataService';

export const SecurityAuditLogViewer: React.FC = () => {
  const [logs, setLogs] = useState<SecurityAuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [overrideFilter, setOverrideFilter] = useState<'all' | 'overrides_only'>('all');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');

  useEffect(() => {
    setLoading(true);
    setStreamError(null);
    const unsub = subscribeImmutableAuditLogs(
      (entries) => {
        setLogs(entries);
        setLoading(false);
      },
      (err) => {
        setStreamError(err.message);
        setLoading(false);
      }
    );
    return unsub;
  }, []);

  const distinctRoles = useMemo(
    () => Array.from(new Set(logs.map((entry) => entry.role))),
    [logs]
  );

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((entry) => {
      if (overrideFilter === 'overrides_only' && !entry.is_emergency_override) {
        return false;
      }
      if (roleFilter !== 'ALL' && entry.role !== roleFilter) {
        return false;
      }
      if (!q) return true;
      return (
        entry.staffName.toLowerCase().includes(q) ||
        entry.staffId.toLowerCase().includes(q) ||
        entry.targetPatientMrn.toLowerCase().includes(q) ||
        entry.actionPerformed.toLowerCase().includes(q) ||
        entry.assignedWard.toLowerCase().includes(q) ||
        entry.terminalDeviceId.toLowerCase().includes(q) ||
        (entry.overrideJustification?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [logs, overrideFilter, roleFilter, searchQuery]);

  const overrideCount = logs.filter((l) => l.is_emergency_override).length;

  return (
    <section className="clinic-surface rounded-xl overflow-hidden">
      <div
        className="p-5 sm:p-6 border-b space-y-4"
        style={{ borderColor: 'var(--border-default)' }}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: '#1668DC' }}>
              <Lock className="w-3.5 h-3.5" />
              <span>Immutable · Strictly Read-Only Compliance Ledger</span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
              Immutable Security & Access Audit Log Viewer
            </h2>
            <p className="text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
              Append-only clinical access trail highlighting Break-Glass Emergency Overrides (`is_emergency_override = true`) with mandatory justification.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <SemanticBadge label="Read-Only Ledger" tone="success" />
            <SemanticBadge label={`${overrideCount} Break-Glass Overrides`} tone="danger" />
          </div>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--text-secondary)' }}
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search staff, MRN, ward, action, or device..."
                aria-label="Search audit log"
                className="h-9 pl-9 pr-3 rounded-lg border text-xs w-64 sm:w-72 clinic-focus"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-default)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              aria-label="Filter audit log by role"
              className="h-9 px-3 rounded-lg border text-xs clinic-focus"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-default)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="ALL">All Staff Roles</option>
              {distinctRoles.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
          </div>

          <div
            className="inline-flex p-0.5 rounded-lg border self-start md:self-auto"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-default)',
            }}
          >
            <button
              type="button"
              onClick={() => setOverrideFilter('all')}
              className="px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap clinic-focus"
              style={{
                backgroundColor: overrideFilter === 'all' ? '#1668DC' : 'transparent',
                color: overrideFilter === 'all' ? '#FFFFFF' : 'var(--text-secondary)',
              }}
            >
              All Events ({logs.length})
            </button>
            <button
              type="button"
              onClick={() => setOverrideFilter('overrides_only')}
              className="px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap clinic-focus"
              style={{
                backgroundColor: overrideFilter === 'overrides_only' ? '#FF4D4F' : 'transparent',
                color: overrideFilter === 'overrides_only' ? '#FFFFFF' : '#CF1322',
              }}
            >
              Break-Glass Overrides ({overrideCount})
            </button>
          </div>
        </div>
      </div>

      {streamError && (
        <div
          role="alert"
          className="m-5 p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2"
          style={{ backgroundColor: '#FFF1F0', borderColor: '#FF4D4F', color: '#CF1322' }}
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{streamError}</span>
        </div>
      )}

      {/* Strictly Read-Only Audit Table */}
      {loading ? (
        <div className="p-6 text-xs" style={{ color: 'var(--text-secondary)' }}>
          Loading security audit log...
        </div>
      ) : filteredLogs.length === 0 ? (
        <div className="p-8 text-center space-y-2">
          <p className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
            No matching audit events
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setRoleFilter('ALL');
              setOverrideFilter('all');
            }}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white clinic-focus"
            style={{ backgroundColor: '#1668DC' }}
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] border-collapse text-left">
            <thead>
              <tr
                className="border-b text-[11px] font-semibold"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-default)',
                  color: 'var(--text-secondary)',
                }}
              >
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Staff Name & ID</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Assigned Ward</th>
                <th className="py-3 px-4">Target Patient MRN</th>
                <th className="py-3 px-4">Action Performed</th>
                <th className="py-3 px-4">Terminal / Device ID</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--border-default)' }}>
              {filteredLogs.map((entry) => {
                const isOverride = entry.is_emergency_override;
                return (
                  <tr
                    key={entry.id}
                    style={{
                      backgroundColor: isOverride ? '#FFF1F0' : 'var(--bg-surface)',
                      color: isOverride ? '#CF1322' : 'var(--text-primary)',
                      borderColor: 'var(--border-default)',
                    }}
                  >
                    <td className="py-3.5 px-4 align-top text-xs font-mono tabular-nums whitespace-nowrap">
                      <div className="font-semibold">{entry.timestamp}</div>
                      <div
                        className="text-[10px] mt-0.5"
                        style={{ color: isOverride ? '#CF1322' : 'var(--text-secondary)' }}
                      >
                        {entry.id}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 align-top text-xs whitespace-nowrap">
                      <div className="font-bold">{entry.staffName}</div>
                      <div
                        className="font-mono text-[11px]"
                        style={{ color: isOverride ? '#CF1322' : 'var(--text-secondary)' }}
                      >
                        {entry.staffId}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 align-top text-xs whitespace-nowrap">
                      {entry.role}
                    </td>

                    <td className="py-3.5 px-4 align-top text-xs whitespace-nowrap">
                      {entry.assignedWard}
                    </td>

                    <td className="py-3.5 px-4 align-top text-xs font-mono font-semibold whitespace-nowrap">
                      {entry.targetPatientMrn}
                    </td>

                    <td className="py-3.5 px-4 align-top text-xs max-w-md">
                      <div className="flex flex-wrap items-center gap-2">
                        {isOverride && (
                          <span
                            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                            style={{
                              backgroundColor: '#FFF1F0',
                              color: '#CF1322',
                              border: '1px solid #FF4D4F',
                            }}
                          >
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: '#FF4D4F' }}
                            />
                            <ShieldAlert className="w-3 h-3 shrink-0" />
                            <span>Break-Glass Override</span>
                          </span>
                        )}
                        <span className="font-semibold">{entry.actionPerformed}</span>
                      </div>

                      {isOverride && entry.overrideJustification && (
                        <div
                          className="mt-1.5 p-2 rounded-lg border text-[11px] leading-relaxed"
                          style={{
                            backgroundColor: '#FFFFFF',
                            borderColor: '#FF4D4F',
                            color: '#CF1322',
                          }}
                        >
                          <strong>Justification:</strong> {entry.overrideJustification}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-4 align-top text-xs font-mono whitespace-nowrap">
                      {entry.terminalDeviceId}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div
        className="px-5 py-3 border-t flex items-center justify-between gap-3 text-[11px]"
        style={{
          backgroundColor: 'var(--bg-subtle)',
          borderColor: 'var(--border-default)',
          color: 'var(--text-secondary)',
        }}
      >
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5" style={{ color: '#16A34A' }} />
          <span>Cryptographic append-only audit stream · Edits and deletions disabled</span>
        </span>
        <span className="font-mono">{filteredLogs.length} displayed</span>
      </div>
    </section>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarDays, Plus, Repeat, X } from 'lucide-react';
import { SemanticBadge } from './SemanticBadge';
import {
  DEMOGRAPHIC_WARDS,
  fetchStaffDirectory,
  MAX_CONSECUTIVE_NIGHT_SHIFTS,
  ROSTER_DAYS,
  ROSTER_SHIFTS,
  subscribeShiftRoster,
  toggleRosterFloatPool,
  upsertShiftRosterAssignment,
  type DemographicWard,
  type NightShiftGuardrailViolation,
  type RosterAssignment,
  type RosterDayKey,
  type RosterShiftType,
  type RosterStaffMember,
} from '../services/dataService';

export const ManagementRosterCalendar: React.FC = () => {
  const [staffPool, setStaffPool] = useState<RosterStaffMember[]>([]);
  const [assignments, setAssignments] = useState<RosterAssignment[]>([]);
  const [violations, setViolations] = useState<NightShiftGuardrailViolation[]>([]);
  const [wardFilter, setWardFilter] = useState<'ALL' | DemographicWard>('ALL');
  const [loading, setLoading] = useState(true);
  const [rosterError, setRosterError] = useState<string | null>(null);

  // Inline Assign / Reassign Editor state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [formDay, setFormDay] = useState<RosterDayKey>('Mon');
  const [formShift, setFormShift] = useState<RosterShiftType>('Morning');
  const [formStaffId, setFormStaffId] = useState<string>('');
  const [formWard, setFormWard] = useState<DemographicWard>('Male Ward');
  const [formFloatPool, setFormFloatPool] = useState<boolean>(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLoading(true);
    fetchStaffDirectory()
      .then((staffList) => {
        setStaffPool(staffList);
        setFormStaffId((prev) => prev || staffList[0]?.id || '');
      })
      .catch((err) => {
        setRosterError(err instanceof Error ? err.message : 'Unable to load staff directory.');
      });

    const unsub = subscribeShiftRoster(
      (res) => {
        setAssignments(res.assignments);
        setViolations(res.violations);
        setLoading(false);
      },
      (err) => {
        setRosterError(err.message);
        setLoading(false);
      }
    );
    return unsub;
  }, []);

  const violationLookup = useMemo(() => {
    const map = new Map<string, NightShiftGuardrailViolation>();
    violations.forEach((v) => {
      v.days.forEach((day) => {
        map.set(`${v.staffId}:${day}`, v);
      });
    });
    return map;
  }, [violations]);

  const handleToggleFloat = async (assignmentId: string) => {
    setRosterError(null);
    try {
      const res = await toggleRosterFloatPool(assignmentId);
      setAssignments(res.assignments);
      setViolations(res.violations);
    } catch (err) {
      setRosterError(err instanceof Error ? err.message : 'Unable to toggle Float Pool status.');
    }
  };

  const openEditorForCell = (day: RosterDayKey, shift: RosterShiftType, existing?: RosterAssignment) => {
    setEditingId(existing?.id);
    setFormDay(day);
    setFormShift(shift);
    setFormStaffId(existing?.staffId ?? staffPool[0]?.id ?? '');
    setFormWard(
      existing?.demographicWard ?? (wardFilter !== 'ALL' ? wardFilter : 'Male Ward')
    );
    setFormFloatPool(existing?.isFloatPool ?? false);
    setEditorOpen(true);
  };

  const handleSaveAssignment = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const res = await upsertShiftRosterAssignment({
        day: formDay,
        shift: formShift,
        staffId: formStaffId,
        demographicWard: formWard,
        isFloatPool: formFloatPool,
        replaceAssignmentId: editingId,
      });
      setAssignments(res.assignments);
      setViolations(res.violations);
      setEditorOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const floatPoolCount = assignments.filter((a) => a.isFloatPool).length;

  return (
    <section className="clinic-surface rounded-xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: '#1668DC' }}>
            <CalendarDays className="w-4 h-4" />
            <span>Workforce & Demographic Ward Scheduling</span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
            Shift & Demographic Ward Roster Calendar
          </h2>
          <p className="text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
            Assign staff across Morning, Afternoon, and Night shifts per demographic ward, toggle Float Pool multi-ward access, and monitor night-shift guardrails.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <SemanticBadge label={`${floatPoolCount} Float Pool Shifts`} tone="info" />
          <SemanticBadge
            label={
              violations.length > 0
                ? `${violations.length} Night Guardrail Alert`
                : 'Night Guardrail Clear'
            }
            tone={violations.length > 0 ? 'warning' : 'success'}
          />
          <button
            type="button"
            onClick={() => openEditorForCell('Mon', 'Night')}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap clinic-focus"
            style={{ backgroundColor: '#1668DC' }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Assign Shift</span>
          </button>
        </div>
      </div>

      {/* Stream / Action Error Banner */}
      {rosterError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2"
          style={{ backgroundColor: '#FFF1F0', borderColor: '#FF4D4F', color: '#CF1322' }}
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{rosterError}</span>
        </div>
      )}

      {/* Consecutive Night-Shift Guardrail Warning Banner */}
      {violations.length > 0 && (
        <div
          role="alert"
          className="p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          style={{
            backgroundColor: '#FFFBEB',
            borderColor: '#F59E0B',
            color: '#B45309',
          }}
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" style={{ color: '#F59E0B' }} />
            <div className="text-xs space-y-1">
              <div className="font-bold">
                Consecutive Night-Shift Guardrail Triggered (Max {MAX_CONSECUTIVE_NIGHT_SHIFTS} consecutive nights)
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {violations.map((v) => (
                  <span key={v.staffId}>
                    <strong>{v.staffName}</strong> ({v.staffCode}): {v.consecutiveNights} consecutive nights (
                    <span className="font-mono">{v.days.join(' → ')}</span>)
                  </span>
                ))}
              </div>
            </div>
          </div>
          <SemanticBadge label="Fatigue Guardrail" tone="warning" />
        </div>
      )}

      {/* Demographic Ward Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(['ALL', ...DEMOGRAPHIC_WARDS] as const).map((ward) => {
          const active = wardFilter === ward;
          return (
            <button
              key={ward}
              type="button"
              onClick={() => setWardFilter(ward)}
              className="px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap transition-colors clinic-focus"
              style={{
                backgroundColor: active ? '#1668DC' : 'var(--bg-subtle)',
                borderColor: active ? '#1668DC' : 'var(--border-default)',
                color: active ? '#FFFFFF' : 'var(--text-primary)',
              }}
            >
              {ward === 'ALL' ? 'All Demographic Wards' : ward}
            </button>
          );
        })}
      </div>

      {/* Inline Shift Assignment Editor */}
      {editorOpen && (
        <form
          onSubmit={handleSaveAssignment}
          className="p-4 rounded-xl border space-y-3"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: '#1668DC',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
              {editingId ? 'Edit Shift Assignment' : 'Add Staff Shift Assignment'}
            </span>
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="p-1 rounded-md clinic-focus"
              style={{ color: 'var(--text-secondary)' }}
              aria-label="Close shift editor"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <div className="space-y-1">
              <label htmlFor="rst-day" className="block text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Day
              </label>
              <select
                id="rst-day"
                value={formDay}
                onChange={(e) => setFormDay(e.target.value as RosterDayKey)}
                className="w-full h-9 px-2.5 rounded-lg border text-xs clinic-focus"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-default)',
                  color: 'var(--text-primary)',
                }}
              >
                {ROSTER_DAYS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="rst-shift" className="block text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Shift
              </label>
              <select
                id="rst-shift"
                value={formShift}
                onChange={(e) => setFormShift(e.target.value as RosterShiftType)}
                className="w-full h-9 px-2.5 rounded-lg border text-xs clinic-focus"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-default)',
                  color: 'var(--text-primary)',
                }}
              >
                {ROSTER_SHIFTS.map((s) => (
                  <option key={s.shift} value={s.shift}>
                    {s.shift} ({s.windowLabel})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="rst-staff" className="block text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Staff Member
              </label>
              <select
                id="rst-staff"
                value={formStaffId}
                onChange={(e) => setFormStaffId(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border text-xs clinic-focus"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-default)',
                  color: 'var(--text-primary)',
                }}
              >
                {staffPool.length === 0 ? (
                  <option value="">No staff profiles loaded</option>
                ) : (
                  staffPool.map((stf) => (
                    <option key={stf.id} value={stf.id}>
                      {stf.fullName} ({stf.staffCode})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="rst-ward" className="block text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Demographic Ward
              </label>
              <select
                id="rst-ward"
                value={formWard}
                onChange={(e) => setFormWard(e.target.value as DemographicWard)}
                className="w-full h-9 px-2.5 rounded-lg border text-xs clinic-focus"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-default)',
                  color: 'var(--text-primary)',
                }}
              >
                {DEMOGRAPHIC_WARDS.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={formFloatPool}
                  onChange={(e) => setFormFloatPool(e.target.checked)}
                  className="rounded"
                />
                <span style={{ color: '#007A99' }}>Float Pool</span>
              </label>

              <button
                type="submit"
                disabled={saving}
                className="h-9 px-4 rounded-lg text-xs font-semibold text-white whitespace-nowrap clinic-focus"
                style={{ backgroundColor: '#1668DC' }}
              >
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Weekly Shift × Day Schedule Grid */}
      {loading ? (
        <div className="text-xs py-4" style={{ color: 'var(--text-secondary)' }}>
          Loading weekly roster schedule...
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border" style={{ borderColor: 'var(--border-default)' }}>
          <table className="w-full min-w-[920px] border-collapse text-left">
            <thead>
              <tr
                className="border-b text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-default)',
                  color: 'var(--text-secondary)',
                }}
              >
                <th className="p-3 w-36">Shift Window</th>
                {ROSTER_DAYS.map((day) => (
                  <th key={day} className="p-3">
                    {day}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--border-default)' }}>
              {ROSTER_SHIFTS.map(({ shift, windowLabel }) => (
                <tr key={shift} style={{ borderColor: 'var(--border-default)' }}>
                  <td
                    className="p-3 align-top border-r"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-default)',
                    }}
                  >
                    <div className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                      {shift}
                    </div>
                    <div className="text-[11px] font-mono mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                      {windowLabel}
                    </div>
                  </td>

                  {ROSTER_DAYS.map((day) => {
                    const cellItems = assignments.filter(
                      (a) =>
                        a.day === day &&
                        a.shift === shift &&
                        (wardFilter === 'ALL' || a.demographicWard === wardFilter || a.isFloatPool)
                    );

                    return (
                      <td
                        key={`${shift}-${day}`}
                        className="p-2 align-top border-r last:border-r-0"
                        style={{ borderColor: 'var(--border-default)' }}
                      >
                        <div className="space-y-2 min-h-[82px]">
                          {cellItems.map((item) => {
                            const nightViolation =
                              shift === 'Night'
                                ? violationLookup.get(`${item.staffId}:${day}`)
                                : undefined;

                            return (
                              <div
                                key={item.id}
                                className="p-2 rounded-lg border space-y-1.5"
                                style={{
                                  backgroundColor: nightViolation
                                    ? '#FFFBEB'
                                    : item.isFloatPool
                                      ? '#E6FAFD'
                                      : 'var(--bg-subtle)',
                                  borderColor: nightViolation
                                    ? '#F59E0B'
                                    : item.isFloatPool
                                      ? '#00B8D9'
                                      : 'var(--border-default)',
                                }}
                              >
                                <div className="flex items-start justify-between gap-1">
                                  <button
                                    type="button"
                                    onClick={() => openEditorForCell(day, shift, item)}
                                    className="text-left text-xs font-bold leading-tight hover:underline clinic-focus"
                                    style={{
                                      color: nightViolation ? '#B45309' : 'var(--text-primary)',
                                    }}
                                  >
                                    {item.staffName}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openEditorForCell(day, shift, item)}
                                    title="Reassign staff or demographic ward"
                                    className="p-0.5 rounded clinic-focus shrink-0"
                                    style={{ color: 'var(--text-secondary)' }}
                                  >
                                    <Repeat className="w-3 h-3" />
                                  </button>
                                </div>

                                <div
                                  className="text-[11px] font-medium truncate"
                                  style={{
                                    color: nightViolation ? '#B45309' : 'var(--text-secondary)',
                                  }}
                                >
                                  {item.demographicWard}
                                </div>

                                {nightViolation && (
                                  <div
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold"
                                    style={{ backgroundColor: '#FFFBEB', color: '#B45309', border: '1px solid #F59E0B' }}
                                  >
                                    <span
                                      className="w-1.5 h-1.5 rounded-full"
                                      style={{ backgroundColor: '#F59E0B' }}
                                    />
                                    <span>{nightViolation.consecutiveNights} Nights</span>
                                  </div>
                                )}

                                {item.isNurse && (
                                  <button
                                    type="button"
                                    onClick={() => handleToggleFloat(item.id)}
                                    className="w-full px-2 py-1 rounded-full text-[10px] font-bold inline-flex items-center justify-center gap-1.5 transition-colors clinic-focus"
                                    style={{
                                      backgroundColor: item.isFloatPool ? '#E6FAFD' : 'var(--bg-surface)',
                                      color: item.isFloatPool ? '#007A99' : 'var(--text-secondary)',
                                      border: `1px solid ${item.isFloatPool ? '#00B8D9' : 'var(--border-default)'}`,
                                    }}
                                    title="Toggle Float Nurse Pool multi-ward access"
                                  >
                                    <span
                                      className="w-1.5 h-1.5 rounded-full shrink-0"
                                      style={{
                                        backgroundColor: item.isFloatPool ? '#00B8D9' : 'var(--text-secondary)',
                                      }}
                                    />
                                    <span>
                                      {item.isFloatPool ? 'Float Pool (Multi-Ward)' : 'Set Float Pool'}
                                    </span>
                                  </button>
                                )}
                              </div>
                            );
                          })}

                          <button
                            type="button"
                            onClick={() => openEditorForCell(day, shift)}
                            className="w-full py-1 rounded-md border text-[11px] font-medium opacity-75 hover:opacity-100 transition-opacity clinic-focus"
                            style={{
                              borderColor: 'var(--border-default)',
                              color: 'var(--text-secondary)',
                            }}
                          >
                            + Add
                          </button>
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

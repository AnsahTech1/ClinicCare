import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, PhoneCall, Users } from 'lucide-react';
import { SemanticBadge } from './SemanticBadge';
import { useSession } from '../context/SessionContext';
import {
  fetchSpecialistCandidates,
  fetchSpecialistPriorityChains,
  updateSpecialistPriorityChain,
  type SpecialistCandidate,
  type SpecialistPriorityChain,
  type SpecialistSpecialtyKey,
} from '../services/dataService';

export const SpecialistPriorityChainManager: React.FC = () => {
  const { activeSession } = useSession();
  const [chains, setChains] = useState<SpecialistPriorityChain[]>([]);
  const [candidatesPool, setCandidatesPool] = useState<SpecialistCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'danger';
    message: string;
  } | null>(null);

  const loadChains = useCallback(async () => {
    setLoading(true);
    try {
      const [list, candidates] = await Promise.all([
        fetchSpecialistPriorityChains(),
        fetchSpecialistCandidates(),
      ]);
      setChains(list);
      setCandidatesPool(candidates);
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err instanceof Error ? err.message : 'Unable to load specialist priority chains.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadChains();
  }, [loadChains]);

  const handleUpdateChain = async (
    specialty: SpecialistSpecialtyKey,
    primarySpecialistId: string,
    backupSpecialistId: string
  ) => {
    setFeedback(null);
    try {
      const updated = await updateSpecialistPriorityChain({
        specialty,
        primarySpecialistId,
        backupSpecialistId,
        updatedBy: activeSession.displayName,
      });
      setChains(updated);
      setFeedback({
        tone: 'success',
        message: `Updated ${specialty} Primary (#1) and Backup (#2) On-Call Priority Chain.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        message: err instanceof Error ? err.message : 'Unable to update priority chain.',
      });
    }
  };

  return (
    <section className="clinic-surface rounded-xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: '#1668DC' }}>
            <PhoneCall className="w-4 h-4" />
            <span>Active Escalation Routing</span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
            On-Call Specialist Priority Chain Manager
          </h2>
          <p className="text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
            Assign Primary (#1) and Backup (#2) On-Call Specialists per specialty for active hospital shifts.
          </p>
        </div>

        <SemanticBadge label="4 Specialties Covered" tone="success" />
      </div>

      {feedback && (
        <div
          role="status"
          className="p-3 rounded-lg border text-xs font-semibold flex items-center gap-2"
          style={{
            backgroundColor: feedback.tone === 'success' ? '#ECFDF3' : '#FFF1F0',
            borderColor: feedback.tone === 'success' ? '#16A34A' : '#FF4D4F',
            color: feedback.tone === 'success' ? '#15803D' : '#CF1322',
          }}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback.message}</span>
        </div>
      )}

      {loading ? (
        <div className="text-xs py-4" style={{ color: 'var(--text-secondary)' }}>
          Loading on-call specialist priority chains...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {chains.map((chain) => {
            const candidates = candidatesPool.filter(
              (c) => c.specialty === chain.specialty
            );
            const primary = candidates.find((c) => c.id === chain.primarySpecialistId);
            const backup = candidates.find((c) => c.id === chain.backupSpecialistId);

            return (
              <div
                key={chain.specialty}
                className="p-4 sm:p-5 rounded-xl border space-y-4"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-default)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                      {chain.specialty}
                    </h3>
                    <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      {chain.activeShiftWindow} · Target SLA {chain.slaMinutes}m
                    </p>
                  </div>
                  <Users className="w-4 h-4 shrink-0" style={{ color: '#1668DC' }} />
                </div>

                <div className="space-y-3">
                  {/* Primary #1 */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor={`primary-${chain.specialty}`}
                        className="text-xs font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        Primary (#1) On-Call
                      </label>
                      <SemanticBadge label="Priority #1" tone="info" />
                    </div>
                    <select
                      id={`primary-${chain.specialty}`}
                      value={chain.primarySpecialistId}
                      onChange={(e) => {
                        const nextPrimary = e.target.value;
                        const nextBackup =
                          nextPrimary === chain.backupSpecialistId
                            ? chain.primarySpecialistId
                            : chain.backupSpecialistId;
                        handleUpdateChain(chain.specialty, nextPrimary, nextBackup);
                      }}
                      className="w-full h-10 px-3 rounded-lg border text-xs font-semibold clinic-focus"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-default)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {candidates.map((cand) => (
                        <option key={cand.id} value={cand.id}>
                          {cand.fullName} ({cand.code} · {cand.pagerExt})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Backup #2 */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor={`backup-${chain.specialty}`}
                        className="text-xs font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        Backup (#2) Escalation
                      </label>
                      <SemanticBadge label="Priority #2" tone="warning" />
                    </div>
                    <select
                      id={`backup-${chain.specialty}`}
                      value={chain.backupSpecialistId}
                      onChange={(e) => {
                        const nextBackup = e.target.value;
                        const nextPrimary =
                          nextBackup === chain.primarySpecialistId
                            ? chain.backupSpecialistId
                            : chain.primarySpecialistId;
                        handleUpdateChain(chain.specialty, nextPrimary, nextBackup);
                      }}
                      className="w-full h-10 px-3 rounded-lg border text-xs font-semibold clinic-focus"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-default)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {candidates.map((cand) => (
                        <option key={cand.id} value={cand.id}>
                          {cand.fullName} ({cand.code} · {cand.pagerExt})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div
                  className="pt-2 border-t flex items-center justify-between gap-2 text-[11px]"
                  style={{ borderColor: 'var(--border-default)', color: 'var(--text-secondary)' }}
                >
                  <span className="truncate">
                    #1 {primary?.fullName} → #2 {backup?.fullName}
                  </span>
                  <span className="font-mono shrink-0">Updated {chain.updatedAt}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

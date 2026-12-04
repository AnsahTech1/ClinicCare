import React from 'react';
import { AlertTriangle, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { SyncStateTag } from '../StatusIndicators.tsx';

export const AuditAndSyncPanel: React.FC = () => {
  const {
    t,
    auditLogs,
    offlineQueue,
    provisionalTokenMap,
    isOffline,
    syncSingleItem,
    syncAllPending,
    discardOfflineItem,
  } = useApp();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">{t('auditTitle')}</h1>
        <p className="text-sm text-[#526484] dark:text-[#9AB0D4]">{t('noCredentialsNotice')}</p>
      </div>

      {/* Offline Draft & Conflict Queue */}
      <section className="bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">Offline Drafts, Provisional Tokens & Conflict Review</h2>
            <p className="text-xs text-[#526484] dark:text-[#9AB0D4]">
              Local records are never displayed as server-confirmed until synced. Conflicts require explicit staff review.
            </p>
          </div>
          {!isOffline && offlineQueue.some((i) => i.syncState !== 'synced') && (
            <button
              type="button"
              onClick={() => syncAllPending()}
              className="min-h-[44px] px-4 rounded-lg bg-[#1668DC] hover:bg-[#1D74F5] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>{t('syncNow')}</span>
            </button>
          )}
        </div>

        {Object.keys(provisionalTokenMap).length > 0 && (
          <div className="rounded-lg bg-[#E6FAFD] dark:bg-[#0B2D36] border border-[#00B8D9]/40 p-3 text-xs">
            <strong>Provisional -&gt; Server Token Mapping:</strong>{' '}
            {Object.entries(provisionalTokenMap)
              .map(([p, s]) => `${p} => ${s}`)
              .join(' | ')}
          </div>
        )}

        {offlineQueue.length === 0 ? (
          <div className="text-sm text-[#526484] dark:text-[#9AB0D4] py-4">
            No offline drafts queued on this device.
          </div>
        ) : (
          <div className="divide-y divide-[#D6E4FF] dark:divide-[#223866]">
            {offlineQueue.map((item) => (
              <div key={item.localId} className="py-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-sm">{item.label}</div>
                    <div className="text-xs text-[#526484] dark:text-[#9AB0D4] tabular-nums">
                      {item.type} · {new Date(item.createdAt).toLocaleString()}
                      {item.provisionalToken && ` · Provisional: ${item.provisionalToken}`}
                      {item.serverToken && ` -> Server Confirmed: ${item.serverToken}`}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <SyncStateTag state={item.syncState} />
                    {!isOffline && (item.syncState === 'pending' || item.syncState === 'failed') && (
                      <button
                        type="button"
                        onClick={() => syncSingleItem(item.localId)}
                        className="min-h-[40px] px-3 rounded-lg bg-[#1668DC] text-white text-xs font-semibold cursor-pointer"
                      >
                        Retry Sync
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => discardOfflineItem(item.localId)}
                      aria-label="Discard local item"
                      className="min-h-[40px] min-w-[40px] rounded-lg border border-[#D6E4FF] dark:border-[#223866] flex items-center justify-center text-[#526484] hover:text-[#CF1322] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                {item.syncState === 'conflict' && (
                  <div className="rounded-lg bg-[#FFF1F0] dark:bg-[#3A1618] border border-[#FFCCC7] dark:border-[#7A2729] p-3 text-xs space-y-1">
                    <div className="font-bold text-[#CF1322] dark:text-[#FF7875] flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                      <span>Server Record Conflict Detected — Not Overwritten</span>
                    </div>
                    <div>{item.errorMessage}</div>
                    <button
                      type="button"
                      onClick={() => discardOfflineItem(item.localId)}
                      className="min-h-[36px] px-3 rounded bg-white dark:bg-[#101C36] border border-[#FFCCC7] font-semibold mt-1 cursor-pointer"
                    >
                      {t('resolveKeepServer')}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Append-Only Audit Table */}
      <section className="bg-white dark:bg-[#101C36] border border-[#D6E4FF] dark:border-[#223866] rounded-xl overflow-hidden">
        <div className="px-4 py-3 bg-[#F5F8FF] dark:bg-[#17274A] border-b border-[#D6E4FF] dark:border-[#223866] flex items-center gap-2 text-xs font-semibold">
          <ShieldCheck className="w-4 h-4 text-[#1668DC]" aria-hidden="true" />
          <span>Append-Only Central Audit Events ({auditLogs.length})</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#D6E4FF] dark:border-[#223866] text-[#526484] dark:text-[#9AB0D4]">
                <th className="py-2.5 px-4">Timestamp</th>
                <th className="py-2.5 px-4">Actor & Role</th>
                <th className="py-2.5 px-4">Action</th>
                <th className="py-2.5 px-4">Entity</th>
                <th className="py-2.5 px-4">Sanitized Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D6E4FF] dark:divide-[#223866]">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-2.5 px-4 tabular-nums whitespace-nowrap">
                    {new Date(log.timestamp).toLocaleString()}
                  </td>
                  <td className="py-2.5 px-4">
                    <div className="font-semibold">{log.actorId}</div>
                    <div className="text-[#526484] dark:text-[#9AB0D4]">{log.actorRole}</div>
                  </td>
                  <td className="py-2.5 px-4 font-mono font-semibold text-[#1668DC] dark:text-[#60A5FA]">
                    {log.action}
                  </td>
                  <td className="py-2.5 px-4 tabular-nums">
                    {log.entityType} · {log.entityId}
                  </td>
                  <td className="py-2.5 px-4 text-[#526484] dark:text-[#9AB0D4]">{log.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

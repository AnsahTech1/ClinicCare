import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CloudOff,
  ShieldAlert,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { AcuityLevel, SyncState } from '../types/opd.ts';

export const AcuityBadge: React.FC<{ acuity: AcuityLevel | null; lang?: 'en' | 'fr' }> = ({
  acuity,
  lang = 'en',
}) => {
  if (!acuity) return null;
  if (acuity === 'EMERGENCY') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-[#FFF1F0] text-[#CF1322] border border-[#FFCCC7] dark:bg-[#3A1618] dark:text-[#FF7875] dark:border-[#7A2729] whitespace-nowrap">
        <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{lang === 'fr' ? 'URGENCE VITALE' : 'EMERGENCY'}</span>
      </span>
    );
  }
  if (acuity === 'URGENT') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A] dark:bg-[#332409] dark:text-[#FBBF24] dark:border-[#785312] whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{lang === 'fr' ? 'URGENT' : 'URGENT'}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-[#ECFDF3] text-[#15803D] border border-[#BBF7D0] dark:bg-[#0D2E1B] dark:text-[#4ADE80] dark:border-[#1E5C38] whitespace-nowrap">
      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{lang === 'fr' ? 'ROUTINE' : 'ROUTINE'}</span>
    </span>
  );
};

export const SyncStateTag: React.FC<{ state: SyncState; label?: string }> = ({ state, label }) => {
  if (state === 'synced') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-medium bg-[#ECFDF3] text-[#15803D] border border-[#BBF7D0] dark:bg-[#0D2E1B] dark:text-[#4ADE80] dark:border-[#1E5C38]">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{label || 'Synced'}</span>
      </span>
    );
  }
  if (state === 'pending') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-medium bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A] dark:bg-[#332409] dark:text-[#FBBF24] dark:border-[#785312]">
        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{label || 'Saved on this device — not yet synced'}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-medium bg-[#FFF1F0] text-[#CF1322] border border-[#FFCCC7] dark:bg-[#3A1618] dark:text-[#FF7875] dark:border-[#7A2729]">
      <CloudOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label || (state === 'conflict' ? 'Conflict — review required' : 'Sync failed')}</span>
    </span>
  );
};

export const ConnectivityPill: React.FC<{
  isOffline: boolean;
  label: string;
}> = ({ isOffline, label }) => {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border whitespace-nowrap ${
        isOffline
          ? 'bg-[#FFF1F0] text-[#CF1322] border-[#FFCCC7] dark:bg-[#3A1618] dark:text-[#FF7875] dark:border-[#7A2729]'
          : 'bg-[#ECFDF3] text-[#15803D] border-[#BBF7D0] dark:bg-[#0D2E1B] dark:text-[#4ADE80] dark:border-[#1E5C38]'
      }`}
    >
      {isOffline ? (
        <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <Wifi className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      )}
      <span>{label}</span>
    </span>
  );
};

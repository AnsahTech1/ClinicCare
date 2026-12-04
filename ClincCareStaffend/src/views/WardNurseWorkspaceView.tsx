import React, { useEffect, useState } from 'react';
import { BedDouble, Receipt, Tablet } from 'lucide-react';
import { BedsideTabletWorkspace } from '../components/BedsideTabletWorkspace';
import { BillingGatedDischargePanel } from '../components/BillingGatedDischargePanel';
import { DemographicWardAllocation } from '../components/DemographicWardAllocation';
import { SemanticBadge } from '../components/SemanticBadge';
import { useSession } from '../context/SessionContext';
import type { DemographicWard } from '../services/dataService';

type WardTabKey = 'allocation' | 'tablet' | 'discharge';

export const WardNurseWorkspaceView: React.FC = () => {
  const { activeRole, activeRouteId, activeSession, navigateToRoute } = useSession();
  const isFloatPool = activeSession.isFloatNurse || activeRole.id === 'ward_nurse_float';
  const assignedWard: DemographicWard | null = isFloatPool
    ? null
    : ((activeSession.assignedWardId as DemographicWard | null) ?? 'Male Ward');

  const deriveTabFromRoute = (routeId: string): WardTabKey => {
    if (routeId === 'male-ward-board' || routeId === 'float-beds') return 'allocation';
    if (routeId === 'male-handoff' || routeId === 'float-tasks') return 'discharge';
    return 'tablet';
  };

  const [activeTab, setActiveTab] = useState<WardTabKey>(() => deriveTabFromRoute(activeRouteId));
  const [dischargeTargetPatientId, setDischargeTargetPatientId] = useState<string | undefined>(
    undefined
  );

  useEffect(() => {
    setActiveTab(deriveTabFromRoute(activeRouteId));
  }, [activeRouteId]);

  const handleSelectTab = (tab: WardTabKey) => {
    setActiveTab(tab);
    if (isFloatPool) {
      if (tab === 'allocation') navigateToRoute('float-beds');
      else if (tab === 'tablet') navigateToRoute('float-coverage');
      else navigateToRoute('float-tasks');
    } else {
      if (tab === 'allocation') navigateToRoute('male-ward-board');
      else if (tab === 'tablet') navigateToRoute('male-mar');
      else navigateToRoute('male-handoff');
    }
  };

  return (
    <div className="space-y-6">
      {/* Inpatient Station Header & Sub-Navigation */}
      <section className="clinic-surface rounded-xl p-5 sm:p-6 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="text-xs font-semibold"
              style={{ color: '#007A99' }}
            >
              {activeRole.department}
            </span>
            <SemanticBadge
              label={isFloatPool ? 'Float Pool Active' : `Assigned Ward: ${assignedWard}`}
              tone="info"
            />
          </div>
          <h1 className="text-xl sm:text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
            {activeRole.workspaceTitle}
          </h1>
          <p className="text-xs sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
            {activeSession.displayName} ({activeSession.sub}) · {activeRole.shiftLabel}
          </p>
        </div>

        <div
          className="inline-flex flex-wrap p-1 rounded-xl border gap-1 self-start xl:self-auto"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-default)',
          }}
        >
          <button
            type="button"
            onClick={() => handleSelectTab('allocation')}
            className="min-h-[42px] px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap transition-colors clinic-focus"
            style={{
              backgroundColor: activeTab === 'allocation' ? '#1668DC' : 'transparent',
              color: activeTab === 'allocation' ? '#FFFFFF' : 'var(--text-secondary)',
            }}
          >
            <BedDouble className="w-4 h-4 shrink-0" />
            <span>Demographic Ward & Beds</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab('tablet')}
            className="min-h-[42px] px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap transition-colors clinic-focus"
            style={{
              backgroundColor: activeTab === 'tablet' ? '#1668DC' : 'transparent',
              color: activeTab === 'tablet' ? '#FFFFFF' : 'var(--text-secondary)',
            }}
          >
            <Tablet className="w-4 h-4 shrink-0" />
            <span>Bedside Tablet MAR & Vitals</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab('discharge')}
            className="min-h-[42px] px-3.5 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-2 whitespace-nowrap transition-colors clinic-focus"
            style={{
              backgroundColor: activeTab === 'discharge' ? '#1668DC' : 'transparent',
              color: activeTab === 'discharge' ? '#FFFFFF' : 'var(--text-secondary)',
            }}
          >
            <Receipt className="w-4 h-4 shrink-0" />
            <span>Billing-Gated Discharge</span>
          </button>
        </div>
      </section>

      {activeTab === 'allocation' && (
        <DemographicWardAllocation
          staffName={activeSession.displayName}
        />
      )}

      {activeTab === 'tablet' && (
        <BedsideTabletWorkspace
          nurseName={activeSession.displayName}
          nurseId={activeSession.sub}
          roleLabel={activeRole.label}
          shiftLabel={activeRole.shiftLabel}
          assignedWard={assignedWard}
          isFloatPool={isFloatPool}
          onJumpToDischarge={(patientId) => {
            setDischargeTargetPatientId(patientId);
            handleSelectTab('discharge');
          }}
        />
      )}

      {activeTab === 'discharge' && (
        <BillingGatedDischargePanel
          nurseName={activeSession.displayName}
          assignedWard={assignedWard}
          isFloatPool={isFloatPool}
          initialPatientId={dischargeTargetPatientId}
        />
      )}
    </div>
  );
};

import React from 'react';
import { ArrowRight, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BillingCashierWorkspaceView } from '../views/BillingCashierWorkspaceView';
import { GeneralDoctorOpdView } from '../views/GeneralDoctorOpdView';
import { LabRadiologyWorkspaceView } from '../views/LabRadiologyWorkspaceView';
import { ManagementAdminWorkspaceView } from '../views/ManagementAdminWorkspaceView';
import { PatientPortalWorkspaceView } from '../views/PatientPortalWorkspaceView';
import { PharmacyDispensingWorkspaceView } from '../views/PharmacyDispensingWorkspaceView';
import { PortalAuthGate } from '../views/PortalAuthGate';
import { ReceptionistWorkspaceView } from '../views/ReceptionistWorkspaceView';
import { SpecialistConsultQueueView } from '../views/SpecialistConsultQueueView';
import { TriageAcuityBoardView } from '../views/TriageAcuityBoardView';
import { WardNurseWorkspaceView } from '../views/WardNurseWorkspaceView';

export const RoleRouter: React.FC = () => {
  const {
    authLoading,
    activeRole,
    activeSession,
    unauthorizedRouteAttempt,
    clearUnauthorizedAttempt,
    navigateToRoute,
  } = useAuth();

  if (authLoading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Verifying Firebase session">
        <div className="clinic-surface rounded-xl p-6 space-y-3">
          <div
            className="h-6 w-64 rounded-md animate-pulse"
            style={{ backgroundColor: 'var(--bg-subtle)' }}
          />
          <div
            className="h-4 w-96 max-w-full rounded-md animate-pulse"
            style={{ backgroundColor: 'var(--bg-subtle)' }}
          />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="clinic-surface rounded-xl p-5 space-y-3">
              <div
                className="h-4 w-28 rounded-md animate-pulse"
                style={{ backgroundColor: 'var(--bg-subtle)' }}
              />
              <div
                className="h-8 w-20 rounded-md animate-pulse"
                style={{ backgroundColor: 'var(--bg-subtle)' }}
              />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!activeSession.authenticated) {
    return <PortalAuthGate />;
  }

  const renderRoleWorkspace = () => {
    switch (activeRole.id) {
      case 'receptionist':
        return <ReceptionistWorkspaceView />;
      case 'triage_nurse':
        return <TriageAcuityBoardView />;
      case 'general_doctor':
        return <GeneralDoctorOpdView />;
      case 'specialist':
        return <SpecialistConsultQueueView />;
      case 'ward_nurse_male':
      case 'ward_nurse_float':
        return <WardNurseWorkspaceView />;
      case 'lab_technician':
        return <LabRadiologyWorkspaceView />;
      case 'pharmacist':
        return <PharmacyDispensingWorkspaceView />;
      case 'billing_officer':
        return <BillingCashierWorkspaceView />;
      case 'management_admin':
        return <ManagementAdminWorkspaceView />;
      case 'patient_portal':
        return <PatientPortalWorkspaceView />;
      default:
        return <ReceptionistWorkspaceView />;
    }
  };

  return (
    <div className="space-y-6">
      {unauthorizedRouteAttempt && (
        <div
          role="alert"
          className="clinic-surface rounded-xl p-4 flex flex-wrap items-center justify-between gap-4"
          style={{
            backgroundColor: 'var(--brand-coral-tint)',
            borderColor: 'var(--brand-coral)',
            color: '#CF1322',
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <ShieldAlert className="w-5 h-5 shrink-0" />
            <div className="text-sm">
              <span className="font-semibold">Route blocked by Firebase RBAC claim: </span>
              <span className="font-mono">{unauthorizedRouteAttempt}</span>
              <span> is not permitted for {activeRole.label}.</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              clearUnauthorizedAttempt();
              navigateToRoute(activeRole.defaultRouteId);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white whitespace-nowrap shrink-0 clinic-focus"
            style={{ backgroundColor: 'var(--brand-blue)' }}
          >
            <span>Return to {activeRole.shortLabel}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {renderRoleWorkspace()}
    </div>
  );
};

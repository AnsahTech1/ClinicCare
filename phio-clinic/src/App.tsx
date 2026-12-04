import { MotionConfig } from 'motion/react';
import { AppProvider, useApp } from './context/AppContext.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { PatientPortal } from './components/PatientPortal.tsx';
import { ClinicWorkspace } from './components/clinic/ClinicWorkspace.tsx';
import { ClinicalStageTransition } from './components/HealthcareMotion.tsx';

function OpdRouter() {
  const { portalView } = useApp();
  return (
    <ClinicalStageTransition stageKey={portalView}>
      {portalView === 'clinic' ? <ClinicWorkspace /> : <PatientPortal />}
    </ClinicalStageTransition>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <AppProvider>
          <OpdRouter />
        </AppProvider>
      </ErrorBoundary>
    </MotionConfig>
  );
}

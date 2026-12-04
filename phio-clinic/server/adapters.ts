import type { Department, ICD10Code, StaffProfile, TriageVitals } from '../src/types/opd.ts';

/**
 * DEMO INTEGRATION ADAPTERS FOR TRACK 1, TRACK 3, AND TRACK 4
 * -----------------------------------------------------------
 * Member 2 (OPD) consumes Track 1 (Identity, Roster, Active Shift, Audit),
 * Track 3 (Inpatient Admission Handoff), and Track 4 (Lab/Pharmacy Reference Stubs)
 * without implementing those tracks' internal workflows or security gateways.
 */

export const TRACK1_DEPARTMENTS: Department[] = [
  { id: 'DEPT-GM', code: 'GM', nameEn: 'General Medicine', nameFr: 'Médecine Générale', slotCapacity: 2 },
  { id: 'DEPT-PED', code: 'PED', nameEn: 'Pediatrics', nameFr: 'Pédiatrie', slotCapacity: 2 },
  { id: 'DEPT-OBG', code: 'OBG', nameEn: 'Obstetrics & Gynecology', nameFr: 'Gynécologie-Obstétrique', slotCapacity: 2 },
  { id: 'DEPT-CAR', code: 'CAR', nameEn: 'Cardiology', nameFr: 'Cardiologie', slotCapacity: 2 },
  { id: 'DEPT-SUR', code: 'SUR', nameEn: 'General Surgery', nameFr: 'Chirurgie Générale', slotCapacity: 2 },
];

export const TRACK1_DEMO_ROSTER: StaffProfile[] = [
  {
    staffId: 'STAFF-REC-01',
    displayName: 'Reception Clerk 1',
    role: 'RECEPTION_CLERK',
    departmentId: 'DEPT-GM',
    departmentName: 'OPD Reception',
    shiftId: 'SHIFT-AM-01',
    shiftLabel: 'Morning Shift (07:30–15:30)',
    isOnShift: true,
    isOnCall: false,
  },
  {
    staffId: 'STAFF-TRI-01',
    displayName: 'Triage Nurse 1',
    role: 'TRIAGE_NURSE',
    departmentId: 'DEPT-GM',
    departmentName: 'OPD Triage',
    shiftId: 'SHIFT-AM-01',
    shiftLabel: 'Morning Shift (07:30–15:30)',
    isOnShift: true,
    isOnCall: false,
  },
  {
    staffId: 'STAFF-DOC-01',
    displayName: 'Doctor 1',
    role: 'GENERAL_DOCTOR',
    departmentId: 'DEPT-GM',
    departmentName: 'General Medicine',
    shiftId: 'SHIFT-AM-01',
    shiftLabel: 'Morning Shift (07:30–15:30)',
    isOnShift: true,
    isOnCall: false,
  },
  {
    staffId: 'STAFF-DOC-04',
    displayName: 'Doctor 4',
    role: 'GENERAL_DOCTOR',
    departmentId: 'DEPT-PED',
    departmentName: 'Pediatrics',
    shiftId: 'SHIFT-AM-01',
    shiftLabel: 'Morning Shift (07:30–15:30)',
    isOnShift: true,
    isOnCall: false,
  },
  {
    staffId: 'STAFF-SPEC-02',
    displayName: 'Doctor 2 (Cardiology)',
    role: 'SPECIALIST',
    departmentId: 'DEPT-CAR',
    departmentName: 'Cardiology',
    shiftId: 'SHIFT-ONCALL-CAR',
    shiftLabel: 'On-Call Specialist (08:00–18:00)',
    isOnShift: true,
    isOnCall: true,
    specialty: 'Cardiology',
  },
  {
    staffId: 'STAFF-SPEC-03',
    displayName: 'Doctor 3 (Pediatrics)',
    role: 'SPECIALIST',
    departmentId: 'DEPT-PED',
    departmentName: 'Pediatrics',
    shiftId: 'SHIFT-ONCALL-PED',
    shiftLabel: 'On-Call Specialist (08:00–18:00)',
    isOnShift: true,
    isOnCall: true,
    specialty: 'Pediatrics',
  },
  {
    staffId: 'STAFF-SUP-01',
    displayName: 'OPD Supervisor 1',
    role: 'OPD_SUPERVISOR',
    departmentId: 'DEPT-GM',
    departmentName: 'OPD Administration',
    shiftId: 'SHIFT-AM-01',
    shiftLabel: 'Morning Shift (07:30–15:30)',
    isOnShift: true,
    isOnCall: false,
  },
];

export const OP_TIME_SLOTS = [
  '08:00',
  '08:30',
  '09:00',
  '09:30',
  '10:00',
  '10:30',
  '11:00',
  '11:30',
  '14:00',
  '14:30',
  '15:00',
  '15:30',
];

export const ICD10_OPD_CATALOG: ICD10Code[] = [
  { code: 'B50.9', labelEn: 'Plasmodium falciparum malaria, unspecified', labelFr: 'Paludisme à Plasmodium falciparum, sans précision' },
  { code: 'J06.9', labelEn: 'Acute upper respiratory infection, unspecified', labelFr: 'Infection aiguë des voies respiratoires supérieures' },
  { code: 'I10', labelEn: 'Essential (primary) hypertension', labelFr: 'Hypertension essentielle (primitive)' },
  { code: 'E11.9', labelEn: 'Type 2 diabetes mellitus without complications', labelFr: 'Diabète sucré de type 2 sans complications' },
  { code: 'A09', labelEn: 'Infectious gastroenteritis and colitis, unspecified', labelFr: 'Gastro-entérite et colite infectieuses' },
  { code: 'J18.9', labelEn: 'Pneumonia, unspecified organism', labelFr: 'Pneumonie, sans précision' },
  { code: 'N39.0', labelEn: 'Urinary tract infection, site not specified', labelFr: 'Infection des voies urinaires' },
  { code: 'K29.7', labelEn: 'Gastritis, unspecified', labelFr: 'Gastrite, sans précision' },
  { code: 'R51', labelEn: 'Headache', labelFr: 'Céphalée' },
  { code: 'Z34.9', labelEn: 'Supervision of normal pregnancy, unspecified', labelFr: 'Surveillance d’une grossesse normale' },
  { code: 'L03.9', labelEn: 'Cellulitis and acute lymphangitis, unspecified', labelFr: 'Cellulite et lymphangite aiguë' },
  { code: 'R50.9', labelEn: 'Fever, unspecified', labelFr: 'Fièvre, sans précision' },
];

export const SPECIALTIES = [
  'Cardiology',
  'Pediatrics',
  'Obstetrics & Gynecology',
  'General Surgery',
  'Internal Medicine',
];

/**
 * Clinic-approved physiological threshold warnings (informational only; no diagnosis or treatment advice).
 */
export function evaluateClinicThresholds(vitals: Pick<TriageVitals, 'bpSystolic' | 'bpDiastolic' | 'temperatureC' | 'pulseBpm' | 'spo2Pct'>): string[] {
  const warnings: string[] = [];
  if (vitals.spo2Pct < 92) {
    warnings.push(`Clinic threshold notice: SpO2 (${vitals.spo2Pct}%) is below 92%`);
  }
  if (vitals.temperatureC >= 38.5) {
    warnings.push(`Clinic threshold notice: Temperature (${vitals.temperatureC.toFixed(1)}°C) is >= 38.5°C`);
  } else if (vitals.temperatureC < 35.0) {
    warnings.push(`Clinic threshold notice: Temperature (${vitals.temperatureC.toFixed(1)}°C) is < 35.0°C`);
  }
  if (vitals.bpSystolic >= 180 || vitals.bpDiastolic >= 110) {
    warnings.push(`Clinic threshold notice: BP (${vitals.bpSystolic}/${vitals.bpDiastolic} mmHg) exceeds 180/110 mmHg`);
  } else if (vitals.bpSystolic < 90) {
    warnings.push(`Clinic threshold notice: Systolic BP (${vitals.bpSystolic} mmHg) is below 90 mmHg`);
  }
  if (vitals.pulseBpm > 120 || vitals.pulseBpm < 50) {
    warnings.push(`Clinic threshold notice: Pulse (${vitals.pulseBpm} bpm) is outside 50–120 bpm`);
  }
  return warnings;
}

export function lookupActiveOnCallSpecialist(specialty: string): StaffProfile | null {
  return (
    TRACK1_DEMO_ROSTER.find(
      (s) => s.role === 'SPECIALIST' && s.isOnShift && s.isOnCall && s.specialty === specialty
    ) ?? null
  );
}

export function getDoctorsForDepartment(departmentId: string): StaffProfile[] {
  const direct = TRACK1_DEMO_ROSTER.filter(
    (s) => (s.role === 'GENERAL_DOCTOR' || s.role === 'SPECIALIST') && s.isOnShift && s.departmentId === departmentId
  );
  if (direct.length > 0) return direct;
  return TRACK1_DEMO_ROSTER.filter((s) => s.role === 'GENERAL_DOCTOR' && s.isOnShift);
}

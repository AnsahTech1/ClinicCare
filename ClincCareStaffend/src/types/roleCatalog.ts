import type { RoleDefinition, RoleId } from './rbac';

export const ROLE_ROUTE_DEFINITIONS: RoleDefinition[] = [
  {
    id: 'receptionist',
    label: 'Receptionist',
    shortLabel: 'Reception',
    portal: 'internal',
    department: 'Front Desk & Admissions',
    shiftLabel: 'Active Desk Shift',
    wardScope: 'All Check-In Desks',
    permissions: ['patients:create', 'patients:verify_mrn', 'documents:intake', 'wristband:print'],
    defaultRouteId: 'intake-desk',
    workspaceTitle: 'Front Desk & Patient Verification',
    workspaceDescription: 'Verify national IDs, issue Permanent MRNs, check admission documents, and print wristbands.',
    navItems: [
      { id: 'intake-desk', label: 'Intake & Check-In', iconName: 'UserPlus', summary: 'Verify walk-ins and online pre-registrations.' },
      { id: 'mrn-verification', label: 'MRN & Documents', iconName: 'FileText', summary: 'Lock legal demographics and verify admission slips.' },
      { id: 'visitor-passes', label: 'Visitor Opt-In', iconName: 'UserCheck', summary: 'Verify visitor privacy preferences.' },
    ],
  },
  {
    id: 'triage_nurse',
    label: 'Triage Nurse',
    shortLabel: 'Triage',
    portal: 'internal',
    department: 'Emergency & OPD Triage',
    shiftLabel: 'Active Triage Shift',
    wardScope: 'Triage Bay 1–3',
    permissions: ['triage:vitals_write', 'triage:acuity_set', 'queue:opd_route'],
    defaultRouteId: 'triage-queue',
    workspaceTitle: 'Triage Acuity Board',
    workspaceDescription: 'Record vitals, assign ROUTINE / URGENT / EMERGENCY acuity, and route high-risk maternity alerts.',
    navItems: [
      { id: 'triage-queue', label: 'Acuity Queue', iconName: 'Activity', summary: 'Capture vitals and prioritize waiting patients.' },
      { id: 'maternity-alerts', label: 'High-Risk Alerts', iconName: 'BellRing', summary: 'Escalate urgent obstetric and chest-pain presentations.' },
    ],
  },
  {
    id: 'general_doctor',
    label: 'General Doctor (OPD)',
    shortLabel: 'General MD',
    portal: 'internal',
    department: 'Outpatient Consultation',
    shiftLabel: 'On Seat · OPD Shift',
    wardScope: 'OPD Consult Suites',
    permissions: ['ehr:read', 'diagnosis:icd10', 'rx:prescribe', 'orders:diagnostic', 'referral:escalate'],
    defaultRouteId: 'opd-queue',
    workspaceTitle: 'General Doctor OPD Workspace',
    workspaceDescription: 'Consult triaged patients, review patient-reported vitals, prescribe, and escalate to specialists.',
    navItems: [
      { id: 'opd-queue', label: 'On-Seat Queue', iconName: 'Stethoscope', summary: 'Active walk-ins prioritized by triage acuity.' },
      { id: 'active-consult', label: 'Consultation EHR', iconName: 'ClipboardList', summary: 'Split clinical history and home vitals review.' },
      { id: 'diagnostic-orders', label: 'Lab & Radiology Orders', iconName: 'FlaskConical', summary: 'Order baseline panels and review results.' },
    ],
  },
  {
    id: 'specialist',
    label: 'Specialist (On-Call)',
    shortLabel: 'Specialist',
    portal: 'internal',
    department: 'Specialist Consult & Surgery',
    shiftLabel: 'On-Call Tier',
    wardScope: 'Consult & OR Routing',
    permissions: ['referral:accept', 'ehr:co_manage', 'surgery:authorize'],
    defaultRouteId: 'specialist-referrals',
    workspaceTitle: 'On-Call Specialist Escalations',
    workspaceDescription: 'Respond to Primary/Backup referrals, co-manage inpatient charts, and authorize surgical cases.',
    navItems: [
      { id: 'specialist-referrals', label: 'Escalation Inbox', iconName: 'BellRing', summary: 'Respond to emergency and urgent escalations.' },
      { id: 'co-managed-cases', label: 'Co-Managed Charts', iconName: 'HeartPulse', summary: 'Joint inpatient notes and specialty reviews.' },
    ],
  },
  {
    id: 'ward_nurse_male',
    label: 'Ward Nurse (Male Ward)',
    shortLabel: 'Male Ward RN',
    portal: 'internal',
    department: 'Inpatient Male Ward',
    shiftLabel: 'Ward-Locked Shift',
    wardScope: 'Male Ward',
    permissions: ['ward:male_read', 'ward:male_mar', 'ward:vitals_write', 'discharge:billing_gate'],
    defaultRouteId: 'male-ward-board',
    workspaceTitle: 'Male Ward · Bedside MAR & Care',
    workspaceDescription: 'Bedside tablet MAR, vitals, and billing-gated discharge strictly scoped to assigned ward.',
    navItems: [
      { id: 'male-ward-board', label: 'Ward Bed Board', iconName: 'BedDouble', summary: 'Real-time bed occupancy and demographic routing.' },
      { id: 'male-mar', label: 'Bedside MAR', iconName: 'Tablet' as never, summary: 'Touch-friendly medication administration and vitals.' },
      { id: 'male-handoff', label: 'Discharge & Gate', iconName: 'Receipt', summary: 'Billing clearance check and A4 discharge summary.' },
    ],
  },
  {
    id: 'ward_nurse_float',
    label: 'Ward Nurse (Float Pool)',
    shortLabel: 'Float Pool RN',
    portal: 'internal',
    department: 'Multi-Ward Float Pool',
    shiftLabel: 'Float Pool Shift',
    wardScope: 'Multi-Ward Float Pool',
    permissions: ['ward:multi_read', 'ward:multi_mar', 'ward:vitals_write', 'discharge:billing_gate'],
    defaultRouteId: 'float-coverage',
    workspaceTitle: 'Float Pool Multi-Ward Coverage',
    workspaceDescription: 'Authorized multi-ward relief coverage across Male, Female, Maternity, and Pediatric wards.',
    navItems: [
      { id: 'float-coverage', label: 'Bedside MAR', iconName: 'HeartPulse', summary: 'Multi-ward bedside medication and vitals.' },
      { id: 'float-beds', label: 'Ward Bed Matrix', iconName: 'BedDouble', summary: 'Cross-ward census and bed allocation.' },
      { id: 'float-tasks', label: 'Discharge Gate', iconName: 'Receipt', summary: 'Billing clearance and A4 discharge summary.' },
    ],
  },
  {
    id: 'lab_technician',
    label: 'Lab & Radiology Tech',
    shortLabel: 'Lab / Rad Tech',
    portal: 'internal',
    department: 'Pathology & Diagnostic Imaging',
    shiftLabel: 'Diagnostics Shift',
    wardScope: 'Lab & Imaging Wing',
    permissions: ['lab:specimen_barcode', 'lab:results_enter', 'lab:abnormal_flag', 'rad:upload_dicom'],
    defaultRouteId: 'diagnostic-worklist',
    workspaceTitle: 'Laboratory & Radiology Worklist',
    workspaceDescription: 'Print specimen barcode stickers, enter structured lab panels, and upload radiology reports.',
    navItems: [
      { id: 'diagnostic-worklist', label: 'Order Worklist', iconName: 'FlaskConical', summary: 'Incoming STAT and routine lab/imaging requests.' },
      { id: 'radiology-uploads', label: 'Imaging & DICOM', iconName: 'FileText', summary: 'Upload imaging interpretations and PDF/DICOM files.' },
    ],
  },
  {
    id: 'pharmacist',
    label: 'Pharmacist',
    shortLabel: 'Pharmacy',
    portal: 'internal',
    department: 'Clinical Pharmacy & Inventory',
    shiftLabel: 'Dispensary Shift',
    wardScope: 'Main Dispensary',
    permissions: ['rx:dispense_unit', 'rx:allergy_check', 'inventory:fefo_batch'],
    defaultRouteId: 'rx-queue',
    workspaceTitle: 'Clinical Pharmacy & Safety Guardrails',
    workspaceDescription: 'Verify allergies, pediatric weight-dosing, and FEFO expiry before unit-level dispensing.',
    navItems: [
      { id: 'rx-queue', label: 'e-Prescription Queue', iconName: 'Pill', summary: 'Verify allergies, pediatric doses, and dispense units.' },
      { id: 'fefo-stock', label: 'FEFO Batch Stock', iconName: 'ClipboardList', summary: 'Live unit inventory and expired-batch blocks.' },
    ],
  },
  {
    id: 'billing_officer',
    label: 'Billing & Cashier Officer',
    shortLabel: 'Cashier',
    portal: 'internal',
    department: 'Revenue Cycle & Insurance',
    shiftLabel: 'Cashier Shift',
    wardScope: 'Cashier Counters',
    permissions: ['billing:invoice_read', 'billing:copay_split', 'billing:payment_collect', 'billing:receipt_print'],
    defaultRouteId: 'cashier-invoices',
    workspaceTitle: 'Billing & Insurance Co-Pay Cashier',
    workspaceDescription: 'Manage co-pay splits, collect Cash/Mobile Money payments, clear discharges, and print A4 receipts.',
    navItems: [
      { id: 'cashier-invoices', label: 'Active Invoices', iconName: 'Receipt', summary: 'Itemized patient statements and co-pay split.' },
      { id: 'insurance-claims', label: 'Paid & Cleared', iconName: 'ShieldCheck', summary: 'Settled receipts and cleared inpatient holds.' },
    ],
  },
  {
    id: 'management_admin',
    label: 'Management Admin',
    shortLabel: 'Mgmt Admin',
    portal: 'internal',
    department: 'Hospital Operations & Compliance',
    shiftLabel: 'Operations Oversight',
    wardScope: 'Facility-Wide',
    permissions: ['roster:manage', 'specialist_chain:manage', 'audit:read_only'],
    defaultRouteId: 'executive-overview',
    workspaceTitle: 'Operations, Workforce Roster & Audit',
    workspaceDescription: 'Schedule demographic wards, manage on-call priority chains, and review immutable audit logs.',
    navItems: [
      { id: 'executive-overview', label: 'Operations Overview', iconName: 'LayoutDashboard', summary: 'Workforce roster, specialist routing, and audit overview.' },
      { id: 'shift-roster', label: 'Staff & Shift Roster', iconName: 'Users', summary: 'Demographic ward shifts, Float Pool toggles, and night guardrails.' },
      { id: 'rbac-audit', label: 'RBAC & Audit Log', iconName: 'ShieldCheck', summary: 'Immutable security and break-glass audit ledger.' },
    ],
  },
  {
    id: 'patient_portal',
    label: 'Patient Self-Service Portal',
    shortLabel: 'Patient Portal',
    portal: 'public',
    department: 'Public Self-Service',
    shiftLabel: '24/7 Patient Access',
    wardScope: null,
    permissions: ['self:profile_contact', 'self:appointments', 'self:home_vitals', 'self:lab_results', 'self:bills_view'],
    defaultRouteId: 'patient-home',
    workspaceTitle: 'Patient Self-Service Portal',
    workspaceDescription: 'Manage contact info, book appointments, upload pre-admission docs, log home vitals, and download verified PDFs.',
    navItems: [
      { id: 'patient-home', label: 'Profile & Summary', iconName: 'LayoutDashboard', summary: 'Verified hospital record, editable contact info, and overview.' },
      { id: 'patient-visits', label: 'Appointments & Docs', iconName: 'QrCode', summary: 'Book clinic visits, view queue token, and upload pre-admission documents.' },
      { id: 'patient-vitals', label: 'Home Vitals', iconName: 'HeartPulse', summary: 'Log blood pressure, glucose, temperature, and symptoms at home.' },
      { id: 'patient-labs', label: 'Verified Labs', iconName: 'FlaskConical', summary: 'Download verified pathology & diagnostic PDF reports.' },
      { id: 'patient-billing', label: 'Paid Receipts', iconName: 'Receipt', summary: 'View statements and download paid A4 hospital receipts.' },
    ],
  },
];

export function getRoleDefinition(roleId: RoleId): RoleDefinition {
  const found = ROLE_ROUTE_DEFINITIONS.find((role) => role.id === roleId) ?? ROLE_ROUTE_DEFINITIONS[0];
  // Normalize icon name safety
  return {
    ...found,
    navItems: found.navItems.map((item) => ({
      ...item,
      iconName: (item.iconName as string) === 'Tablet' ? 'HeartPulse' : item.iconName,
    })),
  };
}

export function isValidRoleId(value: string | undefined): value is RoleId {
  return ROLE_ROUTE_DEFINITIONS.some((role) => role.id === value);
}

export function normalizeClaimRoleToRoleId(
  rawRole: unknown,
  isFloatNurse?: boolean,
  assignedWardId?: string | null
): RoleId {
  if (typeof rawRole !== 'string') return 'patient_portal';
  const normalized = rawRole.trim().toLowerCase();

  if (isValidRoleId(normalized)) {
    if (normalized === 'ward_nurse_male' && isFloatNurse) return 'ward_nurse_float';
    return normalized;
  }

  switch (normalized) {
    case 'ward_nurse':
    case 'nurse':
      return isFloatNurse ? 'ward_nurse_float' : 'ward_nurse_male';
    case 'doctor':
    case 'opd_doctor':
    case 'physician':
      return 'general_doctor';
    case 'admin':
    case 'management':
    case 'hospital_admin':
      return 'management_admin';
    case 'lab':
    case 'lab_tech':
    case 'radiology':
      return 'lab_technician';
    case 'billing':
    case 'cashier':
      return 'billing_officer';
    case 'patient':
    case 'public':
      return 'patient_portal';
    default:
      if (assignedWardId && isFloatNurse) return 'ward_nurse_float';
      if (assignedWardId) return 'ward_nurse_male';
      return 'patient_portal';
  }
}

export function normalizeAssignedWardLabel(rawWard: unknown): string | null {
  if (typeof rawWard !== 'string' || !rawWard.trim()) return null;
  const trimmed = rawWard.trim();
  const low = trimmed.toLowerCase();
  if (low === 'male_ward' || low === 'ward_male' || low === 'male ward') return 'Male Ward';
  if (low === 'female_ward' || low === 'ward_female' || low === 'female ward') return 'Female Ward';
  if (low === 'maternity' || low === 'obstetrics' || low === 'maternity_ward' || low === 'maternity/obstetrics') {
    return 'Maternity/Obstetrics';
  }
  if (low === 'pediatric' || low === 'nicu' || low === 'pediatric_ward' || low === 'pediatric/nicu') {
    return 'Pediatric/NICU';
  }
  return trimmed;
}

export type RoleId =
  | 'receptionist'
  | 'triage_nurse'
  | 'general_doctor'
  | 'specialist'
  | 'ward_nurse_male'
  | 'ward_nurse_float'
  | 'lab_technician'
  | 'pharmacist'
  | 'billing_officer'
  | 'management_admin'
  | 'patient_portal';

export type PortalType = 'internal' | 'public';

export type ThemeMode = 'light' | 'dark';

export type SyncState = 'online' | 'offline';

export type SemanticBadgeTone = 'success' | 'warning' | 'danger' | 'info';

export interface RoleNavItem {
  id: string;
  label: string;
  iconName:
    | 'LayoutDashboard'
    | 'UserPlus'
    | 'Users'
    | 'CalendarClock'
    | 'Activity'
    | 'HeartPulse'
    | 'Stethoscope'
    | 'ClipboardList'
    | 'BedDouble'
    | 'FlaskConical'
    | 'Pill'
    | 'Receipt'
    | 'ShieldCheck'
    | 'Building2'
    | 'FileText'
    | 'BellRing'
    | 'QrCode'
    | 'UserCheck';
  badgeCount?: number;
  badgeTone?: SemanticBadgeTone;
  summary: string;
}

export interface RoleDefinition {
  id: RoleId;
  label: string;
  shortLabel: string;
  portal: PortalType;
  department: string;
  shiftLabel: string;
  wardScope: string | null;
  permissions: string[];
  defaultRouteId: string;
  workspaceTitle: string;
  workspaceDescription: string;
  navItems: RoleNavItem[];
}

export interface FirebaseAuthClaims {
  role?: string;
  assigned_ward_id?: string | null;
  is_float_nurse?: boolean;
  shift_start?: string | null;
  shift_end?: string | null;
  mrn?: string | null;
  staff_id?: string | null;
  employee_code?: string | null;
  full_name?: string | null;
  [key: string]: unknown;
}

export interface AuthenticatedSession {
  tokenId: string;
  uid: string;
  sub: string;
  displayName: string;
  email: string | null;
  phoneNumber: string | null;
  roleId: RoleId;
  roleLabel: string;
  portal: PortalType;
  department: string;
  shiftLabel: string;
  wardScope: string | null;
  assignedWardId: string | null;
  isFloatNurse: boolean;
  shiftStart: string | null;
  shiftEnd: string | null;
  mrn: string | null;
  permissions: string[];
  issuedAt: string;
  expiresAt: string;
  authenticated: boolean;
  rawClaims: FirebaseAuthClaims;
}

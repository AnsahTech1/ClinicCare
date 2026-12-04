/**
 * Security Rules Verification Spec (Phase 0 TDD)
 * Documents expected PERMISSION_DENIED outcomes for the 12 adversarial payloads
 * against firestore.rules when evaluated with @firebase/rules-unit-testing.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated profile create',
    operation: 'create',
    path: '/users/userA',
    auth: null,
    payload: { uid: 'userA', displayName: 'Intruder' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified admin email spoof',
    operation: 'create',
    path: '/staff_roles/userA',
    auth: { uid: 'userA', email: 'agborkaphilomina@gmail.com', email_verified: false },
    payload: { uid: 'userA', role: 'OPD_SUPERVISOR', departmentId: 'DEPT-GM' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'UID spoofing on profile create',
    operation: 'create',
    path: '/users/userA',
    auth: { uid: 'userB', email_verified: true },
    payload: { uid: 'userA', displayName: 'Spoofer', activeShiftId: 'SHIFT-AM-01', activeDepartmentId: 'DEPT-GM' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow field injection on /users',
    operation: 'create',
    path: '/users/userA',
    auth: { uid: 'userA', email_verified: true },
    payload: {
      uid: 'userA',
      displayName: 'User A',
      activeShiftId: 'SHIFT-AM-01',
      activeDepartmentId: 'DEPT-GM',
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Non-admin self-assignment in /staff_roles',
    operation: 'create',
    path: '/staff_roles/userB',
    auth: { uid: 'userB', email: 'staff@example.com', email_verified: true },
    payload: { uid: 'userB', role: 'OPD_SUPERVISOR', departmentId: 'DEPT-GM' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Cross-user PII get on /users/userA/private/info',
    operation: 'get',
    path: '/users/userA/private/info',
    auth: { uid: 'userB', email: 'staff@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Cross-user PII list on /users/userA/private',
    operation: 'list',
    path: '/users/userA/private',
    auth: { uid: 'userB', email: 'staff@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Path variable ID poisoning',
    operation: 'create',
    path: '/users/invalid$doc!id',
    auth: { uid: 'invalid$doc!id', email_verified: true },
    payload: { uid: 'invalid$doc!id', displayName: 'Bad ID', activeShiftId: 'S1', activeDepartmentId: 'D1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Value size poisoning on displayName',
    operation: 'update',
    path: '/users/userA',
    auth: { uid: 'userA', email_verified: true },
    payload: { displayName: 'X'.repeat(250) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Immortal createdAt tampering',
    operation: 'update',
    path: '/users/userA',
    auth: { uid: 'userA', email_verified: true },
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Client-forged timestamp on create',
    operation: 'create',
    path: '/users/userA',
    auth: { uid: 'userA', email_verified: true },
    payload: { uid: 'userA', displayName: 'User A', createdAt: '1999-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Blanket collection list on /users',
    operation: 'list',
    path: '/users',
    auth: { uid: 'userB', email: 'staff@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
];

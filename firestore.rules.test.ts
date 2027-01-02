/**
 * Phase 0 Security Rules Verification Suite (Dirty Dozen Reference Spec)
 *
 * Documents and verifies the 12 adversarial payloads against LineCheck Firestore Security Rules.
 * Run with @firebase/rules-unit-testing against a local Firestore emulator when executing live rule tests.
 */

export interface SecurityTestCase {
  id: string;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  actor: 'anonymous' | 'userA_verified' | 'user_admin_verified' | 'founder_unverified' | 'founder_verified';
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED' | 'ALLOW';
}

export const DIRTY_DOZEN_SECURITY_CASES: SecurityTestCase[] = [
  {
    id: 'DD-01',
    name: 'Identity Spoofing on Checklist Create',
    collection: 'checklists/chk-spoof',
    operation: 'create',
    actor: 'userA_verified',
    payload: { ownerId: 'userB_uid', title: 'Spoofed List' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Cross-User Private Checklist Read',
    collection: 'checklists/chk-userB',
    operation: 'get',
    actor: 'userA_verified',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    name: 'Unscoped Checklists List Scraping',
    collection: 'checklists',
    operation: 'list',
    actor: 'userA_verified',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'Shadow Field Injection on Checklist Create',
    collection: 'checklists/chk-ghost',
    operation: 'create',
    actor: 'userA_verified',
    payload: { ownerId: 'userA_uid', title: 'Valid', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    name: 'Immutable ownerId/createdAt Mutation on Update',
    collection: 'checklists/chk-userA',
    operation: 'update',
    actor: 'userA_verified',
    payload: { ownerId: 'userB_uid' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    name: 'Value Poisoning on Allowed Update Field',
    collection: 'checklists/chk-userA',
    operation: 'update',
    actor: 'userA_verified',
    payload: { title: 'A'.repeat(2000) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    name: 'Unbounded Array Exhaustion (> 20 items)',
    collection: 'checklists/chk-huge',
    operation: 'create',
    actor: 'userA_verified',
    payload: { ownerId: 'userA_uid', items: Array.from({ length: 25 }, () => ({ id: 'x' })) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    name: 'Unverified Email Spoofing Founder Access',
    collection: 'clients',
    operation: 'list',
    actor: 'founder_unverified',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    name: 'Self-Assigned Privilege Escalation in admins',
    collection: 'admins/userA_uid',
    operation: 'create',
    actor: 'userA_verified',
    payload: { email: 'attacker@example.com', role: 'founder' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    name: 'Non-Founder PII Read on Triage Inquiries & Church Profiles',
    collection: 'churchProfiles/LC-001',
    operation: 'get',
    actor: 'userA_verified',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Oversized Document ID Poisoning',
    collection: `triageInquiries/${'x'.repeat(200)}`,
    operation: 'create',
    actor: 'anonymous',
    payload: { churchName: 'Test Church' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    name: 'Forged Client Timestamp on Public Intake',
    collection: 'triageInquiries/inq-forged',
    operation: 'create',
    actor: 'anonymous',
    payload: { churchName: 'Test Church', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-13',
    name: 'Delegated User Admin Blocked from Deleting Operational Records',
    collection: 'churchProfiles/LC-001',
    operation: 'delete',
    actor: 'user_admin_verified',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-14',
    name: 'Delegated User Admin Blocked from Standalone Public Portfolio Delete',
    collection: 'publicPortfolio/cs-live',
    operation: 'delete',
    actor: 'user_admin_verified',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-15',
    name: 'Cross-User Workspace File Existence Probe Denied',
    collection: 'workspaceFiles/userB_uid_drive123',
    operation: 'get',
    actor: 'userA_verified',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-16',
    name: 'Own Missing Workspace File Pre-Write Check Allowed',
    collection: 'workspaceFiles/userA_uid_newdrive123',
    operation: 'get',
    actor: 'userA_verified',
    expected: 'ALLOW',
  },
];

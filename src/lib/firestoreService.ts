import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  AdminAccountRecord,
  ChurchProfile,
  ClientEngagement,
  DisplayPermission,
  FridayException,
  GovernanceDecision,
  MonthlySyncNote,
  OutcomeMetric,
  PortfolioCaseStudy,
  ProjectMilestone,
  ReferralRecord,
  ReleaseAuthorization,
  SaasEntry,
  SavedChecklist,
  TriageInquiry,
} from '../types/linecheck';
import {
  INITIAL_CHECKLISTS,
  INITIAL_CHURCH_PROFILES,
  INITIAL_CLIENTS,
  INITIAL_FRIDAY_EXCEPTIONS,
  INITIAL_MILESTONES,
  INITIAL_PORTFOLIO,
  INITIAL_REFERRALS,
  INITIAL_SAAS_REGISTER,
  INITIAL_SYNC_NOTES,
} from '../data/seedData';

// ============================================================================
// Defensive Sanitization Helpers (Synchronized with firebase-blueprint.json)
// ============================================================================

function clip(val: string | undefined | null, maxLen: number): string {
  return (val ?? '').trim().slice(0, maxLen);
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

function safeId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  return cleaned.length > 0 ? cleaned : makeDocId(fallbackPrefix);
}

function nonNeg(val: number): number {
  return Number.isFinite(val) && val >= 0 ? val : 0;
}

function sanitizeMetrics(metrics: [OutcomeMetric, OutcomeMetric, OutcomeMetric]): OutcomeMetric[] {
  return metrics.slice(0, 3).map((m) => ({
    value: clip(m.value, 40) || '—',
    label: clip(m.label, 80) || 'Outcome',
    source: clip(m.source, 100) || 'LineCheck record',
  }));
}

function buildPublicProjection(study: PortfolioCaseStudy) {
  const safePermission: DisplayPermission = study.releaseSigned
    ? study.displayPermission
    : 'Anonymized Only';
  const canShowRealName =
    study.releaseSigned &&
    (safePermission === 'Named + City' ||
      safePermission === 'Named + Logo + Quote');
  const canShowQuote =
    study.releaseSigned && safePermission === 'Named + Logo + Quote';
  const effectivePublished =
    safePermission === 'Private Reference Calls Only' ? false : Boolean(study.publishedOnWeb);

  const displayLabel = canShowRealName
    ? clip(study.actualChurchName || study.anonymizedLabel, 160)
    : clip(study.anonymizedLabel || 'Middle Tennessee Church', 160);

  return {
    portfolioId: clip(study.portfolioId, 40) || 'LC-001',
    displayLabel,
    countyCityState: clip(study.countyCityState, 100),
    attendanceCampuses: clip(study.attendanceCampuses, 120),
    serviceTier: study.serviceTier,
    timeframe: clip(study.timeframe, 60),
    publishedOnWeb: effectivePublished,
    isSample: Boolean(study.isSample),
    headline: clip(study.headline, 240) || 'Church Technology Stewardship Outcome',
    beforeSundayRisk: clip(study.beforeSundayRisk, 500),
    beforeStewardshipRisk: clip(study.beforeStewardshipRisk, 500),
    beforeGovernanceRisk: clip(study.beforeGovernanceRisk, 500),
    deliverables: study.deliverables.slice(0, 10).map((d) => clip(d, 240)).filter(Boolean),
    metrics: sanitizeMetrics(study.metrics),
    platformsCovered: study.platformsCovered.slice(0, 15).map((p) => clip(p, 60)).filter(Boolean),
    approvedQuote: canShowQuote ? clip(study.approvedQuote, 600) : '',
    approvedAttribution: canShowQuote ? clip(study.approvedAttribution, 140) : '',
  };
}

function buildPortfolioRecordPayload(study: PortfolioCaseStudy) {
  const safePermission: DisplayPermission = study.releaseSigned
    ? study.displayPermission
    : 'Anonymized Only';
  const isPrivateRefOnly = safePermission === 'Private Reference Calls Only';
  const effectivePublished = isPrivateRefOnly ? false : Boolean(study.publishedOnWeb);
  return {
    portfolioId: clip(study.portfolioId, 40) || 'LC-001',
    actualChurchName: clip(study.actualChurchName, 160),
    anonymizedLabel: clip(study.anonymizedLabel, 160) || 'Middle Tennessee Church',
    countyCityState: clip(study.countyCityState, 100),
    attendanceCampuses: clip(study.attendanceCampuses, 120),
    serviceTier: study.serviceTier,
    engagementStatus: study.engagementStatus,
    timeframe: clip(study.timeframe, 60),
    referralSource: clip(study.referralSource, 160),
    releaseSigned: Boolean(study.releaseSigned),
    displayPermission: safePermission,
    publishedOnWeb: effectivePublished,
    isSample: Boolean(study.isSample),
    headline: clip(study.headline, 240) || 'Church Technology Stewardship Outcome',
    beforeSundayRisk: clip(study.beforeSundayRisk, 500),
    beforeStewardshipRisk: clip(study.beforeStewardshipRisk, 500),
    beforeGovernanceRisk: clip(study.beforeGovernanceRisk, 500),
    deliverables: study.deliverables.slice(0, 10).map((d) => clip(d, 240)).filter(Boolean),
    metrics: sanitizeMetrics(study.metrics),
    platformsCovered: study.platformsCovered.slice(0, 15).map((p) => clip(p, 60)).filter(Boolean),
    approvedQuote: clip(study.approvedQuote, 600),
    approvedAttribution: clip(study.approvedAttribution, 140),
  };
}

// ============================================================================
// 1. Checklists (Private Per-User Real-Time Sync)
// ============================================================================

export function subscribeUserChecklists(
  uid: string,
  onData: (lists: SavedChecklist[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'checklists';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const lists: SavedChecklist[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          title: String(d.title ?? ''),
          category: d.category ?? 'Custom',
          cadence: String(d.cadence ?? ''),
          campusTag: String(d.campusTag ?? ''),
          notes: String(d.notes ?? ''),
          updatedAt: String(d.updatedAtLabel ?? ''),
          items: Array.isArray(d.items) ? d.items : [],
        };
      });
      lists.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      onData(lists);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createChecklistDoc(
  uid: string,
  draft: Omit<SavedChecklist, 'id' | 'updatedAt'>
): Promise<string> {
  const id = makeDocId('chk');
  const path = `checklists/${id}`;
  const today = new Date().toISOString().slice(0, 10);
  try {
    await setDoc(doc(db, 'checklists', id), {
      ownerId: uid,
      title: clip(draft.title, 140) || 'Untitled Checklist',
      category: draft.category,
      cadence: clip(draft.cadence, 80),
      campusTag: clip(draft.campusTag, 80),
      notes: clip(draft.notes, 600),
      updatedAtLabel: today,
      items: draft.items.slice(0, 20).map((item) => ({
        id: safeId(item.id, 'item'),
        label: clip(item.label, 240),
        completed: Boolean(item.completed),
        ...(item.owner ? { owner: clip(item.owner, 60) } : {}),
      })),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateChecklistDoc(updated: SavedChecklist): Promise<void> {
  const path = `checklists/${updated.id}`;
  const today = new Date().toISOString().slice(0, 10);
  try {
    await updateDoc(doc(db, 'checklists', updated.id), {
      title: clip(updated.title, 140) || 'Untitled Checklist',
      category: updated.category,
      cadence: clip(updated.cadence, 80),
      campusTag: clip(updated.campusTag, 80),
      notes: clip(updated.notes, 600),
      updatedAtLabel: today,
      items: updated.items.slice(0, 20).map((item) => ({
        id: safeId(item.id, 'item'),
        label: clip(item.label, 240),
        completed: Boolean(item.completed),
        ...(item.owner ? { owner: clip(item.owner, 60) } : {}),
      })),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteChecklistDoc(id: string): Promise<void> {
  const path = `checklists/${id}`;
  try {
    await deleteDoc(doc(db, 'checklists', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// 2. Public Portfolio & Founder Portfolio Records (Split Privacy Model)
// ============================================================================

export async function fetchPublicPortfolio(): Promise<PortfolioCaseStudy[]> {
  const path = 'publicPortfolio';
  try {
    const q = query(collection(db, path), where('publishedOnWeb', '==', true), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      const rawMetrics = Array.isArray(d.metrics) ? d.metrics : [];
      const metrics: [OutcomeMetric, OutcomeMetric, OutcomeMetric] = [
        rawMetrics[0] ?? { value: '—', label: 'Outcome 1', source: 'LineCheck' },
        rawMetrics[1] ?? { value: '—', label: 'Outcome 2', source: 'LineCheck' },
        rawMetrics[2] ?? { value: '—', label: 'Outcome 3', source: 'LineCheck' },
      ];
      const hasQuote = Boolean(d.approvedQuote && String(d.approvedQuote).trim().length > 0);
      return {
        id: docSnap.id,
        portfolioId: String(d.portfolioId ?? ''),
        actualChurchName: String(d.displayLabel ?? ''),
        anonymizedLabel: String(d.displayLabel ?? ''),
        countyCityState: String(d.countyCityState ?? ''),
        attendanceCampuses: String(d.attendanceCampuses ?? ''),
        serviceTier: d.serviceTier ?? '14-Day Tech Soundcheck',
        engagementStatus: 'Completed',
        timeframe: String(d.timeframe ?? ''),
        referralSource: '',
        releaseSigned: hasQuote,
        displayPermission: hasQuote ? 'Named + Logo + Quote' : 'Anonymized Only',
        publishedOnWeb: Boolean(d.publishedOnWeb),
        isSample: Boolean(d.isSample),
        headline: String(d.headline ?? ''),
        beforeSundayRisk: String(d.beforeSundayRisk ?? ''),
        beforeStewardshipRisk: String(d.beforeStewardshipRisk ?? ''),
        beforeGovernanceRisk: String(d.beforeGovernanceRisk ?? ''),
        deliverables: Array.isArray(d.deliverables) ? d.deliverables : [],
        metrics,
        platformsCovered: Array.isArray(d.platformsCovered) ? d.platformsCovered : [],
        approvedQuote: String(d.approvedQuote ?? ''),
        approvedAttribution: String(d.approvedAttribution ?? ''),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchFounderPortfolio(): Promise<PortfolioCaseStudy[]> {
  const path = 'portfolioRecords';
  try {
    const snap = await getDocs(query(collection(db, path), limit(50)));
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      const rawMetrics = Array.isArray(d.metrics) ? d.metrics : [];
      const metrics: [OutcomeMetric, OutcomeMetric, OutcomeMetric] = [
        rawMetrics[0] ?? { value: '—', label: 'Outcome 1', source: 'LineCheck' },
        rawMetrics[1] ?? { value: '—', label: 'Outcome 2', source: 'LineCheck' },
        rawMetrics[2] ?? { value: '—', label: 'Outcome 3', source: 'LineCheck' },
      ];
      return {
        id: docSnap.id,
        portfolioId: String(d.portfolioId ?? ''),
        actualChurchName: String(d.actualChurchName ?? ''),
        anonymizedLabel: String(d.anonymizedLabel ?? ''),
        countyCityState: String(d.countyCityState ?? ''),
        attendanceCampuses: String(d.attendanceCampuses ?? ''),
        serviceTier: d.serviceTier ?? '14-Day Tech Soundcheck',
        engagementStatus: d.engagementStatus ?? 'Committed',
        timeframe: String(d.timeframe ?? ''),
        referralSource: String(d.referralSource ?? ''),
        releaseSigned: Boolean(d.releaseSigned),
        displayPermission: d.displayPermission ?? 'Anonymized Only',
        publishedOnWeb: Boolean(d.publishedOnWeb),
        isSample: Boolean(d.isSample),
        headline: String(d.headline ?? ''),
        beforeSundayRisk: String(d.beforeSundayRisk ?? ''),
        beforeStewardshipRisk: String(d.beforeStewardshipRisk ?? ''),
        beforeGovernanceRisk: String(d.beforeGovernanceRisk ?? ''),
        deliverables: Array.isArray(d.deliverables) ? d.deliverables : [],
        metrics,
        platformsCovered: Array.isArray(d.platformsCovered) ? d.platformsCovered : [],
        approvedQuote: String(d.approvedQuote ?? ''),
        approvedAttribution: String(d.approvedAttribution ?? ''),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveFounderCaseStudy(
  study: PortfolioCaseStudy,
  isExisting: boolean
): Promise<PortfolioCaseStudy> {
  const id = safeId(study.id, 'cs');
  const path = `portfolioRecords/${id}`;
  const internalData = buildPortfolioRecordPayload(study);
  const publicData = buildPublicProjection(study);

  try {
    const batch = writeBatch(db);
    const internalRef = doc(db, 'portfolioRecords', id);
    const publicRef = doc(db, 'publicPortfolio', id);

    if (isExisting) {
      batch.update(internalRef, {
        ...internalData,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(internalRef, {
        ...internalData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (internalData.publishedOnWeb) {
      const existingPub = await getDoc(publicRef);
      if (existingPub.exists()) {
        batch.update(publicRef, {
          ...publicData,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(publicRef, {
          ...publicData,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      batch.delete(publicRef);
    }

    await batch.commit();
    return {
      ...study,
      id,
      displayPermission: internalData.displayPermission,
      publishedOnWeb: internalData.publishedOnWeb,
    };
  } catch (error) {
    handleFirestoreError(
      error,
      isExisting ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function deleteFounderCaseStudy(id: string): Promise<void> {
  const path = `portfolioRecords/${id}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'portfolioRecords', id));
    batch.delete(doc(db, 'publicPortfolio', id));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function importFounderPortfolioBatch(
  studies: PortfolioCaseStudy[]
): Promise<PortfolioCaseStudy[]> {
  const saved: PortfolioCaseStudy[] = [];
  for (const item of studies.slice(0, 20)) {
    const id = safeId(item.id || item.portfolioId, 'cs');
    const existingSnap = await getDoc(doc(db, 'portfolioRecords', id));
    const result = await saveFounderCaseStudy({ ...item, id }, existingSnap.exists());
    saved.push(result);
  }
  return saved;
}

// ============================================================================
// 3. Public Write-Only Intake (Triage Inquiries & Release Authorizations)
// ============================================================================

export async function submitPublicTriageInquiry(
  inquiry: Omit<TriageInquiry, 'id' | 'submittedAt'>
): Promise<TriageInquiry> {
  const id = makeDocId('inq');
  const path = `triageInquiries/${id}`;
  const submittedAtLabel = new Date().toLocaleDateString('en-US');
  try {
    await setDoc(doc(db, 'triageInquiries', id), {
      submittedAtLabel,
      churchName: clip(inquiry.churchName, 160),
      leaderName: clip(inquiry.leaderName, 120),
      role: clip(inquiry.role, 100),
      email: clip(inquiry.email, 160),
      weeklyAttendance: clip(inquiry.weeklyAttendance, 60),
      interest: inquiry.interest,
      referredBy: clip(inquiry.referredBy, 140),
      primaryPainPoint: clip(inquiry.primaryPainPoint, 1000),
      createdAt: serverTimestamp(),
    });
    return {
      ...inquiry,
      id,
      submittedAt: submittedAtLabel,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function submitPublicReleaseAuthorization(
  release: Omit<ReleaseAuthorization, 'id' | 'submittedAt'>
): Promise<ReleaseAuthorization> {
  const id = makeDocId('rel');
  const path = `releaseAuthorizations/${id}`;
  const submittedAtLabel = new Date().toISOString();
  try {
    await setDoc(doc(db, 'releaseAuthorizations', id), {
      submittedAtLabel,
      churchName: clip(release.churchName, 160),
      cityCountyState: clip(release.cityCountyState, 120),
      leaderNameTitle: clip(release.leaderNameTitle, 140),
      engagementType: release.engagementType,
      optionAAnonymized: Boolean(release.optionAAnonymized),
      optionBNamedCity: Boolean(release.optionBNamedCity),
      optionCLogoDisplay: Boolean(release.optionCLogoDisplay),
      optionDApprovedQuote: Boolean(release.optionDApprovedQuote),
      optionEPrivateRefCalls: Boolean(release.optionEPrivateRefCalls),
      approvedQuoteText: clip(release.approvedQuoteText, 800),
      approvedAttribution: clip(release.approvedAttribution, 160),
      signatureName: clip(release.signatureName, 140),
      authorizationDate: clip(release.authorizationDate, 32),
      createdAt: serverTimestamp(),
    });
    return {
      ...release,
      id,
      submittedAt: submittedAtLabel,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// ============================================================================
// 4. Founder Operations Hub (Strictly Founder-Only)
// ============================================================================

export interface FounderOperationsSnapshot {
  clients: ClientEngagement[];
  profiles: ChurchProfile[];
  saasEntries: SaasEntry[];
  milestones: ProjectMilestone[];
  syncNotes: MonthlySyncNote[];
  exceptions: FridayException[];
  referrals: ReferralRecord[];
  inquiries: TriageInquiry[];
  releases: ReleaseAuthorization[];
  seeded: boolean;
}

export async function fetchFounderOperationsData(): Promise<FounderOperationsSnapshot> {
  try {
    const [
      clientsSnap,
      profilesSnap,
      saasSnap,
      milestonesSnap,
      syncsSnap,
      exceptionsSnap,
      referralsSnap,
      inquiriesSnap,
      releasesSnap,
      seedSnap,
    ] = await Promise.all([
      getDocs(query(collection(db, 'clients'), limit(100))),
      getDocs(query(collection(db, 'churchProfiles'), limit(100))),
      getDocs(query(collection(db, 'saasEntries'), limit(100))),
      getDocs(query(collection(db, 'milestones'), limit(100))),
      getDocs(query(collection(db, 'syncNotes'), limit(100))),
      getDocs(query(collection(db, 'fridayExceptions'), limit(100))),
      getDocs(query(collection(db, 'referrals'), limit(100))),
      getDocs(query(collection(db, 'triageInquiries'), limit(100))),
      getDocs(query(collection(db, 'releaseAuthorizations'), limit(100))),
      getDoc(doc(db, 'meta', 'seedStatus')),
    ]);

    return {
      clients: clientsSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ClientEngagement, 'id'>),
      })),
      profiles: profilesSnap.docs.map((d) => d.data() as ChurchProfile),
      saasEntries: saasSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<SaasEntry, 'id'>),
      })),
      milestones: milestonesSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ProjectMilestone, 'id'>),
      })),
      syncNotes: syncsSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<MonthlySyncNote, 'id'>),
      })),
      exceptions: exceptionsSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<FridayException, 'id'>),
      })),
      referrals: referralsSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ReferralRecord, 'id'>),
      })),
      inquiries: inquiriesSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          submittedAt: String(data.submittedAtLabel ?? ''),
          churchName: String(data.churchName ?? ''),
          leaderName: String(data.leaderName ?? ''),
          role: String(data.role ?? ''),
          email: String(data.email ?? ''),
          weeklyAttendance: String(data.weeklyAttendance ?? ''),
          interest: data.interest ?? '14-Day Tech Soundcheck',
          referredBy: String(data.referredBy ?? ''),
          primaryPainPoint: String(data.primaryPainPoint ?? ''),
        };
      }),
      releases: releasesSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          submittedAt: String(data.submittedAtLabel ?? ''),
          churchName: String(data.churchName ?? ''),
          cityCountyState: String(data.cityCountyState ?? ''),
          leaderNameTitle: String(data.leaderNameTitle ?? ''),
          engagementType: data.engagementType ?? '14-Day Tech Soundcheck',
          optionAAnonymized: Boolean(data.optionAAnonymized),
          optionBNamedCity: Boolean(data.optionBNamedCity),
          optionCLogoDisplay: Boolean(data.optionCLogoDisplay),
          optionDApprovedQuote: Boolean(data.optionDApprovedQuote),
          optionEPrivateRefCalls: Boolean(data.optionEPrivateRefCalls),
          approvedQuoteText: String(data.approvedQuoteText ?? ''),
          approvedAttribution: String(data.approvedAttribution ?? ''),
          signatureName: String(data.signatureName ?? ''),
          authorizationDate: String(data.authorizationDate ?? ''),
        };
      }),
      seeded: seedSnap.exists() && Boolean(seedSnap.data()?.seeded),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'founderOperations');
  }
}

export async function createClientWithProfile(
  client: Omit<ClientEngagement, 'id'>
): Promise<{ client: ClientEngagement; profile: ChurchProfile }> {
  const id = makeDocId('cli');
  const clientId = safeId(client.clientId, 'LC').slice(0, 32);
  const path = `clients/${id}`;
  const today = new Date().toLocaleDateString('en-US');

  const profile: ChurchProfile = {
    clientId,
    churchName: clip(client.churchName, 160),
    legalEntityName: clip(`${client.churchName}, Inc.`, 180),
    einLastFour: 'XX-XXX0000',
    campusAddress: clip(client.cityState, 200),
    weeklyAttendance: clip(client.weeklyAttendance, 100),
    serviceTimes: 'Pending Discovery Walkthrough',
    highAttendanceDates: 'Easter, VBS, Christmas Eve',
    primaryDomain: 'Pending Discovery',
    emailPlatform: 'Microsoft 365 / Google Workspace',
    dnsProvider: 'Cloudflare (Recommended)',
    primaryIsp: 'Pending Invoice Audit',
    secondaryFailover: 'Pending Discovery',
    failoverLastTested: 'Pending',
    coreFirewall: 'Pending Campus Walkthrough',
    closetLocation: 'Pending Walkthrough',
    upsBackup: 'Pending Verification',
    chmsApp: 'Pending Audit',
    checkinStations: 'Pending Walkthrough',
    spareKitLocation: 'Establishing in Phase 2',
    productionRig: 'Pending Walkthrough',
    mfaEnforced: 'In Progress',
    spfStatus: 'Pending',
    dkimStatus: 'Pending',
    dmarcPolicy: 'Pending',
    backupTarget: 'Pending Audit',
    lastRestoreTest: 'Pending',
    lastUpdated: today,
    contacts: [
      {
        id: makeDocId('c'),
        role: 'Executive Sponsor',
        name: clip(client.primarySponsor, 140),
        email: 'Pending',
        phone: 'Pending',
        authority: 'Primary approver for SOWs & roadmaps',
      },
    ],
    vlans: [
      {
        vlanId: '10',
        purpose: 'Staff & Church Office',
        subnet: '192.168.10.0/24',
        ssid: 'Church-Staff',
        policyNotes: 'Planned segmentation standard',
      },
      {
        vlanId: '20',
        purpose: 'Kids Check-In (Priority)',
        subnet: '192.168.20.0/24',
        ssid: 'Church-CheckIn',
        policyNotes: 'Hidden SSID; static DHCP for Brother printers',
      },
    ],
    decisions: [
      {
        id: makeDocId('d'),
        date: today,
        decision: `Initiated ${client.serviceTier} (${client.sowId})`,
        approvedBy: clip(client.primarySponsor, 140),
        budgetImpact: `$${nonNeg(client.signedSowValue).toLocaleString()} SOW`,
      },
    ],
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'clients', id), {
      clientId,
      churchName: clip(client.churchName, 160),
      cityState: clip(client.cityState, 100),
      weeklyAttendance: clip(client.weeklyAttendance, 80),
      status: client.status,
      serviceTier: client.serviceTier,
      sowId: clip(client.sowId, 40),
      monthlyMrr: nonNeg(client.monthlyMrr),
      signedSowValue: nonNeg(client.signedSowValue),
      totalCollected: nonNeg(client.totalCollected),
      unpaidAr: nonNeg(client.unpaidAr),
      openFollowUps: Math.trunc(nonNeg(client.openFollowUps)),
      health: client.health,
      primarySponsor: clip(client.primarySponsor, 140),
      termSummary: clip(client.termSummary, 200),
      nextAction: clip(client.nextAction, 300),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'churchProfiles', clientId), {
      ...profile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { client: { ...client, id, clientId }, profile };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateClientDoc(updated: ClientEngagement): Promise<void> {
  const path = `clients/${updated.id}`;
  try {
    await updateDoc(doc(db, 'clients', updated.id), {
      churchName: clip(updated.churchName, 160),
      cityState: clip(updated.cityState, 100),
      weeklyAttendance: clip(updated.weeklyAttendance, 80),
      status: updated.status,
      serviceTier: updated.serviceTier,
      sowId: clip(updated.sowId, 40),
      monthlyMrr: nonNeg(updated.monthlyMrr),
      signedSowValue: nonNeg(updated.signedSowValue),
      totalCollected: nonNeg(updated.totalCollected),
      unpaidAr: nonNeg(updated.unpaidAr),
      openFollowUps: Math.trunc(nonNeg(updated.openFollowUps)),
      health: updated.health,
      primarySponsor: clip(updated.primarySponsor, 140),
      termSummary: clip(updated.termSummary, 200),
      nextAction: clip(updated.nextAction, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function appendGovernanceDecisionDoc(
  profile: ChurchProfile,
  decision: Omit<GovernanceDecision, 'id'>
): Promise<GovernanceDecision> {
  const created: GovernanceDecision = {
    id: makeDocId('dec'),
    date: clip(decision.date, 40),
    decision: clip(decision.decision, 240),
    approvedBy: clip(decision.approvedBy, 240),
    budgetImpact: clip(decision.budgetImpact, 240),
  };
  const nextDecisions = [created, ...profile.decisions].slice(0, 12);
  const path = `churchProfiles/${profile.clientId}`;
  try {
    await updateDoc(doc(db, 'churchProfiles', profile.clientId), {
      decisions: nextDecisions,
      lastUpdated: new Date().toLocaleDateString('en-US'),
      updatedAt: serverTimestamp(),
    });
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createSaasDoc(entry: Omit<SaasEntry, 'id'>): Promise<SaasEntry> {
  const id = makeDocId('saas');
  const path = `saasEntries/${id}`;
  try {
    await setDoc(doc(db, 'saasEntries', id), {
      clientId: safeId(entry.clientId, 'LC').slice(0, 32),
      platform: clip(entry.platform, 160),
      category: clip(entry.category, 80),
      legalOwner: clip(entry.legalOwner, 160),
      adminCustodians: clip(entry.adminCustodians, 120),
      mfaEnforced: entry.mfaEnforced,
      nonprofitGrant: clip(entry.nonprofitGrant, 80),
      seatsPlan: clip(entry.seatsPlan, 80),
      monthlyCost: nonNeg(entry.monthlyCost),
      renewalCycle: clip(entry.renewalCycle, 40),
      integrations: clip(entry.integrations, 200),
      vaultRef: clip(entry.vaultRef, 160),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { ...entry, id };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSaasMfaDoc(id: string, nextMfa: 'Yes' | 'No' | 'N/A'): Promise<void> {
  const path = `saasEntries/${id}`;
  try {
    await updateDoc(doc(db, 'saasEntries', id), {
      mfaEnforced: nextMfa,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSaasDoc(id: string): Promise<void> {
  const path = `saasEntries/${id}`;
  try {
    await deleteDoc(doc(db, 'saasEntries', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateMilestoneDoc(
  id: string,
  status: ProjectMilestone['status'],
  signOffDate: string
): Promise<void> {
  const path = `milestones/${id}`;
  try {
    await updateDoc(doc(db, 'milestones', id), {
      status,
      signOffDate: clip(signOffDate, 32),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createSyncNoteDoc(
  note: Omit<MonthlySyncNote, 'id'>
): Promise<MonthlySyncNote> {
  const id = makeDocId('sync');
  const path = `syncNotes/${id}`;
  try {
    await setDoc(doc(db, 'syncNotes', id), {
      clientId: safeId(note.clientId, 'LC').slice(0, 32),
      date: clip(note.date, 32),
      attendees: clip(note.attendees, 200),
      sundayHealthRecap: clip(note.sundayHealthRecap, 500),
      roadmapUpdates: note.roadmapUpdates.slice(0, 15).map((u) => clip(u, 240)),
      upcomingLookahead: clip(note.upcomingLookahead, 300),
      actionItems: note.actionItems.slice(0, 20).map((a) => clip(a, 240)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { ...note, id };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createExceptionDoc(
  exc: Omit<FridayException, 'id'>
): Promise<FridayException> {
  const id = makeDocId('exc');
  const path = `fridayExceptions/${id}`;
  try {
    await setDoc(doc(db, 'fridayExceptions', id), {
      clientId: safeId(exc.clientId, 'LC').slice(0, 32),
      date: clip(exc.date, 32),
      systemChannel: clip(exc.systemChannel, 140),
      issueObserved: clip(exc.issueObserved, 400),
      resolution: clip(exc.resolution, 400),
      status: exc.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { ...exc, id };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateExceptionStatusDoc(
  id: string,
  status: FridayException['status']
): Promise<void> {
  const path = `fridayExceptions/${id}`;
  try {
    await updateDoc(doc(db, 'fridayExceptions', id), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createReferralDoc(
  ref: Omit<ReferralRecord, 'id'>
): Promise<ReferralRecord> {
  const id = makeDocId('ref');
  const path = `referrals/${id}`;
  try {
    await setDoc(doc(db, 'referrals', id), {
      dateLogged: clip(ref.dateLogged, 32),
      referringPastor: clip(ref.referringPastor, 120),
      referringChurch: clip(ref.referringChurch, 160),
      referredChurch: clip(ref.referredChurch, 160),
      referredLeader: clip(ref.referredLeader, 140),
      stage: ref.stage,
      wonRevenue: nonNeg(ref.wonRevenue),
      creditEligible: Boolean(ref.creditEligible),
      creditPaid: Boolean(ref.creditPaid),
      isSample: Boolean(ref.isSample),
      notes: clip(ref.notes, 400),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { ...ref, id };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateReferralDoc(updated: ReferralRecord): Promise<void> {
  const path = `referrals/${updated.id}`;
  try {
    await updateDoc(doc(db, 'referrals', updated.id), {
      dateLogged: clip(updated.dateLogged, 32),
      referringPastor: clip(updated.referringPastor, 120),
      referringChurch: clip(updated.referringChurch, 160),
      referredChurch: clip(updated.referredChurch, 160),
      referredLeader: clip(updated.referredLeader, 140),
      stage: updated.stage,
      wonRevenue: nonNeg(updated.wonRevenue),
      creditEligible: Boolean(updated.creditEligible),
      creditPaid: Boolean(updated.creditPaid),
      isSample: Boolean(updated.isSample),
      notes: clip(updated.notes, 400),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteReleaseDoc(id: string): Promise<void> {
  const path = `releaseAuthorizations/${id}`;
  try {
    await deleteDoc(doc(db, 'releaseAuthorizations', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// 5. One-Click Founder Starter Data Import (Idempotent & Explicit)
// ============================================================================

export async function seedLineCheckStarterData(founderUid: string): Promise<void> {
  const path = 'meta/seedStatus';
  try {
    const seedRef = doc(db, 'meta', 'seedStatus');
    const existingSeed = await getDoc(seedRef);
    if (existingSeed.exists() && existingSeed.data()?.seeded === true) {
      return;
    }
    const batch = writeBatch(db);

    for (const cli of INITIAL_CLIENTS) {
      const { id, ...rest } = cli;
      batch.set(doc(db, 'clients', safeId(id, 'cli')), {
        ...rest,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const profile of INITIAL_CHURCH_PROFILES) {
      batch.set(doc(db, 'churchProfiles', safeId(profile.clientId, 'LC')), {
        ...profile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const saas of INITIAL_SAAS_REGISTER) {
      const { id, ...rest } = saas;
      batch.set(doc(db, 'saasEntries', safeId(id, 'saas')), {
        ...rest,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const m of INITIAL_MILESTONES) {
      const { id, ...rest } = m;
      batch.set(doc(db, 'milestones', safeId(id, 'm')), {
        ...rest,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const note of INITIAL_SYNC_NOTES) {
      const { id, ...rest } = note;
      batch.set(doc(db, 'syncNotes', safeId(id, 'sync')), {
        ...rest,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const exc of INITIAL_FRIDAY_EXCEPTIONS) {
      const { id, ...rest } = exc;
      batch.set(doc(db, 'fridayExceptions', safeId(id, 'exc')), {
        ...rest,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const ref of INITIAL_REFERRALS) {
      const { id, ...rest } = ref;
      batch.set(doc(db, 'referrals', safeId(id, 'ref')), {
        ...rest,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const study of INITIAL_PORTFOLIO) {
      const id = safeId(study.id, 'cs');
      batch.set(doc(db, 'portfolioRecords', id), {
        ...buildPortfolioRecordPayload(study),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (study.publishedOnWeb) {
        batch.set(doc(db, 'publicPortfolio', id), {
          ...buildPublicProjection(study),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    for (const list of INITIAL_CHECKLISTS) {
      const id = safeId(`${list.id}-${founderUid.slice(0, 6)}`, 'chk');
      batch.set(doc(db, 'checklists', id), {
        ownerId: founderUid,
        title: clip(list.title, 140),
        category: list.category,
        cadence: clip(list.cadence, 80),
        campusTag: clip(list.campusTag, 80),
        notes: clip(list.notes, 600),
        updatedAtLabel: list.updatedAt,
        items: list.items,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (existingSeed.exists()) {
      batch.update(seedRef, {
        seeded: true,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(seedRef, {
        seeded: true,
        seededByUid: founderUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ============================================================================
// System Admin Directory (/admins/{uid} RBAC Management)
// ============================================================================

export async function fetchAdminDirectory(): Promise<AdminAccountRecord[]> {
  const path = 'admins';
  try {
    const snap = await getDocs(query(collection(db, path), limit(100)));
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        const role: 'founder' | 'admin' = d.role === 'founder' ? 'founder' : 'admin';
        const ts = d.createdAt?.toDate ? d.createdAt.toDate() : null;
        return {
          uid: docSnap.id,
          email: typeof d.email === 'string' ? d.email : '',
          role,
          createdAtLabel: ts ? ts.toLocaleDateString('en-US') : 'Active',
        };
      })
      .sort((a, b) => a.email.localeCompare(b.email));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertAdminAccount(
  uid: string,
  email: string,
  role: 'founder' | 'admin'
): Promise<AdminAccountRecord> {
  const cleanUid = uid.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const cleanEmail = clip(email.toLowerCase(), 160);
  if (!cleanUid || !cleanEmail) {
    throw new Error('Both Firebase UID and email address are required.');
  }

  const path = `admins/${cleanUid}`;
  const ref = doc(db, 'admins', cleanUid);
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        email: cleanEmail,
        role,
      });
    } else {
      await setDoc(ref, {
        email: cleanEmail,
        role,
        createdAt: serverTimestamp(),
      });
    }
    return {
      uid: cleanUid,
      email: cleanEmail,
      role,
      createdAtLabel: new Date().toLocaleDateString('en-US'),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAdminAccount(uid: string): Promise<void> {
  const cleanUid = uid.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const path = `admins/${cleanUid}`;
  try {
    await deleteDoc(doc(db, 'admins', cleanUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

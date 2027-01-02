import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Eye,
  KeyRound,
  Lock,
  LogIn,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  ActiveView,
  AdminAccountRecord,
  ChurchProfile,
  ClientEngagement,
  EngagementStatus,
  FridayException,
  GovernanceDecision,
  MonthlySyncNote,
  ProjectMilestone,
  ReferralRecord,
  SaasEntry,
  ServiceTier,
  TriageInquiry,
} from '../types/linecheck';
import { ENGAGEMENT_ACTION_FOCUS } from '../data/seedData';
import { useAuth } from '../context/AuthContext';
import { OperationsDeploySync } from './DeploymentSyncPanel';

type OpsSubTab = 'rollup' | 'profile' | 'saas' | 'timeline' | 'referrals' | 'access';

const SMOKE_TEST_ITEMS: {
  id: string;
  offering: string;
  verify: string;
  view: ActiveView;
}[] = [
  {
    id: 'st-pricing',
    offering: 'Tiered Pricing & 30-Min Call Intake',
    verify: 'Confirm $1,500 Founding / $1,800–$2,500 Soundcheck, $595/$1,050/$1,650+ Retainers, ACH/Net-15 options, and submit a test inquiry.',
    view: 'overview',
  },
  {
    id: 'st-checklists',
    offering: 'Private Sunday Readiness Checklists',
    verify: 'Create, toggle items, reset, and delete a private checklist synced to Firestore.',
    view: 'checklists',
  },
  {
    id: 'st-portfolio',
    offering: 'Privacy-First Portfolio & Release Form',
    verify: 'Verify published studies as Normal User, Manage Mode as User Admin, and Delete/Revoke restricted to System Admin.',
    view: 'portfolio',
  },
  {
    id: 'st-workspace',
    offering: 'Workspace Hub (Google Workspace & Microsoft 365)',
    verify: 'Open Workspace Hub, test the Google/Microsoft suite toggle, verify Drive/OneDrive files, email follow-ups, and Firestore persistence.',
    view: 'workspace',
  },
  {
    id: 'st-release',
    offering: 'Signed Case Study Release Authorization',
    verify: 'Verify any user can submit a release while only leadership sees the archive and only System Admin can revoke.',
    view: 'release',
  },
];

interface OperationsHubProps {
  clients: ClientEngagement[];
  profiles: ChurchProfile[];
  saasEntries: SaasEntry[];
  milestones: ProjectMilestone[];
  syncNotes: MonthlySyncNote[];
  exceptions: FridayException[];
  referrals: ReferralRecord[];
  inquiries: TriageInquiry[];
  admins: AdminAccountRecord[];
  loading: boolean;
  seeded: boolean;
  seeding: boolean;
  onSeedStarterData: () => Promise<void>;
  onNavigate: (view: ActiveView) => void;
  onAddClient: (client: Omit<ClientEngagement, 'id'>) => Promise<void>;
  onUpdateClient: (client: ClientEngagement) => Promise<void>;
  onAddDecision: (clientId: string, decision: Omit<GovernanceDecision, 'id'>) => Promise<void>;
  onAddSaas: (entry: Omit<SaasEntry, 'id'>) => Promise<void>;
  onToggleSaasMfa: (id: string) => Promise<void>;
  onDeleteSaas: (id: string) => Promise<void>;
  onCycleMilestone: (id: string) => Promise<void>;
  onAddSyncNote: (note: Omit<MonthlySyncNote, 'id'>) => Promise<void>;
  onAddException: (exc: Omit<FridayException, 'id'>) => Promise<void>;
  onToggleExceptionStatus: (id: string) => Promise<void>;
  onAddReferral: (ref: Omit<ReferralRecord, 'id'>) => Promise<void>;
  onUpdateReferral: (ref: ReferralRecord) => Promise<void>;
  onSaveAdmin: (uid: string, email: string, role: 'founder' | 'admin') => Promise<void>;
  onDeleteAdmin: (uid: string) => Promise<void>;
}

const STATUS_ORDER: EngagementStatus[] = [
  'Onboarding',
  'Active Soundcheck',
  'Active Retainer',
  'Active TPM Project',
  'Completed',
];

function formatCurrency(val: number) {
  return `$${val.toLocaleString('en-US')}`;
}

export function OperationsHub({
  clients,
  profiles,
  saasEntries,
  milestones,
  syncNotes,
  exceptions,
  referrals,
  inquiries,
  admins,
  loading,
  seeded,
  seeding,
  onSeedStarterData,
  onNavigate,
  onAddClient,
  onUpdateClient,
  onAddDecision,
  onAddSaas,
  onToggleSaasMfa,
  onDeleteSaas,
  onCycleMilestone,
  onAddSyncNote,
  onAddException,
  onToggleExceptionStatus,
  onAddReferral,
  onUpdateReferral,
  onSaveAdmin,
  onDeleteAdmin,
}: OperationsHubProps) {
  const {
    user,
    authReady,
    actualRole,
    effectiveRole,
    isSystemAdmin,
    isFounder,
    signingIn,
    authError,
    setPreviewRole,
    signInWithGoogle,
  } = useAuth();
  const [subTab, setSubTab] = useState<OpsSubTab>('rollup');
  const [selectedClientId, setSelectedClientId] = useState<string>(
    profiles[0]?.clientId ?? clients[0]?.clientId ?? ''
  );
  const [saving, setSaving] = useState(false);
  const [loggedReferralInquiryIds, setLoggedReferralInquiryIds] = useState<string[]>([]);

  // System Admin Access & Smoke Test local state
  const [smokeChecks, setSmokeChecks] = useState<Record<string, boolean>>({});
  const [adminUidInput, setAdminUidInput] = useState('');
  const [adminEmailInput, setAdminEmailInput] = useState('');
  const [adminRoleInput, setAdminRoleInput] = useState<'admin' | 'founder'>('admin');
  const [adminStatusMsg, setAdminStatusMsg] = useState<string | null>(null);
  const [adminErrorMsg, setAdminErrorMsg] = useState<string | null>(null);

  // Add client inline drawer
  const [showAddClient, setShowAddClient] = useState(false);
  const [newChurch, setNewChurch] = useState('');
  const [newCity, setNewCity] = useState('Nashville, TN');
  const [newSponsor, setNewSponsor] = useState('');
  const [newTier, setNewTier] = useState<ServiceTier>('14-Day Tech Soundcheck');
  const [newStatus, setNewStatus] = useState<EngagementStatus>('Onboarding');
  const [newSowValue, setNewSowValue] = useState('1800');
  const [newMrr, setNewMrr] = useState('0');

  // Add decision state
  const [decText, setDecText] = useState('');
  const [decApprover, setDecApprover] = useState('');
  const [decImpact, setDecImpact] = useState('');

  // Add SaaS state
  const [showAddSaas, setShowAddSaas] = useState(false);
  const [saasPlatform, setSaasPlatform] = useState('');
  const [saasCategory, setSaasCategory] = useState('Communications');
  const [saasCost, setSaasCost] = useState('0');
  const [saasMfa, setSaasMfa] = useState<'Yes' | 'No' | 'N/A'>('Yes');
  const [saasGrant, setSaasGrant] = useState('N/A');
  const [saasVault, setSaasVault] = useState('Vault: IT / ');

  // Add Sync Note state
  const [showAddSync, setShowAddSync] = useState(false);
  const [syncAttendees, setSyncAttendees] = useState('Josh Felts, Executive Sponsor');
  const [syncRecap, setSyncRecap] = useState('');
  const [syncLookahead, setSyncLookahead] = useState('');
  const [syncAction, setSyncAction] = useState('');

  // Add Friday Exception state
  const [excSystem, setExcSystem] = useState('');
  const [excIssue, setExcIssue] = useState('');
  const [excFix, setExcFix] = useState('');

  // Add Referral state
  const [showAddRef, setShowAddRef] = useState(false);
  const [refPastor, setRefPastor] = useState('');
  const [refFromChurch, setRefFromChurch] = useState('');
  const [refTargetChurch, setRefTargetChurch] = useState('');
  const [refTargetLeader, setRefTargetLeader] = useState('');
  const [refNotes, setRefNotes] = useState('');

  // Master Rollup KPIs
  const rollupKpis = useMemo(() => {
    const activeClients = clients.filter((c) => c.status !== 'Completed').length;
    const activeMrr = clients
      .filter((c) => c.status === 'Active Retainer')
      .reduce((sum, c) => sum + c.monthlyMrr, 0);
    const totalCollected = clients.reduce((sum, c) => sum + c.totalCollected, 0);
    const unpaidAr = clients.reduce((sum, c) => sum + c.unpaidAr, 0);
    const openFollowUps = clients.reduce((sum, c) => sum + c.openFollowUps, 0);
    const totalSow = clients.reduce((sum, c) => sum + c.signedSowValue, 0);
    const atRisk = clients.filter((c) => c.health === 'Yellow' || c.health === 'Red').length;
    return {
      activeClients,
      activeMrr,
      totalCollected,
      unpaidAr,
      openFollowUps,
      totalSow,
      atRisk,
    };
  }, [clients]);

  const effectiveClientId = useMemo(() => {
    if (selectedClientId && clients.some((c) => c.clientId === selectedClientId)) {
      return selectedClientId;
    }
    return clients[0]?.clientId ?? profiles[0]?.clientId ?? '';
  }, [selectedClientId, clients, profiles]);

  const activeProfile =
    profiles.find((p) => p.clientId === effectiveClientId) ?? profiles[0] ?? null;
  const activeClient =
    clients.find((c) => c.clientId === effectiveClientId) ?? clients[0] ?? null;

  const clientSaas = useMemo(
    () => saasEntries.filter((s) => s.clientId === effectiveClientId),
    [saasEntries, effectiveClientId]
  );

  const saasTotals = useMemo(() => {
    const monthly = clientSaas.reduce((acc, s) => acc + s.monthlyCost, 0);
    const missingMfa = clientSaas.filter((s) => s.mfaEnforced === 'No').length;
    const grants = clientSaas.filter((s) =>
      s.nonprofitGrant.toLowerCase().includes('yes')
    ).length;
    return { monthly, annual: monthly * 12, missingMfa, grants };
  }, [clientSaas]);

  const clientMilestones = useMemo(
    () => milestones.filter((m) => m.clientId === effectiveClientId),
    [milestones, effectiveClientId]
  );

  const clientSyncs = useMemo(
    () => syncNotes.filter((s) => s.clientId === effectiveClientId),
    [syncNotes, effectiveClientId]
  );

  const clientExceptions = useMemo(
    () => exceptions.filter((e) => e.clientId === effectiveClientId),
    [exceptions, effectiveClientId]
  );

  // Live Referral KPIs (strictly exclude sample rows)
  const referralKpis = useMemo(() => {
    const live = referrals.filter((r) => !r.isSample);
    const activePipeline = live.filter(
      (r) => r.stage !== 'Won' && r.stage !== 'Not Now'
    ).length;
    const won = live.filter((r) => r.stage === 'Won');
    const conversion = live.length === 0 ? 0 : (won.length / live.length) * 100;
    const wonRevenue = won.reduce((acc, r) => acc + r.wonRevenue, 0);
    const creditsOwed = live.filter((r) => r.creditEligible && !r.creditPaid).length * 250;
    return {
      totalLive: live.length,
      activePipeline,
      wonCount: won.length,
      conversion: conversion.toFixed(1),
      wonRevenue,
      creditsOwed,
    };
  }, [referrals]);

  const handleCreateClient = async (e: FormEvent) => {
    e.preventDefault();
    if (!newChurch.trim() || saving) return;
    setSaving(true);
    try {
      const nextNum = String(clients.length + 1).padStart(3, '0');
      const nextClientId = `LC-${nextNum}`;
      await onAddClient({
        clientId: nextClientId,
        churchName: newChurch.trim(),
        cityState: newCity.trim() || 'Middle TN',
        weeklyAttendance: '~300 · 1 Campus',
        status: newStatus,
        serviceTier: newTier,
        sowId: `SOW-2027-${nextNum}`,
        monthlyMrr: Number(newMrr) || 0,
        signedSowValue: Number(newSowValue) || 0,
        totalCollected: 0,
        unpaidAr: Number(newSowValue) || 0,
        openFollowUps: 1,
        health: 'Green',
        primarySponsor: newSponsor.trim() || 'Executive Sponsor',
        termSummary: `${newTier} · Onboarding`,
        nextAction: ENGAGEMENT_ACTION_FOCUS[newStatus],
      });
      setSelectedClientId(nextClientId);
      setNewChurch('');
      setNewSponsor('');
      setShowAddClient(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDecisionSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeProfile || !decText.trim() || saving) return;
    setSaving(true);
    try {
      await onAddDecision(activeProfile.clientId, {
        date: new Date().toLocaleDateString('en-US'),
        decision: decText.trim(),
        approvedBy: decApprover.trim() || 'Executive Sponsor',
        budgetImpact: decImpact.trim() || 'Governance update',
      });
      setDecText('');
      setDecApprover('');
      setDecImpact('');
    } finally {
      setSaving(false);
    }
  };

  const handleSaasSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!saasPlatform.trim() || !effectiveClientId || saving) return;
    setSaving(true);
    try {
      await onAddSaas({
        clientId: effectiveClientId,
        platform: saasPlatform.trim(),
        category: saasCategory,
        legalOwner:
          activeProfile?.legalEntityName || activeClient?.churchName || 'Church Legal Entity',
        adminCustodians: 'XP + Ops Dir',
        mfaEnforced: saasMfa,
        nonprofitGrant: saasGrant,
        seatsPlan: 'Standard',
        monthlyCost: Number(saasCost) || 0,
        renewalCycle: 'Annual',
        integrations: 'Documented in repository',
        vaultRef: saasVault.trim() || 'Vault: IT / General',
      });
      setSaasPlatform('');
      setSaasCost('0');
      setShowAddSaas(false);
    } finally {
      setSaving(false);
    }
  };

  const handleSyncSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!syncRecap.trim() || !effectiveClientId || saving) return;
    setSaving(true);
    try {
      await onAddSyncNote({
        clientId: effectiveClientId,
        date: new Date().toLocaleDateString('en-US'),
        attendees: syncAttendees.trim() || 'Josh Felts',
        sundayHealthRecap: syncRecap.trim(),
        roadmapUpdates: ['Reviewed active SOW milestones and upcoming vendor renewals.'],
        upcomingLookahead: syncLookahead.trim() || 'Next 60-day ministry calendar reviewed.',
        actionItems: syncAction.trim()
          ? [syncAction.trim()]
          : ['Follow up at next Friday LineCheck'],
      });
      setSyncRecap('');
      setSyncLookahead('');
      setSyncAction('');
      setShowAddSync(false);
    } finally {
      setSaving(false);
    }
  };

  const handleExceptionSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!excSystem.trim() || !excIssue.trim() || !effectiveClientId || saving) return;
    setSaving(true);
    try {
      await onAddException({
        clientId: effectiveClientId,
        date: new Date().toLocaleDateString('en-US'),
        systemChannel: excSystem.trim(),
        issueObserved: excIssue.trim(),
        resolution: excFix.trim() || 'Root-cause verification scheduled.',
        status: excFix.trim() ? 'Resolved' : 'Open',
      });
      setExcSystem('');
      setExcIssue('');
      setExcFix('');
    } finally {
      setSaving(false);
    }
  };

  const handleReferralSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!refPastor.trim() || !refTargetChurch.trim() || saving) return;
    setSaving(true);
    try {
      await onAddReferral({
        dateLogged: new Date().toLocaleDateString('en-US'),
        referringPastor: refPastor.trim(),
        referringChurch: refFromChurch.trim() || 'Partner Church',
        referredChurch: refTargetChurch.trim(),
        referredLeader: refTargetLeader.trim() || 'Executive Pastor',
        stage: 'Warm Intro',
        wonRevenue: 0,
        creditEligible: false,
        creditPaid: false,
        isSample: false,
        notes: refNotes.trim() || 'Schedule complimentary 30-Min Discovery call.',
      });
      setRefPastor('');
      setRefFromChurch('');
      setRefTargetChurch('');
      setRefTargetLeader('');
      setRefNotes('');
      setShowAddRef(false);
    } finally {
      setSaving(false);
    }
  };

  const handlePromoteInquiryToReferral = async (inq: TriageInquiry) => {
    if (!inq.referredBy || saving) return;
    setSaving(true);
    try {
      await onAddReferral({
        dateLogged: inq.submittedAt || new Date().toLocaleDateString('en-US'),
        referringPastor: inq.referredBy,
        referringChurch: 'Referred via Website Triage Intake',
        referredChurch: inq.churchName,
        referredLeader: `${inq.leaderName} (${inq.role})`,
        stage: '60-Min Triage Scheduled',
        wonRevenue: 0,
        creditEligible: false,
        creditPaid: false,
        isSample: false,
        notes: inq.primaryPainPoint || `Requested ${inq.interest}`,
      });
      setLoggedReferralInquiryIds((prev) => [...prev, inq.id]);
    } finally {
      setSaving(false);
    }
  };

  // Auth & RBAC Gates
  if (!authReady) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6">
        <div className="h-8 w-64 rounded bg-[#E2DFD7] dark:bg-[#222228] animate-pulse" />
        <div className="h-44 rounded-xl bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] animate-pulse" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <section className="p-8 sm:p-10 bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl space-y-6">
          <div className="w-11 h-11 rounded-lg bg-[#D99B38]/12 dark:bg-[#D99B38]/15 border border-[#D99B38]/35 flex items-center justify-center text-[#93560D] dark:text-[#E5AE52]">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium text-[#93560D] dark:text-[#E5AE52]">
              Founder Operations Vault
            </p>
            <h1 className="font-display text-3xl font-bold tracking-tight text-[#141416] dark:text-[#F5F3EE]">
              Sign in with your Founder account
            </h1>
            <p className="text-sm text-stone-600 dark:text-[#A6A29A] leading-relaxed">
              The Client Operations Hub contains confidential SOW financials, church campus VLAN
              maps, SaaS &amp; nonprofit license registers, and inbound triage intakes. Access is
              restricted exclusively to LineCheck&apos;s verified Founder account.
            </p>
          </div>
          {authError && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-sm text-red-800 dark:text-red-300"
            >
              {authError}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={signingIn}
              onClick={() => signInWithGoogle()}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              {signingIn ? 'Signing in...' : 'Sign in with Google'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('checklists')}
              className="px-4 py-2.5 text-sm font-medium text-stone-700 dark:text-[#E7E4DC] bg-white dark:bg-[#17171B] border border-[#D1CCC1] dark:border-[#35353F] hover:bg-[#EFECE6] dark:hover:bg-[#222228] rounded-lg cursor-pointer"
            >
              Go to Checklists Dashboard
            </button>
          </div>
        </section>
      </div>
    );
  }

  if (!isFounder) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <section className="p-8 sm:p-10 bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl space-y-6">
          <div className="w-11 h-11 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 flex items-center justify-center text-amber-700 dark:text-amber-400">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium text-amber-700 dark:text-amber-400">
              Founder-Only Workspace
            </p>
            <h1 className="font-display text-3xl font-bold tracking-tight text-[#141416] dark:text-[#F5F3EE]">
              Client Operations is restricted to LineCheck leadership
            </h1>
            <p className="text-sm text-stone-600 dark:text-[#A6A29A] leading-relaxed">
              You are signed in as{' '}
              <span className="font-medium text-[#141416] dark:text-[#F5F3EE]">{user.email}</span>.
              To protect partner church confidentiality, client contracts, campus VLAN maps, and
              referral records are enforced server-side for the Founder account only.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('checklists')}
              className="px-5 py-2.5 text-sm font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] rounded-lg cursor-pointer"
            >
              Open My Checklists
            </button>
            <button
              type="button"
              onClick={() => onNavigate('portfolio')}
              className="px-4 py-2.5 text-sm font-medium text-stone-700 dark:text-[#E7E4DC] bg-white dark:bg-[#17171B] border border-[#D1CCC1] dark:border-[#35353F] hover:bg-[#EFECE6] dark:hover:bg-[#222228] rounded-lg cursor-pointer"
            >
              View Public Portfolio
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Operations Header & Sub-Navigation */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-[#E2DFD7] dark:border-[#2B2B33]">
        <div className="space-y-2 max-w-2xl">
          <p className="text-sm font-medium text-[#93560D] dark:text-[#E5AE52]">
            Client Operations &amp; Delivery Vault
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#141416] dark:text-[#F5F3EE]">
            LineCheck operations workspace
          </h1>
          <p className="text-sm text-stone-600 dark:text-[#A6A29A]">
            Live portfolio rollup across active SOWs, church repositories, 3rd-party SaaS &amp;
            nonprofit registers, Friday LineCheck logs, and pastor-to-pastor referrals.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E2DFD7]/70 dark:bg-[#222228]/80 rounded-lg self-start lg:self-auto">
          {(
            [
              { id: 'rollup', label: 'Client Rollup' },
              { id: 'profile', label: 'Church Profile & VLANs' },
              { id: 'saas', label: 'SaaS & Licenses' },
              { id: 'timeline', label: 'Timeline & Friday Log' },
              { id: 'referrals', label: 'Referrals' },
              ...(isSystemAdmin ? [{ id: 'access' as const, label: 'Access & Smoke Test' }] : []),
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                subTab === tab.id
                  ? 'bg-white dark:bg-[#0F0F11] text-[#141416] dark:text-white shadow-sm'
                  : 'text-stone-600 dark:text-[#A6A29A] hover:text-[#141416] dark:hover:text-[#F5F3EE]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Live GitHub → Netlify Deployment Sync & Functions Check */}
      {(subTab === 'rollup' || subTab === 'access') && (
        <OperationsDeploySync canConfigure={isFounder} />
      )}

      {/* One-Click Starter Data Import Banner (System Admin Only, Before First Seed) */}
      {isSystemAdmin && !loading && !seeded && (
        <div className="p-5 sm:p-6 rounded-xl bg-[#D99B38]/10 dark:bg-[#D99B38]/12 border border-[#D99B38]/35 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Database className="w-5 h-5 shrink-0 mt-0.5 text-[#93560D] dark:text-[#E5AE52]" />
            <div className="space-y-1">
              <h2 className="font-display text-base font-bold text-[#141416] dark:text-[#F5F3EE]">
                Initialize your LineCheck Firestore database
              </h2>
              <p className="text-sm text-stone-700 dark:text-[#D4D0C8]">
                Load the starter LineCheck records (LC-001 &amp; LC-002 client engagements, 5-VLAN
                church profiles, 13-app SaaS register, project milestones, benchmark portfolio case
                studies, and starter checklists) in a single atomic batch.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={() => onSeedStarterData()}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0 cursor-pointer self-start md:self-center"
          >
            <Database className="w-4 h-4" />
            {seeding ? 'Importing Starter Data...' : 'Import LineCheck Starter Data'}
          </button>
        </div>
      )}

      {loading ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-24 rounded-xl bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] animate-pulse"
              />
            ))}
          </div>
          <div className="h-64 rounded-xl bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] animate-pulse" />
        </div>
      ) : (
        <>
          {/* Client Selector Bar for Per-Church Views */}
          {(subTab === 'profile' || subTab === 'saas' || subTab === 'timeline') && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33]">
              <div className="flex items-center gap-3">
                <label
                  htmlFor="ops-client-selector"
                  className="text-xs font-semibold text-stone-700 dark:text-[#D4D0C8] whitespace-nowrap"
                >
                  Active Client Record:
                </label>
                {clients.length > 0 ? (
                  <select
                    id="ops-client-selector"
                    value={effectiveClientId}
                    onChange={(e) => setSelectedClientId(e.target.value)}
                    className="px-3 py-1.5 text-sm font-medium rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                  >
                    {clients.map((c) => (
                      <option key={c.clientId} value={c.clientId}>
                        {c.clientId} — {c.churchName} ({c.status})
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="text-sm text-stone-500 dark:text-[#A6A29A]">
                    No client records yet — add a client SOW or import starter data.
                  </span>
                )}
              </div>
              <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                Security Hygiene: Never store raw passwords here — reference 1Password / Bitwarden
                Vault item names only.
              </p>
            </div>
          )}

      {/* SUB-TAB 1: MASTER CLIENT ROLLUP */}
      {subTab === 'rollup' && (
        <div className="space-y-8">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#E2DFD7] dark:divide-[#2B2B33]">
            <div className="p-5">
              <p className="text-xs text-stone-500 dark:text-[#A6A29A]">Active Clients</p>
              <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#141416] dark:text-white">
                {rollupKpis.activeClients}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-stone-500 dark:text-[#A6A29A]">Active MRR</p>
              <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#93560D] dark:text-[#E5AE52]">
                {formatCurrency(rollupKpis.activeMrr)}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-stone-500 dark:text-[#A6A29A]">Total Collected</p>
              <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#141416] dark:text-white">
                {formatCurrency(rollupKpis.totalCollected)}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-stone-500 dark:text-[#A6A29A]">Unpaid AR</p>
              <p className="mt-1 font-mono-tabular text-2xl font-semibold text-amber-700 dark:text-amber-400">
                {formatCurrency(rollupKpis.unpaidAr)}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-stone-500 dark:text-[#A6A29A]">Signed SOW Value</p>
              <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#141416] dark:text-white">
                {formatCurrency(rollupKpis.totalSow)}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-stone-500 dark:text-[#A6A29A]">Open Follow-Ups</p>
              <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#141416] dark:text-white">
                {rollupKpis.openFollowUps}
              </p>
              <p className="text-[11px] text-stone-500 dark:text-[#A6A29A] mt-0.5">
                {rollupKpis.atRisk} SOWs at risk
              </p>
            </div>
          </div>

          {/* Client Portfolio by Engagement Status */}
          <section className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2DFD7] dark:border-[#2B2B33] flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#141416] dark:text-[#F5F3EE]">
                Client Portfolio by Engagement Status
              </h2>
              <span className="text-xs text-stone-500 dark:text-[#A6A29A]">
                Review SOWs &amp; Timelines weekly every Monday
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#17171B]/50 text-xs text-stone-500 dark:text-[#A6A29A]">
                  <tr>
                    <th className="px-6 py-3 font-semibold">Status</th>
                    <th className="px-6 py-3 font-semibold text-right">Clients</th>
                    <th className="px-6 py-3 font-semibold text-right">Monthly Recurring</th>
                    <th className="px-6 py-3 font-semibold">Action Focus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6] dark:divide-[#2B2B33]/80">
                  {STATUS_ORDER.map((status) => {
                    const matching = clients.filter((c) => c.status === status);
                    const mrr = matching.reduce((s, c) => s + c.monthlyMrr, 0);
                    return (
                      <tr key={status} className="hover:bg-[#F6F5F1]/70 dark:hover:bg-[#222228]/40">
                        <td className="px-6 py-3 font-medium text-[#141416] dark:text-[#F5F3EE] whitespace-nowrap">
                          {status}
                        </td>
                        <td className="px-6 py-3 text-right font-mono-tabular text-[#232329] dark:text-[#E7E4DC]">
                          {matching.length}
                        </td>
                        <td className="px-6 py-3 text-right font-mono-tabular text-[#232329] dark:text-[#E7E4DC]">
                          {formatCurrency(mrr)}
                        </td>
                        <td className="px-6 py-3 text-stone-600 dark:text-[#A6A29A]">
                          {ENGAGEMENT_ACTION_FOCUS[status]}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Active Client & SOW Roster */}
          <section className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2DFD7] dark:border-[#2B2B33] flex flex-wrap items-center justify-between gap-4">
              <h2 className="font-display text-lg font-bold text-[#141416] dark:text-[#F5F3EE]">
                Active Client &amp; Contract Roster
              </h2>
              <button
                type="button"
                onClick={() => setShowAddClient((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Client SOW
              </button>
            </div>

            {showAddClient && (
              <form
                onSubmit={handleCreateClient}
                className="p-6 bg-[#F6F5F1] dark:bg-[#17171B]/60 border-b border-[#E2DFD7] dark:border-[#2B2B33] grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3 items-end"
              >
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1">
                    Church Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={newChurch}
                    onChange={(e) => setNewChurch(e.target.value)}
                    placeholder="Church Name"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1">
                    Engagement Tier
                  </label>
                  <select
                    value={newTier}
                    onChange={(e) => setNewTier(e.target.value as ServiceTier)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                  >
                    <option value="14-Day Tech Soundcheck">14-Day Tech Soundcheck</option>
                    <option value="Advisory & Governance Retainer">Advisory Retainer</option>
                    <option value="Capital & Migration TPM">Capital TPM</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1">
                    Status
                  </label>
                  <select
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value as EngagementStatus)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                  >
                    {STATUS_ORDER.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1">
                    SOW Value ($) / MRR ($)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min="0"
                      value={newSowValue}
                      onChange={(e) => setNewSowValue(e.target.value)}
                      placeholder="SOW"
                      className="w-1/2 px-2 py-2 text-sm font-mono-tabular rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                    />
                    <input
                      type="number"
                      min="0"
                      value={newMrr}
                      onChange={(e) => setNewMrr(e.target.value)}
                      placeholder="MRR"
                      className="w-1/2 px-2 py-2 text-sm font-mono-tabular rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] rounded-lg cursor-pointer"
                >
                  Save Client
                </button>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#17171B]/50 text-xs text-stone-500 dark:text-[#A6A29A]">
                  <tr>
                    <th className="px-6 py-3 font-semibold">Client / SOW</th>
                    <th className="px-6 py-3 font-semibold">Status</th>
                    <th className="px-6 py-3 font-semibold text-right">MRR</th>
                    <th className="px-6 py-3 font-semibold text-right">Collected / Unpaid AR</th>
                    <th className="px-6 py-3 font-semibold">Next Action</th>
                    <th className="px-6 py-3 font-semibold text-right">Quick Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6] dark:divide-[#2B2B33]/80">
                  {clients.map((client) => (
                    <tr key={client.id} className="hover:bg-[#F6F5F1]/70 dark:hover:bg-[#222228]/40">
                      <td className="px-6 py-4">
                        <p className="font-semibold text-[#141416] dark:text-[#F5F3EE]">
                          {client.churchName}
                        </p>
                        <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                          <span className="font-mono-tabular">{client.clientId}</span> ·{' '}
                          <span className="font-mono-tabular">{client.sowId}</span> ·{' '}
                          {client.cityState}
                        </p>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <select
                          aria-label={`Engagement status for ${client.churchName}`}
                          value={client.status}
                          onChange={(e) =>
                            onUpdateClient({
                              ...client,
                              status: e.target.value as EngagementStatus,
                            })
                          }
                          className="px-2.5 py-1 text-xs font-medium rounded-md border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                        >
                          {STATUS_ORDER.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-6 py-4 text-right font-mono-tabular text-[#141416] dark:text-[#F5F3EE]">
                        {formatCurrency(client.monthlyMrr)}
                      </td>
                      <td className="px-6 py-4 text-right font-mono-tabular">
                        <span className="text-[#93560D] dark:text-[#E5AE52]">
                          {formatCurrency(client.totalCollected)}
                        </span>
                        <span className="text-stone-400 mx-1">/</span>
                        <span
                          className={
                            client.unpaidAr > 0
                              ? 'text-amber-700 dark:text-amber-400 font-semibold'
                              : 'text-stone-500 dark:text-[#A6A29A]'
                          }
                        >
                          {formatCurrency(client.unpaidAr)}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-xs text-stone-600 dark:text-[#A6A29A] max-w-xs">
                        {client.nextAction}
                      </td>
                      <td className="px-6 py-4 text-right whitespace-nowrap">
                        {client.unpaidAr > 0 ? (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateClient({
                                ...client,
                                totalCollected: client.totalCollected + client.unpaidAr,
                                unpaidAr: 0,
                              })
                            }
                            className="text-xs font-semibold text-[#93560D] dark:text-[#E5AE52] hover:underline cursor-pointer"
                          >
                            Mark AR Paid
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedClientId(client.clientId);
                              setSubTab('profile');
                            }}
                            className="text-xs font-semibold text-stone-700 dark:text-[#D4D0C8] hover:underline cursor-pointer"
                          >
                            Open Repo →
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Inbound Triage Requests Logged from Public Site */}
          {inquiries.length > 0 && (
            <section className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-[#141416] dark:text-[#F5F3EE]">
                Inbound 30-Min Call Requests ({inquiries.length})
              </h2>
              <div className="divide-y divide-[#E2DFD7] dark:divide-[#2B2B33]">
                {inquiries.map((inq) => {
                  const alreadyLogged =
                    loggedReferralInquiryIds.includes(inq.id) ||
                    referrals.some(
                      (r) =>
                        !r.isSample &&
                        r.referredChurch.toLowerCase() === inq.churchName.toLowerCase()
                    );
                  return (
                    <div
                      key={inq.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm"
                    >
                      <div>
                        <p className="font-semibold text-[#141416] dark:text-[#F5F3EE]">
                          {inq.churchName} · {inq.leaderName} ({inq.role})
                        </p>
                        <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                          {inq.email} · {inq.weeklyAttendance} · Interest: {inq.interest}
                          {inq.referredBy ? ` · Referred by ${inq.referredBy}` : ''}
                        </p>
                        {inq.primaryPainPoint && (
                          <p className="text-xs text-stone-600 dark:text-[#D4D0C8] mt-1">
                            {inq.primaryPainPoint}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        {inq.referredBy &&
                          (alreadyLogged ? (
                            <span className="text-xs font-medium text-[#93560D] dark:text-[#E5AE52]">
                              Logged in Referrals
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handlePromoteInquiryToReferral(inq)}
                              className="px-2.5 py-1 text-xs font-semibold text-[#93560D] dark:text-[#E5AE52] border border-[#D99B38]/50 hover:bg-[#D99B38]/12 rounded-md cursor-pointer"
                            >
                              Log as Referral
                            </button>
                          ))}
                        <span className="font-mono-tabular text-xs text-stone-500 dark:text-[#A6A29A]">
                          {inq.submittedAt}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {/* SUB-TAB 2: CHURCH INFORMATION REPOSITORY & VLAN MAP */}
      {subTab === 'profile' && !activeProfile && (
        <div className="p-8 bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl text-sm text-stone-600 dark:text-[#A6A29A]">
          No church information profiles exist yet. Import starter data above or add a Client SOW in
          the Client Rollup tab.
        </div>
      )}
      {subTab === 'profile' && activeProfile && (
        <div className="space-y-6">
          <div className="p-4 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 flex items-start gap-3 text-sm text-amber-950 dark:text-amber-200">
            <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
            <p>
              <strong>Security Hygiene Rule:</strong> Never type raw passwords, API keys, bank
              account numbers, or member PII into this repository. Store credentials exclusively
              inside the church&apos;s 1Password / Bitwarden Vault and record only Vault Item Names.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Ministry Profile & Sunday Rhythm */}
            <section className="p-6 bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-[#141416] dark:text-[#F5F3EE]">
                  1. Ministry Profile &amp; Sunday Rhythm
                </h2>
                <span className="font-mono-tabular text-xs text-stone-500 dark:text-[#A6A29A]">
                  Updated {activeProfile.lastUpdated}
                </span>
              </div>
              <dl className="space-y-2.5 text-sm">
                <div className="flex justify-between gap-4 border-b border-[#EFECE6] dark:border-[#2B2B33]/80 pb-2">
                  <dt className="text-stone-500 dark:text-[#A6A29A]">Legal Entity / EIN</dt>
                  <dd className="text-right font-medium text-[#141416] dark:text-[#F5F3EE]">
                    {activeProfile.legalEntityName} ·{' '}
                    <span className="font-mono-tabular">{activeProfile.einLastFour}</span>
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-[#EFECE6] dark:border-[#2B2B33]/80 pb-2">
                  <dt className="text-stone-500 dark:text-[#A6A29A]">Campus Address</dt>
                  <dd className="text-right text-[#141416] dark:text-[#F5F3EE]">
                    {activeProfile.campusAddress}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-[#EFECE6] dark:border-[#2B2B33]/80 pb-2">
                  <dt className="text-stone-500 dark:text-[#A6A29A]">Weekly Attendance</dt>
                  <dd className="text-right text-[#141416] dark:text-[#F5F3EE]">
                    {activeProfile.weeklyAttendance}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-[#EFECE6] dark:border-[#2B2B33]/80 pb-2">
                  <dt className="text-stone-500 dark:text-[#A6A29A]">Sunday Services</dt>
                  <dd className="text-right text-[#141416] dark:text-[#F5F3EE]">
                    {activeProfile.serviceTimes}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-[#EFECE6] dark:border-[#2B2B33]/80 pb-2">
                  <dt className="text-stone-500 dark:text-[#A6A29A]">Email &amp; Domain</dt>
                  <dd className="text-right text-[#141416] dark:text-[#F5F3EE]">
                    {activeProfile.primaryDomain} ({activeProfile.emailPlatform})
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-stone-500 dark:text-[#A6A29A]">High-Attendance Dates</dt>
                  <dd className="text-right text-[#141416] dark:text-[#F5F3EE]">
                    {activeProfile.highAttendanceDates}
                  </dd>
                </div>
              </dl>
            </section>

            {/* Infrastructure, WAN Failover & Email Security */}
            <section className="p-6 bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl space-y-4">
              <h2 className="font-display text-lg font-bold text-[#141416] dark:text-[#F5F3EE]">
                2. WAN Failover, Production &amp; Security Baseline
              </h2>
              <dl className="space-y-2.5 text-sm">
                <div className="border-b border-[#EFECE6] dark:border-[#2B2B33]/80 pb-2">
                  <dt className="text-xs text-stone-500 dark:text-[#A6A29A]">Primary ISP (WAN1)</dt>
                  <dd className="text-[#141416] dark:text-[#F5F3EE]">{activeProfile.primaryIsp}</dd>
                </div>
                <div className="border-b border-[#EFECE6] dark:border-[#2B2B33]/80 pb-2">
                  <dt className="text-xs text-stone-500 dark:text-[#A6A29A]">
                    Failover (WAN2) · Last Tested {activeProfile.failoverLastTested}
                  </dt>
                  <dd className="text-[#141416] dark:text-[#F5F3EE]">
                    {activeProfile.secondaryFailover}
                  </dd>
                </div>
                <div className="border-b border-[#EFECE6] dark:border-[#2B2B33]/80 pb-2">
                  <dt className="text-xs text-stone-500 dark:text-[#A6A29A]">
                    Core Firewall, Closet &amp; UPS
                  </dt>
                  <dd className="text-[#141416] dark:text-[#F5F3EE]">
                    {activeProfile.coreFirewall} · {activeProfile.closetLocation} ·{' '}
                    {activeProfile.upsBackup}
                  </dd>
                </div>
                <div className="border-b border-[#EFECE6] dark:border-[#2B2B33]/80 pb-2">
                  <dt className="text-xs text-stone-500 dark:text-[#A6A29A]">
                    Kids Check-In &amp; Sanctuary Production Rig
                  </dt>
                  <dd className="text-[#141416] dark:text-[#F5F3EE]">
                    {activeProfile.checkinStations} · {activeProfile.productionRig}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-500 dark:text-[#A6A29A]">
                    Email Auth &amp; Immutable Backups
                  </dt>
                  <dd className="text-[#141416] dark:text-[#F5F3EE]">
                    MFA: {activeProfile.mfaEnforced} · SPF {activeProfile.spfStatus} · DKIM{' '}
                    {activeProfile.dkimStatus} · DMARC {activeProfile.dmarcPolicy} · Last Restore:{' '}
                    {activeProfile.lastRestoreTest}
                  </dd>
                </div>
              </dl>
            </section>
          </div>

          {/* Campus VLAN & Wi-Fi Segmentation Map */}
          <section className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2DFD7] dark:border-[#2B2B33]">
              <h2 className="font-display text-lg font-bold text-[#141416] dark:text-[#F5F3EE]">
                3. Campus VLAN &amp; Wi-Fi Segmentation Map
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#17171B]/50 text-xs text-stone-500 dark:text-[#A6A29A]">
                  <tr>
                    <th className="px-6 py-3 font-semibold">VLAN</th>
                    <th className="px-6 py-3 font-semibold">Network / Purpose</th>
                    <th className="px-6 py-3 font-semibold">Subnet / Mask</th>
                    <th className="px-6 py-3 font-semibold">Wi-Fi SSID</th>
                    <th className="px-6 py-3 font-semibold">Isolation &amp; Policy Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6] dark:divide-[#2B2B33]/80">
                  {activeProfile.vlans.map((v) => (
                    <tr key={v.vlanId} className="hover:bg-[#F6F5F1]/70 dark:hover:bg-[#222228]/40">
                      <td className="px-6 py-3 font-mono-tabular font-semibold text-[#93560D] dark:text-[#E5AE52]">
                        VLAN {v.vlanId}
                      </td>
                      <td className="px-6 py-3 font-medium text-[#141416] dark:text-[#F5F3EE]">
                        {v.purpose}
                      </td>
                      <td className="px-6 py-3 font-mono-tabular text-stone-700 dark:text-[#D4D0C8]">
                        {v.subnet}
                      </td>
                      <td className="px-6 py-3 font-mono-tabular text-stone-700 dark:text-[#D4D0C8]">
                        {v.ssid}
                      </td>
                      <td className="px-6 py-3 text-stone-600 dark:text-[#A6A29A]">
                        {v.policyNotes}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Points of Contact Directory */}
          <section className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2DFD7] dark:border-[#2B2B33]">
              <h2 className="font-display text-lg font-bold text-[#141416] dark:text-[#F5F3EE]">
                4. Points of Contact Directory
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#17171B]/50 text-xs text-stone-500 dark:text-[#A6A29A]">
                  <tr>
                    <th className="px-6 py-3 font-semibold">Role</th>
                    <th className="px-6 py-3 font-semibold">Name</th>
                    <th className="px-6 py-3 font-semibold">Contact</th>
                    <th className="px-6 py-3 font-semibold">Decision Authority</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6] dark:divide-[#2B2B33]/80">
                  {activeProfile.contacts.map((person) => (
                    <tr key={person.id} className="hover:bg-[#F6F5F1]/70 dark:hover:bg-[#222228]/40">
                      <td className="px-6 py-3 font-medium text-[#141416] dark:text-[#F5F3EE]">
                        {person.role}
                      </td>
                      <td className="px-6 py-3 text-[#232329] dark:text-[#E7E4DC]">
                        {person.name}
                      </td>
                      <td className="px-6 py-3 text-xs text-stone-600 dark:text-[#A6A29A]">
                        {person.email} · <span className="font-mono-tabular">{person.phone}</span>
                      </td>
                      <td className="px-6 py-3 text-xs text-stone-600 dark:text-[#A6A29A]">
                        {person.authority}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Governance Decision Log */}
          <section className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl p-6 space-y-5">
            <h2 className="font-display text-lg font-bold text-[#141416] dark:text-[#F5F3EE]">
              5. Governance Decision Log
            </h2>
            <div className="divide-y divide-[#EFECE6] dark:divide-[#2B2B33]/80">
              {activeProfile.decisions.map((d) => (
                <div
                  key={d.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                >
                  <div>
                    <p className="font-medium text-[#141416] dark:text-[#F5F3EE]">{d.decision}</p>
                    <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                      Approved by {d.approvedBy} · {d.budgetImpact}
                    </p>
                  </div>
                  <span className="font-mono-tabular text-xs text-stone-500 dark:text-[#A6A29A] shrink-0">
                    {d.date}
                  </span>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleDecisionSubmit}
              className="pt-4 border-t border-[#E2DFD7] dark:border-[#2B2B33] grid grid-cols-1 sm:grid-cols-4 gap-3"
            >
              <input
                type="text"
                value={decText}
                onChange={(e) => setDecText(e.target.value)}
                placeholder="Log new technical or vendor decision..."
                className="sm:col-span-2 px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
              />
              <input
                type="text"
                value={decApprover}
                onChange={(e) => setDecApprover(e.target.value)}
                placeholder="Approved by (e.g., XP)"
                className="px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={decImpact}
                  onChange={(e) => setDecImpact(e.target.value)}
                  placeholder="Budget impact"
                  className="flex-1 min-w-0 px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 text-xs font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] rounded-lg whitespace-nowrap cursor-pointer"
                >
                  Log
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* SUB-TAB 3: 3RD-PARTY SAAS & NONPROFIT LICENSE REGISTER */}
      {subTab === 'saas' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#E2DFD7] dark:divide-[#2B2B33]">
            <div className="p-5">
              <p className="text-xs text-stone-500 dark:text-[#A6A29A]">Monthly SaaS Spend</p>
              <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#141416] dark:text-white">
                {formatCurrency(saasTotals.monthly)}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-stone-500 dark:text-[#A6A29A]">Annualized SaaS Spend</p>
              <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#141416] dark:text-white">
                {formatCurrency(saasTotals.annual)}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-stone-500 dark:text-[#A6A29A]">Nonprofit Grants Active</p>
              <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#93560D] dark:text-[#E5AE52]">
                {saasTotals.grants}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-stone-500 dark:text-[#A6A29A]">Apps Missing MFA</p>
              <p
                className={`mt-1 font-mono-tabular text-2xl font-semibold ${
                  saasTotals.missingMfa > 0
                    ? 'text-red-700 dark:text-red-400'
                    : 'text-[#93560D] dark:text-[#E5AE52]'
                }`}
              >
                {saasTotals.missingMfa}
              </p>
            </div>
          </div>

          <section className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2DFD7] dark:border-[#2B2B33] flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#141416] dark:text-[#F5F3EE]">
                  3rd-Party Apps, SaaS &amp; Nonprofit License Register
                </h2>
                <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                  Click MFA status on any row to toggle compliance after enforcing 2FA.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddSaas((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Platform
              </button>
            </div>

            {showAddSaas && (
              <form
                onSubmit={handleSaasSubmit}
                className="p-5 bg-[#F6F5F1] dark:bg-[#17171B]/60 border-b border-[#E2DFD7] dark:border-[#2B2B33] grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3 items-end"
              >
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1">
                    App / Platform *
                  </label>
                  <input
                    type="text"
                    required
                    value={saasPlatform}
                    onChange={(e) => setSaasPlatform(e.target.value)}
                    placeholder="e.g., Text In Church"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1">
                    Category
                  </label>
                  <input
                    type="text"
                    value={saasCategory}
                    onChange={(e) => setSaasCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1">
                    Monthly Cost ($)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={saasCost}
                    onChange={(e) => setSaasCost(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1">
                    MFA / Grant
                  </label>
                  <div className="flex gap-1.5">
                    <select
                      value={saasMfa}
                      onChange={(e) => setSaasMfa(e.target.value as 'Yes' | 'No' | 'N/A')}
                      className="w-1/2 px-2 py-2 text-xs rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                    >
                      <option value="Yes">MFA Yes</option>
                      <option value="No">MFA No</option>
                      <option value="N/A">N/A</option>
                    </select>
                    <input
                      type="text"
                      value={saasGrant}
                      onChange={(e) => setSaasGrant(e.target.value)}
                      placeholder="Grant"
                      className="w-1/2 px-2 py-2 text-xs rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] rounded-lg cursor-pointer"
                >
                  Add Row
                </button>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#17171B]/50 text-xs text-stone-500 dark:text-[#A6A29A]">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Platform &amp; Category</th>
                    <th className="px-5 py-3 font-semibold">Custodians (2+)</th>
                    <th className="px-5 py-3 font-semibold">MFA</th>
                    <th className="px-5 py-3 font-semibold">Nonprofit Grant</th>
                    <th className="px-5 py-3 font-semibold text-right">Monthly / Annual</th>
                    <th className="px-5 py-3 font-semibold">Vault Item Ref</th>
                    <th className="px-4 py-3 font-semibold text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6] dark:divide-[#2B2B33]/80">
                  {clientSaas.map((row) => (
                    <tr key={row.id} className="hover:bg-[#F6F5F1]/70 dark:hover:bg-[#222228]/40">
                      <td className="px-5 py-3">
                        <p className="font-medium text-[#141416] dark:text-[#F5F3EE]">
                          {row.platform}
                        </p>
                        <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                          {row.category} · {row.seatsPlan}
                        </p>
                      </td>
                      <td className="px-5 py-3 text-xs text-stone-700 dark:text-[#D4D0C8]">
                        {row.adminCustodians}
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onToggleSaasMfa(row.id)}
                          className={`text-xs font-semibold cursor-pointer hover:underline ${
                            row.mfaEnforced === 'Yes'
                              ? 'text-[#93560D] dark:text-[#E5AE52]'
                              : row.mfaEnforced === 'No'
                                ? 'text-red-700 dark:text-red-400'
                                : 'text-stone-500 dark:text-[#A6A29A]'
                          }`}
                        >
                          {row.mfaEnforced === 'No' ? 'Missing MFA' : row.mfaEnforced}
                        </button>
                      </td>
                      <td className="px-5 py-3 text-xs text-stone-700 dark:text-[#D4D0C8]">
                        {row.nonprofitGrant}
                      </td>
                      <td className="px-5 py-3 text-right font-mono-tabular whitespace-nowrap text-[#141416] dark:text-[#F5F3EE]">
                        {formatCurrency(row.monthlyCost)}{' '}
                        <span className="text-xs text-stone-400">
                          / {formatCurrency(row.monthlyCost * 12)}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-xs font-mono-tabular text-stone-600 dark:text-[#A6A29A]">
                        {row.vaultRef}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {isSystemAdmin ? (
                          <button
                            type="button"
                            onClick={() => onDeleteSaas(row.id)}
                            aria-label={`Remove ${row.platform}`}
                            className="p-1.5 text-stone-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        ) : (
                          <span className="text-xs text-stone-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* SUB-TAB 4: PROJECT TIMELINE, MONTHLY SYNC & FRIDAY LINECHECK LOG */}
      {subTab === 'timeline' && (
        <div className="space-y-6">
          {activeClient && (
            <div className="p-6 bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-[#A6A29A]">
                <span className="font-mono-tabular font-semibold text-[#232329] dark:text-[#E7E4DC]">
                  Active SOW: {activeClient.sowId}
                </span>
                <span>{activeClient.termSummary}</span>
              </div>
              <p className="text-sm text-stone-700 dark:text-[#D4D0C8]">
                <strong>Out-of-Scope Boundaries:</strong> Hardware and licensing billed directly to
                church; licensed local contractors handle physical cabling and sanctuary mounting;
                no 24/7 daytime break-fix helpdesk.
              </p>
            </div>
          )}

          {/* 5-Phase Milestone Tracker */}
          <section className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2DFD7] dark:border-[#2B2B33] flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#141416] dark:text-[#F5F3EE]">
                Project Timeline &amp; 5-Phase Milestones
              </h2>
              <span className="text-xs text-stone-500 dark:text-[#A6A29A]">
                Click any phase status to advance (Planned → Open → Done)
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#17171B]/50 text-xs text-stone-500 dark:text-[#A6A29A]">
                  <tr>
                    <th className="px-6 py-3 font-semibold">Phase</th>
                    <th className="px-6 py-3 font-semibold">Key Deliverable</th>
                    <th className="px-6 py-3 font-semibold">Owner</th>
                    <th className="px-6 py-3 font-semibold">Target</th>
                    <th className="px-6 py-3 font-semibold">Status</th>
                    <th className="px-6 py-3 font-semibold">Sign-Off</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6] dark:divide-[#2B2B33]/80">
                  {clientMilestones.map((m) => (
                    <tr key={m.id} className="hover:bg-[#F6F5F1]/70 dark:hover:bg-[#222228]/40">
                      <td className="px-6 py-3 font-medium text-[#141416] dark:text-[#F5F3EE] whitespace-nowrap">
                        {m.phase}
                      </td>
                      <td className="px-6 py-3 text-stone-700 dark:text-[#D4D0C8]">
                        {m.deliverable}
                      </td>
                      <td className="px-6 py-3 text-xs text-stone-600 dark:text-[#A6A29A] whitespace-nowrap">
                        {m.owner}
                      </td>
                      <td className="px-6 py-3 font-mono-tabular text-xs text-stone-700 dark:text-[#D4D0C8]">
                        {m.targetDate}
                      </td>
                      <td className="px-6 py-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onCycleMilestone(m.id)}
                          className={`text-xs font-semibold cursor-pointer hover:underline ${
                            m.status === 'Done'
                              ? 'text-[#93560D] dark:text-[#E5AE52]'
                              : m.status === 'Open'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-stone-500 dark:text-[#A6A29A]'
                          }`}
                        >
                          {m.status}
                        </button>
                      </td>
                      <td className="px-6 py-3 font-mono-tabular text-xs text-stone-500 dark:text-[#A6A29A]">
                        {m.signOffDate}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Running Monthly Executive Ops Sync Notes */}
          <section className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#141416] dark:text-[#F5F3EE]">
                  Running Monthly Executive Ops Sync Notes
                </h2>
                <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                  Newest meeting appears at the top. Keep every sync to 30 minutes with clear
                  owners.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddSync((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] rounded-lg cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Log Monthly Sync
              </button>
            </div>

            {showAddSync && (
              <form
                onSubmit={handleSyncSubmit}
                className="p-4 rounded-lg bg-[#F6F5F1] dark:bg-[#17171B]/60 border border-[#E2DFD7] dark:border-[#2B2B33] space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={syncAttendees}
                    onChange={(e) => setSyncAttendees(e.target.value)}
                    placeholder="Attendees"
                    className="px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                  />
                  <input
                    type="text"
                    value={syncLookahead}
                    onChange={(e) => setSyncLookahead(e.target.value)}
                    placeholder="60-Day Calendar Lookahead (Easter, VBS, Renewal)"
                    className="px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                  />
                </div>
                <input
                  type="text"
                  required
                  value={syncRecap}
                  onChange={(e) => setSyncRecap(e.target.value)}
                  placeholder="Sunday Health Recap (Past 4 Weeks) *"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={syncAction}
                    onChange={(e) => setSyncAction(e.target.value)}
                    placeholder="Primary Action Item — Owner · Due Date"
                    className="flex-1 px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] rounded-lg cursor-pointer"
                  >
                    Save Sync
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-4">
              {clientSyncs.length === 0 ? (
                <p className="text-sm text-stone-500 dark:text-[#A6A29A]">
                  No monthly executive sync notes recorded for this client yet.
                </p>
              ) : (
                clientSyncs.map((note) => (
                  <article
                    key={note.id}
                    className="p-5 rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] space-y-2.5 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-semibold text-[#141416] dark:text-[#F5F3EE]">
                        <span className="font-mono-tabular">{note.date}</span> — Monthly Executive
                        Ops Sync
                      </h3>
                      <span className="text-xs text-stone-500 dark:text-[#A6A29A]">
                        {note.attendees}
                      </span>
                    </div>
                    <p className="text-stone-700 dark:text-[#D4D0C8]">
                      <strong>Sunday Health Recap:</strong> {note.sundayHealthRecap}
                    </p>
                    <p className="text-stone-700 dark:text-[#D4D0C8]">
                      <strong>60-Day Lookahead:</strong> {note.upcomingLookahead}
                    </p>
                    <ul className="space-y-1 text-xs text-stone-600 dark:text-[#A6A29A] pt-1">
                      {note.actionItems.map((ai, i) => (
                        <li key={i}>· Action: {ai}</li>
                      ))}
                    </ul>
                  </article>
                ))
              )}
            </div>
          </section>

          {/* Friday LineCheck Exceptions & Incident Log */}
          <section className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl p-6 space-y-5">
            <div>
              <h2 className="font-display text-lg font-bold text-[#141416] dark:text-[#F5F3EE]">
                Friday LineCheck Exceptions &amp; Incident Log
              </h2>
              <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                Normal all-green Fridays need no entry here; log only warnings caught, incidents
                resolved, or root-cause fixes.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E2DFD7] dark:border-[#2B2B33] text-xs text-stone-500 dark:text-[#A6A29A]">
                  <tr>
                    <th className="py-2.5 pr-4 font-semibold">Date</th>
                    <th className="py-2.5 pr-4 font-semibold">System / Channel</th>
                    <th className="py-2.5 pr-4 font-semibold">Issue Observed</th>
                    <th className="py-2.5 pr-4 font-semibold">Resolution / Root-Cause Fix</th>
                    <th className="py-2.5 font-semibold text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6] dark:divide-[#2B2B33]/80">
                  {clientExceptions.map((exc) => (
                    <tr key={exc.id}>
                      <td className="py-3 pr-4 font-mono-tabular text-xs text-stone-500 dark:text-[#A6A29A] whitespace-nowrap">
                        {exc.date}
                      </td>
                      <td className="py-3 pr-4 font-medium text-[#141416] dark:text-[#F5F3EE] whitespace-nowrap">
                        {exc.systemChannel}
                      </td>
                      <td className="py-3 pr-4 text-stone-600 dark:text-[#D4D0C8]">
                        {exc.issueObserved}
                      </td>
                      <td className="py-3 pr-4 text-stone-600 dark:text-[#D4D0C8]">
                        {exc.resolution}
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onToggleExceptionStatus(exc.id)}
                          className={`inline-flex items-center gap-1 text-xs font-semibold cursor-pointer hover:underline ${
                            exc.status === 'Resolved'
                              ? 'text-[#93560D] dark:text-[#E5AE52]'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {exc.status === 'Resolved' ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5" />
                          )}
                          {exc.status}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <form
              onSubmit={handleExceptionSubmit}
              className="pt-4 border-t border-[#E2DFD7] dark:border-[#2B2B33] grid grid-cols-1 sm:grid-cols-4 gap-3"
            >
              <input
                type="text"
                value={excSystem}
                onChange={(e) => setExcSystem(e.target.value)}
                placeholder="System (e.g., Nursery Wi-Fi AP)"
                className="px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
              />
              <input
                type="text"
                value={excIssue}
                onChange={(e) => setExcIssue(e.target.value)}
                placeholder="Issue observed at Fri 3:45 PM check"
                className="px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
              />
              <input
                type="text"
                value={excFix}
                onChange={(e) => setExcFix(e.target.value)}
                placeholder="Resolution / root-cause fix"
                className="px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] rounded-lg cursor-pointer"
              >
                Log Friday Exception
              </button>
            </form>
          </section>
        </div>
      )}

      {/* SUB-TAB 5: PASTOR-TO-PASTOR REFERRAL ENGINE */}
      {subTab === 'referrals' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-6 bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#E2DFD7] dark:divide-[#2B2B33]">
            <div className="p-5">
              <p className="text-xs text-stone-500 dark:text-[#A6A29A]">Live Warm Referrals</p>
              <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#141416] dark:text-white">
                {referralKpis.totalLive}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-stone-500 dark:text-[#A6A29A]">Active Pipeline</p>
              <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#141416] dark:text-white">
                {referralKpis.activePipeline}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-stone-500 dark:text-[#A6A29A]">Referrals Won</p>
              <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#93560D] dark:text-[#E5AE52]">
                {referralKpis.wonCount}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-stone-500 dark:text-[#A6A29A]">Conversion Rate</p>
              <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#141416] dark:text-white">
                {referralKpis.conversion}%
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-stone-500 dark:text-[#A6A29A]">Won Revenue</p>
              <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#141416] dark:text-white">
                {formatCurrency(referralKpis.wonRevenue)}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-stone-500 dark:text-[#A6A29A]">$250 Credits Owed</p>
              <p className="mt-1 font-mono-tabular text-2xl font-semibold text-amber-700 dark:text-amber-400">
                {formatCurrency(referralKpis.creditsOwed)}
              </p>
            </div>
          </div>

          <section className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2DFD7] dark:border-[#2B2B33] flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#141416] dark:text-[#F5F3EE]">
                  Pastor-to-Pastor Referral Engine
                </h2>
                <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                  Sample rows are automatically excluded from live KPI totals. Schedule a 30-Min
                  Discovery Call and track $250 thank-you credit once converted.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddRef((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Log Warm Referral
              </button>
            </div>

            {showAddRef && (
              <form
                onSubmit={handleReferralSubmit}
                className="p-5 bg-[#F6F5F1] dark:bg-[#17171B]/60 border-b border-[#E2DFD7] dark:border-[#2B2B33] grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3 items-end"
              >
                <input
                  type="text"
                  required
                  value={refPastor}
                  onChange={(e) => setRefPastor(e.target.value)}
                  placeholder="Referring Pastor *"
                  className="px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                />
                <input
                  type="text"
                  value={refFromChurch}
                  onChange={(e) => setRefFromChurch(e.target.value)}
                  placeholder="Referring Church"
                  className="px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                />
                <input
                  type="text"
                  required
                  value={refTargetChurch}
                  onChange={(e) => setRefTargetChurch(e.target.value)}
                  placeholder="Referred Church *"
                  className="px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                />
                <input
                  type="text"
                  value={refTargetLeader}
                  onChange={(e) => setRefTargetLeader(e.target.value)}
                  placeholder="Referred Leader"
                  className="px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                />
                <input
                  type="text"
                  value={refNotes}
                  onChange={(e) => setRefNotes(e.target.value)}
                  placeholder="Triage notes"
                  className="px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                />
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] rounded-lg cursor-pointer"
                >
                  Save Referral
                </button>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#17171B]/50 text-xs text-stone-500 dark:text-[#A6A29A]">
                  <tr>
                    <th className="px-6 py-3 font-semibold">Referring Pastor</th>
                    <th className="px-6 py-3 font-semibold">Referred Church</th>
                    <th className="px-6 py-3 font-semibold">Pipeline Stage</th>
                    <th className="px-6 py-3 font-semibold text-right">Won Revenue</th>
                    <th className="px-6 py-3 font-semibold text-right">$250 Credit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6] dark:divide-[#2B2B33]/80">
                  {referrals.map((r) => (
                    <tr key={r.id} className="hover:bg-[#F6F5F1]/70 dark:hover:bg-[#222228]/40">
                      <td className="px-6 py-3.5">
                        <p className="font-medium text-[#141416] dark:text-[#F5F3EE]">
                          {r.referringPastor}
                        </p>
                        <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                          {r.referringChurch} · {r.dateLogged}
                          {r.isSample ? ' · Sample' : ''}
                        </p>
                      </td>
                      <td className="px-6 py-3.5">
                        <p className="font-medium text-[#141416] dark:text-[#F5F3EE]">
                          {r.referredChurch}
                        </p>
                        <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                          {r.referredLeader} · {r.notes}
                        </p>
                      </td>
                      <td className="px-6 py-3.5">
                        <select
                          aria-label={`Pipeline stage for ${r.referredChurch}`}
                          value={r.stage}
                          onChange={(e) => {
                            const nextStage = e.target.value as ReferralRecord['stage'];
                            onUpdateReferral({
                              ...r,
                              stage: nextStage,
                              wonRevenue:
                                nextStage === 'Won' && r.wonRevenue === 0 ? 1800 : r.wonRevenue,
                              creditEligible: nextStage === 'Won',
                            });
                          }}
                          className="px-2.5 py-1 text-xs font-medium rounded-md border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                        >
                          <option value="Warm Intro">Warm Intro</option>
                          <option value="60-Min Triage Scheduled">30-Min Call Scheduled</option>
                          <option value="Proposal Sent">Proposal Sent</option>
                          <option value="Won">Won</option>
                          <option value="Not Now">Not Now</option>
                        </select>
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono-tabular text-[#141416] dark:text-[#F5F3EE]">
                        {formatCurrency(r.wonRevenue)}
                      </td>
                      <td className="px-6 py-3.5 text-right whitespace-nowrap">
                        {r.creditEligible ? (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateReferral({ ...r, creditPaid: !r.creditPaid })
                            }
                            className={`text-xs font-semibold cursor-pointer hover:underline ${
                              r.creditPaid
                                ? 'text-[#93560D] dark:text-[#E5AE52]'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {r.creditPaid ? 'Paid ($250)' : 'Mark $250 Paid'}
                          </button>
                        ) : (
                          <span className="text-xs text-stone-400">Pending Win</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 6: SYSTEM ADMIN ACCESS & MULTI-ROLE SMOKE TEST                  */}
      {/* =================================================================== */}
      {subTab === 'access' && isSystemAdmin && (
        <div className="space-y-8">
          {/* A. Multi-Role Live Preview Switcher */}
          <section className="p-6 sm:p-7 rounded-xl bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-medium text-[#93560D] dark:text-[#E5AE52] inline-flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  Live Role Preview · System Admin Smoke Test
                </p>
                <h2 className="font-display text-xl font-bold text-[#141416] dark:text-[#F5F3EE]">
                  Inspect LineCheck as System Admin, User Admin, or Normal User
                </h2>
                <p className="text-sm text-stone-600 dark:text-[#A6A29A] max-w-3xl">
                  Switch roles in one click to verify how navigation, pricing, checklists, portfolio
                  privacy, release archiving, and operations access look and behave for each account
                  tier. Only visible to your verified System Admin account.
                </p>
              </div>
              {actualRole === 'system_admin' && (
                <p className="text-xs font-mono-tabular text-stone-500 dark:text-[#A6A29A] whitespace-nowrap">
                  Active View: <span className="font-semibold text-[#141416] dark:text-[#F5F3EE]">{effectiveRole}</span>
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(
                [
                  {
                    role: 'system_admin' as const,
                    title: 'System Admin (Founder)',
                    subtitle: 'joshua1and9@gmail.com · Full Governance',
                    perms: [
                      'Full Operations Hub, VLANs, SaaS & financials',
                      'Manage User Admin accounts (/admins) & seed DB',
                      'Delete portfolio studies & revoke signed releases',
                    ],
                  },
                  {
                    role: 'user_admin' as const,
                    title: 'User Admin (Delegated Ops)',
                    subtitle: '/admins/{uid} role: admin',
                    perms: [
                      'Manage client records, VLANs, SaaS & Friday logs',
                      'Edit & publish portfolio case studies & apply releases',
                      'Cannot manage admins, delete records, or revoke releases',
                    ],
                  },
                  {
                    role: 'normal_user' as const,
                    title: 'Normal User (Church Leader)',
                    subtitle: 'Any verified Google sign-in',
                    perms: [
                      'Private Sunday checklists & own Google Workspace',
                      'View public published portfolio & submit triage/release',
                      'Blocked from Operations Hub & Manage Mode (UI + DB)',
                    ],
                  },
                ] as const
              ).map((tier) => {
                const isActiveRole = effectiveRole === tier.role;
                return (
                  <div
                    key={tier.role}
                    className={`p-5 rounded-xl border flex flex-col justify-between gap-4 ${
                      isActiveRole
                        ? 'border-[#B46E15] dark:border-[#D99B38] bg-[#D99B38]/8 dark:bg-[#D99B38]/12'
                        : 'border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1]/60 dark:bg-[#131317]'
                    }`}
                  >
                    <div className="space-y-2">
                      <p className="font-display text-base font-bold text-[#141416] dark:text-[#F5F3EE]">
                        {tier.title}
                      </p>
                      <p className="text-xs font-mono-tabular text-stone-500 dark:text-[#A6A29A]">
                        {tier.subtitle}
                      </p>
                      <ul className="pt-1 space-y-1.5 text-xs text-stone-600 dark:text-[#D4D0C8]">
                        {tier.perms.map((p) => (
                          <li key={p}>· {p}</li>
                        ))}
                      </ul>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPreviewRole(tier.role)}
                      disabled={isActiveRole}
                      className={`w-full py-2 px-3 text-xs font-semibold rounded-lg cursor-pointer ${
                        isActiveRole
                          ? 'bg-[#17171B] dark:bg-[#D99B38] text-[#F5F3EE] dark:text-[#111113] opacity-90 cursor-default'
                          : 'bg-white dark:bg-[#17171B] border border-[#D1CCC1] dark:border-[#35353F] text-[#141416] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#222228]'
                      }`}
                    >
                      {isActiveRole ? 'Currently Viewing' : `Preview as ${tier.title.split(' ')[0]} ${tier.title.split(' ')[1]}`}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* B. Interactive Offering Smoke-Test Checklist */}
          <section className="p-6 sm:p-7 rounded-xl bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1">
                <p className="text-xs font-medium text-[#93560D] dark:text-[#E5AE52] inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  Launch Readiness · Offering Verification
                </p>
                <h2 className="font-display text-xl font-bold text-[#141416] dark:text-[#F5F3EE]">
                  Smoke-test every LineCheck offering
                </h2>
              </div>
              <span className="font-mono-tabular text-xs font-semibold text-[#93560D] dark:text-[#E5AE52]">
                {Object.values(smokeChecks).filter(Boolean).length} / {SMOKE_TEST_ITEMS.length} verified
              </span>
            </div>

            <div className="divide-y divide-[#E2DFD7] dark:divide-[#2B2B33] border-t border-[#E2DFD7] dark:border-[#2B2B33]">
              {SMOKE_TEST_ITEMS.map((item) => {
                const checked = Boolean(smokeChecks[item.id]);
                return (
                  <div
                    key={item.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <label className="flex items-start gap-3 cursor-pointer flex-1">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSmokeChecks((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                        }
                        className="mt-1 h-4 w-4 rounded border-[#D1CCC1] accent-[#B46E15] dark:accent-[#D99B38] cursor-pointer"
                      />
                      <span className="space-y-0.5">
                        <span
                          className={`block text-sm font-semibold ${
                            checked
                              ? 'line-through text-stone-400 dark:text-[#6E6A63]'
                              : 'text-[#141416] dark:text-[#F5F3EE]'
                          }`}
                        >
                          {item.offering}
                        </span>
                        <span className="block text-xs text-stone-600 dark:text-[#A6A29A]">
                          {item.verify}
                        </span>
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => onNavigate(item.view)}
                      className="text-xs font-semibold text-[#93560D] dark:text-[#E5AE52] hover:underline whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
                    >
                      Open &amp; Test →
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* C. Delegated User Admin Directory (/admins/{uid}) */}
          <section className="p-6 sm:p-7 rounded-xl bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-medium text-[#93560D] dark:text-[#E5AE52] inline-flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" aria-hidden="true" />
                  Firestore RBAC Directory (/admins)
                </p>
                <h2 className="font-display text-xl font-bold text-[#141416] dark:text-[#F5F3EE]">
                  Manage System Admin &amp; User Admin accounts
                </h2>
                <p className="text-xs sm:text-sm text-stone-600 dark:text-[#A6A29A]">
                  Grant delegated User Admin access to a teammate by adding their Firebase User UID
                  and verified Google email address. Your UID:{' '}
                  <span className="font-mono-tabular text-[#141416] dark:text-[#F5F3EE]">
                    {user?.uid ?? '—'}
                  </span>
                </p>
              </div>
            </div>

            {adminStatusMsg && (
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-xs text-emerald-900 dark:text-emerald-200">
                {adminStatusMsg}
              </div>
            )}
            {adminErrorMsg && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-xs text-red-800 dark:text-red-300"
              >
                {adminErrorMsg}
              </div>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setAdminStatusMsg(null);
                setAdminErrorMsg(null);
                if (!adminUidInput.trim() || !adminEmailInput.trim()) {
                  setAdminErrorMsg('Enter both the teammate’s Firebase UID and Google email.');
                  return;
                }
                setSaving(true);
                try {
                  await onSaveAdmin(adminUidInput.trim(), adminEmailInput.trim(), adminRoleInput);
                  setAdminStatusMsg(
                    `Saved ${adminRoleInput === 'founder' ? 'System Admin' : 'User Admin'} access for ${adminEmailInput.trim()}.`
                  );
                  setAdminUidInput('');
                  setAdminEmailInput('');
                  setAdminRoleInput('admin');
                } catch (err) {
                  setAdminErrorMsg(
                    err instanceof Error ? err.message : 'Unable to save admin account.'
                  );
                } finally {
                  setSaving(false);
                }
              }}
              className="grid grid-cols-1 md:grid-cols-12 gap-3 p-4 rounded-lg bg-[#F6F5F1]/80 dark:bg-[#131317] border border-[#E2DFD7] dark:border-[#2B2B33]"
            >
              <div className="md:col-span-4">
                <label htmlFor="admin-uid" className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1">
                  Firebase UID *
                </label>
                <input
                  id="admin-uid"
                  type="text"
                  value={adminUidInput}
                  onChange={(e) => setAdminUidInput(e.target.value)}
                  placeholder="Paste user Firebase UID"
                  className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                />
              </div>
              <div className="md:col-span-4">
                <label htmlFor="admin-email" className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1">
                  Verified Google Email *
                </label>
                <input
                  id="admin-email"
                  type="email"
                  value={adminEmailInput}
                  onChange={(e) => setAdminEmailInput(e.target.value)}
                  placeholder="ops@linechecktechnology.com"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                />
              </div>
              <div className="md:col-span-2">
                <label htmlFor="admin-role" className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1">
                  Role
                </label>
                <select
                  id="admin-role"
                  value={adminRoleInput}
                  onChange={(e) => setAdminRoleInput(e.target.value as 'admin' | 'founder')}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                >
                  <option value="admin">User Admin</option>
                  <option value="founder">System Admin</option>
                </select>
              </div>
              <div className="md:col-span-2 flex items-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                  Grant Role
                </button>
              </div>
            </form>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[#E2DFD7] dark:border-[#2B2B33] text-xs text-stone-500 dark:text-[#A6A29A]">
                    <th className="py-2.5 pr-4 font-semibold">Email</th>
                    <th className="py-2.5 px-4 font-semibold">Firebase UID</th>
                    <th className="py-2.5 px-4 font-semibold">Role</th>
                    <th className="py-2.5 pl-4 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2DFD7] dark:divide-[#2B2B33]">
                  <tr>
                    <td className="py-3 pr-4 font-medium text-[#141416] dark:text-[#F5F3EE]">
                      joshua1and9@gmail.com
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-xs text-stone-500 dark:text-[#A6A29A]">
                      {user?.uid ?? 'Primary Founder'}
                    </td>
                    <td className="py-3 px-4 font-semibold text-[#93560D] dark:text-[#E5AE52]">
                      System Admin (Primary)
                    </td>
                    <td className="py-3 pl-4 text-right text-xs text-stone-400">Protected</td>
                  </tr>
                  {admins.map((adm) => (
                    <tr key={adm.uid}>
                      <td className="py-3 pr-4 font-medium text-[#141416] dark:text-[#F5F3EE]">
                        {adm.email}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-xs text-stone-500 dark:text-[#A6A29A]">
                        {adm.uid}
                      </td>
                      <td className="py-3 px-4 font-medium text-stone-700 dark:text-[#D4D0C8]">
                        {adm.role === 'founder' ? 'System Admin' : 'User Admin'}
                      </td>
                      <td className="py-3 pl-4 text-right">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={async () => {
                            setSaving(true);
                            try {
                              await onDeleteAdmin(adm.uid);
                              setAdminStatusMsg(`Removed delegated access for ${adm.email}.`);
                            } finally {
                              setSaving(false);
                            }
                          }}
                          className="text-xs font-semibold text-red-700 dark:text-red-400 hover:underline disabled:opacity-50 cursor-pointer"
                        >
                          Revoke
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
        </>
      )}
    </div>
  );
}

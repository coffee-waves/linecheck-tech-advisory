import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  ActiveView,
  AdminAccountRecord,
  ChurchProfile,
  ClientEngagement,
  DisplayPermission,
  FridayException,
  GovernanceDecision,
  MonthlySyncNote,
  PortfolioCaseStudy,
  ProjectMilestone,
  ReferralRecord,
  ReleaseAuthorization,
  SaasEntry,
  SavedChecklist,
  TriageInquiry,
} from './types/linecheck';
import { useTheme } from './hooks/useTheme';
import { useAuth } from './context/AuthContext';
import {
  appendGovernanceDecisionDoc,
  createChecklistDoc,
  createClientWithProfile,
  createExceptionDoc,
  createReferralDoc,
  createSaasDoc,
  createSyncNoteDoc,
  deleteAdminAccount,
  deleteChecklistDoc,
  deleteFounderCaseStudy,
  deleteReleaseDoc,
  deleteSaasDoc,
  fetchAdminDirectory,
  fetchFounderOperationsData,
  fetchFounderPortfolio,
  fetchPublicPortfolio,
  importFounderPortfolioBatch,
  saveFounderCaseStudy,
  seedLineCheckStarterData,
  submitPublicReleaseAuthorization,
  submitPublicTriageInquiry,
  subscribeUserChecklists,
  updateChecklistDoc,
  updateClientDoc,
  updateExceptionStatusDoc,
  updateMilestoneDoc,
  updateReferralDoc,
  updateSaasMfaDoc,
  upsertAdminAccount,
} from './lib/firestoreService';
import { TopNav } from './components/TopNav';
import { OverviewPage } from './components/OverviewPage';
import { ChecklistsDashboard } from './components/ChecklistsDashboard';
import { PortfolioView } from './components/PortfolioView';
import { OperationsHub } from './components/OperationsHub';
import { ReleaseFormView } from './components/ReleaseFormView';
import { WorkspaceHub } from './components/WorkspaceHub';
import { SiteChatWidget } from './components/SiteChatWidget';
import { FooterDeployBadge } from './components/DeploymentSyncPanel';

function resolveReleasePermission(release: Omit<ReleaseAuthorization, 'id' | 'submittedAt'>): DisplayPermission {
  if (release.optionDApprovedQuote || release.optionCLogoDisplay) {
    return 'Named + Logo + Quote';
  }
  if (release.optionBNamedCity) {
    return 'Named + City';
  }
  if (release.optionEPrivateRefCalls) {
    return 'Private Reference Calls Only';
  }
  return 'Anonymized Only';
}

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const {
    user,
    authReady,
    actualRole,
    effectiveRole,
    isPreviewingRole,
    isSystemAdmin,
    isFounder,
    setPreviewRole,
  } = useAuth();
  const [activeView, setActiveView] = useState<ActiveView>('overview');

  // Checklists (Real-time private per-user Firestore subscription)
  const [checklists, setChecklists] = useState<SavedChecklist[]>([]);
  const [checklistsLoading, setChecklistsLoading] = useState(false);
  const [checklistsError, setChecklistsError] = useState<string | null>(null);

  // Portfolio (Public projection for visitors; full records for Founder)
  const [portfolio, setPortfolio] = useState<PortfolioCaseStudy[]>([]);
  const [portfolioLoading, setPortfolioLoading] = useState(true);

  // Founder Operations Hub collections
  const [opsLoading, setOpsLoading] = useState(false);
  const [seeded, setSeeded] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [clients, setClients] = useState<ClientEngagement[]>([]);
  const [profiles, setProfiles] = useState<ChurchProfile[]>([]);
  const [saasEntries, setSaasEntries] = useState<SaasEntry[]>([]);
  const [milestones, setMilestones] = useState<ProjectMilestone[]>([]);
  const [syncNotes, setSyncNotes] = useState<MonthlySyncNote[]>([]);
  const [exceptions, setExceptions] = useState<FridayException[]>([]);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [releases, setReleases] = useState<ReleaseAuthorization[]>([]);
  const [inquiries, setInquiries] = useState<TriageInquiry[]>([]);
  const [admins, setAdmins] = useState<AdminAccountRecord[]>([]);

  const loadFounderWorkspace = useCallback(async (canLoadAdmins: boolean) => {
    setPortfolioLoading(true);
    setOpsLoading(true);
    try {
      const [founderPortfolio, opsData, adminList] = await Promise.all([
        fetchFounderPortfolio(),
        fetchFounderOperationsData(),
        canLoadAdmins ? fetchAdminDirectory() : Promise.resolve([]),
      ]);
      setPortfolio(founderPortfolio);
      setClients(opsData.clients);
      setProfiles(opsData.profiles);
      setSaasEntries(opsData.saasEntries);
      setMilestones(opsData.milestones);
      setSyncNotes(opsData.syncNotes);
      setExceptions(opsData.exceptions);
      setReferrals(opsData.referrals);
      setInquiries(opsData.inquiries);
      setReleases(opsData.releases);
      setSeeded(opsData.seeded);
      setAdmins(adminList);
    } catch (err) {
      console.error('Failed to load Founder workspace:', err);
    } finally {
      setPortfolioLoading(false);
      setOpsLoading(false);
    }
  }, []);

  // Load Portfolio & Operations data once Auth resolves (based on actual verified role)
  useEffect(() => {
    if (!authReady) return;

    if (actualRole === 'system_admin' || actualRole === 'user_admin') {
      void loadFounderWorkspace(actualRole === 'system_admin');
      return;
    }

    // Clear Founder-only state when signed out or signed in as non-founder
    setClients([]);
    setProfiles([]);
    setSaasEntries([]);
    setMilestones([]);
    setSyncNotes([]);
    setExceptions([]);
    setReferrals([]);
    setInquiries([]);
    setReleases([]);
    setAdmins([]);
    setOpsLoading(false);

    let active = true;
    setPortfolioLoading(true);
    fetchPublicPortfolio()
      .then((studies) => {
        if (active) setPortfolio(studies);
      })
      .catch((err) => {
        console.error('Failed to load public portfolio:', err);
      })
      .finally(() => {
        if (active) setPortfolioLoading(false);
      });

    return () => {
      active = false;
    };
  }, [authReady, actualRole, loadFounderWorkspace]);

  // Real-time subscription for signed-in user's private checklists
  useEffect(() => {
    if (!authReady) return;

    if (!user || !user.emailVerified) {
      setChecklists([]);
      setChecklistsLoading(false);
      setChecklistsError(null);
      return;
    }

    setChecklistsLoading(true);
    setChecklistsError(null);
    const unsubscribe = subscribeUserChecklists(
      user.uid,
      (lists) => {
        setChecklists(lists);
        setChecklistsLoading(false);
        setChecklistsError(null);
      },
      (err) => {
        setChecklistsLoading(false);
        setChecklistsError(err.message);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [authReady, user]);

  const foundingSlotsLeft = useMemo(() => {
    const liveCount = portfolio.filter((p) => !p.isSample).length;
    return Math.max(0, 3 - liveCount);
  }, [portfolio]);

  const handleNavigate = (view: ActiveView) => {
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBookTriage = () => {
    setActiveView('overview');
    setTimeout(() => {
      const target = document.getElementById('triage-intake');
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const displayedPortfolio = useMemo(
    () => (isFounder ? portfolio : portfolio.filter((p) => p.publishedOnWeb)),
    [isFounder, portfolio]
  );

  // One-Click System Admin Starter Data Import
  const handleSeedStarterData = async () => {
    if (!user || !isSystemAdmin || seeding) return;
    setSeeding(true);
    try {
      await seedLineCheckStarterData(user.uid);
      await loadFounderWorkspace(actualRole === 'system_admin');
    } finally {
      setSeeding(false);
    }
  };

  // System Admin RBAC Directory handlers (/admins/{uid})
  const handleSaveAdmin = async (uid: string, email: string, role: 'founder' | 'admin') => {
    if (!isSystemAdmin) return;
    const saved = await upsertAdminAccount(uid, email, role);
    setAdmins((prev) => {
      const exists = prev.some((a) => a.uid === saved.uid);
      const next = exists
        ? prev.map((a) => (a.uid === saved.uid ? saved : a))
        : [...prev, saved];
      return next.sort((a, b) => a.email.localeCompare(b.email));
    });
  };

  const handleDeleteAdmin = async (uid: string) => {
    if (!isSystemAdmin) return;
    await deleteAdminAccount(uid);
    setAdmins((prev) => prev.filter((a) => a.uid !== uid));
  };

  // Checklist handlers (Private per-user Firestore CRUD)
  const handleCreateChecklist = async (draft: Omit<SavedChecklist, 'id' | 'updatedAt'>) => {
    if (!user) throw new Error('Sign in required to create checklists.');
    return createChecklistDoc(user.uid, draft);
  };

  const handleUpdateChecklist = async (updated: SavedChecklist) => {
    await updateChecklistDoc(updated);
  };

  const handleDeleteChecklist = async (id: string) => {
    await deleteChecklistDoc(id);
  };

  // Portfolio handlers (Founder-only atomic sync to portfolioRecords + publicPortfolio)
  const handleSaveCaseStudy = async (study: PortfolioCaseStudy, isExisting: boolean) => {
    const saved = await saveFounderCaseStudy(study, isExisting);
    setPortfolio((prev) => {
      const exists = prev.some((item) => item.id === saved.id);
      return exists
        ? prev.map((item) => (item.id === saved.id ? saved : item))
        : [saved, ...prev];
    });
  };

  const handleDeleteCaseStudy = async (id: string) => {
    if (!isSystemAdmin) return;
    await deleteFounderCaseStudy(id);
    setPortfolio((prev) => prev.filter((item) => item.id !== id));
  };

  const handleImportPortfolio = async (studies: PortfolioCaseStudy[]) => {
    const imported = await importFounderPortfolioBatch(studies);
    setPortfolio((prev) => {
      const map = new Map(prev.map((p) => [p.id, p]));
      for (const item of imported) {
        map.set(item.id, item);
      }
      return Array.from(map.values());
    });
  };

  // Operations handlers (Founder-only Firestore CRUD)
  const handleAddClient = async (client: Omit<ClientEngagement, 'id'>) => {
    const { client: createdClient, profile: createdProfile } =
      await createClientWithProfile(client);
    setClients((prev) => [...prev, createdClient]);
    setProfiles((prev) => [...prev, createdProfile]);
  };

  const handleUpdateClient = async (updated: ClientEngagement) => {
    await updateClientDoc(updated);
    setClients((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  };

  const handleAddDecision = async (clientId: string, decision: Omit<GovernanceDecision, 'id'>) => {
    const targetProfile = profiles.find((p) => p.clientId === clientId);
    if (!targetProfile) return;
    const created = await appendGovernanceDecisionDoc(targetProfile, decision);
    setProfiles((prev) =>
      prev.map((profile) =>
        profile.clientId === clientId
          ? {
              ...profile,
              lastUpdated: new Date().toLocaleDateString('en-US'),
              decisions: [created, ...profile.decisions],
            }
          : profile
      )
    );
  };

  const handleAddSaas = async (entry: Omit<SaasEntry, 'id'>) => {
    const created = await createSaasDoc(entry);
    setSaasEntries((prev) => [...prev, created]);
  };

  const handleToggleSaasMfa = async (id: string) => {
    const target = saasEntries.find((row) => row.id === id);
    if (!target) return;
    const nextMfa: 'Yes' | 'No' | 'N/A' = target.mfaEnforced === 'Yes' ? 'No' : 'Yes';
    await updateSaasMfaDoc(id, nextMfa);
    setSaasEntries((prev) =>
      prev.map((row) => (row.id === id ? { ...row, mfaEnforced: nextMfa } : row))
    );
  };

  const handleDeleteSaas = async (id: string) => {
    if (!isSystemAdmin) return;
    await deleteSaasDoc(id);
    setSaasEntries((prev) => prev.filter((row) => row.id !== id));
  };

  const handleCycleMilestone = async (id: string) => {
    const target = milestones.find((m) => m.id === id);
    if (!target) return;
    const nextStatus: ProjectMilestone['status'] =
      target.status === 'Planned' ? 'Open' : target.status === 'Open' ? 'Done' : 'Planned';
    const todayShort = new Date().toLocaleDateString('en-US', {
      month: '2-digit',
      day: '2-digit',
    });
    const nextSignOff = nextStatus === 'Done' ? todayShort : '—';
    await updateMilestoneDoc(id, nextStatus, nextSignOff);
    setMilestones((prev) =>
      prev.map((m) => (m.id === id ? { ...m, status: nextStatus, signOffDate: nextSignOff } : m))
    );
  };

  const handleAddSyncNote = async (note: Omit<MonthlySyncNote, 'id'>) => {
    const created = await createSyncNoteDoc(note);
    setSyncNotes((prev) => [created, ...prev]);
  };

  const handleAddException = async (exc: Omit<FridayException, 'id'>) => {
    const created = await createExceptionDoc(exc);
    setExceptions((prev) => [created, ...prev]);
  };

  const handleToggleExceptionStatus = async (id: string) => {
    const target = exceptions.find((exc) => exc.id === id);
    if (!target) return;
    const nextStatus: FridayException['status'] =
      target.status === 'Resolved' ? 'Open' : 'Resolved';
    await updateExceptionStatusDoc(id, nextStatus);
    setExceptions((prev) =>
      prev.map((exc) => (exc.id === id ? { ...exc, status: nextStatus } : exc))
    );
  };

  const handleAddReferral = async (ref: Omit<ReferralRecord, 'id'>) => {
    const created = await createReferralDoc(ref);
    setReferrals((prev) => [created, ...prev]);
  };

  const handleUpdateReferral = async (updated: ReferralRecord) => {
    await updateReferralDoc(updated);
    setReferrals((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
  };

  // Public Write-Only Triage Intake
  const handleSubmitInquiry = async (inquiry: Omit<TriageInquiry, 'id' | 'submittedAt'>) => {
    const created = await submitPublicTriageInquiry(inquiry);
    if (isFounder) {
      setInquiries((prev) => [created, ...prev]);
    }
  };

  // Apply signed release permissions to matching Founder portfolio records
  const handleApplyReleaseToPortfolio = async (
    release: Omit<ReleaseAuthorization, 'id' | 'submittedAt'>
  ) => {
    if (!isFounder) return;
    const permission = resolveReleasePermission(release);
    const matching = portfolio.filter(
      (study) => study.actualChurchName.toLowerCase() === release.churchName.toLowerCase()
    );

    for (const study of matching) {
      const updatedStudy: PortfolioCaseStudy = {
        ...study,
        releaseSigned: true,
        displayPermission: permission,
        approvedQuote: release.approvedQuoteText || study.approvedQuote,
        approvedAttribution: release.approvedAttribution || study.approvedAttribution,
      };
      await saveFounderCaseStudy(updatedStudy, true);
    }

    if (matching.length > 0) {
      setPortfolio((prev) =>
        prev.map((study) =>
          study.actualChurchName.toLowerCase() === release.churchName.toLowerCase()
            ? {
                ...study,
                releaseSigned: true,
                displayPermission: permission,
                approvedQuote: release.approvedQuoteText || study.approvedQuote,
                approvedAttribution: release.approvedAttribution || study.approvedAttribution,
              }
            : study
        )
      );
    }
  };

  // Public Write-Only Release Authorization (also auto-syncs portfolio when submitted by Founder)
  const handleSubmitRelease = async (
    release: Omit<ReleaseAuthorization, 'id' | 'submittedAt'>
  ) => {
    const created = await submitPublicReleaseAuthorization(release);
    if (isFounder) {
      setReleases((prev) => [created, ...prev]);
      await handleApplyReleaseToPortfolio(release);
    }
  };

  const handleRevokeRelease = async (id: string) => {
    if (!isSystemAdmin) return;
    const target = releases.find((r) => r.id === id);
    await deleteReleaseDoc(id);
    setReleases((prev) => prev.filter((r) => r.id !== id));

    if (target) {
      const matching = portfolio.filter(
        (study) => study.actualChurchName.toLowerCase() === target.churchName.toLowerCase()
      );
      for (const study of matching) {
        await saveFounderCaseStudy(
          {
            ...study,
            releaseSigned: false,
            displayPermission: 'Anonymized Only',
          },
          true
        );
      }
      if (matching.length > 0) {
        setPortfolio((prev) =>
          prev.map((study) =>
            study.actualChurchName.toLowerCase() === target.churchName.toLowerCase()
              ? { ...study, releaseSigned: false, displayPermission: 'Anonymized Only' }
              : study
          )
        );
      }
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F5F1] dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE]">
      <TopNav
        activeView={activeView}
        onNavigate={handleNavigate}
        onBookTriage={handleBookTriage}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      {/* Slim Role Preview Bar — visible ONLY while System Admin is actively smoke-testing another role */}
      {isPreviewingRole && (
        <div className="border-b border-[#B46E15]/40 dark:border-[#D99B38]/40 bg-[#D99B38]/12 dark:bg-[#1E1A12]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="font-medium text-[#7A4508] dark:text-[#F3CB7C]">
              Role Preview Active:{' '}
              <strong>
                {effectiveRole === 'user_admin' ? 'User Admin (Delegated Ops)' : 'Normal User (Church Leader)'}
              </strong>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setPreviewRole('system_admin')}
                className="px-2.5 py-1 rounded border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE] font-medium hover:bg-[#EFECE6] dark:hover:bg-[#222228] cursor-pointer"
              >
                System Admin
              </button>
              <button
                type="button"
                onClick={() => setPreviewRole('user_admin')}
                className={`px-2.5 py-1 rounded border font-medium cursor-pointer ${
                  effectiveRole === 'user_admin'
                    ? 'border-[#B46E15] dark:border-[#D99B38] bg-[#17171B] dark:bg-[#D99B38] text-[#F5F3EE] dark:text-[#111113]'
                    : 'border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]'
                }`}
              >
                User Admin
              </button>
              <button
                type="button"
                onClick={() => setPreviewRole('normal_user')}
                className={`px-2.5 py-1 rounded border font-medium cursor-pointer ${
                  effectiveRole === 'normal_user'
                    ? 'border-[#B46E15] dark:border-[#D99B38] bg-[#17171B] dark:bg-[#D99B38] text-[#F5F3EE] dark:text-[#111113]'
                    : 'border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]'
                }`}
              >
                Normal User
              </button>
              <button
                type="button"
                onClick={() => setPreviewRole(null)}
                className="ml-1 font-semibold text-[#93560D] dark:text-[#E5AE52] hover:underline cursor-pointer"
              >
                Exit Preview
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="flex-1">
        {activeView === 'overview' && (
          <OverviewPage
            portfolio={displayedPortfolio}
            foundingSlotsLeft={foundingSlotsLeft}
            onNavigate={handleNavigate}
            onSubmitInquiry={handleSubmitInquiry}
          />
        )}

        {activeView === 'checklists' && (
          <ChecklistsDashboard
            checklists={checklists}
            loading={checklistsLoading}
            syncError={checklistsError}
            onCreateChecklist={handleCreateChecklist}
            onUpdateChecklist={handleUpdateChecklist}
            onDeleteChecklist={handleDeleteChecklist}
          />
        )}

        {activeView === 'portfolio' && (
          <PortfolioView
            portfolio={displayedPortfolio}
            loading={portfolioLoading}
            onSaveCaseStudy={handleSaveCaseStudy}
            onDeleteCaseStudy={handleDeleteCaseStudy}
            onImportPortfolio={handleImportPortfolio}
            onNavigate={handleNavigate}
          />
        )}

        {activeView === 'workspace' && (
          <WorkspaceHub
            suggestedClientTags={clients.map((c) => c.churchName)}
          />
        )}

        {activeView === 'operations' && (
          <OperationsHub
            clients={clients}
            profiles={profiles}
            saasEntries={saasEntries}
            milestones={milestones}
            syncNotes={syncNotes}
            exceptions={exceptions}
            referrals={referrals}
            inquiries={inquiries}
            admins={admins}
            loading={opsLoading}
            seeded={seeded}
            seeding={seeding}
            onSeedStarterData={handleSeedStarterData}
            onNavigate={handleNavigate}
            onAddClient={handleAddClient}
            onUpdateClient={handleUpdateClient}
            onAddDecision={handleAddDecision}
            onAddSaas={handleAddSaas}
            onToggleSaasMfa={handleToggleSaasMfa}
            onDeleteSaas={handleDeleteSaas}
            onCycleMilestone={handleCycleMilestone}
            onAddSyncNote={handleAddSyncNote}
            onAddException={handleAddException}
            onToggleExceptionStatus={handleToggleExceptionStatus}
            onAddReferral={handleAddReferral}
            onUpdateReferral={handleUpdateReferral}
            onSaveAdmin={handleSaveAdmin}
            onDeleteAdmin={handleDeleteAdmin}
          />
        )}

        {activeView === 'release' && (
          <ReleaseFormView
            releases={releases}
            onSubmitRelease={handleSubmitRelease}
            onApplyReleaseToPortfolio={handleApplyReleaseToPortfolio}
            onRevokeRelease={handleRevokeRelease}
          />
        )}
      </main>

      <footer className="border-t border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#141417] mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-stone-500 dark:text-[#A6A29A]">
          <div className="space-y-1">
            <p className="font-display text-sm font-bold text-[#141416] dark:text-[#F5F3EE]">
              LineCheck Tech Advisory, LLC · linechecktechnology.com
            </p>
            <p>
              Founder: Josh Felts, B.S. Computer Science · Dickson &amp; Greater Nashville, TN ·
              Vendor-Neutral Church Technology Stewardship
            </p>
            <FooterDeployBadge
              isFounder={isFounder}
              onOpenOperations={() => handleNavigate('operations')}
            />
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => handleNavigate('overview')}
              className="hover:text-[#141416] dark:hover:text-[#F5F3EE] cursor-pointer"
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('checklists')}
              className="hover:text-[#141416] dark:hover:text-[#F5F3EE] cursor-pointer"
            >
              Checklists
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('portfolio')}
              className="hover:text-[#141416] dark:hover:text-[#F5F3EE] cursor-pointer"
            >
              Portfolio
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('workspace')}
              className="hover:text-[#141416] dark:hover:text-[#F5F3EE] cursor-pointer"
            >
              Workspace
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('operations')}
              className="hover:text-[#141416] dark:hover:text-[#F5F3EE] cursor-pointer"
            >
              Operations
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('release')}
              className="hover:text-[#141416] dark:hover:text-[#F5F3EE] cursor-pointer"
            >
              Release Form
            </button>
          </div>
        </div>
      </footer>

      <SiteChatWidget onBookCall={handleBookTriage} />
    </div>
  );
}

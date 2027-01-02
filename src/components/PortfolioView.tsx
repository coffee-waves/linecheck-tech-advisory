import { useState, useRef, type ChangeEvent, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Download,
  Lock,
  LogIn,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  ActiveView,
  DisplayPermission,
  PortfolioCaseStudy,
  ServiceTier,
} from '../types/linecheck';
import { PASTOR_QUOTE_PROMPTS } from '../data/seedData';
import { useAuth } from '../context/AuthContext';

interface PortfolioViewProps {
  portfolio: PortfolioCaseStudy[];
  loading: boolean;
  onSaveCaseStudy: (study: PortfolioCaseStudy, isExisting: boolean) => Promise<void>;
  onDeleteCaseStudy: (id: string) => Promise<void>;
  onImportPortfolio: (studies: PortfolioCaseStudy[]) => Promise<void>;
  onNavigate: (view: ActiveView) => void;
}

const EMPTY_FORM: Omit<PortfolioCaseStudy, 'id'> = {
  portfolioId: 'LC-001',
  actualChurchName: '',
  anonymizedLabel: 'Middle Tennessee Church · ~350 Attendance',
  countyCityState: 'Dickson County, TN',
  attendanceCampuses: '~350 Weekly Attendance · 1 Campus',
  serviceTier: '14-Day Tech Soundcheck',
  engagementStatus: 'Committed',
  timeframe: 'Q1 2027',
  referralSource: '',
  releaseSigned: false,
  displayPermission: 'Anonymized Only',
  publishedOnWeb: true,
  isSample: false,
  headline: '',
  beforeSundayRisk: '',
  beforeStewardshipRisk: '',
  beforeGovernanceRisk: '',
  deliverables: [''],
  metrics: [
    { value: '99.9%', label: 'Sunday Check-In Uptime', source: 'Friday LineCheck logs' },
    { value: '$3,600', label: 'Annual SaaS Savings', source: 'SaaS Register' },
    { value: '14 Days', label: 'Audit to Board Roadmap', source: 'SOW completion' },
  ],
  platformsCovered: ['Planning Center', 'UniFi Network', '1Password'],
  approvedQuote: '',
  approvedAttribution: '',
};

export function PortfolioView({
  portfolio,
  loading,
  onSaveCaseStudy,
  onDeleteCaseStudy,
  onImportPortfolio,
  onNavigate,
}: PortfolioViewProps) {
  const { user, isFounder, isSystemAdmin, signingIn, signInWithGoogle } = useAuth();
  const [founderMode, setFounderMode] = useState(false);
  const [founderNotice, setFounderNotice] = useState<string | null>(null);
  const [tierFilter, setTierFilter] = useState<'All' | ServiceTier>('All');
  const [showPrompts, setShowPrompts] = useState(false);
  const [copiedPrompts, setCopiedPrompts] = useState(false);
  const [editingStudy, setEditingStudy] = useState<PortfolioCaseStudy | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formState, setFormState] = useState<Omit<PortfolioCaseStudy, 'id'>>(EMPTY_FORM);
  const [deliverablesText, setDeliverablesText] = useState('');
  const [platformsText, setPlatformsText] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeFounderMode = isFounder && founderMode;

  const liveRows = portfolio.filter((p) => !p.isSample);
  const liveCommitments = liveRows.length;
  const publishedLive = liveRows.filter((p) => p.publishedOnWeb).length;
  const signedReleases = liveRows.filter((p) => p.releaseSigned).length;
  const namedPublic = liveRows.filter(
    (p) =>
      p.publishedOnWeb &&
      p.releaseSigned &&
      (p.displayPermission === 'Named + City' || p.displayPermission === 'Named + Logo + Quote')
  ).length;
  const foundingSlotsLeft = Math.max(0, 3 - liveCommitments);

  const visibleStudies = portfolio.filter((study) => {
    if (!activeFounderMode && !study.publishedOnWeb) return false;
    if (tierFilter !== 'All' && study.serviceTier !== tierFilter) return false;
    return true;
  });

  const handleToggleFounderMode = () => {
    setFounderNotice(null);
    if (!isFounder) {
      setFounderNotice(
        user
          ? 'Founder Manage Mode is restricted to the verified LineCheck founder account.'
          : 'Sign in with your verified Founder Google account to unlock Founder Manage Mode.'
      );
      return;
    }
    setFounderMode((prev) => !prev);
  };

  const openAddModal = () => {
    const nextNum = String(liveRows.length + 1).padStart(3, '0');
    setEditingStudy(null);
    setFormState({
      ...EMPTY_FORM,
      portfolioId: `LC-${nextNum}`,
    });
    setDeliverablesText(
      'Completed 50-Point LineCheck Soundcheck and segmented Guest/Kids/A/V networks\nAudited SaaS renewals and activated verified 501(c)(3) nonprofit grants\nEstablished weekly Friday LineCheck Pre-Flight and dual-custodian password vault'
    );
    setPlatformsText(
      'Planning Center, UniFi Network, ProPresenter, Microsoft 365 Nonprofit, 1Password'
    );
    setIsModalOpen(true);
  };

  const openEditModal = (study: PortfolioCaseStudy) => {
    setEditingStudy(study);
    const { id: _id, ...rest } = study;
    setFormState(rest);
    setDeliverablesText(study.deliverables.join('\n'));
    setPlatformsText(study.platformsCovered.join(', '));
    setIsModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!formState.headline.trim()) return;

    const deliverables = deliverablesText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 10);
    const platformsCovered = platformsText
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)
      .slice(0, 15);

    const safePermission: DisplayPermission = formState.releaseSigned
      ? formState.displayPermission
      : 'Anonymized Only';

    const studyToSave: PortfolioCaseStudy = {
      ...formState,
      id: editingStudy ? editingStudy.id : `cs-${Date.now()}`,
      displayPermission: safePermission,
      deliverables:
        deliverables.length > 0 ? deliverables : ['Completed LineCheck engagement deliverables'],
      platformsCovered,
    };

    setSaving(true);
    try {
      await onSaveCaseStudy(studyToSave, Boolean(editingStudy));
      setIsModalOpen(false);
      setEditingStudy(null);
      setStatusMessage('Case study saved to Firestore and public portfolio synced.');
    } catch {
      setStatusMessage('Unable to save case study right now. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      source: 'LineCheck Tech Advisory — Founder Manage Mode',
      foundingPartnerSlotsLeft: foundingSlotsLeft,
      portfolio,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'portfolio.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const items: PortfolioCaseStudy[] = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed.portfolio)
            ? parsed.portfolio
            : [];
        if (items.length === 0) {
          setStatusMessage('No portfolio case studies found in that JSON file.');
          return;
        }
        setSaving(true);
        await onImportPortfolio(items);
        setStatusMessage(`Imported ${items.length} case study record(s) into Firestore.`);
      } catch {
        setStatusMessage('Could not import JSON file. Export a fresh portfolio.json to verify format.');
      } finally {
        setSaving(false);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const copyQuotePrompts = async () => {
    const text = `Quick 2-minute reflection questions:\n\n${PASTOR_QUOTE_PROMPTS.join('\n')}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPrompts(true);
      setTimeout(() => setCopiedPrompts(false), 2000);
    } catch {
      setCopiedPrompts(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Page Header & Founder Workspace Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-[#E2DFD7] dark:border-[#2B2B33]">
        <div className="space-y-2 max-w-2xl">
          <p className="text-sm font-medium text-[#93560D] dark:text-[#E5AE52]">
            Client Portfolio &amp; Outcomes Archive
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#141416] dark:text-[#F5F3EE]">
            Verified ministry outcomes, privacy-enforced
          </h1>
          <p className="text-sm text-stone-600 dark:text-[#A6A29A] leading-relaxed">
            Public portfolio records are isolated in a sanitized Firestore collection so unreleased
            church names and private quotes are never exposed until a written release is archived.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleToggleFounderMode}
            className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border whitespace-nowrap shrink-0 cursor-pointer ${
              activeFounderMode
                ? 'bg-[#17171B] dark:bg-[#D99B38] text-[#F5F3EE] dark:text-[#111113] border-[#17171B] dark:border-[#D99B38]'
                : 'bg-white dark:bg-[#17171B] text-stone-700 dark:text-[#E7E4DC] border-[#D1CCC1] dark:border-[#35353F] hover:bg-[#EFECE6] dark:hover:bg-[#222228]'
            }`}
          >
            <Lock className="w-4 h-4" aria-hidden="true" />
            {activeFounderMode ? 'Exit Founder Mode' : 'Founder Manage Mode'}
          </button>

          {activeFounderMode && (
            <>
              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Add Case Study
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-stone-700 dark:text-[#E7E4DC] bg-white dark:bg-[#17171B] border border-[#D1CCC1] dark:border-[#35353F] hover:bg-[#EFECE6] dark:hover:bg-[#222228] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                Export portfolio.json
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-stone-700 dark:text-[#E7E4DC] bg-white dark:bg-[#17171B] border border-[#D1CCC1] dark:border-[#35353F] hover:bg-[#EFECE6] dark:hover:bg-[#222228] rounded-lg whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                Import JSON
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json"
                onChange={handleImportFile}
                className="hidden"
              />
            </>
          )}
        </div>
      </div>

      {founderNotice && (
        <div className="p-4 rounded-xl bg-[#EFECE6] dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] flex flex-wrap items-center justify-between gap-4 text-sm text-stone-700 dark:text-[#E7E4DC]">
          <span>{founderNotice}</span>
          <div className="flex items-center gap-2">
            {!user && (
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void signInWithGoogle()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] rounded-lg cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                {signingIn ? 'Signing In...' : 'Founder Google Sign-In'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setFounderNotice(null)}
              className="p-1 text-stone-500 hover:text-[#141416] dark:hover:text-white cursor-pointer"
              aria-label="Dismiss notice"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {statusMessage && (
        <div className="p-3.5 rounded-lg bg-[#EFECE6] dark:bg-[#222228]/80 border border-[#E2DFD7] dark:border-[#35353F] flex items-center justify-between text-sm text-stone-700 dark:text-[#E7E4DC]">
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-stone-500 hover:text-[#141416] dark:hover:text-white cursor-pointer"
            aria-label="Dismiss message"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Portfolio Health Rollup Strip (Excludes Sample Rows) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#E2DFD7] dark:divide-[#2B2B33]">
        <div className="p-5">
          <p className="text-xs text-stone-500 dark:text-[#A6A29A]">Live Commitments</p>
          <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#141416] dark:text-white">
            {liveCommitments}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-stone-500 dark:text-[#A6A29A]">Published Live</p>
          <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#141416] dark:text-white">
            {publishedLive}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-stone-500 dark:text-[#A6A29A]">Signed Releases</p>
          <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#141416] dark:text-white">
            {signedReleases}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-stone-500 dark:text-[#A6A29A]">Named Public Studies</p>
          <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#141416] dark:text-white">
            {namedPublic}
          </p>
        </div>
        <div className="p-5 col-span-2 lg:col-span-1">
          <p className="text-xs text-stone-500 dark:text-[#A6A29A]">Founding Slots Left (of 3)</p>
          <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#93560D] dark:text-[#E5AE52]">
            {foundingSlotsLeft}
          </p>
        </div>
      </div>

      {/* Filter Row + Pastor Quote Prompts Utility */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E2DFD7]/70 dark:bg-[#222228]/80 rounded-lg self-start">
          {(
            [
              'All',
              '14-Day Tech Soundcheck',
              'Advisory & Governance Retainer',
              'Capital & Migration TPM',
            ] as const
          ).map((tier) => (
            <button
              key={tier}
              type="button"
              onClick={() => setTierFilter(tier)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                tierFilter === tier
                  ? 'bg-white dark:bg-[#0F0F11] text-[#141416] dark:text-white shadow-sm'
                  : 'text-stone-600 dark:text-[#A6A29A] hover:text-[#141416] dark:hover:text-[#F5F3EE]'
              }`}
            >
              {tier}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-4 text-xs">
          <button
            type="button"
            onClick={() => setShowPrompts((prev) => !prev)}
            className="font-semibold text-stone-700 dark:text-[#D4D0C8] hover:text-[#93560D] dark:hover:text-[#E5AE52] cursor-pointer"
          >
            {showPrompts ? 'Hide 2-Min Pastor Quote Prompts' : '2-Min Pastor Quote Prompts'}
          </button>
          <span className="text-slate-300 dark:text-stone-700" aria-hidden="true">
            |
          </span>
          <button
            type="button"
            onClick={() => onNavigate('release')}
            className="font-semibold text-[#93560D] dark:text-[#E5AE52] hover:underline cursor-pointer"
          >
            Open Release Form →
          </button>
        </div>
      </div>

      {/* Expandable 2-Min Pastor Quote Prompts Drawer */}
      {showPrompts && (
        <div className="p-6 rounded-xl bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-base font-bold text-[#141416] dark:text-[#F5F3EE]">
                Two-Minute Pastor Quote Prompts (Email or End-of-Sync)
              </h3>
              <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                Send these three light questions when wrapping a Soundcheck or 90-day Retainer
                review.
              </p>
            </div>
            <button
              type="button"
              onClick={copyQuotePrompts}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-700 dark:text-[#E7E4DC] bg-[#EFECE6] dark:bg-[#222228] hover:bg-[#E2DFD7] dark:hover:bg-[#2E2E36] rounded-lg cursor-pointer shrink-0"
            >
              {copiedPrompts ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedPrompts ? 'Copied' : 'Copy Questions'}
            </button>
          </div>
          <ol className="space-y-1.5 text-sm text-stone-700 dark:text-[#D4D0C8]">
            {PASTOR_QUOTE_PROMPTS.map((q, idx) => (
              <li key={idx}>{q}</li>
            ))}
          </ol>
        </div>
      )}

      {/* Case Studies List */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-56 rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#17171B] animate-pulse"
            />
          ))}
        </div>
      ) : visibleStudies.length === 0 ? (
        <div className="p-12 text-center bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl space-y-3">
          <p className="font-display text-lg font-semibold text-[#141416] dark:text-[#F5F3EE]">
            No published case studies in Firestore yet
          </p>
          <p className="text-sm text-stone-500 dark:text-[#A6A29A] max-w-md mx-auto">
            {isFounder
              ? 'Open Operations to run the one-click Starter Data Import, or enable Founder Manage Mode above to publish your first case study.'
              : 'New anonymized Middle Tennessee church case studies are published as engagements conclude.'}
          </p>
          {isFounder && (
            <div className="pt-2 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('operations')}
                className="px-4 py-2 text-xs font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] rounded-lg cursor-pointer"
              >
                Go to Operations Starter Import
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {visibleStudies.map((study) => {
            const canShowRealName =
              study.releaseSigned &&
              (study.displayPermission === 'Named + City' ||
                study.displayPermission === 'Named + Logo + Quote');
            const canShowQuote =
              study.releaseSigned &&
              study.displayPermission === 'Named + Logo + Quote' &&
              study.approvedQuote.trim().length > 0;

            return (
              <article
                key={study.id}
                className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl p-6 sm:p-8 space-y-6"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-[#A6A29A]">
                      <span className="font-mono-tabular font-medium text-stone-700 dark:text-[#D4D0C8]">
                        {study.portfolioId}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-[#232329] dark:text-[#E7E4DC]">
                        {canShowRealName
                          ? `${study.actualChurchName} (${study.countyCityState})`
                          : study.anonymizedLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{study.serviceTier}</span>
                      <span aria-hidden="true">·</span>
                      <span>{study.timeframe}</span>
                      {study.isSample && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-700 dark:text-amber-400 font-medium">
                            Sample Benchmark (Excluded from Live KPIs)
                          </span>
                        </>
                      )}
                    </div>

                    <h2 className="font-display text-2xl font-bold text-[#141416] dark:text-[#F5F3EE]">
                      {study.headline}
                    </h2>

                    {activeFounderMode && (
                      <div className="flex flex-wrap items-center gap-3 text-xs text-stone-600 dark:text-[#A6A29A] pt-1">
                        <span className="inline-flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5 text-[#93560D] dark:text-[#E5AE52]" />
                          Release Signed:{' '}
                          {study.releaseSigned ? 'Yes (Archived)' : 'No — Anonymized Enforced'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Display Level: {study.displayPermission}</span>
                        <span aria-hidden="true">·</span>
                        <span>Public Web: {study.publishedOnWeb ? 'Published' : 'Draft Only'}</span>
                        {study.actualChurchName && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Internal Name: {study.actualChurchName}</span>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  {activeFounderMode && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(study)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-700 dark:text-[#E7E4DC] border border-[#D1CCC1] dark:border-[#35353F] rounded-lg hover:bg-[#EFECE6] dark:hover:bg-[#222228] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit
                      </button>

                      {isSystemAdmin &&
                        (confirmDeleteId === study.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={async () => {
                                setSaving(true);
                                try {
                                  await onDeleteCaseStudy(study.id);
                                  setConfirmDeleteId(null);
                                } finally {
                                  setSaving(false);
                                }
                              }}
                              className="px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1.5 text-xs text-stone-600 dark:text-[#D4D0C8] hover:underline cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(study.id)}
                            aria-label={`Delete ${study.headline}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900/60 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </button>
                        ))}
                    </div>
                  )}
                </div>

                {/* Quantified Metrics Row */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-4 border-y border-[#E2DFD7] dark:border-[#2B2B33]">
                  {study.metrics.map((m, idx) => (
                    <div key={idx} className="space-y-0.5">
                      <p className="font-mono-tabular text-2xl font-semibold text-[#93560D] dark:text-[#E5AE52]">
                        {m.value}
                      </p>
                      <p className="text-sm font-medium text-[#141416] dark:text-[#F5F3EE]">
                        {m.label}
                      </p>
                      <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                        Verified via {m.source}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Before State & Deliverables */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                  <div className="space-y-3">
                    <h3 className="text-sm font-semibold text-[#141416] dark:text-[#F5F3EE]">
                      Before State: Ministry Context &amp; Risk
                    </h3>
                    <dl className="space-y-2 text-sm text-stone-600 dark:text-[#D4D0C8]">
                      {study.beforeSundayRisk && (
                        <div>
                          <dt className="inline font-semibold text-[#232329] dark:text-[#E7E4DC]">
                            Sunday Reliability:{' '}
                          </dt>
                          <dd className="inline">{study.beforeSundayRisk}</dd>
                        </div>
                      )}
                      {study.beforeStewardshipRisk && (
                        <div>
                          <dt className="inline font-semibold text-[#232329] dark:text-[#E7E4DC]">
                            Stewardship &amp; Cost:{' '}
                          </dt>
                          <dd className="inline">{study.beforeStewardshipRisk}</dd>
                        </div>
                      )}
                      {study.beforeGovernanceRisk && (
                        <div>
                          <dt className="inline font-semibold text-[#232329] dark:text-[#E7E4DC]">
                            Governance &amp; Security:{' '}
                          </dt>
                          <dd className="inline">{study.beforeGovernanceRisk}</dd>
                        </div>
                      )}
                    </dl>
                  </div>

                  <div className="space-y-3">
                    <h3 className="text-sm font-semibold text-[#141416] dark:text-[#F5F3EE]">
                      What LineCheck Delivered
                    </h3>
                    <ol className="space-y-2 text-sm text-stone-600 dark:text-[#D4D0C8] list-decimal list-inside">
                      {study.deliverables.map((item, i) => (
                        <li key={i} className="leading-relaxed">
                          {item}
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>

                {canShowQuote && (
                  <blockquote className="p-5 rounded-lg bg-[#F6F5F1] dark:bg-[#17171B]/70 border border-[#E2DFD7] dark:border-[#2B2B33] space-y-2">
                    <p className="text-sm italic text-[#232329] dark:text-[#E7E4DC] leading-relaxed">
                      &ldquo;{study.approvedQuote}&rdquo;
                    </p>
                    <footer className="text-xs font-medium text-stone-500 dark:text-[#A6A29A]">
                      — {study.approvedAttribution}
                    </footer>
                  </blockquote>
                )}

                <div className="pt-3 border-t border-[#E2DFD7] dark:border-[#2B2B33] flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-[#A6A29A]">
                  <span>Platforms Covered: {study.platformsCovered.join(' · ')}</span>
                  <span>{study.attendanceCampuses}</span>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add / Edit Case Study Modal */}
      {isModalOpen && activeFounderMode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="case-study-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 overflow-y-auto"
        >
          <div className="w-full max-w-3xl bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl shadow-xl my-8 max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 border-b border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#17171B]">
              <h2
                id="case-study-modal-title"
                className="font-display text-lg font-bold text-[#141416] dark:text-[#F5F3EE]"
              >
                {editingStudy ? 'Edit Case Study & Outcomes Worksheet' : 'Add Client Case Study'}
              </h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg text-stone-500 hover:bg-[#EFECE6] dark:hover:bg-[#222228] cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1">
                    Portfolio ID
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={formState.portfolioId}
                    onChange={(e) => setFormState({ ...formState, portfolioId: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1">
                    Actual Church Name (Internal)
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    value={formState.actualChurchName}
                    onChange={(e) =>
                      setFormState({ ...formState, actualChurchName: e.target.value })
                    }
                    placeholder="Hidden unless release signed"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1">
                    Anonymized Public Label *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={160}
                    value={formState.anonymizedLabel}
                    onChange={(e) =>
                      setFormState({ ...formState, anonymizedLabel: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1">
                    County / City, State
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={formState.countyCityState}
                    onChange={(e) =>
                      setFormState({ ...formState, countyCityState: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1">
                    Service Tier
                  </label>
                  <select
                    value={formState.serviceTier}
                    onChange={(e) =>
                      setFormState({ ...formState, serviceTier: e.target.value as ServiceTier })
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                  >
                    <option value="14-Day Tech Soundcheck">14-Day Tech Soundcheck</option>
                    <option value="Advisory & Governance Retainer">
                      Advisory &amp; Governance Retainer
                    </option>
                    <option value="Capital & Migration TPM">Capital &amp; Migration TPM</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1">
                    Timeframe
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={formState.timeframe}
                    onChange={(e) => setFormState({ ...formState, timeframe: e.target.value })}
                    placeholder="e.g., Q1 2027"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1">
                  Outcome-Focused Headline (1 Sentence) *
                </label>
                <input
                  type="text"
                  required
                  maxLength={240}
                  value={formState.headline}
                  onChange={(e) => setFormState({ ...formState, headline: e.target.value })}
                  placeholder="Eliminated Sunday Kids Check-In Wi-Fi Drops & Cut $3,840/yr in Redundant Software"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-lg bg-[#F6F5F1] dark:bg-[#17171B]/60 border border-[#E2DFD7] dark:border-[#2B2B33]">
                <label className="flex items-center gap-2 text-xs text-stone-700 dark:text-[#D4D0C8] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formState.releaseSigned}
                    onChange={(e) =>
                      setFormState({ ...formState, releaseSigned: e.target.checked })
                    }
                    className="rounded border-[#D1CCC1] accent-[#B46E15] dark:accent-[#D99B38] text-[#B46E15] focus:ring-[#B46E15]"
                  />
                  Written Release Signed?
                </label>
                <label className="flex items-center gap-2 text-xs text-stone-700 dark:text-[#D4D0C8] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formState.publishedOnWeb}
                    onChange={(e) =>
                      setFormState({ ...formState, publishedOnWeb: e.target.checked })
                    }
                    className="rounded border-[#D1CCC1] accent-[#B46E15] dark:accent-[#D99B38] text-[#B46E15] focus:ring-[#B46E15]"
                  />
                  Published on Web Portfolio
                </label>
                <label className="flex items-center gap-2 text-xs text-stone-700 dark:text-[#D4D0C8] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formState.isSample}
                    onChange={(e) => setFormState({ ...formState, isSample: e.target.checked })}
                    className="rounded border-[#D1CCC1] accent-[#B46E15] dark:accent-[#D99B38] text-[#B46E15] focus:ring-[#B46E15]"
                  />
                  Sample Row (Exclude from KPIs)
                </label>
              </div>

              {formState.releaseSigned && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1">
                      Approved Display Level
                    </label>
                    <select
                      value={formState.displayPermission}
                      onChange={(e) =>
                        setFormState({
                          ...formState,
                          displayPermission: e.target.value as DisplayPermission,
                        })
                      }
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                    >
                      <option value="Anonymized Only">Anonymized Only</option>
                      <option value="Named + City">Named + City</option>
                      <option value="Named + Logo + Quote">Named + Logo + Quote</option>
                      <option value="Private Reference Calls Only">
                        Private Reference Calls Only
                      </option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1">
                      Approved Attribution
                    </label>
                    <input
                      type="text"
                      maxLength={140}
                      value={formState.approvedAttribution}
                      onChange={(e) =>
                        setFormState({ ...formState, approvedAttribution: e.target.value })
                      }
                      placeholder="Executive Pastor · Dickson County, TN"
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {formState.metrics.map((m, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] space-y-2"
                  >
                    <p className="text-xs font-semibold text-stone-700 dark:text-[#D4D0C8]">
                      Outcome Metric #{idx + 1}
                    </p>
                    <input
                      type="text"
                      maxLength={40}
                      value={m.value}
                      onChange={(e) => {
                        const updated = [...formState.metrics] as PortfolioCaseStudy['metrics'];
                        updated[idx] = { ...updated[idx], value: e.target.value };
                        setFormState({ ...formState, metrics: updated });
                      }}
                      placeholder="Big Number (e.g. 99.9%)"
                      className="w-full px-2.5 py-1.5 text-sm font-mono-tabular rounded border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                    />
                    <input
                      type="text"
                      maxLength={80}
                      value={m.label}
                      onChange={(e) => {
                        const updated = [...formState.metrics] as PortfolioCaseStudy['metrics'];
                        updated[idx] = { ...updated[idx], label: e.target.value };
                        setFormState({ ...formState, metrics: updated });
                      }}
                      placeholder="Short label"
                      className="w-full px-2.5 py-1.5 text-xs rounded border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                    />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1">
                    Before State — Sunday Reliability Risk
                  </label>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={formState.beforeSundayRisk}
                    onChange={(e) =>
                      setFormState({ ...formState, beforeSundayRisk: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1">
                    Before State — Stewardship / Governance Risk
                  </label>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={formState.beforeStewardshipRisk}
                    onChange={(e) =>
                      setFormState({ ...formState, beforeStewardshipRisk: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1">
                  Deliverables (one per line, up to 10)
                </label>
                <textarea
                  rows={3}
                  value={deliverablesText}
                  onChange={(e) => setDeliverablesText(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1">
                  Platforms Covered (comma-separated)
                </label>
                <input
                  type="text"
                  value={platformsText}
                  onChange={(e) => setPlatformsText(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                />
              </div>

              {formState.releaseSigned && (
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1">
                    Approved Leader Quote
                  </label>
                  <textarea
                    rows={2}
                    maxLength={600}
                    value={formState.approvedQuote}
                    onChange={(e) => setFormState({ ...formState, approvedQuote: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#E2DFD7] dark:border-[#2B2B33]">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-stone-700 dark:text-[#D4D0C8] hover:bg-[#EFECE6] dark:hover:bg-[#222228] rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingStudy ? 'Save Changes' : 'Save Case Study'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

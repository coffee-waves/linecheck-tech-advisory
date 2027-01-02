import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  ExternalLink,
  FileCheck2,
  GraduationCap,
  KeyRound,
  Landmark,
  Printer,
  Quote,
  Receipt,
  Scale,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import type {
  ActiveView,
  PortfolioCaseStudy,
  ServiceTier,
  TriageInquiry,
} from '../types/linecheck';
import { ASSET_PATHS } from '../data/seedData';
import { useAuth } from '../context/AuthContext';
import { useSitePublicSettings } from '../lib/siteSettings';
import { ResilientImage } from './ResilientImage';
import { ServiceAreaMap, type SelectedCampusLocation } from './ServiceAreaMap';
import {
  NonprofitSavingsEstimator,
  type SavingsEstimateSelection,
} from './NonprofitSavingsEstimator';
import { DeliverablePreviewBand } from './DeliverablePreviewBand';

interface OverviewPageProps {
  portfolio: PortfolioCaseStudy[];
  foundingSlotsLeft: number;
  onNavigate: (view: ActiveView) => void;
  onSubmitInquiry: (inquiry: Omit<TriageInquiry, 'id' | 'submittedAt'>) => Promise<void>;
}

const HOW_IT_WORKS_STEPS = [
  {
    step: 'Step 1',
    title: 'Free 30-minute conversation',
    detail:
      'Share what feels frustrating or uncertain about your Sunday tech, Wi-Fi, software bills, or upcoming vendor quotes. You leave with clear next steps—zero pressure.',
  },
  {
    step: 'Step 2',
    title: '14-day campus & cloud checkup',
    detail:
      'We walk your building, review your software subscriptions and nonprofit grants, and deliver a plain-English 1-page priority plan for your pastors and elders.',
  },
  {
    step: 'Step 3',
    title: 'Calm, dependable Sundays',
    detail:
      'With Friday afternoon pre-flight checks, simple volunteer guides, and direct church ownership of every account, your team can focus on ministry instead of troubleshooting.',
  },
];

const INTERACTIVE_PRIORITIES = [
  {
    id: 'checkin',
    label: 'Kids Check-In & Label Printers',
    detail: 'Stop Sunday morning printer drops with dedicated VLAN isolation',
    tier: '14-Day Tech Soundcheck' as ServiceTier,
    agendaLine: 'Kids check-in kiosks & Brother printer reliability',
    icon: Printer,
  },
  {
    id: 'wifi',
    label: 'Sanctuary Wi-Fi & Livestream',
    detail: 'Guest bandwidth caps, clean A/V traffic & automatic 5G failover',
    tier: '14-Day Tech Soundcheck' as ServiceTier,
    agendaLine: 'Campus Wi-Fi segmentation & livestream failover',
    icon: Wifi,
  },
  {
    id: 'saas',
    label: 'Software Bills & 501(c)(3) Grants',
    detail: 'Eliminate duplicate tools & unlock TechSoup / Microsoft / Google grants',
    tier: '14-Day Tech Soundcheck' as ServiceTier,
    agendaLine: 'SaaS renewal audit & 501(c)(3) nonprofit discounts',
    icon: Receipt,
  },
  {
    id: 'quote',
    label: 'Second Opinion on an A/V or IT Quote',
    detail: 'Vendor-neutral 3-bid comparison before signing a major upgrade',
    tier: 'Capital & Migration TPM' as ServiceTier,
    agendaLine: 'Independent review of upcoming A/V or IT proposal',
    icon: Scale,
  },
  {
    id: 'governance',
    label: 'Weekly Friday Checks & Vault Hygiene',
    detail: 'Recurring 3:45 PM LineCheck, MFA enforcement & volunteer guides',
    tier: 'Advisory & Governance Retainer' as ServiceTier,
    agendaLine: 'Friday pre-flight readiness & password vault governance',
    icon: KeyRound,
  },
] as const;

const CALL_FORMATS = ['Google Meet (Video)', 'Phone Call', 'In-Person (Dickson / Nashville)'] as const;

const FAQ_ITEMS = [
  {
    question: 'Do you sell hardware or earn commissions from vendors?',
    answer:
      'No. LineCheck is 100% vendor-neutral. Your church purchases hardware and software licenses directly, and licensed local contractors handle any physical cabling or mounting. Our only job is protecting your budget and ministry goals.',
  },
  {
    question: 'Do you replace our tech volunteers or staff?',
    answer:
      'Never—we support and equip them. We build clear, laminated 1-page Sunday guides and simplify your setup so volunteers feel confident and your church is never dependent on a single person.',
  },
  {
    question: 'What actually happens on the free 30-minute discovery call?',
    answer:
      'It is a focused, practical 30-minute conversation with founder Josh Felts. Bring your biggest Sunday headache, a confusing vendor quote, or your software list. You will leave with honest, plain-English recommendations whether we work together or not.',
  },
  {
    question: 'How do you protect our church privacy and security?',
    answer:
      'Your campus network details, vendor quotes, and records stay strictly confidential. We never publish a church name, logo, or quote on our portfolio without a signed written release form—and churches can revoke permission anytime.',
  },
  {
    question: 'How do invoicing and church payments work?',
    answer:
      'We issue plain-English Net-15 invoices payable by ACH bank transfer (zero processing fees) or standard church business check to LineCheck Tech Advisory, LLC. We also provide a W-9 and itemized scope documentation for your finance committee before work starts.',
  },
];

export function OverviewPage({
  portfolio,
  foundingSlotsLeft,
  onNavigate,
  onSubmitInquiry,
}: OverviewPageProps) {
  const { isFounder } = useAuth();
  const publicSettings = useSitePublicSettings();
  const [founderPhotoError, setFounderPhotoError] = useState(false);

  useEffect(() => {
    setFounderPhotoError(false);
  }, [publicSettings.founderPhotoUrl]);

  const [churchName, setChurchName] = useState('');
  const [leaderName, setLeaderName] = useState('');
  const [role, setRole] = useState('Executive Pastor / Ops Director');
  const [email, setEmail] = useState('');
  const [weeklyAttendance, setWeeklyAttendance] = useState('250–500');
  const [interest, setInterest] = useState<ServiceTier>('14-Day Tech Soundcheck');
  const [referredBy, setReferredBy] = useState('');
  const [primaryPainPoint, setPrimaryPainPoint] = useState('');
  const [selectedPriorities, setSelectedPriorities] = useState<string[]>(['checkin']);
  const [callFormat, setCallFormat] = useState<(typeof CALL_FORMATS)[number]>('Google Meet (Video)');
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedChurch, setSubmittedChurch] = useState<string | null>(null);

  const publishedStories = portfolio.filter((item) => item.publishedOnWeb).slice(0, 2);

  const isUnder250 = weeklyAttendance === 'Under 250';

  const selectedPriorityObjects = INTERACTIVE_PRIORITIES.filter((p) =>
    selectedPriorities.includes(p.id)
  );

  const resolveRecommendedTier = (ids: string[]): ServiceTier => {
    if (ids.length === 1 && ids[0] === 'quote') return 'Capital & Migration TPM';
    if (ids.length === 1 && ids[0] === 'governance') return 'Advisory & Governance Retainer';
    return '14-Day Tech Soundcheck';
  };

  const recommendedTier = resolveRecommendedTier(selectedPriorities);

  const estimatedPriceDisplay =
    recommendedTier === '14-Day Tech Soundcheck'
      ? isUnder250
        ? { main: '$1,500 Founding', split: '$750 kickoff / $750 Day 14 (Std. $1,800–$2,500)' }
        : { main: '$1,800–$2,500', split: '50% kickoff / 50% Day 14 ($1,500 Founding)' }
      : recommendedTier === 'Advisory & Governance Retainer'
        ? isUnder250
          ? { main: '$595/mo', split: 'Cyber Guard · Month-to-month' }
          : { main: '$1,050/mo', split: 'Advisory & Cyber Gov · Multi-site $1,650+/mo' }
        : { main: 'From $1,500', split: 'Fixed quote · 50% kickoff / 50% test sign-off' };

  const handleSizeToggle = (size: 'under250' | '250plus') => {
    setWeeklyAttendance(size === 'under250' ? 'Under 250' : '250–500');
  };

  const handleTogglePriority = (id: string) => {
    const next = selectedPriorities.includes(id)
      ? selectedPriorities.filter((item) => item !== id)
      : [...selectedPriorities, id];
    setSelectedPriorities(next);
    const nextTier = resolveRecommendedTier(next);
    setInterest(nextTier);
    const lines = INTERACTIVE_PRIORITIES.filter((p) => next.includes(p.id)).map(
      (p) => p.agendaLine
    );
    if (lines.length > 0) {
      setPrimaryPainPoint(`Priority focus for 30-min call: ${lines.join('; ')}.`);
    } else {
      setPrimaryPainPoint('');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!churchName.trim() || !leaderName.trim() || !email.trim()) {
      setFormError('Please provide your church name, contact name, and a valid email address.');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) {
      setFormError('Please enter a valid email address so Josh can send calendar options.');
      return;
    }

    const fallbackAgenda =
      selectedPriorityObjects.length > 0
        ? selectedPriorityObjects.map((p) => p.agendaLine).join('; ')
        : 'General Sunday technology walkthrough';
    const noteBody = primaryPainPoint.trim() || fallbackAgenda;
    const formattedNotes = `[30-Min ${callFormat}] ${noteBody}`;

    setSubmitting(true);
    try {
      await onSubmitInquiry({
        churchName: churchName.trim(),
        leaderName: leaderName.trim(),
        role: role.trim() || 'Ministry Leader',
        email: email.trim(),
        weeklyAttendance,
        interest,
        referredBy: referredBy.trim(),
        primaryPainPoint: formattedNotes.slice(0, 990),
      });

      setSubmittedChurch(churchName.trim());
      setChurchName('');
      setLeaderName('');
      setEmail('');
      setReferredBy('');
      setPrimaryPainPoint('');
    } catch {
      setFormError('Could not save your 30-min call request right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSelectCampusForCall = (campus: SelectedCampusLocation) => {
    setChurchName(campus.name);
    setCallFormat(
      campus.withinOnSiteCorridor
        ? 'In-Person (Dickson / Nashville)'
        : 'Google Meet (Video)'
    );
    const target = document.getElementById('triage-intake');
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleApplySavingsToCall = (estimate: SavingsEstimateSelection) => {
    handleSizeToggle(estimate.attendanceTier);
    setSelectedPriorities((prev) => (prev.includes('saas') ? prev : [...prev, 'saas']));
    setInterest('14-Day Tech Soundcheck');
    const formattedSavings = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 0,
    }).format(estimate.annualSavings);
    const toolSummary =
      estimate.selectedLabels.length > 0
        ? estimate.selectedLabels.join(', ')
        : 'church cloud & SaaS tools';
    setPrimaryPainPoint(
      `501(c)(3) Savings Estimator: ~${formattedSavings}/yr potential savings across ${estimate.seatCount} seats (${toolSummary}). Would like to review nonprofit grants and Sunday priorities.`
    );
    const target = document.getElementById('triage-intake');
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const approvedPastorQuotes = portfolio.filter(
    (story) =>
      story.publishedOnWeb &&
      !story.isSample &&
      story.releaseSigned &&
      story.displayPermission === 'Named + Logo + Quote' &&
      story.approvedQuote.trim().length > 0
  );

  return (
    <div className="space-y-20 pb-20">
      {/* 1. Split Architectural Hero */}
      <section className="pt-10 lg:pt-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <p className="text-sm font-medium text-[#93560D] dark:text-[#E5AE52]">
                Dickson &amp; Greater Nashville, TN · linechecktechnology.com
              </p>

              <h1
                className="font-display font-bold tracking-tight text-[#141416] dark:text-[#F5F3EE] leading-[1.08]"
                style={{
                  fontSize: 'clamp(2.25rem, 4vw, 3.5rem)',
                  textWrap: 'balance',
                }}
              >
                Calm, reliable Sunday technology for growing local churches.
              </h1>

              <p className="text-base sm:text-lg text-stone-600 dark:text-[#D4D0C8] leading-relaxed max-w-xl">
                Plain-English church technology guidance led by founder Josh Felts (B.S. in Computer
                Science). We help local churches keep Sunday Wi-Fi and kids check-in dependable,
                recover 501(c)(3) software discounts, and plan upgrades wisely—without selling
                hardware or pushing jargon.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <a
                  href="#triage-intake"
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] rounded-lg whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#B46E15] dark:focus-visible:ring-offset-[#0F0F11]"
                >
                  Book a Free 30-Min Call
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </a>

                <button
                  type="button"
                  onClick={() => onNavigate('checklists')}
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-[#232329] dark:text-[#F5F3EE] bg-white dark:bg-[#17171B] border border-[#D1CCC1] dark:border-[#35353F] hover:bg-[#EFECE6] dark:hover:bg-[#222228] rounded-lg whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B46E15] dark:focus-visible:ring-[#D99B38]"
                >
                  Use Sunday Checklists
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('workspace')}
                  className="inline-flex items-center gap-1.5 px-2 py-3 text-sm font-semibold text-[#93560D] dark:text-[#E5AE52] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Workspace Hub →
                </button>
              </div>

              <div className="pt-4 border-t border-[#E2DFD7] dark:border-[#2B2B33] flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-500 dark:text-[#A6A29A]">
                <span>100% Vendor-Neutral</span>
                <span aria-hidden="true">·</span>
                <span>Zero Hardware Markups</span>
                <span aria-hidden="true">·</span>
                <span>Your Church Owns Every Account</span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[320px] lg:min-h-[460px] rounded-xl overflow-hidden border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#EFECE6] dark:bg-[#17171B] relative">
                <ResilientImage
                  src={ASSET_PATHS.heroSanctuary}
                  alt="Candid view from a Middle Tennessee church sound booth with a digital mixing console, studio headphones, and notebook overlooking a quiet sanctuary before Sunday service"
                  caption="Sunday Morning Sanctuary Readiness"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0F0F11]/90 via-[#0F0F11]/45 to-transparent p-5 sm:p-6">
                  <p className="text-xs font-medium text-slate-100">
                    Prepared before Sunday morning · Sanctuary Sound, Kids Check-In &amp; Campus Wi-Fi
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Full-width 4-Column Stewardship Proof Strip */}
          <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 border-y border-[#E2DFD7] dark:border-[#2B2B33] divide-y lg:divide-y-0 lg:divide-x divide-[#E2DFD7] dark:divide-[#2B2B33] bg-white dark:bg-[#17171B] rounded-xl border">
            <div className="p-5 sm:p-6">
              <p className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-[#141416] dark:text-white">
                50-Point
              </p>
              <p className="mt-1 text-sm text-stone-600 dark:text-[#A6A29A]">
                Campus, cloud, check-in &amp; security checkup
              </p>
            </div>
            <div className="p-5 sm:p-6">
              <p className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-[#141416] dark:text-white">
                14 Days
              </p>
              <p className="mt-1 text-sm text-stone-600 dark:text-[#A6A29A]">
                Walkthrough to a 1-page elder priority plan
              </p>
            </div>
            <div className="p-5 sm:p-6">
              <p className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-[#141416] dark:text-white">
                $0
              </p>
              <p className="mt-1 text-sm text-stone-600 dark:text-[#A6A29A]">
                Vendor commissions or equipment markups
              </p>
            </div>
            <div className="p-5 sm:p-6">
              <p className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-[#93560D] dark:text-[#E5AE52]">
                {foundingSlotsLeft} of 3
              </p>
              <p className="mt-1 text-sm text-stone-600 dark:text-[#A6A29A]">
                Founding partner slots open this quarter
              </p>
            </div>
          </div>

          {/* Clear 3-Step Path for First-Time Visitors */}
          <div className="mt-10 bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-[#93560D] dark:text-[#E5AE52]">
                  Simple Getting-Started Path
                </p>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-[#141416] dark:text-[#F5F3EE] mt-0.5">
                  How working with LineCheck feels from day one
                </h2>
              </div>
              <a
                href="#triage-intake"
                className="text-sm font-semibold text-[#93560D] dark:text-[#E5AE52] hover:underline whitespace-nowrap shrink-0"
              >
                Start with Step 1 →
              </a>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2 border-t border-[#E2DFD7] dark:border-[#2B2B33]">
              {HOW_IT_WORKS_STEPS.map((item) => (
                <div key={item.step} className="space-y-2 pt-2">
                  <p className="font-mono-tabular text-xs font-semibold text-[#93560D] dark:text-[#E5AE52]">
                    {item.step}
                  </p>
                  <h3 className="font-display text-lg font-bold text-[#141416] dark:text-[#F5F3EE]">
                    {item.title}
                  </h3>
                  <p className="text-sm text-stone-600 dark:text-[#A6A29A] leading-relaxed">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Core Advisory Services (Asymmetric Architectural Bento) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="max-w-2xl space-y-2">
          <p className="text-sm font-medium text-[#93560D] dark:text-[#E5AE52]">
            Advisory Engagements
          </p>
          <h2
            className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#141416] dark:text-[#F5F3EE]"
            style={{ textWrap: 'balance' }}
          >
            Three structured ways we serve church leadership
          </h2>
          <p className="text-stone-600 dark:text-[#A6A29A] leading-relaxed">
            Clear scope boundaries, direct church ownership of hardware and licensing, and zero
            unpredictable hourly break-fix billing.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Primary Featured Tier (Spans 7 cols) */}
          <article className="lg:col-span-7 bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl overflow-hidden flex flex-col">
            <div className="aspect-[16/9] bg-[#EFECE6] dark:bg-[#17171B] overflow-hidden border-b border-[#E2DFD7] dark:border-[#2B2B33]">
              <ResilientImage
                src={ASSET_PATHS.checkinLobby}
                alt="Church lobby kids check-in tablet kiosks and Brother label printer ready before Sunday service"
                caption="Kids Check-In & Campus Walkthrough"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-6 sm:p-8 flex-1 flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#E2DFD7] dark:border-[#2B2B33]">
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-[#93560D] dark:text-[#E5AE52]">
                      Start Here · Fixed 2-Week Engagement
                    </p>
                    <h3 className="font-display text-2xl font-bold text-[#141416] dark:text-[#F5F3EE]">
                      01. 14-Day Tech Soundcheck
                    </h3>
                  </div>
                  <div className="sm:text-right">
                    <p className="font-mono-tabular text-2xl font-bold text-[#141416] dark:text-[#F5F3EE]">
                      $1,500 <span className="text-base font-normal text-stone-400 dark:text-[#6E6A63]">/</span> $1,800–$2,500
                    </p>
                    <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                      Founding rate · Standard by scope (50/50 split)
                    </p>
                  </div>
                </div>
                <p className="text-stone-600 dark:text-[#D4D0C8] leading-relaxed">
                  A full 50-point campus and cloud audit covering Wi-Fi segmentation, Kids Check-In
                  printers, sanctuary livestreaming, SaaS invoice overlap, 501(c)(3) TechSoup grant
                  eligibility, and account security hygiene.
                </p>
                <ul className="pt-1 space-y-2 text-sm text-stone-700 dark:text-[#D4D0C8]">
                  <li>· On-site campus walkthrough and network closet inspection</li>
                  <li>· Complete 3rd-Party SaaS &amp; Nonprofit License Register</li>
                  <li>· Day 14 Executive Readout &amp; 1-page Elder Board 90-day roadmap</li>
                </ul>
              </div>
              <div className="pt-4 border-t border-[#E2DFD7] dark:border-[#2B2B33] flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-stone-500 dark:text-[#A6A29A]">
                  Typical grant &amp; SaaS recovery: $800–$3,500/yr
                </span>
                <a
                  href="#triage-intake"
                  onClick={() => setInterest('14-Day Tech Soundcheck')}
                  className="text-sm font-semibold text-[#93560D] dark:text-[#E5AE52] hover:underline whitespace-nowrap"
                >
                  Request Soundcheck →
                </a>
              </div>
            </div>
          </article>

          {/* Right Column Stack (Spans 5 cols) */}
          <div className="lg:col-span-5 flex flex-col gap-6">
            <article className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl overflow-hidden flex-1 flex flex-col">
              <div className="h-44 bg-[#EFECE6] dark:bg-[#17171B] overflow-hidden border-b border-[#E2DFD7] dark:border-[#2B2B33]">
                <ResilientImage
                  src={ASSET_PATHS.networkRack}
                  alt="Organized church campus network rack with combed ethernet patch panels"
                  caption="Campus Network Stewardship"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-6 flex-1 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#E2DFD7] dark:border-[#2B2B33]">
                    <div className="space-y-0.5">
                      <p className="text-xs font-medium text-[#93560D] dark:text-[#E5AE52]">
                        Ongoing Cyber Governance
                      </p>
                      <h3 className="font-display text-xl font-bold text-[#141416] dark:text-[#F5F3EE]">
                        02. Cyber Guard &amp; Advisory Retainers
                      </h3>
                    </div>
                    <div className="sm:text-right">
                      <p className="font-mono-tabular text-xl font-bold text-[#141416] dark:text-[#F5F3EE]">
                        $595 <span className="text-sm font-normal text-stone-400 dark:text-[#6E6A63]">/</span> $1,050<span className="text-xs font-normal text-stone-500 dark:text-[#A6A29A]">/mo</span>
                      </p>
                      <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                        Multi-site from $1,650/mo · Month-to-month
                      </p>
                    </div>
                  </div>
                  <p className="text-sm text-stone-600 dark:text-[#D4D0C8] leading-relaxed">
                    Monthly MFA/DMARC &amp; access sweeps, quarterly phishing briefs, wire-fraud
                    dual control, Friday remote cloud LineChecks, and quarterly Elder Board Risk
                    Scorecards. Cyber hygiene &amp; governance—not 24/7 SOC response.
                  </p>
                </div>
                <a
                  href="#triage-intake"
                  onClick={() => setInterest('Advisory & Governance Retainer')}
                  className="text-sm font-semibold text-[#93560D] dark:text-[#E5AE52] hover:underline self-start"
                >
                  Discuss Retainer Fit →
                </a>
              </div>
            </article>

            <article className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl overflow-hidden flex-1 flex flex-col">
              <div className="h-44 bg-[#EFECE6] dark:bg-[#17171B] overflow-hidden border-b border-[#E2DFD7] dark:border-[#2B2B33]">
                <ResilientImage
                  src={ASSET_PATHS.elderBriefing}
                  alt="One-page executive technology roadmap on a walnut conference table"
                  caption="Elder Board Governance & 3-Bid RFP"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-6 flex-1 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#E2DFD7] dark:border-[#2B2B33]">
                    <div className="space-y-0.5">
                      <p className="text-xs font-medium text-[#93560D] dark:text-[#E5AE52]">
                        Fixed Scope · Vendor-Neutral
                      </p>
                      <h3 className="font-display text-xl font-bold text-[#141416] dark:text-[#F5F3EE]">
                        03. Capital &amp; Upgrade Guidance
                      </h3>
                    </div>
                    <div className="sm:text-right">
                      <p className="font-mono-tabular text-xl font-bold text-[#141416] dark:text-[#F5F3EE]">
                        From $1,500
                      </p>
                      <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                        Fixed milestone quote · 50/50 split
                      </p>
                    </div>
                  </div>
                  <p className="text-sm text-stone-600 dark:text-[#D4D0C8] leading-relaxed">
                    Side-by-side 3-bid comparisons for sound, Wi-Fi, fiber, or church database
                    upgrades. Licensed local contractors handle installation while LineCheck
                    protects your budget and runs a full Saturday test before Sunday service.
                  </p>
                </div>
                <a
                  href="#triage-intake"
                  onClick={() => setInterest('Capital & Migration TPM')}
                  className="text-sm font-semibold text-[#93560D] dark:text-[#E5AE52] hover:underline self-start"
                >
                  Plan a Capital Upgrade →
                </a>
              </div>
            </article>
          </div>
        </div>

        {/* Clean, Scannable Payment Options & Church Billing Breakdown */}
        <div
          id="pricing"
          className="scroll-mt-24 rounded-xl bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] overflow-hidden"
        >
          <div className="p-6 sm:p-8 border-b border-[#E2DFD7] dark:border-[#2B2B33] flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <p className="text-xs font-medium text-[#93560D] dark:text-[#E5AE52]">
                Simple, Transparent Church Billing
              </p>
              <h3 className="font-display text-2xl font-bold tracking-tight text-[#141416] dark:text-[#F5F3EE]">
                Attendance-sized pricing &amp; church-friendly payment options
              </h3>
              <p className="text-sm text-stone-600 dark:text-[#A6A29A]">
                Sized fairly for smaller neighborhood congregations (&lt;250) and growing
                multi-service churches (250+)—always flat-rate with clean Net-15 invoices.
              </p>
            </div>
            <a
              href="#triage-intake"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#93560D] dark:text-[#E5AE52] hover:underline whitespace-nowrap shrink-0"
            >
              Start with a Free 30-Min Call
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </a>
          </div>

          {/* Row 1: Payment Schedule by Engagement */}
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#E2DFD7] dark:divide-[#2B2B33]">
            <div className="p-6 sm:p-7 space-y-3">
              <p className="text-xs font-semibold text-stone-500 dark:text-[#A6A29A]">
                01 · 14-Day Tech Soundcheck
              </p>
              <div className="space-y-2 pt-1">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm text-stone-600 dark:text-[#D4D0C8]">Founding Partner</span>
                  <span className="font-mono-tabular text-2xl font-bold text-[#141416] dark:text-white">
                    $1,500
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm text-stone-600 dark:text-[#D4D0C8]">Standard Rate</span>
                  <span className="font-mono-tabular text-2xl font-bold text-[#141416] dark:text-white">
                    $1,800–$2,500
                  </span>
                </div>
              </div>
              <dl className="pt-3 border-t border-[#E2DFD7] dark:border-[#2B2B33] space-y-1.5 text-xs sm:text-sm text-stone-600 dark:text-[#D4D0C8]">
                <div className="flex justify-between gap-3">
                  <dt className="text-stone-500 dark:text-[#A6A29A]">50% at Kickoff</dt>
                  <dd className="font-mono-tabular font-semibold text-[#141416] dark:text-[#F5F3EE]">
                    $750 / $900–$1,250
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-stone-500 dark:text-[#A6A29A]">50% on Day 14</dt>
                  <dd className="font-mono-tabular font-semibold text-[#141416] dark:text-[#F5F3EE]">
                    $750 / $900–$1,250
                  </dd>
                </div>
              </dl>
              <p className="pt-1 text-xs text-stone-500 dark:text-[#A6A29A]">
                No retainer commitment required afterward.
              </p>
            </div>

            <div className="p-6 sm:p-7 space-y-3">
              <p className="text-xs font-semibold text-stone-500 dark:text-[#A6A29A]">
                02 · Cyber-Governance Retainers
              </p>
              <div className="space-y-2 pt-1">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm text-stone-600 dark:text-[#D4D0C8]">Cyber Guard (150–350)</span>
                  <span className="font-mono-tabular text-2xl font-bold text-[#141416] dark:text-white">
                    $595<span className="text-xs font-normal text-stone-500 dark:text-[#A6A29A]">/mo</span>
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm text-stone-600 dark:text-[#D4D0C8]">Advisory &amp; Gov (300–900)</span>
                  <span className="font-mono-tabular text-2xl font-bold text-[#141416] dark:text-white">
                    $1,050<span className="text-xs font-normal text-stone-500 dark:text-[#A6A29A]">/mo</span>
                  </span>
                </div>
              </div>
              <dl className="pt-3 border-t border-[#E2DFD7] dark:border-[#2B2B33] space-y-1.5 text-xs sm:text-sm text-stone-600 dark:text-[#D4D0C8]">
                <div className="flex justify-between gap-3">
                  <dt className="text-stone-500 dark:text-[#A6A29A]">Multi-Site (1,000+)</dt>
                  <dd className="font-mono-tabular font-semibold text-[#141416] dark:text-[#F5F3EE]">$1,650+/mo</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-stone-500 dark:text-[#A6A29A]">Contract Term</dt>
                  <dd className="font-medium text-[#141416] dark:text-[#F5F3EE]">Month-to-month</dd>
                </div>
              </dl>
              <p className="pt-1 text-xs text-stone-500 dark:text-[#A6A29A]">
                Pause or cancel anytime with 30-day written notice.
              </p>
            </div>

            <div className="p-6 sm:p-7 space-y-3">
              <p className="text-xs font-semibold text-stone-500 dark:text-[#A6A29A]">
                03 · Capital &amp; Upgrade Guidance
              </p>
              <div className="space-y-2 pt-1">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm text-stone-600 dark:text-[#D4D0C8]">Fixed Project Quote</span>
                  <span className="font-mono-tabular text-2xl font-bold text-[#141416] dark:text-white">
                    $1,500+
                  </span>
                </div>
                <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                  Scoped in writing by project size (typical $1,500–$3,500)
                </p>
              </div>
              <dl className="pt-3 border-t border-[#E2DFD7] dark:border-[#2B2B33] space-y-1.5 text-xs sm:text-sm text-stone-600 dark:text-[#D4D0C8]">
                <div className="flex justify-between gap-3">
                  <dt className="text-stone-500 dark:text-[#A6A29A]">At RFP Kickoff</dt>
                  <dd className="font-mono-tabular font-semibold text-[#141416] dark:text-[#F5F3EE]">
                    50% deposit
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-stone-500 dark:text-[#A6A29A]">After Saturday Test</dt>
                  <dd className="font-mono-tabular font-semibold text-[#141416] dark:text-[#F5F3EE]">
                    50% balance
                  </dd>
                </div>
              </dl>
              <p className="pt-1 text-xs text-stone-500 dark:text-[#A6A29A]">
                Flat fee—never a percentage of your hardware spend.
              </p>
            </div>
          </div>

          {/* Row 2: Accepted Payment Methods & Church Safeguards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 p-6 sm:p-8 border-t border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1]/75 dark:bg-[#131317]">
            <div className="flex items-start gap-3.5">
              <Landmark
                className="w-5 h-5 text-[#93560D] dark:text-[#E5AE52] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <h4 className="text-sm font-semibold text-[#141416] dark:text-[#F5F3EE]">
                  ACH Bank Transfer (Preferred)
                </h4>
                <p className="text-xs sm:text-sm text-stone-600 dark:text-[#A6A29A] leading-relaxed">
                  Direct church-to-business ACH with zero processing fees and straightforward
                  monthly bookkeeping reconciliation.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <FileCheck2
                className="w-5 h-5 text-[#93560D] dark:text-[#E5AE52] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <h4 className="text-sm font-semibold text-[#141416] dark:text-[#F5F3EE]">
                  Church Check · Net-15 Invoices
                </h4>
                <p className="text-xs sm:text-sm text-stone-600 dark:text-[#A6A29A] leading-relaxed">
                  Payable to LineCheck Tech Advisory, LLC with W-9 and itemized scope documentation
                  ready for elder or finance committee review.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <ShieldCheck
                className="w-5 h-5 text-[#93560D] dark:text-[#E5AE52] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <h4 className="text-sm font-semibold text-[#141416] dark:text-[#F5F3EE]">
                  Direct Church Hardware &amp; Software
                </h4>
                <p className="text-xs sm:text-sm text-stone-600 dark:text-[#A6A29A] leading-relaxed">
                  Equipment, licensed local contractors, and 501(c)(3) licenses are billed straight
                  to your church—never marked up on our invoice.
                </p>
              </div>
            </div>
          </div>

          <div className="px-6 sm:px-8 py-4 border-t border-[#E2DFD7] dark:border-[#2B2B33] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-stone-600 dark:text-[#A6A29A]">
            <span>
              Need a W-9, sample agreement, or budget summary for your elders? Ask during your free
              30-minute call.
            </span>
            <button
              type="button"
              onClick={() => onNavigate(isFounder ? 'operations' : 'checklists')}
              className="text-sm font-semibold text-[#232329] dark:text-[#E7E4DC] hover:text-[#93560D] dark:hover:text-[#E5AE52] whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
            >
              {isFounder ? 'View Operations Model →' : 'Explore Readiness Checklists →'}
            </button>
          </div>
        </div>
      </section>

      {/* 2b. Interactive 501(c)(3) Nonprofit Software Savings Estimator */}
      <NonprofitSavingsEstimator onApplySavingsToCall={handleApplySavingsToCall} />

      {/* 2c. Sample 1-Page Soundcheck Plan & Printable Elder Board Brief */}
      <DeliverablePreviewBand onSelectTierForCall={(tier) => setInterest(tier)} />

      {/* 3. Claim-Adjacent Proof / Live Case Studies */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <p className="text-sm font-medium text-[#93560D] dark:text-[#E5AE52]">
              Measured Ministry Outcomes
            </p>
            <h2
              className="font-display text-3xl font-bold tracking-tight text-[#141416] dark:text-[#F5F3EE]"
              style={{ textWrap: 'balance' }}
            >
              Privacy-first portfolio &amp; benchmark outcomes
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('portfolio')}
            className="text-sm font-semibold text-[#93560D] dark:text-[#E5AE52] hover:underline whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
          >
            View Full Portfolio ({portfolio.filter((p) => p.publishedOnWeb).length}) →
          </button>
        </div>

        {publishedStories.length === 0 ? (
          <div className="p-8 bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="font-display text-lg font-bold text-[#141416] dark:text-[#F5F3EE]">
                Published case studies will appear here
              </h3>
              <p className="text-sm text-stone-600 dark:text-[#A6A29A]">
                LineCheck publishes client outcomes only after privacy review and release
                verification.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('portfolio')}
              className="px-4 py-2 text-sm font-semibold text-[#93560D] dark:text-[#E5AE52] border border-[#D1CCC1] dark:border-[#35353F] rounded-lg hover:bg-[#F6F5F1] dark:hover:bg-[#222228] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Explore Portfolio
            </button>
          </div>
        ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {publishedStories.map((story) => {
            const displayTitle =
              story.releaseSigned &&
              (story.displayPermission === 'Named + City' ||
                story.displayPermission === 'Named + Logo + Quote')
                ? `${story.actualChurchName} · ${story.countyCityState}`
                : story.anonymizedLabel;

            return (
              <article
                key={story.id}
                className="p-6 sm:p-8 bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl flex flex-col justify-between space-y-6"
              >
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-[#A6A29A]">
                    <span className="font-medium text-stone-700 dark:text-[#D4D0C8]">
                      {displayTitle}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{story.serviceTier}</span>
                    {story.isSample && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-700 dark:text-amber-400 font-medium">
                          Sample Benchmark
                        </span>
                      </>
                    )}
                  </div>

                  <h3 className="font-display text-xl sm:text-2xl font-bold text-[#141416] dark:text-[#F5F3EE] leading-snug">
                    {story.headline}
                  </h3>

                  <p className="text-sm text-stone-600 dark:text-[#D4D0C8] leading-relaxed">
                    {story.beforeSundayRisk}
                  </p>

                  <div className="grid grid-cols-3 gap-4 pt-4 border-t border-[#E2DFD7] dark:border-[#2B2B33]">
                    {story.metrics.map((metric, idx) => (
                      <div key={idx}>
                        <p className="font-mono-tabular text-lg sm:text-xl font-semibold text-[#93560D] dark:text-[#E5AE52]">
                          {metric.value}
                        </p>
                        <p className="text-xs text-stone-600 dark:text-[#A6A29A] mt-0.5">
                          {metric.label}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-4 border-t border-[#E2DFD7] dark:border-[#2B2B33] flex items-center justify-between text-xs text-stone-500 dark:text-[#A6A29A]">
                  <span className="truncate pr-4">{story.platformsCovered.join(' · ')}</span>
                  <button
                    type="button"
                    onClick={() => onNavigate('portfolio')}
                    className="font-semibold text-[#141416] dark:text-[#F5F3EE] hover:text-[#93560D] dark:hover:text-[#E5AE52] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Read Details
                  </button>
                </div>
              </article>
            );
          })}
        </div>
        )}
        {/* 3b. Local Pastor Endorsements & Friday Readiness Quick-Start */}
        <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <p className="text-xs font-medium text-[#93560D] dark:text-[#E5AE52] inline-flex items-center gap-1.5">
                <Quote className="w-3.5 h-3.5" aria-hidden="true" />
                Local Pastor Endorsements &amp; Friday Readiness
              </p>
              <h3 className="font-display text-xl sm:text-2xl font-bold text-[#141416] dark:text-[#F5F3EE]">
                {approvedPastorQuotes.length > 0
                  ? 'Words from Middle Tennessee church leaders'
                  : 'Written-release endorsements only—never stock testimonials'}
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('checklists')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-[#F6F5F1] dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#222228] whitespace-nowrap cursor-pointer"
              >
                <ClipboardCheck className="w-3.5 h-3.5 text-[#93560D] dark:text-[#E5AE52]" aria-hidden="true" />
                Open Friday 3:45 PM Checklists
              </button>
              <button
                type="button"
                onClick={() => onNavigate('release')}
                className="text-xs font-semibold text-[#93560D] dark:text-[#E5AE52] hover:underline whitespace-nowrap cursor-pointer"
              >
                Submit a Written Release →
              </button>
            </div>
          </div>

          {approvedPastorQuotes.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 pt-4 border-t border-[#E2DFD7] dark:border-[#2B2B33]">
              {approvedPastorQuotes.slice(0, 3).map((story) => (
                <blockquote key={story.id} className="space-y-3 flex flex-col justify-between">
                  <p className="text-sm text-stone-700 dark:text-[#D4D0C8] leading-relaxed">
                    &ldquo;{story.approvedQuote}&rdquo;
                  </p>
                  <footer className="text-xs text-stone-500 dark:text-[#A6A29A] pt-2 border-t border-[#E2DFD7] dark:border-[#2B2B33]">
                    <p className="font-semibold text-[#141416] dark:text-[#F5F3EE]">
                      {story.approvedAttribution || story.actualChurchName}
                    </p>
                    <p>
                      {story.actualChurchName} · {story.countyCityState}
                    </p>
                  </footer>
                </blockquote>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-[#E2DFD7] dark:border-[#2B2B33] text-sm text-stone-600 dark:text-[#D4D0C8]">
              <p className="leading-relaxed">
                Every named pastor quote displayed on LineCheck requires a signed, revocable{' '}
                <strong className="font-semibold text-[#141416] dark:text-[#F5F3EE]">
                  Case Study Release Authorization
                </strong>
                . Approved Middle Tennessee pastor quotes appear here automatically as founding
                churches complete their 14-Day Soundchecks.
              </p>
              <div className="space-y-1.5 text-xs sm:text-sm">
                <p className="font-semibold text-[#141416] dark:text-[#F5F3EE]">
                  Try our free Friday 3:45 PM Readiness Routine today
                </p>
                <p className="text-stone-600 dark:text-[#A6A29A] leading-relaxed">
                  Want to experience LineCheck’s calm approach before booking a call? Open the
                  interactive Sunday Readiness Checklists to run a 10-minute Friday pre-flight on
                  kids check-in, sanctuary audio, and campus Wi-Fi.
                </p>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 4. Practical Answers (FAQ) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="max-w-2xl space-y-2">
          <p className="text-sm font-medium text-[#93560D] dark:text-[#E5AE52]">
            Common Questions
          </p>
          <h2
            className="font-display text-3xl font-bold tracking-tight text-[#141416] dark:text-[#F5F3EE]"
            style={{ textWrap: 'balance' }}
          >
            Straightforward answers before we ever meet
          </h2>
        </div>

        <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl divide-y divide-[#E2DFD7] dark:divide-[#2B2B33]">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaqIndex === idx;
            return (
              <div key={item.question}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                  className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 hover:bg-[#F6F5F1]/70 dark:hover:bg-[#222228]/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#B46E15] dark:focus-visible:ring-[#D99B38]"
                >
                  <span className="font-medium text-sm sm:text-base text-[#141416] dark:text-[#F5F3EE]">
                    {item.question}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-stone-500 dark:text-[#A6A29A] shrink-0 transition-transform duration-150 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
                {isOpen && (
                  <div className="px-6 pb-5 text-sm text-stone-600 dark:text-[#D4D0C8] leading-relaxed max-w-3xl">
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 4a. About the Founder & Technical Stewardship */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl p-6 sm:p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-4">
            <div className="flex items-start gap-4">
              {publicSettings.founderPhotoUrl && !founderPhotoError ? (
                <img
                  src={publicSettings.founderPhotoUrl}
                  alt="Josh Felts, Founder of LineCheck Tech Advisory"
                  referrerPolicy="no-referrer"
                  onError={() => setFounderPhotoError(true)}
                  className="w-20 h-20 rounded-xl object-cover border border-[#E2DFD7] dark:border-[#2B2B33] shrink-0"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="w-20 h-20 rounded-xl bg-[#17171B] dark:bg-[#0F0F11] border border-[#2B2B33] flex flex-col items-center justify-center shrink-0 text-[#F5F3EE]"
                >
                  <span className="font-display text-2xl font-bold tracking-tight text-[#E5AE52]">
                    JF
                  </span>
                  <span className="text-[10px] font-mono-tabular text-[#A6A29A] mt-0.5">
                    Dickson, TN
                  </span>
                </div>
              )}

              <div className="space-y-1.5 min-w-0">
                <p className="text-sm font-medium text-[#93560D] dark:text-[#E5AE52] inline-flex items-center gap-2">
                  <GraduationCap className="w-4 h-4 shrink-0" aria-hidden="true" />
                  Founder &amp; Principal Advisor
                </p>
                <h2
                  className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#141416] dark:text-[#F5F3EE]"
                  style={{ textWrap: 'balance' }}
                >
                  Josh Felts, B.S. in Computer Science
                </h2>
              </div>
            </div>

            <p className="text-sm text-stone-600 dark:text-[#D4D0C8] leading-relaxed">
              LineCheck Tech Advisory was built so local Middle Tennessee churches don&apos;t have to
              choose between a well-meaning volunteer guessing under pressure and a sales-driven IT
              vendor pushing oversized hardware.
            </p>

            {isFounder && !publicSettings.founderPhotoUrl && (
              <button
                type="button"
                onClick={() => onNavigate('operations')}
                className="text-xs font-semibold text-[#93560D] dark:text-[#E5AE52] hover:underline cursor-pointer"
              >
                Add Founder headshot URL in Operations Hub →
              </button>
            )}
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1 lg:pt-2">
            <div className="p-4 rounded-lg bg-[#F6F5F1] dark:bg-[#0F0F11] border border-[#E2DFD7] dark:border-[#2B2B33] space-y-1.5">
              <p className="text-xs font-semibold text-[#141416] dark:text-[#F5F3EE]">
                Computer Science Rigor
              </p>
              <p className="text-xs text-stone-600 dark:text-[#A6A29A] leading-relaxed">
                Engineering-grade grounding in network reliability, cloud identity, and
                cybersecurity—translated into clear 1-page decisions for pastors and elders.
              </p>
            </div>

            <div className="p-4 rounded-lg bg-[#F6F5F1] dark:bg-[#0F0F11] border border-[#E2DFD7] dark:border-[#2B2B33] space-y-1.5">
              <p className="text-xs font-semibold text-[#141416] dark:text-[#F5F3EE]">
                Independent Advocacy
              </p>
              <p className="text-xs text-stone-600 dark:text-[#A6A29A] leading-relaxed">
                Unbiased technical review of A/V, Wi-Fi, and managed-IT quotes so your church avoids
                lock-in and recovers Google Workspace or Microsoft 365 nonprofit grants.
              </p>
            </div>

            <div className="p-4 rounded-lg bg-[#F6F5F1] dark:bg-[#0F0F11] border border-[#E2DFD7] dark:border-[#2B2B33] space-y-1.5">
              <p className="text-xs font-semibold text-[#141416] dark:text-[#F5F3EE]">
                Volunteer-Ready Continuity
              </p>
              <p className="text-xs text-stone-600 dark:text-[#A6A29A] leading-relaxed">
                Shared password vaults, MFA recovery plans, and calm Friday readiness checklists so
                Sunday mornings never rely on a single person&apos;s memory.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 4b. Interactive Service Area & Campus Lookup Map */}
      <ServiceAreaMap onSelectCampusForCall={handleSelectCampusForCall} />

      {/* 5. Interactive 30-Min Call Builder & Pastor-to-Pastor Referral Intake */}
      <section
        id="triage-intake"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 scroll-mt-24"
      >
        <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-10">
          {/* Left Column: Interactive Scope Estimator & 30-Min Agenda Builder */}
          <div className="lg:col-span-5 space-y-6">
            <div className="space-y-2">
              <p className="text-sm font-medium text-[#93560D] dark:text-[#E5AE52]">
                Free 30-Minute Discovery Call
              </p>
              <h2
                className="font-display text-3xl font-bold tracking-tight text-[#141416] dark:text-[#F5F3EE]"
                style={{ textWrap: 'balance' }}
              >
                Build your 30-minute call agenda
              </h2>
              <p className="text-sm text-stone-600 dark:text-[#D4D0C8] leading-relaxed">
                Select your church size and active priorities below to preview your flat rate and
                tailor our 30-minute conversation—no sales pitch, no pressure.
              </p>
            </div>

            {/* Step 1: Attendance Tier Switch */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-stone-700 dark:text-[#D4D0C8]">
                1. Typical Sunday Attendance
              </p>
              <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-[#EFECE6] dark:bg-[#111114] border border-[#E2DFD7] dark:border-[#2B2B33]">
                <button
                  type="button"
                  onClick={() => handleSizeToggle('under250')}
                  className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    isUnder250
                      ? 'bg-white dark:bg-[#222228] text-[#141416] dark:text-[#F5F3EE] shadow-sm border border-[#E2DFD7] dark:border-[#35353F]'
                      : 'text-stone-600 dark:text-[#A6A29A] hover:text-[#141416] dark:hover:text-[#F5F3EE]'
                  }`}
                >
                  Under 250 Weekly
                </button>
                <button
                  type="button"
                  onClick={() => handleSizeToggle('250plus')}
                  className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    !isUnder250
                      ? 'bg-white dark:bg-[#222228] text-[#141416] dark:text-[#F5F3EE] shadow-sm border border-[#E2DFD7] dark:border-[#35353F]'
                      : 'text-stone-600 dark:text-[#A6A29A] hover:text-[#141416] dark:hover:text-[#F5F3EE]'
                  }`}
                >
                  250+ Weekly
                </button>
              </div>
            </div>

            {/* Step 2: Multi-Select Sunday Priorities */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-stone-700 dark:text-[#D4D0C8]">
                  2. What should we cover? (Select all that apply)
                </p>
                <span className="font-mono-tabular text-xs text-[#93560D] dark:text-[#E5AE52]">
                  {selectedPriorities.length} selected
                </span>
              </div>
              <div className="space-y-2">
                {INTERACTIVE_PRIORITIES.map((item) => {
                  const Icon = item.icon;
                  const active = selectedPriorities.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleTogglePriority(item.id)}
                      className={`w-full text-left px-3.5 py-3 rounded-lg border transition-colors cursor-pointer flex items-start gap-3 ${
                        active
                          ? 'border-[#B46E15] dark:border-[#D99B38] bg-[#D99B38]/10 dark:bg-[#D99B38]/15'
                          : 'border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1]/70 dark:bg-[#131317] hover:border-[#D1CCC1] dark:hover:border-[#3E3E48]'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          active
                            ? 'text-[#93560D] dark:text-[#E5AE52]'
                            : 'text-stone-500 dark:text-[#A6A29A]'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="flex-1 min-w-0">
                        <span className="block text-xs font-semibold text-[#141416] dark:text-[#F5F3EE]">
                          {item.label}
                        </span>
                        <span className="block text-xs text-stone-600 dark:text-[#A6A29A] mt-0.5">
                          {item.detail}
                        </span>
                      </span>
                      <span
                        aria-hidden="true"
                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 mt-0.5 ${
                          active
                            ? 'bg-[#B46E15] dark:bg-[#D99B38] border-[#B46E15] dark:border-[#D99B38] text-white dark:text-[#111113]'
                            : 'border-[#D1CCC1] dark:border-[#3E3E48]'
                        }`}
                      >
                        {active && <Check className="w-3 h-3 stroke-[3]" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live Recommendation & Pricing Preview */}
            <div className="p-4 rounded-xl bg-[#F6F5F1] dark:bg-[#131317] border border-[#E2DFD7] dark:border-[#2B2B33] space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-medium text-[#93560D] dark:text-[#E5AE52]">
                    Suggested Next Step (After Free 30-Min Call)
                  </p>
                  <p className="font-display text-base font-bold text-[#141416] dark:text-[#F5F3EE]">
                    {recommendedTier}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono-tabular text-lg font-bold text-[#141416] dark:text-white">
                    {estimatedPriceDisplay.main}
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-[#A6A29A]">
                    {estimatedPriceDisplay.split}
                  </p>
                </div>
              </div>
              <p className="text-xs text-stone-600 dark:text-[#A6A29A] pt-2 border-t border-[#E2DFD7] dark:border-[#2B2B33]">
                <strong className="font-semibold text-[#141416] dark:text-[#F5F3EE]">
                  30-Min Call Plan:
                </strong>{' '}
                {selectedPriorityObjects.length > 0
                  ? `${selectedPriorityObjects.map((p) => p.label).join(' · ')} → Plain-English action plan`
                  : 'Select one or more items above or describe your priority on the right.'}
              </p>
            </div>
          </div>

          {/* Right Column: Direct Calendar Booking + Streamlined 30-Min Booking Form */}
          <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
            {publicSettings.bookingCalendarUrl ? (
              <div className="p-4 rounded-xl bg-[#F6F5F1] dark:bg-[#131317] border border-[#E2DFD7] dark:border-[#2B2B33] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-[#141416] dark:text-[#F5F3EE] inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#93560D] dark:text-[#E5AE52]" aria-hidden="true" />
                    Prefer to pick a time right away?
                  </p>
                  <p className="text-xs text-stone-600 dark:text-[#A6A29A]">
                    Lock in an open 30-minute slot on Josh’s calendar immediately—or send your
                    agenda below first.
                  </p>
                </div>
                <a
                  href={publicSettings.bookingCalendarUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#17171B] hover:bg-[#282830] text-[#F5F3EE] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] whitespace-nowrap shrink-0"
                >
                  Pick a 30-Min Slot
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            ) : (
              isFounder && (
                <div className="px-4 py-3 rounded-lg bg-[#F6F5F1] dark:bg-[#131317] border border-[#E2DFD7] dark:border-[#2B2B33] flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600 dark:text-[#A6A29A]">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#93560D] dark:text-[#E5AE52]" aria-hidden="true" />
                    Want pastors to pick a calendar slot directly?
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('operations')}
                    className="font-semibold text-[#93560D] dark:text-[#E5AE52] hover:underline whitespace-nowrap cursor-pointer"
                  >
                    Link Google Calendar / Cal.com in Operations Hub →
                  </button>
                </div>
              )
            )}

            {submittedChurch ? (
              <div className="h-full flex flex-col justify-center p-6 sm:p-8 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 space-y-4">
                <div className="flex items-center gap-3 text-[#93560D] dark:text-[#E5AE52]">
                  <CheckCircle2 className="w-6 h-6 shrink-0" />
                  <h3 className="font-display text-xl font-bold">
                    30-Min Call request logged for {submittedChurch}
                  </h3>
                </div>
                <p className="text-sm text-stone-700 dark:text-[#D4D0C8] leading-relaxed">
                  Your intake has been recorded in the LineCheck Operations pipeline. Josh Felts
                  will reply within one business day with two calm 30-minute time slots.
                </p>
                <div className="flex flex-wrap gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setSubmittedChurch(null)}
                    className="px-4 py-2 text-sm font-medium text-[#232329] dark:text-[#E7E4DC] bg-white dark:bg-[#17171B] border border-[#D1CCC1] dark:border-[#35353F] rounded-lg hover:bg-[#F6F5F1] dark:hover:bg-[#222228] cursor-pointer"
                  >
                    Submit Another Inquiry
                  </button>
                  {isFounder && (
                    <button
                      type="button"
                      onClick={() => onNavigate('operations')}
                      className="px-4 py-2 text-sm font-medium text-[#93560D] dark:text-[#E5AE52] hover:underline cursor-pointer"
                    >
                      View in Operations Hub →
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                {formError && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-sm text-red-800 dark:text-red-300"
                  >
                    {formError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="triage-church"
                      className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1.5"
                    >
                      Church / Ministry Name *
                    </label>
                    <input
                      id="triage-church"
                      type="text"
                      required
                      value={churchName}
                      onChange={(e) => setChurchName(e.target.value)}
                      placeholder="e.g., Grace Fellowship Dickson"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE] placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#B46E15] dark:focus:ring-[#D99B38]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="triage-leader"
                      className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1.5"
                    >
                      Your Name *
                    </label>
                    <input
                      id="triage-leader"
                      type="text"
                      required
                      value={leaderName}
                      onChange={(e) => setLeaderName(e.target.value)}
                      placeholder="e.g., Pastor Mark Henderson"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE] placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#B46E15] dark:focus:ring-[#D99B38]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="triage-email"
                      className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1.5"
                    >
                      Email Address *
                    </label>
                    <input
                      id="triage-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="leader@churchdomain.org"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE] placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#B46E15] dark:focus:ring-[#D99B38]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="triage-role"
                      className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1.5"
                    >
                      Your Role
                    </label>
                    <input
                      id="triage-role"
                      type="text"
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE] focus:outline-none focus:ring-2 focus:ring-[#B46E15] dark:focus:ring-[#D99B38]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label
                      htmlFor="triage-attendance"
                      className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1.5"
                    >
                      Weekly Attendance
                    </label>
                    <select
                      id="triage-attendance"
                      value={weeklyAttendance}
                      onChange={(e) => setWeeklyAttendance(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE] focus:outline-none focus:ring-2 focus:ring-[#B46E15] dark:focus:ring-[#D99B38]"
                    >
                      <option value="Under 250">Under 250</option>
                      <option value="250–500">250–500</option>
                      <option value="500–1,000">500–1,000</option>
                      <option value="1,000+ / Multi-Site">1,000+ / Multi-Site</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="triage-interest"
                      className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1.5"
                    >
                      Primary Interest
                    </label>
                    <select
                      id="triage-interest"
                      value={interest}
                      onChange={(e) => setInterest(e.target.value as ServiceTier)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE] focus:outline-none focus:ring-2 focus:ring-[#B46E15] dark:focus:ring-[#D99B38]"
                    >
                      <option value="14-Day Tech Soundcheck">14-Day Tech Soundcheck</option>
                      <option value="Advisory & Governance Retainer">
                        Advisory &amp; Governance Retainer
                      </option>
                      <option value="Capital & Migration TPM">Capital &amp; Migration TPM</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="triage-referral"
                      className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1.5"
                    >
                      Referred By (Optional)
                    </label>
                    <input
                      id="triage-referral"
                      type="text"
                      value={referredBy}
                      onChange={(e) => setReferredBy(e.target.value)}
                      placeholder="Pastor / Church name"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE] placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#B46E15] dark:focus:ring-[#D99B38]"
                    />
                  </div>
                </div>

                {/* Preferred 30-Min Call Format */}
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8]">
                    Preferred 30-Min Call Format
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {CALL_FORMATS.map((fmt) => {
                      const active = callFormat === fmt;
                      return (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => setCallFormat(fmt)}
                          className={`px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                            active
                              ? 'border-[#B46E15] dark:border-[#D99B38] bg-[#D99B38]/12 dark:bg-[#D99B38]/15 text-[#7A4508] dark:text-[#F3CB7C]'
                              : 'border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1]/60 dark:bg-[#131317] text-stone-600 dark:text-[#A6A29A] hover:text-[#141416] dark:hover:text-[#F5F3EE]'
                          }`}
                        >
                          {fmt}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="triage-notes"
                    className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1.5"
                  >
                    Biggest Sunday or Technology Priority
                  </label>
                  <textarea
                    id="triage-notes"
                    rows={3}
                    value={primaryPainPoint}
                    onChange={(e) => setPrimaryPainPoint(e.target.value)}
                    placeholder="e.g., Kids Check-In printers dropping on Sundays, reviewing a sanctuary A/V quote, or cleaning up overlapping SaaS tools..."
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE] placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#B46E15] dark:focus:ring-[#D99B38]"
                  />
                </div>

                <div className="pt-1 flex flex-wrap items-center justify-between gap-4">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] disabled:opacity-60 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#B46E15] dark:focus-visible:ring-offset-[#17171B]"
                  >
                    {submitting ? 'Submitting...' : 'Book Free 30-Min Call'}
                    {!submitting && <ArrowRight className="w-4 h-4" aria-hidden="true" />}
                  </button>
                  <span className="text-xs text-stone-500 dark:text-[#A6A29A]">
                    Serving Dickson County &amp; Greater Nashville, TN
                  </span>
                </div>
              </form>
            )}

            <div className="pt-4 border-t border-[#E2DFD7] dark:border-[#2B2B33] space-y-2 text-xs text-stone-600 dark:text-[#A6A29A]">
              <p>
                <strong className="font-semibold text-[#141416] dark:text-[#F5F3EE]">
                  Pastor-to-Pastor Referral Credit:
                </strong>{' '}
                Referred by a fellow Middle Tennessee church leader? Mention their name above—when
                an engagement begins, their church receives a $250 stewardship credit.
              </p>
              <p>
                Direct Privacy Guarantee: Your campus details, network setup, and vendor quotes
                stay strictly confidential.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

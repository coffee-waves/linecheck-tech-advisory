import { useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import type { ServiceTier } from '../types/linecheck';

interface DeliverablePreviewBandProps {
  onSelectTierForCall: (tier: ServiceTier) => void;
}

const SAMPLE_FINDINGS = [
  {
    id: 'f-vlan',
    severity: 'Critical · Fix Before Sunday',
    severityTone: 'critical' as const,
    system: 'Kids Check-In & Guest Wi-Fi',
    finding:
      'Sanctuary guest phones and Kids Check-In iPads share one flat Wi-Fi network, causing thermal label printers to drop at 9:15 AM peak arrival.',
    action: 'Configure isolated 5-VLAN layout using existing UniFi gear ($0 new hardware).',
    impact: 'Est. 2 hrs config · $0 hardware',
  },
  {
    id: 'f-vault',
    severity: 'Critical · Fix Within 7 Days',
    severityTone: 'critical' as const,
    system: 'Domain, YouTube & Admin Continuity',
    finding:
      'Domain registrar, livestream account, and Planning Center admin sit under one volunteer’s personal Gmail with no elder recovery path.',
    action: 'Move credentials to a church-owned password vault with hardware/app MFA backup.',
    impact: 'Reduced single-person lockout risk',
  },
  {
    id: 'f-grants',
    severity: 'Warning · Fix Within 30 Days',
    severityTone: 'warning' as const,
    system: '501(c)(3) Cloud & SaaS Billing',
    finding:
      'Church is paying full commercial rates for 14 Google Workspace seats, Canva Pro, and 2 unused Zoom hosts.',
    action: 'Enroll verified 501(c)(3) status in Google for Nonprofits, Canva, and TechSoup.',
    impact: 'Est. $2,460/yr budget recovered',
  },
  {
    id: 'f-sound',
    severity: 'Verified Healthy',
    severityTone: 'healthy' as const,
    system: 'Sanctuary Console & Fiber ISP',
    finding:
      'Digital mixing console, stage box cabling, and primary fiber circuit are solid—no hardware replacement needed.',
    action: 'Document laminated 1-page Friday 3:45 PM readiness check for volunteer rotation.',
    impact: '$14,000 unnecessary quote avoided',
  },
];

const NINETY_DAY_SEQUENCE = [
  {
    window: 'Days 1–14 · Stabilize Sunday',
    items: 'Isolate Kids Check-In & A/V VLANs, fix thermal label printing, deploy 1-page Friday checklist.',
  },
  {
    window: 'Days 15–45 · Protect & Save',
    items: 'Transfer domain & admin accounts into church-owned password vault; activate 501(c)(3) software grants.',
  },
  {
    window: 'Days 46–90 · Equip Volunteers',
    items: 'Run 45-minute volunteer walkthrough and review 12-month capital budget with zero surprise expenses.',
  },
];

const BOARD_BRIEF_PLAIN_TEXT = `LINECHECK TECH ADVISORY, LLC — 1-PAGE ELDER & FINANCE BOARD BRIEF
Website: linechecktechnology.com | Service Area: Dickson & Greater Nashville, TN
Founder: Josh Felts, B.S. in Computer Science

1. MISSION & CHURCH SAFEGUARDS
- 100% Vendor-Neutral Advisory: Zero hardware markups, zero vendor commissions, zero kickbacks.
- Full Church Ownership: Your church owns every domain, cloud account, password vault, software license, and contractor invoice directly.
- Documentation Ready: W-9 and itemized plain-English scope provided before kickoff.
- Scope Guardrail: Cyber hygiene, governance, and monitoring reviews—not 24/7 SOC incident response or guaranteed breach prevention.
- Privacy First: Campus details and quotes remain confidential; church names/logos are never published without a signed revocable Release Form.

2. FLAT ATTENDANCE-SIZED PRICING
- Free First Step: 30-Minute Discovery Call ($0, no sales pitch).
- 14-Day Tech Soundcheck (Campus & Cloud Audit + 1-Page Priority Plan):
    • Founding Partner Rate: $1,500 flat ($750 kickoff / $750 Day 14 delivery)
    • Standard Rate: $1,800–$2,500 flat (50% kickoff / 50% Day 14 delivery)
- Ongoing Cyber-Governance Retainers (Month-to-Month, cancel anytime with 30-day notice):
    • Cyber Guard (150–350 weekly): $595/month
    • Advisory & Cyber Governance (300–900 weekly): $1,050/month
    • Multi-Site / Complex (1,000+ weekly): Starting at $1,650/month
- Capital & Upgrade Guidance (Independent 3-Bid Review & Saturday Pre-Launch Test):
    • Starting at $1,500 fixed milestone quote (50% RFP kickoff / 50% after Saturday test; never a % of hardware spend)

3. BILLING & PAYMENT TERMS
- Net-15 invoices payable to LineCheck Tech Advisory, LLC.
- Preferred: Zero-fee ACH bank transfer or standard church business check.
- Pastor-to-Pastor Referral Credit: $250 stewardship credit to any referring Middle Tennessee church when an engagement starts.

Next Step: Schedule a free 30-minute conversation at https://linechecktechnology.com`;

export function DeliverablePreviewBand({
  onSelectTierForCall,
}: DeliverablePreviewBandProps) {
  const [activeTab, setActiveTab] = useState<'soundcheck' | 'brief'>('soundcheck');
  const [copiedBrief, setCopiedBrief] = useState(false);

  const handlePrintBoardBrief = () => {
    setActiveTab('brief');
    setTimeout(() => {
      document.body.classList.add('printing-board-brief');
      const cleanup = () => {
        document.body.classList.remove('printing-board-brief');
        window.removeEventListener('afterprint', cleanup);
      };
      window.addEventListener('afterprint', cleanup);
      window.print();
      setTimeout(cleanup, 1500);
    }, 60);
  };

  const handleCopyBrief = async () => {
    try {
      await navigator.clipboard.writeText(BOARD_BRIEF_PLAIN_TEXT);
      setCopiedBrief(true);
      setTimeout(() => setCopiedBrief(false), 3000);
    } catch {
      setCopiedBrief(false);
    }
  };

  return (
    <section
      id="deliverable-preview"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 scroll-mt-24 space-y-6"
    >
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <p className="text-sm font-medium text-[#93560D] dark:text-[#E5AE52]">
            What Leadership Actually Receives
          </p>
          <h2
            className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#141416] dark:text-[#F5F3EE]"
            style={{ textWrap: 'balance' }}
          >
            Preview a 1-page Soundcheck plan &amp; Elder Board Brief
          </h2>
          <p className="text-sm text-stone-600 dark:text-[#A6A29A] leading-relaxed">
            Inspect an anonymized sample of our plain-English 14-day deliverable, or print a clean
            1-page summary to share directly with your elders or finance committee.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EFECE6] dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] self-start lg:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('soundcheck')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
              activeTab === 'soundcheck'
                ? 'bg-white dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE] shadow-sm'
                : 'text-stone-600 dark:text-[#A6A29A] hover:text-[#141416] dark:hover:text-[#F5F3EE]'
            }`}
          >
            Sample 1-Page Soundcheck
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('brief')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
              activeTab === 'brief'
                ? 'bg-white dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE] shadow-sm'
                : 'text-stone-600 dark:text-[#A6A29A] hover:text-[#141416] dark:hover:text-[#F5F3EE]'
            }`}
          >
            Elder &amp; Finance Board Brief
          </button>
        </div>
      </div>

      {/* Tab 1: Anonymized Sample 1-Page Soundcheck Plan */}
      {activeTab === 'soundcheck' && (
        <article className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl overflow-hidden">
          <div className="p-6 sm:p-8 border-b border-[#E2DFD7] dark:border-[#2B2B33] flex flex-col md:flex-row md:items-center justify-between gap-4 bg-[#F6F5F1]/65 dark:bg-[#131317]">
            <div className="space-y-1">
              <p className="text-xs font-medium text-stone-500 dark:text-[#A6A29A]">
                Anonymized Sample Deliverable · Middle TN Church (320 Weekly) · 14-Day Tech Soundcheck
              </p>
              <h3 className="font-display text-xl font-bold text-[#141416] dark:text-[#F5F3EE]">
                1-Page Sunday Reliability &amp; Stewardship Priority Plan
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-stone-600 dark:text-[#A6A29A]">
              <span>
                Hardware Markup: <strong className="font-mono-tabular text-[#141416] dark:text-[#F5F3EE]">$0</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Est. Annual Savings: <strong className="font-mono-tabular text-[#93560D] dark:text-[#E5AE52]">$2,460/yr</strong>
              </span>
            </div>
          </div>

          <div className="divide-y divide-[#E2DFD7] dark:divide-[#2B2B33]">
            {SAMPLE_FINDINGS.map((row) => (
              <div
                key={row.id}
                className="p-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start"
              >
                <div className="lg:col-span-3 space-y-1">
                  <p
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                      row.severityTone === 'critical'
                        ? 'text-red-700 dark:text-red-400'
                        : row.severityTone === 'warning'
                          ? 'text-[#93560D] dark:text-[#E5AE52]'
                          : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {row.severityTone === 'critical' && (
                      <AlertOctagon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    )}
                    {row.severityTone === 'warning' && (
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    )}
                    {row.severityTone === 'healthy' && (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>{row.severity}</span>
                  </p>
                  <p className="text-sm font-semibold text-[#141416] dark:text-[#F5F3EE]">
                    {row.system}
                  </p>
                </div>

                <div className="lg:col-span-6 space-y-1">
                  <p className="text-sm text-stone-700 dark:text-[#D4D0C8] leading-relaxed">
                    {row.finding}
                  </p>
                  <p className="text-xs text-stone-600 dark:text-[#A6A29A]">
                    <strong className="font-semibold text-[#141416] dark:text-[#F5F3EE]">
                      Plain-English Next Step:
                    </strong>{' '}
                    {row.action}
                  </p>
                </div>

                <div className="lg:col-span-3 lg:text-right">
                  <p className="font-mono-tabular text-xs font-semibold text-[#141416] dark:text-[#F5F3EE]">
                    {row.impact}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {/* 90-Day Volunteer-Friendly Sequence */}
          <div className="p-6 sm:p-8 border-t border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1]/65 dark:bg-[#131317] space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {NINETY_DAY_SEQUENCE.map((phase) => (
                <div key={phase.window} className="space-y-1.5">
                  <p className="text-xs font-semibold text-[#93560D] dark:text-[#E5AE52]">
                    {phase.window}
                  </p>
                  <p className="text-xs sm:text-sm text-stone-600 dark:text-[#D4D0C8] leading-relaxed">
                    {phase.items}
                  </p>
                </div>
              ))}
            </div>

            <div className="pt-4 border-t border-[#E2DFD7] dark:border-[#2B2B33] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                Every 14-Day Tech Soundcheck ends with a board-ready 1-page roadmap tailored to your
                campus and budget.
              </p>
              <a
                href="#triage-intake"
                onClick={() => onSelectTierForCall('14-Day Tech Soundcheck')}
                className="inline-flex items-center gap-2 text-sm font-semibold text-[#93560D] dark:text-[#E5AE52] hover:underline whitespace-nowrap shrink-0"
              >
                Request a Soundcheck for Your Church
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </a>
            </div>
          </div>
        </article>
      )}

      {/* Tab 2: Printable 1-Page Elder & Finance Board Brief */}
      {activeTab === 'brief' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 no-print">
            <p className="text-xs text-stone-600 dark:text-[#A6A29A] inline-flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-[#93560D] dark:text-[#E5AE52]" aria-hidden="true" />
              Formatted to print cleanly on one standard letter page (or Save as PDF).
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handleCopyBrief()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE] hover:bg-[#F6F5F1] dark:hover:bg-[#222228] whitespace-nowrap cursor-pointer"
              >
                {copiedBrief ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    Copied for Board Email
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    Copy Plain-Text Brief
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handlePrintBoardBrief}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#17171B] hover:bg-[#282830] text-[#F5F3EE] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] whitespace-nowrap cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                Print / Save 1-Page PDF
              </button>
            </div>
          </div>

          <article
            id="board-brief-printable"
            className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl p-6 sm:p-10 space-y-6"
          >
            {/* Header */}
            <div className="pb-5 border-b border-[#E2DFD7] dark:border-[#2B2B33] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-[#93560D] dark:text-[#E5AE52]">
                  1-Page Elder &amp; Finance Committee Summary
                </p>
                <h3 className="font-display text-2xl font-bold text-[#141416] dark:text-[#F5F3EE]">
                  LineCheck Tech Advisory, LLC
                </h3>
                <p className="text-xs text-stone-600 dark:text-[#A6A29A]">
                  Led by Josh Felts, B.S. in Computer Science · Dickson &amp; Greater Nashville, TN ·
                  linechecktechnology.com
                </p>
              </div>
              <div className="text-xs text-stone-600 dark:text-[#A6A29A] sm:text-right space-y-0.5">
                <p className="font-semibold text-[#141416] dark:text-[#F5F3EE]">
                  100% Vendor-Neutral Stewardship
                </p>
                <p>W-9 &amp; Itemized Scope Provided Before Kickoff</p>
              </div>
            </div>

            {/* 4 Church Safeguards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-[#141416] dark:text-[#F5F3EE]">
                  Zero Hardware Markups
                </p>
                <p className="text-xs text-stone-600 dark:text-[#A6A29A] leading-relaxed">
                  LineCheck never sells equipment or accepts vendor commissions or referral
                  kickbacks.
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-semibold text-[#141416] dark:text-[#F5F3EE]">
                  Full Church Ownership
                </p>
                <p className="text-xs text-stone-600 dark:text-[#A6A29A] leading-relaxed">
                  Your church owns every domain, cloud tenant, password vault, and contractor
                  invoice directly.
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-semibold text-[#141416] dark:text-[#F5F3EE]">
                  Church-Friendly Terms
                </p>
                <p className="text-xs text-stone-600 dark:text-[#A6A29A] leading-relaxed">
                  Net-15 invoices payable via zero-fee ACH bank transfer or standard church check.
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-semibold text-[#141416] dark:text-[#F5F3EE]">
                  Confidentiality Guarantee
                </p>
                <p className="text-xs text-stone-600 dark:text-[#A6A29A] leading-relaxed">
                  Campus details stay private; names or logos are never shared without a signed
                  release.
                </p>
              </div>
            </div>

            {/* Flat Rate Schedule Table */}
            <div className="pt-2">
              <p className="text-xs font-semibold text-[#141416] dark:text-[#F5F3EE] mb-3">
                Transparent Attendance-Sized Fee Schedule
              </p>
              <div className="overflow-x-auto border border-[#E2DFD7] dark:border-[#2B2B33] rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F6F5F1] dark:bg-[#131317] border-b border-[#E2DFD7] dark:border-[#2B2B33] text-stone-600 dark:text-[#A6A29A]">
                      <th className="py-2.5 px-4 font-semibold">Engagement</th>
                      <th className="py-2.5 px-4 font-semibold">Under 250 Weekly</th>
                      <th className="py-2.5 px-4 font-semibold">250+ Weekly</th>
                      <th className="py-2.5 px-4 font-semibold">Billing Structure</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DFD7] dark:divide-[#2B2B33] text-stone-700 dark:text-[#D4D0C8]">
                    <tr>
                      <td className="py-2.5 px-4 font-semibold text-[#141416] dark:text-[#F5F3EE]">
                        Free 30-Min Discovery Call
                      </td>
                      <td className="py-2.5 px-4 font-mono-tabular font-semibold">$0</td>
                      <td className="py-2.5 px-4 font-mono-tabular font-semibold">$0</td>
                      <td className="py-2.5 px-4">Google Meet, phone, or on-site (no obligation)</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 font-semibold text-[#141416] dark:text-[#F5F3EE]">
                        14-Day Tech Soundcheck
                      </td>
                      <td className="py-2.5 px-4 font-mono-tabular font-semibold">$1,500 Founding</td>
                      <td className="py-2.5 px-4 font-mono-tabular font-semibold">$1,800–$2,500 Std.</td>
                      <td className="py-2.5 px-4">50% at kickoff · 50% on Day 14 plan delivery</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 font-semibold text-[#141416] dark:text-[#F5F3EE]">
                        Cyber Guard / Advisory &amp; Cyber Gov
                      </td>
                      <td className="py-2.5 px-4 font-mono-tabular font-semibold">$595 / mo</td>
                      <td className="py-2.5 px-4 font-mono-tabular font-semibold">$1,050 / mo</td>
                      <td className="py-2.5 px-4">Month-to-month · cancel anytime (30-day notice)</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 font-semibold text-[#141416] dark:text-[#F5F3EE]">
                        Multi-Site / Complex (1,000+ weekly)
                      </td>
                      <td className="py-2.5 px-4 font-mono-tabular font-semibold" colSpan={2}>
                        Starting at $1,650 / mo
                      </td>
                      <td className="py-2.5 px-4">Scoped in writing · Month-to-month</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 font-semibold text-[#141416] dark:text-[#F5F3EE]">
                        Capital &amp; Upgrade Guidance
                      </td>
                      <td className="py-2.5 px-4 font-mono-tabular font-semibold" colSpan={2}>
                        Starting at $1,500 fixed quote
                      </td>
                      <td className="py-2.5 px-4">50% RFP kickoff · 50% after Saturday pre-launch test</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Footer Approval Note */}
            <div className="pt-4 border-t border-[#E2DFD7] dark:border-[#2B2B33] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-stone-600 dark:text-[#A6A29A]">
              <p className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#93560D] dark:text-[#E5AE52] shrink-0" aria-hidden="true" />
                <span>
                  Pastor-to-Pastor Referral Credit: $250 stewardship credit to any referring Middle
                  TN church.
                </span>
              </p>
              <span className="font-mono-tabular text-[#141416] dark:text-[#F5F3EE] whitespace-nowrap">
                linechecktechnology.com
              </span>
            </div>
          </article>
        </div>
      )}
    </section>
  );
}

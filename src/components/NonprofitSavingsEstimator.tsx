import { useMemo, useState } from 'react';
import { ArrowRight, Check, Calculator } from 'lucide-react';

export interface SavingsEstimateSelection {
  attendanceTier: 'under250' | '250plus';
  seatCount: number;
  annualSavings: number;
  selectedLabels: string[];
}

interface NonprofitSavingsEstimatorProps {
  onApplySavingsToCall: (estimate: SavingsEstimateSelection) => void;
}

interface SoftwareItem {
  id: string;
  name: string;
  grantProgram: string;
  currentNote: string;
  estimateAnnualSavings: (seats: number, isLarge: boolean) => number;
}

const SOFTWARE_ITEMS: SoftwareItem[] = [
  {
    id: 'google-workspace',
    name: 'Google Workspace (Email & Drive)',
    grantProgram: 'Google for Nonprofits ($0/mo core tier)',
    currentNote: 'Typical $7.20/user/mo commercial rate',
    estimateAnnualSavings: (seats) => Math.round(seats * 7.2 * 12),
  },
  {
    id: 'microsoft-365',
    name: 'Microsoft 365 (Outlook, Teams & Office)',
    grantProgram: 'Microsoft Nonprofits ($0 Basic / deep discount Standard)',
    currentNote: 'Typical $8.00/user/mo blended savings',
    estimateAnnualSavings: (seats) => Math.round(seats * 8 * 12),
  },
  {
    id: 'canva',
    name: 'Canva Pro / Teams (Graphics & Slides)',
    grantProgram: 'Canva for Nonprofits ($0/mo up to 50 seats)',
    currentNote: 'Typical $120/yr per active design seat',
    estimateAnnualSavings: (seats) => Math.min(6, Math.max(2, Math.round(seats * 0.3))) * 120,
  },
  {
    id: 'zoom',
    name: 'Zoom Workplace (Staff & Small Groups)',
    grantProgram: 'TechSoup Nonprofit (~50% annual discount)',
    currentNote: 'Typical 2–5 paid hosts at ~$160/yr each',
    estimateAnnualSavings: (_seats, isLarge) => (isLarge ? 4 : 2) * 80,
  },
  {
    id: 'adobe',
    name: 'Adobe Creative Cloud (Media & Video)',
    grantProgram: 'TechSoup Nonprofit (~60% off commercial rate)',
    currentNote: 'Typical 1–3 media seats (~$420/yr saved each)',
    estimateAnnualSavings: (_seats, isLarge) => (isLarge ? 2 : 1) * 420,
  },
  {
    id: 'password-vault',
    name: 'Password Manager (1Password / Bitwarden)',
    grantProgram: 'Nonprofit discount + shared church vault',
    currentNote: 'Consolidating duplicate individual plans',
    estimateAnnualSavings: (seats) => Math.max(120, Math.round(seats * 2.5 * 12)),
  },
  {
    id: 'duplicate-saas',
    name: 'Unused Seats & Overlapping Subscriptions',
    grantProgram: 'Annual license & billing cleanup',
    currentNote: 'Extra storage, legacy email tools, former staff seats',
    estimateAnnualSavings: (_seats, isLarge) => (isLarge ? 1080 : 540),
  },
];

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function NonprofitSavingsEstimator({
  onApplySavingsToCall,
}: NonprofitSavingsEstimatorProps) {
  const [attendanceTier, setAttendanceTier] = useState<'under250' | '250plus'>('under250');
  const [seatCount, setSeatCount] = useState(12);
  const [selectedIds, setSelectedIds] = useState<string[]>([
    'google-workspace',
    'canva',
    'duplicate-saas',
  ]);

  const isLarge = attendanceTier === '250plus';
  const soundcheckFee = isLarge ? 1800 : 950;

  const toggleItem = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const breakdown = useMemo(() => {
    return SOFTWARE_ITEMS.map((item) => ({
      ...item,
      selected: selectedIds.includes(item.id),
      annualSavings: item.estimateAnnualSavings(seatCount, isLarge),
    }));
  }, [selectedIds, seatCount, isLarge]);

  const totalAnnualSavings = useMemo(
    () =>
      breakdown
        .filter((item) => item.selected)
        .reduce((sum, item) => sum + item.annualSavings, 0),
    [breakdown]
  );

  const threeYearSavings = totalAnnualSavings * 3;
  const paybackMonths =
    totalAnnualSavings > 0
      ? Math.max(1, Math.round((soundcheckFee / totalAnnualSavings) * 12))
      : null;

  const handleApplyToAgenda = () => {
    const selectedLabels = breakdown
      .filter((item) => item.selected)
      .map((item) => item.name.split(' (')[0]);
    onApplySavingsToCall({
      attendanceTier,
      seatCount,
      annualSavings: totalAnnualSavings,
      selectedLabels,
    });
  };

  return (
    <section
      id="savings-estimator"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 scroll-mt-24"
    >
      <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl overflow-hidden">
        <div className="p-6 sm:p-8 border-b border-[#E2DFD7] dark:border-[#2B2B33] flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-sm font-medium text-[#93560D] dark:text-[#E5AE52] inline-flex items-center gap-2">
              <Calculator className="w-4 h-4" aria-hidden="true" />
              501(c)(3) Nonprofit Software Savings Estimator
            </p>
            <h2
              className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#141416] dark:text-[#F5F3EE]"
              style={{ textWrap: 'balance' }}
            >
              See how much your church may be overpaying on software
            </h2>
            <p className="text-sm text-stone-600 dark:text-[#A6A29A] leading-relaxed">
              Many local churches pay full retail rates for tools that offer free or deeply
              discounted 501(c)(3) tiers. Check what you pay for today to estimate what a Soundcheck
              audit can recover.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EFECE6] dark:bg-[#111114] border border-[#E2DFD7] dark:border-[#2B2B33] self-start lg:self-auto shrink-0">
            <button
              type="button"
              onClick={() => {
                setAttendanceTier('under250');
                if (seatCount > 24) setSeatCount(12);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                !isLarge
                  ? 'bg-white dark:bg-[#222228] text-[#141416] dark:text-[#F5F3EE] shadow-sm'
                  : 'text-stone-600 dark:text-[#A6A29A] hover:text-[#141416] dark:hover:text-[#F5F3EE]'
              }`}
            >
              Under 250 Weekly
            </button>
            <button
              type="button"
              onClick={() => {
                setAttendanceTier('250plus');
                if (seatCount < 15) setSeatCount(22);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                isLarge
                  ? 'bg-white dark:bg-[#222228] text-[#141416] dark:text-[#F5F3EE] shadow-sm'
                  : 'text-stone-600 dark:text-[#A6A29A] hover:text-[#141416] dark:hover:text-[#F5F3EE]'
              }`}
            >
              250+ Weekly
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#E2DFD7] dark:divide-[#2B2B33]">
          {/* Left: Interactive Seat Slider & Software Selector */}
          <div className="lg:col-span-7 p-6 sm:p-8 space-y-6">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-4">
                <label
                  htmlFor="estimator-seats"
                  className="text-xs font-semibold text-[#141416] dark:text-[#F5F3EE]"
                >
                  Staff &amp; Key Volunteer Accounts (email / software seats)
                </label>
                <span className="font-mono-tabular text-sm font-bold text-[#93560D] dark:text-[#E5AE52]">
                  {seatCount} seats
                </span>
              </div>
              <input
                id="estimator-seats"
                type="range"
                min={5}
                max={60}
                step={1}
                value={seatCount}
                onChange={(e) => setSeatCount(Number(e.target.value))}
                className="w-full accent-[#B46E15] dark:accent-[#D99B38] cursor-pointer"
              />
              <div className="flex justify-between text-[11px] font-mono-tabular text-stone-500 dark:text-[#8E8A82]">
                <span>5 seats</span>
                <span>25 seats</span>
                <span>60 seats</span>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-stone-700 dark:text-[#D4D0C8]">
                Check subscriptions your church currently pays commercial rates for:
              </p>
              <div className="divide-y divide-[#E2DFD7] dark:divide-[#2B2B33] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-lg overflow-hidden">
                {breakdown.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={item.selected}
                    onClick={() => toggleItem(item.id)}
                    className={`w-full text-left px-4 py-3 flex items-center justify-between gap-4 cursor-pointer transition-colors ${
                      item.selected
                        ? 'bg-[#D99B38]/10 dark:bg-[#D99B38]/14'
                        : 'bg-white dark:bg-[#17171B] hover:bg-[#F6F5F1] dark:hover:bg-[#1F1F24]'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        aria-hidden="true"
                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 mt-0.5 ${
                          item.selected
                            ? 'bg-[#B46E15] dark:bg-[#D99B38] border-[#B46E15] dark:border-[#D99B38] text-white dark:text-[#111113]'
                            : 'border-[#D1CCC1] dark:border-[#3E3E48]'
                        }`}
                      >
                        {item.selected && <Check className="w-3 h-3 stroke-[3]" />}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-semibold text-[#141416] dark:text-[#F5F3EE]">
                          {item.name}
                        </p>
                        <p className="text-xs text-stone-500 dark:text-[#A6A29A] truncate">
                          {item.grantProgram} · {item.currentNote}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono-tabular text-xs sm:text-sm font-semibold text-[#93560D] dark:text-[#E5AE52] whitespace-nowrap shrink-0">
                      ~{formatCurrency(item.annualSavings)}/yr
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Live ROI & Payback Summary */}
          <div className="lg:col-span-5 p-6 sm:p-8 bg-[#F6F5F1]/75 dark:bg-[#131317] flex flex-col justify-between gap-6">
            <div className="space-y-6">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-stone-500 dark:text-[#A6A29A]">
                  Estimated Annual 501(c)(3) Savings
                </p>
                <p className="font-mono-tabular text-4xl sm:text-5xl font-bold tracking-tight text-[#141416] dark:text-[#F5F3EE]">
                  {formatCurrency(totalAnnualSavings)}
                  <span className="text-base font-normal text-stone-500 dark:text-[#A6A29A]">
                    {' '}
                    / yr
                  </span>
                </p>
              </div>

              <dl className="grid grid-cols-2 gap-4 pt-5 border-t border-[#E2DFD7] dark:border-[#2B2B33]">
                <div>
                  <dt className="text-xs text-stone-500 dark:text-[#A6A29A]">
                    3-Year Ministry Savings
                  </dt>
                  <dd className="font-mono-tabular text-xl font-bold text-[#93560D] dark:text-[#E5AE52] mt-0.5">
                    {formatCurrency(threeYearSavings)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-stone-500 dark:text-[#A6A29A]">
                    14-Day Soundcheck Fee
                  </dt>
                  <dd className="font-mono-tabular text-xl font-bold text-[#141416] dark:text-[#F5F3EE] mt-0.5">
                    {formatCurrency(soundcheckFee)}
                  </dd>
                </div>
              </dl>

              <div className="pt-5 border-t border-[#E2DFD7] dark:border-[#2B2B33] space-y-2">
                <p className="text-xs font-semibold text-[#141416] dark:text-[#F5F3EE]">
                  Soundcheck Payback Window
                </p>
                {paybackMonths !== null ? (
                  <p className="text-sm text-stone-600 dark:text-[#D4D0C8] leading-relaxed">
                    {paybackMonths <= 12 ? (
                      <>
                        Estimated software recovery alone covers your{' '}
                        <strong className="font-mono-tabular text-[#141416] dark:text-[#F5F3EE]">
                          {formatCurrency(soundcheckFee)}
                        </strong>{' '}
                        Soundcheck in roughly{' '}
                        <strong className="font-mono-tabular text-[#93560D] dark:text-[#E5AE52]">
                          {paybackMonths} {paybackMonths === 1 ? 'month' : 'months'}
                        </strong>
                        —before counting hardware savings or Sunday reliability improvements.
                      </>
                    ) : (
                      <>
                        Estimated software recovery offsets roughly{' '}
                        <strong className="font-mono-tabular text-[#93560D] dark:text-[#E5AE52]">
                          {Math.round((totalAnnualSavings / soundcheckFee) * 100)}%
                        </strong>{' '}
                        of your first-year Soundcheck fee while protecting your Sunday systems.
                      </>
                    )}
                  </p>
                ) : (
                  <p className="text-sm text-stone-600 dark:text-[#A6A29A]">
                    Select at least one subscription on the left to preview your estimated annual
                    nonprofit software recovery.
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-3">
              <button
                type="button"
                onClick={handleApplyToAgenda}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#B46E15] dark:focus-visible:ring-offset-[#131317]"
              >
                Add Estimate to 30-Min Call Agenda
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <p className="text-[11px] text-stone-500 dark:text-[#8E8A82] leading-relaxed">
                Estimates reflect typical published 501(c)(3) grant tiers (Google for Nonprofits,
                Microsoft Nonprofits, TechSoup, Canva) and vary by current billing plan and
                eligibility.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

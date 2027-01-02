import { useState, type FormEvent } from 'react';
import { CheckCircle2, Printer, ShieldCheck } from 'lucide-react';
import type { ReleaseAuthorization, ServiceTier } from '../types/linecheck';
import { useAuth } from '../context/AuthContext';

interface ReleaseFormViewProps {
  releases: ReleaseAuthorization[];
  onSubmitRelease: (release: Omit<ReleaseAuthorization, 'id' | 'submittedAt'>) => Promise<void>;
  onApplyReleaseToPortfolio: (release: ReleaseAuthorization) => Promise<void>;
  onRevokeRelease: (id: string) => Promise<void>;
}

export function ReleaseFormView({
  releases,
  onSubmitRelease,
  onApplyReleaseToPortfolio,
  onRevokeRelease,
}: ReleaseFormViewProps) {
  const { isFounder, isSystemAdmin } = useAuth();
  const [churchName, setChurchName] = useState('');
  const [cityCountyState, setCityCountyState] = useState('');
  const [leaderNameTitle, setLeaderNameTitle] = useState('');
  const [engagementType, setEngagementType] = useState<ServiceTier>('14-Day Tech Soundcheck');

  const [optionA, setOptionA] = useState(true);
  const [optionB, setOptionB] = useState(false);
  const [optionC, setOptionC] = useState(false);
  const [optionD, setOptionD] = useState(false);
  const [optionE, setOptionE] = useState(false);

  const [approvedQuoteText, setApprovedQuoteText] = useState('');
  const [approvedAttribution, setApprovedAttribution] = useState('');
  const [signatureName, setSignatureName] = useState('');
  const [authorizationDate, setAuthorizationDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [busyReleaseId, setBusyReleaseId] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!churchName.trim() || !cityCountyState.trim() || !leaderNameTitle.trim() || !signatureName.trim()) {
      setError('Please complete Church Name, City/County, Authorized Leader, and Typed Signature.');
      return;
    }

    if (optionD && !approvedQuoteText.trim()) {
      setError('Option D is checked — please enter the exact approved quote text in Section 3.');
      return;
    }

    setSubmitting(true);
    try {
      const trimmedChurch = churchName.trim();
      await onSubmitRelease({
        churchName: trimmedChurch,
        cityCountyState: cityCountyState.trim(),
        leaderNameTitle: leaderNameTitle.trim(),
        engagementType,
        optionAAnonymized: optionA,
        optionBNamedCity: optionB,
        optionCLogoDisplay: optionC,
        optionDApprovedQuote: optionD,
        optionEPrivateRefCalls: optionE,
        approvedQuoteText: approvedQuoteText.trim(),
        approvedAttribution: approvedAttribution.trim(),
        signatureName: signatureName.trim(),
        authorizationDate,
      });

      setSavedBanner(
        isFounder
          ? `Signed release archived for ${trimmedChurch}. Matching portfolio permissions have been updated automatically.`
          : `Signed release received for ${trimmedChurch}. Josh Felts will verify and apply your privacy preferences before anything is published.`
      );
      setChurchName('');
      setCityCountyState('');
      setLeaderNameTitle('');
      setApprovedQuoteText('');
      setApprovedAttribution('');
      setSignatureName('');
    } catch {
      setError('Could not save your release authorization right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#E2DFD7] dark:border-[#2B2B33]">
        <div className="space-y-2">
          <p className="text-sm font-medium text-[#93560D] dark:text-[#E5AE52]">
            LineCheck Tech Advisory, LLC · Dickson &amp; Greater Nashville, TN
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#141416] dark:text-[#F5F3EE]">
            Client Case Study, Logo &amp; Reference Release Form
          </h1>
          <p className="text-sm text-stone-600 dark:text-[#A6A29A] leading-relaxed max-w-2xl">
            We respect your church&apos;s privacy, security, and stewardship above all else.
            LineCheck never publishes a church&apos;s name, logo, or leadership quote without clear
            written permission.
          </p>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="no-print inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-stone-700 dark:text-[#E7E4DC] bg-white dark:bg-[#17171B] border border-[#D1CCC1] dark:border-[#35353F] hover:bg-[#EFECE6] dark:hover:bg-[#222228] rounded-lg whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
        >
          <Printer className="w-4 h-4" aria-hidden="true" />
          Print / Save PDF
        </button>
      </div>

      {savedBanner && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 flex items-start gap-3 text-sm text-emerald-900 dark:text-emerald-200">
          <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-[#93560D] dark:text-[#E5AE52]" />
          <span>{savedBanner}</span>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl p-6 sm:p-8 space-y-8"
        noValidate
      >
        {error && (
          <div
            role="alert"
            className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-sm text-red-800 dark:text-red-300"
          >
            {error}
          </div>
        )}

        {/* Section 1 */}
        <fieldset className="space-y-4">
          <legend className="font-display text-lg font-bold text-[#141416] dark:text-[#F5F3EE]">
            1. Church &amp; Engagement Information
          </legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="rel-church"
                className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1.5"
              >
                Church / Ministry Name *
              </label>
              <input
                id="rel-church"
                type="text"
                required
                value={churchName}
                onChange={(e) => setChurchName(e.target.value)}
                placeholder="e.g., Dickson County Fellowship"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
              />
            </div>
            <div>
              <label
                htmlFor="rel-city"
                className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1.5"
              >
                City / County, State *
              </label>
              <input
                id="rel-city"
                type="text"
                required
                value={cityCountyState}
                onChange={(e) => setCityCountyState(e.target.value)}
                placeholder="e.g., Dickson County, TN"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
              />
            </div>
            <div>
              <label
                htmlFor="rel-leader"
                className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1.5"
              >
                Authorized Leader Name &amp; Title *
              </label>
              <input
                id="rel-leader"
                type="text"
                required
                value={leaderNameTitle}
                onChange={(e) => setLeaderNameTitle(e.target.value)}
                placeholder="e.g., Mark Henderson, Executive Pastor"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
              />
            </div>
            <div>
              <label
                htmlFor="rel-tier"
                className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1.5"
              >
                Engagement Type
              </label>
              <select
                id="rel-tier"
                value={engagementType}
                onChange={(e) => setEngagementType(e.target.value as ServiceTier)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
              >
                <option value="14-Day Tech Soundcheck">14-Day Tech Soundcheck</option>
                <option value="Advisory & Governance Retainer">
                  Advisory &amp; Governance Retainer
                </option>
                <option value="Capital & Migration TPM">Capital &amp; Migration TPM</option>
              </select>
            </div>
          </div>
        </fieldset>

        {/* Section 2 */}
        <fieldset className="space-y-3 pt-6 border-t border-[#E2DFD7] dark:border-[#2B2B33]">
          <legend className="font-display text-lg font-bold text-[#141416] dark:text-[#F5F3EE]">
            2. Select Your Preferred Sharing Level (Check All That Apply)
          </legend>

          <div className="space-y-3">
            {[
              {
                id: 'opt-a',
                checked: optionA,
                onChange: setOptionA,
                title: 'Option A — Anonymized Case Study Only (Default)',
                desc: 'LineCheck may describe general project outcomes using an anonymized label (for example, "Middle Tennessee Church · ~350 Attendance") without naming our church, staff, or showing our logo.',
              },
              {
                id: 'opt-b',
                checked: optionB,
                onChange: setOptionB,
                title: 'Option B — Named Church & City',
                desc: "LineCheck may list our church's name and city in its online portfolio, printed 1-pagers, and elder board proposals.",
              },
              {
                id: 'opt-c',
                checked: optionC,
                onChange: setOptionC,
                title: 'Option C — Church Logo Display',
                desc: 'LineCheck may display our official church logo alongside our case study or client portfolio listing.',
              },
              {
                id: 'opt-d',
                checked: optionD,
                onChange: setOptionD,
                title: 'Option D — Approved Leadership Quote / Testimonial',
                desc: 'LineCheck may publish the exact approved quote written in Section 3 below, attributed as specified.',
              },
              {
                id: 'opt-e',
                checked: optionE,
                onChange: setOptionE,
                title: 'Option E — Private Pastor-to-Pastor Reference Calls Only (Off-Website)',
                desc: 'Keep our church name off public websites, but Josh may occasionally connect a fellow pastor or executive pastor with me for a brief 10-minute private reference call (with a quick heads-up first).',
              },
            ].map((opt) => (
              <label
                key={opt.id}
                htmlFor={opt.id}
                className="flex items-start gap-3 p-4 rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] hover:bg-[#F6F5F1] dark:hover:bg-[#1C1C21] cursor-pointer"
              >
                <input
                  id={opt.id}
                  type="checkbox"
                  checked={opt.checked}
                  onChange={(e) => opt.onChange(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-[#D1CCC1] accent-[#B46E15] dark:accent-[#D99B38] text-[#B46E15] focus:ring-[#B46E15] shrink-0"
                />
                <span className="space-y-0.5 text-sm">
                  <span className="block font-semibold text-[#141416] dark:text-[#F5F3EE]">
                    {opt.title}
                  </span>
                  <span className="block text-xs text-stone-600 dark:text-[#A6A29A] leading-relaxed">
                    {opt.desc}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {/* Section 3: Quote */}
        {optionD && (
          <fieldset className="space-y-4 pt-6 border-t border-[#E2DFD7] dark:border-[#2B2B33]">
            <legend className="font-display text-lg font-bold text-[#141416] dark:text-[#F5F3EE]">
              3. Approved Quote &amp; Attribution
            </legend>
            <div>
              <label
                htmlFor="rel-quote"
                className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1.5"
              >
                Approved Quote Text *
              </label>
              <textarea
                id="rel-quote"
                rows={3}
                value={approvedQuoteText}
                onChange={(e) => setApprovedQuoteText(e.target.value)}
                placeholder="Paste exact wording approved by church leadership..."
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
              />
            </div>
            <div>
              <label
                htmlFor="rel-attr"
                className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1.5"
              >
                Approved Attribution
              </label>
              <input
                id="rel-attr"
                type="text"
                value={approvedAttribution}
                onChange={(e) => setApprovedAttribution(e.target.value)}
                placeholder='e.g., "Mark Henderson, Executive Pastor" or "Executive Pastor, Dickson County, TN"'
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
              />
            </div>
          </fieldset>
        )}

        {/* Section 4: Security & Revocation Guarantee */}
        <div className="p-5 rounded-lg bg-[#F6F5F1] dark:bg-[#17171B]/60 border border-[#E2DFD7] dark:border-[#2B2B33] space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#141416] dark:text-[#F5F3EE]">
            <ShieldCheck className="w-4 h-4 text-[#93560D] dark:text-[#E5AE52]" />
            4. Security, Confidentiality &amp; Revocation Guarantee
          </div>
          <ol className="list-decimal list-inside space-y-1.5 text-xs text-stone-600 dark:text-[#A6A29A] leading-relaxed">
            <li>
              <strong>Strict Security Hygiene:</strong> LineCheck Tech Advisory will never disclose
              network topology details, IP addresses, Wi-Fi/VLAN configurations, software
              vulnerabilities, credentials, donor/giving totals, or congregation member data in any
              public or private case study.
            </li>
            <li>
              <strong>Right to Review:</strong> Prior to publishing any named case study or quote,
              LineCheck will provide the final text for your review and approval.
            </li>
            <li>
              <strong>Revoke Anytime:</strong> Your church may modify its privacy selection or
              revoke this permission at any time by emailing Josh Felts, and LineCheck will remove
              or anonymize the listing within 5 business days.
            </li>
          </ol>
        </div>

        {/* Section 5: Authorization */}
        <fieldset className="space-y-4 pt-6 border-t border-[#E2DFD7] dark:border-[#2B2B33]">
          <legend className="font-display text-lg font-bold text-[#141416] dark:text-[#F5F3EE]">
            5. Authorization
          </legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="rel-sig"
                className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1.5"
              >
                Authorized Church Representative Signature (Typed Full Name) *
              </label>
              <input
                id="rel-sig"
                type="text"
                required
                value={signatureName}
                onChange={(e) => setSignatureName(e.target.value)}
                placeholder="Type full name to authorize"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
              />
            </div>
            <div>
              <label
                htmlFor="rel-date"
                className="block text-xs font-medium text-stone-700 dark:text-[#D4D0C8] mb-1.5"
              >
                Authorization Date
              </label>
              <input
                id="rel-date"
                type="date"
                value={authorizationDate}
                onChange={(e) => setAuthorizationDate(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono-tabular rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE]"
              />
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
            <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
              LineCheck Representative: Josh Felts, Founder · Archived automatically to Portfolio
              Tracker
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="no-print px-5 py-2.5 text-sm font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {submitting ? 'Archiving Release...' : 'Sign & Archive Release'}
            </button>
          </div>
        </fieldset>
      </form>

      {/* Archived Signed Releases (Founder Only) */}
      {isFounder && releases.length > 0 && (
        <section className="no-print bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-[#141416] dark:text-[#F5F3EE]">
              Archived Signed Releases ({releases.length})
            </h2>
            <span className="text-xs text-stone-500 dark:text-[#A6A29A]">
              Founder archive · Apply permissions to matching portfolio studies or revoke anytime
            </span>
          </div>
          <div className="divide-y divide-[#E2DFD7] dark:divide-[#2B2B33]">
            {releases.map((rel) => {
              const selectedOptions = [
                rel.optionAAnonymized && 'A: Anonymized',
                rel.optionBNamedCity && 'B: Named + City',
                rel.optionCLogoDisplay && 'C: Logo',
                rel.optionDApprovedQuote && 'D: Approved Quote',
                rel.optionEPrivateRefCalls && 'E: Private Ref Calls',
              ]
                .filter(Boolean)
                .join(' · ');

              const isBusy = busyReleaseId === rel.id;

              return (
                <div
                  key={rel.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm"
                >
                  <div className="space-y-0.5">
                    <p className="font-semibold text-[#141416] dark:text-[#F5F3EE]">
                      {rel.churchName} ({rel.cityCountyState})
                    </p>
                    <p className="text-xs text-stone-600 dark:text-[#A6A29A]">
                      Signed by {rel.signatureName} ({rel.leaderNameTitle}) on{' '}
                      <span className="font-mono-tabular">{rel.authorizationDate}</span>
                    </p>
                    <p className="text-xs text-[#93560D] dark:text-[#E5AE52]">
                      Permissions: {selectedOptions}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 self-start sm:self-center">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        setBusyReleaseId(rel.id);
                        try {
                          await onApplyReleaseToPortfolio(rel);
                          setSavedBanner(
                            `Applied release permissions for ${rel.churchName} to matching portfolio records.`
                          );
                        } finally {
                          setBusyReleaseId(null);
                        }
                      }}
                      className="text-xs font-semibold text-[#93560D] dark:text-[#E5AE52] hover:underline disabled:opacity-50 cursor-pointer"
                    >
                      Apply to Portfolio
                    </button>
                    {isSystemAdmin && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setBusyReleaseId(rel.id);
                          try {
                            await onRevokeRelease(rel.id);
                          } finally {
                            setBusyReleaseId(null);
                          }
                        }}
                        className="text-xs font-semibold text-red-700 dark:text-red-400 hover:underline disabled:opacity-50 cursor-pointer"
                      >
                        Revoke &amp; Re-Anonymize
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

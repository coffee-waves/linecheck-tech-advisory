import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  GitBranch,
  Globe,
  RefreshCw,
  Settings2,
  AlertCircle,
} from 'lucide-react';
import {
  clearLocalDeploySyncConfig,
  DEPLOY_CONFIG_EVENT,
  formatRuntimeLabel,
  getBuildDeployMeta,
  getNetlifyBadgeUrl,
  getNetlifyDeploysUrl,
  isValidNetlifySiteId,
  isValidNetlifySiteName,
  probeFunctionsHealth,
  readDeploySyncConfig,
  sanitizeHttpsUrl,
  saveDeploySyncConfig,
  type DeploySyncConfig,
  type FunctionHealthResult,
} from '../lib/deployMeta';
import {
  clearLocalSitePublicSettings,
  saveSitePublicSettings,
  useSitePublicSettings,
} from '../lib/siteSettings';

function useDeploySyncConfig(): DeploySyncConfig {
  const [config, setConfig] = useState<DeploySyncConfig>(() => readDeploySyncConfig());

  useEffect(() => {
    const sync = () => setConfig(readDeploySyncConfig());
    window.addEventListener(DEPLOY_CONFIG_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(DEPLOY_CONFIG_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return config;
}

interface OperationsDeploySyncProps {
  canConfigure: boolean;
}

export function OperationsDeploySync({ canConfigure }: OperationsDeploySyncProps) {
  const meta = getBuildDeployMeta();
  const config = useDeploySyncConfig();
  const publicSettings = useSitePublicSettings();

  const [badgeError, setBadgeError] = useState(false);
  const [health, setHealth] = useState<FunctionHealthResult | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);

  const [showConfig, setShowConfig] = useState(false);
  const [siteIdInput, setSiteIdInput] = useState(config.siteId);
  const [siteNameInput, setSiteNameInput] = useState(config.siteName);
  const [repoUrlInput, setRepoUrlInput] = useState(config.repoUrl);
  const [bookingUrlInput, setBookingUrlInput] = useState(publicSettings.bookingCalendarUrl);
  const [founderPhotoInput, setFounderPhotoInput] = useState(publicSettings.founderPhotoUrl);
  const [formError, setFormError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    setSiteIdInput(config.siteId);
    setSiteNameInput(config.siteName);
    setRepoUrlInput(config.repoUrl);
    setBadgeError(false);
  }, [config.siteId, config.siteName, config.repoUrl]);

  useEffect(() => {
    setBookingUrlInput(publicSettings.bookingCalendarUrl);
    setFounderPhotoInput(publicSettings.founderPhotoUrl);
  }, [publicSettings.bookingCalendarUrl, publicSettings.founderPhotoUrl]);

  const runHealthCheck = useCallback(async () => {
    setCheckingHealth(true);
    const result = await probeFunctionsHealth();
    setHealth(result);
    setCheckingHealth(false);
  }, []);

  useEffect(() => {
    void runHealthCheck();
  }, [runHealthCheck]);

  const badgeUrl = getNetlifyBadgeUrl(config.siteId);
  const deploysUrl = getNetlifyDeploysUrl(config.siteName);
  const runtimeLabel = formatRuntimeLabel(meta);

  const formattedBuiltAt = (() => {
    if (!meta.builtAt) return null;
    const parsed = new Date(meta.builtAt);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  })();

  const handleSaveConfig = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSavedNotice(null);

    const trimmedId = siteIdInput.trim();
    const trimmedName = siteNameInput.trim();
    const trimmedRepo = repoUrlInput.trim();
    const trimmedBooking = bookingUrlInput.trim();
    const trimmedPhoto = founderPhotoInput.trim();

    if (trimmedId && !isValidNetlifySiteId(trimmedId)) {
      setFormError('Netlify Site ID must be 8–64 letters, numbers, or hyphens (UUID format from Site configuration > General).');
      return;
    }

    if (trimmedName && !isValidNetlifySiteName(trimmedName)) {
      setFormError('Netlify Site Name can only include letters, numbers, and hyphens (e.g. linechecktechnology).');
      return;
    }

    if (trimmedRepo && !sanitizeHttpsUrl(trimmedRepo)) {
      setFormError('GitHub repository URL must start with https:// (for example https://github.com/yourname/linecheck).');
      return;
    }

    if (trimmedBooking && !sanitizeHttpsUrl(trimmedBooking)) {
      setFormError('Direct calendar booking link must start with https:// (for example https://calendar.app.google/... or https://cal.com/...).');
      return;
    }

    if (trimmedPhoto && !sanitizeHttpsUrl(trimmedPhoto)) {
      setFormError('Founder headshot URL must start with https://.');
      return;
    }

    saveDeploySyncConfig({
      siteId: trimmedId,
      siteName: trimmedName,
      repoUrl: trimmedRepo,
    });
    saveSitePublicSettings({
      bookingCalendarUrl: trimmedBooking,
      founderPhotoUrl: trimmedPhoto,
    });
    setBadgeError(false);
    setSavedNotice('Deployment badge, booking link, and Founder photo settings updated.');
    setShowConfig(false);
  };

  const handleResetLocal = () => {
    clearLocalDeploySyncConfig();
    clearLocalSitePublicSettings();
    setFormError(null);
    setSavedNotice('Cleared local browser overrides. Using environment defaults if configured.');
    setShowConfig(false);
  };

  return (
    <section
      aria-label="GitHub and Netlify Deployment Sync"
      className="p-5 sm:p-6 rounded-xl bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] space-y-4"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#93560D] dark:text-[#E5AE52]">
            <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
            <span>GitHub → Netlify Hosting Sync</span>
          </div>
          <h2 className="font-display text-lg font-bold text-[#141416] dark:text-[#F5F3EE]">
            Live deployment status &amp; serverless routing
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {badgeUrl && !badgeError ? (
            deploysUrl ? (
              <a
                href={deploysUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="View Netlify deploys"
                className="inline-flex items-center hover:opacity-90 transition-opacity"
              >
                <img
                  src={badgeUrl}
                  alt="Netlify Deploy Status"
                  className="h-6 rounded-sm"
                  onError={() => setBadgeError(true)}
                />
              </a>
            ) : (
              <img
                src={badgeUrl}
                alt="Netlify Deploy Status"
                className="h-6 rounded-sm"
                onError={() => setBadgeError(true)}
              />
            )
          ) : badgeUrl && badgeError ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-amber-500/35 bg-amber-500/10 text-xs font-medium text-amber-800 dark:text-amber-300">
              <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
              Badge could not load — verify Site ID
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#0F0F11] text-xs font-medium text-stone-600 dark:text-[#A6A29A]">
              Netlify Site ID not linked yet
            </span>
          )}

          {canConfigure && (
            <button
              type="button"
              onClick={() => {
                setShowConfig((prev) => !prev);
                setSavedNotice(null);
                setFormError(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D1CCC1] dark:border-[#35353F] text-[#141416] dark:text-[#F5F3EE] hover:bg-[#F6F5F1] dark:hover:bg-[#222228] cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
              {showConfig ? 'Close Setup' : config.siteId ? 'Edit Sync ID' : 'Link Netlify Badge'}
            </button>
          )}
        </div>
      </div>

      {/* Real build & live function health row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-[#E2DFD7] dark:border-[#2B2B33] text-xs">
        <div className="p-3 rounded-lg bg-[#F6F5F1] dark:bg-[#0F0F11] border border-[#E2DFD7]/80 dark:border-[#2B2B33]/80 space-y-1">
          <p className="text-[11px] font-medium text-stone-500 dark:text-[#8E8A82]">
            Active Runtime
          </p>
          <p className="font-semibold text-[#141416] dark:text-[#F5F3EE] flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-[#93560D] dark:text-[#E5AE52] shrink-0" aria-hidden="true" />
            <span>{runtimeLabel}</span>
          </p>
        </div>

        <div className="p-3 rounded-lg bg-[#F6F5F1] dark:bg-[#0F0F11] border border-[#E2DFD7]/80 dark:border-[#2B2B33]/80 space-y-1">
          <p className="text-[11px] font-medium text-stone-500 dark:text-[#8E8A82]">
            GitHub Source &amp; Build
          </p>
          <p className="font-mono-tabular font-semibold text-[#141416] dark:text-[#F5F3EE] truncate">
            {meta.branch || meta.commitRef
              ? `${meta.branch || 'main'}${meta.commitRef ? ` @ ${meta.commitRef}` : ''}`
              : 'Ready for GitHub push'}
          </p>
          {formattedBuiltAt && (
            <p className="text-[11px] text-stone-500 dark:text-[#8E8A82]">
              Built {formattedBuiltAt}
            </p>
          )}
        </div>

        <div className="p-3 rounded-lg bg-[#F6F5F1] dark:bg-[#0F0F11] border border-[#E2DFD7]/80 dark:border-[#2B2B33]/80 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-medium text-stone-500 dark:text-[#8E8A82]">
              Serverless API (/api/*)
            </p>
            <button
              type="button"
              onClick={() => void runHealthCheck()}
              disabled={checkingHealth}
              className="text-[11px] font-semibold text-[#93560D] dark:text-[#E5AE52] hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3 h-3 ${checkingHealth ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Check
            </button>
          </div>
          {health ? (
            <p className="font-semibold text-[#141416] dark:text-[#F5F3EE] flex items-center gap-1.5">
              <CheckCircle2
                className={`w-3.5 h-3.5 shrink-0 ${
                  health.reachable
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
                aria-hidden="true"
              />
              <span className="font-mono-tabular">
                {health.reachable
                  ? `Responding (${health.latencyMs}ms)`
                  : 'Unavailable'}
              </span>
            </p>
          ) : (
            <p className="font-medium text-stone-500 dark:text-[#A6A29A]">Checking endpoint…</p>
          )}
        </div>

        <div className="p-3 rounded-lg bg-[#F6F5F1] dark:bg-[#0F0F11] border border-[#E2DFD7]/80 dark:border-[#2B2B33]/80 space-y-1">
          <p className="text-[11px] font-medium text-stone-500 dark:text-[#8E8A82]">
            Deployment Links
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-0.5">
            {deploysUrl ? (
              <a
                href={deploysUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#93560D] dark:text-[#E5AE52] hover:underline inline-flex items-center gap-1"
              >
                Netlify Deploys
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            ) : (
              <span className="text-stone-500 dark:text-[#8E8A82]">netlify.toml ready</span>
            )}
            {config.repoUrl && (
              <a
                href={config.repoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#141416] dark:text-[#F5F3EE] hover:underline inline-flex items-center gap-1"
              >
                GitHub Repo
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            )}
            {publicSettings.bookingCalendarUrl && (
              <a
                href={publicSettings.bookingCalendarUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
              >
                Calendar Link
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      </div>

      {savedNotice && (
        <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
          {savedNotice}
        </p>
      )}

      {showConfig && canConfigure && (
        <form
          onSubmit={handleSaveConfig}
          className="p-4 rounded-lg bg-[#F6F5F1] dark:bg-[#0F0F11] border border-[#E2DFD7] dark:border-[#2B2B33] space-y-4"
        >
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#141416] dark:text-[#F5F3EE]">
              Connect Netlify badge, direct calendar booking &amp; Founder photo
            </p>
            <p className="text-xs text-stone-600 dark:text-[#A6A29A] leading-relaxed">
              Copy your <strong>Site ID</strong> from Netlify under{' '}
              <span className="font-mono-tabular">Site configuration → General → Site details</span>.
              Saving here updates this browser immediately; to publish these to all visitors, also
              set <span className="font-mono-tabular">VITE_NETLIFY_SITE_ID</span>,{' '}
              <span className="font-mono-tabular">VITE_BOOKING_CALENDAR_URL</span>, or{' '}
              <span className="font-mono-tabular">VITE_FOUNDER_PHOTO_URL</span> in Netlify
              Environment Variables.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-stone-700 dark:text-[#D4D0C8]">
                Netlify Site ID (UUID)
              </span>
              <input
                type="text"
                value={siteIdInput}
                onChange={(e) => setSiteIdInput(e.target.value)}
                placeholder="e.g. 1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d"
                className="w-full px-3 py-2 text-xs font-mono-tabular rounded-lg bg-white dark:bg-[#17171B] border border-[#D1CCC1] dark:border-[#35353F] text-[#141416] dark:text-[#F5F3EE] focus:outline-none focus:ring-2 focus:ring-[#B46E15] dark:focus:ring-[#D99B38]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-stone-700 dark:text-[#D4D0C8]">
                Netlify Site Name (optional)
              </span>
              <input
                type="text"
                value={siteNameInput}
                onChange={(e) => setSiteNameInput(e.target.value)}
                placeholder="e.g. linechecktechnology"
                className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#17171B] border border-[#D1CCC1] dark:border-[#35353F] text-[#141416] dark:text-[#F5F3EE] focus:outline-none focus:ring-2 focus:ring-[#B46E15] dark:focus:ring-[#D99B38]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-stone-700 dark:text-[#D4D0C8]">
                GitHub Repository URL (optional)
              </span>
              <input
                type="url"
                value={repoUrlInput}
                onChange={(e) => setRepoUrlInput(e.target.value)}
                placeholder="https://github.com/username/linecheck"
                className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#17171B] border border-[#D1CCC1] dark:border-[#35353F] text-[#141416] dark:text-[#F5F3EE] focus:outline-none focus:ring-2 focus:ring-[#B46E15] dark:focus:ring-[#D99B38]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[#E2DFD7] dark:border-[#2B2B33]">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-stone-700 dark:text-[#D4D0C8]">
                Direct 30-Min Calendar Booking URL (Google Calendar / Cal.com)
              </span>
              <input
                type="url"
                value={bookingUrlInput}
                onChange={(e) => setBookingUrlInput(e.target.value)}
                placeholder="https://calendar.app.google/..."
                className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#17171B] border border-[#D1CCC1] dark:border-[#35353F] text-[#141416] dark:text-[#F5F3EE] focus:outline-none focus:ring-2 focus:ring-[#B46E15] dark:focus:ring-[#D99B38]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-stone-700 dark:text-[#D4D0C8]">
                Founder Headshot Photo URL (optional HTTPS image)
              </span>
              <input
                type="url"
                value={founderPhotoInput}
                onChange={(e) => setFounderPhotoInput(e.target.value)}
                placeholder="https://.../josh-felts-headshot.jpg"
                className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#17171B] border border-[#D1CCC1] dark:border-[#35353F] text-[#141416] dark:text-[#F5F3EE] focus:outline-none focus:ring-2 focus:ring-[#B46E15] dark:focus:ring-[#D99B38]"
              />
            </label>
          </div>

          {formError && (
            <p className="text-xs font-medium text-red-700 dark:text-red-400">{formError}</p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#17171B] hover:bg-[#282830] text-[#F5F3EE] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] cursor-pointer"
            >
              Save Site &amp; Sync Settings
            </button>
            {(config.source === 'local' || publicSettings.source === 'local') && (
              <button
                type="button"
                onClick={handleResetLocal}
                className="px-3 py-2 text-xs font-medium rounded-lg border border-[#D1CCC1] dark:border-[#35353F] text-stone-600 dark:text-[#A6A29A] hover:text-[#141416] dark:hover:text-[#F5F3EE] cursor-pointer"
              >
                Clear Local Overrides
              </button>
            )}
          </div>
        </form>
      )}
    </section>
  );
}

interface FooterDeployBadgeProps {
  isFounder: boolean;
  onOpenOperations: () => void;
}

export function FooterDeployBadge({ isFounder, onOpenOperations }: FooterDeployBadgeProps) {
  const meta = getBuildDeployMeta();
  const config = useDeploySyncConfig();
  const [badgeError, setBadgeError] = useState(false);

  useEffect(() => {
    setBadgeError(false);
  }, [config.siteId]);

  const badgeUrl = getNetlifyBadgeUrl(config.siteId);
  const deploysUrl = getNetlifyDeploysUrl(config.siteName);
  const runtimeLabel = formatRuntimeLabel(meta);

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-2 text-[11px] text-stone-500 dark:text-[#8E8A82]">
      {badgeUrl && !badgeError ? (
        deploysUrl ? (
          <a
            href={deploysUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Live Netlify build status"
            className="inline-flex items-center hover:opacity-90 transition-opacity"
          >
            <img
              src={badgeUrl}
              alt="Netlify Status"
              className="h-5 rounded-sm"
              onError={() => setBadgeError(true)}
            />
          </a>
        ) : (
          <img
            src={badgeUrl}
            alt="Netlify Status"
            className="h-5 rounded-sm"
            onError={() => setBadgeError(true)}
          />
        )
      ) : (
        <span className="inline-flex items-center gap-1.5 font-medium text-stone-600 dark:text-[#A6A29A]">
          <GitBranch className="w-3 h-3 text-[#93560D] dark:text-[#E5AE52]" aria-hidden="true" />
          <span>GitHub → Netlify Sync</span>
        </span>
      )}

      <span aria-hidden="true">·</span>
      <span>
        {runtimeLabel}
        {meta.commitRef ? ` (${meta.commitRef})` : ''}
      </span>

      {config.repoUrl && (
        <>
          <span aria-hidden="true">·</span>
          <a
            href={config.repoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-[#141416] dark:hover:text-[#F5F3EE] inline-flex items-center gap-1"
          >
            GitHub
            <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
          </a>
        </>
      )}

      {!badgeUrl && isFounder && (
        <>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={onOpenOperations}
            className="font-semibold text-[#93560D] dark:text-[#E5AE52] hover:underline cursor-pointer"
          >
            Link Netlify Site ID →
          </button>
        </>
      )}
    </div>
  );
}

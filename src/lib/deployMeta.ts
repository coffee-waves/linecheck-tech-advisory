export interface BuildDeployMeta {
  isNetlify: boolean;
  context: string;
  branch: string;
  commitRef: string;
  siteName: string;
  deployUrl: string;
  repoUrl: string;
  envSiteId: string;
  builtAt: string;
}

export interface DeploySyncConfig {
  siteId: string;
  siteName: string;
  repoUrl: string;
  source: 'env' | 'local' | 'unconfigured';
}

export interface FunctionHealthResult {
  reachable: boolean;
  statusCode: number | null;
  latencyMs: number | null;
  checkedAt: string;
}

declare const __LINECHECK_DEPLOY_META__: BuildDeployMeta | undefined;

const STORAGE_SITE_ID = 'linecheck_netlify_site_id';
const STORAGE_SITE_NAME = 'linecheck_netlify_site_name';
const STORAGE_REPO_URL = 'linecheck_github_repo_url';

export const DEPLOY_CONFIG_EVENT = 'linecheck-deploy-config-changed';

export function getBuildDeployMeta(): BuildDeployMeta {
  if (typeof __LINECHECK_DEPLOY_META__ !== 'undefined' && __LINECHECK_DEPLOY_META__) {
    return __LINECHECK_DEPLOY_META__;
  }
  return {
    isNetlify: false,
    context: 'development',
    branch: '',
    commitRef: '',
    siteName: '',
    deployUrl: '',
    repoUrl: '',
    envSiteId: '',
    builtAt: '',
  };
}

export function isValidNetlifySiteId(value: string): boolean {
  return /^[a-zA-Z0-9-]{8,64}$/.test(value.trim());
}

export function isValidNetlifySiteName(value: string): boolean {
  return /^[a-zA-Z0-9-]{2,64}$/.test(value.trim());
}

export function sanitizeHttpsUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

export function getNetlifyBadgeUrl(siteId: string): string | null {
  const cleaned = siteId.trim();
  if (!isValidNetlifySiteId(cleaned)) return null;
  return `https://api.netlify.com/api/v1/badges/${encodeURIComponent(cleaned)}/deploy-status`;
}

export function getNetlifyDeploysUrl(siteName: string): string | null {
  const cleaned = siteName.trim();
  if (!isValidNetlifySiteName(cleaned)) return null;
  return `https://app.netlify.com/sites/${encodeURIComponent(cleaned)}/deploys`;
}

export function readDeploySyncConfig(): DeploySyncConfig {
  const meta = getBuildDeployMeta();

  let localSiteId = '';
  let localSiteName = '';
  let localRepoUrl = '';

  if (typeof window !== 'undefined') {
    try {
      localSiteId = window.localStorage.getItem(STORAGE_SITE_ID)?.trim() ?? '';
      localSiteName = window.localStorage.getItem(STORAGE_SITE_NAME)?.trim() ?? '';
      localRepoUrl = window.localStorage.getItem(STORAGE_REPO_URL)?.trim() ?? '';
    } catch {
      // Ignore storage access errors in private browsing contexts
    }
  }

  const envSiteId = isValidNetlifySiteId(meta.envSiteId) ? meta.envSiteId.trim() : '';
  const validLocalSiteId = isValidNetlifySiteId(localSiteId) ? localSiteId : '';
  const siteId = validLocalSiteId || envSiteId;

  const siteName =
    (isValidNetlifySiteName(localSiteName) ? localSiteName : '') ||
    (isValidNetlifySiteName(meta.siteName) ? meta.siteName.trim() : '');

  const repoUrl = sanitizeHttpsUrl(localRepoUrl) || sanitizeHttpsUrl(meta.repoUrl);

  const source: DeploySyncConfig['source'] = validLocalSiteId
    ? 'local'
    : envSiteId
      ? 'env'
      : 'unconfigured';

  return {
    siteId,
    siteName,
    repoUrl,
    source,
  };
}

export function saveDeploySyncConfig(input: {
  siteId: string;
  siteName: string;
  repoUrl: string;
}): void {
  if (typeof window === 'undefined') return;
  try {
    const cleanId = input.siteId.trim();
    const cleanName = input.siteName.trim();
    const cleanRepo = sanitizeHttpsUrl(input.repoUrl);

    if (cleanId) {
      window.localStorage.setItem(STORAGE_SITE_ID, cleanId);
    } else {
      window.localStorage.removeItem(STORAGE_SITE_ID);
    }

    if (cleanName) {
      window.localStorage.setItem(STORAGE_SITE_NAME, cleanName);
    } else {
      window.localStorage.removeItem(STORAGE_SITE_NAME);
    }

    if (cleanRepo) {
      window.localStorage.setItem(STORAGE_REPO_URL, cleanRepo);
    } else {
      window.localStorage.removeItem(STORAGE_REPO_URL);
    }

    window.dispatchEvent(new Event(DEPLOY_CONFIG_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearLocalDeploySyncConfig(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_SITE_ID);
    window.localStorage.removeItem(STORAGE_SITE_NAME);
    window.localStorage.removeItem(STORAGE_REPO_URL);
    window.dispatchEvent(new Event(DEPLOY_CONFIG_EVENT));
  } catch {
    // Ignore storage errors
  }
}

export function formatRuntimeLabel(meta: BuildDeployMeta): string {
  if (meta.isNetlify) {
    if (meta.context === 'production') return 'Netlify Production';
    if (meta.context === 'deploy-preview') return 'Netlify Deploy Preview';
    if (meta.context === 'branch-deploy') return 'Netlify Branch Deploy';
    return 'Netlify Hosted';
  }
  return meta.context === 'production' ? 'Production Build' : 'AI Studio Dev Workspace';
}

export async function probeFunctionsHealth(): Promise<FunctionHealthResult> {
  const started = performance.now();
  try {
    const res = await fetch('/api/auth/microsoft/status', {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
    const latencyMs = Math.max(1, Math.round(performance.now() - started));
    return {
      reachable: res.ok,
      statusCode: res.status,
      latencyMs,
      checkedAt: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
    };
  } catch {
    return {
      reachable: false,
      statusCode: null,
      latencyMs: null,
      checkedAt: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
    };
  }
}

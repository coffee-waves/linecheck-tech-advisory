import crypto from 'node:crypto';
import zlib from 'node:zlib';
import type { CookieOptions } from 'express';

export const M365_STATE_NONCE_COOKIE = 'oauth_state_nonce';
export const M365_STATE_CTX_COOKIE = 'm365_oauth_ctx';
export const M365_SESSION_COOKIE = 'm365_oauth_session';
export const M365_CALLBACK_PATH = '/auth/callback';

export const M365_STATE_MAX_AGE_SEC = 10 * 60;
export const M365_SESSION_MAX_AGE_SEC = 7 * 24 * 60 * 60;

const STATE_TTL_MS = M365_STATE_MAX_AGE_SEC * 1000;
const SESSION_TTL_MS = M365_SESSION_MAX_AGE_SEC * 1000;
const MAX_PENDING_STATES = 1000;

export const M365_SCOPES = [
  'openid',
  'profile',
  'email',
  'offline_access',
  'User.Read',
  'Files.ReadWrite',
  'Mail.Read',
  'Mail.Send',
  'Chat.Read',
  'ChatMessage.Send',
].join(' ');

export interface MicrosoftAccountProfile {
  id: string;
  displayName: string;
  email: string;
  jobTitle?: string;
}

interface PendingOAuthState {
  nonceHash: string;
  codeVerifier: string;
  expiresAt: number;
}

export interface MicrosoftSessionRecord {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  user: MicrosoftAccountProfile;
  sessionExpiresAt: number;
}

const globalOAuthStore = globalThis as typeof globalThis & {
  __m365PendingStates?: Map<string, PendingOAuthState>;
  __m365EphemeralKey?: Buffer;
};

const pendingStates =
  globalOAuthStore.__m365PendingStates ??
  (globalOAuthStore.__m365PendingStates = new Map<string, PendingOAuthState>());

function readEnv(key: string): string | undefined {
  const netlifyGet = (
    globalThis as { Netlify?: { env?: { get?: (k: string) => string | undefined } } }
  ).Netlify?.env?.get;
  return netlifyGet?.(key) ?? process.env[key];
}

function getCookieSameSite(): 'none' | 'lax' {
  return readEnv('M365_COOKIE_SAMESITE')?.trim().toLowerCase() === 'none'
    ? 'none'
    : 'lax';
}

function shouldUseSecureCookie(): boolean {
  if (getCookieSameSite() === 'none') return true;
  if (readEnv('NETLIFY') === 'true' || readEnv('NODE_ENV') === 'production') {
    return true;
  }
  const appUrl = readEnv('APP_URL')?.trim() || readEnv('URL')?.trim() || '';
  return appUrl.startsWith('https://');
}

function getSealingKey(): Buffer {
  const configured =
    readEnv('M365_SESSION_SECRET')?.trim() ||
    readEnv('MICROSOFT_CLIENT_SECRET')?.trim();
  if (configured) {
    return crypto.createHash('sha256').update(`linecheck-m365-v1:${configured}`).digest();
  }
  if (!globalOAuthStore.__m365EphemeralKey) {
    globalOAuthStore.__m365EphemeralKey = crypto.randomBytes(32);
  }
  return globalOAuthStore.__m365EphemeralKey;
}

function sealPayload(data: unknown): string {
  const key = getSealingKey();
  const iv = crypto.randomBytes(12);
  const compressed = zlib.deflateRawSync(Buffer.from(JSON.stringify(data), 'utf8'));
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

function unsealPayload<T>(token: string | undefined): T | null {
  if (!token || typeof token !== 'string' || token.length > 8192) return null;
  try {
    const raw = Buffer.from(token, 'base64url');
    if (raw.length <= 28) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const encrypted = raw.subarray(28);
    const key = getSealingKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const compressed = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    const json = zlib.inflateRawSync(compressed).toString('utf8');
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function pruneExpiredStates(): void {
  const now = Date.now();
  for (const [key, entry] of pendingStates) {
    if (entry.expiresAt <= now) {
      pendingStates.delete(key);
    }
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldest = pendingStates.keys().next().value;
    if (!oldest) break;
    pendingStates.delete(oldest);
  }
}

export function getAppUrl(fallbackOrigin?: string): string {
  const raw =
    readEnv('APP_URL')?.trim() ||
    readEnv('URL')?.trim() ||
    readEnv('DEPLOY_PRIME_URL')?.trim() ||
    fallbackOrigin?.trim();
  if (!raw) {
    throw new Error('APP_URL environment variable is not configured.');
  }
  return raw.replace(/\/+$/, '');
}

export function getAllowedOrigins(fallbackOrigin?: string): Set<string> {
  const allowed = new Set<string>();
  const candidates = [
    readEnv('APP_URL'),
    readEnv('URL'),
    readEnv('DEPLOY_PRIME_URL'),
    fallbackOrigin,
  ];
  for (const candidate of candidates) {
    const trimmed = candidate?.trim();
    if (!trimmed) continue;
    try {
      allowed.add(new URL(trimmed).origin);
    } catch {
      // Ignore malformed env value
    }
  }
  return allowed;
}

export function isAllowedRequestOrigin(
  originHeader: string | undefined | null,
  fallbackOrigin?: string
): boolean {
  if (!originHeader || typeof originHeader !== 'string') return false;
  const allowed = getAllowedOrigins(fallbackOrigin);
  return allowed.has(originHeader);
}

export function getRedirectUri(
  callbackPath = M365_CALLBACK_PATH,
  fallbackOrigin?: string
): string {
  return `${getAppUrl(fallbackOrigin)}${callbackPath}`;
}

export function getMicrosoftTenant(): string {
  const tenant = readEnv('MICROSOFT_TENANT_ID')?.trim();
  return tenant || 'common';
}

export function isMicrosoftOAuthConfigured(): boolean {
  const clientId = readEnv('MICROSOFT_CLIENT_ID')?.trim() ?? '';
  const clientSecret = readEnv('MICROSOFT_CLIENT_SECRET')?.trim() ?? '';
  return Boolean(clientId && clientSecret);
}

export function getOAuthCookieOptions(overrides: Partial<CookieOptions> = {}): CookieOptions {
  return {
    httpOnly: true,
    secure: shouldUseSecureCookie(),
    sameSite: getCookieSameSite(),
    path: '/',
    ...overrides,
  };
}

export function parseCookieHeader(cookieHeader: string | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const segment of cookieHeader.split(';')) {
    const idx = segment.indexOf('=');
    if (idx <= 0) continue;
    const key = segment.slice(0, idx).trim();
    const rawVal = segment.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

export function serializeOAuthCookie(
  name: string,
  value: string,
  options: { path?: string; maxAgeSec?: number } = {}
): string {
  const path = options.path ?? '/';
  const sameSite = getCookieSameSite() === 'none' ? 'None' : 'Lax';
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${path}`,
    'HttpOnly',
    ...(shouldUseSecureCookie() ? ['Secure'] : []),
    `SameSite=${sameSite}`,
  ];
  if (typeof options.maxAgeSec === 'number') {
    parts.push(`Max-Age=${Math.max(0, Math.floor(options.maxAgeSec))}`);
  }
  return parts.join('; ');
}

export function serializeClearOAuthCookie(name: string, path = '/'): string {
  const sameSite = getCookieSameSite() === 'none' ? 'None' : 'Lax';
  const parts = [
    `${name}=`,
    `Path=${path}`,
    'HttpOnly',
    ...(shouldUseSecureCookie() ? ['Secure'] : []),
    `SameSite=${sameSite}`,
    'Max-Age=0',
  ];
  return parts.join('; ');
}

interface SealedStateCtx {
  s: string;
  nh: string;
  cv: string;
  exp: number;
}

export function createOAuthState(): {
  state: string;
  nonce: string;
  sealedCtx: string;
  codeChallenge: string;
} {
  pruneExpiredStates();
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  const nonceHash = sha256Hex(nonce);
  const expiresAt = Date.now() + STATE_TTL_MS;

  pendingStates.set(state, {
    nonceHash,
    codeVerifier,
    expiresAt,
  });

  const sealedCtx = sealPayload({
    s: state,
    nh: nonceHash,
    cv: codeVerifier,
    exp: expiresAt,
  } satisfies SealedStateCtx);

  return { state, nonce, sealedCtx, codeChallenge };
}

export function consumeOAuthState(
  state: string | undefined,
  nonceCookie: string | undefined,
  sealedCtxCookie?: string | undefined
): { ok: true; codeVerifier: string } | { ok: false } {
  if (!state || !nonceCookie) return { ok: false };
  const providedNonceHash = sha256Hex(nonceCookie);

  // 1. Check in-memory single-use store (long-lived Express server)
  const memEntry = pendingStates.get(state);
  if (memEntry) {
    pendingStates.delete(state);
    if (memEntry.expiresAt <= Date.now()) return { ok: false };
    if (!safeEqualStrings(providedNonceHash, memEntry.nonceHash)) return { ok: false };
    return { ok: true, codeVerifier: memEntry.codeVerifier };
  }

  // 2. Fallback to AES-256-GCM sealed browser-bound state context (stateless Netlify Functions)
  const ctx = unsealPayload<SealedStateCtx>(sealedCtxCookie);
  if (!ctx || typeof ctx.s !== 'string' || typeof ctx.nh !== 'string' || typeof ctx.cv !== 'string') {
    return { ok: false };
  }
  if (typeof ctx.exp !== 'number' || ctx.exp <= Date.now()) {
    return { ok: false };
  }
  if (!safeEqualStrings(ctx.s, state) || !safeEqualStrings(providedNonceHash, ctx.nh)) {
    return { ok: false };
  }

  return { ok: true, codeVerifier: ctx.cv };
}

export function buildMicrosoftAuthorizeUrl(
  state: string,
  codeChallenge: string,
  fallbackOrigin?: string
): string {
  const clientId = readEnv('MICROSOFT_CLIENT_ID')?.trim();
  if (!clientId) {
    throw new Error('MICROSOFT_CLIENT_ID is not configured.');
  }

  const tenant = encodeURIComponent(getMicrosoftTenant());
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: getRedirectUri(M365_CALLBACK_PATH, fallbackOrigin),
    response_mode: 'query',
    scope: M365_SCOPES,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });

  return `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize?${params.toString()}`;
}

interface MicrosoftTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

export async function exchangeMicrosoftCode(
  code: string,
  codeVerifier: string,
  fallbackOrigin?: string
): Promise<{ accessToken: string; refreshToken?: string; expiresAt: number }> {
  const clientId = readEnv('MICROSOFT_CLIENT_ID')?.trim();
  const clientSecret = readEnv('MICROSOFT_CLIENT_SECRET')?.trim();
  if (!clientId || !clientSecret) {
    throw new Error('Microsoft 365 OAuth credentials are not configured on the server.');
  }

  const tenant = encodeURIComponent(getMicrosoftTenant());
  const tokenUrl = `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`;

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    code,
    redirect_uri: getRedirectUri(M365_CALLBACK_PATH, fallbackOrigin),
    grant_type: 'authorization_code',
    code_verifier: codeVerifier,
    scope: M365_SCOPES,
  });

  const response = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const data = (await response.json().catch(() => ({}))) as MicrosoftTokenResponse;
  if (!response.ok || !data.access_token) {
    const detail =
      data.error_description?.split('\r\n')[0] ||
      data.error ||
      'Microsoft token exchange failed.';
    throw new Error(detail);
  }

  const expiresInSec = typeof data.expires_in === 'number' ? data.expires_in : 3600;
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + expiresInSec * 1000,
  };
}

export async function fetchMicrosoftProfile(
  accessToken: string
): Promise<MicrosoftAccountProfile> {
  const response = await fetch(
    'https://graph.microsoft.com/v1.0/me?$select=id,displayName,mail,userPrincipalName,jobTitle',
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (!response.ok) {
    throw new Error('Unable to read Microsoft 365 profile from Microsoft Graph.');
  }

  const payload = (await response.json()) as {
    id?: string;
    displayName?: string;
    mail?: string | null;
    userPrincipalName?: string | null;
    jobTitle?: string | null;
  };

  return {
    id: payload.id ?? 'me',
    displayName: payload.displayName?.trim() || 'Microsoft 365 User',
    email: (payload.mail || payload.userPrincipalName || '').trim(),
    jobTitle: payload.jobTitle?.trim() || undefined,
  };
}

interface CompactSessionPayload {
  at: string;
  rt?: string;
  exp: number;
  sexp: number;
  u: {
    id: string;
    dn: string;
    em: string;
    jt?: string;
  };
}

export function sealMicrosoftSession(record: {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  user: MicrosoftAccountProfile;
  sessionExpiresAt?: number;
}): string {
  const compact: CompactSessionPayload = {
    at: record.accessToken,
    rt: record.refreshToken,
    exp: record.expiresAt,
    sexp: record.sessionExpiresAt ?? Date.now() + SESSION_TTL_MS,
    u: {
      id: record.user.id,
      dn: record.user.displayName,
      em: record.user.email,
      jt: record.user.jobTitle,
    },
  };
  return sealPayload(compact);
}

export function getMicrosoftSession(
  sealedSessionCookie: string | undefined
): MicrosoftSessionRecord | null {
  const compact = unsealPayload<CompactSessionPayload>(sealedSessionCookie);
  if (!compact || !compact.at || typeof compact.sexp !== 'number') return null;
  if (compact.sexp <= Date.now()) return null;
  return {
    accessToken: compact.at,
    refreshToken: compact.rt,
    expiresAt: compact.exp,
    sessionExpiresAt: compact.sexp,
    user: {
      id: compact.u?.id ?? 'me',
      displayName: compact.u?.dn ?? 'Microsoft 365 User',
      email: compact.u?.em ?? '',
      jobTitle: compact.u?.jt,
    },
  };
}

async function resolveFreshSession(
  sealedSessionCookie: string | undefined
): Promise<{ session: MicrosoftSessionRecord; refreshedCookie?: string } | null> {
  const session = getMicrosoftSession(sealedSessionCookie);
  if (!session) return null;

  if (session.expiresAt > Date.now() + 60_000) {
    return { session };
  }

  if (!session.refreshToken) {
    return null;
  }

  const clientId = readEnv('MICROSOFT_CLIENT_ID')?.trim();
  const clientSecret = readEnv('MICROSOFT_CLIENT_SECRET')?.trim();
  if (!clientId || !clientSecret) return null;

  const tenant = encodeURIComponent(getMicrosoftTenant());
  const tokenUrl = `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`;

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: 'refresh_token',
    refresh_token: session.refreshToken,
    scope: M365_SCOPES,
  });

  const response = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const data = (await response.json().catch(() => ({}))) as MicrosoftTokenResponse;
  if (!response.ok || !data.access_token) {
    return null;
  }

  const expiresInSec = typeof data.expires_in === 'number' ? data.expires_in : 3600;
  const updated: MicrosoftSessionRecord = {
    ...session,
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? session.refreshToken,
    expiresAt: Date.now() + expiresInSec * 1000,
  };

  return {
    session: updated,
    refreshedCookie: sealMicrosoftSession(updated),
  };
}

export async function callMicrosoftGraph<T = unknown>(
  sealedSessionCookie: string | undefined,
  graphPath: string,
  init: RequestInit = {}
): Promise<
  | { ok: true; status: number; data: T; refreshedCookie?: string }
  | { ok: false; status: number; error: string; code?: string }
> {
  if (!sealedSessionCookie) {
    return {
      ok: false,
      status: 401,
      error: 'Microsoft 365 session not found. Please connect your Microsoft 365 account.',
    };
  }

  const resolved = await resolveFreshSession(sealedSessionCookie);
  if (!resolved) {
    return {
      ok: false,
      status: 401,
      error: 'Your Microsoft 365 session expired. Please reconnect Microsoft 365.',
    };
  }

  const url = graphPath.startsWith('https://')
    ? graphPath
    : `https://graph.microsoft.com/v1.0${graphPath}`;

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${resolved.session.accessToken}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, {
    ...init,
    headers,
  });

  if (response.status === 204 || response.status === 202) {
    return {
      ok: true,
      status: response.status,
      data: undefined as T,
      refreshedCookie: resolved.refreshedCookie,
    };
  }

  const rawText = await response.text();
  let parsed: unknown = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = rawText;
    }
  }

  if (!response.ok) {
    const graphError =
      parsed && typeof parsed === 'object' && 'error' in parsed
        ? (parsed as { error?: { code?: string; message?: string } }).error
        : undefined;
    const message =
      graphError?.message || `Microsoft Graph request failed (${response.status}).`;
    return {
      ok: false,
      status: response.status,
      error: message,
      code: graphError?.code,
    };
  }

  return {
    ok: true,
    status: response.status,
    data: parsed as T,
    refreshedCookie: resolved.refreshedCookie,
  };
}

export function renderOAuthCallbackHtml(success: boolean, message?: string): string {
  const payload = JSON.stringify({
    type: 'M365_OAUTH_RESULT',
    success,
    message: message ?? (success ? 'Connected to Microsoft 365.' : 'Microsoft 365 sign-in failed.'),
  }).replace(/</g, '\\u003c');

  const safeHeading = success ? 'Microsoft 365 Connected' : 'Microsoft 365 Sign-In Issue';
  const safeBody = (
    message ??
    (success
      ? 'Authentication succeeded. You can close this window and return to LineCheck.'
      : 'Authentication could not be completed. Close this window and try again.')
  )
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${safeHeading} — LineCheck</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        background: #0F0F11;
        color: #F5F3EE;
        padding: 24px;
      }
      .card {
        max-width: 420px;
        width: 100%;
        background: #17171B;
        border: 1px solid #2B2B33;
        border-radius: 16px;
        padding: 24px;
        text-align: center;
      }
      h1 {
        margin: 0 0 8px;
        font-size: 18px;
        color: ${success ? '#E5AE52' : '#FCA5A5'};
      }
      p {
        margin: 0;
        font-size: 14px;
        line-height: 1.5;
        color: #A6A29A;
      }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>${safeHeading}</h1>
      <p>${safeBody}</p>
    </div>
    <script>
      (function () {
        var result = ${payload};
        if (window.opener && !window.opener.closed) {
          try {
            window.opener.postMessage(result, window.location.origin);
          } catch (e) {}
          window.close();
        }
      })();
    </script>
  </body>
</html>`;
}

import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import { createServer as createHttpServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import {
  createUserEmailFollowUp,
  deleteUserWorkspaceFile,
  getOrCreateSqlUser,
  listUserEmailFollowUps,
  listUserWorkspaceFiles,
  upsertUserWorkspaceFile,
} from './src/db/workspaceLinks.ts';
import { requireAuth, type AuthenticatedRequest } from './src/middleware/auth.ts';
import {
  ChatServiceError,
  streamLineCheckReply,
} from './src/lib/linecheckAssistant.ts';
import {
  buildMicrosoftAuthorizeUrl,
  callMicrosoftGraph,
  consumeOAuthState,
  createOAuthState,
  exchangeMicrosoftCode,
  fetchMicrosoftProfile,
  getMicrosoftSession,
  getOAuthCookieOptions,
  getRedirectUri,
  isAllowedRequestOrigin,
  isMicrosoftOAuthConfigured,
  M365_CALLBACK_PATH,
  M365_SESSION_COOKIE,
  M365_SESSION_MAX_AGE_SEC,
  M365_STATE_CTX_COOKIE,
  M365_STATE_MAX_AGE_SEC,
  M365_STATE_NONCE_COOKIE,
  renderOAuthCallbackHtml,
  sealMicrosoftSession,
} from './src/lib/microsoftOAuth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_SOURCES = new Set(['picker', 'drive', 'sheets', 'docs']);
const CHAT_RATE_WINDOW_MS = 5 * 60 * 1000;
const CHAT_RATE_MAX_REQUESTS = 20;
const chatRateBuckets = new Map<string, number[]>();

function isChatRateLimited(ipKey: string): boolean {
  const now = Date.now();
  const existing = (chatRateBuckets.get(ipKey) ?? []).filter(
    (ts) => now - ts < CHAT_RATE_WINDOW_MS
  );
  if (existing.length >= CHAT_RATE_MAX_REQUESTS) {
    chatRateBuckets.set(ipKey, existing);
    return true;
  }
  existing.push(now);
  chatRateBuckets.set(ipKey, existing);
  if (chatRateBuckets.size > 500) {
    const oldest = chatRateBuckets.keys().next().value;
    if (oldest) chatRateBuckets.delete(oldest);
  }
  return false;
}

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isSafeHttpUrl(url: string): boolean {
  if (!url) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

async function resolveSqlUser(req: AuthenticatedRequest) {
  const authUser = req.user!;
  return getOrCreateSqlUser({
    uid: authUser.uid,
    email: authUser.email ?? `${authUser.uid}@unknown.local`,
    displayName: typeof authUser.name === 'string' ? authUser.name : null,
  });
}

function getRequestOrigin(req: express.Request): string {
  const host = req.get('host');
  return host ? `${req.protocol}://${host}` : '';
}

async function startServer() {
  const app = express();
  const httpServer = createHttpServer(app);
  const port = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    next();
  });
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/workspace/files', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const sqlUser = await resolveSqlUser(req);
      const files = await listUserWorkspaceFiles(sqlUser.id);
      res.json({ files });
    } catch {
      res.status(500).json({ error: 'Unable to load pinned Workspace files right now.' });
    }
  });

  app.post('/api/workspace/files', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const driveFileId = sanitizeString(req.body?.driveFileId, 200);
      const name = sanitizeString(req.body?.name, 260);
      const mimeType = sanitizeString(req.body?.mimeType, 180);
      const clientTag = sanitizeString(req.body?.clientTag, 120) || 'General';
      const rawSource = sanitizeString(req.body?.source, 32).toLowerCase();
      const source = ALLOWED_SOURCES.has(rawSource) ? rawSource : 'picker';
      const webViewLink = sanitizeString(req.body?.webViewLink, 1000);
      const notes = sanitizeString(req.body?.notes, 600);

      if (!driveFileId || !name || !mimeType) {
        res.status(400).json({ error: 'File ID, name, and MIME type are required.' });
        return;
      }

      if (!isSafeHttpUrl(webViewLink)) {
        res.status(400).json({ error: 'Invalid file link URL.' });
        return;
      }

      const sqlUser = await resolveSqlUser(req);
      const file = await upsertUserWorkspaceFile(sqlUser.id, {
        clientTag,
        driveFileId,
        name,
        mimeType,
        webViewLink: webViewLink || null,
        source,
        notes: notes || null,
      });

      res.status(201).json({ file });
    } catch {
      res.status(500).json({ error: 'Unable to save Workspace file link right now.' });
    }
  });

  app.delete('/api/workspace/files/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const recordId = Number(req.params.id);
      if (!Number.isInteger(recordId) || recordId <= 0) {
        res.status(400).json({ error: 'Invalid file record ID.' });
        return;
      }

      const sqlUser = await resolveSqlUser(req);
      const removed = await deleteUserWorkspaceFile(sqlUser.id, recordId);
      if (!removed) {
        res.status(404).json({ error: 'Pinned file record not found.' });
        return;
      }

      res.json({ deletedId: recordId });
    } catch {
      res.status(500).json({ error: 'Unable to remove pinned Workspace file right now.' });
    }
  });

  app.get('/api/workspace/emails', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const sqlUser = await resolveSqlUser(req);
      const emails = await listUserEmailFollowUps(sqlUser.id);
      res.json({ emails });
    } catch {
      res.status(500).json({ error: 'Unable to load sent email log right now.' });
    }
  });

  app.post('/api/workspace/emails', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const recipientEmail = sanitizeString(req.body?.recipientEmail, 254);
      const subject = sanitizeString(req.body?.subject, 300);
      const clientTag = sanitizeString(req.body?.clientTag, 120) || 'General';
      const gmailMessageId = sanitizeString(req.body?.gmailMessageId, 160);
      const gmailThreadId = sanitizeString(req.body?.gmailThreadId, 160);

      if (!recipientEmail || !recipientEmail.includes('@') || !subject) {
        res.status(400).json({ error: 'Valid recipient email and subject are required.' });
        return;
      }

      const sqlUser = await resolveSqlUser(req);
      const email = await createUserEmailFollowUp(sqlUser.id, {
        clientTag,
        recipientEmail,
        subject,
        gmailMessageId: gmailMessageId || null,
        gmailThreadId: gmailThreadId || null,
      });

      res.status(201).json({ email });
    } catch {
      res.status(500).json({ error: 'Unable to log email follow-up right now.' });
    }
  });

  app.post('/api/chat', async (req, res) => {
    if (!isAllowedRequestOrigin(req.headers.origin, getRequestOrigin(req))) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    const clientIp =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : req.socket.remoteAddress) || 'unknown';

    if (isChatRateLimited(clientIp)) {
      res.status(429).json({
        error: 'Too many questions sent in a short time. Please wait a few minutes and try again.',
      });
      return;
    }

    const message = sanitizeString(req.body?.message, 1000);
    const rawSessionId = sanitizeString(req.body?.sessionId, 80).replace(/[^a-zA-Z0-9_-]/g, '');
    const sessionId = rawSessionId || `anon-${Date.now()}`;

    if (!message) {
      res.status(400).json({ error: 'Please enter a question before sending.' });
      return;
    }

    const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
    const fallbackHistory = rawHistory
      .slice(-6)
      .filter(
        (item: unknown): item is { role: 'user' | 'assistant'; text: string } =>
          Boolean(item) &&
          typeof item === 'object' &&
          ((item as { role?: unknown }).role === 'user' ||
            (item as { role?: unknown }).role === 'assistant') &&
          typeof (item as { text?: unknown }).text === 'string'
      )
      .map((item: { role: 'user' | 'assistant'; text: string }) => ({
        role: item.role,
        text: item.text.trim().slice(0, 600),
      }))
      .filter((item: { text: string }) => item.text.length > 0);

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const writeEvent = (payload: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    try {
      await streamLineCheckReply({
        sessionId,
        message,
        fallbackHistory,
        onDelta: (chunk) => {
          writeEvent({ delta: chunk });
        },
      });
      writeEvent({ done: true });
    } catch (err: unknown) {
      const errorMessage =
        err instanceof ChatServiceError
          ? err.message
          : 'Sorry, the website assistant is temporarily unavailable. Please try again.';
      writeEvent({ error: errorMessage });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // ============================================================================
  // Microsoft 365 (Entra ID) OAuth 2.0 + Microsoft Graph API Proxy Routes
  // ============================================================================
  app.get('/api/auth/microsoft/status', (req, res) => {
    const configured = isMicrosoftOAuthConfigured();
    const sessionId =
      typeof req.cookies?.[M365_SESSION_COOKIE] === 'string'
        ? req.cookies[M365_SESSION_COOKIE]
        : undefined;
    const session = getMicrosoftSession(sessionId);

    let callbackUrl = '';
    try {
      callbackUrl = getRedirectUri(M365_CALLBACK_PATH);
    } catch {
      callbackUrl = '';
    }

    res.json({
      configured,
      connected: Boolean(session),
      user: session?.user ?? null,
      callbackUrl,
    });
  });

  app.get('/api/auth/microsoft/url', (_req, res) => {
    if (!isMicrosoftOAuthConfigured()) {
      res.status(500).json({
        error:
          'Microsoft 365 OAuth is not configured yet. Add MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET in Settings > Secrets.',
      });
      return;
    }

    try {
      const { state, nonce, sealedCtx, codeChallenge } = createOAuthState();
      const url = buildMicrosoftAuthorizeUrl(state, codeChallenge);

      res.cookie(
        M365_STATE_NONCE_COOKIE,
        nonce,
        getOAuthCookieOptions({
          path: M365_CALLBACK_PATH,
          maxAge: M365_STATE_MAX_AGE_SEC * 1000,
        })
      );
      res.cookie(
        M365_STATE_CTX_COOKIE,
        sealedCtx,
        getOAuthCookieOptions({
          path: M365_CALLBACK_PATH,
          maxAge: M365_STATE_MAX_AGE_SEC * 1000,
        })
      );

      res.json({ url });
    } catch (err: unknown) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : 'Unable to prepare Microsoft 365 authorization URL.',
      });
    }
  });

  app.get([M365_CALLBACK_PATH, `${M365_CALLBACK_PATH}/`], async (req, res) => {
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    const clearStateCookies = () => {
      res.clearCookie(
        M365_STATE_NONCE_COOKIE,
        getOAuthCookieOptions({ path: M365_CALLBACK_PATH })
      );
      res.clearCookie(
        M365_STATE_CTX_COOKIE,
        getOAuthCookieOptions({ path: M365_CALLBACK_PATH })
      );
    };

    const providerError = typeof req.query.error === 'string' ? req.query.error : '';
    const providerErrorDesc =
      typeof req.query.error_description === 'string' ? req.query.error_description : '';

    if (providerError) {
      clearStateCookies();
      res
        .status(400)
        .type('html')
        .send(
          renderOAuthCallbackHtml(
            false,
            providerErrorDesc || `Microsoft sign-in returned: ${providerError}`
          )
        );
      return;
    }

    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const nonceCookie =
      typeof req.cookies?.[M365_STATE_NONCE_COOKIE] === 'string'
        ? req.cookies[M365_STATE_NONCE_COOKIE]
        : undefined;
    const ctxCookie =
      typeof req.cookies?.[M365_STATE_CTX_COOKIE] === 'string'
        ? req.cookies[M365_STATE_CTX_COOKIE]
        : undefined;

    clearStateCookies();

    if (!code || !state) {
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'Missing authorization code or state parameter.'));
      return;
    }

    const verified = consumeOAuthState(state, nonceCookie, ctxCookie);
    if (!verified.ok) {
      res
        .status(400)
        .type('html')
        .send(
          renderOAuthCallbackHtml(
            false,
            'Sign-in session check failed or expired. Please click Connect Microsoft 365 again.'
          )
        );
      return;
    }

    try {
      const tokens = await exchangeMicrosoftCode(code, verified.codeVerifier);
      const profile = await fetchMicrosoftProfile(tokens.accessToken);
      const sealedSession = sealMicrosoftSession({
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiresAt: tokens.expiresAt,
        user: profile,
      });

      res.cookie(
        M365_SESSION_COOKIE,
        sealedSession,
        getOAuthCookieOptions({
          path: '/',
          maxAge: M365_SESSION_MAX_AGE_SEC * 1000,
        })
      );

      res
        .status(200)
        .type('html')
        .send(
          renderOAuthCallbackHtml(
            true,
            `Connected Microsoft 365 account (${profile.email || profile.displayName}).`
          )
        );
    } catch (err: unknown) {
      const safeMsg =
        err instanceof Error ? err.message : 'Unable to complete Microsoft 365 sign-in.';
      res.status(500).type('html').send(renderOAuthCallbackHtml(false, safeMsg));
    }
  });

  app.post('/api/auth/microsoft/logout', (req, res) => {
    if (!isAllowedRequestOrigin(req.headers.origin, getRequestOrigin(req))) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    res.clearCookie(M365_SESSION_COOKIE, getOAuthCookieOptions({ path: '/' }));
    res.json({ ok: true });
  });

  const applyRefreshedM365Cookie = (
    res: express.Response,
    refreshedCookie?: string
  ) => {
    if (refreshedCookie) {
      res.cookie(
        M365_SESSION_COOKIE,
        refreshedCookie,
        getOAuthCookieOptions({
          path: '/',
          maxAge: M365_SESSION_MAX_AGE_SEC * 1000,
        })
      );
    }
  };

  app.get('/api/microsoft/files', async (req, res) => {
    const sessionId =
      typeof req.cookies?.[M365_SESSION_COOKIE] === 'string'
        ? req.cookies[M365_SESSION_COOKIE]
        : undefined;
    const search = sanitizeString(req.query.search, 120);

    const selectFields =
      '$select=id,name,size,lastModifiedDateTime,webUrl,folder,file,parentReference';
    let graphPath = `/me/drive/root/children?$top=40&${selectFields}&$orderby=lastModifiedDateTime desc`;

    if (search) {
      const escapedSearch = search.replace(/'/g, "''");
      graphPath = `/me/drive/root/search(q='${encodeURIComponent(escapedSearch)}')?$top=30&${selectFields}`;
    }

    const result = await callMicrosoftGraph<{
      value?: Array<{
        id: string;
        name: string;
        size?: number;
        lastModifiedDateTime?: string;
        webUrl?: string;
        folder?: { childCount?: number };
        file?: { mimeType?: string };
      }>;
    }>(sessionId, graphPath);

    if (!result.ok) {
      const status = result.status >= 500 ? 500 : result.status;
      res.status(status).json({ error: result.error, code: result.code });
      return;
    }

    const files = (result.data?.value ?? []).map((item) => ({
      id: item.id,
      name: item.name,
      isFolder: Boolean(item.folder),
      childCount: item.folder?.childCount,
      mimeType: item.folder
        ? 'folder'
        : item.file?.mimeType || 'application/octet-stream',
      size: item.size ?? 0,
      lastModifiedDateTime: item.lastModifiedDateTime ?? null,
      webUrl: item.webUrl ?? null,
    }));

    applyRefreshedM365Cookie(res, result.refreshedCookie);
    res.json({ files });
  });

  app.post('/api/microsoft/folders', async (req, res) => {
    if (!isAllowedRequestOrigin(req.headers.origin, getRequestOrigin(req))) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    const sessionId =
      typeof req.cookies?.[M365_SESSION_COOKIE] === 'string'
        ? req.cookies[M365_SESSION_COOKIE]
        : undefined;
    const name = sanitizeString(req.body?.name, 140);
    if (!name) {
      res.status(400).json({ error: 'Folder name is required.' });
      return;
    }

    const result = await callMicrosoftGraph<{
      id: string;
      name: string;
      webUrl?: string;
      lastModifiedDateTime?: string;
    }>(sessionId, '/me/drive/root/children', {
      method: 'POST',
      body: JSON.stringify({
        name,
        folder: {},
        '@microsoft.graph.conflictBehavior': 'rename',
      }),
    });

    if (!result.ok) {
      const status = result.status >= 500 ? 500 : result.status;
      res.status(status).json({ error: result.error });
      return;
    }

    applyRefreshedM365Cookie(res, result.refreshedCookie);
    res.status(201).json({
      folder: {
        id: result.data.id,
        name: result.data.name,
        isFolder: true,
        mimeType: 'folder',
        size: 0,
        lastModifiedDateTime: result.data.lastModifiedDateTime ?? null,
        webUrl: result.data.webUrl ?? null,
      },
    });
  });

  app.delete('/api/microsoft/files/:itemId', async (req, res) => {
    if (!isAllowedRequestOrigin(req.headers.origin, getRequestOrigin(req))) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    const sessionId =
      typeof req.cookies?.[M365_SESSION_COOKIE] === 'string'
        ? req.cookies[M365_SESSION_COOKIE]
        : undefined;
    const itemId = sanitizeString(req.params.itemId, 200);
    if (!itemId) {
      res.status(400).json({ error: 'File ID is required.' });
      return;
    }

    const result = await callMicrosoftGraph(
      sessionId,
      `/me/drive/items/${encodeURIComponent(itemId)}`,
      { method: 'DELETE' }
    );

    if (!result.ok) {
      const status = result.status >= 500 ? 500 : result.status;
      res.status(status).json({ error: result.error });
      return;
    }

    applyRefreshedM365Cookie(res, result.refreshedCookie);
    res.json({ deletedId: itemId });
  });

  app.get('/api/microsoft/mail', async (req, res) => {
    const sessionId =
      typeof req.cookies?.[M365_SESSION_COOKIE] === 'string'
        ? req.cookies[M365_SESSION_COOKIE]
        : undefined;
    const query = sanitizeString(req.query.q, 140);

    const params = new URLSearchParams({
      $top: '15',
      $select: 'id,subject,from,receivedDateTime,bodyPreview,webLink,isRead',
    });
    const headers: Record<string, string> = {};

    if (query) {
      params.set('$search', `"${query.replace(/"/g, '')}"`);
      headers['ConsistencyLevel'] = 'eventual';
    } else {
      params.set('$orderby', 'receivedDateTime desc');
    }

    const result = await callMicrosoftGraph<{
      value?: Array<{
        id: string;
        subject?: string;
        from?: { emailAddress?: { name?: string; address?: string } };
        receivedDateTime?: string;
        bodyPreview?: string;
        webLink?: string;
        isRead?: boolean;
      }>;
    }>(sessionId, `/me/messages?${params.toString()}`, { headers });

    if (!result.ok) {
      const status = result.status >= 500 ? 500 : result.status;
      res.status(status).json({ error: result.error });
      return;
    }

    const messages = (result.data?.value ?? []).map((msg) => ({
      id: msg.id,
      subject: msg.subject?.trim() || '(No subject)',
      fromName: msg.from?.emailAddress?.name?.trim() || '',
      fromEmail: msg.from?.emailAddress?.address?.trim() || '',
      receivedDateTime: msg.receivedDateTime ?? null,
      bodyPreview: msg.bodyPreview ?? '',
      webLink: msg.webLink ?? null,
      isRead: Boolean(msg.isRead),
    }));

    applyRefreshedM365Cookie(res, result.refreshedCookie);
    res.json({ messages });
  });

  app.post('/api/microsoft/mail/send', async (req, res) => {
    if (!isAllowedRequestOrigin(req.headers.origin, getRequestOrigin(req))) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    const sessionId =
      typeof req.cookies?.[M365_SESSION_COOKIE] === 'string'
        ? req.cookies[M365_SESSION_COOKIE]
        : undefined;
    const to = sanitizeString(req.body?.to, 254);
    const subject = sanitizeString(req.body?.subject, 300);
    const body = sanitizeString(req.body?.body, 8000);

    if (!to || !to.includes('@') || !subject || !body) {
      res.status(400).json({ error: 'Valid recipient email, subject, and body are required.' });
      return;
    }

    const result = await callMicrosoftGraph(sessionId, '/me/sendMail', {
      method: 'POST',
      body: JSON.stringify({
        message: {
          subject,
          body: {
            contentType: 'Text',
            content: body,
          },
          toRecipients: [
            {
              emailAddress: {
                address: to,
              },
            },
          ],
        },
        saveToSentItems: true,
      }),
    });

    if (!result.ok) {
      const status = result.status >= 500 ? 500 : result.status;
      res.status(status).json({ error: result.error });
      return;
    }

    applyRefreshedM365Cookie(res, result.refreshedCookie);
    res.status(201).json({ ok: true });
  });

  app.get('/api/microsoft/chats', async (req, res) => {
    const sessionId =
      typeof req.cookies?.[M365_SESSION_COOKIE] === 'string'
        ? req.cookies[M365_SESSION_COOKIE]
        : undefined;

    const result = await callMicrosoftGraph<{
      value?: Array<{
        id: string;
        topic?: string | null;
        chatType?: string;
        lastUpdatedDateTime?: string;
        webUrl?: string;
        members?: Array<{ displayName?: string; email?: string }>;
      }>;
    }>(sessionId, '/me/chats?$top=25&$expand=members');

    if (!result.ok) {
      const status = result.status >= 500 ? 500 : result.status;
      res.status(status).json({ error: result.error, code: result.code });
      return;
    }

    const chats = (result.data?.value ?? []).map((chat) => {
      const memberNames = (chat.members ?? [])
        .map((m) => m.displayName?.trim())
        .filter((n): n is string => Boolean(n));
      const fallbackTitle =
        memberNames.length > 0 ? memberNames.slice(0, 3).join(', ') : 'Teams Chat';
      return {
        id: chat.id,
        topic: chat.topic?.trim() || fallbackTitle,
        chatType: chat.chatType ?? 'chat',
        lastUpdatedDateTime: chat.lastUpdatedDateTime ?? null,
        webUrl: chat.webUrl ?? null,
      };
    });

    applyRefreshedM365Cookie(res, result.refreshedCookie);
    res.json({ chats });
  });

  app.get('/api/microsoft/chats/:chatId/messages', async (req, res) => {
    const sessionId =
      typeof req.cookies?.[M365_SESSION_COOKIE] === 'string'
        ? req.cookies[M365_SESSION_COOKIE]
        : undefined;
    const chatId = sanitizeString(req.params.chatId, 240);
    if (!chatId) {
      res.status(400).json({ error: 'Chat ID is required.' });
      return;
    }

    const result = await callMicrosoftGraph<{
      value?: Array<{
        id: string;
        createdDateTime?: string;
        messageType?: string;
        from?: { user?: { displayName?: string } } | null;
        body?: { contentType?: string; content?: string };
      }>;
    }>(sessionId, `/me/chats/${encodeURIComponent(chatId)}/messages?$top=30`);

    if (!result.ok) {
      const status = result.status >= 500 ? 500 : result.status;
      res.status(status).json({ error: result.error });
      return;
    }

    const stripHtml = (raw: string) =>
      raw
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/\s+/g, ' ')
        .trim();

    const messages = (result.data?.value ?? [])
      .filter((m) => m.messageType === 'message')
      .map((m) => ({
        id: m.id,
        createdDateTime: m.createdDateTime ?? null,
        senderName: m.from?.user?.displayName?.trim() || 'Teams Member',
        text: stripHtml(m.body?.content ?? ''),
      }))
      .filter((m) => m.text.length > 0)
      .reverse();

    applyRefreshedM365Cookie(res, result.refreshedCookie);
    res.json({ messages });
  });

  app.post('/api/microsoft/chats/:chatId/messages', async (req, res) => {
    if (!isAllowedRequestOrigin(req.headers.origin, getRequestOrigin(req))) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    const sessionId =
      typeof req.cookies?.[M365_SESSION_COOKIE] === 'string'
        ? req.cookies[M365_SESSION_COOKIE]
        : undefined;
    const chatId = sanitizeString(req.params.chatId, 240);
    const text = sanitizeString(req.body?.text, 4000);

    if (!chatId || !text) {
      res.status(400).json({ error: 'Chat ID and message text are required.' });
      return;
    }

    const result = await callMicrosoftGraph(
      sessionId,
      `/me/chats/${encodeURIComponent(chatId)}/messages`,
      {
        method: 'POST',
        body: JSON.stringify({
          body: {
            contentType: 'text',
            content: text,
          },
        }),
      }
    );

    if (!result.ok) {
      const status = result.status >= 500 ? 500 : result.status;
      res.status(status).json({ error: result.error });
      return;
    }

    applyRefreshedM365Cookie(res, result.refreshedCookie);
    res.status(201).json({ ok: true });
  });

  if (process.env.NODE_ENV !== 'production') {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';

    if (hmrDisabled) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').send(
          `export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptDeps() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function updateStyle(id, content) {
  let style = document.querySelector(\`style[data-vite-dev-id="\${id}"]\`);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = document.querySelector(\`style[data-vite-dev-id="\${id}"]\`);
  if (style) style.remove();
}
export function injectQuery(url) { return url; }
`
        );
      });
    }

    const vite = await createViteServer({
      server: hmrDisabled
        ? { middlewareMode: true, hmr: false }
        : { middlewareMode: true, ws: { server: httpServer } },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`LineCheck server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();

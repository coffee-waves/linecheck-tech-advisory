import {
  buildMicrosoftAuthorizeUrl,
  callMicrosoftGraph,
  consumeOAuthState,
  createOAuthState,
  exchangeMicrosoftCode,
  fetchMicrosoftProfile,
  getMicrosoftSession,
  getRedirectUri,
  isAllowedRequestOrigin,
  isMicrosoftOAuthConfigured,
  M365_CALLBACK_PATH,
  M365_SESSION_COOKIE,
  M365_SESSION_MAX_AGE_SEC,
  M365_STATE_CTX_COOKIE,
  M365_STATE_MAX_AGE_SEC,
  M365_STATE_NONCE_COOKIE,
  parseCookieHeader,
  renderOAuthCallbackHtml,
  sealMicrosoftSession,
  serializeClearOAuthCookie,
  serializeOAuthCookie,
} from '../../src/lib/microsoftOAuth.ts';

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function jsonResponse(
  payload: unknown,
  status = 200,
  cookies: string[] = []
): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  for (const cookie of cookies) {
    headers.append('Set-Cookie', cookie);
  }
  return new Response(JSON.stringify(payload), { status, headers });
}

function htmlResponse(
  html: string,
  status = 200,
  cookies: string[] = []
): Response {
  const headers = new Headers({
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
  });
  for (const cookie of cookies) {
    headers.append('Set-Cookie', cookie);
  }
  return new Response(html, { status, headers });
}

async function readJsonBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const parsed = await req.json();
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export default async function handler(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const pathname = url.pathname;
  const method = req.method.toUpperCase();
  const cookies = parseCookieHeader(req.headers.get('cookie'));
  const sessionCookie = cookies[M365_SESSION_COOKIE];
  const fallbackOrigin = url.origin;

  // --------------------------------------------------------------------------
  // 1. OAuth Status: GET /api/auth/microsoft/status
  // --------------------------------------------------------------------------
  if (method === 'GET' && pathname === '/api/auth/microsoft/status') {
    const configured = isMicrosoftOAuthConfigured();
    const session = getMicrosoftSession(sessionCookie);
    let callbackUrl = '';
    try {
      callbackUrl = getRedirectUri(M365_CALLBACK_PATH, fallbackOrigin);
    } catch {
      callbackUrl = `${fallbackOrigin}${M365_CALLBACK_PATH}`;
    }

    return jsonResponse({
      configured,
      connected: Boolean(session),
      user: session?.user ?? null,
      callbackUrl,
    });
  }

  // --------------------------------------------------------------------------
  // 2. OAuth Authorize URL: GET /api/auth/microsoft/url
  // --------------------------------------------------------------------------
  if (method === 'GET' && pathname === '/api/auth/microsoft/url') {
    if (!isMicrosoftOAuthConfigured()) {
      return jsonResponse(
        {
          error:
            'Microsoft 365 OAuth is not configured yet. Add MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET in your environment variables.',
        },
        500
      );
    }

    try {
      const { state, nonce, sealedCtx, codeChallenge } = createOAuthState();
      const authorizeUrl = buildMicrosoftAuthorizeUrl(state, codeChallenge, fallbackOrigin);

      return jsonResponse({ url: authorizeUrl }, 200, [
        serializeOAuthCookie(M365_STATE_NONCE_COOKIE, nonce, {
          path: M365_CALLBACK_PATH,
          maxAgeSec: M365_STATE_MAX_AGE_SEC,
        }),
        serializeOAuthCookie(M365_STATE_CTX_COOKIE, sealedCtx, {
          path: M365_CALLBACK_PATH,
          maxAgeSec: M365_STATE_MAX_AGE_SEC,
        }),
      ]);
    } catch (err: unknown) {
      return jsonResponse(
        {
          error:
            err instanceof Error
              ? err.message
              : 'Unable to prepare Microsoft 365 authorization URL.',
        },
        500
      );
    }
  }

  // --------------------------------------------------------------------------
  // 3. OAuth Callback: GET /auth/callback and /auth/callback/
  // --------------------------------------------------------------------------
  if (method === 'GET' && (pathname === M365_CALLBACK_PATH || pathname === `${M365_CALLBACK_PATH}/`)) {
    const clearStateCookies = [
      serializeClearOAuthCookie(M365_STATE_NONCE_COOKIE, M365_CALLBACK_PATH),
      serializeClearOAuthCookie(M365_STATE_CTX_COOKIE, M365_CALLBACK_PATH),
    ];

    const providerError = url.searchParams.get('error') ?? '';
    const providerErrorDesc = url.searchParams.get('error_description') ?? '';

    if (providerError) {
      return htmlResponse(
        renderOAuthCallbackHtml(
          false,
          providerErrorDesc || `Microsoft sign-in returned: ${providerError}`
        ),
        400,
        clearStateCookies
      );
    }

    const code = url.searchParams.get('code') ?? '';
    const state = url.searchParams.get('state') ?? '';
    const nonceCookie = cookies[M365_STATE_NONCE_COOKIE];
    const ctxCookie = cookies[M365_STATE_CTX_COOKIE];

    if (!code || !state) {
      return htmlResponse(
        renderOAuthCallbackHtml(false, 'Missing authorization code or state parameter.'),
        400,
        clearStateCookies
      );
    }

    const verified = consumeOAuthState(state, nonceCookie, ctxCookie);
    if (!verified.ok) {
      return htmlResponse(
        renderOAuthCallbackHtml(
          false,
          'Sign-in session check failed or expired. Please click Connect Microsoft 365 again.'
        ),
        400,
        clearStateCookies
      );
    }

    try {
      const tokens = await exchangeMicrosoftCode(code, verified.codeVerifier, fallbackOrigin);
      const profile = await fetchMicrosoftProfile(tokens.accessToken);
      const sealedSession = sealMicrosoftSession({
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiresAt: tokens.expiresAt,
        user: profile,
      });

      return htmlResponse(
        renderOAuthCallbackHtml(
          true,
          `Connected Microsoft 365 account (${profile.email || profile.displayName}).`
        ),
        200,
        [
          ...clearStateCookies,
          serializeOAuthCookie(M365_SESSION_COOKIE, sealedSession, {
            path: '/',
            maxAgeSec: M365_SESSION_MAX_AGE_SEC,
          }),
        ]
      );
    } catch (err: unknown) {
      const safeMsg =
        err instanceof Error ? err.message : 'Unable to complete Microsoft 365 sign-in.';
      return htmlResponse(renderOAuthCallbackHtml(false, safeMsg), 500, clearStateCookies);
    }
  }

  // --------------------------------------------------------------------------
  // 4. Logout: POST /api/auth/microsoft/logout
  // --------------------------------------------------------------------------
  if (method === 'POST' && pathname === '/api/auth/microsoft/logout') {
    if (!isAllowedRequestOrigin(req.headers.get('origin'), fallbackOrigin)) {
      return jsonResponse({ error: 'Invalid request origin.' }, 403);
    }
    return jsonResponse({ ok: true }, 200, [
      serializeClearOAuthCookie(M365_SESSION_COOKIE, '/'),
    ]);
  }

  // --------------------------------------------------------------------------
  // Enforce Origin validation on ALL cookie-authenticated mutations
  // --------------------------------------------------------------------------
  if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
    if (!isAllowedRequestOrigin(req.headers.get('origin'), fallbackOrigin)) {
      return jsonResponse({ error: 'Invalid request origin.' }, 403);
    }
  }

  const refreshCookieHeaders = (refreshed?: string): string[] =>
    refreshed
      ? [
          serializeOAuthCookie(M365_SESSION_COOKIE, refreshed, {
            path: '/',
            maxAgeSec: M365_SESSION_MAX_AGE_SEC,
          }),
        ]
      : [];

  // --------------------------------------------------------------------------
  // 5. OneDrive Files: GET /api/microsoft/files
  // --------------------------------------------------------------------------
  if (method === 'GET' && pathname === '/api/microsoft/files') {
    const search = sanitizeString(url.searchParams.get('search'), 120);
    const selectFields =
      '$select=id,name,size,lastModifiedDateTime,webUrl,folder,file,parentReference';
    const graphPath = search
      ? `/me/drive/root/search(q='${encodeURIComponent(search.replace(/'/g, "''"))}')?$top=30&${selectFields}`
      : `/me/drive/root/children?$top=40&${selectFields}&$orderby=lastModifiedDateTime desc`;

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
    }>(sessionCookie, graphPath);

    if (!result.ok) {
      return jsonResponse(
        { error: result.error, code: result.code },
        result.status >= 500 ? 500 : result.status
      );
    }

    const files = (result.data?.value ?? []).map((item) => ({
      id: item.id,
      name: item.name,
      isFolder: Boolean(item.folder),
      childCount: item.folder?.childCount,
      mimeType: item.folder ? 'folder' : item.file?.mimeType || 'application/octet-stream',
      size: item.size ?? 0,
      lastModifiedDateTime: item.lastModifiedDateTime ?? null,
      webUrl: item.webUrl ?? null,
    }));

    return jsonResponse({ files }, 200, refreshCookieHeaders(result.refreshedCookie));
  }

  // --------------------------------------------------------------------------
  // 6. Create OneDrive Folder: POST /api/microsoft/folders
  // --------------------------------------------------------------------------
  if (method === 'POST' && pathname === '/api/microsoft/folders') {
    const body = await readJsonBody(req);
    const name = sanitizeString(body.name, 140);
    if (!name) {
      return jsonResponse({ error: 'Folder name is required.' }, 400);
    }

    const result = await callMicrosoftGraph<{
      id: string;
      name: string;
      webUrl?: string;
      lastModifiedDateTime?: string;
    }>(sessionCookie, '/me/drive/root/children', {
      method: 'POST',
      body: JSON.stringify({
        name,
        folder: {},
        '@microsoft.graph.conflictBehavior': 'rename',
      }),
    });

    if (!result.ok) {
      return jsonResponse({ error: result.error }, result.status >= 500 ? 500 : result.status);
    }

    return jsonResponse(
      {
        folder: {
          id: result.data.id,
          name: result.data.name,
          isFolder: true,
          mimeType: 'folder',
          size: 0,
          lastModifiedDateTime: result.data.lastModifiedDateTime ?? null,
          webUrl: result.data.webUrl ?? null,
        },
      },
      201,
      refreshCookieHeaders(result.refreshedCookie)
    );
  }

  // --------------------------------------------------------------------------
  // 7. Delete OneDrive Item: DELETE /api/microsoft/files/:itemId
  // --------------------------------------------------------------------------
  const deleteFileMatch = pathname.match(/^\/api\/microsoft\/files\/([^/]+)$/);
  if (method === 'DELETE' && deleteFileMatch) {
    const itemId = sanitizeString(decodeURIComponent(deleteFileMatch[1]), 200);
    if (!itemId) {
      return jsonResponse({ error: 'File ID is required.' }, 400);
    }

    const result = await callMicrosoftGraph(
      sessionCookie,
      `/me/drive/items/${encodeURIComponent(itemId)}`,
      { method: 'DELETE' }
    );

    if (!result.ok) {
      return jsonResponse({ error: result.error }, result.status >= 500 ? 500 : result.status);
    }

    return jsonResponse({ deletedId: itemId }, 200, refreshCookieHeaders(result.refreshedCookie));
  }

  // --------------------------------------------------------------------------
  // 8. Outlook Mail List: GET /api/microsoft/mail
  // --------------------------------------------------------------------------
  if (method === 'GET' && pathname === '/api/microsoft/mail') {
    const query = sanitizeString(url.searchParams.get('q'), 140);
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
    }>(sessionCookie, `/me/messages?${params.toString()}`, { headers });

    if (!result.ok) {
      return jsonResponse({ error: result.error }, result.status >= 500 ? 500 : result.status);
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

    return jsonResponse({ messages }, 200, refreshCookieHeaders(result.refreshedCookie));
  }

  // --------------------------------------------------------------------------
  // 9. Send Outlook Mail: POST /api/microsoft/mail/send
  // --------------------------------------------------------------------------
  if (method === 'POST' && pathname === '/api/microsoft/mail/send') {
    const body = await readJsonBody(req);
    const to = sanitizeString(body.to, 254);
    const subject = sanitizeString(body.subject, 300);
    const content = sanitizeString(body.body, 8000);

    if (!to || !to.includes('@') || !subject || !content) {
      return jsonResponse(
        { error: 'Valid recipient email, subject, and body are required.' },
        400
      );
    }

    const result = await callMicrosoftGraph(sessionCookie, '/me/sendMail', {
      method: 'POST',
      body: JSON.stringify({
        message: {
          subject,
          body: { contentType: 'Text', content },
          toRecipients: [{ emailAddress: { address: to } }],
        },
        saveToSentItems: true,
      }),
    });

    if (!result.ok) {
      return jsonResponse({ error: result.error }, result.status >= 500 ? 500 : result.status);
    }

    return jsonResponse({ ok: true }, 201, refreshCookieHeaders(result.refreshedCookie));
  }

  // --------------------------------------------------------------------------
  // 10. Teams Chats List: GET /api/microsoft/chats
  // --------------------------------------------------------------------------
  if (method === 'GET' && pathname === '/api/microsoft/chats') {
    const result = await callMicrosoftGraph<{
      value?: Array<{
        id: string;
        topic?: string | null;
        chatType?: string;
        lastUpdatedDateTime?: string;
        webUrl?: string;
        members?: Array<{ displayName?: string; email?: string }>;
      }>;
    }>(sessionCookie, '/me/chats?$top=25&$expand=members');

    if (!result.ok) {
      return jsonResponse(
        { error: result.error, code: result.code },
        result.status >= 500 ? 500 : result.status
      );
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

    return jsonResponse({ chats }, 200, refreshCookieHeaders(result.refreshedCookie));
  }

  // --------------------------------------------------------------------------
  // 11. Teams Chat Messages: GET & POST /api/microsoft/chats/:chatId/messages
  // --------------------------------------------------------------------------
  const chatMessagesMatch = pathname.match(/^\/api\/microsoft\/chats\/([^/]+)\/messages$/);
  if (chatMessagesMatch) {
    const chatId = sanitizeString(decodeURIComponent(chatMessagesMatch[1]), 240);
    if (!chatId) {
      return jsonResponse({ error: 'Chat ID is required.' }, 400);
    }

    if (method === 'GET') {
      const result = await callMicrosoftGraph<{
        value?: Array<{
          id: string;
          createdDateTime?: string;
          messageType?: string;
          from?: { user?: { displayName?: string } } | null;
          body?: { contentType?: string; content?: string };
        }>;
      }>(sessionCookie, `/me/chats/${encodeURIComponent(chatId)}/messages?$top=30`);

      if (!result.ok) {
        return jsonResponse({ error: result.error }, result.status >= 500 ? 500 : result.status);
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

      return jsonResponse({ messages }, 200, refreshCookieHeaders(result.refreshedCookie));
    }

    if (method === 'POST') {
      const body = await readJsonBody(req);
      const text = sanitizeString(body.text, 4000);
      if (!text) {
        return jsonResponse({ error: 'Message text is required.' }, 400);
      }

      const result = await callMicrosoftGraph(
        sessionCookie,
        `/me/chats/${encodeURIComponent(chatId)}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({
            body: { contentType: 'text', content: text },
          }),
        }
      );

      if (!result.ok) {
        return jsonResponse({ error: result.error }, result.status >= 500 ? 500 : result.status);
      }

      return jsonResponse({ ok: true }, 201, refreshCookieHeaders(result.refreshedCookie));
    }
  }

  return jsonResponse({ error: 'Not found.' }, 404);
}

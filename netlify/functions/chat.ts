import {
  ChatServiceError,
  streamLineCheckReply,
} from '../../src/lib/linecheckAssistant.ts';
import { isAllowedRequestOrigin } from '../../src/lib/microsoftOAuth.ts';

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

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed.' }), {
      status: 405,
      headers: {
        'Content-Type': 'application/json',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  const reqUrl = new URL(req.url);
  if (!isAllowedRequestOrigin(req.headers.get('origin'), reqUrl.origin)) {
    return new Response(JSON.stringify({ error: 'Invalid request origin.' }), {
      status: 403,
      headers: {
        'Content-Type': 'application/json',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  const forwarded = req.headers.get('x-nf-client-connection-ip') ||
    req.headers.get('x-forwarded-for') ||
    'unknown';
  const clientIp = forwarded.split(',')[0].trim() || 'unknown';

  if (isChatRateLimited(clientIp)) {
    return new Response(
      JSON.stringify({
        error: 'Too many questions sent in a short time. Please wait a few minutes and try again.',
      }),
      {
        status: 429,
        headers: {
          'Content-Type': 'application/json',
          'X-Content-Type-Options': 'nosniff',
        },
      }
    );
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON request body.' }), {
      status: 400,
      headers: {
        'Content-Type': 'application/json',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  const message = sanitizeString(body.message, 1000);
  const rawSessionId = sanitizeString(body.sessionId, 80).replace(/[^a-zA-Z0-9_-]/g, '');
  const sessionId = rawSessionId || `anon-${Date.now()}`;

  if (!message) {
    return new Response(JSON.stringify({ error: 'Please enter a question before sending.' }), {
      status: 400,
      headers: {
        'Content-Type': 'application/json',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  const rawHistory = Array.isArray(body.history) ? body.history : [];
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

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const writeEvent = (payload: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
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
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export const config = {
  path: '/api/chat',
};

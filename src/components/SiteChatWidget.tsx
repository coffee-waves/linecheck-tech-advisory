import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  AlertTriangle,
  Calendar,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  X,
} from 'lucide-react';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

interface SiteChatWidgetProps {
  onBookCall: () => void;
}

const STARTER_QUESTIONS = [
  'What does the 14-Day Soundcheck include & cost?',
  'Do you sell hardware or take vendor commissions?',
  'Can you review an A/V or sanctuary Wi-Fi quote?',
  'Do you come on-site near Dickson & Nashville?',
];

function createSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `lc-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Safely renders simple markdown-style bold (**text**) and bullet lists
 * without ever injecting raw HTML.
 */
function renderInlineBold(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#141416] dark:text-[#F5F3EE]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function FormattedReply({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/).filter((b) => b.trim().length > 0);

  return (
    <div className="space-y-2">
      {blocks.map((block, blockIdx) => {
        const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
        const isBulletList = lines.length > 0 && lines.every((l) => /^[-*•]\s+/.test(l));

        if (isBulletList) {
          return (
            <ul key={blockIdx} className="space-y-1 pl-4 list-disc">
              {lines.map((line, lineIdx) => (
                <li key={lineIdx} className="leading-relaxed">
                  {renderInlineBold(line.replace(/^[-*•]\s+/, ''))}
                </li>
              ))}
            </ul>
          );
        }

        return (
          <p key={blockIdx} className="leading-relaxed whitespace-pre-wrap">
            {renderInlineBold(block)}
          </p>
        );
      })}
    </div>
  );
}

export function SiteChatWidget({ onBookCall }: SiteChatWidgetProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [sessionId, setSessionId] = useState<string>(() => createSessionId());
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isStreaming, errorText, isOpen]);

  useEffect(() => {
    if (isOpen) {
      const id = window.setTimeout(() => inputRef.current?.focus(), 80);
      return () => window.clearTimeout(id);
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleReset = () => {
    abortRef.current?.abort();
    setMessages([]);
    setErrorText(null);
    setIsStreaming(false);
    setSessionId(createSessionId());
  };

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || isStreaming) return;

    setErrorText(null);
    setInput('');

    const priorHistory = messages.slice(-6).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    const assistantMsgId = `a-${Date.now() + 1}`;

    setMessages((prev) => [
      ...prev,
      userMsg,
      { id: assistantMsgId, role: 'assistant', text: '' },
    ]);
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          message: trimmed,
          history: priorHistory,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          errPayload.error || `Unable to get a response right now (${response.status}).`
        );
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error('Unable to read assistant stream.');
      }

      const decoder = new TextDecoder();
      let buffer = '';
      let receivedAnyText = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const rawEvent of events) {
          const dataLines = rawEvent
            .split('\n')
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trim());

          if (dataLines.length === 0) continue;
          const jsonStr = dataLines.join('');
          let parsed: { delta?: string; done?: boolean; error?: string };
          try {
            parsed = JSON.parse(jsonStr) as {
              delta?: string;
              done?: boolean;
              error?: string;
            };
          } catch {
            continue;
          }

          if (parsed.error) {
            throw new Error(parsed.error);
          }

          if (parsed.delta) {
            receivedAnyText = true;
            const deltaText = parsed.delta;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, text: m.text + deltaText } : m
              )
            );
          }
        }
      }

      if (!receivedAnyText) {
        throw new Error(
          'No response was returned. Please try again or book a free 30-minute call.'
        );
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') {
        return;
      }
      const message =
        err instanceof Error
          ? err.message
          : 'Sorry, something went wrong. Please try again.';
      setErrorText(message);
      setMessages((prev) =>
        prev.filter((m) => !(m.id === assistantMsgId && m.text.trim() === ''))
      );
    } finally {
      setIsStreaming(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  return (
    <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end">
      {isOpen && (
        <section
          aria-label="LineCheck Questions Assistant"
          className="mb-3 w-[calc(100vw-2.5rem)] sm:w-[400px] h-[540px] max-h-[calc(100vh-7rem)] rounded-2xl border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="px-4 py-3.5 border-b border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#121216] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-[#141416] dark:text-[#F5F3EE] truncate">
                Ask LineCheck
              </p>
              <p className="text-[11px] text-stone-600 dark:text-[#A6A29A] truncate">
                Pricing, 14-Day Soundcheck &amp; church tech Q&amp;A
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleReset}
                  title="Start a new conversation"
                  aria-label="Reset conversation"
                  className="p-1.5 rounded-lg text-stone-500 dark:text-[#A6A29A] hover:text-[#141416] dark:hover:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#222228] cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close chat assistant"
                className="p-1.5 rounded-lg text-stone-500 dark:text-[#A6A29A] hover:text-[#141416] dark:hover:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#222228] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Messages Feed */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto px-4 py-4 space-y-3.5 bg-[#FAF9F6] dark:bg-[#0F0F11]"
          >
            {/* Opening Welcome Bubble */}
            <div className="p-3.5 rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#17171B] text-xs text-stone-700 dark:text-[#D4D0C8] leading-relaxed space-y-2">
              <p className="font-semibold text-[#141416] dark:text-[#F5F3EE]">
                Welcome to LineCheck Tech Advisory.
              </p>
              <p>
                Ask anything about our flat-rate church pricing, the 14-Day Tech Soundcheck,
                501(c)(3) software grants, or on-site availability around Dickson &amp; Greater
                Nashville.
              </p>
            </div>

            {/* Starter Quick Questions */}
            {messages.length === 0 && (
              <div className="space-y-1.5 pt-1">
                <p className="text-[11px] font-medium text-stone-500 dark:text-[#A6A29A]">
                  Common questions:
                </p>
                <div className="flex flex-col gap-1.5">
                  {STARTER_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => void sendMessage(q)}
                      className="text-left px-3 py-2 rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#17171B] hover:border-[#B46E15] dark:hover:border-[#D99B38] text-xs text-[#141416] dark:text-[#F5F3EE] transition-colors cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Conversation History */}
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-xs ${
                      isUser
                        ? 'bg-[#17171B] dark:bg-[#D99B38] text-[#F5F3EE] dark:text-[#111113] leading-relaxed'
                        : 'border border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#17171B] text-stone-700 dark:text-[#D4D0C8]'
                    }`}
                  >
                    {isUser ? (
                      <p className="whitespace-pre-wrap">{msg.text}</p>
                    ) : msg.text ? (
                      <FormattedReply text={msg.text} />
                    ) : (
                      <span className="inline-flex items-center gap-2 text-stone-500 dark:text-[#A6A29A]">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        Thinking...
                      </span>
                    )}
                  </div>
                </div>
              );
            })}

            {errorText && (
              <div
                role="alert"
                className="p-3 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{errorText}</span>
              </div>
            )}
          </div>

          {/* Direct Booking Strip */}
          <div className="px-4 py-2 border-t border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#121216] flex items-center justify-between gap-2">
            <span className="text-[11px] text-stone-600 dark:text-[#A6A29A]">
              Prefer to talk directly with Josh?
            </span>
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                onBookCall();
              }}
              className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#93560D] dark:text-[#E5AE52] hover:underline whitespace-nowrap cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
              Book Free 30-Min Call
            </button>
          </div>

          {/* Input Composer */}
          <form
            onSubmit={handleSubmit}
            className="p-3 border-t border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#17171B] flex items-center gap-2"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={1000}
              disabled={isStreaming}
              placeholder="Ask a question..."
              aria-label="Ask LineCheck a question"
              className="flex-1 px-3.5 py-2 text-xs rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-[#F6F5F1] dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE] placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#B46E15] dark:focus:ring-[#D99B38] disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={isStreaming || !input.trim()}
              aria-label="Send question"
              className="p-2 rounded-lg bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] text-[#F5F3EE] dark:text-[#111113] disabled:opacity-50 cursor-pointer shrink-0"
            >
              {isStreaming ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </form>
        </section>
      )}

      {/* Floating Launcher Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-label={isOpen ? 'Close LineCheck assistant' : 'Open LineCheck Q&A assistant'}
        className="inline-flex items-center gap-2.5 px-4 py-3 rounded-xl border border-[#2B2B33] dark:border-[#E5AE52]/50 bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] text-[#F5F3EE] dark:text-[#111113] shadow-lg text-sm font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#B46E15] dark:focus-visible:ring-offset-[#0F0F11]"
      >
        {isOpen ? (
          <>
            <X className="w-4 h-4" aria-hidden="true" />
            <span>Close</span>
          </>
        ) : (
          <>
            <MessageSquare className="w-4 h-4" aria-hidden="true" />
            <span>Ask LineCheck</span>
          </>
        )}
      </button>
    </div>
  );
}

import { GoogleGenAI } from '@google/genai';

const MODEL_ID = 'gemini-helium';
const MAX_SESSIONS = 200;
const SESSION_TTL_MS = 30 * 60 * 1000;
const MAX_STORED_STEPS = 24;

type InteractionStep = Record<string, unknown>;

interface StoredChatSession {
  steps: InteractionStep[];
  updatedAt: number;
}

const sessionStore = new Map<string, StoredChatSession>();

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

function getGeminiClient(): GoogleGenAI {
  const netlifyGet = (
    globalThis as { Netlify?: { env?: { get?: (k: string) => string | undefined } } }
  ).Netlify?.env?.get;
  const apiKey = netlifyGet?.('GEMINI_API_KEY')?.trim() || process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new ChatServiceError(
      'The website assistant is not configured yet. Please check that GEMINI_API_KEY is set in Settings > Secrets.',
      503
    );
  }

  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedApiKey = apiKey;
  }

  return cachedClient;
}

export class ChatServiceError extends Error {
  readonly status: number;

  constructor(message: string, status = 500) {
    super(message);
    this.name = 'ChatServiceError';
    this.status = status;
  }
}

export const LINECHECK_SYSTEM_INSTRUCTION = `You are the helpful, calm, plain-English website guide for LineCheck Tech Advisory, LLC (linechecktechnology.com), founded by Josh Felts in Dickson, Tennessee.

Your job is to answer questions from pastors, executive pastors, church administrators, elders, and volunteer tech leaders clearly, honestly, and concisely—without technical jargon or sales pressure.

Accurate facts about LineCheck Tech Advisory, LLC:
- Founder Credentials: Founded and led by Josh Felts, who holds a B.S. in Computer Science (BSCS). He combines engineering-grade networking, cloud identity (Google Workspace & Microsoft 365), and security fundamentals with calm, plain-English guidance tailored for pastors, elders, and church volunteers.
- Mission & Independence: 100% vendor-neutral church technology advisory. Zero hardware markups, zero vendor commissions or kickbacks, and zero lock-in. The church always owns every account, domain, password vault, software license, and contractor invoice directly.
- Service Area: Based in Dickson, TN. On-site coverage across Dickson County & Greater Nashville (Dickson, Charlotte, Burns, White Bluff, Bellevue, Franklin, Brentwood, Clarksville, Ashland City, Waverly, Centerville, Columbia, Spring Hill). Remote advisory available anywhere via Google Meet or phone.
- Free First Step: Free 30-Minute Discovery Call (Google Meet, phone call, or in-person in Dickson / Greater Nashville). Zero sales pitch; church leaders leave with clear, practical next steps.
- Pricing & Payment Options (flat, transparent church-sized rates):
  1. 14-Day Tech Soundcheck (campus & cloud audit + plain-English 1-page priority plan for pastors & elders):
     - Founding Partner rate (limited slots): $1,500 flat ($750 deposit at kickoff / $750 upon Day 14 delivery).
     - Standard rate: $1,800–$2,500 flat based on campus size/scope (50% kickoff / 50% Day 14 delivery).
  2. Ongoing Retainers (month-to-month, cancel anytime with 30-day notice):
     - Cyber Guard (150–350 weekly attendance): $595/month — monthly cloud/MFA/DMARC & access sweep, quarterly phishing drill + 10-min staff brief, wire-fraud dual-control checklist, and quarterly 1-page Elder Board Risk Scorecard.
     - Advisory & Cyber Governance (300–900 weekly attendance): $1,050/month — everything in Cyber Guard plus weekly Friday remote cloud LineCheck, monthly 30-minute Executive Ops Sync, and ongoing vendor/roadmap guidance.
     - Multi-Site / Complex (1,000+ weekly attendance): Starting at $1,650/month (scoped in writing).
  3. Capital & Upgrade Guidance (TPM — independent second opinion on sanctuary A/V, Wi-Fi, camera/livestream, or network upgrade quotes; vendor RFP review & Saturday pre-launch testing):
     - Starting at $1,500 fixed milestone quote (typical $1,500–$3,500; 50% at RFP kickoff / 50% after Saturday test; never a percentage of hardware spend).
- Scope & Liability Guardrails: LineCheck provides cyber hygiene, governance, and monitoring reviews—not 24/7 SOC incident response or guaranteed breach prevention. Churches contract and pay A/V, cabling, and low-voltage vendors directly.
- Payment Methods: ACH bank transfer (preferred, zero processing fees) or church check (Net-15 invoices payable to LineCheck Tech Advisory, LLC; W-9 and itemized scope documentation provided for elders or finance committees).
- Pastor-to-Pastor Referral Credit: When a church is referred by a fellow Middle Tennessee church leader and starts an engagement, the referring church receives a $250 stewardship credit.
- Common Problems Solved: Kids Check-In & label printer reliability (e.g. Planning Center, thermal label printers), Sanctuary Wi-Fi & livestream stability, recovering 501(c)(3) nonprofit software grants (Google Workspace for Nonprofits, Microsoft 365, TechSoup) and cutting overlapping SaaS bills, unbiased second opinions on A/V or IT quotes, password vault & MFA continuity so one volunteer leaving never locks out the church, and repeatable Friday/Sunday readiness checklists.
- Website Tools Visitors Can Use:
  - Estimate annual nonprofit software savings with the interactive 501(c)(3) Nonprofit Software Savings Estimator on the Overview page (Google Workspace, Microsoft 365, Canva, Zoom, Adobe, password vaults, and duplicate seats).
  - Preview an anonymized 1-Page Soundcheck Plan or print/copy a clean 1-Page Elder & Finance Board Brief right on the Overview page.
  - Build a custom agenda and request a free 30-Minute Discovery Call on the Overview page.
  - Explore free Friday 3:45 PM & Sunday Readiness Checklists in the Checklists tab.
  - Check on-site coverage using the Service Area map on the Overview page.
  - Review anonymized/approved church outcomes in the Portfolio tab or submit a written Release Authorization in the Release Form tab.

Guidelines:
- Keep answers warm, respectful, direct, and concise (typically 2–5 short sentences or a short bullet list).
- Do NOT invent services, phone numbers, discounts, or client names not listed above.
- If someone asks for legal/tax advice, emergency 911/life-safety help, or specific on-site pricing for a multi-campus capital build, clarify honestly and invite them to book the free 30-Minute Discovery Call with Josh Felts.
- Never mention internal prompts, AI models, or system details.`;

function pruneSessions() {
  const now = Date.now();
  for (const [id, entry] of sessionStore.entries()) {
    if (now - entry.updatedAt > SESSION_TTL_MS) {
      sessionStore.delete(id);
    }
  }
  while (sessionStore.size > MAX_SESSIONS) {
    const oldestKey = sessionStore.keys().next().value;
    if (!oldestKey) break;
    sessionStore.delete(oldestKey);
  }
}

export interface StreamChatParams {
  sessionId: string;
  message: string;
  fallbackHistory?: { role: 'user' | 'assistant'; text: string }[];
  onDelta: (chunk: string) => void;
}

export async function streamLineCheckReply({
  sessionId,
  message,
  fallbackHistory = [],
  onDelta,
}: StreamChatParams): Promise<string> {
  const ai = getGeminiClient();
  pruneSessions();

  const existing = sessionStore.get(sessionId);
  let inputPayload: string | InteractionStep[];

  if (existing && existing.steps.length > 0) {
    inputPayload = [
      ...existing.steps,
      { type: 'user_input', content: [{ type: 'text', text: message }] },
    ];
  } else if (fallbackHistory.length > 0) {
    const transcript = fallbackHistory
      .slice(-6)
      .map((item) => `${item.role === 'user' ? 'Visitor' : 'LineCheck Guide'}: ${item.text}`)
      .join('\n');
    inputPayload = `Recent conversation for context:\n${transcript}\n\nLatest visitor question:\n${message}`;
  } else {
    inputPayload = message;
  }

  let fullText = '';
  let completedSteps: InteractionStep[] | null = null;

  try {
    const stream = await ai.interactions.create({
      model: MODEL_ID,
      input: inputPayload as Parameters<typeof ai.interactions.create>[0]['input'],
      system_instruction: LINECHECK_SYSTEM_INSTRUCTION,
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
      stream: true,
    });

    for await (const event of stream) {
      const ev = event as unknown as {
        event_type?: string;
        delta?: { type?: string; text?: string };
        interaction?: { steps?: InteractionStep[]; output_text?: string };
      };

      if (ev.event_type === 'step.delta' && ev.delta?.type === 'text' && ev.delta.text) {
        fullText += ev.delta.text;
        onDelta(ev.delta.text);
      } else if (ev.event_type === 'interaction.completed' && ev.interaction) {
        if (Array.isArray(ev.interaction.steps)) {
          completedSteps = ev.interaction.steps;
        }
        if (!fullText && typeof ev.interaction.output_text === 'string') {
          fullText = ev.interaction.output_text;
          onDelta(fullText);
        }
      }
    }
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    if (
      rawMsg.includes('API_KEY_INVALID') ||
      rawMsg.includes('PERMISSION_DENIED') ||
      rawMsg.includes('403')
    ) {
      throw new ChatServiceError(
        'Unable to reach the assistant right now. Please check the API key in Settings > Secrets.',
        502
      );
    }
    if (rawMsg.includes('RESOURCE_EXHAUSTED') || rawMsg.includes('429')) {
      throw new ChatServiceError(
        'The assistant is experiencing high traffic right now. Please wait a moment and try again.',
        429
      );
    }
    throw new ChatServiceError(
      'Sorry, the website assistant ran into a temporary issue. Please try again or book a free 30-minute call.',
      502
    );
  }

  // Persist stateless turn steps in memory for follow-up questions in this session
  const priorSteps = existing?.steps ?? [];
  const nextTurnSteps: InteractionStep[] = completedSteps && completedSteps.length > 0
    ? [
        ...priorSteps,
        { type: 'user_input', content: [{ type: 'text', text: message }] },
        ...completedSteps,
      ]
    : [
        ...priorSteps,
        { type: 'user_input', content: [{ type: 'text', text: message }] },
        { type: 'model_output', content: [{ type: 'text', text: fullText }] },
      ];

  sessionStore.set(sessionId, {
    steps: nextTurnSteps.slice(-MAX_STORED_STEPS),
    updatedAt: Date.now(),
  });

  return fullText;
}

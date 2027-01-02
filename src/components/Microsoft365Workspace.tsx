import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  File,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  LayoutGrid,
  List,
  Loader2,
  LogOut,
  Mail,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  createOneDriveFolder,
  deleteOneDriveItem,
  disconnectMicrosoft,
  fetchMicrosoftAuthUrl,
  fetchMicrosoftStatus,
  isTrustedOAuthOrigin,
  listOneDriveFiles,
  listOutlookMessages,
  listTeamsChatMessages,
  listTeamsChats,
  MicrosoftApiError,
  sendOutlookMessage,
  sendTeamsChatMessage,
  type MicrosoftAuthStatus,
  type OneDriveItem,
  type OutlookMessageSummary,
  type TeamsChatMessage,
  type TeamsChatSummary,
} from '../lib/microsoftApi';

type M365Section = 'onedrive' | 'office' | 'outlook' | 'teams';
type M365FileFilter = 'all' | 'folders' | 'excel' | 'word' | 'pdf';
type ViewMode = 'grid' | 'list';

interface PendingConfirmation {
  title: string;
  description: string;
  details: { label: string; value: string }[];
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void>;
}

interface Microsoft365WorkspaceProps {
  onConnectionChange?: (connected: boolean) => void;
}

export function MicrosoftMark({ className = 'w-4 h-4 shrink-0' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 21 21" aria-hidden="true">
      <rect x="1" y="1" width="9" height="9" fill="#F25022" />
      <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
      <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
      <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
    </svg>
  );
}

function isExcelFile(item: OneDriveItem): boolean {
  const name = item.name.toLowerCase();
  return (
    name.endsWith('.xlsx') ||
    name.endsWith('.xls') ||
    name.endsWith('.csv') ||
    item.mimeType.includes('spreadsheet')
  );
}

function isWordFile(item: OneDriveItem): boolean {
  const name = item.name.toLowerCase();
  return (
    name.endsWith('.docx') ||
    name.endsWith('.doc') ||
    item.mimeType.includes('wordprocessing')
  );
}

function isPdfFile(item: OneDriveItem): boolean {
  return item.name.toLowerCase().endsWith('.pdf') || item.mimeType === 'application/pdf';
}

function formatM365TypeLabel(item: OneDriveItem): string {
  if (item.isFolder) return 'Folder';
  if (isExcelFile(item)) return 'Excel Workbook';
  if (isWordFile(item)) return 'Word Document';
  if (item.name.toLowerCase().endsWith('.pptx') || item.name.toLowerCase().endsWith('.ppt')) {
    return 'PowerPoint';
  }
  if (isPdfFile(item)) return 'PDF';
  return 'OneDrive File';
}

function M365FileIcon({
  item,
  className = 'w-4 h-4',
}: {
  item: OneDriveItem;
  className?: string;
}) {
  if (item.isFolder) {
    return <Folder className={`${className} text-[#B46E15] dark:text-[#E5AE52]`} aria-hidden="true" />;
  }
  if (isExcelFile(item)) {
    return (
      <FileSpreadsheet
        className={`${className} text-emerald-700 dark:text-emerald-400`}
        aria-hidden="true"
      />
    );
  }
  if (isWordFile(item)) {
    return <FileText className={`${className} text-sky-700 dark:text-sky-400`} aria-hidden="true" />;
  }
  return <File className={`${className} text-stone-500 dark:text-[#A6A29A]`} aria-hidden="true" />;
}

function formatShortDate(raw?: string | null): string {
  if (!raw) return '—';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function Microsoft365Workspace({ onConnectionChange }: Microsoft365WorkspaceProps) {
  const [authStatus, setAuthStatus] = useState<MicrosoftAuthStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [copiedCallback, setCopiedCallback] = useState(false);

  const [activeSection, setActiveSection] = useState<M365Section>('onedrive');
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [pendingAction, setPendingAction] = useState<PendingConfirmation | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // OneDrive / Office files state
  const [files, setFiles] = useState<OneDriveItem[]>([]);
  const [filesLoading, setFilesLoading] = useState(false);
  const [fileSearch, setFileSearch] = useState('');
  const [fileFilter, setFileFilter] = useState<M365FileFilter>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [showNewFolderForm, setShowNewFolderForm] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  // Outlook Mail state
  const [mailMessages, setMailMessages] = useState<OutlookMessageSummary[]>([]);
  const [mailLoading, setMailLoading] = useState(false);
  const [mailQuery, setMailQuery] = useState('');
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');

  // Microsoft Teams Chat state
  const [teamsChats, setTeamsChats] = useState<TeamsChatSummary[]>([]);
  const [selectedChat, setSelectedChat] = useState<TeamsChatSummary | null>(null);
  const [chatMessages, setChatMessages] = useState<TeamsChatMessage[]>([]);
  const [chatsLoading, setChatsLoading] = useState(false);
  const [chatMessagesLoading, setChatMessagesLoading] = useState(false);
  const [chatDraft, setChatDraft] = useState('');
  const [teamsNotice, setTeamsNotice] = useState<string | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const clearPopupPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    popupRef.current = null;
  }, []);

  const refreshStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const next = await fetchMicrosoftStatus();
      setAuthStatus(next);
      onConnectionChange?.(next.connected);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Unable to check Microsoft 365 connection status.'
      );
    } finally {
      setStatusLoading(false);
    }
  }, [onConnectionChange]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (popupRef.current && event.source !== popupRef.current) return;
      const payload = event.data as {
        type?: string;
        success?: boolean;
        message?: string;
      } | null;
      if (!payload || payload.type !== 'M365_OAUTH_RESULT') return;

      clearPopupPolling();
      setConnecting(false);

      if (payload.success) {
        setErrorBanner(null);
        setStatusNotice(payload.message || 'Connected to Microsoft 365.');
        void refreshStatus();
      } else {
        setErrorBanner(payload.message || 'Microsoft 365 sign-in did not complete.');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      clearPopupPolling();
    };
  }, [clearPopupPolling, refreshStatus]);

  const handleApiError = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof MicrosoftApiError && err.status === 401) {
        setAuthStatus((prev) => (prev ? { ...prev, connected: false, user: null } : prev));
        onConnectionChange?.(false);
        setErrorBanner(err.message);
        return;
      }
      setErrorBanner(err instanceof Error ? err.message : fallback);
    },
    [onConnectionChange]
  );

  const loadFiles = useCallback(
    async (search = fileSearch) => {
      setFilesLoading(true);
      setErrorBanner(null);
      try {
        const result = await listOneDriveFiles(search);
        setFiles(result);
      } catch (err) {
        handleApiError(err, 'Unable to load OneDrive files.');
      } finally {
        setFilesLoading(false);
      }
    },
    [fileSearch, handleApiError]
  );

  const loadOutlook = useCallback(
    async (query = mailQuery) => {
      setMailLoading(true);
      setErrorBanner(null);
      try {
        const result = await listOutlookMessages(query);
        setMailMessages(result);
      } catch (err) {
        handleApiError(err, 'Unable to load Outlook messages.');
      } finally {
        setMailLoading(false);
      }
    },
    [mailQuery, handleApiError]
  );

  const loadMessagesForChat = useCallback(
    async (chat: TeamsChatSummary) => {
      setChatMessagesLoading(true);
      setTeamsNotice(null);
      try {
        const msgs = await listTeamsChatMessages(chat.id);
        setChatMessages(msgs);
      } catch (err) {
        handleApiError(err, 'Unable to load Teams chat messages.');
      } finally {
        setChatMessagesLoading(false);
      }
    },
    [handleApiError]
  );

  const loadTeams = useCallback(async () => {
    setChatsLoading(true);
    setErrorBanner(null);
    setTeamsNotice(null);
    try {
      const chats = await listTeamsChats();
      setTeamsChats(chats);
      if (chats.length > 0) {
        const current = selectedChat && chats.find((c) => c.id === selectedChat.id);
        const target = current ?? chats[0];
        setSelectedChat(target);
        await loadMessagesForChat(target);
      } else {
        setSelectedChat(null);
        setChatMessages([]);
      }
    } catch (err) {
      if (err instanceof MicrosoftApiError && (err.status === 403 || err.status === 404)) {
        setTeamsNotice(
          'Microsoft Teams chats require a Microsoft 365 work or church account with a Teams license and Chat.Read permission granted.'
        );
        setTeamsChats([]);
        setSelectedChat(null);
        setChatMessages([]);
      } else {
        handleApiError(err, 'Unable to load Microsoft Teams chats.');
      }
    } finally {
      setChatsLoading(false);
    }
  }, [selectedChat, loadMessagesForChat, handleApiError]);

  useEffect(() => {
    if (!authStatus?.connected) return;
    if (activeSection === 'onedrive' || activeSection === 'office') {
      void loadFiles('');
    } else if (activeSection === 'outlook') {
      void loadOutlook('');
    } else if (activeSection === 'teams') {
      void loadTeams();
    }
  }, [authStatus?.connected, activeSection]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleConnectMicrosoft = async () => {
    if (connecting) return;
    setConnecting(true);
    setErrorBanner(null);
    setStatusNotice(null);

    try {
      const authorizeUrl = await fetchMicrosoftAuthUrl();
      const popup = window.open(
        authorizeUrl,
        'm365_oauth_popup',
        'width=600,height=700,noopener=no'
      );

      if (!popup) {
        setConnecting(false);
        setErrorBanner(
          'Your browser blocked the Microsoft sign-in popup. Please allow popups for this site and click Connect Microsoft 365 again.'
        );
        return;
      }

      popupRef.current = popup;
      pollTimerRef.current = window.setInterval(() => {
        if (popupRef.current && popupRef.current.closed) {
          clearPopupPolling();
          setConnecting(false);
          void refreshStatus();
        }
      }, 500);
    } catch (err) {
      setConnecting(false);
      setErrorBanner(
        err instanceof Error ? err.message : 'Unable to start Microsoft 365 sign-in.'
      );
    }
  };

  const handleDisconnect = async () => {
    setErrorBanner(null);
    try {
      await disconnectMicrosoft();
      setAuthStatus((prev) => (prev ? { ...prev, connected: false, user: null } : prev));
      setFiles([]);
      setMailMessages([]);
      setTeamsChats([]);
      setChatMessages([]);
      setStatusNotice('Disconnected Microsoft 365 from this session.');
      onConnectionChange?.(false);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to disconnect Microsoft 365.');
    }
  };

  const executePendingConfirmation = async () => {
    if (!pendingAction || confirmBusy) return;
    setConfirmBusy(true);
    setErrorBanner(null);
    try {
      await pendingAction.onConfirm();
      setPendingAction(null);
    } catch (err) {
      setPendingAction(null);
      handleApiError(err, 'The requested Microsoft 365 action failed.');
    } finally {
      setConfirmBusy(false);
    }
  };

  const requestCreateFolder = () => {
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    setPendingAction({
      title: 'Create folder in OneDrive',
      description: 'This creates a new folder in the root of your connected OneDrive.',
      details: [{ label: 'Folder Name', value: trimmed }],
      confirmLabel: 'Create Folder',
      onConfirm: async () => {
        const created = await createOneDriveFolder(trimmed);
        setNewFolderName('');
        setShowNewFolderForm(false);
        setStatusNotice(`Created folder "${created.name}" in OneDrive.`);
        await loadFiles(fileSearch);
      },
    });
  };

  const requestDeleteFile = (item: OneDriveItem) => {
    setPendingAction({
      title: 'Move OneDrive item to Recycle Bin',
      description:
        'This moves the selected item to your OneDrive Recycle Bin. You can restore it from OneDrive online if needed.',
      details: [
        { label: 'Item Name', value: item.name },
        { label: 'Type', value: formatM365TypeLabel(item) },
      ],
      confirmLabel: 'Move to Recycle Bin',
      destructive: true,
      onConfirm: async () => {
        await deleteOneDriveItem(item.id);
        setFiles((prev) => prev.filter((f) => f.id !== item.id));
        setStatusNotice(`Moved "${item.name}" to OneDrive Recycle Bin.`);
      },
    });
  };

  const requestSendOutlook = () => {
    const to = composeTo.trim();
    const subject = composeSubject.trim();
    const body = composeBody.trim();
    if (!to || !subject || !body) return;

    setPendingAction({
      title: 'Send email via Outlook',
      description:
        'Please confirm the recipient and message below. This sends a real email from your connected Microsoft 365 mailbox.',
      details: [
        { label: 'From Account', value: authStatus?.user?.email || 'Microsoft 365 Mailbox' },
        { label: 'To', value: to },
        { label: 'Subject', value: subject },
        {
          label: 'Body Preview',
          value: `${body.slice(0, 220)}${body.length > 220 ? '…' : ''}`,
        },
      ],
      confirmLabel: 'Send Email',
      onConfirm: async () => {
        await sendOutlookMessage({ to, subject, body });
        setComposeTo('');
        setComposeSubject('');
        setComposeBody('');
        setStatusNotice(`Email sent to ${to} via Outlook.`);
        await loadOutlook(mailQuery);
      },
    });
  };

  const requestSendTeamsMessage = () => {
    const text = chatDraft.trim();
    if (!text || !selectedChat) return;

    setPendingAction({
      title: 'Send Microsoft Teams Message',
      description:
        'Please review the target Teams chat and message below. This posts a real message in Microsoft Teams.',
      details: [
        { label: 'Teams Chat', value: selectedChat.topic },
        {
          label: 'Message Preview',
          value: `${text.slice(0, 220)}${text.length > 220 ? '…' : ''}`,
        },
      ],
      confirmLabel: 'Send Message',
      onConfirm: async () => {
        await sendTeamsChatMessage(selectedChat.id, text);
        setChatDraft('');
        setStatusNotice(`Message posted to "${selectedChat.topic}" in Microsoft Teams.`);
        await loadMessagesForChat(selectedChat);
      },
    });
  };

  const visibleFiles = useMemo(() => {
    let base = files;
    if (activeSection === 'office') {
      base = files.filter((item) => isExcelFile(item) || isWordFile(item));
    }
    if (fileFilter === 'all') return base;
    return base.filter((item) => {
      if (fileFilter === 'folders') return item.isFolder;
      if (fileFilter === 'excel') return isExcelFile(item);
      if (fileFilter === 'word') return isWordFile(item);
      if (fileFilter === 'pdf') return isPdfFile(item);
      return true;
    });
  }, [files, activeSection, fileFilter]);

  const effectiveCallbackUrl =
    authStatus?.callbackUrl ||
    (typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '/auth/callback');

  const handleCopyCallback = async () => {
    try {
      await navigator.clipboard.writeText(effectiveCallbackUrl);
      setCopiedCallback(true);
      window.setTimeout(() => setCopiedCallback(false), 2000);
    } catch {
      // Ignore clipboard failures in restricted frames
    }
  };

  if (statusLoading) {
    return (
      <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-2xl p-10 flex items-center justify-center gap-3 text-sm text-stone-600 dark:text-[#A6A29A]">
        <Loader2 className="w-4 h-4 animate-spin text-[#B46E15] dark:text-[#E5AE52]" />
        Checking Microsoft 365 connection...
      </div>
    );
  }

  // ============================================================================
  // Disconnected Microsoft 365 Connect Card
  // ============================================================================
  if (!authStatus?.connected) {
    return (
      <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-2xl p-6 sm:p-10">
        <div className="max-w-2xl space-y-4">
          <p className="text-xs font-mono tracking-wider uppercase text-[#93560D] dark:text-[#E5AE52]">
            Microsoft 365 Suite
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#141416] dark:text-[#F5F3EE]">
            Connect OneDrive, Word, Excel, Outlook &amp; Microsoft Teams
          </h1>
          <p className="text-base text-stone-600 dark:text-[#A6A29A] leading-relaxed">
            For churches and ministries standardized on Microsoft 365, connect your Entra ID
            account to browse OneDrive files, open Word and Excel runbooks, read or send Outlook
            follow-ups, and message your church tech team in Microsoft Teams.
          </p>
        </div>

        <div className="mt-8 grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              icon: FolderOpen,
              title: 'OneDrive & Folders',
              copy: 'Browse OneDrive in Grid or List view, filter documents, create folders, and open files online.',
            },
            {
              icon: FileSpreadsheet,
              title: 'Word & Excel',
              copy: 'Surface Sunday runbooks, volunteer rosters, and budget spreadsheets stored in OneDrive.',
            },
            {
              icon: Mail,
              title: 'Outlook Mail',
              copy: 'Search ministry inbox threads and send confirmed email follow-ups from your M365 mailbox.',
            },
            {
              icon: MessageSquare,
              title: 'Microsoft Teams',
              copy: 'Review church tech chats and post confirmed pre-Sunday readiness updates.',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="p-4 rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#1C1C21]"
              >
                <Icon
                  className="w-5 h-5 text-[#93560D] dark:text-[#E5AE52] mb-3"
                  aria-hidden="true"
                />
                <h2 className="text-sm font-semibold text-[#141416] dark:text-[#F5F3EE]">
                  {item.title}
                </h2>
                <p className="mt-1 text-xs text-stone-600 dark:text-[#A6A29A] leading-relaxed">
                  {item.copy}
                </p>
              </div>
            );
          })}
        </div>

        {statusNotice && (
          <div className="mt-6 p-3.5 rounded-lg border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/30 text-sm text-emerald-900 dark:text-emerald-200 flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{statusNotice}</span>
          </div>
        )}

        {errorBanner && (
          <div
            role="alert"
            className="mt-6 p-3.5 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 text-sm text-amber-900 dark:text-amber-200 flex items-start gap-2.5"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorBanner}</span>
          </div>
        )}

        {authStatus && !authStatus.configured && (
          <div className="mt-6 p-4 rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#141417] space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#93560D] dark:text-[#E5AE52]">
              Azure App Registration Needed
            </p>
            <p className="text-xs text-stone-600 dark:text-[#A6A29A] leading-relaxed">
              Add <code className="font-mono text-[#141416] dark:text-[#F5F3EE]">MICROSOFT_CLIENT_ID</code>{' '}
              and <code className="font-mono text-[#141416] dark:text-[#F5F3EE]">MICROSOFT_CLIENT_SECRET</code>{' '}
              in <strong>Settings &gt; Secrets</strong>, and register this Web Redirect URI in
              Microsoft Entra ID:
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 px-3 py-2 rounded-lg bg-white dark:bg-[#0F0F11] border border-[#E2DFD7] dark:border-[#2B2B33] text-xs font-mono text-[#141416] dark:text-[#F5F3EE] overflow-x-auto">
                {effectiveCallbackUrl}
              </code>
              <button
                type="button"
                onClick={() => void handleCopyCallback()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#D1CCC1] dark:border-[#3E3E48] bg-white dark:bg-[#222228] hover:bg-[#EFECE6] dark:hover:bg-[#2B2B33] text-xs font-medium text-[#141416] dark:text-[#F5F3EE] shrink-0 cursor-pointer"
              >
                {copiedCallback ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy URI
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={connecting || (authStatus ? !authStatus.configured : false)}
            onClick={() => void handleConnectMicrosoft()}
            className="inline-flex items-center gap-3 px-5 py-2.5 rounded-lg border border-[#D1CCC1] dark:border-[#3E3E48] bg-white dark:bg-[#222228] hover:bg-[#EFECE6] dark:hover:bg-[#2B2B33] text-sm font-semibold text-[#141416] dark:text-[#F5F3EE] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <MicrosoftMark />
            <span>
              {connecting ? 'Waiting for Microsoft sign-in...' : 'Connect Microsoft 365'}
            </span>
          </button>
        </div>

        <p className="mt-5 text-xs text-stone-500 dark:text-[#A6A29A]">
          Tokens are stored strictly server-side in an encrypted HTTP-only session cookie. Every
          folder creation, email send, Teams post, or file deletion requires your confirmation first.
        </p>
      </div>
    );
  }

  // ============================================================================
  // Connected Microsoft 365 Workspace Shell (Matching Drive-Style Layout)
  // ============================================================================
  const sidebarItems: {
    id: M365Section;
    label: string;
    icon: typeof FolderOpen;
    count?: number;
  }[] = [
    { id: 'onedrive', label: 'OneDrive', icon: FolderOpen, count: files.length || undefined },
    {
      id: 'office',
      label: 'Word & Excel',
      icon: FileSpreadsheet,
      count: files.filter((f) => isExcelFile(f) || isWordFile(f)).length || undefined,
    },
    { id: 'outlook', label: 'Outlook Mail', icon: Mail },
    {
      id: 'teams',
      label: 'Teams Chat',
      icon: MessageSquare,
      count: teamsChats.length || undefined,
    },
  ];

  return (
    <div className="flex flex-col lg:flex-row gap-6 items-start">
      {/* Left Navigation Rail */}
      <aside className="w-full lg:w-64 shrink-0 space-y-5">
        <div className="relative">
          <button
            type="button"
            onClick={() => setNewMenuOpen((prev) => !prev)}
            className="w-full lg:w-auto inline-flex items-center justify-center gap-2.5 px-5 py-3 rounded-xl text-sm font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            New
          </button>

          {newMenuOpen && (
            <div className="absolute left-0 mt-2 w-60 rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#17171B] shadow-lg py-1.5 z-30">
              <button
                type="button"
                onClick={() => {
                  setNewMenuOpen(false);
                  setActiveSection('onedrive');
                  setShowNewFolderForm(true);
                }}
                className="w-full px-4 py-2.5 text-left text-sm text-[#141416] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#222228] flex items-center gap-2.5 cursor-pointer"
              >
                <FolderPlus className="w-4 h-4 text-[#93560D] dark:text-[#E5AE52]" />
                New OneDrive Folder
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewMenuOpen(false);
                  setActiveSection('outlook');
                }}
                className="w-full px-4 py-2.5 text-left text-sm text-[#141416] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#222228] flex items-center gap-2.5 cursor-pointer"
              >
                <Mail className="w-4 h-4 text-[#93560D] dark:text-[#E5AE52]" />
                Compose Outlook Email
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewMenuOpen(false);
                  setActiveSection('teams');
                }}
                className="w-full px-4 py-2.5 text-left text-sm text-[#141416] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#222228] flex items-center gap-2.5 cursor-pointer"
              >
                <MessageSquare className="w-4 h-4 text-[#93560D] dark:text-[#E5AE52]" />
                Open Teams Chat
              </button>
            </div>
          )}
        </div>

        <nav
          aria-label="Microsoft 365 sections"
          className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0"
        >
          {sidebarItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#EFECE6] dark:bg-[#222228] text-[#141416] dark:text-[#E5AE52] font-semibold'
                    : 'text-stone-600 dark:text-[#A6A29A] hover:bg-[#EFECE6]/70 dark:hover:bg-[#17171B] hover:text-[#141416] dark:hover:text-[#F5F3EE]'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  {item.label}
                </span>
                {item.count !== undefined && (
                  <span className="font-mono-tabular text-xs text-stone-500 dark:text-[#A6A29A]">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Connected Account Card */}
        <div className="p-4 rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#17171B] space-y-3">
          <div className="flex items-center gap-2">
            <MicrosoftMark className="w-4 h-4 shrink-0" />
            <span className="text-xs font-semibold text-[#141416] dark:text-[#F5F3EE]">
              Microsoft 365 Account
            </span>
          </div>
          <div className="space-y-0.5">
            <p className="text-xs font-medium text-[#141416] dark:text-[#F5F3EE] truncate">
              {authStatus.user?.displayName}
            </p>
            {authStatus.user?.email && (
              <p className="text-[11px] text-stone-500 dark:text-[#A6A29A] truncate">
                {authStatus.user.email}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => void handleDisconnect()}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#141417] hover:bg-[#EFECE6] dark:hover:bg-[#222228] text-xs font-medium text-[#141416] dark:text-[#F5F3EE] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Disconnect Microsoft 365
          </button>
        </div>
      </aside>

      {/* Main Canvas */}
      <div className="flex-1 min-w-0 w-full space-y-5">
        {statusNotice && (
          <div className="p-3.5 rounded-xl border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/30 text-sm text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              {statusNotice}
            </span>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              aria-label="Dismiss notice"
              className="p-1 rounded hover:bg-emerald-100 dark:hover:bg-emerald-900/50 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {errorBanner && (
          <div
            role="alert"
            className="p-3.5 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 text-sm text-amber-900 dark:text-amber-200 flex items-center justify-between gap-3"
          >
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              {errorBanner}
            </span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              aria-label="Dismiss alert"
              className="p-1 rounded hover:bg-amber-100 dark:hover:bg-amber-900/50 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* ================================================================ */}
        {/* SECTION: ONEDRIVE & WORD/EXCEL                                   */}
        {/* ================================================================ */}
        {(activeSection === 'onedrive' || activeSection === 'office') && (
          <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#141416] dark:text-[#F5F3EE]">
                  {activeSection === 'office' ? 'Word & Excel Documents' : 'OneDrive'}
                </h2>
                <p className="text-xs text-stone-500 dark:text-[#A6A29A] mt-0.5">
                  {activeSection === 'office'
                    ? 'Microsoft Word runbooks and Excel trackers stored in your OneDrive.'
                    : 'Browse church files, create folders, and launch documents in Microsoft 365 online.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadFiles(fileSearch)}
                  disabled={filesLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] text-xs font-medium text-[#141416] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#222228] cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${filesLoading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                <div className="inline-flex rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] p-0.5 bg-[#F6F5F1] dark:bg-[#0F0F11]">
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    aria-label="Grid view"
                    className={`p-1.5 rounded-md cursor-pointer ${
                      viewMode === 'grid'
                        ? 'bg-white dark:bg-[#222228] text-[#141416] dark:text-[#E5AE52] shadow-2xs'
                        : 'text-stone-500 dark:text-[#A6A29A]'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    aria-label="List view"
                    className={`p-1.5 rounded-md cursor-pointer ${
                      viewMode === 'list'
                        ? 'bg-white dark:bg-[#222228] text-[#141416] dark:text-[#E5AE52] shadow-2xs'
                        : 'text-stone-500 dark:text-[#A6A29A]'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Search & Type Filter */}
            <div className="flex flex-col md:flex-row gap-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void loadFiles(fileSearch);
                }}
                className="flex-1 flex gap-2"
              >
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={fileSearch}
                    onChange={(e) => setFileSearch(e.target.value)}
                    placeholder="Search OneDrive files and folders..."
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE] focus:outline-none focus:ring-2 focus:ring-[#B46E15] dark:focus:ring-[#D99B38]"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] cursor-pointer"
                >
                  Search
                </button>
              </form>

              {activeSection === 'onedrive' && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'folders', label: 'Folders' },
                      { id: 'excel', label: 'Excel' },
                      { id: 'word', label: 'Word' },
                      { id: 'pdf', label: 'PDF' },
                    ] as const
                  ).map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setFileFilter(chip.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer border ${
                        fileFilter === chip.id
                          ? 'border-[#B46E15] dark:border-[#D99B38] bg-[#EFECE6] dark:bg-[#222228] text-[#141416] dark:text-[#E5AE52]'
                          : 'border-[#E2DFD7] dark:border-[#2B2B33] text-stone-600 dark:text-[#A6A29A] hover:bg-[#F6F5F1] dark:hover:bg-[#1C1C21]'
                      }`}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Inline New Folder Form */}
            {showNewFolderForm && (
              <div className="p-4 rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#141417] flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="Folder name (e.g., Sunday Audio Runbooks)"
                  className="flex-1 px-3 py-2 text-sm rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE]"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!newFolderName.trim()}
                    onClick={requestCreateFolder}
                    className="px-4 py-2 rounded-lg text-xs font-semibold text-[#F5F3EE] bg-[#17171B] dark:bg-[#D99B38] dark:text-[#111113] disabled:opacity-50 cursor-pointer"
                  >
                    Create Folder
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewFolderForm(false);
                      setNewFolderName('');
                    }}
                    className="px-3 py-2 rounded-lg text-xs font-medium text-stone-600 dark:text-[#A6A29A] hover:bg-[#EFECE6] dark:hover:bg-[#222228] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Files Display */}
            {filesLoading ? (
              <div className="py-12 flex items-center justify-center gap-2 text-sm text-stone-500 dark:text-[#A6A29A]">
                <Loader2 className="w-4 h-4 animate-spin" />
                Loading OneDrive items...
              </div>
            ) : visibleFiles.length === 0 ? (
              <div className="py-12 text-center space-y-2 border border-dashed border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl">
                <FolderOpen className="w-7 h-7 mx-auto text-stone-400 dark:text-[#6E6B65]" />
                <p className="text-sm font-medium text-[#141416] dark:text-[#F5F3EE]">
                  No matching OneDrive files found
                </p>
                <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                  Try clearing your search filter or create a new folder to get started.
                </p>
              </div>
            ) : viewMode === 'grid' ? (
              <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {visibleFiles.map((item) => (
                  <div
                    key={item.id}
                    className="p-4 rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#1C1C21] flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-9 h-9 rounded-lg bg-white dark:bg-[#141417] border border-[#E2DFD7] dark:border-[#2B2B33] flex items-center justify-center shrink-0">
                        <M365FileIcon item={item} className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p
                          title={item.name}
                          className="text-sm font-semibold text-[#141416] dark:text-[#F5F3EE] truncate"
                        >
                          {item.name}
                        </p>
                        <p className="text-xs text-stone-500 dark:text-[#A6A29A] mt-0.5">
                          {formatM365TypeLabel(item)} · {formatShortDate(item.lastModifiedDateTime)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-[#E2DFD7] dark:border-[#2B2B33]">
                      <span className="text-[11px] font-mono text-stone-500 dark:text-[#A6A29A]">
                        {item.isFolder
                          ? `${item.childCount ?? 0} items`
                          : formatBytes(item.size)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {item.webUrl && (
                          <a
                            href={item.webUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-[#141416] dark:text-[#F5F3EE] bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] hover:bg-[#EFECE6] dark:hover:bg-[#222228]"
                          >
                            Open
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => requestDeleteFile(item)}
                          aria-label={`Delete ${item.name}`}
                          className="p-1.5 rounded-md text-stone-500 hover:text-red-700 dark:text-[#A6A29A] dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="overflow-x-auto border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F6F5F1] dark:bg-[#141417] text-stone-500 dark:text-[#A6A29A] border-b border-[#E2DFD7] dark:border-[#2B2B33]">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">Name</th>
                      <th className="py-2.5 px-4 font-semibold">Type</th>
                      <th className="py-2.5 px-4 font-semibold">Modified</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DFD7] dark:divide-[#2B2B33]">
                    {visibleFiles.map((item) => (
                      <tr
                        key={item.id}
                        className="hover:bg-[#F6F5F1]/70 dark:hover:bg-[#1C1C21]"
                      >
                        <td className="py-3 px-4 font-medium text-[#141416] dark:text-[#F5F3EE]">
                          <span className="inline-flex items-center gap-2.5">
                            <M365FileIcon item={item} />
                            <span className="truncate max-w-xs">{item.name}</span>
                          </span>
                        </td>
                        <td className="py-3 px-4 text-stone-500 dark:text-[#A6A29A]">
                          {formatM365TypeLabel(item)}
                        </td>
                        <td className="py-3 px-4 text-stone-500 dark:text-[#A6A29A]">
                          {formatShortDate(item.lastModifiedDateTime)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            {item.webUrl && (
                              <a
                                href={item.webUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[#93560D] dark:text-[#E5AE52] hover:underline font-medium"
                              >
                                Open
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => requestDeleteFile(item)}
                              aria-label={`Delete ${item.name}`}
                              className="p-1 text-stone-500 hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ================================================================ */}
        {/* SECTION: OUTLOOK MAIL                                            */}
        {/* ================================================================ */}
        {activeSection === 'outlook' && (
          <div className="grid xl:grid-cols-12 gap-5">
            {/* Inbox list */}
            <div className="xl:col-span-7 bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#141416] dark:text-[#F5F3EE]">
                    Outlook Mail
                  </h2>
                  <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                    Recent messages from your Microsoft 365 inbox.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadOutlook(mailQuery)}
                  disabled={mailLoading}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] text-xs font-medium text-[#141416] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#222228] cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${mailLoading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void loadOutlook(mailQuery);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={mailQuery}
                  onChange={(e) => setMailQuery(e.target.value)}
                  placeholder="Search Outlook messages..."
                  className="flex-1 px-3 py-2 text-sm rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE]"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-[#F5F3EE] bg-[#17171B] dark:bg-[#D99B38] dark:text-[#111113] cursor-pointer"
                >
                  Search
                </button>
              </form>

              {mailLoading ? (
                <div className="py-10 flex items-center justify-center gap-2 text-sm text-stone-500 dark:text-[#A6A29A]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading Outlook messages...
                </div>
              ) : mailMessages.length === 0 ? (
                <p className="py-8 text-center text-xs text-stone-500 dark:text-[#A6A29A]">
                  No Outlook messages matched your query.
                </p>
              ) : (
                <div className="divide-y divide-[#E2DFD7] dark:divide-[#2B2B33] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl">
                  {mailMessages.map((msg) => (
                    <div key={msg.id} className="p-3.5 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-[#141416] dark:text-[#F5F3EE] line-clamp-1">
                          {msg.subject}
                        </p>
                        <span className="text-[11px] font-mono text-stone-500 dark:text-[#A6A29A] shrink-0">
                          {formatShortDate(msg.receivedDateTime)}
                        </span>
                      </div>
                      <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                        {msg.fromName ? `${msg.fromName} <${msg.fromEmail}>` : msg.fromEmail}
                      </p>
                      <p className="text-xs text-stone-600 dark:text-[#C4C0B8] line-clamp-2">
                        {msg.bodyPreview}
                      </p>
                      <div className="flex items-center gap-3 pt-1">
                        {msg.fromEmail && (
                          <button
                            type="button"
                            onClick={() => {
                              setComposeTo(msg.fromEmail);
                              setComposeSubject(
                                msg.subject.startsWith('Re:') ? msg.subject : `Re: ${msg.subject}`
                              );
                            }}
                            className="text-xs font-medium text-[#93560D] dark:text-[#E5AE52] hover:underline cursor-pointer"
                          >
                            Reply
                          </button>
                        )}
                        {msg.webLink && (
                          <a
                            href={msg.webLink}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-stone-500 dark:text-[#A6A29A] hover:underline"
                          >
                            Open in Outlook
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Compose Outlook Email */}
            <div className="xl:col-span-5 bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-2xl p-5 space-y-4">
              <div>
                <h3 className="font-display text-lg font-bold text-[#141416] dark:text-[#F5F3EE]">
                  Send Outlook Follow-Up
                </h3>
                <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                  Sent directly from {authStatus.user?.email || 'your Microsoft 365 mailbox'}.
                </p>
              </div>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-stone-600 dark:text-[#A6A29A] mb-1">
                    Recipient Email
                  </label>
                  <input
                    type="email"
                    value={composeTo}
                    onChange={(e) => setComposeTo(e.target.value)}
                    placeholder="techdirector@church.org"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-600 dark:text-[#A6A29A] mb-1">
                    Subject
                  </label>
                  <input
                    type="text"
                    value={composeSubject}
                    onChange={(e) => setComposeSubject(e.target.value)}
                    placeholder="Sunday readiness recap & next steps"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-600 dark:text-[#A6A29A] mb-1">
                    Message
                  </label>
                  <textarea
                    rows={6}
                    value={composeBody}
                    onChange={(e) => setComposeBody(e.target.value)}
                    placeholder="Write your follow-up note..."
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE]"
                  />
                </div>
                <button
                  type="button"
                  disabled={!composeTo.trim() || !composeSubject.trim() || !composeBody.trim()}
                  onClick={requestSendOutlook}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold text-[#F5F3EE] bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113] disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  Review &amp; Send via Outlook
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* SECTION: MICROSOFT TEAMS CHAT                                    */}
        {/* ================================================================ */}
        {activeSection === 'teams' && (
          <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold text-[#141416] dark:text-[#F5F3EE]">
                  Microsoft Teams Chat
                </h2>
                <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                  Read church team threads and post confirmed pre-Sunday check-ins.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadTeams()}
                disabled={chatsLoading}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] text-xs font-medium text-[#141416] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#222228] cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${chatsLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            {teamsNotice && (
              <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                {teamsNotice}
              </div>
            )}

            <div className="grid md:grid-cols-12 gap-4">
              {/* Chat list */}
              <div className="md:col-span-4 border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl p-2 space-y-1 max-h-[420px] overflow-y-auto">
                {chatsLoading ? (
                  <div className="py-8 flex items-center justify-center gap-2 text-xs text-stone-500">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Loading chats...
                  </div>
                ) : teamsChats.length === 0 ? (
                  <p className="p-4 text-xs text-stone-500 dark:text-[#A6A29A]">
                    No Teams chats available for this account.
                  </p>
                ) : (
                  teamsChats.map((chat) => {
                    const active = selectedChat?.id === chat.id;
                    return (
                      <button
                        key={chat.id}
                        type="button"
                        onClick={() => {
                          setSelectedChat(chat);
                          void loadMessagesForChat(chat);
                        }}
                        className={`w-full text-left px-3 py-2.5 rounded-lg text-xs cursor-pointer ${
                          active
                            ? 'bg-[#EFECE6] dark:bg-[#222228] text-[#141416] dark:text-[#E5AE52] font-semibold'
                            : 'text-stone-600 dark:text-[#A6A29A] hover:bg-[#F6F5F1] dark:hover:bg-[#1C1C21]'
                        }`}
                      >
                        <span className="block truncate">{chat.topic}</span>
                        <span className="block text-[10px] opacity-75 mt-0.5">
                          {formatShortDate(chat.lastUpdatedDateTime)}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>

              {/* Active chat messages */}
              <div className="md:col-span-8 border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl p-4 flex flex-col justify-between min-h-[380px] gap-4">
                {!selectedChat ? (
                  <div className="flex-1 flex items-center justify-center text-xs text-stone-500 dark:text-[#A6A29A]">
                    Select a Teams chat on the left to view messages.
                  </div>
                ) : (
                  <>
                    <div className="space-y-3 overflow-y-auto max-h-[280px] pr-1">
                      <div className="flex items-center justify-between pb-2 border-b border-[#E2DFD7] dark:border-[#2B2B33]">
                        <h3 className="text-sm font-semibold text-[#141416] dark:text-[#F5F3EE] truncate">
                          {selectedChat.topic}
                        </h3>
                        {selectedChat.webUrl && (
                          <a
                            href={selectedChat.webUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-[#93560D] dark:text-[#E5AE52] hover:underline shrink-0"
                          >
                            Open in Teams
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>

                      {chatMessagesLoading ? (
                        <div className="py-8 flex items-center justify-center gap-2 text-xs text-stone-500">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Loading messages...
                        </div>
                      ) : chatMessages.length === 0 ? (
                        <p className="py-6 text-xs text-stone-500 dark:text-[#A6A29A]">
                          No recent messages in this chat.
                        </p>
                      ) : (
                        chatMessages.map((msg) => (
                          <div
                            key={msg.id}
                            className="p-3 rounded-lg bg-[#F6F5F1] dark:bg-[#1C1C21] border border-[#E2DFD7] dark:border-[#2B2B33] space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px] text-stone-500 dark:text-[#A6A29A]">
                              <span className="font-semibold text-[#141416] dark:text-[#F5F3EE]">
                                {msg.senderName}
                              </span>
                              <span>{formatShortDate(msg.createdDateTime)}</span>
                            </div>
                            <p className="text-xs text-[#141416] dark:text-[#D4D0C8] whitespace-pre-wrap">
                              {msg.text}
                            </p>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="flex gap-2 pt-2 border-t border-[#E2DFD7] dark:border-[#2B2B33]">
                      <input
                        type="text"
                        value={chatDraft}
                        onChange={(e) => setChatDraft(e.target.value)}
                        placeholder={`Message ${selectedChat.topic}...`}
                        className="flex-1 px-3 py-2 text-sm rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE]"
                      />
                      <button
                        type="button"
                        disabled={!chatDraft.trim()}
                        onClick={requestSendTeamsMessage}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-[#F5F3EE] bg-[#17171B] dark:bg-[#D99B38] dark:text-[#111113] disabled:opacity-50 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Send
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Explicit Confirmation Modal */}
      {pendingAction && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#17171B] p-6 space-y-5 shadow-2xl">
            <div className="space-y-1.5">
              <h3 className="font-display text-lg font-bold text-[#141416] dark:text-[#F5F3EE]">
                {pendingAction.title}
              </h3>
              <p className="text-xs text-stone-600 dark:text-[#A6A29A] leading-relaxed">
                {pendingAction.description}
              </p>
            </div>

            <dl className="rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#141417] p-3.5 space-y-2 text-xs">
              {pendingAction.details.map((row) => (
                <div key={row.label} className="flex flex-col gap-0.5">
                  <dt className="text-stone-500 dark:text-[#A6A29A] font-medium">{row.label}</dt>
                  <dd className="text-[#141416] dark:text-[#F5F3EE] break-words">{row.value}</dd>
                </div>
              ))}
            </dl>

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setPendingAction(null)}
                className="px-4 py-2 rounded-lg text-xs font-medium text-stone-600 dark:text-[#A6A29A] hover:bg-[#EFECE6] dark:hover:bg-[#222228] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => void executePendingConfirmation()}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                  pendingAction.destructive
                    ? 'bg-red-700 hover:bg-red-800 text-white'
                    : 'bg-[#17171B] hover:bg-[#282830] text-[#F5F3EE] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] dark:text-[#111113]'
                }`}
              >
                {confirmBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {pendingAction.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

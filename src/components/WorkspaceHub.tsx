import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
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
  Mail,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { FIREBASE_PROJECT_ID } from '../lib/firebase';
import {
  appendSheetRow,
  appendTextToGoogleDoc,
  createChatSpace,
  createDriveFolder,
  createGoogleDoc,
  createSpreadsheet,
  deleteChatMessage,
  deleteSavedWorkspaceFile,
  fetchLoggedEmails,
  fetchSavedWorkspaceFiles,
  getGoogleDoc,
  getSpreadsheetMetadata,
  GOOGLE_MIME,
  GoogleChatConfigError,
  listChatMessages,
  listChatSpaces,
  listDriveFiles,
  listGmailMessages,
  logSentEmail,
  openGooglePicker,
  readSheetValues,
  saveWorkspaceFile,
  sendChatMessage,
  sendGmailMessage,
  trashDriveFile,
  WorkspaceAuthError,
  type DriveFileItem,
  type GmailMessageSummary,
  type GoogleChatMessage,
  type GoogleChatSpace,
  type GoogleDocDetail,
  type LoggedEmailFollowUp,
  type SavedWorkspaceFile,
  type SpreadsheetMetadata,
} from '../lib/workspaceApi';
import { Microsoft365Workspace, MicrosoftMark } from './Microsoft365Workspace';

type WorkspaceSuite = 'google' | 'microsoft';
type WorkspaceSection = 'drive' | 'pinned' | 'sheets' | 'docs' | 'gmail' | 'chat';
type DriveTypeFilter = 'all' | 'folders' | 'sheets' | 'docs' | 'pdf';
type DriveViewMode = 'grid' | 'list';

const INCLUDE_M365_STORAGE_KEY = 'linecheck_include_m365';
const ACTIVE_SUITE_STORAGE_KEY = 'linecheck_active_workspace_suite';

interface PendingConfirmation {
  title: string;
  description: string;
  details: { label: string; value: string }[];
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void>;
}

interface WorkspaceHubProps {
  suggestedClientTags?: string[];
}

function GoogleMark() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.81-.07-1.6-.21-2.36H12v4.48h6.44a5.51 5.51 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.73z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.29v3.1A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.3a7.18 7.18 0 0 1 0-4.6V6.6H1.29a12 12 0 0 0 0 10.8l3.99-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.6l3.99 3.1c.95-2.84 3.6-4.95 6.72-4.95z"
      />
    </svg>
  );
}

function formatMimeLabel(mimeType: string): string {
  if (mimeType === GOOGLE_MIME.FOLDER) return 'Folder';
  if (mimeType === GOOGLE_MIME.SPREADSHEET) return 'Google Sheet';
  if (mimeType === GOOGLE_MIME.DOCUMENT) return 'Google Doc';
  if (mimeType === 'application/pdf') return 'PDF';
  if (mimeType.includes('presentation')) return 'Google Slides';
  if (mimeType.includes('image/')) return 'Image';
  return 'Drive File';
}

function DriveFileIcon({ mimeType, className = 'w-4 h-4' }: { mimeType: string; className?: string }) {
  if (mimeType === GOOGLE_MIME.FOLDER) {
    return <Folder className={`${className} text-[#B46E15] dark:text-[#E5AE52]`} aria-hidden="true" />;
  }
  if (mimeType === GOOGLE_MIME.SPREADSHEET) {
    return <FileSpreadsheet className={`${className} text-emerald-700 dark:text-emerald-400`} aria-hidden="true" />;
  }
  if (mimeType === GOOGLE_MIME.DOCUMENT) {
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

function extractEmailAddress(fromHeader: string): string {
  const angleMatch = fromHeader.match(/<([^>]+)>/);
  if (angleMatch?.[1]) return angleMatch[1].trim();
  return fromHeader.trim();
}

export function WorkspaceHub({ suggestedClientTags = [] }: WorkspaceHubProps) {
  const {
    user,
    signingIn,
    authError,
    workspaceToken,
    connectGoogleWorkspace,
    clearWorkspaceToken,
  } = useAuth();

  const [includeMicrosoft365, setIncludeMicrosoft365] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(INCLUDE_M365_STORAGE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [activeSuite, setActiveSuite] = useState<WorkspaceSuite>(() => {
    try {
      const includeSaved = window.localStorage.getItem(INCLUDE_M365_STORAGE_KEY);
      if (includeSaved === 'false') return 'google';
      const savedSuite = window.localStorage.getItem(ACTIVE_SUITE_STORAGE_KEY);
      return savedSuite === 'microsoft' ? 'microsoft' : 'google';
    } catch {
      return 'google';
    }
  });
  const [m365Connected, setM365Connected] = useState(false);

  const handleToggleIncludeMicrosoft365 = () => {
    setIncludeMicrosoft365((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(INCLUDE_M365_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      if (!next) {
        setActiveSuite('google');
        try {
          window.localStorage.setItem(ACTIVE_SUITE_STORAGE_KEY, 'google');
        } catch {
          // Ignore storage errors
        }
      } else {
        setActiveSuite('microsoft');
        try {
          window.localStorage.setItem(ACTIVE_SUITE_STORAGE_KEY, 'microsoft');
        } catch {
          // Ignore storage errors
        }
      }
      return next;
    });
  };

  const handleSelectSuite = (suite: WorkspaceSuite) => {
    setActiveSuite(suite);
    try {
      window.localStorage.setItem(ACTIVE_SUITE_STORAGE_KEY, suite);
    } catch {
      // Ignore storage errors
    }
  };

  const [activeSection, setActiveSection] = useState<WorkspaceSection>('drive');
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [needsReauth, setNeedsReauth] = useState(false);

  // Explicit confirmation modal state (required before any write/send/trash call)
  const [pendingAction, setPendingAction] = useState<PendingConfirmation | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Client tag used when pinning files or logging sent emails
  const [clientTag, setClientTag] = useState('General');
  const [customTagInput, setCustomTagInput] = useState('');
  const [pinnedFilterTag, setPinnedFilterTag] = useState('All');

  // Persisted pinned files & sent follow-up logs
  const [savedFiles, setSavedFiles] = useState<SavedWorkspaceFile[]>([]);
  const [savedFilesLoading, setSavedFilesLoading] = useState(false);
  const [loggedEmails, setLoggedEmails] = useState<LoggedEmailFollowUp[]>([]);
  const [loggedEmailsLoading, setLoggedEmailsLoading] = useState(false);

  // Drive state (Google Drive-style view + filters)
  const [driveSearch, setDriveSearch] = useState('');
  const [driveTypeFilter, setDriveTypeFilter] = useState<DriveTypeFilter>('all');
  const [driveViewMode, setDriveViewMode] = useState<DriveViewMode>('grid');
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [driveLoading, setDriveLoading] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [showNewFolderForm, setShowNewFolderForm] = useState(false);
  const [pickerOpening, setPickerOpening] = useState(false);

  // Sheets state
  const [recentSheets, setRecentSheets] = useState<DriveFileItem[]>([]);
  const [selectedSheetId, setSelectedSheetId] = useState('');
  const [sheetMeta, setSheetMeta] = useState<SpreadsheetMetadata | null>(null);
  const [activeSheetTab, setActiveSheetTab] = useState('');
  const [sheetRows, setSheetRows] = useState<string[][]>([]);
  const [sheetsLoading, setSheetsLoading] = useState(false);
  const [appendCellValues, setAppendCellValues] = useState<string[]>([]);
  const [rawAppendLine, setRawAppendLine] = useState('');
  const [showNewSheetForm, setShowNewSheetForm] = useState(false);
  const [newSheetTitle, setNewSheetTitle] = useState('');
  const [newSheetTabName, setNewSheetTabName] = useState('Tracker');
  const [newSheetHeaders, setNewSheetHeaders] = useState(
    'Date, Campus, System, Owner, Status, Notes'
  );

  // Docs state
  const [recentDocs, setRecentDocs] = useState<DriveFileItem[]>([]);
  const [selectedDocId, setSelectedDocId] = useState('');
  const [docDetail, setDocDetail] = useState<GoogleDocDetail | null>(null);
  const [docsLoading, setDocsLoading] = useState(false);
  const [appendDocText, setAppendDocText] = useState('');
  const [showNewDocForm, setShowNewDocForm] = useState(false);
  const [newDocTitle, setNewDocTitle] = useState('');
  const [newDocBody, setNewDocBody] = useState('');

  // Gmail state
  const [gmailQuery, setGmailQuery] = useState('');
  const [gmailMessages, setGmailMessages] = useState<GmailMessageSummary[]>([]);
  const [gmailLoading, setGmailLoading] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');

  // Google Chat state
  const [chatSpaces, setChatSpaces] = useState<GoogleChatSpace[]>([]);
  const [selectedChatSpace, setSelectedChatSpace] = useState<GoogleChatSpace | null>(null);
  const [chatMessages, setChatMessages] = useState<GoogleChatMessage[]>([]);
  const [chatSpacesLoading, setChatSpacesLoading] = useState(false);
  const [chatMessagesLoading, setChatMessagesLoading] = useState(false);
  const [chatConfigError, setChatConfigError] = useState<string | null>(null);
  const [chatMessageDraft, setChatMessageDraft] = useState('');
  const [showNewChatSpaceForm, setShowNewChatSpaceForm] = useState(false);
  const [newChatSpaceName, setNewChatSpaceName] = useState('');
  const [newChatSpaceDesc, setNewChatSpaceDesc] = useState('');

  const effectiveClientTag = customTagInput.trim() || clientTag;

  const clientTagOptions = useMemo(() => {
    const base = new Set<string>(['General', ...suggestedClientTags.filter(Boolean)]);
    savedFiles.forEach((f) => base.add(f.clientTag));
    return Array.from(base);
  }, [suggestedClientTags, savedFiles]);

  const pinnedDriveIds = useMemo(
    () => new Set(savedFiles.map((file) => file.driveFileId)),
    [savedFiles]
  );

  const filteredDriveFiles = useMemo(() => {
    if (driveTypeFilter === 'all') return driveFiles;
    return driveFiles.filter((file) => {
      if (driveTypeFilter === 'folders') return file.mimeType === GOOGLE_MIME.FOLDER;
      if (driveTypeFilter === 'sheets') return file.mimeType === GOOGLE_MIME.SPREADSHEET;
      if (driveTypeFilter === 'docs') return file.mimeType === GOOGLE_MIME.DOCUMENT;
      if (driveTypeFilter === 'pdf') return file.mimeType === 'application/pdf';
      return true;
    });
  }, [driveFiles, driveTypeFilter]);

  const filteredPinnedFiles = useMemo(() => {
    if (pinnedFilterTag === 'All') return savedFiles;
    return savedFiles.filter((item) => item.clientTag === pinnedFilterTag);
  }, [savedFiles, pinnedFilterTag]);

  const handleWorkspaceError = useCallback(
    (err: unknown, fallbackMessage: string) => {
      if (err instanceof GoogleChatConfigError) {
        setChatConfigError(err.message);
        return;
      }
      if (err instanceof WorkspaceAuthError) {
        setNeedsReauth(true);
        setErrorBanner(err.message);
        if (err.status === 401) {
          clearWorkspaceToken();
        }
        return;
      }
      setErrorBanner(err instanceof Error ? err.message : fallbackMessage);
    },
    [clearWorkspaceToken]
  );

  const loadPersistedRecords = useCallback(async () => {
    if (!user) {
      setSavedFiles([]);
      setLoggedEmails([]);
      return;
    }

    setSavedFilesLoading(true);
    setLoggedEmailsLoading(true);
    try {
      const [files, emails] = await Promise.all([
        fetchSavedWorkspaceFiles(),
        fetchLoggedEmails(),
      ]);
      setSavedFiles(files);
      setLoggedEmails(emails);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Unable to load saved Workspace records.'
      );
    } finally {
      setSavedFilesLoading(false);
      setLoggedEmailsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadPersistedRecords();
  }, [loadPersistedRecords]);

  const loadDriveFiles = useCallback(
    async (searchTerm = driveSearch) => {
      if (!workspaceToken) return;
      setDriveLoading(true);
      setErrorBanner(null);
      try {
        const files = await listDriveFiles(workspaceToken, {
          search: searchTerm,
          pageSize: 30,
        });
        setDriveFiles(files);
        setNeedsReauth(false);
      } catch (err) {
        handleWorkspaceError(err, 'Unable to load Google Drive files.');
      } finally {
        setDriveLoading(false);
      }
    },
    [workspaceToken, driveSearch, handleWorkspaceError]
  );

  const loadSheetContent = useCallback(
    async (spreadsheetId: string, preferredTab?: string) => {
      if (!workspaceToken || !spreadsheetId) return;
      setSheetsLoading(true);
      setErrorBanner(null);
      try {
        const meta = await getSpreadsheetMetadata(workspaceToken, spreadsheetId);
        setSheetMeta(meta);
        const tabToRead =
          preferredTab && meta.sheets.some((s) => s.title === preferredTab)
            ? preferredTab
            : meta.sheets[0]?.title ?? '';
        setActiveSheetTab(tabToRead);

        if (tabToRead) {
          const rows = await readSheetValues(workspaceToken, spreadsheetId, tabToRead);
          setSheetRows(rows);
          const headerLen = rows[0]?.length ?? 0;
          setAppendCellValues(headerLen > 0 ? Array(headerLen).fill('') : []);
        } else {
          setSheetRows([]);
          setAppendCellValues([]);
        }
        setNeedsReauth(false);
      } catch (err) {
        handleWorkspaceError(err, 'Unable to load spreadsheet details.');
      } finally {
        setSheetsLoading(false);
      }
    },
    [workspaceToken, handleWorkspaceError]
  );

  const loadRecentSheets = useCallback(async () => {
    if (!workspaceToken) return;
    setSheetsLoading(true);
    setErrorBanner(null);
    try {
      const sheets = await listDriveFiles(workspaceToken, {
        mimeType: GOOGLE_MIME.SPREADSHEET,
        pageSize: 15,
      });
      setRecentSheets(sheets);
      setNeedsReauth(false);
    } catch (err) {
      handleWorkspaceError(err, 'Unable to load Google Spreadsheets.');
    } finally {
      setSheetsLoading(false);
    }
  }, [workspaceToken, handleWorkspaceError]);

  const loadDocContent = useCallback(
    async (documentId: string) => {
      if (!workspaceToken || !documentId) return;
      setDocsLoading(true);
      setErrorBanner(null);
      try {
        const detail = await getGoogleDoc(workspaceToken, documentId);
        setDocDetail(detail);
        setNeedsReauth(false);
      } catch (err) {
        handleWorkspaceError(err, 'Unable to load Google Document.');
      } finally {
        setDocsLoading(false);
      }
    },
    [workspaceToken, handleWorkspaceError]
  );

  const loadRecentDocs = useCallback(async () => {
    if (!workspaceToken) return;
    setDocsLoading(true);
    setErrorBanner(null);
    try {
      const docs = await listDriveFiles(workspaceToken, {
        mimeType: GOOGLE_MIME.DOCUMENT,
        pageSize: 15,
      });
      setRecentDocs(docs);
      setNeedsReauth(false);
    } catch (err) {
      handleWorkspaceError(err, 'Unable to load Google Docs.');
    } finally {
      setDocsLoading(false);
    }
  }, [workspaceToken, handleWorkspaceError]);

  const loadGmailInbox = useCallback(
    async (query = gmailQuery) => {
      if (!workspaceToken) return;
      setGmailLoading(true);
      setErrorBanner(null);
      try {
        const messages = await listGmailMessages(workspaceToken, query, 12);
        setGmailMessages(messages);
        setNeedsReauth(false);
      } catch (err) {
        handleWorkspaceError(err, 'Unable to load Gmail messages.');
      } finally {
        setGmailLoading(false);
      }
    },
    [workspaceToken, gmailQuery, handleWorkspaceError]
  );

  const loadChatMessagesForSpace = useCallback(
    async (space: GoogleChatSpace) => {
      if (!workspaceToken) return;
      setChatMessagesLoading(true);
      setErrorBanner(null);
      setChatConfigError(null);
      try {
        const msgs = await listChatMessages(workspaceToken, space.name, 30);
        setChatMessages(msgs);
        setNeedsReauth(false);
      } catch (err) {
        handleWorkspaceError(err, 'Unable to load Google Chat messages.');
      } finally {
        setChatMessagesLoading(false);
      }
    },
    [workspaceToken, handleWorkspaceError]
  );

  const loadChatSpaces = useCallback(async () => {
    if (!workspaceToken) return;
    setChatSpacesLoading(true);
    setErrorBanner(null);
    setChatConfigError(null);
    try {
      const spaces = await listChatSpaces(workspaceToken, 30);
      setChatSpaces(spaces);
      setNeedsReauth(false);
      if (spaces.length > 0) {
        const current =
          selectedChatSpace && spaces.find((s) => s.name === selectedChatSpace.name);
        const nextSpace = current ?? spaces[0];
        setSelectedChatSpace(nextSpace);
        await loadChatMessagesForSpace(nextSpace);
      } else {
        setSelectedChatSpace(null);
        setChatMessages([]);
      }
    } catch (err) {
      handleWorkspaceError(err, 'Unable to load Google Chat spaces.');
    } finally {
      setChatSpacesLoading(false);
    }
  }, [workspaceToken, selectedChatSpace, loadChatMessagesForSpace, handleWorkspaceError]);

  useEffect(() => {
    if (!workspaceToken) return;
    if (activeSection === 'drive') {
      void loadDriveFiles('');
    } else if (activeSection === 'sheets') {
      void loadRecentSheets();
    } else if (activeSection === 'docs') {
      void loadRecentDocs();
    } else if (activeSection === 'gmail') {
      void loadGmailInbox('');
    } else if (activeSection === 'chat') {
      void loadChatSpaces();
    }
  }, [workspaceToken, activeSection]); // eslint-disable-line react-hooks/exhaustive-deps

  const handlePinFile = async (params: {
    driveFileId: string;
    name: string;
    mimeType: string;
    webViewLink?: string | null;
    source: 'picker' | 'drive' | 'sheets' | 'docs';
  }) => {
    setErrorBanner(null);
    try {
      const saved = await saveWorkspaceFile({
        clientTag: effectiveClientTag,
        driveFileId: params.driveFileId,
        name: params.name,
        mimeType: params.mimeType,
        webViewLink: params.webViewLink ?? null,
        source: params.source,
      });
      setSavedFiles((prev) => {
        const filtered = prev.filter((item) => item.id !== saved.id);
        return [saved, ...filtered];
      });
      setStatusNotice(`Pinned "${saved.name}" under ${saved.clientTag}.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not pin file.');
    }
  };

  const handleUnpinFile = async (record: SavedWorkspaceFile) => {
    setErrorBanner(null);
    try {
      await deleteSavedWorkspaceFile(record.id);
      setSavedFiles((prev) => prev.filter((item) => item.id !== record.id));
      setStatusNotice(`Removed "${record.name}" from pinned LineCheck files.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not unpin file.');
    }
  };

  const handleLaunchPicker = async (mode: 'all' | 'spreadsheets' | 'documents') => {
    if (!workspaceToken) return;
    setNewMenuOpen(false);
    setPickerOpening(true);
    setErrorBanner(null);
    try {
      const picked = await openGooglePicker(workspaceToken, mode);
      if (!picked || !picked.id) return;

      await handlePinFile({
        driveFileId: picked.id,
        name: picked.name,
        mimeType: picked.mimeType,
        webViewLink: picked.url,
        source: 'picker',
      });

      if (picked.mimeType === GOOGLE_MIME.SPREADSHEET) {
        setActiveSection('sheets');
        setSelectedSheetId(picked.id);
        await loadSheetContent(picked.id);
      } else if (picked.mimeType === GOOGLE_MIME.DOCUMENT) {
        setActiveSection('docs');
        setSelectedDocId(picked.id);
        await loadDocContent(picked.id);
      }
    } catch (err) {
      handleWorkspaceError(err, 'Unable to open Google Picker.');
    } finally {
      setPickerOpening(false);
    }
  };

  const handleInspectFile = async (file: { id: string; mimeType: string }) => {
    if (file.mimeType === GOOGLE_MIME.SPREADSHEET) {
      setActiveSection('sheets');
      setSelectedSheetId(file.id);
      await loadSheetContent(file.id);
    } else if (file.mimeType === GOOGLE_MIME.DOCUMENT) {
      setActiveSection('docs');
      setSelectedDocId(file.id);
      await loadDocContent(file.id);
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
      handleWorkspaceError(err, 'The requested Google Workspace action failed.');
    } finally {
      setConfirmBusy(false);
    }
  };

  const requestCreateFolder = () => {
    const trimmed = newFolderName.trim();
    if (!trimmed || !workspaceToken) return;
    setPendingAction({
      title: 'Create folder in Google Drive',
      description: 'This will create a new folder in your Google Drive.',
      details: [{ label: 'Folder Name', value: trimmed }],
      confirmLabel: 'Create Folder',
      onConfirm: async () => {
        const created = await createDriveFolder(workspaceToken, trimmed);
        setNewFolderName('');
        setShowNewFolderForm(false);
        setStatusNotice(`Created folder "${created.name}" in Google Drive.`);
        await loadDriveFiles(driveSearch);
      },
    });
  };

  const requestTrashDriveFile = (file: DriveFileItem) => {
    if (!workspaceToken) return;
    setPendingAction({
      title: 'Move Drive file to Trash',
      description:
        'This moves the selected file to your Google Drive Trash. You can restore it from Drive Trash for 30 days.',
      details: [
        { label: 'File Name', value: file.name },
        { label: 'File Type', value: formatMimeLabel(file.mimeType) },
      ],
      confirmLabel: 'Move to Trash',
      destructive: true,
      onConfirm: async () => {
        await trashDriveFile(workspaceToken, file.id);
        setDriveFiles((prev) => prev.filter((item) => item.id !== file.id));
        setStatusNotice(`Moved "${file.name}" to Google Drive Trash.`);
      },
    });
  };

  const requestCreateSpreadsheet = () => {
    const title = newSheetTitle.trim();
    const tabName = newSheetTabName.trim() || 'Tracker';
    const headers = newSheetHeaders
      .split(',')
      .map((h) => h.trim())
      .filter(Boolean);
    if (!title || !workspaceToken) return;

    setPendingAction({
      title: 'Create new Google Spreadsheet',
      description:
        'This will create a new Google Sheet in your Google Drive and pin it to LineCheck.',
      details: [
        { label: 'Spreadsheet Title', value: title },
        { label: 'Initial Tab', value: tabName },
        { label: 'Header Columns', value: headers.join(', ') || '(Blank)' },
      ],
      confirmLabel: 'Create Spreadsheet',
      onConfirm: async () => {
        const created = await createSpreadsheet(workspaceToken, title, tabName, headers);
        setNewSheetTitle('');
        setShowNewSheetForm(false);
        setSelectedSheetId(created.spreadsheetId);
        await handlePinFile({
          driveFileId: created.spreadsheetId,
          name: created.title,
          mimeType: GOOGLE_MIME.SPREADSHEET,
          webViewLink: created.spreadsheetUrl,
          source: 'sheets',
        });
        await loadRecentSheets();
        await loadSheetContent(created.spreadsheetId, tabName);
        setStatusNotice(`Created Google Sheet "${created.title}".`);
      },
    });
  };

  const requestAppendSheetRow = () => {
    if (!workspaceToken || !sheetMeta || !activeSheetTab) return;
    const values =
      sheetRows.length > 0 && appendCellValues.length > 0
        ? appendCellValues.map((v) => v.trim())
        : rawAppendLine
            .split(',')
            .map((v) => v.trim())
            .filter((v, _idx, arr) => v.length > 0 || arr.length > 1);

    if (!values.some(Boolean)) return;

    setPendingAction({
      title: 'Append row to Google Sheet',
      description: 'This will insert a new row at the bottom of the selected tab.',
      details: [
        { label: 'Spreadsheet', value: sheetMeta.title },
        { label: 'Tab', value: activeSheetTab },
        { label: 'Row Values', value: values.join(' | ') },
      ],
      confirmLabel: 'Append Row',
      onConfirm: async () => {
        await appendSheetRow(workspaceToken, sheetMeta.spreadsheetId, activeSheetTab, values);
        setAppendCellValues(values.map(() => ''));
        setRawAppendLine('');
        await loadSheetContent(sheetMeta.spreadsheetId, activeSheetTab);
        setStatusNotice(`Appended row to "${sheetMeta.title}" (${activeSheetTab}).`);
      },
    });
  };

  const requestCreateDoc = () => {
    const title = newDocTitle.trim();
    if (!title || !workspaceToken) return;
    const starterBody = newDocBody.trim();

    setPendingAction({
      title: 'Create new Google Document',
      description:
        'This will create a new Google Doc in your Google Drive and pin it to LineCheck.',
      details: [
        { label: 'Document Title', value: title },
        {
          label: 'Initial Content',
          value: starterBody
            ? `${starterBody.slice(0, 140)}${starterBody.length > 140 ? '…' : ''}`
            : '(Blank document)',
        },
      ],
      confirmLabel: 'Create Document',
      onConfirm: async () => {
        const created = await createGoogleDoc(workspaceToken, title, starterBody);
        setNewDocTitle('');
        setNewDocBody('');
        setShowNewDocForm(false);
        setSelectedDocId(created.documentId);
        setDocDetail(created);
        await handlePinFile({
          driveFileId: created.documentId,
          name: created.title,
          mimeType: GOOGLE_MIME.DOCUMENT,
          webViewLink: created.webViewLink,
          source: 'docs',
        });
        await loadRecentDocs();
        setStatusNotice(`Created Google Doc "${created.title}".`);
      },
    });
  };

  const requestAppendDocText = () => {
    const text = appendDocText.trim();
    if (!text || !docDetail || !workspaceToken) return;

    setPendingAction({
      title: 'Append text to Google Document',
      description: 'This will append your note to the end of the selected Google Doc.',
      details: [
        { label: 'Document', value: docDetail.title },
        {
          label: 'Text to Append',
          value: `${text.slice(0, 180)}${text.length > 180 ? '…' : ''}`,
        },
      ],
      confirmLabel: 'Append Text',
      onConfirm: async () => {
        const updated = await appendTextToGoogleDoc(
          workspaceToken,
          docDetail.documentId,
          text
        );
        setDocDetail(updated);
        setAppendDocText('');
        setStatusNotice(`Appended notes to "${updated.title}".`);
      },
    });
  };

  const requestSendEmail = () => {
    const to = composeTo.trim();
    const subject = composeSubject.trim();
    const body = composeBody.trim();
    if (!to || !subject || !body || !workspaceToken) return;

    setPendingAction({
      title: 'Send email via Gmail',
      description:
        'Please confirm the recipient and message below. This sends a real email from your connected Gmail account.',
      details: [
        { label: 'From Account', value: user?.email ?? 'Connected Gmail account' },
        { label: 'To', value: to },
        { label: 'Subject', value: subject },
        { label: 'Client Tag', value: effectiveClientTag },
        {
          label: 'Body Preview',
          value: `${body.slice(0, 220)}${body.length > 220 ? '…' : ''}`,
        },
      ],
      confirmLabel: 'Send Email',
      onConfirm: async () => {
        const sent = await sendGmailMessage(workspaceToken, { to, subject, body });
        try {
          const logged = await logSentEmail({
            clientTag: effectiveClientTag,
            recipientEmail: to,
            subject,
            gmailMessageId: sent.id,
            gmailThreadId: sent.threadId,
          });
          setLoggedEmails((prev) => [logged, ...prev]);
        } catch {
          // Keep UI resilient if follow-up history log fails after Gmail send
        }
        setComposeTo('');
        setComposeSubject('');
        setComposeBody('');
        setStatusNotice(`Email sent to ${to} via Gmail.`);
        await loadGmailInbox(gmailQuery);
      },
    });
  };

  const requestCreateChatSpace = () => {
    const displayName = newChatSpaceName.trim();
    const description = newChatSpaceDesc.trim();
    if (!displayName || !workspaceToken) return;

    setPendingAction({
      title: 'Create Google Chat Space',
      description:
        'This creates a new space in Google Chat under your connected Google Workspace account.',
      details: [
        { label: 'Space Name', value: displayName },
        { label: 'Description', value: description || '(None)' },
      ],
      confirmLabel: 'Create Space',
      onConfirm: async () => {
        const created = await createChatSpace(workspaceToken, displayName, description);
        setNewChatSpaceName('');
        setNewChatSpaceDesc('');
        setShowNewChatSpaceForm(false);
        setSelectedChatSpace(created);
        setStatusNotice(`Created Google Chat space "${created.displayName ?? displayName}".`);
        await loadChatSpaces();
      },
    });
  };

  const requestSendChatMessage = () => {
    const text = chatMessageDraft.trim();
    if (!text || !selectedChatSpace || !workspaceToken) return;

    const spaceLabel = selectedChatSpace.displayName || selectedChatSpace.name;
    setPendingAction({
      title: 'Send Google Chat Message',
      description:
        'Please review the target space and message below. This posts a real message to Google Chat.',
      details: [
        { label: 'Google Chat Space', value: spaceLabel },
        {
          label: 'Message Preview',
          value: `${text.slice(0, 240)}${text.length > 240 ? '…' : ''}`,
        },
      ],
      confirmLabel: 'Send Message',
      onConfirm: async () => {
        await sendChatMessage(workspaceToken, selectedChatSpace.name, text);
        setChatMessageDraft('');
        setStatusNotice(`Message posted to "${spaceLabel}" in Google Chat.`);
        await loadChatMessagesForSpace(selectedChatSpace);
      },
    });
  };

  const requestDeleteChatMessage = (msg: GoogleChatMessage) => {
    if (!workspaceToken || !selectedChatSpace) return;
    const preview = (msg.text || msg.formattedText || '(Empty message)').trim();

    setPendingAction({
      title: 'Delete Google Chat Message',
      description:
        'This permanently deletes the selected message from Google Chat. This action cannot be undone.',
      details: [
        { label: 'Space', value: selectedChatSpace.displayName || selectedChatSpace.name },
        {
          label: 'Message',
          value: `${preview.slice(0, 180)}${preview.length > 180 ? '…' : ''}`,
        },
      ],
      confirmLabel: 'Delete Message',
      destructive: true,
      onConfirm: async () => {
        await deleteChatMessage(workspaceToken, msg.name);
        setChatMessages((prev) => prev.filter((item) => item.name !== msg.name));
        setStatusNotice('Message deleted from Google Chat.');
      },
    });
  };

  const effectiveSuite: WorkspaceSuite = includeMicrosoft365 ? activeSuite : 'google';

  const suiteControlBar = (
    <div className="mb-5 bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-4">
      <div className="flex flex-wrap items-center gap-3">
        {includeMicrosoft365 ? (
          <div
            role="tablist"
            aria-label="Productivity suite"
            className="inline-flex items-center p-1 rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#0F0F11]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={effectiveSuite === 'google'}
              onClick={() => handleSelectSuite('google')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                effectiveSuite === 'google'
                  ? 'bg-white dark:bg-[#222228] text-[#141416] dark:text-[#F5F3EE] shadow-2xs'
                  : 'text-stone-600 dark:text-[#A6A29A] hover:text-[#141416] dark:hover:text-[#F5F3EE]'
              }`}
            >
              <GoogleMark />
              <span>Google Workspace</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={effectiveSuite === 'microsoft'}
              onClick={() => handleSelectSuite('microsoft')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                effectiveSuite === 'microsoft'
                  ? 'bg-white dark:bg-[#222228] text-[#141416] dark:text-[#F5F3EE] shadow-2xs'
                  : 'text-stone-600 dark:text-[#A6A29A] hover:text-[#141416] dark:hover:text-[#F5F3EE]'
              }`}
            >
              <MicrosoftMark className="w-3.5 h-3.5 shrink-0" />
              <span>Microsoft 365</span>
            </button>
          </div>
        ) : (
          <div className="inline-flex items-center gap-2 px-1 py-1 text-xs font-semibold text-[#141416] dark:text-[#F5F3EE]">
            <GoogleMark />
            <span>Google Workspace</span>
          </div>
        )}
      </div>

      <div className="flex items-center gap-3">
        <span
          id="include-m365-label"
          className="text-xs font-medium text-stone-600 dark:text-[#A6A29A]"
        >
          Include Microsoft 365 suite
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={includeMicrosoft365}
          aria-labelledby="include-m365-label"
          onClick={handleToggleIncludeMicrosoft365}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B46E15] dark:focus-visible:ring-[#D99B38] ${
            includeMicrosoft365
              ? 'bg-[#B46E15] dark:bg-[#D99B38] border-transparent'
              : 'bg-[#E2DFD7] dark:bg-[#2B2B33] border-[#D1CCC1] dark:border-[#3E3E48]'
          }`}
        >
          <span
            aria-hidden="true"
            className={`inline-block h-4 w-4 rounded-full bg-white dark:bg-[#0F0F11] shadow-xs transition-transform ${
              includeMicrosoft365 ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>
    </div>
  );

  // ============================================================================
  // Render: Microsoft 365 Suite View (when enabled & selected)
  // ============================================================================
  if (effectiveSuite === 'microsoft') {
    return (
      <section
        className={`${
          m365Connected ? 'max-w-7xl py-6 sm:py-8' : 'max-w-5xl py-10 sm:py-14'
        } mx-auto px-4 sm:px-6 lg:px-8`}
      >
        {suiteControlBar}
        <Microsoft365Workspace onConnectionChange={setM365Connected} />
      </section>
    );
  }

  // ============================================================================
  // Render: Disconnected Google Workspace Connect Screen
  // ============================================================================
  if (!user || !workspaceToken) {
    return (
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
        {suiteControlBar}
        <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-2xl p-6 sm:p-10">
          <div className="max-w-2xl space-y-4">
            <p className="text-xs font-mono tracking-wider uppercase text-[#93560D] dark:text-[#E5AE52]">
              Google Workspace
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#141416] dark:text-[#F5F3EE]">
              Connect Google Drive, Sheets, Docs, Gmail, Chat &amp; Picker
            </h1>
            <p className="text-base text-stone-600 dark:text-[#A6A29A] leading-relaxed">
              {user
                ? `You are signed in as ${user.email}. Reconnect your Google session to browse Drive in grid or list view, pick church documents, update Sheets trackers, append Docs notes, send Gmail follow-ups, and post Google Chat updates.`
                : 'Sign in with Google to bring your Drive files, Sheets trackers, Docs runbooks, Gmail threads, and Google Chat spaces into one calm LineCheck workspace.'}
            </p>
          </div>

          <div className="mt-8 grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              {
                icon: FolderOpen,
                title: 'Google Drive & Picker',
                copy: 'Browse Drive in Grid or List view, filter by file type, create folders, and pin client files.',
              },
              {
                icon: FileSpreadsheet,
                title: 'Google Sheets',
                copy: 'Inspect live tabs, review tracker rows, append updates, or generate new sheets.',
              },
              {
                icon: FileText,
                title: 'Google Docs',
                copy: 'Read church runbooks, append session notes, and create fresh advisory documents.',
              },
              {
                icon: Mail,
                title: 'Gmail',
                copy: 'Search ministry threads and send confirmed follow-ups with automatic history tracking.',
              },
              {
                icon: MessageSquare,
                title: 'Google Chat',
                copy: 'View church team spaces, read updates, and send confirmed Friday readiness posts.',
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

          {(authError || errorBanner) && (
            <div
              role="alert"
              className="mt-6 p-3.5 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 text-sm text-amber-900 dark:text-amber-200 flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorBanner || authError}</span>
            </div>
          )}

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={signingIn}
              onClick={() => void connectGoogleWorkspace(false)}
              className="inline-flex items-center gap-3 px-5 py-2.5 rounded-lg border border-[#D1CCC1] dark:border-[#3E3E48] bg-white dark:bg-[#222228] hover:bg-[#EFECE6] dark:hover:bg-[#2B2B33] text-sm font-semibold text-[#141416] dark:text-[#F5F3EE] cursor-pointer disabled:opacity-60"
            >
              <GoogleMark />
              <span>
                {signingIn
                  ? 'Connecting to Google...'
                  : user
                    ? 'Reconnect with Google'
                    : 'Sign in with Google'}
              </span>
            </button>

            <button
              type="button"
              disabled={signingIn}
              onClick={() => void connectGoogleWorkspace(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium text-stone-600 dark:text-[#A6A29A] hover:text-[#141416] dark:hover:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#222228] cursor-pointer disabled:opacity-60"
            >
              Review &amp; grant Workspace permissions
            </button>
          </div>

          <p className="mt-5 text-xs text-stone-500 dark:text-[#A6A29A]">
            Access tokens stay in browser memory only and clear on sign-out. Every create, append,
            send, or trash action requires your confirmation first.
          </p>
        </div>
      </section>
    );
  }

  // ============================================================================
  // Render: Google Drive-Inspired Connected Workspace Shell
  // ============================================================================
  const sheetHeaders = sheetRows[0] ?? [];
  const sheetBodyRows = sheetRows.slice(1);

  const sidebarItems: {
    id: WorkspaceSection;
    label: string;
    icon: typeof FolderOpen;
    count?: number;
  }[] = [
    { id: 'drive', label: 'My Drive', icon: FolderOpen, count: driveFiles.length || undefined },
    { id: 'pinned', label: 'Pinned', icon: BookmarkCheck, count: savedFiles.length || undefined },
    { id: 'sheets', label: 'Google Sheets', icon: FileSpreadsheet },
    { id: 'docs', label: 'Google Docs', icon: FileText },
    { id: 'gmail', label: 'Gmail', icon: Mail },
    {
      id: 'chat',
      label: 'Google Chat',
      icon: MessageSquare,
      count: chatSpaces.length || undefined,
    },
  ];

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      {suiteControlBar}
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* ================================================================== */}
        {/* LEFT GOOGLE DRIVE-STYLE NAVIGATION RAIL                            */}
        {/* ================================================================== */}
        <aside className="w-full lg:w-64 shrink-0 space-y-5">
          {/* Iconic "+ New" Action Button + Popover Menu */}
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
                  onClick={() => void handleLaunchPicker('all')}
                  className="w-full px-4 py-2.5 text-left text-sm text-[#141416] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#222228] flex items-center gap-2.5 cursor-pointer"
                >
                  <FolderOpen className="w-4 h-4 text-[#93560D] dark:text-[#E5AE52]" />
                  Pick from Google Drive
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewMenuOpen(false);
                    setActiveSection('drive');
                    setShowNewFolderForm(true);
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm text-[#141416] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#222228] flex items-center gap-2.5 cursor-pointer"
                >
                  <FolderPlus className="w-4 h-4 text-[#93560D] dark:text-[#E5AE52]" />
                  New Folder
                </button>
                <div className="my-1 border-t border-[#E2DFD7] dark:border-[#2B2B33]" />
                <button
                  type="button"
                  onClick={() => {
                    setNewMenuOpen(false);
                    setActiveSection('sheets');
                    setShowNewSheetForm(true);
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm text-[#141416] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#222228] flex items-center gap-2.5 cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                  New Google Sheet
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewMenuOpen(false);
                    setActiveSection('docs');
                    setShowNewDocForm(true);
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm text-[#141416] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#222228] flex items-center gap-2.5 cursor-pointer"
                >
                  <FileText className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                  New Google Doc
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewMenuOpen(false);
                    setActiveSection('gmail');
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm text-[#141416] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#222228] flex items-center gap-2.5 cursor-pointer"
                >
                  <Mail className="w-4 h-4 text-[#93560D] dark:text-[#E5AE52]" />
                  Compose Gmail Follow-Up
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewMenuOpen(false);
                    setActiveSection('chat');
                    setShowNewChatSpaceForm(true);
                  }}
                  className="w-full px-4 py-2.5 text-left text-sm text-[#141416] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#222228] flex items-center gap-2.5 cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4 text-[#93560D] dark:text-[#E5AE52]" />
                  New Google Chat Space
                </button>
              </div>
            )}
          </div>

          {/* Drive Navigation List */}
          <nav
            aria-label="Workspace sections"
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

          {/* Active Client Tag Context */}
          <div className="p-4 rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#17171B] space-y-2.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="workspace-client-tag"
                className="text-xs font-semibold text-[#141416] dark:text-[#F5F3EE]"
              >
                Active Client Tag
              </label>
              <span className="text-[11px] font-mono text-stone-500 dark:text-[#A6A29A] truncate max-w-[110px]">
                {effectiveClientTag}
              </span>
            </div>
            <select
              id="workspace-client-tag"
              value={clientTag}
              onChange={(e) => {
                setClientTag(e.target.value);
                setCustomTagInput('');
              }}
              className="w-full px-2.5 py-2 text-xs font-medium rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE] focus:outline-none focus:ring-2 focus:ring-[#B46E15] dark:focus:ring-[#D99B38]"
            >
              {clientTagOptions.map((tag) => (
                <option key={tag} value={tag}>
                  {tag}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={customTagInput}
              onChange={(e) => setCustomTagInput(e.target.value)}
              placeholder="Or type custom church tag..."
              aria-label="Custom client tag"
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE] placeholder:text-stone-400 dark:placeholder:text-[#6E6B65] focus:outline-none focus:ring-2 focus:ring-[#B46E15] dark:focus:ring-[#D99B38]"
            />
            <p className="text-[11px] text-stone-500 dark:text-[#A6A29A] leading-relaxed">
              Signed in as <span className="text-[#141416] dark:text-[#F5F3EE]">{user.email}</span>
            </p>
          </div>
        </aside>

        {/* ================================================================== */}
        {/* MAIN GOOGLE DRIVE-STYLE WORKSPACE CANVAS                           */}
        {/* ================================================================== */}
        <div className="flex-1 min-w-0 w-full space-y-5">
          {/* Status & Error Banners */}
          {statusNotice && (
            <div className="p-3.5 rounded-xl border border-emerald-300 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/30 text-sm text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{statusNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setStatusNotice(null)}
                aria-label="Dismiss notification"
                className="p-1 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {errorBanner && (
            <div
              role="alert"
              className="p-3.5 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 text-sm text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{errorBanner}</span>
              </div>
              <div className="flex items-center gap-2">
                {needsReauth && (
                  <button
                    type="button"
                    onClick={() => void connectGoogleWorkspace(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#17171B] border border-amber-300 dark:border-amber-700 text-xs font-semibold text-[#141416] dark:text-[#F5F3EE] cursor-pointer"
                  >
                    <GoogleMark />
                    Reconnect Google
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setErrorBanner(null)}
                  aria-label="Dismiss error"
                  className="p-1 hover:bg-amber-100 dark:hover:bg-amber-900/50 rounded cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* SECTION 1: MY DRIVE (Google Drive Search + Grid/List + Quick Pin) */}
          {/* ================================================================ */}
          {activeSection === 'drive' && (
            <div className="space-y-5">
              {/* Google Drive-style Prominent Search & Action Bar */}
              <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-2xl p-4 space-y-3.5">
                <div className="flex flex-wrap items-center gap-3">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void loadDriveFiles(driveSearch);
                    }}
                    className="flex-1 min-w-[220px] flex items-center gap-2"
                  >
                    <div className="relative flex-1">
                      <Search
                        className="w-4 h-4 text-stone-400 dark:text-[#A6A29A] absolute left-3.5 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={driveSearch}
                        onChange={(e) => setDriveSearch(e.target.value)}
                        placeholder="Search in Drive..."
                        className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE] placeholder:text-stone-400 dark:placeholder:text-[#6E6B65] focus:outline-none focus:ring-2 focus:ring-[#B46E15] dark:focus:ring-[#D99B38]"
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-4 py-2.5 text-sm font-medium rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#1F1F24] hover:bg-[#EFECE6] dark:hover:bg-[#2B2B33] text-[#141416] dark:text-[#F5F3EE] cursor-pointer"
                    >
                      Search
                    </button>
                  </form>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={pickerOpening}
                      onClick={() => void handleLaunchPicker('all')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold rounded-xl border border-[#D1CCC1] dark:border-[#3E3E48] bg-white dark:bg-[#222228] hover:bg-[#EFECE6] dark:hover:bg-[#2B2B33] text-[#141416] dark:text-[#F5F3EE] cursor-pointer disabled:opacity-60"
                    >
                      {pickerOpening ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <FolderOpen className="w-3.5 h-3.5 text-[#93560D] dark:text-[#E5AE52]" aria-hidden="true" />
                      )}
                      Google Picker
                    </button>

                    <div
                      role="group"
                      aria-label="Drive layout view"
                      className="inline-flex items-center p-1 rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#0F0F11]"
                    >
                      <button
                        type="button"
                        onClick={() => setDriveViewMode('grid')}
                        aria-label="Grid view"
                        className={`p-1.5 rounded-lg cursor-pointer ${
                          driveViewMode === 'grid'
                            ? 'bg-white dark:bg-[#222228] text-[#141416] dark:text-[#E5AE52] shadow-xs'
                            : 'text-stone-500 dark:text-[#A6A29A]'
                        }`}
                      >
                        <LayoutGrid className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDriveViewMode('list')}
                        aria-label="List view"
                        className={`p-1.5 rounded-lg cursor-pointer ${
                          driveViewMode === 'list'
                            ? 'bg-white dark:bg-[#222228] text-[#141416] dark:text-[#E5AE52] shadow-xs'
                            : 'text-stone-500 dark:text-[#A6A29A]'
                        }`}
                      >
                        <List className="w-4 h-4" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => void loadDriveFiles(driveSearch)}
                      disabled={driveLoading}
                      aria-label="Refresh Drive files"
                      className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] text-stone-600 dark:text-[#A6A29A] hover:bg-[#EFECE6] dark:hover:bg-[#222228] cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-4 h-4 ${driveLoading ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                </div>

                {/* Interactive File Type Filter Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'all', label: 'All Files' },
                        { id: 'folders', label: 'Folders' },
                        { id: 'sheets', label: 'Sheets' },
                        { id: 'docs', label: 'Docs' },
                        { id: 'pdf', label: 'PDFs' },
                      ] as const
                    ).map((filter) => {
                      const active = driveTypeFilter === filter.id;
                      return (
                        <button
                          key={filter.id}
                          type="button"
                          onClick={() => setDriveTypeFilter(filter.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                            active
                              ? 'bg-[#17171B] text-[#F5F3EE] dark:bg-[#D99B38] dark:text-[#111113] font-semibold'
                              : 'bg-[#F6F5F1] dark:bg-[#1F1F24] text-stone-600 dark:text-[#A6A29A] hover:text-[#141416] dark:hover:text-[#F5F3EE]'
                          }`}
                        >
                          {filter.label}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowNewFolderForm((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#93560D] dark:text-[#E5AE52] hover:underline cursor-pointer"
                  >
                    <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    New Folder
                  </button>
                </div>

                {showNewFolderForm && (
                  <div className="pt-3 border-t border-[#E2DFD7] dark:border-[#2B2B33] flex flex-wrap items-center gap-2.5">
                    <input
                      type="text"
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      placeholder="Folder name (e.g., Grace Fellowship — 2026 Soundcheck)"
                      className="flex-1 min-w-[220px] px-3 py-2 text-sm rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE]"
                    />
                    <button
                      type="button"
                      disabled={!newFolderName.trim()}
                      onClick={requestCreateFolder}
                      className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] text-[#F5F3EE] dark:text-[#111113] cursor-pointer disabled:opacity-50"
                    >
                      Create Folder
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowNewFolderForm(false)}
                      className="px-3 py-2 text-xs font-medium text-stone-500 dark:text-[#A6A29A] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>

              {/* Quick-Access Pinned Shelf (Google Drive Suggested-style Strip) */}
              {savedFiles.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-[#A6A29A]">
                      Quick Access · Pinned LineCheck Files
                    </h2>
                    {savedFiles.length > 4 && (
                      <button
                        type="button"
                        onClick={() => setActiveSection('pinned')}
                        className="text-xs font-medium text-[#93560D] dark:text-[#E5AE52] hover:underline cursor-pointer"
                      >
                        View all ({savedFiles.length})
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                    {savedFiles.slice(0, 4).map((item) => {
                      const canInspect =
                        item.mimeType === GOOGLE_MIME.SPREADSHEET ||
                        item.mimeType === GOOGLE_MIME.DOCUMENT;
                      return (
                        <div
                          key={item.id}
                          className="p-3.5 rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#17171B] hover:border-[#B46E15]/60 dark:hover:border-[#D99B38]/60 flex flex-col justify-between gap-2.5"
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <DriveFileIcon mimeType={item.mimeType} className="w-4 h-4 mt-0.5 shrink-0" />
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#141416] dark:text-[#F5F3EE] truncate">
                                {item.name}
                              </p>
                              <p className="text-[11px] font-mono text-stone-500 dark:text-[#A6A29A] truncate">
                                {item.clientTag}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center justify-between text-[11px] pt-1 border-t border-[#E2DFD7]/70 dark:border-[#2B2B33]/80">
                            {canInspect ? (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleInspectFile({
                                    id: item.driveFileId,
                                    mimeType: item.mimeType,
                                  })
                                }
                                className="font-semibold text-[#93560D] dark:text-[#E5AE52] hover:underline cursor-pointer"
                              >
                                Open in Hub
                              </button>
                            ) : (
                              <span className="text-stone-500 dark:text-[#A6A29A]">
                                {formatMimeLabel(item.mimeType)}
                              </span>
                            )}
                            {item.webViewLink && (
                              <a
                                href={item.webViewLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-stone-500 dark:text-[#A6A29A] hover:text-[#141416] dark:hover:text-[#F5F3EE]"
                              >
                                Drive
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Drive Files Grid or List View */}
              <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-2xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#E2DFD7] dark:border-[#2B2B33] flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[#141416] dark:text-[#F5F3EE]">
                    My Drive
                  </h2>
                  <span className="font-mono-tabular text-xs text-stone-500 dark:text-[#A6A29A]">
                    {filteredDriveFiles.length} item{filteredDriveFiles.length === 1 ? '' : 's'}
                  </span>
                </div>

                {driveLoading ? (
                  <div className="p-5 grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {[1, 2, 3, 4, 5, 6].map((i) => (
                      <div
                        key={i}
                        className="h-28 rounded-xl bg-[#EFECE6] dark:bg-[#222228] animate-pulse"
                      />
                    ))}
                  </div>
                ) : filteredDriveFiles.length === 0 ? (
                  <div className="p-12 text-center space-y-2">
                    <FolderOpen className="w-8 h-8 mx-auto text-stone-400 dark:text-[#6E6B65]" />
                    <p className="text-sm font-medium text-[#141416] dark:text-[#F5F3EE]">
                      No Drive files match your current filter
                    </p>
                    <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                      Switch file type filter or launch Google Picker to browse your full Drive.
                    </p>
                  </div>
                ) : driveViewMode === 'grid' ? (
                  <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
                    {filteredDriveFiles.map((file) => {
                      const isPinned = pinnedDriveIds.has(file.id);
                      const canInspect =
                        file.mimeType === GOOGLE_MIME.SPREADSHEET ||
                        file.mimeType === GOOGLE_MIME.DOCUMENT;
                      return (
                        <div
                          key={file.id}
                          className="p-4 rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1]/60 dark:bg-[#1C1C21] hover:border-[#B46E15]/60 dark:hover:border-[#D99B38]/60 flex flex-col justify-between gap-3.5"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#17171B] flex items-center justify-center shrink-0">
                              <DriveFileIcon mimeType={file.mimeType} className="w-4 h-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold text-[#141416] dark:text-[#F5F3EE] truncate">
                                {file.name}
                              </p>
                              <p className="text-xs font-mono text-stone-500 dark:text-[#A6A29A] mt-0.5">
                                {formatMimeLabel(file.mimeType)} · {formatShortDate(file.modifiedTime)}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-1.5 pt-2.5 border-t border-[#E2DFD7] dark:border-[#2B2B33]">
                            <div className="flex items-center gap-1.5">
                              {canInspect && (
                                <button
                                  type="button"
                                  onClick={() => void handleInspectFile(file)}
                                  className="px-2.5 py-1 text-xs font-semibold rounded-md bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] hover:border-[#B46E15] dark:hover:border-[#D99B38] text-[#141416] dark:text-[#F5F3EE] cursor-pointer"
                                >
                                  Inspect
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  void handlePinFile({
                                    driveFileId: file.id,
                                    name: file.name,
                                    mimeType: file.mimeType,
                                    webViewLink: file.webViewLink,
                                    source: 'drive',
                                  })
                                }
                                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border cursor-pointer ${
                                  isPinned
                                    ? 'border-[#B46E15]/60 dark:border-[#D99B38]/60 bg-[#D99B38]/15 text-[#93560D] dark:text-[#E5AE52]'
                                    : 'border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#17171B] text-stone-600 dark:text-[#A6A29A] hover:text-[#141416] dark:hover:text-[#F5F3EE]'
                                }`}
                              >
                                {isPinned ? (
                                  <BookmarkCheck className="w-3.5 h-3.5" />
                                ) : (
                                  <Bookmark className="w-3.5 h-3.5" />
                                )}
                                {isPinned ? 'Pinned' : 'Pin'}
                              </button>
                            </div>

                            <div className="flex items-center gap-1">
                              {file.webViewLink && (
                                <a
                                  href={file.webViewLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`Open ${file.name} in Google Drive`}
                                  className="p-1.5 rounded-md text-stone-500 dark:text-[#A6A29A] hover:bg-white dark:hover:bg-[#17171B] hover:text-[#141416] dark:hover:text-[#F5F3EE]"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => requestTrashDriveFile(file)}
                                aria-label={`Move ${file.name} to Trash`}
                                className="p-1.5 rounded-md text-stone-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#141417] text-xs text-stone-500 dark:text-[#A6A29A]">
                          <th className="px-5 py-2.5 font-medium">Name</th>
                          <th className="px-4 py-2.5 font-medium">Type</th>
                          <th className="px-4 py-2.5 font-medium">Last Modified</th>
                          <th className="px-5 py-2.5 font-medium text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2DFD7] dark:divide-[#2B2B33]">
                        {filteredDriveFiles.map((file) => {
                          const isPinned = pinnedDriveIds.has(file.id);
                          const canInspect =
                            file.mimeType === GOOGLE_MIME.SPREADSHEET ||
                            file.mimeType === GOOGLE_MIME.DOCUMENT;
                          return (
                            <tr
                              key={file.id}
                              className="hover:bg-[#F6F5F1]/70 dark:hover:bg-[#1C1C21]"
                            >
                              <td className="px-5 py-3">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <DriveFileIcon mimeType={file.mimeType} className="w-4 h-4 shrink-0" />
                                  <span className="font-medium text-[#141416] dark:text-[#F5F3EE] truncate max-w-[300px]">
                                    {file.name}
                                  </span>
                                </div>
                              </td>
                              <td className="px-4 py-3 text-xs font-mono text-stone-500 dark:text-[#A6A29A] whitespace-nowrap">
                                {formatMimeLabel(file.mimeType)}
                              </td>
                              <td className="px-4 py-3 text-xs font-mono-tabular text-stone-500 dark:text-[#A6A29A] whitespace-nowrap">
                                {formatShortDate(file.modifiedTime)}
                              </td>
                              <td className="px-5 py-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {canInspect && (
                                    <button
                                      type="button"
                                      onClick={() => void handleInspectFile(file)}
                                      className="px-2.5 py-1 text-xs font-medium rounded-md border border-[#E2DFD7] dark:border-[#2B2B33] hover:border-[#B46E15] dark:hover:border-[#D99B38] text-[#141416] dark:text-[#F5F3EE] cursor-pointer"
                                    >
                                      Inspect
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handlePinFile({
                                        driveFileId: file.id,
                                        name: file.name,
                                        mimeType: file.mimeType,
                                        webViewLink: file.webViewLink,
                                        source: 'drive',
                                      })
                                    }
                                    className={`px-2.5 py-1 text-xs font-medium rounded-md border cursor-pointer ${
                                      isPinned
                                        ? 'border-[#B46E15]/60 dark:border-[#D99B38]/60 bg-[#D99B38]/15 text-[#93560D] dark:text-[#E5AE52]'
                                        : 'border-[#E2DFD7] dark:border-[#2B2B33] text-stone-600 dark:text-[#A6A29A]'
                                    }`}
                                  >
                                    {isPinned ? 'Pinned' : 'Pin'}
                                  </button>
                                  {file.webViewLink && (
                                    <a
                                      href={file.webViewLink}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      aria-label={`Open ${file.name}`}
                                      className="p-1.5 text-stone-500 dark:text-[#A6A29A] hover:text-[#141416] dark:hover:text-[#F5F3EE]"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                    </a>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => requestTrashDriveFile(file)}
                                    aria-label={`Trash ${file.name}`}
                                    className="p-1.5 text-stone-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* SECTION 2: PINNED LINECHECK FILES                                */}
          {/* ================================================================ */}
          {activeSection === 'pinned' && (
            <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-2xl overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-[#E2DFD7] dark:border-[#2B2B33] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-[#141416] dark:text-[#F5F3EE]">
                    Pinned LineCheck Files
                  </h2>
                  <p className="text-xs text-stone-500 dark:text-[#A6A29A] mt-0.5">
                    Saved client documents, trackers, and runbooks across sessions
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {['All', ...clientTagOptions].map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setPinnedFilterTag(tag)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                        pinnedFilterTag === tag
                          ? 'bg-[#17171B] text-[#F5F3EE] dark:bg-[#D99B38] dark:text-[#111113] font-semibold'
                          : 'bg-[#F6F5F1] dark:bg-[#1F1F24] text-stone-600 dark:text-[#A6A29A]'
                      }`}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>

              {savedFilesLoading ? (
                <div className="p-5 space-y-3">
                  {[1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="h-14 rounded-xl bg-[#EFECE6] dark:bg-[#222228] animate-pulse"
                    />
                  ))}
                </div>
              ) : filteredPinnedFiles.length === 0 ? (
                <div className="p-12 text-center space-y-3">
                  <Bookmark className="w-8 h-8 mx-auto text-stone-400 dark:text-[#6E6B65]" />
                  <p className="text-sm font-medium text-[#141416] dark:text-[#F5F3EE]">
                    No pinned files in this view yet
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleLaunchPicker('all')}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#17171B] dark:bg-[#D99B38] text-[#F5F3EE] dark:text-[#111113] cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Pick File from Google Drive
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[#E2DFD7] dark:divide-[#2B2B33]">
                  {filteredPinnedFiles.map((item) => {
                    const canInspect =
                      item.mimeType === GOOGLE_MIME.SPREADSHEET ||
                      item.mimeType === GOOGLE_MIME.DOCUMENT;
                    return (
                      <div
                        key={item.id}
                        className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F6F5F1]/70 dark:hover:bg-[#1C1C21]"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <DriveFileIcon mimeType={item.mimeType} className="w-4 h-4 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#141416] dark:text-[#F5F3EE] truncate">
                              {item.name}
                            </p>
                            <p className="text-xs font-mono text-stone-500 dark:text-[#A6A29A]">
                              {item.clientTag} · {formatMimeLabel(item.mimeType)} · Pinned{' '}
                              {formatShortDate(item.updatedAt)}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {canInspect && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleInspectFile({
                                  id: item.driveFileId,
                                  mimeType: item.mimeType,
                                })
                              }
                              className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] text-[#93560D] dark:text-[#E5AE52] hover:bg-[#EFECE6] dark:hover:bg-[#222228] cursor-pointer"
                            >
                              Open in Hub
                            </button>
                          )}
                          {item.webViewLink && (
                            <a
                              href={item.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] text-stone-600 dark:text-[#A6A29A] hover:text-[#141416] dark:hover:text-[#F5F3EE]"
                            >
                              Google Drive
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleUnpinFile(item)}
                            className="p-1.5 text-stone-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                            aria-label={`Unpin ${item.name}`}
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ================================================================ */}
          {/* SECTION 3: GOOGLE SHEETS                                         */}
          {/* ================================================================ */}
          {activeSection === 'sheets' && (
            <div className="space-y-5">
              <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
                    <select
                      aria-label="Select a recent Google Spreadsheet"
                      value={selectedSheetId}
                      onChange={(e) => {
                        const id = e.target.value;
                        setSelectedSheetId(id);
                        if (id) void loadSheetContent(id);
                      }}
                      className="flex-1 min-w-[220px] px-3 py-2 text-sm rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE]"
                    >
                      <option value="">Select a recent Google Sheet...</option>
                      {recentSheets.map((sheet) => (
                        <option key={sheet.id} value={sheet.id}>
                          {sheet.name}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      disabled={pickerOpening}
                      onClick={() => void handleLaunchPicker('spreadsheets')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#1F1F24] hover:bg-[#EFECE6] dark:hover:bg-[#2B2B33] text-[#141416] dark:text-[#F5F3EE] cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-[#93560D] dark:text-[#E5AE52]" />
                      Pick Sheet
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowNewSheetForm((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] text-[#F5F3EE] dark:text-[#111113] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      New Sheet
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void loadRecentSheets();
                        if (selectedSheetId) {
                          void loadSheetContent(selectedSheetId, activeSheetTab);
                        }
                      }}
                      aria-label="Refresh spreadsheets"
                      className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] text-stone-600 dark:text-[#A6A29A] hover:bg-[#EFECE6] dark:hover:bg-[#222228] cursor-pointer"
                    >
                      <RefreshCw className={`w-4 h-4 ${sheetsLoading ? 'animate-spin' : ''}`} />
                    </button>
                  </div>
                </div>

                {showNewSheetForm && (
                  <div className="p-4 rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#141417] space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#93560D] dark:text-[#E5AE52]">
                      Create New Google Spreadsheet
                    </p>
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-stone-600 dark:text-[#A6A29A] mb-1">
                          Spreadsheet Title
                        </label>
                        <input
                          type="text"
                          value={newSheetTitle}
                          onChange={(e) => setNewSheetTitle(e.target.value)}
                          placeholder="e.g., LineCheck — SaaS & Asset Register"
                          className="w-full px-3 py-2 text-sm rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-stone-600 dark:text-[#A6A29A] mb-1">
                          First Tab Name
                        </label>
                        <input
                          type="text"
                          value={newSheetTabName}
                          onChange={(e) => setNewSheetTabName(e.target.value)}
                          className="w-full px-3 py-2 text-sm rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE]"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-stone-600 dark:text-[#A6A29A] mb-1">
                        Header Columns (comma-separated)
                      </label>
                      <input
                        type="text"
                        value={newSheetHeaders}
                        onChange={(e) => setNewSheetHeaders(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE]"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!newSheetTitle.trim()}
                        onClick={requestCreateSpreadsheet}
                        className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#17171B] dark:bg-[#D99B38] text-[#F5F3EE] dark:text-[#111113] cursor-pointer disabled:opacity-50"
                      >
                        Create Spreadsheet
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowNewSheetForm(false)}
                        className="px-3 py-2 text-xs font-medium text-stone-500 dark:text-[#A6A29A] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {sheetsLoading ? (
                <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-2xl p-6 space-y-3">
                  {[1, 2, 3, 4].map((i) => (
                    <div
                      key={i}
                      className="h-10 rounded-lg bg-[#EFECE6] dark:bg-[#222228] animate-pulse"
                    />
                  ))}
                </div>
              ) : !sheetMeta ? (
                <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-2xl p-12 text-center space-y-2">
                  <Table2 className="w-8 h-8 mx-auto text-stone-400 dark:text-[#6E6B65]" />
                  <p className="text-sm font-medium text-[#141416] dark:text-[#F5F3EE]">
                    Choose a Google Sheet to view tabs and append rows
                  </p>
                  <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                    Select a spreadsheet above, open Google Picker, or create a new tracker sheet.
                  </p>
                </div>
              ) : (
                <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-2xl overflow-hidden">
                  <div className="p-4 sm:p-5 border-b border-[#E2DFD7] dark:border-[#2B2B33] flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold text-[#141416] dark:text-[#F5F3EE]">
                        {sheetMeta.title}
                      </h2>
                      <p className="text-xs font-mono-tabular text-stone-500 dark:text-[#A6A29A] mt-0.5">
                        {sheetMeta.sheets.length} tab{sheetMeta.sheets.length === 1 ? '' : 's'} ·{' '}
                        {sheetRows.length} loaded row{sheetRows.length === 1 ? '' : 's'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void handlePinFile({
                            driveFileId: sheetMeta.spreadsheetId,
                            name: sheetMeta.title,
                            mimeType: GOOGLE_MIME.SPREADSHEET,
                            webViewLink: sheetMeta.spreadsheetUrl,
                            source: 'sheets',
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] text-[#141416] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#222228] cursor-pointer"
                      >
                        <Bookmark className="w-3.5 h-3.5" />
                        Pin Sheet
                      </button>
                      <a
                        href={sheetMeta.spreadsheetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] text-stone-600 dark:text-[#A6A29A] hover:text-[#141416] dark:hover:text-[#F5F3EE]"
                      >
                        Open in Sheets
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>

                  {/* Dynamic Sheet Tabs */}
                  <div className="px-4 sm:px-5 py-2.5 bg-[#F6F5F1] dark:bg-[#141417] border-b border-[#E2DFD7] dark:border-[#2B2B33] flex flex-wrap items-center gap-2">
                    {sheetMeta.sheets.map((tab) => {
                      const isActive = tab.title === activeSheetTab;
                      return (
                        <button
                          key={tab.sheetId}
                          type="button"
                          onClick={() => void loadSheetContent(sheetMeta.spreadsheetId, tab.title)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                            isActive
                              ? 'bg-[#17171B] text-[#F5F3EE] dark:bg-[#D99B38] dark:text-[#111113] font-semibold'
                              : 'bg-white dark:bg-[#1C1C21] border border-[#E2DFD7] dark:border-[#2B2B33] text-stone-600 dark:text-[#A6A29A]'
                          }`}
                        >
                          {tab.title}
                        </button>
                      );
                    })}
                  </div>

                  {sheetRows.length === 0 ? (
                    <div className="p-8 text-center text-sm text-stone-500 dark:text-[#A6A29A]">
                      This tab has no rows yet. Use the form below to append the first row.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1]/80 dark:bg-[#141417]">
                            {sheetHeaders.map((header, idx) => (
                              <th
                                key={`${header}-${idx}`}
                                className="px-4 py-2.5 font-semibold text-[#141416] dark:text-[#F5F3EE] whitespace-nowrap"
                              >
                                {header || `Column ${idx + 1}`}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2DFD7] dark:divide-[#2B2B33]">
                          {sheetBodyRows.map((row, rowIdx) => (
                            <tr
                              key={rowIdx}
                              className="hover:bg-[#F6F5F1]/70 dark:hover:bg-[#1C1C21]"
                            >
                              {sheetHeaders.map((_, colIdx) => (
                                <td
                                  key={colIdx}
                                  className="px-4 py-2.5 text-stone-700 dark:text-[#D4D0C8] tabular-nums align-top"
                                >
                                  {row[colIdx] ?? ''}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <div className="p-4 sm:p-5 border-t border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1]/60 dark:bg-[#141417] space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#93560D] dark:text-[#E5AE52]">
                      Append Row to &ldquo;{activeSheetTab}&rdquo;
                    </p>
                    {sheetHeaders.length > 0 ? (
                      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {sheetHeaders.map((header, idx) => (
                          <div key={`${header}-${idx}`}>
                            <label className="block text-[11px] font-medium text-stone-500 dark:text-[#A6A29A] mb-1 truncate">
                              {header || `Column ${idx + 1}`}
                            </label>
                            <input
                              type="text"
                              value={appendCellValues[idx] ?? ''}
                              onChange={(e) => {
                                const next = [...appendCellValues];
                                next[idx] = e.target.value;
                                setAppendCellValues(next);
                              }}
                              className="w-full px-3 py-1.5 text-xs rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE]"
                            />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <input
                        type="text"
                        value={rawAppendLine}
                        onChange={(e) => setRawAppendLine(e.target.value)}
                        placeholder="Enter comma-separated values..."
                        className="w-full px-3 py-2 text-sm rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE]"
                      />
                    )}
                    <button
                      type="button"
                      onClick={requestAppendSheetRow}
                      disabled={
                        sheetHeaders.length > 0
                          ? !appendCellValues.some((v) => v.trim().length > 0)
                          : !rawAppendLine.trim()
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#17171B] dark:bg-[#D99B38] text-[#F5F3EE] dark:text-[#111113] cursor-pointer disabled:opacity-50"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Append Row
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ================================================================ */}
          {/* SECTION 4: GOOGLE DOCS                                           */}
          {/* ================================================================ */}
          {activeSection === 'docs' && (
            <div className="space-y-5">
              <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
                    <select
                      aria-label="Select a recent Google Document"
                      value={selectedDocId}
                      onChange={(e) => {
                        const id = e.target.value;
                        setSelectedDocId(id);
                        if (id) void loadDocContent(id);
                      }}
                      className="flex-1 min-w-[220px] px-3 py-2 text-sm rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE]"
                    >
                      <option value="">Select a recent Google Doc...</option>
                      {recentDocs.map((docItem) => (
                        <option key={docItem.id} value={docItem.id}>
                          {docItem.name}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      disabled={pickerOpening}
                      onClick={() => void handleLaunchPicker('documents')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#1F1F24] hover:bg-[#EFECE6] dark:hover:bg-[#2B2B33] text-[#141416] dark:text-[#F5F3EE] cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-[#93560D] dark:text-[#E5AE52]" />
                      Pick Doc
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowNewDocForm((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] text-[#F5F3EE] dark:text-[#111113] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      New Doc
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void loadRecentDocs();
                        if (selectedDocId) void loadDocContent(selectedDocId);
                      }}
                      aria-label="Refresh Google Docs"
                      className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] text-stone-600 dark:text-[#A6A29A] hover:bg-[#EFECE6] dark:hover:bg-[#222228] cursor-pointer"
                    >
                      <RefreshCw className={`w-4 h-4 ${docsLoading ? 'animate-spin' : ''}`} />
                    </button>
                  </div>
                </div>

                {showNewDocForm && (
                  <div className="p-4 rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#141417] space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#93560D] dark:text-[#E5AE52]">
                      Create New Google Document
                    </p>
                    <div>
                      <label className="block text-xs font-medium text-stone-600 dark:text-[#A6A29A] mb-1">
                        Document Title
                      </label>
                      <input
                        type="text"
                        value={newDocTitle}
                        onChange={(e) => setNewDocTitle(e.target.value)}
                        placeholder="e.g., Sunday Tech Readiness Readout — Grace Fellowship"
                        className="w-full px-3 py-2 text-sm rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-stone-600 dark:text-[#A6A29A] mb-1">
                        Starter Content (optional)
                      </label>
                      <textarea
                        rows={4}
                        value={newDocBody}
                        onChange={(e) => setNewDocBody(e.target.value)}
                        placeholder="Enter initial meeting agenda, soundcheck findings, or action items..."
                        className="w-full px-3 py-2 text-sm rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE]"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!newDocTitle.trim()}
                        onClick={requestCreateDoc}
                        className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#17171B] dark:bg-[#D99B38] text-[#F5F3EE] dark:text-[#111113] cursor-pointer disabled:opacity-50"
                      >
                        Create Document
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowNewDocForm(false)}
                        className="px-3 py-2 text-xs font-medium text-stone-500 dark:text-[#A6A29A] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {docsLoading ? (
                <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-2xl p-6 space-y-3">
                  {[1, 2, 3, 4].map((i) => (
                    <div
                      key={i}
                      className="h-8 rounded-lg bg-[#EFECE6] dark:bg-[#222228] animate-pulse"
                    />
                  ))}
                </div>
              ) : !docDetail ? (
                <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-2xl p-12 text-center space-y-2">
                  <FileText className="w-8 h-8 mx-auto text-stone-400 dark:text-[#6E6B65]" />
                  <p className="text-sm font-medium text-[#141416] dark:text-[#F5F3EE]">
                    Choose a Google Doc to inspect or append notes
                  </p>
                  <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                    Select a recent document above, use Google Picker, or create a fresh runbook.
                  </p>
                </div>
              ) : (
                <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-2xl overflow-hidden">
                  <div className="p-4 sm:p-5 border-b border-[#E2DFD7] dark:border-[#2B2B33] flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold text-[#141416] dark:text-[#F5F3EE]">
                        {docDetail.title}
                      </h2>
                      <p className="text-xs font-mono-tabular text-stone-500 dark:text-[#A6A29A] mt-0.5">
                        Google Doc · {docDetail.textContent.length} characters
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void handlePinFile({
                            driveFileId: docDetail.documentId,
                            name: docDetail.title,
                            mimeType: GOOGLE_MIME.DOCUMENT,
                            webViewLink: docDetail.webViewLink,
                            source: 'docs',
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] text-[#141416] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#222228] cursor-pointer"
                      >
                        <Bookmark className="w-3.5 h-3.5" />
                        Pin Doc
                      </button>
                      <a
                        href={docDetail.webViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] text-stone-600 dark:text-[#A6A29A] hover:text-[#141416] dark:hover:text-[#F5F3EE]"
                      >
                        Open in Docs
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>

                  <div className="p-5 sm:p-6 max-h-[380px] overflow-y-auto bg-[#F6F5F1]/60 dark:bg-[#0F0F11]">
                    {docDetail.textContent ? (
                      <pre className="whitespace-pre-wrap font-sans text-sm text-[#141416] dark:text-[#E7E4DC] leading-relaxed">
                        {docDetail.textContent}
                      </pre>
                    ) : (
                      <p className="text-sm text-stone-500 dark:text-[#A6A29A] italic">
                        This document is currently blank.
                      </p>
                    )}
                  </div>

                  <div className="p-4 sm:p-5 border-t border-[#E2DFD7] dark:border-[#2B2B33] space-y-3">
                    <label
                      htmlFor="append-doc-notes"
                      className="block text-xs font-semibold uppercase tracking-wider text-[#93560D] dark:text-[#E5AE52]"
                    >
                      Append Notes to Document
                    </label>
                    <textarea
                      id="append-doc-notes"
                      rows={3}
                      value={appendDocText}
                      onChange={(e) => setAppendDocText(e.target.value)}
                      placeholder="Write Friday check-in recap, milestone sign-off, or next steps to append..."
                      className="w-full px-3 py-2 text-sm rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE]"
                    />
                    <button
                      type="button"
                      disabled={!appendDocText.trim()}
                      onClick={requestAppendDocText}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#17171B] dark:bg-[#D99B38] text-[#F5F3EE] dark:text-[#111113] cursor-pointer disabled:opacity-50"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Append to Document
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ================================================================ */}
          {/* SECTION 5: GMAIL                                                 */}
          {/* ================================================================ */}
          {activeSection === 'gmail' && (
            <div className="grid xl:grid-cols-12 gap-5 items-start">
              <div className="xl:col-span-7 bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-2xl overflow-hidden">
                <div className="p-4 border-b border-[#E2DFD7] dark:border-[#2B2B33] flex flex-wrap items-center gap-2.5">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void loadGmailInbox(gmailQuery);
                    }}
                    className="flex-1 min-w-[200px] flex items-center gap-2"
                  >
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-stone-400 dark:text-[#A6A29A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={gmailQuery}
                        onChange={(e) => setGmailQuery(e.target.value)}
                        placeholder="Search Gmail threads..."
                        className="w-full pl-10 pr-3 py-2 text-sm rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE]"
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-3.5 py-2 text-sm font-medium rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#1F1F24] text-[#141416] dark:text-[#F5F3EE] cursor-pointer"
                    >
                      Search
                    </button>
                  </form>
                  <button
                    type="button"
                    onClick={() => void loadGmailInbox(gmailQuery)}
                    disabled={gmailLoading}
                    aria-label="Refresh Gmail"
                    className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] text-stone-600 dark:text-[#A6A29A] hover:bg-[#EFECE6] dark:hover:bg-[#222228] cursor-pointer"
                  >
                    <RefreshCw className={`w-4 h-4 ${gmailLoading ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                {gmailLoading ? (
                  <div className="p-5 space-y-3">
                    {[1, 2, 3, 4].map((i) => (
                      <div
                        key={i}
                        className="h-16 rounded-xl bg-[#EFECE6] dark:bg-[#222228] animate-pulse"
                      />
                    ))}
                  </div>
                ) : gmailMessages.length === 0 ? (
                  <div className="p-10 text-center space-y-2">
                    <Mail className="w-8 h-8 mx-auto text-stone-400 dark:text-[#6E6B65]" />
                    <p className="text-sm font-medium text-[#141416] dark:text-[#F5F3EE]">
                      No Gmail threads matched your search
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-[#E2DFD7] dark:divide-[#2B2B33]">
                    {gmailMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className="p-4 hover:bg-[#F6F5F1]/70 dark:hover:bg-[#1C1C21] space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <p className="text-sm font-semibold text-[#141416] dark:text-[#F5F3EE] leading-snug">
                            {msg.subject}
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setComposeTo(extractEmailAddress(msg.from));
                              setComposeSubject(
                                msg.subject.startsWith('Re:') ? msg.subject : `Re: ${msg.subject}`
                              );
                            }}
                            className="text-xs font-semibold text-[#93560D] dark:text-[#E5AE52] hover:underline shrink-0 cursor-pointer"
                          >
                            Reply
                          </button>
                        </div>
                        <p className="text-xs font-mono text-stone-500 dark:text-[#A6A29A] truncate">
                          {msg.from} · {formatShortDate(msg.date)}
                        </p>
                        <p className="text-xs text-stone-600 dark:text-[#D4D0C8] line-clamp-2 leading-relaxed">
                          {msg.snippet}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="xl:col-span-5 space-y-5">
                <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-2xl p-5 space-y-3.5">
                  <div>
                    <h2 className="text-sm font-semibold text-[#141416] dark:text-[#F5F3EE]">
                      Send Follow-Up via Gmail
                    </h2>
                    <p className="text-xs text-stone-500 dark:text-[#A6A29A] mt-0.5">
                      Tagged under <span className="font-medium text-[#141416] dark:text-[#F5F3EE]">{effectiveClientTag}</span>
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-600 dark:text-[#A6A29A] mb-1">
                      Recipient Email
                    </label>
                    <input
                      type="email"
                      value={composeTo}
                      onChange={(e) => setComposeTo(e.target.value)}
                      placeholder="pastor@church.org"
                      className="w-full px-3 py-2 text-sm rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE]"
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
                      placeholder="Sunday Tech Readiness Follow-Up"
                      className="w-full px-3 py-2 text-sm rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-600 dark:text-[#A6A29A] mb-1">
                      Message
                    </label>
                    <textarea
                      rows={5}
                      value={composeBody}
                      onChange={(e) => setComposeBody(e.target.value)}
                      placeholder="Share soundcheck action items, Friday check-in status, or next steps..."
                      className="w-full px-3 py-2 text-sm rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE]"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={!composeTo.trim() || !composeSubject.trim() || !composeBody.trim()}
                    onClick={requestSendEmail}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-xl bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] text-[#F5F3EE] dark:text-[#111113] cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                    Review &amp; Send Email
                  </button>
                </div>

                <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-2xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-[#E2DFD7] dark:border-[#2B2B33] flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-[#141416] dark:text-[#F5F3EE]">
                      Sent Follow-Ups
                    </h3>
                    <span className="font-mono-tabular text-xs text-stone-500 dark:text-[#A6A29A]">
                      {loggedEmails.length}
                    </span>
                  </div>
                  {loggedEmailsLoading ? (
                    <div className="p-4 space-y-2">
                      {[1, 2].map((i) => (
                        <div
                          key={i}
                          className="h-12 rounded-lg bg-[#EFECE6] dark:bg-[#222228] animate-pulse"
                        />
                      ))}
                    </div>
                  ) : loggedEmails.length === 0 ? (
                    <div className="p-5 text-xs text-stone-500 dark:text-[#A6A29A]">
                      Follow-up emails sent from this hub will be logged here automatically.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#E2DFD7] dark:divide-[#2B2B33] max-h-64 overflow-y-auto">
                      {loggedEmails.map((entry) => (
                        <div key={entry.id} className="px-5 py-3 space-y-0.5">
                          <p className="text-xs font-semibold text-[#141416] dark:text-[#F5F3EE] truncate">
                            {entry.subject}
                          </p>
                          <p className="text-[11px] font-mono text-stone-500 dark:text-[#A6A29A] truncate">
                            To: {entry.recipientEmail} · {entry.clientTag} ·{' '}
                            {formatShortDate(entry.sentAt)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* SECTION 6: GOOGLE CHAT (Spaces, Live Feed & Confirmed Posting)   */}
          {/* ================================================================ */}
          {activeSection === 'chat' && (
            <div className="space-y-5">
              {/* Google Chat Configuration / Prerequisite Notice when 404 App Not Found */}
              {chatConfigError && (
                <div
                  role="alert"
                  className="p-5 rounded-2xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 space-y-3"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle
                      className="w-5 h-5 text-amber-800 dark:text-amber-300 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="space-y-1.5 text-sm text-amber-950 dark:text-amber-100">
                      <p className="font-semibold">
                        One-time Google Chat App configuration required
                      </p>
                      <p className="text-xs font-mono bg-white/70 dark:bg-[#0F0F11]/60 px-3 py-2 rounded-lg border border-amber-200 dark:border-amber-800/60 break-words">
                        {chatConfigError}
                      </p>
                      <p className="text-xs leading-relaxed text-amber-900 dark:text-amber-200">
                        Google Chat API requires a <strong>Business or Enterprise Google Workspace</strong>{' '}
                        account (consumer <code>@gmail.com</code> accounts are not supported) and a
                        one-time Chat App profile (App name, Avatar URL, Description) in Google Cloud Console.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 pl-7">
                    <a
                      href={`https://console.cloud.google.com/apis/api/chat.googleapis.com/hangouts-chat?project=${encodeURIComponent(
                        FIREBASE_PROJECT_ID
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] text-[#F5F3EE] dark:text-[#111113]"
                    >
                      Open Google Chat API Configuration
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                    <button
                      type="button"
                      onClick={() => void loadChatSpaces()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-amber-400 dark:border-amber-700 bg-white dark:bg-[#17171B] text-[#141416] dark:text-[#F5F3EE] hover:bg-amber-100/60 dark:hover:bg-[#222228] cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      Retry Connection
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                {/* Left Column: Spaces List & New Space Creator */}
                <div className="xl:col-span-4 space-y-4">
                  <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-2xl overflow-hidden">
                    <div className="px-4 py-3.5 border-b border-[#E2DFD7] dark:border-[#2B2B33] flex items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-semibold text-[#141416] dark:text-[#F5F3EE]">
                          Google Chat Spaces
                        </h2>
                        <p className="text-[11px] text-stone-500 dark:text-[#A6A29A]">
                          Workspace team channels
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setShowNewChatSpaceForm((prev) => !prev)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] text-[#F5F3EE] dark:text-[#111113] cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          Space
                        </button>
                        <button
                          type="button"
                          onClick={() => void loadChatSpaces()}
                          aria-label="Refresh Google Chat spaces"
                          className="p-1.5 rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] text-stone-600 dark:text-[#A6A29A] hover:bg-[#EFECE6] dark:hover:bg-[#222228] cursor-pointer"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${chatSpacesLoading ? 'animate-spin' : ''}`}
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                    </div>

                    {showNewChatSpaceForm && (
                      <div className="p-4 border-b border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#131317] space-y-2.5">
                        <input
                          type="text"
                          value={newChatSpaceName}
                          onChange={(e) => setNewChatSpaceName(e.target.value)}
                          placeholder="e.g., Sunday Tech Readiness"
                          className="w-full px-3 py-2 text-xs rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE]"
                        />
                        <input
                          type="text"
                          value={newChatSpaceDesc}
                          onChange={(e) => setNewChatSpaceDesc(e.target.value)}
                          placeholder="Optional space description..."
                          className="w-full px-3 py-2 text-xs rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE]"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setShowNewChatSpaceForm(false)}
                            className="px-3 py-1.5 text-xs font-medium text-stone-600 dark:text-[#A6A29A] hover:text-[#141416] dark:hover:text-[#F5F3EE] cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={!newChatSpaceName.trim()}
                            onClick={requestCreateChatSpace}
                            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] text-[#F5F3EE] dark:text-[#111113] disabled:opacity-50 cursor-pointer"
                          >
                            Review &amp; Create
                          </button>
                        </div>
                      </div>
                    )}

                    {chatSpacesLoading ? (
                      <div className="p-4 space-y-2.5">
                        {[1, 2, 3].map((i) => (
                          <div
                            key={i}
                            className="h-12 rounded-xl bg-[#EFECE6] dark:bg-[#222228] animate-pulse"
                          />
                        ))}
                      </div>
                    ) : chatSpaces.length === 0 ? (
                      <div className="p-5 text-xs text-stone-500 dark:text-[#A6A29A] space-y-2 leading-relaxed">
                        <p className="font-medium text-[#141416] dark:text-[#F5F3EE]">
                          No Google Chat spaces returned yet.
                        </p>
                        <p>
                          Google Chat API requires a Business or Enterprise Google Workspace
                          account and an active Chat App configuration in Google Cloud Console.
                        </p>
                      </div>
                    ) : (
                      <div className="divide-y divide-[#E2DFD7] dark:divide-[#2B2B33] max-h-[460px] overflow-y-auto">
                        {chatSpaces.map((space) => {
                          const isSelected = selectedChatSpace?.name === space.name;
                          const label =
                            space.displayName ||
                            (space.spaceType === 'DIRECT_MESSAGE'
                              ? 'Direct Message'
                              : space.name);
                          return (
                            <button
                              key={space.name}
                              type="button"
                              onClick={() => {
                                setSelectedChatSpace(space);
                                void loadChatMessagesForSpace(space);
                              }}
                              className={`w-full px-4 py-3 text-left transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-[#EFECE6] dark:bg-[#222228]'
                                  : 'hover:bg-[#F6F5F1] dark:hover:bg-[#1C1C21]'
                              }`}
                            >
                              <p className="text-xs font-semibold text-[#141416] dark:text-[#F5F3EE] truncate">
                                {label}
                              </p>
                              <p className="text-[11px] font-mono text-stone-500 dark:text-[#A6A29A] truncate mt-0.5">
                                {space.spaceType || space.type || 'SPACE'} · {space.name}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Column: Active Space Messages & Confirmed Composer */}
                <div className="xl:col-span-8 space-y-4">
                  <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-2xl overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-[#E2DFD7] dark:border-[#2B2B33] flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-[#141416] dark:text-[#F5F3EE] truncate">
                          {selectedChatSpace
                            ? selectedChatSpace.displayName || selectedChatSpace.name
                            : 'Select a Google Chat Space'}
                        </h3>
                        {selectedChatSpace?.spaceDetails?.description && (
                          <p className="text-xs text-stone-500 dark:text-[#A6A29A] truncate">
                            {selectedChatSpace.spaceDetails.description}
                          </p>
                        )}
                      </div>
                      {selectedChatSpace && (
                        <button
                          type="button"
                          onClick={() => void loadChatMessagesForSpace(selectedChatSpace)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] text-xs font-medium text-[#141416] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#222228] cursor-pointer"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${chatMessagesLoading ? 'animate-spin' : ''}`}
                            aria-hidden="true"
                          />
                          Refresh
                        </button>
                      )}
                    </div>

                    {/* Message Feed */}
                    <div className="p-5 min-h-[240px] max-h-[380px] overflow-y-auto space-y-3 bg-[#F6F5F1]/50 dark:bg-[#0F0F11]/40">
                      {!selectedChatSpace ? (
                        <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                          Choose a Google Chat space on the left to inspect recent updates or send
                          a confirmed message.
                        </p>
                      ) : chatMessagesLoading ? (
                        <div className="space-y-3">
                          {[1, 2, 3].map((i) => (
                            <div
                              key={i}
                              className="h-16 rounded-xl bg-[#EFECE6] dark:bg-[#222228] animate-pulse"
                            />
                          ))}
                        </div>
                      ) : chatMessages.length === 0 ? (
                        <p className="text-xs text-stone-500 dark:text-[#A6A29A]">
                          No messages in this space yet. Compose an update below to start the
                          thread.
                        </p>
                      ) : (
                        [...chatMessages].reverse().map((msg) => (
                          <div
                            key={msg.name}
                            className="p-3.5 rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#17171B] space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[#141416] dark:text-[#F5F3EE]">
                                {msg.sender?.displayName || msg.sender?.name || 'Workspace Member'}
                              </span>
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] font-mono text-stone-500 dark:text-[#A6A29A]">
                                  {formatShortDate(msg.createTime)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => requestDeleteChatMessage(msg)}
                                  aria-label="Delete message"
                                  className="p-1 text-stone-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            <p className="text-xs text-stone-700 dark:text-[#D4D0C8] whitespace-pre-wrap leading-relaxed">
                              {msg.text || msg.formattedText || '(Attachment or card message)'}
                            </p>
                          </div>
                        ))
                      )}
                    </div>

                    {/* Composer with Quick LineCheck Update Templates */}
                    <div className="p-5 border-t border-[#E2DFD7] dark:border-[#2B2B33] space-y-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-medium text-stone-500 dark:text-[#A6A29A]">
                          Quick draft:
                        </span>
                        {[
                          {
                            label: 'Friday LineCheck Clear',
                            text: `[${effectiveClientTag}] Friday LineCheck complete: Kids Check-In printers, Sanctuary Wi-Fi, and livestream encoder tested green for Sunday.`,
                          },
                          {
                            label: '30-Min Call Summary',
                            text: `[${effectiveClientTag}] 30-Min Discovery Call notes and next-step priorities have been saved in Drive.`,
                          },
                          {
                            label: 'Sunday Exception Logged',
                            text: `[${effectiveClientTag}] Flagged a pre-Sunday tech item for review before 8:00 AM soundcheck. Details in Operations Hub.`,
                          },
                        ].map((tpl) => (
                          <button
                            key={tpl.label}
                            type="button"
                            onClick={() => setChatMessageDraft(tpl.text)}
                            className="px-2.5 py-1 rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#131317] hover:border-[#B46E15] dark:hover:border-[#D99B38] text-[11px] font-medium text-[#141416] dark:text-[#D4D0C8] cursor-pointer"
                          >
                            {tpl.label}
                          </button>
                        ))}
                      </div>

                      <textarea
                        rows={3}
                        value={chatMessageDraft}
                        onChange={(e) => setChatMessageDraft(e.target.value)}
                        disabled={!selectedChatSpace}
                        placeholder={
                          selectedChatSpace
                            ? `Post an update to ${selectedChatSpace.displayName || selectedChatSpace.name}...`
                            : 'Select a space above to compose a Google Chat message...'
                        }
                        className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE] disabled:opacity-50"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="text-[11px] text-stone-500 dark:text-[#A6A29A]">
                          You will confirm the target space and text before sending.
                        </span>
                        <button
                          type="button"
                          disabled={!selectedChatSpace || !chatMessageDraft.trim()}
                          onClick={requestSendChatMessage}
                          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] text-[#F5F3EE] dark:text-[#111113] disabled:opacity-50 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" aria-hidden="true" />
                          Review &amp; Send Message
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ==================================================================== */}
      {/* EXPLICIT USER CONFIRMATION MODAL (ALL WRITE / SEND / TRASH ACTIONS)  */}
      {/* ==================================================================== */}
      {pendingAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="workspace-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-lg bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-2xl shadow-xl overflow-hidden">
            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <h2
                    id="workspace-confirm-title"
                    className="font-display text-lg font-bold text-[#141416] dark:text-[#F5F3EE]"
                  >
                    {pendingAction.title}
                  </h2>
                  <p className="text-sm text-stone-600 dark:text-[#A6A29A]">
                    {pendingAction.description}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={confirmBusy}
                  onClick={() => setPendingAction(null)}
                  aria-label="Close confirmation dialog"
                  className="p-1 text-stone-400 hover:text-[#141416] dark:hover:text-[#F5F3EE] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <dl className="rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#0F0F11] divide-y divide-[#E2DFD7] dark:divide-[#2B2B33] text-xs">
                {pendingAction.details.map((row) => (
                  <div key={row.label} className="px-4 py-2.5 grid grid-cols-3 gap-2">
                    <dt className="font-medium text-stone-500 dark:text-[#A6A29A]">
                      {row.label}
                    </dt>
                    <dd className="col-span-2 text-[#141416] dark:text-[#F5F3EE] break-words whitespace-pre-wrap">
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={confirmBusy}
                  onClick={() => setPendingAction(null)}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] text-[#141416] dark:text-[#F5F3EE] hover:bg-[#EFECE6] dark:hover:bg-[#222228] cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={confirmBusy}
                  onClick={() => void executePendingConfirmation()}
                  className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg cursor-pointer disabled:opacity-60 ${
                    pendingAction.destructive
                      ? 'bg-red-700 hover:bg-red-800 dark:bg-red-600 dark:hover:bg-red-500 text-white'
                      : 'bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] text-[#F5F3EE] dark:text-[#111113]'
                  }`}
                >
                  {confirmBusy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  {pendingAction.confirmLabel}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

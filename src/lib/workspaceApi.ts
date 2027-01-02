import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

export const GOOGLE_MIME = {
  FOLDER: 'application/vnd.google-apps.folder',
  SPREADSHEET: 'application/vnd.google-apps.spreadsheet',
  DOCUMENT: 'application/vnd.google-apps.document',
} as const;

export class WorkspaceAuthError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'WorkspaceAuthError';
    this.status = status;
  }
}

export class GoogleChatConfigError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'GoogleChatConfigError';
    this.status = status;
  }
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
  size?: string;
  owners?: { displayName?: string; emailAddress?: string }[];
}

export interface PickedDriveFile {
  id: string;
  name: string;
  mimeType: string;
  url: string;
}

export interface SheetTabInfo {
  sheetId: number;
  title: string;
  rowCount?: number;
  columnCount?: number;
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheets: SheetTabInfo[];
}

export interface GoogleDocDetail {
  documentId: string;
  title: string;
  textContent: string;
  endIndex: number;
  webViewLink: string;
}

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  snippet: string;
  labelIds: string[];
}

export interface GoogleChatSpace {
  name: string;
  spaceType?: string;
  type?: string;
  displayName?: string;
  singleUserBotDm?: boolean;
  spaceThreadingState?: string;
  spaceDetails?: {
    description?: string;
    guidelines?: string;
  };
}

export interface GoogleChatMessage {
  name: string;
  sender?: {
    name?: string;
    displayName?: string;
    type?: string;
  };
  createTime?: string;
  text?: string;
  formattedText?: string;
  thread?: {
    name?: string;
  };
}

export interface SavedWorkspaceFile {
  id: string;
  ownerId: string;
  clientTag: string;
  driveFileId: string;
  name: string;
  mimeType: string;
  webViewLink: string | null;
  source: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LoggedEmailFollowUp {
  id: string;
  ownerId: string;
  clientTag: string;
  recipientEmail: string;
  subject: string;
  gmailMessageId: string | null;
  gmailThreadId: string | null;
  sentAt: string;
}

async function workspaceFetch<T>(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...init, headers });

  if (res.status === 401) {
    throw new WorkspaceAuthError(
      'Your Google Workspace session expired. Please reconnect your Google account.',
      401
    );
  }

  if (!res.ok) {
    let errorMessage = `Google Workspace request failed (${res.status}).`;
    try {
      const payload = (await res.json()) as {
        error?: { message?: string; status?: string };
      };
      if (payload?.error?.message) {
        errorMessage = payload.error.message;
      }
    } catch {
      // ignore non-JSON error body
    }

    if (
      res.status === 404 &&
      url.startsWith('https://chat.googleapis.com/') &&
      (errorMessage.toLowerCase().includes('chat app not found') ||
        errorMessage.toLowerCase().includes('configure the app'))
    ) {
      throw new GoogleChatConfigError(errorMessage, 404);
    }

    if (
      res.status === 403 &&
      (errorMessage.toLowerCase().includes('insufficient') ||
        errorMessage.toLowerCase().includes('permission') ||
        errorMessage.toLowerCase().includes('scope'))
    ) {
      throw new WorkspaceAuthError(
        'Additional Google Workspace permissions are required. Please reconnect and approve access.',
        403
      );
    }
    throw new Error(errorMessage);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

// ============================================================================
// Google Drive API v3
// ============================================================================

export async function listDriveFiles(
  accessToken: string,
  options: {
    search?: string;
    mimeType?: string;
    pageSize?: number;
  } = {}
): Promise<DriveFileItem[]> {
  const clauses: string[] = ['trashed = false'];
  if (options.mimeType) {
    clauses.push(`mimeType = '${options.mimeType.replace(/'/g, "\\'")}'`);
  }
  if (options.search?.trim()) {
    const escaped = options.search.trim().replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    clauses.push(`name contains '${escaped}'`);
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    orderBy: 'modifiedTime desc',
    pageSize: String(options.pageSize ?? 20),
    fields:
      'files(id,name,mimeType,modifiedTime,webViewLink,size,owners(displayName,emailAddress))',
  });

  const data = await workspaceFetch<{ files?: DriveFileItem[] }>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );

  return data.files ?? [];
}

export async function createDriveFolder(
  accessToken: string,
  name: string
): Promise<DriveFileItem> {
  const params = new URLSearchParams({
    fields: 'id,name,mimeType,modifiedTime,webViewLink',
  });

  return workspaceFetch<DriveFileItem>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        name: name.trim(),
        mimeType: GOOGLE_MIME.FOLDER,
      }),
    }
  );
}

export async function trashDriveFile(
  accessToken: string,
  fileId: string
): Promise<void> {
  await workspaceFetch<DriveFileItem>(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify({ trashed: true }),
    }
  );
}

// ============================================================================
// Google Picker API (No Developer Key — OAuth Token + Ancestor Origin)
// ============================================================================

declare global {
  interface Window {
    gapi?: {
      load: (api: string, callback: () => void) => void;
    };
    google?: {
      picker?: {
        ViewId: {
          DOCS: string;
          SPREADSHEETS: string;
          DOCUMENTS: string;
        };
        Action: {
          PICKED: string;
          CANCEL: string;
        };
        Response: {
          ACTION: string;
          DOCUMENTS: string;
        };
        Document: {
          ID: string;
          NAME: string;
          MIME_TYPE: string;
          URL: string;
        };
        PickerBuilder: new () => {
          addView: (viewId: string) => unknown;
          setOAuthToken: (token: string) => unknown;
          setOrigin: (origin: string) => unknown;
          setCallback: (cb: (data: Record<string, unknown>) => void) => unknown;
          build: () => { setVisible: (visible: boolean) => void };
        };
      };
    };
  }
}

function ensureGapiLoaded(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Picker requires a browser window.'));
  }

  if (window.gapi) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://apis.google.com/js/api.js"]'
    );

    const startedAt = Date.now();
    const waitForGlobal = () => {
      if (window.gapi) {
        resolve();
        return;
      }
      if (Date.now() - startedAt > 8000) {
        reject(new Error('Google Picker script timed out while loading.'));
        return;
      }
      window.setTimeout(waitForGlobal, 100);
    };

    if (existing) {
      waitForGlobal();
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://apis.google.com/js/api.js';
    script.async = true;
    script.defer = true;
    script.onload = () => waitForGlobal();
    script.onerror = () =>
      reject(new Error('Unable to load Google Picker API script.'));
    document.head.appendChild(script);
  });
}

export async function openGooglePicker(
  accessToken: string,
  mode: 'all' | 'spreadsheets' | 'documents' = 'all'
): Promise<PickedDriveFile | null> {
  await ensureGapiLoaded();

  return new Promise((resolve, reject) => {
    if (!window.gapi) {
      reject(new Error('Google API loader is unavailable.'));
      return;
    }

    window.gapi.load('picker', () => {
      const pickerApi = window.google?.picker;
      if (!pickerApi) {
        reject(new Error('Google Picker failed to initialize.'));
        return;
      }

      const viewId =
        mode === 'spreadsheets'
          ? pickerApi.ViewId.SPREADSHEETS
          : mode === 'documents'
            ? pickerApi.ViewId.DOCUMENTS
            : pickerApi.ViewId.DOCS;

      const ancestorOrigins = window.location.ancestorOrigins;
      const pickerOrigin =
        ancestorOrigins && ancestorOrigins.length > 0
          ? ancestorOrigins[0]
          : window.location.origin;

      const builder = new pickerApi.PickerBuilder();
      builder.addView(viewId);
      builder.setOAuthToken(accessToken);
      builder.setOrigin(pickerOrigin);
      builder.setCallback((data: Record<string, unknown>) => {
        const action = data[pickerApi.Response.ACTION];
        if (action === pickerApi.Action.PICKED) {
          const docs = data[pickerApi.Response.DOCUMENTS] as
            | Record<string, string>[]
            | undefined;
          const doc = docs?.[0];
          if (!doc) {
            resolve(null);
            return;
          }
          resolve({
            id: doc[pickerApi.Document.ID] ?? '',
            name: doc[pickerApi.Document.NAME] ?? 'Untitled Drive File',
            mimeType: doc[pickerApi.Document.MIME_TYPE] ?? '',
            url: doc[pickerApi.Document.URL] ?? '',
          });
        } else if (action === pickerApi.Action.CANCEL) {
          resolve(null);
        }
      });

      const picker = builder.build();
      picker.setVisible(true);
    });
  });
}

// ============================================================================
// Google Sheets API v4 (Always inspect sheet tabs dynamically — never hardcode Sheet1)
// ============================================================================

function formatSheetRange(sheetTitle: string, cellRange: string): string {
  const escapedTitle = sheetTitle.replace(/'/g, "''");
  return encodeURIComponent(`'${escapedTitle}'!${cellRange}`);
}

export async function getSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMetadata> {
  const params = new URLSearchParams({
    fields:
      'spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title,gridProperties(rowCount,columnCount))',
  });

  const raw = await workspaceFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: {
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }[];
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?${params.toString()}`,
    accessToken
  );

  return {
    spreadsheetId: raw.spreadsheetId,
    title: raw.properties?.title ?? 'Untitled Spreadsheet',
    spreadsheetUrl:
      raw.spreadsheetUrl ??
      `https://docs.google.com/spreadsheets/d/${raw.spreadsheetId}/edit`,
    sheets:
      raw.sheets?.map((sheet, index) => ({
        sheetId: sheet.properties?.sheetId ?? index,
        title: sheet.properties?.title ?? `Tab ${index + 1}`,
        rowCount: sheet.properties?.gridProperties?.rowCount,
        columnCount: sheet.properties?.gridProperties?.columnCount,
      })) ?? [],
  };
}

export async function readSheetValues(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string
): Promise<string[][]> {
  const encodedRange = formatSheetRange(sheetTitle, 'A1:Z100');
  const data = await workspaceFetch<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodedRange}`,
    accessToken
  );

  return data.values ?? [];
}

export async function appendSheetRow(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  values: string[]
): Promise<void> {
  const encodedRange = formatSheetRange(sheetTitle, 'A1');
  await workspaceFetch<unknown>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodedRange}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        values: [values],
      }),
    }
  );
}

export async function createSpreadsheet(
  accessToken: string,
  title: string,
  initialTabTitle: string,
  headerRow: string[]
): Promise<SpreadsheetMetadata> {
  const tabTitle = initialTabTitle.trim() || 'Tracker';
  const created = await workspaceFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: { properties?: { sheetId?: number; title?: string } }[];
  }>('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title: title.trim() },
      sheets: [{ properties: { title: tabTitle } }],
    }),
  });

  if (headerRow.length > 0) {
    await appendSheetRow(accessToken, created.spreadsheetId, tabTitle, headerRow);
  }

  return getSpreadsheetMetadata(accessToken, created.spreadsheetId);
}

// ============================================================================
// Google Docs API v1
// ============================================================================

interface DocParagraphElement {
  textRun?: { content?: string };
}

interface DocStructuralElement {
  endIndex?: number;
  paragraph?: { elements?: DocParagraphElement[] };
  table?: {
    tableRows?: {
      tableCells?: { content?: DocStructuralElement[] }[];
    }[];
  };
}

function extractTextFromStructuralElements(
  elements: DocStructuralElement[] = []
): string {
  const chunks: string[] = [];

  for (const el of elements) {
    if (el.paragraph?.elements) {
      const line = el.paragraph.elements
        .map((part) => part.textRun?.content ?? '')
        .join('');
      chunks.push(line);
    } else if (el.table?.tableRows) {
      for (const row of el.table.tableRows) {
        const cellTexts =
          row.tableCells?.map((cell) =>
            extractTextFromStructuralElements(cell.content).trim()
          ) ?? [];
        if (cellTexts.some(Boolean)) {
          chunks.push(`${cellTexts.join(' | ')}\n`);
        }
      }
    }
  }

  return chunks.join('');
}

export async function getGoogleDoc(
  accessToken: string,
  documentId: string
): Promise<GoogleDocDetail> {
  const doc = await workspaceFetch<{
    documentId: string;
    title?: string;
    body?: { content?: DocStructuralElement[] };
  }>(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}`,
    accessToken
  );

  const content = doc.body?.content ?? [];
  const lastElement = content[content.length - 1];
  const endIndex = Math.max(1, (lastElement?.endIndex ?? 2) - 1);

  return {
    documentId: doc.documentId,
    title: doc.title ?? 'Untitled Document',
    textContent: extractTextFromStructuralElements(content).trim(),
    endIndex,
    webViewLink: `https://docs.google.com/document/d/${doc.documentId}/edit`,
  };
}

export async function createGoogleDoc(
  accessToken: string,
  title: string,
  initialBody?: string
): Promise<GoogleDocDetail> {
  const created = await workspaceFetch<{
    documentId: string;
    title?: string;
  }>('https://docs.googleapis.com/v1/documents', accessToken, {
    method: 'POST',
    body: JSON.stringify({ title: title.trim() }),
  });

  if (initialBody?.trim()) {
    await workspaceFetch<unknown>(
      `https://docs.googleapis.com/v1/documents/${encodeURIComponent(
        created.documentId
      )}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: [
            {
              insertText: {
                location: { index: 1 },
                text: `${initialBody.trim()}\n`,
              },
            },
          ],
        }),
      }
    );
  }

  return getGoogleDoc(accessToken, created.documentId);
}

export async function appendTextToGoogleDoc(
  accessToken: string,
  documentId: string,
  textToAppend: string
): Promise<GoogleDocDetail> {
  const latest = await getGoogleDoc(accessToken, documentId);
  const prefix = latest.textContent.length > 0 ? '\n\n' : '';
  await workspaceFetch<unknown>(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(
      documentId
    )}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            insertText: {
              location: { index: latest.endIndex },
              text: `${prefix}${textToAppend.trim()}\n`,
            },
          },
        ],
      }),
    }
  );

  return getGoogleDoc(accessToken, documentId);
}

// ============================================================================
// Gmail API v1
// ============================================================================

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

export async function listGmailMessages(
  accessToken: string,
  query = '',
  maxResults = 12
): Promise<GmailMessageSummary[]> {
  const params = new URLSearchParams({
    maxResults: String(maxResults),
  });
  if (query.trim()) {
    params.set('q', query.trim());
  }

  const list = await workspaceFetch<{
    messages?: { id: string; threadId: string }[];
  }>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`,
    accessToken
  );

  const refs = list.messages ?? [];
  if (refs.length === 0) return [];

  const details = await Promise.all(
    refs.map((ref) =>
      workspaceFetch<{
        id: string;
        threadId: string;
        snippet?: string;
        labelIds?: string[];
        payload?: {
          headers?: { name: string; value: string }[];
        };
      }>(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
          ref.id
        )}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Date`,
        accessToken
      )
    )
  );

  return details.map((msg) => {
    const headers = msg.payload?.headers ?? [];
    const getHeader = (name: string) =>
      headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ??
      '';
    return {
      id: msg.id,
      threadId: msg.threadId,
      subject: getHeader('Subject') || '(No subject)',
      from: getHeader('From') || 'Unknown sender',
      to: getHeader('To'),
      date: getHeader('Date'),
      snippet: msg.snippet ?? '',
      labelIds: msg.labelIds ?? [],
    };
  });
}

export async function sendGmailMessage(
  accessToken: string,
  payload: { to: string; subject: string; body: string }
): Promise<{ id: string; threadId: string }> {
  const rawMessage = [
    `To: ${sanitizeHeaderValue(payload.to)}`,
    `Subject: ${sanitizeHeaderValue(payload.subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    payload.body,
  ].join('\r\n');

  return workspaceFetch<{ id: string; threadId: string }>(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        raw: toBase64Url(rawMessage),
      }),
    }
  );
}

// ============================================================================
// Google Chat API v1 (Requires Business/Enterprise Workspace & Chat App Config)
// ============================================================================

export async function listChatSpaces(
  accessToken: string,
  pageSize = 30
): Promise<GoogleChatSpace[]> {
  const params = new URLSearchParams({
    pageSize: String(pageSize),
  });
  const data = await workspaceFetch<{ spaces?: GoogleChatSpace[] }>(
    `https://chat.googleapis.com/v1/spaces?${params.toString()}`,
    accessToken
  );
  return data.spaces ?? [];
}

export async function createChatSpace(
  accessToken: string,
  displayName: string,
  description?: string
): Promise<GoogleChatSpace> {
  const body: Record<string, unknown> = {
    spaceType: 'SPACE',
    displayName: displayName.trim(),
  };
  if (description?.trim()) {
    body.spaceDetails = { description: description.trim() };
  }

  return workspaceFetch<GoogleChatSpace>(
    'https://chat.googleapis.com/v1/spaces',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );
}

export async function listChatMessages(
  accessToken: string,
  spaceName: string,
  pageSize = 30
): Promise<GoogleChatMessage[]> {
  const normalized = spaceName.startsWith('spaces/') ? spaceName : `spaces/${spaceName}`;
  const params = new URLSearchParams({
    pageSize: String(pageSize),
    orderBy: 'createTime desc',
  });
  const data = await workspaceFetch<{ messages?: GoogleChatMessage[] }>(
    `https://chat.googleapis.com/v1/${normalized}/messages?${params.toString()}`,
    accessToken
  );
  return data.messages ?? [];
}

export async function sendChatMessage(
  accessToken: string,
  spaceName: string,
  text: string
): Promise<GoogleChatMessage> {
  const normalized = spaceName.startsWith('spaces/') ? spaceName : `spaces/${spaceName}`;
  return workspaceFetch<GoogleChatMessage>(
    `https://chat.googleapis.com/v1/${normalized}/messages`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        text: text.trim(),
      }),
    }
  );
}

export async function deleteChatMessage(
  accessToken: string,
  messageName: string
): Promise<void> {
  await workspaceFetch<void>(
    `https://chat.googleapis.com/v1/${messageName}`,
    accessToken,
    {
      method: 'DELETE',
    }
  );
}

// ============================================================================
// Firestore Backed Workspace Links & Email Follow-Up Log (Netlify-Portable)
// ============================================================================

const WORKSPACE_FILES_COLLECTION = 'workspaceFiles';
const WORKSPACE_EMAILS_COLLECTION = 'workspaceEmailLogs';
const ALLOWED_WORKSPACE_SOURCES = new Set(['picker', 'drive', 'sheets', 'docs']);

function toIsoDate(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

function buildSafeDocId(prefix: string, rawKey: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  const cleanKey = rawKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 62);
  const id = `${cleanPrefix}_${cleanKey}`.slice(0, 127);
  return id || `doc_${Date.now()}`;
}

function isSafeHttpUrl(url: string): boolean {
  if (!url) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function fetchSavedWorkspaceFiles(): Promise<SavedWorkspaceFile[]> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return [];
  const uid = user.uid;

  try {
    const q = query(
      collection(db, WORKSPACE_FILES_COLLECTION),
      where('ownerId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    const items: SavedWorkspaceFile[] = snap.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        ownerId: String(data.ownerId ?? uid),
        clientTag: String(data.clientTag ?? 'General'),
        driveFileId: String(data.driveFileId ?? ''),
        name: String(data.name ?? 'Untitled File'),
        mimeType: String(data.mimeType ?? ''),
        webViewLink: typeof data.webViewLink === 'string' && data.webViewLink ? data.webViewLink : null,
        source: String(data.source ?? 'picker'),
        notes: typeof data.notes === 'string' && data.notes ? data.notes : null,
        createdAt: toIsoDate(data.createdAt),
        updatedAt: toIsoDate(data.updatedAt),
      };
    });
    return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, WORKSPACE_FILES_COLLECTION);
  }
}

export async function saveWorkspaceFile(input: {
  clientTag: string;
  driveFileId: string;
  name: string;
  mimeType: string;
  webViewLink?: string | null;
  source: 'picker' | 'drive' | 'sheets' | 'docs';
  notes?: string | null;
}): Promise<SavedWorkspaceFile> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Verified Google account required to save pinned Workspace files.');
  }
  const uid = user.uid;

  const driveFileId = input.driveFileId.trim().slice(0, 200);
  const name = input.name.trim().slice(0, 260);
  const mimeType = input.mimeType.trim().slice(0, 180);
  const clientTag = (input.clientTag.trim() || 'General').slice(0, 120);
  const source = ALLOWED_WORKSPACE_SOURCES.has(input.source) ? input.source : 'picker';
  const webViewLink = (input.webViewLink ?? '').trim().slice(0, 1000);
  const notes = (input.notes ?? '').trim().slice(0, 600);

  if (!driveFileId || !name || !mimeType) {
    throw new Error('File ID, name, and MIME type are required.');
  }
  if (!isSafeHttpUrl(webViewLink)) {
    throw new Error('Invalid file link URL.');
  }

  const docId = buildSafeDocId(uid, driveFileId);
  const docPath = `${WORKSPACE_FILES_COLLECTION}/${docId}`;
  const docRef = doc(db, WORKSPACE_FILES_COLLECTION, docId);
  const nowIso = new Date().toISOString();

  try {
    const existing = await getDoc(docRef);
    if (existing.exists()) {
      await updateDoc(docRef, {
        clientTag,
        name,
        mimeType,
        webViewLink,
        source,
        notes,
        updatedAt: serverTimestamp(),
      });
      const existingData = existing.data();
      return {
        id: docId,
        ownerId: uid,
        clientTag,
        driveFileId,
        name,
        mimeType,
        webViewLink: webViewLink || null,
        source,
        notes: notes || null,
        createdAt: toIsoDate(existingData.createdAt),
        updatedAt: nowIso,
      };
    }

    await setDoc(docRef, {
      ownerId: uid,
      clientTag,
      driveFileId,
      name,
      mimeType,
      webViewLink,
      source,
      notes,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      id: docId,
      ownerId: uid,
      clientTag,
      driveFileId,
      name,
      mimeType,
      webViewLink: webViewLink || null,
      source,
      notes: notes || null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteSavedWorkspaceFile(id: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Verified Google account required to remove pinned Workspace files.');
  }

  const docPath = `${WORKSPACE_FILES_COLLECTION}/${id}`;
  try {
    await deleteDoc(doc(db, WORKSPACE_FILES_COLLECTION, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function fetchLoggedEmails(): Promise<LoggedEmailFollowUp[]> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return [];
  const uid = user.uid;

  try {
    const q = query(
      collection(db, WORKSPACE_EMAILS_COLLECTION),
      where('ownerId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    const items: LoggedEmailFollowUp[] = snap.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        ownerId: String(data.ownerId ?? uid),
        clientTag: String(data.clientTag ?? 'General'),
        recipientEmail: String(data.recipientEmail ?? ''),
        subject: String(data.subject ?? ''),
        gmailMessageId:
          typeof data.gmailMessageId === 'string' && data.gmailMessageId
            ? data.gmailMessageId
            : null,
        gmailThreadId:
          typeof data.gmailThreadId === 'string' && data.gmailThreadId
            ? data.gmailThreadId
            : null,
        sentAt: toIsoDate(data.sentAt),
      };
    });
    return items.sort((a, b) => b.sentAt.localeCompare(a.sentAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, WORKSPACE_EMAILS_COLLECTION);
  }
}

export async function logSentEmail(input: {
  clientTag: string;
  recipientEmail: string;
  subject: string;
  gmailMessageId?: string | null;
  gmailThreadId?: string | null;
}): Promise<LoggedEmailFollowUp> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Verified Google account required to log sent emails.');
  }
  const uid = user.uid;

  const recipientEmail = input.recipientEmail.trim().slice(0, 254);
  const subject = input.subject.trim().slice(0, 300);
  const clientTag = (input.clientTag.trim() || 'General').slice(0, 120);
  const gmailMessageId = (input.gmailMessageId ?? '').trim().slice(0, 160);
  const gmailThreadId = (input.gmailThreadId ?? '').trim().slice(0, 160);

  if (!recipientEmail || !recipientEmail.includes('@') || !subject) {
    throw new Error('Valid recipient email and subject are required.');
  }

  const docId = buildSafeDocId(uid, `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const docPath = `${WORKSPACE_EMAILS_COLLECTION}/${docId}`;
  const nowIso = new Date().toISOString();

  try {
    await setDoc(doc(db, WORKSPACE_EMAILS_COLLECTION, docId), {
      ownerId: uid,
      clientTag,
      recipientEmail,
      subject,
      gmailMessageId,
      gmailThreadId,
      sentAt: serverTimestamp(),
    });

    return {
      id: docId,
      ownerId: uid,
      clientTag,
      recipientEmail,
      subject,
      gmailMessageId: gmailMessageId || null,
      gmailThreadId: gmailThreadId || null,
      sentAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

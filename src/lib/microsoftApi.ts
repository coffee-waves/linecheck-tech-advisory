export interface MicrosoftAccountProfile {
  id: string;
  displayName: string;
  email: string;
  jobTitle?: string;
}

export interface MicrosoftAuthStatus {
  configured: boolean;
  connected: boolean;
  user: MicrosoftAccountProfile | null;
  callbackUrl: string;
}

export interface OneDriveItem {
  id: string;
  name: string;
  isFolder: boolean;
  childCount?: number;
  mimeType: string;
  size: number;
  lastModifiedDateTime: string | null;
  webUrl: string | null;
}

export interface OutlookMessageSummary {
  id: string;
  subject: string;
  fromName: string;
  fromEmail: string;
  receivedDateTime: string | null;
  bodyPreview: string;
  webLink: string | null;
  isRead: boolean;
}

export interface TeamsChatSummary {
  id: string;
  topic: string;
  chatType: string;
  lastUpdatedDateTime: string | null;
  webUrl: string | null;
}

export interface TeamsChatMessage {
  id: string;
  createdDateTime: string | null;
  senderName: string;
  text: string;
}

export class MicrosoftApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'MicrosoftApiError';
    this.status = status;
    this.code = code;
  }
}

export function isTrustedOAuthOrigin(origin: string): boolean {
  return origin === window.location.origin;
}

async function apiFetch<T>(input: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(input, {
    ...init,
    credentials: 'include',
    headers,
  });

  const data = (await response.json().catch(() => ({}))) as {
    error?: string;
    code?: string;
  } & T;

  if (!response.ok) {
    throw new MicrosoftApiError(
      data?.error || `Microsoft 365 request failed (${response.status}).`,
      response.status,
      data?.code
    );
  }

  return data;
}

export function fetchMicrosoftStatus(): Promise<MicrosoftAuthStatus> {
  return apiFetch<MicrosoftAuthStatus>('/api/auth/microsoft/status');
}

export async function fetchMicrosoftAuthUrl(): Promise<string> {
  const data = await apiFetch<{ url: string }>('/api/auth/microsoft/url');
  return data.url;
}

export async function disconnectMicrosoft(): Promise<void> {
  await apiFetch<{ ok: boolean }>('/api/auth/microsoft/logout', { method: 'POST' });
}

export async function listOneDriveFiles(search = ''): Promise<OneDriveItem[]> {
  const params = new URLSearchParams();
  if (search.trim()) params.set('search', search.trim());
  const qs = params.toString() ? `?${params.toString()}` : '';
  const data = await apiFetch<{ files: OneDriveItem[] }>(`/api/microsoft/files${qs}`);
  return data.files ?? [];
}

export async function createOneDriveFolder(name: string): Promise<OneDriveItem> {
  const data = await apiFetch<{ folder: OneDriveItem }>('/api/microsoft/folders', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
  return data.folder;
}

export async function deleteOneDriveItem(itemId: string): Promise<void> {
  await apiFetch<{ deletedId: string }>(`/api/microsoft/files/${encodeURIComponent(itemId)}`, {
    method: 'DELETE',
  });
}

export async function listOutlookMessages(query = ''): Promise<OutlookMessageSummary[]> {
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query.trim());
  const qs = params.toString() ? `?${params.toString()}` : '';
  const data = await apiFetch<{ messages: OutlookMessageSummary[] }>(`/api/microsoft/mail${qs}`);
  return data.messages ?? [];
}

export async function sendOutlookMessage(payload: {
  to: string;
  subject: string;
  body: string;
}): Promise<void> {
  await apiFetch<{ ok: boolean }>('/api/microsoft/mail/send', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function listTeamsChats(): Promise<TeamsChatSummary[]> {
  const data = await apiFetch<{ chats: TeamsChatSummary[] }>('/api/microsoft/chats');
  return data.chats ?? [];
}

export async function listTeamsChatMessages(chatId: string): Promise<TeamsChatMessage[]> {
  const data = await apiFetch<{ messages: TeamsChatMessage[] }>(
    `/api/microsoft/chats/${encodeURIComponent(chatId)}/messages`
  );
  return data.messages ?? [];
}

export async function sendTeamsChatMessage(chatId: string, text: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(
    `/api/microsoft/chats/${encodeURIComponent(chatId)}/messages`,
    {
      method: 'POST',
      body: JSON.stringify({ text }),
    }
  );
}

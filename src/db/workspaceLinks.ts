import { and, desc, eq } from 'drizzle-orm';
import { sqlDb } from './index.ts';
import {
  emailFollowUps,
  users,
  workspaceFiles,
  type EmailFollowUpRecord,
  type SqlUser,
  type WorkspaceFileRecord,
} from './schema.ts';

export interface UpsertWorkspaceFileInput {
  clientTag: string;
  driveFileId: string;
  name: string;
  mimeType: string;
  webViewLink?: string | null;
  source: string;
  notes?: string | null;
}

export interface CreateEmailFollowUpInput {
  clientTag: string;
  recipientEmail: string;
  subject: string;
  gmailMessageId?: string | null;
  gmailThreadId?: string | null;
}

export async function getOrCreateSqlUser(params: {
  uid: string;
  email: string;
  displayName?: string | null;
}): Promise<SqlUser> {
  try {
    const [row] = await sqlDb
      .insert(users)
      .values({
        uid: params.uid,
        email: params.email,
        displayName: params.displayName ?? null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: params.email,
          displayName: params.displayName ?? null,
          updatedAt: new Date(),
        },
      })
      .returning();

    return row;
  } catch (error) {
    console.error('Failed to upsert SQL user:', error);
    throw new Error('Failed to synchronize account record.', { cause: error });
  }
}

export async function listUserWorkspaceFiles(
  userId: number
): Promise<WorkspaceFileRecord[]> {
  try {
    return await sqlDb
      .select()
      .from(workspaceFiles)
      .where(eq(workspaceFiles.userId, userId))
      .orderBy(desc(workspaceFiles.updatedAt));
  } catch (error) {
    console.error('Failed to list workspace files:', error);
    throw new Error('Failed to load pinned Workspace files.', { cause: error });
  }
}

export async function upsertUserWorkspaceFile(
  userId: number,
  input: UpsertWorkspaceFileInput
): Promise<WorkspaceFileRecord> {
  try {
    const [row] = await sqlDb
      .insert(workspaceFiles)
      .values({
        userId,
        clientTag: input.clientTag,
        driveFileId: input.driveFileId,
        name: input.name,
        mimeType: input.mimeType,
        webViewLink: input.webViewLink ?? null,
        source: input.source,
        notes: input.notes ?? null,
      })
      .onConflictDoUpdate({
        target: [workspaceFiles.userId, workspaceFiles.driveFileId],
        set: {
          clientTag: input.clientTag,
          name: input.name,
          mimeType: input.mimeType,
          webViewLink: input.webViewLink ?? null,
          source: input.source,
          notes: input.notes ?? null,
          updatedAt: new Date(),
        },
      })
      .returning();

    return row;
  } catch (error) {
    console.error('Failed to save workspace file link:', error);
    throw new Error('Failed to save Workspace file link.', { cause: error });
  }
}

export async function deleteUserWorkspaceFile(
  userId: number,
  recordId: number
): Promise<boolean> {
  try {
    const deleted = await sqlDb
      .delete(workspaceFiles)
      .where(
        and(eq(workspaceFiles.id, recordId), eq(workspaceFiles.userId, userId))
      )
      .returning({ id: workspaceFiles.id });

    return deleted.length > 0;
  } catch (error) {
    console.error('Failed to delete workspace file link:', error);
    throw new Error('Failed to remove pinned Workspace file.', { cause: error });
  }
}

export async function listUserEmailFollowUps(
  userId: number
): Promise<EmailFollowUpRecord[]> {
  try {
    return await sqlDb
      .select()
      .from(emailFollowUps)
      .where(eq(emailFollowUps.userId, userId))
      .orderBy(desc(emailFollowUps.sentAt));
  } catch (error) {
    console.error('Failed to list email follow-ups:', error);
    throw new Error('Failed to load sent follow-up history.', { cause: error });
  }
}

export async function createUserEmailFollowUp(
  userId: number,
  input: CreateEmailFollowUpInput
): Promise<EmailFollowUpRecord> {
  try {
    const [row] = await sqlDb
      .insert(emailFollowUps)
      .values({
        userId,
        clientTag: input.clientTag,
        recipientEmail: input.recipientEmail,
        subject: input.subject,
        gmailMessageId: input.gmailMessageId ?? null,
        gmailThreadId: input.gmailThreadId ?? null,
      })
      .returning();

    return row;
  } catch (error) {
    console.error('Failed to log email follow-up:', error);
    throw new Error('Failed to log sent email follow-up.', { cause: error });
  }
}

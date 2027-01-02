import { relations } from 'drizzle-orm';
import {
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const workspaceFiles = pgTable(
  'workspace_files',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    clientTag: text('client_tag').notNull().default('General'),
    driveFileId: text('drive_file_id').notNull(),
    name: text('name').notNull(),
    mimeType: text('mime_type').notNull(),
    webViewLink: text('web_view_link'),
    source: text('source').notNull().default('picker'),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('workspace_files_user_drive_idx').on(
      table.userId,
      table.driveFileId
    ),
  ]
);

export const emailFollowUps = pgTable('email_follow_ups', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  clientTag: text('client_tag').notNull().default('General'),
  recipientEmail: text('recipient_email').notNull(),
  subject: text('subject').notNull(),
  gmailMessageId: text('gmail_message_id'),
  gmailThreadId: text('gmail_thread_id'),
  sentAt: timestamp('sent_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  workspaceFiles: many(workspaceFiles),
  emailFollowUps: many(emailFollowUps),
}));

export const workspaceFilesRelations = relations(workspaceFiles, ({ one }) => ({
  user: one(users, {
    fields: [workspaceFiles.userId],
    references: [users.id],
  }),
}));

export const emailFollowUpsRelations = relations(emailFollowUps, ({ one }) => ({
  user: one(users, {
    fields: [emailFollowUps.userId],
    references: [users.id],
  }),
}));

export type SqlUser = typeof users.$inferSelect;
export type WorkspaceFileRecord = typeof workspaceFiles.$inferSelect;
export type EmailFollowUpRecord = typeof emailFollowUps.$inferSelect;

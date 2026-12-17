// Types of the messages area. Mirrors the Rust views in crates/rustyex-core/src/view/. Change both together.

/** A person who replied in a thread. */
export interface ReplyAuthor { id: string; name: string; avatar: string | null }

export interface MessageView {
  id: string; roomId: string; parentId: string | null; authorId: string; authorName: string;
  authorAvatar: string | null; text: string; html: string | null; files: string[]; created: string;
  edited: boolean; isMine: boolean; replyCount: number;
  /** True when mentionedPeople contains me or "all". */
  mentionsMe: boolean;
  /** Replies in this thread that are new and not mine. */
  threadUnread: number;
  lastReplyAt: string | null;
  lastReplyAuthor: string | null;
  /** Plain text of the newest reply, at most 140 chars. */
  lastReplyPreview: string | null;
  /** Up to 3 people who replied, most recent first. */
  replyAuthors: ReplyAuthor[];
  /** For a reply: author of the parent message. */
  parentAuthor: string | null;
  /** For a reply: plain text of the parent message. */
  parentPreview: string | null;
}

/** A thread with activity, for the Threads view. */
export interface ThreadView {
  parent: MessageView;
  roomTitle: string;
  lastActivity: string;
  /** The newest replies, oldest first, at most 3. */
  replies: MessageView[];
}

/** A file for upload. data is base64 without a data: prefix. */
export interface UploadFile { fileName: string; mimeType: string; dataBase64: string }

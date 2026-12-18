import type { MeetingView, MemberView, MeView, MessageView, PersonalRoom, RoomView, SearchHit, Settings, SpaceDetails, ThreadView } from "../types";

export type Phase = "loading" | "login" | "ready";
export type Conn = "online" | "connecting" | "offline";

/** The person of a chat that does not exist yet. */
export interface DraftDirect { email: string; name: string; id: string | null; avatar: string | null }
/** The built-in views, or the id of a view that views/index.ts registers. */
export type View = "messaging" | "threads" | "meetings" | "mentions" | (string & {});
export type Chip = "all" | "unread" | "direct" | "spaces" | "mentions" | "vip" | "archived";
export type Tab = "messages" | "people" | "files" | "pins";
export type DialogName = "settings" | "createSpace" | "direct" | "rename" | null;

export interface MenuState { roomId: string; x: number; y: number }
/** A person that a menu, the profile card or the space picker works on. */
export interface PersonRef { id: string | null; name: string; email: string | null; avatar: string | null; /** Space where the person was shown, for "Remove from space". */ roomId?: string | null }
export interface PersonMenuState { person: PersonRef; x: number; y: number; /** Direct room row that opened the menu. Adds the room actions. */ roomId?: string | null }
export interface PersonalState { status: "idle" | "loading" | "ready" | "unavailable" | "error"; data: PersonalRoom | null; error: string }
export interface ToastAction { label: string; run: () => void }
export interface Toast { id: number; text: string; action?: ToastAction; /** More buttons after action. */ more?: ToastAction[] }
export interface ConfirmState { title: string; body: string; label: string; danger?: boolean; run: () => void | Promise<void> }
/** One file in the viewer. Missing fields come from a HEAD lookup. */
export interface ViewerItem { url: string; name?: string; size?: number | null; mimeType?: string | null; sender?: string | null; time?: string | null }
/** The file viewer. `items` are the files of one message or of the Files tab. */
export interface ViewerState { items: ViewerItem[]; index: number }

export interface AppState {
  phase: Phase;
  me: MeView | null;
  loginError: string;
  loggingIn: boolean;
  view: View;
  rooms: RoomView[];
  roomFilter: string;
  chip: Chip;
  selectedId: string | null;
  tab: Tab;
  messages: Record<string, MessageView[]>;
  noMore: Record<string, boolean>;
  loadingOlder: boolean;
  loadingMessages: boolean;
  thread: MessageView | null;
  threadMessages: MessageView[];
  drafts: Record<string, string>;
  members: Record<string, MemberView[]>;
  meetings: MeetingView[];
  meetingsLoading: boolean;
  mentions: SearchHit[];
  mentionsLoading: boolean;
  threads: ThreadView[];
  threadsLoading: boolean;
  settings: Settings;
  conn: Conn;
  /** True when the refresh token ended. A dialog asks the user to log in again. */
  sessionEnded: boolean;
  toasts: Toast[];
  paletteOpen: boolean;
  searchOpen: boolean;
  menu: MenuState | null;
  collapsed: Record<string, boolean>;
  dialog: DialogName;
  confirm: ConfirmState | null;
  viewer: ViewerState | null;
  /** Request to scroll to and highlight a message. n changes on each request. */
  jump: { id: string; n: number } | null;
  /** Request to focus a composer. n changes on each request. */
  focusReq: { key: string; n: number } | null;
  /** Presence by person id. Missing means unknown. */
  presence: Record<string, string | null>;
  personMenu: PersonMenuState | null;
  profile: PersonRef | null;
  addToSpace: PersonRef | null;
  /** Space whose details panel is open. */
  detailsRoomId: string | null;
  /** Space that the edit dialog works on. */
  editRoomId: string | null;
  /** Live space details by room id, loaded when a menu or the details panel opens. */
  details: Record<string, SpaceDetails>;
  /** Email that the "Message a person" dialog starts with. */
  directPrefill: string | null;
  /** A person without a direct room. The center shows an empty chat until the first message creates the room. */
  draftDirect: DraftDirect | null;
  personalOpen: boolean;
  personal: PersonalState;
  /** Text that the search panel and the palette start with. Used for demo screenshots. */
  searchSeed: string;
  paletteSeed: string;
}

export const app: AppState = $state({
  phase: "loading",
  me: null,
  loginError: "",
  loggingIn: false,
  view: "messaging",
  rooms: [],
  roomFilter: "",
  chip: "all",
  selectedId: null,
  tab: "messages",
  messages: {},
  noMore: {},
  loadingOlder: false,
  loadingMessages: false,
  thread: null,
  threadMessages: [],
  drafts: {},
  members: {},
  meetings: [],
  meetingsLoading: false,
  mentions: [],
  mentionsLoading: false,
  threads: [],
  threadsLoading: false,
  settings: {
    theme: "system", palette: "copper", density: "comfortable", sendOnEnter: true, oauthClientId: null, oauthClientSecret: null, bridge: true, notifications: true, inAppCalls: true,
    showThreadReplies: false, groupMinutes: 5, undoSendSeconds: 5, timeFormat: "system", micDeviceId: null, cameraDeviceId: null, speakerDeviceId: null, fontSize: 14, zoom: 1,
  },
  conn: "connecting",
  sessionEnded: false,
  toasts: [],
  paletteOpen: false,
  searchOpen: false,
  menu: null,
  collapsed: loadJson("rustyex.collapsed", {}),
  dialog: null,
  confirm: null,
  viewer: null,
  jump: null,
  focusReq: null,
  presence: {},
  personMenu: null,
  profile: null,
  addToSpace: null,
  detailsRoomId: null,
  editRoomId: null,
  details: {},
  directPrefill: null,
  draftDirect: null,
  personalOpen: false,
  personal: { status: "idle", data: null, error: "" },
  searchSeed: "",
  paletteSeed: "",
});

/** Current time for relative labels. Updated every 30 seconds. */
export const clock = $state({ now: Date.now() });
if (typeof window !== "undefined") setInterval(() => { clock.now = Date.now(); }, 30_000);

function loadJson<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

// ---------- toasts ----------

let toastId = 1;
export function notify(text: string, action?: ToastAction): number {
  const id = toastId++;
  app.toasts.push({ id, text, action });
  if (app.toasts.length > 4) app.toasts.shift();
  setTimeout(() => dismissToast(id), action ? 12_000 : 6_000);
  return id;
}
/** A toast with several buttons. It stays longer, so there is time to choose. */
export function notifyActions(text: string, actions: ToastAction[]) {
  if (actions.length === 0) { notify(text); return; }
  const id = toastId++;
  app.toasts.push({ id, text, action: actions[0], more: actions.slice(1) });
  if (app.toasts.length > 4) app.toasts.shift();
  setTimeout(() => dismissToast(id), 20_000);
}
export function dismissToast(id: number) {
  app.toasts = app.toasts.filter((t) => t.id !== id);
}

export function askConfirm(c: ConfirmState) { app.confirm = c; }

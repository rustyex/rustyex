import { api, isTauri, onCoreEvent } from "../api";
import { errText } from "../util";
import { app, notify } from "./core.svelte";
import { visibleRooms } from "./sections.svelte";
import { startPresence, stopPresence } from "./presence.svelte";
import { setView, loadThreads } from "./views.svelte";
import { selectRoom } from "./rooms.svelte";
import { openThread } from "./threads.svelte";
import { handleEvent } from "./events.svelte";
import { applyHealth } from "./health.svelte";
import { openDetails, openDraftDirect, openPersonalRoom } from "./spaces.svelte";
import { applyTheme, updateSettings } from "./settings.svelte";
import { openPalette, openSearch } from "./overlays.svelte";
import { startReadBridge, stopReadBridge } from "./read.svelte";
import { startAvatars, stopAvatars } from "./avatars.svelte";
import { stopFavorites } from "./favorites.svelte";
import { resetStatus } from "../bridge/status";
import { startOutbox, stopOutbox } from "./outbox.svelte";
import { startMeetingReminders, stopMeetingReminders } from "./meetings.svelte";
import { startOutOfOfficeClock, stopOutOfOfficeClock } from "./ownStatus.svelte";
import { initCalling, stopCalling, type PersonLicenseInfo } from "../calling";
import { registerRailView } from "../views";
import CallingView from "../views/CallingView.svelte";

// ---------- session ----------

let unlisten: (() => void) | null = null;

export async function init() {
  applyTheme();
  try {
    const status = await api.sessionStatus();
    if (status === "loggedIn") await enter();
    else app.phase = "login";
  } catch (e) {
    app.loginError = errText(e);
    app.phase = "login";
  }
}

async function enter() {
  const [me, settings] = await Promise.all([api.me(), api.getSettings().catch(() => app.settings)]);
  app.me = me;
  app.settings = settings;
  applyHealth("loggedIn");
  applyTheme();
  app.rooms = await api.rooms();
  app.phase = "ready";
  void loadThreads(true);
  startPresence();
  void startOutbox();
  startMeetingReminders();
  startOutOfOfficeClock();
  void startCalling();
  if (!unlisten) unlisten = await onCoreEvent(handleEvent);
  if (isTauri) void startReadBridge().catch((e) => console.warn("The read bridge did not start.", errText(e)));
  void startAvatars();
  const first = visibleRooms()[0];
  if (first && !app.selectedId) await selectRoom(first.id);
  if (!isTauri) await demoHooks();
}

/** Detects the calling license. The Calling item shows in the rail only when a backend started. */
async function startCalling() {
  // The person record of the API carries the license fields. The view type of rustyex does not list them yet.
  const enabled = await initCalling(app.me as PersonLicenseInfo | null);
  registerRailView({ id: "calling", label: "Calling", icon: "phone", component: CallingView, order: 60, enabled });
}

/** In demo mode, ?view=threads and ?open=thread show these states for screenshots. */
async function demoHooks() {
  const q = new URLSearchParams(location.search);
  if (q.get("colors")) await updateSettings({ palette: q.get("colors")! });
  if (q.get("transparency") === "reduced") await updateSettings({ reduceTransparency: true });
  if (q.has("vibrancy")) await updateSettings({ windowVibrancy: true });
  if (q.get("view") === "threads") setView("threads");
  if (q.get("view") === "meetings") setView("meetings");
  if (q.get("view") === "saved") setView("saved");
  if (q.get("view") === "calling") setView("calling");
  if (q.has("openMessage")) { const [roomId, messageId] = q.get("openMessage")!.split(":"); handleEvent({ kind: "openMessage", roomId, messageId }); }
  if (q.get("search")) { app.searchSeed = q.get("search")!; openSearch(); }
  if (q.get("palette")) { app.paletteSeed = q.get("palette")!; openPalette(); }
  if (q.get("select")) await selectRoom(q.get("select")!);
  if (q.get("typing") && app.selectedId) handleEvent({ kind: "typing", roomId: app.selectedId, personId: "u-demo", name: "Jordan Lee" });
  if (q.get("tab") === "people") app.tab = "people";
  if (q.get("profile")) app.profile = { id: q.get("profile"), name: "", email: null, avatar: null };
  if (q.get("personal") === "1") openPersonalRoom();
  if (q.get("details")) openDetails(q.get("details")!);
  if (q.get("menu") === "room") app.menu = { roomId: q.get("room") ?? "r-1", x: 340, y: 160 };
  if (q.get("menu") === "person") {
    const r = app.rooms.find((x) => x.id === (q.get("room") ?? "r-2"));
    if (r) app.personMenu = { person: { id: r.personId, name: r.title, email: r.personEmail, avatar: r.avatar }, x: 330, y: 200 };
  }
  if (q.get("menu") === "member") app.personMenu = { person: { id: "u-3", name: "Mei Tanaka", email: "mei.tanaka@example.com", avatar: null, roomId: app.selectedId }, x: 700, y: 260 };
  if (q.get("draft")) openDraftDirect({ email: q.get("draft")!, name: "Jordan Lee", id: "u-draft" });
  if (q.get("link")) { const { runRoute } = await import("./deepLinks.svelte"); const { parseDeepLink } = await import("../deepLink"); const r = parseDeepLink(q.get("link")!); if (r) await runRoute(r); }
  if (q.get("session") === "failing") handleEvent({ kind: "refreshFailed" });
  if (q.get("session") === "ended") handleEvent({ kind: "sessionEnded" });
  if (q.get("conn") === "offline") setTimeout(() => { app.conn = "offline"; }, 1500);
  if (q.get("replies") === "1") await updateSettings({ showThreadReplies: true });
  if (q.get("dialog") === "settings") app.dialog = "settings";
  if (q.get("open") === "thread") {
    const parent = (app.messages[app.selectedId ?? ""] ?? []).find((m) => m.replyCount > 0 && m.threadUnread > 0);
    if (parent) await openThread(parent);
  }
}

export async function login(token: string) {
  app.loginError = "";
  app.loggingIn = true;
  try {
    await api.loginWithToken(token.trim());
    await enter();
  } catch (e) {
    app.loginError = errText(e);
  } finally {
    app.loggingIn = false;
  }
}

export async function logout() {
  try { await api.logout(); } catch (e) { notify(errText(e)); return; }
  stopReadBridge();
  stopAvatars();
  stopFavorites();
  resetStatus();
  stopOutbox();
  stopMeetingReminders();
  stopOutOfOfficeClock();
  stopCalling();
  registerRailView({ id: "calling", label: "Calling", icon: "phone", component: CallingView, order: 60, enabled: false });
  app.sessionEnded = false;
  app.me = null;
  app.rooms = [];
  app.messages = {};
  app.members = {};
  app.selectedId = null;
  app.thread = null;
  app.dialog = null;
  app.view = "messaging";
  app.phase = "login";
  stopPresence();
  app.presence = {};
  app.details = {};
  app.personal = { status: "idle", data: null, error: "" };
}

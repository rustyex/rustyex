<script lang="ts">
  import { onMount, tick, untrack } from "svelte";
  import { app, escape, init, isTauri, openDialog, openPalette, openSearch, openThreadOf, selectRelative, selectRoom, setView, updateSettings, notify } from "./lib/state.svelte";
  import { resolveKey, clampFont, clampZoom, type ActionId } from "./lib/keymap";
  import { isMac, keys, modDown } from "./lib/platform";
  import ShortcutSheet from "./lib/ShortcutSheet.svelte";
  import OfflineBanner from "./lib/OfflineBanner.svelte";
  import SessionBanner from "./lib/SessionBanner.svelte";
  import ReloginDialog from "./lib/ReloginDialog.svelte";
  import { dialogViews, railViews } from "./lib/views";
  import Login from "./lib/Login.svelte";
  import NavRail from "./lib/NavRail.svelte";
  import Sidebar from "./lib/Sidebar.svelte";
  import TitleBar from "./lib/TitleBar.svelte";
  import { goBack, goForward, pruneHistory, recordVisit } from "./lib/state/navigation.svelte";
  import SplitView from "./lib/SplitView.svelte";
  import type RoomPane from "./lib/RoomPane.svelte";
  import { hydrateSplit, onPrimaryChange, toggleSplit } from "./lib/state/split.svelte";
  import DraftChat from "./lib/DraftChat.svelte";
  import { maybeRunSelftest } from "./lib/selftest";
  import ThreadPanel from "./lib/ThreadPanel.svelte";
  import MeetingsView from "./lib/MeetingsView.svelte";
  import MentionsView from "./lib/MentionsView.svelte";
  import ThreadsView from "./lib/ThreadsView.svelte";
  import SearchPanel from "./lib/SearchPanel.svelte";
  import CommandPalette from "./lib/CommandPalette.svelte";
  import ContextMenu from "./lib/ContextMenu.svelte";
  import PersonMenu from "./lib/PersonMenu.svelte";
  import ProfileCard from "./lib/ProfileCard.svelte";
  import AddToSpaceDialog from "./lib/AddToSpaceDialog.svelte";
  import SpaceDetailsDialog from "./lib/SpaceDetailsDialog.svelte";
  import PersonalRoomDialog from "./lib/PersonalRoomDialog.svelte";
  import Resizer from "./lib/Resizer.svelte";
  import SettingsDialog from "./lib/SettingsDialog.svelte";
  import CreateSpaceDialog from "./lib/CreateSpaceDialog.svelte";
  import DirectDialog from "./lib/DirectDialog.svelte";
  import RenameDialog from "./lib/RenameDialog.svelte";
  import JumpToDateDialog from "./lib/JumpToDateDialog.svelte";
  import ConfirmDialog from "./lib/ConfirmDialog.svelte";
  import FileViewer from "./lib/viewer/FileViewer.svelte";
  import Toasts from "./lib/Toasts.svelte";
  import WelcomeSheet from "./lib/WelcomeSheet.svelte";
  import { welcomeFlag, welcomeOnReady } from "./lib/welcome";
  import { openWelcome, welcomeStore } from "./lib/welcome.svelte";
  import { onTablistKey } from "./lib/tablistKeys";
  import { resetSpotlight, syncSpotlight, wantedEntries } from "./lib/state/spotlight.svelte";
  import CallView from "./lib/calls/CallView.svelte";
  import CallBar from "./lib/calls/CallBar.svelte";
  import IncomingDialog from "./lib/calls/IncomingDialog.svelte";
  import { muted, quietClock, startQuietClock, toggleQuietHours } from "./lib/state/quiet.svelte";
  import { expireFocus, toggleFocus } from "./lib/state/attention.svelte";
  import { onRoomsChanged, startRulesClock } from "./lib/state/rules.svelte";
  import { currentTrayInfo, startTraySync } from "./lib/state/tray.svelte";
  import { joinMeetingLink } from "./lib/calls/entry";
  import { drainDeepLinks } from "./lib/state/deepLinks.svelte";
  import { api, onAppAction } from "./lib/api";
  import { call, demoMeetingToast, initCalls, runDemo, shutdownCalls } from "./lib/calls/service.svelte";
  import { initIncomingWindow } from "./lib/calls/incomingHost.svelte";
  import { t } from "./lib/i18n.svelte";

  const LIMITS = { left: [240, 480], right: [300, 640] } as const;
  const saved = (() => {
    try { return JSON.parse(localStorage.getItem("rustyex.layout") ?? "{}"); } catch { return {}; }
  })();
  // The demo takes ?left=<px> for screenshots of a narrow room list.
  const demoLeft = typeof location !== "undefined" ? Number(new URLSearchParams(location.search).get("left")) || null : null;
  let left = $state<number>(demoLeft ?? saved.left ?? 350);
  let right = $state<number>(saved.right ?? 400);
  const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v));

  function saveLayout() { try { localStorage.setItem("rustyex.layout", JSON.stringify({ left, right })); } catch { /* ignore */ } }

  let pane = $state<RoomPane>();
  let threadPanel = $state<ThreadPanel>();

  const room = $derived(app.rooms.find((r) => r.id === app.selectedId));
  const messaging = $derived(app.view === "messaging");
  const showThread = $derived(app.view === "messaging" && app.tab === "messages" && !!app.thread);

  onMount(() => {
    void init();
    void maybeRunSelftest();
    const stopClock = startQuietClock();
    const stopRules = startRulesClock();
    // The small incoming call window and the dock bounce follow the ringing call.
    const stopIncoming = initIncomingWindow();
    // Menu bar item and global shortcut. Nothing arrives in a browser.
    const off = onAppAction((a) => {
      if (app.phase !== "ready") return;
      if (a.action === "palette") openPalette();
      else if (a.action === "new-message") openDialog("direct");
      else if (a.action === "toggle-quiet") toggleQuietHours();
      else if (a.action === "toggle-focus") toggleFocus();
      else if (a.action === "join") void joinMeetingLink(a.webLink, a.title);
      else if (a.action === "deep-link") void drainDeepLinks();
    });
    return () => { stopClock(); stopRules(); stopIncoming(); void off.then((f) => f()); };
  });

  // The welcome sheet opens once after the first login. Both login paths end in the change from login to ready.
  // In demo mode, ?demo&welcome=1 acts like a first login.
  let lastPhase = app.phase;
  $effect(() => {
    const phase = app.phase;
    untrack(() => {
      const fromLogin = lastPhase === "login";
      lastPhase = phase;
      if (phase !== "ready") return;
      const forced = !isTauri && welcomeFlag(location.search);
      if (welcomeOnReady(welcomeStore(), fromLogin, forced)) openWelcome();
    });
  });

  // Local rules for spaces. They run for all spaces at the start and for each new space.
  $effect(() => {
    if (app.phase !== "ready") return;
    void app.rooms.map((r) => r.id).join();
    onRoomsChanged();
  });

  // Links that arrived before the UI was ready. Later links come as a deep-link action.
  $effect(() => {
    if (app.phase !== "ready") return;
    untrack(() => { void drainDeepLinks(); });
  });

  // Keep the menu bar item current. It reads the rooms, the next meeting and the quiet hours state.
  $effect(() => {
    if (app.phase !== "ready") return;
    return startTraySync();
  });
  $effect(() => {
    if (app.phase !== "ready") return;
    const info = currentTrayInfo();
    api.updateTray(info).catch(() => {});
  });

  // Keep the Spotlight index of spaces and people current. Logout clears it in Rust.
  $effect(() => {
    if (app.phase !== "ready") { untrack(resetSpotlight); return; }
    const wanted = wantedEntries();
    untrack(() => syncSpotlight(wanted));
  });

  // Restore the split view once the spaces are known. The second pane never shows the selected space.
  $effect(() => {
    if (app.phase === "ready" && app.rooms.length > 0 && app.selectedId) untrack(hydrateSplit);
  });
  let lastSelected: string | null = null;
  $effect(() => {
    const id = app.selectedId;
    untrack(() => { onPrimaryChange(id, lastSelected); lastSelected = id; });
  });

  // Record the visited views and spaces for the back and forward buttons.
  $effect(() => {
    if (app.phase !== "ready") return;
    const view = app.view, id = app.selectedId;
    untrack(() => recordVisit(view, id));
  });
  $effect(() => {
    void app.rooms.length;
    untrack(pruneHistory);
  });

  let sheetOpen = $state(false);

  // Text size and zoom. The settings hold the values. localStorage keeps a copy for the demo and for old settings files.
  type Ext = { fontSize?: number | null; zoom?: number };
  const ext = $derived(app.settings as typeof app.settings & Ext);
  const stored = (k: string): number | null => { try { const v = Number(localStorage.getItem(k)); return v > 0 ? v : null; } catch { return null; } };
  const fontSize = $derived(ext.fontSize ?? stored("rustyex.fontSize"));
  const zoom = $derived(ext.zoom ?? stored("rustyex.zoom") ?? 1);

  $effect(() => {
    const root = document.documentElement;
    if (fontSize) root.style.setProperty("--font-size", clampFont(fontSize) + "px");
    else root.style.removeProperty("--font-size");
    // CSS zoom works in the webview. A native set_zoom command can replace it later.
    root.style.setProperty("zoom", String(clampZoom(zoom)));
    try {
      if (fontSize) localStorage.setItem("rustyex.fontSize", String(fontSize)); else localStorage.removeItem("rustyex.fontSize");
      localStorage.setItem("rustyex.zoom", String(zoom));
    } catch { /* ignore */ }
  });

  function setZoom(z: number) {
    const next = clampZoom(z);
    void updateSettings({ zoom: next } as never);
    notify(t("app.zoom", { pct: Math.round(next * 100) }));
  }

  // runDemo runs once per page load. Settings changes re-run the effect below.
  let demoStarted = false;

  // Start the call engine when the user is logged in, so that incoming calls ring.
  // In demo mode, ?demo&call=video shows the call UI with fake streams.
  $effect(() => {
    if (app.phase !== "ready") return;
    if (!app.settings.inAppCalls) { void shutdownCalls(); return; }
    untrack(() => {
      initCalls();
      const demo = new URLSearchParams(location.search).get("call");
      if (demo && !isTauri && !demoStarted) { demoStarted = true; setTimeout(() => void runDemo(demo), 400); }
      if (new URLSearchParams(location.search).has("meetingToast") && !isTauri) setTimeout(() => void demoMeetingToast(), 600);
    });
  });

  // Focus mode ends at its end time. The Rust side checks the time on its own for notifications and the badge.
  $effect(() => {
    void quietClock.now;
    untrack(expireFocus);
  });

  // Tell the desktop notifications about Do not disturb and quiet hours.
  $effect(() => {
    api.setDnd(muted()).catch(() => {});
  });

  const callOpen = $derived(call.status !== "idle" && !call.minimized);
  const callBar = $derived(call.status !== "idle" && call.minimized);

  $effect(() => {
    document.title = app.view === "messaging" && room ? room.title + " - rustyex" : "rustyex";
  });

  // Focus the composer when the room changes.
  $effect(() => {
    if (app.selectedId && app.phase === "ready" && app.view === "messaging" && app.tab === "messages" && !app.paletteOpen && !app.searchOpen && !app.dialog) tick().then(() => pane?.focusComposer());
  });

  // Focus the thread composer when a thread opens.
  $effect(() => {
    if (app.thread?.id) tick().then(() => threadPanel?.focus());
  });

  function isTyping(t: EventTarget | null): boolean {
    const el = t as HTMLElement | null;
    return !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
  }

  /** The message that has focus, or null. */
  function focusedMessage(): HTMLElement | null {
    return (document.activeElement as HTMLElement | null)?.closest<HTMLElement>("[data-mid]") ?? null;
  }

  /** J and K move the focus between the messages of the timeline. */
  function moveMessageFocus(delta: 1 | -1): boolean {
    const nodes = [...document.querySelectorAll<HTMLElement>('[role="log"][data-msglist] article[data-mid]')];
    if (!nodes.length) return false;
    const i = nodes.indexOf(focusedMessage() as HTMLElement);
    const next = i < 0 ? nodes.length - 1 : Math.min(nodes.length - 1, Math.max(0, i + delta));
    nodes[next].focus();
    nodes[next].scrollIntoView({ block: "nearest" });
    return true;
  }

  /** Asks the message list to run an action on a message. The list owns the actions. */
  function messageAction(node: HTMLElement | null, action: "edit" | "quote"): boolean {
    if (!node) return false;
    const detail = { action, handled: false };
    node.dispatchEvent(new CustomEvent("message-action", { detail, bubbles: true }));
    return detail.handled;
  }

  function nextUnread() {
    const unread = app.rooms.filter((r) => r.unreadCount > 0 && !r.muted);
    if (!unread.length) { notify(t("app.noUnread")); return; }
    const i = unread.findIndex((r) => r.id === app.selectedId);
    const target = unread[(i + 1) % unread.length];
    if (app.view !== "messaging") setView("messaging");
    void selectRoom(target.id);
  }

  function editLast(): boolean {
    const mine = [...document.querySelectorAll<HTMLElement>('[role="log"][data-msglist] article.mine:not(.pending)[data-mid]')];
    return messageAction(mine[mine.length - 1] ?? null, "edit");
  }

  /** Runs an action. Returns true when it handled the key. */
  function run(id: ActionId): boolean {
    const msg = app.view === "messaging" && app.tab === "messages";
    switch (id) {
      case "palette": app.paletteOpen ? (app.paletteOpen = false) : openPalette(); return true;
      case "search": openSearch(); return true;
      case "shortcuts": sheetOpen = !sheetOpen; return true;
      case "viewMessaging": setView("messaging"); return true;
      case "viewThreads": setView("threads"); return true;
      case "viewMeetings": setView("meetings"); return true;
      case "viewMentions": setView("mentions"); return true;
      case "toggleSplit": toggleSplit(); return true;
      case "toggleFocus": toggleFocus(); return true;
      case "newSpace": openDialog("createSpace"); return true;
      case "newDirect": openDialog("direct"); return true;
      case "prevRoom": selectRelative(-1); return true;
      case "nextRoom": selectRelative(1); return true;
      case "nextUnread": nextUnread(); return true;
      case "zoomIn": setZoom(zoom + 0.1); return true;
      case "zoomOut": setZoom(zoom - 0.1); return true;
      case "zoomReset": setZoom(1); return true;
      case "editLast": return msg && editLast();
      case "focusNext": return msg && moveMessageFocus(1);
      case "focusPrev": return msg && moveMessageFocus(-1);
      case "editMessage": return msg && messageAction(focusedMessage(), "edit");
      case "quoteMessage": return msg && messageAction(focusedMessage(), "quote");
      case "replyThread": return msg && openFocusedThread();
    }
  }

  /** T: opens the thread of the focused message, or of the last message of the room. */
  function openFocusedThread(): boolean {
    if (app.view !== "messaging" || app.tab !== "messages" || app.dialog || app.paletteOpen || app.searchOpen || !app.selectedId) return false;
    const list = app.messages[app.selectedId] ?? [];
    const id = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>("[data-mid]")?.dataset.mid;
    const msg = (id && list.find((m) => m.id === id)) || list[list.length - 1];
    if (!msg) return false;
    void openThreadOf(msg);
    return true;
  }

  function onkeydown(e: KeyboardEvent) {
    if (app.phase !== "ready") return;
    if (e.key === "Escape") {
      if (sheetOpen) { sheetOpen = false; e.preventDefault(); }
      else if (escape()) e.preventDefault();
      return;
    }
    // The file viewer handles its own keys. App shortcuts wait until it closes.
    if (app.viewer) return;
    const mod = modDown(e);
    if (mod && !e.altKey && !e.shiftKey && (e.code === "BracketLeft" || e.code === "BracketRight")) {
      if (e.code === "BracketLeft") goBack(); else goForward();
      e.preventDefault();
      return;
    }
    const typing = isTyping(e.target);
    const el = e.target as HTMLTextAreaElement | null;
    const composerEmpty = typing && el?.tagName === "TEXTAREA" && el.value === "" && !el.closest("article");
    if (!mod && !e.altKey && e.key.toLowerCase() === "t" && !e.shiftKey && !typing) { if (openFocusedThread()) e.preventDefault(); return; }
    const id = resolveKey(e, { typing, composerEmpty });
    if (id && run(id)) e.preventDefault();
  }
</script>

<svelte:window {onkeydown} />
<svelte:document onkeydown={onTablistKey} />

{#if app.phase === "loading"}
  <div class="boot muted" role="status">{t("common.loading")}</div>
{:else if app.phase === "login"}
  <div class="dragstrip" data-tauri-drag-region></div>
  <Login />
{:else}
  <div class="app">
  <div class="shell" class:mac={isMac} style:grid-template-columns={messaging
    ? "calc(var(--rail-w) + " + (showThread ? "min(" + left + "px, 28vw)" : left + "px") + ") 0px minmax(0, 1fr)"
    : "var(--rail-w) minmax(0, 1fr)"}
  >
    <!-- One glass surface holds the rail and the room list. It runs under the window buttons. -->
    <div class="glass chrome">
      <NavRail />
      {#if messaging}<Sidebar />{/if}
    </div>
    {#if messaging}
      <Resizer label={t("app.resizeRooms")} value={left} min={LIMITS.left[0]} max={LIMITS.left[1]} onresize={(d) => { left = clamp(left + d, LIMITS.left); saveLayout(); }} />
    {/if}
    <div class="col">
      <TitleBar />
      {#if callBar}<CallBar />{/if}
      <OfflineBanner />
      <SessionBanner />
      <div class="stage" style:grid-template-columns={messaging && showThread ? "minmax(280px, 1fr) 0px min(" + right + "px, 36vw)" : "minmax(0, 1fr)"}>
        <main class="center">
          {#if messaging}
            {#if room}
              <SplitView bind:pane {room} />
            {:else if app.draftDirect}
              <DraftChat person={app.draftDirect} />
            {:else}
              <div class="empty muted">{t("app.selectBefore")} <kbd>{keys("Mod+K")}</kbd>{t("app.selectAfter")}</div>
            {/if}
          {:else if app.view === "meetings"}<MeetingsView />{:else if app.view === "threads"}<ThreadsView />{:else if app.view === "mentions"}<MentionsView />{:else}
            {@const ext = railViews().find((v) => v.id === app.view)}
            {#if ext}<ext.component />{:else}<MentionsView />{/if}
          {/if}
          {#if callOpen}<div class="callpane"><CallView /></div>{/if}
        </main>
        {#if messaging && showThread}
          <Resizer label={t("app.resizeThread")} value={right} min={LIMITS.right[0]} max={LIMITS.right[1]} onresize={(d) => { right = clamp(right - d, LIMITS.right); saveLayout(); }} />
          <ThreadPanel bind:this={threadPanel} />
        {/if}
      </div>
    </div>
  </div>
  </div>
  <SearchPanel />
  <CommandPalette />
  <ContextMenu />
  <PersonMenu />
  <ProfileCard />
  <AddToSpaceDialog />
  <SpaceDetailsDialog />
  <PersonalRoomDialog />
  <SettingsDialog />
  <CreateSpaceDialog />
  <DirectDialog />
  <RenameDialog />
  <JumpToDateDialog />
  <ConfirmDialog />
  <FileViewer />
  <IncomingDialog />
  <ShortcutSheet open={sheetOpen} onclose={() => (sheetOpen = false)} />
  <ReloginDialog />
  {#each dialogViews() as d (d.id)}<d.component />{/each}
  <WelcomeSheet />
  <Toasts />
{/if}

<style>
  .dragstrip { position: fixed; top: 0; left: 0; right: 0; height: 44px; z-index: 1; }
  .boot { height: 100%; display: grid; place-items: center; }
  .app { height: 100%; }
  .shell { position: relative; display: grid; height: 100%; min-height: 0; grid-template-rows: minmax(0, 1fr); }
  /* The macOS window buttons end at 70 px. The rail holds all three in every view, also without the room list. */
  .shell.mac { --rail-w: 80px; }
  .chrome { display: flex; min-width: 0; height: 100%; overflow: hidden; }
  .col { display: flex; flex-direction: column; min-width: 0; min-height: 0; background: var(--bg); }
  .stage { position: relative; display: grid; flex: 1; min-height: 0; grid-template-rows: minmax(0, 1fr); }
  .callpane { position: absolute; inset: 0; z-index: 30; background: var(--bg); }
  .center { position: relative; display: flex; flex-direction: column; min-width: 0; height: 100%; background: var(--bg); }
  .empty { margin: auto; }</style>

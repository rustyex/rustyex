<script lang="ts">
  import { slidePill } from "./pill";
  import { app, closeThread, loadOlder, openThread, loadMembers, statusOf, type Tab } from "./state.svelte";
  import { callPerson, callsExternal, joinSpaceMeeting, shareContent } from "./calls/entry";
  import { scheduleForRoom } from "./state/meetings.svelte";
  import Dropdown, { type MenuItem } from "./Dropdown.svelte";
  import { call } from "./calls/service.svelte";
  import type { RoomView } from "./types";
  import type { IconName } from "./Icon.svelte";
  import Avatar from "./Avatar.svelte";
  import TeamIcon from "./TeamIcon.svelte";
  import { displayTitle, isGeneralSpace } from "./state/spaceTitle";
  import { roomAvatar, teamAvatar } from "./state/avatars.svelte";
  import PersonLink from "./PersonLink.svelte";
  import { refFromRoom } from "./personActions";
  import Icon from "./Icon.svelte";
  import MessageList from "./MessageList.svelte";
  import Composer from "./Composer.svelte";
  import PeopleTab from "./PeopleTab.svelte";
  import FilesTab from "./FilesTab.svelte";
  import PinsTab from "./PinsTab.svelte";
  import { pinsOf } from "./state/pins.svelte";
  import { closeSplit, loadOlderSplit, openSplit, split } from "./state/split.svelte";
  import { visibleRooms } from "./state/sections.svelte";
  import { typingLine } from "./state/typing.svelte";
  import { barVisible } from "./state/bookmarks.svelte";
  import BookmarksBar from "./BookmarksBar.svelte";
  import { postingBlocked } from "./state/announce";
  import MeetingSuggestion from "./MeetingSuggestion.svelte";
  import { t as tr } from "./i18n.svelte";

  /** secondary marks the right pane of the split view. It has its own tab and its own loading state. */
  let { room, secondary = false, popout = false, onclose }: { room: RoomView; secondary?: boolean; /** A window of its own. It has the messages and the composer. Calls stay in the main window. */ popout?: boolean; onclose?: () => void } = $props();
  let localTab = $state<Tab>("messages");
  const tab = $derived(secondary ? localTab : app.tab);
  let composer = $state<Composer>();
  // Height of the floating composer. The message list pads its end by this much.
  let dockH = $state(0);
  // Height of the bookmarks bar under the header. The message list pads its start by this much.
  let barH = $state(0);
  // True while messages scroll under the header. The header shows a soft shadow then.
  let scrolled = $state(false);
  export function focusComposer() { composer?.focus(); }

  const messages = $derived(app.messages[room.id] ?? []);
  const blocked = $derived(postingBlocked(room, app.details[room.id]));
  const tabs = $derived<{ id: Tab; label: string; icon: IconName }[]>([
    { id: "messages", label: tr("room.messages"), icon: "chat" },
    { id: "people", label: tr("room.people"), icon: "users" },
    { id: "pins", label: tr("room.pinned"), icon: "pin" },
    { id: "files", label: tr("room.files"), icon: "file" },
  ]);
  const inCall = $derived(call.status !== "idle");
  const meetItems = $derived<MenuItem[]>([
    { label: tr("menu.share"), icon: "screen", disabled: inCall, run: () => void shareContent(room) },
    { label: tr("menu.schedule"), icon: "calendar", run: () => void scheduleForRoom(room) },
  ]);
  const subtitle = $derived([room.teamName, room.description].filter(Boolean).join(" · "));

  /** Opens the space menu below the three-dot button. */
  function openMenu(e: MouseEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    app.personMenu = null;
    app.menu = { roomId: room.id, x: r.right - 232, y: r.bottom + 4 };
  }

  const switchItems = $derived<MenuItem[]>(visibleRooms().filter((r) => r.id !== app.selectedId).slice(0, 20).map((r) => ({ label: r.title, icon: "chat", disabled: r.id === room.id, run: () => openSplit(r.id) })));

  function setTab(t: Tab) {
    if (secondary) { localTab = t; return; }
    app.tab = t;
    if (t !== "messages") closeThread();
  }

  let dragFiles = $state(false);
  function dragover(e: DragEvent) {
    if (tab !== "messages") return;
    if ([...(e.dataTransfer?.types ?? [])].includes("Files")) { e.preventDefault(); dragFiles = true; }
  }
  function drop(e: DragEvent) {
    dragFiles = false;
    if (tab !== "messages" || !e.dataTransfer?.files.length) return;
    e.preventDefault();
    composer?.addFiles([...e.dataTransfer.files]);
  }

  // Load members once so that the mention popup and People tab show names quickly.
  $effect(() => { void loadMembers(room.id); });
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<section class="pane" class:secondary style:--list-top="calc(var(--header-h) + {barH}px)" style:--list-bottom="{dockH}px" aria-label={tr("room.conversation")} ondragover={dragover} ondragleave={(e) => { if (e.currentTarget === e.target) dragFiles = false; }} ondrop={drop}>
  <header class="glass bar" class:scrolled>
    <span class="av"><PersonLink person={room.isDirect ? refFromRoom(room) : null} kind="avatar">{#if isGeneralSpace(room)}<TeamIcon name={room.teamName} id={room.teamId} size={36} src={roomAvatar(room)} />{:else}<Avatar name={displayTitle(room)} id={room.id} src={roomAvatar(room)} square={!room.isDirect} size={36} status={room.isDirect ? statusOf(room.personId) : null} />{/if}</PersonLink></span>
    <div class="titles">
      <h1><PersonLink person={room.isDirect ? refFromRoom(room) : null}>{displayTitle(room)}</PersonLink></h1>
      {#if subtitle}<span class="team muted" title={subtitle}>{#if room.teamId}<TeamIcon name={room.teamName} id={room.teamId} size={14} src={teamAvatar(room.teamId)} />{/if}<span class="tt">{subtitle}</span></span>{/if}
    </div>
    <div class="tabs" role="tablist" aria-label={tr("room.sections")} use:slidePill>
      {#each tabs as t (t.id)}
        <button role="tab" class="tab" class:on={tab === t.id} aria-selected={tab === t.id} onclick={() => setTab(t.id)} title={t.label} aria-label={t.label}><span class="ti"><Icon name={t.icon} size={16} /></span><span class="lbl">{t.label}{#if t.id === "pins" && pinsOf(room.id).length > 0}<span class="cnt">{pinsOf(room.id).length}</span>{/if}</span></button>
      {/each}
    </div>
    <div class="right" class:direct={room.isDirect}>
      {#if !popout}
      {#if room.isDirect}
        <button class="btn" onclick={() => callPerson(room, false)} disabled={inCall} title={tr("menu.audioCall")} aria-label={tr("menu.audioCall")}><Icon name="phone" size={16} /><span class="ml">{tr("menu.audioCall")}</span></button>
      {/if}
      <span class="split">
        {#if room.isDirect}
          <button class="btn meet" onclick={() => callPerson(room, true)} disabled={inCall} title={tr("menu.videoCall")} aria-label={tr("menu.videoCall")}><Icon name="video" size={16} /><span class="ml">{tr("menu.videoCall")}</span></button>
        {:else}
          <button class="btn meet" onclick={() => joinSpaceMeeting(room)} disabled={inCall} title={callsExternal() ? tr("room.meetExternal") : tr("room.meetInApp")} aria-label={tr("room.meet")}><Icon name="video" size={16} /><span class="ml">{tr("room.meet")}</span></button>
        {/if}
        <Dropdown items={meetItems} label={tr("room.moreMeeting")} triggerClass="btn meet chev"><Icon name="chevron-down" size={14} /></Dropdown>
      </span>
      {/if}
      {#if secondary}
        <Dropdown items={switchItems} label={tr("room.switchPane")} icon="columns" />
        <button class="icon-btn" onclick={onclose ?? closeSplit} aria-label={tr("room.closeSplit")} title={tr("room.closeSplit")}><Icon name="close" /></button>
      {/if}
      <button class="icon-btn" onclick={openMenu} aria-label={tr("room.actions")} title={tr("room.actions")} aria-haspopup="menu"><Icon name="more" /></button>
    </div>
  </header>

  {#if tab === "messages"}
    <div class="bm glass" bind:clientHeight={barH}>{#if barVisible(room.id)}<BookmarksBar roomId={room.id} />{/if}</div>
    <MessageList
      {messages}
      scopeKey={room.id}
      loading={secondary ? split.loading : app.loadingMessages}
      loadingOlder={secondary ? split.loadingOlder : app.loadingOlder}
      hasMore={!app.noMore[room.id] && messages.length >= 50}
      onLoadOlder={secondary ? loadOlderSplit : loadOlder}
      onOpenThread={openThread}
      showContext={app.settings.showThreadReplies}
      unreadCount={room.unreadCount > room.threadUnread ? room.unreadCount - room.threadUnread : undefined}
      bind:scrolled
    />
    <div class="dock" bind:clientHeight={dockH}>
      {#if typingLine(room.id)}<p class="typing muted" role="status" aria-live="polite">{typingLine(room.id)}…</p>{/if}
      {#if blocked}
        <p class="notice glass" role="status"><Icon name="flag" size={14} /> {tr("room.announceNotice")}</p>
      {:else}
        <MeetingSuggestion {room} />
        <Composer bind:this={composer} roomId={room.id} placeholder={tr("composer.messageTo", { title: room.title })} />
      {/if}
    </div>
    {#if dragFiles}<div class="drop" aria-hidden="true">{tr("composer.drop")}</div>{/if}
  {:else if tab === "people"}
    <PeopleTab {room} />
  {:else if tab === "pins"}
    <PinsTab {room} onshow={() => setTab("messages")} />
  {:else}
    <FilesTab {room} />
  {/if}
</section>

<style>
  /* The header and the composer float over the message list, so messages scroll under the glass. */
  .pane { container-type: inline-size; position: relative; display: grid; grid-template-rows: var(--header-h) minmax(0, 1fr) auto; grid-template-columns: minmax(0, 1fr); min-width: 0; height: 100%; }
  header { grid-row: 1; grid-column: 1; z-index: 3; display: flex; align-items: center; gap: var(--s3); padding: 0 var(--s3) 0 var(--pad); height: var(--header-h); transition: box-shadow 0.2s; }
  /* The header has the tone of the content, so top bar and header read as one. The frosted look shows when messages scroll under it. */
  header.glass.bar::before { background: color-mix(in srgb, var(--bg) var(--glass-a-bar), transparent); }
  header.scrolled { box-shadow: var(--header-shadow) !important; }
  .pane > :global(.wrap) { grid-row: 1 / -1; grid-column: 1; }
  .notice { display: flex; align-items: center; justify-content: center; gap: var(--s2); margin: var(--s2) var(--pad) var(--s3); padding: var(--s3); border-radius: var(--radius); color: var(--fg-muted); font-size: 13px; }
  .dock { grid-row: 3; grid-column: 1; z-index: 2; background: linear-gradient(to bottom, transparent, color-mix(in srgb, var(--bg) 55%, transparent) 45%); }
  .bm { position: absolute; z-index: 2; top: var(--header-h); left: 0; right: 0; }
  .typing { margin: 0; padding: 0 var(--pad) var(--s1); font-size: 12px; }
  .titles { display: flex; flex-direction: column; flex: 1 1 auto; min-width: 40px; line-height: 1.25; }
  h1 { margin: 0; font-size: 15px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .team { font-size: 12px; display: flex; align-items: center; gap: 6px; min-width: 0; }
  .team .tt { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tabs { display: flex; align-items: center; gap: 2px; margin-left: var(--s2); padding: 3px; border: 1px solid var(--glass-border); border-radius: 999px; background: color-mix(in srgb, var(--bg-sunken) 70%, transparent); flex: none; }
  .tab { position: relative; height: 28px; padding: 0 var(--s3); border-radius: 999px; color: var(--fg-muted); font-weight: 500; transition: color 0.12s, background 0.15s, box-shadow 0.15s; }
  .tab:hover { color: var(--fg); }
  .tab.on { color: var(--fg); }
  .tabs :global(.pill-ind) { border-radius: 999px; background: var(--glass-solid); box-shadow: var(--glass-edge), 0 1px 3px light-dark(rgba(60, 32, 12, 0.14), rgba(0, 0, 0, 0.5)); }
  .right { display: flex; align-items: center; gap: var(--s2); flex: none; }
  .meet { background: var(--accent-grad); border-color: transparent; color: var(--accent-fg); box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.22), var(--accent-glow); }
  .split { display: inline-flex; align-items: stretch; }
  .split > :global(button.meet) { border-top-right-radius: 0; border-bottom-right-radius: 0; }
  .split :global(.dd) { align-items: stretch; }
  .split :global(.dd > button.chev) { height: auto; padding: 0 var(--s2); border-top-left-radius: 0; border-bottom-left-radius: 0; border-left: 1px solid color-mix(in srgb, var(--accent-fg) 35%, transparent); background: var(--accent-grad); border-color: transparent; color: var(--accent-fg); }
  .meet:hover:not(:disabled) { background: var(--accent-grad); filter: brightness(1.1); }
  .drop { position: absolute; inset: 0; z-index: 20; display: grid; place-items: center; background: color-mix(in srgb, var(--bg) 70%, var(--accent)); color: var(--accent); font-size: 18px; font-weight: 650; pointer-events: none; }
  .cnt { margin-left: 6px; font-size: 11px; color: var(--fg-muted); font-variant-numeric: tabular-nums; }
  .ti { display: none; }
  .tab { display: inline-flex; align-items: center; }
  @container (max-width: 640px) { .ml { display: none; } .tabs { margin-left: 0; } .tab { padding: 0 var(--s2); } }
  /* German tab and button labels are longer, so they give way at a larger width. The title keeps room. */
  @container (max-width: 920px) { :global(html:lang(de)) .right.direct .ml { display: none; } }
  @container (max-width: 700px) {
    :global(html:lang(de)) .av { display: none; }
    :global(html:lang(de)) .lbl { display: none; }
    :global(html:lang(de)) .ti { display: inline-flex; }
    :global(html:lang(de)) .tabs { margin-left: 0; }
    :global(html:lang(de)) .tab { padding: 0 var(--s3); }
  }
  @container (max-width: 560px) { .av { display: none; } .lbl { display: none; } .ti { display: inline-flex; } .tab { padding: 0 var(--s3); } }
  @container (max-width: 340px) {
    .titles { display: none; }
    header { padding: 0 var(--s2) 0 var(--s3); gap: var(--s2); }
    .tabs { flex: none; }
    .tab { padding: 0 var(--s2); }
    .right { gap: var(--s1); }
  }
</style>

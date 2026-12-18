<script lang="ts">
  // The unified inbox. It lists the unread messages of all spaces, newest first.
  // A second tab lists my questions that nobody answered.
  // J and K move, E marks done, H opens Remind me, R opens a quick reply and Enter opens the space.
  import { tick } from "svelte";
  import { app, jumpToMessage, notify, send } from "./state.svelte";
  import { inbox, loadInbox, markAllInboxRead, markInboxRoomRead } from "./state/inbox.svelte";
  import { inboxKey } from "./state/inbox";
  import { inboxSourceRooms } from "./state/spaceStates.svelte";
  import { cancelWatch, dismissUnanswered, loadUnanswered, unanswered, watches } from "./state/noReply.svelte";
  import { remindAt, remindPresets } from "./state/saved.svelte";
  import { indexAfterRemove, stepIndex, triageAction, TRIAGE_HINTS } from "./triage";
  import type { MessageView } from "./types";
  import type { MenuItem } from "./menus/types";
  import Avatar from "./Avatar.svelte";
  import Menu from "./Menu.svelte";
  import PersonLink from "./PersonLink.svelte";
  import { refFromMessage } from "./personActions";
  import { formatWhen, plainText } from "./util";
  import { summarizeInbox } from "./state/llm.svelte";
  import { device, t as tr, type MessageKey } from "./i18n.svelte";

  const HINT_KEYS: Record<string, MessageKey> = { Move: "views.hint.move", Done: "views.hint.done", "Remind me": "views.hint.remind", Reply: "views.hint.reply", Open: "views.hint.open" };

  type Mode = "unread" | "unanswered";
  interface Row { id: string; roomId: string; roomTitle: string; message: MessageView; mentionsMe: boolean }

  let mode = $state<Mode>("unread");

  // The list reloads when the unread counts of the spaces change.
  const key = $derived(inboxKey(inboxSourceRooms(app.rooms)));
  $effect(() => {
    void key;
    void loadInbox();
  });
  $effect(() => {
    if (mode === "unanswered" && !unanswered.loaded) void loadUnanswered();
  });

  const rows = $derived<Row[]>(
    mode === "unread"
      ? inbox.items.map((i) => ({ id: i.message.id, roomId: i.roomId, roomTitle: i.roomTitle, message: i.message, mentionsMe: i.mentionsMe }))
      : unanswered.items.map((u) => ({ id: u.message.id, roomId: u.roomId, roomTitle: u.roomTitle, message: u.message, mentionsMe: false })),
  );
  const loading = $derived(mode === "unread" ? inbox.loading : unanswered.loading);
  const loaded = $derived(mode === "unread" ? inbox.loaded : unanswered.loaded);

  let sel = $state(-1);
  let replying = $state<{ id: string; text: string; busy: boolean } | null>(null);
  let remind = $state<{ row: Row; x: number; y: number } | null>(null);

  // The selection follows the list. It stays inside the list and moves when the mode changes.
  $effect(() => {
    if (sel >= rows.length) sel = rows.length - 1;
  });
  $effect(() => {
    void mode;
    sel = -1;
    replying = null;
  });

  function open(r: Row) {
    void jumpToMessage(r.roomId, r.message.id, r.message.parentId);
  }

  function select(i: number) {
    sel = i;
    void tick().then(() => document.querySelector('[data-triage="' + CSS.escape(rows[i]?.id ?? "") + '"]')?.scrollIntoView({ block: "nearest" }));
  }

  function done(i: number) {
    const r = rows[i];
    if (!r) return;
    if (mode === "unread") void markInboxRoomRead(r.roomId);
    else dismissUnanswered(r.id);
    // The list shrinks. A removed space can take several rows with it.
    void tick().then(() => { sel = indexAfterRemove(i, rows.length); if (sel >= 0) select(sel); });
  }

  function startRemind(i: number) {
    const r = rows[i];
    const el = document.querySelector('[data-triage="' + CSS.escape(r?.id ?? "") + '"]');
    if (!r || !el) return;
    const b = el.getBoundingClientRect();
    remind = { row: r, x: b.left + Math.min(b.width, 320), y: b.bottom };
  }

  const remindItems = $derived<MenuItem[]>(
    remind
      ? remindPresets().map((p) => ({
          label: p.label,
          icon: "clock",
          run: () => {
            const row = remind!.row;
            remind = null;
            void remindAt({ id: row.id, roomId: row.roomId }, p.at).then(() => notify(tr("views.inbox.reminderSet", { label: p.label })));
          },
        }))
      : [],
  );

  function startReply(i: number) {
    const r = rows[i];
    if (!r) return;
    replying = { id: r.id, text: "", busy: false };
    void tick().then(() => document.getElementById("quick-reply")?.focus());
  }

  async function submitReply(e: Event) {
    e.preventDefault();
    const r = rows.find((x) => x.id === replying?.id);
    if (!replying || !r || replying.busy) return;
    const text = replying.text.trim();
    if (!text) return;
    replying.busy = true;
    const ok = await send(r.roomId, text, null);
    if (!replying) return;
    if (!ok) { replying.busy = false; return; }
    replying = null;
    if (mode === "unread") void markInboxRoomRead(r.roomId);
    notify(tr("views.inbox.replySent", { room: r.roomTitle }));
  }

  function replyKey(e: KeyboardEvent) {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); replying = null; }
  }

  const isTyping = (t: EventTarget | null): boolean => {
    const el = t as HTMLElement | null;
    return !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
  };

  function onkeydown(e: KeyboardEvent) {
    if (app.view !== "inbox" || app.dialog || app.paletteOpen || app.searchOpen || app.viewer || app.menu || remind) return;
    const action = triageAction(e, isTyping(e.target));
    if (!action) return;
    const onButton = e.target instanceof Element ? e.target.closest("button, a, [role=menuitem]") : null;
    if (action === "open" && (onButton || sel < 0)) return;
    if (action === "next" || action === "prev") { e.preventDefault(); select(stepIndex(sel, rows.length, action === "next" ? 1 : -1)); return; }
    if (sel < 0 || !rows[sel]) return;
    e.preventDefault();
    if (action === "done") done(sel);
    else if (action === "remind") startRemind(sel);
    else if (action === "reply") startReply(sel);
    else open(rows[sel]);
  }

  function refresh() {
    if (mode === "unread") void loadInbox(); else void loadUnanswered();
  }
</script>

<svelte:window {onkeydown} />

<section class="view" aria-label={tr("views.inbox.title")}>
  <header>
    <h1>{tr("views.inbox.title")}</h1>
    <div class="modes" role="group" aria-label={tr("views.inbox.listLabel")}>
      <button class="btn sm" class:on={mode === "unread"} aria-pressed={mode === "unread"} onclick={() => (mode = "unread")}>{tr("views.inbox.unread")}</button>
      <button class="btn sm" class:on={mode === "unanswered"} aria-pressed={mode === "unanswered"} onclick={() => (mode = "unanswered")} title={tr("views.inbox.unansweredTitle")}>
        {tr("views.inbox.unanswered")}{#if unanswered.items.length > 0}<span class="n">{unanswered.items.length}</span>{/if}
      </button>
    </div>
    <span class="acts">
      <button class="btn" onclick={refresh} disabled={loading}>{loading ? tr("views.refreshing") : tr("views.refresh")}</button>
      {#if mode === "unread"}
        <button class="btn" onclick={() => void summarizeInbox(inbox.items)} disabled={inbox.items.length === 0} title={tr("views.inbox.summarizeTitle", { device: device() })}>{tr("views.inbox.summarize")}</button>
        <button class="btn" onclick={() => void markAllInboxRead()} disabled={inbox.items.length === 0}>{tr("views.inbox.markAll")}</button>
      {/if}
    </span>
  </header>
  <div class="scroll">
    {#if loading && !loaded}
      <p class="muted center">{tr("common.loading")}</p>
    {:else if rows.length === 0}
      <p class="muted center">
        {#if mode === "unread"}{tr("views.inbox.emptyUnread")}{:else}{tr("views.inbox.emptyUnanswered")}{/if}
      </p>
    {/if}
    <ul>
      {#each rows as i, n (i.id)}
        <li class:mention={i.mentionsMe} class:sel={n === sel} data-triage={i.id} aria-current={n === sel ? "true" : undefined}>
          <button class="open" onclick={() => { sel = n; open(i); }} aria-label={tr("views.inbox.openMessage", { author: i.message.authorName, room: i.roomTitle })}>
            {#if mode === "unread"}
              <PersonLink person={refFromMessage(i.message)} kind="avatar"><Avatar name={i.message.authorName} id={i.message.authorId} src={i.message.authorAvatar} /></PersonLink>
            {:else}
              <Avatar name={i.roomTitle} id={i.roomId} square />
            {/if}
            <span class="main">
              <span class="top">
                <span class="who">{mode === "unread" ? i.message.authorName : tr("views.inbox.you")}</span>
                <span class="muted">{tr("views.inRoom", { room: i.roomTitle })}</span>
                {#if i.mentionsMe}<span class="at" title={tr("views.inbox.mentionsYou")} aria-label={tr("views.inbox.mentionsYou")}>@</span>{/if}
                <span class="when muted">{formatWhen(i.message.created)}</span>
              </span>
              <span class="snip">{plainText(i.message.text) || tr("views.attachment")}</span>
            </span>
          </button>
          {#if mode === "unread"}
            <button class="btn sm" onclick={() => void markInboxRoomRead(i.roomId)} title={tr("views.inbox.markReadTitle", { room: i.roomTitle })}>{tr("views.inbox.markRead")}</button>
          {:else}
            <button class="btn sm" onclick={() => dismissUnanswered(i.id)} title={tr("views.inbox.dismissTitle")}>{tr("common.dismiss")}</button>
          {/if}
          {#if replying?.id === i.id}
            <form class="qr" onsubmit={submitReply}>
              <input id="quick-reply" aria-label={tr("views.inbox.quickReply", { room: i.roomTitle })} placeholder={tr("views.inbox.replyPlaceholder", { room: i.roomTitle })} bind:value={replying.text} onkeydown={replyKey} disabled={replying.busy} autocomplete="off" />
              <button class="btn sm primary" type="submit" disabled={replying.busy || !replying.text.trim()}>{tr("views.inbox.send")}</button>
            </form>
          {/if}
        </li>
      {/each}
    </ul>
    {#if mode === "unanswered" && watches.list.length > 0}
      <h2>{tr("views.inbox.waiting")}</h2>
      <ul class="watches">
        {#each watches.list as w (w.id)}
          <li class="watch">
            <span class="main">
              <span class="top"><span class="muted">{tr("views.inRoom", { room: w.roomTitle || tr("views.inbox.aSpace") })}</span><span class="when muted">{tr("views.inbox.notice", { when: formatWhen(w.dueAt) })}</span></span>
              <span class="snip">{w.text || tr("views.attachment")}</span>
            </span>
            <button class="btn sm" onclick={() => cancelWatch(w.id)}>{tr("views.inbox.stop")}</button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
  <footer class="keys" aria-label={tr("views.inbox.keysLabel")}>
    {#each TRIAGE_HINTS as h (h.label)}
      <span class="hint">{#each h.keys as k (k)}<kbd>{k}</kbd>{/each} {HINT_KEYS[h.label] ? tr(HINT_KEYS[h.label]) : h.label}</span>
    {/each}
  </footer>
</section>

{#if remind}
  <Menu items={remindItems} x={remind.x} y={remind.y} align="right" label={tr("views.inbox.remindMe")} onclose={() => (remind = null)} />
{/if}

<style>
  .view { display: flex; flex-direction: column; min-width: 0; height: 100%; }
  header { display: flex; align-items: center; justify-content: space-between; gap: var(--s3); height: var(--header-h); padding: 0 var(--s4) 0 var(--s6); border-bottom: 1px solid var(--border); flex: none; }
  h1 { margin: 0; font-size: 18px; font-weight: 650; letter-spacing: -0.02em; }
  h2 { margin: var(--s6) 0 var(--s2); font-size: 13px; font-weight: 650; color: var(--fg-muted); }
  .modes { display: flex; gap: var(--s1); margin-right: auto; }
  .modes .on { background: var(--accent-soft); border-color: var(--accent); color: var(--accent); }
  .n { margin-left: var(--s1); font-size: 11px; font-variant-numeric: tabular-nums; }
  .acts { display: flex; gap: var(--s2); }
  .scroll { flex: 1; overflow-y: auto; padding: var(--s4) var(--s6) var(--s8); width: 100%; max-width: 860px; margin: 0 auto; }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--s2); }
  li { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s2); padding-right: var(--s3); border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-elev); transition: border-color 0.12s, background 0.12s; }
  li:hover, li:focus-within { border-color: var(--border-strong); background: var(--bg-side); }
  li.sel { border-color: var(--accent); box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 18%, transparent); }
  li.mention { border-left: 3px solid var(--warn); }
  .watch { padding: var(--s2) var(--s4); }
  .open { flex: 1; min-width: 0; display: flex; gap: var(--s3); padding: var(--s3) var(--s4); text-align: left; }
  .main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .top { display: flex; align-items: baseline; gap: var(--s1); }
  .who { font-weight: 650; }
  .at { display: inline-grid; place-items: center; width: 16px; height: 16px; border-radius: 50%; background: var(--warn); color: var(--warn-fg); font-size: 11px; font-weight: 700; }
  .when { margin-left: auto; font-size: 12px; flex: none; }
  .snip { overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
  .qr { flex: 1 0 100%; display: flex; gap: var(--s2); padding: 0 var(--s4) var(--s3); }
  .qr input { flex: 1; min-width: 0; }
  .center { text-align: center; margin-top: var(--s8); }
  .keys { flex: none; display: flex; flex-wrap: wrap; justify-content: center; gap: var(--s4); padding: var(--s2) var(--s4); border-top: 1px solid var(--border); font-size: 12px; color: var(--fg-muted); }
  .hint { display: inline-flex; align-items: center; gap: var(--s1); }
  kbd { display: inline-grid; place-items: center; min-width: 20px; padding: 1px 5px; border: 1px solid var(--border-strong); border-radius: 5px; background: var(--bg-elev); font: inherit; font-size: 12px; font-weight: 600; color: var(--fg); }
</style>

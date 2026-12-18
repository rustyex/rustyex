<script lang="ts">
  import { device, t, tn, tOr } from "./i18n.svelte";
  import { tick } from "svelte";
  import type { MessageView } from "./types";
  import { renderMessage } from "./markdown";
  import { app, isTauri, copyText, editMessage, notify, openThreadOf, quoteInto, requestDelete } from "./state.svelte";
  import { canDeleteMessage } from "./state/announce";
  import { isSaved, readLater, remindAt, remindPresets, toggleFlag } from "./state/saved.svelte";
  import { outboxMessage, pendingFor } from "./state/outbox.svelte";
  import { cancelWatch, isWatched, watchForReply } from "./state/noReply.svelte";
  import { noReplyPresets } from "./noReply";
  import { reactionsAvailable, toggleReaction } from "./state/reactions.svelte";
  import { openForward } from "./ForwardDialog.svelte";
  import Menu from "./Menu.svelte";
  import QuickReactions from "./addons/QuickReactions.svelte";
  import type { MenuItem } from "./menus/types";
  import { messageLinkText } from "./state/messageLink";
  import { refFromMessage, showProfile } from "./personActions";
  import PersonDots from "./PersonDots.svelte";
  import Avatar from "./Avatar.svelte";
  import PersonLink from "./PersonLink.svelte";
  import Icon from "./Icon.svelte";
  import FileAttachment from "./FileAttachment.svelte";
  import ThreadCard from "./ThreadCard.svelte";
  import Translation from "./llm/Translation.svelte";
  import LinkPreviewCard from "./LinkPreviewCard.svelte";
  import { messageIsPinned, pinMessage, unpinMessage } from "./state/pins.svelte";
  import { hideTranslation, shown, translateMessage } from "./state/assist.svelte";
  import { addons } from "./addons";
  import { formatClock, formatDay, formatTime, formatWhen, openExternal, plainText, spaceDeepLink } from "./util";
  import { buildRows, firstUnreadId } from "./timeline";

  // Unread counts of the rooms that are not open. selectRoom clears the count of the open room at once,
  // so the list keeps the last value to place the "New" line.
  const seenUnread = new Map<string, number>();

  interface Props {
    messages: MessageView[];
    scopeKey: string;
    loading?: boolean;
    loadingOlder?: boolean;
    hasMore?: boolean;
    onLoadOlder?: () => void;
    onOpenThread?: (m: MessageView) => void;
    /** Action for "Follow up in thread". Defaults to onOpenThread. */
    onFollowUp?: (m: MessageView) => void;
    emptyText?: string;
    /** The parent message of a thread. It shows on top, followed by a divider. */
    pinned?: MessageView | null;
    /** Show a thread card under each message with replies. */
    threadCards?: boolean;
    /** Show "replied to NAME" above replies that the timeline contains. */
    showContext?: boolean;
    /** Unread messages of other people at the time the space opened. Defaults to the last known room count. */
    unreadCount?: number;
    /** True while messages scroll under the header. The space header shows a soft shadow then. */
    scrolled?: boolean;
  }
  let {
    messages, scopeKey, loading = false, loadingOlder = false, hasMore = false, onLoadOlder, onOpenThread, onFollowUp,
    emptyText, pinned = null, threadCards = true, showContext = false, unreadCount, scrolled = $bindable(false),
  }: Props = $props();

  // A new space starts at the top of its own scroll position.
  $effect(() => { void scopeKey; scrolled = false; });

  const { Reactions, SeenBy, Cards, OutboxRow } = addons;

  // Messages that wait in the outbox show at the end of the list, with their send state.
  const pending = $derived(pendingFor(scopeKey).map(outboxMessage).sort((a, b) => a.created.localeCompare(b.created)));
  const all = $derived(pending.length > 0 ? [...messages, ...pending] : messages);
  const isPending = (m: MessageView) => m.id.startsWith("outbox:");

  // 0 minutes means "Always": only another author starts a new group.
  const groupMs = $derived(app.settings.groupMinutes > 0 ? app.settings.groupMinutes * 60_000 : Infinity);

  // The anchor is fixed when a space opens. The "New" line stays until the user leaves the space.
  let anchorScope = "";
  let anchorCount = 0;
  let anchorId = $state<string | null>(null);
  let pillDismissed = $state(false);
  let anchorOff = $state(false);

  $effect(() => {
    for (const r of app.rooms) if (r.id !== app.selectedId) seenUnread.set(r.id, Math.max(0, r.unreadCount - r.threadUnread));
  });

  $effect(() => {
    if (scopeKey === anchorScope) return;
    anchorScope = scopeKey;
    anchorCount = unreadCount ?? seenUnread.get(scopeKey) ?? 0;
    anchorId = null;
    pillDismissed = false;
    anchorOff = false;
  });

  $effect(() => {
    if (anchorId || anchorCount <= 0 || messages.length === 0 || anchorScope !== scopeKey) return;
    anchorId = firstUnreadId(messages, anchorCount);
    anchorCount = 0;
  });

  const rows = $derived(buildRows(all, groupMs, formatDay, anchorId));

  function updatePill() {
    if (!el || !anchorId) { anchorOff = false; return; }
    const node = el.querySelector<HTMLElement>('[data-mid="' + CSS.escape(anchorId) + '"]');
    if (!node) { anchorOff = false; return; }
    const a = node.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    anchorOff = a.bottom < b.top || a.top > b.bottom;
  }

  $effect(() => {
    void rows;
    tick().then(() => setTimeout(updatePill, 80));
  });

  function jumpToUnread() {
    if (!el || !anchorId) return;
    const node = el.querySelector<HTMLElement>('[data-mid="' + CSS.escape(anchorId) + '"]');
    if (!node) return;
    stick = false;
    node.scrollIntoView({ block: "start" });
    updatePill();
  }

  function onwindowkey(e: KeyboardEvent) {
    if (e.key !== "Escape" || !e.shiftKey || !anchorId || app.selectedId !== scopeKey) return;
    e.preventDefault();
    pillDismissed = true;
  }

  let el = $state<HTMLElement>();
  let inner = $state<HTMLElement>();
  let stick = true;
  // Time of the last scroll the user started. Only a user scroll may leave the bottom.
  // Layout changes, images and our own scrollTop writes also fire scroll events.
  let userAt = 0;
  const markUser = () => { userAt = Date.now(); };
  function markKey(e: KeyboardEvent) {
    if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(e.key)) markUser();
  }
  function toBottom() { if (el) el.scrollTop = el.scrollHeight; }
  let lastScope = "";
  let prevFirst: string | undefined;
  let prevLast: string | undefined;
  let prevHeight = 0;
  let highlightId = $state<string | null>(null);
  let lastJump = 0;
  let hlTimer: ReturnType<typeof setTimeout> | undefined;

  $effect(() => {
    const first = all[0]?.id;
    const last = all[all.length - 1]?.id;
    const scope = scopeKey;
    tick().then(() => {
      if (!el) return;
      if (scope !== lastScope) {
        lastScope = scope;
        stick = true;
        userAt = 0;
        toBottom();
        // Fonts, cards and previews settle a moment later. Follow them down.
        for (const ms of [50, 150, 400, 900]) setTimeout(() => { if (stick && lastScope === scope) toBottom(); }, ms);
      } else if (first !== prevFirst && last === prevLast) {
        if (stick) toBottom();
        else el.scrollTop += el.scrollHeight - prevHeight;
      } else if (last !== prevLast && stick) {
        toBottom();
      }
      prevFirst = first;
      prevLast = last;
      prevHeight = el.scrollHeight;
    });
  });

  // Images and previews change the height after the first render.
  // Stay at the bottom unless the user scrolled up.
  $effect(() => {
    if (!inner) return;
    const ro = new ResizeObserver(() => {
      if (!el) return;
      if (stick) el.scrollTop = el.scrollHeight;
      prevHeight = el.scrollHeight;
    });
    ro.observe(inner);
    return () => ro.disconnect();
  });

  // Scroll to a message and highlight it when a search hit or a mention asks for it.
  $effect(() => {
    const j = app.jump;
    if (!j || j.n === lastJump) return;
    if (!messages.some((m) => m.id === j.id)) return;
    lastJump = j.n;
    tick().then(() => setTimeout(() => {
      const node = el?.querySelector<HTMLElement>('[data-mid="' + CSS.escape(j.id) + '"]');
      if (!node) return;
      stick = false;
      node.scrollIntoView({ block: "center" });
      highlightId = j.id;
      clearTimeout(hlTimer);
      hlTimer = setTimeout(() => (highlightId = null), 2600);
    }, 60));
  });

  function onscroll() {
    if (!el) return;
    scrolled = el.scrollTop > 2;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
    if (atBottom) stick = true;
    else if (Date.now() - userAt < 1000) stick = false;
    else if (stick) toBottom();
    updatePill();
    if (el.scrollTop < 80 && hasMore && !loadingOlder && !loading) onLoadOlder?.();
  }

  /** A mention of a person in the text opens the profile card of the person. */
  function mentionOf(t: EventTarget | null): HTMLElement | null {
    const n = (t as HTMLElement | null)?.closest?.<HTMLElement>("[data-mention]") ?? null;
    return n && n.getAttribute("data-type") === "person" && n.getAttribute("data-mention") !== "all" ? n : null;
  }
  function openMention(n: HTMLElement) {
    const r = n.getBoundingClientRect();
    showProfile({ id: n.getAttribute("data-mention"), name: (n.textContent ?? "").replace(/^@/, ""), email: null, avatar: null }, { x: r.left, y: r.bottom + 6 });
  }
  function onclick(e: MouseEvent) {
    const mn = mentionOf(e.target);
    if (mn) { e.preventDefault(); openMention(mn); return; }
    const a = (e.target as HTMLElement).closest("a");
    if (a?.href) {
      e.preventDefault();
      void openExternal(a.href);
    }
  }

  // ---------- actions ----------
  let editingId = $state<string | null>(null);
  let editText = $state("");
  let editEl = $state<HTMLTextAreaElement>();
  let saving = false;

  async function startEdit(m: MessageView) {
    editingId = m.id;
    editText = m.text;
    await tick();
    editEl?.focus();
    editEl?.setSelectionRange(editText.length, editText.length);
  }

  async function saveEdit(m: MessageView) {
    const text = editText.trim();
    if (saving) return;
    if (!text) { notify(t("ml.emptyEdit")); return; }
    if (text === m.text.trim()) { editingId = null; return; }
    saving = true;
    const ok = await editMessage(m, text);
    saving = false;
    if (ok) editingId = null;
  }

  function editKey(e: KeyboardEvent, m: MessageView) {
    if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); editingId = null; }
    else if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); void saveEdit(m); }
  }

  function copy(m: MessageView) { void copyText(m.text); }

  // ---------- toolbar ----------
  const rxOn = $derived(reactionsAvailable());
  let pickerFor = $state<string | null>(null);
  let menu = $state<{ kind: "remind" | "noreply" | "more"; m: MessageView; x: number; y: number } | null>(null);
  let customOpen = $state(false);
  let customAt = $state("");

  function openMenu(e: MouseEvent, kind: "remind" | "more", m: MessageView) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    pickerFor = null;
    customOpen = false;
    customAt = "";
    menu = { kind, m, x: r.right, y: r.bottom + 4 };
  }
  function closeMenu() { menu = null; customOpen = false; }
  function act(fn: () => void) { closeMenu(); fn(); }

  const menuItems = $derived.by((): MenuItem[] => {
    if (!menu) return [];
    const m = menu.m;
    if (menu.kind === "noreply") {
      const items = noReplyPresets().map((p): MenuItem => ({ label: tOr("noreply." + p.id, p.label), icon: "clock", run: () => act(() => watchForReply(m, p.at)) }));
      if (isWatched(m.id)) items.push({ label: t("ml.stopWatching"), icon: "close", sep: true, run: () => act(() => cancelWatch(m.id)) });
      return items;
    }
    if (menu.kind === "remind") {
      return [
        ...remindPresets().map((p): MenuItem => ({ label: tOr("remind." + p.id, p.label), icon: "clock", run: () => act(() => void remindAt(m, p.at)) })),
        { label: t("composer.pickDateLabel"), icon: "calendar", sep: true, run: () => { customOpen = true; } },
        { label: t("ml.readLater"), icon: "bookmark", run: () => act(() => void readLater(m)) },
        ...(m.isMine ? [{ label: t("ml.ifNoReply"), icon: "reply" as const, sep: true, sub: true, run: () => { if (menu) menu = { ...menu, kind: "noreply" }; } }] : []),
      ];
    }
    const out: MenuItem[] = [
      { label: t("menu.quote"), icon: "quote", run: () => act(() => quoteInto(scopeKey, m.text)) },
      { label: t("menu.copyLink"), icon: "link", run: () => act(() => void copyText(messageLinkText(spaceDeepLink(m.roomId), m.text))) },
    ];
    out.push(messageIsPinned(m.roomId, m.id)
      ? { label: t("menu.unpin"), icon: "pin", run: () => act(() => unpinMessage(m.roomId, m.id)) }
      : { label: t("menu.pinOn", { device: device() }), icon: "pin", run: () => act(() => pinMessage(m)) });
    if (m.text.trim()) {
      out.push(shown[m.id]
        ? { label: t("menu.hideTranslation"), icon: "sparkles", run: () => act(() => hideTranslation(m.id)) }
        : { label: t("menu.translate"), icon: "sparkles", run: () => act(() => void translateMessage(m.id, m.text)) });
    }
    if (m.isMine) out.push({ label: t("menu.edit"), icon: "edit", run: () => act(() => void startEdit(m)) });
    // A moderator can try to delete the message of another person. Webex decides if it allows it.
    if (canDeleteMessage(m.isMine, app.rooms.find((r) => r.id === m.roomId), app.details[m.roomId])) {
      out.push({ label: m.isMine ? t("common.delete") : t("menu.deleteAsMod"), icon: "trash", danger: true, sep: true, run: () => act(() => requestDelete(m)) });
    }
    return out;
  });

  function setCustom(e: Event) {
    e.preventDefault();
    if (!menu || !customAt) return;
    const m = menu.m;
    const at = new Date(customAt);
    act(() => void remindAt(m, at));
  }

  // Demo mode. ?demo&hover=1 shows the toolbar of the newest message. ?hover=react opens the reaction list too.
  const demoTarget = () => [...all].reverse().find((x) => x.isMine && x.files.length === 0 && !isPending(x))?.id ?? null;
  const demoHover = !isTauri ? new URLSearchParams(location.search).get("hover") : null;
  $effect(() => {
    if (demoHover !== "react" || pickerFor || all.length === 0) return;
    pickerFor = demoTarget();
  });

  const demoEnd = !isTauri && new URLSearchParams(location.search).get("scroll") === "end";
  $effect(() => {
    if (!demoEnd || all.length === 0) return;
    const t = setTimeout(() => { if (el) el.scrollTop = el.scrollHeight; }, 1200);
    return () => clearTimeout(t);
  });
  $effect(() => {
    if (!demoHover || all.length === 0) return;
    const t = setTimeout(() => { stick = false; el?.querySelector(".demobar")?.scrollIntoView({ block: "center" }); }, 900);
    return () => clearTimeout(t);
  });

  // The keyboard shortcuts of the app ask the list to edit or quote the focused message.
  function onaction(e: Event) {
    const d = (e as CustomEvent<{ action: string; handled: boolean }>).detail;
    const id = (e.target as HTMLElement).closest<HTMLElement>("[data-mid]")?.dataset.mid;
    const m = all.find((x) => x.id === id);
    if (!m || isPending(m)) return;
    if (d.action === "edit" && m.isMine) { d.handled = true; void startEdit(m); }
    else if (d.action === "quote") { d.handled = true; quoteInto(scopeKey, m.text); }
  }
  $effect(() => {
    const node = el;
    node?.addEventListener("message-action", onaction);
    return () => node?.removeEventListener("message-action", onaction);
  });
</script>

<svelte:window onkeydown={onwindowkey} />

<div class="wrap">
{#if anchorId && anchorOff && !pillDismissed}
  <button class="pill" onclick={jumpToUnread}>↑ Jump to first unread</button>
{/if}
<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_click_events_have_key_events -->
<div class="list" bind:this={el} {onscroll} {onclick} onwheel={markUser} ontouchmove={markUser} onpointerdown={markUser} onkeydown={(e) => { markKey(e); const mn = e.key === "Enter" || e.key === " " ? mentionOf(e.target) : null; if (mn) { e.preventDefault(); openMention(mn); } }} role="log" aria-live="polite" aria-label={t("ml.messages")} data-msglist tabindex="-1">
  <div class="inner" bind:this={inner}>
  {#if hasMore && onLoadOlder}
    <button class="older" onclick={onLoadOlder} disabled={loadingOlder}>{loadingOlder ? t("ml.loadingOlder") : t("ml.loadOlder")}</button>
  {:else if all.length > 0 && !pinned}
    <p class="start muted">{t("ml.start")}</p>
  {/if}
  {#if loading && all.length === 0}
    <p class="empty muted">{t("common.loading")}</p>
  {:else if all.length === 0}
    <p class="empty muted">{emptyText ?? t("ml.empty")}</p>
  {/if}

  {#if pinned}
    {@render article(pinned, true, true)}
    <div class="divider"><span>{tn("replies", messages.length)}</span></div>
  {/if}

  {#each rows as row (row.key)}
    {#if row.kind === "day"}
      <div class="day"><span>{row.label}</span></div>
    {:else if row.kind === "new"}
      <div class="newline" role="separator" aria-label={t("ml.newMessages")}><span>{t("ml.new")}</span></div>
    {:else}
      {@render article(row.msg, row.first, false)}
    {/if}
  {/each}
  </div>
</div>
</div>

{#if menu}
  <Menu items={menuItems} x={menu.x} y={menu.y} align="right" width={menu.kind === "more" ? 168 : 224} label={menu.kind === "remind" ? t("ml.remindMe") : menu.kind === "noreply" ? t("ml.remindNoReply") : t("ml.moreActions")} onclose={closeMenu} focusKey={customOpen ? "custom" : menu.kind} rows={customOpen ? 3 : menuItems.length} panel={customOpen ? customPanel : undefined} />
{/if}

{#snippet customPanel()}
  <form class="remind-form" onsubmit={setCustom}>
    <label for="remind-at" class="muted">{t("ml.remindAt")}</label>
    <input id="remind-at" type="datetime-local" bind:value={customAt} min={new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16)} />
    <div class="row">
      <button type="button" class="btn sm" onclick={() => (customOpen = false)}>{t("top.back")}</button>
      <button type="submit" class="btn sm primary" disabled={!customAt}>{t("ml.setReminder")}</button>
    </div>
  </form>
{/snippet}

{#snippet article(m: MessageView, first: boolean, isPinned: boolean)}
  <article class="msg" class:first class:pinned={isPinned} class:mine={m.isMine} class:hl={highlightId === m.id} class:me-mentioned={m.mentionsMe} class:editing={editingId === m.id} class:pending={isPending(m)} class:demobar={!!demoHover && !isPending(m) && m.id === demoTarget()} data-mid={m.id} tabindex="-1">
    <div class="gutter">
      {#if first}
        <PersonLink person={refFromMessage(m)} kind="avatar"><Avatar name={m.authorName} id={m.authorId} src={m.authorAvatar} /></PersonLink>
      {:else}
        <time class="gutter-time" datetime={m.created} title={formatWhen(m.created)}>{formatClock(m.created)}</time>
      {/if}
    </div>
    <div class="body">
      {#if first}
        {#if showContext && m.parentId}
          <button class="ctx" onclick={() => openThreadOf(m)} title={t("ml.openThread")}>
            <Icon name="reply" size={11} /><span class="ctx-line">replied to <b>{m.parentAuthor ?? "a message"}</b>{#if m.parentPreview}<span class="ctx-text">{": " + plainText(m.parentPreview)}</span>{/if}</span>
          </button>
        {/if}
        <header>
          <span class="author"><PersonLink person={refFromMessage(m)}>{m.authorName}</PersonLink></span>
          <time datetime={m.created} class="muted" title={formatWhen(m.created)}>{formatTime(m.created)}</time>
          <PersonDots person={refFromMessage(m)} reveal />
        </header>
      {/if}
      {#if editingId === m.id}
        <textarea class="edit" bind:this={editEl} bind:value={editText} onkeydown={(e) => editKey(e, m)} rows={Math.min(8, Math.max(2, editText.split("\n").length))} aria-label={t("ml.editMessage")}></textarea>
        <p class="edit-hint muted"><kbd>Enter</kbd> {t("edit.saves")} <kbd>Esc</kbd> {t("edit.cancels")} <kbd>Shift+Enter</kbd> {t("edit.addsLine")}</p>
      {:else}
        {#if m.text || m.html}
          <div class="md" class:ed={m.edited}>{@html renderMessage(m, app.me?.id ?? null)}{#if m.edited}<span class="edited" title={t("ml.editedTip")}>{t("ml.edited")}</span>{/if}</div>
        {:else if m.edited}
          <span class="edited">edited</span>
        {/if}
      {/if}
      <Translation messageId={m.id} />
      {#if m.text && editingId !== m.id}<LinkPreviewCard text={m.text} />{/if}
      {#if m.files.length > 0}
        <div class="files">
          {#each m.files as f, i (f + i)}
            <FileAttachment url={f} files={m.files} sender={m.authorName} time={m.created} />
          {/each}
        </div>
      {/if}
      {#if isPending(m)}
        <OutboxRow message={m} scopeKey={scopeKey} />
      {:else}
        <Cards message={m} scopeKey={scopeKey} />
        <Reactions message={m} scopeKey={scopeKey} />
        <SeenBy message={m} scopeKey={m.roomId} />
      {/if}
      {#if threadCards && !isPinned && onOpenThread && m.replyCount > 0}
        <ThreadCard message={m} onopen={() => onOpenThread(m)} />
      {/if}
    </div>
    {#if editingId !== m.id && !isPending(m)}
      {@const flagged = isSaved(m.id, "flag")}
      <div class="glass actions" class:open={pickerFor === m.id || menu?.m.id === m.id} role="toolbar" aria-label={t("ml.actions")}>
        {#if rxOn}
          <span class="anchor">
            <button class="icon-btn sm" onclick={() => { menu = null; pickerFor = pickerFor === m.id ? null : m.id; }} aria-label={t("ml.react")} title={t("ml.react")} aria-expanded={pickerFor === m.id}><Icon name="smile" size={15} /></button>
            {#if pickerFor === m.id}
              <QuickReactions placement="below" onpick={(e) => { pickerFor = null; void toggleReaction(m, e); }} onclose={() => (pickerFor = null)} />
            {/if}
          </span>
        {/if}
        {#if onFollowUp ?? onOpenThread}
          <button class="icon-btn sm" onclick={() => (onFollowUp ?? onOpenThread)?.(m)} aria-label={t("composer.replyInThread")} title={t("composer.replyInThread")}><Icon name="thread" size={15} /></button>
        {/if}
        <button class="icon-btn sm flag" class:on={flagged} onclick={() => void toggleFlag(m)} aria-pressed={flagged} aria-label={flagged ? t("ml.unflag") : t("ml.flag")} title={flagged ? t("ml.unflag") : t("ml.flag")}><Icon name="flag" size={15} /></button>
        <button class="icon-btn sm" onclick={(e) => openMenu(e, "remind", m)} aria-haspopup="menu" aria-label={t("ml.remindMe")} title={t("ml.remindMe")}><Icon name="clock" size={15} /></button>
        <button class="icon-btn sm" onclick={() => openForward(m)} aria-label={t("ml.forward")} title={t("ml.forward")}><Icon name="forward" size={15} /></button>
        <button class="icon-btn sm" onclick={() => copy(m)} aria-label={t("ml.copyText")} title={t("ml.copyText")}><Icon name="copy" size={15} /></button>
        <button class="icon-btn sm" onclick={(e) => openMenu(e, "more", m)} aria-haspopup="menu" aria-label={t("ml.more")} title={t("ml.more")}><Icon name="more" size={15} /></button>
      </div>
    {/if}
  </article>
{/snippet}

<style>
  .inner { display: flow-root; }
  .wrap { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; }
  .pill { position: absolute; z-index: 2; top: calc(var(--list-top, 0px) + var(--s2)); left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 4px; padding: 4px var(--s3); border-radius: 14px; background: var(--accent); color: var(--accent-fg, #fff); font-size: 12px; font-weight: 600; box-shadow: var(--shadow); }
  .pill:hover { filter: brightness(1.08); }
  .newline { display: flex; align-items: center; gap: var(--s3); margin: var(--s3) var(--pad) var(--s1); font-size: 12px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: var(--accent); }
  .newline::before, .newline::after { content: ""; flex: 1; height: 1px; background: var(--accent); opacity: 0.5; }
  .list { flex: 1; overflow-y: auto; padding: calc(var(--list-top, 0px) + var(--s2)) 0 calc(var(--list-bottom, 0px) + var(--s4)); scroll-padding-top: var(--list-top, 0px); scroll-padding-bottom: var(--list-bottom, 0px); min-height: 0; }
  .older { display: block; margin: var(--s1) auto var(--s2); padding: 3px var(--s3); border-radius: 12px; color: var(--fg-muted); border: 1px solid var(--border-strong); font-size: 12px; }
  .older:hover:not(:disabled) { background: var(--bg-hover); }
  .start, .empty { text-align: center; font-size: 12px; margin: var(--s2) 0; }
  .day { display: flex; align-items: center; gap: var(--s3); margin: var(--s4) var(--pad) var(--s1); font-size: 12px; font-weight: 500; color: var(--fg-muted); }
  .day::before, .day::after { content: ""; flex: 1; height: 1px; background: var(--border); }
  .msg { position: relative; display: flex; gap: var(--s3); padding: 2px var(--pad); transition: background 0.1s; border-left: 3px solid transparent; padding-left: calc(var(--pad) - 3px); }
  .msg.first { margin-top: var(--msg-gap); }
  .msg:hover, .msg:focus-within { background: var(--bg-side); }
  .msg.me-mentioned { background: color-mix(in srgb, var(--mention-me-bg) 45%, transparent); border-left-color: var(--warn); }
  .msg.hl { background: var(--hl); animation: flash 2.6s ease-out; }
  @keyframes flash { 0%, 60% { background: var(--hl); } 100% { background: transparent; } }
  .msg { outline: none; }
  .gutter { flex: none; width: 44px; margin-right: calc(var(--avatar) - 44px); display: flex; justify-content: flex-start; align-items: flex-start; padding-top: 2px; }
  .gutter-time { width: 100%; font-size: 12px; color: var(--fg-muted); line-height: 20px; white-space: nowrap; font-variant-numeric: tabular-nums; opacity: 0.8; }
  .msg:hover .gutter-time { opacity: 1; }
  .divider { display: flex; align-items: center; gap: var(--s3); margin: var(--s3) var(--pad) var(--s1); font-size: 12px; font-weight: 600; color: var(--fg-muted); }
  .divider::after { content: ""; flex: 1; height: 1px; background: var(--border); }
  .msg.pinned { padding-top: var(--s2); }
  .ctx { display: flex; align-items: center; gap: 5px; max-width: 100%; margin-bottom: 1px; font-size: 12px; color: var(--fg-muted); text-align: left; overflow: hidden; white-space: nowrap; }
  .ctx b { font-weight: 600; color: var(--fg); flex: none; }
  .ctx-line { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
  .ctx:hover, .ctx:hover b { color: var(--accent); }
  .body { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  header { display: flex; align-items: center; gap: var(--s2); }
  header :global(.dots) { width: 24px; height: 24px; }
  .msg:hover header :global(.dots.reveal), .msg:focus-within header :global(.dots.reveal) { opacity: 1; }
  .author { font-weight: 650; }
  header time { font-size: 12px; }
  .body :global(.md.ed > :last-child) { display: inline; }
  .edited { margin-left: var(--s1); font-size: 12px; color: var(--fg-muted); font-style: italic; }
  .files { display: flex; flex-direction: column; align-items: flex-start; gap: var(--s1); }
  .actions { position: absolute; z-index: 3; right: var(--pad); top: -15px; display: flex; align-items: center; gap: 1px; padding: 2px; border: 1px solid var(--border-strong); border-radius: 12px; opacity: 0; pointer-events: none; transition: opacity 0.1s; }
  .msg:hover .actions, .msg:focus-within .actions, .msg.demobar .actions, .actions.open { opacity: 1; pointer-events: auto; }
  .actions .anchor { position: relative; display: inline-flex; }
  .actions .flag.on { color: var(--warn); }
  .msg.pending { opacity: 0.78; }
  .remind-form { display: flex; flex-direction: column; gap: var(--s2); padding: var(--s2); }
  .remind-form input { width: 100%; }
  .remind-form .row { display: flex; gap: var(--s2); justify-content: flex-end; }
  .edit { width: 100%; resize: vertical; line-height: 1.45; border-color: var(--accent); }
  .edit-hint { margin: var(--s1) 0 0; font-size: 12px; }
</style>

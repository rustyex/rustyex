<script lang="ts">
  import { app, buildSections, currentSort, matchesChip, openDialog, selectRoom, statusOf, toggleSection, type Chip } from "./state.svelte";
  import { focusBanner, listedRooms, stopFocus } from "./state/attention.svelte";
  import { isVipRoom } from "./attention";
  import { ROOM_SORTS } from "./state/roomSort";
  import { moveRoom, setRoomSort, stepRoom } from "./state/roomOrder.svelte";
  import { openPersonMenu, refFromRoom } from "./personActions";
  import type { RoomView } from "./types";
  import { isMac } from "./platform";
  import Icon from "./Icon.svelte";
  import Avatar from "./Avatar.svelte";
  import TeamIcon from "./TeamIcon.svelte";
  import { displayTitle, isGeneralSpace } from "./state/spaceTitle";
  import { roomAvatar, teamAvatar } from "./state/avatars.svelte";
  import PersonLink from "./PersonLink.svelte";
  import Dropdown from "./Dropdown.svelte";
  import { slidePill } from "./pill";
  import { hasDraft, loadDrafts } from "./state/drafts.svelte";
  import { activeFilter, applyFilter, canSaveFilter, clearFilter, currentCriteria, deleteFilter, filters, saveCurrentFilter } from "./state/filters.svelte";
  import { createFolder, deleteFolder, renameFolder } from "./state/folders.svelte";
  import { suggestName } from "./state/filters";
  import { onMount, tick, untrack } from "svelte";
  import { archivedList, lowIds, roomLow } from "./state/spaceStates.svelte";
  import { favoriteIds, favoritesAvailable, startFavorites } from "./state/favorites.svelte";
  import { DEFAULT_HEIGHTS, flattenSections, indexAt, offsetsOf, visibleRange, type ListItem } from "./state/roomWindow";

  onMount(() => { void loadDrafts(); });
  import { formatShort, plainText } from "./util";
  import { t, tn, type MessageKey } from "./i18n.svelte";

  const sort = $derived(currentSort());
  const sections = $derived(buildSections(listedRooms(), app.roomFilter, app.chip, filters.folder, filters.emptyFolders, sort, app.settings, lowIds(), favoriteIds()));

  // ---------- windowing ----------
  // The list renders only the items near the visible part. A large account has thousands of rooms.
  // Each kind of item has one height. The rendered items measure it, so density and font size need no constants.
  const OVERSCAN = 600;
  let listEl = $state<HTMLElement>();
  let scrollTop = $state(0);
  let viewH = $state(900);
  const kindHeights: Record<string, number> = $state({});
  const items = $derived(flattenSections(sections, app.collapsed));
  function measureKey(it: ListItem): string {
    if (it.kind !== "group") return it.kind;
    if (it.section.key !== "folders") return it.group.teamId ? "team" : "group";
    if (renaming?.from === it.group.title) return "form";
    return it.group.rooms.length === 0 ? "folder-empty" : "folder";
  }
  const offsets = $derived(offsetsOf(items, (it) => kindHeights[measureKey(it)] ?? DEFAULT_HEIGHTS[it.kind]));
  const range = $derived(visibleRange(offsets, scrollTop, viewH, OVERSCAN));
  const shown = $derived(items.slice(range.start, range.end));
  let sizes: ResizeObserver | undefined;
  /**
   * Reads the height of a rendered item. The tallest item of a kind sets the height of the kind, so two items of one kind
   * cannot change it back and forth. The heights start again when density, text size or zoom change.
   * The item at the top of the view keeps its place when a height changes.
   */
  function measure(node: HTMLElement) {
    sizes ??= new ResizeObserver((entries) => {
      const seen: Record<string, number> = {};
      for (const e of entries) {
        const k = (e.target as HTMLElement).dataset.mk;
        const h = e.borderBoxSize?.[0]?.blockSize ?? (e.target as HTMLElement).offsetHeight;
        if (k && h > 0) seen[k] = Math.max(seen[k] ?? 0, h);
      }
      const grown = Object.entries(seen).filter(([k, h]) => h - (kindHeights[k] ?? 0) > 0.5);
      if (grown.length === 0) return;
      const el = listEl;
      const top = el ? el.scrollTop : 0;
      const kept = keepTop;
      keepTop = null;
      const anchor = kept ? kept.index : top > 0 ? indexAt(offsets, top) : -1;
      const delta = kept ? kept.delta : anchor >= 0 ? top - offsets[anchor] : 0;
      for (const [k, h] of grown) kindHeights[k] = h;
      if (el && anchor >= 0) void tick().then(() => { el.scrollTop = scrollTop = (offsets[anchor] ?? 0) + delta; });
    });
    sizes.observe(node);
    return { destroy: () => sizes?.unobserve(node) };
  }
  // A settings write replaces app.settings, so the effect compares the values that change the heights.
  let sizeKey = "";
  /** The item at the top of the view before the heights started again. The next measurement scrolls back to it. */
  let keepTop: { index: number; delta: number } | null = null;
  $effect(() => {
    const key = app.settings.density + "|" + app.settings.fontSize + "|" + app.settings.zoom;
    if (key === sizeKey) return;
    const first = sizeKey === "";
    sizeKey = key;
    if (first) return;
    untrack(() => {
      const top = listEl?.scrollTop ?? 0;
      if (top > 0) { const index = indexAt(offsets, top); keepTop = { index, delta: top - offsets[index] }; }
      for (const k of Object.keys(kindHeights)) delete kindHeights[k];
      // Observe the rendered items again, so each reports its new height.
      for (const node of listEl?.querySelectorAll<HTMLElement>(".vi") ?? []) { sizes?.unobserve(node); sizes?.observe(node); }
    });
  });
  $effect(() => {
    const el = listEl;
    if (!el) return;
    const ro = new ResizeObserver(() => { viewH = el.clientHeight; });
    ro.observe(el);
    return () => ro.disconnect();
  });
  // Favorites load once the SDK state is known. They stay hidden without the SDK.
  $effect(() => { if (app.phase === "ready" && favoritesAvailable()) void startFavorites(); });
  const sortLabel = (id: string) => t(("sort." + id) as MessageKey);
  const sortItems = $derived(ROOM_SORTS.map((m) => ({ label: sortLabel(m.id), icon: sort.mode === m.id ? ("check" as const) : undefined, run: () => setRoomSort(m.id) })));

  // Drag and drop in the manual order. Pointer events work in the webview whatever the window does with file drops.
  let pending: { id: string; group: string[]; x: number; y: number } | null = null;
  let drag = $state<{ id: string; group: string[]; over: string | null; after: boolean } | null>(null);
  let suppressClick = false;
  function dragDown(e: PointerEvent, room: RoomView, group: RoomView[]) {
    if (sort.mode !== "manual" || e.button !== 0 || group.length < 2) return;
    pending = { id: room.id, group: group.map((r) => r.id), x: e.clientX, y: e.clientY };
    window.addEventListener("pointermove", dragMove);
    window.addEventListener("pointerup", dragEnd);
    window.addEventListener("pointercancel", dragCancel);
    window.addEventListener("keydown", dragKey, true);
  }
  function dragMove(e: PointerEvent) {
    if (!pending) return;
    if (!drag) {
      if (Math.hypot(e.clientX - pending.x, e.clientY - pending.y) < 5) return;
      drag = { id: pending.id, group: pending.group, over: null, after: false };
    }
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-room-id]");
    const id = el?.dataset.roomId;
    if (el && id && id !== drag.id && drag.group.includes(id)) {
      const b = el.getBoundingClientRect();
      drag.over = id;
      drag.after = e.clientY > b.top + b.height / 2;
    } else drag.over = null;
  }
  function dragStop() {
    window.removeEventListener("pointermove", dragMove);
    window.removeEventListener("pointerup", dragEnd);
    window.removeEventListener("pointercancel", dragCancel);
    window.removeEventListener("keydown", dragKey, true);
    pending = null;
    if (drag) { suppressClick = true; setTimeout(() => (suppressClick = false), 0); }
  }
  function dragEnd() {
    const d = drag;
    dragStop();
    drag = null;
    if (d?.over) moveRoom(d.group, d.id, d.over, d.after);
  }
  function dragCancel() { dragStop(); drag = null; }
  function dragKey(e: KeyboardEvent) { if (e.key === "Escape") { e.stopPropagation(); dragCancel(); } }
  function openRoom(id: string) { if (!suppressClick) void selectRoom(id); }

  const current = $derived(activeFilter());
  const canSave = $derived(canSaveFilter());

  // The inline form for a new filter, a new folder or a folder rename.
  let saving = $state(false);
  let filterName = $state("");
  let makingFolder = $state(false);
  let folderName = $state("");
  let folderError = $state("");
  let renaming = $state<{ from: string; value: string } | null>(null);

  function startSave() {
    filterName = suggestName(currentCriteria());
    saving = true;
    void tick().then(() => document.getElementById("save-filter-name")?.focus());
  }
  function submitSave(e: Event) {
    e.preventDefault();
    if (saveCurrentFilter(filterName)) saving = false;
  }
  export function startNewFolder() {
    makingFolder = true;
    folderName = "";
    folderError = "";
    void tick().then(() => document.getElementById("new-folder-name")?.focus());
  }
  function submitFolder(e: Event) {
    e.preventDefault();
    const err = createFolder(folderName);
    folderError = err ?? "";
    if (!err) makingFolder = false;
  }
  async function submitRename(e: Event) {
    e.preventDefault();
    if (!renaming) return;
    const err = await renameFolder(renaming.from, renaming.value);
    if (err) folderError = err; else { renaming = null; folderError = ""; }
  }
  function startRename(name: string) {
    renaming = { from: name, value: name };
    folderError = "";
    void tick().then(() => document.getElementById("rename-folder-name")?.focus());
  }
  let filterEl = $state<HTMLInputElement>();
  // The filter icon opens the text field. A text in the field keeps it open.
  let filterOpen = $state(false);
  const filterShown = $derived(filterOpen || app.roomFilter !== "");
  function openFilter() { filterOpen = true; void tick().then(() => filterEl?.focus()); }
  function toggleFilter() {
    if (filterShown) { app.roomFilter = ""; filterOpen = false; } else openFilter();
  }
  export function focusFilter() { openFilter(); }

  const chipKeys: { id: Chip; key: MessageKey }[] = [
    { id: "all", key: "side.all" },
    { id: "unread", key: "side.unread" },
    { id: "direct", key: "side.direct" },
    { id: "spaces", key: "side.spaces" },
  ];
  const chips = $derived(chipKeys.map((c) => ({ id: c.id, label: t(c.key) })));
  // The VIP chip sits in its own row. It shows once you have a VIP, or while it is the active filter.
  const hasVip = $derived(app.rooms.some((r) => isVipRoom(app.settings, r)) || app.chip === "vip");
  const vipUnread = $derived(app.rooms.filter((r) => isVipRoom(app.settings, r)).reduce((n, r) => n + (r.muted ? 0 : r.unreadCount), 0));
  const archivedCount = $derived(archivedList().length);
  // The Archived filter ends when no archived space is left.
  $effect(() => { if (app.chip === "archived" && archivedCount === 0) app.chip = "all"; });
  const chipLabel = $derived(app.chip === "vip" ? t("side.vip") : app.chip === "archived" ? t("side.archived") : chips.find((c) => c.id === app.chip)?.label);
  const chipCount = (c: Chip) => (c === "all" ? 0 : app.rooms.filter((r) => matchesChip(r, c, app.settings)).length);

  function menu(e: MouseEvent, room: RoomView) {
    e.preventDefault();
    let x = e.clientX, y = e.clientY;
    if (x === 0 && y === 0) {
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      x = r.left + 20; y = r.bottom;
    }
    app.personMenu = null;
    app.menu = { roomId: room.id, x, y };
  }

  /** Shift+F10 or the Menu key opens the room menu below the row. */
  function rowKey(e: KeyboardEvent, room: RoomView, group: RoomView[]) {
    // Alt+Shift+Up and Down move the room in the manual order.
    if (sort.mode === "manual" && e.altKey && e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      e.stopPropagation();
      stepRoom(group.map((r) => r.id), room.id, e.key === "ArrowUp" ? -1 : 1);
      void tick().then(() => document.querySelector<HTMLElement>('[data-room-id="' + room.id + '"] .room')?.focus());
      return;
    }
    if (!((e.key === "F10" && e.shiftKey) || e.key === "ContextMenu")) return;
    e.preventDefault();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    app.personMenu = null;
    app.menu = { roomId: room.id, x: r.left + 20, y: r.bottom };
  }

  /** The three-dot button. Direct rooms open the person menu and spaces open the space menu. */
  function dots(e: MouseEvent, room: RoomView) {
    if (room.isDirect) { openPersonMenu(e, refFromRoom(room), room.id); return; }
    e.stopPropagation();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    app.personMenu = null;
    app.menu = { roomId: room.id, x: r.left - 140, y: r.bottom + 4 };
  }

  function preview(r: RoomView): string {
    if (!r.lastMessage) return "";
    const text = plainText(r.lastMessage);
    return !r.isDirect && r.lastAuthor ? r.lastAuthor.split(" ")[0] + ": " + text : text;
  }
  // The macOS window buttons cover the left of this row. The first control starts to their right.
  // Linux and Windows have a native title bar, so the row needs no room.
  const trafficInset = isMac;
</script>

<aside class="side" aria-label={t("side.rooms")}>
  <header data-tauri-drag-region class:inset={trafficInset}>
    <div class="seg" role="group" aria-label={t("side.roomFilters")} use:slidePill>
      {#each chips as c (c.id)}
        <button class="seg-b" class:on={app.chip === c.id} aria-pressed={app.chip === c.id} onclick={() => (app.chip = c.id)}>
          {c.label}{#if c.id === "unread" && chipCount(c.id) > 0}<span class="n">{chipCount(c.id)}</span>{/if}
        </button>
      {/each}
    </div>
    <span class="seg-compact">
      <Dropdown
        label={t("side.roomFilter", { chip: chipLabel ?? "" })}
        placement="down-left"
        triggerClass="seg-trigger"
        items={chips.map((c) => ({ label: c.label, run: () => (app.chip = c.id) }))}
      >
        <span>{chipLabel}</span><Icon name="chevron" size={12} />
      </Dropdown>
    </span>
    <div class="tools" data-tauri-drag-region>
      <button class="icon-btn sm" class:on={filterShown} onpointerdown={(e) => e.preventDefault()} onclick={toggleFilter} aria-pressed={filterShown} aria-label={t("side.filterByName")} title={t("side.filterByName")}><Icon name="filter" size={15} /></button>
      <Dropdown
        label={t("side.new")}
        icon="plus"
        triggerClass="icon-btn sm add"
        items={[
          { label: t("side.createSpace"), icon: "users", run: () => openDialog("createSpace") },
          { label: t("side.messagePerson"), icon: "chat", run: () => openDialog("direct") },
          { label: t("side.createFolder"), icon: "folder", run: startNewFolder },
        ]}
      />
      <Dropdown label={t("side.sortRooms", { mode: sortLabel(sort.mode) })} icon="list" placement="down-right" items={sortItems} triggerClass="icon-btn sm" />
    </div>
  </header>

  {#if filterShown}
    <div class="filter">
      <span class="mag"><Icon name="search" size={14} /></span>
      <input
        bind:this={filterEl}
        type="search"
        placeholder={t("side.filterRooms")}
        aria-label={t("side.filterRooms")}
        bind:value={app.roomFilter}
        onblur={() => { if (!app.roomFilter) filterOpen = false; }}
        onkeydown={(e) => { if (e.key === "Escape") { app.roomFilter = ""; filterOpen = false; e.stopPropagation(); } }}
      />
    </div>
  {/if}

  {#if focusBanner()}
    <div class="focus-bar" role="status">
      <Icon name="eye-off" size={13} />
      <span>{t("side.focusBar", { banner: focusBanner() ?? "" })}</span>
      <button class="chip" onclick={stopFocus}>{t("side.turnOff")}</button>
    </div>
  {/if}

  {#if hasVip}
    <div class="chips" role="group" aria-label={t("side.vipFilter")}>
      <button class="chip" class:on={app.chip === "vip"} aria-pressed={app.chip === "vip"} onclick={() => (app.chip = app.chip === "vip" ? "all" : "vip")} title={t("side.vipTip")}>
        <Icon name="star" size={11} />{t("side.vip")}{#if vipUnread > 0}<span class="n">{vipUnread}</span>{/if}
      </button>
    </div>
  {/if}

  {#if archivedCount > 0 || app.chip === "archived"}
    <div class="chips" role="group" aria-label={t("side.archiveFilter")}>
      <button class="chip" class:on={app.chip === "archived"} aria-pressed={app.chip === "archived"} onclick={() => (app.chip = app.chip === "archived" ? "all" : "archived")} title={t("side.archiveTip")}>
        <Icon name="inbox" size={11} />{t("side.archived")}<span class="n">{archivedCount}</span>
      </button>
      {#if app.chip === "archived"}<span class="muted arch-note">{t("side.archiveNote")}</span>{/if}
    </div>
  {/if}

  {#if filters.folder}
    <div class="chips" role="group" aria-label={t("side.folderFilter")}>
      <button class="chip on" onclick={() => (filters.folder = null)} aria-label={t("side.removeFolderFilterNamed", { name: filters.folder })} title={t("side.removeFolderFilter")}>
        <Icon name="folder" size={11} />{filters.folder}<Icon name="close" size={11} />
      </button>
    </div>
  {/if}

  {#if filters.saved.length > 0 || canSave}
    <div class="chips saved" role="group" aria-label={t("side.savedFilters")}>
      {#each filters.saved as f (f.id)}
        <span class="chip sv" class:on={current?.id === f.id}>
          <button class="apply" aria-pressed={current?.id === f.id} onclick={() => (current?.id === f.id ? clearFilter() : applyFilter(f))}>{f.name}</button>
          <button class="del" aria-label={t("side.deleteFilterNamed", { name: f.name })} title={t("side.deleteFilter")} onclick={() => deleteFilter(f.id)}><Icon name="close" size={11} /></button>
        </span>
      {/each}
      {#if canSave && !saving}
        <button class="chip add-chip" onclick={startSave} title={t("side.saveFilterTip")}>{t("side.saveFilter")}</button>
      {/if}
    </div>
  {/if}
  {#if saving}
    <form class="inline" onsubmit={submitSave}>
      <input id="save-filter-name" aria-label={t("side.filterName")} placeholder={t("side.filterName")} maxlength="40" bind:value={filterName} onkeydown={(e) => { if (e.key === "Escape") { saving = false; e.stopPropagation(); } }} />
      <button class="btn sm" type="submit">{t("common.save")}</button>
    </form>
  {/if}
  {#if makingFolder}
    <form class="inline" onsubmit={submitFolder}>
      <input id="new-folder-name" aria-label={t("side.newFolderName")} placeholder={t("side.newFolderName")} maxlength="40" bind:value={folderName} onkeydown={(e) => { if (e.key === "Escape") { makingFolder = false; e.stopPropagation(); } }} />
      <button class="btn sm" type="submit">{t("common.create")}</button>
    </form>
    {#if folderError}<p class="err" role="alert">{folderError}</p>{/if}
  {/if}

  <nav class="list" aria-label={t("side.roomList")} bind:this={listEl} onscroll={() => { if (listEl) scrollTop = listEl.scrollTop; }}>
    <!-- Only the items near the visible part render. Two spacers keep the scroll height of the whole list. -->
    <div class="spacer" style:height="{offsets[range.start] ?? 0}px"></div>
    {#each shown as it (it.key)}
      <div class="vi" data-mk={measureKey(it)} use:measure>
      {#if it.kind === "head"}
        <button class="head" aria-expanded={it.open} onclick={() => toggleSection(it.section.key)}>
          {it.section.title}
          <span class="chev" class:open={it.open}><Icon name="chevron" size={10} /></span>
        </button>
      {:else if it.kind === "group"}
        {#if it.section.key === "folders"}
          {#if renaming?.from === it.group.title}
            <form class="inline" onsubmit={submitRename}>
              <input id="rename-folder-name" aria-label={t("side.folderName")} maxlength="40" bind:value={renaming.value} onkeydown={(e) => { if (e.key === "Escape") { renaming = null; e.stopPropagation(); } }} />
              <button class="btn sm" type="submit">{t("common.rename")}</button>
            </form>
            {#if folderError}<p class="err" role="alert">{folderError}</p>{/if}
          {:else}
            <div class="group folder">
              <span class="gname">{it.group.title}</span>
              <span class="gacts">
                <button class="icon-btn sm" aria-label={t("side.showFolderNamed", { name: it.group.title })} title={t("side.showFolder")} onclick={() => (filters.folder = it.group.title)}><Icon name="search" size={12} /></button>
                <button class="icon-btn sm" aria-label={t("side.renameFolderNamed", { name: it.group.title })} title={t("common.rename")} onclick={() => startRename(it.group.title)}><Icon name="edit" size={12} /></button>
                <button class="icon-btn sm" aria-label={t("side.deleteFolderNamed", { name: it.group.title })} title={t("side.deleteFolderTip")} onclick={() => void deleteFolder(it.group.title)}><Icon name="close" size={12} /></button>
              </span>
            </div>
          {/if}
          {#if it.group.rooms.length === 0}<p class="emptyf">{t("side.emptyFolder")}</p>{/if}
        {:else}<div class="group" class:team={!!it.group.teamId}>{#if it.group.teamId}<TeamIcon name={it.group.title} id={it.group.teamId} size={18} src={teamAvatar(it.group.teamId)} />{/if}<span class="gname">{it.group.title}</span></div>{/if}
      {:else}
        {@const room = it.room}
          <div
            class="rowwrap"
            data-room-id={room.id}
            class:dragging={drag?.id === room.id}
            class:drop-before={drag?.over === room.id && !drag.after}
            class:drop-after={drag?.over === room.id && drag.after}
          >
          <button
            class="room"
            class:manual={sort.mode === "manual" && it.group.rooms.length > 1}
            class:selected={room.id === app.selectedId && app.view === "messaging"}
            class:muted={room.muted}
            class:low={roomLow(room.id)}
            class:unread={room.unreadCount > 0}
            aria-current={room.id === app.selectedId ? "true" : undefined}
            onclick={() => openRoom(room.id)}
            oncontextmenu={(e) => menu(e, room)}
            onpointerdown={(e) => dragDown(e, room, it.group.rooms)}
            onkeydown={(e) => rowKey(e, room, it.group.rooms)}
          >
            <PersonLink person={room.isDirect ? refFromRoom(room) : null} kind="avatar" roomId={room.id}>{#if isGeneralSpace(room)}<TeamIcon name={room.teamName} id={room.teamId} size={null} src={roomAvatar(room)} />{:else}<Avatar name={displayTitle(room)} id={room.id} src={roomAvatar(room)} square={!room.isDirect} status={room.isDirect ? statusOf(room.personId) : null} />{/if}</PersonLink>
            <span class="main">
              <span class="line1">
                <span class="title">{displayTitle(room)}</span>
                {#if room.isLocked}<span class="flag" title={t("side.moderated")}><Icon name="lock" size={11} /></span>{/if}
                {#if room.pinned && it.section.key !== "pinned"}<span class="flag" title={t("side.pinned")}><Icon name="pin" size={11} /></span>{/if}
                {#if room.muted}<span class="flag" title={t("side.muted")}><Icon name="bell-off" size={11} /></span>{/if}
                {#if hasDraft(room.id)}<span class="flag draft" title={t("side.draft")} aria-label={t("side.hasDraft")}><Icon name="edit" size={11} /></span>{/if}
                <span class="time">{formatShort(room.lastActivity)}</span>
              </span>
              <span class="line2">
                <span class="prev">{preview(room)}</span>
                {#if room.mentionCount > 0}<span class="at" title={tn("side.mentions", room.mentionCount)} aria-label={t("side.mentionsAria", { count: room.mentionCount })}>@</span>{/if}
                {#if room.unreadCount > 0}
                  {#if room.threadUnread === room.unreadCount}<span class="tflag" title={t("side.threadUnread")}><Icon name="thread" size={13} /></span>{/if}
                  <span class="badge" class:dot={room.muted} aria-label={t("side.unreadCount", { count: room.unreadCount })}>{room.muted ? "" : room.unreadCount > 99 ? "99+" : room.unreadCount}</span>
                {/if}
              </span>
            </span>
          </button>
          <button class="icon-btn sm rowdots" type="button" aria-label={t("side.actionsFor", { title: displayTitle(room) })} title={t("side.actions")} aria-haspopup="menu" onclick={(e) => dots(e, room)}><Icon name="more" size={15} /></button>
          </div>
      {/if}
      </div>
    {/each}
    <div class="spacer" style:height="{(offsets[items.length] ?? 0) - (offsets[range.end] ?? 0)}px"></div>
    {#if items.length === 0}
      <p class="empty muted">{t("side.noMatch")}</p>
    {/if}
  </nav>
</aside>

<style>
  /* The room list sits on the shared surface of App.svelte. It has no background and no border. */
  .side { flex: 1; display: flex; flex-direction: column; min-width: 0; height: 100%; overflow: hidden; container-type: inline-size; }
  /* The header row has the height of the top bar. It holds the filter control and the tools next to the window buttons. */
  header { display: flex; flex-wrap: nowrap; align-items: center; justify-content: space-between; gap: var(--s2); min-height: var(--titlebar-h); padding: 0 var(--s2) 0 var(--s1); }
  header.inset { padding-left: var(--s6); }
  .seg { flex: 0 1 auto; min-width: 0; overflow: hidden; display: inline-flex; align-items: center; padding: 2px; border-radius: 999px; background: color-mix(in srgb, var(--bg-sunken) 75%, transparent); box-shadow: inset 0 1px 2px light-dark(rgba(60, 32, 12, 0.07), rgba(0, 0, 0, 0.3)); }
  .seg-b { display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 var(--s2); border-radius: 999px; font-size: 12px; font-weight: 500; color: var(--fg-muted); white-space: nowrap; transition: color 0.12s; }
  .seg-b:hover { color: var(--fg); }
  .seg-b.on { color: var(--fg); }
  .seg-b .n { font-size: 11px; font-variant-numeric: tabular-nums; color: var(--fg-muted); }
  .seg :global(.pill-ind) { border-radius: 999px; background: var(--glass-solid); box-shadow: var(--glass-edge), 0 1px 2px light-dark(rgba(60, 32, 12, 0.14), rgba(0, 0, 0, 0.45)); }
  .tools { flex: none; display: flex; align-items: center; gap: 2px; margin-left: auto; }
  .tools :global(.icon-btn) { width: 28px; height: 28px; border-radius: 50%; }
  .tools :global(.add) { width: 24px; height: 24px; margin: 0 2px; background: var(--accent-grad); box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.22); color: var(--accent-fg); }
  .tools :global(.add:hover) { background: var(--accent-grad); color: var(--accent-fg); filter: brightness(1.1); }
  /* A narrow sidebar keeps one row. The filter control gets tighter and drops the unread count. */
  /* A narrow sidebar keeps one row. Below 330 px the filter control turns into a small menu. */
  .seg-compact { display: none; min-width: 0; }
  .seg-compact :global(.seg-trigger) { display: inline-flex; align-items: center; gap: 4px; height: 26px; padding: 0 8px 0 10px; border-radius: 999px; background: color-mix(in srgb, var(--bg-sunken) 75%, transparent); font-size: 12px; font-weight: 500; color: var(--fg); white-space: nowrap; }
  .seg-compact :global(.seg-trigger) :global(svg) { transform: rotate(90deg); color: var(--fg-muted); }
  @container (max-width: 330px) { .seg { display: none; } .seg-compact { display: inline-flex; } }
  /* The German labels are wider, so the menu takes over earlier. */
  @container (max-width: 400px) { :global(html[lang="de"]) .seg { display: none; } :global(html[lang="de"]) .seg-compact { display: inline-flex; } }
  .filter { position: relative; padding: 0 var(--s2) var(--s2); }
  .filter input { width: 100%; padding: 6px var(--s3) 6px 32px; background: color-mix(in srgb, var(--bg-sunken) 75%, transparent); border-color: transparent; border-radius: 999px; }
  .filter input:hover { border-color: var(--border-strong); }
  .mag { position: absolute; left: var(--s4); top: calc(50% - 4px); transform: translateY(-50%); color: var(--fg-muted); display: inline-flex; pointer-events: none; }
  .focus-bar { display: flex; align-items: center; gap: var(--s2); margin: 0 var(--s3) var(--s2); padding: 6px 8px; border-radius: 8px; background: var(--accent-soft); color: var(--accent); font-size: 12px; line-height: 1.3; }
  .focus-bar span { flex: 1; min-width: 0; }
  .focus-bar .chip { flex: none; background: var(--bg-elev); }
  .chips { display: flex; flex-wrap: wrap; gap: var(--s1); padding: 0 var(--s3) var(--s2); }
  .chip { display: inline-flex; align-items: center; gap: var(--s1); padding: 2px 10px; border-radius: 999px; border: 1px solid var(--glass-border); font-size: 12px; font-weight: 500; color: var(--fg-muted); transition: background 0.12s, color 0.12s; }
  .chip:hover { background: var(--bg-hover); color: var(--fg); }
  .chip.on { background: var(--accent-soft); border-color: var(--accent); color: var(--accent); }
    .chips.saved { padding-top: 0; }
  .arch-note { font-size: 12px; align-self: center; }
  .room.low .title { opacity: 0.7; }
  .chip.sv { padding: 0; gap: 0; overflow: hidden; }
  .chip.sv:hover { background: var(--bg-hover); color: var(--fg); }
  .chip.sv .apply { padding: 2px 4px 2px 10px; color: inherit; font: inherit; }
  .chip.sv .del { display: inline-flex; padding: 2px 6px 2px 2px; color: inherit; opacity: 0.55; }
  .chip.sv .del:hover, .chip.sv .del:focus-visible { opacity: 1; }
  .chip.add-chip { border-style: dashed; }
  .inline { display: flex; gap: var(--s1); padding: 0 var(--s3) var(--s2); }
  .inline input { flex: 1; min-width: 0; padding: 4px var(--s2); }
  .err { margin: 0; padding: 0 var(--s3) var(--s2); font-size: 12px; color: var(--danger); }
  .group.folder { display: flex; align-items: center; padding-right: var(--s1); }
  .gname { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .gacts { display: inline-flex; opacity: 0; transition: opacity 0.1s; }
  .group.folder:hover .gacts, .group.folder:focus-within .gacts { opacity: 1; }
  .emptyf { margin: 0; padding: 2px var(--s2) var(--s2) var(--s6); font-size: 12px; color: var(--fg-muted); }
  .list { flex: 1; overflow-y: auto; padding: 0 var(--s2) var(--s3); }
  /* Each rendered item holds the margins of its children, so its measured height is its full height. */
  .vi { display: flow-root; }
  .spacer { overflow-anchor: none; }
  .head { display: flex; align-items: center; gap: var(--s1); width: 100%; padding: var(--s4) var(--s3) var(--s1); font-size: 12px; font-weight: 500; color: var(--fg-muted); }
  .chev { display: inline-flex; opacity: 0; transition: transform 0.12s, opacity 0.12s; }
  .chev.open { transform: rotate(90deg); }
  .head:hover .chev, .head:focus-visible .chev { opacity: 1; }
  .group.team { display: flex; align-items: center; gap: 7px; }
  .group.team .gname { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .group { padding: var(--s2) var(--s3) 2px var(--s3); font-size: 12px; color: var(--fg-muted); font-weight: 500; }
  .rowwrap { position: relative; }
  .rowwrap.dragging { opacity: 0.5; }
  .rowwrap.drop-before::before, .rowwrap.drop-after::after { content: ""; position: absolute; left: var(--s2); right: var(--s2); height: 2px; border-radius: 1px; background: var(--accent); z-index: 2; pointer-events: none; }
  .rowwrap.drop-before::before { top: -1px; }
  .rowwrap.drop-after::after { bottom: -1px; }
  .room.manual { cursor: grab; }
  .rowwrap.dragging .room { cursor: grabbing; user-select: none; -webkit-user-select: none; }
  .rowdots { position: absolute; right: 6px; top: 10px; opacity: 0; background: var(--bg-side); transition: opacity 0.1s; }
  .rowwrap:hover .rowdots, .rowdots:focus-visible { opacity: 1; }
  .rowwrap:hover .time { visibility: hidden; }
  .rowwrap:hover .rowdots { background: var(--bg-hover); }
  .icon-btn.on { background: var(--accent-soft); color: var(--accent); }
  .room { display: flex; align-items: center; gap: var(--s3); width: 100%; min-height: calc(var(--row-h) + 4px); padding: 6px var(--s2); border-radius: var(--radius-lg); transition: background 0.1s; }
  .room:hover { background: var(--bg-hover); }
  .room.selected { background: var(--bg-active); }
  .main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .line1, .line2 { display: flex; align-items: center; gap: var(--s1); min-width: 0; }
  .title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
  .room.unread .title { font-weight: 700; }
  .prev { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; font-weight: 400; color: var(--fg-muted); }
  .room.muted .title { color: var(--fg-muted); }
  .flag { color: var(--fg-muted); display: inline-flex; }
  .flag.draft { color: var(--accent); }
  .time { font-size: 12px; color: var(--fg-muted); flex: none; }
  .badge { display: inline-grid; place-items: center; line-height: 1; text-box: trim-both cap alphabetic; font-variant-numeric: tabular-nums; box-sizing: border-box; min-width: 16px; height: 16px; padding: 0 5px; border-radius: 8px; background: var(--accent); color: var(--accent-fg); font-size: 11px; font-weight: 700; flex: none; box-shadow: none; }
  .badge.dot { min-width: 8px; width: 8px; height: 8px; padding: 0; background: var(--fg-muted); line-height: 8px; }
  .at { display: inline-grid; place-items: center; line-height: 1; width: 16px; height: 16px; border-radius: 50%; background: var(--warn); color: var(--warn-fg); font-size: 11px; font-weight: 700; flex: none; }
  .tflag { display: inline-flex; color: var(--accent); flex: none; }
  .empty { padding: var(--s3); }
</style>

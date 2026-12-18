<script lang="ts">
  import { tick, untrack } from "svelte";
  import { api } from "./api";
  import { t, tn, formatDateWith, formatNumber } from "./i18n.svelte";
  import { app, jumpToMessage, notify } from "./state.svelte";
  import { roomLabel } from "./state/roomLabel.svelte";
  import { displayTitle } from "./state/spaceTitle";
  import { messagePerson, refFromMessage, refFromPerson } from "./personActions";
  import PersonLink from "./PersonLink.svelte";
  import { createPeopleSearch, PEOPLE_MIN_CHARS } from "./peopleSearch.svelte";
  import type { FileHit, IndexStatus, PersonView, SearchFilters, SearchHit, TranscriptHit } from "./types";
  import { openTranscript } from "./transcribe/callTranscribe.svelte";
  import { errText, formatBytes, formatDay, formatTime, plainText } from "./util";
  import PersonResult from "./PersonResult.svelte";
  import AskPane from "./AskPane.svelte";
  import { mergeHits } from "./bridge/serverSearch";
  import { searchAllOfWebex, serverSearchAvailable } from "./state/serverSearch.svelte";

  type Editing = "from" | "in" | "date" | null;
  const emptyFilters = (): SearchFilters => ({ from: null, roomId: null, room: null, after: null, before: null, hasFile: false, mentionsMe: false });
  /** Matches the filter tokens that the backend reads from the query text. */
  const TOKEN = /(^|\s)(from|in|before|after|has):/i;

  let mode = $state<"search" | "ask">("search");
  let query = $state("");
  let filters = $state<SearchFilters>(emptyFilters());
  let editing = $state<Editing>(null);
  let hits = $state<SearchHit[]>([]);
  let files = $state<FileHit[]>([]);
  let transcripts = $state<TranscriptHit[]>([]);
  let status = $state<IndexStatus | null>(null);
  let busy = $state(false);
  let searched = $state(false);
  let active = $state(0);
  /** The step Search all of Webex. It runs after the local search, on request. */
  let remote = $state<"idle" | "busy" | "done" | "failed">("idle");
  let fromWebex = $state<Set<string>>(new Set());
  let input = $state<HTMLInputElement>();
  let seq = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const dir = createPeopleSearch();

  type Entry = { kind: "person"; person: PersonView } | { kind: "hit"; hit: SearchHit } | { kind: "file"; file: FileHit } | { kind: "transcript"; hit: TranscriptHit };
  const filtersActive = $derived(!!(filters.from || filters.roomId || filters.after || filters.before || filters.hasFile || filters.mentionsMe));
  const people = $derived(filtersActive || TOKEN.test(query) ? [] : dir.results);
  const entries = $derived<Entry[]>([
    ...people.map((person): Entry => ({ kind: "person", person })),
    ...hits.map((hit): Entry => ({ kind: "hit", hit })),
    ...files.map((file): Entry => ({ kind: "file", file })),
    ...transcripts.map((hit): Entry => ({ kind: "transcript", hit })),
  ]);
  const roomList = $derived([...app.rooms].sort((a, b) => displayTitle(a).localeCompare(displayTitle(b))));
  const roomName = $derived(filters.roomId ? (roomLabel(filters.roomId) || t("search.space")) : "");
  const chip = (label: string, value: string | null | undefined) => (value ? t("search.chipValue", { label, value }) : label);

  function current(): SearchFilters {
    return {
      ...filters,
      from: filters.from?.trim() || null,
      after: filters.after || null,
      before: filters.before || null,
    };
  }

  $effect(() => {
    if (app.phase === "ready") untrack(() => { void refreshStatus(); });
  });

  $effect(() => {
    if (!app.searchOpen) { editing = null; return; }
    untrack(() => {
      void refreshStatus();
      if (app.searchSeed) { query = app.searchSeed; app.searchSeed = ""; run(); }
      tick().then(() => { input?.focus(); input?.select(); });
    });
    const poll = setInterval(() => { void refreshStatus(); }, 5000);
    return () => clearInterval(poll);
  });

  async function refreshStatus() {
    try { status = await api.indexStatus(); } catch { /* The status line stays as it is. */ }
  }

  async function toggleBackfill() {
    if (!status) return;
    try {
      await api.setBackfill(!status.enabled);
      await refreshStatus();
    } catch (e) {
      notify(errText(e));
    }
  }

  function run() {
    clearTimeout(timer);
    remote = "idle";
    fromWebex = new Set();
    const q = query.trim();
    const f = current();
    const filtered = !!(f.from || f.roomId || f.after || f.before || f.hasFile || f.mentionsMe) || TOKEN.test(q);
    if (!filtered) dir.set(q); else dir.clear();
    if (!q && !filtered) { seq++; hits = []; files = []; transcripts = []; searched = false; busy = false; return; }
    busy = true;
    const mine = ++seq;
    timer = setTimeout(async () => {
      try {
        // Files only match by name, so author and date filters leave them out.
        const withFiles = !TOKEN.test(q) && !f.from && !f.after && !f.before && !f.mentionsMe && (!!q || f.hasFile);
        // Saved transcripts use plain words. A failed transcript search leaves the other results as they are.
        const withTranscripts = !!q && !f.hasFile && !TOKEN.test(q) && !f.from && !f.after && !f.before && !f.mentionsMe;
        const [messages, found, spoken] = await Promise.all([
          api.search(q, f),
          withFiles ? api.searchFiles(q, f.roomId) : Promise.resolve([] as FileHit[]),
          withTranscripts ? api.transcriptSearch(q, f.roomId).catch(() => [] as TranscriptHit[]) : Promise.resolve([] as TranscriptHit[]),
        ]);
        if (mine !== seq) return;
        hits = messages;
        files = found;
        transcripts = spoken;
        active = 0;
        searched = true;
      } catch (e) {
        if (mine === seq) { searched = false; notify(t("search.failed", { error: errText(e) })); }
      } finally {
        if (mine === seq) busy = false;
      }
    }, 250);
  }

  // Webex cannot apply the local filters, so the step is off while one is active.
  const canAskWebex = $derived(serverSearchAvailable() && searched && !busy && !!query.trim() && !filtersActive && !TOKEN.test(query));

  async function searchWebex() {
    const q = query.trim();
    if (!q || remote === "busy") return;
    const mine = seq;
    remote = "busy";
    const found = await searchAllOfWebex(q);
    if (mine !== seq) return;
    if (!found) { remote = "failed"; return; }
    const merged = mergeHits(hits, found);
    hits = merged.hits;
    fromWebex = merged.added;
    remote = "done";
  }

  function toggleEdit(which: Exclude<Editing, null>) {
    editing = editing === which ? null : which;
    if (editing) tick().then(() => document.getElementById("filter-" + which)?.focus());
    else input?.focus();
  }

  function clearFilter(which: Exclude<Editing, null>) {
    if (which === "from") filters.from = null;
    else if (which === "in") filters.roomId = null;
    else { filters.after = null; filters.before = null; }
    editing = null;
    run();
    input?.focus();
  }

  function toggleFlag(flag: "hasFile" | "mentionsMe") {
    filters[flag] = !filters[flag];
    run();
  }

  function clearAll() {
    filters = emptyFilters();
    editing = null;
    run();
  }

  function open(hit: SearchHit) {
    void jumpToMessage(hit.message.roomId, hit.message.id, hit.message.parentId);
  }

  function openTx(hit: TranscriptHit) {
    app.searchOpen = false;
    openTranscript(hit.name, hit.line);
  }

  function choose(e: Entry) {
    if (e.kind === "person") void messagePerson(refFromPerson(e.person));
    else if (e.kind === "hit") open(e.hit);
    else if (e.kind === "transcript") openTx(e.hit);
    else void jumpToMessage(e.file.roomId, e.file.messageId);
  }

  function keydown(e: KeyboardEvent) {
    if (e.key === "Escape" && editing) { editing = null; e.stopPropagation(); input?.focus(); return; }
    const inEditor = (e.target as HTMLElement | null)?.closest(".editor");
    if (e.key === "Enter" && inEditor) { e.preventDefault(); editing = null; input?.focus(); return; }
    if (inEditor) return;
    if (e.key === "ArrowDown") { active = Math.min(active + 1, entries.length - 1); e.preventDefault(); scrollActive(); }
    else if (e.key === "ArrowUp") { active = Math.max(active - 1, 0); e.preventDefault(); scrollActive(); }
    else if (e.key === "Enter" && entries[active]) { e.preventDefault(); choose(entries[active]); }
  }
  function scrollActive() { tick().then(() => document.getElementById("hit-" + active)?.scrollIntoView({ block: "nearest" })); }
  const nothing = $derived(searched && !busy && !dir.busy && entries.length === 0);
  const dateLabel = $derived(filters.after || filters.before ? t("search.meet.range", { from: filters.after || "...", to: filters.before || "..." }) : "");

  const indexLine = $derived.by(() => {
    if (!status) return "";
    const count = formatNumber(status.messages);
    let line = status.oldest
      ? t("search.indexedSince", { count, month: formatDateWith(status.oldest, { month: "long", year: "numeric" }) })
      : t("search.indexed", { count });
    if (!status.enabled) line += " " + t("search.indexPaused");
    else if (status.roomsDone < status.roomsTotal) line += " " + t("search.indexProgress", { done: status.roomsDone, total: status.roomsTotal });
    return line;
  });
</script>

{#if app.searchOpen}
  <div class="backdrop" role="presentation" onpointerdown={() => (app.searchOpen = false)}>
    <div class="glass panel" role="dialog" aria-modal="true" aria-label={t("search.dialog")} tabindex="-1" onpointerdown={(e) => e.stopPropagation()} onkeydown={keydown}>
      <div class="modes" role="tablist" aria-label={t("search.mode")}>
        <button role="tab" aria-selected={mode === "search"} class:on={mode === "search"} onclick={() => (mode = "search")}>{t("search.modeSearch")}</button>
        <button role="tab" aria-selected={mode === "ask"} class:on={mode === "ask"} onclick={() => (mode = "ask")}>{t("search.modeAsk")}</button>
      </div>
      {#if mode === "ask"}
        <AskPane />
      {:else}
      <div class="bar">
        <input bind:this={input} bind:value={query} oninput={run} placeholder={t("search.placeholder")} aria-label={t("search.query")} role="combobox" aria-expanded={entries.length > 0} aria-controls="hits" aria-activedescendant={entries.length ? "hit-" + active : undefined} />
      </div>
      <div class="chips" role="group" aria-label={t("search.filters")}>
        <button class="chip" class:on={!!filters.from} aria-expanded={editing === "from"} onclick={() => toggleEdit("from")}>{chip(t("search.from"), filters.from)}</button>
        <button class="chip" class:on={!!filters.roomId} aria-expanded={editing === "in"} onclick={() => toggleEdit("in")}>{chip(t("search.in"), roomName)}</button>
        <button class="chip" class:on={!!dateLabel} aria-expanded={editing === "date"} onclick={() => toggleEdit("date")}>{chip(t("search.date"), dateLabel)}</button>
        <button class="chip" class:on={filters.hasFile} aria-pressed={filters.hasFile} onclick={() => toggleFlag("hasFile")}>{t("search.hasFile")}</button>
        <button class="chip" class:on={filters.mentionsMe} aria-pressed={filters.mentionsMe} onclick={() => toggleFlag("mentionsMe")}>{t("search.mentionsMe")}</button>
        {#if filtersActive}<button class="chip clear" onclick={clearAll}>{t("search.clearFilters")}</button>{/if}
      </div>
      {#if editing}
        <div class="editor">
          {#if editing === "from"}
            <input id="filter-from" bind:value={filters.from} oninput={run} placeholder={t("search.fromPlaceholder")} aria-label={t("search.from")} />
            <button onclick={() => clearFilter("from")}>{t("search.clear")}</button>
          {:else if editing === "in"}
            <select id="filter-in" bind:value={filters.roomId} onchange={run} aria-label={t("search.inSpace")}>
              <option value={null}>{t("search.anySpace")}</option>
              {#if app.selectedId}<option value={app.selectedId}>{t("search.thisSpace")}</option>{/if}
              {#each roomList as r (r.id)}<option value={r.id}>{displayTitle(r)}</option>{/each}
            </select>
            <button onclick={() => clearFilter("in")}>{t("search.clear")}</button>
          {:else}
            <label>{t("search.after")} <input id="filter-date" type="date" bind:value={filters.after} onchange={run} /></label>
            <label>{t("search.before")} <input type="date" bind:value={filters.before} onchange={run} /></label>
            <button onclick={() => clearFilter("date")}>{t("search.clear")}</button>
          {/if}
        </div>
      {/if}
      <ul id="hits" role="listbox" aria-label={t("search.results")}>
        {#if people.length > 0}<li class="sec" role="presentation">{t("search.people")}</li>{/if}
        {#each people as person, i (person.id)}
          <li role="option" aria-selected={i === active}>
            <PersonResult {person} id="hit-{i}" active={i === active} onhover={() => (active = i)} />
          </li>
        {/each}
        {#if hits.length > 0}<li class="sec" role="presentation">{t("search.messages")}</li>{/if}
        {#each hits as hit, j (hit.message.id)}
          {@const i = people.length + j}
          <li id="hit-{i}" role="option" aria-selected={i === active}>
            <button class:active={i === active} onclick={() => open(hit)} onpointermove={() => (active = i)} tabindex="-1">
              <span class="meta"><strong>{roomLabel(hit.message.roomId, hit.roomTitle)}</strong>{#if fromWebex.has(hit.message.id)} <span class="webex">Webex</span>{/if} <span class="muted"><PersonLink person={refFromMessage(hit.message)}>{hit.message.authorName}</PersonLink>, {formatDay(hit.message.created)} {formatTime(hit.message.created)}</span></span>
              <span class="snip">{plainText(hit.snippet)}</span>
            </button>
          </li>
        {/each}
        {#if files.length > 0}<li class="sec" role="presentation">{t("search.files")}</li>{/if}
        {#each files as file, k (file.url + ":" + k)}
          {@const i = people.length + hits.length + k}
          <li id="hit-{i}" role="option" aria-selected={i === active}>
            <button class:active={i === active} onclick={() => choose({ kind: "file", file })} onpointermove={() => (active = i)} tabindex="-1">
              <span class="meta"><strong>{file.name || t("search.file")}</strong> <span class="muted">{formatBytes(file.size)}</span></span>
              <span class="snip muted">{roomLabel(file.roomId, file.roomTitle)}, {formatDay(file.created)} {formatTime(file.created)}</span>
            </button>
          </li>
        {/each}
        {#if transcripts.length > 0}<li class="sec" role="presentation">{t("search.transcripts")}</li>{/if}
        {#each transcripts as hit, k (hit.name + ":" + hit.line)}
          {@const i = people.length + hits.length + files.length + k}
          <li id="hit-{i}" role="option" aria-selected={i === active}>
            <button class:active={i === active} onclick={() => openTx(hit)} onpointermove={() => (active = i)} tabindex="-1">
              <span class="meta"><strong>{hit.title || t("search.meeting")}</strong> <span class="muted">{hit.speaker}, {formatDay(hit.started)} {hit.time}</span></span>
              <span class="snip">{hit.snippet}</span>
            </button>
          </li>
        {/each}
      </ul>
      {#if busy || dir.busy}<p class="note muted">{t("search.searching")}</p>
      {:else if nothing}<p class="note muted">{t("search.noResults")}</p>
      {:else if !searched && people.length === 0}<p class="note muted">{t("search.hintBefore", { n: PEOPLE_MIN_CHARS })} <kbd>Esc</kbd> {t("search.hintAfter")}</p>{/if}
      {#if canAskWebex}
        <div class="remote">
          {#if remote === "busy"}<span class="muted">{t("search.remoteBusy")}</span>
          {:else if remote === "done"}<span class="muted">{fromWebex.size === 0 ? t("search.remoteNone") : tn("search.remoteFound", fromWebex.size)}</span>
          {:else}
            {#if remote === "failed"}<span class="muted">{t("search.remoteFailed")}</span>{/if}
            <button class="link" onclick={searchWebex}>{remote === "failed" ? t("search.tryAgain") : t("search.remoteBtn")}</button>
          {/if}
        </div>
      {/if}
      {#if status}
        <div class="status">
          <span class="muted">{indexLine}</span>
          <button class="link" onclick={toggleBackfill}>{status.enabled ? t("search.pause") : t("search.resume")}</button>
        </div>
      {/if}
      {/if}
    </div>
  </div>
{/if}

<style>
  .modes { display: flex; gap: 4px; padding: 8px 10px 0; }
  .modes button { padding: 2px 10px; border-radius: 999px; font-size: 12px; color: var(--fg-muted); background: transparent; border: 1px solid transparent; }
  .modes button.on { color: var(--fg); background: var(--accent-soft); border-color: var(--accent); }
  .backdrop { position: fixed; inset: 0; z-index: 40; background: var(--overlay); display: flex; justify-content: center; align-items: flex-start; padding-top: 12vh; }
  .panel { width: min(680px, 92vw); max-height: 70vh; display: flex; flex-direction: column; border: 1px solid var(--border); border-radius: var(--radius-glass-lg); overflow: hidden; }
  .bar { display: flex; align-items: center; gap: 10px; padding: 10px 10px 6px; }
  .bar > input { flex: 1; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 10px 8px; border-bottom: 1px solid var(--border); }
  .chip { padding: 2px 10px; border: 1px solid var(--border); border-radius: 999px; font-size: 12px; color: var(--fg-muted); background: transparent; max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .chip:hover { background: var(--bg-hover, var(--bg-active)); }
  .chip.on { background: var(--accent-soft); border-color: var(--accent); color: var(--fg); }
  .chip.clear { border-style: dashed; }
  .editor { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-bottom: 1px solid var(--border); font-size: 12px; }
  .editor input, .editor select { flex: 1; min-width: 0; }
  .editor label { display: inline-flex; align-items: center; gap: 6px; color: var(--fg-muted); }
  ul { list-style: none; margin: 0; padding: 4px; overflow-y: auto; }
  .sec { padding: 8px 8px 2px; font-size: 12px; font-weight: 650; text-transform: uppercase; letter-spacing: 0.06em; color: var(--fg-muted); }
  li button { display: flex; flex-direction: column; gap: 1px; width: 100%; padding: 6px 8px; border-radius: var(--radius); text-align: left; }
  li button.active { background: var(--bg-active); }
  .meta { font-size: 12px; }
  .snip { overflow-wrap: anywhere; }
  .note { margin: 0; padding: 10px 14px; font-size: 12px; }
  .status { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 6px 14px; border-top: 1px solid var(--border); font-size: 12px; }
  .remote { display: flex; align-items: center; gap: 10px; padding: 6px 14px; border-top: 1px solid var(--border); font-size: 12px; }
  .webex { padding: 0 6px; border-radius: 999px; font-size: 11px; color: var(--fg-muted); border: 1px solid var(--border); }
  .link { min-height: 24px; background: none; border: 0; padding: 0; color: var(--accent); font-size: 12px; white-space: nowrap; }
  .link:hover { text-decoration: underline; }
</style>

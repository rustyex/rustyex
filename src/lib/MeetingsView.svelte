<script lang="ts">
  import { slidePill } from "./pill";
  import { t as tr, formatDateWith } from "./i18n.svelte";
  import { onMount, tick } from "svelte";
  import { app, loadMeetings, selectRoom } from "./state.svelte";
  import { callsExternal, joinMeetingLink, openInBrowser } from "./calls/entry";
  import { call } from "./calls/service.svelte";
  import type { MeetingView } from "./types";
  import Dropdown, { type MenuItem as DropItem } from "./Dropdown.svelte";
  import Icon from "./Icon.svelte";
  import RecordingsTab from "./RecordingsTab.svelte";
  import TranscriptsList from "./transcribe/TranscriptsList.svelte";
  import { transcriptsUi } from "./transcribe/callTranscribe.svelte";
  import Menu from "./Menu.svelte";
  import type { MenuItem } from "./menus/types";
  import MeetingForm from "./MeetingForm.svelte";
  import Modal from "./Modal.svelte";
  import WebexNotes from "./WebexNotes.svelte";
  import { meetingRange, transcriptMatchesMeeting } from "./webexNotes";
  import PersonalRoomCard from "./PersonalRoomCard.svelte";
  import { cal, calendarEvents, disableCalendar, enableCalendar, openCalendarSettings, refreshCalendar } from "./state/calendar.svelte";
  import { accessProblem, PROVIDER_LABEL } from "./state/calendarMeetings";
  import { isMac } from "./platform";
  import type { CalendarEvent } from "./types";
  import { formatGroupDay, formatTime, dayKey } from "./util";
  import { dialogViews } from "./views";
  import {
    mtg, openSchedule, requestEdit, requestCancel, chooseScope, copyMeetingLink, copyInvitation,
    setMode, shiftWeek, loadWeek,
  } from "./state/meetings.svelte";

  let section = $state<"meetings" | "recordings" | "transcripts">("meetings");

  // "Open transcript" in the toast after a call switches to the transcripts tab.
  $effect(() => { if (transcriptsUi.openName) section = "transcripts"; });

  let now = $state(Date.now());
  let gridEl = $state<HTMLElement>();
  let calMenu = $state<{ m: MeetingView; x: number; y: number } | null>(null);
  // The meeting whose Webex transcript and summary show in a dialog.
  let notesFor = $state<MeetingView | null>(null);

  onMount(() => {
    const t = setInterval(() => (now = Date.now()), 30_000);
    // Demo flags for the browser build. ?meetingForm opens the form. ?week opens the calendar. ?recordings opens the recordings.
    const q = new URLSearchParams(location.search);
    if (q.has("recordings")) section = "recordings";
    if (q.has("transcripts")) section = "transcripts";
    if (q.has("week")) setMode("week");
    if (q.has("meetingForm")) openSchedule();
    void refreshCalendar();
    return () => clearInterval(t);
  });

  const isNow = (m: MeetingView) => new Date(m.start).getTime() <= now && now < new Date(m.end).getTime();
  const isPast = (m: MeetingView) => new Date(m.end).getTime() <= now;

  const groups = $derived.by(() => {
    const map = new Map<string, { label: string; items: MeetingView[] }>();
    for (const m of app.meetings) {
      const k = dayKey(m.start);
      if (!map.has(k)) map.set(k, { label: formatGroupDay(m.start), items: [] });
      map.get(k)!.items.push(m);
    }
    return [...map.values()];
  });

  const calGroups = $derived.by(() => {
    const map = new Map<string, { label: string; items: CalendarEvent[] }>();
    for (const e of calendarEvents()) {
      const k = dayKey(e.start);
      if (!map.has(k)) map.set(k, { label: formatGroupDay(e.start), items: [] });
      map.get(k)!.items.push(e);
    }
    return [...map.values()];
  });
  const calProblem = $derived(accessProblem(cal.access));

  function minutes(m: MeetingView): string {
    const mins = Math.round((new Date(m.end).getTime() - new Date(m.start).getTime()) / 60_000);
    if (mins < 60) return tr("search.meet.dur.min", { n: mins });
    return mins % 60 ? tr("search.meet.dur.hmin", { h: Math.floor(mins / 60), m: mins % 60 }) : tr("search.meet.dur.h", { h: Math.floor(mins / 60) });
  }

  function items(m: MeetingView): MenuItem[] {
    const started = new Date(m.start).getTime() <= now;
    return [
      ...(started ? [{ label: tr("search.meet.menu.transcript"), icon: "quote", run: () => { calMenu = null; notesFor = m; } } as MenuItem] : []),
      { label: tr("search.meet.menu.edit"), icon: "edit", run: () => { calMenu = null; requestEdit(m); } },
      { label: tr("search.meet.menu.copyLink"), icon: "link", run: () => { calMenu = null; void copyMeetingLink(m); } },
      { label: tr("search.meet.menu.copyInvite"), icon: "copy", run: () => { calMenu = null; void copyInvitation(m); } },
      { label: tr("search.meet.menu.browser"), icon: "external", run: () => { calMenu = null; void openInBrowser(m.webLink); } },
      { label: tr("search.meet.menu.cancel"), icon: "trash", danger: true, sep: true, run: () => { calMenu = null; requestCancel(m); } },
    ];
  }
  const dropItems = (m: MeetingView): DropItem[] => items(m).map((i) => ({ label: i.label, icon: i.icon, run: i.run, danger: i.danger, separatorBefore: i.sep }));

  // ---------- week calendar ----------
  const HOUR = 48;

  const days = $derived.by(() => {
    const out: { start: number; label: string; today: boolean; events: { m: MeetingView; top: number; height: number; lane: number; lanes: number }[] }[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(mtg.weekStart);
      d.setDate(d.getDate() + i);
      const s = d.getTime();
      const e = new Date(s);
      e.setDate(e.getDate() + 1);
      const list = mtg.week
        .filter((m) => new Date(m.start).getTime() < e.getTime() && new Date(m.end).getTime() > s)
        .sort((a, b) => a.start.localeCompare(b.start));
      // Lanes for overlapping meetings.
      const laneEnds: number[] = [];
      const placed = list.map((m) => {
        const ms = Math.max(new Date(m.start).getTime(), s);
        const me = Math.min(new Date(m.end).getTime(), e.getTime());
        let lane = laneEnds.findIndex((end) => end <= ms);
        if (lane < 0) lane = laneEnds.length;
        laneEnds[lane] = me;
        return { m, lane, top: ((ms - s) / 3_600_000) * HOUR, height: Math.max(((me - ms) / 3_600_000) * HOUR, 20) };
      });
      out.push({ start: s, label: formatDateWith(d, { weekday: "short", day: "numeric" }), today: new Date(s).toDateString() === new Date().toDateString(), events: placed.map((p) => ({ ...p, lanes: laneEnds.length })) });
    }
    return out;
  });
  const weekLabel = $derived(tr("search.meet.range", { from: formatDateWith(mtg.weekStart, { month: "short", day: "numeric" }), to: formatDateWith(mtg.weekStart + 6 * 86_400_000, { month: "short", day: "numeric" }) }));
  const nowTop = $derived(((now - new Date(new Date(now).setHours(0, 0, 0, 0)).getTime()) / 3_600_000) * HOUR);

  $effect(() => {
    if (mtg.mode === "week" && gridEl) void tick().then(() => { if (gridEl && gridEl.scrollTop === 0) gridEl.scrollTop = 7.5 * HOUR; });
  });

  function openCal(e: MouseEvent, m: MeetingView) {
    calMenu = { m, x: e.clientX, y: e.clientY };
  }
</script>

<section class="view" aria-label={tr("search.meet.title")}>
  <header>
    <h1>{tr("search.meet.title")}</h1>
    <div class="tabs" role="tablist" aria-label={tr("search.meet.sections")} use:slidePill>
      <button role="tab" class="tab" class:on={section === "meetings"} aria-selected={section === "meetings"} onclick={() => (section = "meetings")}>{tr("search.meet.tab.calendar")}</button>
      <button role="tab" class="tab" class:on={section === "recordings"} aria-selected={section === "recordings"} onclick={() => (section = "recordings")}>{tr("search.meet.tab.recordings")}</button>
      <button role="tab" class="tab" class:on={section === "transcripts"} aria-selected={section === "transcripts"} onclick={() => (section = "transcripts")}>{tr("search.meet.tab.transcripts")}</button>
    </div>
    {#if section === "meetings"}
    <div class="actions">
      <div class="seg" role="group" aria-label={tr("search.meet.layout")} use:slidePill>
        <button class:on={mtg.mode === "list"} onclick={() => setMode("list")} aria-pressed={mtg.mode === "list"}>{tr("search.meet.list")}</button>
        <button class:on={mtg.mode === "week"} onclick={() => setMode("week")} aria-pressed={mtg.mode === "week"}>{tr("search.meet.week")}</button>
      </div>
      <button class="btn" onclick={() => { void loadMeetings(); if (mtg.mode === "week") void loadWeek(); }} disabled={app.meetingsLoading || mtg.weekLoading}>{app.meetingsLoading || mtg.weekLoading ? tr("search.meet.refreshing") : tr("search.meet.refresh")}</button>
      <button class="btn primary" onclick={openSchedule}><Icon name="plus" size={15} /> {tr("search.meet.schedule")}</button>
    </div>
    {/if}
  </header>
  {#if section === "recordings"}
    <div class="recs"><RecordingsTab /></div>
  {:else if section === "transcripts"}
    <div class="recs"><TranscriptsList /></div>
  {:else if mtg.mode === "week"}
    <div class="weekbar">
      <button class="icon-btn" onclick={() => shiftWeek(-1)} aria-label={tr("search.meet.prevWeek")}><span class="flip"><Icon name="chevron" size={16} /></span></button>
      <button class="btn small" onclick={() => shiftWeek(0)}>{tr("search.meet.today")}</button>
      <button class="icon-btn" onclick={() => shiftWeek(1)} aria-label={tr("search.meet.nextWeek")}><Icon name="chevron" size={16} /></button>
      <span class="range">{weekLabel}</span>
    </div>
    <div class="cal">
      <div class="calhead">
        <span class="gutter"></span>
        {#each days as d (d.start)}<span class="dh" class:today={d.today}>{d.label}</span>{/each}
      </div>
      <div class="grid" bind:this={gridEl}>
        <div class="hours" style:height="{24 * HOUR}px">
          {#each Array.from({ length: 24 }, (_, i) => i) as h (h)}<span style:top="{h * HOUR}px">{h === 0 ? "" : String(h).padStart(2, "0") + ":00"}</span>{/each}
        </div>
        {#each days as d (d.start)}
          <div class="day" class:today={d.today} style:height="{24 * HOUR}px" style:background-size="100% {HOUR}px">
            {#if d.today}<i class="nowline" style:top="{nowTop}px"></i>{/if}
            {#each d.events as ev (ev.m.id)}
              <button
                class="ev" class:now={isNow(ev.m)} class:past={isPast(ev.m)}
                style:top="{ev.top}px" style:height="{ev.height}px"
                style:left="calc({(ev.lane / ev.lanes) * 100}% + 2px)" style:width="calc({100 / ev.lanes}% - 4px)"
                title={tr("search.meet.eventTip", { title: ev.m.title, start: formatTime(ev.m.start), end: formatTime(ev.m.end) })}
                onclick={(e) => openCal(e, ev.m)}
              >
                <b>{ev.m.title}</b>
                {#if ev.height >= 36}<span>{formatTime(ev.m.start)}</span>{/if}
              </button>
            {/each}
          </div>
        {/each}
      </div>
    </div>
  {:else}
  <div class="scroll">
    <h2 class="first">{tr("search.meet.personalRoom")}</h2>
    <div class="personal"><PersonalRoomCard /></div>
    <h2>{tr("search.meet.upcoming")}</h2>
    {#if app.meetingsLoading && app.meetings.length === 0}
      <p class="muted center">{tr("common.loading")}</p>
    {:else if groups.length === 0}
      <p class="muted center">{tr("search.meet.none")}</p>
    {/if}
    {#each groups as g (g.label)}
      <h2>{g.label}</h2>
      <ul>
        {#each g.items as m (m.id)}
          <li class:now={isNow(m)} class:past={isPast(m)}>
            <div class="time">
              <span class="t">{formatTime(m.start)}</span>
              <span class="muted d">{minutes(m)}</span>
            </div>
            <div class="info">
              <span class="title">{m.title}{#if isNow(m)} <span class="live">{tr("search.meet.now")}</span>{/if}{#if m.seriesId || m.recurrence} <span class="rep" title={tr("search.meet.seriesTip")}>{tr("search.meet.series")}</span>{/if}</span>
              <span class="sub muted">
                {tr("search.meet.range", { from: formatTime(m.start), to: formatTime(m.end) })}
                {#if m.hostDisplayName} · {tr("search.meet.host", { name: m.hostDisplayName })}{/if}
                {#if m.meetingNumber} · {m.meetingNumber}{/if}
              </span>
            </div>
            {#if m.roomId}
              <button class="btn ghost" onclick={() => selectRoom(m.roomId!)} title={tr("search.meet.openSpaceTip")}>{tr("search.meet.space")}</button>
            {/if}
            <Dropdown items={dropItems(m)} label={tr("search.meet.actionsFor", { title: m.title })} />
            <button class="btn {isNow(m) ? 'primary' : ''}" onclick={() => joinMeetingLink(m.webLink, m.title, m.roomId)} disabled={call.status !== "idle"} title={callsExternal() ? tr("search.meet.joinTipExt") : tr("search.meet.joinTip")}><Icon name="video" size={15} /> {callsExternal() ? tr("search.meet.joinExt") : tr("search.meet.join")}</button>
          </li>
        {/each}
      </ul>
    {/each}
    <!-- Calendar meetings need EventKit, so Linux and Windows skip this section. -->
    {#if isMac}
    <h2>{tr("search.meet.macCal")}</h2>
    {#if !cal.enabled}
      <div class="calbox">
        <p>{tr("search.meet.calIntro")}</p>
        <button class="btn primary" onclick={() => void enableCalendar()} disabled={cal.loading}>{tr("search.meet.showCal")}</button>
      </div>
    {:else if calProblem}
      <div class="calbox">
        <p>{calProblem}</p>
        <span class="row">
          {#if cal.access === "denied"}<button class="btn" onclick={() => void openCalendarSettings()}>{tr("search.meet.openSysSettings")}</button>{/if}
          <button class="btn ghost" onclick={() => void refreshCalendar()}>{tr("search.meet.checkAgain")}</button>
          <button class="btn ghost" onclick={disableCalendar}>{tr("search.meet.turnOff")}</button>
        </span>
      </div>
    {:else if cal.access === "notDetermined"}
      <div class="calbox">
        <p>{tr("search.meet.calPermission")}</p>
        <span class="row">
          <button class="btn primary" onclick={() => void enableCalendar()} disabled={cal.loading}>{tr("search.meet.allowCal")}</button>
          <button class="btn ghost" onclick={disableCalendar}>{tr("search.meet.turnOff")}</button>
        </span>
      </div>
    {:else if cal.loading && calGroups.length === 0}
      <p class="muted center">{tr("common.loading")}</p>
    {:else if calGroups.length === 0}
      <p class="muted">{tr("search.meet.calEmpty")}</p>
      <button class="btn ghost small" onclick={disableCalendar}>{tr("search.meet.turnOffCal")}</button>
    {:else}
      {#each calGroups as g (g.label)}
        <h2>{g.label}</h2>
        <ul>
          {#each g.items as e (e.id)}
            {@const live = new Date(e.start).getTime() <= now && now < new Date(e.end).getTime()}
            <li class:now={live} class:past={new Date(e.end).getTime() <= now}>
              <div class="time">
                <span class="t">{formatTime(e.start)}</span>
                <span class="muted d">{formatTime(e.end)}</span>
              </div>
              <div class="info">
                <span class="title">{e.title}{#if live} <span class="live">{tr("search.meet.now")}</span>{/if} <span class="rep">{PROVIDER_LABEL[e.provider]}</span></span>
                <span class="sub muted">{e.calendar}{#if e.location} · {e.location}{/if}</span>
              </div>
              <button class="btn {live ? 'primary' : ''}" onclick={() => void openInBrowser(e.joinUrl)} title={tr("search.meet.openLinkTip")}><Icon name="video" size={15} /> {tr("search.meet.join")}</button>
            </li>
          {/each}
        </ul>
      {/each}
      <button class="btn ghost small off" onclick={disableCalendar}>{tr("search.meet.turnOffCal")}</button>
    {/if}
    {/if}
  </div>
  {/if}
</section>
{#each dialogViews().filter((d) => d.id === "prejoin") as d (d.id)}<d.component />{/each}
{#if mtg.formOpen && !mtg.preset}<MeetingForm />{/if}
{#if calMenu}
  <Menu items={items(calMenu.m)} x={calMenu.x} y={calMenu.y} label={tr("search.meet.menuLabel")} onclose={() => (calMenu = null)}>
    {#snippet header()}<div class="mh">{calMenu?.m.title}<br /><span class="muted">{calMenu ? tr("search.meet.range", { from: formatTime(calMenu.m.start), to: formatTime(calMenu.m.end) }) : ""}</span></div>{/snippet}
  </Menu>
{/if}
{#if notesFor}
  {@const nm = notesFor}
  {@const range = meetingRange(nm)}
  <Modal title={tr("search.meet.notesTitle", { title: nm.title })} width={560} onclose={() => (notesFor = null)}>
    <WebexNotes from={range.from} to={range.to} filter={(t) => transcriptMatchesMeeting(t, nm)} emptyText={tr("search.meet.notesEmpty")} />
  </Modal>
{/if}
{#if mtg.scopePrompt}
  {@const p = mtg.scopePrompt}
  <Modal title={p.action === "edit" ? tr("search.meet.editRecurring") : tr("search.meet.cancelRecurring")} width={400} onclose={() => (mtg.scopePrompt = null)}>
    <p class="ask">{p.action === "edit" ? tr("search.meet.repeatsEdit", { title: p.meeting.title }) : tr("search.meet.repeatsCancel", { title: p.meeting.title })}</p>
    {#snippet footer()}
      <button class="btn" onclick={() => (mtg.scopePrompt = null)}>{tr("search.meet.back")}</button>
      <button class="btn" onclick={() => chooseScope("occurrence")}>{tr("search.meet.thisMeeting")}</button>
      <button class="btn primary" data-autofocus onclick={() => chooseScope("series")}>{tr("search.meet.theSeries")}</button>
    {/snippet}
  </Modal>
{/if}

<style>
  .view { display: flex; flex-direction: column; min-width: 0; height: 100%; }
  header { display: flex; align-items: center; justify-content: space-between; height: var(--header-h); padding: 0 var(--s4) 0 var(--s6); border-bottom: 1px solid var(--border); flex: none; }
  h1 { margin: 0; font-size: 18px; font-weight: 650; letter-spacing: -0.02em; }
  .tabs { display: flex; align-self: stretch; gap: var(--s1); margin: 0 auto 0 var(--s6); }
  .tab { position: relative; padding: 0 var(--s3); color: var(--fg-muted); font-weight: 500; transition: color 0.12s; }
  .tab:hover { color: var(--fg); }
  .tab.on { color: var(--accent); }
  .tabs :global(.pill-ind) { background: linear-gradient(var(--accent), var(--accent)) no-repeat center bottom / calc(100% - 2 * var(--s2)) 2px; }
  .recs { flex: 1; min-height: 0; overflow-y: auto; padding: var(--s4) var(--s6) var(--s8); width: 100%; max-width: 860px; margin: 0 auto; }
  .scroll { flex: 1; overflow-y: auto; padding: var(--s2) var(--s6) var(--s8); width: 100%; max-width: 860px; margin: 0 auto; }
  h2 { margin: var(--s6) 0 var(--s2); font-size: 12px; font-weight: 650; text-transform: uppercase; letter-spacing: 0.06em; color: var(--fg-muted); }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--s2); }
  li { display: flex; align-items: center; gap: var(--s4); padding: var(--s3) var(--s4); border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-elev); transition: border-color 0.12s, background 0.12s; }
  li:hover { border-color: var(--border-strong); background: var(--bg-side); }
  li.now { border-color: var(--accent); background: var(--accent-soft); }
  li.past { opacity: 0.65; }
  .time { display: flex; flex-direction: column; width: 84px; white-space: nowrap; flex: none; line-height: 1.3; }
  .t { font-weight: 650; font-variant-numeric: tabular-nums; }
  .d { font-size: 12px; }
  .info { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.35; }
  .title { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sub { font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .live { margin-left: var(--s1); padding: 0 var(--s2); border-radius: 999px; background: var(--danger); color: var(--danger-fg); font-size: 11px; font-weight: 700; }
  .center { text-align: center; margin-top: var(--s8); }
  h2.first { margin-top: var(--s4); }
  .personal { padding: var(--s3) var(--s4); border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-elev); }
  .actions { display: flex; align-items: center; gap: var(--s2); }
  .seg { display: inline-flex; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); overflow: hidden; }
  .seg button { padding: var(--s1) var(--s3); background: transparent; }
  .seg button.on { font-weight: 600; }
  .seg :global(.pill-ind) { background: var(--accent-soft); }
  .seg button:not(.on):hover { background: var(--bg-hover); }
  .rep { margin-left: var(--s1); padding: 0 var(--s2); border-radius: 999px; background: var(--bg-sunken); border: 1px solid var(--border); color: var(--fg-muted); font-size: 11px; font-weight: 600; }
  .calbox { display: flex; flex-direction: column; align-items: flex-start; gap: var(--s3); padding: var(--s3) var(--s4); border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-elev); }
  .calbox p { margin: 0; color: var(--fg-muted); }
  .calbox .row { display: flex; gap: var(--s2); flex-wrap: wrap; }
  .off { margin-top: var(--s4); }
  .ask { margin: 0; color: var(--fg-muted); }
  .mh { padding: 4px 8px 6px; font-weight: 600; border-bottom: 1px solid var(--border); margin-bottom: 3px; }
  .weekbar { display: flex; align-items: center; gap: var(--s2); padding: var(--s2) var(--s6); flex: none; }
  .range { margin-left: var(--s2); font-weight: 600; }
  .flip { display: inline-flex; transform: scaleX(-1); }
  .cal { flex: 1; min-height: 0; display: flex; flex-direction: column; margin: 0 var(--s4) var(--s4); border: 1px solid var(--border); border-radius: var(--radius); overflow: hidden; background: var(--bg-elev); }
  .calhead { display: grid; grid-template-columns: 52px repeat(7, 1fr); border-bottom: 1px solid var(--border); flex: none; }
  .dh { padding: var(--s2); text-align: center; font-size: 12px; color: var(--fg-muted); font-weight: 600; border-left: 1px solid var(--border); }
  .dh.today { color: var(--accent); }
  .grid { flex: 1; min-height: 0; overflow-y: auto; display: grid; grid-template-columns: 52px repeat(7, 1fr); position: relative; }
  .hours { position: relative; }
  .hours span { position: absolute; right: var(--s2); transform: translateY(-50%); font-size: 12px; color: var(--fg-muted); font-variant-numeric: tabular-nums; }
  .day { position: relative; border-left: 1px solid var(--border); background-image: linear-gradient(to bottom, var(--border) 1px, transparent 1px); }
  .day.today { background-color: var(--accent-soft); }
  .nowline { position: absolute; left: 0; right: 0; height: 2px; background: var(--danger); z-index: 2; pointer-events: none; }
  .ev { position: absolute; z-index: 1; display: flex; flex-direction: column; align-items: flex-start; gap: 0; overflow: hidden; padding: 2px 6px; text-align: left; font-size: 12px; line-height: 1.3; border: 1px solid var(--accent); border-left-width: 3px; border-radius: 5px; background: var(--bg-elev); }
  .ev:hover { background: var(--bg-hover); }
  .ev.now { background: var(--accent-soft); }
  .ev.past { opacity: 0.6; }
  .ev b { font-weight: 600; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ev span { color: var(--fg-muted); }
</style>

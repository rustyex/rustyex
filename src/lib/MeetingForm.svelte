<script lang="ts">
  import { app, notify } from "./state.svelte";
  import { closeForm, mtg, saveMeeting } from "./state/meetings.svelte";
  import type { PersonView } from "./types";
  import Modal from "./Modal.svelte";
  import PersonPicker from "./PersonPicker.svelte";
  import Icon from "./Icon.svelte";
  import { t } from "./i18n.svelte";

  const editing = mtg.editing;
  const isEdit = editing !== null;
  const seriesEdit = isEdit && mtg.editScope === "series";

  const pad = (n: number) => String(n).padStart(2, "0");
  const dateOf = (d: Date) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const timeOf = (d: Date) => pad(d.getHours()) + ":" + pad(d.getMinutes());

  // Recurrence presets. "keep" leaves the rule of an existing series as it is.
  const PRESETS: Record<string, string> = {
    daily: "FREQ=DAILY;INTERVAL=1",
    weekdays: "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,TU,WE,TH,FR",
    weekly: "FREQ=WEEKLY;INTERVAL=1",
    biweekly: "FREQ=WEEKLY;INTERVAL=2",
    monthly: "FREQ=MONTHLY;INTERVAL=1",
  };
  const stripCount = (r: string) => r.replace(/;?COUNT=\d+/i, "").replace(/;?UNTIL=[^;]+/i, "");
  function presetOf(rule: string | null | undefined): { kind: string; count: number } {
    if (!rule) return { kind: "none", count: 10 };
    const count = Number(/COUNT=(\d+)/i.exec(rule)?.[1] ?? 10);
    const base = stripCount(rule);
    const hit = Object.entries(PRESETS).find(([, v]) => v === base);
    return { kind: hit ? hit[0] : "keep", count };
  }

  function initialStart(): Date {
    if (editing) return new Date(editing.start);
    const fromChat = mtg.preset?.date ? new Date(mtg.preset.date + "T" + (mtg.preset.time ?? "09:00")) : null;
    if (fromChat && !Number.isNaN(fromChat.getTime())) return fromChat;
    const d = new Date();
    d.setMinutes(Math.ceil((d.getMinutes() + 1) / 15) * 15, 0, 0);
    return d;
  }
  const s0 = initialStart();
  const initialMinutes = editing ? Math.max(5, Math.round((new Date(editing.end).getTime() - s0.getTime()) / 60_000)) : Math.round(mtg.preset?.minutes ?? 30);
  const r0 = presetOf(editing?.recurrence);

  let title = $state(editing?.title ?? mtg.preset?.title ?? "");
  let date = $state(dateOf(s0));
  let time = $state(timeOf(s0));
  let minutes = $state(initialMinutes);
  let agenda = $state(editing?.agenda ?? "");
  let roomId = $state(editing?.roomId ?? mtg.preset?.roomId ?? "");
  let recurrence = $state(r0.kind);
  let count = $state(r0.count);
  const preset = editing ? null : mtg.preset;
  let invitees = $state<{ email: string; name: string }[]>(preset?.invitees.map((i) => ({ ...i })) ?? []);
  let emailText = $state("");
  let busy = $state(false);

  const durations = $derived([15, 30, 45, 60, 90, 120, 180, 240].includes(minutes) ? [15, 30, 45, 60, 90, 120, 180, 240] : [...[15, 30, 45, 60, 90, 120, 180, 240], minutes].sort((a, b) => a - b));
  const label = (m: number) => (m >= 60 ? (m % 60 ? t("dialog.meeting.dur.hmin", { h: Math.floor(m / 60), m: m % 60 }) : t("dialog.meeting.dur.h", { h: Math.floor(m / 60) })) : t("dialog.meeting.dur.min", { m }));
  const spaces = $derived(app.rooms.filter((r) => !r.isDirect).sort((a, b) => a.title.localeCompare(b.title)));
  const startDate = $derived(new Date(date + "T" + time));
  const valid = $derived(title.trim().length > 0 && !Number.isNaN(startDate.getTime()) && minutes > 0);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  function addPerson(p: PersonView) {
    if (!p.email) { notify(t("dialog.noEmail", { name: p.displayName })); return; }
    addEmail(p.email, p.displayName);
  }
  function addEmail(email: string, name = "") {
    const e = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) { notify(t("dialog.meeting.notEmail", { email: email.trim() })); return; }
    if (!invitees.some((x) => x.email === e)) invitees.push({ email: e, name: name || e });
  }
  function emailKey(e: KeyboardEvent) {
    if (e.key !== "Enter" && e.key !== ",") return;
    e.preventDefault();
    if (emailText.trim()) { addEmail(emailText); emailText = ""; }
  }

  function rule(): string | null {
    if (isEdit && !seriesEdit) return null;
    if (recurrence === "none") return null;
    if (recurrence === "keep") return editing?.recurrence ?? null;
    const n = Math.min(Math.max(Math.round(count) || 1, 1), 365);
    return PRESETS[recurrence] + ";COUNT=" + n;
  }

  async function submit(e?: Event) {
    e?.preventDefault();
    if (!valid || busy) return;
    if (emailText.trim()) { addEmail(emailText); emailText = ""; }
    busy = true;
    const ok = await saveMeeting({
      title: title.trim(),
      start: startDate.toISOString(),
      end: new Date(startDate.getTime() + minutes * 60_000).toISOString(),
      timezone: zone,
      recurrence: rule(),
      agenda: agenda.trim() || null,
      roomId: roomId || null,
      invitees: invitees.map((i) => i.email),
    });
    busy = false;
    if (ok) closeForm();
  }
</script>

<Modal title={isEdit ? (seriesEdit ? t("dialog.meeting.editSeries") : t("dialog.meeting.edit")) : t("dialog.meeting.schedule")} width={500} onclose={closeForm}>
  <form id="meeting-form" onsubmit={submit}>
    <label for="mf-title">{t("dialog.meeting.title")}</label>
    <input id="mf-title" bind:value={title} placeholder={t("dialog.meeting.titlePlaceholder")} maxlength="128" autocomplete="off" data-autofocus />

    <div class="row">
      <div class="col">
        <label for="mf-date">{t("dialog.meeting.date")}</label>
        <input id="mf-date" type="date" bind:value={date} required />
      </div>
      <div class="col">
        <label for="mf-time">{t("dialog.meeting.start")}</label>
        <input id="mf-time" type="time" bind:value={time} required />
      </div>
      <div class="col">
        <label for="mf-dur">{t("dialog.meeting.duration")}</label>
        <select id="mf-dur" bind:value={minutes}>
          {#each durations as d (d)}<option value={d}>{label(d)}</option>{/each}
        </select>
      </div>
    </div>
    <p class="hint">{t("dialog.meeting.timeZone", { zone })}</p>

    {#if !isEdit || seriesEdit}
      <div class="row">
        <div class="col grow">
          <label for="mf-rec">{t("dialog.meeting.repeat")}</label>
          <select id="mf-rec" bind:value={recurrence}>
            <option value="none">{t("dialog.meeting.repeat.none")}</option>
            <option value="daily">{t("dialog.meeting.repeat.daily")}</option>
            <option value="weekdays">{t("dialog.meeting.repeat.weekdays")}</option>
            <option value="weekly">{t("dialog.meeting.repeat.weekly")}</option>
            <option value="biweekly">{t("dialog.meeting.repeat.biweekly")}</option>
            <option value="monthly">{t("dialog.meeting.repeat.monthly")}</option>
            {#if r0.kind === "keep"}<option value="keep">{t("dialog.meeting.repeat.keep")}</option>{/if}
          </select>
        </div>
        {#if recurrence !== "none" && recurrence !== "keep"}
          <div class="col">
            <label for="mf-count">{t("dialog.meeting.occurrences")}</label>
            <input id="mf-count" type="number" min="1" max="365" bind:value={count} />
          </div>
        {/if}
      </div>
    {/if}

    {#if !isEdit}
      <span class="lab">{t("dialog.meeting.invitees")}</span>
      <PersonPicker onpick={addPerson} label={t("dialog.meeting.addInvitees")} exclude={invitees.map((i) => i.email)} />
      <input bind:value={emailText} onkeydown={emailKey} placeholder={t("dialog.meeting.emailPlaceholder")} aria-label={t("dialog.meeting.inviteByEmail")} autocomplete="off" />
      {#if invitees.length > 0}
        <ul>
          {#each invitees as p (p.email)}
            <li>
              <span class="n">{p.name}</span>
              <button type="button" class="icon-btn sm" onclick={() => (invitees = invitees.filter((x) => x.email !== p.email))} aria-label={t("dialog.meeting.removeInvitee", { name: p.name })}><Icon name="close" size={12} /></button>
            </li>
          {/each}
        </ul>
      {/if}
    {:else}
      <p class="hint">{t("dialog.meeting.editHint")}</p>
    {/if}

    <label for="mf-space">{t("dialog.meeting.space")}</label>
    <select id="mf-space" bind:value={roomId}>
      <option value="">{t("dialog.meeting.noSpace")}</option>
      {#each spaces as r (r.id)}<option value={r.id}>{r.title}</option>{/each}
    </select>

    <label for="mf-agenda">{t("dialog.meeting.agenda")}</label>
    <textarea id="mf-agenda" rows="3" bind:value={agenda} maxlength="1300" placeholder={t("dialog.meeting.optional")}></textarea>
  </form>
  {#snippet footer()}
    <button class="btn" onclick={closeForm}>{t("common.cancel")}</button>
    <button class="btn primary" type="submit" form="meeting-form" disabled={!valid || busy}>{busy ? t("dialog.meeting.saving") : isEdit ? t("common.save") : t("dialog.meeting.submit")}</button>
  {/snippet}
</Modal>

<style>
  form { display: flex; flex-direction: column; gap: var(--s2); }
  label, .lab { font-weight: 600; margin-top: var(--s1); }
  .row { display: flex; gap: var(--s3); }
  .col { display: flex; flex-direction: column; gap: var(--s1); min-width: 0; }
  .col.grow { flex: 1; }
  .col :global(select), .col :global(input) { width: 100%; }
  .hint { margin: 0; color: var(--fg-muted); font-size: 12px; }
  textarea { resize: vertical; }
  ul { list-style: none; margin: var(--s1) 0 0; padding: 0; display: flex; flex-wrap: wrap; gap: var(--s2); }
  li { display: flex; align-items: center; gap: var(--s2); padding: 2px 2px 2px var(--s3); border: 1px solid var(--border-strong); border-radius: 999px; background: var(--bg-sunken); }
</style>

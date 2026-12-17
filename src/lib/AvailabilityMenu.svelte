<script lang="ts">
  import { hour12 } from "./timefmt.svelte";
  // The avatar menu with the availability of the user (S21). The nav rail puts it in place of its account Dropdown.
  import { app } from "./state/core.svelte";
  import { mine, setAvailability, type Duration } from "./state/presence.svelte";
  import { clock, oooActive, ownStatus } from "./state/ownStatus.svelte";
  import { setView } from "./state/views.svelte";
  import { quietActive, quietUntil, quietEnabled, toggleQuietHours } from "./state/quiet.svelte";
  import type { Availability } from "./bridge/presence";
  import Avatar from "./Avatar.svelte";
  import Dropdown, { type MenuItem } from "./Dropdown.svelte";
  import Modal from "./Modal.svelte";

  /** Items after the availability items, for example Settings and Log out. */
  let { extra = [], size = 36 }: { extra?: MenuItem[]; size?: number } = $props();

  let customFor = $state<Availability | null>(null);
  let minutes = $state(45);

  const names: Record<Availability, string> = { active: "Available", away: "Away", dnd: "Do not disturb" };
  const durations: { label: string; value: Duration }[] = [
    { label: "for 30 minutes", value: { minutes: 30 } },
    { label: "for 1 hour", value: { minutes: 60 } },
    { label: "for 2 hours", value: { minutes: 120 } },
    { label: "until the end of today", value: "today" },
  ];

  const until = $derived(mine.until ? new Date(mine.until).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: hour12() }) : null);
  const current = $derived(names[mine.mode] + (until ? " until " + until : ""));
  // Quiet hours show the moon of Do not disturb on the avatar while the status is Available.
  const quiet = $derived(quietActive());
  // An out of office run shows the plane while the status is Available. This stays in rustyex.
  const ooo = $derived((void clock.now, oooActive()));
  const shownStatus = $derived(ooo && mine.mode === "active" ? "OutOfOffice" : quiet && mine.mode === "active" ? "DoNotDisturb" : app.me ? app.presence[app.me.id] : null);

  const items = $derived.by<MenuItem[]>(() => {
    const out: MenuItem[] = [
      { label: app.me?.displayName ?? "Account", icon: "users", run: () => {}, disabled: true },
      { label: "Status is " + current, run: () => {}, disabled: true },
      ...(ownStatus.text ? [{ label: ownStatus.text, icon: "chat" as const, run: () => {}, disabled: true }] : []),
      ...(ooo ? [{ label: "Out of office", icon: "calendar" as const, run: () => {}, disabled: true }] : []),
      ...(quiet ? [{ label: "Quiet hours " + (quietUntil() ?? "are on"), icon: "moon" as const, run: () => {}, disabled: true }] : []),
      { label: "Available", icon: "check", run: () => void setAvailability("active"), separatorBefore: true },
    ];
    for (const mode of ["dnd", "away"] as const) {
      durations.forEach((d, i) => out.push({ label: names[mode] + " " + d.label, run: () => void setAvailability(mode, d.value), separatorBefore: i === 0 }));
      out.push({ label: names[mode] + " for a custom time", run: () => { customFor = mode; } });
      out.push({ label: names[mode] + " until I turn it off", run: () => void setAvailability(mode, "forever") });
    }
    out.push({ label: "Status text and out of office", icon: "calendar", run: () => setView("people"), separatorBefore: true });
    out.push({ label: quietEnabled() ? "Turn quiet hours off" : "Turn quiet hours on", icon: "moon", run: toggleQuietHours, separatorBefore: true });
    if (extra.length) out.push({ ...extra[0], separatorBefore: true }, ...extra.slice(1));
    return out;
  });

  function submit(e: Event) {
    e.preventDefault();
    const m = Math.round(minutes);
    if (!customFor || !(m >= 1 && m <= 10080)) return;
    void setAvailability(customFor, { minutes: m });
    customFor = null;
  }
</script>

<Dropdown label="Account menu and status" placement="right" triggerClass="me-btn" {items}>
  <Avatar name={app.me?.displayName ?? "?"} id={app.me?.id} src={app.me?.avatar} {size} status={shownStatus} />
</Dropdown>

{#if customFor}
  <Modal title="{names[customFor]} for a custom time" width={360} onclose={() => (customFor = null)}>
    <form id="avail-form" onsubmit={submit}>
      <label for="avail-min">Minutes</label>
      <input id="avail-min" type="number" min="1" max="10080" step="1" bind:value={minutes} />
    </form>
    {#snippet footer()}
      <button class="btn" onclick={() => (customFor = null)}>Cancel</button>
      <button class="btn primary" type="submit" form="avail-form">Set status</button>
    {/snippet}
  </Modal>
{/if}

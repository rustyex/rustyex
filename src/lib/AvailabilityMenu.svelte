<script lang="ts">
  import { hour12 } from "./timefmt.svelte";
  // The avatar menu with the availability of the user (S21). The nav rail puts it in place of its account Dropdown.
  import { app } from "./state/core.svelte";
  import { mine, setAvailability } from "./state/presence.svelte";
  import { clock, oooActive, ownStatus } from "./state/ownStatus.svelte";
  import { setView } from "./state/views.svelte";
  import { quietActive, quietUntil, quietEnabled, toggleQuietHours } from "./state/quiet.svelte";
  import type { Availability } from "./bridge/presence";
  import Avatar from "./Avatar.svelte";
  import Dropdown, { type MenuItem } from "./Dropdown.svelte";
  import Modal from "./Modal.svelte";
  import { availabilityItems, MODE_NAMES } from "./availabilityItems";

  /** Items after the availability items, for example Settings and Log out. */
  let { extra = [], size = 36 }: { extra?: MenuItem[]; size?: number } = $props();

  let customFor = $state<Availability | null>(null);
  let minutes = $state(45);

  const until = $derived(mine.until ? new Date(mine.until).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: hour12() }) : null);
  const current = $derived(MODE_NAMES[mine.mode] + (until ? " until " + until : ""));
  // Quiet hours show the moon of Do not disturb on the avatar while the status is Available.
  const quiet = $derived(quietActive());
  // An out of office run shows the plane while the status is Available. This stays in rustyex.
  const ooo = $derived((void clock.now, oooActive()));
  const shownStatus = $derived(ooo && mine.mode === "active" ? "OutOfOffice" : quiet && mine.mode === "active" ? "DoNotDisturb" : app.me ? app.presence[app.me.id] : null);

  // Do not disturb and Away open a submenu with the durations.
  const items = $derived<MenuItem[]>(availabilityItems(
    {
      name: app.me?.displayName ?? "Account",
      current,
      statusText: ownStatus.text || undefined,
      ooo,
      quietLine: quiet ? "Quiet hours " + (quietUntil() ?? "are on") : null,
      quietEnabled: quietEnabled(),
    },
    {
      set: (mode, d) => void setAvailability(mode, d),
      custom: (mode) => { customFor = mode; },
      openStatus: () => setView("people"),
      toggleQuiet: toggleQuietHours,
    },
    extra,
  ));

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
  <Modal title="{MODE_NAMES[customFor]} for a custom time" width={360} onclose={() => (customFor = null)}>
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

<script lang="ts">
  import { onMount } from "svelte";
  import { app, openDialog, openPalette } from "./state.svelte";
  import { DEFAULT_HOTKEY, hotkeySymbols } from "./hotkey";
  import { joinMeetingLink } from "./calls/entry";
  import { loadMeetings } from "./state/views.svelte";
  import { canBack, canForward } from "./navHistory";
  import { nav, goBack, goForward } from "./state/navigation.svelte";
  import Icon from "./Icon.svelte";

  const hotkeyKeys = $derived(hotkeySymbols(app.settings.globalHotkey ?? DEFAULT_HOTKEY));

  // The clock moves the Join chip in and out of view.
  let now = $state(Date.now());
  onMount(() => {
    void loadMeetings();
    const t = setInterval(() => (now = Date.now()), 30_000);
    return () => clearInterval(t);
  });

  const SOON_MS = 10 * 60_000;
  /** The running meeting, or the next one that starts within 10 minutes. */
  const joinable = $derived(
    app.meetings
      .map((m) => ({ m, start: Date.parse(m.start), end: Date.parse(m.end) }))
      .filter((x) => Number.isFinite(x.start) && x.end > now && x.start - now <= SOON_MS)
      .sort((a, b) => a.start - b.start)[0]?.m,
  );
  const running = $derived(!!joinable && Date.parse(joinable.start) <= now);

  /** A printable key on the field starts the palette with that key typed. */
  function onkeydown(e: KeyboardEvent) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.key.length !== 1) return;
    app.paletteSeed = e.key;
    openPalette();
    e.preventDefault();
  }
</script>

<header class="bar" data-tauri-drag-region>
  <div class="left" data-tauri-drag-region>
    <button class="icon" onclick={goBack} disabled={!canBack(nav)} title="Back (Cmd+[)" aria-label="Back">
      <span class="flip"><Icon name="chevron" size={16} /></span>
    </button>
    <button class="icon" onclick={goForward} disabled={!canForward(nav)} title="Forward (Cmd+])" aria-label="Forward">
      <Icon name="chevron" size={16} />
    </button>
  </div>

  <div class="center" data-tauri-drag-region>
    <button class="field" onclick={openPalette} {onkeydown} aria-label="Search or type a command{hotkeyKeys ? ', shortcut ' + hotkeyKeys : ''}">
      <Icon name="search" size={14} />
      <span class="ph">Search or type a command</span>
      {#if hotkeyKeys}<kbd title="Works from anywhere">{hotkeyKeys}</kbd>{/if}
    </button>
  </div>

  <div class="right" data-tauri-drag-region>
    {#if joinable}
      <button class="join" class:running onclick={() => void joinMeetingLink(joinable.webLink, joinable.title, joinable.roomId)} title={joinable.title}>
        <Icon name="video" size={14} />
        <span>{running ? "Join now" : "Join"}</span>
      </button>
    {/if}
    <button class="new" onclick={() => openDialog("direct")} title="New message" aria-label="New message">
      <Icon name="edit" size={14} />
      <span>New message</span>
    </button>
  </div>
</header>

<style>
  .bar { flex: none; height: var(--titlebar-h); display: grid; grid-template-columns: minmax(0, 1fr) minmax(160px, 400px) auto; align-items: center; gap: var(--s3); padding: 0 var(--s3) 0 var(--s4); background: var(--bg); user-select: none; -webkit-user-select: none; }
  .left, .right { display: flex; align-items: center; gap: var(--s1); min-width: 0; }
  .right { justify-content: flex-end; gap: var(--s2); flex: none; }
  .center { display: flex; justify-content: center; min-width: 0; }
  .icon { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; color: var(--fg-muted); transition: background 0.15s, color 0.15s; }
  .icon:hover:not(:disabled) { background: var(--bg-hover); color: var(--fg); }
  .icon:disabled { opacity: 0.35; cursor: default; }
  .flip { display: grid; transform: scaleX(-1); }
  .field { box-sizing: border-box; overflow: hidden; display: flex; align-items: center; gap: var(--s2); width: 100%; height: 28px; padding: 0 var(--s3); border: 1px solid var(--glass-border); border-radius: 999px; background: color-mix(in srgb, var(--bg-sunken) 62%, transparent); box-shadow: inset 0 1px 2px light-dark(rgba(60, 32, 12, 0.08), rgba(0, 0, 0, 0.35)), 0 1px 0 var(--glass-rim-hi); color: var(--fg-muted); font-size: 12.5px; text-align: left; transition: border-color 0.15s, background 0.15s; }
  .field:hover { border-color: var(--accent); }
  .ph { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  kbd { flex: none; font-size: 11px; color: var(--fg-muted); }
  .join, .new { display: inline-flex; align-items: center; gap: var(--s1); height: 28px; padding: 0 var(--s3); border-radius: 999px; font-size: 12.5px; white-space: nowrap; transition: background 0.15s, filter 0.15s; }
  .join { background: var(--accent-soft); color: var(--accent); border: 1px solid var(--accent); }
  .join.running { background: var(--accent); color: var(--accent-fg); }
  .join:hover { filter: brightness(1.05); }
  .new { border: 1px solid var(--glass-border); background: color-mix(in srgb, var(--bg-elev) 70%, transparent); box-shadow: inset 0 1px 0 var(--glass-rim-hi), 0 1px 2px light-dark(rgba(60, 32, 12, 0.1), rgba(0, 0, 0, 0.35)); color: var(--fg); }
  .new:hover { background: var(--bg-hover); }
  @media (max-width: 900px) { .new span { display: none; } .new { padding: 0 var(--s2); } }
</style>

<script lang="ts">
  import { device, t, tOr } from "./i18n.svelte";
  import { app, folderNames, loadDetails, setPrefs } from "./state.svelte";
  import { spaceMenuItems } from "./menus/space";
  import "./menus/favorites";
  import Icon from "./Icon.svelte";
  import { displayTitle } from "./state/spaceTitle";
  import Menu from "./Menu.svelte";
  import { notifyLevelOf, setNotifyLevel } from "./state/prefs.svelte";
  import type { NotifyLevel } from "./types";
  import { SUMMARY_RANGES } from "./llm/assistLogic";
  import { summarizeRangeOfRoom, summarizeUnreadOfRoom } from "./state/llm.svelte";
  import { api } from "./api";
  import type { SoundOptions } from "./api/sound";
  import { BUILTIN_SOUNDS, DEFAULT_SOUND, NO_SOUND, systemSoundId, type SoundOption } from "./attention";
  import { previewSound, setSpaceSound, soundOf } from "./state/attention.svelte";

  const menu = $derived(app.menu);
  const room = $derived(app.rooms.find((r) => r.id === menu?.roomId));
  let view = $state<"main" | "folder" | "notify" | "summary" | "sound">("main");
  // The sounds load the first time that the sound panel opens.
  let soundOptions = $state<SoundOptions | null>(null);
  const soundList = $derived<SoundOption[]>([
    { id: DEFAULT_SOUND, label: t("sound.default") },
    { id: NO_SOUND, label: t("sound.none") },
    ...(soundOptions?.builtin.map((b) => ({ id: "builtin:" + b.id, label: b.label })) ?? BUILTIN_SOUNDS),
    ...(soundOptions?.system.map((n) => ({ id: systemSoundId(n), label: n })) ?? []),
  ]);
  function showSounds() {
    view = "sound";
    if (!soundOptions) void api.soundOptions().then((o) => (soundOptions = o)).catch(() => {});
  }
  const LEVELS = $derived<{ level: NotifyLevel; label: string }[]>([
    { level: "all", label: t("notify.all") },
    { level: "mentions", label: t("notify.mentions") },
    { level: "off", label: t("notify.off") },
  ]);
  let newFolder = $state("");

  const items = $derived(room ? spaceMenuItems(room, { close, act, showFolders: () => (view = "folder"), showNotifications: () => (view = "notify"), showSounds, showSummary: () => (view = "summary") }) : []);

  $effect(() => {
    if (menu) {
      view = "main";
      newFolder = "";
      // Moderator and creator rights decide if Delete shows.
      void loadDetails(menu.roomId, true);
    }
  });

  function close() { app.menu = null; }
  function act(fn: () => void) { fn(); close(); }
</script>

{#if menu && room}
  <Menu {items} x={menu.x} y={menu.y} label={t("side.actionsFor", { title: displayTitle(room) })} onclose={close} focusKey={view} rows={view === "main" ? items.length : view === "notify" ? 5 : view === "summary" ? 5 : view === "sound" ? Math.min(soundList.length, 12) + 3 : folderNames().length + 4} panel={view === "folder" ? folderPanel : view === "notify" ? notifyPanel : view === "summary" ? summaryPanel : view === "sound" ? soundPanel : undefined} />
{/if}

{#snippet summaryPanel()}
  {#if room}
    <div class="title">{t("menu.summarizeTitle", { device: device() })}</div>
    <button role="menuitem" disabled={room.unreadCount === 0} onclick={() => act(() => void summarizeUnreadOfRoom(room))}><Icon name="mark-unread" size={14} /> {t("summary.unread")}</button>
    {#each SUMMARY_RANGES as r (r.id)}
      <button role="menuitem" onclick={() => act(() => void summarizeRangeOfRoom(room, r))}><Icon name="clock" size={14} /> {tOr("summary." + r.id, r.label)}</button>
    {/each}
    <button role="menuitem" onclick={() => (view = "main")}>{t("top.back")}</button>
  {/if}
{/snippet}

{#snippet notifyPanel()}
  {#if room}
    <div class="title">{t("menu.notifications")}</div>
    {#each LEVELS as l (l.level)}
      <button role="menuitem" class:current={notifyLevelOf(room.id) === l.level} onclick={() => act(() => void setNotifyLevel(room.id, l.level))}>
        <Icon name={notifyLevelOf(room.id) === l.level ? "check" : "bell"} size={14} /> {l.label}
      </button>
    {/each}
    <button role="menuitem" onclick={() => (view = "main")}>{t("top.back")}</button>
  {/if}
{/snippet}

{#snippet soundPanel()}
  {#if room}
    <div class="title">{t("menu.sound")}</div>
    <div class="sound-list">
      {#each soundList as s (s.id)}
        <button role="menuitem" class:current={soundOf(room.id) === s.id} onclick={() => { setSpaceSound(room.id, s.id); void previewSound(s.id); }}>
          <Icon name={soundOf(room.id) === s.id ? "check" : "volume"} size={14} /> {s.label}
        </button>
      {/each}
    </div>
    {#if soundOptions && !soundOptions.canPlay}<div class="title">{t("sound.noCustom")}</div>{/if}
    <button role="menuitem" onclick={() => (view = "main")}>{t("top.back")}</button>
  {/if}
{/snippet}

{#snippet folderPanel()}
  {#if room}
    <div class="title">{t("menu.moveFolder")}</div>
    {#each folderNames() as f (f)}
      <button role="menuitem" class:current={room.folder === f} onclick={() => act(() => void setPrefs(room.id, { folder: f }))}>
        <Icon name="folder" size={14} /> {f}
      </button>
    {/each}
    {#if room.folder}
      <button role="menuitem" onclick={() => act(() => void setPrefs(room.id, { folder: null }))}>{t("menu.removeFromFolder")}</button>
    {/if}
    <form onsubmit={(e) => { e.preventDefault(); const n = newFolder.trim(); if (n) act(() => void setPrefs(room.id, { folder: n })); }}>
      <input placeholder={t("side.newFolderName")} aria-label={t("side.newFolderName")} bind:value={newFolder} />
    </form>
    <button role="menuitem" onclick={() => (view = "main")}>{t("top.back")}</button>
  {/if}
{/snippet}

<style>
  :global(.menu .current) { color: var(--accent); }
  .sound-list { max-height: min(50vh, 320px); overflow-y: auto; }
  :global(.menu .title) { padding: 4px 8px; font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--fg-muted); }
  :global(.menu form) { padding: 2px 4px; }
  :global(.menu input) { width: 100%; padding: 4px 6px; }
</style>

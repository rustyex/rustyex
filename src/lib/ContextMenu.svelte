<script lang="ts">
  import { DEVICE } from "./platform";
  import { app, folderNames, loadDetails, setPrefs } from "./state.svelte";
  import { spaceMenuItems } from "./menus/space";
  import Icon from "./Icon.svelte";
  import { displayTitle } from "./state/spaceTitle";
  import Menu from "./Menu.svelte";
  import { notifyLevelOf, setNotifyLevel } from "./state/prefs.svelte";
  import type { NotifyLevel } from "./types";
  import { SUMMARY_RANGES } from "./llm/assistLogic";
  import { summarizeRangeOfRoom, summarizeUnreadOfRoom } from "./state/llm.svelte";

  const menu = $derived(app.menu);
  const room = $derived(app.rooms.find((r) => r.id === menu?.roomId));
  let view = $state<"main" | "folder" | "notify" | "summary">("main");
  const LEVELS: { level: NotifyLevel; label: string }[] = [
    { level: "all", label: "All messages" },
    { level: "mentions", label: "Mentions only" },
    { level: "off", label: "Nothing" },
  ];
  let newFolder = $state("");

  const items = $derived(room ? spaceMenuItems(room, { close, act, showFolders: () => (view = "folder"), showNotifications: () => (view = "notify"), showSummary: () => (view = "summary") }) : []);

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
  <Menu {items} x={menu.x} y={menu.y} label="Actions for {displayTitle(room)}" onclose={close} focusKey={view} rows={view === "main" ? items.length : view === "notify" ? 5 : view === "summary" ? 5 : folderNames().length + 4} panel={view === "folder" ? folderPanel : view === "notify" ? notifyPanel : view === "summary" ? summaryPanel : undefined} />
{/if}

{#snippet summaryPanel()}
  {#if room}
    <div class="title">Summarize on this {DEVICE}</div>
    <button role="menuitem" disabled={room.unreadCount === 0} onclick={() => act(() => void summarizeUnreadOfRoom(room))}><Icon name="mark-unread" size={14} /> Unread messages</button>
    {#each SUMMARY_RANGES as r (r.id)}
      <button role="menuitem" onclick={() => act(() => void summarizeRangeOfRoom(room, r))}><Icon name="clock" size={14} /> {r.label}</button>
    {/each}
    <button role="menuitem" onclick={() => (view = "main")}>Back</button>
  {/if}
{/snippet}

{#snippet notifyPanel()}
  {#if room}
    <div class="title">Notifications</div>
    {#each LEVELS as l (l.level)}
      <button role="menuitem" class:current={notifyLevelOf(room.id) === l.level} onclick={() => act(() => void setNotifyLevel(room.id, l.level))}>
        <Icon name={notifyLevelOf(room.id) === l.level ? "check" : "bell"} size={14} /> {l.label}
      </button>
    {/each}
    <button role="menuitem" onclick={() => (view = "main")}>Back</button>
  {/if}
{/snippet}

{#snippet folderPanel()}
  {#if room}
    <div class="title">Move to folder</div>
    {#each folderNames() as f (f)}
      <button role="menuitem" class:current={room.folder === f} onclick={() => act(() => void setPrefs(room.id, { folder: f }))}>
        <Icon name="folder" size={14} /> {f}
      </button>
    {/each}
    {#if room.folder}
      <button role="menuitem" onclick={() => act(() => void setPrefs(room.id, { folder: null }))}>Remove from folder</button>
    {/if}
    <form onsubmit={(e) => { e.preventDefault(); const n = newFolder.trim(); if (n) act(() => void setPrefs(room.id, { folder: n })); }}>
      <input placeholder="New folder name" aria-label="New folder name" bind:value={newFolder} />
    </form>
    <button role="menuitem" onclick={() => (view = "main")}>Back</button>
  {/if}
{/snippet}

<style>
  :global(.menu .current) { color: var(--accent); }
  :global(.menu .title) { padding: 4px 8px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--fg-muted); }
  :global(.menu form) { padding: 2px 4px; }
  :global(.menu input) { width: 100%; padding: 4px 6px; }
</style>

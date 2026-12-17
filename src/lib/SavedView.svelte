<script lang="ts">
  import { slidePill } from "./pill";
  // The Saved view (S10). Three tabs: flags, reminders and read later.
  import { onMount } from "svelte";
  import Icon from "./Icon.svelte";
  import { roomLabel } from "./state/roomLabel.svelte";
  import type { SavedItem, SavedKind } from "./types";
  import { formatWhen } from "./util";
  import { loadSaved, openSaved, remindAt, remindPresets, saved, savedOf, unsave } from "./state/saved.svelte";

  const TABS: { kind: SavedKind; label: string; empty: string }[] = [
    { kind: "flag", label: "Flagged", empty: "No flagged messages. Flag a message to find it here." },
    { kind: "reminder", label: "Reminders", empty: "No reminders. Use Remind me on a message." },
    { kind: "later", label: "Read later", empty: "Nothing saved for later." },
  ];

  onMount(() => void loadSaved());

  const list = $derived(savedOf(saved.tab));
  const dueCount = $derived(savedOf("reminder").filter((i) => i.due).length);
  const empty = $derived(TABS.find((t) => t.kind === saved.tab)?.empty ?? "");

  function when(i: SavedItem): string {
    if (i.kind === "reminder" && i.dueAt) return (i.missed ? "Missed reminder. Was due " : i.due ? "Due " : "Reminds ") + formatWhen(i.dueAt);
    return "Saved " + formatWhen(i.created);
  }

  function snooze(i: SavedItem, id: string) {
    const preset = remindPresets().find((p) => p.id === id);
    if (preset) void remindAt({ id: i.messageId, roomId: i.roomId }, preset.at);
  }

</script>

<section class="view" aria-label="Saved">
  <header>
    <h1>Saved</h1>
    <div class="tabs" role="tablist" aria-label="Saved messages" use:slidePill>
      {#each TABS as t (t.kind)}
        {@const n = savedOf(t.kind).length}
        <button role="tab" aria-selected={saved.tab === t.kind} class:on={saved.tab === t.kind} onclick={() => (saved.tab = t.kind)}>
          {t.label}{#if n > 0}<span class="count" class:due={t.kind === "reminder" && dueCount > 0}>{n}</span>{/if}
        </button>
      {/each}
    </div>
  </header>
  <div class="scroll">
    {#if !saved.loaded}
      <p class="muted center">Loading...</p>
    {:else if list.length === 0}
      <p class="muted center">{empty}</p>
    {/if}
    <ul>
      {#each list as i (i.messageId + i.kind)}
        <li class="item" class:due={i.due} class:gone={i.deleted}>
          <button class="open" onclick={() => openSaved(i)} aria-label="Open message from {i.authorName ?? 'unknown'}">
            <span class="top">
              <span class="who">{i.authorName ?? "Unknown"}</span>
              {#if i.roomTitle}<span class="muted">in {roomLabel(i.roomId, i.roomTitle)}</span>{/if}
              <span class="when muted">{when(i)}</span>
            </span>
            <span class="snip">{i.deleted ? "Message deleted" : i.text || "Attachment"}</span>
            {#if i.kind === "flag"}
              <span class="meta muted">{i.remoteId ? "Synced with Webex" : "Only on this computer"}</span>
            {/if}
          </button>
          <span class="acts">
            {#if i.kind === "reminder"}
              <button class="btn sm" onclick={() => snooze(i, "1h")} title="Remind again in 1 hour">Snooze 1 h</button>
              <button class="btn sm" onclick={() => snooze(i, "tomorrow")} title="Remind again tomorrow at 9:00">Tomorrow</button>
            {/if}
            <button class="icon-btn sm" onclick={() => unsave(i.messageId, i.kind)} aria-label={i.kind === "reminder" ? "Dismiss" : "Remove"} title={i.kind === "reminder" ? "Dismiss" : "Remove"}><Icon name="close" size={15} /></button>
          </span>
        </li>
      {/each}
    </ul>
  </div>
</section>

<style>
  .view { display: flex; flex-direction: column; min-width: 0; height: 100%; }
  header { display: flex; align-items: center; gap: var(--s6); height: var(--header-h); padding: 0 var(--s4) 0 var(--s6); border-bottom: 1px solid var(--border); flex: none; }
  h1 { margin: 0; font-size: 18px; font-weight: 650; letter-spacing: -0.02em; }
  .tabs { display: flex; gap: var(--s1); }
  .tabs button { display: inline-flex; align-items: center; gap: 6px; padding: 5px var(--s3); border-radius: 14px; color: var(--fg-muted); font-weight: 550; }
  .tabs button:hover { background: var(--bg-hover); }
  .tabs button.on { color: var(--fg); }
  .tabs button.on:hover { background: transparent; }
  .tabs :global(.pill-ind) { border-radius: 14px; background: var(--bg-active, var(--bg-hover)); }
  .count { display: inline-grid; place-items: center; line-height: 1; text-box: trim-both cap alphabetic; font-variant-numeric: tabular-nums; box-sizing: border-box; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: var(--bg-hover); font-size: 11px; color: var(--fg-muted); }
  .count.due { background: var(--danger); color: var(--danger-fg); }
  .scroll { flex: 1; overflow-y: auto; padding: var(--s4) var(--s6) var(--s8); width: 100%; max-width: 860px; margin: 0 auto; }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--s2); }
  .item { display: flex; align-items: stretch; gap: var(--s2); border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-elev); transition: border-color 0.12s, background 0.12s; }
  .item:hover, .item:focus-within { border-color: var(--border-strong); background: var(--bg-side); }
  .item.due { border-left: 3px solid var(--warn); }
  .item.gone .snip { font-style: italic; color: var(--fg-muted); }
  .open { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; padding: var(--s3) var(--s4); text-align: left; }
  .top { display: flex; align-items: baseline; gap: var(--s1); }
  .who { font-weight: 650; }
  .when { margin-left: auto; font-size: 12px; flex: none; }
  .snip { overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
  .meta { font-size: 11.5px; }
  .acts { flex: none; display: flex; align-items: center; gap: var(--s1); padding-right: var(--s2); }
  .center { text-align: center; margin-top: var(--s8); }
</style>

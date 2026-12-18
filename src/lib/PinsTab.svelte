<script lang="ts">
  import { DEVICE } from "./platform";
  import type { RoomView } from "./types";
  import { pinsOf, unpinMessage } from "./state/pins.svelte";
  import { jumpToMessage } from "./state/rooms.svelte";
  import { app } from "./state/core.svelte";
  import { formatWhen } from "./util";
  import Icon from "./Icon.svelte";

  let { room, onshow }: { room: RoomView; onshow: () => void } = $props();
  const list = $derived(pinsOf(room.id));

  async function show(id: string, parentId: string | null) {
    onshow();
    // The jump selects the space, so the split view pane keeps its own space.
    if (app.selectedId === room.id) await jumpToMessage(room.id, id, parentId);
  }
</script>

<div class="wrap">
  <p class="note muted"><Icon name="pin" size={13} /> Pins stay on this {DEVICE}. Other people in the space do not see them.</p>
  {#if list.length === 0}
    <p class="empty muted">No pinned messages. Open the menu of a message and choose Pin.</p>
  {:else}
    <ul>
      {#each list as p (p.id)}
        <li>
          <button class="row" onclick={() => void show(p.id, p.parentId)} title="Show in the space">
            <span class="meta"><b>{p.authorName}</b> <span class="muted">{formatWhen(p.created)}</span></span>
            <span class="text">{p.text || "No text"}</span>
          </button>
          <button class="icon-btn" onclick={() => unpinMessage(room.id, p.id)} aria-label="Unpin" title="Unpin"><Icon name="close" size={14} /></button>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .wrap { flex: 1; min-height: 0; overflow-y: auto; padding: var(--s4) var(--pad) var(--s6); display: flex; flex-direction: column; gap: var(--s3); }
  .note { display: flex; align-items: center; gap: var(--s2); margin: 0; font-size: 12px; }
  .empty { margin: var(--s4) 0; }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--s2); }
  li { display: flex; align-items: flex-start; gap: var(--s2); border: 1px solid var(--border); border-radius: var(--radius); padding: var(--s2) var(--s3); background: color-mix(in srgb, var(--bg-sunken) 60%, transparent); }
  .row { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; text-align: left; color: var(--fg); }
  .meta { font-size: 12px; }
  .text { white-space: pre-wrap; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 4; line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }
</style>

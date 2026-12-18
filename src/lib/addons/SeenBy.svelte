<script lang="ts">
  import type { AddonProps } from "./index";
  import { t as tr } from "../i18n.svelte";
  import { app } from "../state/core.svelte";
  import { reactionsAvailable, rx } from "../state/reactions.svelte";
  import { readersIndex } from "../state/seenIndex";
  import Avatar from "../Avatar.svelte";
  import PersonLink from "../PersonLink.svelte";

  let { message }: AddonProps = $props();
  let open = $state(false);

  const room = $derived(app.rooms.find((r) => r.id === message.roomId));
  /** Who has this message as the newest one that they read, as in Webex. */
  const readers = $derived.by(() => {
    if (!reactionsAvailable() || message.parentId) return [];
    const seen = rx.seen[message.roomId];
    const msgs = app.messages[message.roomId];
    if (!seen?.length || !msgs) return [];
    return readersIndex(msgs, seen).get(message.id) ?? [];
  });
  function person(id: string) {
    const m = (app.members[message.roomId] ?? []).find((x) => x.personId === id);
    if (m) return { name: m.displayName, avatar: m.avatar };
    if (room?.isDirect && room.personId === id) return { name: room.title, avatar: room.avatar };
    return { name: tr("media.seen.someone"), avatar: null };
  }
  const refOf = (id: string, p: { name: string; avatar: string | null }) => ({ id, name: p.name, email: null, avatar: p.avatar });
  const direct = $derived(!!room?.isDirect);
</script>

{#if readers.length > 0}
  <div class="seen" class:direct>
    {#if direct}
      {@const p = person(readers[0].personId)}
      <span class="who" title={tr("media.seen.by", { name: p.name })}><PersonLink person={refOf(readers[0].personId, p)} kind="avatar"><Avatar name={p.name} id={readers[0].personId} src={p.avatar} size={14} /></PersonLink><span class="sr">{tr("media.seen.by", { name: p.name })}</span></span>
    {:else}
      <button type="button" class="group" aria-expanded={open} onclick={() => (open = !open)} title={tr("media.seen.who")}>
        <span class="stack">
          {#each readers.slice(0, 3) as r (r.personId)}
            {@const p = person(r.personId)}
            <Avatar name={p.name} id={r.personId} src={p.avatar} size={14} />
          {/each}
        </span>
        <span class="label">{tr("media.seen.count", { n: readers.length })}</span>
      </button>
      {#if open}
        <button type="button" class="scrim" aria-label={tr("common.close")} tabindex="-1" onpointerdown={() => (open = false)}></button>
        <ul class="glass pop" aria-label={tr("media.seen.list")}>
          {#each readers as r (r.personId)}
            {@const p = person(r.personId)}
            <li><PersonLink person={refOf(r.personId, p)} kind="avatar"><Avatar name={p.name} id={r.personId} src={p.avatar} size={20} /></PersonLink><span><PersonLink person={refOf(r.personId, p)}>{p.name}</PersonLink></span></li>
          {/each}
        </ul>
      {/if}
    {/if}
  </div>
{/if}

<style>
  .seen { position: relative; display: flex; justify-content: flex-end; margin-top: 2px; font-size: 12px; color: var(--text-muted); }
  .group { display: inline-flex; align-items: center; gap: var(--s1); min-height: 24px; padding: 1px 4px; border-radius: var(--radius-sm); color: inherit; }
  .group:hover { background: var(--bg-hover); }
  .stack { display: inline-flex; }
  .stack :global(.wrap + .wrap) { margin-left: -4px; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .scrim { position: fixed; inset: 0; z-index: 50; background: none; border: 0; cursor: default; }
  .pop { position: absolute; z-index: 51; right: 0; bottom: calc(100% + var(--s1)); min-width: 160px; margin: 0; padding: var(--s1); list-style: none; border: 1px solid var(--border-strong); border-radius: var(--radius-glass); animation: pop 0.1s ease-out; }
  .pop li { display: flex; align-items: center; gap: var(--s2); padding: 3px var(--s2); font-size: 12px; color: var(--text); }
</style>

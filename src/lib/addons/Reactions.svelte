<script lang="ts">
  import type { AddonProps } from "./index";
  import { app } from "../state/core.svelte";
  import { ensureRoom, reactionsAvailable, reactionsOf, toggleReaction } from "../state/reactions.svelte";
  import QuickReactions from "./QuickReactions.svelte";
  import { loadMembers } from "../state/spaces.svelte";
  import Icon from "../Icon.svelte";

  let { message }: AddonProps = $props();
  let picking = $state(false);

  const on = $derived(reactionsAvailable());
  $effect(() => { if (on) ensureRoom(message.roomId); });
  const pills = $derived(on ? reactionsOf(message) : []);
  // A name comes from the member list of the space, or else from a message that the person wrote in the space.
  const nameOf = (id: string): string =>
    id === app.me?.id ? "You"
      : (app.members[message.roomId] ?? []).find((m) => m.personId === id)?.displayName
        ?? (app.messages[message.roomId] ?? []).find((m) => m.authorId === id)?.authorName
        ?? "";
  const names = $derived((ids: string[]) => ids.map(nameOf).filter(Boolean));
  /** Loads the member list once when a pill names a person that no message names. */
  function want(ids: string[]) {
    if (!app.members[message.roomId] && ids.some((id) => !nameOf(id))) void loadMembers(message.roomId);
  }

  function tip(emoji: string, count: number, ids: string[]): string {
    const n = names(ids);
    const rest = count - n.length;
    const list = [...n, ...(rest > 0 ? [rest + (n.length > 0 ? " more" : rest === 1 ? " person" : " people")] : [])].join(", ");
    return list + " reacted with " + emoji;
  }
  function pick(emoji: string) {
    picking = false;
    void toggleReaction(message, emoji);
  }
</script>

{#if on && pills.length > 0}
  <div class="reactions" role="group" aria-label="Reactions">
    {#each pills as p (p.emoji)}
      <button type="button" class="pill" class:mine={p.mine} aria-pressed={p.mine} title={tip(p.emoji, p.count, p.personIds)} onpointerenter={() => want(p.personIds)} onfocus={() => want(p.personIds)} onclick={() => toggleReaction(message, p.emoji)}>
        <span class="e">{p.emoji}</span><span class="n">{p.count}</span>
      </button>
    {/each}
    <span class="add-wrap">
      <button type="button" class="pill add" aria-label="Add reaction" title="Add reaction" aria-expanded={picking} onclick={() => (picking = !picking)}><Icon name="smile" size={14} /></button>
      {#if picking}
        <QuickReactions onpick={pick} onclose={() => (picking = false)} />
      {/if}
    </span>
  </div>
{/if}

<style>
  .reactions { display: flex; flex-wrap: wrap; gap: var(--s1); margin-top: var(--s1); }
  .pill { display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 var(--s2); border: 1px solid var(--border); border-radius: 12px; background: var(--bg-sunken); color: var(--text-muted); font-size: 12px; line-height: 1; }
  .pill:hover { background: var(--bg-hover); border-color: var(--border-strong); }
  .pill.mine { background: var(--accent-soft); border-color: var(--accent); color: var(--accent); }
  .pill .e { font-size: 14px; }
  .pill .n { font-variant-numeric: tabular-nums; }
  .pill.add { padding: 0 6px; }
  .add-wrap { position: relative; display: inline-flex; }
</style>

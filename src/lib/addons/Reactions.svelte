<script lang="ts">
  import { tick } from "svelte";
  import { t as tr, tn } from "../i18n.svelte";
  import type { AddonProps } from "./index";
  import { app } from "../state/core.svelte";
  import { ensureRoom, reactionsAvailable, reactionsOf, toggleReaction } from "../state/reactions.svelte";
  import QuickReactions from "./QuickReactions.svelte";
  import { loadMembers } from "../state/spaces.svelte";
  import Icon from "../Icon.svelte";
  import Avatar from "../Avatar.svelte";
  import { formatRelative, formatWhen } from "../util";
  import { reactionTip, reactorRows, toggleLabel, type Who } from "./reactors";

  let { message }: AddonProps = $props();
  let picking = $state(false);
  /** The emoji whose popover is open. */
  let openEmoji = $state<string | null>(null);
  let popEl = $state<HTMLElement>();
  let anchor: HTMLElement | null = null;
  let pos = $state<{ left: number; top: number | null; bottom: number | null }>({ left: 0, top: null, bottom: null });

  const on = $derived(reactionsAvailable());
  $effect(() => { if (on) ensureRoom(message.roomId); });
  const pills = $derived(on ? reactionsOf(message) : []);
  const open = $derived(openEmoji ? pills.find((p) => p.emoji === openEmoji) ?? null : null);

  // A person comes from the member list of the space, or else from a message that the person wrote in the space.
  function lookup(id: string): Who | null {
    if (id === app.me?.id) return { name: app.me.displayName, avatar: app.me.avatar };
    const m = (app.members[message.roomId] ?? []).find((x) => x.personId === id);
    if (m) return { name: m.displayName, avatar: m.avatar };
    const w = (app.messages[message.roomId] ?? []).find((x) => x.authorId === id);
    return w ? { name: w.authorName, avatar: w.authorAvatar } : null;
  }
  const nameOf = (id: string) => (id === app.me?.id ? tr("media.react.you") : lookup(id)?.name ?? "");
  const list = $derived(open ? reactorRows(open, app.me?.id, lookup) : null);

  /** Loads the member list once when a pill names a person that no message names. */
  function want(ids: string[]) {
    if (!app.members[message.roomId] && ids.some((id) => !lookup(id))) void loadMembers(message.roomId);
  }

  function tip(emoji: string, count: number, ids: string[]): string {
    return reactionTip(emoji, count, ids.map(nameOf).filter(Boolean));
  }

  async function toggle(e: MouseEvent, emoji: string, ids: string[]) {
    if (openEmoji === emoji) { close(); return; }
    picking = false;
    anchor = e.currentTarget as HTMLElement;
    const r = anchor.getBoundingClientRect();
    const up = r.top > 280;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - 288));
    pos = up ? { left, top: null, bottom: window.innerHeight - r.top + 6 } : { left, top: r.bottom + 6, bottom: null };
    openEmoji = emoji;
    want(ids);
    await tick();
    popEl?.querySelector<HTMLElement>("[data-nav]")?.focus();
  }
  function close() {
    if (!openEmoji) return;
    openEmoji = null;
    anchor?.focus();
    anchor = null;
  }
  // The popover closes by itself when its pill goes away.
  $effect(() => { if (openEmoji && !open) { openEmoji = null; anchor = null; } });
  // The popover has a fixed place, so a scroll of the message list closes it.
  $effect(() => {
    if (!openEmoji) return;
    // Late layout shifts of the list also scroll it. Ignore scrolls right after the popover opens.
    const openedAt = performance.now();
    const onScroll = (e: Event) => { if (performance.now() - openedAt > 1000 && !popEl?.contains(e.target as Node)) close(); };
    window.addEventListener("scroll", onScroll, true);
    return () => window.removeEventListener("scroll", onScroll, true);
  });

  function keydown(e: KeyboardEvent) {
    if (e.key === "Escape") { e.stopPropagation(); close(); return; }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Home" && e.key !== "End") return;
    const els = [...(popEl?.querySelectorAll<HTMLElement>("[data-nav]") ?? [])];
    const i = els.indexOf(document.activeElement as HTMLElement);
    const n = els.length;
    const next = e.key === "Home" ? 0 : e.key === "End" ? n - 1 : (i + (e.key === "ArrowDown" ? 1 : -1) + n) % n;
    els[next]?.focus();
    e.preventDefault();
  }
  function flip() {
    if (!open) return;
    void toggleReaction(message, open.emoji);
  }
  /** Moves the popover to the body. A transformed ancestor in the message list would move a fixed element. */
  function portal(node: HTMLElement) {
    document.body.appendChild(node);
    return { destroy: () => node.remove() };
  }
  function pick(emoji: string) {
    picking = false;
    void toggleReaction(message, emoji);
  }
</script>

<svelte:window onresize={close} />

{#if on && pills.length > 0}
  <div class="reactions" role="group" aria-label={tr("media.reactions")}>
    {#each pills as p (p.emoji)}
      <button type="button" class="pill" class:mine={p.mine} aria-haspopup="dialog" aria-expanded={openEmoji === p.emoji} title={tip(p.emoji, p.count, p.personIds)} onpointerenter={() => want(p.personIds)} onfocus={() => want(p.personIds)} onclick={(e) => toggle(e, p.emoji, p.personIds)}>
        <span class="e">{p.emoji}</span><span class="n">{p.count}</span>
      </button>
    {/each}
    <span class="add-wrap">
      <button type="button" class="pill add" aria-label={tr("media.react.add")} title={tr("media.react.add")} aria-expanded={picking} onclick={() => { close(); picking = !picking; }}><Icon name="smile" size={14} /></button>
      {#if picking}
        <QuickReactions onpick={pick} onclose={() => (picking = false)} />
      {/if}
    </span>
  </div>
{/if}

{#if open && list}
  <div class="layer" use:portal>
  <button type="button" class="scrim" aria-label={tr("common.close")} tabindex="-1" onpointerdown={close}></button>
  <div class="glass pop" style:left="{pos.left}px" style:top={pos.top === null ? null : pos.top + "px"} style:bottom={pos.bottom === null ? null : pos.bottom + "px"} role="dialog" aria-label={tr("media.react.with", { emoji: open.emoji })} tabindex="-1" bind:this={popEl} onkeydown={keydown}>
    <div class="head"><span class="big">{open.emoji}</span><span>{tn("media.react.count", open.count)}</span></div>
    <ul class="people">
      {#each list.rows as r (r.id)}
        <li class="row" tabindex="-1" data-nav title={r.at ? formatWhen(new Date(r.at).toISOString()) : undefined}>
          <Avatar name={r.name} id={r.id} src={r.avatar} size={24} />
          <span class="name">{r.name}</span>
          {#if r.at}<span class="when">{formatRelative(new Date(r.at).toISOString())}</span>{/if}
        </li>
      {/each}
      {#if list.more > 0}
        <li class="row more" tabindex="-1" data-nav>
          <span class="ghost"><Icon name="users" size={14} /></span>
          <span class="name">{list.rows.length > 0 ? tr("media.react.more", { n: list.more }) : tn("media.react.people", list.more)}</span>
        </li>
      {/if}
    </ul>
    <button type="button" class="act" class:remove={open.mine} data-nav onclick={flip}>{toggleLabel(open.emoji, open.mine)}</button>
  </div>
  </div>
{/if}

<style>
  .reactions { display: flex; flex-wrap: wrap; gap: var(--s1); margin-top: var(--s1); }
  .pill { display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 var(--s2); border: 1px solid var(--border); border-radius: 12px; background: var(--bg-sunken); color: var(--text-muted); font-size: 12px; line-height: 1; }
  .pill:hover { background: var(--bg-hover); border-color: var(--border-strong); }
  .pill.mine { background: var(--accent-soft); border-color: var(--accent); color: var(--accent); }
  .pill[aria-expanded="true"] { border-color: var(--border-strong); }
  .pill .e { font-size: 14px; }
  .pill .n { font-variant-numeric: tabular-nums; }
  .pill.add { padding: 0 6px; }
  .add-wrap { position: relative; display: inline-flex; }

  .layer { display: contents; }
  .scrim { position: fixed; inset: 0; z-index: 50; background: none; border: 0; cursor: default; }
  .pop {
    position: fixed; z-index: 51; width: 280px; padding: var(--s1);
    border: 1px solid var(--border); border-radius: var(--radius-glass);
    display: flex; flex-direction: column; gap: 2px; animation: pop 0.1s ease-out;
  }
  .head { display: flex; align-items: center; gap: var(--s2); padding: 4px var(--s2) 6px; color: var(--text-muted); font-size: 12px; }
  .head .big { font-size: 18px; }
  .people { list-style: none; margin: 0; padding: 0; max-height: 240px; overflow-y: auto; display: flex; flex-direction: column; gap: 1px; }
  .row { display: flex; align-items: center; gap: var(--s2); padding: 5px var(--s2); border-radius: 8px; outline: none; }
  .row:hover, .row:focus-visible { background: var(--bg-hover); }
  .name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .when { flex: none; color: var(--text-muted); font-size: 12px; font-variant-numeric: tabular-nums; }
  .more .name { color: var(--text-muted); }
  .ghost { width: 24px; height: 24px; display: grid; place-items: center; border-radius: 50%; background: var(--bg-sunken); color: var(--text-muted); }
  .act { margin-top: var(--s1); padding: 6px var(--s2); border-top: 1px solid var(--border); border-radius: 8px; text-align: left; font-weight: 500; color: var(--accent); }
  .act.remove { color: var(--text); }
  .act:hover, .act:focus-visible { background: var(--bg-hover); }
</style>

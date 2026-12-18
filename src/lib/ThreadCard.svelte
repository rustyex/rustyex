<script lang="ts">
  import type { MessageView } from "./types";
  import { clock } from "./state.svelte";
  import Avatar from "./Avatar.svelte";
  import Icon from "./Icon.svelte";
  import { formatRelative, plainText } from "./util";
  import { t as tr, tn } from "./i18n.svelte";

  let { message, onopen }: { message: MessageView; onopen: () => void } = $props();

  const unread = $derived(message.threadUnread);
  const label = $derived(tn("replies", message.replyCount));
</script>

<button class="card" class:unread={unread > 0} onclick={onopen}>
  <span class="sr-only">{tr("views.threads.open")}</span>
  <span class="stack" aria-hidden="true">
    {#each message.replyAuthors.slice(0, 3) as a (a.id)}
      <span class="av"><Avatar name={a.name} id={a.id} src={a.avatar} size={22} /></span>
    {/each}
  </span>
  <span class="info">
    <span class="line1">
      <span class="count">{label}</span>
      {#if unread > 0}<span class="new">{tr("views.newCount", { n: unread })}</span>{/if}
      {#if message.lastReplyAt}<span class="when">{formatRelative(message.lastReplyAt, clock.now)}</span>{/if}
    </span>
    {#if message.lastReplyPreview}
      <span class="line2"><span class="who">{message.lastReplyAuthor}</span> {plainText(message.lastReplyPreview)}</span>
    {/if}
  </span>
  <span class="go"><Icon name="chevron" size={14} /></span>
</button>

<style>
  .card {
    display: flex; align-items: center; gap: var(--s3); width: 100%; max-width: 520px; margin-top: 6px;
    padding: 6px var(--s3) 6px var(--s3); text-align: left;
    background: var(--bg-elev); border: 1px solid var(--border);
    border-radius: var(--radius); transition: background 0.12s, border-color 0.12s;
  }
  .card:hover { background: var(--bg-hover); border-color: var(--border-strong); }
  .card.unread { background: color-mix(in srgb, var(--accent-soft) 55%, var(--bg-elev)); }
  .card.unread:hover { background: var(--accent-soft); }
  .stack { display: flex; flex: none; }
  .av { display: inline-flex; border-radius: 50%; box-shadow: 0 0 0 2px var(--bg-elev); }
  .av + .av { margin-left: -8px; }
  .info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
  .line1 { display: flex; align-items: center; gap: var(--s2); font-size: 12px; }
  .count { font-weight: 650; color: var(--accent); }
  .new { display: inline-grid; place-items: center; line-height: 1; text-box: trim-both cap alphabetic; font-variant-numeric: tabular-nums; height: 16px; padding: 0 6px; border-radius: 9px; background: var(--accent); color: var(--accent-fg); font-size: 11px; font-weight: 700; }
  .when { color: var(--fg-muted); }
  .line2 { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: var(--fg-muted); }
  .who { font-weight: 600; color: var(--fg); }
  .who::after { content: ":"; }
  .go { flex: none; color: var(--fg-muted); display: inline-flex; }
  .card:hover .go { color: var(--accent); }
</style>

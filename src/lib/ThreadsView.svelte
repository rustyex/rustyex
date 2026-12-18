<script lang="ts">
  import { app, clock, jumpToMessage, loadThreads } from "./state.svelte";
  import type { ThreadView } from "./types";
  import Avatar from "./Avatar.svelte";
  import { roomLabel } from "./state/roomLabel.svelte";
  import PersonLink from "./PersonLink.svelte";
  import { refFromMessage } from "./personActions";
  import { formatRelative, plainText } from "./util";
  import { t as tr, tn } from "./i18n.svelte";

  function open(t: ThreadView) {
    void jumpToMessage(t.parent.roomId, t.parent.id, t.parent.id);
  }
  const preview = (text: string, files: string[]) => plainText(text) || (files.length ? tr("views.threads.sentFile") : "");
</script>

<section class="view" aria-label={tr("views.threads.title")}>
  <header>
    <h1>{tr("views.threads.title")}</h1>
    <button class="btn" onclick={() => loadThreads()} disabled={app.threadsLoading}>{app.threadsLoading ? tr("views.refreshing") : tr("views.refresh")}</button>
  </header>
  <div class="scroll">
    {#if app.threadsLoading && app.threads.length === 0}
      <p class="muted center">{tr("common.loading")}</p>
    {:else if app.threads.length === 0}
      <p class="muted center">{tr("views.threads.empty")}</p>
    {/if}
    <ul>
      {#each app.threads as t (t.parent.id)}
        {@const unread = t.parent.threadUnread}
        <li>
          <button class="item" class:unread={unread > 0} onclick={() => open(t)}>
            <span class="top">
              <span class="room">{roomLabel(t.parent.roomId, t.roomTitle)}</span>
              {#if unread > 0}<span class="new">{tr("views.newCount", { n: unread })}</span>{/if}
              <span class="when muted">{formatRelative(t.lastActivity, clock.now)}</span>
            </span>
            <span class="parent">
              <PersonLink person={refFromMessage(t.parent)} kind="avatar"><Avatar name={t.parent.authorName} id={t.parent.authorId} src={t.parent.authorAvatar} size={24} /></PersonLink>
              <span class="ptext"><b><PersonLink person={refFromMessage(t.parent)}>{t.parent.authorName}</PersonLink></b> {preview(t.parent.text, t.parent.files)}</span>
            </span>
            <span class="replies">
              {#each t.replies as r (r.id)}
                <span class="reply"><PersonLink person={refFromMessage(r)} kind="avatar"><Avatar name={r.authorName} id={r.authorId} src={r.authorAvatar} size={18} /></PersonLink><span class="rtext"><b><PersonLink person={refFromMessage(r)}>{r.authorName}</PersonLink></b> {preview(r.text, r.files)}</span></span>
              {/each}
              {#if t.parent.replyCount > t.replies.length}<span class="more muted">{tn("views.threads.earlier", t.parent.replyCount - t.replies.length)}</span>{/if}
            </span>
          </button>
        </li>
      {/each}
    </ul>
  </div>
</section>

<style>
  .view { display: flex; flex-direction: column; min-width: 0; height: 100%; }
  header { display: flex; align-items: center; justify-content: space-between; height: var(--header-h); padding: 0 var(--s4) 0 var(--s6); border-bottom: 1px solid var(--border); flex: none; }
  h1 { margin: 0; font-size: 18px; font-weight: 650; letter-spacing: -0.02em; }
  .scroll { flex: 1; overflow-y: auto; padding: var(--s4) var(--s6) var(--s8); width: 100%; max-width: 860px; margin: 0 auto; }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--s2); }
  .item { display: flex; flex-direction: column; gap: var(--s2); width: 100%; padding: var(--s3) var(--s4); border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-elev); transition: border-color 0.12s, background 0.12s; }
  .item:hover { background: var(--bg-side); border-color: var(--border-strong); }
  .item.unread { background: color-mix(in srgb, var(--accent-soft) 55%, var(--bg-elev)); }
  .top { display: flex; align-items: center; gap: var(--s2); font-size: 12px; }
  .room { font-weight: 650; color: var(--accent); }
  .new { display: inline-grid; place-items: center; line-height: 1; text-box: trim-both cap alphabetic; font-variant-numeric: tabular-nums; height: 16px; padding: 0 6px; border-radius: 9px; background: var(--accent); color: var(--accent-fg); font-size: 11px; font-weight: 700; }
  .when { margin-left: auto; }
  .parent { display: flex; align-items: flex-start; gap: var(--s2); }
  .ptext { overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
  .replies { display: flex; flex-direction: column; gap: 3px; margin-left: 12px; padding-left: var(--s3); border-left: 2px solid var(--border); }
  .reply { display: flex; align-items: center; gap: var(--s2); font-size: 12px; color: var(--fg-muted); min-width: 0; }
  .rtext { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .rtext b { color: var(--fg); font-weight: 600; }
  .more { font-size: 12px; }
  .center { text-align: center; margin-top: var(--s8); }
</style>

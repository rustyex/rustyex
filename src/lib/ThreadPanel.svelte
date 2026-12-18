<script lang="ts">
  import { device, t, tn } from "./i18n.svelte";
  import { app, closeThread, requestFocus } from "./state.svelte";
  import MessageList from "./MessageList.svelte";
  import Composer from "./Composer.svelte";
  import Icon from "./Icon.svelte";
  import { roomLabel } from "./state/roomLabel.svelte";
  import { summarizeThread } from "./state/llm.svelte";

  const spaceTitle = $derived(roomLabel(app.thread?.roomId) || t("thread.title"));

  let composer = $state<Composer>();
  export function focus() { composer?.focus(); }
</script>

{#if app.thread}
  <aside class="thread" aria-label={t("thread.title")}>
    <header>
      <h2>{t("thread.title")}</h2>
      <span class="muted">{tn("replies", app.threadMessages.length)}</span>
      <button class="icon-btn sum" onclick={() => app.thread && summarizeThread(spaceTitle, app.thread, app.threadMessages)} aria-label={t("thread.summarize")} title={t("thread.summarizeTip", { device: device() })} disabled={app.threadMessages.length === 0}><Icon name="sparkles" /></button>
      <button class="icon-btn close" onclick={closeThread} aria-label={t("thread.close")} title={t("common.closeEsc")}><Icon name="close" /></button>
    </header>
    <MessageList
      messages={app.threadMessages}
      pinned={app.thread}
      threadCards={false}
      onFollowUp={() => requestFocus(app.thread?.id ?? "")}
      scopeKey={app.thread.id}
      emptyText={t("thread.empty")}
    />
    <Composer bind:this={composer} roomId={app.thread.roomId} parentId={app.thread.id} placeholder={t("composer.replyInThread")} />
  </aside>
{/if}

<style>
  .thread { display: flex; flex-direction: column; min-width: 0; height: 100%; background: var(--bg-side); }
  header { display: flex; align-items: center; gap: var(--s2); padding: 0 var(--s3) 0 var(--pad); height: var(--header-h); }
  h2 { margin: 0; font-size: 15px; font-weight: 650; }
  .sum { margin-left: auto; }
  .close { margin-left: 0; }
</style>

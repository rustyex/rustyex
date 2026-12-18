<script lang="ts">
  import { DEVICE } from "./platform";
  import { app, closeThread, requestFocus } from "./state.svelte";
  import MessageList from "./MessageList.svelte";
  import Composer from "./Composer.svelte";
  import Icon from "./Icon.svelte";
  import { roomLabel } from "./state/roomLabel.svelte";
  import { summarizeThread } from "./state/llm.svelte";

  const spaceTitle = $derived(roomLabel(app.thread?.roomId) || "Thread");

  let composer = $state<Composer>();
  export function focus() { composer?.focus(); }
</script>

{#if app.thread}
  <aside class="thread" aria-label="Thread">
    <header>
      <h2>Thread</h2>
      <span class="muted">{app.threadMessages.length} {app.threadMessages.length === 1 ? "reply" : "replies"}</span>
      <button class="icon-btn sum" onclick={() => app.thread && summarizeThread(spaceTitle, app.thread, app.threadMessages)} aria-label="Summarize thread" title={"Summarize this thread on this " + DEVICE} disabled={app.threadMessages.length === 0}><Icon name="sparkles" /></button>
      <button class="icon-btn close" onclick={closeThread} aria-label="Close thread" title="Close (Esc)"><Icon name="close" /></button>
    </header>
    <MessageList
      messages={app.threadMessages}
      pinned={app.thread}
      threadCards={false}
      onFollowUp={() => requestFocus(app.thread?.id ?? "")}
      scopeKey={app.thread.id}
      emptyText="No replies yet."
    />
    <Composer bind:this={composer} roomId={app.thread.roomId} parentId={app.thread.id} placeholder="Reply in thread" />
  </aside>
{/if}

<style>
  .thread { display: flex; flex-direction: column; min-width: 0; height: 100%; background: var(--bg-side); }
  header { display: flex; align-items: center; gap: var(--s2); padding: 0 var(--s3) 0 var(--pad); height: var(--header-h); }
  h2 { margin: 0; font-size: 15px; font-weight: 650; }
  .sum { margin-left: auto; }
  .close { margin-left: 0; }
</style>

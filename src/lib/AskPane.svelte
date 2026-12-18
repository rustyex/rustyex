<script lang="ts">
  import { DEVICE } from "./platform";
  // The Ask mode of the search panel. A question runs on the local model over the cached messages.
  import { tick } from "svelte";
  import { app, jumpToMessage } from "./state.svelte";
  import { openSettings } from "./settingsTabs.svelte";
  import { ask, askBusy, askQuestion, cancelAsk } from "./state/ask.svelte";
  import { splitCitations } from "./llm/askLogic";
  import { stageLabel } from "./llm/summaryLogic";
  import { llm } from "./state/llm.svelte";
  import { formatBytes } from "./util";
  import type { AskSource } from "./types";

  let input = $state<HTMLInputElement>();
  let draft = $state(ask.question);
  const job = $derived(ask.job);
  const busy = $derived(askBusy());
  const segments = $derived(job?.text ? splitCitations(job.text, ask.sources.length) : []);
  const roomList = $derived([...app.rooms].sort((a, b) => a.title.localeCompare(b.title)));

  $effect(() => { tick().then(() => input?.focus()); });

  function submit(e: Event) {
    e.preventDefault();
    void askQuestion(draft);
  }

  function go(s: AskSource) {
    void jumpToMessage(s.roomId, s.messageId, s.parentId);
  }

  function openModelSettings() {
    app.searchOpen = false;
    openSettings(app, "advanced");
  }
</script>

<form class="ask" onsubmit={submit}>
  <div class="row">
    <input bind:this={input} bind:value={draft} placeholder="Ask a question about your messages" aria-label="Question" maxlength="500" />
    {#if busy}
      <button type="button" class="btn" onclick={cancelAsk}>Cancel</button>
    {:else}
      <button type="submit" class="btn primary" disabled={!draft.trim()}>Ask</button>
    {/if}
  </div>
  <label class="scope muted">
    Search in
    <select bind:value={ask.roomId} aria-label="Search in">
      <option value={null}>All spaces</option>
      {#if app.selectedId}<option value={app.selectedId}>This space</option>{/if}
      {#each roomList as r (r.id)}<option value={r.id}>{r.title}</option>{/each}
    </select>
  </label>
</form>

<div class="body">
  {#if ask.needsModel}
    <p>Ask needs the local language model. It is {llm.model ? formatBytes(llm.model.sizeBytes) : "large"} and runs on this computer. Text never leaves the {DEVICE}.</p>
    <p class="muted">Settings, Advanced shows the size and the license. The download starts only when you click there.</p>
    <button class="btn primary" onclick={openModelSettings}>Open Settings</button>
  {:else if ask.searching}
    <p class="muted" role="status">Searching your messages...</p>
  {:else if job}
    {#if job.status === "starting" || job.status === "running"}
      <p class="muted" role="status" aria-live="polite">{job.text ? "Writing the answer..." : stageLabel(job) || "Writing the answer..."}</p>
    {/if}
    {#if job.text}
      <div class="answer" aria-live="polite">{#each segments as s, i (i)}{#if s.kind === "text"}{s.text}{:else}<button type="button" class="cite" title={ask.sources[s.n - 1].space + ", " + ask.sources[s.n - 1].author} aria-label={"Message " + s.n + " from " + ask.sources[s.n - 1].author} onclick={() => go(ask.sources[s.n - 1])}>{s.n}</button>{/if}{/each}</div>
    {/if}
    {#if job.status === "error"}<p class="err" role="alert">The answer failed. {job.error}</p>{/if}
    {#if job.status === "cancelled"}<p class="muted">You stopped the answer.{job.text ? " The text above is not complete." : ""}</p>{/if}
    {#if ask.sources.length > 0}
      <h3 class="sec">Messages used</h3>
      <ol class="sources">
        {#each ask.sources as s, i (s.messageId)}
          <li>
            <button type="button" onclick={() => go(s)}>
              <span class="n">{i + 1}</span>
              <span class="txt"><span class="meta"><strong>{s.space}</strong> <span class="muted">{s.author}, {s.date}</span></span><span class="snip">{s.text}</span></span>
            </button>
          </li>
        {/each}
      </ol>
    {/if}
  {:else}
    <p class="muted">Ask in your own words. rustyex finds matching messages in the local cache, and the local model answers from them with numbered sources. The model can be wrong, so check the sources. Nothing leaves this {DEVICE}. Press <kbd>Esc</kbd> to close.</p>
  {/if}
</div>

<style>
  .ask { padding: 0 10px 8px; border-bottom: 1px solid var(--border); display: flex; flex-direction: column; gap: 6px; }
  .row { display: flex; gap: 8px; align-items: center; }
  .row input { flex: 1; min-width: 0; }
  .scope { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; }
  .scope select { max-width: 260px; }
  .body { padding: 10px 14px; overflow-y: auto; font-size: 13px; }
  .body p { margin: 0 0 8px; }
  .answer { white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.5; margin-bottom: 8px; }
  .cite { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 4px; margin: 0 1px; vertical-align: baseline; border-radius: 9px; border: 1px solid var(--accent); background: var(--accent-soft); color: var(--fg); font-size: 11px; line-height: 1; }
  .cite:hover { background: var(--bg-active); }
  .err { color: var(--danger, #c0392b); }
  .sec { margin: 10px 0 2px; font-size: 11px; font-weight: 650; text-transform: uppercase; letter-spacing: 0.06em; color: var(--fg-muted); }
  .sources { list-style: none; margin: 0; padding: 0; }
  .sources button { display: flex; gap: 8px; width: 100%; padding: 5px 4px; border-radius: var(--radius); text-align: left; align-items: flex-start; }
  .sources button:hover { background: var(--bg-active); }
  .n { flex: none; min-width: 20px; color: var(--fg-muted); font-size: 12px; text-align: right; }
  .txt { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
  .meta { font-size: 12px; }
  .snip { overflow-wrap: anywhere; }
</style>

<script lang="ts">
  import { DEVICE } from "../platform";
  // Shows a running or finished summary. The text streams in while the model writes.
  import Modal from "../Modal.svelte";
  import { app, notify } from "../state.svelte";
  import { openSettings } from "../settingsTabs.svelte";
  import { cancelSummary, closeSummary, llm } from "../state/llm.svelte";
  import { stageLabel } from "./summaryLogic";
  import { formatBytes } from "../util";

  const job = $derived(llm.job);
  const running = $derived(job?.status === "starting" || job?.status === "running");
  const title = $derived(job ? (job.kind === "unread" ? "Unread in " : "Summary of ") + job.title : "");

  function openModelSettings() {
    closeSummary();
    openSettings(app, "advanced");
  }

  async function copy() {
    if (!job) return;
    try {
      await navigator.clipboard.writeText(job.text);
      notify("Copied the summary.");
    } catch {
      notify("Could not copy the summary.");
    }
  }
</script>

{#if job}
  <Modal {title} width={560} onclose={closeSummary}>
    {#if llm.needsModel}
      <p class="body">Summaries need a language model. The model is {llm.model ? formatBytes(llm.model.sizeBytes) : "large"} and runs on this computer. Text never leaves the {DEVICE}.</p>
      <p class="body muted">Settings, Advanced shows the size and the license. The download starts only when you click there.</p>
    {:else}
      {#if running}
        <p class="stage muted" role="status" aria-live="polite">{stageLabel(job) || "Writing..."}</p>
      {/if}
      {#if job.text}
        <div class="out" aria-live="polite">{job.text}</div>
      {/if}
      {#if job.status === "error"}<p class="err" role="alert">The summary failed. {job.error}</p>{/if}
      {#if job.status === "cancelled"}<p class="muted">You stopped the summary.{job.text ? " The text above is not complete." : ""}</p>{/if}
      {#if job.status === "done" && job.saved}
        <p class="muted small">Saved as {job.saved} next to the transcript.</p>
      {/if}
      {#if job.status === "done" || job.status === "cancelled" || job.status === "error"}
        <p class="muted small">The model runs on this computer and can make mistakes.</p>
      {/if}
    {/if}
    {#snippet footer()}
      {#if llm.needsModel}
        <button class="btn" onclick={closeSummary}>Not now</button>
        <button class="btn primary" onclick={openModelSettings}>Open Settings</button>
      {:else if running}
        <button class="btn" onclick={cancelSummary}>Cancel</button>
      {:else}
        {#if job.text}<button class="btn" onclick={copy}>Copy</button>{/if}
        <button class="btn primary" onclick={closeSummary}>Close</button>
      {/if}
    {/snippet}
  </Modal>
{/if}

<style>
  .body { margin: 0 0 var(--s3); }
  .muted { color: var(--fg-muted); }
  .small { margin: var(--s3) 0 0; font-size: 12px; }
  .stage { margin: 0 0 var(--s2); font-size: 12px; }
  .err { margin: var(--s3) 0 0; color: var(--danger); }
  .out { white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.5; max-height: 55vh; overflow-y: auto; padding: var(--s3); border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-elev); }
</style>

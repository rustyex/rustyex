<script lang="ts">
  import { DEVICE } from "../platform";
  // Shows a running or finished summary. The text streams in while the model writes.
  import Modal from "../Modal.svelte";
  import { app, notify } from "../state.svelte";
  import { openSettings } from "../settingsTabs.svelte";
  import { cancelSummary, closeSummary, llm } from "../state/llm.svelte";
  import { stageLabel } from "./summaryLogic";
  import { formatBytes } from "../util";
  import { t } from "../i18n.svelte";

  const job = $derived(llm.job);
  const running = $derived(job?.status === "starting" || job?.status === "running");
  const title = $derived(job ? t(job.kind === "unread" ? "dialog.summary.unread" : "dialog.summary.of", { title: job.title }) : "");

  function openModelSettings() {
    closeSummary();
    openSettings(app, "advanced");
  }

  async function copy() {
    if (!job) return;
    try {
      await navigator.clipboard.writeText(job.text);
      notify(t("dialog.summary.copied"));
    } catch {
      notify(t("dialog.summary.copyFailed"));
    }
  }
</script>

{#if job}
  <Modal {title} width={560} onclose={closeSummary}>
    {#if llm.needsModel}
      <p class="body">{t("dialog.summary.needsModel", { size: llm.model ? formatBytes(llm.model.sizeBytes) : t("dialog.summary.large"), device: DEVICE })}</p>
      <p class="body muted">{t("dialog.summary.needsModelHint")}</p>
    {:else}
      {#if running}
        <p class="stage muted" role="status" aria-live="polite">{stageLabel(job) || t("dialog.summary.writing")}</p>
      {/if}
      {#if job.text}
        <div class="out" aria-live="polite">{job.text}</div>
      {/if}
      {#if job.status === "error"}<p class="err" role="alert">{t("dialog.summary.failed", { error: job.error ?? "" })}</p>{/if}
      {#if job.status === "cancelled"}<p class="muted">{job.text ? t("dialog.summary.stoppedPartial") : t("dialog.summary.stopped")}</p>{/if}
      {#if job.status === "done" && job.saved}
        <p class="muted small">{t("dialog.summary.saved", { file: job.saved })}</p>
      {/if}
      {#if job.status === "done" || job.status === "cancelled" || job.status === "error"}
        <p class="muted small">{t("dialog.summary.disclaimer")}</p>
      {/if}
    {/if}
    {#snippet footer()}
      {#if llm.needsModel}
        <button class="btn" onclick={closeSummary}>{t("dialog.summary.notNow")}</button>
        <button class="btn primary" onclick={openModelSettings}>{t("dialog.summary.openSettings")}</button>
      {:else if running}
        <button class="btn" onclick={cancelSummary}>{t("common.cancel")}</button>
      {:else}
        {#if job.text}<button class="btn" onclick={copy}>{t("dialog.summary.copy")}</button>{/if}
        <button class="btn primary" onclick={closeSummary}>{t("common.close")}</button>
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

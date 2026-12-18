<script lang="ts">
  // Offers the speech model download. The download starts only when the user clicks.
  import { onMount } from "svelte";
  import Modal from "../Modal.svelte";
  import { api, onTranscribeEvent } from "../api";
  import type { ModelStatus } from "../types";
  import { errText, formatBytes } from "../util";
  import { t } from "../i18n.svelte";

  interface Props { status: ModelStatus; onclose: () => void; ondone: (status: ModelStatus) => void }
  let { status, onclose, ondone }: Props = $props();

  let downloading = $state(false);
  let done = $state(0);
  let total = $state(0);
  let error = $state("");
  const left = $derived(Math.max(0, status.sizeBytes - status.downloadedBytes));
  const pct = $derived(total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0);

  onMount(() => {
    let off: (() => void) | null = null;
    let gone = false;
    void onTranscribeEvent((e) => {
      if (e.kind !== "progress") return;
      done = e.downloaded;
      total = e.total;
    }).then((u) => (gone ? u() : (off = u)));
    return () => { gone = true; off?.(); };
  });

  async function start() {
    if (downloading) return;
    downloading = true;
    error = "";
    done = status.downloadedBytes;
    total = status.sizeBytes;
    try {
      ondone(await api.transcribeModelDownload());
    } catch (e) {
      error = errText(e);
    } finally {
      downloading = false;
    }
  }

  function close() {
    if (downloading) void api.transcribeModelCancel();
    onclose();
  }
</script>

<Modal title={t("calls.model.title")} width={440} onclose={close}>
  <p class="body">{t("calls.model.body", { model: status.label, size: formatBytes(left) })}</p>
  <p class="body muted small">{t("calls.model.license")}</p>
  {#if downloading}
    <div class="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={t("calls.model.progress")}>
      <div class="fill" style:width="{pct}%"></div>
    </div>
    <p class="small muted">{t("calls.model.of", { done: formatBytes(done), total: formatBytes(total) })}</p>
  {/if}
  {#if error}<p class="err" role="alert">{t("calls.model.failed", { error })}</p>{/if}
  {#snippet footer()}
    <button class="btn" onclick={close}>{downloading ? t("calls.model.cancel") : t("calls.model.notNow")}</button>
    <button class="btn primary" onclick={start} disabled={downloading}>{downloading ? t("calls.model.downloading") : error ? t("calls.tryAgain") : t("calls.model.download", { size: formatBytes(left) })}</button>
  {/snippet}
</Modal>

<style>
  .body { margin: 0; color: var(--fg-muted); }
  .small { margin: 0; font-size: 12px; }
  .muted { color: var(--fg-muted); }
  .err { margin: 0; color: var(--danger); }
  .bar { height: 6px; border-radius: 999px; background: var(--bg-hover); overflow: hidden; }
  .fill { height: 100%; background: var(--accent); transition: width 0.2s ease-out; }
</style>

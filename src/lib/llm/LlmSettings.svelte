<script lang="ts">
  import { device, intlTag, t } from "../i18n.svelte";
  import { languageLabel } from "./assistLogic";
  // Settings for the local language model. The download starts only when the user clicks.
  import { onMount } from "svelte";
  import { cancelLlmDownload, downloadLlmModel, llm, refreshLlmModel, removeLlmModel } from "../state/llm.svelte";
  import { formatBytes, openExternal } from "../util";
  import { currentTranslateLanguage, languageChoices, setTranslateLanguage, translatePref } from "../state/assist.svelte";

  const m = $derived(llm.model);
  const pct = $derived(llm.total > 0 ? Math.min(100, Math.round((llm.downloaded / llm.total) * 100)) : 0);

  onMount(() => void refreshLlmModel());
</script>

<div class="row stack">
  <span class="label">{t("cfg.llm.title")}</span>
  {#if m}
    <small class="muted">
      {t("cfg.llm.intro", { model: m.label, device: device() })}
      {t("cfg.llm.fileSize", { size: formatBytes(m.sizeBytes) })}
      <a href={m.licenseUrl} onclick={(e) => { e.preventDefault(); void openExternal(m.licenseUrl); }}>{m.license}</a>.
    </small>
    {#if m.present}
      <div class="line">
        <span>{t("cfg.llm.downloaded")}</span>
        <button class="btn" onclick={() => void removeLlmModel()}>{t("cfg.llm.removeModel")}</button>
      </div>
    {:else if llm.downloading}
      <div class="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={t("cfg.llm.progress")}><div class="fill" style:width="{pct}%"></div></div>
      <div class="line">
        <small class="muted">{t("cfg.llm.of", { done: formatBytes(llm.downloaded), total: formatBytes(llm.total) })}</small>
        <button class="btn" onclick={cancelLlmDownload}>{t("cfg.llm.cancel")}</button>
      </div>
    {:else}
      <div class="line">
        <span class="muted">{t("cfg.llm.notDownloaded")}</span>
        <button class="btn primary" onclick={() => void downloadLlmModel()}>{t("cfg.llm.download", { size: formatBytes(m.sizeBytes) })}</button>
      </div>
      <small class="muted">{t("cfg.llm.downloadNote")}</small>
    {/if}
    {#if llm.error}<small class="err" role="alert">{llm.error}</small>{/if}
    <div class="line">
      <label for="set-translate">{t("cfg.llm.translateTo")}</label>
      <select id="set-translate" value={translatePref.language} onchange={(e) => setTranslateLanguage(e.currentTarget.value)}>
        <option value="auto">{t("cfg.llm.appLanguage", { language: languageLabel(currentTranslateLanguage(), intlTag()) })}</option>
        {#each languageChoices as l (l)}<option value={l}>{languageLabel(l, intlTag())}</option>{/each}
      </select>
    </div>
    <small class="muted">{t("cfg.llm.translateNote")}</small>
    <small class="muted attribution">
      {t("cfg.llm.model")}
      <a href={m.licenseUrl} onclick={(e) => { e.preventDefault(); void openExternal(m.licenseUrl); }}>Apache-2.0</a>.
      {t("cfg.llm.source")} <a href={m.sourceUrl} onclick={(e) => { e.preventDefault(); void openExternal(m.sourceUrl); }}>Hugging Face</a>.
      {t("cfg.llm.runtime")}
    </small>
  {:else}
    <small class="muted">{llm.error || t("common.loading")}</small>
  {/if}
</div>

<style>
  .row.stack { display: flex; flex-direction: column; gap: var(--s2); }
  .label { font-weight: 500; }
  .line { display: flex; align-items: center; justify-content: space-between; gap: var(--s3); }
  small { display: block; font-size: 12px; }
  .muted { color: var(--fg-muted); }
  .err { color: var(--danger); }
  .attribution { margin-top: var(--s1); }
  .bar { height: 6px; border-radius: 999px; background: var(--bg-hover); overflow: hidden; }
  .fill { height: 100%; background: var(--accent); transition: width 0.2s ease-out; }
</style>

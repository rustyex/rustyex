<script lang="ts">
  import { DEVICE } from "../platform";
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
  <span class="label">Local summaries</span>
  {#if m}
    <small class="muted">
      Summaries of transcripts and unread messages use the language model {m.label}. It runs on this computer. Text never leaves the {DEVICE}.
      The file is {formatBytes(m.sizeBytes)}. The license is
      <a href={m.licenseUrl} onclick={(e) => { e.preventDefault(); void openExternal(m.licenseUrl); }}>{m.license}</a>.
    </small>
    {#if m.present}
      <div class="line">
        <span>Downloaded</span>
        <button class="btn" onclick={() => void removeLlmModel()}>Remove the model</button>
      </div>
    {:else if llm.downloading}
      <div class="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Download progress"><div class="fill" style:width="{pct}%"></div></div>
      <div class="line">
        <small class="muted">{formatBytes(llm.downloaded)} of {formatBytes(llm.total)}</small>
        <button class="btn" onclick={cancelLlmDownload}>Cancel download</button>
      </div>
    {:else}
      <div class="line">
        <span class="muted">Not downloaded</span>
        <button class="btn primary" onclick={() => void downloadLlmModel()}>Download {formatBytes(m.sizeBytes)}</button>
      </div>
      <small class="muted">The download comes from Hugging Face and runs once. The app checks the file with a SHA-256 hash.</small>
    {/if}
    {#if llm.error}<small class="err" role="alert">{llm.error}</small>{/if}
    <div class="line">
      <label for="set-translate">Translate messages to</label>
      <select id="set-translate" value={translatePref.language} onchange={(e) => setTranslateLanguage(e.currentTarget.value)}>
        <option value="auto">Language of the app ({currentTranslateLanguage()})</option>
        {#each languageChoices as l (l)}<option value={l}>{l}</option>{/each}
      </select>
    </div>
    <small class="muted">The Translate action in the message menu uses this language. The same model does the work on this computer.</small>
    <small class="muted attribution">
      Model: Qwen3 4B by the Qwen team at Alibaba Cloud, GGUF Q4_K_M, licensed under
      <a href={m.licenseUrl} onclick={(e) => { e.preventDefault(); void openExternal(m.licenseUrl); }}>Apache-2.0</a>.
      Source: <a href={m.sourceUrl} onclick={(e) => { e.preventDefault(); void openExternal(m.sourceUrl); }}>Hugging Face</a>.
      Runtime: llama.cpp by Georgi Gerganov and contributors, MIT license, through the llama-cpp-2 crate.
    </small>
  {:else}
    <small class="muted">{llm.error || "Loading..."}</small>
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

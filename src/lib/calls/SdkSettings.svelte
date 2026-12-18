<script lang="ts">
  // The Webex SDK part of the settings. The default build loads an SDK file that the user installs.
  import { app } from "../state.svelte";
  import { formatBytes, openExternal } from "../util";
  import { SDK_BUNDLED, SDK_DOCS_URL, sdkAvailable } from "./availability";
  import { sdkFile } from "./sdkState.svelte";
  import { refreshSdkFile, removeSdkFile, restartNeeded } from "./sdkFile";
  import { initCalls, shutdownCalls } from "./service.svelte";
  import { t } from "../i18n.svelte";

  const st = $derived(sdkFile.status);
  const restart = $derived(restartNeeded(st));

  $effect(() => { if (!SDK_BUNDLED && !sdkFile.status) void refreshSdkFile(); });

  async function check() {
    await refreshSdkFile();
    if (sdkAvailable() && app.settings.inAppCalls) void initCalls();
  }
  async function remove() {
    await shutdownCalls();
    await removeSdkFile();
  }
</script>

{#if !SDK_BUNDLED}
  <section class="sdk" aria-labelledby="sdk-title">
    <span id="sdk-title" class="title">{t("cfg.sdk.title")}</span>
    <small class="muted">
      {t("cfg.sdk.intro")}
      <a href={SDK_DOCS_URL} onclick={(e) => { e.preventDefault(); void openExternal(SDK_DOCS_URL); }}>{t("cfg.sdk.howTo")}</a>
    </small>
    <div class="state" role="status">
      {#if sdkFile.checking && !st}
        {t("cfg.sdk.checking")}
      {:else if st?.valid}
        {t("cfg.sdk.installed", { version: st.version ?? "", size: formatBytes(st.size) })}
        {#if !st.tested}<small class="muted">{t("cfg.sdk.otherVersion")}</small>{/if}
        {#if restart}<small class="muted">{t("cfg.sdk.restart")}</small>{/if}
      {:else if st?.exists}
        <span class="bad">{t("cfg.sdk.notUsable")}</span> {st.problem}
      {:else}
        {t("cfg.sdk.notInstalled")}
      {/if}
      {#if sdkFile.error}<small class="bad">{sdkFile.error}</small>{/if}
    </div>
    {#if st}<small class="muted path">{st.path}</small>{/if}
    <div class="buttons">
      <button class="btn small" onclick={check} disabled={sdkFile.checking}>{t("cfg.sdk.checkAgain")}</button>
      <button class="btn small ghost" onclick={remove} disabled={sdkFile.checking || !st?.exists}>{t("common.remove")}</button>
    </div>
  </section>
{/if}

<style>
  .sdk { display: flex; flex-direction: column; gap: var(--s2); padding-top: var(--s3); border-top: 1px solid var(--border); }
  .title { font-weight: 500; }
  small { display: block; font-size: 12px; }
  .path { word-break: break-all; user-select: text; }
  .state { font-size: 13px; display: flex; flex-direction: column; gap: var(--s1); }
  .bad { color: var(--danger, #c0392b); }
  .buttons { display: flex; gap: var(--s2); }
</style>

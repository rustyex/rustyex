<script lang="ts">
  // The Webex SDK part of the settings. The default build loads an SDK file that the user installs.
  import { app } from "../state.svelte";
  import { formatBytes, openExternal } from "../util";
  import { SDK_BUNDLED, SDK_DOCS_URL, sdkAvailable } from "./availability";
  import { sdkFile } from "./sdkState.svelte";
  import { refreshSdkFile, removeSdkFile, restartNeeded } from "./sdkFile";
  import { initCalls, shutdownCalls } from "./service.svelte";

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
    <span id="sdk-title" class="title">Webex SDK</span>
    <small class="muted">
      The Webex SDK is Cisco code under Cisco terms. rustyex does not include it. You install it yourself.
      By installing it you accept the Cisco terms for it.
      <a href={SDK_DOCS_URL} onclick={(e) => { e.preventDefault(); void openExternal(SDK_DOCS_URL); }}>How to install the SDK</a>
    </small>
    <div class="state" role="status">
      {#if sdkFile.checking && !st}
        Checking the SDK file.
      {:else if st?.valid}
        Installed. Version {st.version}, {formatBytes(st.size)}.
        {#if !st.tested}<small class="muted">rustyex was tested with another version. Calls may not work.</small>{/if}
        {#if restart}<small class="muted">Restart rustyex to load the new file.</small>{/if}
      {:else if st?.exists}
        <span class="bad">The file is not usable.</span> {st.problem}
      {:else}
        Not installed. Calls open in the Webex app.
      {/if}
      {#if sdkFile.error}<small class="bad">{sdkFile.error}</small>{/if}
    </div>
    {#if st}<small class="muted path">{st.path}</small>{/if}
    <div class="buttons">
      <button class="btn small" onclick={check} disabled={sdkFile.checking}>Check again</button>
      <button class="btn small ghost" onclick={remove} disabled={sdkFile.checking || !st?.exists}>Remove</button>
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

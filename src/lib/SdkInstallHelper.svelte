<script lang="ts">
  // Helps the user put the Webex SDK file in place. It never downloads the SDK.
  import { api } from "./api";
  import { app, notify } from "./state.svelte";
  import { errText, openExternal } from "./util";
  import { isMac, OS } from "./platform";
  import { SDK_BUNDLED, SDK_DOCS_URL, sdkAvailable } from "./calls/availability";
  import { sdkFile } from "./calls/sdkState.svelte";
  import { refreshSdkFile } from "./calls/sdkFile";
  import { initCalls } from "./calls/service.svelte";
  import { SDK_FILE_NAME, sdkHelperVerdict } from "./sdkHelper";

  const st = $derived(sdkFile.status);
  const verdict = $derived(sdkHelperVerdict(st, sdkFile.checking, sdkFile.error));
  const folderLabel = isMac ? "Open in Finder" : OS === "windows" ? "Open in Explorer" : "Open the folder";

  $effect(() => { if (!SDK_BUNDLED && !sdkFile.status && !sdkFile.checking) void refreshSdkFile(); });

  async function openFolder() {
    try { await api.sdkOpenFolder(); } catch (e) { notify(errText(e)); }
  }

  async function check() {
    await refreshSdkFile();
    if (sdkAvailable() && app.settings.inAppCalls) void initCalls();
  }

  const guide = (e: MouseEvent) => { e.preventDefault(); void openExternal(SDK_DOCS_URL); };
</script>

{#if !SDK_BUNDLED}
  <section class="sdkhelp" aria-labelledby="sdkhelp-title">
    <h3 id="sdkhelp-title">Install the Webex SDK file</h3>
    <p class="muted">The SDK file turns on calls inside rustyex and more features synced with Webex. rustyex never downloads it. You fetch it from npm yourself and accept the Cisco terms for it. <a href={SDK_DOCS_URL} onclick={guide}>Open the install guide</a></p>
    <ol>
      <li>Get the file <code>umd/webex.min.js</code> from the npm package <code>webex</code>. rustyex was tested with version 3.13.1.</li>
      <li>
        Rename it to <code>{SDK_FILE_NAME}</code> and put it in this folder.
        {#if st}<code class="path">{st.dir}</code>{/if}
        <span class="act"><button class="btn small" onclick={openFolder}>{folderLabel}</button></span>
      </li>
      <li>
        Check the file after you placed it.
        <span class="act"><button class="btn small" onclick={check} disabled={sdkFile.checking}>Check the file</button></span>
      </li>
    </ol>
    <p class="verdict {verdict.tone}" role="status" aria-label="SDK file check">{verdict.text}</p>
  </section>
{/if}

<style>
  .sdkhelp { display: flex; flex-direction: column; gap: var(--s2); padding-bottom: var(--s3); border-bottom: 1px solid var(--border); }
  h3 { margin: 0; font-size: 14px; }
  p { margin: 0; font-size: 12px; }
  p a { color: var(--accent); }
  ol { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: var(--s2); font-size: 13px; }
  .act { display: flex; margin-top: var(--s1); }
  li::marker { color: var(--fg-muted); }
  code { font-size: 12px; }
  .path { display: block; margin-top: var(--s1); max-width: 100%; padding: 4px 6px; border-radius: 6px; background: var(--bg-sunken); word-break: break-all; user-select: text; }
  .verdict { font-size: 13px; font-weight: 500; min-height: 1.2em; }
  .verdict.ok { color: var(--ok); }
  .verdict.warn { color: var(--fg-muted); }
  .verdict.bad { color: var(--danger); }
</style>

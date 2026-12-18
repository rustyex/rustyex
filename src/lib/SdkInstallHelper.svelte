<script lang="ts">
  // Helps the user put the Webex SDK file in place. It never downloads the SDK.
  import { api } from "./api";
  import { app, copyText, notify } from "./state.svelte";
  import { errText, openExternal } from "./util";
  import { isMac, OS } from "./platform";
  import { SDK_BUNDLED, SDK_DOCS_URL, sdkAvailable } from "./calls/availability";
  import { sdkFile } from "./calls/sdkState.svelte";
  import { refreshSdkFile } from "./calls/sdkFile";
  import { initCalls } from "./calls/service.svelte";
  import { SDK_FILE_NAME, needsAutoCheck, sdkHelperVerdict, sdkInstallCommand } from "./sdkHelper";
  import { t } from "./i18n.svelte";

  const st = $derived(sdkFile.status);
  const verdict = $derived(sdkHelperVerdict(st, sdkFile.checking, sdkFile.error));
  const folderLabel = $derived(isMac ? t("cfg.helper.openFinder") : OS === "windows" ? t("cfg.helper.openExplorer") : t("cfg.helper.openFolder"));

  $effect(() => { if (needsAutoCheck(SDK_BUNDLED, sdkFile.status, sdkFile.checking, sdkFile.error)) void refreshSdkFile(); });

  async function openFolder() {
    try { await api.sdkOpenFolder(); } catch (e) { notify(errText(e)); }
  }

  async function check() {
    await refreshSdkFile();
    if (sdkAvailable() && app.settings.inAppCalls) void initCalls();
  }

  const command = $derived(st ? sdkInstallCommand(OS, st.dir) : "");
  const shellLabel = $derived(isMac ? t("cfg.helper.cmdMac") : OS === "windows" ? t("cfg.helper.cmdWindows") : t("cfg.helper.cmdLinux"));

  const guide = (e: MouseEvent) => { e.preventDefault(); void openExternal(SDK_DOCS_URL); };
</script>

{#if !SDK_BUNDLED}
  <section class="sdkhelp" aria-labelledby="sdkhelp-title">
    <h3 id="sdkhelp-title">{t("cfg.helper.title")}</h3>
    <p class="muted">{t("cfg.helper.intro")} <a href={SDK_DOCS_URL} onclick={guide}>{t("cfg.helper.guide")}</a></p>
    {#if command}
      <div class="cmd">
        <p>{shellLabel}</p>
        <pre><code>{command}</code></pre>
        <span class="act"><button class="btn small" onclick={() => void copyText(command)}>{t("cfg.helper.copy")}</button>
          <button class="btn small" onclick={check} disabled={sdkFile.checking}>{t("cfg.helper.check")}</button></span>
      </div>
      <p class="muted">{t("cfg.helper.manual")}</p>
    {/if}
    <ol>
      <li>{t("cfg.helper.step1a")} <code>umd/webex.min.js</code> {t("cfg.helper.step1b")} <code>webex</code>. {t("cfg.helper.step1c")}</li>
      <li>
        {t("cfg.helper.step2a")} <code>{SDK_FILE_NAME}</code> {t("cfg.helper.step2b")}
        {#if st}<code class="path">{st.dir}</code>{/if}
        <span class="act"><button class="btn small" onclick={openFolder}>{folderLabel}</button></span>
      </li>
      <li>
        {t("cfg.helper.step3")}
        <span class="act"><button class="btn small" onclick={check} disabled={sdkFile.checking}>{t("cfg.helper.check")}</button></span>
      </li>
    </ol>
    <p class="verdict {verdict.tone}" role="status" aria-label={t("cfg.helper.verdictLabel")}>{verdict.text}</p>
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
  .cmd { display: flex; flex-direction: column; gap: var(--s1); }
  .cmd p { font-size: 13px; }
  pre { margin: 0; padding: 8px 10px; border-radius: 6px; background: var(--bg-sunken); white-space: pre-wrap; word-break: break-all; user-select: text; }
  .act .btn + .btn { margin-left: var(--s1); }
  .verdict { font-size: 13px; font-weight: 500; min-height: 1.2em; }
  .verdict.ok { color: var(--ok); }
  .verdict.warn { color: var(--fg-muted); }
  .verdict.bad { color: var(--danger); }
</style>

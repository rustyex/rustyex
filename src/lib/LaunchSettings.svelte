<script lang="ts">
  import { api } from "./api";
  import { app, notify, updateSettings } from "./state.svelte";
  import { errText } from "./util";
  import { isMac } from "./platform";
  import { setSpotlightEnabled, spotlight, spotlightSupported } from "./state/spotlight.svelte";
  import { t } from "./i18n.svelte";

  // The system is the truth for launch at login. The switch reads it when the dialog opens.
  let autostart = $state(false);
  let busy = $state(false);
  $effect(() => {
    if (app.dialog === "settings") api.autostartStatus().then((v) => (autostart = v)).catch(() => {});
  });

  async function setAutostart(on: boolean) {
    busy = true;
    try { autostart = await api.setAutostart(on); } catch (e) { notify(errText(e)); }
    finally { busy = false; }
  }
</script>

<label class="check">
  <input type="checkbox" checked={autostart} disabled={busy} onchange={(e) => setAutostart(e.currentTarget.checked)} />
  <span>
    {t("launch.atLogin")}
    {#if isMac}
    <small class="muted">{t("launch.atLoginMac")}</small>
    {:else}
    <small class="muted">{t("launch.atLoginOther")}</small>
    {/if}
  </span>
</label>
<label class="check">
  <input type="checkbox" checked={app.settings.keepRunning !== false} onchange={(e) => updateSettings({ keepRunning: e.currentTarget.checked })} />
  <span>
    {t("launch.keep")}
    {#if isMac}
    <small class="muted">{t("launch.keepMac")}</small>
    {:else}
    <small class="muted">{t("launch.keepOther")}</small>
    {/if}
  </span>
</label>

{#if spotlightSupported}
<label class="check">
  <input type="checkbox" checked={spotlight.enabled} onchange={(e) => setSpotlightEnabled(e.currentTarget.checked)} />
  <span>
    {t("launch.spotlight")}
    <small class="muted">{t("launch.spotlightNote")}</small>
  </span>
</label>
{/if}

<style>
  .check { display: flex; align-items: flex-start; gap: var(--s3); cursor: pointer; }
  .check input { margin-top: 3px; width: 16px; height: 16px; accent-color: var(--accent); }
  small { display: block; font-size: 12px; }
</style>

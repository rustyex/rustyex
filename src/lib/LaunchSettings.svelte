<script lang="ts">
  import { api } from "./api";
  import { app, notify, updateSettings } from "./state.svelte";
  import { errText } from "./util";
  import { isMac } from "./platform";
  import { setSpotlightEnabled, spotlight, spotlightSupported } from "./state/spotlight.svelte";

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
    Open rustyex at login
    {#if isMac}
    <small class="muted">Starts rustyex when you log in to this Mac. You can also remove it in System Settings, General, Login Items.</small>
    {:else}
    <small class="muted">Starts rustyex when you log in to this computer.</small>
    {/if}
  </span>
</label>
<label class="check">
  <input type="checkbox" checked={app.settings.keepRunning !== false} onchange={(e) => updateSettings({ keepRunning: e.currentTarget.checked })} />
  <span>
    Keep running after the window closes
    {#if isMac}
    <small class="muted">The window hides and rustyex keeps running in the menu bar, so notifications still arrive. A click on the dock icon shows the window. Cmd+Q and Quit in the menu bar end the app.</small>
    {:else}
    <small class="muted">The window hides and rustyex keeps running in the tray, so notifications still arrive. Open rustyex in the tray menu shows the window. Quit rustyex in the tray menu ends the app.</small>
    {/if}
  </span>
</label>

{#if spotlightSupported}
<label class="check">
  <input type="checkbox" checked={spotlight.enabled} onchange={(e) => setSpotlightEnabled(e.currentTarget.checked)} />
  <span>
    Show spaces and people in Spotlight
    <small class="muted">Adds the names of your spaces and people to Spotlight. A click on a result opens it in rustyex. The index stays on this Mac and holds no message text. Logging out removes it.</small>
  </span>
</label>
{/if}

<style>
  .check { display: flex; align-items: flex-start; gap: var(--s3); cursor: pointer; }
  .check input { margin-top: 3px; width: 16px; height: 16px; accent-color: var(--accent); }
  small { display: block; font-size: 12px; }
</style>

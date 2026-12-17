<script lang="ts">
  import { api } from "./api";
  import { app, notify, updateSettings } from "./state.svelte";
  import { errText } from "./util";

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
    <small class="muted">Starts rustyex when you log in to this Mac. You can also remove it in System Settings, General, Login Items.</small>
  </span>
</label>
<label class="check">
  <input type="checkbox" checked={app.settings.keepRunning !== false} onchange={(e) => updateSettings({ keepRunning: e.currentTarget.checked })} />
  <span>
    Keep running after the window closes
    <small class="muted">The window hides and rustyex keeps running in the menu bar, so notifications still arrive. A click on the dock icon shows the window. Cmd+Q and Quit in the menu bar end the app.</small>
  </span>
</label>

<style>
  .check { display: flex; align-items: flex-start; gap: var(--s3); cursor: pointer; }
  .check input { margin-top: 3px; width: 16px; height: 16px; accent-color: var(--accent); }
  small { display: block; font-size: 12px; }
</style>

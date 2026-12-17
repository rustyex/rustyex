<script lang="ts">
  import { app, notify, updateSettings } from "./state.svelte";
  import Modal from "./Modal.svelte";
  import { api } from "./api";
  import type { AudioDevices } from "./api/audio";
  import { MAX_FONT, MIN_FONT, clampFont } from "./keymap";

  // fontSize and zoom are extra settings keys. A null font size follows the density.
  const ext = $derived(app.settings as typeof app.settings & { fontSize?: number | null; zoom?: number });
  const size = $derived(ext.fontSize ?? (app.settings.density === "compact" ? 13 : 14));
  const setSize = (n: number | null) => updateSettings({ fontSize: n === null ? null : clampFont(n) } as never);

  let devices: AudioDevices = $state({ inputs: [], outputs: [] });
  async function loadDevices() {
    try { devices = await api.listAudioDevices(); } catch { devices = { inputs: [], outputs: [] }; }
  }
  async function pickDevice(id: string, input: boolean) {
    try { await api.setDefaultAudioDevice(Number(id), input); } catch (e) { notify(String(e)); }
    await loadDevices();
  }
  $effect(() => { if (app.dialog === "settings") void loadDevices(); });
</script>

{#if app.dialog === "settings"}
  <Modal title="Settings" onclose={() => (app.dialog = null)}>
    <div class="row">
      <label for="set-theme">Theme</label>
      <select id="set-theme" value={app.settings.theme} onchange={(e) => updateSettings({ theme: e.currentTarget.value })}>
        <option value="system">Follow the system</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </div>
    <div class="row">
      <label for="set-palette">Color theme</label>
      <select id="set-palette" value={app.settings.palette ?? "copper"} onchange={(e) => updateSettings({ palette: e.currentTarget.value })}>
        <option value="copper">Copper</option>
        <option value="soft">Soft, lower contrast</option>
        <option value="midnight">Midnight, darker</option>
        <option value="catppuccin">Catppuccin, Latte and Mocha</option>
      </select>
    </div>
    <div class="row">
      <label for="set-density">Density</label>
      <select id="set-density" value={app.settings.density} onchange={(e) => updateSettings({ density: e.currentTarget.value })}>
        <option value="comfortable">Comfortable</option>
        <option value="compact">Compact</option>
      </select>
    </div>
    <div class="row">
      <label for="set-time">Time format</label>
      <select id="set-time" value={app.settings.timeFormat ?? "system"} onchange={(e) => updateSettings({ timeFormat: e.currentTarget.value })}>
        <option value="system">Follow the system</option>
        <option value="12h">12 hour, 2:05 PM</option>
        <option value="24h">24 hour, 14:05</option>
      </select>
    </div>
    <div class="row">
      <label for="set-size">Text size</label>
      <span class="slider">
        <input id="set-size" type="range" min={MIN_FONT} max={MAX_FONT} step="1" value={size} oninput={(e) => setSize(Number(e.currentTarget.value))} aria-valuetext="{size} px" />
        <output for="set-size">{size} px</output>
        <button class="btn small ghost" onclick={() => setSize(null)} disabled={ext.fontSize == null}>Reset</button>
      </span>
    </div>
    <label class="check">
      <input type="checkbox" checked={app.settings.sendOnEnter} onchange={(e) => updateSettings({ sendOnEnter: e.currentTarget.checked })} />
      <span>
        Send with Enter
        <small class="muted">Shift+Enter adds a line. When this is off, Cmd+Enter sends.</small>
      </span>
    </label>
    <label class="check">
      <input type="checkbox" checked={app.settings.notifications} onchange={(e) => updateSettings({ notifications: e.currentTarget.checked })} />
      <span>
        Desktop notifications
        <small class="muted">For new messages in spaces that are not muted.</small>
      </span>
    </label>
    <label class="check">
      <input type="checkbox" checked={app.settings.inAppCalls} onchange={(e) => updateSettings({ inAppCalls: e.currentTarget.checked })} />
      <span>
        Join meetings in rustex
        <small class="muted">Calls and meetings open inside the app. When this is off, they open in the browser.</small>
      </span>
    </label>
    <label class="check">
      <input type="checkbox" checked={app.settings.bridge} onchange={(e) => updateSettings({ bridge: e.currentTarget.checked })} />
      <span>
        Extended Webex features
        <small class="muted">Syncs read state with other Webex apps. Needs the call service. Turn off to use only the REST API.</small>
      </span>
    </label>
    <label class="check">
      <input type="checkbox" checked={app.settings.showThreadReplies} onchange={(e) => updateSettings({ showThreadReplies: e.currentTarget.checked })} />
      <span>
        Show thread replies in timeline
        <small class="muted">Replies also appear in the main timeline, with a line that opens the thread.</small>
      </span>
    </label>
    <div class="row">
      <label for="set-group">Group messages within</label>
      <select id="set-group" value={String(app.settings.groupMinutes)} onchange={(e) => updateSettings({ groupMinutes: Number(e.currentTarget.value) })}>
        <option value="2">2 minutes</option>
        <option value="5">5 minutes</option>
        <option value="10">10 minutes</option>
        <option value="30">30 minutes</option>
        <option value="0">Always</option>
      </select>
    </div>
    <div class="row">
      <label for="set-mic">Microphone</label>
      <select id="set-mic" value={devices.inputs.find((d) => d.isDefault)?.id ?? ""} onchange={(e) => pickDevice(e.currentTarget.value, true)}>
        {#each devices.inputs as d (d.id)}<option value={d.id}>{d.name}</option>{/each}
      </select>
    </div>
    <div class="row">
      <label for="set-speaker">Speaker</label>
      <select id="set-speaker" value={devices.outputs.find((d) => d.isDefault)?.id ?? ""} onchange={(e) => pickDevice(e.currentTarget.value, false)}>
        {#each devices.outputs as d (d.id)}<option value={d.id}>{d.name}</option>{/each}
      </select>
    </div>
    <small class="muted">rustex uses the macOS default devices. This changes them for all apps.</small>
    {#snippet footer()}
      <button class="btn primary" onclick={() => (app.dialog = null)}>Done</button>
    {/snippet}
  </Modal>
{/if}

<style>
  .row { display: flex; align-items: center; justify-content: space-between; gap: var(--s4); }
  .row label { font-weight: 500; }
  select { min-width: 180px; }
  .slider { display: flex; align-items: center; gap: var(--s2); }
  .slider input { padding: 0; width: 120px; accent-color: var(--accent); border: 0; background: none; }
  output { min-width: 40px; text-align: right; font-variant-numeric: tabular-nums; color: var(--fg-muted); }
  .check { display: flex; align-items: flex-start; gap: var(--s3); cursor: pointer; }
  .check input { margin-top: 3px; width: 16px; height: 16px; accent-color: var(--accent); }
  small { display: block; font-size: 12px; }
</style>

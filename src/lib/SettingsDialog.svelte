<script lang="ts">
  import { app, notify, updateSettings } from "./state.svelte";
  import Modal from "./Modal.svelte";
  import { api } from "./api";
  import type { AudioDevices } from "./api/audio";
  import { MAX_FONT, MIN_FONT, clampFont } from "./keymap";
  import { slidePill } from "./pill";
  import { openExternal } from "./util";
  import { settingsNav, type SettingsTab } from "./settingsTabs.svelte";
  import BackgroundPicker from "./calls/background/BackgroundPicker.svelte";
  import { SDK_DOCS_URL, inAppCallsAvailable } from "./calls/availability";
  import SdkSettings from "./calls/SdkSettings.svelte";
  import { undoDelay } from "./state/undoSend";

  // fontSize and zoom are extra settings keys. A null font size follows the density.
  const ext = $derived(app.settings as typeof app.settings & { fontSize?: number | null; zoom?: number; giphyApiKey?: string | null });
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
  const TABS: { id: SettingsTab; label: string }[] = [
    { id: "general", label: "General" },
    { id: "appearance", label: "Appearance" },
    { id: "notifications", label: "Notifications" },
    { id: "av", label: "Audio and video" },
    { id: "meetings", label: "Meetings" },
    { id: "messaging", label: "Messaging" },
    { id: "advanced", label: "Advanced" },
  ];
  const tabEls: Record<string, HTMLElement | undefined> = {};
  function tabKey(e: KeyboardEvent) {
    const i = TABS.findIndex((t) => t.id === settingsNav.tab);
    const wide = e.key === "ArrowDown" || e.key === "ArrowUp";
    const side = e.key === "ArrowLeft" || e.key === "ArrowRight";
    let n = i;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") n = (i + 1) % TABS.length;
    else if (wide || side) n = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") n = 0;
    else if (e.key === "End") n = TABS.length - 1;
    else return;
    e.preventDefault();
    settingsNav.tab = TABS[n].id;
    tabEls[TABS[n].id]?.focus();
  }
</script>

{#if app.dialog === "settings"}
  <Modal title="Settings" width={680} onclose={() => (app.dialog = null)}>
    <div class="layout">
      <div class="tabs" role="tablist" aria-orientation="vertical" aria-label="Settings groups" use:slidePill>
        {#each TABS as t (t.id)}
          <button
            class="tab"
            role="tab"
            id="settab-{t.id}"
            aria-selected={settingsNav.tab === t.id}
            aria-controls="setpanel"
            tabindex={settingsNav.tab === t.id ? 0 : -1}
            bind:this={tabEls[t.id]}
            onclick={() => (settingsNav.tab = t.id)}
            onkeydown={tabKey}
          >{t.label}</button>
        {/each}
      </div>
      <div class="panel" id="setpanel" role="tabpanel" aria-labelledby="settab-{settingsNav.tab}">
        {#if settingsNav.tab === "general"}
        <div class="row">
          <label for="set-time">Time format</label>
          <select id="set-time" value={app.settings.timeFormat ?? "system"} onchange={(e) => updateSettings({ timeFormat: e.currentTarget.value })}>
            <option value="system">Follow the system</option>
            <option value="12h">12 hour, 2:05 PM</option>
            <option value="24h">24 hour, 14:05</option>
          </select>
        </div>
        {/if}
        {#if settingsNav.tab === "appearance"}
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
          <label for="set-size">Text size</label>
          <span class="slider">
            <input id="set-size" type="range" min={MIN_FONT} max={MAX_FONT} step="1" value={size} oninput={(e) => setSize(Number(e.currentTarget.value))} aria-valuetext="{size} px" />
            <output for="set-size">{size} px</output>
            <button class="btn small ghost" onclick={() => setSize(null)} disabled={ext.fontSize == null}>Reset</button>
          </span>
        </div>
        {/if}
        {#if settingsNav.tab === "notifications"}
        <label class="check">
          <input type="checkbox" checked={app.settings.notifications} onchange={(e) => updateSettings({ notifications: e.currentTarget.checked })} />
          <span>
            Desktop notifications
            <small class="muted">For new messages in spaces that are not muted.</small>
          </span>
        </label>
        {/if}
        {#if settingsNav.tab === "av"}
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
        <small class="muted">rustyex uses the macOS default devices. This changes them for all apps.</small>
            {#if inAppCallsAvailable()}
            <div class="bgset">
              <span class="bglabel">Video background</span>
              <BackgroundPicker />
              <small class="muted">Used in every call. The Webex SDK effect loads its model from Cisco.</small>
            </div>
            {/if}

        {/if}
        {#if settingsNav.tab === "meetings"}
        <label class="check">
          <input type="checkbox" checked={inAppCallsAvailable() && app.settings.inAppCalls} disabled={!inAppCallsAvailable()} onchange={(e) => updateSettings({ inAppCalls: e.currentTarget.checked })} />
          <span>
            Join meetings in rustyex
            {#if inAppCallsAvailable()}
              <small class="muted">Calls and meetings open inside the app. When this is off, they open in the Webex app.</small>
            {:else}
              <small class="muted">Needs the Webex SDK. Calls and meetings open in the Webex app. Install the SDK below. <a href={SDK_DOCS_URL} onclick={(e) => { e.preventDefault(); void openExternal(SDK_DOCS_URL); }}>How to install the SDK</a></small>
            {/if}
          </span>
        </label>
        <SdkSettings />
        {/if}
        {#if settingsNav.tab === "messaging"}
        <label class="check">
          <input type="checkbox" checked={app.settings.sendOnEnter} onchange={(e) => updateSettings({ sendOnEnter: e.currentTarget.checked })} />
          <span>
            Send with Enter
            <small class="muted">Shift+Enter adds a line. When this is off, Cmd+Enter sends.</small>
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
          <label for="set-undo">Undo send delay</label>
          <select id="set-undo" value={String(undoDelay(app.settings.undoSendSeconds))} onchange={(e) => updateSettings({ undoSendSeconds: Number(e.currentTarget.value) })}>
            <option value="0">Off</option>
            <option value="3">3 seconds</option>
            <option value="5">5 seconds</option>
            <option value="10">10 seconds</option>
            <option value="30">30 seconds</option>
          </select>
        </div>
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
        <div class="row stack">
          <label for="set-giphy">GIPHY API key</label>
          <input id="set-giphy" type="password" autocomplete="off" spellcheck="false" placeholder="Paste a key" value={ext.giphyApiKey ?? ""} onchange={(e) => updateSettings({ giphyApiKey: e.currentTarget.value.trim() || null })} />
          <small class="muted">Turns on the GIF tab in the emoji picker. Search text goes to GIPHY. Get a free key at <a href="https://developers.giphy.com/" onclick={(e) => { e.preventDefault(); void openExternal("https://developers.giphy.com/"); }}>developers.giphy.com</a>.</small>
        </div>
        {/if}
        {#if settingsNav.tab === "advanced"}
        <div class="row stack">
          <label for="set-oauth-id">Webex integration client ID</label>
          <input id="set-oauth-id" autocomplete="off" spellcheck="false" placeholder="From developer.webex.com" value={app.settings.oauthClientId ?? ""} onchange={(e) => updateSettings({ oauthClientId: e.currentTarget.value.trim() || null })} />
          <small class="muted">Used by Log in with Webex. The login screen has a step by step guide. A change applies at the next login.</small>
        </div>
        <div class="row stack">
          <label for="set-oauth-secret">Client secret, optional</label>
          <input id="set-oauth-secret" type="password" autocomplete="off" spellcheck="false" placeholder={app.settings.oauthClientSecret ? "Saved" : "Only when Webex asks for it"} onchange={(e) => { const v = e.currentTarget.value.trim(); if (v) updateSettings({ oauthClientSecret: v }); e.currentTarget.value = ""; }} />
        </div>
        <label class="check">
          <input type="checkbox" checked={app.settings.bridge} onchange={(e) => updateSettings({ bridge: e.currentTarget.checked })} />
          <span>
            Extended Webex features
            <small class="muted">Syncs read state with other Webex apps. Needs the call service. Turn off to use only the REST API.</small>
          </span>
        </label>
        {/if}
      </div>
    </div>
    {#snippet footer()}
      <button class="btn primary" onclick={() => (app.dialog = null)}>Done</button>
    {/snippet}
  </Modal>
{/if}


<style>
  .layout { display: flex; gap: var(--s5); min-height: 340px; }
  .tabs { display: flex; flex-direction: column; gap: var(--s1); flex: none; width: 160px; align-self: flex-start; }
  .tab { text-align: left; padding: var(--s2) var(--s3); border-radius: var(--radius); color: var(--fg-muted); font-weight: 500; transition: color 0.12s; }
  .tab:hover { color: var(--fg); }
  .tab[aria-selected="true"] { color: var(--accent); }
  .tab:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .tabs :global(.pill-ind) { border-radius: var(--radius); background: var(--accent-soft); }
  .panel { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: var(--s3); }
  @media (max-width: 560px) {
    .layout { flex-direction: column; gap: var(--s3); }
    .tabs { flex-direction: row; width: auto; align-self: stretch; overflow-x: auto; }
    .tab { white-space: nowrap; }
  }
  .row { display: flex; align-items: center; justify-content: space-between; gap: var(--s4); }
  .row label { font-weight: 500; }
  .row.stack { flex-direction: column; align-items: stretch; gap: var(--s2); }
  select { width: 220px; max-width: 100%; }
  .slider { display: flex; align-items: center; gap: var(--s2); }
  .slider input { padding: 0; width: 120px; accent-color: var(--accent); border: 0; background: none; }
  output { min-width: 40px; text-align: right; font-variant-numeric: tabular-nums; color: var(--fg-muted); }
  .check { display: flex; align-items: flex-start; gap: var(--s3); cursor: pointer; }
  .check input { margin-top: 3px; width: 16px; height: 16px; accent-color: var(--accent); }
  small { display: block; font-size: 12px; }
  .bgset { display: flex; flex-direction: column; gap: var(--s2); }
  .bglabel { font-weight: 500; }
</style>

<script lang="ts">
  import { app, notify, updateSettings } from "./state.svelte";
  import Modal from "./Modal.svelte";
  import { api } from "./api";
  import type { AudioDevices } from "./api/audio";
  import { MAX_FONT, MIN_FONT, clampFont } from "./keymap";
  import { slidePill } from "./pill";
  import { openExternal } from "./util";
  import { settingsNav, type SettingsTab } from "./settingsTabs.svelte";
  import { device, i18n, setLanguage, t as tr, tn, type LanguagePref, type MessageKey } from "./i18n.svelte";

  const THEMES = [
    { id: "copper", label: "Copper" },
    { id: "soft", label: "Soft" },
    { id: "midnight", label: "Midnight" },
    { id: "catppuccin", label: "Catppuccin" },
    { id: "neon", label: "Neon" },
    { id: "aurora", label: "Aurora" },
    { id: "sunset", label: "Sunset" },
    { id: "graphite", label: "Graphite" },
  ];
  /** The note of a color theme. The theme names stay as they are. */
  const themeNote = (id: string) => tr(("theme.note." + id) as MessageKey);
  import BackgroundPicker from "./calls/background/BackgroundPicker.svelte";
  import { SDK_DOCS_URL, inAppCallsAvailable } from "./calls/availability";
  import { incomingWindowOn } from "./calls/incomingWindow";
  import SdkSettings from "./calls/SdkSettings.svelte";
  import LlmSettings from "./llm/LlmSettings.svelte";
  import { undoDelay } from "./state/undoSend";
  import RulesSettings from "./RulesSettings.svelte";
  import SnippetsSettings from "./SnippetsSettings.svelte";
  import { linkPreviews, setLinkPreviews, clearLinkPreviews } from "./state/linkPreviews.svelte";
  import HotkeyField from "./HotkeyField.svelte";
  import LaunchSettings from "./LaunchSettings.svelte";
  import VersionSettings from "./VersionSettings.svelte";
  import AttentionSettings from "./AttentionSettings.svelte";
  import RepairSettings from "./RepairSettings.svelte";
  import SdkStatusSettings from "./SdkStatusSettings.svelte";
  import SdkInstallHelper from "./SdkInstallHelper.svelte";
  import { openWelcome } from "./welcome.svelte";
  import McpSettings from "./McpSettings.svelte";
  import { DEFAULT_HOTKEY } from "./hotkey";
  import { isMac, keys } from "./platform";
  import { DAY_ORDER, quietConfigOf, toggleDay } from "./quietHours";
  import { errText } from "./util";

  // The window material needs macOS. The browser demo shows a preview unless ?platform= picks another system.
  const canVibrancy = isMac;
  const quiet = $derived(quietConfigOf(app.settings));
  const hotkey = $derived(app.settings.globalHotkey ?? DEFAULT_HOTKEY);
  /** Registers the shortcut first. Settings keep it only when macOS accepts it. */
  async function setHotkey(accelerator: string) {
    try {
      await api.setGlobalHotkey(accelerator);
      await updateSettings({ globalHotkey: accelerator });
    } catch (e) { notify(errText(e)); }
  }

  // fontSize and zoom are extra settings keys. A null font size follows the density.
  const ext = $derived(app.settings as typeof app.settings & { fontSize?: number | null; zoom?: number; giphyApiKey?: string | null });
  const size = $derived(ext.fontSize ?? (app.settings.density === "compact" ? 13 : 14));
  const setSize = (n: number | null) => updateSettings({ fontSize: n === null ? null : clampFont(n) } as never);

  let devices: AudioDevices = $state({ inputs: [], outputs: [], canSwitch: false });
  async function loadDevices() {
    try { devices = await api.listAudioDevices(); } catch { devices = { inputs: [], outputs: [], canSwitch: false }; }
  }
  async function pickDevice(id: string, input: boolean) {
    try { await api.setDefaultAudioDevice(Number(id), input); } catch (e) { notify(String(e)); }
    await loadDevices();
  }
  $effect(() => { if (app.dialog === "settings") void loadDevices(); });
  const TABS: { id: SettingsTab }[] = [
    { id: "general" },
    { id: "appearance" },
    { id: "notifications" },
    { id: "av" },
    { id: "meetings" },
    { id: "messaging" },
    { id: "integrations" },
    { id: "advanced" },
  ];
  const tabLabel = (id: SettingsTab) => tr(("set.tab." + id) as MessageKey);
  const tabEls = $state<Record<string, HTMLElement | undefined>>({});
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
  <Modal title={tr("set.title")} width={680} onclose={() => (app.dialog = null)}>
    <div class="layout">
      <div class="tabs" role="tablist" aria-orientation="vertical" aria-label={tr("set.groups")} use:slidePill>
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
          >{tabLabel(t.id)}</button>
        {/each}
      </div>
      <div class="panel" id="setpanel" role="tabpanel" aria-labelledby="settab-{settingsNav.tab}">
        {#if settingsNav.tab === "general"}
        <div class="row">
          <label for="set-lang">{tr("set.language")}</label>
          <select id="set-lang" value={i18n.pref} onchange={(e) => setLanguage(e.currentTarget.value as LanguagePref)}>
            <option value="system">{tr("set.langSystem")}</option>
            <option value="en">English</option>
            <option value="de">Deutsch</option>
          </select>
        </div>
        <small class="muted">{tr("set.langNote")}</small>
        <LaunchSettings />
        <div class="row">
          <label for="set-time">{tr("set.timeFormat")}</label>
          <select id="set-time" value={app.settings.timeFormat ?? "system"} onchange={(e) => updateSettings({ timeFormat: e.currentTarget.value })}>
            <option value="system">{tr("set.followSystem")}</option>
            <option value="12h">{tr("set.12h")}</option>
            <option value="24h">{tr("set.24h")}</option>
          </select>
        </div>
        <div class="row">
          <label for="set-hotkey">{tr("set.hotkey")}</label>
          <HotkeyField value={hotkey} fallback={DEFAULT_HOTKEY} onchange={setHotkey} />
        </div>
        <small class="muted">{tr("set.hotkeyNote")}</small>
        <div class="row">
          <span class="plabel">{tr("set.welcome")}</span>
          <button class="btn small" onclick={() => { app.dialog = null; openWelcome(); }}>{tr("set.welcomeAgain")}</button>
        </div>
        <small class="muted">{tr("set.welcomeNote")}</small>
        <VersionSettings />
        {/if}
        {#if settingsNav.tab === "appearance"}
        <div class="row">
          <label for="set-theme">{tr("set.theme")}</label>
          <select id="set-theme" value={app.settings.theme} onchange={(e) => updateSettings({ theme: e.currentTarget.value })}>
            <option value="system">{tr("set.followSystem")}</option>
            <option value="light">{tr("set.light")}</option>
            <option value="dark">{tr("set.dark")}</option>
          </select>
        </div>
        <div class="row stack">
          <span id="set-palette-label" class="plabel">{tr("set.colorTheme")}</span>
          <div class="swatches" role="radiogroup" aria-labelledby="set-palette-label">
            {#each THEMES as t (t.id)}
              <button type="button" role="radio" aria-checked={(app.settings.palette ?? "copper") === t.id} class="swatch-btn" class:on={(app.settings.palette ?? "copper") === t.id} title={themeNote(t.id)} onclick={() => updateSettings({ palette: t.id })}>
                <span class="swatch" data-palette={t.id} aria-hidden="true">
                  <span class="s-rail"></span><span class="s-side"></span>
                  <span class="s-main"><i class="s-a"></i><i class="s-b"></i><i class="s-c"></i></span>
                </span>
                <span class="s-name">{t.label}</span>
              </button>
            {/each}
          </div>
          <small class="muted">{tr("set.neonNote")}</small>
        </div>
        <div class="row">
          <label for="set-density">{tr("set.density")}</label>
          <select id="set-density" value={app.settings.density} onchange={(e) => updateSettings({ density: e.currentTarget.value })}>
            <option value="comfortable">{tr("set.comfortable")}</option>
            <option value="compact">{tr("set.compact")}</option>
          </select>
        </div>
        <div class="row">
          <label for="set-size">{tr("set.textSize")}</label>
          <span class="slider">
            <input id="set-size" type="range" min={MIN_FONT} max={MAX_FONT} step="1" value={size} oninput={(e) => setSize(Number(e.currentTarget.value))} aria-valuetext="{size} px" />
            <output for="set-size">{size} px</output>
            <button class="btn small ghost" onclick={() => setSize(null)} disabled={ext.fontSize == null}>{tr("set.reset")}</button>
          </span>
        </div>
        {#if canVibrancy}
        <label class="check">
          <input type="checkbox" checked={app.settings.windowVibrancy === true} onchange={(e) => updateSettings({ windowVibrancy: e.currentTarget.checked })} />
          <span>
            {tr("set.translucent")}
            <small class="muted">{tr("set.translucentNote")}</small>
          </span>
        </label>
        {/if}
        <label class="check">
          <input type="checkbox" checked={app.settings.reduceTransparency === true} onchange={(e) => updateSettings({ reduceTransparency: e.currentTarget.checked })} />
          <span>
            {tr("set.reduceTransparency")}
            <small class="muted">{tr("set.reduceNote")}</small>
          </span>
        </label>
        <label class="check">
          <input type="checkbox" checked={app.settings.systemAccent === true} onchange={(e) => updateSettings({ systemAccent: e.currentTarget.checked })} />
          <span>
            {tr("set.systemAccent")}
            <small class="muted">{tr("set.accentNote")}</small>
          </span>
        </label>
        {/if}
        {#if settingsNav.tab === "notifications"}
        <label class="check">
          <input type="checkbox" checked={app.settings.notifications} onchange={(e) => updateSettings({ notifications: e.currentTarget.checked })} />
          <span>
            {tr("set.desktopNotif")}
            <small class="muted">{tr("set.desktopNotifNote")}</small>
          </span>
        </label>
        <label class="check">
          <input type="checkbox" checked={quiet.enabled} onchange={(e) => updateSettings({ quietHoursEnabled: e.currentTarget.checked })} />
          <span>
            {tr("set.quietHours")}
            <small class="muted">{tr("set.quietNote", { device: device() })}</small>
          </span>
        </label>
        <div class="days" role="group" aria-label={tr("set.quietDays")}>
          {#each DAY_ORDER as d (d)}
            <button class="day" class:on={quiet.days.includes(d)} aria-pressed={quiet.days.includes(d)} disabled={!quiet.enabled} onclick={() => updateSettings({ quietDays: toggleDay(quiet.days, d) })}>{tr(("day.short." + d) as MessageKey)}</button>
          {/each}
        </div>
        <div class="row">
          <label for="set-quiet-start">{tr("set.from")}</label>
          <input id="set-quiet-start" class="time" type="time" value={quiet.start} disabled={!quiet.enabled} onchange={(e) => { if (e.currentTarget.value) updateSettings({ quietStart: e.currentTarget.value }); }} />
        </div>
        <div class="row">
          <label for="set-quiet-end">{tr("set.until")}</label>
          <input id="set-quiet-end" class="time" type="time" value={quiet.end} disabled={!quiet.enabled} onchange={(e) => { if (e.currentTarget.value) updateSettings({ quietEnd: e.currentTarget.value }); }} />
        </div>
        <small class="muted">{tr("set.overnight")}</small>
        <AttentionSettings />
        {/if}
        {#if settingsNav.tab === "av"}
        <div class="row">
          <label for="set-mic">{tr("set.mic")}</label>
          <select id="set-mic" disabled={!devices.canSwitch} value={devices.inputs.find((d) => d.isDefault)?.id ?? ""} onchange={(e) => pickDevice(e.currentTarget.value, true)}>
            {#each devices.inputs as d (d.id)}<option value={d.id}>{d.name}</option>{/each}
          </select>
        </div>
        <div class="row">
          <label for="set-speaker">{tr("set.speaker")}</label>
          <select id="set-speaker" disabled={!devices.canSwitch} value={devices.outputs.find((d) => d.isDefault)?.id ?? ""} onchange={(e) => pickDevice(e.currentTarget.value, false)}>
            {#each devices.outputs as d (d.id)}<option value={d.id}>{d.name}</option>{/each}
          </select>
        </div>
        {#if devices.canSwitch}
        <small class="muted">{tr("set.devicesMac")}</small>
        {:else}
        <small class="muted">{tr("set.devicesSystem")}</small>
        {/if}
            {#if inAppCallsAvailable()}
            <div class="bgset">
              <span class="bglabel">{tr("set.videoBg")}</span>
              <BackgroundPicker />
              <small class="muted">{tr("set.videoBgNote")}</small>
            </div>
            <label class="check">
              <input type="checkbox" checked={app.settings.callRingback !== false} onchange={(e) => updateSettings({ callRingback: e.currentTarget.checked })} />
              <span>
                {tr("set.ringback")}
                <small class="muted">{tr("set.ringbackNote")}</small>
              </span>
            </label>
            <label class="check">
              <input type="checkbox" checked={incomingWindowOn(app.settings)} onchange={(e) => updateSettings({ incomingWindow: e.currentTarget.checked })} />
              <span>
                {tr("set.incomingWindow")}
                <small class="muted">{tr("set.incomingWindowNote")}</small>
              </span>
            </label>
            {/if}

        {/if}
        {#if settingsNav.tab === "meetings"}
        <label class="check">
          <input type="checkbox" checked={inAppCallsAvailable() && app.settings.inAppCalls} disabled={!inAppCallsAvailable()} onchange={(e) => updateSettings({ inAppCalls: e.currentTarget.checked })} />
          <span>
            {tr("set.joinInApp")}
            {#if inAppCallsAvailable()}
              <small class="muted">{tr("set.joinInAppNote")}</small>
            {:else}
              <small class="muted">{tr("set.needsSdk")} <a href={SDK_DOCS_URL} onclick={(e) => { e.preventDefault(); void openExternal(SDK_DOCS_URL); }}>{tr("set.howSdk")}</a></small>
            {/if}
          </span>
        </label>
        <SdkSettings />
        {/if}
        {#if settingsNav.tab === "messaging"}
        <label class="check">
          <input type="checkbox" checked={app.settings.sendOnEnter} onchange={(e) => updateSettings({ sendOnEnter: e.currentTarget.checked })} />
          <span>
            {tr("set.sendEnter")}
            <small class="muted">{tr("set.sendEnterNote", { keys: keys("Mod+Enter") })}</small>
          </span>
        </label>
        <label class="check">
          <input type="checkbox" checked={app.settings.showThreadReplies} onchange={(e) => updateSettings({ showThreadReplies: e.currentTarget.checked })} />
          <span>
            {tr("set.threadReplies")}
            <small class="muted">{tr("set.threadRepliesNote")}</small>
          </span>
        </label>
        <div class="row">
          <label for="set-undo">{tr("set.undoDelay")}</label>
          <select id="set-undo" value={String(undoDelay(app.settings.undoSendSeconds))} onchange={(e) => updateSettings({ undoSendSeconds: Number(e.currentTarget.value) })}>
            <option value="0">{tr("set.off")}</option>
            {#each [3, 5, 10, 30] as n (n)}<option value={String(n)}>{tn("set.seconds", n)}</option>{/each}
          </select>
        </div>
        <div class="row">
          <label for="set-group">{tr("set.groupWithin")}</label>
          <select id="set-group" value={String(app.settings.groupMinutes)} onchange={(e) => updateSettings({ groupMinutes: Number(e.currentTarget.value) })}>
            {#each [2, 5, 10, 30] as n (n)}<option value={String(n)}>{tn("set.minutes", n)}</option>{/each}
            <option value="0">{tr("set.always")}</option>
          </select>
        </div>
        <label class="check">
          <input type="checkbox" checked={linkPreviews.enabled} onchange={(e) => { setLinkPreviews(e.currentTarget.checked); if (!e.currentTarget.checked) clearLinkPreviews(); }} />
          <span>
            {tr("set.linkPreviews")}
            <small class="muted">{tr("set.linkPreviewsNote", { device: device() })}</small>
          </span>
        </label>
        <div class="row stack">
          <label for="set-giphy">{tr("set.giphy")}</label>
          <input id="set-giphy" type="password" autocomplete="off" spellcheck="false" placeholder={tr("set.pasteKey")} value={ext.giphyApiKey ?? ""} onchange={(e) => updateSettings({ giphyApiKey: e.currentTarget.value.trim() || null })} />
          <small class="muted">{tr("set.giphyNote")} <a href="https://developers.giphy.com/" onclick={(e) => { e.preventDefault(); void openExternal("https://developers.giphy.com/"); }}>developers.giphy.com</a>.</small>
        </div>
        <RulesSettings />
        <SnippetsSettings />
        {/if}
        {#if settingsNav.tab === "integrations"}
        <McpSettings />
        {/if}
        {#if settingsNav.tab === "advanced"}
        <LlmSettings />
        <RepairSettings />
        <SdkStatusSettings />
        <SdkInstallHelper />
        <div class="row stack">
          <label for="set-oauth-id">{tr("set.clientId")}</label>
          <input id="set-oauth-id" autocomplete="off" spellcheck="false" placeholder={tr("set.clientIdPh")} value={app.settings.oauthClientId ?? ""} onchange={(e) => updateSettings({ oauthClientId: e.currentTarget.value.trim() || null })} />
          <small class="muted">{tr("set.clientIdNote")}</small>
        </div>
        <div class="row stack">
          <label for="set-oauth-secret">{tr("set.secret")}</label>
          <input id="set-oauth-secret" type="password" autocomplete="off" spellcheck="false" placeholder={app.settings.oauthClientSecret ? tr("set.secretSaved") : tr("set.secretPh")} onchange={(e) => { const v = e.currentTarget.value.trim(); if (v) updateSettings({ oauthClientSecret: v }); e.currentTarget.value = ""; }} />
          <small class="muted">{tr("set.secretNote")}</small>
        </div>
        <label class="check">
          <input type="checkbox" checked={app.settings.bridge} onchange={(e) => updateSettings({ bridge: e.currentTarget.checked })} />
          <span>
            {tr("set.bridge")}
            <small class="muted">{tr("set.bridgeNote")}</small>
          </span>
        </label>
        {/if}
      </div>
    </div>
    {#snippet footer()}
      <button class="btn primary" onclick={() => (app.dialog = null)}>{tr("common.done")}</button>
    {/snippet}
  </Modal>
{/if}


<style>
  /* The dialog keeps one size for every tab. A long tab scrolls inside the panel. */
  .layout { display: flex; gap: var(--s5); height: min(520px, calc(100vh - 180px)); }
  .tabs { display: flex; flex-direction: column; gap: var(--s1); flex: none; width: 160px; align-self: flex-start; }
  .tab { text-align: left; padding: var(--s2) var(--s3); border-radius: var(--radius); color: var(--fg-muted); font-weight: 500; transition: color 0.12s; }
  .tab:hover { color: var(--fg); }
  .tab[aria-selected="true"] { color: var(--accent); }
  .tab:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .tabs :global(.pill-ind) { border-radius: var(--radius); background: var(--accent-soft); }
  .panel { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: var(--s3); overflow-y: auto; overscroll-behavior: contain; padding-right: var(--s1); scrollbar-gutter: stable; }
  @media (max-width: 560px) {
    .layout { flex-direction: column; gap: var(--s3); }
    .tabs { flex-direction: row; width: auto; align-self: stretch; overflow-x: auto; }
    .tab { white-space: nowrap; }
  }
  .row { display: flex; align-items: center; justify-content: space-between; gap: var(--s4); }
  .row label { font-weight: 500; }
  .row.stack { flex-direction: column; align-items: stretch; gap: var(--s2); }
  select { width: 220px; max-width: 100%; }
  input[type="range"] { min-height: 24px; }
  .plabel { font-weight: 500; }
  .swatches { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--s3); }
  .swatch-btn { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 6px; border-radius: var(--radius-lg); color: var(--fg-muted); font-size: 12px; font-weight: 500; transition: background 0.12s, color 0.12s; }
  .swatch-btn:hover { background: var(--bg-hover); color: var(--fg); }
  .swatch-btn.on { color: var(--fg); background: var(--accent-soft); }
  /* The swatch takes its colors from the theme block of its own data-palette value. */
  .swatch { display: flex; width: 100%; max-width: 84px; height: 48px; border-radius: 10px; overflow: hidden; background: var(--bg); box-shadow: inset 0 0 0 1px var(--border-strong); }
  .s-rail { width: 9px; background: var(--bg-rail); }
  .s-side { width: 20px; background: var(--bg-side); }
  .s-main { flex: 1; display: flex; flex-direction: column; gap: 4px; padding: 7px 6px; background: var(--bg); }
  .s-main i { display: block; height: 5px; border-radius: 3px; }
  .s-a { width: 75%; background: var(--fg); opacity: 0.6; }
  .s-b { width: 50%; background: var(--fg-muted); opacity: 0.55; }
  .s-c { width: 42%; height: 8px !important; margin-top: auto; border-radius: 4px !important; background: var(--accent); }
  .slider { display: flex; align-items: center; gap: var(--s2); }
  .slider input { padding: 0; width: 120px; accent-color: var(--accent); border: 0; background: none; }
  output { min-width: 40px; text-align: right; font-variant-numeric: tabular-nums; color: var(--fg-muted); }
  .check { display: flex; align-items: flex-start; gap: var(--s3); cursor: pointer; }
  .check input { margin-top: 3px; width: 16px; height: 16px; accent-color: var(--accent); }
  small { display: block; font-size: 12px; }
  .days { display: flex; flex-wrap: wrap; gap: var(--s1); }
  .day { padding: 4px 10px; border-radius: var(--radius); border: 1px solid var(--border); color: var(--fg-muted); font-size: 12px; font-weight: 500; }
  .day.on { background: var(--accent-soft); color: var(--accent); border-color: var(--accent); }
  .day:disabled { opacity: 0.5; }
  .time { width: 120px; }
  .bgset { display: flex; flex-direction: column; gap: var(--s2); }
  .bglabel { font-weight: 500; }
</style>

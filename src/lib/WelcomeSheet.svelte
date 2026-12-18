<script lang="ts">
  // A short welcome after the first login. Three steps. It shows once. Settings, General shows it again.
  import Modal from "./Modal.svelte";
  import { app } from "./state.svelte";
  import { openSettings, type SettingsTab } from "./settingsTabs.svelte";
  import { closeWelcome, welcomeSheet } from "./welcome.svelte";
  import { SDK_BUNDLED, SDK_DOCS_URL } from "./calls/availability";
  import { DEFAULT_HOTKEY, hotkeySymbols } from "./hotkey";
  import { DEVICE } from "./platform";
  import { openExternal } from "./util";

  const hotkey = $derived(hotkeySymbols(app.settings.globalHotkey ?? DEFAULT_HOTKEY));

  /** Closes the sheet first, because both dialogs sit on the same layer. */
  function toSettings(tab: SettingsTab) {
    closeWelcome();
    openSettings(app, tab);
  }
</script>

{#if welcomeSheet.open}
  <Modal title="Welcome to rustyex" width={520} onclose={closeWelcome}>
    <ol class="steps">
      <li>
        <h3>Your Webex in a fast desktop app</h3>
        <p>rustyex shows your Webex spaces, direct messages, meetings and calls. It keeps a local cache on this {DEVICE}, so spaces open fast and search covers your whole history.</p>
      </li>
      <li>
        <h3>Optional. The Webex SDK file</h3>
        {#if SDK_BUNDLED}
          <p>This build has the Webex SDK inside. Calls run in rustyex and more features sync with Webex.</p>
        {:else}
          <p>Without it, calls open in the Webex app. With it, calls run in rustyex and reactions, read markers and favorites sync with Webex. rustyex never downloads the file. You add it yourself.</p>
          <div class="acts">
            <button class="btn small" onclick={() => void openExternal(SDK_DOCS_URL)}>Open the install guide</button>
            <button class="btn small ghost" onclick={() => toSettings("advanced")}>Open the SDK helper</button>
          </div>
        {/if}
      </li>
      <li>
        <h3>The global shortcut</h3>
        {#if hotkey}
          <p>Press <kbd>{hotkey}</kbd> in any app. rustyex comes to the front and opens the command palette.</p>
        {:else}
          <p>The global shortcut is off. Turn it on to reach rustyex from any app.</p>
        {/if}
        <div class="acts">
          <button class="btn small ghost" onclick={() => toSettings("general")}>Change the shortcut</button>
        </div>
      </li>
    </ol>
    {#snippet footer()}
      <button class="btn primary" data-autofocus onclick={closeWelcome}>Get started</button>
    {/snippet}
  </Modal>
{/if}

<style>
  .steps { margin: 0; padding: 0; list-style: none; counter-reset: step; display: flex; flex-direction: column; gap: var(--s4); }
  .steps li { position: relative; padding-left: 36px; counter-increment: step; }
  .steps li::before { content: counter(step); position: absolute; left: 0; top: 0; width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; background: var(--accent-soft); color: var(--accent); font-size: 12px; font-weight: 650; }
  h3 { margin: 2px 0 4px; font-size: 14px; }
  p { margin: 0; font-size: 13px; color: var(--fg-muted); }
  .acts { display: flex; flex-wrap: wrap; gap: var(--s2); margin-top: var(--s2); }
  kbd { font-family: inherit; font-size: 12px; padding: 1px 6px; border-radius: 4px; border: 1px solid var(--border); background: var(--bg-sunken); color: var(--fg); }
</style>

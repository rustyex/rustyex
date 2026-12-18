<script lang="ts">
  // A short welcome after the first login. Three steps. It shows once. Settings, General shows it again.
  import Modal from "./Modal.svelte";
  import { app } from "./state.svelte";
  import { openSettings, type SettingsTab } from "./settingsTabs.svelte";
  import { closeWelcome, welcomeSheet } from "./welcome.svelte";
  import { SDK_BUNDLED, SDK_DOCS_URL } from "./calls/availability";
  import { DEFAULT_HOTKEY, hotkeySymbols } from "./hotkey";
  import { DEVICE } from "./platform";
  import { i18n, t } from "./i18n.svelte";
  import { openExternal } from "./util";

  const hotkey = $derived(hotkeySymbols(app.settings.globalHotkey ?? DEFAULT_HOTKEY));

  /** The device word. German capitalizes the noun. */
  const device = $derived(i18n.locale === "de" && DEVICE !== "Mac" ? "Computer" : DEVICE);
  /** The sentence around the shortcut, so the key sits in a kbd element. */
  const keyParts = $derived(t("session.welcome.s3.on", { keys: "\x01" }).split("\x01"));
  const keysBefore = $derived(keyParts[0] ?? "");
  const keysAfter = $derived(keyParts[1] ?? "");
  /** Closes the sheet first, because both dialogs sit on the same layer. */
  function toSettings(tab: SettingsTab) {
    closeWelcome();
    openSettings(app, tab);
  }
</script>

{#if welcomeSheet.open}
  <Modal title={t("session.welcome.title")} width={520} onclose={closeWelcome}>
    <ol class="steps">
      <li>
        <h3>{t("session.welcome.s1.title")}</h3>
        <p>{t("session.welcome.s1.body", { device })}</p>
      </li>
      <li>
        <h3>{t("session.welcome.s2.title")}</h3>
        {#if SDK_BUNDLED}
          <p>{t("session.welcome.s2.bundled")}</p>
        {:else}
          <p>{t("session.welcome.s2.body")}</p>
          <div class="acts">
            <button class="btn small" onclick={() => void openExternal(SDK_DOCS_URL)}>{t("session.welcome.s2.guide")}</button>
            <button class="btn small ghost" onclick={() => toSettings("advanced")}>{t("session.welcome.s2.helper")}</button>
          </div>
        {/if}
      </li>
      <li>
        <h3>{t("session.welcome.s3.title")}</h3>
        {#if hotkey}
          <p>{keysBefore}<kbd>{hotkey}</kbd>{keysAfter}</p>
        {:else}
          <p>{t("session.welcome.s3.off")}</p>
        {/if}
        <div class="acts">
          <button class="btn small ghost" onclick={() => toSettings("general")}>{t("session.welcome.s3.change")}</button>
        </div>
      </li>
    </ol>
    {#snippet footer()}
      <button class="btn primary" data-autofocus onclick={closeWelcome}>{t("session.welcome.start")}</button>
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

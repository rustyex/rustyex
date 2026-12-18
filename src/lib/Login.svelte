<script lang="ts">
  import { onMount } from "svelte";
  import { api } from "./api";
  import { app, init, login } from "./state.svelte";
  import { errText, openExternal } from "./util";
  let token = $state("");
  let hasClientId = $state(false);
  let showToken = $state(false);
  let waiting = $state(false);
  let oauthError = $state("");
  let setupOpen = $state(false);
  let clientId = $state("");
  let clientSecret = $state("");
  /** True when the settings report a saved client secret. The secret itself never reaches the UI. */
  let secretSaved = $state(false);
  let setupError = $state("");
  const REDIRECTS = ["http://127.0.0.1:47821/callback", "http://127.0.0.1:47822/callback", "http://127.0.0.1:47823/callback"];
  /** The step by step guide for the first login in the README. */
  const GUIDE_URL = "https://github.com/rustyex/rustyex#first-login";
  const SCOPES = "spark:all spark:kms meeting:schedules_read meeting:schedules_write meeting:preferences_read meeting:recordings_read";
  /** Optional scopes. Webex rejects a login that asks for a scope the integration lacks, so each one is off by default. */
  const OPTIONAL = [
    { scope: "meeting:transcripts_read", label: "Webex transcripts of past meetings" },
    { scope: "meeting:summaries_read", label: "Webex AI summaries of past meetings" },
  ];
  let optional = $state<string[]>([]);

  onMount(() => {
    api.getSettings().then((s) => {
      clientId = s.oauthClientId?.trim() ?? "";
      hasClientId = !!clientId;
      secretSaved = !!s.oauthClientSecret;
      optional = s.oauthOptionalScopes ?? [];
      // A new user has no integration yet, so the guide starts open.
      if (!hasClientId) setupOpen = true;
    }).catch(() => {});
  });

  /** Saves the client id and the secret of my own Webex integration. A saved secret stays when the field is empty. */
  async function saveSetup(e: SubmitEvent) {
    e.preventDefault();
    setupError = "";
    try {
      const s = await api.getSettings();
      const secret = clientSecret.trim();
      if (!clientId.trim()) { setupError = "Paste the client ID of your integration."; return; }
      if (!secret && !s.oauthClientSecret) { setupError = "Paste the client secret. Webex needs it for the login."; return; }
      await api.saveSettings({ ...s, oauthClientId: clientId.trim() || null, oauthClientSecret: secret || s.oauthClientSecret || null, oauthOptionalScopes: optional });
      clientSecret = "";
      secretSaved = true;
      hasClientId = !!clientId.trim();
      setupOpen = false;
    } catch (err) {
      setupError = errText(err);
    }
  }

  const copy = (t: string) => void navigator.clipboard?.writeText(t);
  const ext = (url: string) => (e: MouseEvent) => { e.preventDefault(); void openExternal(url); };

  function submit(e: SubmitEvent) {
    e.preventDefault();
    if (token.trim()) void login(token);
  }

  async function loginWebex() {
    oauthError = "";
    waiting = true;
    try {
      await api.loginOauth();
      await init();
    } catch (e) {
      oauthError = errText(e);
    } finally {
      waiting = false;
    }
  }

  function cancel() {
    void api.cancelLogin();
  }

  const tokenForm = $derived(!hasClientId || showToken);
</script>

<main class="login">
  <form onsubmit={submit}>
    <h1>rustyex</h1>
    <p class="muted">An open source Webex chat client.</p>
    {#if !hasClientId}
      <p class="help">Log in with Webex needs your own Webex integration. It gives you a client ID and a client secret. Follow the steps below, or sign in with a personal access token. <a href={GUIDE_URL} onclick={ext(GUIDE_URL)}>Guide in the README</a></p>
    {:else if !secretSaved}
      <p class="help">The client secret is missing. Add it in the setup below, because Webex refuses the login without it.</p>
    {/if}

    {#if hasClientId}
      {#if waiting}
        <p role="status">Waiting for the browser...</p>
        <button class="btn" type="button" onclick={cancel}>Cancel</button>
      {:else}
        <button class="btn primary" type="button" onclick={loginWebex} disabled={app.loggingIn}>Log in with Webex</button>
      {/if}
      {#if oauthError}<p class="error" role="alert">{oauthError}</p>{/if}
      {#if !showToken && !waiting}
        <button class="link" type="button" onclick={() => (showToken = true)}>Use an access token</button>
      {/if}
    {/if}

    {#if tokenForm && !waiting}
      <label for="token">Personal access token</label>
      <input id="token" type="password" autocomplete="off" spellcheck="false" bind:value={token} placeholder="Paste your token" aria-describedby="token-help" />
      <p id="token-help" class="help">
        You can copy a token from
        <a href="https://developer.webex.com/docs/getting-started" onclick={(e) => { e.preventDefault(); void openExternal("https://developer.webex.com/docs/getting-started"); }}>developer.webex.com/docs/getting-started</a>.
        Personal tokens expire after about 12 hours.
      </p>
      {#if app.loginError}<p class="error" role="alert">{app.loginError}</p>{/if}
      <button class="btn primary" type="submit" disabled={!token.trim() || app.loggingIn}>{app.loggingIn ? "Signing in..." : "Sign in"}</button>
    {/if}
  </form>

  <section class="setup">
    <button class="link" type="button" aria-expanded={setupOpen} onclick={() => (setupOpen = !setupOpen)}>{hasClientId ? "Change the Webex integration" : "Set up login with Webex"}</button>
    {#if setupOpen}
      <form onsubmit={saveSetup}>
        <ol class="help">
          <li>Open <a href="https://developer.webex.com/my-apps/new/integration" onclick={ext("https://developer.webex.com/my-apps/new/integration")}>developer.webex.com</a> and create a new integration. Any name and icon work.</li>
          <li>Add these redirect URIs.
            {#each REDIRECTS as r (r)}<code class="copy"><span>{r}</span><button class="link" type="button" onclick={() => copy(r)}>Copy</button></code>{/each}
          </li>
          <li>Select these scopes. <code class="copy"><span>{SCOPES}</span><button class="link" type="button" onclick={() => copy(SCOPES)}>Copy</button></code></li>
          <li>Optional. Add these scopes to the integration, then tick them below.
            {#each OPTIONAL as o (o.scope)}
              <label class="opt"><input type="checkbox" checked={optional.includes(o.scope)} onchange={(e) => (optional = e.currentTarget.checked ? [...optional, o.scope] : optional.filter((x) => x !== o.scope))} /><code>{o.scope}</code> {o.label}</label>
            {/each}
            Log in again after you change them.
          </li>
          <li>Save the integration. Webex then shows the client ID and the client secret. Copy both.</li>
          <li>Paste both values here and select Save. Then select Log in with Webex.</li>
        </ol>
        <p class="help">The <a href={GUIDE_URL} onclick={ext(GUIDE_URL)}>README</a> has the same steps.</p>
        <label for="cid">Client ID</label>
        <input id="cid" autocomplete="off" spellcheck="false" bind:value={clientId} />
        <label for="csec">Client secret</label>
        <input id="csec" type="password" autocomplete="off" spellcheck="false" bind:value={clientSecret} placeholder={secretSaved ? "Saved. Paste a new one to replace it." : "Paste the client secret"} aria-describedby="csec-help" />
        <p id="csec-help" class="help">Webex needs the secret for the login. rustyex keeps it like your Webex login, in the keychain of a release build.</p>
        {#if setupError}<p class="error" role="alert">{setupError}</p>{/if}
        <button class="btn primary" type="submit">Save</button>
      </form>
    {/if}
  </section>
</main>

<style>
  .login { height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; overflow-y: auto; padding: 24px 0; background: var(--bg-side); }
  .setup { width: min(380px, 90vw); display: flex; flex-direction: column; gap: 8px; }
  ol.help { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 6px; }
  .copy { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 3px; padding: 4px 6px; border-radius: 6px; background: var(--bg-sunken); font-size: 12px; word-break: break-all; }
  .copy .link { flex: none; font-size: 12px; }
  form { width: min(380px, 90vw); display: flex; flex-direction: column; gap: 8px; padding: 28px; background: var(--bg-elev); border: 1px solid var(--border); border-radius: 10px; }
  h1 { margin: 0; font-size: 22px; letter-spacing: -0.02em; }
  p { margin: 0 0 6px; }
  label { font-weight: 600; margin-top: 8px; }
  label.opt { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px; margin-top: 4px; font-weight: 400; }
  label.opt input { margin: 0; }
  .help { font-size: 12px; color: var(--fg-muted); }
  .help a { color: var(--accent); }
  .error { color: var(--danger); }
  .btn { justify-content: center; margin-top: 6px; padding: 8px 10px; }
  .link { background: none; border: 0; padding: 4px 0; color: var(--accent); cursor: pointer; text-align: left; font: inherit; }
</style>

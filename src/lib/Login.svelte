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

  onMount(() => {
    api.getSettings().then((s) => { hasClientId = !!s.oauthClientId?.trim(); }).catch(() => {});
  });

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
    <h1>rustex</h1>
    <p class="muted">An open source Webex chat client.</p>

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
</main>

<style>
  .login { height: 100%; display: grid; place-items: center; background: var(--bg-side); }
  form { width: min(380px, 90vw); display: flex; flex-direction: column; gap: 8px; padding: 28px; background: var(--bg-elev); border: 1px solid var(--border); border-radius: 10px; }
  h1 { margin: 0; font-size: 22px; letter-spacing: -0.02em; }
  p { margin: 0 0 6px; }
  label { font-weight: 600; margin-top: 8px; }
  .help { font-size: 12px; color: var(--fg-muted); }
  .help a { color: var(--accent); }
  .error { color: var(--danger); }
  .btn { justify-content: center; margin-top: 6px; padding: 8px 10px; }
  .link { background: none; border: 0; padding: 4px 0; color: var(--accent); cursor: pointer; text-align: left; font: inherit; }
</style>

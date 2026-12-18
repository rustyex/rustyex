<script lang="ts">
  import { app, logout } from "./state.svelte";
  import { health } from "./state/health.svelte";
  import { sessionBanner } from "./sessionHealth";

  const info = $derived(sessionBanner(health.v));
  let busy = $state(false);
  async function login() {
    busy = true;
    try { await logout(); } finally { busy = false; app.sessionEnded = false; }
  }
</script>

{#if info}
  <div class="banner {info.tone}" role="alert">
    <span class="dot" aria-hidden="true"></span>
    <span class="text">{info.text}</span>
    <button class="btn" onclick={login} disabled={busy}>{info.button}</button>
  </div>
{/if}

<style>
  .banner { display: flex; align-items: center; justify-content: center; gap: var(--s3); flex: none; padding: 5px var(--s3); font-size: 12px; font-weight: 550; background: color-mix(in srgb, var(--warn) 16%, var(--bg)); color: var(--fg); border-bottom: 1px solid color-mix(in srgb, var(--warn) 45%, var(--border)); animation: slide 0.16s ease-out; }
  .banner.error { background: color-mix(in srgb, var(--danger) 14%, var(--bg)); border-bottom-color: color-mix(in srgb, var(--danger) 45%, var(--border)); }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--warn); flex: none; }
  .error .dot { background: var(--danger); }
  .text { min-width: 0; }
  @keyframes slide { from { opacity: 0; transform: translateY(-4px); } }
  @media (prefers-reduced-motion: reduce) { .banner { animation: none; } }
</style>

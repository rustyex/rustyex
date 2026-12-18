<script lang="ts">
  import { app } from "./state.svelte";
  import { t } from "./i18n.svelte";
</script>

{#if app.conn === "offline"}
  <div class="offline" role="status" aria-live="polite">
    <span class="dot" aria-hidden="true"></span>
    {t("session.offline")}
  </div>
{/if}

<style>
  .offline { display: flex; align-items: center; justify-content: center; gap: var(--s2); flex: none; padding: 5px var(--s3); font-size: 12px; font-weight: 550; background: color-mix(in srgb, var(--warn) 16%, var(--bg)); color: var(--fg); border-bottom: 1px solid color-mix(in srgb, var(--warn) 45%, var(--border)); animation: slide 0.16s ease-out; }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--warn); }
  @keyframes slide { from { opacity: 0; transform: translateY(-4px); } }
  @media (prefers-reduced-motion: reduce) { .offline { animation: none; } }
</style>

<script lang="ts">
  import { onMount } from "svelte";
  import { isTauri } from "./api";
  import { app } from "./state.svelte";
  import { copyText } from "./state/clipboard.svelte";
  import { sdkAvailable } from "./calls/availability";
  import { formatTime } from "./timefmt.svelte";
  import { OS } from "./platform";
  import { t, tOr } from "./i18n.svelte";
  import { SDK_FEATURES, STATE_LABEL, diagnosticsReport, featureState, subscribe, type StatusSnapshot } from "./bridge/status";

  let snap = $state<StatusSnapshot | null>(null);
  let version = $state(isTauri ? "unknown" : "demo");

  onMount(() => {
    if (!isTauri) void import("./mock/sdkStatus").then((m) => m.seedDemoSdkStatus());
    else void import("@tauri-apps/api/app").then((m) => m.getVersion()).then((v) => { version = v; }).catch(() => {});
    return subscribe((s) => { snap = s; });
  });

  /** Demo mode counts as having the SDK, because it uses mock data. */
  const env = $derived({ sdk: !isTauri || sdkAvailable(), bridge: app.settings.bridge !== false });
  const at = (ms: number) => formatTime(new Date(ms).toISOString());

  function copyReport() {
    if (!snap) return;
    void copyText(diagnosticsReport(snap, { ...env, version, os: OS, demo: !isTauri, now: Date.now() }));
  }
</script>

<div class="sdkstatus">
  <h3>{t("cfg.status.title")}</h3>
  <p class="muted">{t("cfg.status.intro")}</p>
  {#if snap}
    <ul class="list">
      {#each SDK_FEATURES as f (f.id)}
        {@const r = snap[f.id]}
        {@const state = featureState(r, env)}
        <li class={state}>
          <span class="name">{tOr("cfg.status.feature." + f.id, f.label)}</span>
          <span class="state">{tOr("cfg.status.state." + state, STATE_LABEL[state])}</span>
          {#if state === "failed" && r.failAt !== null}
            <small class="muted detail">{t("cfg.status.failedAt", { time: at(r.failAt), reason: r.reason ?? t("cfg.status.noReason") })}</small>
          {:else if state === "active" && r.okAt !== null}
            <small class="muted detail">{r.fails > 0 ? t("cfg.status.lastSuccessFails", { time: at(r.okAt), n: r.fails }) : t("cfg.status.lastSuccess", { time: at(r.okAt) })}</small>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  <div class="actions">
    <button class="btn" onclick={copyReport} disabled={!snap}>{t("cfg.status.copy")}</button>
    <small class="muted">{t("cfg.status.copyNote")}</small>
  </div>
</div>

<style>
  .sdkstatus { display: flex; flex-direction: column; gap: var(--s2); padding-bottom: var(--s3); border-bottom: 1px solid var(--border); }
  h3 { margin: 0; font-size: 14px; }
  p { margin: 0; font-size: 12px; }
  .list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
  .list li { display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: var(--s3); align-items: baseline; padding: 5px 0; border-bottom: 1px solid var(--border); }
  .list li:last-child { border-bottom: 0; }
  .name { font-weight: 500; }
  .state { font-size: 12px; font-weight: 650; color: var(--fg-muted); text-align: right; }
  li.active .state { color: var(--ok); }
  li.failed .state { color: var(--danger); }
  .detail { grid-column: 1 / -1; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
  small { display: block; font-size: 12px; }
  .actions { display: flex; align-items: center; gap: var(--s3); flex-wrap: wrap; }
</style>

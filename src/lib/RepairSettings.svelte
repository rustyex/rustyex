<script lang="ts">
  import { app } from "./state.svelte";
  import { repair, runRepair, confirmClearCache, loadRepairInfo } from "./state/repair.svelte";
  import { describeInfo } from "./repair";
  import { t, tOr } from "./i18n.svelte";

  $effect(() => { if (app.dialog === "settings") void loadRepairInfo(); });
</script>

<div class="repair">
  <h3>{t("cfg.repair.title")}</h3>
  <p class="muted">{t("cfg.repair.intro")}</p>
  {#if repair.info}<p class="muted info">{describeInfo(repair.info)}</p>{/if}
  <div class="actions">
    <button class="btn primary" onclick={runRepair} disabled={repair.running}>{repair.running ? t("cfg.repair.running") : t("cfg.repair.title")}</button>
  </div>
  {#if repair.running || repair.finished}
    <ol class="steps" aria-live="polite">
      {#each repair.steps as s (s.id)}
        <li class={s.status}>
          <span class="state">{tOr("cfg.repair.status." + s.status, s.status === "pending" ? "Waiting" : s.status === "running" ? "Running" : s.status === "done" ? "Done" : s.status === "skipped" ? "Skipped" : "Failed")}</span>
          <span class="what">{tOr("cfg.repair.step." + s.id, s.label)}{#if s.detail}<small class="muted">{s.detail}</small>{/if}</span>
        </li>
      {/each}
    </ol>
    {#if repair.finished}<p class="result" role="status">{t("cfg.repair.finished")}</p>{/if}
  {/if}
  <div class="clear">
    <p class="muted">{t("cfg.repair.clearNote")}</p>
    <button class="btn danger-ghost" onclick={confirmClearCache} disabled={repair.running}>{t("cfg.repair.clear")}</button>
    {#if repair.clearResult}<p class="result" role="status">{repair.clearResult}</p>{/if}
  </div>
</div>

<style>
  .repair { display: flex; flex-direction: column; gap: var(--s2); padding-bottom: var(--s3); border-bottom: 1px solid var(--border); }
  h3 { margin: 0; font-size: 14px; }
  p { margin: 0; font-size: 12px; }
  .info { font-variant-numeric: tabular-nums; }
  .actions { display: flex; gap: var(--s2); }
  .steps { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--s1); }
  .steps li { display: flex; gap: var(--s3); align-items: baseline; }
  .state { flex: none; width: 72px; font-size: 12px; font-weight: 650; text-transform: uppercase; letter-spacing: 0.04em; color: var(--fg-muted); }
  li.running .state { color: var(--accent); }
  li.done .state { color: var(--ok); }
  li.error .state { color: var(--danger); }
  .what { display: flex; flex-direction: column; min-width: 0; }
  small { display: block; font-size: 12px; }
  .result { color: var(--fg); font-weight: 500; }
  .clear { display: flex; flex-direction: column; gap: var(--s2); align-items: flex-start; margin-top: var(--s2); }
  .danger-ghost { color: var(--danger); }
</style>

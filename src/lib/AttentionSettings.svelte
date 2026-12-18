<script lang="ts">
  import { app } from "./state.svelte";
  import { folderNames } from "./state/sections.svelte";
  import { focusIsActive, setVipThroughQuiet, startFocus, stopFocus, toggleFocusFolder, toggleVip } from "./state/attention.svelte";
  import { updateSettings } from "./state/settings.svelte";
  import { FOCUS_DURATIONS, vipList } from "./attention";
  import { formatTime } from "./util";
  import { keys } from "./platform";
  import Avatar from "./Avatar.svelte";
  import { t, tOr } from "./i18n.svelte";

  const vips = $derived(vipList(app.settings));
  const folders = $derived(folderNames());
  const chosen = $derived(app.settings.focusFolders ?? []);
  const active = $derived(focusIsActive());
  // A choice of end time. The value is an index of FOCUS_DURATIONS.
  let duration = $state("4");
</script>

<h3>{t("att.vipTitle")}</h3>
<label class="check">
  <input type="checkbox" checked={app.settings.vipThroughQuiet !== false} onchange={(e) => setVipThroughQuiet(e.currentTarget.checked)} />
  <span>
    {t("att.vipThrough")}
    <small class="muted">{t("att.vipThroughNote")}</small>
  </span>
</label>
{#if vips.length === 0}
  <small class="muted">{t("att.noVips")}</small>
{:else}
  <ul class="vips">
    {#each vips as v (v.id)}
      <li>
        <Avatar name={v.name} id={v.id} size={22} />
        <span class="name">{v.name}</span>
        <button class="btn small ghost" onclick={() => toggleVip({ id: v.id, name: v.name })}>{t("common.remove")}</button>
      </li>
    {/each}
  </ul>
{/if}

<h3>{t("att.focusTitle")}</h3>
<small class="muted">{t("att.focusNote", { keys: keys("Mod+Shift+M") })}</small>
<div class="folders" role="group" aria-label={t("att.focusFolders")}>
  {#each folders as f (f)}
    <label class="check small"><input type="checkbox" checked={chosen.includes(f)} onchange={() => toggleFocusFolder(f)} /><span>{f}</span></label>
  {:else}
    <small class="muted">{t("att.noFolders")}</small>
  {/each}
</div>
<label class="check">
  <input type="checkbox" checked={app.settings.focusVips !== false} onchange={(e) => updateSettings({ focusVips: e.currentTarget.checked })} />
  <span>{t("att.keepVips")} <small class="muted">{t("att.keepVipsNote")}</small></span>
</label>
<div class="row">
  {#if active}
    <span class="muted">{app.settings.focusUntil ? t("att.onUntil", { time: formatTime(new Date(app.settings.focusUntil).toISOString()) }) : t("att.onForever")}</span>
    <button class="btn" onclick={stopFocus}>{t("side.turnOff")}</button>
  {:else}
    <select aria-label={t("att.endTime")} bind:value={duration}>
      {#each FOCUS_DURATIONS as d, i (d.label)}<option value={String(i)}>{tOr("focus.dur." + i, d.label)}</option>{/each}
    </select>
    <button class="btn primary" onclick={() => startFocus(FOCUS_DURATIONS[Number(duration)].minutes)}>{t("att.turnOn")}</button>
  {/if}
</div>

<style>
  h3 { margin: var(--s4) 0 var(--s1); font-size: 13px; font-weight: 650; }
  .check { display: flex; align-items: flex-start; gap: var(--s3); cursor: pointer; }
  .check input { margin-top: 3px; width: 16px; height: 16px; accent-color: var(--accent); }
  .check.small { align-items: center; min-height: 24px; }
  .check.small input { margin-top: 0; }
  small { display: block; font-size: 12px; }
  .vips { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--s1); }
  .vips li { display: flex; align-items: center; gap: var(--s2); }
  .name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .folders { display: flex; flex-wrap: wrap; gap: var(--s2) var(--s4); padding: var(--s1) 0; }
  .row { display: flex; align-items: center; justify-content: space-between; gap: var(--s3); }
</style>

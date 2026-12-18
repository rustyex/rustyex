<script lang="ts">
  import { onMount } from "svelte";
  import { isTauri } from "./api";
  import { openExternal } from "./util";
  import { t } from "./i18n.svelte";

  /** rustyex does not update itself. New versions come from the releases page. */
  const RELEASES_URL = "https://github.com/rustyex/rustyex/releases/latest";

  let version = $state(isTauri ? "" : "demo");
  onMount(() => {
    if (isTauri) void import("@tauri-apps/api/app").then((m) => m.getVersion()).then((v) => { version = v; }).catch(() => {});
  });
</script>

<div class="row">
  <span class="plabel">{t("set.version")}</span>
  <span class="ver">rustyex {version}</span>
  <button class="btn small" onclick={() => void openExternal(RELEASES_URL)}>{t("set.downloads")}</button>
</div>
<small class="muted">{t("set.versionNote")}</small>

<style>
  .row { display: flex; align-items: center; gap: var(--s4); }
  .plabel { font-weight: 500; }
  .ver { flex: 1; color: var(--fg-muted); font-variant-numeric: tabular-nums; }
</style>

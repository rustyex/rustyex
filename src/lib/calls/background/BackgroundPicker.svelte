<script lang="ts">
  import { device, t, tOr } from "../../i18n.svelte";
  // Picks the video background. The choice is saved as the default and applies at once.
  import { app } from "../../state.svelte";
  import Icon from "../../Icon.svelte";
  import { BUILTIN_BACKGROUNDS } from "./backgrounds";
  import { formatBackground, parseBackground, type BackgroundChoice } from "./choice";
  import { chooseBackground, customBackground, uploadBackground } from "./store.svelte";

  let { label, small = false }: { label?: string; small?: boolean } = $props();

  const current = $derived(formatBackground(parseBackground(app.settings.videoBackground)));
  let fileInput: HTMLInputElement | undefined = $state();
  let busy = $state(false);

  const pick = (c: BackgroundChoice) => void chooseBackground(c);

  async function onFile(e: Event & { currentTarget: HTMLInputElement }) {
    const f = e.currentTarget.files?.[0];
    e.currentTarget.value = "";
    if (!f) return;
    busy = true;
    try { await uploadBackground(f); } finally { busy = false; }
  }
</script>

<div class="bgpick" class:small role="radiogroup" aria-label={label ?? t("cfg.bg.label")}>
  <button type="button" role="radio" aria-checked={current === "none"} title={t("cfg.bg.noneTitle")} onclick={() => pick({ kind: "none" })}>
    <span class="sw none"><Icon name="video" size={16} /></span><span class="cap">{t("cfg.bg.none")}</span>
  </button>
  <button type="button" role="radio" aria-checked={current === "blur"} title={t("cfg.bg.blurTitle")} onclick={() => pick({ kind: "blur" })}>
    <span class="sw blur"></span><span class="cap">{t("cfg.bg.blur")}</span>
  </button>
  {#each BUILTIN_BACKGROUNDS as b (b.id)}
    <button type="button" role="radio" aria-checked={current === "image:" + b.id} title={tOr("cfg.bg." + b.id, b.label)} onclick={() => pick({ kind: "image", id: b.id })}>
      <span class="sw" style:background-image="url({b.url})"></span><span class="cap">{tOr("cfg.bg." + b.id, b.label)}</span>
    </button>
  {/each}
  {#if customBackground.url}
    <button type="button" role="radio" aria-checked={current === "custom"} title={t("cfg.bg.yourTitle")} onclick={() => pick({ kind: "custom" })}>
      <span class="sw" style:background-image="url({customBackground.url})"></span><span class="cap">{t("cfg.bg.yours")}</span>
    </button>
  {/if}
  <button type="button" class="add" title={t("cfg.bg.useImage", { device: device() })} disabled={busy} onclick={() => fileInput?.click()}>
    <span class="sw none"><Icon name="plus" size={16} /></span><span class="cap">{customBackground.url ? t("cfg.bg.replace") : t("cfg.bg.upload")}</span>
  </button>
  <input bind:this={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/heic" hidden onchange={onFile} />
</div>

<style>
  .bgpick { display: flex; flex-wrap: wrap; gap: var(--s2); }
  button { display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 3px; border: 1px solid transparent; border-radius: var(--radius); background: none; color: var(--fg); cursor: pointer; font: inherit; }
  button:hover:not(:disabled) { background: var(--bg-hover); }
  button[aria-checked="true"] { border-color: var(--accent); }
  button:disabled { opacity: 0.5; cursor: default; }
  .sw { display: grid; place-items: center; width: 56px; height: 34px; border-radius: var(--radius-sm); background: var(--bg-sunken) center / cover no-repeat; border: 1px solid var(--border); color: var(--fg-muted); }
  .sw.blur { background-image: radial-gradient(circle at 50% 60%, #8c96a6 0 22%, transparent 48%), linear-gradient(135deg, #5d6b7d, #a7b0bd 55%, #6f7a88); filter: saturate(0.8); }
  .cap { font-size: 12px; line-height: 1.2; color: var(--fg-muted); }
  button[aria-checked="true"] .cap { color: var(--accent); font-weight: 650; }
  .small .sw { width: 46px; height: 28px; }
</style>

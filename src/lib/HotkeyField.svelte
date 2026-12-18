<script lang="ts">
  // Records a global shortcut. Click the button, then press the keys.
  import { acceleratorFromEvent, hotkeyLabel } from "./hotkey";
  import { t } from "./i18n.svelte";

  interface Props { value: string; fallback: string; onchange: (accelerator: string) => void }
  let { value, fallback, onchange }: Props = $props();

  let recording = $state(false);
  const shown = $derived(recording ? t("cfg.hotkey.press") : value?.trim() ? hotkeyLabel(value) : t("cfg.hotkey.off"));

  function keydown(e: KeyboardEvent) {
    if (!recording) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Escape") { recording = false; return; }
    if ((e.key === "Backspace" || e.key === "Delete") && !(e.metaKey || e.ctrlKey || e.altKey)) {
      recording = false;
      onchange("");
      return;
    }
    const accelerator = acceleratorFromEvent(e);
    if (!accelerator) return;
    recording = false;
    onchange(accelerator);
  }
</script>

<span class="field">
  <button
    class="btn small"
    class:recording
    id="set-hotkey"
    onclick={() => (recording = !recording)}
    onkeydown={keydown}
    onblur={() => (recording = false)}
    aria-label={t("cfg.hotkey.label", { state: shown })}
  >{shown}</button>
  <button class="btn small ghost" onclick={() => onchange(fallback)} disabled={value === fallback}>{t("cfg.hotkey.reset")}</button>
</span>

<style>
  .field { display: flex; align-items: center; gap: var(--s2); }
  .recording { outline: 2px solid var(--accent); }
</style>

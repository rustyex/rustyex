<script lang="ts">
  // Records a global shortcut. Click the button, then press the keys.
  import { acceleratorFromEvent, hotkeyLabel } from "./hotkey";

  interface Props { value: string; fallback: string; onchange: (accelerator: string) => void }
  let { value, fallback, onchange }: Props = $props();

  let recording = $state(false);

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
    aria-label={"Global shortcut " + (recording ? "Press the keys" : hotkeyLabel(value))}
  >{recording ? "Press the keys" : hotkeyLabel(value)}</button>
  <button class="btn small ghost" onclick={() => onchange(fallback)} disabled={value === fallback}>Reset</button>
</span>

<style>
  .field { display: flex; align-items: center; gap: var(--s2); }
  .recording { outline: 2px solid var(--accent); }
</style>

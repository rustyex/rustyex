<script lang="ts">
  import Modal from "./Modal.svelte";
  import { BINDINGS, chordLabel } from "./keymap";
  import { app } from "./state.svelte";
  import { DEFAULT_HOTKEY, hotkeySymbols } from "./hotkey";
  import { keys } from "./platform";

  const hotkeyKeys = $derived(hotkeySymbols(app.settings.globalHotkey ?? DEFAULT_HOTKEY));

  interface Props { open: boolean; onclose: () => void }
  let { open, onclose }: Props = $props();

  const groups = ["General", "Navigation", "Messages", "View"] as const;
  const extra: Record<string, { chord: string; label: string }[]> = {
    General: [{ chord: "Esc", label: "Close the top overlay" }],
    Navigation: [{ chord: keys("Mod+[ and Mod+]"), label: "Back and forward through spaces (planned)" }],
    Messages: [{ chord: "T", label: "Open the thread of the focused message" }],
  };
</script>

{#if open}
  <Modal title="Keyboard shortcuts" {onclose} width={520}>
    {#each groups as g (g)}
      <section aria-label={g}>
        <h3>{g}</h3>
        <dl>
          {#each BINDINGS.filter((b) => b.group === g) as b (b.id)}
            <dt>{b.label}</dt>
            <dd><kbd>{chordLabel(b)}</kbd></dd>
          {/each}
          {#if g === "General" && hotkeyKeys}
            <dt>Command palette from any app</dt>
            <dd><kbd>{hotkeyKeys}</kbd></dd>
          {/if}
          {#each extra[g] ?? [] as x (x.chord)}
            <dt>{x.label}</dt>
            <dd><kbd>{x.chord}</kbd></dd>
          {/each}
        </dl>
      </section>
    {/each}
    <p class="muted note">Single key shortcuts work when no text field has focus. Cmd chords work everywhere.</p>
    {#snippet footer()}
      <button class="btn primary" onclick={onclose}>Done</button>
    {/snippet}
  </Modal>
{/if}

<style>
  section + section { margin-top: var(--s4); }
  h3 { margin: 0 0 var(--s1); font-size: 12px; font-weight: 650; letter-spacing: 0.06em; text-transform: uppercase; color: var(--fg-muted); }
  dl { display: grid; grid-template-columns: 1fr auto; margin: 0; }
  dt, dd { margin: 0; padding: 5px 0; border-bottom: 1px solid var(--border); }
  dd { text-align: right; }
  section dl > :nth-last-child(-n + 2) { border-bottom: 0; }
  .note { margin: var(--s4) 0 0; font-size: 12px; }
</style>

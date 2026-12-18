<script lang="ts">
  // The quick reaction list. The reaction pills and the message toolbar both open it.
  import { QUICK_REACTIONS } from "../bridge/reactions";
  import { t as tr } from "../i18n.svelte";

  interface Props {
    onpick: (emoji: string) => void;
    onclose: () => void;
    /** "above" opens over the anchor, aligned left. "below" opens under it, aligned right. */
    placement?: "above" | "below";
  }
  let { onpick, onclose, placement = "above" }: Props = $props();

  function key(e: KeyboardEvent) {
    if (e.key === "Escape") { e.stopPropagation(); onclose(); }
  }
</script>

<button type="button" class="scrim" aria-label={tr("common.close")} tabindex="-1" onpointerdown={onclose}></button>
<div class="glass quick {placement}" role="menu" tabindex="-1" aria-label={tr("media.reactions")} onkeydown={key}>
  {#each QUICK_REACTIONS as e (e)}
    <button type="button" role="menuitem" onclick={() => onpick(e)} aria-label={e}>{e}</button>
  {/each}
</div>

<style>
  .scrim { position: fixed; inset: 0; z-index: 50; background: none; border: 0; cursor: default; }
  .quick { position: absolute; z-index: 51; display: flex; gap: 2px; padding: var(--s1); border: 1px solid var(--border-strong); border-radius: 999px; animation: pop 0.1s ease-out; }
  .above { bottom: calc(100% + var(--s1)); left: 0; }
  .below { top: calc(100% + var(--s1)); right: 0; }
  .quick button { width: 32px; height: 32px; display: grid; place-items: center; font-size: 18px; border-radius: var(--radius-sm); }
  .quick button:hover, .quick button:focus-visible { background: var(--bg-hover); }
</style>

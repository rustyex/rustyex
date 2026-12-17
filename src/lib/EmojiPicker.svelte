<script lang="ts">
  let { onpick, onclose }: { onpick: (e: string) => void; onclose: () => void } = $props();
  const EMOJI = ["😀","😂","😊","😍","😎","🤔","😅","😭","👍","👎","👏","🙏","💪","🙌","👀","🎉","🔥","✨","❤️","💯","✅","❌","⚠️","🚀","💡","📌","📎","📅","☕","🍕","🐛","🔧","🧪","📈","😴","🤝","👋","😬","🥳"];
  function keydown(e: KeyboardEvent) {
    if (e.key === "Escape") { e.stopPropagation(); onclose(); }
  }
</script>

<div class="backdrop" role="presentation" onpointerdown={onclose}></div>
<div class="glass picker" role="dialog" aria-label="Emoji" tabindex="-1" onkeydown={keydown}>
  {#each EMOJI as e (e)}
    <button type="button" onclick={() => onpick(e)} aria-label={e}>{e}</button>
  {/each}
</div>

<style>
  .backdrop { position: fixed; inset: 0; z-index: 50; }
  .picker { position: absolute; z-index: 51; bottom: calc(100% + var(--s2)); left: var(--s2); display: grid; grid-template-columns: repeat(8, 1fr); gap: 2px; padding: var(--s2); background: var(--bg-elev); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow); animation: pop 0.1s ease-out; }
  button { width: 32px; height: 32px; display: grid; place-items: center; font-size: 18px; border-radius: var(--radius-sm); text-align: center; }
  button:hover, button:focus-visible { background: var(--bg-hover); }
</style>

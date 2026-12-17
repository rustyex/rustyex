<script lang="ts">
  import { app, downloadFile } from "./state.svelte";
  import Icon from "./Icon.svelte";
</script>

{#if app.lightbox}
  {@const lb = app.lightbox}
  <div class="lb" role="dialog" aria-modal="true" aria-label="Image {lb.name}" tabindex="-1" onpointerdown={() => (app.lightbox = null)}>
    <div class="bar" role="presentation" onpointerdown={(e) => e.stopPropagation()}>
      <span class="name">{lb.name}</span>
      <button class="icon-btn" onclick={() => downloadFile(lb.url, lb.name)} aria-label="Download" title="Download"><Icon name="download" /></button>
      <button class="icon-btn" onclick={() => (app.lightbox = null)} aria-label="Close" title="Close"><Icon name="close" /></button>
    </div>
    <img src={lb.src} alt={lb.name} onpointerdown={(e) => e.stopPropagation()} />
  </div>
{/if}

<style>
  .lb { position: fixed; inset: 0; z-index: 80; background: rgba(8, 10, 14, 0.88); display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 56px var(--s6) var(--s6); animation: fade 0.12s ease-out; }
  .bar { position: absolute; top: 0; left: 0; right: 0; display: flex; align-items: center; gap: var(--s2); padding: var(--s2) var(--s4); color: #fff; }
  .bar .icon-btn { color: #e6e8ee; }
  .bar .icon-btn:hover { background: rgba(255, 255, 255, 0.14); color: #fff; }
  .name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
  img { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: var(--radius-sm); background: #fff1; }
</style>

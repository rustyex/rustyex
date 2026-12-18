<script lang="ts">
  import StatusGlyph from "./StatusGlyph.svelte";
  import { colorFor, initials, statusInfo } from "./util";
  interface Props { name: string; id?: string; src?: string | null; size?: number | null; square?: boolean; /** Presence from the People API. No dot when empty or unknown. */ status?: string | null }
  let { name, id = name, src = null, size = null, square = false, status = null }: Props = $props();
  let failed = $state(false);
  $effect(() => { void src; failed = false; });
  const showImg = $derived(!!src && !failed);
  const info = $derived(statusInfo(status));
  const dot = $derived(Math.max(9, Math.round((size ?? 36) * 0.3)));
  const badge = $derived(Math.max(12, Math.round((size ?? 36) * 0.4)));
</script>

<span class="wrap" style:--size={size ? size + "px" : "var(--avatar)"}>
  <span
    class="avatar"
    class:square
    class:tone={!showImg}
    style:--c={colorFor(id)}
    data-initials={showImg ? undefined : initials(name)}
    aria-hidden="true"
  >
    {#if showImg}<img {src} alt="" loading="lazy" referrerpolicy="no-referrer" onerror={() => (failed = true)} />{/if}
  </span>
  {#if info?.glyph}
    <span class="badge" style:--c={info.color} style:width="{badge}px" style:height="{badge}px" role="img" aria-label={info.label} title={info.label}>
      <StatusGlyph glyph={info.glyph} />
    </span>
  {:else if info}
    <span class="dot" class:ring={info.ring} style:--c={info.color} style:width="{dot}px" style:height="{dot}px" role="img" aria-label={info.label} title={info.label}></span>
  {/if}
</span>

<style>
  .wrap { position: relative; flex: none; display: inline-flex; width: var(--size); height: var(--size); }
  .avatar {
    display: inline-grid;
    place-items: center;
    width: 100%;
    height: 100%;
    border-radius: 50%;
    background: var(--bg-sunken);
    font-size: calc(var(--size) * 0.38);
    font-weight: 600;
    letter-spacing: 0;
    overflow: hidden;
    user-select: none;
  }
  /* The initials come from CSS. They are decoration and stay out of the name of a button that holds the avatar. */
  .avatar.tone::before { content: attr(data-initials); }
  .avatar.square { border-radius: 28%; }
  /* Initials sit on a muted tint of the person color. The text is a deep or light shade of the same color. */
  .avatar.tone {
    background: light-dark(color-mix(in oklab, var(--c) var(--av-tint-light), var(--bg-elev)), color-mix(in oklab, var(--c) var(--av-tint-dark), var(--bg-elev)));
    color: light-dark(color-mix(in oklab, var(--c) 78%, #000), color-mix(in oklab, var(--c) 45%, #fff));
  }
  img { width: 100%; height: 100%; object-fit: cover; }
  .dot { position: absolute; right: -2px; bottom: -2px; box-sizing: border-box; border-radius: 50%; background: var(--c); border: 2px solid var(--bg-elev); }
  .dot.ring { background: var(--bg-elev); border: 2px solid var(--c); }
  .badge { position: absolute; right: -3px; bottom: -3px; display: grid; place-items: center; box-sizing: border-box; padding: 1.5px; border-radius: 50%; background: var(--bg-elev); }</style>

<script lang="ts">
  import { colorFor } from "./util";
  import { teamInitials } from "./state/spaceTitle";
  interface Props { name: string | null; id: string | null; size?: number | null; /** The avatar that somebody set in Webex. The initials show without it. */ src?: string | null }
  let { name, id, size = 16, src = null }: Props = $props();
  let failed = $state(false);
  $effect(() => { void src; failed = false; });
  const showImg = $derived(!!src && !failed);
</script>

<span class="team-icon" style:--c={colorFor("team:" + (id ?? name ?? ""))} style:--s={size ? size + "px" : "var(--avatar)"} aria-hidden="true">{#if showImg}<img {src} alt="" onerror={() => (failed = true)} />{:else}{teamInitials(name)}{/if}</span>

<style>
  .team-icon {
    flex: none;
    display: inline-grid;
    place-items: center;
    width: var(--s);
    height: var(--s);
    border-radius: 28%;
    font-size: calc(var(--s) * 0.42);
    font-weight: 700;
    line-height: 1;
    user-select: none;
    background: light-dark(color-mix(in oklab, var(--c) 22%, var(--bg-elev)), color-mix(in oklab, var(--c) 48%, var(--bg-elev)));
    color: light-dark(color-mix(in oklab, var(--c) 78%, #000), color-mix(in oklab, var(--c) 45%, #fff));
    overflow: hidden;
  }
  img { width: 100%; height: 100%; object-fit: cover; }
</style>

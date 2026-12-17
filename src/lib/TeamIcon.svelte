<script lang="ts">
  import { colorFor } from "./util";
  import { teamInitials } from "./state/spaceTitle";
  interface Props { name: string | null; id: string | null; size?: number | null }
  let { name, id, size = 16 }: Props = $props();
</script>

<span class="team-icon" style:--c={colorFor("team:" + (id ?? name ?? ""))} style:--s={size ? size + "px" : "var(--avatar)"} aria-hidden="true">{teamInitials(name)}</span>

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
  }
</style>

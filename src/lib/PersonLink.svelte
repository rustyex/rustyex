<script lang="ts">
  import type { Snippet } from "svelte";
  import type { PersonRef } from "./state.svelte";
  import { openPersonMenu, showProfile } from "./personActions";

  interface Props {
    /** The person. Spaces, bots and people without an id have no profile. */
    person: PersonRef | null | undefined;
    kind?: "name" | "avatar";
    /** Direct room row that holds the link. Adds the room actions to the person menu. */
    roomId?: string | null;
    children: Snippet;
  }
  let { person, kind = "name", roomId = null, children }: Props = $props();
  const linked = $derived(!!person?.id);

  function open(e: Event) {
    if (!person) return;
    e.stopPropagation();
    e.preventDefault();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    showProfile(person, { x: r.left, y: r.bottom + 6 });
  }
  function key(e: KeyboardEvent) {
    if (e.key === "Enter" || e.key === " ") open(e);
  }
  function menu(e: MouseEvent) {
    if (person) openPersonMenu(e, person, roomId);
  }
</script>

{#if person && linked}
  <span class="plink {kind}" role="button" tabindex="0" aria-label="Open profile of {person.name}" onclick={open} onkeydown={key} oncontextmenu={menu}>{@render children()}</span>
{:else}
  {@render children()}
{/if}

<style>
  .plink { cursor: pointer; border-radius: var(--radius-sm); }
  .plink.name:hover { text-decoration: underline; text-underline-offset: 2px; }
  .plink.avatar { display: inline-flex; flex: none; border-radius: 50%; transition: box-shadow 0.12s ease-out; }
  .plink.avatar:hover { box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 45%, transparent); }
  .plink:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
</style>

<script lang="ts">
  import { t } from "./i18n.svelte";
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
  // A link inside a button stays mouse only. A button must not hold a second focus stop. The row menu has the profile for the keyboard.
  let el = $state<HTMLElement>();
  const nested = $derived(!!el?.parentElement?.closest("button"));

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
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_static_element_interactions -->
  <span class="plink {kind}" bind:this={el} role={nested ? undefined : "button"} tabindex={nested ? undefined : 0} aria-label={nested ? undefined : t("misc.openProfile", { name: person.name })} onclick={open} onkeydown={key} oncontextmenu={menu}>{@render children()}</span>
{:else}
  {@render children()}
{/if}

<style>
  .plink { cursor: pointer; border-radius: var(--radius-sm); }
  /* The name sits in a line of text. A pseudo-element makes its hit area 24 px high. */
  .plink.name { position: relative; }
  .plink.name::before { content: ""; position: absolute; inset: -4px 0; }
  .plink.name:hover { text-decoration: underline; text-underline-offset: 2px; }
  .plink.avatar { display: inline-flex; flex: none; border-radius: 50%; transition: box-shadow 0.12s ease-out; }
  .plink.avatar:hover { box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 45%, transparent); }
  .plink:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
</style>

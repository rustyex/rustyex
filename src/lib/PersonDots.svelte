<script lang="ts">
  import { t } from "./i18n.svelte";
  import { openPersonMenu } from "./personActions";
  import type { PersonRef } from "./state.svelte";
  import Icon from "./Icon.svelte";

  /** The three-dot button of a person. It shows on hover of its parent when "reveal" is set. */
  let { person, roomId = null, reveal = false }: { person: PersonRef; roomId?: string | null; reveal?: boolean } = $props();
</script>

<button class="icon-btn sm dots" class:reveal type="button" aria-label={t("misc.actionsFor", { name: person.name })} title={t("misc.actions")} aria-haspopup="menu" onclick={(e) => openPersonMenu(e, person, roomId)}>
  <Icon name="more" size={15} />
</button>

<style>
  .dots { flex: none; }
  .reveal { opacity: 0; transition: opacity 0.1s; }
  .reveal:focus-visible { opacity: 1; }
</style>

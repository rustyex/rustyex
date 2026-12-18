<script lang="ts">
  import { app, notify } from "./state.svelte";
  import { addPersonToSpace } from "./personActions";
  import Modal from "./Modal.svelte";
  import Avatar from "./Avatar.svelte";
  import { t } from "./i18n.svelte";

  let filter = $state("");
  let busyId = $state<string | null>(null);
  const person = $derived(app.addToSpace);
  const spaces = $derived(
    app.rooms
      .filter((r) => !r.isDirect && r.title.toLowerCase().includes(filter.trim().toLowerCase()))
      .sort((a, b) => a.title.localeCompare(b.title)),
  );
  $effect(() => { if (app.addToSpace) filter = ""; });

  async function add(roomId: string, title: string) {
    if (!person || busyId) return;
    busyId = roomId;
    const ok = await addPersonToSpace(person, roomId);
    busyId = null;
    if (ok) { notify(t("dialog.addToSpace.added", { name: person.name, space: title })); app.addToSpace = null; }
  }
</script>

{#if person}
  <Modal title={t("dialog.addToSpace.title", { name: person.name })} width={420} onclose={() => (app.addToSpace = null)}>
    <input bind:value={filter} placeholder={t("dialog.filterSpaces")} aria-label={t("dialog.filterSpaces")} data-autofocus autocomplete="off" />
    <ul>
      {#each spaces as r (r.id)}
        <li>
          <button onclick={() => add(r.id, r.title)} disabled={busyId !== null}>
            <Avatar name={r.title} id={r.id} src={r.avatar} square size={28} />
            <span class="t">{r.title}</span>
            {#if r.teamName}<span class="muted team">{r.teamName}</span>{/if}
            {#if busyId === r.id}<span class="muted">{t("dialog.addToSpace.adding")}</span>{/if}
          </button>
        </li>
      {:else}
        <li class="muted none">{t("dialog.addToSpace.none")}</li>
      {/each}
    </ul>
    {#snippet footer()}
      <button class="btn" onclick={() => (app.addToSpace = null)}>{t("common.cancel")}</button>
    {/snippet}
  </Modal>
{/if}

<style>
  ul { list-style: none; margin: 0; padding: 0; max-height: 320px; overflow-y: auto; display: flex; flex-direction: column; gap: 1px; }
  li button { display: flex; align-items: center; gap: var(--s3); width: 100%; padding: 6px var(--s2); border-radius: var(--radius-sm); text-align: left; }
  li button:hover:not(:disabled) { background: var(--bg-hover); }
  .t { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .team { font-size: 12px; }
  .none { padding: var(--s2); }
</style>

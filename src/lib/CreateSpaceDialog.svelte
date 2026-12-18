<script lang="ts">
  import { t } from "./i18n.svelte";
  import { app, createSpace, notify } from "./state.svelte";
  import type { PersonView } from "./types";
  import Modal from "./Modal.svelte";
  import PersonPicker from "./PersonPicker.svelte";
  import Avatar from "./Avatar.svelte";
  import Icon from "./Icon.svelte";

  let title = $state("");
  let people = $state<PersonView[]>([]);
  let busy = $state(false);

  function add(p: PersonView) {
    if (!p.email) { notify(t("err.noEmail", { name: p.displayName })); return; }
    if (!people.some((x) => x.id === p.id)) people.push(p);
  }

  async function submit(e?: Event) {
    e?.preventDefault();
    const t = title.trim();
    if (!t || busy) return;
    busy = true;
    const ok = await createSpace(t, people.map((p) => p.email!).filter(Boolean));
    busy = false;
    if (ok) app.dialog = null;
  }
</script>

{#if app.dialog === "createSpace"}
  <Modal title={t("dlg.createSpace")} onclose={() => (app.dialog = null)}>
    <form id="create-form" onsubmit={submit}>
      <label for="cs-title">{t("dlg.spaceName")}</label>
      <input id="cs-title" bind:value={title} placeholder={t("dlg.nameYourSpace")} maxlength="140" autocomplete="off" />
      <span class="lab">{t("menu.addPeople")}</span>
      <PersonPicker onpick={add} label={t("menu.addPeople")} exclude={people.map((p) => p.id)} />
      {#if people.length > 0}
        <ul>
          {#each people as p (p.id)}
            <li>
              <Avatar name={p.displayName} id={p.id} src={p.avatar} size={24} />
              <span class="n">{p.displayName}</span>
              <button type="button" class="icon-btn sm" onclick={() => (people = people.filter((x) => x.id !== p.id))} aria-label={t("composer.removeNamed", { name: p.displayName })}><Icon name="close" size={12} /></button>
            </li>
          {/each}
        </ul>
      {/if}
    </form>
    {#snippet footer()}
      <button class="btn" onclick={() => (app.dialog = null)}>{t("common.cancel")}</button>
      <button class="btn primary" type="submit" form="create-form" disabled={!title.trim() || busy}>{busy ? t("misc.creating") : t("common.create")}</button>
    {/snippet}
  </Modal>
{/if}

<style>
  form { display: flex; flex-direction: column; gap: var(--s2); }
  label, .lab { font-weight: 600; margin-top: var(--s1); }
  ul { list-style: none; margin: var(--s1) 0 0; padding: 0; display: flex; flex-wrap: wrap; gap: var(--s2); }
  li { display: flex; align-items: center; gap: var(--s2); padding: 2px 2px 2px var(--s2); border: 1px solid var(--border-strong); border-radius: 999px; background: var(--bg-sunken); }
</style>

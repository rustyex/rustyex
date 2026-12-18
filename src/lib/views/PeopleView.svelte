<script lang="ts">
  import { device, t as tr } from "../i18n.svelte";
  // The People view. Your status and the local contacts list with groups.
  import { app, notify, statusOf } from "../state.svelte";
  import { addGroup, addPersonToContacts, contacts, isContact, refreshContactPresence, removeFromContacts, removeGroup, renameContactGroup, toggleContactGroup } from "../state/contacts.svelte";
  import { sections, type Contact, type Section } from "../contacts";
  import { callPersonRef, messagePerson } from "../personActions";
  import { statusInfo } from "../util";
  import type { PersonView } from "../types";
  import Avatar from "../Avatar.svelte";
  import Dropdown, { type MenuItem } from "../Dropdown.svelte";
  import Icon from "../Icon.svelte";
  import PersonLink from "../PersonLink.svelte";
  import PersonPicker from "../PersonPicker.svelte";
  import OwnStatusPanel from "../OwnStatusPanel.svelte";

  const list = $derived(sections(contacts.book, contacts.query));
  const total = $derived(contacts.book.contacts.length);
  let newGroup = $state("");
  let renaming = $state<{ id: string; name: string } | null>(null);

  // Presence of the contacts. One batched call now and then one a minute while the view is open.
  $effect(() => {
    void refreshContactPresence();
    const t = setInterval(() => { if (!document.hidden) void refreshContactPresence(); }, 60_000);
    return () => clearInterval(t);
  });

  const refOf = (c: Contact) => ({ id: c.id, name: c.name, email: c.email, avatar: c.avatar });

  function pick(p: PersonView) {
    if (isContact(p.id)) { notify(tr("views.people.already", { name: p.displayName })); return; }
    if (addPersonToContacts(p)) notify(tr("views.people.added", { name: p.displayName }));
  }

  function submitGroup(e: Event) {
    e.preventDefault();
    if (addGroup(newGroup)) newGroup = "";
  }

  function submitRename(e: Event) {
    e.preventDefault();
    if (renaming && renameContactGroup(renaming.id, renaming.name)) renaming = null;
  }

  function groupItems(c: Contact): MenuItem[] {
    if (contacts.book.groups.length === 0) return [{ label: tr("views.people.createFirst"), run: () => {}, disabled: true }];
    return contacts.book.groups.map((g) => ({ label: g.name, icon: c.groups.includes(g.id) ? "check" : undefined, run: () => toggleContactGroup(c.id, g.id) }));
  }

  const sectionItems = (s: Section): MenuItem[] => [
    { label: tr("views.people.renameGroup"), icon: "edit", run: () => (renaming = { id: s.id!, name: s.name }) },
    { label: tr("views.people.deleteGroup"), icon: "trash", danger: true, run: () => removeGroup(s.id!) },
  ];
</script>

<section class="people" aria-label={tr("views.people.title")}>
  <header><h1>{tr("views.people.title")}</h1></header>
  <div class="body">
    <OwnStatusPanel />

    <section class="contacts" aria-label={tr("views.people.contacts")}>
      <h2>{tr("views.people.contacts")}</h2>
      <p class="muted note">{tr("views.people.note", { device: device() })}</p>
      <PersonPicker onpick={pick} exclude={contacts.book.contacts.map((c) => c.id)} label={tr("views.people.addLabel")} placeholder={tr("views.people.addPlaceholder")} />
      <div class="tools">
        <input class="filter" bind:value={contacts.query} placeholder={tr("views.people.filter")} aria-label={tr("views.people.filter")} autocomplete="off" />
        <form class="newgroup" onsubmit={submitGroup}>
          <input bind:value={newGroup} placeholder={tr("views.people.newGroup")} aria-label={tr("views.people.newGroupLabel")} maxlength="40" autocomplete="off" />
          <button class="btn small" type="submit" disabled={!newGroup.trim()}>{tr("common.create")}</button>
        </form>
      </div>

      {#if total === 0 && contacts.book.groups.length === 0}
        <p class="muted empty">{tr("views.people.empty")}</p>
      {/if}

      {#each list as s (s.id ?? "other")}
        <div class="group">
          <div class="ghead">
            {#if renaming && renaming.id === s.id}
              <form class="rename" onsubmit={submitRename}>
                <input bind:value={renaming.name} aria-label={tr("views.people.groupName")} maxlength="40" data-autofocus />
                <button class="btn small primary" type="submit">{tr("common.save")}</button>
                <button class="btn small" type="button" onclick={() => (renaming = null)}>{tr("common.cancel")}</button>
              </form>
            {:else}
              <h3>{s.name} <span class="count">{s.contacts.length}</span></h3>
              {#if s.id}<Dropdown label={tr("views.people.groupActions", { name: s.name })} items={sectionItems(s)} />{/if}
            {/if}
          </div>
          {#if s.contacts.length === 0}<p class="muted none">{tr("views.people.noOne")}</p>{/if}
          <ul>
            {#each s.contacts as c (c.id)}
              {@const st = statusOf(c.id)}
              {@const info = statusInfo(st)}
              <li>
                <PersonLink person={refOf(c)} kind="avatar"><Avatar name={c.name} id={c.id} src={c.avatar} size={34} status={st} /></PersonLink>
                <span class="who">
                  <span class="n"><PersonLink person={refOf(c)}>{c.name}</PersonLink></span>
                  <span class="e muted">{info?.label ?? tr("views.people.statusUnknown")}{c.email ? " · " + c.email : ""}</span>
                </span>
                <span class="acts">
                  <button class="icon-btn sm" type="button" onclick={() => void messagePerson(refOf(c))} aria-label={tr("views.people.messageName", { name: c.name })} title={tr("views.people.message")}><Icon name="chat" size={15} /></button>
                  <button class="icon-btn sm" type="button" onclick={() => void callPersonRef(refOf(c), false)} aria-label={tr("views.people.audioName", { name: c.name })} title={tr("views.people.audio")}><Icon name="phone" size={15} /></button>
                  <button class="icon-btn sm" type="button" onclick={() => void callPersonRef(refOf(c), true)} aria-label={tr("views.people.videoName", { name: c.name })} title={tr("views.people.video")}><Icon name="video" size={15} /></button>
                  <Dropdown label={tr("views.people.groupsOf", { name: c.name })} icon="users" items={groupItems(c)} />
                  <button class="icon-btn sm" type="button" onclick={() => removeFromContacts(c.id)} aria-label={tr("views.people.removeName", { name: c.name })} title={tr("views.people.remove")}><Icon name="close" size={14} /></button>
                </span>
              </li>
            {/each}
          </ul>
        </div>
      {/each}
      {#if contacts.query.trim() && list.length === 0}<p class="muted empty">{tr("views.people.noMatch")}</p>{/if}
    </section>
  </div>
</section>

<style>
  .people { display: flex; flex-direction: column; min-height: 0; height: 100%; }
  header { padding: var(--s4) var(--pad) var(--s2); }
  h1 { margin: 0; font-size: 18px; font-weight: 650; }
  .body { flex: 1; min-height: 0; overflow-y: auto; padding: var(--s2) var(--pad) var(--s6); width: 100%; max-width: 760px; margin: 0 auto; display: flex; flex-direction: column; gap: var(--s6); }
  .contacts { display: flex; flex-direction: column; gap: var(--s3); }
  h2 { margin: 0; font-size: 12px; font-weight: 650; text-transform: uppercase; letter-spacing: 0.06em; color: var(--fg-muted); }
  .note { margin: 0; font-size: 12px; }
  .tools { display: flex; gap: var(--s3); flex-wrap: wrap; }
  .filter { flex: 1; min-width: 160px; }
  .newgroup, .rename { display: flex; gap: var(--s2); align-items: center; }
  .group { display: flex; flex-direction: column; gap: var(--s1); }
  .ghead { display: flex; align-items: center; justify-content: space-between; min-height: 30px; }
  h3 { margin: 0; font-size: 13px; font-weight: 650; }
  .count { color: var(--fg-muted); font-weight: 500; margin-left: var(--s1); }
  .none, .empty { margin: 0; }
  ul { list-style: none; margin: 0; padding: 0; }
  li { display: flex; align-items: center; gap: var(--s3); padding: var(--s2); border-radius: var(--radius); }
  li:hover { background: var(--bg-side); }
  .who { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.3; }
  .n { font-weight: 550; }
  .e { font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .acts { display: flex; align-items: center; gap: 2px; flex: none; }
</style>

<script lang="ts">
  import { app, addPerson, loadMembers, notify, statusOf } from "./state.svelte";
  import { refFromMember } from "./personActions";
  import PersonDots from "./PersonDots.svelte";
  import type { PersonView, RoomView } from "./types";
  import Avatar from "./Avatar.svelte";
  import PersonLink from "./PersonLink.svelte";
  import Icon from "./Icon.svelte";
  import PersonPicker from "./PersonPicker.svelte";
  import { t, tn } from "./i18n.svelte";

  let { room }: { room: RoomView } = $props();
  const members = $derived(app.members[room.id] ?? []);
  let loading = $state(false);

  $effect(() => {
    const id = room.id;
    loading = !app.members[id];
    loadMembers(id, true).finally(() => { if (room.id === id) loading = false; });
  });

  const myModerator = $derived(members.some((m) => m.personId === app.me?.id && m.isModerator));
  // In a moderated space only moderators change the member list.
  const canEdit = $derived(!room.isDirect && (!room.isLocked || myModerator));

  async function add(p: PersonView) {
    if (!p.email) { notify(t("space.people.noEmail", { name: p.displayName })); return; }
    if (await addPerson(room.id, p.email)) notify(t("space.people.added", { name: p.displayName }));
  }
</script>

<div class="people">
  {#if canEdit}
    <div class="add">
      <span class="lab"><Icon name="user-plus" size={15} /> {t("space.people.add")}</span>
      <PersonPicker onpick={add} exclude={members.map((m) => m.personId)} label={t("space.people.add")} placeholder={t("space.people.search")} />
    </div>
  {:else if room.isDirect}
    <p class="muted note">{t("space.people.direct")}</p>
  {:else}
    <p class="muted note">{t("space.people.modOnly")}</p>
  {/if}

  <h2>{tn("space.people.count", members.length)}</h2>
  {#if loading && members.length === 0}<p class="muted">{t("common.loading")}</p>{/if}
  <ul>
    {#each members as m (m.membershipId)}
      <li>
        <PersonLink person={refFromMember(m, room.id)} kind="avatar"><Avatar name={m.displayName} id={m.personId} src={m.avatar} size={36} status={statusOf(m.personId) ?? m.status} /></PersonLink>
        <span class="who">
          <span class="n"><PersonLink person={refFromMember(m, room.id)}>{m.displayName}</PersonLink>{#if m.personId === app.me?.id}{" "}<span class="muted">{t("space.people.you")}</span>{/if}</span>
          {#if m.email}<span class="e muted">{m.email}</span>{/if}
        </span>
        {#if m.isModerator}<span class="mod">{t("space.people.moderator")}</span>{/if}
        <span class="slot"><PersonDots person={refFromMember(m, room.id)} reveal /></span>
      </li>
    {/each}
  </ul>
</div>

<style>
  .people { flex: 1; min-height: 0; overflow-y: auto; padding: var(--s4) var(--pad) var(--s6); width: 100%; max-width: 720px; margin: 0 auto; }
  .add { display: flex; flex-direction: column; gap: var(--s2); margin-bottom: var(--s5); }
  .lab { display: inline-flex; align-items: center; gap: var(--s2); font-weight: 600; }
  h2 { margin: 0 0 var(--s2); font-size: 12px; font-weight: 650; text-transform: uppercase; letter-spacing: 0.06em; color: var(--fg-muted); }
  .note { margin: 0 0 var(--s4); }
  ul { list-style: none; margin: 0; padding: 0; }
  li { display: flex; align-items: center; gap: var(--s3); padding: var(--s2); border-radius: var(--radius); }
  li:hover { background: var(--bg-side); }
  .who { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.3; }
  .n { font-weight: 500; }
  .e { font-size: 12px; overflow: hidden; text-overflow: ellipsis; }
  .mod { padding: 1px var(--s2); border-radius: 999px; background: var(--accent-soft); color: var(--accent); font-size: 11px; font-weight: 600; }
  .slot { width: 28px; flex: none; }
  li:hover :global(.dots.reveal) { opacity: 1; }
</style>

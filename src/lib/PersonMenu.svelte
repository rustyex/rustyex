<script lang="ts">
  import { api } from "./api";
  import { app, setView, statusOf } from "./state.svelte";
  import { calling, prepareDial } from "./calling";
  import type { PhoneView } from "./types";
  import type { MenuItem } from "./menus/types";
  import { personMenuItems } from "./menus/person";
  import "./menus/favorites";
  import Avatar from "./Avatar.svelte";
  import Menu from "./Menu.svelte";
  import { statusInfo } from "./util";
  import { t } from "./i18n.svelte";

  const menu = $derived(app.personMenu);
  const person = $derived(menu?.person);
  const room = $derived(menu?.roomId ? app.rooms.find((r) => r.id === menu.roomId) : undefined);
  // With Webex Calling the menu offers the phone numbers of the person.
  let phones = $state<PhoneView[]>([]);
  $effect(() => {
    const id = person?.id;
    phones = [];
    if (!id || !calling.available) return;
    api.personProfile(id).then((p) => { if (person?.id === id) phones = p.phoneNumbers.slice(0, 2); }).catch(() => {});
  });
  const phoneItems = $derived<MenuItem[]>(phones.map((n, i) => ({
    label: t("menu.callNumber", { number: n.value }),
    icon: "phone",
    sep: i === 0,
    run: () => { close(); prepareDial(n.value); setView("calling"); },
  })));
  const items = $derived(person ? [...personMenuItems(person, room), ...phoneItems] : []);
  const info = $derived(statusInfo(person?.id ? statusOf(person.id) : null));

  function close() { app.personMenu = null; }
</script>

{#if menu && person}
  <Menu {items} x={menu.x} y={menu.y} align="right" width={224} extra={64} label={t("side.actionsFor", { title: person.name })} onclose={close} {header} />
{/if}

{#snippet header()}
  {#if person}
    <div class="head">
      <Avatar name={person.name} id={person.id ?? person.name} src={person.avatar} size={28} status={person.id ? statusOf(person.id) : null} />
      <span class="who"><span class="n">{person.name}</span>{#if info}<span class="s muted">{info.label}</span>{/if}</span>
    </div>
  {/if}
{/snippet}

<style>
  .head { display: flex; align-items: center; gap: var(--s2); padding: 6px 8px 8px; border-bottom: 1px solid var(--border); margin-bottom: 3px; }
  .who { display: flex; flex-direction: column; min-width: 0; line-height: 1.25; }
  .n { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .s { font-size: 12px; }
</style>

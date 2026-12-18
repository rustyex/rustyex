<script lang="ts">
  import { api, isTauri } from "./api";
  import { app, copyText, setPresence, setView, statusOf } from "./state.svelte";
  import { callPersonRef, isMe, messagePerson, openAddToSpace } from "./personActions";
  import type { PersonProfile } from "./types";
  import { errText, formatDate, formatLocalTime, formatRelative, statusInfo } from "./util";
  import { callsExternal, startPersonalMeeting } from "./calls/entry";
  import { showProfile } from "./personActions";
  import { rememberPersonalRoom } from "./personalRoom.svelte";
  import Modal from "./Modal.svelte";
  import Avatar from "./Avatar.svelte";
  import StatusGlyph from "./StatusGlyph.svelte";
  import Icon from "./Icon.svelte";
  import { ownStatus } from "./state/ownStatus.svelte";
  import { calling, prepareDial, telLink } from "./calling";
  import { profileAnchor } from "./profileAnchor.svelte";
  import { isVipPerson, toggleVip } from "./state/attention.svelte";
  import { t as tr, tOr } from "./i18n.svelte";

  /** The label of a phone number kind such as "work" or "mobile". */
  function phoneLabel(kind: string | null | undefined): string {
    if (!kind) return tr("space.profile.phone");
    return tOr("space.profile.phone." + kind, tr("space.profile.phone.kind", { kind: kind[0].toUpperCase() + kind.slice(1) }));
  }

  /** With Webex Calling the number opens the dial pad. Without it the number stays plain text. */
  function dial(e: Event, value: string) {
    e.preventDefault();
    prepareDial(value);
    app.profile = null;
    setView("calling");
  }

  let profile = $state<PersonProfile | null>(null);
  let error = $state("");
  let loading = $state(false);

  const ref = $derived(app.profile);
  const anchor = $derived(ref && profileAnchor.ref === ref ? { x: profileAnchor.x, y: profileAnchor.y } : null);
  const status = $derived(profile ? (statusOf(profile.id) ?? profile.status) : null);
  const info = $derived(statusInfo(status));

  $effect(() => {
    const r = app.profile;
    profile = null;
    error = "";
    if (!r?.id) { if (r) error = tr("space.profile.none"); return; }
    const id = r.id;
    loading = true;
    api.personProfile(id)
      .then((p) => { rememberPersonalRoom(p.id, p.personalRoomSip, p.personalRoomLink); if (app.profile?.id === id) { profile = p; setPresence([{ id: p.id, status: p.status }]); } })
      .catch((e) => { if (app.profile?.id === id) error = errText(e); })
      .finally(() => { if (app.profile?.id === id) loading = false; });
  });

  let tick = $state(Date.now());
  const localTime = $derived(profile?.timezone ? formatLocalTime(profile.timezone, tick) : null);
  $effect(() => { const t = setInterval(() => (tick = Date.now()), 30_000); return () => clearInterval(t); });
  const titleLine = $derived([profile?.title, profile?.department].filter(Boolean).join(", "));
  const otherSips = $derived(profile ? profile.sipAddresses.filter((s) => s !== profile!.personalRoomSip) : []);

  function joinRoom() {
    if (!profile) return;
    const p = profile;
    void startPersonalMeeting({ topic: null, link: p.personalRoomLink, sipAddress: p.personalRoomSip, meetingNumber: null, hostPin: null }, tr("space.profile.roomOf", { name: p.displayName }));
  }

  // Demo only. "?demo&profile=u-1" opens the card of that person.
  $effect(() => {
    const id = isTauri ? null : new URLSearchParams(location.search).get("profile");
    if (id && !app.profile) setTimeout(() => showProfile({ id, name: "", email: null, avatar: null }), 800);
  });

  const asRef = $derived(profile && ref ? { ...ref, id: profile.id, name: profile.displayName, email: profile.emails[0] ?? null, avatar: profile.avatar } : null);
</script>

{#if ref}
  <Modal title={tr("space.profile.title")} width={480} {anchor} onclose={() => (app.profile = null)}>
    <div class="top">
      <Avatar name={profile?.displayName ?? ref.name} id={ref.id ?? ref.name} src={profile?.avatar ?? ref.avatar} size={72} {status} />
      <div class="names">
        <h3>{profile?.displayName ?? (ref.name || tr("common.loading"))}{#if profile?.personType === "bot"}<span class="tag">{tr("space.profile.bot")}</span>{/if}</h3>
        {#if profile?.nickname}<span class="muted">{tr("space.profile.goesBy", { name: profile.nickname })}</span>{/if}
        {#if asRef && !isMe(asRef)}
          {@const vip = isVipPerson(asRef.id)}
          <button class="btn sm vip" class:on={vip} aria-pressed={vip} onclick={() => toggleVip(asRef)} title={vip ? tr("space.profile.removeVip") : tr("att.vipThrough")}><Icon name="star" size={13} /> {vip ? tr("space.profile.vip") : tr("space.profile.markVip")}</button>
        {/if}
      </div>
    </div>
    {#if error}<p class="muted">{error}</p>{:else if loading && !profile}<p class="muted">{tr("common.loading")}</p>{/if}
    {#if profile}
      <dl>
        {#if titleLine}<dt>{tr("space.profile.role")}</dt><dd><span class="v">{titleLine}</span></dd>{/if}
        {#if info}<dt>{tr("space.profile.status")}</dt><dd><span class="status" style:--c={info.color}>{#if info.glyph}<span class="glyph"><StatusGlyph glyph={info.glyph} /></span>{:else}<span class="d" class:ring={info.ring}></span>{/if}{info.label}</span></dd>{/if}
        {#if profile.id === app.me?.id && ownStatus.text}<dt>{tr("space.profile.statusText")}</dt><dd><span class="v">{ownStatus.text}</span></dd>{/if}
        {#if localTime}<dt>{tr("space.profile.localTime")}</dt><dd><span class="v">{localTime}</span></dd>{/if}
        {#each profile.emails as e (e)}
          <dt>{tr("space.profile.email")}</dt>
          <dd><span class="v">{e}</span><button class="icon-btn sm" onclick={() => copyText(e)} aria-label={tr("space.profile.copyEmail")} title={tr("space.profile.copyEmail")}><Icon name="copy" size={14} /></button></dd>
        {/each}
        {#each profile.phoneNumbers as n (n.value + n.kind)}
          <dt>{phoneLabel(n.kind)}</dt>
          <dd>{#if calling.available}<a class="v tel" href={telLink(n.value)} onclick={(e) => dial(e, n.value)} title={tr("space.profile.callWebex")}>{n.value}</a>{:else}<span class="v">{n.value}</span>{/if}<button class="icon-btn sm" onclick={() => copyText(n.value)} aria-label={tr("space.profile.copyPhone")} title={tr("space.profile.copyPhone")}><Icon name="copy" size={14} /></button></dd>
        {/each}
        {#if profile.extension}<dt>{tr("space.profile.extension")}</dt><dd><span class="v">{profile.extension}</span></dd>{/if}
        {#if profile.personalRoomLink || profile.personalRoomSip}
          {@const room = profile.personalRoomLink}
          {@const sip = profile.personalRoomSip}
          <dt>{tr("space.profile.personalRoom")}</dt>
          <dd>
            <span class="v">{room ?? sip}</span>
            <button class="btn sm" onclick={joinRoom} title={callsExternal() ? tr("space.profile.joinTitleWebex") : tr("space.profile.joinTitle")} aria-label={tr("space.profile.joinTitle")}><Icon name="video" size={14} /> {callsExternal() ? tr("space.profile.joinWebex") : tr("space.profile.join")}</button>
            {#if room}<button class="icon-btn sm" onclick={() => copyText(room)} aria-label={tr("space.profile.copyRoomLink")} title={tr("space.profile.copyRoomLink")}><Icon name="link" size={14} /></button>{/if}
            {#if sip}<button class="icon-btn sm" onclick={() => copyText(sip)} aria-label={tr("space.profile.copyRoomSip")} title={tr("space.profile.copyRoomSip")}><Icon name="phone" size={14} /></button>{/if}
          </dd>
        {/if}
        {#each otherSips as s (s)}
          <dt>{tr("space.copy.sip")}</dt>
          <dd><span class="v">{s}</span><button class="icon-btn sm" onclick={() => copyText(s)} aria-label={tr("space.profile.copySip")} title={tr("space.profile.copySip")}><Icon name="copy" size={14} /></button></dd>
        {/each}
        {#if profile.managerName}
          <dt>{tr("space.profile.manager")}</dt>
          <dd>
            {#if profile.managerId}
              {@const mid = profile.managerId}
              <button class="link v" onclick={() => showProfile({ id: mid, name: profile!.managerName!, email: null, avatar: null })}>{profile.managerName}</button>
            {:else}<span class="v">{profile.managerName}</span>{/if}
          </dd>
        {/if}
        {#if profile.address}<dt>{tr("space.profile.location")}</dt><dd><span class="v">{profile.address}</span></dd>{/if}
        {#if profile.created}<dt>{tr("space.profile.memberSince")}</dt><dd><span class="v">{formatDate(profile.created)}</span></dd>{/if}
        {#if profile.lastActivity}<dt>{tr("space.profile.lastActivity")}</dt><dd><span class="v">{formatRelative(profile.lastActivity)}</span></dd>{/if}
      </dl>
    {/if}
    {#snippet footer()}
      {#if asRef && !isMe(asRef)}
        <button class="btn" onclick={() => openAddToSpace(asRef)} title={tr("menu.addToSpace")} aria-label={tr("menu.addToSpace")}><Icon name="user-plus" size={15} /> {tr("space.profile.add")}</button>
        <button class="btn" onclick={() => callPersonRef(asRef, false)} title={tr("menu.audioCall")} aria-label={tr("menu.audioCall")}><Icon name="phone" size={15} /> {tr("space.profile.audio")}</button>
        <button class="btn" onclick={() => callPersonRef(asRef, true)} title={tr("menu.videoCall")} aria-label={tr("menu.videoCall")}><Icon name="video" size={15} /> {tr("space.profile.video")}</button>
        <button class="btn primary" onclick={() => messagePerson(asRef)}><Icon name="chat" size={15} /> {tr("menu.message")}</button>
      {:else}
        <button class="btn" onclick={() => (app.profile = null)}>{tr("common.close")}</button>
      {/if}
    {/snippet}
  </Modal>
{/if}

<style>
  .top { display: flex; align-items: center; gap: var(--s4); padding-bottom: var(--s2); }
  .names { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  h3 { margin: 0; font-size: 18px; font-weight: 650; overflow-wrap: anywhere; }
  .status { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--fg-muted); }
  .glyph { width: 14px; height: 14px; display: inline-flex; }
  .d { width: 9px; height: 9px; border-radius: 50%; background: var(--c); box-sizing: border-box; }
  .d.ring { background: transparent; border: 2px solid var(--c); }
  dl { margin: 0; display: grid; grid-template-columns: 110px 1fr; gap: var(--s2) var(--s3); align-items: center; }
  dt { color: var(--fg-muted); font-size: 12px; }
  dd { margin: 0; display: flex; align-items: center; gap: var(--s1); min-width: 0; }
  .v { overflow-wrap: anywhere; min-width: 0; }
  .tag { margin-left: var(--s2); padding: 1px 6px; border-radius: 4px; background: var(--bg-sunken); color: var(--fg-muted); font-size: 11px; font-weight: 600; vertical-align: middle; }
  .vip { align-self: flex-start; margin-top: 4px; }
  .vip.on { color: var(--accent); border-color: var(--accent); background: var(--accent-soft); }
  .link { background: none; border: 0; padding: 0; font: inherit; color: var(--accent); cursor: pointer; text-align: left; }
  .link:hover { text-decoration: underline; }
  .tel { color: var(--accent); text-decoration: none; }
  .tel:hover { text-decoration: underline; }
</style>

<script lang="ts">
  import { statusOf } from "./state.svelte";
  import { callPersonRef, messagePerson, refFromPerson } from "./personActions";
  import type { PersonView } from "./types";
  import Avatar from "./Avatar.svelte";
  import PersonLink from "./PersonLink.svelte";
  import Icon from "./Icon.svelte";
  import PersonDots from "./PersonDots.svelte";
  import { t } from "./i18n.svelte";

  interface Props { person: PersonView; active?: boolean; onhover?: () => void; id?: string }
  let { person, active = false, onhover, id }: Props = $props();
  const ref = $derived(refFromPerson(person));
  /** Title and department first, then the email. */
  const detail = $derived([person.title, person.department, person.email ?? t("space.person.noEmail")].filter(Boolean).join(" · "));
</script>

<div class="row" class:active {id} onpointermove={onhover} role="presentation">
  <button class="main" type="button" tabindex="-1" onclick={() => messagePerson(ref)}>
    <PersonLink person={ref} kind="avatar"><Avatar name={person.displayName} id={person.id} src={person.avatar} size={30} status={statusOf(person.id) ?? person.status} /></PersonLink>
    <span class="who"><span class="n">{person.displayName}</span><span class="e muted" title={detail}>{detail}</span></span>
  </button>
  <span class="acts">
    <button class="btn small" type="button" onclick={() => messagePerson(ref)} aria-label={t("space.person.message", { name: person.displayName })}><Icon name="chat" size={14} /> {t("menu.message")}</button>
    <button class="icon-btn sm" type="button" onclick={() => callPersonRef(ref, false)} aria-label={t("space.person.audio", { name: person.displayName })} title={t("menu.audioCall")}><Icon name="phone" size={15} /></button>
    <button class="icon-btn sm" type="button" onclick={() => callPersonRef(ref, true)} aria-label={t("space.person.video", { name: person.displayName })} title={t("menu.videoCall")}><Icon name="video" size={15} /></button>
    <PersonDots person={ref} />
  </span>
</div>

<style>
  .row { display: flex; align-items: center; gap: var(--s2); padding: 3px 8px; border-radius: var(--radius); }
  .row.active { background: var(--bg-active); }
  .main { flex: 1; min-width: 0; display: flex; align-items: center; gap: var(--s3); text-align: left; padding: 3px 0; }
  .who { display: flex; flex-direction: column; min-width: 0; line-height: 1.3; }
  .n { font-weight: 550; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .e { font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .acts { display: flex; align-items: center; gap: 2px; flex: none; }
  .btn.small { padding: 2px 8px; font-size: 12px; }
</style>

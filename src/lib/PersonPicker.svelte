<script lang="ts">
  import { api } from "./api";
  import type { PersonView } from "./types";
  import { notify } from "./state.svelte";
  import { errText } from "./util";
  import Avatar from "./Avatar.svelte";
  import { t } from "./i18n.svelte";

  interface Props { onpick: (p: PersonView) => void; placeholder?: string; exclude?: string[]; label?: string }
  let { onpick, placeholder, exclude = [], label }: Props = $props();

  let query = $state("");
  let results = $state<PersonView[]>([]);
  let busy = $state(false);
  let active = $state(0);
  let seq = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const id = "pp-" + Math.random().toString(36).slice(2, 8);

  const shown = $derived(results.filter((p) => !exclude.includes(p.id) && !exclude.includes(p.email ?? "")));
  const showList = $derived(query.trim().length >= 2 && !busy);

  function oninput() {
    clearTimeout(timer);
    const q = query.trim();
    active = 0;
    if (q.length < 2) { results = []; busy = false; return; }
    busy = true;
    const mine = ++seq;
    timer = setTimeout(async () => {
      try {
        const res = await api.searchPeople(q);
        if (mine === seq) results = res;
      } catch (e) {
        if (mine === seq) { results = []; notify(t("space.picker.failed", { error: errText(e) })); }
      } finally {
        if (mine === seq) busy = false;
      }
    }, 250);
  }

  function pick(p: PersonView) {
    onpick(p);
    query = "";
    results = [];
  }

  function keydown(e: KeyboardEvent) {
    if (e.key === "ArrowDown") { active = Math.min(active + 1, shown.length - 1); e.preventDefault(); }
    else if (e.key === "ArrowUp") { active = Math.max(active - 1, 0); e.preventDefault(); }
    else if (e.key === "Enter" && shown[active]) { e.preventDefault(); pick(shown[active]); }
  }
</script>

<div class="pp">
  <input
    type="text" bind:value={query} {oninput} onkeydown={keydown} placeholder={placeholder ?? t("space.people.search")} aria-label={label ?? t("space.picker.label")}
    role="combobox" aria-expanded={showList && shown.length > 0} aria-controls={id} aria-autocomplete="list" aria-activedescendant={shown.length ? id + "-" + active : undefined}
    autocomplete="off" spellcheck="false"
  />
  {#if query.trim().length >= 2}
    <ul {id} role="listbox" aria-label={t("space.picker.results")}>
      {#each shown as p, i (p.id)}
        <li id="{id}-{i}" role="option" aria-selected={i === active}>
          <button type="button" class:active={i === active} onclick={() => pick(p)} onpointermove={() => (active = i)} tabindex="-1">
            <Avatar name={p.displayName} id={p.id} src={p.avatar} size={28} />
            <span class="who"><span class="n">{p.displayName}</span><span class="e muted">{p.email ?? t("space.person.noEmail")}</span></span>
          </button>
        </li>
      {/each}
      {#if busy}<li class="note muted">{t("space.picker.searching")}</li>
      {:else if shown.length === 0}<li class="note muted">{t("space.picker.none")}</li>{/if}
    </ul>
  {/if}
</div>

<style>
  .pp { position: relative; }
  input { width: 100%; }
  ul { list-style: none; margin: var(--s1) 0 0; padding: var(--s1); max-height: 220px; overflow-y: auto; background: var(--bg-elev); border: 1px solid var(--border); border-radius: var(--radius); }
  li button { display: flex; align-items: center; gap: var(--s3); width: 100%; padding: 6px var(--s2); border-radius: var(--radius-sm); }
  li button.active { background: var(--bg-hover); }
  .who { display: flex; flex-direction: column; min-width: 0; line-height: 1.3; }
  .n { font-weight: 500; }
  .e { font-size: 12px; overflow: hidden; text-overflow: ellipsis; }
  .note { padding: var(--s2); font-size: 12px; }
</style>

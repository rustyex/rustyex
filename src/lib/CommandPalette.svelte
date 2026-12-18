<script lang="ts">
  import { t } from "./i18n.svelte";
  import { tick, untrack } from "svelte";
  import { actions, app, selectRoom } from "./state.svelte";
  import { messagePerson, refFromPerson } from "./personActions";
  import { createPeopleSearch, PEOPLE_MIN_CHARS } from "./peopleSearch.svelte";
  import type { PersonView } from "./types";
  import TeamIcon from "./TeamIcon.svelte";
  import { displayTitle } from "./state/spaceTitle";
  import { avatars, teamAvatar } from "./state/avatars.svelte";
  import Avatar from "./Avatar.svelte";
  import PersonResult from "./PersonResult.svelte";
  import { DEFAULT_HOTKEY, hotkeySymbols } from "./hotkey";

  const hotkeyKeys = $derived(hotkeySymbols(app.settings.globalHotkey ?? DEFAULT_HOTKEY));

  interface Item { id: string; title: string; hint?: string; team?: { id: string | null; name: string }; avatar?: string | null; kind: "Action" | "Room"; run: () => void }

  let query = $state("");
  let active = $state(0);
  let input = $state<HTMLInputElement>();
  const dir = createPeopleSearch();

  function score(title: string, q: string): number {
    const t = title.toLowerCase();
    if (!q) return 1;
    const idx = t.indexOf(q);
    if (idx >= 0) return 100 - idx;
    // simple subsequence match
    let i = 0;
    for (const ch of t) if (ch === q[i]) i++;
    return i === q.length ? 1 : 0;
  }

  const items = $derived.by(() => {
    const q = query.trim().toLowerCase();
    const all: Item[] = [
      ...actions().map((a): Item => ({ ...a, kind: "Action" })),
      ...app.rooms.map((r): Item => ({
        id: "room-" + r.id, title: displayTitle(r), kind: "Room", avatar: avatars.byRoom[r.id] ?? null, team: r.teamId ? { id: r.teamId, name: r.teamName ?? "" } : undefined,
        hint: r.unreadCount > 0 ? t("space.pal.unread", { n: r.unreadCount }) : r.teamName ?? (r.isDirect ? t("side.direct") : ""),
        run: () => void selectRoom(r.id),
      })),
    ];
    return all
      .map((it) => ({ it, s: score(it.title, q) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .map((x) => x.it)
      .slice(0, 50);
  });

  // People come after rooms and actions. Keyboard navigation covers both lists.
  const people = $derived<PersonView[]>(dir.results.slice(0, 8));
  const total = $derived(items.length + people.length);

  $effect(() => {
    const open = app.paletteOpen;
    untrack(() => {
      if (open) {
        query = app.paletteSeed;
        app.paletteSeed = "";
        dir.set(query);
        active = 0;
        tick().then(() => input?.focus());
      } else {
        dir.clear();
      }
    });
  });
  $effect(() => { void query; active = 0; });

  function run(it: Item) {
    app.paletteOpen = false;
    it.run();
  }

  function keydown(e: KeyboardEvent) {
    if (e.key === "ArrowDown") { active = Math.min(active + 1, total - 1); e.preventDefault(); }
    else if (e.key === "ArrowUp") { active = Math.max(active - 1, 0); e.preventDefault(); }
    else if (e.key === "Enter" && total > 0) {
      e.preventDefault();
      if (active < items.length) run(items[active]);
      else void messagePerson(refFromPerson(people[active - items.length]));
    } else return;
    tick().then(() => document.getElementById("cmd-" + active)?.scrollIntoView({ block: "nearest" }));
  }
</script>

{#if app.paletteOpen}
  <div class="backdrop" role="presentation" onpointerdown={() => (app.paletteOpen = false)}>
    <div class="glass panel" role="dialog" aria-modal="true" aria-label={t("palette.label")} tabindex="-1" onpointerdown={(e) => e.stopPropagation()} onkeydown={keydown}>
      <input bind:this={input} bind:value={query} oninput={() => dir.set(query)} placeholder={t("palette.ph")} aria-label={t("palette.command")} role="combobox" aria-expanded="true" aria-controls="cmd-list" aria-activedescendant={total ? "cmd-" + active : undefined} />
      <ul id="cmd-list" role="listbox">
        {#each items as it, i (it.id)}
          <li id="cmd-{i}" role="option" aria-selected={i === active}>
            <button class:active={i === active} tabindex="-1" onclick={() => run(it)} onpointermove={() => (active = i)}>
              <span class="kind muted">{it.kind === "Action" ? t("space.pal.action") : t("space.pal.room")}</span>
              {#if it.avatar}<Avatar name={it.title} id={it.id} src={it.avatar} square size={18} />{:else if it.team}<TeamIcon name={it.team.name} id={it.team.id} size={16} src={teamAvatar(it.team.id)} />{/if}
              <span class="t">{it.title}</span>
              {#if it.hint}<span class="hint muted">{it.hint}</span>{/if}
            </button>
          </li>
        {/each}
        {#if people.length > 0}<li class="sec" role="presentation">{t("space.pal.people")}</li>{/if}
        {#each people as person, j (person.id)}
          {@const i = items.length + j}
          <li role="option" aria-selected={i === active}>
            <PersonResult {person} id="cmd-{i}" active={i === active} onhover={() => (active = i)} />
          </li>
        {/each}
        {#if total === 0}<li class="none muted">{dir.busy ? t("palette.searching") : t("palette.none")}</li>
        {:else if dir.busy}<li class="none muted">{t("palette.people")}</li>{/if}
        {#if !dir.busy && people.length === 0 && query.trim().length >= PEOPLE_MIN_CHARS}<li class="none muted">{t("space.pal.noPerson")}</li>{/if}
      </ul>
      {#if hotkeyKeys}<p class="foot muted">{t("palette.footBefore")} <kbd>{hotkeyKeys}</kbd></p>{/if}
    </div>
  </div>
{/if}

<style>
  .backdrop { position: fixed; inset: 0; z-index: 40; background: var(--overlay); display: flex; justify-content: center; align-items: flex-start; padding-top: 14vh; }
  .panel { width: min(640px, 92vw); max-height: 64vh; display: flex; flex-direction: column; border: 1px solid var(--border); border-radius: var(--radius-glass-lg); overflow: hidden; }
  input { margin: 10px; }
  ul { list-style: none; margin: 0; padding: 0 4px 4px; overflow-y: auto; }
  li button { display: flex; align-items: center; gap: var(--s2); width: 100%; padding: 6px var(--s2); border-radius: 10px; }
  li button.active { background: var(--bg-active); }
  .kind { width: 52px; font-size: 12px; text-transform: uppercase; letter-spacing: 0.04em; }
  .t { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .hint { font-size: 12px; }
  .sec { padding: 8px 8px 2px; font-size: 12px; font-weight: 650; text-transform: uppercase; letter-spacing: 0.06em; color: var(--fg-muted); }
  .none { padding: 10px; }
  .foot { margin: 0; padding: 6px 12px; border-top: 1px solid var(--border); font-size: 12px; }
</style>

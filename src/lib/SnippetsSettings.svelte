<script lang="ts">
  import { device, t } from "./i18n.svelte";
  import { deleteSnippet, newSnippetId, saveSnippet, snippets } from "./state/snippets.svelte";
  import { MAX_TEXT, PLACEHOLDERS, type Snippet } from "./snippets";
  import Icon from "./Icon.svelte";

  let draft = $state<Snippet | null>(null);
  let error = $state("");
  let area = $state<HTMLTextAreaElement>();

  const edit = (s: Snippet | null) => { draft = s ? { ...s } : { id: newSnippetId(), trigger: "", text: "" }; error = ""; };

  function submit(e: Event) {
    e.preventDefault();
    if (!draft) return;
    const err = saveSnippet({ ...draft, text: draft.text.replace(/\s+$/, "") });
    if (err) { error = err; return; }
    draft = null;
  }

  function addPlaceholder(p: string) {
    if (!draft) return;
    const a = area?.selectionStart ?? draft.text.length;
    const b = area?.selectionEnd ?? a;
    draft.text = draft.text.slice(0, a) + p + draft.text.slice(b);
    const pos = a + p.length;
    queueMicrotask(() => { area?.focus(); area?.setSelectionRange(pos, pos); });
  }
</script>

<section class="snips" aria-label={t("cfg.snip.title")}>
  <h3>{t("cfg.snip.title")}</h3>
  <small class="muted">{t("cfg.snip.intro", { date: "{date}", time: "{time}", clipboard: "{clipboard}", name: "{name}", device: device() })}</small>
  {#if snippets.list.length === 0 && !draft}
    <p class="muted none">{t("cfg.snip.none")}</p>
  {/if}
  <ul>
    {#each snippets.list as s (s.id)}
      <li>
        <span class="d"><b>;{s.trigger}</b> <span class="muted">{s.text.replace(/\s+/g, " ").slice(0, 80)}</span></span>
        <span class="btns">
          <button class="icon-btn sm" onclick={() => edit(s)} aria-label={t("cfg.snip.editAria", { trigger: s.trigger })} title={t("cfg.snip.edit")}><Icon name="edit" size={13} /></button>
          <button class="icon-btn sm" onclick={() => deleteSnippet(s.id)} aria-label={t("cfg.snip.deleteAria", { trigger: s.trigger })} title={t("common.delete")}><Icon name="trash" size={13} /></button>
        </span>
      </li>
    {/each}
  </ul>
  {#if draft}
    <form onsubmit={submit}>
      <div class="line">
        <label for="sn-trigger">{t("cfg.snip.name")}</label>
        <input id="sn-trigger" bind:value={draft.trigger} placeholder={t("cfg.snip.namePh")} maxlength="24" autocomplete="off" spellcheck="false" />
      </div>
      <div class="line top">
        <label for="sn-text">{t("cfg.snip.text")}</label>
        <textarea id="sn-text" bind:this={area} bind:value={draft.text} rows="4" maxlength={MAX_TEXT} placeholder={t("cfg.snip.textPh")}></textarea>
      </div>
      <div class="line">
        <span class="lbl muted">{t("cfg.snip.insert")}</span>
        <span class="ph">
          {#each PLACEHOLDERS as p (p)}<button type="button" class="btn sm" onclick={() => addPlaceholder(p)}>{p}</button>{/each}
        </span>
      </div>
      {#if error}<p class="err" role="alert">{error}</p>{/if}
      <div class="line end">
        <button type="button" class="btn" onclick={() => (draft = null)}>{t("common.cancel")}</button>
        <button type="submit" class="btn primary">{t("cfg.snip.save")}</button>
      </div>
    </form>
  {:else}
    <div><button class="btn" onclick={() => edit(null)}>{t("cfg.snip.add")}</button></div>
  {/if}
</section>

<style>
  .snips { display: flex; flex-direction: column; gap: var(--s2); padding-top: var(--s3); border-top: 1px solid var(--border); }
  h3 { margin: 0; font-size: 13px; font-weight: 650; }
  small { display: block; font-size: 12px; }
  .none { margin: 0; font-size: 13px; }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--s1); }
  li { display: flex; align-items: center; justify-content: space-between; gap: var(--s2); padding: var(--s1) var(--s2); border: 1px solid var(--border); border-radius: var(--radius); }
  .d { font-size: 13px; min-width: 0; overflow-wrap: anywhere; }
  .btns { display: inline-flex; flex: none; }
  form { display: flex; flex-direction: column; gap: var(--s2); padding: var(--s2); border: 1px solid var(--border); border-radius: var(--radius); }
  .line { display: flex; align-items: center; gap: var(--s2); }
  .line.top { align-items: flex-start; }
  .line label, .lbl { width: 80px; flex: none; font-weight: 500; }
  .line input, .line textarea { flex: 1; min-width: 0; }
  .line textarea { resize: vertical; }
  .ph { display: flex; flex-wrap: wrap; gap: var(--s1); }
  .line.end { justify-content: flex-end; }
  .err { margin: 0; color: var(--danger, #c0392b); font-size: 12px; }
</style>

<script lang="ts">
  import { DEVICE } from "./platform";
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

<section class="snips" aria-label="Snippets">
  <h3>Snippets</h3>
  <small class="muted">Type a semicolon in the composer to search your snippets. The placeholders are {"{date}"}, {"{time}"}, {"{clipboard}"} and {"{name}"}. The name is the first name of the other person in a direct space. Snippets stay on this {DEVICE}.</small>
  {#if snippets.list.length === 0 && !draft}
    <p class="muted none">No snippets yet.</p>
  {/if}
  <ul>
    {#each snippets.list as s (s.id)}
      <li>
        <span class="d"><b>;{s.trigger}</b> <span class="muted">{s.text.replace(/\s+/g, " ").slice(0, 80)}</span></span>
        <span class="btns">
          <button class="icon-btn sm" onclick={() => edit(s)} aria-label="Edit the snippet {s.trigger}" title="Edit"><Icon name="edit" size={13} /></button>
          <button class="icon-btn sm" onclick={() => deleteSnippet(s.id)} aria-label="Delete the snippet {s.trigger}" title="Delete"><Icon name="trash" size={13} /></button>
        </span>
      </li>
    {/each}
  </ul>
  {#if draft}
    <form onsubmit={submit}>
      <div class="line">
        <label for="sn-trigger">Name</label>
        <input id="sn-trigger" bind:value={draft.trigger} placeholder="thanks" maxlength="24" autocomplete="off" spellcheck="false" />
      </div>
      <div class="line top">
        <label for="sn-text">Text</label>
        <textarea id="sn-text" bind:this={area} bind:value={draft.text} rows="4" maxlength={MAX_TEXT} placeholder="Thanks {'{name}'}."></textarea>
      </div>
      <div class="line">
        <span class="lbl muted">Insert</span>
        <span class="ph">
          {#each PLACEHOLDERS as p (p)}<button type="button" class="btn sm" onclick={() => addPlaceholder(p)}>{p}</button>{/each}
        </span>
      </div>
      {#if error}<p class="err" role="alert">{error}</p>{/if}
      <div class="line end">
        <button type="button" class="btn" onclick={() => (draft = null)}>Cancel</button>
        <button type="submit" class="btn primary">Save snippet</button>
      </div>
    </form>
  {:else}
    <div><button class="btn" onclick={() => edit(null)}>Add snippet</button></div>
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

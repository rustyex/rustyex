<script lang="ts">
  import { bookmarks, bookmarksOf, deleteBookmark, moveBookmarkBy, saveBookmark } from "./state/bookmarks.svelte";
  import { MAX_BOOKMARKS } from "./bookmarks";
  import { openInBrowser } from "./calls/entry";
  import Icon from "./Icon.svelte";
  import Modal from "./Modal.svelte";
  import { t } from "./i18n.svelte";

  let { roomId }: { roomId: string } = $props();
  const list = $derived(bookmarksOf(roomId));
  let editing = $state(false);

  let title = $state("");
  let url = $state("");
  let error = $state("");
  const form = $derived(bookmarks.form?.roomId === roomId ? bookmarks.form : null);

  $effect(() => {
    if (form) {
      const b = list.find((x) => x.id === form.id);
      title = b?.title ?? "";
      url = b?.url ?? "";
      error = "";
    }
  });

  const openForm = (id: string | null) => { bookmarks.form = { roomId, id }; };
  const closeForm = () => { bookmarks.form = null; };

  function submit(e: Event) {
    e.preventDefault();
    if (!form) return;
    const err = saveBookmark(roomId, form.id, title, url);
    if (err) { error = err; return; }
    closeForm();
  }
</script>

<div class="bar" role="toolbar" aria-label={t("space.bm.label")}>
  {#each list as b, i (b.id)}
    <span class="item" class:editing>
      {#if editing}
        <button class="icon-btn sm" disabled={i === 0} onclick={() => moveBookmarkBy(roomId, b.id, -1)} aria-label={t("space.bm.moveLeft", { title: b.title })} title={t("space.bm.moveLeftTitle")}>&lsaquo;</button>
      {/if}
      <button class="link" onclick={() => (editing ? openForm(b.id) : void openInBrowser(b.url))} title={editing ? t("space.bm.edit", { url: b.url }) : b.url}>
        <Icon name={editing ? "edit" : "link"} size={12} /><span class="t">{b.title}</span>
      </button>
      {#if editing}
        <button class="icon-btn sm" disabled={i === list.length - 1} onclick={() => moveBookmarkBy(roomId, b.id, 1)} aria-label={t("space.bm.moveRight", { title: b.title })} title={t("space.bm.moveRightTitle")}>&rsaquo;</button>
        <button class="icon-btn sm" onclick={() => deleteBookmark(roomId, b.id)} aria-label={t("space.bm.remove", { title: b.title })} title={t("common.remove")}><Icon name="close" size={12} /></button>
      {/if}
    </span>
  {/each}
  <button class="add" onclick={() => openForm(null)} disabled={list.length >= MAX_BOOKMARKS} aria-label={t("space.bm.add")} title={t("space.bm.add")}><Icon name="plus" size={12} /><span>{t("space.bm.addLink")}</span></button>
  {#if list.length > 0}
    <button class="add" onclick={() => (editing = !editing)} aria-pressed={editing} title={t("space.bm.editHint")}>{editing ? t("common.done") : t("menu.edit")}</button>
  {/if}
</div>

{#if form}
  <Modal title={form.id ? t("space.bm.editTitle") : t("space.bm.add")} width={420} onclose={closeForm}>
    <form id="bm-form-{roomId}" onsubmit={submit}>
      <label for="bm-url">{t("space.bm.url")}</label>
      <input id="bm-url" bind:value={url} placeholder="https://example.com" autocomplete="off" data-autofocus />
      <label for="bm-title">{t("space.bm.name")}</label>
      <input id="bm-title" bind:value={title} maxlength="60" placeholder={t("space.bm.optional")} autocomplete="off" />
      {#if error}<p class="err" role="alert">{error}</p>{/if}
    </form>
    {#snippet footer()}
      <button class="btn" onclick={closeForm}>{t("common.cancel")}</button>
      <button class="btn primary" type="submit" form="bm-form-{roomId}" disabled={!url.trim()}>{t("common.save")}</button>
    {/snippet}
  </Modal>
{/if}

<style>
  .bar { display: flex; align-items: center; gap: var(--s1); flex-wrap: wrap; padding: var(--s1) var(--pad); border-bottom: 1px solid var(--glass-border); }
  .item { display: inline-flex; align-items: center; gap: 2px; max-width: 220px; }
  .link { display: inline-flex; align-items: center; gap: 4px; max-width: 180px; height: 24px; padding: 0 var(--s2); border: 1px solid var(--border); border-radius: 999px; background: color-mix(in srgb, var(--bg-sunken) 70%, transparent); color: var(--fg); font-size: 12px; }
  .link:hover { background: var(--bg-hover); }
  .t { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .add { display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 var(--s2); border: 1px dashed var(--border); border-radius: 999px; background: transparent; color: var(--fg-muted); font-size: 12px; }
  .add:hover:not(:disabled) { color: var(--fg); background: var(--bg-hover); }
  .err { margin: 0; color: var(--danger); font-size: 12px; }
</style>

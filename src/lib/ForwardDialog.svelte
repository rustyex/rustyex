<script module lang="ts">
  import type { MessageView } from "./types";
  // The message that the dialog forwards. null keeps the dialog closed.
  let source = $state<MessageView | null>(null);

  /** Opens the forward dialog for one message. The message menu calls this. */
  export function openForward(message: MessageView) { source = message; }
  export function closeForward() { source = null; }
</script>

<script lang="ts">
  import { app, notify } from "./state.svelte";
  import { api } from "./api";
  import type { PersonView } from "./types";
  import { errText } from "./util";
  import { t, tn } from "./i18n.svelte";
  import Modal from "./Modal.svelte";
  import PersonPicker from "./PersonPicker.svelte";
  import Avatar from "./Avatar.svelte";
  import { roomLabel } from "./state/roomLabel.svelte";
  import { displayTitle } from "./state/spaceTitle";

  type Target = { kind: "room"; id: string; name: string } | { kind: "person"; email: string; name: string };

  let filter = $state("");
  let comment = $state("");
  let target = $state<Target | null>(null);
  let busy = $state(false);

  const spaces = $derived.by(() => {
    const q = filter.trim().toLowerCase();
    return app.rooms.filter((r) => !q || displayTitle(r).toLowerCase().includes(q) || r.title.toLowerCase().includes(q)).slice(0, 60);
  });
  const fileCount = $derived(source?.files.length ?? 0);
  const roomTitle = $derived(roomLabel(source?.roomId) || t("dialog.forward.thisSpace"));

  // Reset the form each time the dialog opens for a new message.
  $effect(() => {
    if (source) { filter = ""; comment = ""; target = null; busy = false; }
  });

  function pickPerson(p: PersonView) {
    if (!p.email) { notify(t("dialog.noEmail", { name: p.displayName })); return; }
    target = { kind: "person", email: p.email, name: p.displayName };
  }

  async function send(e?: Event) {
    e?.preventDefault();
    if (!source || !target || busy) return;
    busy = true;
    try {
      await api.forwardMessage(
        source.id,
        target.kind === "room" ? target.id : null,
        target.kind === "person" ? target.email : null,
        comment.trim(),
      );
      notify(t("dialog.forward.done", { name: target.name }));
      source = null;
    } catch (err) {
      notify(t("dialog.forward.failed", { error: errText(err) }));
    } finally {
      busy = false;
    }
  }

  function preview(text: string) { return text.length > 160 ? text.slice(0, 160) + "..." : text; }
</script>

{#if source}
  <Modal title={t("dialog.forward.title")} onclose={closeForward} width={480}>
    <form id="forward-form" onsubmit={send}>
      <blockquote>
        <span class="from">{t("dialog.forward.from", { author: source.authorName, room: roomTitle })}</span>
        {#if source.text}<span class="body">{preview(source.text)}</span>{/if}
        {#if fileCount > 0}<span class="files muted">{tn("dialog.forward.files", fileCount)}</span>{/if}
      </blockquote>

      <span class="lab">{t("dialog.forward.to")}</span>
      {#if target}
        <div class="picked">
          <span class="n">{target.name}</span>
          <button type="button" class="btn sm" onclick={() => (target = null)}>{t("dialog.forward.change")}</button>
        </div>
      {:else}
        <input type="search" bind:value={filter} placeholder={t("dialog.forward.filterPlaceholder")} aria-label={t("dialog.filterSpaces")} data-autofocus />
        <ul class="spaces" aria-label={t("dialog.forward.spaces")}>
          {#each spaces as r (r.id)}
            <li>
              <button type="button" class="row" onclick={() => (target = { kind: "room", id: r.id, name: displayTitle(r) })}>
                <Avatar name={displayTitle(r)} id={r.id} src={r.avatar} size={24} />
                <span class="t">{displayTitle(r)}</span>
              </button>
            </li>
          {:else}
            <li class="muted empty">{t("dialog.forward.noMatch")}</li>
          {/each}
        </ul>
        <span class="lab">{t("dialog.forward.orPerson")}</span>
        <PersonPicker onpick={pickPerson} label={t("dialog.forward.searchPeople")} />
      {/if}

      <label for="fw-comment">{t("dialog.forward.comment")}</label>
      <textarea id="fw-comment" bind:value={comment} rows="2" placeholder={t("dialog.forward.commentPlaceholder")}></textarea>
    </form>
    {#snippet footer()}
      <button class="btn" onclick={closeForward}>{t("common.cancel")}</button>
      <button class="btn primary" type="submit" form="forward-form" disabled={!target || busy}>{busy ? t("dialog.forward.forwarding") : t("dialog.forward.submit")}</button>
    {/snippet}
  </Modal>
{/if}

<style>
  form { display: flex; flex-direction: column; gap: var(--s2); }
  label, .lab { font-weight: 600; margin-top: var(--s1); }
  textarea { resize: vertical; }
  blockquote { margin: 0; padding: var(--s2) var(--s3); border-left: 3px solid var(--border-strong); background: var(--bg-hover, transparent); border-radius: var(--radius); display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .from { font-size: 12px; font-weight: 600; }
  .body { overflow-wrap: anywhere; white-space: pre-wrap; }
  .files { font-size: 12px; }
  .spaces { list-style: none; margin: 0; padding: 0; max-height: 180px; overflow-y: auto; border: 1px solid var(--border); border-radius: var(--radius); }
  .row { display: flex; align-items: center; gap: var(--s3); width: 100%; padding: var(--s2) var(--s3); background: none; border: 0; text-align: left; color: inherit; cursor: pointer; }
  .row:hover, .row:focus-visible { background: var(--bg-hover, rgba(127, 127, 127, 0.12)); }
  .t { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .empty { padding: var(--s3); }
  .picked { display: flex; align-items: center; justify-content: space-between; gap: var(--s3); padding: var(--s2) var(--s3); border: 1px solid var(--border-strong); border-radius: var(--radius); }
</style>

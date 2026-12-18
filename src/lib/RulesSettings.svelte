<script lang="ts">
  import { DEVICE } from "./platform";
  import { deleteRule, moveRule, newRuleId, rules, saveRule } from "./state/rules.svelte";
  import { ACTION_LABELS, describeRule, type ActionKind, type NameOp, type NotifyValue, type Rule, type SpaceType } from "./rules";
  import Icon from "./Icon.svelte";

  let draft = $state<Rule | null>(null);
  let error = $state("");

  const blank = (): Rule => ({ id: newRuleId(), nameOp: "contains", nameText: "", spaceType: "any", action: "folder", value: "" });
  function edit(r: Rule | null) { draft = r ? { ...r } : blank(); error = ""; }
  function setAction(a: ActionKind) {
    if (!draft) return;
    draft.action = a;
    draft.value = a === "notify" ? "mentions" : "";
  }
  function submit(e: Event) {
    e.preventDefault();
    if (!draft) return;
    const err = saveRule({ ...draft, nameText: draft.nameText.trim(), value: draft.value.trim() });
    if (err) { error = err; return; }
    draft = null;
  }
</script>

<section class="rules" aria-label="Rules for spaces">
  <h3>Rules for spaces</h3>
  <small class="muted">Rules run on this {DEVICE} when the app starts, when a new space appears and when the day changes. Webex does not know them. A later rule wins over an earlier one.</small>
  {#if rules.list.length === 0 && !draft}
    <p class="muted none">No rules yet.</p>
  {/if}
  <ul>
    {#each rules.list as r, i (r.id)}
      <li>
        <span class="d">{describeRule(r)}</span>
        <span class="btns">
          <button class="icon-btn sm" disabled={i === 0} onclick={() => moveRule(r.id, -1)} aria-label="Move up" title="Move up">&uarr;</button>
          <button class="icon-btn sm" disabled={i === rules.list.length - 1} onclick={() => moveRule(r.id, 1)} aria-label="Move down" title="Move down">&darr;</button>
          <button class="icon-btn sm" onclick={() => edit(r)} aria-label="Edit rule" title="Edit"><Icon name="edit" size={13} /></button>
          <button class="icon-btn sm" onclick={() => deleteRule(r.id)} aria-label="Delete rule" title="Delete"><Icon name="trash" size={13} /></button>
        </span>
      </li>
    {/each}
  </ul>
  {#if draft}
    <form onsubmit={submit}>
      <div class="line">
        <label for="rl-type">Space type</label>
        <select id="rl-type" bind:value={draft.spaceType}>
          {#each [["any", "Any"], ["group", "Group space"], ["direct", "Direct space"]] as [v, l] (v)}<option value={v as SpaceType}>{l}</option>{/each}
        </select>
      </div>
      <div class="line">
        <label for="rl-op">Name</label>
        <select id="rl-op" bind:value={draft.nameOp}>
          {#each [["contains", "contains"], ["startsWith", "starts with"], ["endsWith", "ends with"], ["equals", "is"]] as [v, l] (v)}<option value={v as NameOp}>{l}</option>{/each}
        </select>
        <input aria-label="Name text" bind:value={draft.nameText} placeholder="Any name" maxlength="80" autocomplete="off" />
      </div>
      <div class="line">
        <label for="rl-act">Action</label>
        <select id="rl-act" value={draft.action} onchange={(e) => setAction(e.currentTarget.value as ActionKind)}>
          {#each Object.entries(ACTION_LABELS) as [v, l] (v)}<option value={v}>{l}</option>{/each}
        </select>
        {#if draft.action === "folder"}
          <input aria-label="Folder name" bind:value={draft.value} placeholder="Folder name" maxlength="40" autocomplete="off" />
        {:else if draft.action === "notify"}
          <select aria-label="Notification level" bind:value={draft.value}>
            {#each [["all", "All messages"], ["mentions", "Mentions only"], ["off", "Nothing"]] as [v, l] (v)}<option value={v as NotifyValue}>{l}</option>{/each}
          </select>
        {/if}
      </div>
      {#if error}<p class="err" role="alert">{error}</p>{/if}
      <div class="line end">
        <button type="button" class="btn" onclick={() => (draft = null)}>Cancel</button>
        <button type="submit" class="btn primary">Save rule</button>
      </div>
    </form>
  {:else}
    <div><button class="btn" onclick={() => edit(null)}>Add rule</button></div>
  {/if}
</section>

<style>
  .rules { display: flex; flex-direction: column; gap: var(--s2); padding-top: var(--s3); border-top: 1px solid var(--border); }
  h3 { margin: 0; font-size: 13px; font-weight: 650; }
  small { display: block; font-size: 12px; }
  .none { margin: 0; font-size: 13px; }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--s1); }
  li { display: flex; align-items: center; justify-content: space-between; gap: var(--s2); padding: var(--s1) var(--s2); border: 1px solid var(--border); border-radius: var(--radius); }
  .d { font-size: 13px; min-width: 0; overflow-wrap: anywhere; }
  .btns { display: inline-flex; flex: none; }
  form { display: flex; flex-direction: column; gap: var(--s2); padding: var(--s2); border: 1px solid var(--border); border-radius: var(--radius); }
  .line { display: flex; align-items: center; gap: var(--s2); }
  .line label { width: 80px; flex: none; font-weight: 500; }
  .line input, .line select { flex: 1; min-width: 0; }
  .line.end { justify-content: flex-end; }
  .err { margin: 0; color: var(--danger, #c0392b); font-size: 12px; }
</style>

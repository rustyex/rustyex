<script lang="ts">
  import { device, t, tOr, type MessageKey } from "./i18n.svelte";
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

<section class="rules" aria-label={t("cfg.rules.title")}>
  <h3>{t("cfg.rules.title")}</h3>
  <small class="muted">{t("cfg.rules.intro", { device: device() })}</small>
  {#if rules.list.length === 0 && !draft}
    <p class="muted none">{t("cfg.rules.none")}</p>
  {/if}
  <ul>
    {#each rules.list as r, i (r.id)}
      <li>
        <span class="d">{describeRule(r)}</span>
        <span class="btns">
          <button class="icon-btn sm" disabled={i === 0} onclick={() => moveRule(r.id, -1)} aria-label={t("cfg.rules.moveUp")} title={t("cfg.rules.moveUp")}>&uarr;</button>
          <button class="icon-btn sm" disabled={i === rules.list.length - 1} onclick={() => moveRule(r.id, 1)} aria-label={t("cfg.rules.moveDown")} title={t("cfg.rules.moveDown")}>&darr;</button>
          <button class="icon-btn sm" onclick={() => edit(r)} aria-label={t("cfg.rules.editRule")} title={t("cfg.rules.edit")}><Icon name="edit" size={13} /></button>
          <button class="icon-btn sm" onclick={() => deleteRule(r.id)} aria-label={t("cfg.rules.deleteRule")} title={t("common.delete")}><Icon name="trash" size={13} /></button>
        </span>
      </li>
    {/each}
  </ul>
  {#if draft}
    <form onsubmit={submit}>
      <div class="line">
        <label for="rl-type">{t("cfg.rules.spaceType")}</label>
        <select id="rl-type" bind:value={draft.spaceType}>
          {#each ["any", "group", "direct"] as v (v)}<option value={v as SpaceType}>{t(("cfg.rules.type." + v) as MessageKey)}</option>{/each}
        </select>
      </div>
      <div class="line">
        <label for="rl-op">{t("cfg.rules.name")}</label>
        <select id="rl-op" bind:value={draft.nameOp}>
          {#each ["contains", "startsWith", "endsWith", "equals"] as v (v)}<option value={v as NameOp}>{t(("cfg.rules.op." + v) as MessageKey)}</option>{/each}
        </select>
        <input aria-label={t("cfg.rules.nameText")} bind:value={draft.nameText} placeholder={t("cfg.rules.anyName")} maxlength="80" autocomplete="off" />
      </div>
      <div class="line">
        <label for="rl-act">{t("cfg.rules.action")}</label>
        <select id="rl-act" value={draft.action} onchange={(e) => setAction(e.currentTarget.value as ActionKind)}>
          {#each Object.entries(ACTION_LABELS) as [v, l] (v)}<option value={v}>{tOr("cfg.rules.action." + v, l)}</option>{/each}
        </select>
        {#if draft.action === "folder"}
          <input aria-label={t("cfg.rules.folderName")} bind:value={draft.value} placeholder={t("cfg.rules.folderName")} maxlength="40" autocomplete="off" />
        {:else if draft.action === "notify"}
          <select aria-label={t("cfg.rules.notifyLevel")} bind:value={draft.value}>
            {#each ["all", "mentions", "off"] as v (v)}<option value={v as NotifyValue}>{t(("cfg.rules.notify." + v) as MessageKey)}</option>{/each}
          </select>
        {/if}
      </div>
      {#if error}<p class="err" role="alert">{error}</p>{/if}
      <div class="line end">
        <button type="button" class="btn" onclick={() => (draft = null)}>{t("common.cancel")}</button>
        <button type="submit" class="btn primary">{t("cfg.rules.save")}</button>
      </div>
    </form>
  {:else}
    <div><button class="btn" onclick={() => edit(null)}>{t("cfg.rules.add")}</button></div>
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

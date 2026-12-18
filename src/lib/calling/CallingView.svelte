<script lang="ts">
  import { hour12 } from "../timefmt.svelte";
  import { t as tr, formatDateWith } from "../i18n.svelte";
  import { onMount } from "svelte";
  import Icon from "../Icon.svelte";
  import { answerCall, calling, dialNumber, hangUp, holdCall, muteCall, sendDigit } from "./service.svelte";
  import { formatDuration, isDialable } from "./tel";

  const KEYS = [["1", ""], ["2", "ABC"], ["3", "DEF"], ["4", "GHI"], ["5", "JKL"], ["6", "MNO"], ["7", "PQRS"], ["8", "TUV"], ["9", "WXYZ"], ["*", ""], ["0", "+"], ["#", ""]];

  let now = $state(Date.now());
  onMount(() => {
    const t = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(t);
  });

  const active = $derived(calling.active);
  const elapsed = $derived(active?.connectedAt ? formatDuration((now - active.connectedAt) / 1000) : "");
  const statusLabel = $derived(active ? { dialing: tr("search.call.dialing"), ringing: tr("search.call.ringing"), connected: elapsed, held: tr("search.call.hold"), ended: tr("search.call.ended") }[active.status] : "");

  function press(k: string) {
    if (active) void sendDigit(k);
    else calling.dialField += k;
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === "Enter" && !active) void dialNumber(calling.dialField);
  }
  const dirLabel = (d: "outgoing" | "incoming" | "missed") => ({ outgoing: tr("search.call.outgoing"), incoming: tr("search.call.incoming"), missed: tr("search.call.missed") })[d];
  const when = (iso: string) => formatDateWith(iso, { weekday: "short", hour: "2-digit", minute: "2-digit", hour12: hour12() });
</script>

<section class="view" aria-label={tr("search.call.title")}>
  <header><h1>{tr("search.call.title")}</h1></header>
  <div class="body">
    <div class="pad">
      {#if active}
        <div class="call" role="status" aria-live="polite">
          <div class="who">{active.name ?? active.number}</div>
          {#if active.name}<div class="muted">{active.number}</div>{/if}
          <div class="state">{statusLabel}</div>
          <div class="controls">
            {#if active.direction === "incoming" && active.status !== "connected" && active.status !== "held"}
              <button class="round ok" onclick={answerCall} aria-label={tr("search.call.answer")}><Icon name="phone" size={20} /></button>
            {:else}
              <button class="chip" class:on={active.muted} onclick={() => muteCall(!active!.muted)} aria-pressed={active.muted}>{active.muted ? tr("search.call.unmute") : tr("search.call.mute")}</button>
              <button class="chip" class:on={active.status === "held"} onclick={() => holdCall(active!.status !== "held")} aria-pressed={active.status === "held"}>{active.status === "held" ? tr("search.call.resume") : tr("search.call.holdBtn")}</button>
            {/if}
            <button class="round end" onclick={hangUp} aria-label={tr("search.call.end")}><Icon name="phone" size={20} /></button>
          </div>
        </div>
      {:else}
        <input class="num" type="tel" inputmode="tel" placeholder={tr("search.call.enterNumber")} aria-label={tr("search.call.phoneNumber")} bind:value={calling.dialField} onkeydown={onKey} />
      {/if}
      <div class="keys" role="group" aria-label={tr("search.call.dialPad")}>
        {#each KEYS as [k, sub] (k)}
          <button class="key" onclick={() => press(k)} aria-label={k}><span class="k">{k}</span><span class="s">{sub}</span></button>
        {/each}
      </div>
      {#if !active}
        <button class="dial" disabled={!isDialable(calling.dialField)} onclick={() => dialNumber(calling.dialField)}>
          <Icon name="phone" size={18} /> {tr("search.call.call")}
        </button>
      {/if}
      {#if calling.error}<p class="err" role="alert">{calling.error}</p>{/if}
    </div>

    <div class="hist">
      <h2>{tr("search.call.recent")}</h2>
      {#if calling.history.length === 0}
        <p class="muted">{tr("search.call.none")}</p>
      {:else}
        <ul>
          {#each calling.history as h (h.id)}
            <li class:missed={h.direction === "missed"}>
              <div class="info">
                <span class="n">{h.name ?? h.number}</span>
                <span class="muted m">{dirLabel(h.direction)} · {when(h.start)}{h.seconds ? " · " + formatDuration(h.seconds) : ""}</span>
              </div>
              <button class="again" onclick={() => dialNumber(h.number)} disabled={!!active} aria-label={tr("search.call.callName", { name: h.name ?? h.number })} title={tr("search.call.call")}><Icon name="phone" size={16} /></button>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  </div>
</section>

<style>
  .view { display: flex; flex-direction: column; height: 100%; min-width: 0; }
  header { padding: var(--s3) var(--s4); border-bottom: 1px solid var(--border); }
  h1 { margin: 0; font-size: 16px; font-weight: 650; }
  h2 { margin: 0 0 var(--s2); font-size: 12px; font-weight: 650; text-transform: uppercase; letter-spacing: 0.04em; color: var(--fg-muted); }
  .body { display: flex; gap: var(--s6); padding: var(--s5); overflow: auto; flex: 1; flex-wrap: wrap; align-content: flex-start; }
  .pad { width: 280px; display: flex; flex-direction: column; gap: var(--s3); }
  .hist { flex: 1; min-width: 260px; }
  .muted { color: var(--fg-muted); }
  .num { font-size: 20px; text-align: center; padding: var(--s3); border: 1px solid var(--border-strong); border-radius: var(--radius); background: var(--bg); color: var(--fg); font-variant-numeric: tabular-nums; }
  .keys { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--s2); }
  .key { display: flex; flex-direction: column; align-items: center; padding: var(--s2) 0; border-radius: var(--radius); background: var(--bg-sunken); color: var(--fg); transition: background 0.12s; }
  .key:hover { background: var(--bg-hover); }
  .key:active { background: var(--bg-active); }
  .k { font-size: 20px; line-height: 24px; }
  .s { font-size: 12px; letter-spacing: 0.06em; color: var(--fg-muted); height: 14px; line-height: 14px; }
  .dial { display: flex; align-items: center; justify-content: center; gap: var(--s2); padding: var(--s3); border-radius: var(--radius); background: var(--ok); color: var(--accent-fg); font-weight: 650; }
  .dial:disabled { opacity: 0.45; cursor: default; }
  .call { text-align: center; display: flex; flex-direction: column; gap: var(--s1); padding: var(--s3) 0; }
  .who { font-size: 18px; font-weight: 650; }
  .state { font-variant-numeric: tabular-nums; color: var(--fg-muted); }
  .controls { display: flex; justify-content: center; align-items: center; gap: var(--s3); margin-top: var(--s3); }
  .chip { padding: var(--s2) var(--s4); border-radius: 999px; background: var(--bg-sunken); color: var(--fg); }
  .chip.on { background: var(--accent-soft); color: var(--accent); }
  .round { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; color: #fff; }
  .round.ok { background: var(--ok); }
  .round.end { background: var(--danger); color: var(--danger-fg); }
  .round.end :global(svg) { transform: rotate(135deg); }
  .err { margin: 0; color: var(--danger); font-size: 13px; }
  ul { list-style: none; margin: 0; padding: 0; }
  li { display: flex; align-items: center; justify-content: space-between; gap: var(--s3); padding: var(--s2) var(--s2); border-radius: var(--radius); }
  li:hover { background: var(--bg-hover); }
  li.missed .n { color: var(--danger); }
  .info { display: flex; flex-direction: column; min-width: 0; }
  .n { font-weight: 550; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .m { font-size: 12px; }
  .again { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; color: var(--ok); }
  .again:hover:not(:disabled) { background: var(--bg-active); }
  .again:disabled { opacity: 0.4; }
</style>

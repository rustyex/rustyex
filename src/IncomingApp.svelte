<script lang="ts">
  // The small window of an incoming call. The main window owns the call. This window only shows
  // the caller and sends the choice back. The demo shows it with ?demo&incoming=window.
  import { onMount } from "svelte";
  import { isTauri } from "./lib/api/tauri";
  import { isMac } from "./lib/platform";
  import Avatar from "./lib/Avatar.svelte";
  import Icon from "./lib/Icon.svelte";
  import { t } from "./lib/i18n.svelte";
  import { actionFromKey, EV_ACTION, EV_CALL, EV_READY, type IncomingAction, type IncomingPayload } from "./lib/calls/incomingWindow";
  import { demoIncoming } from "./lib/mock/incoming";

  let info = $state<IncomingPayload | null>(null);
  let chosen = $state<IncomingAction | null>(null);
  // Only the macOS window is transparent. The others draw a solid page.
  const clear = isTauri && isMac;

  function applyLook(p: IncomingPayload) {
    const root = document.documentElement;
    root.dataset.theme = ["light", "dark"].includes(p.theme) ? p.theme : "system";
    root.dataset.palette = p.palette || "copper";
    root.dataset.transparency = p.transparency;
  }

  onMount(() => {
    const root = document.documentElement;
    root.dataset.window = "incoming";
    if (clear) root.dataset.clear = "on";
    if (!isTauri) {
      info = demoIncoming();
      applyLook(info);
      return;
    }
    let off = () => {};
    let gone = false;
    void (async () => {
      const { listen, emitTo } = await import("@tauri-apps/api/event");
      const un = await listen<IncomingPayload>(EV_CALL, (e) => {
        if (info?.id !== e.payload.id) chosen = null;
        info = e.payload;
        applyLook(e.payload);
      });
      if (gone) { un(); return; }
      off = un;
      await emitTo("main", EV_READY, null);
    })().catch(() => {});
    return () => { gone = true; off(); };
  });

  $effect(() => {
    document.title = info ? t("calls.in.label", { name: info.callerName }) : t("calls.in.incoming");
  });

  async function choose(action: IncomingAction) {
    if (!info || chosen) return;
    chosen = action;
    if (!isTauri) return;
    const { emitTo } = await import("@tauri-apps/api/event");
    await emitTo("main", EV_ACTION, { id: info.id, action }).catch(() => { chosen = null; });
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    // Enter on a focused button presses that button.
    if (e.key === "Enter" && (e.target as HTMLElement | null)?.closest?.("button")) return;
    const action = actionFromKey(e.key);
    if (!action) return;
    e.preventDefault();
    void choose(action);
  }
</script>

<svelte:window {onkeydown} />

{#if info}
  <div class="frame" class:demo={!isTauri}>
    <div class="glass card" class:clear role="alertdialog" aria-label={t("calls.in.label", { name: info.callerName })} aria-describedby="incoming-state">
      <div class="who">
        <span class="pulse"><Avatar name={info.callerName} id={info.avatarId} src={info.avatar} size={44} /></span>
        <div class="txt">
          <strong title={info.callerName}>{info.callerName}</strong>
          <span class="muted" id="incoming-state" role="status">{chosen === "decline" ? t("calls.in.declined") : chosen ? t("calls.in.connecting") : t("calls.in.incoming")}</span>
        </div>
      </div>
      <div class="btns">
        <button class="btn primary" disabled={!!chosen} aria-label={t("calls.in.acceptVideo")} title={t("calls.in.acceptVideo")} onclick={() => choose("video")}><Icon name="video" size={15} /> {t("calls.in.video")}</button>
        <button class="btn" disabled={!!chosen} aria-label={t("calls.in.acceptAudio")} title={t("calls.in.enterHint")} onclick={() => choose("audio")}><Icon name="phone" size={15} /> {t("calls.in.audio")}</button>
        <button class="btn danger" disabled={!!chosen} aria-label={t("calls.in.decline")} title={t("calls.in.escHint")} onclick={() => choose("decline")}><Icon name="hangup" size={15} /> {t("calls.in.decline")}</button>
      </div>
    </div>
  </div>
{/if}

<style>
  :global(:root[data-window="incoming"]),
  :global(:root[data-window="incoming"] body) { overflow: hidden; }
  :global(:root[data-clear="on"] body) { background: transparent; }
  .frame { height: 100%; padding: 0; display: grid; }
  /* The demo shows the window at its real size in the middle of the page. */
  .frame.demo { place-items: center; }
  .frame.demo .card { width: 360px; height: 132px; }
  .card { box-sizing: border-box; display: flex; flex-direction: column; justify-content: space-between; gap: var(--s3); padding: 14px 16px; border-radius: 0; min-width: 0; }
  .card.clear, .frame.demo .card { border: 1px solid var(--border-strong); border-radius: var(--radius-glass-lg); }
  .who { display: flex; align-items: center; gap: var(--s3); min-width: 0; }
  .txt { display: flex; flex-direction: column; min-width: 0; }
  .txt strong { font-size: 15px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .txt .muted { font-size: 12px; }
  .pulse { display: inline-flex; border-radius: 50%; animation: ringpulse 1.4s ease-out infinite; }
  @media (prefers-reduced-motion: reduce) { .pulse { animation: none; } }
  @keyframes ringpulse { 0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--ok) 60%, transparent); } 100% { box-shadow: 0 0 0 12px transparent; } }
  .btns { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--s2); }
  .btns .btn { justify-content: center; min-width: 0; }
</style>

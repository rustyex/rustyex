<script module lang="ts">
  import {
    AdaptiveCard, HostConfig, OpenUrlAction, SubmitActionBase, ExecuteAction, type Action,
  } from "adaptivecards";
  import { marked } from "marked";
  import DOMPurify from "dompurify";
  import { api } from "../api";
  import { notify } from "../state.svelte";
  import { errText } from "../util";
  import { t as tr } from "../i18n.svelte";
  import type { MessageView } from "../types";

  // Cards by message id. All rows of the list share them.
  let cards = $state<Record<string, Record<string, unknown>>>({});
  // What each room already asked for. The times are in ms. A failed ask waits 30 seconds.
  interface Coverage { newest: number; oldest: number; busy: Promise<void> | null; failedAt: number }
  const coverage = new Map<string, Coverage>();
  const pendingOlder = new Map<string, { newest: number; oldest: number; timer: number }>();

  async function load(roomId: string, before: string | null): Promise<void> {
    try {
      const got = await api.messageCards(roomId, before);
      const next = { ...cards };
      for (const c of got) next[c.messageId] = c.card;
      cards = next;
    } catch (e) {
      console.debug("cards", errText(e));
      const cov = coverage.get(roomId);
      if (cov) cov.failedAt = Date.now();
    }
  }

  /** Makes sure the cards around one message are loaded. Plain old messages cost nothing. */
  function ensure(m: MessageView) {
    if (m.isMine) return;
    const at = Date.parse(m.created);
    const cov = coverage.get(m.roomId);
    if (!cov) {
      const fresh: Coverage = { newest: Date.now(), oldest: at, busy: null, failedAt: 0 };
      coverage.set(m.roomId, fresh);
      fresh.busy = load(m.roomId, null).finally(() => (fresh.busy = null));
      return;
    }
    if (Date.now() - cov.failedAt < 30_000 && cov.failedAt > 0) return;
    if (at > cov.newest - 2000) {
      // A message that came after the last ask.
      if (cov.busy) return;
      cov.newest = Date.now();
      cov.busy = load(m.roomId, null).finally(() => (cov.busy = null));
      return;
    }
    if (at < cov.oldest) {
      // An older page. One ask covers all rows that render in the same moment.
      const p = pendingOlder.get(m.roomId);
      if (p) {
        p.newest = Math.max(p.newest, at);
        p.oldest = Math.min(p.oldest, at);
        return;
      }
      const entry = { newest: at, oldest: at, timer: 0 };
      pendingOlder.set(m.roomId, entry);
      entry.timer = window.setTimeout(() => {
        pendingOlder.delete(m.roomId);
        cov.oldest = Math.min(cov.oldest, entry.oldest);
        void load(m.roomId, new Date(entry.newest + 1).toISOString());
      }, 120);
    }
  }

  const HTTPS = /^https:\/\//i;
  function openLink(url: string | undefined) {
    if (url && HTTPS.test(url)) api.openExternal(url).catch((e) => notify(errText(e)));
    else notify(tr("media.card.httpsOnly"));
  }

  AdaptiveCard.onAnchorClicked = (_el, anchor) => {
    openLink(anchor.href);
    return true;
  };
  // Card text is Markdown. Only inline tags pass.
  AdaptiveCard.onProcessMarkdown = (text, result) => {
    try {
      const html = marked.parseInline(text, { async: false }) as string;
      result.outputHtml = DOMPurify.sanitize(html, { ALLOWED_TAGS: ["a", "b", "strong", "i", "em", "code", "del", "br"], ALLOWED_ATTR: ["href"] });
      result.didProcess = true;
    } catch {
      result.didProcess = false;
    }
  };

  function theme(host: HTMLElement) {
    const probe = document.createElement("span");
    probe.style.display = "none";
    host.appendChild(probe);
    const color = (v: string) => {
      probe.style.color = "var(" + v + ")";
      return getComputedStyle(probe).color;
    };
    const out = {
      fg: color("--fg"), muted: color("--fg-muted"), accent: color("--accent"),
      ok: color("--ok"), warn: color("--warn"), danger: color("--danger"),
    };
    probe.remove();
    return out;
  }

  function hostConfig(host: HTMLElement, size: number): HostConfig {
    const t = theme(host);
    const set = (c: string, subtle: string) => ({ default: c, subtle });
    const colors = {
      default: set(t.fg, t.muted), dark: set(t.fg, t.muted), light: set(t.muted, t.muted),
      accent: set(t.accent, t.accent), good: set(t.ok, t.ok), warning: set(t.warn, t.warn), attention: set(t.danger, t.danger),
    };
    return new HostConfig({
      fontFamily: "inherit",
      supportsInteractivity: true,
      fontTypes: { default: { fontFamily: "inherit" }, monospace: { fontFamily: "ui-monospace, Menlo, monospace" } },
      fontSizes: { small: size - 2, default: size, medium: size + 2, large: size + 6, extraLarge: size + 10 },
      containerStyles: { default: { backgroundColor: "transparent", foregroundColors: colors } },
      actions: { actionAlignment: "left", maxActions: 6 },
    });
  }
</script>

<script lang="ts">
  import type { AddonProps } from "./index";

  let props: AddonProps = $props();

  const card = $derived(cards[props.message.id]);
  let host = $state<HTMLElement | null>(null);
  let error = $state("");
  // Bumped when the theme or the font size changes. It draws the card again.
  let tick = $state(0);

  $effect(() => {
    ensure(props.message);
  });

  $effect(() => {
    const redraw = () => tick++;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", redraw);
    const mo = new MutationObserver(redraw);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "style", "class"] });
    return () => {
      mq.removeEventListener("change", redraw);
      mo.disconnect();
    };
  });

  function fallbackOf(json: Record<string, unknown>): string {
    const f = typeof json.fallbackText === "string" ? json.fallbackText.trim() : "";
    return f || tr("media.card.fallback");
  }

  function setButton(action: Action, state: "busy" | "sent" | "idle", label: string) {
    const btn = action.renderedElement as HTMLButtonElement | undefined;
    if (!btn) return;
    btn.disabled = state !== "idle";
    btn.classList.toggle("is-busy", state === "busy");
    btn.classList.toggle("is-sent", state === "sent");
    btn.replaceChildren();
    if (state === "busy") {
      const s = document.createElement("span");
      s.className = "spin";
      s.setAttribute("aria-hidden", "true");
      btn.append(s);
    }
    btn.append(document.createTextNode(state === "sent" ? tr("media.card.sent") : state === "busy" ? tr("media.card.sending") : label));
  }

  async function submit(action: SubmitActionBase) {
    const title = action.title ?? tr("composer.send");
    const raw = (action.data ?? {}) as Record<string, unknown>;
    const inputs = action instanceof ExecuteAction ? { verb: action.verb, ...raw } : { ...raw };
    error = "";
    setButton(action, "busy", title);
    try {
      await api.submitCard(props.message.id, inputs);
      setButton(action, "sent", title);
    } catch (e) {
      setButton(action, "idle", title);
      error = tr("media.card.failed", { error: errText(e) });
    }
  }

  $effect(() => {
    void tick;
    const json = card;
    const el = host;
    if (!el || !json) return;
    el.replaceChildren();
    let rendered: HTMLElement | undefined;
    try {
      const ac = new AdaptiveCard();
      ac.hostConfig = hostConfig(el, parseFloat(getComputedStyle(el).fontSize) || 14);
      ac.onExecuteAction = (action) => {
        if (action instanceof OpenUrlAction) openLink(action.url);
        else if (action instanceof SubmitActionBase) void submit(action);
      };
      ac.parse(json);
      rendered = ac.render();
    } catch (e) {
      console.debug("card render", errText(e));
    }
    if (rendered) {
      el.appendChild(rendered);
    } else {
      const p = document.createElement("p");
      p.className = "fallback";
      p.textContent = fallbackOf(json);
      el.appendChild(p);
    }
  });
</script>

{#if card}
  <div class="card" role="group" aria-label={tr("media.card.label")}>
    <div class="host" bind:this={host}></div>
    {#if error}<p class="err" role="alert">{error}</p>{/if}
  </div>
{/if}

<style>
  .card {
    margin: 6px 0 2px;
    max-width: min(520px, 100%);
    background: var(--bg-sunken);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    color: var(--fg);
    overflow: hidden;
  }
  .host { padding: 2px; }
  .err { margin: 0; padding: 6px 12px 10px; color: var(--danger); font-size: 0.9em; }
  .host :global(.fallback) { margin: 0; padding: 10px 12px; color: var(--fg-muted); }
  .host :global(.ac-adaptiveCard) { background: transparent !important; }
  .host :global(a) { color: var(--accent); }
  .host :global(.ac-input) {
    font: inherit; color: var(--fg); background: var(--bg); border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm); padding: 6px 8px; box-sizing: border-box;
  }
  .host :global(.ac-input:focus-visible) { outline: 2px solid var(--focus); outline-offset: 1px; }
  .host :global(.ac-input-label), .host :global(label) { color: var(--fg-muted); }
  .host :global(.ac-pushButton) {
    font: inherit; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
    color: var(--fg); background: var(--bg-elev); border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm); padding: 6px 14px;
  }
  .host :global(.ac-pushButton:hover:not(:disabled)) { background: var(--bg-hover); }
  .host :global(.ac-pushButton:focus-visible) { outline: 2px solid var(--focus); outline-offset: 2px; }
  .host :global(.ac-pushButton.expanded), .host :global(.ac-pushButton[aria-expanded="true"]) { background: var(--accent-soft); }
  .host :global(.ac-pushButton:disabled) { cursor: default; opacity: 0.75; }
  .host :global(.ac-pushButton.is-sent) { color: var(--ok); }
  .host :global(.ac-pushButton .spin) {
    width: 12px; height: 12px; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent;
    animation: card-spin 0.8s linear infinite;
  }
  @keyframes card-spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) {
    .host :global(.ac-pushButton .spin) { animation-duration: 2.4s; }
  }
</style>

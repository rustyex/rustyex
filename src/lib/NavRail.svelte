<script lang="ts">
  import { app, logout, openDialog, openPersonalRoom, setView, totalMentions, totalThreadUnread, type View } from "./state.svelte";
  import type { IconName } from "./Icon.svelte";
  import Icon from "./Icon.svelte";
  import { countedRooms } from "./state/attention.svelte";
  import AvailabilityMenu from "./AvailabilityMenu.svelte";
  import { railViews } from "./views";
  import { onMount } from "svelte";
  import { showConnDot } from "./connDot";
  import { isMac } from "./platform";
  import { t, tOr, type MessageKey } from "./i18n.svelte";

  const builtIn: { view: View; label: MessageKey; icon: IconName }[] = [
    { view: "messaging", label: "nav.messaging", icon: "chat" },
    { view: "threads", label: "nav.threads", icon: "thread" },
    { view: "meetings", label: "nav.meetings", icon: "video" },
    { view: "mentions", label: "nav.mentions", icon: "at" },
  ];
  // Views that the registry enables come after the built-in ones, in registry order.
  // A registry view without a catalog key keeps its own label.
  const items = $derived([...builtIn.map((b) => ({ ...b, label: t(b.label) })), ...railViews().map((v) => ({ view: v.id, label: tOr("nav." + v.id, v.label), icon: v.icon }))]);

  const unread = $derived(countedRooms().reduce((n, r) => n + (r.unreadCount > 0 && !r.muted ? 1 : 0), 0));
  const mentions = $derived(totalMentions());
  // The dot stays hidden while the app starts. See connDot.ts.
  const startedAt = Date.now();
  let now = $state(startedAt);
  let connSince = $state(startedAt);
  $effect(() => { void app.conn; connSince = Date.now(); });
  onMount(() => { const t = setInterval(() => (now = Date.now()), 1000); return () => clearInterval(t); });
  const connShown = $derived(showConnDot(app.conn, connSince, startedAt, now));
  const connLabel = $derived(t(("conn." + app.conn) as MessageKey));
  const threadUnread = $derived(totalThreadUnread());
  const badgeFor = (v: View) => (v === "messaging" ? unread : v === "mentions" ? mentions : v === "threads" ? threadUnread : (railViews().find((d) => d.id === v)?.badge?.() ?? 0));
</script>

<nav class="rail" class:native-frame={!isMac} aria-label={t("nav.main")} data-tauri-drag-region>
  <div class="me">
    <AvailabilityMenu
      extra={[
        { label: t("nav.personalRoom"), icon: "video", run: openPersonalRoom },
        { label: t("common.settings"), icon: "settings", run: () => openDialog("settings") },
        { label: t("nav.logOut"), icon: "logout", run: () => void logout() },
      ]}
    />
  </div>

  <div class="items">
    {#each items as it (it.view)}
      {@const n = badgeFor(it.view)}
      <button class="item" class:active={app.view === it.view} aria-current={app.view === it.view ? "page" : undefined} onclick={() => setView(it.view)} aria-label={n > 0 ? t("nav.newCount", { label: it.label, count: n > 99 ? "99+" : n }) : it.label}>
        <span class="ico">
          <Icon name={it.icon} size={20} />
          {#if n > 0}<span class="badge" aria-hidden="true">{n > 99 ? "99+" : n}</span>{/if}
        </span>
        <span class="lbl" aria-hidden="true">{it.label}</span>
      </button>
    {/each}
  </div>

  <div class="bottom">
    <button class="item" onclick={() => openDialog("settings")} aria-label={t("common.settings")}>
      <span class="ico"><Icon name="settings" size={20} /></span>
      <span class="lbl" aria-hidden="true">{t("common.settings")}</span>
    </button>
    {#if connShown}<span class="conn" title={connLabel}><span class="dot {app.conn}" role="img" aria-label={connLabel}></span></span>{/if}
  </div>
</nav>

<style>
  /* The rail sits on the shared surface of App.svelte. The top part clears the window buttons and drags the window. */
  .rail { flex: none; width: var(--rail-w); display: flex; flex-direction: column; align-items: center; gap: var(--s4); padding: calc(var(--titlebar-h) + var(--s1)) 0 var(--s3); height: 100%; }
  /* Linux and Windows draw a native title bar, so no window buttons sit on the rail. */
  .rail.native-frame { padding-top: var(--s3); }
  .me :global(.me-btn) { display: grid; border-radius: 50%; padding: 0; }
  .me :global(.me-btn:hover) { filter: brightness(1.08); }
  .items { display: flex; flex-direction: column; gap: var(--s1); flex: 1; width: 100%; padding: 0 4px; }
  .bottom { display: flex; flex-direction: column; align-items: center; gap: var(--s2); width: 100%; padding: 0 var(--s1); }
  .item { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; width: 40px; height: 40px; margin: 0 auto; overflow: visible; border-radius: var(--radius-glass); color: var(--fg-muted); transition: background 0.15s, color 0.15s, box-shadow 0.15s, transform 0.2s var(--ease-out); }
  .item:active { transform: scale(0.92); transition-duration: 0.06s; }
  .item:hover { background: var(--bg-hover); color: var(--fg); }
  .item.active { background: var(--accent-soft); color: var(--accent); box-shadow: inset 0 1px 0 var(--glass-rim-hi), inset 0 0 12px var(--glass-glow), 0 1px 3px light-dark(rgba(60, 32, 12, 0.12), rgba(0, 0, 0, 0.4)), var(--accent-glow); }
  .ico { position: relative; display: grid; place-items: center; width: 32px; height: 28px; }
  /* The label shows as a tooltip next to the icon on hover and keyboard focus. */
  .lbl { position: absolute; left: calc(100% + var(--s3)); top: 50%; z-index: 50; padding: var(--s1) var(--s2); border-radius: var(--radius); background: var(--bg-elev); color: var(--fg); border: 1px solid var(--glass-border); box-shadow: 0 4px 14px light-dark(rgba(60, 32, 12, 0.16), rgba(0, 0, 0, 0.45)); font-size: 12px; font-weight: 500; line-height: 1.3; white-space: nowrap; pointer-events: none; opacity: 0; transform: translate(-4px, -50%); transition: opacity 0.12s, transform 0.12s; }
  .item:hover .lbl, .item:focus-visible .lbl { opacity: 1; transform: translate(0, -50%); transition-delay: 0.15s; }
  @media (prefers-reduced-motion: reduce) { .lbl { transition: none; transform: translate(0, -50%); } }
  .badge { position: absolute; top: -2px; right: -6px; display: inline-grid; place-items: center; line-height: 1; text-box: trim-both cap alphabetic; font-variant-numeric: tabular-nums; box-sizing: border-box; min-width: 15px; height: 15px; padding: 0 4px; border-radius: 8px; background: var(--danger); color: var(--danger-fg); font-size: 11px; font-weight: 700; }
  .conn { display: inline-flex; padding: var(--s1); }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--fg-muted); }
  .dot.online { background: var(--ok); }
  .dot.connecting { background: var(--warn); }
  .dot.offline { background: var(--danger); }
</style>

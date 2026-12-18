<script lang="ts">
  import { t } from "./lib/i18n.svelte";
  import { onMount } from "svelte";
  import { app } from "./lib/state/core.svelte";
  import { escape } from "./lib/state/overlays.svelte";
  import { initPopout } from "./lib/state/popout.svelte";
  import RoomPane from "./lib/RoomPane.svelte";
  import ThreadPanel from "./lib/ThreadPanel.svelte";
  import OfflineBanner from "./lib/OfflineBanner.svelte";
  import SessionBanner from "./lib/SessionBanner.svelte";
  import ContextMenu from "./lib/ContextMenu.svelte";
  import PersonMenu from "./lib/PersonMenu.svelte";
  import ProfileCard from "./lib/ProfileCard.svelte";
  import SpaceDetailsDialog from "./lib/SpaceDetailsDialog.svelte";
  import AddToSpaceDialog from "./lib/AddToSpaceDialog.svelte";
  import RenameDialog from "./lib/RenameDialog.svelte";
  import JumpToDateDialog from "./lib/JumpToDateDialog.svelte";
  import ConfirmDialog from "./lib/ConfirmDialog.svelte";
  import FileViewer from "./lib/viewer/FileViewer.svelte";
  import Toasts from "./lib/Toasts.svelte";

  let { roomId }: { roomId: string } = $props();

  const room = $derived(app.rooms.find((r) => r.id === roomId));
  const showThread = $derived(app.tab === "messages" && !!app.thread);

  onMount(() => {
    let stop = () => {};
    let gone = false;
    void initPopout(roomId).then((off) => { if (gone) off(); else stop = off; });
    return () => { gone = true; stop(); };
  });

  $effect(() => {
    document.title = room ? room.title + " - rustyex" : "rustyex";
  });

  function onkeydown(e: KeyboardEvent) {
    if (e.key === "Escape" && app.phase === "ready" && !app.viewer && escape()) e.preventDefault();
  }
</script>

<svelte:window {onkeydown} />

{#if app.phase === "loading"}
  <div class="boot muted" role="status">{t("common.loading")}</div>
{:else if app.phase === "login"}
  <div class="boot muted" role="status">{app.loginError || t("popout.login")}</div>
{:else}
  <div class="pop">
    <OfflineBanner />
    <SessionBanner />
    <div class="stage" style:grid-template-columns={showThread ? "minmax(280px, 1fr) min(360px, 45vw)" : "minmax(0, 1fr)"}>
      <main class="center">
        {#if room}
          <RoomPane {room} popout />
        {:else}
          <div class="boot muted">{t("popout.gone")}</div>
        {/if}
      </main>
      {#if showThread}<ThreadPanel />{/if}
    </div>
  </div>
  <ContextMenu />
  <PersonMenu />
  <ProfileCard />
  <SpaceDetailsDialog />
  <AddToSpaceDialog />
  <RenameDialog />
  <JumpToDateDialog />
  <ConfirmDialog />
  <FileViewer />
  <Toasts />
{/if}

<style>
  .boot { height: 100%; display: grid; place-items: center; padding: var(--s4); text-align: center; }
  .pop { display: flex; flex-direction: column; height: 100%; min-height: 0; background: var(--bg); }
  .stage { flex: 1; min-height: 0; display: grid; grid-template-rows: minmax(0, 1fr); }
  .center { position: relative; display: flex; flex-direction: column; min-width: 0; min-height: 0; height: 100%; background: var(--bg); }
</style>

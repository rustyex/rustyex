// Runs rustyex:// links. The parser is in ../deepLink.ts. A link never sends a message.
import { api } from "../api";
import { t } from "../i18n.svelte";
import { joinMeetingLink } from "../calls/entry";
import { mergeDraft, parseDeepLink, type DeepRoute } from "../deepLink";
import { messagePerson } from "../personActions";
import { app, askConfirm, notify } from "./core.svelte";
import { loadDrafts } from "./drafts.svelte";
import { openSearch } from "./overlays.svelte";
import { refreshRooms, selectRoom } from "./rooms.svelte";

async function findRoom(id: string) {
  let room = app.rooms.find((r) => r.id === id);
  if (!room) {
    await refreshRooms();
    room = app.rooms.find((r) => r.id === id);
  }
  return room;
}

function closeOverlays() {
  app.paletteOpen = false;
  app.searchOpen = false;
  app.menu = null;
  app.personMenu = null;
  app.profile = null;
  app.dialog = null;
}

/** Runs one route. */
export async function runRoute(route: DeepRoute) {
  closeOverlays();
  switch (route.kind) {
    case "space": {
      if (!(await findRoom(route.roomId))) { notify(t("notice.deepLinks.spaceMissing")); return; }
      await selectRoom(route.roomId);
      return;
    }
    case "person":
      await messagePerson({ id: route.personId, name: route.email ?? t("notice.deepLinks.thisPerson"), email: route.email, avatar: null });
      return;
    case "compose": {
      if (!(await findRoom(route.roomId))) { notify(t("notice.deepLinks.spaceMissing")); return; }
      await selectRoom(route.roomId);
      // The link fills the draft. The user reads it and sends it. Saved drafts load first, so they merge.
      await loadDrafts();
      app.drafts[route.roomId] = mergeDraft(app.drafts[route.roomId] ?? "", route.text);
      notify(t("notice.deepLinks.draftFilled"));
      return;
    }
    case "join": {
      // A link must not start a call alone. The user confirms first.
      const { link, title } = route;
      askConfirm({
        title: t("notice.deepLinks.joinTitle"),
        body: t("notice.deepLinks.joinBody", { title, host: new URL(link).hostname }),
        label: t("top.join"),
        run: () => joinMeetingLink(link, title),
      });
      return;
    }
    case "search":
      app.searchSeed = route.query;
      openSearch();
      return;
  }
}

/** Reads the queue of links from Rust and runs them in order. Call it when the UI is ready and after a deep-link action. */
export async function drainDeepLinks() {
  let raw: string[] = [];
  try { raw = await api.takeDeepLinks(); } catch { return; }
  for (const link of raw) {
    const route = parseDeepLink(link);
    if (!route) { notify(t("notice.deepLinks.badLink")); continue; }
    await runRoute(route);
  }
}

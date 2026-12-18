// Favorite items of the space menu and of the person menu of a direct space.
// Import this module for its side effect. It shows the items only when favorites are available.
import { favoritesAvailable, isFavorite, toggleFavorite } from "../state/favorites.svelte";
import { app } from "../state/core.svelte";
import type { RoomView } from "../types";
import type { MenuItem } from "./types";
import { t } from "../i18n.svelte";
import { registerPersonItems } from "./person";
import { registerSpaceItems } from "./space";

function favoriteItem(room: RoomView, run: (fn: () => void) => void): MenuItem[] {
  if (!favoritesAvailable()) return [];
  const on = isFavorite(room.id);
  return [{ label: on ? t("menu.unfavorite") : t("menu.favorite"), icon: "star", run: () => run(() => void toggleFavorite(room.id)) }];
}

// A negative order puts the item above Pin, as in Webex.
registerSpaceItems((room, { act }) => favoriteItem(room, act), -10);
registerPersonItems((_person, room) => (room?.isDirect ? favoriteItem(room, (fn) => { app.personMenu = null; fn(); }) : []), 60);

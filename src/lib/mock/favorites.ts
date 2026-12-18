// Demo favorites. Same role as the Webex tag FAVORITE on a conversation.
const ids = new Set<string>(["r-5", "r-8"]);

export function demoFavorites(): string[] {
  return [...ids];
}

export function setDemoFavorite(roomId: string, on: boolean) {
  if (on) ids.add(roomId); else ids.delete(roomId);
}

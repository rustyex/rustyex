// Mock of the avatar cache for demo mode. Same shape as ../api/avatars.ts.
// The demo has avatars for three spaces. In team Platform the General space is "Platform team".
// Its title differs from the team name, so only the SDK rule finds it. The state module reads DEMO_GENERAL.
import type { AvatarsApi, AvatarEntry } from "../api/avatars";

const pic = (bg: string) =>
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="${bg}"/><circle cx="48" cy="40" r="18" fill="#fff" fill-opacity=".85"/><rect x="22" y="64" width="52" height="16" rx="8" fill="#fff" fill-opacity=".85"/></svg>`,
  );

/** Spaces with a demo avatar. */
const seed = (): AvatarEntry[] => [
  { roomId: "r-1", url: "demo://avatar/r-1", dataUrl: pic("#5b8def") },
  { roomId: "r-5", url: "demo://avatar/r-5", dataUrl: pic("#e08a3c") },
  { roomId: "r-15", url: "demo://avatar/r-15", dataUrl: pic("#4fa88a") },
];

/** Team id to the id of its General space. The demo reports it the way the SDK does. */
export const DEMO_GENERAL: Record<string, string> = { "t-1": "r-1", "t-3": "r-15" };

let store = seed();

export const avatarsMock: AvatarsApi = {
  avatarCacheList: async () => [...store],
  avatarCachePut: async (entry) => { store = [...store.filter((e) => e.roomId !== entry.roomId), entry]; },
  avatarCacheRemove: async (roomId) => { store = store.filter((e) => e.roomId !== roomId); },
};

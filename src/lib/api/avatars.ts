// Commands of the avatar cache. The mock in ../mock/avatars.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";

export interface AvatarEntry {
  roomId: string;
  /** The url of the encrypted avatar in Webex. A new url means a new avatar. */
  url: string;
  /** The small image as data URL. */
  dataUrl: string;
}

export const avatarsApi = {
  avatarCacheList: () => invoke<AvatarEntry[]>("avatar_cache_list"),
  avatarCachePut: (entry: AvatarEntry) => invoke<void>("avatar_cache_put", { entry }),
  avatarCacheRemove: (roomId: string) => invoke<void>("avatar_cache_remove", { roomId }),
};

export type AvatarsApi = typeof avatarsApi;

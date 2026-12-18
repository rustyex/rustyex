// Commands for links, drag out and pop out windows. The mock in ../mock/desk.ts has the same shape.
import { Channel, invoke } from "@tauri-apps/api/core";

export const deskApi = {
  /** The rustyex:// links that arrived. Reading them empties the queue in Rust. */
  takeDeepLinks: () => invoke<string[]>("take_deep_links"),
  /** Opens a space in its own window, or brings the open window to the front. */
  openSpaceWindow: (roomId: string, title: string) => invoke<void>("open_space_window", { roomId, title }),
  /** The path of the cached copy of a file. Downloads it once. Rejects files over maxBytes. */
  fileCachePath: (url: string, maxBytes?: number) => invoke<string>("file_cache_path", { url, maxBytes }),
  /** Starts a native drag of a local file. The image is a PNG data URL for the drag preview. Call it while the mouse button is down. */
  startFileDrag: async (path: string, image: string) => {
    await invoke<void>("plugin:drag|start_drag", { item: [path], image, onEvent: new Channel() });
  },
};

export type DeskApi = typeof deskApi;

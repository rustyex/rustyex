// Mock of the link, drag and pop out commands for demo mode. Same shape as ../api/desk.ts.
// A browser has no link scheme and no native drag. The mock keeps the calls for tests and the demo.
import type { DeskApi } from "../api/desk";

export const deskState: { links: string[]; drags: { path: string }[]; windows: string[] } = { links: [], drags: [], windows: [] };

export const deskMock: DeskApi = {
  takeDeepLinks: async () => deskState.links.splice(0),
  openSpaceWindow: async (roomId, title) => {
    deskState.windows.push(roomId);
    if (typeof window === "undefined") return;
    const url = location.pathname + "?popout=" + encodeURIComponent(roomId) + "&title=" + encodeURIComponent(title);
    window.open(url, "_blank", "popup,width=520,height=720");
  },
  fileCachePath: async (url) => "/mock/cache/" + (decodeURIComponent(url.split("/").pop() ?? "file") || "file"),
  startFileDrag: async (path) => { deskState.drags.push({ path }); },
};

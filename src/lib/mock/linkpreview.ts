// Mock of the link preview command for demo mode. Same shape as ../api/linkpreview.ts.
// It makes a card from the address. No page is loaded.
import type { LinkPreviewApi } from "../api/linkpreview";
import { isPrivateHost } from "../linkPreview";
import { delay } from "./core";

const IMAGE = "data:image/svg+xml;utf8," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="120"><rect width="160" height="120" fill="#c4713b"/><circle cx="80" cy="60" r="28" fill="#fff" fill-opacity="0.85"/></svg>',
);

export const linkPreviewMock: LinkPreviewApi = {
  fetchLinkPreview: async (url) => {
    const u = new URL(url);
    if (isPrivateHost(u.hostname)) throw new Error("private address");
    if (u.pathname.includes("nothing")) return delay(null, 200);
    const site = u.hostname.replace(/^www\./, "");
    const last = decodeURIComponent(u.pathname.split("/").filter(Boolean).pop() ?? "");
    const words = last.replace(/[-_]+/g, " ").trim();
    return delay({
      url,
      site,
      title: words ? words.charAt(0).toUpperCase() + words.slice(1) : site,
      description: "Demo preview for " + site + ". No page was loaded.",
      image: u.pathname.includes("noimage") ? null : IMAGE,
    }, 250);
  },
};

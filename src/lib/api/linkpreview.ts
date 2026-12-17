// Command of the link previews. The mock in ../mock/linkpreview.ts has the same shape.
import { invoke } from "@tauri-apps/api/core";
import type { LinkPreview } from "../linkPreview";

export const linkPreviewApi = {
  /** Loads the title, description and image of a link. Rust skips private addresses. Rejects on an error. Null means the page has nothing to show. */
  fetchLinkPreview: (url: string) => invoke<LinkPreview | null>("fetch_link_preview", { url }),
};

export type LinkPreviewApi = typeof linkPreviewApi;

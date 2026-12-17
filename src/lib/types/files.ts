// Types of the files area. Mirrors the Rust views in crates/rustyex-core/src/view/. Change both together.

/** Metadata of a Webex file URL. Fetched with a HEAD request and cached. */
export interface FileInfo { url: string; name: string; size: number | null; mimeType: string | null }

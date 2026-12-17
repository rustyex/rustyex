// Types of the prefs area. Mirrors the Rust views in crates/rustyex-core/src/view/. Change both together.

/** Which messages of a space raise a desktop notification. */
export type NotifyLevel = "all" | "mentions" | "off";

/** A write without `notify` keeps the stored level. A read always has it. */
export interface RoomPrefs { pinned: boolean; muted: boolean; folder: string | null; notify?: NotifyLevel }

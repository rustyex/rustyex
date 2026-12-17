/** True when the page runs inside the Tauri webview. */
export const isTauri = typeof window !== "undefined" && (window as any).__TAURI_INTERNALS__ !== undefined;

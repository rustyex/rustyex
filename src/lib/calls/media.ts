// Small helpers for media elements.

/** Svelte action. Plays a MediaStream in a video or audio element. */
export function stream(node: HTMLMediaElement, s: MediaStream | null | undefined) {
  function set(next: MediaStream | null | undefined) {
    if (node.srcObject !== (next ?? null)) node.srcObject = next ?? null;
    if (next) node.play?.().catch(() => {});
  }
  set(s);
  return {
    update: set,
    destroy() { node.srcObject = null; },
  };
}

/** Formats seconds as m:ss or h:mm:ss. */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? h + ":" + String(m).padStart(2, "0") + ":" + sec : m + ":" + sec;
}

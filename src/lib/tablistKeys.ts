// Arrow key navigation for tab lists. The WAI-ARIA tabs pattern uses the arrow keys, Home and End.
export function nextTabIndex(key: string, index: number, count: number, vertical: boolean): number | null {
  if (count < 1) return null;
  const prev = vertical ? "ArrowUp" : "ArrowLeft";
  const next = vertical ? "ArrowDown" : "ArrowRight";
  if (key === next) return (index + 1) % count;
  if (key === prev) return (index - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

/** Moves the focus and the selection between the tabs of the tab list that holds the event target. */
export function onTablistKey(e: KeyboardEvent): void {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  const tab = (e.target as HTMLElement | null)?.closest?.<HTMLElement>('[role="tab"]');
  const list = tab?.closest<HTMLElement>('[role="tablist"]');
  if (!tab || !list) return;
  const tabs = [...list.querySelectorAll<HTMLElement>('[role="tab"]:not(:disabled)')];
  const to = nextTabIndex(e.key, tabs.indexOf(tab), tabs.length, list.getAttribute("aria-orientation") === "vertical");
  if (to === null) return;
  e.preventDefault();
  tabs[to].focus();
  tabs[to].click();
}

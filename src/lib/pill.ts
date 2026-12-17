// A sliding pill for tab groups and segmented buttons.
// The action adds one indicator element to the group and moves it under the active button.
// Each component styles the indicator through :global(.pill-ind).

export interface PillOptions {
  /** Selector of the active button inside the group. */
  active?: string;
}

const DEFAULT_ACTIVE = '[aria-selected="true"], [aria-pressed="true"], .on';

export function slidePill(node: HTMLElement, opts: PillOptions = {}) {
  let active = opts.active ?? DEFAULT_ACTIVE;
  const ind = document.createElement("span");
  ind.className = "pill-ind";
  ind.setAttribute("aria-hidden", "true");
  node.classList.add("has-pill");
  node.appendChild(ind);
  let placed = false;
  let frame = 0;

  function place() {
    frame = 0;
    const target = [...node.children].find((c) => c !== ind && c.matches(active)) as HTMLElement | undefined;
    if (!target || target.offsetWidth === 0) { ind.style.opacity = "0"; placed = false; return; }
    // The first placement jumps. Later placements slide.
    if (!placed) ind.style.transition = "none";
    ind.style.opacity = "1";
    ind.style.width = target.offsetWidth + "px";
    ind.style.height = target.offsetHeight + "px";
    ind.style.transform = `translate(${target.offsetLeft}px, ${target.offsetTop}px)`;
    if (!placed) { void ind.offsetWidth; ind.style.transition = ""; placed = true; }
  }
  const schedule = () => { if (!frame) frame = requestAnimationFrame(place); };

  const mo = new MutationObserver(schedule);
  mo.observe(node, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "aria-selected", "aria-pressed"] });
  const ro = new ResizeObserver(schedule);
  ro.observe(node);
  for (const c of node.children) if (c !== ind) ro.observe(c);
  // Web fonts change the button widths after the first paint.
  void document.fonts?.ready.then(schedule);
  place();

  return {
    update(next: PillOptions = {}) { active = next.active ?? DEFAULT_ACTIVE; schedule(); },
    destroy() { mo.disconnect(); ro.disconnect(); if (frame) cancelAnimationFrame(frame); ind.remove(); node.classList.remove("has-pill"); },
  };
}

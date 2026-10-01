export type WalkthroughRect = { left: number; top: number; width: number; height: number };

// Reveal small controls completely. For a section taller than the available
// space, show its beginning rather than scrolling past its heading.
export function walkthroughScrollDelta(start: number, size: number, visibleStart: number, visibleSize: number): number {
  if (size > visibleSize || start < visibleStart) return start - visibleStart;
  return Math.max(0, start + size - visibleStart - visibleSize);
}

function scrollParents(element: HTMLElement): HTMLElement[] {
  const parents: HTMLElement[] = [];
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    if (parent === document.scrollingElement || /(auto|scroll|hidden)/.test(getComputedStyle(parent).overflowY)) parents.push(parent);
    // A native modal scrolls independently of the page behind it.
    if (parent.matches('dialog[open]')) break;
  }
  return parents;
}

function scrollBounds(parent: HTMLElement): WalkthroughRect {
  const rect = parent.getBoundingClientRect();
  const root = parent === document.scrollingElement;
  const bounds = root ? { left: 0, top: 0, width: innerWidth, height: innerHeight } : { left: rect.left + parent.clientLeft, top: rect.top + parent.clientTop, width: parent.clientWidth, height: parent.clientHeight };
  // These headers belong to this scroll area, not to a nested panel. Measure
  // their current height so wrapped titles and mobile layouts also work.
  const headerHeight = Math.max(0, ...Array.from(parent.children).filter(child => child.hasAttribute('data-walkthrough-scroll-header') && getComputedStyle(child).position === 'sticky').map(child => child.getBoundingClientRect().height));
  return { ...bounds, top: bounds.top + headerHeight, height: Math.max(0, bounds.height - headerHeight) };
}

export function revealWalkthroughTarget(element: HTMLElement): void {
  for (const parent of scrollParents(element)) {
    const bounds = scrollBounds(parent), rect = element.getBoundingClientRect();
    const vertical = walkthroughScrollDelta(rect.top, rect.height, bounds.top + 12, Math.max(1, bounds.height - 24));
    const horizontal = walkthroughScrollDelta(rect.left, rect.width, bounds.left + 12, Math.max(1, bounds.width - 24));
    if (Math.abs(vertical) > 1 || Math.abs(horizontal) > 1) parent.scrollTo({ top: parent.scrollTop + vertical, left: parent.scrollLeft + horizontal, behavior: 'instant' });
  }
}

export function visibleWalkthroughRect(element: HTMLElement): WalkthroughRect | null {
  const rect = element.getBoundingClientRect();
  let left = Math.max(0, rect.left), top = Math.max(0, rect.top), right = Math.min(innerWidth, rect.right), bottom = Math.min(innerHeight, rect.bottom);
  for (const parent of scrollParents(element)) {
    const bounds = scrollBounds(parent);
    left = Math.max(left, bounds.left); top = Math.max(top, bounds.top);
    right = Math.min(right, bounds.left + bounds.width); bottom = Math.min(bottom, bounds.top + bounds.height);
  }
  return right > left && bottom > top ? { left, top, width: right - left, height: bottom - top } : null;
}

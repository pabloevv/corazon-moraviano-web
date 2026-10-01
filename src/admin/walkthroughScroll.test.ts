import { afterEach, describe, expect, it, vi } from 'vitest';
import { revealWalkthroughTarget, visibleWalkthroughRect, walkthroughScrollDelta } from './walkthroughScroll';

afterEach(() => vi.unstubAllGlobals());

// Geometry changes when either nested scroll area moves, just as it does in
// the real import modal. No React state or schedule data needs to be changed.
function nestedReview() {
  type Box = { top: number; height: number; left?: number; width?: number };
  function node(box: () => Box, overflowY = 'visible', sticky = false, dialog = false) {
    return {
      parentElement: null as unknown,
      children: [] as unknown[], overflowY, sticky,
      clientTop: 0, clientLeft: 0, clientHeight: box().height, clientWidth: box().width ?? 400,
      scrollTop: 0, scrollLeft: 0,
      getBoundingClientRect: () => { const value = box(); return { ...value, left: value.left ?? 100, width: value.width ?? 400, right: (value.left ?? 100) + (value.width ?? 400), bottom: value.top + value.height }; },
      hasAttribute: (name: string) => sticky && name === 'data-walkthrough-scroll-header',
      matches: (selector: string) => dialog && selector === 'dialog[open]',
      scrollTo({ top, left }: { top: number; left: number }) { this.scrollTop = Math.max(0, top); this.scrollLeft = Math.max(0, left); },
    };
  }
  const page = node(() => ({ top: 0, height: 800 }), 'auto');
  const modal = node(() => ({ top: 20, height: 500, width: 800 }), 'auto', false, true);
  modal.parentElement = page;
  const header = node(() => ({ top: 20, height: 96 }), 'visible', true);
  modal.children = [header];
  const panel = node(() => ({ top: Math.max(116, 400 - modal.scrollTop), height: 300 }), 'auto');
  panel.parentElement = modal;
  const nav = node(() => ({ top: panel.getBoundingClientRect().top, height: 60 }), 'visible', true);
  panel.children = [nav];
  const field = node(() => ({ top: panel.getBoundingClientRect().top + 910 - panel.scrollTop, height: 80, width: 250 }));
  field.parentElement = panel;
  vi.stubGlobal('document', { scrollingElement: page });
  vi.stubGlobal('innerWidth', 1200); vi.stubGlobal('innerHeight', 800);
  vi.stubGlobal('getComputedStyle', (element: ReturnType<typeof node>) => ({ overflowY: element.overflowY, position: element.sticky ? 'sticky' : 'static' }));
  return { page, modal, panel, field: field as unknown as HTMLElement };
}

describe('walkthrough scrolling in real modal geometry', () => {
  it('reveals the field through both scroll areas, below both headers, without moving the page', () => {
    const { field, panel, modal, page } = nestedReview();
    revealWalkthroughTarget(field);
    expect(panel.scrollTop).toBeGreaterThan(0);
    expect(modal.scrollTop).toBeGreaterThan(0);
    expect(page.scrollTop).toBe(0);
    expect(visibleWalkthroughRect(field)?.height).toBe(80);
    const rect = field.getBoundingClientRect();
    expect(rect.top).toBeGreaterThanOrEqual(panel.getBoundingClientRect().top + 60 + 12);
    expect(rect.bottom).toBeLessThanOrEqual(508);
    const positions = [panel.scrollTop, modal.scrollTop];
    revealWalkthroughTarget(field);
    expect([panel.scrollTop, modal.scrollTop]).toEqual(positions);
  });
  it('brings a field hidden under the editor navigation back into view', () => {
    const { field, panel } = nestedReview();
    panel.scrollTop = 900;
    expect(visibleWalkthroughRect(field)?.height).toBe(30);
    revealWalkthroughTarget(field);
    expect(visibleWalkthroughRect(field)?.height).toBe(80);
  });
  it('shows only the visible highlight when the user scrolls away', () => {
    const { field, panel } = nestedReview();
    panel.scrollTop = 1000;
    expect(visibleWalkthroughRect(field)).toBeNull();
  });
  it('keeps the beginning of an oversized reference visible rather than centering past its title', () => {
    expect(walkthroughScrollDelta(900, 1000, 128, 380)).toBe(772);
    expect(walkthroughScrollDelta(128, 1000, 128, 380)).toBe(0);
    expect(walkthroughScrollDelta(200, 80, 128, 380)).toBe(0);
  });
});

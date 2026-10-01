import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, MousePointer2, X } from 'lucide-react';
import { revealWalkthroughTarget, visibleWalkthroughRect } from './walkthroughScroll';
import './walkthrough.css';

type Rect = { left: number; top: number; width: number; height: number };
export function placeWalkthroughBubble(target: Rect, bounds: Rect, size: { width: number; height: number }): { left: number; top: number } {
  const padding = 12, gap = 18;
  const right = bounds.left + bounds.width, bottom = bounds.top + bounds.height;
  let left = target.left + target.width + gap, top = target.top;
  if (left + size.width > right - padding) {
    if (target.left - size.width - gap >= bounds.left + padding) left = target.left - size.width - gap;
    else { left = target.left; top = target.top + target.height + gap; }
  }
  if (top + size.height > bottom - padding) top = target.top - size.height - gap;
  return { left: Math.max(bounds.left + padding, Math.min(left, right - size.width - padding)), top: Math.max(bounds.top + padding, Math.min(top, bottom - size.height - padding)) };
}

export default function WalkthroughBubble({ id, target, title, description, index, total, children, onClose, onPrevious, onNext, nextLabel = 'Siguiente', disabled = false, waiting }: { id: string; target: string; title: string; description: string; index: number; total: number; children?: ReactNode; onClose: () => void; onPrevious?: () => void; onNext?: () => void; nextLabel?: string; disabled?: boolean; waiting?: string }) {
  const bubble = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<{ target: Rect; left: number; top: number; host: HTMLElement } | null>(null);
  const closeRef = useRef(onClose); closeRef.current = onClose;
  useEffect(() => {
    let active = true, frame = 0, selected: HTMLElement | null = null, needsReveal = true;
    let observedBubble: HTMLElement | null = null;
    const update = () => {
      if (!active) return;
      let element = document.querySelector<HTMLElement>(target);
      // On phones the sidebar is folded away; point to the same section's
      // visible page heading instead of an off-screen navigation button.
      if (element?.dataset.adminTour?.startsWith('nav-') && element.getBoundingClientRect().left < 0) element = document.querySelector<HTMLElement>(`[data-admin-tour="section-${element.dataset.adminTour.slice(4)}"]`);
      if (!element || !element.getClientRects().length) { setPlacement(null); return; }
      if (selected !== element) {
        selected = element; needsReveal = true;
        resize.disconnect(); resize.observe(element);
        // Opening the source image or changing neighbouring fields can move
        // the target without changing its own dimensions.
        for (let parent = element.parentElement; parent; parent = parent.parentElement) { resize.observe(parent); if (parent.matches('dialog[open]')) break; }
        observedBubble = null;
      }
      if (bubble.current && observedBubble !== bubble.current) { observedBubble = bubble.current; resize.observe(observedBubble); }
      if (needsReveal) { needsReveal = false; revealWalkthroughTarget(element); }
      const rect = visibleWalkthroughRect(element);
      if (!rect) { setPlacement(null); return; }
      const viewport = { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
      const dialog = element.closest<HTMLDialogElement>('dialog[open]');
      const dialogRect = dialog?.getBoundingClientRect();
      const bounds = dialogRect ? { left: Math.max(0, dialogRect.left), top: Math.max(0, dialogRect.top), width: Math.min(viewport.width, dialogRect.right) - Math.max(0, dialogRect.left), height: Math.min(viewport.height, dialogRect.bottom) - Math.max(0, dialogRect.top) } : viewport;
      const host = dialog ?? document.body;
      const size = { width: Math.min(330, bounds.width - 24), height: Math.min(bubble.current?.offsetHeight || 220, bounds.height - 24) };
      const position = placeWalkthroughBubble(rect, bounds, size);
      setPlacement(previous => previous?.host === host && Math.abs(previous.left - position.left) < .5 && Math.abs(previous.top - position.top) < .5 && Math.abs(previous.target.left - rect.left) < .5 && Math.abs(previous.target.top - rect.top) < .5 && Math.abs(previous.target.width - rect.width) < .5 && Math.abs(previous.target.height - rect.height) < .5 ? previous : { ...position, target: { left: rect.left, top: rect.top, width: rect.width, height: rect.height }, host });
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(update); };
    const layoutChanged = () => { needsReveal = true; schedule(); };
    const mutations = new MutationObserver(records => {
      // Positioning the guide itself must not initiate another scroll.
      if (records.some(record => !(record.target instanceof Element) || !record.target.closest('.walkthrough-bubble,.walkthrough-pointer,.walkthrough-spotlight'))) layoutChanged();
    });
    mutations.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open', 'class', 'style'] });
    const resize = new ResizeObserver(layoutChanged);
    window.addEventListener('resize', layoutChanged);
    document.addEventListener('scroll', schedule, true);
    const keyboard = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeRef.current(); } };
    document.addEventListener('keydown', keyboard, true);
    schedule();
    return () => { active = false; cancelAnimationFrame(frame); mutations.disconnect(); resize.disconnect(); window.removeEventListener('resize', layoutChanged); document.removeEventListener('scroll', schedule, true); document.removeEventListener('keydown', keyboard, true); };
  }, [id, target]);
  useEffect(() => { if (placement) bubble.current?.focus({ preventScroll: true }); }, [id, placement?.host]);
  if (!placement) return null;
  const { target: rect } = placement;
  return createPortal(<>
    <div className="walkthrough-spotlight" aria-hidden style={{ left: rect.left - 5, top: rect.top - 5, width: rect.width + 10, height: rect.height + 10 }}/>
    <MousePointer2 className="walkthrough-pointer" aria-hidden style={{ left: Math.min(rect.left + rect.width - 12, window.innerWidth - 28), top: Math.min(rect.top + rect.height / 2, window.innerHeight - 28) }}/>
    <div className="walkthrough-bubble" ref={bubble} role="region" aria-label={`Guía: ${title}`} tabIndex={-1} style={{ left: placement.left, top: placement.top, maxWidth: placement.host === document.body ? undefined : placement.host.clientWidth - 24, maxHeight: placement.host === document.body ? undefined : placement.host.clientHeight - 24 }}>
      <button type="button" className="walkthrough-bubble__close admin-icon" aria-label="Cerrar guía" onClick={onClose}><X size={17}/></button>
      <p className="admin-kicker">PASO {index + 1} DE {total}</p><h3>{title}</h3><p>{description}</p>{children}
      {waiting && <p className="walkthrough-bubble__waiting" role="status">{waiting}</p>}
      <div className="walkthrough-bubble__footer"><button type="button" className="admin-btn admin-btn--ghost" disabled={!onPrevious} onClick={onPrevious}><ArrowLeft size={14}/>Anterior</button>{onNext && <button type="button" className="admin-btn admin-btn--primary" disabled={disabled} onClick={onNext}>{nextLabel}<ArrowRight size={14}/></button>}</div>
    </div>
  </>, placement.host);
}

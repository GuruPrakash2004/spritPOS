// Lets a dialog be dragged by its header. The offset is applied with the CSS `translate` property (not `transform`, which the
// dialog's slide-in animation uses), and the dialog is kept inside the browser window while it moves and when the window resizes.

import { useCallback, useEffect, useRef, useState } from 'react';

/** Keeps a drag offset inside the window: the dialog's natural box (its rect minus the current offset) must stay on screen. */
function clampOffset(el, next, current) {
  if (!el) return next;
  const rect = el.getBoundingClientRect();
  const naturalLeft = rect.left - current.x;
  const naturalTop = rect.top - current.y;
  const naturalRight = rect.right - current.x;
  const naturalBottom = rect.bottom - current.y;
  const minX = -naturalLeft;
  const maxX = window.innerWidth - naturalRight;
  const minY = -naturalTop;
  const maxY = window.innerHeight - naturalBottom;
  return {
    x: Math.max(minX, Math.min(maxX, next.x)),
    y: Math.max(minY, Math.min(maxY, next.y)),
  };
}

/** Makes a dialog draggable by its header. Returns the style offset, the header's pointer handlers and `consumeDrag` (true right after a drag, so the backdrop click that follows does not close the dialog). */
export function useDraggableDialog(dialogRef) {
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const offsetRef = useRef({ x: 0, y: 0 });
  const drag = useRef(null);
  const moved = useRef(false);

  /** Applies a new offset, clamped to the window. */
  const apply = useCallback((next) => {
    const clamped = clampOffset(dialogRef.current, next, offsetRef.current);
    offsetRef.current = clamped;
    setOffset(clamped);
  }, [dialogRef]);

  // Re-clamp when the window is resized so the dialog never ends up off screen.
  useEffect(() => {
    /** Re-clamps on resize. */
    const onResize = () => apply(offsetRef.current);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [apply]);

  /** Starts a drag when the header is pressed (not on its buttons). */
  const onPointerDown = (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    drag.current = { sx: e.clientX, sy: e.clientY, ox: offsetRef.current.x, oy: offsetRef.current.y };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  /** Moves the dialog with the pointer. */
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (!moved.current && Math.abs(dx) + Math.abs(dy) < 3) return;
    moved.current = true;
    apply({ x: d.ox + dx, y: d.oy + dy });
  };
  /** Ends the drag; the flag is cleared after the click that follows. */
  const onPointerUp = () => {
    drag.current = null;
    setTimeout(() => { moved.current = false; }, 0);
  };
  /** Reports whether the last press was a drag. */
  const consumeDrag = () => moved.current;

  return {
    offset,
    consumeDrag,
    headerProps: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp },
  };
}

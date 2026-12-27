/* Place a popover inside the viewport: below the trigger when it fits,
   flipped above near the bottom edge, clamped horizontally, scrollable
   when taller than the available space. Fixed positioning escapes the
   settings modal's overflow clipping. */
/* Portal: move the popover to <body>. The settings sheet has a
   transform animation (fill both), which makes it the containing
   block for fixed descendants — the popover then gets positioned
   relative to the sheet and clipped by its overflow, i.e. invisible.
   At body level, fixed + z-index above the overlay always shows. */
export function portal(node) {
  document.body.appendChild(node);
  return { destroy() { node.remove(); } };
}

export function positionPopover(trigger, pop, { gap = 6, margin = 8 } = {}) {
  if (!trigger || !pop || typeof window === 'undefined') return;
  const r = trigger.getBoundingClientRect();
  const vw = window.innerWidth || document.documentElement.clientWidth;
  const vh = window.innerHeight || document.documentElement.clientHeight;
  const width = Math.min(pop.offsetWidth || 300, vw - margin * 2);
  pop.style.width = width + 'px';
  let left = r.left;
  if (left + width > vw - margin) left = r.right - width; // align right edge
  left = Math.max(margin, Math.min(left, vw - width - margin));
  const height = pop.scrollHeight || pop.offsetHeight || 320;
  const below = vh - r.bottom - gap - margin;
  const above = r.top - gap - margin;
  let top, maxHeight;
  if (height <= below || below >= above) {
    top = r.bottom + gap;
    maxHeight = Math.max(120, below);
  } else {
    maxHeight = Math.max(120, above);
    top = Math.max(margin, r.top - gap - Math.min(height, maxHeight));
  }
  pop.style.left = Math.round(left) + 'px';
  pop.style.top = Math.round(top) + 'px';
  pop.style.maxHeight = Math.round(maxHeight) + 'px';
  pop.dataset.placement = top >= r.bottom ? 'below' : 'above';
}

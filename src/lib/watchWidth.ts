/**
 * Calls `onWidth` with the element's content width (no padding), now and whenever it changes.
 * Returns the function that stops watching (for a useEffect cleanup).
 *
 * Older phones have no ResizeObserver (Chrome before 64, iPhone before iOS 13.4): there,
 * `new ResizeObserver` would crash the page, so the width is read on load and on every
 * window resize (turning the phone, resizing the window) instead.
 */
export function watchWidth(el: HTMLElement, onWidth: (width: number) => void): () => void {
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(([e]) => onWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }
  const measure = () => {
    const cs = getComputedStyle(el);
    onWidth(el.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0));
  };
  measure();
  window.addEventListener('resize', measure);
  return () => window.removeEventListener('resize', measure);
}

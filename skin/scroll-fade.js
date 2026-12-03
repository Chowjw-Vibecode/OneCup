// Dynamic bottom fade for scrollable panels. Uses CSS mask-image so it never
// blocks touches or clicks, and clears automatically at the bottom or when idle.
export function updateScrollFade(el) {
  if (!el) return false;
  const hasMore = el.scrollHeight - el.clientHeight - el.scrollTop > 4;
  el.classList.toggle('scroll-more-below', hasMore);
  return hasMore;
}

export function observeScrollFade(el) {
  if (!el) return () => {};
  let active = true;
  const sync = () => { if (active) updateScrollFade(el); };
  const onScroll = () => sync();
  el.addEventListener('scroll', onScroll, {passive: true});
  el.addEventListener('load', sync, true);
  const fonts = el.ownerDocument?.fonts;
  fonts?.addEventListener('loadingdone', sync);
  fonts?.ready?.then(sync);
  let ro = null, mo = null;
  if (typeof ResizeObserver === 'function') {
    ro = new ResizeObserver(sync);
    ro.observe(el);
  }
  if (typeof MutationObserver === 'function') {
    mo = new MutationObserver(sync);
    mo.observe(el, {childList: true, subtree: true, characterData: true});
  }
  sync();
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(sync);
  return () => {
    active = false;
    el.removeEventListener('scroll', onScroll);
    el.removeEventListener('load', sync, true);
    fonts?.removeEventListener('loadingdone', sync);
    ro?.disconnect();
    mo?.disconnect();
    el.classList.remove('scroll-more-below');
  };
}

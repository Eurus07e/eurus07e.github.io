// Only warm public HTML routes. Let the browser handle navigation and cache reuse.
(() => {
  const base = new URL('.', document.currentScript.src);
  const seen = new Set();
  const connection = navigator.connection;
  const nativePrefetch = document.createElement('link').relList.supports('prefetch');
  let pending, timer;

  function cancel() {
    clearTimeout(timer);
    pending = null;
  }
  function warm(anchor) {
    cancel();
    if (document.hidden || !navigator.onLine || connection?.saveData ||
        ['slow-2g', '2g', '3g'].includes(connection?.effectiveType) ||
        !anchor.isConnected || seen.size >= 3) return;
    const url = new URL(anchor.href);
    if (url.origin !== location.origin || !url.pathname.startsWith(base.pathname) ||
        url.pathname === location.pathname || url.search || url.hash ||
        !/^(?:blog\/(?:[a-z0-9-]+\/)?|nxmxjh27\/(?:work-list\/|setting\/|info\/|faq\/)?)?$/i.test(url.pathname.slice(base.pathname.length)) ||
        seen.has(url.href)) return;
    seen.add(url.href);
    if (nativePrefetch) {
      const hint = document.createElement('link');
      hint.rel = 'prefetch';
      hint.as = 'document';
      hint.href = url.href;
      document.head.append(hint);
    } else {
      fetch(url, { priority: 'low', mode: 'same-origin', redirect: 'error' }).catch(() => {});
    }
  }
  function schedule(event) {
    const anchor = event.target.closest('a[href]:not([download]):not([target]):not([rel~="external"])');
    if (!anchor || (anchor === pending && event.type !== 'pointerdown') || event.defaultPrevented ||
        event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (event.type === 'pointerover' && event.pointerType !== 'mouse') return;
    if (event.type === 'focusin' && !anchor.matches(':focus-visible')) return;
    if (event.type === 'pointerdown' && (event.button !== 0 || !event.isPrimary)) return;
    cancel();
    if (event.type === 'pointerdown' && event.pointerType !== 'touch') return warm(anchor);
    pending = anchor;
    // A short delay lets a scrolling gesture cancel before starting a transfer.
    timer = setTimeout(() => warm(anchor), event.pointerType === 'touch' ? 65 : 150);
  }
  for (const type of ['pointerover', 'focusin', 'pointerdown']) document.addEventListener(type, schedule);
  for (const type of ['pointerout', 'focusout']) document.addEventListener(type, event => {
    if (pending?.contains(event.target) && !pending.contains(event.relatedTarget)) cancel();
  });
  document.addEventListener('pointercancel', cancel);
  document.addEventListener('touchmove', cancel, { passive: true });
  window.addEventListener('pagehide', cancel);
})();

(() => {
  const bar = document.querySelector('.topbar');
  const marker = document.querySelector('.project-toolbar-marker');
  const menu = bar.querySelector('.nav-menu-toggle');
  const phone = matchMedia('(max-width: 640px)');
  let scrollFrame;
  let gesture;
  let toolbarLift = 0;
  let stuck = false;

  function positionToolbar() {
    const outline = bar.querySelector('.article-toc');
    const panelOpen = phone.matches && (menu.getAttribute('aria-expanded') === 'true' || (outline?.open && !outline.inert));
    bar.style.setProperty('--toolbar-lift', panelOpen ? toolbarLift + 'px' : '0px');
    bar.classList.toggle('is-stuck', stuck);
    document.documentElement.classList.toggle('project-panel-open', Boolean(panelOpen));
  }

  function measureToolbar() {
    scrollFrame = undefined;
    const stickyTop = parseFloat(getComputedStyle(bar).top) || 0;
    const distance = marker.getBoundingClientRect().bottom - stickyTop;
    toolbarLift = Math.max(0, distance);
    stuck = phone.matches && distance <= 1;
    positionToolbar();
  }

  function queuePosition() {
    if (scrollFrame === undefined) scrollFrame = requestAnimationFrame(measureToolbar);
  }

  // Menu toggles use cached geometry in the same frame; scrolling refreshes it.
  new MutationObserver(positionToolbar).observe(bar, {
    subtree: true, attributes: true, childList: true, attributeFilter: ['aria-expanded', 'open', 'inert'],
  });
  window.addEventListener('scroll', queuePosition, {passive: true});
  window.addEventListener('resize', queuePosition, {passive: true});
  window.addEventListener('pageshow', queuePosition);
  document.fonts?.ready.then(queuePosition);

  document.addEventListener('pointerdown', event => {
    gesture = undefined;
    const outline = bar.querySelector('.article-toc[open]:not([inert])');
    if (phone.matches && outline && event.pointerType !== 'mouse' && !bar.contains(event.target)) {
      gesture = {id: event.pointerId, y: event.clientY};
    }
  }, {passive: true});
  document.addEventListener('pointermove', event => {
    if (gesture?.id === event.pointerId && Math.abs(event.clientY - gesture.y) > 12) {
      gesture = undefined;
      bar.querySelector('.article-toc[open]:not([inert])') && bar.querySelector('.article-toc-toggle').click();
    }
  }, {passive: true});
  measureToolbar();
})();

(() => {
  const dialog = document.getElementById('nx-cinema');
  if (!dialog?.showModal) return;
  const video = dialog.querySelector('video');
  dialog.addEventListener('pointerdown', () => dialog.toggleAttribute('data-pointer', true));
  dialog.addEventListener('keydown', () => dialog.removeAttribute('data-pointer'));
  let start;
  function showControls() {
    start = null;
    video.controls = true;
  }
  for (const cover of document.querySelectorAll('.nx-cover')) {
    cover.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      video.controls = false;
      video.setAttribute('aria-label', cover.textContent.trim());
      video.poster = cover.querySelector('img').src;
      video.src = cover.href;
      dialog.toggleAttribute('data-pointer', event.detail > 0);
      dialog.showModal();
      start = {x:event.clientX, y:event.clientY, time:performance.now()};
      video.focus({preventScroll:true});
      video.play().catch(error => {
        if (dialog.open && error.name !== 'AbortError') showControls();
      });
    });
  }
  dialog.querySelector('button').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    start = null;
    video.pause();
    video.removeAttribute('src');
    video.load();
  });
  window.addEventListener('pagehide', () => { if (dialog.open) dialog.close(); });
  video.addEventListener('pointermove', event => {
    if (!start || event.pointerType !== 'mouse' || performance.now() - start.time < 350) return;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) showControls();
  });
  video.addEventListener('click', event => {
    if (video.ended) { video.play().catch(showControls); return; }
    if (!start) return;
    event.preventDefault();
    showControls();
  });
  video.addEventListener('keydown', event => {
    if (video.ended && event.key === 'Enter') { video.play().catch(showControls); return; }
    if (!start) return;
    if (event.key === ' ') {
      // Chrome toggles native playback on Space release. Handle this first
      // press before handing subsequent keyboard events to native controls.
      event.preventDefault();
      return;
    }
    showControls();
    if (event.key === 'Enter') {
      event.preventDefault();
      video.pause();
    }
  });
  video.addEventListener('keyup', event => {
    if (video.ended && event.key === ' ') { video.play().catch(showControls); return; }
    if (!start || event.key !== ' ') return;
    event.preventDefault();
    showControls();
    video.pause();
  });
  video.addEventListener('pause', () => { if (start && !video.ended) showControls(); });
  video.addEventListener('error', showControls);
  video.addEventListener('ended', () => {
    start = null;
    video.controls = false;
  });
})();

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
  const video = document.querySelector('.project-film video');
  const play = document.querySelector('.project-film .film-play');
  if (!video || !play) return;
  let start;
  function showPoster() {
    start = null;
    video.controls = false;
    video.removeAttribute('tabindex');
    play.hidden = false;
  }
  function showControls() {
    start = null;
    play.hidden = true;
    video.controls = true;
  }
  showPoster();
  play.addEventListener('click', event => {
    // Keep the opening frame clear until a second, deliberate interaction.
    start = {x: event.clientX, y: event.clientY, time: performance.now()};
    play.hidden = true;
    video.tabIndex = 0;
    video.focus({preventScroll: true});
    video.play().catch(() => { if (!video.error && video.paused) showPoster(); });
  });
  video.addEventListener('pointermove', event => {
    if (!start || event.pointerType !== 'mouse' || performance.now() - start.time < 350) return;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) showControls();
  });
  video.addEventListener('click', event => {
    if (!start) return;
    event.preventDefault();
    showControls();
  });
  video.addEventListener('keydown', event => {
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
    if (!start || event.key !== ' ') return;
    event.preventDefault();
    showControls();
    video.pause();
  });
  video.addEventListener('pause', () => { if (start && !video.ended) showControls(); });
  video.addEventListener('error', showControls);
  video.addEventListener('ended', () => {
    if (!document.fullscreenElement && !video.webkitDisplayingFullscreen) showPoster();
  });
})();

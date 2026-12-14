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
  const loading = dialog.querySelector('.nx-loading');
  const buffer = window.nxFilmBuffer;
  let session, hintTimer, retryTimer, watchdog;
  function clearLoading() {
    clearTimeout(hintTimer);
    loading.hidden = true;
  }
  function hint(text) {
    clearTimeout(hintTimer);
    loading.textContent = text;
    loading.hidden = false;
  }
  function waiting() {
    if (!session || !dialog.open || video.paused || !loading.hidden) return;
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => {
      if (session && !video.paused && video.readyState < 3) hint('视频加载中…');
    }, 600);
  }
  function release() {
    clearTimeout(retryTimer);
    clearInterval(watchdog);
    clearLoading();
    if (video.src.startsWith('blob:')) URL.revokeObjectURL(video.src);
  }
  function recover() {
    const current = session;
    if (!current || !dialog.open || current.failed || video.ended) return;
    current.failed = true;
    if (current.paused) {
      clearLoading();
      showControls();
      return;
    }
    if (!navigator.onLine) {
      hint('网络已断开，连接后继续播放');
      return;
    }
    if (current.retries >= 3) {
      hint('视频暂时无法播放');
      return;
    }
    hint('正在恢复播放…');
    retryTimer = setTimeout(() => {
      if (session === current && dialog.open) playSource(current.url, current.position, current.retries + 1);
    }, [200,1200,3500][current.retries]);
  }
  function playSource(url, position = 0, retries = 0) {
    release();
    const current = session = {url,position,retries,startTime:position,failed:false};
    // Call play synchronously on the cover tap. A stalled cache path gets a
    // second chance via a plain HTTPS URL, independent of the service worker.
    video.src = buffer?.select(url, retries % 2 === 1) || url;
    if (position > 0) video.currentTime = position;
    let last = performance.now(), time = video.currentTime;
    watchdog = setInterval(() => {
      if (session !== current || !dialog.open || current.failed) return;
      if (video.ended || document.hidden || (video.paused && !video.error)) {
        last = performance.now();
        return;
      }
      if (video.currentTime !== time && !video.seeking) {
        last = performance.now();
        time = current.position = video.currentTime;
        clearLoading();
      } else if (performance.now() - last >= 12000) {
        recover();
      }
    }, 500);
    video.play().catch(error => {
      if (current !== session || !dialog.open || current.failed) return;
      if (error.name === 'AbortError' && video.paused && !video.error) {
        clearLoading();
        showControls();
        return;
      }
      if (error.name === 'NotAllowedError') {
        clearLoading();
        showControls();
      } else recover();
    });
    waiting();
  }
  for (const cover of document.querySelectorAll('.nx-cover')) {
    cover.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      video.setAttribute('aria-label', cover.textContent.trim());
      video.poster = cover.querySelector('img').src;
      dialog.toggleAttribute('data-pointer', event.detail > 0);
      dialog.showModal();
      video.controls = false;
      video.muted = false;
      start = {x:event.clientX, y:event.clientY, time:performance.now()};
      video.focus({preventScroll:true});
      playSource(cover.href);
    });
  }
  window.addEventListener('online', () => {
    if (dialog.open && session?.failed && !session.paused) playSource(session.url, session.position);
  });
  video.addEventListener('play', () => {
    if (session) session.paused = false;
  });
  video.addEventListener('waiting', waiting);
  video.addEventListener('playing', () => {
    if (session) session.failed = false;
    clearTimeout(retryTimer);
    clearLoading();
  });
  video.addEventListener('seeking', () => {
    if (session) session.position = video.currentTime;
  });
  video.addEventListener('timeupdate', () => {
    if (session && !video.seeking && video.currentTime > 0) {
      session.position = video.currentTime;
      if (video.currentTime >= session.startTime + 4) session.retries = 0;
    }
    if (video.readyState >= 3 && !video.paused && !loading.hidden) clearLoading();
  });
  dialog.querySelector('.nx-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    session = null;
    release();
    buffer?.select();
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
    if (session?.failed) {
      event.preventDefault();
      playSource(session.url, session.position);
      return;
    }
    if (video.ended) { video.play().catch(showControls); return; }
    if (!start) return;
    event.preventDefault();
    showControls();
  });
  video.addEventListener('keydown', event => {
    if (session?.failed && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      playSource(session.url, session.position);
      return;
    }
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
  video.addEventListener('pause', () => {
    if (!video.paused || video.error || !session || video.ended) return;
    session.paused = true;
    clearTimeout(retryTimer);
    clearLoading();
    if (start) showControls();
  });
  video.addEventListener('error', recover);
  video.addEventListener('ended', () => {
    clearLoading();
    start = null;
    video.controls = false;
  });
})();

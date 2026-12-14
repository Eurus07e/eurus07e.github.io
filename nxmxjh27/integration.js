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
  const status = loading.querySelector('span');
  const retry = loading.querySelector('button');
  const direct = loading.querySelector('a');
  let hintTimer, slowTimer, attempt = 0;
  function clearLoading() {
    clearTimeout(hintTimer);
    clearTimeout(slowTimer);
    loading.hidden = true;
  }
  function offerRetry(failed) {
    clearLoading();
    if (!dialog.open || video.ended) return;
    status.textContent = failed ? '视频暂时无法播放' : '视频加载中…';
    retry.textContent = failed ? '重试' : '重新加载';
    loading.hidden = retry.hidden = direct.hidden = false;
  }
  function waiting() {
    if (!dialog.open || video.paused || !loading.hidden) return;
    clearLoading();
    hintTimer = setTimeout(() => {
      status.textContent = '视频加载中…';
      retry.hidden = direct.hidden = true;
      loading.hidden = false;
    }, 600);
    slowTimer = setTimeout(() => offerRetry(false), 4200);
  }
  // Request original, independently decodable GOPs. Nothing calls play() before a gesture.
  const mime = 'video/mp4; codecs="avc1.640028, mp4a.40.2"';
  const Source = [window.MediaSource, window.ManagedMediaSource]
    .find(type => type?.isTypeSupported(mime));
  const covers = [...document.querySelectorAll('.nx-cover')];
  const films = new Map();
  let release = () => {};
  let activeCover;
  function cancelExcept(keep) {
    for (const [cover,film] of films) {
      if (cover === keep) continue;
      for (const [i,item] of film.requests) {
        if (i < 2 && item.done) continue;
        item.controller.abort();
        film.requests.delete(i);
      }
    }
  }
  function readChunk(film,i) {
    const {requests,chunks,bytes,url} = film;
    if (requests.has(i)) return requests.get(i).promise;
    const first = chunks[i][1], last = (chunks[i+1]?.[1] ?? bytes)-1;
    const controller = new AbortController();
    const item = {controller};
    const started = performance.now();
    requests.set(i,item);
    const timer = setTimeout(() => controller.abort(),15000);
    item.promise = fetch(url, {
      headers:{Range:'bytes='+first+'-'+last}, signal:controller.signal,
      priority:dialog.open?'high':'low'
    }).then(async response => {
      if (response.status !== 206 || response.headers.get('Content-Range') !== 'bytes '+first+'-'+last+'/'+bytes) {
        controller.abort();
        throw Error('Range unavailable');
      }
      const data = await response.arrayBuffer();
      if (data.byteLength !== last-first+1) throw Error('Incomplete range');
      item.done = true;
      const elapsed = (performance.now()-started)/1000;
      film.rangeSeconds = film.rangeSeconds ? .65*film.rangeSeconds+.35*elapsed : elapsed;
      return data;
    }).catch(error => {
      if (requests.get(i) === item) requests.delete(i);
      throw error;
    }).finally(() => clearTimeout(timer));
    return item.promise;
  }
  if (Source && window.IntersectionObserver && location.protocol !== 'file:') {
    const warm = (cover,extra=false) => {
      if (document.hidden || dialog.open || navigator.connection?.saveData) return;
      const film = films.get(cover);
      readChunk(film,0).catch(() => {});
      if (extra) {
        readChunk(film,1).catch(() => {});
        readChunk(film,2).catch(() => {});
      }
    };
    const observer = new IntersectionObserver(entries => {
      for (const {target,isIntersecting} of entries) {
        const film = films.get(target);
        clearTimeout(film.timer);
        if (!isIntersecting) continue;
        warm(target);
        // Give the poster and opening GOP priority. For a lingering viewer,
        // overlap the second request with the first to avoid a stall at 2s.
        film.timer = setTimeout(() => {
          if (!document.hidden && !dialog.open && !navigator.connection?.saveData) {
            readChunk(film,1).catch(() => {});
          }
        },650);
      }
    });
    for (const cover of covers) {
      films.set(cover,{...JSON.parse(cover.dataset.index),url:cover.dataset.stream,requests:new Map()});
      cover.addEventListener('pointerenter',e => { if (e.pointerType==='mouse') warm(cover,true); });
      cover.addEventListener('focus',() => { if (cover.matches(':focus-visible')) warm(cover,true); });
      observer.observe(cover);
    }
    window.addEventListener('pagehide',() => cancelExcept(null));
  }

  function attachStream(cover,fallback) {
    const film = films.get(cover);
    const {chunks,requests} = film;
    const source = new Source();
    const url = URL.createObjectURL(source);
    const managed = Source === window.ManagedMediaSource;
    const duration = Number(cover.dataset.duration);
    let buffer, disposed = false, busy = false, next = 0;
    const appended = new Set();
    // Feed the decoder in order. Keep more requests in flight only when
    // recent downloads are slow relative to the remaining playable buffer.
    function pump() {
      if (disposed || busy || !buffer || buffer.updating || source.readyState === 'closed') return;
      while (appended.has(next)) next++;
      // Signal EOS even after a forward seek skipped earlier ranges.
      if (next === chunks.length) {
        if (source.readyState === 'open') source.endOfStream();
        return;
      }
      if (managed && !source.streaming && appended.size) return;
      const ahead = chunks[next][0] - video.currentTime;
      if (ahead > (video.paused ? 5 : 20)) return;
      const target = Math.min(12,Math.max(4,(film.rangeSeconds || 1)*2));
      const parallel = video.paused ? 1 : ahead<target ? 4 : ahead<target+5 ? 3 : 2;
      const i = next;
      busy = true;
      const current = readChunk(film,i);
      for (let j=i+1;j<i+parallel && j<chunks.length;j++) {
        if (!appended.has(j)) readChunk(film,j).catch(() => {});
      }
      current.then(data => {
        if (disposed) return;
        buffer.appendBuffer(data);
        appended.add(i);
        if (i >= 2) requests.delete(i);
      }).catch(() => { if (!disposed) fallback(); })
        .finally(() => { busy = false; });
    }
    function seek() {
      // ManagedMediaSource can evict old frames independently of the app.
      if (buffer && managed) {
        const ranges = buffer.buffered;
        for (const i of appended) {
          const center = (chunks[i][0] + (chunks[i+1]?.[0] ?? duration))/2;
          let present = false;
          for (let j=0; j<ranges.length; j++) {
            if (ranges.start(j)<=center && center<ranges.end(j)) present = true;
          }
          if (!present) appended.delete(i);
        }
      }
      // Include the preceding GOP as audio frames can straddle a keyframe.
      next = 0;
      while (next+2 < chunks.length && chunks[next+2][0] <= video.currentTime) next++;
      pump();
    }
    release = () => {
      disposed = true;
      video.removeEventListener('timeupdate',pump);
      video.removeEventListener('play',pump);
      video.removeEventListener('seeking',seek);
      source.removeEventListener('startstreaming',pump);
      buffer?.removeEventListener('updateend',pump);
      URL.revokeObjectURL(url);
      video.disableRemotePlayback = false;
      release = () => {};
    };
    source.addEventListener('sourceopen',() => {
      if (disposed) return;
      try {
        buffer = source.addSourceBuffer(mime);
        source.duration = duration;
        buffer.addEventListener('updateend',pump);
        buffer.addEventListener('error',() => { if (!disposed) fallback(); });
        pump();
      } catch { fallback(); }
    },{once:true});
    if (managed) {
      video.disableRemotePlayback = true;
      source.addEventListener('startstreaming',pump);
    }
    video.addEventListener('timeupdate',pump);
    video.addEventListener('play',pump);
    video.addEventListener('seeking',seek);
    video.src = url;
  }
  function playSource(cover, event, stream = false, position = 0) {
    const current = ++attempt;
    clearLoading();
    release();
    cancelExcept(stream ? cover : null);
    video.controls = false;
    if (stream && films.has(cover)) {
      attachStream(cover, () => {
        if (current === attempt && dialog.open) playSource(cover,event,false,video.currentTime);
      });
    } else {
      video.src = cover.href;
      if (position > 0) video.currentTime = position;
    }
    start = {x:event.clientX, y:event.clientY, time:performance.now()};
    video.focus({preventScroll:true});
    video.play().catch(error => {
      if (current === attempt && dialog.open && error.name !== 'AbortError') offerRetry(true);
    });
    waiting();
  }
  for (const cover of covers) {
    cover.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      activeCover = cover;
      direct.href = cover.href;
      video.setAttribute('aria-label', cover.textContent.trim());
      video.poster = cover.querySelector('img').src;
      dialog.toggleAttribute('data-pointer', event.detail > 0);
      dialog.showModal();
      playSource(cover,event,true);
    });
  }
  retry.addEventListener('click', event => playSource(activeCover,event,false,video.currentTime));
  video.addEventListener('waiting', waiting);
  video.addEventListener('playing', clearLoading);
  video.addEventListener('timeupdate', () => {
    if (video.readyState >= 3 && !video.paused && !loading.hidden) clearLoading();
  });
  dialog.querySelector('.nx-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    ++attempt;
    release();
    cancelExcept(null);
    clearLoading();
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
  video.addEventListener('error', () => offerRetry(true));
  video.addEventListener('ended', () => {
    clearLoading();
    start = null;
    video.controls = false;
  });
})();

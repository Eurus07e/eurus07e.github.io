const mobileTouch = matchMedia('(max-width: 1199px) and (hover: none) and (pointer: coarse)');
// Touch taps should not inherit the keyboard focus decoration.
document.addEventListener('pointerdown', () => {
  if (mobileTouch.matches) document.documentElement.classList.add('pointer-input');
}, true);
document.addEventListener('keydown', event => {
  if (!['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) document.documentElement.classList.remove('pointer-input');
}, true);

const filterButtons = [...document.querySelectorAll('[data-filter]')];
const articles = [...document.querySelectorAll('[data-post-category]')];
const resultCount = document.querySelector('[data-result-count]');

// A hidden home-row shortcut, shared by the homepage and blog pages.
(() => {
  const sequence = 'asdfghjkl';
  let progress = 0;
  let lastKeyAt = 0;
  const reset = () => { progress = 0; lastKeyAt = 0; };

  document.addEventListener('keydown', (event) => {
    const target = event.target;
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229 ||
        event.ctrlKey || event.metaKey || event.altKey ||
        target?.isContentEditable || target?.closest?.('input, textarea, select, [role="textbox"]')) {
      reset();
      return;
    }
    if (event.repeat) return;
    const now = performance.now();
    if (now - lastKeyAt > 2000) progress = 0;
    const key = event.key.toLowerCase();
    progress = key === sequence[progress] ? progress + 1 : (key === sequence[0] ? 1 : 0);
    lastKeyAt = now;
    if (progress === sequence.length) {
      reset();
      window.location.assign('https://chromedino.com/');
    }
  });
  document.addEventListener('focusin', reset);
  document.addEventListener('visibilitychange', reset);
  window.addEventListener('blur', reset);
})();

// Keep the same glass layer while either panel pins the controls above the article.
function syncReaderGlass(tools) {
  const pinned = mobileTouch.matches && document.querySelector('#articleFind:not([hidden]), .reader-tools .article-toc[open]');
  const stuck = pinned || tools.getBoundingClientRect().top <= parseFloat(getComputedStyle(tools).top) + 0.5;
  tools.classList.toggle('is-stuck', Boolean(stuck));
}

// Animate the two capsules as one row. Keep both floating panels outside
// the transformed row so their fixed positioning never changes mid-motion.
let readerMotion;
function transitionReaderTools(update) {
  const row = mobileTouch.matches && document.querySelector('.reader-tools > .reader-row');
  if (!row) return update();
  const tools = row.parentElement;
  const from = row.getBoundingClientRect();
  readerMotion?.cancel();
  tools.style.setProperty('--find-edge', from.left + 'px');
  update();
  syncReaderGlass(tools);
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const dy = from.top - row.getBoundingClientRect().top;
  if (Math.abs(dy) < 0.5) return;
  const motion = readerMotion = row.animate([
    { transform: `translate3d(0,${dy}px,0)` },
    { transform: 'translate3d(0,0,0)' }
  ], { duration: 300, easing: 'cubic-bezier(.32,.08,.26,1)', fill: 'backwards' });
  // Start at the first paint after focus/layout instead of spending the
  // first few frames of the animation inside the tap handler.
  motion.pause();
  requestAnimationFrame(() => {
    if (motion === readerMotion && motion.playState === 'paused') motion.play();
  });
}

const articleToc = document.querySelector('.article-toc');
if (articleToc) {
  articleToc.open = false;
  const desktopOutline = window.matchMedia('(min-width: 1200px)');
  const list = articleToc.querySelector('ol');
  const entries = [...list.querySelectorAll('a[href^="#"]')].map((link) => ({
    link,
    heading: document.getElementById(decodeURIComponent(link.hash.slice(1))),
  })).filter(({ heading }) => heading);
  let activeLink = null;
  let frame = 0;
  let outlineAnimation = null;
  let openingOutline = false;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const backLink = document.querySelector('.article-main > .back-link, [data-outline-anchor]');
  const outlineButton = document.createElement('button');
  outlineButton.type = 'button';
  outlineButton.className = 'article-toc-toggle';
  articleToc.id ||= 'article-outline';
  outlineButton.setAttribute('aria-controls', articleToc.id);
  outlineButton.setAttribute('aria-keyshortcuts', 't');
  outlineButton.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11"/><g fill="currentColor" stroke="none"><circle cx="4" cy="6" r="1.45"/><circle cx="4" cy="12" r="1.45"/><circle cx="4" cy="18" r="1.45"/></g></svg>';
  if (backLink) {
    backLink.after(outlineButton);
    articleToc.classList.add('has-icon-toggle');
    outlineButton.addEventListener('click', toggleOutline);
    articleToc.querySelector('summary').addEventListener('click', (event) => {
      if (!desktopOutline.matches) return;
      event.preventDefault();
      toggleOutline();
    });
    document.addEventListener('keydown', (event) => {
      const target = event.target;
      if (!desktopOutline.matches || event.defaultPrevented || event.repeat || event.isComposing ||
          event.ctrlKey || event.metaKey || event.altKey || event.key.toLowerCase() !== 't' ||
          target.isContentEditable || target.closest?.('input, textarea, select, [role="textbox"]')) return;
      event.preventDefault();
      toggleOutline();
    });
  }

  function finishOutlineAnimation() {
    if (!openingOutline && articleToc.contains(document.activeElement)) {
      outlineButton.focus({ preventScroll: true });
    }
    transitionReaderTools(() => { articleToc.open = openingOutline; });
    outlineAnimation?.cancel();
    outlineAnimation = null;
    articleToc.classList.remove('is-animating');
    syncOutlineButton();
    activeLink?.removeAttribute('aria-current');
    activeLink = null;
    scheduleOutlineUpdate();
  }

  function toggleOutline() {
    // Reverse from the current frame when toggled before the motion finishes.
    if (outlineAnimation) {
      openingOutline = !openingOutline;
      outlineAnimation.reverse();
      return;
    }
    openingOutline = !articleToc.open;
    if (reducedMotion.matches || !desktopOutline.matches) {
      finishOutlineAnimation();
      return;
    }
    articleToc.open = true;
    syncOutlineButton();
    // Measure the fully expanded list with its current viewport height limit.
    updateOutline();
    const height = list.getBoundingClientRect().height;
    articleToc.classList.add('is-animating');
    outlineAnimation = list.animate([
      { height: '0px', opacity: 0, transform: 'translateY(-10px)', marginTop: '0px', paddingTop: '0px', paddingBottom: '0px' },
      { height: `${height}px`, opacity: 1, transform: 'translateY(0)', marginTop: '12px', paddingTop: '3px', paddingBottom: '8px' },
    ], {
      duration: 260,
      easing: 'cubic-bezier(.4, 0, .2, 1)',
      direction: openingOutline ? 'normal' : 'reverse',
      fill: 'both',
    });
    outlineAnimation.onfinish = finishOutlineAnimation;
  }

  function syncOutlineButton() {
    const label = articleToc.open ? 'Hide table of contents' : 'Show table of contents';
    outlineButton.setAttribute('aria-label', label);
    outlineButton.setAttribute('aria-expanded', String(articleToc.open));
    outlineButton.title = `${label} (T)`;
    if (backLink && desktopOutline.matches && !articleToc.open && articleToc.contains(document.activeElement)) {
      outlineButton.focus({ preventScroll: true });
    }
  }
  syncOutlineButton();

  function updateOutline() {
    frame = 0;
    const mobilePanel = articleToc.closest('.reader-tools');
    if (!desktopOutline.matches && !(mobilePanel && articleToc.open)) return;

    // Account for the title area before the rail sticks, and for short windows.
    if (desktopOutline.matches && articleToc.open && !outlineAnimation) {
      // The rail can move above the viewport near the article's end. Never let
      // that increase its height beyond the space available at its sticky top.
      const listTop = Math.max(68, list.getBoundingClientRect().top);
      list.style.setProperty('--outline-list-height', `${Math.max(0, window.innerHeight - listTop - 24)}px`);
    }

    let current = entries[0];
    for (const entry of entries) {
      if (entry.heading.getBoundingClientRect().top <= 100) current = entry;
      else break;
    }
    if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) {
      current = entries.at(-1);
    }
    if (!current || current.link === activeLink) return;
    activeLink?.removeAttribute('aria-current');
    activeLink = current.link;
    activeLink.setAttribute('aria-current', 'location');

    // Follow reading progress inside the outline without moving the article.
    // Leave it alone while someone is browsing or using the keyboard in it.
    if (articleToc.open && !outlineAnimation && (mobilePanel || (!articleToc.matches(':hover') && !articleToc.contains(document.activeElement)))) {
      const viewport = list.getBoundingClientRect();
      const target = activeLink.getBoundingClientRect();
      if (target.top < viewport.top || target.bottom > viewport.bottom) {
        list.scrollTop += target.top - viewport.top - list.clientHeight / 3;
      }
    }
  }

  const scheduleOutlineUpdate = () => {
    if (!frame) frame = requestAnimationFrame(updateOutline);
  };
  const updateOutlineLayout = () => {
    if (outlineAnimation) finishOutlineAnimation();
    if (!desktopOutline.matches) {
      list.style.removeProperty('--outline-list-height');
      activeLink?.removeAttribute('aria-current');
      activeLink = null;
    }
    scheduleOutlineUpdate();
  };
  updateOutlineLayout();
  desktopOutline.addEventListener('change', updateOutlineLayout);
  window.addEventListener('scroll', scheduleOutlineUpdate, { passive: true });
  window.addEventListener('resize', scheduleOutlineUpdate);
  window.addEventListener('load', scheduleOutlineUpdate);
  articleToc.addEventListener('toggle', () => {
    syncOutlineButton();
    // Reopening at a later section should reveal the current location.
    activeLink?.removeAttribute('aria-current');
    activeLink = null;
    scheduleOutlineUpdate();
  });
  // Images and fonts can change the header or section positions after load.
  new ResizeObserver(scheduleOutlineUpdate).observe(document.querySelector('.article-main'));
}

// Shared with the Nanxing reader. Measure the body instead of interpolating
// height:auto, so opening and closing also animate in WebKit.
function enableDisclosureMotion(summary) {
  const details = summary.parentElement;
  const body = document.createElement('div');
  body.className = 'article-disclosure-body';
  while (summary.nextSibling) body.append(summary.nextSibling);
  details.append(body);
  let motion;

  summary.addEventListener('click', event => {
    if (event.defaultPrevented || event.target.closest('a, button, input, select, textarea')) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      motion?.finish();
      return;
    }
    event.preventDefault();
    const closing = details.open && !details.hasAttribute('data-closing');
    const height = details.open ? body.getBoundingClientRect().height : 0;
    const opacity = details.open ? Number(getComputedStyle(body).opacity) : 0;
    motion?.cancel();

    // Keep the native content visible until the last frame of a close.
    details.open = true;
    details.toggleAttribute('data-closing', closing);
    body.inert = closing;
    const target = closing ? 0 : body.getBoundingClientRect().height;
    const animation = motion = body.animate([
      { height: height + 'px', opacity, overflow: 'hidden' },
      { height: target + 'px', opacity: closing ? 0 : 1, overflow: 'hidden' }
    ], { duration: 210, easing: 'cubic-bezier(.25,.65,.3,1)', fill: 'both' });
    animation.onfinish = () => {
      if (motion !== animation) return;
      if (closing) details.open = false;
      details.removeAttribute('data-closing');
      body.inert = false;
      animation.cancel();
      motion = null;
    };
  });
}
if (Element.prototype.animate) {
  document.querySelectorAll('.article-body details > summary:first-child').forEach(enableDisclosureMotion);
}

if (filterButtons.length && resultCount) {
  const input = document.getElementById('blogSearch');
  const caseButton = document.querySelector('[data-search-case]');
  const searchCount = document.querySelector('[data-search-count]');
  const empty = document.querySelector('[data-search-empty]');
  const index = new Map(JSON.parse(document.getElementById('blogSearchIndex')?.textContent || '[]').map(item => [item.url, item]));
  let category = 'all', timer, composing = false, matchCase = false;
  const toggle = document.querySelector('.blog-search-toggle');
  const panel = document.getElementById('blogSearchPanel');
  const filters = document.querySelector('.filters');
  // Save per history entry, including when the browser discards the document.
  // Do not put private search text in URLs or reopen the keyboard on return.
  function saveArchive() {
    const archive = {
      category, query: input.value, matchCase, open: !panel.hidden,
      top: scrollY, left: filters.scrollLeft, rail: filters.scrollTop
    };
    history.replaceState({ ...history.state, archive }, '');
    return archive;
  }
  window.addEventListener('pagehide', saveArchive);
  // The article's return link creates a new entry, unlike browser Back.
  const returnKey = 'archive-return:' + location.pathname;
  document.querySelector('.archive-results').addEventListener('click', event => {
    const link = event.target.closest('.archive-copy a');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const archive = saveArchive();
    try {
      sessionStorage.setItem(returnKey, JSON.stringify({ article: link.href, archive }));
    } catch { /* History restoration still works with storage disabled. */ }
  });
  let saved = history.state?.archive;
  try {
    const previous = JSON.parse(sessionStorage.getItem(returnKey));
    sessionStorage.removeItem(returnKey);
    if (!saved && previous?.article === document.referrer) saved = previous.archive;
  } catch { /* Private browsing can restrict storage. */ }
  if (saved && filterButtons.some(button => button.dataset.filter === saved.category)) {
    category = saved.category;
    matchCase = saved.matchCase;
    caseButton.setAttribute('aria-pressed', String(matchCase));
    input.value = saved.query;
    panel.hidden = !saved.open;
    toggle.setAttribute('aria-expanded', String(saved.open));
    updateResults();
    filters.scrollTo({ left: saved.left, top: saved.rail, behavior: 'instant' });
    scrollTo({ top: saved.top, behavior: 'instant' });
  }
  function closeSearch(restoreFocus = true) {
    clearTimeout(timer);
    composing = false;
    input.value = '';
    updateResults();
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    if (restoreFocus) toggle.focus({preventScroll:true});
  }
  if (input && toggle) {
    toggle.hidden = false;
    toggle.addEventListener('click', event => {
      if (!panel.hidden) return closeSearch(!mobileTouch.matches || event.detail === 0);
      panel.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
      input.focus({preventScroll:true});
    });
    document.querySelector('[data-search-close]').addEventListener('click', event => closeSearch(!mobileTouch.matches || event.detail === 0));
    document.addEventListener('click', event => {
      if (event.target.closest('.filters, .archive-copy a')) return;
      if (!panel.hidden && !panel.contains(event.target) && !toggle.contains(event.target)) closeSearch(false);
    });
    document.addEventListener('keydown', event => {
      if (!panel.hidden && event.key === 'Escape' && !event.isComposing) {event.preventDefault(); closeSearch();}
    });
  }
  function updateResults() {
    clearTimeout(timer);
    const query = input?.value.trim() || '';
    const expression = query ? new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), matchCase ? 'u' : 'iu') : null;
    let visible = 0;
    for (const article of articles) {
      const entry = index.get(article.dataset.postUrl);
      const match = expression?.exec(entry?.text || '');
      const show = (category === 'all' || article.dataset.postCategory === category) && (!query || !!match);
      article.hidden = !show;
      article.querySelector('.search-excerpt')?.remove();
      const summary = article.querySelector('.archive-copy > p');
      if (summary) summary.hidden = !!query;
      if (!show) continue;
      visible++;
      if (match) {
        const text = entry.text;
        const start = Math.max(0, match.index - 65);
        const end = Math.min(text.length, match.index + match[0].length + 120);
        const excerpt = document.createElement('p'), mark = document.createElement('mark');
        excerpt.className = 'search-excerpt';
        mark.textContent = match[0];
        excerpt.append((start ? '…' : '') + text.slice(start, match.index), mark, text.slice(match.index + match[0].length, end) + (end < text.length ? '…' : ''));
        article.querySelector('.archive-copy h2').after(excerpt);
      }
    }
    for (const button of filterButtons) {
      const active = button.dataset.filter === category;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    }
    resultCount.textContent = query
      ? `${visible} ${visible === 1 ? 'article' : 'articles'} matching “${query}”${category === 'all' ? '' : ` in ${category}`}`
      : category === 'all' ? `Showing all ${visible} articles` : `Showing ${visible} ${visible === 1 ? 'article' : 'articles'} in ${category}`;
    if (empty) empty.hidden = visible > 0;
    if (searchCount) searchCount.textContent = query ? `${visible} found` : '';
  }
  for (const button of filterButtons) button.addEventListener('click', () => { category = button.dataset.filter; updateResults(); });
  input?.addEventListener('input', () => { clearTimeout(timer); if (!composing) timer = setTimeout(updateResults, 100); });
  input?.addEventListener('compositionstart', () => { composing = true; clearTimeout(timer); });
  input?.addEventListener('compositionend', () => { composing = false; updateResults(); });
  caseButton?.addEventListener('click', () => {
    matchCase = !matchCase;
    caseButton.setAttribute('aria-pressed', String(matchCase));
    updateResults();
  });
}

// The find button is installed by the deferred article-search script.
document.addEventListener('DOMContentLoaded', () => {
  const back = document.querySelector('.article-main > .back-link');
  if (!back) return;
  const main = back.parentElement;
  const find = main.querySelector('.article-find-toggle');
  const search = document.getElementById('articleFind');
  if (search) main.querySelector('article').before(search);
  const outline = main.querySelector('.article-toc-toggle');
  const compact = matchMedia('(max-width: 1199px)');
  const icon = outline?.querySelector('svg');
  const originalIcon = icon?.innerHTML;
  const tools = document.createElement('div');
  tools.className = 'reader-tools';
  const row = document.createElement('div');
  row.className = 'reader-row';
  const actions = document.createElement('div');
  actions.className = 'reader-actions';
  const controls = [back, find, outline, articleToc, search].filter(Boolean);
  const markers = controls.map(node => {
    const marker = document.createComment('reader control');
    node.before(marker);
    return marker;
  });
  function position() {
    if (!tools.isConnected) return;
    const box = tools.getBoundingClientRect();
    syncReaderGlass(tools);
    if (mobileTouch.matches && (articleToc?.open || (search && !search.hidden))) {
      tools.style.setProperty('--find-edge', box.left + 'px');
    } else if (articleToc) tools.style.setProperty('--reader-y', box.top + 'px');
  }
  function layout() {
    if (articleToc) articleToc.open = false;
    if (!compact.matches) {
      if (icon) icon.innerHTML = originalIcon;
      controls.forEach((node, i) => markers[i].after(node));
      tools.remove();
      return;
    }
    markers[0].after(tools);
    if (mobileTouch.matches) {
      row.append(back, actions);
      tools.append(row);
    } else {
      row.remove();
      tools.append(back, actions);
    }
    if (outline) {
      icon.innerHTML = '<path d="M9 6h11M9 12h11M9 18h11"/><g fill="currentColor" stroke="none"><circle cx="4" cy="6" r="1.45"/><circle cx="4" cy="12" r="1.45"/><circle cx="4" cy="18" r="1.45"/></g>';
      actions.append(outline);
    }
    if (find) actions.append(find);
    if (search) {
      if (mobileTouch.matches) document.body.append(search);
      else markers[controls.indexOf(search)].after(search);
    }
    if (articleToc) tools.append(articleToc);
    position();
  }
  layout();
  compact.addEventListener('change', layout);
  mobileTouch.addEventListener('change', layout);
  window.addEventListener('scroll', () => {
    if (mobileTouch.matches && (articleToc?.open || (search && !search.hidden))) return;
    position();
  }, {passive:true});
  window.addEventListener('resize', position);
  if (!articleToc) return;
  outline.addEventListener('click', () => {
    if (tools.isConnected && search && !search.hidden) {
      search.querySelector('[data-action="close"]').click();
      outline.focus({preventScroll:true});
    }
  }, true);
  const viewport = window.visualViewport;
  function placeOutline() {
    if (!mobileTouch.matches || !tools.isConnected || !articleToc.open) return;
    const height = viewport?.height || innerHeight;
    articleToc.style.setProperty('--outline-viewport-height', height + 'px');
  }
  articleToc.addEventListener('toggle', () => { position(); placeOutline(); });
  viewport?.addEventListener('resize', placeOutline);
  // A swipe outside the panel dismisses it and keeps native Safari scrolling intact.
  function dismissOutlineOnScroll(event) {
    if (mobileTouch.matches && articleToc.open && !articleToc.contains(event.target)) dismiss();
  }
  document.addEventListener('touchmove', dismissOutlineOnScroll, {passive:true});
  document.addEventListener('wheel', dismissOutlineOnScroll, {passive:true});
  function dismiss() {
    if (tools.isConnected && articleToc.open) transitionReaderTools(() => { articleToc.open = false; });
  }
  document.addEventListener('click', event => {
    if (!articleToc.contains(event.target) && !outline.contains(event.target)) dismiss();
  });
  document.addEventListener('focusin', event => {
    if (!tools.contains(event.target)) dismiss();
  });
  articleToc.addEventListener('click', event => {
    if (event.target.closest('a')) dismiss();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && tools.isConnected && articleToc.open) {
      dismiss();
      outline.focus({preventScroll:true});
    }
  });
});

// Mobile controls use fixed CSS insets. Safari may report stale viewport offsets
// when a swipe overlaps keyboard dismissal. Only desktop follows the trigger.
document.addEventListener('DOMContentLoaded', () => {
  const bar = document.querySelector('#articleFind, #blogSearchPanel');
  const trigger = document.querySelector('.article-find-toggle');
  if (!bar || !trigger) return;
  let frame = 0;
  function placeSearch() {
    frame = 0;
    if (mobileTouch.matches || bar.hidden) return;
    const anchor = trigger.closest('.reader-tools') || trigger;
    bar.style.setProperty('--find-top', anchor.getBoundingClientRect().bottom + 10 + 'px');
  }
  function scheduleSearch() {
    if (!mobileTouch.matches && !bar.hidden && !frame) frame = requestAnimationFrame(placeSearch);
  }
  new MutationObserver(placeSearch).observe(bar, {attributes:true, attributeFilter:['hidden']});
  window.addEventListener('pageshow', scheduleSearch);
  window.addEventListener('scroll', scheduleSearch, {passive:true});
  window.addEventListener('resize', scheduleSearch);
  window.visualViewport?.addEventListener('resize', scheduleSearch);
  mobileTouch.addEventListener('change', scheduleSearch);
});

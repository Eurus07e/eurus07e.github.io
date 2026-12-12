// A bevel bends the backdrop most strongly at its perimeter. The face is optically flat.
(() => {
  'use strict';
  const materials = [...document.querySelectorAll('.nx-glass')];
  const blog = document.querySelector('.blog-page, .post-page') && !materials.length;
  const nativeLens = CSS.supports('selector(::-webkit-scrollbar)') && !CSS.supports('font: -apple-system-body')
    && CSS.supports('backdrop-filter', 'url("#lens")');
  if (!window.ResizeObserver || (!materials.length && !blog)) return;
  const reduced = matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  // Some desktop WebKit surfaces accept backdrop-filter but never paint it.
  // Keep iOS on compositor blur. Only the affected path needs a local replica.
  const copies = !nativeLens && CSS.supports('-webkit-backdrop-filter: blur(1px)') &&
    !CSS.supports('-webkit-touch-callout: none') && window.IntersectionObserver;
  const controls = '#articleFind,#blogSearchPanel,.reader-tools .back-link,.reader-actions,.reader-tools .article-toc';
  if (copies) document.addEventListener('DOMContentLoaded', installCopies);
  if (blog && !nativeLens) return;

  function installCopies() {
    const nearby = new Set(), layers = new Map();
    const blocks = '.article-body > *, .article-header, .archive-heading, .archive-intro, .archive-entry, .filter-rail, .result-count, .member-title, .resource-row, .home-section > h2';
    const visible = new IntersectionObserver(entries => {
      for (const {target, isIntersecting} of entries) {
        if (isIntersecting) nearby.add(target);
        else nearby.delete(target);
      }
      scheduleCopy();
    }, {rootMargin:'64px'});
    for (const block of document.querySelectorAll(blocks)) visible.observe(block);

    // Only copy inert typography, never ids, handlers, controls, embeds or scripts.
    // Shadow DOM keeps the fragments out of site queries and the search index.
    function fragment(source) {
      const copy = document.createElement('div');
      const body = source.closest('.article-body');
      if (body) copy.className = 'article-body';
      function copyText(node) {
        if (node.nodeType === Node.TEXT_NODE) return node.cloneNode();
        if (node.nodeType !== Node.ELEMENT_NODE || node.matches('script,style,link,iframe,object,embed,video,audio,form,button,input,svg,.nx-glass,.reader-tools')) return null;
        if (node.matches('img') && node.complete && node.naturalWidth) {
          const bitmap = document.createElement('canvas');
          bitmap.width = node.clientWidth;
          bitmap.height = node.clientHeight;
          bitmap.getContext('2d')?.drawImage(node,0,0,bitmap.width,bitmap.height);
          return bitmap;
        }
        const tag = /^(p|h[1-6]|span|div|ol|ul|li|strong|b|em|i|a|code|pre|blockquote|br|table|thead|tbody|tr|th|td|time|small|summary|details)$/;
        const out = document.createElement(tag.test(node.localName) ? node.localName : 'span');
        for (const name of ['class','lang','open','colspan','rowspan']) {
          if (node.hasAttribute(name)) out.setAttribute(name,node.getAttribute(name));
        }
        for (const child of node.childNodes) {
          const part = copyText(child);
          if (part) out.append(part);
        }
        return out;
      }
      const el = copyText(source) || document.createElement('span');
      el.style.cssText = 'margin:0;position:static';
      copy.style.cssText = 'position:absolute;left:0;top:0';
      copy.append(el);
      return copy;
    }
    function add(layer) {
      if (layers.has(layer)) return layers.get(layer);
      const crop = document.createElement('div');
      crop.className = 'glass-copy';
      crop.inert = true;
      crop.setAttribute('aria-hidden','true');
      const root = crop.attachShadow({mode:'closed'});
      const surface = document.createElement('div');
      surface.style.cssText = 'position:absolute;inset:-64px;pointer-events:none;filter:saturate(1.41) blur(var(--glass-blur));color:var(--ink);font:' + getComputedStyle(document.body).font;
      for (const sheet of document.querySelectorAll('link[rel=stylesheet]')) root.append(sheet.cloneNode());
      root.append(surface);
      layer.prepend(crop);
      const item = {crop,surface,parts:new Map()};
      layers.set(layer,item);
      return item;
    }
    let pending = 0;
    function scheduleCopy() {
      if (!pending) pending = requestAnimationFrame(draw);
    }
    function draw() {
      pending = 0;
      const active = new Map();
      if (!reduced.matches) {
        for (const layer of document.querySelectorAll(blog ? controls : '.nx-glass')) {
          if (layer.matches('.article-toc') && !matchMedia('(pointer:coarse)').matches) continue;
          if (layer.closest('dialog') || !layer.offsetWidth || !layer.offsetHeight) continue;
          if (getComputedStyle(layer).visibility === 'hidden') continue;
          if (layer.matches('.reader-tools .back-link,.reader-actions') && !layer.closest('.is-stuck,.reader-tools:has([open])')) continue;
          active.set(layer,layer.getBoundingClientRect());
        }
      }
      for (const [layer,{crop}] of layers) if (!active.has(layer)) {
        crop.remove();
        layers.delete(layer);
      }
      if (!active.size) return;
      const regions = [...nearby].map(n => [n,n.getBoundingClientRect()]);
      for (const [layer,box] of active) {
        const {surface,parts} = add(layer);
        const stale = new Set(parts.keys());
        for (const [source,r] of regions) {
          if (!r.width || r.bottom < box.top-64 || r.top > box.bottom+64 || r.left > box.right+64 || r.right < box.left-64) continue;
          stale.delete(source);
          let part = parts.get(source);
          if (!part) {
            // Bound work even for very long tables or equation-heavy sections.
            if (source.contains(layer) || source.getElementsByTagName('*').length > 450 || source.textContent.length > 16000) continue;
            part = fragment(source);
            surface.append(part);
            parts.set(source,part);
          }
          part.style.width = r.width+'px';
          part.style.transform = 'translate('+(r.left-box.left+64)+'px,'+(r.top-box.top+64)+'px)';
        }
        for (const node of stale) {
          parts.get(node).remove();
          parts.delete(node);
        }
      }
    }
    document.documentElement.classList.add('glass-copies');
    document.addEventListener('scroll',scheduleCopy,{passive:true,capture:true});
    window.addEventListener('resize',scheduleCopy,{passive:true});
    for (const event of ['toggle','transitionend','animationend','input']) document.addEventListener(event,scheduleCopy,true);
    const changes = new MutationObserver(records => {
      for (const {target} of records) {
        const source = (target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement)?.closest(blocks);
        if (!source) continue;
        for (const {parts} of layers.values()) {
          parts.get(source)?.remove();
          parts.delete(source);
        }
      }
      scheduleCopy();
    });
    const list = document.querySelector('.archive-list');
    if (list) changes.observe(list,{subtree:true,childList:true,characterData:true});
    const state = new MutationObserver(scheduleCopy);
    state.observe(document.body,{subtree:true,attributes:true,attributeFilter:['class','hidden','open','aria-expanded']});
    reduced.addEventListener('change',scheduleCopy);
    scheduleCopy();
  }

  const svgNS = 'http://www.w3.org/2000/svg';
  function svg(tag, attrs = {}) {
    const node = document.createElementNS(svgNS, tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    return node;
  }
  const atlas = svg('svg', {width:0, height:0, 'aria-hidden':'true', focusable:'false'});
  atlas.style.cssText = 'position:absolute;pointer-events:none;overflow:hidden';
  const defs = svg('defs');
  atlas.append(defs);
  document.body.append(atlas);

  function bevelMap(width, height, radius, depth) {
    // Use CSS-pixel geometry. Only the narrow curved lip needs high-frequency detail.
    const canvas = document.createElement('canvas');
    const density = Math.min(1.5, devicePixelRatio || 1, 560 / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * density));
    canvas.height = Math.max(1, Math.round(height * density));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const image = ctx.createImageData(canvas.width, canvas.height);
    const lip = Math.min(radius, depth);
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        const px = (x + .5) * width / canvas.width - width / 2;
        const py = (y + .5) * height / canvas.height - height / 2;
        const qx = Math.abs(px) - width / 2 + radius;
        const qy = Math.abs(py) - height / 2 + radius;
        const dx = Math.max(qx, 0), dy = Math.max(qy, 0);
        const length = Math.hypot(dx, dy);
        const inside = radius - length - Math.min(Math.max(qx, qy), 0);
        const i = (y * canvas.width + x) * 4;
        let rx = 0, ry = 0;
        if (inside >= 0 && inside < lip) {
          // Circular bevel, air to glass (IOR 1.48). Fade the last subpixel into the rim.
          const sine = 1 - inside / lip;
          const bend = Math.tan(Math.asin(sine) - Math.asin(sine / 1.48)) * Math.min(1, inside + .2);
          const nx = length ? dx / length : Number(qx >= qy);
          const ny = length ? dy / length : Number(qy > qx);
          rx = -Math.sign(px) * nx * bend;
          ry = -Math.sign(py) * ny * bend;
        }
        image.data[i] = 128 + 127 * rx;
        image.data[i + 1] = 128 + 127 * ry;
        // Blue controls diffusion across the flat face. Alpha clips the optical footprint.
        image.data[i + 2] = 255 * Math.min(1, Math.max(0, inside / (lip * .68)));
        // CSS clips native lenses. Keep the outside neutral to avoid corner streaks.
        image.data[i + 3] = nativeLens ? 255 : 255 * Math.min(1, Math.max(0, inside + .5));
      }
    }
    ctx.putImageData(image, 0, 0);
    return canvas.toDataURL();
  }

  const lenses = new Map();
  let serial = 0;
  // WebKit and Gecko accept the URL syntax even on versions that don't paint a
  // backdrop displacement. In those engines, displace the visible reader blocks.
  const mobile = matchMedia('(max-width:640px), (pointer:coarse)');
  const reader = document.querySelector('body > .page');
  const bar = document.querySelector('.topbar');
  const dialog = document.getElementById('nx-ai');
  const nearby = new Set();
  const sourceFilters = new Map();
  function releaseSource(node) {
    node.style.removeProperty('filter');
    sourceFilters.get(node)?.filter.remove();
    sourceFilters.delete(node);
  }
  function refractSource(node, rect, hits) {
    const key = [rect.width, rect.height, ...hits.map(hit => hit.lens.id)].join(' ');
    let source = sourceFilters.get(node);
    if (!source || key !== source.key) {
      if (source) releaseSource(node);
      const id = 'nx-glass-source-' + ++serial;
      const filter = svg('filter', {id, 'color-interpolation-filters':'sRGB', x:'0', y:'0', width:'1', height:'1', primitiveUnits:'objectBoundingBox'});
      const footprint = svg('feMerge', {result:'footprint'});
      const maps = hits.map(({lens}, index) => {
        const name = 'lip' + index;
        const map = svg('feImage', {href:lens.url, preserveAspectRatio:'none', result:name});
        filter.append(map);
        footprint.append(svg('feMergeNode', {in:name}));
        return map;
      });
      filter.append(footprint);
      // Object-bounding-box coordinates keep WebKit's image maps attached to
      // scrolled text. Correct the two axes separately for non-square blocks.
      const unit = Math.min(rect.width, rect.height);
      const sx = unit / rect.width, sy = unit / rect.height;
      filter.append(svg('feColorMatrix', {in:'footprint', result:'field', values:[
        sx,0,0,0,.5-sx*128/255, 0,sy,0,0,.5-sy*128/255, 0,0,1,0,0, 0,0,0,0,1
      ].join(' ')}));
      const blur = Math.max(...hits.map(({lens}) => lens.blur));
      optics(filter, Math.max(...hits.map(({lens}) => lens.bend)) / unit, [blur / rect.width, blur / rect.height].join(' '));
      mix(filter, 'optics', 'SourceGraphic', 'footprint', 'result');
      defs.append(filter);
      source = {filter, maps, key};
      sourceFilters.set(node, source);
      node.style.filter = 'url(#' + id + ')';
    }
    hits.forEach(({box}, index) => {
      const map = source.maps[index];
      map.setAttribute('x', (box.left - rect.left) / rect.width);
      map.setAttribute('y', (box.top - rect.top) / rect.height);
      map.setAttribute('width', box.width / rect.width);
      map.setAttribute('height', box.height / rect.height);
    });
  }

  // Mix premultiplied colors, including translucent text at glyph boundaries.
  function mix(filter, inside, outside, mask, result) {
    filter.append(svg('feComposite', {in:inside, in2:mask, operator:'in', result:'inside'}),
      svg('feComposite', {in:outside, in2:mask, operator:'out', result:'outside'}),
      svg('feComposite', {in:'inside', in2:'outside', operator:'arithmetic', k2:1, k3:1, result}));
  }
  function optics(filter, scale, blur) {
    filter.append(svg('feDisplacementMap', {in:'SourceGraphic', in2:'field', scale, xChannelSelector:'R', yChannelSelector:'G', result:'bent'}),
      svg('feGaussianBlur', {in:'bent', stdDeviation:blur, result:'diffuse'}),
      svg('feColorMatrix', {in:'field', values:'0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 1 0 0', result:'face'}));
    mix(filter, 'diffuse', 'bent', 'face', 'optics');
  }
  let pending = 0;
  function syncSources() {
    pending = 0;
    const boxes = [];
    const scene = dialog?.open ? dialog : bar;
    const canRefract = !reduced.matches && (scene === dialog ||
      (!bar.inert && !document.documentElement.classList.contains('member-menu-open')));
    if (canRefract) {
      for (const [layer, lens] of lenses) {
        if (scene.contains(layer)) boxes.push({box:layer.getBoundingClientRect(), lens});
      }
    }
    const reading = [...nearby].map(node => ({node, rect:node.getBoundingClientRect()}));
    for (const {node, rect} of reading) {
      const inScene = scene === dialog ? dialog.contains(node) : reader.contains(node) && !bar.contains(node);
      const hits = inScene && rect.width && rect.height ? boxes.filter(({box}) =>
        box.width && box.right > rect.left && box.left < rect.right && box.top < rect.bottom && box.bottom > rect.top) : [];
      if (hits.length) refractSource(node, rect, hits);
      else if (sourceFilters.has(node)) releaseSource(node);
    }
  }
  function schedule() {
    if (!nativeLens && !mobile.matches && !pending) pending = requestAnimationFrame(syncSources);
  }
  function observeDesktopSources() {
    if (copies || nativeLens || mobile.matches || !reader || !window.IntersectionObserver) return;
    // Keep the filter raster bounded, even for a long WorkList. No copied DOM,
    // screenshots, continual animation loop or layout scan of the entire article.
    const candidates = reader.querySelectorAll('.member-title,.article-header,.article-body > :not(table,ul,ol),.article-body li,.article-body tr,.resource-row,.file-group > h2,.home-section > h2,.member-footer,.settings-content');
    const visible = new IntersectionObserver(entries => {
      for (const {target, isIntersecting} of entries) {
        if (isIntersecting) nearby.add(target);
        else {
          nearby.delete(target);
          if (sourceFilters.has(target)) releaseSource(target);
        }
      }
      schedule();
    });
    for (const block of candidates) {
      // The integrated toolbar lives inside .page. Its controls are foreground,
      // never part of the reading surface refracted beneath the glass.
      if (!bar.contains(block) && !block.parentElement.closest('li') && !block.parentElement.closest('.article-body > blockquote, .article-body > details')) visible.observe(block);
    }
    // The chat scroller is already clipped to the viewport, including streaming replies.
    for (const block of dialog?.querySelectorAll('.nx-ai-welcome,.nx-ai-suggestions,.nx-ai-messages') || []) visible.observe(block);
    document.addEventListener('scroll', schedule, {passive:true, capture:true});
    window.addEventListener('resize', schedule, {passive:true});
    const changes = new MutationObserver(schedule);
    changes.observe(bar, {attributes:true, subtree:true, attributeFilter:['inert','open','hidden','aria-expanded']});
    if (dialog) changes.observe(dialog, {attributes:true, subtree:true, attributeFilter:['open','hidden','aria-expanded']});
    document.fonts?.ready.then(schedule);
    return () => {
      visible.disconnect();
      changes.disconnect();
      document.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      cancelAnimationFrame(pending);
      pending = 0;
      nearby.clear();
      for (const node of sourceFilters.keys()) releaseSource(node);
    };
  }

  function measure(layer) {
    const {offsetWidth:width, offsetHeight:height} = layer;
    const style = getComputedStyle(layer);
    const radius = Math.min(parseFloat(style.borderTopLeftRadius), width / 2, height / 2);
    const depth = Number(style.getPropertyValue('--glass-depth'));
    const bend = Number(style.getPropertyValue('--glass-bend'));
    const blur = parseFloat(style.getPropertyValue('--glass-blur'));
    const old = lenses.get(layer);
    if (!reduced.matches && old && old.width === width && old.height === height && old.radius === radius && old.depth === depth && old.blur === blur && old.bend === bend && old.mobile === mobile.matches) return;
    old?.filter?.remove();
    lenses.delete(layer);
    layer.style.removeProperty('--glass-lens');
    layer.classList.remove('has-optics');
    // Never attach a delayed source filter to touch-scrolled text.
    if (copies || (mobile.matches && !nativeLens)) return;
    if (width && height && radius && depth && !reduced.matches) {
      const url = bevelMap(width, height, radius, depth);
      if (url) {
        const id = 'nx-glass-lens-' + ++serial;
        let filter;
        if (nativeLens) {
          filter = svg('filter', {id, x:'0', y:'0', width:'100%', height:'100%', 'color-interpolation-filters':'sRGB'});
          filter.append(svg('feImage', {href:url, x:'0', y:'0', width, height, preserveAspectRatio:'none', result:'field'}));
          filter.append(svg('feDisplacementMap', {in:'SourceGraphic', in2:'field', scale:bend, xChannelSelector:'R', yChannelSelector:'G'}));
          defs.append(filter);
          layer.style.setProperty('--glass-lens', 'url("#' + id + '")');
        }
        if (!nativeLens && window.IntersectionObserver && (bar.contains(layer) || dialog?.contains(layer))) layer.classList.add('has-optics');
        lenses.set(layer, {id, url, width, height, radius, depth, bend, blur, filter, mobile:mobile.matches});
      }
    }
    schedule();
  }
  if (blog) {
    // site.js moves the same controls between compact and wide layouts.
    document.addEventListener('DOMContentLoaded', () => {
      const size = new ResizeObserver(entries => entries.forEach(({target}) => measure(target)));
      const compact = matchMedia('(max-width: 1199px)');
      function observeControls() {
        size.disconnect();
        for (const layer of lenses.keys()) {
          layer.style.removeProperty('--glass-lens');
          lenses.get(layer).filter.remove();
        }
        lenses.clear();
        document.querySelectorAll(controls).forEach(layer => size.observe(layer));
      }
      compact.addEventListener('change', observeControls);
      reduced.addEventListener('change', observeControls);
      observeControls();
    });
    return;
  }
  let stopObserving = observeDesktopSources();
  mobile.addEventListener('change', () => {
    stopObserving?.();
    stopObserving = observeDesktopSources();
    materials.forEach(measure);
  });
  const size = new ResizeObserver(entries => entries.forEach(({target}) => measure(target)));
  for (const layer of materials) size.observe(layer);
  reduced.addEventListener('change', () => materials.forEach(measure));

  let pressed;
  function controlAt(target) {
    const host = target.closest('.nav-controls,.worklist-tools,.settings-trigger,.nx-ai-toggle,.article-toc-toggle');
    if (!host || target.closest('.nav-items a') && matchMedia('(max-width:640px)').matches ||
        target.closest('#preferences-panel,.article-toc')) return null;
    const layer = host.querySelector(':scope > .nx-glass');
    if (layer?.offsetWidth) return layer;
    return host.closest('.worklist-tools')?.querySelector(':scope > .nx-glass');
  }
  function release() {
    pressed?.classList.remove('is-pressed');
    pressed = null;
  }
  document.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || still.matches || reduced.matches) return;
    pressed = controlAt(event.target);
    if (!pressed) return;
    const box = pressed.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;
    pressed.style.setProperty('--glass-x', (100 * x).toFixed(1) + '%');
    pressed.style.setProperty('--glass-y', (100 * y).toFixed(1) + '%');
    pressed.classList.add('is-pressed');
  }, {passive:true});
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  window.addEventListener('blur', release);
})();

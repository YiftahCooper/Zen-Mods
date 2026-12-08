// Glance Controls 0.6.0: settings page. Turns the Height and Size boxes into sliders and
// adds a live drawing of where the buttons will sit, plus the buttons at their actual
// size. Without this script (or if Sine changes its settings page) Sine's own boxes
// still work. The layout below follows chrome.css and copy-url.uc.js; keep them in step.
(() => {
  const INSTANCE = '__glanceControlsSettings';
  try { window[INSTANCE]?.(); } catch (e) { console.error('[Glance Controls]', e); }
  if (window.gBrowser) return;   // this file is for the settings page only

  const P = Services.prefs;
  const XHTML = 'http://www.w3.org/1999/xhtml';
  const STYLE_ID = 'glance-controls-settings-style';
  const PREVIEW_ID = 'glance-controls-preview';
  const KEYS = ['close', 'expand', 'split', 'copy', 'minimise'];
  const ICONS = { close: 'close', expand: 'fullscreen', split: 'split', copy: 'link', minimise: 'arrows-collapse' };
  // Zen's Glance (zen-glance.css): the page is 80% of the content area's width and its full
  // height; the column has 12px padding and gaps, and chrome.css keeps it 15px from the
  // page's top and bottom.
  const PAGE_WIDTH = 0.8, PAD = 12, EDGE = 15;
  // Colours and sizes of the real buttons, read from the browser window.
  const VARS = ['--zen-glance-button-background-base', '--zen-glance-button-shadow', '--zen-primary-color', '--size-item-large'];

  const SLIDERS = {
    percent: { row: 'glance-position-percent', label: 'Height', min: 0, max: 100, step: 1, fallback: 0,
      text: v => v === 0 ? 'Top' : v === 50 ? 'Middle' : v === 100 ? 'Bottom' : `${+v.toFixed(1)}%` },
    scale: { row: 'glance-position-scale', label: 'Size', min: 0.25, max: 3, step: 0.05, fallback: 1,
      text: v => v === 1 ? '100% (Zen\'s size)' : `${Math.round(v * 100)}%` },
  };
  // Same reading as chrome.css: anything that isn't a number is the default; out of range
  // is held to the range.
  function value(key) {
    const s = SLIDERS[key], pref = `glance.position.${key}`;
    const raw = P.getPrefType(pref) === P.PREF_STRING ? parseFloat(P.getStringPref(pref)) : NaN;
    return Number.isFinite(raw) ? Math.min(s.max, Math.max(s.min, raw)) : s.fallback;
  }
  const live = {};   // slider values while dragging, before Sine saves them

  function el(tag, cls, parent) {
    const node = document.createElementNS(XHTML, tag);
    if (cls) node.className = cls;
    parent?.append(node);
    return node;
  }

  const CSS = `
    .glance-controls-slider { display: flex; align-items: center; gap: 10px; flex: 1; justify-content: flex-end; }
    .glance-controls-slider input[type="range"] { width: 180px; margin: 0; accent-color: var(--zen-primary-color, AccentColor); }
    .glance-controls-slider output { min-width: 8.5em; text-align: end; font-variant-numeric: tabular-nums; }
    /* Sine gives every row width: 100% plus side padding; border-box keeps this in line. */
    .sineItemPreferenceDialogContent > #${PREVIEW_ID}, #${PREVIEW_ID} {
      box-sizing: border-box; width: 100%; padding: 0; margin: 6px 0 10px; display: flex; flex-direction: column; gap: 8px; }
    #${PREVIEW_ID}[hidden] { display: none; }
    #${PREVIEW_ID} .gcp-window { position: relative; align-self: center; overflow: hidden; border-radius: 6px;
      background: light-dark(#e4e4e7, #27272a); }
    /* The frame's edge is drawn over the drawing, so it takes no room from it. */
    #${PREVIEW_ID} .gcp-window::after { content: ''; position: absolute; inset: 0; border-radius: inherit; pointer-events: none;
      box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 20%, transparent); }
    #${PREVIEW_ID} .gcp-window > div { position: absolute; box-sizing: border-box; }
    #${PREVIEW_ID} .gcp-sidebar { background: light-dark(#d4d4d8, #3f3f46); }
    #${PREVIEW_ID} .gcp-tab { position: absolute; left: 12%; right: 12%; height: 5%; border-radius: 3px; background: light-dark(#fafafa, #52525b); }
    #${PREVIEW_ID} .gcp-area { background: light-dark(#a1a1aa, #18181b); border-radius: 3px; }
    #${PREVIEW_ID} .gcp-page { background: light-dark(#ffffff, #3f3f46); border-radius: 3px; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25); }
    #${PREVIEW_ID} .gcp-button, #${PREVIEW_ID} .gcp-actual > span {
      box-sizing: border-box; border-radius: 50%; display: flex; align-items: center; justify-content: center;
      background: color-mix(in srgb, var(--zen-glance-button-background-base) 96%, var(--zen-primary-color));
      box-shadow: var(--zen-glance-button-shadow); }
    #${PREVIEW_ID} img { -moz-context-properties: fill; fill: color-mix(in srgb, var(--zen-primary-color) 70%, transparent); }
    #${PREVIEW_ID} .gcp-button > img { width: 50%; height: 50%; }
    #${PREVIEW_ID} .gcp-caption { font-size: 0.85em; opacity: 0.8; text-align: center; }
    #${PREVIEW_ID} .gcp-actual { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; }
    #${PREVIEW_ID} .gcp-actual > span { position: relative; flex-shrink: 0; }
  `;

  function browserWindow() {
    return Services.wm.getMostRecentWindow('navigator:browser');
  }

  // Where the column sits in the browser window, in its CSS pixels: the same arithmetic
  // as chrome.css (side, height, size) and copy-url.uc.js (fit to a short or narrow window).
  function layout(win) {
    const doc = win.document, root = doc.documentElement;
    const W = win.innerWidth || 1280, H = win.innerHeight || 800;
    const rect = el => { const r = el?.getBoundingClientRect(); return r?.width ? { left: r.left, top: r.top, width: r.width, height: r.height } : null; };
    const area = rect(doc.getElementById('tabbrowser-tabbox')) || { left: 0, top: 0, width: W, height: H };
    const bar = rect(doc.getElementById('navigator-toolbox'));
    const sidebar = bar && bar.left < W && bar.left + bar.width > 0 && bar.height > H / 2 ? bar : null;
    const page = { width: area.width * PAGE_WIDTH, height: area.height };
    page.left = area.left + (area.width - page.width) / 2;
    page.top = area.top;

    // Button Side, as chrome.css reads it.
    const side = P.getStringPref('glance.position.side', 'follow');
    const follow = P.getBoolPref('glance.position.follow-sidebar', false) || !['left', 'right'].includes(side);
    let right = side === 'right';
    if (follow) {
      right = root.getAttribute('zen-right-side') === 'true';
      const compact = root.getAttribute('zen-compact-mode') === 'true';
      const floats = P.getBoolPref('zen.view.compact.hide-tabbar', false) || P.getBoolPref('zen.view.use-single-toolbar', false);
      let rtl = false;
      try { rtl = root.matches(':dir(rtl)'); } catch {}
      if (rtl && (!compact || !floats)) right = !right;
    }

    const order = [...new Set([...P.getStringPref('glance.position.order', '').split(',').filter(k => KEYS.includes(k)), ...KEYS])];
    const shown = order.filter(k => P.getBoolPref(`glance.position.show.${k}`, true) && (k !== 'minimise' || bubblesInstalled()));
    const item = parseFloat(win.getComputedStyle(root).getPropertyValue('--size-item-large')) || 32;
    const n = Math.max(1, shown.length);
    const unitHeight = 2 * PAD + n * item + (n - 1) * PAD, unitWidth = 2 * PAD + item;
    const wanted = live.scale ?? value('scale');
    const fit = Math.max(0.25, Math.min(3, (page.height - 2 * EDGE) / unitHeight));
    const scale = fit < wanted ? +fit.toFixed(2) : wanted;   // copy-url.uc.js rounds it the same way
    const room = (area.width - page.width) / 2;
    const inset = Math.max(0, Math.ceil(unitWidth * scale - room));
    const width = unitWidth * scale, height = unitHeight * scale;
    const fraction = (live.percent ?? value('percent')) / 100;
    const centre = Math.min(page.height - EDGE - height / 2, Math.max(EDGE + height / 2, page.height * fraction));
    const column = { left: right ? page.left + page.width - inset : page.left + inset - width, top: page.top + centre - height / 2, width, height };
    const buttons = shown.map((key, i) => ({ key, left: column.left + PAD * scale, top: column.top + PAD * scale + i * (item + PAD) * scale, size: item * scale }));
    return { W, H, area, sidebar, page, column, buttons, scale, shown };
  }

  // Glance Bubbles' Minimise shows only when that mod is installed (as button-order.uc.js).
  function bubblesInstalled() {
    const list = document.getElementById('sineModsList');
    return !list?.querySelector('.sineItem') || !!list.querySelector('.sineItem[mod-id="glance-bubbles"]');
  }

  function icon(key, parent) {
    const img = el('img', '', parent);
    img.src = `chrome://browser/skin/zen-icons/${ICONS[key]}.svg`;
    img.alt = '';
    return img;
  }

  // Redraw the preview from the browser window and the current settings.
  function drawNow(preview) {
    const win = browserWindow();
    if (!win?.document?.documentElement || !preview.isConnected) return;
    const style = win.getComputedStyle(win.document.documentElement);
    for (const name of VARS) {
      const v = style.getPropertyValue(name).trim();
      if (v) preview.style.setProperty(name, v);
    }
    const L = layout(win);
    // The drawing: the whole window, scaled to fit the dialog.
    const frame = preview.querySelector('.gcp-window');
    const max = Math.min(440, (preview.clientWidth || 440) - 2);
    const k = Math.round(Math.min(max / L.W, 180 / L.H) * L.W) / L.W;
    frame.style.width = `${Math.round(L.W * k)}px`;
    frame.style.height = `${Math.round(L.H * k)}px`;
    const place = (node, r) => Object.assign(node.style, { left: `${r.left * k}px`, top: `${r.top * k}px`, width: `${r.width * k}px`, height: `${r.height * k}px` });
    frame.replaceChildren();
    if (L.sidebar) {
      const bar = el('div', 'gcp-sidebar', frame);
      place(bar, L.sidebar);
      for (let i = 0; i < 4; i++) el('span', 'gcp-tab', bar).style.top = `${14 + i * 8}%`;
    }
    place(el('div', 'gcp-area', frame), L.area);
    place(el('div', 'gcp-page', frame), L.page);
    for (const b of L.buttons) {
      const node = el('div', 'gcp-button', frame);
      place(node, { left: b.left, top: b.top, width: b.size, height: b.size });
      icon(b.key, node);
    }
    frame.setAttribute('aria-label', `Glance buttons: ${L.shown.join(', ')}`);

    // The buttons at the size they will have, drawn at the browser window's scale (this
    // page's own zoom doesn't change the real buttons).
    const zoom = win.devicePixelRatio && window.devicePixelRatio ? win.devicePixelRatio / window.devicePixelRatio : 1;
    const actual = preview.querySelector('.gcp-actual');
    const item = parseFloat(style.getPropertyValue('--size-item-large')) || 32;
    actual.style.gap = `${PAD * L.scale * zoom}px`;
    actual.replaceChildren();
    for (const key of L.shown) {
      const node = el('span', '', actual);
      Object.assign(node.style, { zoom: String(+zoom.toFixed(4)), width: `${item * L.scale}px`, height: `${item * L.scale}px`, padding: `${8 * L.scale}px` });
      const img = icon(key, node);
      Object.assign(img.style, { width: `${16 * L.scale}px`, height: `${16 * L.scale}px` });
    }
    cancelAnimationFrame(preview._frame);
    preview._frame = requestAnimationFrame(() => snap(actual));
  }

  // Real buttons sit on whole screen pixels; nudge the samples there too (a layout
  // offset: the page applies transforms after snapping to pixels).
  function snap(actual) {
    if (!actual.isConnected) return;
    const ratio = window.devicePixelRatio || 1;
    const nodes = [...actual.children];
    for (const s of nodes) s.style.left = s.style.top = '';
    const plans = nodes.map(s => {
      const r = s.getBoundingClientRect(), zoom = parseFloat(s.style.zoom) || 1;
      const off = v => `${((Math.round(v * ratio) - v * ratio) / ratio / zoom).toFixed(3)}px`;
      return [s, off(r.left + (window.mozInnerScreenX || 0)), off(r.top + (window.mozInnerScreenY || 0))];
    });
    for (const [s, left, top] of plans) Object.assign(s.style, { left, top });
  }

  // Replace one of Sine's text boxes with a slider. Sine's own box stays (hidden) and
  // saves the value, so Sine updates the mod's style as it does for a typed value.
  function slider(key, preview) {
    const s = SLIDERS[key], row = document.getElementById(s.row);
    const box = row?.querySelector('input');
    if (!box || row._glanceControls) return;
    const input = el('input');
    Object.assign(input, { type: 'range', min: s.min, max: s.max, step: s.step });
    input.setAttribute('aria-label', s.label);
    const out = el('output');
    const wrap = el('div', 'glance-controls-slider');
    wrap.append(input, out);
    const label = row.querySelector('label');
    const oldLabel = label ? [...label.childNodes] : [];
    if (label) label.textContent = s.label;
    box.style.display = 'none';
    row.append(wrap);
    const show = () => {
      const v = live[key] ?? value(key);
      input.value = v;
      out.value = s.text(v);
    };
    input.addEventListener('input', () => {
      live[key] = Number(input.value);
      show();
      draw(preview);
    });
    input.addEventListener('change', () => {
      box.value = String(Number(input.value));
      box.dispatchEvent(new Event('change'));
      delete live[key];
    });
    show();
    row._glanceControls = {
      show,
      undo() {
        wrap.remove();
        box.style.display = '';
        label?.replaceChildren(...oldLabel);
        delete row._glanceControls;
      },
    };
  }

  // Zen has no official API: if its window changes so that the drawing can't be made,
  // hide the drawing and keep the sliders.
  function draw(preview) {
    try {
      drawNow(preview);
      preview.hidden = false;
    } catch (e) {
      preview.hidden = true;
      console.error('[Glance Controls] settings drawing', e);
    }
  }

  let mounted = null;
  function mount() {
    if (mounted?.preview.isConnected) return;
    const size = document.getElementById(SLIDERS.scale.row);
    if (!size || !document.getElementById(SLIDERS.percent.row)) return;
    if (!document.getElementById(STYLE_ID)) {
      const style = el('style');
      style.id = STYLE_ID;
      style.textContent = CSS;
      (document.head || document.documentElement).append(style);
    }
    const preview = el('div');
    preview.id = PREVIEW_ID;
    const frame = el('div', 'gcp-window', preview);
    frame.setAttribute('role', 'img');
    el('div', 'gcp-actual', preview).setAttribute('aria-hidden', 'true');
    el('div', 'gcp-caption', preview).textContent = 'Your window, scaled down, and the buttons at their actual size (top one first)';
    size.after(preview);
    slider('percent', preview);
    slider('scale', preview);
    mounted = { preview };
    draw(preview);
  }
  function refresh() {
    if (!mounted?.preview.isConnected) return;
    for (const key of Object.keys(SLIDERS)) document.getElementById(SLIDERS[key].row)?._glanceControls?.show();
    draw(mounted.preview);
  }

  // Sine builds its list of mods and their settings bit by bit: mount when a mod's
  // settings are opened, and redraw on any change that moves the buttons.
  function onClick(event) {
    if (event.target.closest?.('.sineItemConfigureButton')) { mount(); refresh(); }
  }
  const prefObserver = { observe: refresh };
  const watched = ['glance.position.', 'zen.tabs.vertical.right-side', 'zen.view.compact.'];
  document.addEventListener('click', onClick, true);
  window.addEventListener('resize', refresh, { passive: true });
  for (const p of watched) P.addObserver(p, prefObserver);
  mount();

  function destroy() {
    if (window[INSTANCE] === destroy) delete window[INSTANCE];
    document.removeEventListener('click', onClick, true);
    window.removeEventListener('resize', refresh);
    for (const p of watched) P.removeObserver(p, prefObserver);
    for (const key of Object.keys(SLIDERS)) document.getElementById(SLIDERS[key].row)?._glanceControls?.undo();
    mounted?.preview.remove();
    mounted = null;
    document.getElementById(STYLE_ID)?.remove();
  }
  window[INSTANCE] = destroy;
  window.addEventListener('unload', destroy, { once: true });
  window.addUnloadListener?.(destroy);
})();

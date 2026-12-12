// Glance Controls 0.6.1: settings page. Turns the Height and Size boxes into sliders and
// adds a live drawing of where the buttons will sit, plus the buttons at their actual
// size. Without this script (or if Sine changes its settings page) Sine's own boxes
// still work. The layout below follows chrome.css and copy-url.uc.js; keep them in step.
(() => {
  const INSTANCE = '__glanceControlsSettings';
  try { window[INSTANCE]?.(); } catch (e) { console.error('[Glance Controls]', e); }
  // This copy of the script (Sine can load it twice, Sine #790): it changes and removes
  // only what carries this token.
  const owner = {};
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
  // Colours and sizes of the real buttons, read from the browser window. The real column
  // takes the toolbar's colour scheme (zen-glance.css), which a Space's theme can set
  // apart from the settings page's; it decides Zen's light-dark() button colour.
  const VARS = ['--zen-glance-button-background-base', '--zen-glance-button-shadow', '--zen-primary-color', '--size-item-large',
    '--toolbar-color-scheme', '--zen-mods-glance-icon'];
  // Changes in the browser window that move or recolour the buttons: a Space's theme (Zen
  // sets the toolbar colours on the root's style), the sidebar's side and compact mode.
  const ROOT_ATTRIBUTES = ['style', 'zen-should-be-dark-mode', 'zen-default-theme', 'lwtheme', 'zen-right-side', 'zen-compact-mode'];

  const SLIDERS = {
    percent: { row: 'glance-position-percent', label: 'Height', min: 0, max: 100, step: 1, fallback: 0,
      text: v => v === 0 ? 'Top' : v === 50 ? 'Middle' : v === 100 ? 'Bottom' : `${+v.toFixed(1)}%` },
    scale: { row: 'glance-position-scale', label: 'Size', min: 0.25, max: 3, step: 0.05, fallback: 1,
      text: v => v === 1 ? '100% (Zen\'s size)' : `${Math.round(v * 100)}%` },
  };
  // Read the saved text as Zen does: Sine writes it as a declaration in a style rule
  // (":root { --glance-position-percent: <text>; }"), into a property chrome.css registers
  // as <number>. This page registers the same kind of property (in CSS below) and has the
  // browser read the text the same way, in a rule of its own for a hidden probe in the
  // drawing: "calc(25 + 25)" is 50, "50 !important" is 50, "37.5px" or "abc" is the
  // default. The rule is written for each read and emptied after it, so nothing from an
  // earlier read is left. Out of range is held to the range, as chrome.css's clamp()
  // does. Without the probe the text must be a plain number.
  const CSS_NUMBER = /^[+-]?(\d+(\.\d+)?|\.\d+)([eE][+-]?\d+)?$/;
  function parse(text, s) {
    const t = String(text).trim();
    const n = CSS_NUMBER.test(t) ? Number(t) : NaN;
    return Number.isFinite(n) ? Math.min(s.max, Math.max(s.min, n)) : s.fallback;
  }
  function resolve(key, text) {
    const { probe, probeRule } = mounted || {};
    if (!probe?.isConnected || !probeRule?.isConnected) return text;
    const name = `--glance-controls-${key}`;
    probeRule.textContent = `#${PREVIEW_ID} > .gcp-probe { ${name}: ${text}; }`;
    try {
      return getComputedStyle(probe).getPropertyValue(name).trim() || text;
    } finally {
      probeRule.textContent = '';
    }
  }
  function value(key) {
    const pref = `glance.position.${key}`;
    return parse(resolve(key, P.getPrefType(pref) === P.PREF_STRING ? P.getStringPref(pref) : ''), SLIDERS[key]);
  }
  const live = {};   // slider values while dragging, before Sine saves them
  // A drag not let go of belongs to the dialog it was made in: a new session, or a dialog
  // Sine has rebuilt, starts from the saved values.
  const dropDrag = () => { for (const key of Object.keys(live)) delete live[key]; };

  function el(tag, cls, parent) {
    const node = document.createElementNS(XHTML, tag);
    if (cls) node.className = cls;
    parent?.append(node);
    return node;
  }

  const CSS = `
    @property --glance-controls-percent { syntax: "<number>"; inherits: false; initial-value: 0; }
    @property --glance-controls-scale { syntax: "<number>"; inherits: false; initial-value: 1; }
    .glance-controls-slider { display: flex; align-items: center; gap: 10px; flex: 1; justify-content: flex-end; }
    .glance-controls-slider input[type="range"] { width: 180px; margin: 0; accent-color: var(--zen-primary-color, AccentColor); }
    .glance-controls-slider output { min-width: 8.5em; text-align: end; font-variant-numeric: tabular-nums; }
    /* At high zoom the whole settings page can be narrower than one slider and its value. */
    @media (max-width: 500px) {
      [mod-id="glance-button-position"] .sineItemPreferenceDialogTopBar { flex-wrap: wrap; gap: 6px; }
      #glance-position-side, #glance-position-percent, #glance-position-scale { flex-direction: column; align-items: stretch; gap: 4px; }
      .glance-controls-slider { flex-wrap: wrap; gap: 4px; }
      .glance-controls-slider input[type="range"] { min-width: 0; max-width: 100%; flex: 1 1 120px; }
      #glance-position-side menulist { box-sizing: border-box; min-width: 0; max-width: 100%; margin-inline: 0; padding-inline: 4px; }
      #glance-button-order-list [data-button] { flex-wrap: wrap; }
      #glance-button-order-list [data-button] > div { flex-basis: 120px !important; overflow-wrap: anywhere; }
    }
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
      color-scheme: var(--toolbar-color-scheme);
      box-sizing: border-box; border-radius: 50%; display: flex; align-items: center; justify-content: center;
      background: color-mix(in srgb, var(--zen-glance-button-background-base) 96%, var(--zen-primary-color));
      box-shadow: var(--zen-glance-button-shadow); }
    #${PREVIEW_ID} img { -moz-context-properties: fill; fill: var(--zen-mods-glance-icon, currentColor); }
    #${PREVIEW_ID} .gcp-button > img { width: 50%; height: 50%; }
    #${PREVIEW_ID} .gcp-caption { font-size: 0.85em; opacity: 0.8; text-align: center; }
    #${PREVIEW_ID} .gcp-actual { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; }
    #${PREVIEW_ID} .gcp-actual > span { position: relative; flex-shrink: 0; }
  `;

  // The real buttons sit in the content area: read their inherited values there.
  function buttonHome(doc) {
    return doc.getElementById('tabbrowser-tabbox') || doc.documentElement;
  }
  // Glance Bubbles' Minimise is drawn only when that mod has really added it (installed
  // in Sine but turned off, it has removed it, and the column is one button shorter).
  // Zen's Glance template holds it while Glance Bubbles runs; without the template, its
  // window object says whether it runs.
  function minimiseShown(win) {
    const template = win.document.getElementById?.('zen-glance-sidebar-template');
    if (template?.content) return !!template.content.querySelector('.glance-bubbles-minimise');
    return !!win.gGlanceBubbles?.minimise;
  }

  // ---------- one session while the drawing is on screen ----------
  // Everything that follows the browser window (listeners on it, an observer on its root,
  // preference observers, queued frames) belongs to one session. A session is alive only
  // while all three hold: the settings dialog is in the page, it is open, and the browser
  // window is not closed. Every callback checks that first; when it fails, the session
  // stops there and then, and stop() removes everything at once. A callback from an
  // earlier session does nothing. Opening the dialog starts a session that draws from
  // scratch, which also catches what changed while it was closed; onStart runs first on
  // every start (the dialog opening, or a move to another browser window). Glance Bubbles'
  // settings script has the same block, without onStart.
  function createSession({ prefs, rootAttributes, shown, draw, onError, onStart = () => {} }) {
    let gen = 0, cleanups = [], win = null, request = () => {}, later = () => {};
    const gone = new WeakSet();   // browser windows that closed
    function pickWindow() {
      const usable = w => !!w && w !== window && !w.closed && !gone.has(w) && !!w.document?.documentElement;
      const recent = Services.wm.getMostRecentWindow('navigator:browser');
      if (usable(recent)) return recent;
      const list = Services.wm.getEnumerator?.('navigator:browser');
      for (const w of list || []) if (usable(w)) return w;
      return null;
    }
    function stop() {
      gen++;
      win = null;
      request = later = () => {};
      for (const undo of cleanups.splice(0).reverse()) { try { undo(); } catch {} }
    }
    function start() {
      stop();
      if (!shown()) return;
      onStart();
      const mine = gen;
      // The rule. False for an earlier session. If it no longer holds, this session stops
      // here; if only the browser window closed, a new one starts on another window (or
      // with none, which hides the drawing) so no stale drawing is left on screen.
      const alive = () => {
        if (mine !== gen) return false;
        if (!shown()) { stop(); return false; }
        if (win?.closed) { gone.add(win); start(); return false; }
        return true;
      };
      const guard = fn => (...args) => { if (alive()) fn(...args); };
      const on = (target, type, fn, options) => {
        const g = guard(fn);
        target.addEventListener(type, g, options);
        cleanups.push(() => target.removeEventListener(type, g, options));
      };
      let frame = 0, slot = 0, force = false;
      cleanups.push(() => { cancelAnimationFrame(frame); cancelAnimationFrame(slot); });
      later = fn => {
        cancelAnimationFrame(slot);
        slot = requestAnimationFrame(guard(fn));
      };
      const run = f => { try { draw(win, f); } catch (e) { onError(e); } };
      request = (f = false) => {
        if (!alive()) return;
        force ||= f;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(guard(() => { const f2 = force; force = false; run(f2); }));
      };
      // This page: its zoom resizes it (and can move the drawing off whole pixels).
      on(window, 'resize', () => request(true), { passive: true });
      // Zen's light or dark is applied a frame after its setting changes, too late for the
      // pref observer's redraw, and the browser window's own media query doesn't change
      // (Zen 1.25.1b). This page's does, once it has been applied.
      const dark = window.matchMedia?.('(prefers-color-scheme: dark)');
      if (dark) on(dark, 'change', () => request());
      const observer = { observe: guard(() => request()) };
      for (const p of prefs) {
        Services.prefs.addObserver(p, observer);
        cleanups.push(() => Services.prefs.removeObserver(p, observer));
      }
      win = pickWindow();
      if (win) {
        const w = win;
        on(w, 'resize', () => request(), { passive: true });
        // The browser window closes: stop now, so nothing reads it again, then start
        // again with another open browser window, or none (the drawing hides).
        const onUnload = () => {
          if (mine !== gen) return;
          gone.add(w);
          start();
        };
        w.addEventListener('unload', onUnload);
        cleanups.push(() => w.removeEventListener('unload', onUnload));
        // Its screen's scale (a different display, or the system's scale setting).
        let query = null;
        const onScale = guard(() => { arm(); request(); });
        const arm = () => {
          query?.removeEventListener('change', onScale);
          query = w.matchMedia?.(`(resolution: ${w.devicePixelRatio}dppx)`) || null;
          query?.addEventListener('change', onScale);
        };
        arm();
        cleanups.push(() => query?.removeEventListener('change', onScale));
        // A Space's theme: Zen sets the toolbar colours on the root's style.
        const mo = new w.MutationObserver(guard(() => request()));
        mo.observe(w.document.documentElement, { attributes: true, attributeFilter: rootAttributes });
        cleanups.push(() => mo.disconnect());
      }
      run(true);
    }
    return {
      start, stop,
      get active() { return cleanups.length > 0; },
      request: f => request(f),
      // Work for the next frame (one at a time); a stop cancels it.
      frame: fn => later(fn),
    };
  }

  // Calls back when a dialog opens or closes, or leaves the page: Sine rebuilds its list
  // of mods by emptying it, which takes an open dialog away without closing it. Watches
  // the dialog's "open" attribute and the child list of each of its ancestors, nothing
  // inside the dialog.
  function watchDialog(dialog, onChange) {
    const mo = new MutationObserver(onChange);
    mo.observe(dialog, { attributes: true, attributeFilter: ['open'] });
    for (let n = dialog; n.parentNode; n = n.parentNode) mo.observe(n.parentNode, { childList: true });
    return mo;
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
    const shown = order.filter(k => P.getBoolPref(`glance.position.show.${k}`, true) && (k !== 'minimise' || minimiseShown(win)));
    const item = parseFloat(win.getComputedStyle(buttonHome(doc)).getPropertyValue('--size-item-large')) || 32;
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

  function icon(key, parent) {
    const img = el('img', '', parent);
    img.src = `chrome://browser/skin/zen-icons/${ICONS[key]}.svg`;
    img.alt = '';
    return img;
  }

  // Nodes kept between redraws: the frame's areas move; buttons are rebuilt only when
  // their list or order changes.
  function keep(parent, cls) {
    return parent.querySelector(`:scope > .${cls}`) || el('div', cls, parent);
  }

  // Draw the preview from the browser window and the current settings. Nothing is redone
  // when what it reads hasn't changed since the last time.
  let last = null;
  function drawNow(preview, win, force) {
    if (!win) { preview.hidden = true; last = null; return; }
    const style = win.getComputedStyle(buttonHome(win.document));
    const vars = VARS.map(name => style.getPropertyValue(name).trim());
    const L = layout(win);
    const zoom = win.devicePixelRatio && window.devicePixelRatio ? win.devicePixelRatio / window.devicePixelRatio : 1;
    // Measure on the first draw too. A hidden preview reports zero width,
    // which otherwise gives a narrow dialog the full-size drawing until resize.
    if (preview.hidden) { preview.hidden = false; force = true; }
    const width = preview.clientWidth || 440;
    const key = JSON.stringify([vars, L, zoom, width]);
    if (!force && last && key === last.key) return;
    const listChanged = !last || last.list !== L.shown.join();
    last = { key, list: L.shown.join() };

    VARS.forEach((name, i) => vars[i] ? preview.style.setProperty(name, vars[i]) : preview.style.removeProperty(name));
    // The drawing: the whole window, scaled to fit the dialog.
    const frame = preview.querySelector('.gcp-window');
    const max = Math.min(440, width - 2);
    const k = Math.round(Math.min(max / L.W, 180 / L.H) * L.W) / L.W;
    frame.style.width = `${Math.round(L.W * k)}px`;
    frame.style.height = `${Math.round(L.H * k)}px`;
    const place = (node, r) => Object.assign(node.style, { left: `${r.left * k}px`, top: `${r.top * k}px`, width: `${r.width * k}px`, height: `${r.height * k}px` });
    let bar = frame.querySelector(':scope > .gcp-sidebar');
    if (L.sidebar && !bar) {
      bar = el('div', 'gcp-sidebar');
      frame.prepend(bar);
      for (let i = 0; i < 4; i++) el('span', 'gcp-tab', bar).style.top = `${14 + i * 8}%`;
    }
    if (L.sidebar) place(bar, L.sidebar);
    else bar?.remove();
    place(keep(frame, 'gcp-area'), L.area);
    const page = keep(frame, 'gcp-page');
    place(page, L.page);
    if (listChanged) {
      frame.querySelectorAll(':scope > .gcp-button').forEach(n => n.remove());
      for (const key of L.shown) icon(key, el('div', 'gcp-button', frame));
    }
    const drawn = frame.querySelectorAll(':scope > .gcp-button');
    L.buttons.forEach((b, i) => place(drawn[i], { left: b.left, top: b.top, width: b.size, height: b.size }));
    frame.setAttribute('aria-label', `Glance buttons: ${L.shown.join(', ')}`);

    // The buttons at the size they will have, drawn at the browser window's scale (this
    // page's own zoom doesn't change the real buttons).
    const actual = preview.querySelector('.gcp-actual');
    const item = parseFloat(vars[VARS.indexOf('--size-item-large')]) || 32;
    actual.style.gap = `${PAD * L.scale * zoom}px`;
    if (listChanged) {
      actual.replaceChildren();
      for (const key of L.shown) icon(key, el('span', '', actual));
    }
    for (const node of actual.children) {
      Object.assign(node.style, { zoom: String(+zoom.toFixed(4)), width: `${item * L.scale}px`, height: `${item * L.scale}px`, padding: `${8 * L.scale}px` });
      Object.assign(node.firstChild.style, { width: `${16 * L.scale}px`, height: `${16 * L.scale}px` });
    }
    session.frame(() => snap(actual));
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
  function slider(key) {
    const s = SLIDERS[key], row = document.getElementById(s.row);
    const box = row?.querySelector('input');
    if (!box || row._glanceControls) return;   // done already (by this copy or a live one)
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
      session.request();
    });
    input.addEventListener('change', () => {
      box.value = String(Number(input.value));
      box.dispatchEvent(new Event('change'));
      delete live[key];
    });
    show();
    const record = {
      owner, row, show,
      undo() {
        wrap.remove();
        box.style.display = '';
        label?.replaceChildren(...oldLabel);
        if (row._glanceControls === record) delete row._glanceControls;
        sliders.delete(record);
      },
    };
    row._glanceControls = record;
    sliders.add(record);
  }
  const sliders = new Set();   // this copy's sliders, in the page or left behind by Sine
  // This copy's slider for a row, if it has one there.
  const mine = key => {
    const record = document.getElementById(SLIDERS[key].row)?._glanceControls;
    return record?.owner === owner ? record : null;
  };

  let mounted = null, style = null;
  // Zen has no official API: if its window changes so that the drawing can't be made,
  // hide the drawing and keep the sliders.
  function onError(e) {
    if (mounted) mounted.preview.hidden = true;
    last = null;
    console.error('[Glance Controls] settings drawing', e);
  }
  // On screen: in the page, and its dialog (if Sine uses one) open.
  function visible() {
    const p = mounted?.preview;
    if (!p?.isConnected) return false;
    const dialog = p.closest('dialog');
    return !dialog || dialog.hasAttribute('open');
  }
  const session = createSession({
    // zen.view.window.scheme: Zen's light or dark, which changes the button colours.
    prefs: ['glance.position.', 'zen.tabs.vertical.right-side', 'zen.view.compact.', 'zen.view.window.scheme'],
    rootAttributes: ROOT_ATTRIBUTES,
    shown: visible,
    // Each start draws from the saved values: a drag not let go of stays behind.
    onStart() { dropDrag(); last = null; },
    onError,
    draw(win, force) {
      for (const key of Object.keys(SLIDERS)) if (force || !(key in live)) mine(key)?.show();
      drawNow(mounted.preview, win, force);
    },
  });
  // Start or stop following the browser window as the dialog opens, closes or leaves.
  function sync() {
    if (visible()) { if (!session.active) session.start(); return; }
    if (session.active) session.stop();
    if (mounted && !mounted.preview.isConnected) unmount();   // Sine took the dialog away
  }
  // Let go of the drawing and of this copy's sliders that are no longer in the page
  // (all of them when `all`). A click on Configure mounts again.
  function unmount(all = false) {
    dropDrag();
    mounted?.watcher?.disconnect();
    mounted?.preview.remove();
    for (const record of [...sliders]) if (all || !record.row.isConnected) record.undo();
    mounted = null;
    last = null;
  }

  function mount() {
    if (mounted?.preview.isConnected) return sync();
    unmount();   // an older dialog that Sine replaced
    const size = document.getElementById(SLIDERS.scale.row);
    if (!size || !document.getElementById(SLIDERS.percent.row)) return;
    if (!style?.isConnected) {
      style = el('style');
      style.id = STYLE_ID;
      style.textContent = CSS;
      (document.head || document.documentElement).append(style);
    }
    const preview = el('div');
    preview.id = PREVIEW_ID;
    preview.hidden = true;   // until it has been drawn
    const frame = el('div', 'gcp-window', preview);
    frame.setAttribute('role', 'img');
    el('div', 'gcp-actual', preview).setAttribute('aria-hidden', 'true');
    el('div', 'gcp-caption', preview).textContent = 'Your window, scaled down, and the buttons at their actual size (top one first)';
    const probe = el('span', 'gcp-probe', preview);
    probe.hidden = true;
    const probeRule = el('style', '', preview);
    size.after(preview);
    mounted = { preview, probe, probeRule, watcher: null };
    slider('percent');
    slider('scale');
    // Whether the dialog shows: its "open" attribute and its place in the page.
    const dialog = preview.closest('dialog');
    mounted.watcher = dialog ? watchDialog(dialog, sync) : null;
    sync();
  }

  // Sine builds its list of mods and their settings bit by bit: mount when a mod's
  // settings are opened (Sine opens the dialog after this click).
  function onClick(event) {
    if (event.target.closest?.('.sineItemConfigureButton')) mount();
  }
  document.addEventListener('click', onClick, true);
  mount();

  // The one teardown: loaded again (Sine #790), the mod turned off, or the page closing.
  // It removes only what this copy made, so a late call (Sine keeping an older copy's
  // unload callback) can't take a newer copy's sliders away.
  let destroyed = false;
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (window[INSTANCE] === destroy) delete window[INSTANCE];
    session.stop();
    window.removeEventListener('unload', destroy);
    document.removeEventListener('click', onClick, true);
    unmount(true);
    style?.remove();
    style = null;
  }
  window[INSTANCE] = destroy;
  window.addEventListener('unload', destroy, { once: true });
  window.addUnloadListener?.(destroy);
})();

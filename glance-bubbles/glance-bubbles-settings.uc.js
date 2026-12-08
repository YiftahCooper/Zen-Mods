// Glance Bubbles 0.1.14: settings page
// Turns the "Bubble Size" number box in Sine's settings for this mod into a slider with
// a live preview. Without this script (or if Sine changes its settings page) the number
// box still works on its own.
(() => {
  const PREF = 'glance.bubbles.bubble-size';
  const MIN = 28, MAX = 80, STEP = 2, DEFAULT = 44;
  const ROW = PREF.replaceAll('.', '-');   // Sine's id for this preference's row
  const XHTML = 'http://www.w3.org/1999/xhtml';
  const STYLE_ID = 'glance-bubbles-settings-style';
  // The real bubble's colours come from these variables in the browser window. The
  // settings page lacks the second one, and the first follows Zen's theme there too.
  const COLOURS = ['--zen-dialog-background', '--toolbox-textcolor'];
  // Changes in the browser window that can change a bubble's look: Zen's light and dark,
  // a Space's theme (Zen sets the toolbar colours on the root's style), and its layout.
  const ROOT_ATTRIBUTES = ['style', 'zen-should-be-dark-mode', 'zen-default-theme', 'lwtheme'];

  // Sine can load a script twice (Sine #790): replace the older copy.
  try { window.__glanceBubblesSettings?.destroy(); } catch (e) { console.error(e); }

  function read() {
    const P = Services.prefs;
    const type = P.getPrefType(PREF);
    const v = type === P.PREF_INT ? P.getIntPref(PREF)
      : type === P.PREF_STRING ? parseInt(P.getStringPref(PREF), 10) : DEFAULT;
    return Number.isFinite(v) ? Math.min(MAX, Math.max(MIN, Math.round(v))) : DEFAULT;
  }
  function write(v) {
    const P = Services.prefs;
    if (P.getPrefType(PREF) === P.PREF_STRING) P.clearUserPref(PREF);
    if (P.getPrefType(PREF) !== P.PREF_INT || P.getIntPref(PREF) !== v) P.setIntPref(PREF, v);
  }

  function el(tag, cls) {
    const node = document.createElementNS(XHTML, tag);
    if (cls) node.className = cls;
    return node;
  }

  // The bubble in the preview copies the real one (chrome.css: .glance-bubble).
  const CSS = `
    .glance-bubbles-size { display: flex; align-items: center; gap: 10px; flex: 1; justify-content: flex-end; }
    .glance-bubbles-size input[type="range"] { width: 180px; margin: 0; accent-color: var(--zen-primary-color, AccentColor); }
    .glance-bubbles-size output { min-width: 4.5em; text-align: end; font-variant-numeric: tabular-nums; }
    /* Sine gives every row of the dialog width: 100% plus side padding; border-box and no
       padding keep the preview inside the dialog, in line with the rows above. */
    .sineItemPreferenceDialogContent > .glance-bubbles-preview, .glance-bubbles-preview {
      display: flex; box-sizing: border-box; width: 100%; padding: 0; margin: 6px 0 12px;
      /* Room for the largest bubble at its real size, whatever this page's zoom. */
      height: calc(${MAX}px * var(--glance-bubbles-zoom, 1) + 40px);
      border-radius: 8px; overflow: hidden; border: 1px solid color-mix(in srgb, currentColor 20%, transparent); }
    .glance-bubbles-preview[hidden] { display: none; }
    .glance-bubbles-preview > div { flex: 1; position: relative; display: flex; align-items: center; justify-content: center; }
    .glance-bubbles-preview .light { background: #f4f4f5; color: #3f3f46; }
    .glance-bubbles-preview .dark { background: #1c1c1f; color: #d4d4d8; }
    .glance-bubbles-preview span { position: absolute; left: 8px; bottom: 4px; font-size: 0.85em; opacity: 0.8; }
    .glance-bubbles-sample { position: relative; box-sizing: border-box; width: var(--size); height: var(--size); border-radius: 50%;
      display: flex; align-items: center; justify-content: center; flex-shrink: 0;
      color-scheme: var(--glance-bubbles-scheme, normal);
      background: var(--zen-dialog-background, Field); color: var(--toolbox-textcolor, FieldText);
      border: 2px solid color-mix(in srgb, currentColor 55%, transparent);
      box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--zen-dialog-background, Field) 85%, transparent), 0 2px 10px rgba(0, 0, 0, 0.3); }
    .glance-bubbles-sample > img { width: 50%; height: 50%; -moz-context-properties: fill; fill: currentColor; }
  `;

  function sample() {
    const bubble = el('div', 'glance-bubbles-sample');
    const icon = el('img');
    icon.src = 'chrome://global/skin/icons/defaultFavicon.svg';
    icon.alt = '';
    bubble.append(icon);
    return bubble;
  }

  // Draw the preview at the size real bubbles have on screen: bubbles live in the browser
  // window, which this page's zoom (Ctrl + and -) doesn't change. CSS zoom scales the
  // whole bubble, its edge and shadow included, back to the browser window's scale.
  function browserWindow() {
    return Services.wm.getMostRecentWindow('navigator:browser') || window.browsingContext?.topChromeWindow;
  }
  function match(preview) {
    const win = browserWindow();
    const zoom = win?.devicePixelRatio && window.devicePixelRatio ? win.devicePixelRatio / window.devicePixelRatio : 1;
    preview.style.setProperty('--glance-bubbles-zoom', String(+zoom.toFixed(4)));
    const doc = win?.document;
    if (!doc?.documentElement) return;
    // Read where the bubbles are drawn (their layer, inside the content area): its colours
    // and its colour scheme, which decides light-dark() in those colours.
    const where = doc.getElementById('glance-bubbles-layer') || doc.getElementById('tabbrowser-tabbox') || doc.documentElement;
    const style = win.getComputedStyle(where);
    for (const name of COLOURS) {
      const value = style.getPropertyValue(name).trim();
      if (value) preview.style.setProperty(name, value);
      else preview.style.removeProperty(name);
    }
    if (style.colorScheme) preview.style.setProperty('--glance-bubbles-scheme', style.colorScheme);
    else preview.style.removeProperty('--glance-bubbles-scheme');
  }

  // Follow the browser window while the preview shows: its size, its screen's scale, its
  // light and dark, and a Space's theme. Redraws once per frame at most.
  function watchBrowser(onChange) {
    let win = null, observer = null, resolution = null, frame = 0;
    const fire = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(onChange); };
    const onResolution = () => { arm(); fire(); };
    function arm() {
      resolution?.removeEventListener('change', onResolution);
      resolution = win?.matchMedia?.(`(resolution: ${win.devicePixelRatio}dppx)`) || null;
      resolution?.addEventListener('change', onResolution);
    }
    function detach() {
      if (!win) return;
      try {
        win.removeEventListener('resize', fire);
        win.removeEventListener('unload', detach);
        resolution?.removeEventListener('change', onResolution);
        observer?.disconnect();
      } catch {}
      win = observer = resolution = null;
      cancelAnimationFrame(frame);
    }
    function attach() {
      const w = browserWindow();
      if (w === win || w === window) return;
      detach();
      if (!w?.document?.documentElement) return;
      win = w;
      try {
        win.addEventListener('resize', fire, { passive: true });
        win.addEventListener('unload', detach);
        arm();
        observer = new win.MutationObserver(fire);
        observer.observe(win.document.documentElement, { attributes: true, attributeFilter: ROOT_ATTRIBUTES });
      } catch (e) { console.error('[Glance Bubbles]', e); }
    }
    return { attach, detach };
  }

  // Real bubbles sit on whole screen pixels. Sine centres its dialog, which can leave the
  // preview half a pixel off, and the bubble's round edge then blurs differently. Nudge
  // each sample onto whole pixels (in the next frame, once the dialog is laid out).
  function snap(preview) {
    const ratio = window.devicePixelRatio || 1;
    const samples = [...preview.querySelectorAll('.glance-bubbles-sample')];
    // A layout offset, not a transform: the page snaps layout to pixels before it
    // applies transforms, so a transform would bring the half pixel back.
    for (const s of samples) s.style.left = s.style.top = '';
    const plans = samples.map(s => {
      const r = s.getBoundingClientRect(), zoom = parseFloat(getComputedStyle(s).zoom) || 1;
      const off = v => `${((Math.round(v * ratio) - v * ratio) / ratio / zoom).toFixed(3)}px`;
      return [s, off(r.left + (window.mozInnerScreenX || 0)), off(r.top + (window.mozInnerScreenY || 0))];
    });
    for (const [s, left, top] of plans) Object.assign(s.style, { left, top });
  }

  // Add the slider and preview to one row Sine made for this preference. Whatever fails
  // here, Sine's own box comes back or the slider keeps saving: the preview is extra.
  function enhance(row) {
    if (row._glanceBubbles) return;
    const box = row.querySelector('input');
    if (!box) return;
    const slider = el('input');
    Object.assign(slider, { type: 'range', min: MIN, max: MAX, step: STEP });
    slider.setAttribute('aria-label', 'Bubble Size');
    const out = el('output');
    const wrap = el('div', 'glance-bubbles-size');
    wrap.append(slider, out);
    const preview = el('div', 'glance-bubbles-preview');
    preview.setAttribute('aria-hidden', 'true');
    for (const [cls, text] of [['light', 'Light page'], ['dark', 'Dark page']]) {
      const half = el('div', cls), caption = el('span');
      caption.textContent = text;
      half.append(sample(), caption);
      preview.append(half);
    }

    // The size shown is the saved one. The slider moves in steps of 2, so a saved odd size
    // (45) puts its thumb next to it, but nothing changes the saved size until it moves.
    let current = DEFAULT, frame = 0;
    const paint = () => {
      try {
        match(preview);
        preview.style.setProperty('--size', `${current}px`);
        for (const bubble of preview.querySelectorAll('.glance-bubbles-sample')) {
          bubble.style.zoom = 'var(--glance-bubbles-zoom, 1)';
        }
        preview.hidden = false;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => { try { preview.isConnected && snap(preview); } catch {} });
      } catch (e) {
        preview.hidden = true;
        console.error('[Glance Bubbles] settings preview', e);
      }
    };
    const show = v => {
      current = v;
      slider.value = v;
      out.value = v === DEFAULT ? `${v} px (default)` : `${v} px`;
      box.value = v;   // keep Sine's own (hidden) box in step
      paint();
    };
    slider.addEventListener('input', () => {
      const v = Number(slider.value);
      write(v);   // first, so the size is saved even if the preview fails; open bubbles follow
      show(v);
    });
    const label = row.querySelector('label');
    const oldLabel = label ? [...label.childNodes] : [];
    row._glanceBubbles = {
      show,
      match: paint,
      undo() {
        cancelAnimationFrame(frame);
        wrap.remove();
        preview.remove();
        box.style.display = '';
        label?.replaceChildren(...oldLabel);
        delete row._glanceBubbles;
      },
    };
    try {
      if (label) label.textContent = 'Bubble Size';
      box.style.display = 'none';
      row.append(wrap);
      row.after(preview);
      show(read());
    } catch (e) {
      row._glanceBubbles.undo();
      console.error('[Glance Bubbles] settings', e);
    }
  }

  const rows = () => document.querySelectorAll(`[id="${ROW}"]`);
  // Sine applies a row's "conditions" when a preference changes, but not when it first
  // draws the settings (Zen 1.25.1b): hide Pulse while Animations is off, as
  // preferences.json asks. Sine's own observer takes over from the first change.
  function pulseCondition() {
    if (Services.prefs.getBoolPref('glance.bubbles.animations', true)) return;
    document.querySelectorAll('[id="glance-bubbles-pulse"]').forEach(r => { r.style.display = 'none'; });
  }
  function enhanceAll() {
    if (!document.getElementById(STYLE_ID)) {
      const style = el('style');
      style.id = STYLE_ID;
      style.textContent = CSS;
      (document.head || document.documentElement).append(style);
    }
    rows().forEach(enhance);
    if (rows().length) browser.attach();
    rows().forEach(r => r._glanceBubbles?.match());
    pulseCondition();
  }
  // Sine builds (and rebuilds) its list of mods on its own schedule; look again whenever
  // a mod's settings are opened.
  function onClick(event) {
    if (event.target.closest?.('.sineItemConfigureButton')) enhanceAll();
  }
  // Zoom changes resize this page; light and dark change the colours.
  function onChange() { browser.attach(); rows().forEach(r => r._glanceBubbles?.match()); }
  const browser = watchBrowser(onChange);
  const dark = window.matchMedia?.('(prefers-color-scheme: dark)');
  const observer = { observe() { const v = read(); rows().forEach(r => r._glanceBubbles?.show(v)); } };
  // Zen's light or dark setting changes the browser window's colour scheme without a media
  // change there.
  const SCHEME = 'zen.view.window.scheme';
  const schemeObserver = { observe() { requestAnimationFrame(onChange); } };

  document.addEventListener('click', onClick, true);
  window.addEventListener('resize', onChange, { passive: true });
  dark?.addEventListener('change', onChange);
  Services.prefs.addObserver(PREF, observer);
  Services.prefs.addObserver(SCHEME, schemeObserver);
  enhanceAll();

  function destroy() {
    document.removeEventListener('click', onClick, true);
    window.removeEventListener('resize', onChange);
    dark?.removeEventListener('change', onChange);
    Services.prefs.removeObserver(PREF, observer);
    Services.prefs.removeObserver(SCHEME, schemeObserver);
    browser.detach();
    rows().forEach(r => r._glanceBubbles?.undo());
    document.getElementById(STYLE_ID)?.remove();
    if (window.__glanceBubblesSettings === api) delete window.__glanceBubblesSettings;
  }
  const api = { destroy };
  window.__glanceBubblesSettings = api;
  window.addEventListener('unload', destroy, { once: true });
  window.addUnloadListener?.(destroy);
})();

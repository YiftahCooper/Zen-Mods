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
      display: flex; box-sizing: border-box; width: 100%; padding: 0; height: ${MAX + 40}px; margin: 6px 0 12px;
      border-radius: 8px; overflow: hidden; border: 1px solid color-mix(in srgb, currentColor 20%, transparent); }
    .glance-bubbles-preview > div { flex: 1; position: relative; display: flex; align-items: center; justify-content: center; }
    .glance-bubbles-preview .light { background: #f4f4f5; color: #3f3f46; }
    .glance-bubbles-preview .dark { background: #1c1c1f; color: #d4d4d8; }
    .glance-bubbles-preview span { position: absolute; left: 8px; bottom: 4px; font-size: 0.85em; opacity: 0.8; }
    .glance-bubbles-sample { position: relative; box-sizing: border-box; width: var(--size); height: var(--size); border-radius: 50%;
      display: flex; align-items: center; justify-content: center; flex-shrink: 0;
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
    if (!win?.document?.documentElement) return;
    const style = win.getComputedStyle(win.document.documentElement);
    for (const name of COLOURS) {
      const value = style.getPropertyValue(name).trim();
      if (value) preview.style.setProperty(name, value);
      else preview.style.removeProperty(name);
    }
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

  // Add the slider and preview to one row Sine made for this preference.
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

    const show = v => {
      slider.value = v;
      out.value = v === DEFAULT ? `${v} px (default)` : `${v} px`;
      match(preview);
      preview.style.setProperty('--size', `${v}px`);
      for (const bubble of preview.querySelectorAll('.glance-bubbles-sample')) {
        bubble.style.zoom = 'var(--glance-bubbles-zoom, 1)';
      }
      box.value = v;   // keep Sine's own (hidden) box in step
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => preview.isConnected && snap(preview));
    };
    let frame = 0;
    slider.addEventListener('input', () => {
      const v = Number(slider.value);
      show(v);
      write(v);   // open bubbles follow as you drag
    });
    const label = row.querySelector('label');
    const oldLabel = label ? [...label.childNodes] : [];
    if (label) label.textContent = 'Bubble Size';
    box.style.display = 'none';
    row.append(wrap);
    row.after(preview);
    show(read());
    row._glanceBubbles = {
      show,
      match() { match(preview); show(Number(slider.value)); },
      undo() {
        wrap.remove();
        preview.remove();
        box.style.display = '';
        label?.replaceChildren(...oldLabel);
        delete row._glanceBubbles;
      },
    };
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
    rows().forEach(r => r._glanceBubbles?.match());
    pulseCondition();
  }
  // Sine builds (and rebuilds) its list of mods on its own schedule; look again whenever
  // a mod's settings are opened.
  function onClick(event) {
    if (event.target.closest?.('.sineItemConfigureButton')) enhanceAll();
  }
  // Zoom changes resize this page; light and dark change the colours.
  function onChange() { rows().forEach(r => r._glanceBubbles?.match()); }
  const dark = window.matchMedia('(prefers-color-scheme: dark)');
  const observer = { observe() { const v = read(); rows().forEach(r => r._glanceBubbles?.show(v)); } };

  document.addEventListener('click', onClick, true);
  window.addEventListener('resize', onChange, { passive: true });
  dark.addEventListener('change', onChange);
  Services.prefs.addObserver(PREF, observer);
  enhanceAll();

  function destroy() {
    document.removeEventListener('click', onClick, true);
    window.removeEventListener('resize', onChange);
    dark.removeEventListener('change', onChange);
    Services.prefs.removeObserver(PREF, observer);
    rows().forEach(r => r._glanceBubbles?.undo());
    document.getElementById(STYLE_ID)?.remove();
    if (window.__glanceBubblesSettings === api) delete window.__glanceBubblesSettings;
  }
  const api = { destroy };
  window.__glanceBubblesSettings = api;
  window.addEventListener('unload', destroy, { once: true });
  window.addUnloadListener?.(destroy);
})();

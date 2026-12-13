// Glance Bubbles 0.1.18: settings page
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

  // Sine can load a script twice (Sine #790): replace the older copy. This copy changes
  // and removes only what carries its token.
  try { window.__glanceBubblesSettings?.destroy(); } catch (e) { console.error(e); }
  const owner = {};
  const records = new Set();   // this copy's sliders and previews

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
    [mod-id="glance-bubbles"] .sineItemPreferenceDialog {
      min-width: 0 !important;
      width: min(580px, 96vw) !important;
      padding: 16px !important;
    }
    [mod-id="glance-bubbles"] .sineItemPreferenceDialogContent {
      width: 100%;
      overflow-wrap: anywhere;
    }
    [mod-id="glance-bubbles"] .sineItemPreferenceDialogContent > * { box-sizing: border-box; }
    [mod-id="glance-bubbles"] .sineItemPreferenceLabel { unicode-bidi: plaintext; }
    [mod-id="glance-bubbles"] .sineItemPreferenceLabel:has(br)::first-line { font-weight: 600; }
    [mod-id="glance-bubbles"] .separator-label { color: inherit; font-weight: 600; }
    #glance-bubbles-open-mode { margin-bottom: 8px; }
    #glance-bubbles-open-mode menulist {
      margin-inline: 6px 0; min-width: 190px; height: auto; min-height: 35px;
    }
    #glance-bubbles-open-mode menulist::part(label) { white-space: normal; overflow-wrap: anywhere; }
    /* Pulse while Animations is off, until Sine applies its condition (see pulseCondition). */
    #glance-bubbles-pulse[data-glance-bubbles-condition] { display: none; }
    .glance-bubbles-size { display: flex; align-items: center; gap: 10px; flex: 1; justify-content: flex-end; }
    .glance-bubbles-size input[type="range"] { width: 180px; margin: 0; accent-color: var(--zen-primary-color, AccentColor); }
    .glance-bubbles-size output { min-width: 4.5em; text-align: end; font-variant-numeric: tabular-nums; }
    /* At high zoom the whole settings page can be narrower than one slider and its value. */
    @media (max-width: 500px) {
      [mod-id="glance-bubbles"] .sineItemPreferenceDialogTopBar { flex-wrap: wrap; gap: 6px; }
      #glance-bubbles-open-mode menulist { min-width: 0; max-width: 100%; margin: 0; padding-inline: 4px; }
      #glance-bubbles-open-mode, #glance-bubbles-bubble-size { flex-direction: column; align-items: stretch; gap: 4px; }
      .glance-bubbles-size { flex-wrap: wrap; gap: 4px; }
      .glance-bubbles-size input[type="range"] { min-width: 0; max-width: 100%; flex: 1 1 120px; }
    }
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
      color-scheme: var(--glance-bubbles-scheme, normal); zoom: var(--glance-bubbles-zoom, 1);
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

  // ---------- one session while the drawing is on screen ----------
  // Everything that follows the browser window (listeners on it, an observer on its root,
  // preference observers, queued frames) belongs to one session. A session is alive only
  // while all three hold: the settings dialog is in the page, it is open, and the browser
  // window is not closed. Every callback checks that first; when it fails, the session
  // stops there and then, and stop() removes everything at once. A callback from an
  // earlier session does nothing. Opening the dialog starts a session that draws from
  // scratch, which also catches what changed while it was closed. This block is the same
  // in Glance Bubbles' and Glance Controls' settings scripts.
  function createSession({ prefs, rootAttributes, shown, draw, onError }) {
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


  // Real bubbles sit on whole screen pixels. Sine centres its dialog, which can leave the
  // preview half a pixel off, and the bubble's round edge then blurs differently. Nudge
  // each sample onto whole pixels (in the next frame, once the dialog is laid out).
  function snap(preview) {
    if (!preview.isConnected || preview.hidden) return;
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
    preview.hidden = true;   // until it has been drawn from the browser window
    for (const [cls, text] of [['light', 'Light page'], ['dark', 'Dark page']]) {
      const half = el('div', cls), caption = el('span');
      caption.textContent = text;
      half.append(sample(), caption);
      preview.append(half);
    }

    // The size shown is the saved one. The slider moves in steps of 2, so a saved odd size
    // (45) puts its thumb next to it, but nothing changes the saved size until it moves.
    const value = v => {
      slider.value = v;
      out.value = v === DEFAULT ? `${v} px (default)` : `${v} px`;
      box.value = v;   // keep Sine's own (hidden) box in step
    };
    slider.addEventListener('input', () => {
      const v = Number(slider.value);
      write(v);   // first, so the size is saved even if the preview fails; open bubbles follow
      value(v);
      session.request();
    });
    const label = row.querySelector('label');
    const oldLabel = label ? [...label.childNodes] : [];
    let watcher = null;
    const record = {
      owner, row, preview,
      value,
      // Draw from what was read in the browser window (see drawAll).
      render(seen) {
        value(seen.size);
        preview.style.setProperty('--glance-bubbles-zoom', String(+seen.zoom.toFixed(4)));
        preview.style.setProperty('--size', `${seen.size}px`);
        COLOURS.forEach((name, i) => seen.colours[i] ? preview.style.setProperty(name, seen.colours[i]) : preview.style.removeProperty(name));
        if (seen.scheme) preview.style.setProperty('--glance-bubbles-scheme', seen.scheme);
        else preview.style.removeProperty('--glance-bubbles-scheme');
        preview.hidden = false;
      },
      visible() {
        if (!preview.isConnected) return false;
        const dialog = preview.closest('dialog');
        return !dialog || dialog.hasAttribute('open');
      },
      undo() {
        watcher?.disconnect();
        wrap.remove();
        preview.remove();
        box.style.display = '';
        label?.replaceChildren(...oldLabel);
        if (row._glanceBubbles === record) delete row._glanceBubbles;
        records.delete(record);
      },
    };
    row._glanceBubbles = record;
    records.add(record);
    try {
      if (label) label.textContent = 'Bubble Size';
      box.style.display = 'none';
      row.append(wrap);
      row.after(preview);
      value(read());
      // Whether the preview shows: its dialog's "open" attribute and its place in the page.
      const dialog = preview.closest('dialog');
      if (dialog) watcher = watchDialog(dialog, sync);
    } catch (e) {
      record.undo();
      console.error('[Glance Bubbles] settings', e);
    }
  }

  const rows = () => [...records];
  const shown = () => rows().some(r => r.visible());

  // Read what the bubbles look like in the browser window, once for all previews, and
  // redraw only when it changed (or when forced: opening, or this page's zoom).
  let last = null;
  function drawAll(win, force) {
    const showing = rows().filter(r => r.visible());
    if (!win) { for (const r of rows()) r.preview.hidden = true; last = null; return; }
    const doc = win.document;
    // Where the bubbles are drawn (their layer, inside the content area): its colours and
    // its colour scheme, which decides light-dark() in those colours.
    const where = doc.getElementById('glance-bubbles-layer') || doc.getElementById('tabbrowser-tabbox') || doc.documentElement;
    const style = win.getComputedStyle(where);
    const seen = {
      colours: COLOURS.map(name => style.getPropertyValue(name).trim()),
      scheme: style.colorScheme || '',
      zoom: win.devicePixelRatio && window.devicePixelRatio ? win.devicePixelRatio / window.devicePixelRatio : 1,
      size: read(),
    };
    const key = JSON.stringify(seen);
    if (!force && key === last && showing.every(r => !r.preview.hidden)) return;
    last = key;
    for (const r of rows()) r.render(seen);
    session.frame(() => rows().forEach(r => snap(r.preview)));
  }
  function onError(e) {
    for (const r of rows()) r.preview.hidden = true;
    last = null;
    console.error('[Glance Bubbles] settings preview', e);
  }
  const session = createSession({
    // The size (also changed by the slider), and Zen's light or dark, which changes the
    // browser window's colour scheme without a media change there.
    prefs: [PREF, 'zen.view.window.scheme'],
    rootAttributes: ROOT_ATTRIBUTES,
    shown,
    draw: drawAll,
    onError,
  });
  // Start or stop following the browser window as the dialog opens and closes.
  // Start or stop following the browser window as the dialog opens, closes or leaves.
  // A preview whose dialog Sine took away is let go (a click on Configure adds it again).
  function sync() {
    for (const r of rows()) if (!r.preview.isConnected) r.undo();
    if (shown()) { if (!session.active) { last = null; session.start(); } }
    else if (session.active) session.stop();
  }

  // Sine applies a row's "conditions" when a preference changes, but not when it first
  // draws the settings (Zen 1.25.1b): hide Pulse while Animations is off, as
  // preferences.json asks. This leaves the row's inline style to Sine: a marker attribute
  // and a rule in this copy's stylesheet hide it, and Sine's inline display ("flex" or
  // "none", set on each change of Animations) wins over that rule. Removing the marker
  // undoes exactly this, and the row then shows whatever Sine's condition last gave.
  const PULSE_MARK = 'data-glance-bubbles-condition';
  const copyId = Math.random().toString(36).slice(2);   // whose marker it is
  function pulseCondition() {
    if (Services.prefs.getBoolPref('glance.bubbles.animations', true)) return;
    document.querySelectorAll('[id="glance-bubbles-pulse"]').forEach(r => r.setAttribute(PULSE_MARK, copyId));
  }
  let styleSheet = null;   // this copy's
  function enhanceAll() {
    if (!styleSheet?.isConnected) {
      styleSheet = el('style');
      styleSheet.id = STYLE_ID;
      styleSheet.textContent = CSS;
      (document.head || document.documentElement).append(styleSheet);
    }
    document.querySelectorAll(`[id="${ROW}"]`).forEach(enhance);
    pulseCondition();
    sync();
  }
  // Sine builds (and rebuilds) its list of mods on its own schedule; look again whenever
  // a mod's settings are opened (Sine opens the dialog after this click).
  function onClick(event) {
    if (event.target.closest?.('.sineItemConfigureButton')) enhanceAll();
  }
  document.addEventListener('click', onClick, true);
  enhanceAll();

  // The one teardown: loaded again (Sine #790), the mod turned off, or the page closing.
  // It removes only what this copy made, so a late call (Sine keeping an older copy's
  // unload callback) can't take a newer copy's slider away.
  let destroyed = false;
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    session.stop();
    window.removeEventListener('unload', destroy);
    document.removeEventListener('click', onClick, true);
    rows().forEach(r => r.undo());
    last = null;
    styleSheet?.remove();
    styleSheet = null;
    document.querySelectorAll(`[${PULSE_MARK}="${copyId}"]`).forEach(r => r.removeAttribute(PULSE_MARK));
    if (window.__glanceBubblesSettings === api) delete window.__glanceBubblesSettings;
  }
  const api = { destroy };
  window.__glanceBubblesSettings = api;
  window.addEventListener('unload', destroy, { once: true });
  window.addUnloadListener?.(destroy);
})();

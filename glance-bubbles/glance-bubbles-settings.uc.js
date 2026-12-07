// Glance Bubbles 0.1.11: settings page
// Turns the "Bubble size" number box in Sine's settings for this mod into a slider with
// a live preview. Without this script (or if Sine changes its settings page) the number
// box still works on its own.
(() => {
  const PREF = 'glance.bubbles.bubble-size';
  const MIN = 28, MAX = 80, STEP = 2, DEFAULT = 44;
  const ROW = PREF.replaceAll('.', '-');   // Sine's id for this preference's row
  const XHTML = 'http://www.w3.org/1999/xhtml';
  const STYLE_ID = 'glance-bubbles-settings-style';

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

  const CSS = `
    .glance-bubbles-size { display: flex; align-items: center; gap: 10px; flex: 1; justify-content: flex-end; }
    .glance-bubbles-size input[type="range"] { width: 180px; margin: 0; accent-color: var(--zen-primary-color, AccentColor); }
    .glance-bubbles-size output { min-width: 4.5em; text-align: end; font-variant-numeric: tabular-nums; }
    /* Sine gives every row of the dialog width: 100% plus side padding; border-box and no
       padding keep the preview inside the dialog, in line with the rows above. */
    .sineItemPreferenceDialogContent > .glance-bubbles-preview, .glance-bubbles-preview {
      display: flex; box-sizing: border-box; width: 100%; padding: 0; height: ${MAX + 24}px; margin: 6px 0 12px;
      border-radius: 8px; overflow: hidden; border: 1px solid color-mix(in srgb, currentColor 20%, transparent); }
    .glance-bubbles-preview > div { flex: 1; display: flex; align-items: center; justify-content: center; }
    .glance-bubbles-preview .light { background: #f4f4f5; }
    .glance-bubbles-preview .dark { background: #1c1c1f; }
    .glance-bubbles-sample { box-sizing: border-box; width: var(--size); height: var(--size); border-radius: 50%;
      display: flex; align-items: center; justify-content: center;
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

  // Add the slider and preview to one row Sine made for this preference.
  function enhance(row) {
    if (row._glanceBubbles) return;
    const box = row.querySelector('input');
    if (!box) return;
    const slider = el('input');
    Object.assign(slider, { type: 'range', min: MIN, max: MAX, step: STEP });
    slider.setAttribute('aria-label', 'Bubble size');
    const out = el('output');
    const wrap = el('div', 'glance-bubbles-size');
    wrap.append(slider, out);
    const preview = el('div', 'glance-bubbles-preview');
    preview.setAttribute('aria-hidden', 'true');
    const light = el('div', 'light'), dark = el('div', 'dark');
    light.append(sample());
    dark.append(sample());
    preview.append(light, dark);

    const show = v => {
      slider.value = v;
      out.value = `${v} px`;
      preview.style.setProperty('--size', `${v}px`);
      box.value = v;   // keep Sine's own (hidden) box in step
    };
    slider.addEventListener('input', () => {
      const v = Number(slider.value);
      show(v);
      write(v);   // open bubbles follow as you drag
    });
    const label = row.querySelector('label');
    const oldLabel = label?.textContent;
    if (label) label.textContent = 'Bubble size';
    box.style.display = 'none';
    row.append(wrap);
    row.after(preview);
    show(read());
    row._glanceBubbles = {
      show,
      undo() {
        wrap.remove();
        preview.remove();
        box.style.display = '';
        if (label) label.textContent = oldLabel;
        delete row._glanceBubbles;
      },
    };
  }

  const rows = () => document.querySelectorAll(`[id="${ROW}"]`);
  function enhanceAll() {
    if (!document.getElementById(STYLE_ID)) {
      const style = el('style');
      style.id = STYLE_ID;
      style.textContent = CSS;
      (document.head || document.documentElement).append(style);
    }
    rows().forEach(enhance);
  }
  // Sine builds (and rebuilds) its list of mods on its own schedule; look again whenever
  // a mod's settings are opened.
  function onClick(event) {
    if (event.target.closest?.('.sineItemConfigureButton')) enhanceAll();
  }
  const observer = { observe() { const v = read(); rows().forEach(r => r._glanceBubbles?.show(v)); } };

  document.addEventListener('click', onClick, true);
  Services.prefs.addObserver(PREF, observer);
  enhanceAll();

  function destroy() {
    document.removeEventListener('click', onClick, true);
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

// Browser-free unit tests for glance-bubbles-settings.uc.js (the Bubble Size slider and its
// preview). The script runs unchanged in a jsdom page shaped like Sine's settings dialog,
// with a stand-in browser window. Pixel accuracy is checked natively by
// ../tools/preview_check.py; these check the logic: the saved size, failures, cleanup, and
// that the preview follows the browser window only while the settings dialog is open.
// Run: node --test development/glance-bubbles/tests/settings.test.mjs (jsdom: see below).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
// Shares Glance Controls' jsdom install unless GLANCE_UNIT_DEPS points elsewhere.
const depsDir = process.env.GLANCE_UNIT_DEPS || [
  join(repoRoot, '.backup-scratch', 'glance-bubbles', 'unit-deps'),
  join(repoRoot, '.backup-scratch', 'glance-controls', 'unit-deps'),
].find(d => existsSync(join(d, 'node_modules', 'jsdom'))) || join(repoRoot, '.backup-scratch', 'glance-bubbles', 'unit-deps');
let JSDOM;
try {
  ({ JSDOM } = createRequire(join(depsDir, 'package.json'))('jsdom'));
} catch {
  throw new Error(`jsdom was not found in ${depsDir}. Install it there with: ` +
    `npm install --prefix "${depsDir}" --no-audit --no-fund --ignore-scripts jsdom@26.1.0`);
}
const code = readFileSync(join(repoRoot, 'glance-bubbles', 'glance-bubbles-settings.uc.js'), 'utf8');
const PREF = 'glance.bubbles.bubble-size';

function fakePrefs(initial) {
  const prefs = new Map(Object.entries(initial));
  const observers = [];
  const writes = [];
  const notify = key => { for (const [name, o] of [...observers]) if (key.startsWith(name)) o.observe(null, 'nsPref:changed', key); };
  const api = {
    PREF_INVALID: 0, PREF_STRING: 32, PREF_INT: 64, PREF_BOOL: 128,
    getPrefType: key => !prefs.has(key) ? 0 : typeof prefs.get(key) === 'boolean' ? 128 : typeof prefs.get(key) === 'number' ? 64 : 32,
    getIntPref: (key, fallback) => prefs.has(key) ? prefs.get(key) : fallback,
    getStringPref: (key, fallback) => prefs.has(key) ? prefs.get(key) : fallback,
    getBoolPref: (key, fallback) => prefs.has(key) ? prefs.get(key) : fallback,
    setIntPref(key, value) { prefs.set(key, value); writes.push([key, value]); notify(key); },
    setBoolPref(key, value) { prefs.set(key, value); notify(key); },
    clearUserPref(key) { prefs.delete(key); },
    addObserver: (key, o) => observers.push([key, o]),
    removeObserver(key, o) { const i = observers.findIndex(([k, x]) => k === key && x === o); if (i >= 0) observers.splice(i, 1); },
  };
  return { api, prefs, observers, writes };
}

// The browser window: the bubbles' layer with its colours and colour scheme, and the
// events the preview follows (resize, and changes to the root, counted here).
function browserWindow() {
  const win = {
    devicePixelRatio: 1, listeners: {}, observers: [], fail: false, closed: false, reads: 0,
    vars: { '--zen-dialog-background': 'light-dark(#fafafa, #1c1c1c)', '--toolbox-textcolor': 'rgba(18, 22, 28, 0.9)' },
    scheme: 'light',
    getComputedStyle: () => {
      win.reads++;
      if (win.fail) throw new Error('changed in a future Zen');
      return { getPropertyValue: name => win.vars[name] || '', colorScheme: win.scheme };
    },
    listenerCount: () => Object.values(win.listeners).reduce((n, set) => n + set.size, win.media.size),
    close() { win.closed = true; win.dispatch('unload'); },
    addEventListener(type, fn) { (win.listeners[type] ||= new Set()).add(fn); },
    removeEventListener(type, fn) { win.listeners[type]?.delete(fn); },
    dispatch(type) { for (const fn of [...(win.listeners[type] || [])]) fn(); },
    media: new Set(),   // listeners on its media queries (scale, light or dark)
    matchMedia: () => ({ addEventListener(t, fn) { win.media.add(fn); }, removeEventListener(t, fn) { win.media.delete(fn); } }),
    MutationObserver: class {
      constructor(callback) { this.callback = callback; }
      observe(node, options) { this.options = options; win.observers.push(this); }
      disconnect() { const i = win.observers.indexOf(this); if (i >= 0) win.observers.splice(i, 1); }
    },
  };
  const layer = {};
  win.document = { documentElement: {}, getElementById: id => id === 'glance-bubbles-layer' ? layer : null };
  return win;
}

// Sine's dialog for this mod (open unless `closed`): Bubble Size is a number box, then the
// checkboxes. `others` are further browser windows, behind the most recent one.
function settingsPage(prefsInit = {}, win = browserWindow(), { closed = false, others = [] } = {}) {
  const dom = new JSDOM(`<!doctype html><head></head><body>
    <div id="sineModsList"><div class="sineItem" mod-id="glance-bubbles">
      <dialog ${closed ? '' : 'open'}><div class="sineItemPreferenceDialogContent">
        <div id="glance-bubbles-bubble-size"><label>Bubble Size<br>In pixels</label><input type="text"></div>
        <div id="glance-bubbles-animations"><input type="checkbox"></div>
        <div id="glance-bubbles-pulse"><input type="checkbox"></div>
      </div></dialog></div></div></body>`, { runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  const fake = fakePrefs({ [PREF]: 44, ...prefsInit });
  // This page's light/dark media query (jsdom has none): its listeners, to fire by hand.
  const media = new Set();
  window.matchMedia = () => ({ addEventListener(t, fn) { media.add(fn); }, removeEventListener(t, fn) { media.delete(fn); } });
  window.Services = { prefs: fake.api, wm: {
    getMostRecentWindow: () => win,
    getEnumerator: () => [win, ...others].filter(Boolean)[Symbol.iterator](),
  } };
  const unloads = [];   // every copy's unload callback (Sine keeps only the last)
  window.addUnloadListener = fn => { unloads.push(fn); };
  const errors = [];
  window.console.error = (...a) => errors.push(a.join(' '));
  const doc = window.document;
  const q = sel => doc.querySelector(sel);
  return {
    window, doc, win, errors, media, ...fake,
    run: () => window.eval(code),
    unload: () => unloads.at(-1)(),
    unloads,
    // Sine rebuilding its list of mods (loadMods): it empties the list, and the open
    // dialog goes with it, still marked open.
    rebuild: () => { q('#sineModsList').innerHTML = ''; },
    box: () => q('#glance-bubbles-bubble-size input[type="text"]'),
    slider: () => q('#glance-bubbles-bubble-size input[type="range"]'),
    output: () => q('#glance-bubbles-bubble-size output'),
    preview: () => q('.glance-bubbles-preview'),
    frame: () => new Promise(r => window.requestAnimationFrame(() => window.requestAnimationFrame(r))),
    // Frames, a timer and observer callbacks: enough for anything queued to have run.
    async settle() { await this.frame(); await new Promise(r => setTimeout(r, 5)); await this.frame(); },
    async open() { q('dialog').setAttribute('open', ''); await this.settle(); },
    async close() { q('dialog').removeAttribute('open'); await this.settle(); },
  };
}
const drag = (page, v) => {
  const s = page.slider();
  s.value = String(v);
  s.dispatchEvent(new page.window.Event('input'));
};

test('a saved odd size (45) is shown as it is and isn\'t changed until the slider moves', async () => {
  const page = settingsPage({ [PREF]: 45 });
  page.run();
  assert.equal(page.output().value, '45 px');
  assert.equal(page.preview().style.getPropertyValue('--size'), '45px');
  page.window.dispatchEvent(new page.window.Event('resize'));   // this page's zoom changed
  page.win.dispatch('resize');                                 // the browser window changed
  await page.frame();
  assert.equal(page.preview().style.getPropertyValue('--size'), '45px', 'still the saved size after a redraw');
  assert.equal(page.output().value, '45 px');
  assert.equal(page.prefs.get(PREF), 45);
  assert.deepEqual(page.writes, [], 'nothing saved');
  drag(page, 50);
  assert.equal(page.prefs.get(PREF), 50);
  assert.equal(page.output().value, '50 px');
  await page.frame();   // the preview follows on the next frame
  assert.equal(page.preview().style.getPropertyValue('--size'), '50px');
  page.unload();
});

test('the preview box grows with the page\'s zoom so the largest bubble always fits', () => {
  const win = browserWindow();
  win.devicePixelRatio = 2;   // the settings page at 50% (browser window 2 x this page's scale)
  const page = settingsPage({ [PREF]: 80 }, win);
  page.run();
  assert.equal(page.preview().style.getPropertyValue('--glance-bubbles-zoom'), '2');
  const css = page.doc.getElementById('glance-bubbles-settings-style').textContent;
  assert.ok(css.includes('height: calc(80px * var(--glance-bubbles-zoom, 1) + 40px)'), 'height follows the zoom');
  page.unload();
});

test('colours and colour scheme come from where the bubbles are drawn, and follow a Space\'s theme', async () => {
  const page = settingsPage();
  page.run();
  const p = page.preview();
  assert.equal(p.style.getPropertyValue('--toolbox-textcolor'), 'rgba(18, 22, 28, 0.9)');
  assert.equal(p.style.getPropertyValue('--glance-bubbles-scheme'), 'light');
  assert.equal(page.win.observers.length, 1, 'watches the browser window\'s root');
  assert.ok(page.win.observers[0].options.attributeFilter.includes('style'));
  page.win.vars['--toolbox-textcolor'] = 'rgba(240, 240, 255, 0.9)';
  page.win.scheme = 'dark';
  page.win.observers[0].callback();
  await page.frame();
  assert.equal(p.style.getPropertyValue('--toolbox-textcolor'), 'rgba(240, 240, 255, 0.9)');
  assert.equal(p.style.getPropertyValue('--glance-bubbles-scheme'), 'dark');
  page.unload();
  assert.equal(page.win.observers.length, 0, 'stops watching on unload');
  assert.equal([...(page.win.listeners.resize || [])].length, 0);
});

test('if the browser window can\'t be read when the settings open, the preview hides and the slider still saves', () => {
  const win = browserWindow();
  win.fail = true;
  const page = settingsPage({}, win);
  page.run();
  assert.equal(page.preview().hidden, true);
  assert.ok(page.slider(), 'the slider is there');
  assert.equal(page.box().style.display, 'none');
  drag(page, 60);
  assert.equal(page.prefs.get(PREF), 60);
  assert.equal(page.output().value, '60 px');
  assert.ok(page.errors.length >= 1);
  page.unload();
  assert.equal(page.box().style.display, '', 'Sine\'s box is back after unload');
});

test('if reading fails while dragging, the size is still saved', async () => {
  const page = settingsPage();
  page.run();
  assert.equal(page.preview().hidden, false);
  page.win.fail = true;
  drag(page, 70);
  assert.equal(page.prefs.get(PREF), 70);
  await page.frame();
  assert.equal(page.preview().hidden, true);
  page.unload();
});

test('if adding the slider fails half way, Sine\'s own box and label come back', () => {
  const page = settingsPage();
  const row = page.doc.getElementById('glance-bubbles-bubble-size');
  row.after = () => { throw new Error('Sine changed its page'); };
  page.run();
  assert.equal(page.box().style.display, '');
  assert.equal(page.slider(), null);
  assert.equal(row.querySelector('label').innerHTML, 'Bubble Size<br>In pixels');
  assert.equal(row._glanceBubbles, undefined);
  page.unload();
});

test('loading twice keeps one slider and preview; unload restores Sine\'s box and stops watching', () => {
  const page = settingsPage();
  page.run();
  page.run();
  assert.equal(page.doc.querySelectorAll('input[type="range"]').length, 1);
  assert.equal(page.doc.querySelectorAll('.glance-bubbles-preview').length, 1);
  assert.equal(page.win.observers.length, 1);
  page.unload();
  assert.equal(page.doc.querySelectorAll('input[type="range"], .glance-bubbles-preview, style').length, 0);
  assert.equal(page.box().style.display, '');
  assert.equal(page.observers.length, 0);
  assert.equal(page.win.observers.length, 0);
});

const shows = page => page.window.getComputedStyle(page.doc.getElementById('glance-bubbles-pulse')).display !== 'none';

test('Pulse is hidden while Animations is off, from the first time the settings show', () => {
  const off = settingsPage({ 'glance.bubbles.animations': false });
  off.run();
  assert.equal(shows(off), false);
  off.unload();
  const on = settingsPage({ 'glance.bubbles.animations': true });
  on.run();
  assert.equal(shows(on), true);
  on.unload();
});

test('unloading undoes only its own hiding of Pulse; Sine\'s display for the row stays', () => {
  const page = settingsPage({ 'glance.bubbles.animations': false });
  page.run();
  const row = page.doc.getElementById('glance-bubbles-pulse');
  assert.equal(shows(page), false);
  assert.equal(row.style.display, '', 'Sine\'s inline style is left alone');
  page.unload();
  assert.equal(shows(page), true, 'without the script, the row is as Sine drew it');
  assert.equal(row.getAttribute('style') || '', '');
  // Sine has applied its condition (Animations turned on and off again): its value stays.
  const sine = settingsPage({ 'glance.bubbles.animations': false });
  sine.run();
  sine.doc.getElementById('glance-bubbles-pulse').style.display = 'none';
  sine.unload();
  assert.equal(sine.doc.getElementById('glance-bubbles-pulse').style.display, 'none');
  assert.equal(shows(sine), false);
  // Turned on while the script runs: Sine's "flex" wins over the script's hiding.
  const on = settingsPage({ 'glance.bubbles.animations': false });
  on.run();
  on.doc.getElementById('glance-bubbles-pulse').style.display = 'flex';
  assert.equal(shows(on), true);
  on.unload();
});

test('an older copy\'s late unload leaves the newer copy\'s hiding of Pulse in place', () => {
  const page = settingsPage({ 'glance.bubbles.animations': false });
  page.run();
  page.run();
  page.unloads[0]();
  assert.equal(shows(page), false);
  page.unload();
  assert.equal(shows(page), true);
});

// ---------- lifecycle: one session while the dialog is open ----------

test('while the dialog is closed nothing watches the browser window, and changes there cost nothing', async () => {
  const page = settingsPage({}, browserWindow(), { closed: true });
  page.run();
  const { win } = page;
  assert.equal(win.observers.length, 0);
  assert.equal(win.listenerCount(), 0);
  assert.equal(win.reads, 0, 'nothing read from the browser window');
  assert.equal(page.observers.length, 0, 'no preference observers');
  await page.open();
  assert.equal(win.observers.length, 1, 'watching while open');
  await page.close();
  assert.equal(win.observers.length, 0, 'stopped when closed');
  assert.equal(win.listenerCount(), 0);
  assert.equal(page.observers.length, 0);
  const reads = win.reads;
  page.api.setIntPref('zen.view.window.scheme', 1);
  page.api.setIntPref(PREF, 60);
  win.dispatch('resize');
  await page.settle();
  assert.equal(win.reads, reads, 'no redraw while closed');
  page.unload();
});

test('reopening draws from scratch with what changed while it was closed', async () => {
  const page = settingsPage();
  page.run();
  await page.close();
  page.win.vars['--toolbox-textcolor'] = 'rgb(200, 0, 0)';
  page.win.scheme = 'dark';
  await page.open();
  assert.equal(page.preview().style.getPropertyValue('--toolbox-textcolor'), 'rgb(200, 0, 0)');
  assert.equal(page.preview().style.getPropertyValue('--glance-bubbles-scheme'), 'dark');
  page.unload();
});

test('loading twice after a Zen theme change queued a redraw leaves one watcher, and unload leaves none', async () => {
  const page = settingsPage();
  page.run();
  page.api.setIntPref('zen.view.window.scheme', 1);   // queues a redraw for the next frame
  page.run();                                          // Sine loads the script again
  await page.settle();
  assert.equal(page.win.observers.length, 1, 'one root observer');
  assert.equal(page.win.listeners.resize?.size, 1, 'one resize listener');
  assert.equal(page.win.listeners.unload?.size, 1, 'one unload listener');
  assert.equal(page.doc.querySelectorAll('.glance-bubbles-preview').length, 1);
  page.unload();
  await page.settle();
  assert.equal(page.win.observers.length, 0);
  assert.equal(page.win.listenerCount(), 0);
  assert.equal(page.observers.length, 0);
  assert.deepEqual(page.errors, []);
});

test('Sine unloading the script with a redraw queued: everything stops, nothing runs later', async () => {
  const page = settingsPage();
  page.run();
  page.api.setIntPref('zen.view.window.scheme', 1);   // queues a redraw
  page.win.observers[0].callback();                    // and a Space's theme changed too
  page.unload();
  const reads = page.win.reads;
  await page.settle();
  assert.equal(page.win.reads, reads, 'the queued redraw did nothing');
  assert.equal(page.win.observers.length, 0);
  assert.equal(page.win.listenerCount(), 0);
  assert.equal(page.observers.length, 0);
  assert.equal(page.preview(), null);
  assert.deepEqual(page.errors, []);
});

test('the browser window closes: the preview moves to another open window', async () => {
  const other = browserWindow();
  other.vars['--toolbox-textcolor'] = 'rgb(0, 90, 0)';
  const page = settingsPage({}, browserWindow(), { others: [other] });
  page.run();
  page.win.close();
  await page.settle();
  assert.equal(page.win.observers.length, 0);
  assert.equal(page.win.listenerCount(), 0, 'nothing left on the closed window');
  assert.equal(other.observers.length, 1, 'watching the other window');
  assert.equal(page.preview().hidden, false);
  assert.equal(page.preview().style.getPropertyValue('--toolbox-textcolor'), 'rgb(0, 90, 0)', 'its colours');
  page.unload();
  assert.equal(other.listenerCount(), 0);
});

test('the last browser window closes: the preview hides instead of going stale', async () => {
  const page = settingsPage();
  page.run();
  page.win.close();
  await page.settle();
  assert.equal(page.preview().hidden, true);
  assert.equal(page.win.listenerCount(), 0);
  drag(page, 60);   // the slider still saves
  assert.equal(page.prefs.get(PREF), 60);
  page.unload();
});

test('a redraw with nothing changed does no work', async () => {
  const page = settingsPage();
  page.run();
  const p = page.preview();
  p.style.setProperty('--toolbox-textcolor', 'marker');   // a redraw would overwrite this
  page.win.observers[0].callback();   // the root's style changed, but nothing the preview uses
  await page.settle();
  assert.equal(p.style.getPropertyValue('--toolbox-textcolor'), 'marker', 'not redrawn');
  page.win.vars['--toolbox-textcolor'] = 'rgb(1, 2, 3)';
  page.win.observers[0].callback();
  await page.settle();
  assert.equal(p.style.getPropertyValue('--toolbox-textcolor'), 'rgb(1, 2, 3)', 'redrawn when it changed');
  page.unload();
});

test('Zen applies its light or dark after the setting\'s frame: the preview follows this page\'s media change', async () => {
  const page = settingsPage();
  page.run();
  page.api.setIntPref('zen.view.window.scheme', 0);   // Zen hasn't applied it yet
  await page.settle();
  assert.equal(page.preview().style.getPropertyValue('--glance-bubbles-scheme'), 'light');
  page.win.scheme = 'dark';                            // now it has
  for (const fn of [...page.media]) fn();   // this page's light/dark query changes
  await page.settle();
  assert.equal(page.preview().style.getPropertyValue('--glance-bubbles-scheme'), 'dark');
  page.unload();
  assert.equal(page.media.size, 0, 'media listener removed');
});

// ---------- the rule: alive only while the dialog is in the page, open, and its window open ----------

test('Sine rebuilding its list takes the open dialog away: everything stops at once, not at the next event', async () => {
  const page = settingsPage();
  page.run();
  const { win } = page;
  assert.equal(win.observers.length, 1);
  win.observers[0].callback();   // a redraw is queued
  page.rebuild();
  await Promise.resolve();       // observers report on the next microtask
  assert.equal(win.observers.length, 0, 'no observer on the browser window');
  assert.equal(win.listenerCount(), 0, 'no listeners on it');
  assert.equal(page.observers.length, 0, 'no preference observers');
  const reads = win.reads;
  await page.settle();
  assert.equal(win.reads, reads, 'the queued redraw did nothing');
  assert.deepEqual(page.errors, []);
  page.unload();
});

test('the browser window closing tears down in its unload event; a queued redraw never reads it', async () => {
  const page = settingsPage();
  page.run();
  const { win } = page;
  win.observers[0].callback();   // a redraw is queued
  const reads = win.reads;
  win.close();
  assert.equal(win.observers.length, 0, 'removed during the unload event, not later');
  assert.equal(win.listenerCount(), 0);
  await page.settle();
  assert.equal(win.reads, reads, 'nothing read from the closed window');
  assert.equal(page.preview().hidden, true);
  page.unload();
});

test('a browser window that already reports closed is never read, even before its unload event', async () => {
  const page = settingsPage();
  page.run();
  const { win } = page;
  const reads = win.reads;
  win.closed = true;
  win.observers[0]?.callback();
  page.api.setIntPref(PREF, 60);
  await page.settle();
  assert.equal(win.reads, reads, 'nothing read from the closed window');
  assert.equal(win.observers.length, 0);
  assert.equal(win.listenerCount(), 0);
  assert.equal(page.preview().hidden, true, 'no stale preview');
  page.unload();
});

test('an older copy\'s late unload callback leaves the newer copy\'s slider and preview alone', async () => {
  const page = settingsPage();
  page.run();
  page.run();                    // Sine loads the script again; the first copy is replaced
  page.unloads[0]();             // ...and later calls the first copy's unload callback
  await page.settle();
  assert.ok(page.slider(), 'the slider stays');
  assert.ok(page.preview(), 'the preview stays');
  assert.ok(page.doc.getElementById('glance-bubbles-settings-style'), 'its style stays');
  assert.equal(page.box().style.display, 'none');
  assert.equal(page.win.observers.length, 1, 'still following the browser window');
  page.unload();
  assert.equal(page.doc.querySelectorAll('input[type="range"], .glance-bubbles-preview, style').length, 0);
  assert.equal(page.win.observers.length, 0);
});

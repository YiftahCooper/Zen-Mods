// Browser-free unit tests for glance-bubbles-settings.uc.js (the Bubble Size slider and its
// preview). The script runs unchanged in a jsdom page shaped like Sine's settings dialog,
// with a stand-in browser window. Pixel accuracy is checked natively by
// ../tools/preview_check.py; these check the logic: the saved size, failures, cleanup.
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
    devicePixelRatio: 1, listeners: {}, observers: [], fail: false,
    vars: { '--zen-dialog-background': 'light-dark(#fafafa, #1c1c1c)', '--toolbox-textcolor': 'rgba(18, 22, 28, 0.9)' },
    scheme: 'light',
    getComputedStyle: () => {
      if (win.fail) throw new Error('changed in a future Zen');
      return { getPropertyValue: name => win.vars[name] || '', colorScheme: win.scheme };
    },
    addEventListener(type, fn) { (win.listeners[type] ||= new Set()).add(fn); },
    removeEventListener(type, fn) { win.listeners[type]?.delete(fn); },
    dispatch(type) { for (const fn of [...(win.listeners[type] || [])]) fn(); },
    matchMedia: () => ({ addEventListener() {}, removeEventListener() {} }),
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

// Sine's dialog for this mod: Bubble Size is a number box, then the checkboxes.
function settingsPage(prefsInit = {}, win = browserWindow()) {
  const dom = new JSDOM(`<!doctype html><head></head><body>
    <div class="sineItemPreferenceDialogContent">
      <div id="glance-bubbles-bubble-size"><label>Bubble Size<br>In pixels</label><input type="text"></div>
      <div id="glance-bubbles-animations"><input type="checkbox"></div>
      <div id="glance-bubbles-pulse"><input type="checkbox"></div>
    </div></body>`, { runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  const fake = fakePrefs({ [PREF]: 44, ...prefsInit });
  window.Services = { prefs: fake.api, wm: { getMostRecentWindow: () => win } };
  let unload;
  window.addUnloadListener = fn => { unload = fn; };
  const errors = [];
  window.console.error = (...a) => errors.push(a.join(' '));
  const doc = window.document;
  const q = sel => doc.querySelector(sel);
  return {
    window, doc, win, errors, ...fake,
    run: () => window.eval(code),
    unload: () => unload(),
    box: () => q('#glance-bubbles-bubble-size input[type="text"]'),
    slider: () => q('#glance-bubbles-bubble-size input[type="range"]'),
    output: () => q('#glance-bubbles-bubble-size output'),
    preview: () => q('.glance-bubbles-preview'),
    frame: () => new Promise(r => window.requestAnimationFrame(() => window.requestAnimationFrame(r))),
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

test('if reading fails while dragging, the size is still saved', () => {
  const page = settingsPage();
  page.run();
  assert.equal(page.preview().hidden, false);
  page.win.fail = true;
  drag(page, 70);
  assert.equal(page.prefs.get(PREF), 70);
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

test('Pulse is hidden while Animations is off, from the first time the settings show', () => {
  const off = settingsPage({ 'glance.bubbles.animations': false });
  off.run();
  assert.equal(off.doc.getElementById('glance-bubbles-pulse').style.display, 'none');
  off.unload();
  const on = settingsPage({ 'glance.bubbles.animations': true });
  on.run();
  assert.equal(on.doc.getElementById('glance-bubbles-pulse').style.display, '');
  on.unload();
});

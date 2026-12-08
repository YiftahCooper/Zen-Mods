// Browser-free unit tests for settings.uc.js (the Height and Size sliders and the drawing of
// where the buttons sit). The script runs unchanged in a jsdom page shaped like Sine's
// settings dialog, with a stand-in browser window. The expected button positions are the
// ones measured on real Glances in a disposable Zen 1.25.1b (window 1280 x 800, sidebar
// 186 px on the left, content area at 186,8 of 1086 x 784), so a change to the arithmetic
// that no longer matches Zen fails here. See ../README.md, "Run unit tests".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const depsDir = process.env.GLANCE_UNIT_DEPS || join(repoRoot, '.backup-scratch', 'glance-controls', 'unit-deps');
let JSDOM;
try {
  ({ JSDOM } = createRequire(join(depsDir, 'package.json'))('jsdom'));
} catch {
  throw new Error(`jsdom was not found in ${depsDir}. Install it there with: ` +
    `npm install --prefix "${depsDir}" --no-audit --no-fund --ignore-scripts jsdom@26.1.0`);
}
const code = readFileSync(join(repoRoot, 'glance-controls', 'settings.uc.js'), 'utf8');
const flush = async () => { for (let i = 0; i < 3; i++) await new Promise(r => setTimeout(r, 0)); };

function fakePrefs(initial) {
  const prefs = new Map(Object.entries(initial));
  const observers = [];
  const notify = key => { for (const [name, o] of [...observers]) if (key.startsWith(name)) o.observe(null, 'nsPref:changed', key); };
  const api = {
    PREF_INVALID: 0, PREF_STRING: 32, PREF_INT: 64, PREF_BOOL: 128,
    getPrefType: key => !prefs.has(key) ? 0 : typeof prefs.get(key) === 'boolean' ? 128 : 32,
    getStringPref: (key, fallback) => prefs.has(key) ? prefs.get(key) : fallback,
    getBoolPref: (key, fallback) => prefs.has(key) ? prefs.get(key) : fallback,
    setStringPref(key, value) { prefs.set(key, value); notify(key); },
    setBoolPref(key, value) { prefs.set(key, value); notify(key); },
    addObserver: (key, o) => observers.push([key, o]),
    removeObserver(key, o) { const i = observers.findIndex(([k, x]) => k === key && x === o); if (i >= 0) observers.splice(i, 1); },
  };
  return { api, prefs, observers };
}

// The browser window the drawing reads: its size, the sidebar and the content area.
function browserWindow({ width = 1280, height = 800, rightSide = false } = {}) {
  const sidebar = rightSide ? { left: width - 186, top: 0, width: 186, height } : { left: 0, top: 0, width: 186, height };
  const area = { left: rightSide ? 8 : 186, top: 8, width: width - 194, height: height - 16 };
  const rects = { 'navigator-toolbox': sidebar, 'tabbrowser-tabbox': area };
  const root = { getAttribute: name => name === 'zen-right-side' && rightSide ? 'true' : null, matches: () => false };
  return {
    innerWidth: width, innerHeight: height, devicePixelRatio: 1,
    document: { documentElement: root, getElementById: id => rects[id] ? { getBoundingClientRect: () => rects[id] } : null },
    getComputedStyle: () => ({ getPropertyValue: name => ({ '--size-item-large': '32px', '--zen-primary-color': 'rgb(27, 127, 255)' })[name] || '' }),
  };
}

// Sine's dialog for this mod: Height and Size are text boxes that save on "change".
function settingsPage(prefsInit = {}, win = browserWindow()) {
  const dom = new JSDOM(`<!doctype html><head></head><body>
    <div id="sineModsList"><div class="sineItem" mod-id="glance-button-position"></div><div class="sineItem" mod-id="glance-bubbles"></div></div>
    <div class="sineItemPreferenceDialogContent">
      <div id="glance-position-percent"><label>Height<br>Where the buttons sit</label><input type="text"></div>
      <div id="glance-position-scale"><label>Size<br>1 is Zen's size</label><input type="text"></div>
      <div id="glance-button-controls"></div>
    </div></body>`, { runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  const fake = fakePrefs({ 'glance.position.percent': '0', 'glance.position.scale': '1.0', ...prefsInit });
  window.Services = { prefs: fake.api, wm: { getMostRecentWindow: () => win } };
  let saves = 0;
  for (const key of ['percent', 'scale']) {
    const box = window.document.querySelector(`#glance-position-${key} input`);
    box.value = fake.prefs.get(`glance.position.${key}`);
    box.addEventListener('change', () => { saves++; fake.api.setStringPref(`glance.position.${key}`, box.value); });
  }
  let unload;
  window.addUnloadListener = fn => { unload = fn; };
  const run = () => window.eval(code);
  const buttons = () => {
    const frame = window.document.querySelector('#glance-controls-preview .gcp-window');
    const k = parseFloat(frame.style.width) / win.innerWidth;
    return [...frame.querySelectorAll('.gcp-button')].map(b => ({
      icon: b.querySelector('img').src.split('/').pop(),
      left: parseFloat(b.style.left) / k, top: parseFloat(b.style.top) / k, size: parseFloat(b.style.width) / k,
    }));
  };
  return { window, doc: window.document, ...fake, run, buttons, unload: () => unload(), saves: () => saves };
}
const near = (actual, expected, what, within = 0.05) => assert.ok(Math.abs(actual - expected) < within, `${what}: ${actual} vs ${expected}`);

test('loading twice leaves one drawing and one slider per box; unload restores Sine\'s boxes and labels', async () => {
  const page = settingsPage();
  page.run();
  page.run();
  await flush();
  assert.equal(page.doc.querySelectorAll('#glance-controls-preview').length, 1);
  assert.equal(page.doc.querySelectorAll('input[type="range"]').length, 2);
  assert.equal(page.doc.querySelector('#glance-position-percent label').textContent, 'Height');
  assert.equal(page.doc.querySelector('#glance-position-percent input[type="text"]').style.display, 'none');
  page.unload();
  assert.equal(page.doc.querySelectorAll('#glance-controls-preview, input[type="range"], style').length, 0);
  assert.equal(page.doc.querySelector('#glance-position-percent label').innerHTML, 'Height<br>Where the buttons sit');
  assert.equal(page.doc.querySelector('#glance-position-scale input[type="text"]').style.display, '');
  assert.equal(page.observers.length, 0);
});

test('a slider saves through Sine\'s own box only when released, and its text names the value', async () => {
  const page = settingsPage();
  page.run();
  const slider = page.doc.querySelector('#glance-position-percent input[type="range"]');
  const out = page.doc.querySelector('#glance-position-percent output');
  slider.value = '50';
  slider.dispatchEvent(new page.window.Event('input'));
  assert.equal(out.value, 'Middle');
  assert.equal(page.saves(), 0, 'dragging saves nothing yet');
  slider.dispatchEvent(new page.window.Event('change'));
  assert.equal(page.saves(), 1);
  assert.equal(page.prefs.get('glance.position.percent'), '50');
  const size = page.doc.querySelector('#glance-position-scale input[type="range"]');
  size.value = '1.5';
  size.dispatchEvent(new page.window.Event('input'));
  assert.equal(page.doc.querySelector('#glance-position-scale output').value, '150%');
  page.unload();
});

test('a typed value the slider can\'t show is read as chrome.css reads it, and isn\'t overwritten', async () => {
  const page = settingsPage({ 'glance.position.percent': '37.5', 'glance.position.scale': 'abc' });
  page.run();
  assert.equal(page.doc.querySelector('#glance-position-percent output').value, '37.5%');
  assert.equal(page.doc.querySelector('#glance-position-scale output').value, '100% (Zen\'s size)');
  assert.equal(page.saves(), 0);
  assert.equal(page.prefs.get('glance.position.scale'), 'abc');
  page.unload();
});

test('the drawing puts the buttons where Zen did (measured): Follow the Sidebar, top, Zen\'s size', () => {
  const page = settingsPage({ 'glance.position.side': 'follow' });
  page.run();
  const b = page.buttons();
  assert.deepEqual(b.map(x => x.icon), ['close.svg', 'fullscreen.svg', 'split.svg', 'link.svg', 'arrows-collapse.svg']);
  near(b[0].left, 250.6, 'left'); near(b[0].top, 35, 'top'); near(b[0].size, 32, 'size'); near(b[4].top, 211, 'last top');
  page.unload();
});

test('the drawing matches Zen on the right, in the middle, and at size 3 (measured)', () => {
  const page = settingsPage({ 'glance.position.side': 'right', 'glance.position.percent': '50' });
  page.run();
  let b = page.buttons();
  near(b[0].left, 1175.4, 'left'); near(b[0].top, 296, 'top');
  page.prefs.set('glance.position.scale', '3');
  page.api.setStringPref('glance.position.side', 'right');   // any change redraws
  b = page.buttons();
  near(b[0].left, 1139.4, 'left at size 3'); near(b[0].top, 88, 'top at size 3'); near(b[0].size, 96, 'size 3');
  page.unload();
});

test('hidden buttons leave no gap and the saved order is drawn (measured)', () => {
  const page = settingsPage({ 'glance.position.side': 'left', 'glance.position.percent': '25', 'glance.position.scale': '1.2',
    'glance.position.order': 'minimise,copy,split,expand,close', 'glance.position.show.split': false });
  page.run();
  const b = page.buttons();
  assert.deepEqual(b.map(x => x.icon), ['arrows-collapse.svg', 'link.svg', 'fullscreen.svg', 'close.svg']);
  near(b[0].left, 241.8, 'left'); near(b[0].top, 105.6, 'top'); near(b[3].top, 264, 'last top');
  page.unload();
});

test('Minimise is left out of the drawing when Glance Bubbles is not installed', () => {
  const page = settingsPage();
  page.doc.querySelector('.sineItem[mod-id="glance-bubbles"]').remove();
  page.run();
  assert.deepEqual(page.buttons().map(x => x.icon), ['close.svg', 'fullscreen.svg', 'split.svg', 'link.svg']);
  page.unload();
});

test('a narrow window: large buttons move in over the Glance, as in Zen (measured at 900 x 700)', () => {
  const page = settingsPage({ 'glance.position.side': 'follow', 'glance.position.percent': '50', 'glance.position.scale': '3' },
    browserWindow({ width: 900, height: 700 }));
  page.run();
  const b = page.buttons();
  // copy-url.uc.js measures the shrunken column in whole layout pixels, so Zen's top can
  // differ from the arithmetic by a fraction of a pixel.
  near(b[0].left, 220.53, 'left'); near(b[0].top, 56.83, 'top', 0.3); near(b[0].size, 90.24, 'size');
  page.unload();
});

test('if Zen\'s window can\'t be read, the drawing hides and the sliders still save', () => {
  const win = browserWindow();
  win.getComputedStyle = () => { throw new Error('changed in a future Zen'); };
  const page = settingsPage({}, win);
  const errors = [];
  page.window.console.error = (...a) => errors.push(a.join(' '));
  page.run();
  assert.equal(page.doc.getElementById('glance-controls-preview').hidden, true);
  assert.equal(errors.length, 1);
  const slider = page.doc.querySelector('#glance-position-scale input[type="range"]');
  slider.value = '1.5';
  slider.dispatchEvent(new page.window.Event('input'));
  slider.dispatchEvent(new page.window.Event('change'));
  assert.equal(page.prefs.get('glance.position.scale'), '1.5');
  page.unload();
});

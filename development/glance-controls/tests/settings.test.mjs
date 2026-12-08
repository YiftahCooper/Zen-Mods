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

// The browser window the drawing reads: its size, the sidebar and the content area, the
// Glance template (with Glance Bubbles' Minimise while that mod runs), its CSS variables,
// and the events the drawing follows (resize, and changes to the root, counted here).
function browserWindow({ width = 1280, height = 800, rightSide = false, bubbles = true } = {}) {
  const win = {
    devicePixelRatio: 1, bubbles, listeners: {}, observers: [], closed: false, reads: 0,
    vars: { '--size-item-large': '32px', '--zen-primary-color': 'rgb(27, 127, 255)', '--toolbar-color-scheme': 'dark' },
    resize(w, h) {
      win.innerWidth = w; win.innerHeight = h;
      const sidebar = rightSide ? { left: w - 186, top: 0, width: 186, height: h } : { left: 0, top: 0, width: 186, height: h };
      const area = { left: rightSide ? 8 : 186, top: 8, width: w - 194, height: h - 16 };
      win.rects = { 'navigator-toolbox': sidebar, 'tabbrowser-tabbox': area };
    },
    getComputedStyle: () => { win.reads++; return { getPropertyValue: name => win.vars[name] || '' }; },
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
  win.resize(width, height);
  const root = { getAttribute: name => name === 'zen-right-side' && rightSide ? 'true' : null, matches: () => false };
  const template = { content: { querySelector: sel => win.bubbles && sel === '.glance-bubbles-minimise' ? {} : null } };
  win.document = { documentElement: root, getElementById: id => id === 'zen-glance-sidebar-template' ? template
    : win.rects[id] ? { getBoundingClientRect: () => win.rects[id] } : null };
  return win;
}
const frameOf = page => new Promise(r => page.window.requestAnimationFrame(() => page.window.requestAnimationFrame(r)));
// Frames, a timer and observer callbacks: enough for anything queued to have run.
const settle = async page => { await frameOf(page); await new Promise(r => setTimeout(r, 5)); await frameOf(page); };

// Sine's dialog for this mod (open unless `closed`): Height and Size are text boxes that
// save on "change". `others` are further browser windows, behind the most recent one.
// The mod's item in Sine's list: a Configure button and its settings dialog.
const modItem = closed => `<div class="sineItem" mod-id="glance-button-position"><button class="sineItemConfigureButton"></button>
      <dialog ${closed ? '' : 'open'}><div class="sineItemPreferenceDialogContent">
        <div id="glance-position-percent"><label>Height<br>Where the buttons sit</label><input type="text"></div>
        <div id="glance-position-scale"><label>Size<br>1 is Zen's size</label><input type="text"></div>
        <div id="glance-button-controls"></div>
      </div></dialog></div>`;
function settingsPage(prefsInit = {}, win = browserWindow(), { closed = false, others = [] } = {}) {
  const dom = new JSDOM(`<!doctype html><head></head><body>
    <div id="sineModsList">${modItem(closed)}<div class="sineItem" mod-id="glance-bubbles"></div></div></body>`, { runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  const fake = fakePrefs({ 'glance.position.percent': '0', 'glance.position.scale': '1.0', ...prefsInit });
  window.Services = { prefs: fake.api, wm: {
    getMostRecentWindow: () => win,
    getEnumerator: () => [win, ...others].filter(Boolean)[Symbol.iterator](),
  } };
  const errors = [];
  window.console.error = (...a) => errors.push(a.join(' '));
  let saves = 0;
  for (const key of ['percent', 'scale']) {
    const box = window.document.querySelector(`#glance-position-${key} input`);
    box.value = fake.prefs.get(`glance.position.${key}`);
    box.addEventListener('change', () => { saves++; fake.api.setStringPref(`glance.position.${key}`, box.value); });
  }
  const unloads = [];   // every copy's unload callback (Sine keeps only the last)
  window.addUnloadListener = fn => { unloads.push(fn); };
  const unload = () => unloads.at(-1)();
  const run = () => window.eval(code);
  const buttons = () => {
    const frame = window.document.querySelector('#glance-controls-preview .gcp-window');
    const k = parseFloat(frame.style.width) / win.innerWidth;
    return [...frame.querySelectorAll('.gcp-button')].map(b => ({
      icon: b.querySelector('img').src.split('/').pop(),
      left: parseFloat(b.style.left) / k, top: parseFloat(b.style.top) / k, size: parseFloat(b.style.width) / k,
    }));
  };
  const dialog = window.document.querySelector('dialog');
  const open = async () => { dialog.setAttribute('open', ''); await settle({ window }); };
  const close = async () => { dialog.removeAttribute('open'); await settle({ window }); };
  // Sine rebuilding its list of mods (loadMods): it empties the list, and the open
  // dialog goes with it, still marked open.
  // With `fresh`, Sine then draws the mod's item again, its dialog closed.
  const rebuild = (fresh = false) => {
    const list = window.document.getElementById('sineModsList');
    list.innerHTML = '';
    if (fresh) list.innerHTML = modItem(true);
  };
  // Configure, as a user clicks it: Sine opens the dialog after the click.
  const configure = async () => {
    const item = window.document.querySelector('.sineItem[mod-id="glance-button-position"]');
    item.querySelector('.sineItemConfigureButton').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    item.querySelector('dialog').setAttribute('open', '');
    await settle({ window });
  };
  return { window, doc: window.document, ...fake, run, buttons, unload, unloads, saves: () => saves, errors, open, close, rebuild, configure };
}
// A stand-in for Gecko reading the page's registered <number> properties, which jsdom
// lacks (@property): from a style rule for the probe, else its inline style; calc(a + b)
// and a trailing "!important" read as Gecko reads them, anything else gives the initial
// value. As in Gecko, the inline setter refuses a value with "!important" and keeps the
// one it had.
function geckoReading(page) {
  const W = page.window, decl = W.CSSStyleDeclaration.prototype, set = decl.setProperty;
  decl.setProperty = function (name, value, ...rest) {
    if (String(value).includes('!important')) return undefined;
    return set.call(this, name, value, ...rest);
  };
  const evaluate = (name, text) => {
    const t = text.replace(/\s*!important\s*$/, '').trim();
    const sum = /^calc\(([\d.]+) \+ ([\d.]+)\)$/.exec(t);
    return sum ? String(+sum[1] + +sum[2]) : /^[+-]?(\d+\.?\d*|\.\d+)$/.test(t) ? t : name.endsWith('scale') ? '1' : '0';
  };
  const plain = W.getComputedStyle.bind(W);
  W.getComputedStyle = (node, ...rest) => {
    const style = plain(node, ...rest);
    return new Proxy(style, { get(target, key) {
      if (key !== 'getPropertyValue') { const v = Reflect.get(target, key); return typeof v === 'function' ? v.bind(target) : v; }
      return name => {
        if (!name.startsWith('--glance-controls-')) return target.getPropertyValue(name);
        let text = node.style.getPropertyValue(name);
        for (const sheet of node.ownerDocument.querySelectorAll('style')) {
          const rule = new RegExp(`\\.gcp-probe \\{ ${name}: (.*); \\}`).exec(sheet.textContent);
          if (rule) text = rule[1];
        }
        return evaluate(name, text.trim());
      };
    } });
  };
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

test('the drawing matches Zen on the right, in the middle, and at size 3 (measured)', async () => {
  const page = settingsPage({ 'glance.position.side': 'right', 'glance.position.percent': '50' });
  page.run();
  let b = page.buttons();
  near(b[0].left, 1175.4, 'left'); near(b[0].top, 296, 'top');
  page.prefs.set('glance.position.scale', '3');
  page.api.setStringPref('glance.position.side', 'right');   // any change redraws, on the next frame
  await settle(page);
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

test('Minimise is drawn only when Glance Bubbles has really added it (installed but turned off: left out)', () => {
  const on = settingsPage();
  on.run();
  assert.deepEqual(on.buttons().map(x => x.icon), ['close.svg', 'fullscreen.svg', 'split.svg', 'link.svg', 'arrows-collapse.svg']);
  on.unload();
  // Glance Bubbles is still listed in Sine, but turned off: it removed its button.
  const off = settingsPage({}, browserWindow({ bubbles: false }));
  assert.ok(off.doc.querySelector('.sineItem[mod-id="glance-bubbles"]'));
  off.run();
  assert.deepEqual(off.buttons().map(x => x.icon), ['close.svg', 'fullscreen.svg', 'split.svg', 'link.svg']);
  off.unload();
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

test('a height or size CSS can\'t read as a plain number is drawn as chrome.css uses it (the default)', () => {
  const cases = [['37.5px', 'Top'], ['37.5', '37.5%'], [' 50 ', 'Middle'], ['1e1', '10%'], ['.5', '0.5%'], ['5.', 'Top'], ['', 'Top'], ['150', 'Bottom']];
  for (const [saved, shown] of cases) {
    const page = settingsPage({ 'glance.position.percent': saved });
    page.run();
    assert.equal(page.doc.querySelector('#glance-position-percent output').value, shown, `saved "${saved}"`);
    assert.equal(page.prefs.get('glance.position.percent'), saved, 'left as saved');
    page.unload();
  }
  const page = settingsPage({ 'glance.position.scale': '1.5x' });
  page.run();
  assert.equal(page.doc.querySelector('#glance-position-scale output').value, '100% (Zen\'s size)');
  page.unload();
});

test('with no browser window the drawing hides, caption included; reopening with one draws it', async () => {
  let win = null;
  const page = settingsPage({}, browserWindow());
  page.window.Services.wm.getMostRecentWindow = () => win;
  page.window.Services.wm.getEnumerator = () => [win].filter(Boolean)[Symbol.iterator]();
  page.run();
  assert.equal(page.doc.getElementById('glance-controls-preview').hidden, true);
  win = browserWindow();
  await page.close();
  await page.open();
  assert.equal(page.doc.getElementById('glance-controls-preview').hidden, false);
  page.unload();
});

test('the drawing follows the browser window: its size, a Space\'s theme, and the toolbar\'s colour scheme', async () => {
  const win = browserWindow();
  const page = settingsPage({}, win);
  page.run();
  const preview = page.doc.getElementById('glance-controls-preview');
  const frame = () => preview.querySelector('.gcp-window').style;
  assert.equal(preview.style.getPropertyValue('--toolbar-color-scheme'), 'dark', 'buttons take the toolbar\'s scheme');
  assert.ok(page.window.document.getElementById('glance-controls-settings-style').textContent.includes('color-scheme: var(--toolbar-color-scheme)'));
  const wide = frame().width;
  win.resize(900, 800);
  win.dispatch('resize');
  await frameOf(page);
  assert.notEqual(frame().width, wide, 'redrawn after the browser window was resized');
  // A Space's theme: Zen sets the toolbar colours on the root's style.
  assert.equal(win.observers.length, 1);
  assert.ok(win.observers[0].options.attributeFilter.includes('style'));
  win.vars['--zen-primary-color'] = 'rgb(200, 0, 0)';
  win.vars['--toolbar-color-scheme'] = 'light';
  win.observers[0].callback();
  await frameOf(page);
  assert.equal(preview.style.getPropertyValue('--zen-primary-color'), 'rgb(200, 0, 0)');
  assert.equal(preview.style.getPropertyValue('--toolbar-color-scheme'), 'light');
  page.unload();
  assert.equal(win.observers.length, 0, 'stops watching on unload');
  assert.equal([...(win.listeners.resize || [])].length, 0);
});

// ---------- lifecycle: one session while the dialog is open ----------

test('while the dialog is closed nothing watches the browser window, and changes there cost nothing', async () => {
  const win = browserWindow();
  const page = settingsPage({}, win, { closed: true });
  page.run();
  assert.equal(win.observers.length, 0);
  assert.equal(win.listenerCount(), 0);
  assert.equal(win.reads, 0, 'nothing read from the browser window');
  assert.equal(page.observers.length, 0, 'no preference observers');
  await page.open();
  assert.equal(win.observers.length, 1, 'watching while open');
  const reads = win.reads;
  await page.close();
  assert.equal(win.observers.length, 0, 'stopped when closed');
  assert.equal(win.listenerCount(), 0);
  assert.equal(page.observers.length, 0);
  win.vars['--zen-primary-color'] = 'rgb(1, 2, 3)';
  page.api.setStringPref('glance.position.percent', '50');
  await settle(page);
  assert.equal(win.reads, reads, 'no redraw while closed');
  page.unload();
});

test('reopening draws from scratch: Glance Bubbles turned off while it was closed', async () => {
  const win = browserWindow();
  const page = settingsPage({}, win);
  page.run();
  assert.equal(page.buttons().length, 5);
  await page.close();
  win.bubbles = false;   // only the Glance template changed: no event reaches the drawing
  await page.open();
  assert.deepEqual(page.buttons().map(x => x.icon), ['close.svg', 'fullscreen.svg', 'split.svg', 'link.svg']);
  page.unload();
});

test('loading twice after a setting change queued a redraw leaves one watcher and nothing stale', async () => {
  const win = browserWindow();
  const page = settingsPage({}, win);
  page.run();
  page.api.setStringPref('zen.view.window.scheme', '0');   // queues a redraw for the next frame
  page.run();                                                // Sine loads the script again
  await settle(page);
  assert.equal(win.observers.length, 1, 'one root observer');
  assert.equal(win.listeners.resize?.size, 1, 'one resize listener');
  assert.equal(win.listeners.unload?.size, 1, 'one unload listener');
  assert.equal(page.doc.querySelectorAll('#glance-controls-preview').length, 1);
  assert.deepEqual(page.errors, []);
  page.unload();
  assert.equal(win.observers.length, 0);
  assert.equal(win.listenerCount(), 0);
});

test('Sine unloading the script with a redraw queued: everything stops, nothing runs later', async () => {
  const win = browserWindow();
  const page = settingsPage({}, win);
  page.run();
  win.observers[0].callback();   // a Space's theme changed: a redraw is queued
  page.unload();
  const reads = win.reads;
  await settle(page);
  assert.equal(win.reads, reads, 'the queued redraw did nothing');
  assert.equal(win.observers.length, 0);
  assert.equal(win.listenerCount(), 0);
  assert.equal(page.observers.length, 0);
  assert.equal(page.doc.getElementById('glance-controls-preview'), null);
  assert.deepEqual(page.errors, []);
});

test('the browser window closes: the drawing moves to another open window', async () => {
  const first = browserWindow(), second = browserWindow({ width: 900, height: 700 });
  const page = settingsPage({}, first, { others: [second] });
  page.run();
  const wide = page.doc.querySelector('.gcp-window').style.width;
  first.close();
  await settle(page);
  assert.equal(first.observers.length, 0);
  assert.equal(first.listenerCount(), 0, 'nothing left on the closed window');
  assert.equal(second.observers.length, 1, 'watching the other window');
  assert.equal(page.doc.getElementById('glance-controls-preview').hidden, false);
  assert.notEqual(page.doc.querySelector('.gcp-window').style.width, wide, 'drawn from the other window');
  page.unload();
  assert.equal(second.listenerCount(), 0);
});

test('the last browser window closes: the drawing hides instead of going stale', async () => {
  const win = browserWindow();
  const page = settingsPage({}, win);
  page.run();
  win.close();
  await settle(page);
  assert.equal(page.doc.getElementById('glance-controls-preview').hidden, true);
  assert.equal(win.listenerCount(), 0);
  page.unload();
});

test('a redraw with nothing changed does no work; buttons are rebuilt only when their list changes', async () => {
  const win = browserWindow();
  const page = settingsPage({}, win);
  page.run();
  const first = page.doc.querySelector('.gcp-button');
  page.doc.querySelector('.gcp-button').style.left = '999px';   // would be overwritten by a redraw
  win.observers[0].callback();   // the root's style changed, but nothing the drawing uses
  await settle(page);
  assert.equal(page.doc.querySelector('.gcp-button').style.left, '999px', 'not redrawn');
  page.api.setStringPref('glance.position.percent', '50');   // moves the buttons
  await settle(page);
  assert.equal(page.doc.querySelector('.gcp-button'), first, 'same nodes, moved');
  assert.notEqual(first.style.left, '999px');
  page.api.setStringPref('glance.position.order', 'copy,close,expand,split,minimise');
  await settle(page);
  assert.notEqual(page.doc.querySelector('.gcp-button'), first, 'rebuilt for the new order');
  assert.equal(page.buttons()[0].icon, 'link.svg');
  page.unload();
});

// ---------- the rule: alive only while the dialog is in the page, open, and its window open ----------

test('Sine rebuilding its list takes the open dialog away: everything stops at once, not at the next event', async () => {
  const win = browserWindow();
  const page = settingsPage({}, win);
  page.run();
  assert.equal(win.observers.length, 1);
  win.observers[0].callback();   // a redraw is queued
  page.rebuild();
  await Promise.resolve();       // observers report on the next microtask
  assert.equal(win.observers.length, 0, 'no observer on the browser window');
  assert.equal(win.listenerCount(), 0, 'no listeners on it');
  assert.equal(page.observers.length, 0, 'no preference observers');
  const reads = win.reads;
  await settle(page);
  assert.equal(win.reads, reads, 'the queued redraw did nothing');
  assert.deepEqual(page.errors, []);
  page.unload();
});

test('the browser window closing tears down in its unload event; a queued redraw never reads it', async () => {
  const win = browserWindow();
  const page = settingsPage({}, win);
  page.run();
  win.observers[0].callback();   // a redraw is queued
  const reads = win.reads;
  win.close();
  assert.equal(win.observers.length, 0, 'removed during the unload event, not later');
  assert.equal(win.listenerCount(), 0);
  await settle(page);
  assert.equal(win.reads, reads, 'nothing read from the closed window');
  assert.equal(page.doc.getElementById('glance-controls-preview').hidden, true);
  page.unload();
});

test('a browser window that already reports closed is never read, even before its unload event', async () => {
  const win = browserWindow();
  const page = settingsPage({}, win);
  page.run();
  const reads = win.reads;
  win.closed = true;
  win.observers[0]?.callback();
  page.api.setStringPref('glance.position.percent', '50');
  await settle(page);
  assert.equal(win.reads, reads, 'nothing read from the closed window');
  assert.equal(win.observers.length, 0);
  assert.equal(win.listenerCount(), 0);
  assert.equal(page.doc.getElementById('glance-controls-preview').hidden, true, 'no stale drawing');
  page.unload();
});

test('an older copy\'s late unload callback leaves the newer copy\'s sliders and drawing alone', async () => {
  const page = settingsPage();
  page.run();
  page.run();                    // Sine loads the script again; the first copy is replaced
  page.unloads[0]();             // ...and later calls the first copy's unload callback
  await settle(page);
  assert.equal(page.doc.querySelectorAll('input[type="range"]').length, 2, 'the sliders stay');
  assert.ok(page.doc.getElementById('glance-controls-preview'), 'the drawing stays');
  assert.ok(page.doc.getElementById('glance-controls-settings-style'), 'its style stays');
  assert.equal(page.doc.querySelector('#glance-position-percent input[type="text"]').style.display, 'none');
  page.unload();
  assert.equal(page.doc.querySelectorAll('input[type="range"], #glance-controls-preview, style').length, 0);
});

test('a Height Zen works out with calc() is drawn where Zen puts it: the browser reads the value', () => {
  const page = settingsPage({ 'glance.position.side': 'right', 'glance.position.percent': 'calc(25 + 25)' });
  geckoReading(page);
  page.run();
  const b = page.buttons();
  near(b[0].left, 1175.4, 'left'); near(b[0].top, 296, 'top, as at 50');
  assert.equal(page.doc.querySelector('#glance-position-percent output').value, 'Middle');
  page.unload();
});

test('Height and Size saved with !important are drawn as Zen reads them, never the previous values', async () => {
  const page = settingsPage({ 'glance.position.side': 'right', 'glance.position.percent': '75', 'glance.position.scale': '2.5' });
  geckoReading(page);
  page.run();
  page.api.setStringPref('glance.position.percent', '50 !important');
  page.api.setStringPref('glance.position.scale', '2 !important');
  await settle(page);
  const plain = settingsPage({ 'glance.position.side': 'right', 'glance.position.percent': '50', 'glance.position.scale': '2' });
  plain.run();
  const got = page.buttons(), want = plain.buttons();
  near(got[0].top, want[0].top, 'top, as at 50'); near(got[0].size, want[0].size, 'size, as at 2'); near(got[0].left, want[0].left, 'left');
  assert.equal(page.doc.querySelector('#glance-position-percent output').value, 'Middle');
  assert.equal(page.doc.querySelector('#glance-position-scale output').value, '200%');
  page.unload(); plain.unload();
});

test('a drag not let go of is dropped when Sine rebuilds the dialog: reopened, it shows the saved value', async () => {
  const page = settingsPage({ 'glance.position.side': 'right', 'glance.position.percent': '50' });
  page.run();
  const slider = () => page.doc.querySelector('#glance-position-percent input[type="range"]');
  const output = () => page.doc.querySelector('#glance-position-percent output');
  slider().value = '100';
  slider().dispatchEvent(new page.window.Event('input'));   // dragged to Bottom, not let go
  assert.equal(output().value, 'Bottom');
  page.rebuild(true);
  await Promise.resolve();
  await page.configure();
  assert.equal(page.prefs.get('glance.position.percent'), '50', 'nothing was saved');
  assert.equal(output().value, 'Middle');
  assert.equal(slider().value, '50');
  near(page.buttons()[0].top, 296, 'drawn at the saved Middle');
  page.unload();
});

test('a drag not let go of is dropped when the drawing moves to another browser window', async () => {
  const first = browserWindow(), second = browserWindow();
  const page = settingsPage({ 'glance.position.side': 'right', 'glance.position.percent': '50' }, first, { others: [second] });
  page.run();
  const slider = () => page.doc.querySelector('#glance-position-percent input[type="range"]');
  const output = () => page.doc.querySelector('#glance-position-percent output');
  slider().value = '100';
  slider().dispatchEvent(new page.window.Event('input'));   // dragged to Bottom, not let go
  assert.equal(output().value, 'Bottom');
  first.close();
  await settle(page);
  assert.equal(second.observers.length, 1, 'following the other window');
  assert.equal(page.prefs.get('glance.position.percent'), '50', 'nothing was saved');
  assert.equal(output().value, 'Middle');
  assert.equal(slider().value, '50');
  near(page.buttons()[0].top, 296, 'drawn at the saved Middle');
  page.unload();
});

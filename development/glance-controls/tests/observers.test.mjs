// Browser-free unit tests for button-order.uc.js and copy-url.uc.js: the two
// Glance button MutationObservers, loading twice, the settings list, the 0.4.7
// Follow the Sidebar carry-over, Glance Bubbles' Minimise button and the large-button fit
// arithmetic. Both scripts run unchanged inside a jsdom window with small stubs for
// Services.prefs, ResizeObserver and the Sine unload hook. See ../README.md, "Run unit tests".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// This file is development/glance-controls/tests/; the mod is glance-controls/ at the root.
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const modRoot = join(repoRoot, 'glance-controls');
const depsDir = process.env.GLANCE_UNIT_DEPS || join(repoRoot, '.backup-scratch', 'glance-controls', 'unit-deps');
let JSDOM;
try {
  ({ JSDOM } = createRequire(join(depsDir, 'package.json'))('jsdom'));
} catch {
  throw new Error(`jsdom was not found in ${depsDir}. Install it there with: ` +
    `npm install --prefix "${depsDir}" --no-audit --no-fund --ignore-scripts jsdom@26.1.0`);
}

const PREF = 'glance.position.order';
const DEFAULT = ['close', 'expand', 'split', 'copy'];
const SAVED = ['copy', 'split', 'expand', 'close'];
// Script load order: the template is arranged first, then Copy URL is appended.
const TEMPLATE_AT_LOAD = [...SAVED.filter(key => key !== 'copy'), 'copy'];
const CONTAINER = 'zen-glance-sidebar-container';
const nativeButtons = ['Close', 'Expand', 'Split']
  .map(name => `<toolbarbutton command="cmd_zenGlance${name}"></toolbarbutton>`).join('');
const source = name => readFileSync(join(modRoot, name), 'utf8');
const scripts = ['button-order.uc.js', 'copy-url.uc.js'].map(name => [name, source(name)]);
const flush = async () => { for (let i = 0; i < 3; i++) await new Promise(r => setTimeout(r, 0)); };

function keyOf(button) {
  if (button.classList.contains('glance-position-copy-url')) return 'copy';
  if (button.classList.contains('glance-bubbles-minimise')) return 'minimise';
  return button.getAttribute('command').replace('cmd_zenGlance', '').toLowerCase();
}
const orderOf = container => [...container.children].map(keyOf);

// Services.prefs for jsdom: string and boolean preferences, with observers.
function fakePrefs(initial, counts = { prefReads: 0 }) {
  const prefs = new Map(Object.entries(initial));
  const prefObservers = [];
  const notify = key => { for (const [name, observer] of [...prefObservers]) if (key.startsWith(name)) observer.observe(null, 'nsPref:changed', key); };
  const api = {
    PREF_INVALID: 0, PREF_STRING: 32, PREF_INT: 64, PREF_BOOL: 128,
    getPrefType(key) { return !prefs.has(key) ? 0 : typeof prefs.get(key) === 'boolean' ? 128 : 32; },
    prefHasUserValue(key) { return prefs.has(key); },
    clearUserPref(key) { prefs.delete(key); notify(key); },
    getStringPref(key, fallback) { counts.prefReads++; return prefs.has(key) ? prefs.get(key) : fallback; },
    getBoolPref(key, fallback) { if (prefs.has(key)) return prefs.get(key); if (fallback === undefined) throw new Error('no pref'); return fallback; },
    setStringPref(key, value) { prefs.set(key, value); notify(key); },
    setBoolPref(key, value) { prefs.set(key, value); notify(key); },
    addObserver(key, observer) { prefObservers.push([key, observer]); },
    removeObserver(key, observer) {
      const i = prefObservers.findIndex(([name, o]) => name === key && o === observer);
      if (i >= 0) prefObservers.splice(i, 1);
    }
  };
  return { api, prefs, prefObservers, counts };
}

function setup({ order = SAVED, openGlance = false, prefs: extra = {} } = {}) {
  const glance = openGlance ? `<div class="${CONTAINER}" id="open">${nativeButtons}</div>` : '';
  const dom = new JSDOM(`<!doctype html><body>
    <template id="zen-glance-sidebar-template"><div class="${CONTAINER}">${nativeButtons}</div></template>
    <div id="tabbrowser-tabpanels">
      <div class="browserSidebarContainer"><div class="browserContainer" id="panel"><browser></browser>${glance}</div></div>
    </div></body>`, { runScripts: 'outside-only' });
  const { window } = dom;
  const { document } = window;

  const { api, prefs, prefObservers, counts } = fakePrefs({ [PREF]: order.join(','), ...extra });
  window.Services = { prefs: api };
  window.gBrowser = {};
  const copies = [];
  window.Cc = { '@mozilla.org/widget/clipboardhelper;1': { getService: () => ({ copyString: url => copies.push(url) }) } };
  window.Ci = { nsIClipboardHelper: {} };
  // Like Sine: one unload callback per script and window; a second load replaces the first.
  const unloaders = new Map();
  let loading = null;
  window.addUnloadListener = fn => unloaders.set(loading, fn);
  const measured = new Set();
  const resizeCallbacks = [];
  window.ResizeObserver = class {
    constructor(callback) { resizeCallbacks.push(callback); }
    observe(target) { measured.add(target); }
    unobserve(target) { measured.delete(target); }
    disconnect() { measured.clear(); }
  };
  const frames = [];
  window.requestAnimationFrame = fn => frames.push(fn);
  window.cancelAnimationFrame = () => {};
  document.createXULElement = tag => document.createElement(tag);

  // Record every search rooted at the document, <html>, <body> or the tab
  // panels. Each of these walks a subtree that grows with the tab count.
  const wideQueries = [];
  const tabpanels = document.getElementById('tabbrowser-tabpanels');
  for (const [label, root] of [['document', document], ['html', document.documentElement],
    ['body', document.body], ['tabpanels', tabpanels]]) {
    for (const method of ['querySelector', 'querySelectorAll', 'getElementsByClassName', 'getElementsByTagName']) {
      const original = root[method];
      root[method] = function (...args) {
        wideQueries.push(`${label}.${method}(${args[0]})`);
        return original.apply(this, args);
      };
    }
  }

  const load = () => {
    for (const [name, code] of scripts) {
      loading = name;
      window.eval(`${code}\n//# sourceURL=${name}`);
    }
  };
  load();

  const templateContainer = document.getElementById('zen-glance-sidebar-template')
    .content.querySelector(`.${CONTAINER}`);
  return {
    window, document, tabpanels, templateContainer, measured, wideQueries, counts, copies, prefObservers, load, prefs,
    // Report a size change to the last loaded copy's ResizeObserver, then run the frame.
    resize(target, height = 100) {
      resizeCallbacks.at(-1)([{ target, borderBoxSize: [{ blockSize: height }] }]);
      while (frames.length) frames.shift()();
    },
    panel: document.getElementById('panel'),
    setPref: value => window.Services.prefs.setStringPref(PREF, value.join(',')),
    unload: () => { for (const fn of unloaders.values()) fn(); unloaders.clear(); },
    reset() { wideQueries.length = 0; counts.prefReads = 0; },
    // Clone the template as Glance does and count arrange() passes over the
    // clone: arrange() looks up the Close button exactly once per pass.
    cloneGlance() {
      const clone = document.importNode(templateContainer, true);
      const lookup = clone.querySelector;
      clone.arrangeCount = 0;
      clone.querySelector = function (selector) {
        if (selector.includes('cmd_zenGlanceClose')) clone.arrangeCount++;
        return lookup.call(this, selector);
      };
      return clone;
    }
  };
}

test('premise: the template is arranged before Copy URL exists, so Copy is last', () => {
  const env = setup();
  assert.deepEqual(orderOf(env.templateContainer), TEMPLATE_AT_LOAD);
});

test('unrelated tab-panel mutations run no document-wide query and arrange nothing', async () => {
  const env = setup();
  await flush();
  env.reset();
  const { document, tabpanels, panel } = env;

  tabpanels.append(document.createTextNode('text only'));
  panel.firstElementChild.append(document.createTextNode('more text'));
  const box = document.createElement('div');
  box.innerHTML = '<div class="notificationbox"><span>dialog</span><div class="findbar"></div></div>';
  tabpanels.append(box);
  panel.append(document.createElement('div'));
  panel.setAttribute('busy', 'true');
  await flush();
  tabpanels.lastChild.remove();
  box.remove();
  await flush();

  assert.deepEqual(env.wideQueries, []);
  assert.equal(env.counts.prefReads, 0, 'no order work for unrelated records');
  assert.equal(env.measured.size, 0);
});

test('a new Glance container is arranged exactly once, in the saved order', async () => {
  const env = setup();
  await flush();
  env.reset();
  const clone = env.cloneGlance();
  assert.deepEqual(orderOf(clone), TEMPLATE_AT_LOAD, 'the clone starts with Copy last');

  env.panel.append(clone);
  await flush();

  assert.equal(clone.arrangeCount, 1);
  assert.deepEqual(orderOf(clone), SAVED);
  assert.deepEqual(env.wideQueries, []);
  assert.ok(env.measured.has(clone), 'Copy URL measures the new container');
});

test('a container inside a newly added panel subtree is arranged exactly once', async () => {
  const env = setup();
  await flush();
  env.reset();
  const clone = env.cloneGlance();
  const panel = env.document.createElement('div');
  panel.className = 'browserSidebarContainer';
  const browserContainer = env.document.createElement('div');
  browserContainer.className = 'browserContainer';
  browserContainer.append(env.document.createElement('browser'), clone);
  panel.append(browserContainer);

  env.tabpanels.append(panel);
  await flush();

  assert.equal(clone.arrangeCount, 1);
  assert.deepEqual(orderOf(clone), SAVED);
  assert.deepEqual(env.wideQueries, []);
  assert.ok(env.measured.has(clone));
});

test('the Library Glance outside the tab panels keeps its order and measurements across a reload', async () => {
  const env = setup();
  const app = env.document.createElement('div');
  app.id = 'zen-main-app-wrapper';
  env.document.body.append(app);
  app.append(env.tabpanels);
  env.load();
  await flush();
  env.reset();

  // An unrelated direct child may carry a large subtree. Leave it untouched.
  const unrelated = env.document.createElement('div');
  const other = env.cloneGlance();
  unrelated.append(other);
  app.append(unrelated);
  await flush();
  assert.equal(other.arrangeCount, 0);
  assert.equal(env.measured.size, 0);
  unrelated.remove();

  // Zen attaches the host first, then adds the column without Expand or Split.
  const host = env.document.createElement('div');
  host.id = 'zen-glance-detached';
  host.innerHTML = '<div class="browserContainer"><browser></browser></div>';
  app.append(host);
  const group = env.cloneGlance();
  host.firstElementChild.append(group);
  group.querySelectorAll('[command="cmd_zenGlanceExpand"], [command="cmd_zenGlanceSplit"]').forEach(b => b.remove());
  await flush();
  assert.deepEqual([orderOf(group), env.measured.has(group)], [['copy', 'close'], true]);
  assert.equal(group.arrangeCount, 1);
  assert.deepEqual(env.wideQueries, []);
  env.resize(group, 100);
  assert.equal(group.style.getPropertyValue('--glance-half-height'), '50px');

  env.load(); // Copy URL is removed and re-added while the Library stays open.
  await flush();
  assert.deepEqual(orderOf(group), ['copy', 'close']);
  assert.ok(env.measured.has(group));
  host.remove();
  await flush();
  assert.equal(env.measured.size, 0, 'both the detached column and its panel were released');
  env.unload();
  const late = env.cloneGlance();
  host.firstElementChild.replaceChildren(late);
  app.append(host);
  await flush();
  assert.equal(late.arrangeCount, 0);
  assert.equal(env.measured.size, 0);
});

test('a container inserted before its buttons is ordered once the buttons arrive', async () => {
  const env = setup();
  await flush();
  const clone = env.cloneGlance();
  const buttons = [...clone.children];
  buttons.forEach(button => button.remove());
  env.panel.append(clone);
  await flush();
  clone.append(...buttons);
  await flush();
  assert.deepEqual(orderOf(clone), SAVED);
});

test('a Glance open at load receives Copy URL in the saved order and is measured', async () => {
  const env = setup({ openGlance: true });
  await flush();
  const open = env.document.getElementById('open');
  assert.deepEqual(orderOf(open), SAVED);
  assert.ok(env.measured.has(open));
});

test('closing a Glance stops measuring it', async () => {
  const env = setup();
  await flush();
  const clone = env.cloneGlance();
  env.panel.append(clone);
  await flush();
  assert.ok(env.measured.has(clone));
  clone.remove();
  await flush();
  assert.equal(env.measured.has(clone), false);
});

test('a preference change re-orders open Glances and the template; unload restores both', async () => {
  const env = setup();
  await flush();
  const clone = env.cloneGlance();
  env.panel.append(clone);
  await flush();

  const next = ['split', 'close', 'copy', 'expand'];
  env.setPref(next);
  await flush();
  assert.deepEqual(orderOf(clone), next);
  assert.deepEqual(orderOf(env.templateContainer), next);

  env.unload();
  await flush();
  assert.deepEqual(orderOf(clone), DEFAULT.slice(0, 3));
  assert.deepEqual(orderOf(env.templateContainer), DEFAULT.slice(0, 3));
  assert.equal(env.measured.size, 0);
});

test('loading both scripts twice leaves one copy; the last unload callback removes everything', async () => {
  const env = setup({ openGlance: true });
  await flush();
  env.load();
  await flush();
  const open = env.document.getElementById('open');
  env.panel.querySelector('browser').currentURI = { spec: 'https://example.test/page' };
  assert.equal(open.querySelectorAll('.glance-position-copy-url').length, 1);
  assert.deepEqual(orderOf(open), SAVED);
  assert.equal(env.prefObservers.length, 1, 'one order observer');

  open.querySelector('.glance-position-copy-url').dispatchEvent(new env.window.Event('command', { bubbles: true }));
  assert.deepEqual(env.copies, ['https://example.test/page'], 'one click copies once');

  const clone = env.cloneGlance();
  env.panel.append(clone);
  await flush();
  assert.equal(clone.querySelectorAll('.glance-position-copy-url').length, 1);
  assert.equal(clone.arrangeCount, 1, 'only one copy arranges a new Glance');

  env.unload();
  await flush();
  assert.equal(env.prefObservers.length, 0, 'no order observer left');
  assert.equal(env.document.querySelectorAll('.glance-position-copy-url').length, 0);
  assert.equal(env.measured.size, 0);
  // Nothing still reacts: a stray button is not handled, a new Glance is not arranged.
  const stray = env.document.createElement('toolbarbutton');
  stray.className = 'glance-position-copy-url';
  env.panel.append(stray);
  stray.dispatchEvent(new env.window.Event('command', { bubbles: true }));
  assert.equal(env.copies.length, 1);
  const late = env.cloneGlance();
  env.panel.append(late);
  await flush();
  assert.equal(late.arrangeCount, 0);
});

const ALL = [...DEFAULT, 'minimise'];
// Sine's settings page: its list of mods, with one card per installed mod, and this mod's
// dialog with the five button checkboxes.
function settingsPage(mods = ['glance-button-position', 'glance-bubbles'], prefs = {}) {
  const dom = new JSDOM(`<!doctype html><body><div id="sineModsList">
    ${mods.map(id => `<div class="sineItem" mod-id="${id}"></div>`).join('')}</div>
    <div id="dialog"><div id="glance-button-controls"></div>
    ${ALL.map(key => `<label id="glance-position-show-${key}"><input type="checkbox"> ${key}</label>`).join('')}
    </div></body>`, { runScripts: 'outside-only' });
  const { window } = dom;
  const fake = fakePrefs(prefs);
  window.Services = { prefs: fake.api };
  return { window, ...fake };
}

test('settings page: a second load replaces the order list, and unload restores the checkboxes', async () => {
  const { window, prefObservers: observers } = settingsPage();
  let last;
  window.addUnloadListener = fn => { last = fn; };
  const code = source('button-order.uc.js');
  window.eval(code);
  window.eval(code);
  await flush();
  const doc = window.document;
  assert.equal(doc.querySelectorAll('#glance-button-order-list').length, 1);
  assert.equal(doc.querySelectorAll('#glance-button-order-list button').length, 10, 'two arrows per button, none orphaned');
  assert.equal(observers.length, 1);
  last();
  last();   // cleanup is safe to run again
  await flush();
  assert.equal(doc.querySelectorAll('#glance-button-order-list, button').length, 0);
  assert.equal(observers.length, 0);
  assert.deepEqual([...doc.getElementById('dialog').children].map(e => e.id),
    ['glance-button-controls', ...ALL.map(key => `glance-position-show-${key}`)]);
});

test('settings page: the Minimise row shows only with Glance Bubbles installed, and the arrows skip it', async () => {
  const { window, prefs } = settingsPage(['glance-button-position'], { [PREF]: 'close,expand,split,copy,minimise' });
  window.eval(source('button-order.uc.js'));
  await flush();
  const doc = window.document;
  const row = key => doc.querySelector(`#glance-button-order-list [data-button="${key}"]`);
  assert.equal(row('minimise').hidden, true);
  assert.equal(window.getComputedStyle(row('minimise')).display, 'none');
  assert.equal(row('copy').querySelector('[data-direction="1"]').disabled, true, 'Copy URL is the last row shown');
  row('copy').querySelector('[data-direction="-1"]').click();
  assert.equal(prefs.get(PREF), 'close,expand,copy,split,minimise');
  // Glance Bubbles installed meanwhile: Sine rebuilds its list, and the row appears.
  const card = doc.createElement('div');
  card.className = 'sineItem';
  card.setAttribute('mod-id', 'glance-bubbles');
  doc.getElementById('sineModsList').append(card);
  await flush();
  assert.equal(row('minimise').hidden, false);
  assert.equal(window.getComputedStyle(row('minimise')).display, 'flex');
  assert.equal(row('split').querySelector('[data-direction="1"]').disabled, false);
  row('minimise').querySelector('[data-direction="-1"]').click();
  assert.equal(prefs.get(PREF), 'close,expand,copy,minimise,split');
});

test("0.4.7's Follow the Sidebar checkbox becomes Button Side's Follow the Sidebar, once", async () => {
  const on = settingsPage(undefined, { 'glance.position.side': 'right', 'glance.position.follow-sidebar': true });
  on.window.eval(source('button-order.uc.js'));
  assert.equal(on.prefs.get('glance.position.side'), 'follow');
  assert.equal(on.prefs.has('glance.position.follow-sidebar'), false);
  const off = settingsPage(undefined, { 'glance.position.side': 'right', 'glance.position.follow-sidebar': false });
  off.window.eval(source('button-order.uc.js'));
  assert.equal(off.prefs.get('glance.position.side'), 'right', 'a chosen side stays');
  assert.equal(off.prefs.has('glance.position.follow-sidebar'), false);
  const none = settingsPage(undefined, { 'glance.position.side': 'left' });
  none.window.eval(source('button-order.uc.js'));
  assert.equal(none.prefs.get('glance.position.side'), 'left', 'a side saved by Sine or by you stays');
});

test('Button Side: an unticked 0.4.7 checkbox without a side means Left; an empty or unknown side becomes Follow', async () => {
  const run = prefs => { const page = settingsPage(undefined, prefs); page.window.eval(source('button-order.uc.js')); return page.prefs; };
  let prefs = run({ 'glance.position.follow-sidebar': false });
  assert.equal(prefs.get('glance.position.side'), 'left', "0.4.7 showed Left; keep it");
  assert.equal(prefs.has('glance.position.follow-sidebar'), false);
  prefs = run({ 'glance.position.side': 'sideways', 'glance.position.follow-sidebar': false });
  assert.equal(prefs.get('glance.position.side'), 'left');
  assert.equal(run({ 'glance.position.side': '' }).get('glance.position.side'), 'follow');
  assert.equal(run({ 'glance.position.side': 'sideways' }).get('glance.position.side'), 'follow');
  assert.equal(run({}).has('glance.position.side'), false, 'a new install is left to Sine, which saves Follow');
  assert.equal(run({ 'glance.position.side': 'right' }).get('glance.position.side'), 'right');
});

test("Glance Bubbles' Minimise button takes its place in the saved order, in either load order", async () => {
  const order = ['minimise', 'close', 'expand', 'split', 'copy'];
  // Glance Bubbles loaded after this mod: its button joins the template and each new Glance.
  const env = setup({ order });
  await flush();
  const minimise = () => {
    const b = env.document.createElement('toolbarbutton');
    b.className = 'glance-bubbles-minimise';
    return b;
  };
  env.templateContainer.append(minimise());
  const clone = env.cloneGlance();
  env.panel.append(clone);
  await flush();
  assert.deepEqual(orderOf(clone), order);
  // Glance Bubbles reloaded with a Glance open: its new button is put back in place.
  clone.querySelector('.glance-bubbles-minimise').remove();
  clone.append(minimise());
  await flush();
  assert.deepEqual(orderOf(clone), order);
  // Unloading this mod leaves Minimise at the bottom, where Glance Bubbles puts it alone.
  env.unload();
  await flush();
  assert.deepEqual(orderOf(clone), ['close', 'expand', 'split', 'minimise']);
  // Glance Bubbles absent: the other buttons keep the saved order.
  const alone = setup({ order, openGlance: true });
  await flush();
  assert.deepEqual(orderOf(alone.document.getElementById('open')), order.filter(key => key !== 'minimise'));
});

test('large buttons: the column moves in over the Glance when wider than the room beside it, and shrinks when taller', async () => {
  const env = setup({ openGlance: true });
  await flush();
  const group = env.document.getElementById('open');
  const panel = group.parentElement, area = panel.parentElement;
  const css = {};
  env.window.getComputedStyle = () => ({ getPropertyValue: name => css[name] ?? '' });
  const size = (el, w, h) => {
    Object.defineProperty(el, 'offsetWidth', { configurable: true, value: w });
    Object.defineProperty(el, 'offsetHeight', { configurable: true, value: h });
  };
  Object.defineProperty(area, 'clientWidth', { configurable: true, value: 700 });
  size(panel, 560, 780);                      // 70 px free on each side
  // Size 1: a 56 px wide column fits beside the Glance.
  Object.assign(css, { '--glance-button-scale': '1', '--glance-wanted-scale': '1' });
  size(group, 56, 300);
  env.resize(group);
  assert.equal(group.style.getPropertyValue('--glance-inset'), '');
  assert.equal(group.style.getPropertyValue('--glance-fit-scale'), '');
  // Size 3: 168 px wide, 98 px more than the room; 900 px tall, more than the 750 px available.
  Object.assign(css, { '--glance-button-scale': '3', '--glance-wanted-scale': '3' });
  size(group, 168, 900);
  env.resize(group);
  assert.equal(group.style.getPropertyValue('--glance-fit-scale'), '2.50');
  assert.equal(group.style.getPropertyValue('--glance-inset'), '70px', 'width at 2.5 is 140 px: 70 px in');
  // At the fitted size the measurements agree, so nothing is written again.
  Object.assign(css, { '--glance-button-scale': '2.5' });
  size(group, 140, 750);
  env.resize(group);
  assert.equal(group.style.getPropertyValue('--glance-fit-scale'), '2.50');
  assert.equal(group.style.getPropertyValue('--glance-inset'), '70px');
  // A wider window: room for everything again.
  Object.defineProperty(area, 'clientWidth', { configurable: true, value: 2000 });
  size(panel, 1600, 1000);
  env.resize(panel);
  assert.equal(group.style.getPropertyValue('--glance-inset'), '');
  assert.equal(group.style.getPropertyValue('--glance-fit-scale'), '');
  env.unload();
  await flush();
  assert.equal(group.getAttribute('style') ?? '', '');
});

// Browser-free unit tests for the two #tabbrowser-tabpanels MutationObservers
// in button-order.uc.js and copy-url.uc.js. Both scripts run unchanged inside
// a jsdom window with small stubs for Services.prefs, ResizeObserver and the
// Sine unload hook. See ../README.md, "Run unit tests".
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
  return button.getAttribute('command').replace('cmd_zenGlance', '').toLowerCase();
}
const orderOf = container => [...container.children].map(keyOf);

function setup({ order = SAVED, openGlance = false } = {}) {
  const glance = openGlance ? `<div class="${CONTAINER}" id="open">${nativeButtons}</div>` : '';
  const dom = new JSDOM(`<!doctype html><body>
    <template id="zen-glance-sidebar-template"><div class="${CONTAINER}">${nativeButtons}</div></template>
    <div id="tabbrowser-tabpanels">
      <div class="browserSidebarContainer"><div class="browserContainer" id="panel"><browser></browser>${glance}</div></div>
    </div></body>`, { runScripts: 'outside-only' });
  const { window } = dom;
  const { document } = window;

  const prefs = new Map([[PREF, order.join(',')]]);
  const prefObservers = [];
  const counts = { prefReads: 0 };
  window.Services = {
    prefs: {
      getStringPref(key, fallback) { counts.prefReads++; return prefs.has(key) ? prefs.get(key) : fallback; },
      setStringPref(key, value) {
        prefs.set(key, value);
        for (const [name, observer] of [...prefObservers]) if (name === key) observer.observe(null, 'nsPref:changed', key);
      },
      addObserver(key, observer) { prefObservers.push([key, observer]); },
      removeObserver(key, observer) {
        const i = prefObservers.findIndex(([name, o]) => name === key && o === observer);
        if (i >= 0) prefObservers.splice(i, 1);
      }
    }
  };
  window.gBrowser = {};
  const copies = [];
  window.Cc = { '@mozilla.org/widget/clipboardhelper;1': { getService: () => ({ copyString: url => copies.push(url) }) } };
  window.Ci = { nsIClipboardHelper: {} };
  // Like Sine: one unload callback per script and window; a second load replaces the first.
  const unloaders = new Map();
  let loading = null;
  window.addUnloadListener = fn => unloaders.set(loading, fn);
  const measured = new Set();
  window.ResizeObserver = class {
    observe(target) { measured.add(target); }
    unobserve(target) { measured.delete(target); }
    disconnect() { measured.clear(); }
  };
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
    window, document, tabpanels, templateContainer, measured, wideQueries, counts, copies, prefObservers, load,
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

test('settings page: a second load replaces the order list, and unload restores the checkboxes', async () => {
  const dom = new JSDOM(`<!doctype html><body><div id="dialog"><div id="glance-button-controls"></div>
    ${DEFAULT.map(key => `<label id="glance-position-show-${key}"><input type="checkbox"> ${key}</label>`).join('')}
    </div></body>`, { runScripts: 'outside-only' });
  const { window } = dom;
  const observers = [];
  window.Services = { prefs: {
    getStringPref: (key, fallback) => fallback,
    setStringPref() {},
    addObserver: (key, o) => observers.push(o),
    removeObserver: (key, o) => observers.splice(observers.indexOf(o), 1)
  } };
  let last;
  window.addUnloadListener = fn => { last = fn; };
  const code = source('button-order.uc.js');
  window.eval(code);
  window.eval(code);
  await flush();
  const doc = window.document;
  assert.equal(doc.querySelectorAll('#glance-button-order-list').length, 1);
  assert.equal(doc.querySelectorAll('#glance-button-order-list button').length, 8, 'two arrows per button, none orphaned');
  assert.equal(observers.length, 1);
  last();
  last();   // cleanup is safe to run again
  await flush();
  assert.equal(doc.querySelectorAll('#glance-button-order-list, button').length, 0);
  assert.equal(observers.length, 0);
  assert.deepEqual([...doc.getElementById('dialog').children].map(e => e.id),
    ['glance-button-controls', ...DEFAULT.map(key => `glance-position-show-${key}`)]);
});

// Drawn choices in the settings window (0.3.38): Subfolders in the Folder Preview and
// Sticky Marker show each choice as a small drawing of what it produces, clicked to
// choose it. Sine's dropdown stays on the page, hidden.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';

const modulePath = process.env.BZF_PLAYWRIGHT_MODULE;
const skip = modulePath ? false : 'requires isolated Chromium';
const source = await readFile(new URL('../scripts/better-zen-folders.uc.mjs', import.meta.url), 'utf8');
const chromeCss = await readFile(new URL('../chrome.css', import.meta.url), 'utf8');
const sineCss = await readFile(new URL('../fixtures/sine/settings.css', import.meta.url), 'utf8');
const api = await import(new URL('../scripts/better-zen-folders.uc.mjs', import.meta.url));

const row = (id, label, options, value) => `<hbox id="better-zen-folders-${id}">
  <label class="sineItemPreferenceLabel">${label}</label>
  <menulist value="${value}" label="${options.find(([v]) => v === value)[1]}"><menupopup class="in-menulist">
    ${options.map(([v, l]) => `<menuitem value="${v}" label="${l}"></menuitem>`).join('')}
  </menupopup></menulist></hbox>`;
const ROWS = `<main class="sineItemPreferenceDialogContent">
  ${row('sticky-marker', 'Sticky Marker\nHow a Sticky tab or folder is marked.', api.DRAWN_CHOICES.stickyMarker, 'underline')}
  ${row('preview-subfolders', 'Subfolders in the Folder Preview\nThe preview is the list that opens when you point at a closed folder.', api.DRAWN_CHOICES.previewSubfolders, 'expanded')}
</main>`;

async function fixture(run, {stored: initial = {}, dir = 'ltr', failPalette = false} = {}) {
  const browser = await createRequire(import.meta.url)(modulePath).chromium.launch({headless:true});
  try {
    const page = await browser.newPage({viewport:{width:900, height:900}});
    await page.setContent(`<html dir="${dir}"><style>
      hbox { display:flex; } vbox { display:block; }
      body { margin:8px; font: 14px sans-serif; } :root { color-scheme: light dark; }
    </style><style>${sineCss}</style>${ROWS}</html>`);
    await page.evaluate(async ({source, initial, failPalette}) => {
      const url = URL.createObjectURL(new Blob([source], {type:'text/javascript'}));
      const api = await import(url); URL.revokeObjectURL(url);
      const stored = new Map(Object.entries(initial)), writes = [], warnings = [];
      const prefsService = {
        setStringPref:(key, value) => { stored.set(key, value); writes.push([key, value]); prefs.observe(null, 'nsPref:changed', key); },
      };
      const adapters = {
        prefTypes:{invalid:0, string:32, number:64, boolean:128},
        getPrefType:key => stored.has(key) ? 32 : 0, read:(_, key) => stored.get(key), hasUserValue:key => stored.has(key),
        write:(_, key, value) => stored.set(key, value), clearUserPref:key => stored.delete(key),
        addObserver(){}, removeObserver(){}, warn(message){ throw new Error(message); },
      };
      const prefs = new api.BetterZenFoldersPreferences(adapters); prefs.start();
      const view = failPalette ? new Proxy(prefs, {get:(target, key) => key === 'get'
        ? name => { if (/^palette/.test(name)) throw new Error('palette unreadable'); return target.get(name); }
        : typeof target[key] === 'function' ? target[key].bind(target) : target[key]}) : prefs;
      const host = {document, MutationObserver, getComputedStyle:el => getComputedStyle(el), Services:{prefs:prefsService},
        console:{warn:(...a) => warnings.push(a.map(String).join(' '))}};
      const set = (key, value) => { stored.set(key, value); prefs.observe(null, 'nsPref:changed', key); };
      window.drawn = {api, host, prefs:view, writes, warnings, stored, set, release:api.installDrawnChoicesUi(host, view)};
    }, {source, initial, failPalette});
    await run(page);
  } finally { await browser.close(); }
}

const state = page => page.evaluate(() => [...document.querySelectorAll('.bzf-drawn')].map(group => ({
  row: group.parentElement.id, role: group.getAttribute('role'), name: group.getAttribute('aria-label'),
  dropdown: group.parentElement.querySelector('menulist').style.display,
  choices: [...group.querySelectorAll('[role=radio]')].map(b => ({name: b.getAttribute('aria-label'), title: b.title,
    checked: b.getAttribute('aria-checked'), tab: b.tabIndex, text: b.querySelector('.bzf-drawn-name').textContent})),
})));

test('each setting shows its choices as named radio buttons, and its dropdown is hidden', {skip}, async () => fixture(async page => {
  const groups = await state(page);
  assert.deepEqual(groups.map(g => [g.row, g.role, g.name, g.dropdown]), [
    ['better-zen-folders-sticky-marker', 'radiogroup', 'Sticky Marker', 'none'],
    ['better-zen-folders-preview-subfolders', 'radiogroup', 'Subfolders in the Folder Preview', 'none']]);
  assert.deepEqual(groups[1].choices.map(c => [c.name, c.checked, c.tab]), [
    ['All Open', 'true', 0], ['First Level Open', 'false', -1], ['All Closed', 'false', -1], ['Not Shown', 'false', -1]]);
  assert.deepEqual(groups[0].choices.map(c => [c.name, c.text, c.checked]),
    [['Line Under the Icon', 'Line Under the Icon', 'true'], ['Folded Corner', 'Folded Corner', 'false']]);
  assert.ok(groups.flatMap(g => g.choices).every(c => /^[A-Z].*\.$/.test(c.title)), 'each choice has a sentence-case description');
  // The drawings are pictures only: hidden from screen readers.
  assert.equal(await page.locator('.bzf-drawn-art:not([aria-hidden="true"])').count(), 0);
  assert.equal(await page.getByRole('radio', {name: 'Folded Corner'}).count(), 1);
}));

test('a click saves the choice; clicking the chosen one again saves nothing', {skip}, async () => fixture(async page => {
  await page.getByRole('radio', {name: 'All Closed'}).click();
  await page.getByRole('radio', {name: 'All Closed'}).click();
  await page.getByRole('radio', {name: 'Folded Corner'}).click();
  const result = await page.evaluate(() => drawn.writes);
  assert.deepEqual(result, [['better-zen-folders.preview-subfolders', 'collapsed'], ['better-zen-folders.sticky-marker', 'corner']]);
  const groups = await state(page);
  assert.deepEqual(groups[1].choices.map(c => c.checked), ['false', 'false', 'true', 'false']);
  assert.deepEqual(groups[1].choices.map(c => c.tab), [-1, -1, 0, -1]);
  assert.deepEqual(groups[0].choices.map(c => c.checked), ['false', 'true']);
}));

test('the keyboard: Tab reaches the chosen one; arrows, Home and End move and choose; Space and Enter choose', {skip}, async () => fixture(async page => {
  await page.locator('body').click({position: {x: 2, y: 2}});
  await page.keyboard.press('Tab');
  const focused = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
  const saved = name => page.evaluate(name => drawn.prefs.get(name), name);
  assert.equal(await focused(), 'Line Under the Icon');
  await page.keyboard.press('Tab');
  assert.equal(await focused(), 'All Open', 'one Tab stop per setting');
  await page.keyboard.press('ArrowRight');
  assert.deepEqual([await focused(), await saved('previewSubfolders')], ['First Level Open', 'children']);
  await page.keyboard.press('ArrowDown');
  assert.deepEqual([await focused(), await saved('previewSubfolders')], ['All Closed', 'collapsed']);
  await page.keyboard.press('End');
  assert.deepEqual([await focused(), await saved('previewSubfolders')], ['Not Shown', 'hide']);
  await page.keyboard.press('ArrowRight');
  assert.deepEqual([await focused(), await saved('previewSubfolders')], ['All Open', 'expanded'], 'wraps around');
  await page.keyboard.press('ArrowLeft');
  assert.deepEqual([await focused(), await saved('previewSubfolders')], ['Not Shown', 'hide']);
  await page.keyboard.press('Home');
  assert.deepEqual([await focused(), await saved('previewSubfolders')], ['All Open', 'expanded']);
  await page.keyboard.press('Shift+Tab');
  assert.equal(await focused(), 'Line Under the Icon');
  // Focus moved without choosing (a screen reader's virtual cursor can do this): Space and Enter choose.
  await page.getByRole('radio', {name: 'Folded Corner'}).focus();
  await page.keyboard.press('Space');
  assert.equal(await saved('stickyMarker'), 'corner');
  await page.getByRole('radio', {name: 'Line Under the Icon'}).focus();
  await page.keyboard.press('Enter');
  assert.equal(await saved('stickyMarker'), 'underline');
}));

test('a choice changed elsewhere while focus is in the group leaves one Tab stop', {skip}, async () => fixture(async page => {
  await page.evaluate(() => { const after = document.createElement('button'); after.id = 'after'; after.textContent = 'After'; document.body.append(after); });
  const focused = () => page.evaluate(() => document.activeElement?.id || document.activeElement?.getAttribute('aria-label'));
  const tabs = async () => (await state(page))[1].choices.map(c => c.tab);
  await page.getByRole('radio', {name: 'All Open'}).focus();
  await page.evaluate(() => drawn.set('better-zen-folders.preview-subfolders', 'hide'));
  assert.deepEqual(await tabs(), [0, -1, -1, -1], 'the Tab stop stays on the focused one');
  assert.deepEqual((await state(page))[1].choices.map(c => c.checked), ['false', 'false', 'false', 'true']);
  await page.keyboard.press('Tab');
  assert.equal(await focused(), 'after', 'Tab leaves the group in one step');
  assert.deepEqual(await tabs(), [-1, -1, -1, 0], 'once focus has left, the chosen one is the Tab stop');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await focused(), 'Not Shown');
  // The same, backwards: Shift+Tab leaves for the setting before.
  await page.getByRole('radio', {name: 'All Open'}).focus();
  await page.evaluate(() => drawn.set('better-zen-folders.preview-subfolders', 'collapsed'));
  await page.keyboard.press('Shift+Tab');
  assert.equal(await focused(), 'Line Under the Icon');
  assert.deepEqual(await tabs(), [-1, -1, 0, -1]);
}));

test('right to left, the arrow keys follow the reading direction', {skip}, async () => fixture(async page => {
  await page.getByRole('radio', {name: 'All Open'}).focus();
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.evaluate(() => drawn.prefs.get('previewSubfolders')), 'children');
}, {dir: 'rtl'}));

test('a choice saved elsewhere moves the mark and the hidden dropdown is left to Sine', {skip}, async () => fixture(async page => {
  await page.evaluate(() => drawn.set('better-zen-folders.preview-subfolders', 'hide'));
  const groups = await state(page);
  assert.deepEqual(groups[1].choices.map(c => c.checked), ['false', 'false', 'false', 'true']);
  assert.deepEqual(groups[1].choices.map(c => c.tab), [-1, -1, -1, 0]);
}));

test('each folder preview drawing lists what that choice really shows', {skip}, async () => fixture(async page => {
  const drawings = await page.evaluate(() => [...document.querySelectorAll('#better-zen-folders-preview-subfolders .bzf-drawn-choice')].map(b => ({
    value: b.dataset.value,
    rows: [...b.querySelectorAll('.bzf-drawn-pv-list > *')].map(r => r.classList.contains('bzf-drawn-pv-folder')
      ? `${r.querySelector('.bzf-drawn-pv-chevron').hasAttribute('data-open') ? 'v' : '>'} ${r.textContent}`
      : r.querySelector('.bzf-drawn-pv-labels').firstChild.textContent),
  })));
  assert.deepEqual(drawings, [
    {value: 'expanded', rows: ['Home budget', 'Shopping list', 'v Media', 'Reading list', 'v Music', 'Focus music']},
    {value: 'children', rows: ['Home budget', 'Shopping list', 'v Media', 'Reading list', '> Music']},
    {value: 'collapsed', rows: ['Home budget', 'Shopping list', '> Media']},
    {value: 'hide', rows: ['Home budget', 'Shopping list']},
  ]);
}));

test('the drawings keep the real sizes: the preview at 60%, the Sticky tab at full size', {skip}, async () => fixture(async page => {
  const sizes = await page.evaluate(() => {
    const box = el => { const r = el.getBoundingClientRect(); return [Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10]; };
    const pv = document.querySelector('[data-value="expanded"] .bzf-drawn-pv');
    const tabRow = pv.querySelector('.bzf-drawn-pv-tab'), folderRow = pv.querySelector('.bzf-drawn-pv-folder');
    const under = document.querySelector('[data-value="underline"] .bzf-drawn-st-under');
    const ear = document.querySelector('[data-value="corner"] .bzf-drawn-st-ear');
    const tab = under.parentElement.getBoundingClientRect(), u = under.getBoundingClientRect(), e = ear.getBoundingClientRect();
    return {pv: box(pv), tabRow: box(tabRow), folderRow: box(folderRow),
      under: box(under), underAt: [u.left - tab.left, u.top - tab.top], ear: box(ear), earAt: [e.left - ear.parentElement.getBoundingClientRect().left, e.top - ear.parentElement.getBoundingClientRect().top],
      earMask: getComputedStyle(ear).maskImage};
  });
  // Zen's folder preview with every subfolder open: 250 x 307 px; rows 48 (tab) and 32 (subfolder).
  assert.equal(sizes.pv[0], 150);
  assert.ok(Math.abs(sizes.pv[1] - 307 * 0.6) <= 1, String(sizes.pv[1]));
  // 248 px less the list's 4 px sides; Chromium snaps zoomed widths to a fifth of a pixel or so.
  assert.ok(Math.abs(sizes.tabRow[0] - 240 * 0.6) <= 1, String(sizes.tabRow[0]));
  assert.equal(sizes.tabRow[1], 28.8);
  assert.equal(sizes.folderRow[1], 19.2);
  // Sticky marks, as in the sidebar: a 14 x 2 line 29 px below the tab's top, a 11 px corner.
  assert.deepEqual(sizes.under, [14, 2]);
  assert.deepEqual(sizes.underAt.map(n => Math.round(n * 10) / 10), [31.3, 29]);
  assert.deepEqual(sizes.ear, [11, 11]);
  assert.deepEqual(sizes.earAt, [19, 1]);
  assert.match(sizes.earMask, /M20 0H76Q100 0 83 17L17 83Q0 100 0 76V20Q0 0 20 0Z/);
}));

test("the drawings' sizes match this mod's own chrome.css", () => {
  // The folded corner's outline and size, the Sticky line, and the preview's subfolder row.
  assert.ok(chromeCss.includes(`mask: ${api.STICKY_EAR_MASK} center / 100% 100% no-repeat;`), 'same folded-corner outline');
  assert.match(chromeCss, /\.better-zen-folders-sticky-underline \{[^}]*inline-size: 14px;/);
  assert.match(chromeCss, /\.better-zen-folders-sticky-underline::after \{[^}]*inset-block-start: 1px;[^}]*block-size: 2px;[^}]*border-radius: 999px;/);
  assert.match(chromeCss, /width: min\(12px, calc\(var\(--better-zen-folders-native-indent, 14px\) - var\(--tab-group-line-thickness, 1px\) - 1px\)\);/);
  assert.match(chromeCss, /#zen-folder-tabs-list > \.better-zen-folders-preview-folder \{[^}]*gap: 8px;[^}]*min-height: 32px;[^}]*padding: 6px 8px;[^}]*border-inline-start: 3px solid/);
  assert.match(chromeCss, /\.better-zen-folders-preview-chevron \{\s*width: 6px; height: 6px;/);
  assert.match(chromeCss, /margin-inline-start: calc\(var\(--bzf-preview-depth, 0\) \* 14px\);/);
  assert.match(source, /\.\$\{C\}-pv-folder \{[^}]*block-size: 32px;[^}]*border-inline-start: 3px solid/);
  assert.match(source, /\.\$\{C\}-pv-tab \{[^}]*padding-inline-start: calc\(12px \+ var\(--bzf-depth, 0\) \* 14px\)/);
});

test('the drawings follow the preset colours', {skip}, async () => fixture(async page => {
  const colours = () => page.evaluate(() => ({
    media: document.querySelector('[data-value="expanded"] .bzf-drawn-pv-folder').style.getPropertyValue('--bzf-colour'),
    work: document.querySelector('[data-value="corner"] .bzf-drawn-st').style.getPropertyValue('--bzf-colour')}));
  assert.deepEqual(await colours(), {media: '#9b79ea', work: '#e76565'});
  await page.evaluate(() => { drawn.set('better-zen-folders.preset-colour-7', '#123456'); drawn.set('better-zen-folders.preset-colour-1', '#00aa00'); });
  assert.deepEqual(await colours(), {media: '#123456', work: '#00aa00'});
}));

test('a choice change only moves the mark; a preset colour change redraws', {skip}, async () => fixture(async page => {
  await page.evaluate(() => { window.art = document.querySelector('[data-value="expanded"] .bzf-drawn-art'); });
  await page.getByRole('radio', {name: 'All Closed'}).click();
  assert.equal(await page.evaluate(() => document.querySelector('[data-value="expanded"] .bzf-drawn-art') === art), true);
  await page.evaluate(() => drawn.set('better-zen-folders.preset-colour-7', '#123456'));
  assert.equal(await page.evaluate(() => document.querySelector('[data-value="expanded"] .bzf-drawn-art') === art), false);
  assert.deepEqual((await state(page))[1].choices.map(c => c.checked), ['false', 'false', 'true', 'false']);
}));

test('in high contrast (forced colours) both Sticky markers stay visible', {skip}, async () => fixture(async page => {
  await page.emulateMedia({forcedColors: 'active'});
  const colours = await page.evaluate(() => {
    const css = sel => getComputedStyle(document.querySelector(sel));
    const box = css('[data-value="corner"] .bzf-drawn-st');
    return {page: box.backgroundColor, text: box.color,
      line: css('[data-value="underline"] .bzf-drawn-st-line').backgroundColor,
      under: css('.bzf-drawn-st-under').backgroundColor, ear: css('.bzf-drawn-st-ear').backgroundColor,
      chosen: css('[data-value="underline"]').borderTopColor, other: css('[data-value="corner"]').borderTopColor};
  });
  assert.notEqual(colours.text, colours.page, JSON.stringify(colours));
  for (const marker of ['line', 'under', 'ear']) assert.equal(colours[marker], colours.text, `${marker}: ${JSON.stringify(colours)}`);
  // The chosen one's outline is the system highlight colour, unlike the others'.
  assert.notEqual(colours.chosen, colours.other, JSON.stringify(colours));
}));

test('Sine replacing only the dropdown in a row: the new dropdown is hidden, and shown again on unload', {skip}, async () => fixture(async page => {
  // Keyboard focus on a choice survives the rebuild.
  await page.getByRole('radio', {name: 'All Open'}).focus();
  const focusedBefore = await page.evaluate(() => document.activeElement.dataset.value);
  await page.evaluate(async () => {
    const old = document.querySelector('#better-zen-folders-preview-subfolders > menulist');
    const fresh = old.cloneNode(true); fresh.style.display = ''; fresh.removeAttribute('data-bzf-drawn-display');
    old.replaceWith(fresh); await new Promise(r => setTimeout(r, 50));
  });
  const row = () => page.evaluate(() => {
    const row = document.getElementById('better-zen-folders-preview-subfolders');
    return {groups: row.querySelectorAll(':scope > .bzf-drawn').length, lists: [...row.querySelectorAll(':scope > menulist')].map(m => m.style.display)};
  });
  assert.deepEqual(await row(), {groups: 1, lists: ['none']});
  assert.deepEqual(await page.evaluate(() => [document.activeElement.dataset.value, document.activeElement.isConnected]), [focusedBefore, true]);
  await page.getByRole('radio', {name: 'Not Shown'}).click();
  assert.equal(await page.evaluate(() => drawn.prefs.get('previewSubfolders')), 'hide');
  await page.evaluate(() => drawn.release());
  assert.deepEqual(await row(), {groups: 0, lists: ['']});
  assert.equal(await page.evaluate(() => document.querySelector('#better-zen-folders-preview-subfolders > menulist').hasAttribute('data-bzf-drawn-display')), false);
}));

test('Sine rebuilding a row gets one new control; a copy left by an earlier load is replaced', {skip}, async () => fixture(async page => {
  const counts = () => page.evaluate(() => ({groups: document.querySelectorAll('.bzf-drawn').length,
    sheets: document.querySelectorAll('#bzf-drawn-style').length,
    perRow: [...document.querySelectorAll('hbox')].map(r => r.querySelectorAll(':scope > .bzf-drawn').length)}));
  await page.evaluate(async () => {
    const old = document.getElementById('better-zen-folders-sticky-marker');
    const fresh = old.cloneNode(true); fresh.querySelector('.bzf-drawn').remove(); fresh.querySelector('menulist').style.display = '';
    old.replaceWith(fresh); await new Promise(r => setTimeout(r, 50));
  });
  assert.deepEqual(await counts(), {groups: 2, sheets: 1, perRow: [1, 1]});
  // A second copy of the script (Sine #790) that never ran its predecessor's cleanup.
  await page.evaluate(() => { window.second = drawn.api.installDrawnChoicesUi(drawn.host, drawn.prefs); });
  assert.deepEqual(await counts(), {groups: 2, sheets: 1, perRow: [1, 1]});
  await page.evaluate(() => { second(); });
  assert.deepEqual(await counts(), {groups: 0, sheets: 0, perRow: [0, 0]});
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('menulist')].map(m => [m.style.display, m.hasAttribute('data-bzf-drawn-display')])), [['', false], ['', false]]);
  // Neither copy is still watching: a row Sine adds afterwards stays a plain dropdown.
  await page.evaluate(async () => {
    const row = document.getElementById('better-zen-folders-sticky-marker');
    row.replaceWith(row.cloneNode(true)); await new Promise(r => setTimeout(r, 50));
  });
  assert.deepEqual(await counts(), {groups: 0, sheets: 0, perRow: [0, 0]});
}));

test('a first drawing that fails part-way leaves nothing of that copy watching the page', {skip}, async () => fixture(async page => {
  const result = await page.evaluate(async () => {
    drawn.release();
    // The settings-row lookup fails once, after the observer has started.
    const lookup = document.getElementById; let fail = true;
    document.getElementById = function (id) { if (fail && id.startsWith('better-zen-folders-')) { fail = false; throw new Error('lookup failed'); } return lookup.call(this, id); };
    let threw = false;
    try { drawn.api.installDrawnChoicesUi(drawn.host, drawn.prefs); } catch { threw = true; }
    document.getElementById = lookup;
    const row = document.getElementById('better-zen-folders-sticky-marker');
    row.replaceWith(row.cloneNode(true)); await new Promise(r => setTimeout(r, 50));
    return {threw, groups: document.querySelectorAll('.bzf-drawn').length, sheets: document.querySelectorAll('#bzf-drawn-style').length,
      global: typeof drawn.host.__betterZenFoldersDrawnRelease};
  });
  assert.deepEqual(result, {threw: true, groups: 0, sheets: 0, global: 'undefined'});
}));

test('unloading removes the drawings and shows the dropdowns again', {skip}, async () => fixture(async page => {
  await page.evaluate(() => drawn.release());
  const after = await page.evaluate(() => ({groups: document.querySelectorAll('.bzf-drawn').length,
    sheets: document.querySelectorAll('#bzf-drawn-style').length,
    dropdowns: [...document.querySelectorAll('menulist')].map(m => m.style.display)}));
  assert.deepEqual(after, {groups: 0, sheets: 0, dropdowns: ['', '']});
  // After unload a change no longer touches the page.
  await page.evaluate(() => drawn.set('better-zen-folders.sticky-marker', 'corner'));
  assert.equal(await page.locator('.bzf-drawn').count(), 0);
}));

test('when drawing fails, the dropdown stays and still works', {skip}, async () => fixture(async page => {
  const result = await page.evaluate(() => ({groups: document.querySelectorAll('.bzf-drawn').length,
    dropdowns: [...document.querySelectorAll('menulist')].map(m => m.style.display), warnings: drawn.warnings}));
  assert.deepEqual(result.groups, 0);
  assert.deepEqual(result.dropdowns, ['', '']);
  assert.ok(result.warnings.every(w => /drawn choices not shown/.test(w)) && result.warnings.length === 2, JSON.stringify(result.warnings));
}, {failPalette: true}));

test('the choices match the settings file', async () => {
  const prefs = JSON.parse(await readFile(new URL('../preferences.json', import.meta.url), 'utf8'));
  for (const [name, property] of [['previewSubfolders', 'better-zen-folders.preview-subfolders'], ['stickyMarker', 'better-zen-folders.sticky-marker']]) {
    const entry = prefs.find(p => p.property === property);
    assert.deepEqual(api.DRAWN_CHOICES[name].map(([v, l]) => [v, l]), entry.options.map(o => [o.value, o.label]));
  }
});

// Two copies of the script loaded in the same settings window (Sine #790), each through
// the script's own entry point, then the window's unload. Every observer and listener
// either copy added must be gone, so a settings row Sine adds afterwards is untouched.
test('two copies loaded through the entry point leave nothing running after cleanup', {skip}, async () => {
  const browser = await createRequire(import.meta.url)(modulePath).chromium.launch({headless:true});
  try {
    const page = await browser.newPage({viewport:{width:900, height:900}});
    await page.setContent(`<html><style>hbox { display:flex; } body { margin:8px; font: 14px sans-serif; }</style><style>${sineCss}</style>${ROWS}</html>`);
    const result = await page.evaluate(async source => {
      // Count what is listening: document listeners and mutation observers.
      const listening = new Set(), watching = new Set();
      const key = (type, listener, options) => `${type}|${typeof options === 'boolean' ? options : !!options?.capture}|${listeners.indexOf(listener) < 0 ? listeners.push(listener) - 1 : listeners.indexOf(listener)}`;
      const listeners = [];
      const add = document.addEventListener.bind(document), remove = document.removeEventListener.bind(document);
      document.addEventListener = (type, listener, options) => { listening.add(key(type, listener, options)); add(type, listener, options); };
      document.removeEventListener = (type, listener, options) => { listening.delete(key(type, listener, options)); remove(type, listener, options); };
      class CountedObserver extends MutationObserver {
        observe(...args) { watching.add(this); return super.observe(...args); }
        disconnect() { watching.delete(this); return super.disconnect(); }
      }
      const stored = new Map(), prefObservers = new Set(), writes = [];
      const notify = key => [...prefObservers].forEach(o => o.observe(null, 'nsPref:changed', key));
      const type = key => !stored.has(key) ? 0 : typeof stored.get(key) === 'string' ? 32 : typeof stored.get(key) === 'number' ? 64 : 128;
      const set = (key, value) => { stored.set(key, value); writes.push([key, value]); notify(key); };
      const prefs = {PREF_INVALID:0, PREF_STRING:32, PREF_INT:64, PREF_BOOL:128,
        getPrefType:type, prefHasUserValue:key => stored.has(key),
        getStringPref:key => stored.get(key), getIntPref:key => stored.get(key), getBoolPref:key => stored.get(key),
        setStringPref:set, setIntPref:set, setBoolPref:set, clearUserPref:key => { stored.delete(key); notify(key); },
        addObserver:(_, o) => prefObservers.add(o), removeObserver:(_, o) => prefObservers.delete(o)};
      const unloads = [], warnings = [];
      const host = {document, location:{href:'about:preferences#sineMods'}, MutationObserver:CountedObserver,
        getComputedStyle:el => getComputedStyle(el), Services:{prefs}, addUnloadListener:f => unloads.push(f),
        console:{warn:(...a) => warnings.push(a.map(String).join(' '))}};
      const load = async () => { const url = URL.createObjectURL(new Blob([source], {type:'text/javascript'})); try { return await import(url); } finally { URL.revokeObjectURL(url); } };
      const first = await load(), second = await load();
      first.bootstrapSettingsWindow(host);
      const onlyFirst = watching.size;
      second.bootstrapSettingsWindow(host);
      const groups = () => document.querySelectorAll('.bzf-drawn').length;
      const loaded = {groups: groups(), sheets: document.querySelectorAll('#bzf-drawn-style').length, observers: watching.size === onlyFirst && onlyFirst > 0, prefObservers: prefObservers.size};
      document.querySelector('[role=radio][aria-label="Folded Corner"]').click();
      const clicked = writes.filter(([key]) => key.endsWith('.sticky-marker'));
      for (const unload of unloads) unload();
      const unloaded = {groups: groups(), sheets: document.querySelectorAll('#bzf-drawn-style').length, observers: watching.size,
        listeners: listening.size, prefObservers: prefObservers.size, dropdowns: [...document.querySelectorAll('menulist')].map(m => m.style.display)};
      // Sine adds a row, and replaces a dropdown, after the cleanup.
      const main = document.querySelector('main');
      const row = document.getElementById('better-zen-folders-sticky-marker').cloneNode(true);
      row.id = 'better-zen-folders-preview-subfolders-copy';
      const html = row.outerHTML;
      main.append(row);
      const list = document.querySelector('#better-zen-folders-preview-subfolders > menulist');
      list.replaceWith(list.cloneNode(true));
      await new Promise(r => setTimeout(r, 50));
      return {loaded, clicked, unloaded, after: {groups: groups(), sheets: document.querySelectorAll('#bzf-drawn-style').length, rowUntouched: row.outerHTML === html}, warnings};
    }, source);
    // The second copy cleaned up the first: as many observers as one copy, one preferences listener.
    assert.deepEqual(result.loaded, {groups: 2, sheets: 1, observers: true, prefObservers: 1});
    assert.deepEqual(result.clicked, [['better-zen-folders.sticky-marker', 'corner']]);
    assert.deepEqual(result.unloaded, {groups: 0, sheets: 0, observers: 0, listeners: 0, prefObservers: 0, dropdowns: ['', '']});
    assert.deepEqual(result.after, {groups: 0, sheets: 0, rowUntouched: true});
    assert.deepEqual(result.warnings, []);
  } finally { await browser.close(); }
});

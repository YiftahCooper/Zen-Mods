// Preset Colours in the settings window (0.3.35): one row of the eight Folder
// Colour… swatches, drawn after Use Space Colour, replacing the Customise switch
// and eight Swatch text rows.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';

const modulePath = process.env.BZF_PLAYWRIGHT_MODULE;
const skip = modulePath ? false : 'requires isolated Chromium';
const source = await readFile(new URL('../scripts/better-zen-folders.uc.mjs', import.meta.url), 'utf8');
const sineCss = await readFile(new URL('../fixtures/sine/settings.css', import.meta.url), 'utf8');
const defaults = ['#e76565', '#ef8f4b', '#e3bd41', '#51c67c', '#3ebcd2', '#5f95eb', '#9b79ea', '#e46da9'];

async function fixture(run, {picker = true} = {}) {
  const browser = await createRequire(import.meta.url)(modulePath).chromium.launch({headless:true});
  try {
    const page = await browser.newPage({viewport:{width:900, height:700}});
    await page.setContent(`<style>
      /* Chromium has no XUL UA sheet: supply only its box display behavior. */
      hbox { display:flex; } vbox { display:block; }
      body { margin:8px; font: 14px sans-serif; } * { box-sizing:border-box; }
    </style><style>${sineCss}</style><main class="sineItemPreferenceDialogContent">
      <vbox><hr><label class="separator-label">Folder Colours</label></vbox>
      <hbox id="better-zen-folders-use-space-colour" class="sineItemPreferenceCheckbox"><input type="checkbox"><label class="sineItemPreferenceLabel">Uncoloured Folders Use the Space Colour</label></hbox>
      <vbox id="next-separator"><hr><label class="separator-label">Folder Preview</label></vbox>
    </main>`);
    await page.evaluate(async ({source, picker}) => {
      const url = URL.createObjectURL(new Blob([source], {type:'text/javascript'}));
      const api = await import(url); URL.revokeObjectURL(url);
      const stored = new Map(), writes = [], callbacks = [], titles = [];
      const prefsService = {
        setStringPref:(key, value) => { stored.set(key, value); writes.push([key, value]); prefs.observe(null, 'nsPref:changed', key); },
        clearUserPref:key => { stored.delete(key); writes.push([key, null]); prefs.observe(null, 'nsPref:changed', key); },
      };
      const adapters = {
        prefTypes:{invalid:0, string:32, number:64, boolean:128},
        getPrefType:key => stored.has(key) ? 32 : 0, read:(_, key) => stored.get(key), hasUserValue:key => stored.has(key),
        write:(_, key, value) => stored.set(key, value), clearUserPref:key => stored.delete(key),
        addObserver(){}, removeObserver(){}, warn(message){ throw new Error(message); },
      };
      const prefs = new api.BetterZenFoldersPreferences(adapters); prefs.start();
      const host = {document, MutationObserver, browsingContext:{}, Services:{prefs:prefsService}, console};
      if (picker) Object.assign(host, {Ci:{nsIColorPicker:{}}, Cc:{'@mozilla.org/colorpicker;1':{createInstance:() => ({
        init(_, title){ titles.push(title); }, open:cb => callbacks.push(cb)})}}});
      else host.Services.prompt = {prompt:(_, title, text, value) => { titles.push(title); value.value = '#00AA00'; return true; }};
      window.palette = {writes, callbacks, titles, stored, prefs, release:api.installPresetColoursUi(host, prefs), api};
    }, {source, picker});
    await run(page);
  } finally { await browser.close(); }
}

test('one Preset Colours row follows Use Space Colour, with eight round swatches in the default colours', {skip}, async () => fixture(async page => {
  const result = await page.evaluate(() => {
    const row = document.getElementById(palette.api.PRESET_COLOURS_ROW_ID);
    const swatches = [...row.querySelectorAll('.bzf-preset-swatch')];
    return {after:row.previousElementSibling.id, before:row.nextElementSibling.id,
      label:row.querySelector('.sineItemPreferenceLabel').innerText.split('\n')[0],
      colours:swatches.map(s => s.dataset.colour), round:swatches.map(s => getComputedStyle(s).borderRadius),
      sizes:swatches.map(s => Math.round(s.getBoundingClientRect().width)),
      resets:[...row.querySelectorAll('.bzf-preset-reset')].map(r => r.hidden),
      names:swatches.map(s => s.getAttribute('aria-label'))};
  });
  assert.equal(result.after, 'better-zen-folders-use-space-colour');
  assert.equal(result.before, 'next-separator');
  assert.equal(result.label, 'Preset Colours');
  assert.deepEqual(result.colours, defaults);
  assert.ok(result.round.every(r => r === '50%'));
  // The same size as in Folder Colour…: 1.75em, at least 24px.
  assert.ok(result.sizes.every(w => w === 25 || w === 24), JSON.stringify(result.sizes));
  assert.ok(result.resets.every(Boolean));
  assert.equal(result.names[0], 'Preset colour 1, Red. Change');
}));

test('choosing a colour saves it; Reset puts the default back; a late picker answer is ignored', {skip}, async () => fixture(async page => {
  await page.getByRole('button', {name:'Preset colour 4, Green. Change'}).click();
  await page.evaluate(() => palette.callbacks.at(-1).done('#AADDBB'));
  let state = await page.evaluate(() => ({writes:palette.writes, swatch:document.querySelectorAll('.bzf-preset-swatch')[3].dataset.colour,
    reset:document.querySelectorAll('.bzf-preset-reset')[3].hidden, title:palette.titles.at(-1)}));
  assert.deepEqual(state, {writes:[['better-zen-folders.preset-colour-4', '#aaddbb']], swatch:'#aaddbb', reset:false, title:'Preset colour 4'});
  // Open the picker again, reset meanwhile: the picker's answer must not win.
  await page.getByRole('button', {name:/Preset colour 4/}).click();
  await page.locator('.bzf-preset-reset').nth(3).focus();
  await page.keyboard.press('Enter');
  await page.evaluate(() => palette.callbacks.at(-1).done('#123456'));
  state = await page.evaluate(() => ({writes:palette.writes, swatch:document.querySelectorAll('.bzf-preset-swatch')[3].dataset.colour,
    reset:document.querySelectorAll('.bzf-preset-reset')[3].hidden, focus:document.activeElement.className}));
  assert.deepEqual(state, {writes:[['better-zen-folders.preset-colour-4', '#aaddbb'], ['better-zen-folders.preset-colour-4', null]],
    swatch:'#51c67c', reset:true, focus:'bzf-preset-swatch'});
  // Cancelling the picker, or choosing the same colour, writes nothing.
  await page.getByRole('button', {name:/Preset colour 2/}).click();
  await page.evaluate(() => { palette.callbacks.at(-1).done(''); });
  await page.getByRole('button', {name:/Preset colour 2/}).click();
  await page.evaluate(() => { palette.callbacks.at(-1).done('#ef8f4b'); });
  assert.equal(await page.evaluate(() => palette.writes.length), 2);
}));

test('a change made elsewhere (about:config, another window) shows at once', {skip}, async () => fixture(async page => {
  const result = await page.evaluate(() => {
    palette.stored.set('better-zen-folders.preset-colour-8', '#010203');
    palette.prefs.observe(null, 'nsPref:changed', 'better-zen-folders.preset-colour-8');
    const swatch = document.querySelectorAll('.bzf-preset-swatch')[7];
    return {colour:swatch.dataset.colour, bg:getComputedStyle(swatch).backgroundColor,
      reset:document.querySelectorAll('.bzf-preset-reset')[7].hidden, title:swatch.title};
  });
  assert.deepEqual(result, {colour:'#010203', bg:'rgb(1, 2, 3)', reset:false, title:'#010203: click to change'});
}));

test('without the system colour picker, a typed colour code is accepted', {skip}, async () => fixture(async page => {
  await page.getByRole('button', {name:/Preset colour 1/}).click();
  assert.deepEqual(await page.evaluate(() => palette.writes), [['better-zen-folders.preset-colour-1', '#00aa00']]);
}, {picker:false}));

test('a picker answer that arrives after Sine rebuilt the row is dropped', {skip}, async () => fixture(async page => {
  await page.getByRole('button', {name:/Preset colour 4/}).click();
  const result = await page.evaluate(async () => {
    const main = document.querySelector('main'), anchor = document.getElementById('better-zen-folders-use-space-colour');
    const copy = anchor.cloneNode(true); anchor.remove(); main.prepend(copy);
    await new Promise(r => setTimeout(r, 0));
    palette.callbacks.at(-1).done('#123456');
    return {writes:palette.writes.length, colour:document.querySelectorAll('.bzf-preset-swatch')[3].dataset.colour};
  });
  assert.deepEqual(result, {writes:0, colour:'#51c67c'});
  // A picker opened on the new row still works.
  await page.getByRole('button', {name:/Preset colour 4/}).click();
  await page.evaluate(() => palette.callbacks.at(-1).done('#123456'));
  assert.deepEqual(await page.evaluate(() => palette.writes), [['better-zen-folders.preset-colour-4', '#123456']]);
}));

test('the row comes back when Sine rebuilds the page, fits a narrow window, and is removed cleanly', {skip}, async () => fixture(async page => {
  const rebuilt = await page.evaluate(async () => {
    const main = document.querySelector('main'), anchor = document.getElementById('better-zen-folders-use-space-colour');
    const copy = anchor.cloneNode(true); anchor.remove(); main.prepend(copy);
    await new Promise(r => setTimeout(r, 0));
    const rows = document.querySelectorAll('#' + palette.api.PRESET_COLOURS_ROW_ID);
    return {count:rows.length, after:rows[0]?.previousElementSibling === copy};
  });
  assert.deepEqual(rebuilt, {count:1, after:true});
  await page.setViewportSize({width:260, height:700});
  const narrow = await page.evaluate(() => {
    const row = document.getElementById(palette.api.PRESET_COLOURS_ROW_ID);
    return {overflow:row.scrollWidth > row.clientWidth + 1,
      inside:[...row.querySelectorAll('.bzf-preset-swatch')].every(s => s.getBoundingClientRect().right <= row.getBoundingClientRect().right + 1)};
  });
  assert.deepEqual(narrow, {overflow:false, inside:true});
  const cleaned = await page.evaluate(() => {
    palette.release(); palette.release();
    return {rows:document.querySelectorAll('#' + palette.api.PRESET_COLOURS_ROW_ID).length,
      subscribers:[...palette.prefs.subscribers.values()].reduce((n, set) => n + set.size, 0)};
  });
  assert.deepEqual(cleaned, {rows:0, subscribers:0});
}));

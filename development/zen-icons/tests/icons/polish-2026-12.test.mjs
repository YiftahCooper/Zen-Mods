import test from 'node:test';
import assert from 'node:assert/strict';
import { createIconRecord, groupIconRecords, searchIconRecords } from '../../src/zen/common/emojis/ZenIconRegistry.mjs';
import { createPickerModel } from '../../src/zen-icons-sine/picker-model.mjs';
import { Element, fixture, tick } from './runtime-fixture.mjs';

const record = (id, provider, name, categories, extra = {}) => createIconRecord({
  id, provider, name, categories,
  source: provider === 'emoji' ? extra.source : `chrome://${id}.svg`,
  kind: provider === 'emoji' ? 'emoji' : 'svg', ...extra,
});

test('loading the script twice in one window keeps one picker (Sine #790)', async () => {
  const f = await fixture(); await tick();
  const second = f.mod.namespace.initializeZenIcons(f.browser); await tick();
  try {
    const tab = new Element('tab'); const icon = new Element('image'); tab.append(icon); f.document.documentElement.append(tab);
    f.browser.gZenEmojiPicker.open(icon, {emojiAsSVG: true});
    assert.equal(f.document.querySelectorAll('.zen-icons-search').length, 1);
    assert.equal(f.document.querySelectorAll('.zen-icons-filter-menu').length, 1);
    assert.equal(f.panel.getAttribute('zen-icons-enhanced'), 'true');
    // Sine later runs the first copy's unload too; it must not undo the second copy.
    f.dispose();
    assert.equal(f.panel.getAttribute('zen-icons-enhanced'), 'true');
  } finally { second(); }
  assert.equal(f.panel.getAttribute('zen-icons-enhanced'), null);
});

test('a second load while the picker is open closes it, and the next opening works', async () => {
  const f = await fixture(); await tick();
  const tab = new Element('tab'); const icon = new Element('image'); tab.append(icon); f.document.documentElement.append(tab);
  f.browser.gZenEmojiPicker.open(icon, {emojiAsSVG: true});
  assert.equal(f.document.querySelectorAll('.zen-icons-search').length, 1);
  const second = f.mod.namespace.initializeZenIcons(f.browser); await tick();
  try {
    assert.equal(f.panel.state, 'closed', 'the old copy closes the picker it was showing');
    assert.equal(f.document.querySelectorAll('.zen-icons-search').length, 0);
    f.browser.gZenEmojiPicker.open(icon, {emojiAsSVG: true});
    assert.equal(f.document.querySelectorAll('.zen-icons-search').length, 1, 'reopening shows the new copy');
    f.dispose();
    assert.equal(f.document.querySelectorAll('.zen-icons-search').length, 1, 'the old unload leaves it alone');
  } finally { second(); }
});

test('a search with no matches says so instead of showing an empty list', async () => {
  const f = await fixture({emojis: [{emoji: '🐶', name: 'Dog', tags: ['dog'], category: 'Animals'}]}); await tick();
  try {
    const tab = new Element('tab'); const icon = new Element('image'); tab.append(icon); f.document.documentElement.append(tab);
    f.browser.gZenEmojiPicker.open(icon, {emojiAsSVG: true});
    const search = f.document.querySelector('.zen-icons-search');
    assert.equal(f.document.querySelector('.zen-icons-empty'), null);
    search.value = 'חתול'; search.fire('input');
    const empty = f.document.querySelector('.zen-icons-empty');
    assert.ok(empty, 'an empty search must explain itself');
    assert.equal(empty.getAttribute('role'), 'status');
    assert.match(empty.querySelector('.zen-icons-empty-hint').textContent, /English/);
    assert.ok(f.document.querySelector('.zen-icons-default-choice'), 'Default stays available');
  } finally { f.dispose(); }
});

test('typing or pasting an emoji finds that emoji', () => {
  const records = [
    record('cat', 'emoji', 'cat', ['Animals'], {source: '🐈️'}),
    record('catface', 'emoji', 'cat face', ['Animals'], {source: '🐱'}),
    record('heart', 'emoji', 'red heart', ['Symbols'], {source: '❤️'}),
    record('star', 'lucide', 'Star', ['Shapes']),
  ];
  assert.deepEqual(searchIconRecords(records, '🐱').map(r => r.id), ['emoji:catface']);
  assert.deepEqual(searchIconRecords(records, '❤').map(r => r.id), ['emoji:heart'], 'variation selector is ignored');
  assert.deepEqual(searchIconRecords(records, '🦄').map(r => r.id), []);
  assert.equal(searchIconRecords(records, '  ').length, records.length, 'blank still shows everything');
});

test('keycaps, flags and joined emoji are searched as emoji, not as text', () => {
  const records = [
    record('one', 'emoji', 'keycap: 1', ['Symbols'], {source: '1\uFE0F\u20E3'}),
    record('thumbs', 'emoji', 'thumbs up', ['People'], {source: '👍', tags: ['1', '+1']}),
    record('flag', 'emoji', 'flag: Israel', ['Flags'], {source: '🇮🇱'}),
    record('family', 'emoji', 'family: man, woman, girl', ['People'], {source: '👨\u200D👩\u200D👧'}),
    record('woman', 'emoji', 'woman', ['People'], {source: '👩'}),
    record('digit', 'lucide', 'Square 1', ['Text']),
  ];
  assert.deepEqual(searchIconRecords(records, '1\uFE0F\u20E3').map(r => r.id), ['emoji:one']);
  assert.deepEqual(searchIconRecords(records, '1\u20E3').map(r => r.id), ['emoji:one'], 'without the selector too');
  assert.deepEqual(searchIconRecords(records, '🇮🇱').map(r => r.id), ['emoji:flag']);
  assert.deepEqual(searchIconRecords(records, '👨\u200D👩\u200D👧').map(r => r.id), ['emoji:family']);
  assert.deepEqual(searchIconRecords(records, '👩').map(r => r.id), ['emoji:woman', 'emoji:family'], 'exact first');
  assert.deepEqual(searchIconRecords(records, '🇮🇱 👩').map(r => r.id), ['emoji:flag', 'emoji:woman', 'emoji:family']);
  assert.deepEqual(searchIconRecords(records, '👍\u{1F3FD}').map(r => r.id), ['emoji:thumbs'], 'skin tone ignored');
  assert.ok(searchIconRecords(records, '1').some(r => r.id === 'lucide:digit'), 'a plain digit is still a text search');
});

test('a lone variation selector or joiner finds nothing instead of everything', () => {
  const records = [
    record('heart', 'emoji', 'red heart', ['Symbols'], {source: '❤️'}),
    record('family', 'emoji', 'family: man, woman, girl', ['People'], {source: '👨\u200D👩\u200D👧'}),
    record('star', 'lucide', 'Star', ['Shapes']),
  ];
  for (const query of ['\uFE0F', '\uFE0E', '\u200D', ' \uFE0F ', '\u{1F3FD}', '+']) {
    assert.deepEqual(searchIconRecords(records, query), [], JSON.stringify(query));
  }
});

test('a very long paste is searched quickly, each word once', () => {
  const words = ['dog', 'cat', 'star', 'heart', 'book', 'tree', 'sun', 'moon'];
  const records = Array.from({length: 2000}, (_, i) =>
    record(`r${i}`, 'lucide', `${words[i % words.length]} thing ${i}`, ['Other'], {tags: [`tag${i}`]}));
  const same = Array(4096).fill('nothingmatcheshere').join(' ');
  const distinct = Array.from({length: 4096}, (_, i) => `word${i}`).join(' ');
  for (const query of [same, distinct]) {
    const start = performance.now();
    const found = searchIconRecords(records, query);
    assert.ok(performance.now() - start < 250, 'search took too long');
    assert.ok(Array.isArray(found));
  }
  assert.equal(searchIconRecords(records, 'dog dog dog dog')[0].name, searchIconRecords(records, 'dog')[0].name);
});

test('while searching, the category holding the closest match comes first', () => {
  const records = [
    record('sparkles', 'emoji', 'sparkles', ['Activities'], {source: '✨', tags: ['star']}),
    record('pisces', 'lucide', 'Zodiac Pisces', ['Animals'], {tags: ['star sign']}),
    record('starx', 'lucide', 'Star X', ['Design']),
    record('star', 'lucide', 'Star', ['Shapes']),
  ];
  const searched = groupIconRecords(records, {query: 'star'});
  assert.equal(searched[0].category, 'Shapes');
  assert.equal(searched[0].records[0].id, 'lucide:star');
  const browsing = groupIconRecords(records, {query: ''});
  assert.deepEqual(browsing.map(g => g.category), ['Activities', 'Animals', 'Design', 'Shapes']);
  const model = createPickerModel(records, {defaultKind: 'tab'});
  model.setQuery('star');
  assert.equal(model.snapshot().groups[0].category, 'Shapes');
});

test('an icon named exactly what was typed ranks above icons only tagged with it', () => {
  const records = [
    record('struck', 'emoji', 'star-struck', ['Smileys'], {source: '🤩', aliases: ['star']}),
    record('star', 'emoji', 'star', ['Travel'], {source: '⭐', aliases: ['stars']}),
  ];
  assert.equal(searchIconRecords(records, 'star')[0].id, 'emoji:star');
  assert.equal(groupIconRecords(records, {query: 'star'})[0].category, 'Travel');
});

for (const [innerWidth, expected] of [[140, '124'], [1000, '240']]) {
  test(`an unmeasurable (0 px) sidebar in a ${innerWidth} px window gives ${expected} px, not an earlier width`, async () => {
    const f = await fixture(); await tick();
    try {
      const toolbox = new Element('toolbox'); toolbox.id = 'navigator-toolbox';
      toolbox.getBoundingClientRect = () => ({width: 0});
      f.document.documentElement.append(toolbox);
      const tab = new Element('tab'); const icon = new Element('image'); tab.append(icon); toolbox.append(tab);
      // A width left from an earlier opening with a wide sidebar.
      f.panel.setAttribute('width', '400');
      f.panel.style.setProperty('--zen-icons-picker-width', '400px');
      f.browser.innerWidth = innerWidth;
      f.browser.gZenEmojiPicker.open(icon, {emojiAsSVG: true});
      assert.equal(f.panel.getAttribute('width'), expected);
    } finally { f.dispose(); }
  });
}

for (const [sidebar, expected] of [[60, '240'], [320, '320']]) {
  test(`a ${sidebar} px sidebar gives a ${expected} px picker (never squeezed)`, async () => {
    const f = await fixture(); await tick();
    try {
      const toolbox = new Element('toolbox'); toolbox.id = 'navigator-toolbox';
      toolbox.getBoundingClientRect = () => ({width: sidebar});
      f.document.documentElement.append(toolbox);
      const tab = new Element('tab'); const icon = new Element('image'); tab.append(icon); toolbox.append(tab);
      f.browser.gZenEmojiPicker.open(icon, {emojiAsSVG: true});
      assert.equal(f.panel.getAttribute('width'), expected);
    } finally { f.dispose(); }
  });
}

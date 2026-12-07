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

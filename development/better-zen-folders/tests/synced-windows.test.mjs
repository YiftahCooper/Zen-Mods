// Which windows count as this window's synced copies (0.3.39, round 7).
// Until 0.3.38 the list required __SSi, which Zen 1.25 windows don't have, so it only
// ever held this window. It now follows Zen 1.25's own ZenWindowSync: windows from
// BrowserWindowTracker.orderedWindows that SessionStore tracks (getWindowId), not
// closed or closing, not private or unsynced, sharing this window's sync owner. This
// window must pass the same checks before any peer is admitted. Zen's
// setPinnedInitialState writes every such window whatever zen.window-sync.enabled says,
// so the pref plays no part, and the saved address is written only when the mod's
// copies are exactly the ones Zen would write (review fixes). Native proof:
// tools/windows_native.py.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../scripts/better-zen-folders.uc.mjs';

function makeWindow(name, owner, extra = {}) {
  const tab = {id: 'tab-1', localName: 'tab', name};
  const win = {name, closed: false, sessionWindowId: name, gZenWindowSync: owner,
    gZenWorkspaces: {allStoredTabs: [tab], privateWindowOrDisabled: false}, document: {getElementById: () => null}, ...extra};
  tab.ownerDocument = win.document;
  return {win, tab};
}

function world({prefs = {}} = {}) {
  const owner = {setPinnedInitialState() {}};
  const here = makeWindow('here', owner), other = makeWindow('other', owner);
  const host = here.win;
  Object.assign(host, {
    gZenStartup: {promiseInitialized: Promise.resolve()},
    Services: {prefs: {getBoolPref: (name, fallback) => name in prefs ? prefs[name] : fallback}},
    SessionStore: {getWindowId: win => win.sessionWindowId ?? null, getCustomTabValue: () => '', setCustomTabValue() {}},
    BrowserWindowTracker: {orderedWindows: [other.win, host]},
    console: {error() {}},
  });
  return {host, here, other, owner};
}

const names = (host, tab) => api.createBrowserFolderPinAdapters(host).getIntentTargets(tab).map(t => t.name);

test('a synced window Zen tracks is listed after this one', () => {
  const w = world();
  assert.deepEqual(names(w.host, w.here.tab), ['here', 'other']);
});

test('windows Zen does not write are left out, as in ZenWindowSync', () => {
  const cases = {
    'no SessionStore window id': win => { win.sessionWindowId = null; },
    closed: win => { win.closed = true; },
    'closing (Zen moves its tabs away)': win => { win._zenClosingWindow = true; },
    'private or unsynced': win => { win.gZenWorkspaces.privateWindowOrDisabled = true; },
    'no workspaces': win => { delete win.gZenWorkspaces.privateWindowOrDisabled; },
    'another sync owner': win => { win.gZenWindowSync = {}; },
  };
  for (const [label, change] of Object.entries(cases)) {
    const w = world();
    change(w.other.win);
    assert.deepEqual(names(w.host, w.here.tab), ['here'], label);
  }
});

// Each way this window, or Zen's pieces, can fail, with a healthy peer present.
const ORIGIN_FAILURES = {
  'this window private or unsynced': w => { w.host.gZenWorkspaces.privateWindowOrDisabled = true; },
  'this window has no workspaces state': w => { delete w.host.gZenWorkspaces.privateWindowOrDisabled; },
  'this window closed': w => { w.host.closed = true; },
  'this window closing': w => { w.host._zenClosingWindow = true; },
  'this window has no SessionStore id': w => { w.host.sessionWindowId = null; },
  'no sync owner': w => { w.host.gZenWindowSync = null; },
  'no getWindowId': w => { delete w.host.SessionStore.getWindowId; },
  'no tracker': w => { delete w.host.BrowserWindowTracker; w.host.ChromeUtils = {importESModule: () => { throw new Error('gone'); }}; },
  'tracker throws': w => { Object.defineProperty(w.host.BrowserWindowTracker, 'orderedWindows', {get() { throw new Error('gone'); }}); },
  'getWindowId throws': w => { w.host.SessionStore.getWindowId = () => { throw new Error('gone'); }; },
};

test('this window alone when it fails a check or Zen\'s pieces are missing or throw, even with a healthy peer', () => {
  for (const [label, change] of Object.entries(ORIGIN_FAILURES)) {
    const w = world();
    change(w);
    assert.deepEqual(names(w.host, w.here.tab), ['here'], label);
  }
});

test('the sync pref plays no part, as in Zen\'s own setter: off, missing or throwing, the peer is still a copy', () => {
  const cases = {
    off: w => { w.host.Services.prefs.getBoolPref = () => false; },
    'no pref reader': w => { delete w.host.Services; },
    'pref read throws': w => { w.host.Services.prefs.getBoolPref = () => { throw new Error('gone'); }; },
  };
  for (const [label, change] of Object.entries(cases)) {
    const w = world();
    change(w);
    assert.deepEqual(names(w.host, w.here.tab), ['here', 'other'], label);
  }
});

const BASELINE = {entry: {url: 'https://example.test/new', title: 'New'}, image: null};
function setterCalls(w) {
  const calls = [];
  w.owner.setPinnedInitialState = (tab, entry, image) => {
    calls.push(tab.name);
    for (const t of [w.here.tab, w.other.tab]) t._zenPinnedInitialState = {entry, image};
  };
  return calls;
}

test('the saved address is written through Zen when the copies are exactly the ones Zen writes', () => {
  const w = world(), calls = setterCalls(w);
  api.createBrowserFolderPinAdapters(w.host).setSavedBaseline(w.here.tab, BASELINE);
  assert.deepEqual(calls, ['here']);
  assert.equal(w.other.tab._zenPinnedInitialState.entry.url, 'https://example.test/new');
});

test('the saved-address write is declined before Zen\'s setter when the copies can\'t be verified', () => {
  const cases = {
    ...ORIGIN_FAILURES,
    'a window Zen writes is not checkable (no workspaces state yet)': w => { delete w.other.win.gZenWorkspaces.privateWindowOrDisabled; },
    'a window Zen writes has another sync owner': w => { w.other.win.gZenWindowSync = {}; },
  };
  for (const [label, change] of Object.entries(cases)) {
    const w = world(), calls = setterCalls(w);
    change(w);
    const a = api.createBrowserFolderPinAdapters(w.host);
    assert.throws(() => a.setSavedBaseline(w.here.tab, BASELINE), /could not be verified/, label);
    assert.deepEqual(calls, [], label);
    assert.equal(w.other.tab._zenPinnedInitialState, undefined, label);
    assert.equal(w.here.tab._zenPinnedInitialState, undefined, label);
  }
});

test('the tracker module is imported when the window has no BrowserWindowTracker global', () => {
  const w = world();
  const tracker = w.host.BrowserWindowTracker;
  delete w.host.BrowserWindowTracker;
  const imported = [];
  w.host.ChromeUtils = {importESModule: url => { imported.push(url); return {BrowserWindowTracker: tracker}; }};
  assert.deepEqual(names(w.host, w.here.tab), ['here', 'other']);
  assert.deepEqual(imported, ['resource:///modules/BrowserWindowTracker.sys.mjs']);
});

test('the other window\'s copy is found by tab id: Pin URL saves both, a mismatch blocks, a duplicate is cleaned in both', () => {
  const w = world(), values = new Map();
  w.host.SessionStore.getCustomTabValue = (tab, key) => values.get(`${tab.name}:${key}`) ?? '';
  w.host.SessionStore.setCustomTabValue = (tab, key, value) => values.set(`${tab.name}:${key}`, value);
  const a = api.createBrowserFolderPinAdapters(w.host), store = new api.FolderPinIntentStore(a);
  store.write(w.here.tab, true);
  assert.equal(store.read(w.other.tab).explicit, true, 'the other window\'s copy holds the choice');
  assert.equal(a.getCommandBlockReason(w.here.tab), null);
  values.set(`other:${api.FOLDER_PIN_INTENT_KEY}`, JSON.stringify({schema: 1, tabId: 'tab-1', explicit: false}));
  assert.equal(a.getCommandBlockReason(w.here.tab), 'conflicting-intent');
  w.other.tab._zenPinnedInitialState = {entry: {url: 'https://example.test/'}};
  a.clearDuplicateState(w.here.tab);
  assert.equal(w.other.tab._zenPinnedInitialState, undefined);
  assert.equal(values.get(`other:${api.STICKY_TAB_KEY}`), '');
});

test('the folder rebuild treats an id used only in a synced window as taken', () => {
  const w = world();
  w.other.win.document = {getElementById: id => id === 'folder-there' ? {id} : null};
  w.host.ChromeUtils = {importESModule: () => ({})};
  const restore = api.createBrowserRestoreAdapters(w.host);
  assert.equal(restore.isIdFree('folder-there'), false);
  assert.equal(restore.isIdFree('folder-nowhere'), true);
  w.other.win.gZenWorkspaces.privateWindowOrDisabled = true;
  assert.equal(restore.isIdFree('folder-there'), true, 'an unsynced window\'s ids are not Zen\'s concern');
});

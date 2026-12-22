import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import * as api from '../scripts/better-zen-folders.uc.mjs';
import {DropNode, makeFolderEndDropFixture} from './folder-end-drop.fixture.mjs';
import {installNativeDropReplay} from './folder-end-drop.native.fixture.mjs';
import {makePreferenceFixture} from './fakes.mjs';

// Zen 1.27.1b, src/zen/folders/ZenFolders.mjs (MPL-2.0), verbatim apart from
// the private #splitOrTab name. Folder membership remains Zen's job.
const pinBody = String.raw`
  async pinTabToFolder(aTab, folder) {
    const tab = gZenGlanceManager.getTabOrGlanceParent(aTab);
    if (tab.hasAttribute("zen-essential")) {
      gZenPinnedTabManager.removeEssentials(tab, false);
    }
    const spaceId = folder.getAttribute("zen-workspace-id");
    const changesSpace = tab.getAttribute("zen-workspace-id") !== spaceId;
    if (changesSpace) {
      gZenWorkspaces.moveTabToWorkspace(tab, spaceId);
    }
    gBrowser.pinTab(tab);
    folder.addTabs([this.splitOrTab(tab)]);
    if (changesSpace) {
      gZenWorkspaces.lastSelectedWorkspaceTabs[spaceId] = tab;
      await gZenWorkspaces.changeWorkspaceWithID(spaceId);
    }
  }
  async moveTabsToFolder(tabs, folder) {
    const moved = new Set();
    for (const tab of tabs) {
      const item = this.splitOrTab(tab);
      if (!moved.has(item)) {
        moved.add(item);
        await this.pinTabToFolder(tab, folder);
      }
    }
  }
`;
const nativeSourceHashes = {
  receiver:'5e958d5a36d88f63d81d3c48d410e4158870cff653390d5bc79fd46f4fc06eee',
  tab:'0d2115030f11390303f84c962f82746f1ddbbb6332fc6ba3a0313a3d88fd22bf',
};
const reviewedNativeVersions = [
  {version:'Zen 1.22.2b', sources:nativeSourceHashes},
  JSON.parse(readFileSync(new URL('./fixtures/zen-1.22.3b-moved-tabs-identity.json', import.meta.url), 'utf8')),
  JSON.parse(readFileSync(new URL('./fixtures/zen-1.23.2b-moved-tabs-identity.json', import.meta.url), 'utf8')),
  JSON.parse(readFileSync(new URL('./fixtures/zen-1.23.3b-moved-tabs-identity.json', import.meta.url), 'utf8')),
  JSON.parse(readFileSync(new URL('./fixtures/zen-1.23.4b-moved-tabs-identity.json', import.meta.url), 'utf8')),
];
function assertReviewedNativeIdentity(hashes) {
  const identity = reviewedNativeVersions.find(({sources}) =>
    Object.keys(nativeSourceHashes).every(name => sources[name] === hashes[name]));
  assert.ok(identity,
    `native source drift requires a newly reviewed, version-matched replay: ${JSON.stringify(hashes)}`);
  return identity;
}
// MPL-2.0; https://mozilla.org/MPL/2.0/
// Verbatim installed Zen 1.22.2b / Gecko 156.0, build 20260915091052,
// source stamp e74571eead515d37edd0914739f744bcb5258c51.
// omni.ja!moz-src/browser/components/tabbrowser/Tabbrowser.sys.mjs:8030
// Whole-entry SHA-256: 5e958d5a36d88f63d81d3c48d410e4158870cff653390d5bc79fd46f4fc06eee
// Keep this replay version-matched with zen-1.22.2b-folder-drop.json.
const moveToBody = String.raw`
  moveTabTo(
    element,
    { elementIndex, tabIndex, forceUngrouped = false, metricsContext } = {}
  ) {
    if (typeof elementIndex == "number") {
      tabIndex = this.#elementIndexToTabIndex(elementIndex);
    }

    // Don't allow mixing pinned and unpinned tabs.
    if (element.pinned) {
      tabIndex = element.hasAttribute('zen-essential') ? Math.min(tabIndex, this._numZenEssentials - 1) : Math.min(Math.max(tabIndex, this._numZenEssentials), this.pinnedTabCount - 1);
    } else {
      tabIndex = Math.max(tabIndex, this.pinnedTabCount);
    }

    // Return early if the tab is already in the right spot.
    if (
      this.isTab(element) &&
      element.index == tabIndex &&
      !(element.group && forceUngrouped)
    ) {
      return;
    }

    // When asked to move a tab group label, we need to move the whole group
    // instead.
    if (this.isTabGroupLabel(element)) {
      element = element.group;
    }
    if (this.isTabGroup(element)) {
      forceUngrouped = true;
    }
    // When asked to move a tab in a splitview, move the entire wrapper instead.
    if (element.splitview) {
      element = element.splitview;
    }
    // When moving backwards, placing an element at tabIndex works trivially.
    // When moving forwards to a higher tabIndex, we need to increase the
    // index to account for the fact that the act of moving (multiple) tabs
    // causes all following tabs to have a decreased index.
    let movingForwards = false;
    if (this.isTab(element)) {
      movingForwards = tabIndex > element.index;
    } else {
      // tab group or split view (mutually exclusive with being pinned).
      let tabsInElement = element.tabs;
      movingForwards = tabIndex > tabsInElement[0].index;
      if (movingForwards) {
        // -1 because element will be *after* tabIndex instead of at it.
        tabIndex += tabsInElement.length - 1;
        tabIndex = Math.min(tabIndex, this.tabs.length);
      }
    }
    this.#handleTabMove(
      element,
      () => {
        let neighbor = this.documentGlobal.gZenGlanceManager.getTabOrGlanceParent(this.tabs[tabIndex]);
        if ((forceUngrouped && neighbor?.group) || neighbor?.group?.hasAttribute("split-view-group")) {
          neighbor = neighbor.group;
        }
        if (neighbor?.splitview) {
          neighbor = neighbor.splitview;
          if (neighbor === element) {
            // Already inside the same split view, don't move.
            // If you want to swap tabs, use splitview.reverseTabs() instead.
            return;
          }
        }
        if (element.group?.hasAttribute("split-view-group")) {
          element = element.group;
        }
        if (element.group?.hasAttribute("split-view-group") && neighbor == element.group) {
          return;
        }

        if (movingForwards && neighbor) {
          neighbor.after(element);
        } else {
          this.tabContainer.insertBefore(element, neighbor);
        }
      },
      { metricsContext }
    );
  }
`;

test('native identity guard still accepts the original 1.22.2b source pair', () => {
  assert.equal(assertReviewedNativeIdentity(nativeSourceHashes).version, 'Zen 1.22.2b');
});

test('native identity guard rejects unreviewed receiver or tab bytes', () => {
  for (const identity of reviewedNativeVersions) for (const name of ['receiver', 'tab']) {
    assert.throws(() => assertReviewedNativeIdentity({...identity.sources, [name]:'0'.repeat(64)}),
      /native source drift requires a newly reviewed, version-matched replay/);
  }
});

test('installed Zen receiver and tab API match a reviewed version and the retained replay',
  {skip:process.platform !== 'win32' || process.env.BZF_CHECK_INSTALLED_ZEN !== '1'}, () => {
    // Read archive bytes only; no extraction, browser process, or profile.
    // Archive overrides support read-only copies of either reviewed build.
    const script = `
      $ProgressPreference = 'SilentlyContinue'
      $ErrorActionPreference = 'Stop'
      Add-Type -AssemblyName System.IO.Compression.FileSystem
      $result = @{}
      foreach ($pair in @(
        @('receiver', $env:BZF_MOVED_TABS_ROOT_ARCHIVE, 'moz-src/browser/components/tabbrowser/Tabbrowser.sys.mjs'),
        @('tab', $env:BZF_MOVED_TABS_BROWSER_ARCHIVE, 'chrome/browser/content/browser/tabbrowser/tab.js')
      )) {
        $zip = [IO.Compression.ZipFile]::OpenRead($pair[1])
        try {
          $entry = $zip.GetEntry($pair[2])
          if (!$entry) { throw "Missing native entry: $($pair[2])" }
          $stream = $entry.Open()
          $bytes = [IO.MemoryStream]::new()
          try { $stream.CopyTo($bytes); $result[$pair[0]] = [Convert]::ToBase64String($bytes.ToArray()) }
          finally { $stream.Dispose(); $bytes.Dispose() }
        } finally { $zip.Dispose() }
      }
      $result | ConvertTo-Json -Compress
    `;
    const encoded = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive',
      '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], {
      encoding:'utf8', maxBuffer:4 * 1024 * 1024,
      env:{...process.env,
        BZF_MOVED_TABS_ROOT_ARCHIVE:process.env.BZF_NATIVE_ROOT_OMNI ?? 'C:/Program Files/Zen Browser/omni.ja',
        BZF_MOVED_TABS_BROWSER_ARCHIVE:process.env.BZF_NATIVE_BROWSER_OMNI ?? 'C:/Program Files/Zen Browser/browser/omni.ja'},
    }));
    const sources = {};
    const hashes = {};
    for (const name of Object.keys(nativeSourceHashes)) {
      const bytes = Buffer.from(encoded[name], 'base64');
      hashes[name] = createHash('sha256').update(bytes).digest('hex');
      sources[name] = bytes.toString('utf8');
    }
    const reviewed = assertReviewedNativeIdentity(hashes);
    const start = sources.receiver.indexOf('  moveTabTo(\n');
    const end = sources.receiver.indexOf('  moveTabBefore(', start);
    assert.ok(start >= 0 && end > start, 'current native method boundaries exist');
    const section = sources.receiver.slice(start, end);
    assert.equal(section.slice(0, section.lastIndexOf('\n\n  /**')).trim(), moveToBody.trim(),
      'the retained replay must be the exact installed moveTabTo body');
    assert.ok(sources.receiver.includes(moveToBody.slice(1)),
      'moveTabTo also matches byte-for-byte including indentation and final newline');
    const dropReplay = JSON.parse(readFileSync(new URL('./fixtures/zen-1.22.2b-folder-drop.json', import.meta.url), 'utf8'));
    const withoutBlockComments = source => source.replace(/\/\*[\s\S]*?\*\//g,'');
    assert.ok(reviewed.receiverCommentsChanged
      ? withoutBlockComments(sources.receiver).includes(withoutBlockComments(dropReplay.receiver))
      : sources.receiver.includes(dropReplay.receiver),
      'the retained before/after receiver executable code must remain byte-identical (reviewed JSDoc-only changes may differ)');
    assert.match(sources.tab, /get index\(\)\s*\{\s*return this\._index;\s*\}/,
      'the installed tab API exposes the current index getter');
  });

function fixture(position = 'top') {
  const f = makeFolderEndDropFixture(api, {install:false});
  installNativeDropReplay(f);
  const {host, child:folder, last, source, own, root} = f;
  const tabMenu = root.appendChild(own(new DropNode('menupopup', 'tabContextMenu')));
  const menu = tabMenu.appendChild(own(new DropNode('menupopup', 'moveTabOptionsMenu')));
  const space = menu.appendChild(own(new DropNode('menu')));
  const item = space.appendChild(own(new DropNode('menuitem')));
  host.document.getElementById = id => id === menu.id ? menu : id === tabMenu.id ? tabMenu : null;
  const placeholder = own(new DropNode('tab', 'empty')); placeholder.setAttribute('zen-empty-tab', 'true'); placeholder.setAttribute('pinned', 'true');
  folder.groupContainer.insertBefore(placeholder, last);
  const second = own(new DropNode('tab', 'second')); f.normal.appendChild(second);
  const context = host.TabContextMenu = {contextTab:source};
  host.gBrowser.selectedTabs = [source, second]; source.multiselected = true;
  const values = {movedTabPosition:position, newTabPosition:'top', movedFolderPosition:'top'};
  const reads = [], errors = [], calls = [];
  host.console = {warn:(...args) => errors.push(args)};
  const preferences = {get:name => {reads.push(name); return values[name];}};
  // The receiver's private side-effect dispatcher is a fixture seam. The
  // receiver decisions, pin routing, wrapper promotion and index maths are native.
  const sandbox = vm.createContext({});
  const receiver = vm.runInContext(`(class {
    elementIndexToTabIndex(index) { return index; }
    handleTabMove(element, callback) { callback(); }
    ${moveToBody.replaceAll('#elementIndexToTabIndex', 'elementIndexToTabIndex').replaceAll('#handleTabMove', 'handleTabMove')}
  })`, sandbox);
  host.gBrowser.moveTabTo = receiver.prototype.moveTabTo;
  host.gBrowser.handleTabMove = receiver.prototype.handleTabMove;
  host.gBrowser.isSplitViewWrapper = node => node?.localName === 'tab-split-view-wrapper';
  host.gBrowser.isTabGroup = node => node?.isZenFolder || node?.localName === 'tab-group';
  f.tabContainer.insertBefore = (node, neighbor) => neighbor.parentElement.insertBefore(node, neighbor);
  for (const name of ['moveTabBefore', 'moveTabAfter', 'moveTabTo']) {
    const original = host.gBrowser[name];
    host.gBrowser[name] = function(...args) { calls.push([name, ...args]); return Reflect.apply(original, this, args); };
  }
  const indexTabs = () => { for (const tab of host.gBrowser.tabs) Object.defineProperty(tab, 'index', {configurable:true, get:() => host.gBrowser.tabs.indexOf(tab)}); };
  let accept = () => true, nativeCalls = 0, duringNative = () => {}, insertBefore = null;
  folder.addTabs = tabs => {
    nativeCalls++;
    for (const tab of tabs) {
      if (!accept(tab)) continue;
      // Model native Essentials removal and selection clearing, not BZF work.
      tab.removeAttribute('zen-essential'); tab.setAttribute('pinned', 'true');
      const moving = tab.splitview ?? (tab.group?.hasAttribute('split-view-group') ? tab.group : tab);
      if (moving.parentElement !== folder.groupContainer) folder.groupContainer.insertBefore(moving, insertBefore);
      tab.multiselected = false;
    }
    host.gBrowser.selectedTabs = []; indexTabs(); duringNative();
  };
  const nativeAddTabs = folder.addTabs;
  const moves = new Function('gBrowser', 'gZenGlanceManager', 'gZenPinnedTabManager', 'gZenWorkspaces',
    `return new (class {splitOrTab(tab) {return tab.splitview ?? (tab.group?.hasAttribute('split-view-group') ? tab.group : tab);} ${pinBody}})`)(
    host.gBrowser, {getTabOrGlanceParent:tab => tab}, {removeEssentials:tab => tab.removeAttribute('zen-essential')},
    {moveTabToWorkspace() {}, lastSelectedWorkspaceTabs:{}, changeWorkspaceWithID:async () => {}});
  host.gBrowser.pinTab = () => {};
  const native = host.gZenFolders;
  for (const name of ['splitOrTab', 'pinTabToFolder', 'moveTabsToFolder']) native[name] = moves[name];
  let command = Promise.resolve();
  const nativeCommand = event => {
    if (event.target !== item) return;
    const tabs = context.contextTab.multiselected ? [...host.gBrowser.selectedTabs] : [context.contextTab];
    command = native.moveTabsToFolder(tabs, folder);
  };
  const dispatch = (target = item, type = 'command') => {
    const path = []; for (let node = target; node; node = node.parentElement) path.push(node);
    const event = {type, target, defaultPrevented:false};
    for (const node of [...path].reverse()) node.fire(event, true);
    for (const node of path) node.fire(event, false);
    return command;
  };
  const pinTabToFolder = native.pinTabToFolder;
  menu.addEventListener('command', nativeCommand);
  const start = (signal, settings = preferences) => {
    const manager = new api.MovedTabsMenuManager(host, settings); manager.start(signal);
    assert.equal(folder.addTabs, nativeAddTabs, 'native addTabs is never wrapped');
    return manager;
  };
  const order = () => folder.groupContainer.children.map(node => node.id);
  const split = (kind, parent = f.normal, id = 'split') => {
    const wrapper = own(new DropNode(kind, id)); parent.appendChild(wrapper);
    if (kind === 'tab-group') wrapper.setAttribute('split-view-group', 'true');
    Object.defineProperty(wrapper, 'pinned', {value:kind === 'tab-group' ? undefined : false});
    const tabs = ['left', 'right'].map(name => {
      const tab = own(new DropNode('tab', `${id}-${name}`)); tab.setAttribute('pinned', 'true'); wrapper.appendChild(tab);
      if (kind === 'tab-group') Object.defineProperty(tab, 'group', {get:() => wrapper});
      else Object.defineProperty(tab, 'splitview', {get:() => tab.parentElement === wrapper ? wrapper : null});
      return tab;
    });
    indexTabs(); return {wrapper, tabs};
  };
  return {...f, folder, placeholder, second, tabMenu, menu, item, context, values, reads, errors, calls,
    start, dispatch, order, split, nativeAddTabs, native, pinTabToFolder, setInsertBefore:node => {insertBefore = node;}, nativeCalls:() => nativeCalls,
    setAccept:fn => {accept = fn;}, duringNative:fn => {duringNative = fn;}};
}

for (const position of ['top', 'bottom', undefined, 'invalid']) test(`native menu places a selected block at ${position ?? 'default bottom'}`, async () => {
  const f = fixture(position); if (position === undefined) f.values.movedTabPosition = undefined;
  const manager = f.start(); await f.dispatch();
  assert.deepEqual(f.order(), position === 'top' ? ['empty', 'source', 'second', 'last'] : ['empty', 'last', 'source', 'second']);
  assert.equal(f.nativeCalls(), 2);
  if (position !== 'top') assert.equal(f.calls.length, 0, 'already-correct native block needs no extra moves');
  assert.deepEqual(f.errors, []); assert.equal(f.folder.addTabs, f.nativeAddTabs); manager.destroy();
});

test('a multiselection stays one block after native clears it', async () => {
  const f = fixture(); f.duringNative(() => {f.context.contextTab = f.last;});
  const manager = f.start(); await f.dispatch();
  assert.deepEqual(f.order(), ['empty', 'source', 'second', 'last']); manager.destroy();
});

test('saved moved-tab setting and a live change reach the native menu independently', async () => {
  const settings = makePreferenceFixture();
  settings.set('better-zen-folders.moved-tab-position', 'top');
  settings.set('better-zen-folders.new-tab-position', 'bottom');
  settings.set('better-zen-folders.moved-folder-position', 'bottom');
  const preferences = new api.BetterZenFoldersPreferences(api.createBrowserPreferenceAdapters(settings.host));
  preferences.start();
  const f = fixture(), manager = f.start(undefined, preferences);
  try {
    await f.dispatch(); assert.deepEqual(f.order(), ['empty', 'source', 'second', 'last']);
    for (const tab of [f.source, f.second]) f.normal.appendChild(tab);
    f.source.multiselected = true; f.host.gBrowser.selectedTabs = [f.source, f.second];
    settings.set('better-zen-folders.moved-tab-position', 'bottom');
    settings.notify('better-zen-folders.moved-tab-position');
    await f.dispatch(); assert.deepEqual(f.order(), ['empty', 'last', 'source', 'second']);
    assert.equal(preferences.get('newTabPosition'), 'bottom');
    assert.equal(preferences.get('movedFolderPosition'), 'bottom');
    assert.deepEqual(f.errors, []);
  } finally {manager.destroy(); preferences.destroy();}
});

test('single context tab does not pull unrelated selected tabs or duplicate it', async () => {
  const f = fixture(); f.source.multiselected = false; const manager = f.start(); await f.dispatch();
  assert.deepEqual(f.order(), ['empty', 'source', 'last']); assert.equal(f.second.parentElement, f.normal);
  assert.equal(f.folder.tabs.filter(tab => tab === f.source).length, 1); manager.destroy();
});

test('a menu command that moves nothing into a folder does not group later moves', async () => {
  const f = fixture('top'), manager = f.start();
  try {
    f.item.setAttribute('data-l10n-id', 'zen-move-tab-pinned');
    f.menu.fire({type:'command', target:f.item}, true);
    await f.native.pinTabToFolder(f.source, f.folder);
    await f.native.pinTabToFolder(f.second, f.folder);
    assert.deepEqual(f.order(), ['empty', 'second', 'source', 'last']);
  } finally {manager.destroy();}
});

test('a finished command leaves nothing behind, even with a split', async () => {
  const f = fixture('top'), {tabs} = f.split('tab-group');
  f.host.gBrowser.selectedTabs = [f.source, ...tabs, f.second];
  const manager = f.start();
  try {
    await f.dispatch();
    assert.deepEqual(f.order(), ['empty', 'source', 'split', 'second', 'last']);
    // Not equal(): on failure Node would print the whole linked fixture and use gigabytes.
    assert.ok(manager.batch === null, 'the batch is dropped');
  } finally {manager.destroy();}
});

test('partial native success reorders only the tab that arrived', async () => {
  const f = fixture(); f.setAccept(tab => tab === f.source); const manager = f.start(); await f.dispatch();
  assert.deepEqual(f.order(), ['empty', 'source', 'last']); assert.equal(f.second.parentElement, f.normal); manager.destroy();
});

test('refused move and pre-existing destination tabs are not reordered', async () => {
  const f = fixture(); f.host.gBrowser.selectedTabs = [f.last, f.source]; f.setAccept(() => false);
  const manager = f.start(); await f.dispatch(); assert.deepEqual(f.order(), ['empty', 'last']); assert.equal(f.calls.length, 0); manager.destroy();
});

for (const position of ['top', 'bottom']) for (const kind of ['tab-split-view-wrapper', 'tab-group']) {
  test(`${position}: moved ${kind} remains one ordered item with both tabs intact`, async () => {
    const f = fixture(position), {wrapper, tabs} = f.split(kind);
    f.host.gBrowser.selectedTabs = [f.source, ...tabs, f.second, ...tabs];
    const manager = f.start(); await f.dispatch();
    assert.deepEqual(f.order(), position === 'top' ? ['empty', 'source', 'split', 'second', 'last'] : ['empty', 'last', 'source', 'split', 'second']);
    assert.deepEqual(wrapper.children, tabs); assert.equal(wrapper.parentElement, f.folder.groupContainer);
    assert.equal(f.nativeCalls(), 3); assert.deepEqual(f.errors, []); manager.destroy();
  });
  test(`${position}: an existing ${kind} stays intact at the destination boundary`, async () => {
    const f = fixture(position); f.last.remove(); const {wrapper, tabs} = f.split(kind, f.folder.groupContainer);
    const manager = f.start(); await f.dispatch();
    assert.deepEqual(f.order(), position === 'top' ? ['empty', 'source', 'second', 'split'] : ['empty', 'split', 'source', 'second']);
    assert.deepEqual(wrapper.children, tabs); assert.deepEqual(f.errors, []); manager.destroy();
  });
  test(`${position}: native insertion at the front preserves ${kind} as one block`, async () => {
    const f = fixture(position), {wrapper, tabs} = f.split(kind);
    f.host.gBrowser.selectedTabs = [f.source, ...tabs, f.second];
    f.setInsertBefore(f.last);
    const manager = f.start(); await f.dispatch();
    assert.deepEqual(f.order(), position === 'top' ? ['empty', 'source', 'split', 'second', 'last'] : ['empty', 'last', 'source', 'split', 'second']);
    assert.deepEqual(wrapper.children, tabs); assert.deepEqual(f.errors, []); manager.destroy();
  });
}

for (const kind of ['tab-split-view-wrapper', 'tab-group']) {
  test(`Zen 1.22.2b index-only ${kind}: Top places the complete selected block`, async () => {
    const f = fixture('top'), {wrapper, tabs} = f.split(kind);
    f.host.gBrowser.selectedTabs = [f.source, ...tabs, f.second];
    for (const tab of [f.last, f.source, ...tabs, f.second]) {
      assert.equal('_tPos' in tab, false, 'do not give current tabs the obsolete index alias');
      assert.equal(Number.isInteger(tab.index), true);
    }
    const manager = f.start();
    try {
      await f.dispatch();
      assert.deepEqual(f.order(), ['empty', 'source', 'split', 'second', 'last']);
      assert.deepEqual(wrapper.children, tabs);
      assert.equal(wrapper.parentElement, f.folder.groupContainer);
      assert.deepEqual(f.errors, []);
    } finally {manager.destroy();}
  });
}

test('empty destinations retain their placeholder and native block order', async () => {
  const f = fixture(); f.last.remove(); const manager = f.start(); await f.dispatch();
  assert.deepEqual(f.order(), ['empty', 'source', 'second']); assert.equal(f.calls.length, 0); manager.destroy();
});

for (const position of ['top', 'bottom']) for (const kind of ['tab-split-view-wrapper', 'tab-group']) {
  test(`${position}: ${kind} stays beside a nested folder, never inside its descendants`, async () => {
    const f = fixture(position); f.last.remove();
    const nested = f.addFolder('nested', f.folder.groupContainer, 0, 0);
    const sentinel = f.own(new DropNode('tab', 'nested-empty')); sentinel.setAttribute('zen-empty-tab', 'true'); sentinel.setAttribute('pinned', 'true'); nested.groupContainer.appendChild(sentinel);
    const grandchild = f.addFolder('grandchild', nested.groupContainer, 0, 0);
    const leaf = f.own(new DropNode('tab', 'leaf')); leaf.setAttribute('pinned', 'true'); grandchild.groupContainer.appendChild(leaf);
    const {wrapper, tabs} = f.split(kind); f.host.gBrowser.selectedTabs = [f.source, ...tabs, f.second];
    if (position === 'bottom') f.setInsertBefore(nested);
    const manager = f.start(); await f.dispatch();
    assert.deepEqual(f.order(), position === 'top' ? ['empty', 'source', 'split', 'second', 'nested'] : ['empty', 'nested', 'source', 'split', 'second']);
    assert.deepEqual(nested.groupContainer.children, [sentinel, grandchild]);
    assert.deepEqual(grandchild.groupContainer.children, [leaf]);
    assert.deepEqual(wrapper.children, tabs); assert.deepEqual(f.errors, []); manager.destroy();
  });
}

test('Essentials conversion stays native and direct addTabs receives no placement', async () => {
  const f = fixture(); f.source.setAttribute('zen-essential', 'true'); const manager = f.start();
  await f.dispatch(); assert.equal(f.source.hasAttribute('zen-essential'), false); assert.equal(f.nativeCalls(), 2);
  f.folder.addTabs([f.last]); assert.deepEqual(f.order(), ['empty', 'source', 'second', 'last']);
  assert.equal(f.nativeCalls(), 3); manager.destroy();
});

test('Pin to Folder in the address bar places each tab by itself', async () => {
  for (const [position, want] of [['top', ['empty', 'second', 'source', 'last']], ['bottom', ['empty', 'last', 'source', 'second']]]) {
    const f = fixture(position), manager = f.start();
    await f.native.pinTabToFolder(f.source, f.folder); await f.native.pinTabToFolder(f.second, f.folder);
    assert.deepEqual(f.order(), want); assert.deepEqual(f.errors, []); manager.destroy();
  }
});

test('a tab moved again after a menu command does not drag that command along', async () => {
  const f = fixture(), manager = f.start(); await f.dispatch();
  f.normal.appendChild(f.source); await f.native.pinTabToFolder(f.source, f.folder);
  assert.deepEqual(f.order(), ['empty', 'source', 'second', 'last']);
  f.normal.appendChild(f.second); await f.native.pinTabToFolder(f.second, f.folder);
  assert.deepEqual(f.order(), ['empty', 'second', 'source', 'last']); manager.destroy();
});

test('unload leaves a later wrapper of the native command alone', () => {
  const f = fixture(), manager = f.start(), wrapped = f.native.pinTabToFolder;
  assert.notEqual(wrapped, f.pinTabToFolder);
  const other = (...args) => wrapped.apply(f.native, args); f.native.pinTabToFolder = other;
  manager.destroy(); assert.equal(f.native.pinTabToFolder, other);
});

for (const lifecycle of ['destroy', 'abort', 'already-aborted', 'abort-during-command']) test(`${lifecycle} releases placement listeners and pending snapshots`, async () => {
  const f = fixture(); const signal = new AbortController();
  if (lifecycle === 'already-aborted') signal.abort();
  const manager = f.start(signal.signal); manager.start(signal.signal);
  if (lifecycle === 'destroy') {manager.destroy(); manager.destroy();}
  if (lifecycle === 'abort') signal.abort();
  if (lifecycle === 'abort-during-command') f.duringNative(() => signal.abort());
  await f.dispatch(); assert.deepEqual(f.order(), ['empty', 'last', 'source', 'second']);
  assert.equal(f.menu.count(), 1); assert.equal(f.native.pinTabToFolder, f.pinTabToFolder); manager.destroy();
});

test('disconnected destination and unknown destination children leave native result alone', async () => {
  for (const scenario of ['disconnect', 'unknown']) {
    const f = fixture();
    if (scenario === 'unknown') f.folder.groupContainer.appendChild(f.own(new DropNode('future-wrapper', 'unknown')));
    else f.duringNative(() => f.folder.remove());
    const manager = f.start(); await f.dispatch(); assert.equal(f.calls.length, 0); manager.destroy();
  }
});

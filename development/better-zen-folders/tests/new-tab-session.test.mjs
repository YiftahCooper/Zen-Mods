import test from "node:test";
import assert from "node:assert/strict";
import {
  createBrowserNewTabTransactionAdapters, NewTabInFolderTransaction, FolderPopulationRegistry,
} from "../scripts/better-zen-folders.uc.mjs";
import { FakeEventTarget, makeRegularFolder } from "./fakes.mjs";
import { createNativeNewTabManager } from "./fixtures/zen-1.22.2b-new-tab.mjs";

// Native methods and their timer ordering are unmodified. Only browser services,
// event dispatch and mutation delivery are simulated; this does not launch Zen.
function fixture(t, { empty = false } = {}) {
  const events = new FakeEventTarget(), tabContainer = new FakeEventTarget();
  const observers = new Set(), timers = new Map(), attributes = new Map();
  const pinned = [], errors = [], closeEvents = [];
  let nextTimer = 0;
  const notifyMutation = name => {
    for (const observer of observers) {
      if (!observer.filter.includes(name) || observer.queued) continue;
      observer.queued = true;
      queueMicrotask(() => {
        observer.queued = false;
        if (observers.has(observer)) observer.callback([{ attributeName: name }]);
      });
    }
  };
  const host = {
    closed: false,
    addEventListener: (...args) => events.addEventListener(...args),
    removeEventListener: (...args) => events.removeEventListener(...args),
    dispatchEvent(event) { events.emit(event.type, event); return true; },
    setTimeout(callback, delay = 0) { const id = ++nextTimer; timers.set(id, {callback, delay}); return id; },
    clearTimeout: id => timers.delete(id),
    MutationObserver: class {
      constructor(callback) { this.callback = callback; }
      observe(target, options) {
        assert.equal(target, host.gURLBar);
        this.filter = options.attributeFilter;
        observers.add(this);
      }
      disconnect() { observers.delete(this); }
    },
    console: { error: (...args) => errors.push(args), warn: (...args) => errors.push(args) },
    gZenWorkspaces: {activeWorkspace: "space"},
    gBrowser: {
      tabContainer, pinTab: tab => pinned.push(tab), removeTab() { throw new Error("must not discard a tab"); },
    },
    gURLBar: {
      focused: false, _untrimmedValue: "", view: { close() {} },
      hasAttribute: name => attributes.has(name),
      setAttribute(name, value) { attributes.set(name, value); notifyMutation(name); },
      removeAttribute(name) { if (attributes.delete(name)) notifyMutation(name); },
      search() {}, handleRevert() {}, setURI() {}, updateTextOverflow() {}, getBrowserState: () => ({}),
    },
  };
  const document = {
    documentElement: {hasAttribute: () => false},
    getElementById: () => ({doCommand() { host.gURLBar.focused = true; }}),
  };
  host.gZenUIManager = createNativeNewTabManager({window:host, document,
    gBrowser:host.gBrowser, gURLBar:host.gURLBar,
    gZenVerticalTabsManager:{_canReplaceNewTab:true},
    setTimeout:host.setTimeout, clearTimeout:host.clearTimeout, CustomEvent, console:host.console});
  const makeTab = (isEmpty = false) => ({documentGlobal:host, isEmpty, isConnected:true,
    linkedBrowser:{currentURI:{spec:isEmpty ? "about:newtab" : "https://example.test/"}}});
  const initial = host.gBrowser.selectedTab = makeTab(empty);
  const folder = makeRegularFolder({ownerGlobal:host, collapsed:true,
    getAttribute:name => name === "zen-workspace-id" ? "space" : null});
  const population = new FolderPopulationRegistry();
  const tx = new NewTabInFolderTransaction(createBrowserNewTabTransactionAdapters(host,tabContainer,population));
  t.after(() => tx.destroy());
  events.addEventListener("ZenURLBarClosed", event => closeEvents.push(event.detail));
  const flush = async () => {
    for (let count=0; count<30; count++) {
      // Real mutation observers run after the native timer callback has queued
      // its second timer, never synchronously inside removeAttribute().
      await Promise.resolve();
      const next = [...timers].find(([,timer]) => timer.delay === 0);
      if (!next) { await Promise.resolve(); return; }
      timers.delete(next[0]); next[1].callback();
    }
    throw new Error("unexpected recurring timer");
  };
  const openOrdinaryDialogue = () => host.gZenUIManager.handleNewTab(false,false,"tab",true);
  const chooseNewTab = () => {
    const tab = makeTab();
    tabContainer.emit("TabOpen",{target:tab}); host.gBrowser.selectedTab = tab;
    host.gURLBar._zenHandleUrlbarClose(true,true);
    return tab;
  };
  const assertReleased = () => {
    assert.equal(tx.activating,false,"folder transaction must retire");
    assert.equal(tabContainer.listenerCount("TabOpen"),0);
    assert.equal(events.listenerCount("ZenURLBarClosed"),1,"only fixture witness remains");
    assert.equal(observers.size,0,"session observer must disconnect");
    assert.equal([...timers.values()].filter(timer => timer.delay === 0).length,0);
    assert.equal(population.isHeld(folder),false);
  };
  return {host,folder,tx,initial,pinned,errors,closeEvents,flush,observers,timers,tabContainer,
    openOrdinaryDialogue,chooseNewTab,assertReleased};
}

test("a folder prompt leaves Zen's own search mode reset alone (zen-browser/desktop#17259)", async t => {
  const f = fixture(t), bar = f.host.gURLBar;
  f.host.UrlbarShared = {RESULT_SOURCE: {TABS: 4}};
  bar.inputField = {value: ""};
  bar.searchMode = {source: 4};
  let queries = 0;
  bar.startQuery = () => queries++;
  const manager = f.host.gZenUIManager, open = manager.handleNewTab.bind(manager);
  manager.handleNewTab = (...args) => {
    assert.equal(bar.searchMode.source, 4);
    bar.searchMode = null;
    return open(...args);
  };
  const pending = f.tx.activate(f.folder);
  const chosen = f.chooseNewTab();
  await f.flush();
  assert.equal(await pending, true);
  assert.equal(queries, 0);
  assert.deepEqual(f.folder.allItems, [chosen]);
  f.assertReleased();
});

test("a new folder prompt drops an inherited local filter only when empty", async t => {
  const sources = { BOOKMARKS: 1, HISTORY: 2, TABS: 4, ACTIONS: 8, WORKSPACES: 10 };
  for (const [mode, value, clear] of [
    [{source:sources.TABS}, "", true],
    [{source:sources.HISTORY}, "", true],
    [{source:sources.BOOKMARKS}, "", true],
    [{source:sources.WORKSPACES}, "", true],
    [{source:sources.ACTIONS}, "", true],
    [{source:sources.TABS}, "Chapter", false],
    [{source:3, engineName:"Example Search"}, "", false],
  ]) {
    const f = fixture(t), bar = f.host.gURLBar;
    f.host.UrlbarShared = {RESULT_SOURCE:sources};
    bar.inputField = {value};
    bar.searchMode = mode;
    const queries = [];
    bar.startQuery = () => queries.push(bar.searchMode);
    const pending = f.tx.activate(f.folder);
    assert.equal(bar.searchMode, clear ? null : mode);
    assert.deepEqual(queries, clear ? [null] : []);
    assert.equal(bar.inputField.value, value);
    const chosen = f.chooseNewTab();
    await f.flush();
    assert.equal(await pending, true);
    assert.deepEqual(f.folder.allItems, [chosen]);
    f.assertReleased();
  }
});

test('folder new-tab handoff preserves new versus reused provenance before structural pinning',async t=>{
 for(const empty of [false,true]) {
  const f=fixture(t,{empty}),seen=[];
  f.host.__betterZenFoldersFolderPins={origins:{active:true,placeCreatedTab(tab,origin,operation){
   seen.push({tab,origin,pinned:f.pinned.includes(tab)});return operation();
  }}};
  const pending=f.tx.activate(f.folder);
  let chosen;
  if(empty){chosen=f.initial;chosen.isEmpty=false;chosen.linkedBrowser.currentURI.spec='https://chosen.test/';f.host.gURLBar._zenHandleUrlbarClose(true,true);}
  else chosen=f.chooseNewTab();
  await f.flush();assert.equal(await pending,true);
  assert.deepEqual(seen,[{tab:chosen,origin:empty?'move':'new',pinned:false}]);
 }
});

test("native unfocused dismissal retires without a close event and permits a later folder action",async t => {
  const f=fixture(t), pending=f.tx.activate(f.folder);
  await f.flush();
  f.host.gURLBar.focused=false;
  f.host.gURLBar._zenHandleUrlbarClose(false,false);
  await f.flush();
  assert.deepEqual(f.closeEvents,[],"this is the native silent-dismissal path");
  assert.equal(f.host.gZenUIManager._urlbarOwner,null);
  f.assertReleased();
  assert.equal(await pending,false);
  const next=f.tx.activate(f.folder), chosen=f.chooseNewTab();
  await f.flush();
  assert.equal(await next,true);
  assert.deepEqual(f.folder.allItems,[chosen]);
  f.assertReleased();
});

test("a tap on a second folder during blur waits for the old prompt to retire", async t => {
  const f=fixture(t), first=f.tx.activate(f.folder);
  const other=makeRegularFolder({ownerGlobal:f.host,
    getAttribute:name => name === "zen-workspace-id" ? "space" : null});
  f.host.gURLBar._zenHandleUrlbarClose(false,false);
  f.host.gURLBar.focused=false;
  const second=f.tx.activate(other);
  await f.flush();
  assert.equal(await first,false);
  assert.equal(f.host.gURLBar.focused,true);
  const chosen=f.chooseNewTab();
  await f.flush();
  assert.equal(await second,true);
  assert.deepEqual(f.folder.allItems,[]);
  assert.deepEqual(other.allItems,[chosen]);
  f.assertReleased();
});

test("a tap after a silent blur can arrive between native cleanup and retirement", async t => {
  const f=fixture(t), first=f.tx.activate(f.folder);
  f.host.gURLBar.focused=false;
  f.host.gURLBar._zenHandleUrlbarClose(false,false);
  const [id,timer]=[...f.timers].find(([,timer])=>timer.delay===0);
  f.timers.delete(id);timer.callback();
  await Promise.resolve(); // Deliver the attribute observer before its retirement timer.
  assert.equal(f.host.gZenUIManager._urlbarOwner,null);
  assert.equal(f.tx.activating,true);
  const second=f.tx.activate(f.folder);
  await f.flush();
  assert.equal(await first,false);
  assert.equal(f.host.gURLBar.focused,true);
  const chosen=f.chooseNewTab();
  await f.flush();
  assert.equal(await second,true);
  assert.deepEqual(f.folder.allItems,[chosen]);
  f.assertReleased();
});

test("a tap during blur never replaces a newer ordinary prompt", async t => {
  const f=fixture(t), first=f.tx.activate(f.folder);
  f.host.gURLBar.focused=false;
  f.host.gURLBar._zenHandleUrlbarClose(false,false);
  const second=f.tx.activate(f.folder);
  f.openOrdinaryDialogue();
  const owner=f.host.gZenUIManager._urlbarOwner;
  await f.flush();
  assert.equal(await first,false);
  assert.equal(await second,false);
  assert.equal(f.host.gZenUIManager._urlbarOwner,owner);
  const ordinary=f.chooseNewTab();
  await f.flush();
  assert.equal(f.host.gBrowser.selectedTab,ordinary);
  assert.deepEqual(f.pinned,[]);
  f.assertReleased();
});

test("a second tap cannot redirect a tab that was already chosen", async t => {
  const f=fixture(t), first=f.tx.activate(f.folder), chosen=f.chooseNewTab();
  f.host.gURLBar.focused=false;
  const second=f.tx.activate(f.folder);
  await f.flush();
  assert.equal(await first,true);
  assert.equal(await second,false);
  assert.deepEqual(f.folder.allItems,[chosen]);
  f.assertReleased();
});

test("a later ordinary new-tab session is never pulled into a silently dismissed folder session",async t => {
  const f=fixture(t), pending=f.tx.activate(f.folder);
  f.host.gURLBar.focused=false;
  f.host.gURLBar._zenHandleUrlbarClose(false,false);
  await f.flush();
  f.openOrdinaryDialogue();
  const unrelated=f.chooseNewTab();
  await f.flush();
  assert.deepEqual(f.folder.allItems,[],"the later ordinary tab must stay outside the folder");
  assert.deepEqual(f.pinned,[]);
  assert.equal(f.host.gBrowser.selectedTab,unrelated);
  assert.equal(await pending,false);
  f.assertReleased();
});

for (const picked of [false,true]) {
  test(`a foreign close token cannot ${picked ? "confirm" : "cancel"} the current folder action`,async t => {
    const f=fixture(t), pending=f.tx.activate(f.folder);
    const sequence=f.host.gZenUIManager._urlbarOwner;
    f.host.dispatchEvent(new CustomEvent("ZenURLBarClosed",{
      detail:{closeSeq:sequence+42,onElementPicked:picked},
    }));
    await f.flush();
    assert.equal(f.tx.activating,true);
    assert.equal(f.tabContainer.listenerCount("TabOpen"),1);
    const chosen=f.chooseNewTab();
    await f.flush();
    assert.equal(await pending,true);
    assert.deepEqual(f.folder.allItems,[chosen]);
    f.assertReleased();
  });
}

test("native focused confirmation wins over deferred attribute-removal cleanup",async t => {
  const f=fixture(t), pending=f.tx.activate(f.folder), chosen=f.chooseNewTab();
  await f.flush();
  assert.equal(await pending,true);
  assert.deepEqual(f.closeEvents,[{onSwitch:true,onElementPicked:true,closeSeq:1}]);
  assert.deepEqual(f.folder.allItems,[chosen]);
  assert.equal(f.folder.collapsed,true);
  f.assertReleased();
});

test("native confirmation reveals the original empty tab after moving it without TabOpen",async t => {
  const f=fixture(t,{empty:true}), pending=f.tx.activate(f.folder);
  const reveals = [];
  f.initial.scrollIntoView = options => reveals.push({options, placed:f.folder.allItems.includes(f.initial)});
  f.initial.linkedBrowser.currentURI.spec="https://chosen.test/";
  f.host.gURLBar._zenHandleUrlbarClose(true,true);
  await f.flush();
  assert.equal(await pending,true);
  assert.deepEqual(f.folder.allItems,[f.initial]);
  assert.deepEqual(reveals,[{options:{block:"nearest",inline:"nearest",behavior:"instant"}, placed:true}]);
  f.assertReleased();
});

test("native session replacement cancels the old handoff even without a close event",async t => {
  const f=fixture(t), pending=f.tx.activate(f.folder);
  f.openOrdinaryDialogue();
  await f.flush();
  f.assertReleased();
  assert.equal(await pending,false);
  const unrelated=f.chooseNewTab();
  await f.flush();
  assert.deepEqual(f.folder.allItems,[]);
  assert.deepEqual(f.pinned,[]);
  assert.equal(f.host.gBrowser.selectedTab,unrelated);
});

test("a late confirmation from an old native owner cannot use a newer session's selected tab",async t => {
  const f=fixture(t), pending=f.tx.activate(f.folder);
  f.chooseNewTab(); // native close event is delayed through two tasks
  f.openOrdinaryDialogue();
  const unrelated=f.chooseNewTab();
  await f.flush();
  assert.equal(await pending,false);
  assert.deepEqual(f.folder.allItems,[]);
  assert.deepEqual(f.pinned,[]);
  assert.equal(f.host.gBrowser.selectedTab,unrelated);
  f.assertReleased();
});

test("an open session has no polling timeout and teardown releases only BZF resources",async t => {
  const f=fixture(t), pending=f.tx.activate(f.folder);
  await f.flush();
  assert.equal(f.tx.activating,true);
  assert.equal(f.timers.size,0,"no arbitrary time limit on typing a new-tab address");
  f.tx.destroy();
  await f.flush();
  assert.equal(await pending,false);
  assert.equal(f.host.gURLBar.hasAttribute("zen-newtab"),true,"do not close native UI on teardown");
  f.assertReleased();
});

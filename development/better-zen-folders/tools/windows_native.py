"""Native checks for Better Zen Folders with two synced windows, in disposable Zen 1.25.1b profiles.

Round 7 (0.3.39): the mod's list of synced windows (browserSynchronizedWindows) required
`__SSi`, which Zen 1.25 windows don't have, so it only ever returned the current window.
These cases show, in two real synced windows, what that list changes:

  intent     Pin URL in one window: is the choice saved on the other window's copy of the tab
             too, and does that window show it (the Unpin URL button, the menu's label)?
  newwindow  Pin URL, then open a second window: its copy keeps the choice (true on 0.3.38 too:
             Zen copies the tab's saved values into a new window).
  conflict   The two copies hold different Pin URL choices (as 0.3.38 left them after a Pin URL
             with two windows open) and the mod is loaded again without a restart, as after a
             Sine update: the start-up pass leaves both as they are, with no alert; Use Current
             Page waits; an explicit Unpin URL settles both copies (review fix).
  later      A later Pin URL made in window 2 only survives start-up passes in both orders
             (window 1 first, window 2 first); an explicit Pin URL then settles both.
  syncoff    Window sync off, Pin URL on another page, sync back on: both copies hold the same
             saved address and choice, nothing blocked (Zen's setter ignores the pref).
  restart    The same disagreeing copies, then a restart with both windows: both agree after.
  duplicate  Duplicate a folder tab whose source is URL-pinned and Sticky: does the duplicate's
             copy in the other window keep the source's saved address, Sticky or undo note?
  folderid   A folder id in use only in the other window: does the mod's folder rebuild
             still treat it as free (it would then create a second folder with the same id)?
  private    A private window next to two synced ones: it is never in the list, and a Pin URL
             in a synced window leaves it alone.
  reload     The mod loaded a second time in both windows (Sine #790), then unloaded: the
             list and Pin URL still work after the second load.
  closing    Copies that disagree on Pin URL don't block the Unload shortcut (with a healthy
             tab in the batch), the close command or the Close shortcut (re-check fix).
  unlisted   Window 2's copy is in its document (Zen's setter reaches it) but missing from
             its workspace list: Pin URL still writes it, found by id as Zen finds it.
  besteffort Window 2's record write fails (injected): Pin URL succeeds in window 1, window 2's
             copy keeps its old choice (a disagreement, no mark), it survives the mod loading
             again, and one Unpin URL click in window 2 settles both.
  madefolder A folder made with two windows open. Up to 0.3.39 window 2's copy of the mod took
             Zen's mirrored move for an explicit pin with no saved address, reported "Moved
             explicit pin has no saved baseline" and marked the tab, so Close/Unload refused
             (finding 5). 0.3.40: no error and no mark in either window, and no record yet;
             Close and Unload work all the same. Window 2's copy holds only Zen's about:blank
             placeholder. Its menu offers Keep URL Unpinned (Pin URL greyed out there); it
             records "ordinary" on both copies and saves no address; then Unload works, and Pin
             URL on the placeholder copy saves nothing.
  madepin    A new folder tab in one window offers Pin URL (and Keep URL Unpinned); then the
             two-window fresh folder: Pin URL from window 1's real page pins both copies with
             that address, and Unload works.
  reloaded   The same fresh folder after the mod loads again in both windows: records filled
             "ordinary", nothing blocked (0.3.39: the mark stayed). A mark set by hand (from
             another cause) still gets Keep URL Unpinned, which frees the tab.
  moved      Window 2's copy URL-pinned, window 1's ordinary; the tab moved to another folder
             from window 1: each copy keeps its own choice (only Pin URL and Unpin URL write
             the other window's copy).
  freshclose Tabs moved into a new and an existing folder, in one window and with two windows
             open (window 2's copy then has no record): Zen's pinned-tab × button, the Close
             command (Ctrl+W) and the Unload shortcut work at once in either window (0.3.40;
             before, a copy with no record refused the × button and Unload: unknown-intent).

Each case prints PASS or FAIL for the build under test (this checkout's better-zen-folders/,
or --package <folder>), and the facts it measured. Headless: no screen needed.

    python3 -I development/better-zen-folders/tools/windows_native.py [--package DIR] [case ...]

Never point this at an everyday profile: zenprobe only makes new profiles in .backup-scratch/.
"""
import json, shutil, sys, time
from pathlib import Path

WT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(WT / 'development' / 'tools'))
import zenprobe  # noqa: E402

BUILD = WT / 'better-zen-folders'
PREFS = {'better-zen-folders.folder-tab-close': 'close',
         'better-zen-folders.folder-url-pins-consent-version': 1,
         'zen.pinned-tab-manager.restore-pinned-tabs-to-pinned-url': False,
         'zen.window-sync.enabled': True}
INTENT_KEY = 'better-zen-folders.url-pin.v1'
STICKY_KEY = 'betterZenFolders.stickyTab.v1'
RESTORE_KEY = 'betterZenFolders.restore.v1'

HELPERS = r"""
window.__w = {
  pins() { return window.__betterZenFoldersFolderPins; },
  ready() { const p = __w.pins(); return !!(p && p.result && p.policy && p.store); },
  tab(id) { return gZenWorkspaces.allStoredTabs.find(t => t.id === id) ?? document.getElementById(id); },
  byLabel(l) { return [...gBrowser.tabs].find(t => t.label === l) ?? null; },
  add(label) { return gBrowser.addTrustedTab('data:text/html,<title>' + label + '</title>' + label, {skipAnimation: true}); },
  state(id) {
    const t = __w.tab(id); if (!t) return null;
    const p = __w.pins(), read = p?.store?.read(t);
    const v = k => SessionStore.getCustomTabValue(t, k) || '';
    return {intent: read ? (read.status === 'known' ? read.explicit : read.status) : 'no-store',
      raw: v('""" + INTENT_KEY + r"""'), sticky: v('""" + STICKY_KEY + r"""'), restore: !!v('""" + RESTORE_KEY + r"""'),
      saved: t._zenPinnedInitialState?.entry?.url ?? null,
      button: !!t.querySelector('.better-zen-folders-url-pin'),
      blocked: p?.policy ? p.policy.blocked(t) : 'no-policy',
      pinBlocked: p?.policy ? p.policy.blocked(t, {resolving: true}) : 'no-policy',
      mirrors: p?.adapters?.getIntentTargets(t).length ?? null};
  },
};
"""


def wait_for(m, script, tries=150, delay=0.2, what=None):
    for _ in range(tries):
        try:
            if m.chrome(script):
                return True
        except RuntimeError:
            pass
        time.sleep(delay)
    raise RuntimeError(f'timed out waiting for: {what or script[:80]}')


class Case:
    def __init__(self, name, package, prefs=None, profile=None):
        p = dict(PREFS); p.update(prefs or {})
        self.package = package
        self.z = zenprobe.Zen(name, mods=[package], prefs=p, profile=profile)
        assert self.z.ready()
        self.m = self.z.m
        self.m.sock.settimeout(180)
        self.m.command('WebDriver:SetTimeouts', {'script': 90000})
        self.m.command('Marionette:SetContext', {'value': 'chrome'})
        self.handles = [self.m.command('WebDriver:GetWindowHandle')['value']]
        self.prepare()

    def prepare(self):
        wait_for(self.m, 'return !!window.__betterZenFoldersController?.started', what='controller')
        self.m.chrome(HELPERS)
        wait_for(self.m, 'return __w.ready()', what='URL pins ready')

    def all(self):
        hs = self.m.command('WebDriver:GetWindowHandles')
        return hs if isinstance(hs, list) else hs['value']

    def on(self, i):
        self.m.command('WebDriver:SwitchToWindow', {'handle': self.handles[i], 'focus': False})

    def open(self, private=False):
        self.on(0)
        before = set(self.all())
        self.m.chrome(f'OpenBrowserWindow({{private: {str(private).lower()}}}); return 1')
        for _ in range(100):
            new = [h for h in self.all() if h not in before]
            if new:
                break
            time.sleep(0.2)
        else:
            raise RuntimeError('no new window')
        self.handles.append(new[0])
        self.on(len(self.handles) - 1)
        if private:
            wait_for(self.m, 'return !!window.gZenWorkspaces?.promiseInitialized && !!window.__betterZenFoldersController?.started')
            time.sleep(1.5)
            self.m.chrome(HELPERS)
        else:
            self.prepare()
        time.sleep(1)
        return len(self.handles) - 1

    def js(self, i, script, *args):
        self.on(i)
        return self.m.chrome(script, *args)

    def folder_tab(self, label='T', folder='Work', url=None, seed=True):
        """A folder Work holding one tab; returns the tab's sync id."""
        tid = self.js(0, """const t = __w.add(arguments[0]); gZenFolders.createFolder([t], {label: arguments[1]});
return new Promise(r => { const check = () => t.id ? r(t.id) : setTimeout(check, 100); check(); })""", label, folder)
        wait_for(self.m, f"const t = __w.tab({json.dumps(tid)}); return !!t && SessionStore.shouldSaveTabsToGroup([t])")
        # This tab goes into the folder before Zen gives it an id, so the move records no Pin
        # URL choice (a tab that existed a moment longer gets "ordinary"). Record it the same
        # way the mod's start-up pass does.
        if seed:
            self.js(0, "__w.pins().store.write(__w.tab(arguments[0]), false); return 1", tid)
        return tid

    def close(self):
        profile = self.z.profile
        try:
            self.z.close()
        finally:
            shutil.rmtree(profile, ignore_errors=True)


def verdict(ok, detail):
    return ('PASS' if ok else 'FAIL'), detail


def both(c, tid, windows=(0, 1)):
    return {i: c.js(i, 'return __w.state(arguments[0])', tid) for i in windows}


PIN = "return __w.pins().policy.pin(__w.tab(arguments[0])).then(r => JSON.stringify(r))"
UNPIN = "return __w.pins().policy.unpin(__w.tab(arguments[0])).then(r => JSON.stringify(r))"


def case_intent(pkg):
    c = Case('w-intent', pkg)
    try:
        tid = c.folder_tab()
        c.open()
        time.sleep(1)
        start = both(c, tid)
        pinned = c.js(0, PIN, tid); time.sleep(0.5)
        after_pin = both(c, tid)
        unpinned = c.js(1, UNPIN, tid); time.sleep(0.5)
        after_unpin = both(c, tid)
        ok = (json.loads(pinned).get('ok') and json.loads(unpinned).get('ok')
              and after_pin[0]['intent'] is True and after_pin[1]['intent'] is True
              and after_pin[1]['button'] and after_unpin[0]['intent'] is False and after_unpin[1]['intent'] is False
              and not after_unpin[0]['button'] and after_pin[0]['mirrors'] == 2)
        return verdict(ok, f'start {start}\n  Pin URL in window 1 -> {pinned}: {after_pin}\n'
                           f'  Unpin URL in window 2 -> {unpinned}: {after_unpin}')
    finally:
        c.close()


def case_newwindow(pkg):
    """Pin URL first, then open a second window: does its copy of the tab keep the choice?"""
    c = Case('w-newwindow', pkg)
    try:
        tid = c.folder_tab()
        pinned = c.js(0, PIN, tid); time.sleep(0.5)
        c.open()
        time.sleep(1)
        states = both(c, tid)
        ok = json.loads(pinned).get('ok') and states[0]['intent'] is True and states[1]['intent'] is True \
            and states[1]['button'] and states[0]['blocked'] is None and states[1]['blocked'] is None
        return verdict(ok, f'Pin URL in window 1 -> {pinned}, then a second window: {states}')
    finally:
        c.close()


DIVERGE = f"""const t = __w.tab(arguments[0]);
SessionStore.setCustomTabValue(t, '{INTENT_KEY}', JSON.stringify({{schema: 1, tabId: t.id, explicit: arguments[1] ?? false}})); return 1"""


def diverged_pair(c):
    """Window 1's copy URL-pinned, window 2's not: the state 0.3.38 leaves after a Pin URL
    with two windows open (written directly on window 2's copy here)."""
    tid = c.folder_tab()
    c.open()
    time.sleep(1)
    c.js(0, PIN, tid); time.sleep(0.5)
    c.js(1, DIVERGE, tid); time.sleep(0.5)
    return tid


def second_load(c, i):
    mod_id = json.loads((Path(c.package) / 'theme.json').read_text())['id']
    helper = Path(c.z.profile) / 'chrome' / 'sine-mods' / 'bzf-import-again.js'
    helper.write_text(f'import("chrome://sine/content/{mod_id}/scripts/better-zen-folders.uc.mjs?v=again" + Date.now());\n')
    done = c.js(i, RELOAD, 'chrome://sine/content/bzf-import-again.js')
    c.on(i); c.m.chrome(HELPERS); wait_for(c.m, 'return __w.ready()', what='ready after second load')
    return done


def case_conflict(pkg):
    """Copies that disagree (left by 0.3.38) when the mod is loaded again without a restart,
    as Sine does after an update: the start-up pass leaves both copies as they are (no alert,
    counted as conflicting); Use Current Page waits, and an explicit Unpin URL settles both."""
    c = Case('w-conflict', pkg)
    try:
        tid = diverged_pair(c)
        before = both(c, tid)
        second_load(c, 0)
        result = json.loads(c.js(0, 'return JSON.stringify(__w.pins().result)'))
        after = both(c, tid)
        update = c.js(0, "return __w.pins().policy.update(__w.tab(arguments[0])).then(r => JSON.stringify(r))", tid)
        attempt = c.js(1, UNPIN, tid); time.sleep(0.5)
        final = both(c, tid)
        ok = (before[0]['blocked'] == 'conflicting-intent' and result.get('unresolved') == 0
              and result.get('conflicting') == 1
              and after[0]['intent'] is True and after[1]['intent'] is False
              and after[0]['pinBlocked'] is None and after[1]['pinBlocked'] is None
              and json.loads(update).get('reason') == 'conflicting-intent'
              and json.loads(attempt).get('ok') and final[0]['intent'] is False and final[1]['intent'] is False
              and final[0]['blocked'] is None and final[1]['blocked'] is None)
        return verdict(ok, f'disagreeing copies: {before}\n  loaded again in window 1: start-up pass {result}; {after}\n'
                           f'  Use Current Page in window 1 -> {update}; Unpin URL in window 2 -> {attempt}: {final}')
    finally:
        c.close()


def case_later(pkg):
    """Codex's case: window 1's copy ordinary, then Pin URL made in window 2 only (as 0.3.38
    saved it). The mod loads again in window 1 first, then window 2, then in the other order:
    window 2's later choice survives every start-up pass. Then an explicit Pin URL in window 1
    settles both copies."""
    c = Case('w-later', pkg)
    try:
        tid = c.folder_tab()
        c.open()
        time.sleep(1)
        c.js(1, DIVERGE, tid, True); time.sleep(0.5)
        before = both(c, tid)
        passes = []
        for order in ((0, 1), (1, 0)):
            for i in order:
                second_load(c, i)
                passes.append((i + 1, json.loads(c.js(i, 'return JSON.stringify(__w.pins().result)'))))
            passes.append(('states', {i: s['intent'] for i, s in both(c, tid).items()}))
        kept = all(p[1] == {0: False, 1: True} for p in passes if p[0] == 'states')
        settle = c.js(0, PIN, tid); time.sleep(0.5)
        final = both(c, tid)
        ok = (kept and all(p[1].get('unresolved') == 0 for p in passes if p[0] != 'states')
              and json.loads(settle).get('ok') and final[0]['intent'] is True and final[1]['intent'] is True
              and final[0]['blocked'] is None and final[1]['blocked'] is None)
        return verdict(ok, f'start {before}\n  start-up passes (window, result) and states: {passes}\n'
                           f'  Pin URL in window 1 -> {settle}: {final}')
    finally:
        c.close()


def case_syncoff(pkg):
    """Window sync off with two copies already open, a different page and Pin URL in window 1,
    sync back on: Zen's setter writes the saved address in both windows whatever the pref
    says, so the Pin URL record must reach both as well. No blocked command, no mismatch."""
    c = Case('w-syncoff', pkg)
    try:
        tid = c.folder_tab()
        c.open()
        time.sleep(1)
        c.js(0, "Services.prefs.setBoolPref('zen.window-sync.enabled', false); return 1")
        c.js(0, """const t = __w.tab(arguments[0]), url = 'data:text/html,<title>T2</title>moved';
t.linkedBrowser.fixupAndLoadURIString(url, {triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()});
return new Promise(r => { const check = () => t.linkedBrowser.currentURI?.spec === url ? r(1) : setTimeout(check, 100); check(); })""", tid)
        pinned = c.js(0, PIN, tid); time.sleep(0.5)
        off = both(c, tid)
        c.js(0, "Services.prefs.setBoolPref('zen.window-sync.enabled', true); return 1")
        time.sleep(0.5)
        on = both(c, tid)
        ok = (json.loads(pinned).get('ok') and on[0]['intent'] is True and on[1]['intent'] is True
              and on[0]['saved'] == on[1]['saved'] and 'moved' in (on[0]['saved'] or '')
              and on[0]['blocked'] is None and on[1]['blocked'] is None)
        return verdict(ok, f'Pin URL with sync off -> {pinned}: {off}\n  sync back on: {on}')
    finally:
        c.close()


def case_restart(pkg):
    """Copies that disagree, then a restart with both windows: what each window holds after."""
    c = Case('w-restart', pkg, {'browser.startup.page': 3})
    try:
        tid = diverged_pair(c)
        before = both(c, tid)
        profile = c.z.profile
        c.on(0)
        c.z.close(graceful=True); time.sleep(1)
        c = Case('w-restart', pkg, {'browser.startup.page': 3}, profile=profile)
        for _ in range(50):
            if len(c.all()) >= 2:
                break
            time.sleep(0.2)
        c.handles = c.all()
        for i in range(len(c.handles)):
            c.on(i); c.m.chrome(HELPERS)
            wait_for(c.m, 'return __w.ready()', what=f'window {i} ready after restart')
        time.sleep(1)
        after = {i: c.js(i, 'return __w.state(arguments[0])', tid) for i in range(len(c.handles))}
        results = {i: json.loads(c.js(i, 'return JSON.stringify(__w.pins().result)')) for i in range(len(c.handles))}
        ok = len(c.handles) == 2 and all(s['intent'] is True and s['blocked'] is None for s in after.values()) \
            and all(r.get('unresolved') == 0 for r in results.values())
        return verdict(ok, f'before restart: {before}\n  after restart ({len(c.handles)} windows): {after}; start-up passes {results}')
    finally:
        c.close()


def case_duplicate(pkg):
    c = Case('w-duplicate', pkg)
    try:
        tid = c.folder_tab()
        c.open()
        time.sleep(1)
        c.js(0, PIN, tid)
        c.js(0, f"""const t = __w.tab(arguments[0]);
const sticky = (() => {{ const seen = new Set(); const find = (o, d) => {{ if (!o || typeof o !== 'object' || seen.has(o) || d > 4) return null; seen.add(o);
  if (typeof o.setSticky === 'function' && typeof o.isSticky === 'function') return o;
  for (const k of Object.keys(o)) {{ try {{ const r = find(o[k], d + 1); if (r) return r; }} catch {{}} }} return null; }};
  return find(window.__betterZenFoldersController, 0); }})();
sticky?.setSticky(t, true); return !!sticky""", tid)
        time.sleep(0.5)
        source = both(c, tid)
        dup = c.js(0, """const t = __w.tab(arguments[0]); const d = gBrowser.duplicateTab(t);
return new Promise(r => { const check = () => d.id && d.id !== t.id && __w.tab(d.id) ? r(d.id) : setTimeout(check, 100); check(); })""", tid)
        time.sleep(3)
        state = both(c, dup)
        present = {i: s is not None for i, s in state.items()}
        def clean(s):
            return s is not None and s['intent'] is False and s['saved'] is None and not s['sticky'] and not s['restore']
        # Window 2's copy has no record until its own start-up pass or Keep URL Unpinned
        # (clean-up writes this window's copy only, as on 0.3.38).
        ok = present[0] and present[1] and clean(state[0]) and (clean(state[1]) or (
            state[1]['intent'] == 'missing' and state[1]['saved'] is None and not state[1]['sticky'] and not state[1]['restore']))
        return verdict(ok, f'source {source}\n  duplicate {dup}: {state}')
    finally:
        c.close()


def case_folderid(pkg):
    """A folder id only in window 2 (made with Zen's sync briefly off, as a stand-in for the copies
    left behind when sync misses a step). Ask the mod, from window 1, whether the id is free."""
    c = Case('w-folderid', pkg)
    try:
        c.folder_tab()
        c.open()
        time.sleep(1)
        both_id = c.js(0, "return gBrowser.tabGroups.find(g => g.label === 'Work')?.id")
        c.js(1, "Services.prefs.setBoolPref('zen.window-sync.enabled', false); return 1")
        only2 = c.js(1, """const t = __w.add('U'); const f = gZenFolders.createFolder([t], {label: 'Only here'}); return f.id""")
        time.sleep(1)
        c.js(1, "Services.prefs.setBoolPref('zen.window-sync.enabled', true); return 1")
        where = {i: c.js(i, 'return !!document.getElementById(arguments[0])', only2) for i in (0, 1)}
        # The restore code's own question, asked through the controller's restore adapters.
        ask = r"""const seen = new Set(); const find = (o, d) => { if (!o || typeof o !== 'object' || seen.has(o) || d > 5) return null; seen.add(o);
  if (typeof o.isIdFree === 'function' && typeof o.createFolder === 'function') return o;
  for (const k of Object.keys(o)) { try { const r = find(o[k], d + 1); if (r) return r; } catch {} } return null; };
const a = find(window.__betterZenFoldersController, 0); return a ? {both: a.isIdFree(arguments[0]), only2: a.isIdFree(arguments[1]), fresh: a.isIdFree('bzf-never-used-id')} : 'no adapters'"""
        free = c.js(0, ask, both_id, only2)
        ok = where == {0: False, 1: True} and isinstance(free, dict) and free['both'] is False \
            and free['only2'] is False and free['fresh'] is True
        return verdict(ok, f'id in both windows {both_id}; id only in window 2 {only2} (present {where}); '
                           f'isIdFree from window 1: {free}')
    finally:
        c.close()


def case_private(pkg):
    c = Case('w-private', pkg)
    try:
        tid = c.folder_tab()
        c.open()
        p = c.open(private=True)
        time.sleep(1)
        private_has = c.js(p, 'return !!__w.tab(arguments[0])', tid)
        c.js(0, PIN, tid); time.sleep(0.5)
        states = both(c, tid)
        mirrors = c.js(0, 'return __w.pins().adapters.getIntentTargets(__w.tab(arguments[0])).map(t => t.ownerDocument.defaultView === window ? "this" : (t.ownerDocument.defaultView.gZenWorkspaces?.isPrivateWindow ? "private" : "synced"))', tid)
        ok = states[0]['intent'] is True and states[1]['intent'] is True and 'private' not in mirrors and len(mirrors) == 2
        return verdict(ok, f'private window has the tab: {private_has}; mirrors from window 1: {mirrors}; states {states}')
    finally:
        c.close()


RELOAD = r"""const before = window.__betterZenFoldersController;
return ChromeUtils.compileScript(arguments[0]).then(s => s.executeInGlobal(window))
  .then(() => new Promise(r => setTimeout(r, 2000)))
  .then(() => ({replaced: window.__betterZenFoldersController !== before, started: !!window.__betterZenFoldersController?.started}))"""


def case_reload(pkg):
    """Load the script a second time in both windows without unloading first (Sine #790),
    then Pin URL, then unload both."""
    c = Case('w-reload', pkg)
    try:
        tid = c.folder_tab()
        c.open()
        time.sleep(1)
        reloaded = {i: second_load(c, i) for i in (0, 1)}
        pinned = c.js(0, PIN, tid); time.sleep(0.5)
        states = both(c, tid)
        unload = {i: c.js(i, "window.__betterZenFoldersController?.destroy?.(); return !window.__betterZenFoldersFolderPins") for i in (0, 1)}
        ok = json.loads(pinned).get('ok') and states[0]['intent'] is True and states[1]['intent'] is True \
            and all(r['replaced'] and r['started'] for r in reloaded.values()) and all(unload.values())
        return verdict(ok, f'second load {reloaded}; Pin URL -> {pinned}; states {states}; unloaded {unload}')
    finally:
        c.close()


def case_closing(pkg):
    """Codex re-check finding 3: a URL-pin conflict must not block Close, Unload or the close
    command (they change no URL-pin state); Use Current Page still waits."""
    c = Case('w-closing', pkg)
    try:
        # Folders made before window 2 opens: up to 0.3.39 one made with two windows open was
        # marked uncertain by window 2's copy of the mod (finding 5).
        tid = c.folder_tab()
        healthy = c.folder_tab(label='U', folder='Other')
        made = c.folder_tab(label='M', folder='Made')
        c.open()
        time.sleep(1)
        c.js(0, PIN, tid); time.sleep(0.5)
        c.js(1, DIVERGE, tid); time.sleep(0.5)
        c.js(1, DIVERGE, made, True)  # a second conflicting tab, for the close command
        # What the mod reports for a Close/Unload it handled (a refusal shows a message).
        c.js(0, """window.__closeResults = [];
const h = __w.pins().hooks, report = h.onResult;
h.onResult = r => { __closeResults.push(r); return report(r); };
gBrowser.selectedTab = __w.add('S'); return 1""")
        time.sleep(0.5)
        before = both(c, tid)
        update = c.js(0, "return __w.pins().policy.update(__w.tab(arguments[0])).then(r => JSON.stringify(r))", tid)
        event = "({preventDefault() {}, stopImmediatePropagation() {}, getModifierState: () => false})"
        unload = c.js(0, f"""const ts = [__w.tab(arguments[0]), __w.tab(arguments[1])];
return Promise.resolve(gZenPinnedTabManager.onCloseTabShortcut({event}, ts, {{alwaysUnload: true}}))
  .then(r => JSON.stringify({{r, pending: ts.map(t => t.hasAttribute('pending'))}}))""", tid, healthy)
        # Ctrl+W reaches cmd_close as a XUL command event (doCommand() skips DOM listeners).
        command = c.js(0, """const t = __w.tab(arguments[0]); gBrowser.selectedTab = t; __closeResults.length = 0;
const e = document.createEvent('XULCommandEvent');
e.initCommandEvent('command', true, true, window, 0, false, false, false, false, 0, null, 0);
document.getElementById('cmd_close').dispatchEvent(e);
return new Promise(r => setTimeout(() => r(JSON.stringify({handled: e.defaultPrevented, results: __closeResults,
  closed: !t.isConnected || t.closing})), 1500))""", made)
        c.js(0, "gBrowser.selectedTab = __w.add('S2'); return 1")
        shortcut = c.js(0, f"""const t = __w.tab(arguments[0]);
return Promise.resolve(gZenPinnedTabManager.onCloseTabShortcut({event}, t, {{}}))
  .then(r => new Promise(done => setTimeout(() => done(JSON.stringify({{r, closed: !t.isConnected || t.closing}})), 1000)))""", tid)
        u, cm, sh = json.loads(unload), json.loads(command), json.loads(shortcut)
        ok = (before[0]['blocked'] == 'conflicting-intent' and json.loads(update).get('reason') == 'conflicting-intent'
              and (u.get('r') or {}).get('ok') and u.get('pending') == [True, True]
              # The folder-close handler (undo record) takes cmd_close for a folder tab before
              # the URL-pin hooks, in every build so far: handled, closed, no refusal reported.
              and cm.get('handled') and cm.get('closed') and all(r.get('ok') for r in cm['results'])
              and (sh.get('r') or {}).get('ok') and sh.get('closed'))
        return verdict(ok, f'disagreeing copies: blocked {before[0]["blocked"]}; Use Current Page -> {update}\n'
                           f'  Unload shortcut on it and a healthy tab -> {unload}\n'
                           f'  close command on a second disagreeing tab -> {command}\n  Close shortcut -> {shortcut}')
    finally:
        c.close()


def case_unlisted(pkg):
    """Zen's setter writes the copy it finds by id in each window's document, even one missing
    from that window's workspace list. The mod finds its copies the same way, so Pin URL
    writes both choices (82a69a5 refused here; 6526b4b left window 2's copy ordinary)."""
    c = Case('w-unlisted', pkg)
    try:
        tid = c.folder_tab()
        c.open()
        time.sleep(1)
        c.js(1, "gZenWorkspaces._allStoredTabs = gZenWorkspaces.allStoredTabs.filter(t => t.id !== arguments[0]); return 1", tid)
        pinned = c.js(0, PIN, tid); time.sleep(0.5)
        hidden = both(c, tid)
        c.js(1, "gZenWorkspaces._allStoredTabs = null; return 1")
        ok = (json.loads(pinned).get('ok') and hidden[0]['intent'] is True and hidden[1]['intent'] is True
              and hidden[0]['saved'] == hidden[1]['saved'] and hidden[0]['blocked'] is None)
        return verdict(ok, f'window 2\'s copy hidden from its workspace list; Pin URL in window 1 -> {pinned}: {hidden}')
    finally:
        c.close()


def case_besteffort(pkg):
    """The other window's copy is written best effort. With its record write failing
    (injected), Pin URL still succeeds in window 1 and window 2's copy keeps its old choice:
    a disagreement, not a mark. It survives the mod loading again; one Unpin URL click in
    window 2 settles both copies."""
    c = Case('w-besteffort', pkg)
    try:
        tid = c.folder_tab()
        c.open()
        time.sleep(1)
        c.js(0, f"""const a = __w.pins().adapters; window.__set = a.setTabValue;
a.setTabValue = (t, k, v) => {{ if (k === '{INTENT_KEY}' && t.ownerDocument !== document) throw new Error('injected');
  return __set(t, k, v); }}; return 1""")
        pinned = c.js(0, PIN, tid); time.sleep(0.5)
        left = both(c, tid)
        c.js(0, "__w.pins().adapters.setTabValue = __set; return 1")
        second_load(c, 0)
        result = json.loads(c.js(0, 'return JSON.stringify(__w.pins().result)'))
        settle = c.js(1, UNPIN, tid); time.sleep(0.5)
        final = both(c, tid)
        ok = (json.loads(pinned).get('ok') and left[0]['intent'] is True and left[1]['intent'] is False
              and left[0]['blocked'] == 'conflicting-intent' and left[0]['pinBlocked'] is None
              and result.get('conflicting') == 1 and result.get('unresolved') == 0
              and json.loads(settle).get('ok') and final[0]['intent'] is False and final[1]['intent'] is False
              and final[0]['blocked'] is None and final[1]['blocked'] is None)
        return verdict(ok, f'window 2\'s record write fails; Pin URL in window 1 -> {pinned}: {left}\n'
                           f'  loaded again in window 1: start-up pass {result}\n  Unpin URL in window 2 -> {settle}: {final}')
    finally:
        c.close()


MENU = """const tab = __w.tab(arguments[0]); TabContextMenu.contextTab = tab; __w.pins().presentation.showMenu();
const item = document.getElementById('better-zen-folders-' + arguments[2]);
const out = {label: item?.label, disabled: item?.disabled, hidden: item?.hidden};
if (arguments[1] && item && !item.disabled && !item.hidden) item.doCommand();
return JSON.stringify(out);"""
EVENT = "({preventDefault() {}, stopImmediatePropagation() {}, getModifierState: () => false})"
UNLOAD = f"""const t = __w.tab(arguments[0]);
return Promise.resolve(gZenPinnedTabManager.onCloseTabShortcut({EVENT}, [t], {{alwaysUnload: true}}))
  .then(r => JSON.stringify({{r, pending: t.hasAttribute('pending')}}))"""


def menu(c, i, tid, click=False, name='pin-url'):
    return json.loads(c.js(i, MENU, tid, click, name))


KEEP = {'label': 'Keep URL Unpinned', 'disabled': False, 'hidden': False}


ERRORS = """window.__errors = []; const a = __w.pins().adapters, report = a.reportError;
a.reportError = e => { __errors.push(String(e?.message ?? e)); return report(e); }; return 1"""


def made_folder(c):
    """A folder made while two windows are open; returns the tab's sync id. The mod's errors
    in each window are collected in window.__errors."""
    c.open()
    time.sleep(1)
    for i in (0, 1):
        c.js(i, ERRORS)
    tid = c.folder_tab(label='M', folder='Made', seed=False)
    time.sleep(2)
    c.js(0, "gBrowser.selectedTab = __w.add('S'); return 1")
    return tid


def case_madefolder(pkg):
    """Finding 5: up to 0.3.39 a folder made while two windows are open was marked uncertain by
    window 2's copy of the mod ("Moved explicit pin has no saved baseline": Zen's mirrored move
    taken for a pin). 0.3.40: no error, no mark and no record yet; Close and Unload work all
    the same. Window 2's copy holds only about:blank. Keep URL Unpinned records "ordinary" and saves no address."""
    c = Case('w-madefolder', pkg)
    try:
        tid = made_folder(c)
        errors = [c.js(i, 'return __errors') for i in (0, 1)]
        marked = [c.js(i, "return __w.pins().adapters.coordinator.uncertain.has(arguments[0])", tid) for i in (0, 1)]
        history = c.js(1, "return JSON.parse(SessionStore.getTabState(__w.tab(arguments[0]))).entries?.map(e => e.url)", tid)
        before = both(c, tid)
        closing = c.js(0, "return __w.pins().policy.blocked(__w.tab(arguments[0]), {closing: true})", tid)
        offered = [menu(c, 1, tid), menu(c, 1, tid, name='keep-url')]
        pin = c.js(1, PIN, tid); time.sleep(0.5)
        clicked = menu(c, 1, tid, True, 'keep-url'); time.sleep(0.8)
        after = both(c, tid)
        closing_after = c.js(0, "return __w.pins().policy.blocked(__w.tab(arguments[0]), {closing: true})", tid)
        then = menu(c, 1, tid)
        blank = c.js(1, PIN, tid); time.sleep(0.5)
        final = both(c, tid)
        u = json.loads(c.js(0, UNLOAD, tid))
        ok = (errors == [[], []] and marked == [False, False] and closing is None
              and all(s['intent'] == 'missing' and s['blocked'] == 'unknown-intent' for s in before.values())
              and offered[0]['label'] == 'Pin URL' and offered[0]['disabled'] is True
              and offered[1] == KEEP and json.loads(pin).get('ok') is False and clicked == KEEP
              and after[0]['intent'] is False and after[1]['intent'] is False
              and after[0]['saved'] is None and after[1]['saved'] is None and closing_after is None
              and then['label'] == 'Pin URL' and menu(c, 1, tid, name='keep-url')['hidden'] is True and all(s['saved'] != 'about:blank' and s['intent'] is not True for s in final.values())
              and (u.get('r') or {}).get('ok') and u.get('pending'))
        return verdict(ok, f'folder made with two windows open (window 2 history {history}): errors {errors}; marked {marked}; {before}\n'
                           f'  Close/Unload check -> {closing}; window 2 menu {offered}; Pin URL -> {pin}\n'
                           f'  Keep URL Unpinned in window 2: {after}; Close/Unload check -> {closing_after}; menu then {then}\n'
                           f'  Pin URL on window 2\'s placeholder copy -> {blank}: {final}\n  Unload shortcut -> {u}')
    finally:
        c.close()


def case_madepin(pkg):
    """A new folder tab in one window has no record (0.3.38 greys out Pin URL until a restart):
    Pin URL and Keep URL Unpinned are both offered. Then the two-window fresh folder: Pin URL
    from window 1, which shows the real page, pins both copies with that address."""
    c = Case('w-madepin', pkg)
    try:
        one = c.folder_tab(label='O', folder='One', seed=False)
        time.sleep(1)
        single = [menu(c, 0, one), menu(c, 0, one, name='keep-url')]
        c.js(0, "gBrowser.selectedTab = __w.add('S0'); return 1")
        tid = made_folder(c)
        offered = [menu(c, 0, tid), menu(c, 0, tid, name='keep-url')]
        clicked = menu(c, 0, tid, True); time.sleep(0.8)
        after = both(c, tid)
        closing = c.js(0, "return __w.pins().policy.blocked(__w.tab(arguments[0]), {closing: true})", tid)
        u = json.loads(c.js(0, UNLOAD, tid))
        page = 'data:text/html,<title>M</title>M'
        ok = (single[0]['label'] == 'Pin URL' and single[0]['disabled'] is False and single[1] == KEEP
              and offered[0] == {'label': 'Pin URL', 'disabled': False, 'hidden': False} and offered[1] == KEEP
              and after[0]['intent'] is True and after[1]['intent'] is True
              and after[0]['saved'] == page and after[1]['saved'] == page and closing is None
              and (u.get('r') or {}).get('ok') and u.get('pending'))
        return verdict(ok, f'new folder tab in one window: menu {single}\n  fresh two-window folder: window 1 menu {offered}\n'
                           f'  Pin URL in window 1 ({clicked}): {after}; Close/Unload check -> {closing}\n  Unload shortcut -> {u}')
    finally:
        c.close()


def case_reloaded(pkg):
    """The fresh folder above, then the mod loads again in both windows (as after a Sine update):
    the start-up pass fills "ordinary" records and nothing is blocked (0.3.39: the shared mark
    stayed). A mark from another cause, set by hand here, still gets Keep URL Unpinned, which
    frees the tab."""
    c = Case('w-reloaded', pkg)
    try:
        tid = made_folder(c)
        loads = [second_load(c, i) for i in (0, 1)]
        clean = both(c, tid)
        c.js(0, "__w.pins().adapters.coordinator.uncertain.add(arguments[0]); return 1", tid)
        before = both(c, tid)
        offered = [menu(c, i, tid, name='keep-url') for i in (0, 1)]
        clicked = menu(c, 0, tid, True, 'keep-url'); time.sleep(0.8)
        after = both(c, tid)
        closing = c.js(0, "return __w.pins().policy.blocked(__w.tab(arguments[0]), {closing: true})", tid)
        u = json.loads(c.js(0, UNLOAD, tid))
        ok = (all(s['intent'] is False and s['blocked'] is None for s in clean.values())
              and before[0]['blocked'] == 'uncertain-state'
              and all(m == KEEP for m in offered)
              and after[0]['intent'] is False and after[1]['intent'] is False
              and after[0]['blocked'] is None and after[1]['blocked'] is None and closing is None
              and (u.get('r') or {}).get('ok') and u.get('pending'))
        return verdict(ok, f'loaded again in both windows {loads}: {clean}\n  marked by hand: {before}\n  menus {offered}\n'
                           f'  Keep URL Unpinned in window 1 ({clicked}): {after}; Close/Unload check -> {closing}\n'
                           f'  Unload shortcut -> {u}')
    finally:
        c.close()


CLOSE_CMD = """const t = __w.tab(arguments[0]); gBrowser.selectedTab = t;
const e = document.createEvent('XULCommandEvent');
e.initCommandEvent('command', true, true, window, 0, false, false, false, false, 0, null, 0);
document.getElementById('cmd_close').dispatchEvent(e);
return new Promise(r => setTimeout(() => r(!t.isConnected || t.closing), 1500))"""
PIN_CLOSE_BUTTON = f"""const t = __w.tab(arguments[0]);
return Promise.resolve(gZenPinnedTabManager.onCloseTabShortcut({EVENT}, t, {{}}))
  .then(r => new Promise(done => setTimeout(() => done(JSON.stringify({{r, closed: !t.isConnected || t.closing}})), 1000)))"""


def case_freshclose(pkg):
    """Tabs that have existed a moment, moved into a new folder and into an existing one, then
    closed or unloaded at once: one window, then two (window 2's copy of a moved tab has no
    Pin URL record). Before this fix (4227a29) a copy with no record refused Zen's pinned-tab
    × button (onCloseTabShortcut) and Unload (unknown-intent); Ctrl+W reached the
    folder-close handler first."""
    c = Case('w-freshclose', pkg)
    try:
        def moved(i, label, existing=None):
            tid = c.js(i, """const t = __w.add(arguments[0]);
return new Promise(r => { const check = () => t.id ? r(t.id) : setTimeout(check, 100); check(); })""", label)
            time.sleep(1)
            if existing:
                c.js(i, "gBrowser.moveTabToExistingGroup(__w.tab(arguments[0]), __w.tab(arguments[1]).closest('zen-folder')); return 1", tid, existing)
            else:
                c.js(i, "gZenFolders.createFolder([__w.tab(arguments[0])], {label: arguments[0]}); return 1", tid)
            time.sleep(1.5)
            return tid
        def check(window, tabs):
            records = [c.js(window, 'return __w.state(arguments[0]).intent', t) for t in tabs.values()]
            u = json.loads(c.js(window, UNLOAD, tabs['new']))
            btn = json.loads(c.js(window, PIN_CLOSE_BUTTON, tabs['existing']))
            cmd = c.js(window, CLOSE_CMD, tabs['close'])
            ok = ((u.get('r') or {}).get('ok') and u.get('pending') and (btn.get('r') or {}).get('ok')
                  and btn.get('closed') and cmd)
            return ok, f'records {records}; Unload (new folder) -> {u}; ' \
                       f'pinned-tab x button (existing folder) -> {btn}; Ctrl+W command -> closed {cmd}'
        one = {'new': moved(0, 'A')}
        one['existing'] = moved(0, 'B', one['new']); one['close'] = moved(0, 'C', one['new'])
        one_records = [c.js(0, 'return __w.state(arguments[0]).intent', t) for t in one.values()]
        ok1, d1 = check(0, one)
        c.open(); time.sleep(1)
        for i in (0, 1):
            c.js(i, ERRORS)
        two = {'new': moved(0, 'D')}
        two['existing'] = moved(0, 'E', two['new']); two['close'] = moved(0, 'F', two['new'])
        window2 = [c.js(1, 'return __w.state(arguments[0]).intent', t) for t in two.values()]
        # Window 2's copy is never loaded until shown, and Zen can't unload a tab that isn't
        # loaded (no 'pending' after it): show it once first.
        c.js(1, "gBrowser.selectedTab = __w.tab(arguments[0]); return 1", two['new']); time.sleep(2)
        c.js(1, "gBrowser.selectedTab = __w.add('S'); return 1"); time.sleep(1)
        ok2, d2 = check(1, two)
        errors = [c.js(i, 'return __errors') for i in (0, 1)]
        ok = ok1 and ok2 and one_records == [False] * 3 and window2 == ['missing'] * 3 and errors == [[], []]
        return verdict(ok, f'one window: {d1}\n  two windows, moved in window 1, acted on in window 2 '
                           f'(window 2 records {window2}): {d2}; errors {errors}')
    finally:
        c.close()


def case_moved(pkg):
    """Window 2's copy URL-pinned and window 1's ordinary (as 0.3.38 leaves them); the tab is
    moved to another folder from window 1. Each copy keeps its choice."""
    c = Case('w-moved', pkg)
    try:
        tid = c.folder_tab()
        dest_tab = c.folder_tab(label='D', folder='Destination')
        c.open()
        time.sleep(1)
        pinned = c.js(1, PIN, tid); time.sleep(0.5)
        c.js(0, DIVERGE, tid, False); time.sleep(0.5)
        before = both(c, tid)
        dest = c.js(0, """const t = __w.tab(arguments[0]), to = __w.tab(arguments[1]).closest('zen-folder');
gBrowser.moveTabToExistingGroup(t, to); return to.id""", tid, dest_tab)
        time.sleep(2)
        where = [c.js(i, "return __w.tab(arguments[0])?.closest('zen-folder')?.id", tid) for i in (0, 1)]
        after = both(c, tid)
        ok = (json.loads(pinned).get('ok') and before[0]['intent'] is False and before[1]['intent'] is True
              and where == [dest, dest] and after[0]['intent'] is False and after[1]['intent'] is True
              and after[1]['saved'] is not None)
        return verdict(ok, f'Pin URL in window 2 -> {pinned}, window 1 set ordinary: {before}\n'
                           f'  moved to {dest} from window 1 (folders {where}): {after}')
    finally:
        c.close()


CASES = {'intent': case_intent, 'newwindow': case_newwindow, 'conflict': case_conflict, 'later': case_later, 'syncoff': case_syncoff, 'restart': case_restart, 'duplicate': case_duplicate,
         'folderid': case_folderid, 'private': case_private, 'reload': case_reload, 'closing': case_closing, 'unlisted': case_unlisted, 'besteffort': case_besteffort,
         'madefolder': case_madefolder, 'madepin': case_madepin, 'reloaded': case_reloaded, 'moved': case_moved,
         'freshclose': case_freshclose}


def main(argv):
    pkg = BUILD
    if '--package' in argv:
        i = argv.index('--package'); pkg = Path(argv[i + 1]).resolve(); del argv[i:i + 2]
    version = json.loads((pkg / 'theme.json').read_text())['version']
    names = [a for a in argv if not a.startswith('--')] or list(CASES)
    failures = 0
    for name in names:
        try:
            status, detail = CASES[name](pkg)
        except Exception as error:  # noqa: BLE001
            status, detail = 'ERROR', repr(error)
        status = status or 'INFO'
        failures += status in ('FAIL', 'ERROR')
        print(f'[{status}] {name} ({version}): {detail}', flush=True)
    return 1 if failures else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))

"""Native checks for nested-folder undo (0.3.36, restore side) in disposable Zen 1.25.1b profiles.

Each case starts a fresh profile on a private Xvfb display, builds the test tree
Outer{A, Sub{B, Deep{C}, D}, E} (Sub collapsed) plus loose tabs Keep and Keep2, deletes,
undoes and compares the sidebar. "build" is this checkout's better-zen-folders/; "main"
is the comparison package: 0.3.35, the last version before nested undo, exported from a
fixed commit (COMPARE_REF, 298bcd2, the 0.3.35 merge on main; override with
NESTED_UNDO_COMPARE_REF) into .backup-scratch/, a folder per commit. The versions the cases
expect are read from the two packages' theme.json, and checked against the build reported
by the running window.
Real input (xdotool) is used for Ctrl+Shift+T, the "Leave page?" prompt, the delete question
and the Recently Closed menu. Never point this at an everyday profile.

    python3 development/better-zen-folders/tools/nested_undo_native.py [--main] [--versions] [case ...]

--versions only stages both packages, prints their versions and starts one Zen per package
to read the build it loads.

Cases: outer sub lastsub restart leave badnote records-plain records-reentrant records-sync
sync2 three menu1 menu2 state lifetime removal between private excluded regress split-sub
split-outer live-inside live-self redelete separate separate-token nonote allsub redelete1
startup roundtrip substitute twoundo. Without names, all run. records-* run both the build and main themselves
and compare what Firefox records (every field but the mod's own custom values). A case prints
PASS or FAIL for the build, or INFO when it only records what happens (three, redelete, regress,
split-*, live-*, allsub, twoundo); with --main it also prints main's result (no verdict).
A restart into another package re-stages it into the profile; each case that switches
reports the build running in the window. The live-* cases serve an RSS
feed on 127.0.0.1 (Zen's live-folder fetch needs HTTP); nothing leaves the machine.
Environment: ZENSHOT_DISPLAY (default 127.0.0.1:91), XDOTOOL.
"""
import json, os, shutil, subprocess, sys, time
from pathlib import Path

WT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(WT / 'development' / 'tools'))
import zenprobe  # noqa: E402
from zenshot import Screen, _env  # noqa: E402

BUILD = WT / 'better-zen-folders'
MOD_ID = json.loads((BUILD / 'theme.json').read_text())['id']
BUILD_VERSION = json.loads((BUILD / 'theme.json').read_text())['version']
COMPARE_REF = os.environ.get('NESTED_UNDO_COMPARE_REF', '298bcd2')
DISPLAY = os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:91')
XDO = Path(os.environ.get('XDOTOOL') or zenprobe.SHARED / 'xdo' / 'root' / 'usr' / 'bin' / 'xdotool')
XENV = _env(DISPLAY)
XENV['LD_LIBRARY_PATH'] = f"{XDO.parents[1] / 'lib' / 'x86_64-linux-gnu'}:{XENV.get('LD_LIBRARY_PATH', '')}"
OUT = zenprobe.HERE / 'nested-undo-native'
# Default configuration, with Pin URL consent given as after "Enable Pinned URLs in Folders".
PREFS = {'better-zen-folders.folder-url-pins-consent-version': 1,
         'zen.pinned-tab-manager.restore-pinned-tabs-to-pinned-url': False,
         'zen.window-sync.enabled': True}
FULL = 'Outer{A,Sub*{B,Deep{C},D},E}'

# Marionette dismisses Zen's own window-modal question on its next command (it ignores the
# unhandledPromptBehavior capability here), so while the question is open only xdotool and
# a file written by an in-browser poller are used.
WATCH_QUESTION = r"""const path = arguments[0];
const timer = setInterval(() => {
  try {
    const frame = gDialogBox?.dialog?._frame; const args = frame?.contentWindow?.arguments?.[0];
    const button = frame?.contentDocument?.querySelector('dialog')?.getButton('accept');
    const r = button?.getBoundingClientRect(); if (!args || !r?.width) return;
    const w = button.ownerDocument.defaultView;
    clearInterval(timer);
    IOUtils.writeJSON(path, {text: args.getProperty('text'),
      x: Math.round(w.mozInnerScreenX + r.left + r.width / 2), y: Math.round(w.mozInnerScreenY + r.top + r.height / 2)});
  } catch {}
}, 100);
setTimeout(() => clearInterval(timer), 15000); return 1"""


def answer_question(c, shot):
    """Middle-click Outer's name, wait for the delete question, screenshot it, click Delete Folder."""
    path = Path(c.z.profile) / 'question.json'
    path.unlink(missing_ok=True)
    c.m.chrome(WATCH_QUESTION, str(path))
    focus_x_window(c.m)
    click(c.m, OUTER_LABEL, wait=0.5, button='2')
    for _ in range(100):
        if path.exists():
            try:
                found = json.loads(path.read_text()); break
            except ValueError:
                pass
        time.sleep(0.15)
    else:
        raise RuntimeError('the delete question did not appear')
    time.sleep(0.6)
    c.shot(shot, crop=(0, 0, 1280, 800))
    xdo('mousemove', str(found['x']), str(found['y'])); xdo('click', '1', pause=2.5)
    return found['text']

JS_HELPERS = r"""
window.__p = {
  add(w, n, url) { return w.gBrowser.addTrustedTab(url || ('data:text/html,<title>'+n+'</title>'+n), {skipAnimation:true}); },
  isTab(c) { return c.localName === 'tab' || (c.getAttribute && c.hasAttribute('linkedpanel')); },
  walk(node) {
    const out = [];
    for (const c of node.querySelector(':scope > .tab-group-container')?.children ?? []) {
      if (c.classList.contains('zen-tab-group-start')) continue;
      if (__p.isTab(c)) { if (!c.hasAttribute('zen-empty-tab')) out.push(c.label); }
      else if (gBrowser.isTabGroup(c) || c.isZenFolder !== undefined)
        out.push({label: c.label, folder: !!c.isZenFolder, collapsed: c.collapsed, kids: __p.walk(c)});
      else if (gBrowser.isSplitViewWrapper?.(c)) out.push({label: 'split', folder: false, split: true, kids: [...c.tabs].map(t => t.label)});
    }
    return out;
  },
  tree(w = window) {
    const res = [];
    for (const c of w.gZenWorkspaces.pinnedTabsContainer.children) {
      if (w.gBrowser.isTabGroup(c)) res.push({label: c.label, folder: !!c.isZenFolder, collapsed: c.collapsed, kids: __p.walk(c)});
      else if (w.gBrowser.isTab(c) && !c.hasAttribute('zen-empty-tab')) res.push('pin:' + c.label);
    }
    const loose = [...w.gBrowser.tabs].filter(t => !t.pinned && !t.hasAttribute('zen-empty-tab')).map(t => t.label);
    return {pinned: res, loose};
  },
  labels() { return [...gBrowser.tabs].filter(t => !t.hasAttribute('zen-empty-tab')).map(t => t.label).sort(); },
  folder(n) { return gBrowser.tabGroups.find(g => g.label === n && g.isZenFolder); },
};
"""
DEEP = r"""const A=__p.add(window,'A'),B=__p.add(window,'B'),C=__p.add(window,'C'),D=__p.add(window,'D'),E=__p.add(window,'E');
__p.add(window,'Keep');__p.add(window,'Keep2');
window.__outer=gZenFolders.createFolder([A,E],{label:'Outer'});
const s=gZenFolders.createFolder([B,D],{label:'Sub',insertAfter:A});
window.__sub=s; window.__deep=gZenFolders.createFolder([C],{label:'Deep',insertAfter:B}); s.collapsed = true; return 1;"""
REFIND = "for (const n of ['Outer', 'Sub', 'Deep']) window['__' + n.toLowerCase()] = __p.folder(n); return 1"
UNDO_COMMAND = "document.getElementById('History:RestoreLastClosedTabOrWindowOrSession').doCommand(); return 1"
# Finds an element by a CSS selector in this window, or by a JS body that returns it,
# and returns its screen centre (left part) in one script: elements in dialogs live in other
# documents, which Marionette can't pass back as references.
def pos_script(target):
    find = f"document.querySelector({json.dumps(target)})" if not target.startswith('js:') else f"(() => {{ {target[3:]} }})()"
    return ("const el = " + find + ";\n"
            "if (!el || !el.getBoundingClientRect) return null; const r = el.getBoundingClientRect();\n"
            "if (!r.width || !r.height) return null; const w = el.ownerGlobal || el.ownerDocument.defaultView; let x = w.mozInnerScreenX, y = w.mozInnerScreenY;\n"
            "return [Math.round(x + r.left + Math.min(r.width / 2, 40)), Math.round(y + r.top + r.height / 2)];")


STATE = '(s=>typeof s==="string"?JSON.parse(s):s)(SessionStore.getWindowState(window))'
OUTER_LABEL = 'js:return window.__outer.labelElement'
CLOSED = f'return ({STATE}.windows[0].closedGroups||[]).map(g=>g.name+":"+g.tabs.length)'


def fmt(n):
    if isinstance(n, str):
        return n
    return n['label'] + ('' if n.get('folder') or n.get('split') else '[G]') + ('*' if n.get('collapsed') else '') \
        + '{' + ','.join(fmt(k) for k in n['kids']) + '}'


def tree(m):
    t = m.chrome('return __p.tree()')
    return ' '.join(fmt(n) for n in t['pinned']) + (' loose=' + ','.join(t['loose']) if t['loose'] else '')


def labels(m):
    return m.chrome('return __p.labels()')


def wait_for(m, script, tries=100, delay=0.15):
    for _ in range(tries):
        r = m.chrome(script)
        if r:
            return r
        time.sleep(delay)
    raise RuntimeError('timeout: ' + script)


def xdo(*args, pause=0.4):
    subprocess.run([str(XDO), *args], env=XENV, check=True, capture_output=True)
    time.sleep(pause)


def focus_x_window(m):
    """Xvfb has no window manager: X focus follows the pointer, so a mouse move closes Zen's
    popups. Give the current window explicit X focus (found by a temporary title) first."""
    m.chrome("window.__savedTitle = document.title; document.title = 'NESTED-UNDO-FOCUS'; return 1")
    time.sleep(0.5)
    wid = subprocess.run([str(XDO), 'search', '--name', 'NESTED-UNDO-FOCUS'], env=XENV,
                         capture_output=True, text=True).stdout.split()
    m.chrome("document.title = window.__savedTitle; return 1")
    if not wid:
        raise RuntimeError('Zen window not found on the X display')
    xdo('windowraise', wid[0]); xdo('windowfocus', wid[0])
    m.chrome('window.focus(); gBrowser.selectedBrowser.focus(); return 1')


def click(m, target, wait=1.0, button='1'):
    pos = None
    for _ in range(30):
        pos = m.chrome(pos_script(target))
        if pos:
            break
        time.sleep(0.2)
    if not pos:
        raise RuntimeError(f'not visible: {target}')
    xdo('mousemove', str(pos[0]), str(pos[1])); xdo('click', button, pause=wait)


def real_undo(m, wait=3.5):
    focus_x_window(m)
    xdo('key', 'ctrl+shift+t', pause=wait)


class Windows:
    def __init__(self, m):
        self.m = m
        m.command('Marionette:SetContext', {'value': 'chrome'})
        self.handles = [m.command('WebDriver:GetWindowHandle')['value']]

    def open(self, private=False):
        before = set(self.all())
        self.m.chrome(f"OpenBrowserWindow({{private: {str(private).lower()}}}); return 1")
        for _ in range(100):
            new = [h for h in self.all() if h not in before]
            if new:
                break
            time.sleep(0.2)
        self.handles.append(new[0])
        self.on(new[0])
        wait_for(self.m, 'return !!window.__betterZenFoldersController?.started || !!window.gZenWorkspaces?.pinnedTabsContainer')
        time.sleep(1.5)
        self.m.chrome(JS_HELPERS)
        return new[0]

    def all(self):
        hs = self.m.command('WebDriver:GetWindowHandles')
        return hs if isinstance(hs, list) else hs['value']

    def on(self, h):
        self.m.command('WebDriver:SwitchToWindow', {'handle': h, 'focus': False})


def main_package():
    """The comparison package at COMPARE_REF, cached per resolved commit."""
    commit = subprocess.run(['git', '-C', str(WT), 'rev-parse', '--verify', COMPARE_REF + '^{commit}'],
                            capture_output=True, text=True, check=True).stdout.strip()
    dest = zenprobe.HERE / f'nested-undo-compare-{commit[:12]}'
    if not (dest / 'better-zen-folders' / 'theme.json').exists():
        dest.mkdir(parents=True, exist_ok=True)
        archive = subprocess.run(['git', '-C', str(WT), 'archive', commit, 'better-zen-folders'],
                                 capture_output=True, check=True).stdout
        subprocess.run(['tar', '-x', '-C', str(dest)], input=archive, check=True)
    return dest / 'better-zen-folders'


def compare_version():
    return json.loads((main_package() / 'theme.json').read_text())['version']


# The build actually running in the window: the mod's diagnostics recorder reports the
# version compiled into the loaded script (0.3.35 and later have it).
LOADED_BUILD = r"""const seen = new Set();
function find(o, d) { if (!o || typeof o !== 'object' || seen.has(o) || d > 4) return null; seen.add(o);
  if (typeof o.snapshot === 'function' && 'droppedEvents' in o) return o;
  for (const k of Object.keys(o)) { try { const r = find(o[k], d + 1); if (r) return r; } catch {} } return null; }
const recorder = find(window.__betterZenFoldersController, 0);
try { return recorder ? recorder.snapshot().diagnosticBuild : null; } catch (e) { return 'error: ' + e; }"""


class Case:
    def __init__(self, screen, name, package, prefs=None, profile=None, mods=None, sine=True):
        p = dict(PREFS); p.update(prefs or {})
        self.screen, self.name, self.sine = screen, name, sine
        self.package = package
        self.z = screen.zen(name, mods=[package] if mods is None else mods, prefs=p, profile=profile, sine=sine)
        assert self.z.ready()
        self.m = self.z.m
        self.m.sock.settimeout(180)
        self.m.command('WebDriver:SetTimeouts', {'script': 90000})
        if mods is None or mods:
            wait_for(self.m, 'return !!window.__betterZenFoldersController?.started')
        else:
            wait_for(self.m, 'return !!window.gZenWorkspaces?.pinnedTabsContainer')
        screen.fit(self.z)
        self.m.chrome(JS_HELPERS)
        self.w = Windows(self.m)
        self.loaded = self.m.chrome(LOADED_BUILD) if mods is None or mods else None

    def build(self):
        self.m.chrome(DEEP); time.sleep(2.5)
        # Until SessionStore has each new tab's page, it counts as having no page to keep.
        wait_for(self.m, "return [...gBrowser.tabs].filter(t => /^[A-E]$/.test(t.label)).every(t => SessionStore.shouldSaveTabsToGroup([t]))")
        return tree(self.m)

    def delete(self, which='__outer'):
        # An undo creates new folder elements: look the folder up again each time.
        self.m.chrome(REFIND)
        started = self.m.chrome(f'const f = window.{which}; window.__deleting = f; return f?.isConnected ? f.delete().then(() => 1) : null')
        if started != 1:
            raise RuntimeError(f'{which} is not in the window')
        wait_for(self.m, 'return !window.__deleting.isConnected')
        time.sleep(1.5)

    def restart(self, package, prefs=None, mods=None):
        profile = self.z.profile
        self.z.close(graceful=True); time.sleep(1)
        if mods is None and Path(package).resolve() != Path(self.package).resolve():
            # zenprobe installs mods only into a fresh profile: stage the other package
            # into this one, as a Sine update would, and drop the startup cache so the
            # new script is compiled.
            target = Path(profile) / 'chrome' / 'sine-mods'
            shutil.rmtree(target)
            zenprobe.install_mods(target, [package])
            shutil.rmtree(Path(profile) / 'startupCache', ignore_errors=True)
        p = dict(prefs or {}); p.setdefault('browser.startup.page', 3)
        return Case(self.screen, self.name, package, p, profile=profile, mods=mods, sine=self.sine)

    def shot(self, label, crop=(0, 0, 340, 800)):
        OUT.mkdir(parents=True, exist_ok=True)
        path = OUT / f'{label}.png'
        self.screen.grab(str(path), crop=crop)
        return path

    def close(self):
        profile = self.z.profile
        try:
            self.z.close()
        finally:
            shutil.rmtree(profile, ignore_errors=True)


def verdict(ok, detail):
    return ('PASS' if ok else 'FAIL'), detail


# ---------------------------------------------------------------- cases

def case_outer(s, pkg, variant):
    """The user's path: middle-click the folder's name, read the question, click Delete Folder,
    press Ctrl+Shift+T. Screenshot after undo for the eye check."""
    c = Case(s, f'nu-outer-{variant}', pkg)
    try:
        before = c.build()
        question = answer_question(c, f'outer-{variant}-question')
        closed = c.m.chrome(CLOSED)
        real_undo(c.m)
        after = tree(c.m)
        shot = c.shot(f'outer-{variant}-after-ctrl-shift-t')
        ok = after.startswith(FULL) and 'Right after deleting' in question
        return verdict(ok, f'question: {question}\n  before {before}\n  closed {closed}\n  after real Ctrl+Shift+T: {after}\n  screenshot {shot}')
    finally:
        c.close()


def case_sub(s, pkg, variant):
    c = Case(s, f'nu-sub-{variant}', pkg)
    try:
        c.build()
        c.delete('__sub')
        closed = c.m.chrome(CLOSED)
        real_undo(c.m)
        after = tree(c.m)
        return verdict(after.startswith(FULL), f'closed {closed}; after real Ctrl+Shift+T: {after}')
    finally:
        c.close()


def case_restart(s, pkg, variant):
    c = Case(s, f'nu-restart-{variant}', pkg, {'browser.startup.page': 3})
    try:
        c.build(); c.delete()
        c = c.restart(pkg)
        time.sleep(2)
        real_undo(c.m)
        after = tree(c.m)
        return verdict(after.startswith(FULL), f'after restart and real Ctrl+Shift+T: {after}')
    finally:
        c.close()


GUARD_PAGE = "data:text/html,<title>B</title><script>onbeforeunload=e=>{e.preventDefault();e.returnValue='x'}</script>B"
PROMPT_BUTTON = r"""js:for (const t of gBrowser.tabs) {
  const d = t.linkedBrowser?.tabDialogBox?.getContentDialogManager?.()?._dialogs?.[0];
  const doc = d?._frame?.contentDocument; const dlg = doc?.querySelector('dialog'); if (!dlg) continue;
  let b; try { b = dlg.getButton('BUTTON'); } catch { continue; } if (b?.getBoundingClientRect().width) return b;
} return null"""


def answer_prompt(c, button, shot):
    target = PROMPT_BUTTON.replace('BUTTON', button)
    for _ in range(60):
        if c.m.chrome(pos_script(target)):
            break
        time.sleep(0.25)
    else:
        raise RuntimeError('no "Leave page?" prompt appeared')
    c.shot(shot, crop=(0, 0, 1280, 800))
    click(c.m, target, wait=2.5)


def case_leave(s, pkg, variant):
    """A tab in Sub asks "Leave page?". Stay changes nothing; Leave, then Ctrl+Shift+T."""
    c = Case(s, f'nu-leave-{variant}', pkg, {'dom.require_user_interaction_for_beforeunload': False})
    try:
        c.build()
        c.m.chrome(r"""const B = [...gBrowser.tabs].find(t => t.label === 'B'); gBrowser.selectedTab = B;
            B.linkedBrowser.fixupAndLoadURIString(arguments[0], {triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()});
            return 1""", GUARD_PAGE); time.sleep(2)
        c.m.chrome("gBrowser.selectedTab = [...gBrowser.tabs].find(t => t.label === 'Keep'); return 1"); time.sleep(1)
        focus_x_window(c.m)
        before = tree(c.m)
        delete = "setTimeout(() => window.__outer.delete()); return 1"
        c.m.chrome(delete)
        answer_prompt(c, 'cancel', f'leave-{variant}-prompt')
        stayed = tree(c.m)
        stay_closed = c.m.chrome(CLOSED)
        c.m.chrome(delete)
        answer_prompt(c, 'accept', f'leave-{variant}-prompt2')
        closed = c.m.chrome(CLOSED)
        real_undo(c.m)
        after = tree(c.m)
        ok = stayed == before and stay_closed == [] and after.startswith(FULL)
        return verdict(ok, f'Stay on page: tree unchanged {stayed == before}, closed {stay_closed}\n'
                           f'  Leave page: closed {closed}; after real Ctrl+Shift+T: {after}')
    finally:
        c.close()


def case_badnote(s, pkg, variant):
    """Any doubt: B's folder note is unreadable (a future version) at delete time. Expected:
    exactly main's result, no subfolder tab moved, every tab back."""
    c = Case(s, f'nu-badnote-{variant}', pkg)
    try:
        c.build()
        c.m.chrome(r"""const B = [...gBrowser.tabs].find(t => t.label === 'B'); const KEY = 'betterZenFolders.restore.v1';
            const orig = SessionStore.setCustomTabValue; window.__origSet = orig;
            SessionStore.setCustomTabValue = function (tab, key, value) {
              if (tab === B && key === KEY && value) value = value.replace('"version":1', '"version":99');
              return orig.call(this, tab, key, value); };
            return 1""")
        c.delete()
        c.m.chrome("SessionStore.setCustomTabValue = window.__origSet; return 1")
        real_undo(c.m)
        after = tree(c.m)
        ok = after.startswith('Outer{A,E} pin:B pin:C pin:D') and labels(c.m) == ['A', 'B', 'C', 'D', 'E', 'Keep', 'Keep2']
        return verdict(ok, f'after real Ctrl+Shift+T: {after} (main gives the same)')
    finally:
        c.close()


def case_lastsub(s, pkg, variant):
    """Outer{A, Sub{B}}: the last tab Firefox keeps sits in a subfolder, so Ctrl+Shift+T asks
    for a group Firefox never recorded and reopens nothing (as on main). The question names
    Recently Closed instead, and that entry brings the whole tree back."""
    c = Case(s, f'nu-lastsub-{variant}', pkg)
    try:
        c.m.chrome(r"""const A=__p.add(window,'A'),B=__p.add(window,'B'); __p.add(window,'Keep');
            window.__outer=gZenFolders.createFolder([A],{label:'Outer'});
            window.__sub=gZenFolders.createFolder([B],{label:'Sub',insertAfter:A}); return 1"""); time.sleep(2.5)
        wait_for(c.m, "return [...gBrowser.tabs].filter(t => /^[AB]$/.test(t.label)).every(t => SessionStore.shouldSaveTabsToGroup([t]))")
        before = tree(c.m)
        question = answer_question(c, f'lastsub-{variant}-question')
        real_undo(c.m)
        keyboard = tree(c.m)
        open_recently_closed(c)
        click(c.m, OUTER_NAV, wait=1.2)
        click(c.m, 'js:' + VISIBLE_GROUP_PANEL + "return v.querySelector('.reopentabgroupitem')", wait=3.5)
        after = tree(c.m)
        ok = 'its entry under History › Recently Closed Tabs brings it back with its subfolders' in question \
            and 'Outer' not in keyboard and after.startswith(before.split(' loose=')[0])
        return verdict(ok, f'question: {question}\n  before {before}\n  after real Ctrl+Shift+T: {keyboard}\n  after Reopen tab group: {after}')
    finally:
        c.close()


TABSTATE = "ChromeUtils.importESModule('moz-src:///browser/components/sessionstore/TabState.sys.mjs').TabState"


RECORD_DUMP = r"""const ids = arguments[0]; const name = id => id ? (ids[id] ?? 'other') : id;
const state = (s => typeof s === "string" ? JSON.parse(s) : s)(SessionStore.getWindowState(window));
return (state.windows[0].closedGroups || []).map(g => ({name: g.name, id: name(g.id), tabs: g.tabs.map(t => ({
  title: t.title, inGroup: name(t.closedInTabGroupId), groupId: name(t.state?.groupId), pinned: !!t.state?.pinned,
  note: typeof t.state?.extData?.['betterZenFolders.restore.v1'] === 'string'}))}))"""
IDS = "return Object.fromEntries(['Outer', 'Sub', 'Deep'].map(n => [__p.folder(n).id, n]))"
# Codex 1: a listener asks SessionStore for a subfolder tab's state during the delete (a
# re-entrant collect). Codex 2: another script's TabState.collect below returns read-only
# results for C (not the first tab) and E (the last tab Firefox saves).
REENTRANT = f"""const TS = {TABSTATE}; const prev = TS.collect; window.__reentrant = [];
TS.collect = function collect(tab, ...r) {{ const data = prev.call(this, tab, ...r);
  return /^[CE]$/.test(tab.label) ? Object.freeze(data) : data; }};
window.addEventListener('TabGroupRemoveRequested', () => {{
  const B = [...gBrowser.tabs].find(t => t.label === 'B');
  try {{ window.__reentrant.push(typeof SessionStore.getTabState(B)); }} catch (e) {{ window.__reentrant.push(String(e)); }}
}}, {{capture: true}}); return 1"""


def records_run(s, pkg, label, scenario):
    c = Case(s, f'nu-records-{scenario}-{label}', pkg)
    try:
        h1 = c.w.handles[0]
        c.build(); time.sleep(1)
        if scenario == 'sync':
            h2 = c.w.open(); time.sleep(2); c.w.on(h1); c.m.chrome(JS_HELPERS)
        c.m.chrome(REFIND)
        ids = c.m.chrome(IDS)
        if scenario == 'reentrant':
            c.m.chrome(REENTRANT)
        c.delete(); time.sleep(1)
        out = {'records': c.m.chrome(RECORD_DUMP, ids)}
        if scenario == 'sync':
            c.w.on(h2); out['peer'] = c.m.chrome(RECORD_DUMP, ids); c.w.on(h1)
        if scenario == 'reentrant':
            out['listener'] = c.m.chrome('return window.__reentrant')
        real_undo(c.m, wait=4)
        out['after'] = tree(c.m)
        out['tabs'] = c.m.chrome("return [...gBrowser.tabs].filter(t => !t.hasAttribute('zen-empty-tab')).length")
        return out
    finally:
        c.close()


def case_records(s, pkg, variant, scenario):
    """Nothing at delete time is touched: Firefox's closed-tab records must equal main's, field
    for field (ids mapped to folder names, times left out), in one window, with Codex's
    re-entrant listener and read-only results, and in both of two synced windows."""
    if variant == 'main':
        return None, 'compared inside the build run'
    build = records_run(s, pkg, 'build', scenario)
    main = records_run(s, main_package(), 'main', scenario)
    # Window sync's echoes leave empty records whose number varies from run to run (with
    # main too); the records that hold tabs must match exactly.
    held = lambda records: [g for g in records or [] if g['tabs']] if records is not None else None
    same = all(held(build.get(k)) == held(main.get(k)) for k in ('records', 'peer')) \
        and build.get('listener') == main.get('listener')
    full = build['after'].startswith(FULL) if scenario == 'plain' else True
    # With a populated synced copy, Ctrl+Shift+T brings nothing back in this window (main
    # too); the tabs stay in Recently Closed (see menu2 and three).
    ok = same and full and build['tabs'] == main['tabs'] == (3 if scenario == 'sync' else 7)
    summary = [f"{g['name']}:{len(g['tabs'])}" for g in build['records']]
    if not same:
        print(json.dumps({k: (build.get(k), main.get(k)) for k in ('records', 'peer', 'listener')
                          if build.get(k) != main.get(k)}, ensure_ascii=False), flush=True)
    empties = lambda r: [g['name'] for g in r.get('records') or [] if not g['tabs']]
    return verdict(ok, f'records equal main: {same} ({summary}'
                       + (f"; peer {[g['name'] + ':' + str(len(g['tabs'])) for g in build['peer']]}" if 'peer' in build else '')
                       + (f"; listener {build['listener']}" if 'listener' in build else '')
                       + f"; empty records: build {empties(build)}, main {empties(main)})\n"
                       f"  after real Ctrl+Shift+T: build {build['after']} ({build['tabs']} tabs); main {main['after']} ({main['tabs']} tabs)")


def peer_report(c, h):
    c.w.on(h)
    return f"tree {tree(c.m)} closed {c.m.chrome(CLOSED)}"


def case_sync2(s, pkg, variant):
    c = Case(s, f'nu-sync2-{variant}', pkg)
    try:
        h1 = c.w.handles[0]; h2 = c.w.open(); c.w.on(h1)
        c.build()
        c.delete()
        origin_closed = c.m.chrome(CLOSED)
        peer_closed = peer_report(c, h2); c.w.on(h1)
        real_undo(c.m)
        after = tree(c.m)
        time.sleep(3)
        peer_after = peer_report(c, h2); c.w.on(h1)
        # Zen's sync clears Firefox's last-closed group here, so Ctrl+Shift+T reopens one
        # tab, with or without the mod (main: the same). Then the README's route:
        # Recently Closed Tabs > Outer > Reopen tab group.
        open_recently_closed(c)
        click(c.m, OUTER_NAV, wait=1.2)
        click(c.m, 'js:' + VISIBLE_GROUP_PANEL + "return v.querySelector('.reopentabgroupitem')", wait=3.5)
        menu = tree(c.m)
        counts = c.m.chrome("const n = {}; for (const t of gBrowser.tabs) if (/^[A-E]$/.test(t.label)) n[t.label] = (n[t.label] ?? 0) + 1; return n")
        ok = origin_closed == ['Outer:5'] and menu.startswith(FULL) and counts == {k: 1 for k in 'ABCDE'}
        return verdict(ok, f'origin closed {origin_closed}; peer {peer_closed}\n  after real Ctrl+Shift+T: origin {after}; peer {peer_after}\n'
                           f'  then Reopen tab group on the first Outer: {menu}; tab counts {counts}')
    finally:
        c.close()


def case_three(s, pkg, variant):
    """Three synced windows opened on the existing tree; delete in the middle one. Records,
    a real Ctrl+Shift+T there, then History > Recently Closed Tabs > first Outer > Reopen."""
    c = Case(s, f'nu-three-{variant}', pkg)
    try:
        h1 = c.w.handles[0]
        c.build(); time.sleep(1)
        h2 = c.w.open(); h3 = c.w.open(); time.sleep(2)
        c.w.on(h2); c.m.chrome(JS_HELPERS)
        c.delete(); time.sleep(1)
        origin_closed = c.m.chrome(RECORDS)
        real_undo(c.m)
        keyboard = tree(c.m)
        listed = open_recently_closed(c)
        click(c.m, OUTER_NAV, wait=1.2)
        click(c.m, 'js:' + VISIBLE_GROUP_PANEL + "return v.querySelector('.reopentabgroupitem')", wait=3.5)
        after = tree(c.m)
        counts = c.m.chrome("const n = {}; for (const t of gBrowser.tabs) if (/^[A-E]$/.test(t.label)) n[t.label] = (n[t.label] ?? 0) + 1; return n")
        return None, (f'deleting window records {origin_closed}\n  after real Ctrl+Shift+T: {keyboard}\n'
                      f'  Recently Closed Tabs: {listed}\n  after Reopen tab group on the first Outer: {after}; tab counts {counts}')
    finally:
        c.close()


OUTER_NAV = r"""js:return [...document.querySelectorAll('#appMenu-library-recentlyClosedTabs toolbarbutton.subviewbutton-nav')]
    .find(b => b.getBoundingClientRect().height > 0 && b.getAttribute('label') === 'Outer')"""
VISIBLE_GROUP_PANEL = "const v = [...document.querySelectorAll('panelview[id^=closed-tabs-tab-group-]')].find(p => p.getBoundingClientRect().height > 0); "
MENU_VIEW = VISIBLE_GROUP_PANEL + r"""if (!v) return null;
return [...v.querySelectorAll('toolbarbutton')].filter(b => b.getBoundingClientRect().height > 0).map(b => b.getAttribute('label') || '')"""


def open_recently_closed(c):
    focus_x_window(c.m)
    click(c.m, '#PanelUI-menu-button', wait=1.2)
    click(c.m, '#appMenu-history-button', wait=1.2)
    click(c.m, '#appMenuRecentlyClosedTabs', wait=1.2)
    return c.m.chrome(r"""return [...document.querySelectorAll('#appMenu-library-recentlyClosedTabs toolbarbutton')]
        .filter(b => b.getBoundingClientRect().height > 0).map(b => (b.classList.contains('subviewbutton-nav') ? '> ' : '') + (b.getAttribute('label') || ''))""")


def case_menu(s, pkg, variant, windows):
    c = Case(s, f'nu-menu{windows}-{variant}', pkg)
    try:
        h1 = c.w.handles[0]
        c.build()
        if windows == 2:
            # The second window opens on the existing tree, so its copies are fully synced.
            time.sleep(1); c.w.open(); time.sleep(2); c.w.on(h1); c.m.chrome(JS_HELPERS)
        c.m.chrome(REFIND)
        question = answer_question(c, f'menu{windows}-{variant}-question')
        c.m.chrome("gBrowser.removeTab([...gBrowser.tabs].find(t => t.label === 'Keep2')); return 1"); time.sleep(1)
        listed = open_recently_closed(c)
        click(c.m, OUTER_NAV, wait=1.2)
        entries = c.m.chrome(MENU_VIEW)
        c.shot(f'menu{windows}-{variant}-subpanel', crop=(0, 0, 1280, 800))
        click(c.m, 'js:' + VISIBLE_GROUP_PANEL + "return v.querySelector('.reopentabgroupitem')", wait=3.5)
        after = tree(c.m)
        wording = 'Ctrl+Shift+T) in this window' if windows == 1 else 'may bring back only part of it'
        ok = after.startswith(FULL) and wording in question
        return verdict(ok, f'question: {question}\n  Recently Closed Tabs: {listed}\n  Outer subpanel: {entries}\n  after a real click on Reopen tab group: {after}')
    finally:
        c.close()


FIND = r"""const seen = new Set();
function find(o, d, test) { if (!o || typeof o !== 'object' || seen.has(o) || d > 4) return null; seen.add(o);
  if (test(o)) return o; for (const k of Object.keys(o)) { try { const r = find(o[k], d + 1, test); if (r) return r; } catch {} } return null; }
const c = window.__betterZenFoldersController;
const sticky = find(c, 0, o => typeof o.setSticky === 'function' && typeof o.isSticky === 'function'); seen.clear();
const pins = find(c, 0, o => o.store?.constructor?.name === 'FolderPinIntentStore')?.store; seen.clear();
const policy = find(c, 0, o => typeof o.changeBaseline === 'function' && typeof o.pin === 'function');
const tab = n => [...gBrowser.tabs].find(t => t.label === n);"""
STATE_SETUP = "return (async () => {" + FIND + r"""
if (!sticky || !pins || !policy) return 'missing';
sticky.setSticky(tab('B'), true); sticky.setSticky(tab('C'), true); sticky.setSticky(window.__sub, true);
for (const n of ['A', 'D']) { const r = await policy.unpin(tab(n)); if (!r?.ok) return 'unpin failed ' + n; }
const r = await policy.pin(tab('D')); if (!r?.ok) return 'pin failed';
tab('D').linkedBrowser.fixupAndLoadURIString("data:text/html,<title>D</title>moved", {triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()});
return 'ok'})()"""
STATE_SNAP = FIND + r"""
const out = {};
for (const t of gBrowser.tabs) { if (!/^[A-E]$/.test(t.label)) continue; const intent = pins.read(t);
  out[t.label] = {sticky: sticky.isSticky(t), urlPin: intent.status === 'known' ? intent.explicit : intent.status,
    saved: (t._zenPinnedInitialState?.entry?.url ?? '').slice(-6), now: (t.linkedBrowser.currentURI?.spec ?? '').slice(-6)}; }
const sub = __p.folder('Sub'); out.Sub = sub ? {sticky: sticky.isSticky(sub), collapsed: sub.collapsed} : null;
return out"""


def case_state(s, pkg, variant):
    c = Case(s, f'nu-state-{variant}', pkg, {'browser.startup.page': 3})
    try:
        c.build()
        c = c.restart(pkg)  # the mod records a Pin URL choice for folder tabs at startup
        time.sleep(2); c.m.chrome(REFIND)
        setup = c.m.chrome(STATE_SETUP); time.sleep(2.5)
        before = c.m.chrome(STATE_SNAP)
        c.delete(); real_undo(c.m, wait=4)
        after = c.m.chrome(STATE_SNAP)
        same = {k: before.get(k) == after.get(k) for k in sorted(before)}
        ok = setup == 'ok' and all(same.values()) and before['D']['saved'] != before['D']['now']
        return verdict(ok, f'setup {setup}; same after undo: {same}\n  before {before}\n  after  {after}\n  tree {tree(c.m)}')
    finally:
        c.close()


def case_lifetime(s, pkg, variant):
    """The mod's script evaluated a second time in the window (Sine #790): imported again from
    a script run in the window's own global, as Sine's module loader does, then unloaded."""
    c = Case(s, f'nu-lifetime-{variant}', pkg)
    try:
        url = f'chrome://sine/content/{MOD_ID}/scripts/better-zen-folders.uc.mjs'
        second = c.m.chrome(("return (async () => { const old = window.__betterZenFoldersController; const code = 'window.__secondLoad = import(' + JSON.stringify('URL?v=second') + ')';"
                             " (await ChromeUtils.compileScript('data:text/javascript,' + encodeURIComponent(code))).executeInGlobal(window); await window.__secondLoad;"
                             " await new Promise(r => setTimeout(r, 1500)); const now = window.__betterZenFoldersController;"
                             " return {replaced: old !== now, oldStopped: old?.started === false, started: !!now?.started}; })()").replace('URL', url))
        c.build(); c.delete(); real_undo(c.m)
        reloaded = tree(c.m)
        c.m.chrome("window.__betterZenFoldersController.destroy(); return 1")
        c.delete()
        real_undo(c.m)
        unloaded = tree(c.m)
        ok = reloaded.startswith(FULL) and 'Sub' not in unloaded
        ok = ok and second == {'replaced': True, 'oldStopped': True, 'started': True}
        return verdict(ok, f'second copy loaded: {second}; after a second load: {reloaded}\n  after unloading, undo leaves the group as Firefox made it: {unloaded}')
    finally:
        c.close()


def case_removal(s, pkg, variant):
    out = []
    ok = True
    for mode in ('downgrade', 'uninstall'):
        c = Case(s, f'nu-removal-{mode}-{variant}', pkg, {'browser.startup.page': 3})
        try:
            c.build(); c.delete()
            builds = [c.loaded]
            if mode == 'downgrade':
                c = c.restart(main_package())
                builds.append(c.loaded)
            else:
                mods = Path(c.z.profile) / 'chrome' / 'sine-mods'
                profile = c.z.profile
                c.z.close(graceful=True); time.sleep(1)
                shutil.rmtree(mods / MOD_ID)
                (mods / 'mods.json').write_text('{}'); (mods / 'chrome.css').write_text('')
                c = Case(s, c.name, pkg, {'browser.startup.page': 3}, profile=profile, mods=[])
            time.sleep(3)
            real_undo(c.m, wait=4)
            after = tree(c.m)
            # Downgrade: whatever 0.3.35 makes of it, every tab back once (the tree is
            # reported); the loaded builds prove the switch. Without the mod Firefox's
            # plain group stays.
            whole = sorted(labels(c.m)) == ['A', 'B', 'C', 'D', 'E', 'Keep', 'Keep2']
            good = whole and (builds == [BUILD_VERSION, compare_version()] if mode == 'downgrade'
                              else after.startswith('Outer[G]{'))
            ok = ok and good
            out.append(f'{mode}: loaded {builds}; after Ctrl+Shift+T: {after}')
        finally:
            c.close()
    return verdict(ok, '; '.join(out))


def case_between(s, pkg, variant):
    c = Case(s, f'nu-between-{variant}', pkg)
    try:
        c.build(); c.delete()
        c.m.chrome("gBrowser.removeTab([...gBrowser.tabs].find(t => t.label === 'Keep2')); return 1"); time.sleep(1)
        steps = []
        for _ in range(7):
            real_undo(c.m, wait=2.5)
            steps.append(tree(c.m))
        # Closing Keep2 resets Firefox's last-closed group, so each press reopens one tab
        # into its folder; Sub ends up open (0.3.35 gives exactly the same).
        ok = steps[-1].startswith(FULL.replace('Sub*', 'Sub')) and labels(c.m) == ['A', 'B', 'C', 'D', 'E', 'Keep', 'Keep2']
        return verdict(ok, '\n  '.join(f'Ctrl+Shift+T #{i + 1}: {t}' for i, t in enumerate(steps)))
    finally:
        c.close()


def case_private(s, pkg, variant):
    c = Case(s, f'nu-private-{variant}', pkg)
    try:
        h1 = c.w.handles[0]
        hp = c.w.open(private=True)
        c.build(); c.delete()
        closed = c.m.chrome(CLOSED)
        real_undo(c.m)
        after = tree(c.m)
        c.w.on(h1)
        normal = c.m.chrome(CLOSED)
        return verdict(after.startswith(FULL), f'private window: closed {closed}; after real Ctrl+Shift+T {after}; normal window closed {normal}')
    finally:
        c.close()


def case_excluded(s, pkg, variant):
    """A split view inside a subfolder: the question keeps the warning and undo is main's."""
    c = Case(s, f'nu-excluded-{variant}', pkg)
    try:
        c.build()
        made = c.m.chrome(r"""const X = __p.add(window, 'X'); const B = [...gBrowser.tabs].find(t => t.label === 'B');
            gBrowser.pinTab(X); window.__sub.addTabs([X]);
            try { gZenViewSplitter.splitTabs([B, X]); } catch (e) { return 'split failed: ' + e; }
            return 'ok'"""); time.sleep(2.5)
        before = tree(c.m)
        question = answer_question(c, f'excluded-{variant}-question')
        real_undo(c.m)
        after = tree(c.m)
        ok = made == 'ok' and '[G]{B,X}' in before and "can’t bring it back as it was" in question
        return verdict(ok, f'{made}; before {before}\n  question: {question}\n  after real Ctrl+Shift+T: {after} (main\'s rules)')
    finally:
        c.close()


def case_regress(s, pkg, variant):
    """Things the step must not touch: a flat folder, a native tab group, an ordinary tab."""
    c = Case(s, f'nu-regress-{variant}', pkg)
    try:
        c.m.chrome(r"""const a = __p.add(window, 'F1'), b = __p.add(window, 'F2'); window.__flat = gZenFolders.createFolder([a, b], {label: 'Flat'});
            const g1 = __p.add(window, 'G1'), g2 = __p.add(window, 'G2'); window.__group = gBrowser.addTabGroup([g1, g2], {label: 'Native', insertBefore: g1});
            __p.add(window, 'Plain'); return 1"""); time.sleep(2)
        out = []
        c.m.chrome('return window.__flat.delete().then(() => 1)'); time.sleep(1.5); real_undo(c.m)
        out.append(tree(c.m))
        c.m.chrome('gBrowser.removeTabGroup(window.__group); return 1'); time.sleep(1.5); real_undo(c.m)
        out.append(tree(c.m))
        c.m.chrome("gBrowser.removeTab([...gBrowser.tabs].find(t => t.label === 'Plain')); return 1"); time.sleep(1); real_undo(c.m)
        out.append(tree(c.m))
        return None, f'flat folder: {out[0]}\n  native group: {out[1]}\n  ordinary tab: {out[2]}'
    finally:
        c.close()


# ---------------------------------------------------------------- split views and live folders

SPLIT_INFO = r"""
const TS = ChromeUtils.importESModule('moz-src:///browser/components/sessionstore/TabState.sys.mjs').TabState;
return [...gBrowser.tabs].filter(t => /^[A-EXY]$|^News/.test(t.label)).map(t => {
  let st = {}; try { st = TS.collect(t); } catch (e) { st = {err: String(e)}; }
  return t.label + ' group=' + (t.group?.isZenFolder ? t.group.label : (t.group?.localName ?? '-')) + ' split=' + (t.splitview?.splitViewId ?? '-')
    + ' wrapperParent=' + (t.splitview?.group?.label ?? t.splitview?.parentElement?.closest?.('zen-folder')?.label ?? '-')
    + ' collect.groupId=' + (st.groupId === window.__outer?.id ? 'Outer' : st.groupId === window.__sub?.id ? 'Sub' : st.groupId)
    + ' live=' + (t.getAttribute('zen-live-folder-item-id') ?? '-'); })"""
SPLIT_CHECK = r"""const out = [];
for (const w of gBrowser.splitViews ?? []) out.push([...w.tabs].map(t => t.label).join('|') + ' in ' + (w.group?.label ?? w.parentElement?.closest?.('zen-folder')?.label ?? '-'));
return out"""
MAKE_SPLIT = r"""const where = arguments[0]; const X = __p.add(window, 'X'); const B = [...gBrowser.tabs].find(t => t.label === where.with);
gBrowser.pinTab(X); window[where.folder].addTabs([X]);
try { gZenViewSplitter.splitTabs([B, X]); } catch (e) { return 'split failed: ' + e; }
return 'ok'"""


def case_split(s, pkg, variant, where):
    """A split view inside the deleted folder: in a subfolder (B|X in Sub) or directly in it
    (A|X in Outer). Expected: the whole tree, the split restored as a split, nothing lost."""
    c = Case(s, f'nu-split-{where}-{variant}', pkg)
    try:
        c.build()
        spec = {'folder': '__sub', 'with': 'B'} if where == 'sub' else {'folder': '__outer', 'with': 'A'}
        made = c.m.chrome(MAKE_SPLIT, spec); time.sleep(2.5)
        before, splits_before, info = tree(c.m), c.m.chrome(SPLIT_CHECK), c.m.chrome(SPLIT_INFO)
        c.delete()
        closed = c.m.chrome(f'return ({STATE}.windows[0].closedGroups||[]).map(g => g.name + ":" + g.tabs.length + " splits=" + (g.splitViews?.length ?? 0) + " ids=" + g.tabs.map(t => t.state.groupId === g.id ? "o" : "x").join(""))')
        real_undo(c.m, wait=4.5)
        after, splits_after = tree(c.m), c.m.chrome(SPLIT_CHECK)
        ok = made == 'ok' and after == before and splits_after == splits_before and labels(c.m) == sorted(['A', 'B', 'C', 'D', 'E', 'X', 'Keep', 'Keep2'])
        return None, (f'meets the bar to include split views: {ok}; {made}; before {before} splits {splits_before}\n  tabs {info}\n  closed {closed}\n'
                           f'  after real Ctrl+Shift+T: {after} splits {splits_after}')
    finally:
        c.close()


FEED = ('<?xml version="1.0"?><rss version="2.0"><channel><title>Feed</title>'
    '<item><title>News one</title><link>https://example.invalid/one</link><guid>n1</guid><pubDate>Tue, 08 Dec 2026 10:00:00 GMT</pubDate></item>'
    '<item><title>News two</title><link>https://example.invalid/two</link><guid>n2</guid><pubDate>Tue, 08 Dec 2026 11:00:00 GMT</pubDate></item>'
    '</channel></rss>')
_FEED_URL = None


def feed_server():
    """Zen's live-folder fetch needs an HTTP channel: serve the feed on 127.0.0.1."""
    global _FEED_URL
    if _FEED_URL is None:
        import http.server, threading

        class Handler(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                body = FEED.encode()
                self.send_response(200)
                self.send_header('Content-Type', 'application/rss+xml')
                self.send_header('Content-Length', str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *args):
                pass
        server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        _FEED_URL = f'http://127.0.0.1:{server.server_address[1]}/feed.xml'
    return _FEED_URL


LIVE_MANAGER = "ChromeUtils.importESModule('resource:///modules/zen/ZenLiveFoldersManager.sys.mjs').ZenLiveFoldersManager"
MAKE_LIVE = r"""return (async () => {
  const [where, feedUrl] = arguments; const manager = MANAGER; const Rss = manager.registry.get('rss');
  const saved = [Rss.promptForFeedUrl, Rss.getMetadata, gZenFolders.createFolder];
  Rss.promptForFeedUrl = async () => feedUrl; Rss.getMetadata = async () => ({label: 'Feed', icon: null});
  const create = gZenFolders.createFolder;
  gZenFolders.createFolder = function (tabs, options) {
    if (where === 'inside') options = {...options, insertAfter: [...gBrowser.tabs].find(t => t.label === 'A')};
    return create.call(this, tabs, options); };
  let id; try { id = await manager.createFolder('rss'); } finally { [Rss.promptForFeedUrl, Rss.getMetadata, gZenFolders.createFolder] = saved; }
  window.__live = document.getElementById(id);
  for (let i = 0; i < 60 && window.__live.tabs.filter(t => t.hasAttribute('zen-live-folder-item-id')).length < 2; i++) await new Promise(r => setTimeout(r, 250));
  return {id, parent: window.__live.group?.label ?? null, items: window.__live.tabs.filter(t => t.hasAttribute('zen-live-folder-item-id')).length};
})()""".replace('MANAGER', LIVE_MANAGER)
LIVE_CHECK = r"""return (async () => {
  const manager = MANAGER; const f = __p.folder('Feed');
  if (!f) return {folder: false};
  const provider = manager.getFolder(f.id);
  const items = () => f.tabs.filter(t => t.hasAttribute('zen-live-folder-item-id')).map(t => t.getAttribute('zen-live-folder-item-id').split(':').pop()).sort();
  const before = items();
  let refreshed = null; try { refreshed = (await provider?.refresh())?.length ?? null; } catch (e) { refreshed = String(e); }
  await new Promise(r => setTimeout(r, 1000));
  return {folder: true, live: f.isLiveFolder === true, provider: !!provider, sameId: f.id === arguments[0], parent: f.group?.label ?? null,
          items: before, afterRefresh: items(), fetched: refreshed, providers: manager.liveFolders.size};
})()""".replace('MANAGER', LIVE_MANAGER)


def case_live(s, pkg, variant, where):
    """A Zen live folder (RSS, fed from a local data: URL; its items open as lazy tabs) inside
    the deleted folder, or the deleted folder itself."""
    c = Case(s, f'nu-live-{where}-{variant}', pkg)
    try:
        if where == 'inside':
            c.build()
        made = c.m.chrome(MAKE_LIVE, where, feed_server()); time.sleep(2)
        before = tree(c.m)
        live_before = c.m.chrome(LIVE_CHECK, made['id'])
        info = c.m.chrome(SPLIT_INFO)
        c.m.chrome(f"return window.{'__outer' if where == 'inside' else '__live'}.delete().then(() => 1)"); time.sleep(2)
        closed = c.m.chrome(f'return ({STATE}.windows[0].closedGroups||[]).map(g => g.name + ":" + g.tabs.length + " ids=" + g.tabs.map(t => t.state.groupId === g.id ? "o" : "x").join(""))')
        providers_after_delete = c.m.chrome(f"return {LIVE_MANAGER}.liveFolders.size")
        real_undo(c.m, wait=5)
        after = tree(c.m)
        live_after = c.m.chrome(LIVE_CHECK, made['id'])
        want_labels = sorted((['A', 'B', 'C', 'D', 'E', 'Keep', 'Keep2'] if where == 'inside' else []) + ['News one', 'News two'])
        ok = (after == before and live_after.get('live') and live_after.get('provider')
              and live_after['items'] == live_before['items'] == live_after['afterRefresh'] and labels(c.m) == want_labels)
        return None, (f'meets the bar to include live folders: {bool(ok)}; made {made}; before {before}\n  live before {live_before}\n  tabs {info}\n  closed {closed}; providers after delete {providers_after_delete}\n'
                           f'  after real Ctrl+Shift+T: {after}\n  live after {live_after}\n  labels {labels(c.m)}')
    finally:
        c.close()


RECORDS = f'return ({STATE}.windows[0].closedGroups||[]).map(g => g.name + ":" + g.tabs.length)'
DOUBLE_LOAD = ("return (async () => { const code = 'window.__secondLoad = import(' + JSON.stringify('URL?v=second') + ')';"
               " (await ChromeUtils.compileScript('data:text/javascript,' + encodeURIComponent(code))).executeInGlobal(window); await window.__secondLoad;"
               " await new Promise(r => setTimeout(r, 1500)); return 1 })()")


def menu_reopen(c):
    """Recently Closed Tabs > first Outer > Reopen tab group; None when there is no Outer entry."""
    open_recently_closed(c)
    try:
        click(c.m, OUTER_NAV, wait=1.2)
    except RuntimeError:
        xdo('key', 'Escape'); xdo('key', 'Escape'); xdo('key', 'Escape')
        return None
    click(c.m, 'js:' + VISIBLE_GROUP_PANEL + "return v.querySelector('.reopentabgroupitem')", wait=3.5)
    return tree(c.m)


def case_redelete(s, pkg, variant):
    """Two synced windows. Delete Outer in the first and bring it back there by sync2's route
    (Ctrl+Shift+T, then Recently Closed Tabs > first Outer > Reopen tab group). Then delete
    the copy of Outer in the second window, as the README warns against, and report what that
    does in the first window; then try to bring it back again. Compare --main."""
    c = Case(s, f'nu-redelete-{variant}', pkg)
    try:
        h1 = c.w.handles[0]
        h2 = c.w.open(); c.w.on(h1)
        c.build()
        c.delete()
        real_undo(c.m)
        keys = tree(c.m)
        menu = menu_reopen(c) if not keys.startswith(FULL) else 'not needed'
        first = tree(c.m); first_where = c.m.chrome(WHERE)
        time.sleep(2)
        c.w.on(h2); c.m.chrome(JS_HELPERS)
        peer = tree(c.m)
        deleted = c.m.chrome("const g = [...gBrowser.tabGroups].find(g => g.isZenFolder && g.label === 'Outer'); return g ? g.delete().then(() => 1) : 0")
        time.sleep(3)
        c.w.on(h1); c.m.chrome(JS_HELPERS)
        gone = tree(c.m); gone_where = c.m.chrome(WHERE)
        records = c.m.chrome(f'return ({STATE}.windows[0].closedGroups||[]).map(g=>g.name+":"+g.tabs.length)')
        real_undo(c.m)
        again_keys = tree(c.m)
        again = menu_reopen(c)
        where = c.m.chrome(WHERE)
        return (None, f'after delete and Ctrl+Shift+T: {keys}; then Reopen tab group: {menu}\n'
                      f'  first window {first}; where {first_where}\n'
                      f'  second window {peer}; deleting its Outer: {deleted}\n'
                      f'  then the first window {gone}; where {gone_where}; its records {records}\n'
                      f'  then Ctrl+Shift+T: {again_keys}; then Reopen tab group on the first Outer: {again}; where {where}')
    finally:
        c.close()


WHERE = "const n = {}; for (const t of gBrowser.tabs) { if (t.hasAttribute('zen-empty-tab')) continue; n[t.label] = (n[t.label] ? n[t.label] + ',' : '') + (t.group?.label ?? 'loose'); } return n"
TOKENS = "return [...gBrowser.tabs].filter(t => SessionStore.getCustomTabValue(t, 'betterZenFolders.deletion.v1')).map(t => t.label)"
OUTER_ID = "return __p.folder('Outer').id"
# Codex's case: in one JavaScript call, a separate restore brings back a loose pinned tab L whose
# saved note is B's (it names Sub), then Outer is undone. L's state is B's closed state with
# another page; `copyToken` also copies B's deletion token.
SEPARATE = r"""const [id, copyToken] = arguments;
const closed = SessionStore.getClosedTabGroups({sourceWindow: window}).find(g => g.id === id);
const b = closed.tabs.find(t => t.title === 'B');
const st = JSON.parse(JSON.stringify(b.state)); delete st.groupId;
st.entries = [{...st.entries[st.entries.length - 1], url: 'data:text/html,<title>L</title>L', title: 'L'}]; st.index = 1;
st.extData = {'betterZenFolders.restore.v1': b.state.extData['betterZenFolders.restore.v1']};
if (copyToken) st.extData['betterZenFolders.deletion.v1'] = b.state.extData['betterZenFolders.deletion.v1'];
SessionStore.setWindowState(window, {windows: [{tabs: [st]}]}, false);
SessionStore.undoCloseTabGroup(window, id);
return 1"""


def case_separate(s, pkg, variant, copy_token):
    """Codex: a separate restore in the same JavaScript call as the undo brings back a loose tab
    whose note names Sub, without or with B's token. It must never be adopted, and nothing
    moves (main's result)."""
    c = Case(s, f'nu-separate-{variant}', pkg)
    try:
        c.build(); c.m.chrome(REFIND)
        oid = c.m.chrome(OUTER_ID)
        c.delete()
        c.m.chrome(SEPARATE, oid, copy_token); time.sleep(4)
        after = tree(c.m); where = c.m.chrome(WHERE); tokens = c.m.chrome(TOKENS)
        # Either way nothing moves: L's note names the folder without this deletion's
        # token (it could be a recorded tab whose token went elsewhere), or it carries a
        # recorded token on the wrong tab.
        ok = where.get('L') == 'loose' and all(where.get(t) == 'loose' for t in 'BCD') \
            and where.get('A') == where.get('E') == 'Outer'
        ok = ok and sorted(where) == ['A', 'B', 'C', 'D', 'E', 'Keep', 'Keep2', 'L'] \
            and all(',' not in v for v in where.values())
        return verdict(ok, f'after: {after}\n  where each tab is: {where}; tabs still carrying a token: {tokens}')
    finally:
        c.close()


def case_nonote(s, pkg, variant):
    """Codex: Firefox records all five tabs, but B's folder note is missing. All or none: no
    subfolder tab moves (main's result)."""
    c = Case(s, f'nu-nonote-{variant}', pkg)
    try:
        c.build()
        c.m.chrome(r"""const B = [...gBrowser.tabs].find(t => t.label === 'B'); const KEY = 'betterZenFolders.restore.v1';
            const orig = SessionStore.setCustomTabValue; window.__origSet = orig;
            SessionStore.setCustomTabValue = function (tab, key, value) {
              if (tab === B && key === KEY) return undefined;
              return orig.call(this, tab, key, value); };
            return 1""")
        c.delete()
        c.m.chrome("SessionStore.setCustomTabValue = window.__origSet; return 1")
        records = c.m.chrome(r"""const g = SessionStore.getClosedTabGroups({sourceWindow: window})[0];
            return g.tabs.map(t => t.title + (t.state.extData?.['betterZenFolders.restore.v1'] ? '+note' : '-note'))""")
        real_undo(c.m)
        after = tree(c.m); where = c.m.chrome(WHERE)
        ok = after.startswith('Outer{A,E}') and all(where.get(t) == 'loose' for t in 'BCD') \
            and labels(c.m) == ['A', 'B', 'C', 'D', 'E', 'Keep', 'Keep2']
        return verdict(ok, f'Firefox recorded {records}\n  after real Ctrl+Shift+T: {after}')
    finally:
        c.close()


ALLSUB = r"""const A=__p.add(window,'A'),B=__p.add(window,'B'),C=__p.add(window,'C'); __p.add(window,'Keep');
window.__outer=gZenFolders.createFolder([A],{label:'Outer'});
window.__sub=gZenFolders.createFolder([B,C],{label:'Sub',insertAfter:A});
gBrowser.removeTab(A, {skipSessionStore: true, animate: false}); return 1"""


def case_allsub(s, pkg, variant):
    """Outer{Sub{B,C}}: every tab sits in a subfolder, so Firefox has no tab filed directly in
    Outer and builds no group to rebuild. Records the question, Ctrl+Shift+T and the menu."""
    c = Case(s, f'nu-allsub-{variant}', pkg)
    try:
        c.m.chrome(ALLSUB); time.sleep(2.5)
        wait_for(c.m, "return [...gBrowser.tabs].filter(t => /^[BC]$/.test(t.label)).every(t => SessionStore.shouldSaveTabsToGroup([t]))")
        before = tree(c.m)
        question = answer_question(c, f'allsub-{variant}-question')
        closed = c.m.chrome(CLOSED)
        real_undo(c.m)
        keyboard = tree(c.m)
        listed = open_recently_closed(c)
        # Firefox lists the tabs one by one (no Outer entry): reopen B from the list.
        click(c.m, r"""js:return [...document.querySelectorAll('#appMenu-library-recentlyClosedTabs toolbarbutton')]
            .find(b => b.getBoundingClientRect().height > 0 && b.getAttribute('label') === 'B')""", wait=3.5)
        where = c.m.chrome(WHERE)
        return None, (f'before {before}\n  question: {question}\n  closed {closed}\n  after real Ctrl+Shift+T: {keyboard}\n'
                      f'  Recently Closed Tabs: {listed}\n  after clicking B there: {tree(c.m)}; where {where}')
    finally:
        c.close()


def case_redelete1(s, pkg, variant):
    """One window: delete, Ctrl+Shift+T, delete the restored folder again, Ctrl+Shift+T."""
    c = Case(s, f'nu-redelete1-{variant}', pkg)
    try:
        c.build()
        steps = []
        for round_ in (1, 2):
            c.m.chrome(REFIND)
            question = answer_question(c, f'redelete1-{variant}-question{round_}')
            closed = c.m.chrome(CLOSED)
            real_undo(c.m)
            steps.append((question, closed, tree(c.m), c.m.chrome(TOKENS)))
        counts = c.m.chrome("const n = {}; for (const t of gBrowser.tabs) if (/^[A-E]$/.test(t.label)) n[t.label] = (n[t.label] ?? 0) + 1; return n")
        ok = all(st[2].startswith(FULL) and 'Right after deleting' in st[0] and not st[3] for st in steps) \
            and counts == {k: 1 for k in 'ABCDE'}
        return verdict(ok, '\n  '.join(f'round {i + 1}: closed {st[1]}; after real Ctrl+Shift+T: {st[2]}; tokens left on {st[3]}'
                                       for i, st in enumerate(steps)) + f'\n  tab counts {counts}')
    finally:
        c.close()


BREAK_B_NOTE = r"""const B = [...gBrowser.tabs].find(t => t.label === 'B'); const KEY = 'betterZenFolders.restore.v1';
const orig = SessionStore.setCustomTabValue; window.__origSet = orig;
SessionStore.setCustomTabValue = function (tab, key, value) {
  if (tab === B && key === KEY && value) value = value.replace('"version":1', '"version":99');
  return orig.call(this, tab, key, value); };
return 1"""
NOTES = "return Object.fromEntries([...gBrowser.tabs].filter(t => /^[A-E]$/.test(t.label)).map(t => [t.label, (SessionStore.getCustomTabValue(t, 'betterZenFolders.restore.v1') ? 'note' : '-') + (SessionStore.getCustomTabValue(t, 'betterZenFolders.deletion.v1') ? '+token' : '')]))"


def case_startup(s, pkg, variant):
    """Session restore at startup. 1) After a full nested undo, a restart keeps the tree, with
    no tokens left. 2) After an undo that leaves the subfolder tabs loose (B's note unreadable),
    their leftover notes meet the per-tab restore at startup: compare with --main."""
    out = []
    ok = True
    c = Case(s, f'nu-startup-ok-{variant}', pkg, {'browser.startup.page': 3})
    try:
        c.build(); c.delete(); real_undo(c.m)
        undone = tree(c.m); notes = c.m.chrome(NOTES)
        c = c.restart(pkg); time.sleep(3)
        restarted = tree(c.m)
        ok = ok and undone.startswith(FULL) and restarted.startswith(FULL) and not any('token' in v for v in notes.values())
        out.append(f'full undo: {undone}; notes {notes}\n    after restart: {restarted}')
    finally:
        c.close()
    c = Case(s, f'nu-startup-loose-{variant}', pkg, {'browser.startup.page': 3})
    try:
        c.build(); c.m.chrome(BREAK_B_NOTE); c.delete()
        c.m.chrome("SessionStore.setCustomTabValue = window.__origSet; return 1")
        real_undo(c.m)
        undone = tree(c.m); notes = c.m.chrome(NOTES)
        c = c.restart(pkg); time.sleep(3)
        restarted = tree(c.m); where = c.m.chrome(WHERE)
        good = undone.startswith('Outer{A,E} pin:B pin:C pin:D') and sorted(where) == ['A', 'B', 'C', 'D', 'E', 'Keep', 'Keep2'] \
            and all(',' not in v for v in where.values())
        ok = ok and good
        out.append(f'undo leaves subfolder tabs loose: {undone}; notes {notes}\n    after restart: {restarted}; where {where}')
    finally:
        c.close()
    return verdict(ok, '\n  '.join(out))


def case_roundtrip(s, pkg, variant):
    """0.3.36 -> 0.3.35 -> 0.3.36 in one profile, each switch re-staging the package and
    proven by the build running in the window: delete on this build, undo on 0.3.35 after a
    restart; then back on this build, delete and undo again."""
    c = Case(s, f'nu-roundtrip-{variant}', pkg, {'browser.startup.page': 3})
    try:
        builds = [c.loaded]
        c.build(); c.delete()
        c = c.restart(main_package()); time.sleep(3)
        builds.append(c.loaded)
        real_undo(c.m, wait=4)
        down = tree(c.m); down_where = c.m.chrome(WHERE)
        c = c.restart(pkg); time.sleep(3)
        builds.append(c.loaded)
        up = tree(c.m)
        c.m.chrome(REFIND); c.delete(); real_undo(c.m, wait=4)
        again = tree(c.m)
        whole = labels(c.m) == ['A', 'B', 'C', 'D', 'E', 'Keep', 'Keep2']
        # 0.3.35's undo leaves the subfolder tabs loose, so the last undo can only bring
        # back what was there before that delete.
        ok = builds == [BUILD_VERSION, compare_version(), BUILD_VERSION] and whole and again == up
        return verdict(ok, f'loaded builds {builds}\n  deleted on this build, undone on 0.3.35 after a restart: {down}; where {down_where}\n'
                           f'  back on this build after a restart: {up}\n  deleted and undone again: {again}')
    finally:
        c.close()


SUBSTITUTE = r"""const id = arguments[0];
const closed = SessionStore.getClosedTabGroups({sourceWindow: window}).find(g => g.id === id);
const b = closed.tabs.find(t => t.title === 'B');
const st = JSON.parse(JSON.stringify(b.state)); delete st.groupId;
// Same page as B, its note and its token; only the title differs.
st.entries = [{...st.entries[st.entries.length - 1], title: 'L'}]; st.index = 1;
SessionStore.setWindowState(window, {windows: [{tabs: [st]}]}, false);
SessionStore.undoCloseTabGroup(window, id);
const B = [...gBrowser.tabs].find(t => t.label === 'B');
SessionStore.deleteCustomTabValue(B, 'betterZenFolders.deletion.v1');
return 1"""


def case_substitute(s, pkg, variant):
    """Codex on 8411f55: in one call a separately restored copy L carries B's page, note and
    token, and B itself loses its token. L must never stand in for B: nothing moves."""
    c = Case(s, f'nu-substitute-{variant}', pkg)
    try:
        c.build(); c.m.chrome(REFIND)
        oid = c.m.chrome(OUTER_ID)
        c.delete()
        c.m.chrome(SUBSTITUTE, oid); time.sleep(4)
        after = tree(c.m); where = c.m.chrome(WHERE)
        ok = all(where.get(t) == 'loose' for t in 'BCDL') and where.get('A') == where.get('E') == 'Outer' \
            and sorted(where) == ['A', 'B', 'C', 'D', 'E', 'Keep', 'Keep2', 'L']
        return verdict(ok, f'after: {after}\n  where each tab is: {where}')
    finally:
        c.close()


# Test setup only: each window holds empty echo records with the same id ahead of its real
# one, and undoCloseTabGroup takes the first (it throws on an empty one, with or without the
# mod), so those are forgotten first.
TWO_UNDOS = r"""const [id, other] = [arguments[0], window.__peer];
const state = w => { const s = SessionStore.getWindowState(w); return typeof s === 'string' ? JSON.parse(s) : s; };
for (const w of [window, other]) for (let i = 0; i < 10; i++) {
  const g = (state(w).windows[0].closedGroups || []).find(g => g.id === id);
  if (!g || g.tabs.length) break;
  SessionStore.forgetClosedTabGroup(w, id);
}
SessionStore.undoCloseTabGroup(window, id);
SessionStore.undoCloseTabGroup(other, id, other);
return 1"""
PEERS = "window.__peer = [...Services.wm.getEnumerator('navigator:browser')].find(w => w !== window); return !!window.__peer"


def case_twoundo(s, pkg, variant):
    """Two synced windows each record their own copy of the deleted folder, with the same id
    and their own tokens. One call undoes both, each into its own window. Reported, with
    each window's tree and tab counts; compare --main."""
    c = Case(s, f'nu-twoundo-{variant}', pkg)
    try:
        h1 = c.w.handles[0]
        c.build(); time.sleep(1)
        h2 = c.w.open(); time.sleep(2)
        c.w.on(h1); c.m.chrome(JS_HELPERS); c.m.chrome(REFIND)
        oid = c.m.chrome(OUTER_ID)
        c.delete(); time.sleep(1)
        mine = c.m.chrome(CLOSED)
        c.m.chrome(PEERS)
        c.w.on(h2); theirs = c.m.chrome(CLOSED); c.w.on(h1)
        c.m.chrome(TWO_UNDOS, oid); time.sleep(5)
        first = tree(c.m); counts1 = c.m.chrome(WHERE)
        c.w.on(h2); c.m.chrome(JS_HELPERS)
        second = tree(c.m); counts2 = c.m.chrome(WHERE)
        return None, (f'records: first window {mine}, second window {theirs}\n'
                      f'  first window {first}; where {counts1}\n  second window {second}; where {counts2}')
    finally:
        c.close()


CASES = {
    'outer': case_outer, 'sub': case_sub, 'lastsub': case_lastsub, 'restart': case_restart, 'leave': case_leave,
    'badnote': case_badnote,
    **{f'records-{x}': (lambda x: lambda s, p, v: case_records(s, p, v, x))(x) for x in ('plain', 'reentrant', 'sync')},
    'sync2': case_sync2, 'three': case_three,
    'menu1': lambda s, p, v: case_menu(s, p, v, 1), 'menu2': lambda s, p, v: case_menu(s, p, v, 2),
    'state': case_state, 'lifetime': case_lifetime, 'removal': case_removal, 'between': case_between,
    'private': case_private, 'excluded': case_excluded, 'regress': case_regress,
    'split-sub': lambda s, p, v: case_split(s, p, v, 'sub'), 'split-outer': lambda s, p, v: case_split(s, p, v, 'outer'),
    'live-inside': lambda s, p, v: case_live(s, p, v, 'inside'), 'live-self': lambda s, p, v: case_live(s, p, v, 'self'),
    'redelete': case_redelete,
    'separate': lambda s, p, v: case_separate(s, p, v, False), 'separate-token': lambda s, p, v: case_separate(s, p, v, True),
    'nonote': case_nonote, 'allsub': case_allsub, 'redelete1': case_redelete1, 'startup': case_startup,
    'roundtrip': case_roundtrip, 'substitute': case_substitute, 'twoundo': case_twoundo,
}


def versions(screen):
    """Stage both packages, print their versions, and the build each one loads in a window."""
    ok = True
    for variant, pkg in (('build', BUILD), ('main', main_package())):
        expected = json.loads((pkg / 'theme.json').read_text())['version']
        c = Case(screen, f'nu-versions-{variant}', pkg)
        try:
            loaded = c.loaded
        finally:
            c.close()
        ok = ok and loaded == expected
        print(f'[{"PASS" if loaded == expected else "FAIL"}] versions ({variant}): {pkg} '
              f'theme.json {expected}, loaded {loaded}', flush=True)
    return 0 if ok else 1


def main(argv):
    if '--versions' in argv:
        with Screen(size=(1280, 800), display=DISPLAY) as screen:
            return versions(screen)
    with_main = '--main' in argv
    names = [a for a in argv if not a.startswith('--')] or list(CASES)
    variants = [('build', BUILD)] + ([('main', main_package())] if with_main else [])
    failures = 0
    with Screen(size=(1280, 800), display=DISPLAY) as screen:
        for name in names:
            for variant, pkg in variants:
                try:
                    status, detail = CASES[name](screen, pkg, variant)
                except Exception as error:  # noqa: BLE001
                    status, detail = 'ERROR', repr(error)
                if variant == 'main':
                    status = 'main'
                elif status is None:
                    status = 'INFO'
                failures += status in ('FAIL', 'ERROR')
                print(f'[{status}] {name} ({variant}): {detail}', flush=True)
    return 1 if failures else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))

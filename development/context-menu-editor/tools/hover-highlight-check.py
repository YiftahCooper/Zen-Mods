"""The highlight on the menu row under the mouse, in a disposable Zen on a private Xvfb screen.

Hover Shading (removed in 0.2.15) swapped Zen's own highlight on that row for a faint tint;
on Linux in light mode the row became unreadable. This tool proves, for each of the six menus
the editor can edit, that the hovered row now shows Zen's own highlight, and takes the
before/after pictures. Run from the collection checkout on Linux/WSL (numpy is needed, so
no -I):

    python3 development/context-menu-editor/tools/hover-highlight-check.py <output folder> \
        [--mod <built mod folder>] [--name after] [--saved on|off|none] [--themes light,dark]

For each theme it starts one fresh disposable Zen with the mod's settings already saved as
`--saved` says: `on` and `off` are a 0.2.14 Hover Shading choice (`hoverShade` true or false,
with Rounded Corners on and a renamed Tab menu row so the value is a real edited one), `none`
is no saved settings. Then it:
- checks the mod loaded: no error from the mod in the browser console, the saved settings
  read without error, and the saved value is byte-for-byte unchanged (nothing rewrote it);
- opens the Page, Tab, Folder, Space, Toolbar and Bookmarks menus with a real right-click,
  moves a real (native) pointer onto one row, and reads that row's colours, as computed and
  as drawn on screen;
- then turns Use My Changes off (Zen's normal menus, nothing from the mod) and reads the same
  rows again, so each menu has a reference of Zen's own highlight;
- writes <name>-<page|tab>-<theme>.png (the whole menu) and <name>-<page|tab>-<theme>-row.png
  (the hovered row and one row each side), and <name>-<theme>.json with every reading.

`--mod` picks the build: the default is this checkout's context-menu-editor/; for the
"before" pictures pass a 0.2.14 build (for example `git archive 2d544ef context-menu-editor`
unpacked into .backup-scratch/). The test Zen uses its real Linux (GTK) menu colours. The
private screen is 127.0.0.1:99 unless ZENSHOT_DISPLAY names another. The mouse pointer itself
is not drawn by xwd. Exits 1 if a check fails.
"""
import argparse, configparser, ctypes, http.server, json, os, socketserver, subprocess, sys, threading, time
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / 'development' / 'tools'))
from zenshot import Screen, BIN, _env, _xwd_to_rgb  # noqa: E402
import zenprobe  # noqa: E402

PREF = 'extension.context-menu-editor.settings'
TABS = ['Weekly plan', 'Project notes', 'Recipes', 'Travel ideas', 'Field notes']
# A value 0.2.14 could have saved: Hover Shading chosen, Rounded Corners on, one row renamed.
SAVED = ('{"version":1,"options":{"rounded":true,"hoverShade":%s},"roots":{"tabContextMenu":{"children":["context_reloadTab"],'
         '"records":{"context_reloadTab":{"kind":"command","hidden":false,"removed":false,"showIcon":true,"name":"Refresh"}}}}}')


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        key = self.path.strip('/')
        title = TABS[int(key) % len(TABS)] if key.isdigit() else TABS[0]
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.end_headers()
        self.wfile.write((f'<!doctype html><meta charset="utf-8"><meta name="color-scheme" content="light dark">'
                          f'<title>{title}</title><body style="font:18px sans-serif;margin:60px"><h1>{title}</h1>'
                          '<p>Monday: groceries, call the plumber.</p><p>Tuesday: gym, finish the report.</p>').encode())


WRAP = ('const args = arguments; return (async (arguments) => { const sleep = ms => new Promise(r => setTimeout(r, ms));'
        'const until = async (f, ms = 10000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = f(); if (v) return v; await sleep(150); } throw new Error("timed out"); };'
        'const {event: nativeEvent} = ChromeUtils.importESModule("chrome://remote/content/shared/webdriver/Event.sys.mjs");'
        'const U = Ci.nsIDOMWindowUtils, dpr = window.devicePixelRatio;'
        '%s })(args);')

# How each menu is opened: a right-click on this element (the page one is a real native click).
MENUS = {
    'page': ('contentAreaContextMenu', None, 'context-savepage'),
    'tab': ('tabContextMenu', "gBrowser.tabs.find(t => t.label === 'Weekly plan')", 'context_duplicateTab'),
    'folder': ('zenFolderActions', "gBrowser.tabGroups.find(g => g.label === 'Research')?.labelElement", None),
    'space': ('zenWorkspaceMoreActions', "document.querySelector('.zen-current-workspace-indicator')", None),
    # Low in the sidebar's empty space, below the tabs.
    'toolbar': ('toolbar-context-menu', "[...document.querySelectorAll('#tabbrowser-arrowscrollbox-periphery, .zen-workspace-empty-space, #zen-tabs-wrapper')].find(n => n.getBoundingClientRect().height > 20)", None),
    # On the virtual screen a right-click at the bookmark lands on the page below the toolbar, so
    # this menu is opened by script, anchored on the bookmark with a contextmenu event from it:
    # Firefox then fills it for that bookmark, as after a real right-click.
    'bookmark': ('placesContext', "[...document.getElementById('PlacesToolbarItems').children].find(n => n.label === 'Recipes')", 'placesContext_open:newtab'),
}

OPEN = '''
const [id, targetId] = [arguments[0], arguments[1]], trigger = %TRIGGER%;
const menu = document.getElementById(id);
if (!trigger) {
  // A real right-click on the page (a synthesized DOM event does not reach the page here).
  const r = gBrowser.selectedBrowser.getBoundingClientRect(), b = gBrowser.selectedBrowser;
  const X = Math.round((window.mozInnerScreenX + r.x + 420) * dpr), Y = Math.round((window.mozInnerScreenY + r.y + 300) * dpr);
  window.windowUtils.sendNativeMouseEvent(X, Y, U.NATIVE_MOUSE_MESSAGE_MOVE, 0, 0, b); await sleep(200);
  window.windowUtils.sendNativeMouseEvent(X, Y, U.NATIVE_MOUSE_MESSAGE_BUTTON_DOWN, 2, 0, b); await sleep(80);
  window.windowUtils.sendNativeMouseEvent(X, Y, U.NATIVE_MOUSE_MESSAGE_BUTTON_UP, 2, 0, b);
} else {
  const t = trigger(); if (!t) throw new Error('no element to right-click for ' + id);
  const b = t.getBoundingClientRect();
  if (id === 'placesContext') {
    const ev = new MouseEvent('contextmenu', {bubbles: true, cancelable: true, button: 2, clientX: b.x + 20, clientY: b.y + b.height / 2});
    t.addEventListener('contextmenu', e => e.preventDefault(), {once: true}); t.dispatchEvent(ev);
    menu.openPopup(t, 'after_start', 0, 0, true, false, ev);
  } else
  await nativeEvent.synthesizeMouseAtPoint(b.x + Math.min(30, b.width / 2), id === 'toolbar-context-menu' ? b.y + b.height - 6 : b.y + b.height / 2, {type: 'contextmenu', button: 2}, window);
}
await until(() => menu.state === 'open', 6000).catch(() => { throw new Error(id + ' did not open'); }); await sleep(900);
// The row: the named one, else the second plain shown row (not a submenu, separator or disabled row).
const shown = [...menu.children].filter(n => !n.hidden && n.localName !== 'menuseparator' && n.getBoundingClientRect().height > 0);
const plain = shown.filter(n => n.localName === 'menuitem' && !n.disabled);
const row = (targetId && document.getElementById(targetId)) || plain[1] || plain[0];
if (!row || !shown.includes(row)) throw new Error('target row not shown in ' + id);
const rb = row.getBoundingClientRect();
window.windowUtils.sendNativeMouseEvent(Math.round((row.screenX + rb.width / 2) * dpr), Math.round((row.screenY + rb.height / 2) * dpr),
  U.NATIVE_MOUSE_MESSAGE_MOVE, 0, 0, document.documentElement);
await until(() => row.matches(':hover') && row.hasAttribute('_moz-menuactive'), 5000).catch(() => { throw new Error(id + ': row not hovered: ' + (row.id || row.label)); }); await sleep(600);
const box = menu.getOuterScreenRect(), i = shown.indexOf(row);
const near = [shown[i - 1], row, shown[i + 1]].filter(Boolean);
const top = Math.min(...near.map(n => n.screenY)), bottom = Math.max(...near.map(n => n.screenY + n.getBoundingClientRect().height));
const other = shown[i + 1] || shown[i - 1], ob = other.getBoundingClientRect(), style = getComputedStyle(row);
return {trigger: menu.triggerNode?.label || menu.triggerNode?.id || null, menu: [box.left, box.top, box.width, box.height], rows: [box.left - 6, top, box.width + 12, bottom - top],
        row: [row.screenX, row.screenY, rb.width, rb.height], other: [other.screenX, other.screenY, ob.width, ob.height],
        id: row.id || null, label: row.getAttribute('label'), managed: menu.hasAttribute('data-cme-root'),
        hoverAttr: menu.getAttribute('data-cme-hover'), radius: style.borderTopLeftRadius,
        background: style.backgroundColor, colour: style.color, otherBackground: getComputedStyle(other).backgroundColor};
'''

CLOSE = '''
for (const id of ['contentAreaContextMenu', 'tabContextMenu', 'zenFolderActions', 'zenWorkspaceMoreActions', 'toolbar-context-menu', 'placesContext'])
  document.getElementById(id)?.hidePopup();
// Park the pointer at the window's bottom-left corner so no row stays hovered.
window.windowUtils.sendNativeMouseEvent(Math.round((window.mozInnerScreenX + 5) * dpr), Math.round((window.mozInnerScreenY + window.innerHeight - 5) * dpr),
  U.NATIVE_MOUSE_MESSAGE_MOVE, 0, 0, document.documentElement);
await sleep(700); return 1;
'''

# Errors the browser console holds that come from the mod (its script, style or settings).
ERRORS = '''
const out = [];
for (const m of Services.console.getMessageArray() || []) {
  const e = m instanceof Ci.nsIScriptError ? m : null;
  const text = e ? `${e.errorMessage} @ ${e.sourceName}:${e.lineNumber}` : m.message;
  if (e && (e.flags & Ci.nsIScriptError.warningFlag || e.flags & Ci.nsIScriptError.infoFlag)) continue;
  if (/context-menu-editor|contextMenuEditor|\\bcme\\b/i.test(text)) out.push(text.slice(0, 300));
}
return out;
'''


def opener(trigger):
    """OPEN with the menu's trigger as code (chrome windows refuse eval)."""
    return OPEN.replace('%TRIGGER%', f'() => {trigger}' if trigger else 'null')


def pin_focus(display):
    """Xvfb has no window manager, so X keyboard focus follows the pointer. Moving the pointer
    into a menu then takes focus from the browser window, and Zen closes the menu. Give focus
    to the top-level window under the pointer explicitly instead."""
    x = ctypes.CDLL('libX11.so.6')
    x.XOpenDisplay.restype = ctypes.c_void_p
    x.XDefaultRootWindow.restype = ctypes.c_ulong
    x.XDefaultRootWindow.argtypes = [ctypes.c_void_p]
    d = x.XOpenDisplay(display.encode())
    if not d:
        raise RuntimeError('cannot open ' + display)
    root = x.XDefaultRootWindow(d)
    r, c = ctypes.c_ulong(), ctypes.c_ulong()
    i = [ctypes.c_int() for _ in range(4)]
    m = ctypes.c_uint()
    x.XQueryPointer.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.POINTER(ctypes.c_ulong), ctypes.POINTER(ctypes.c_ulong)] + [ctypes.POINTER(ctypes.c_int)] * 4 + [ctypes.POINTER(ctypes.c_uint)]
    x.XQueryPointer(d, root, ctypes.byref(r), ctypes.byref(c), *[ctypes.byref(v) for v in i], ctypes.byref(m))
    if not c.value:
        raise RuntimeError('no window under the pointer')
    x.XSetInputFocus.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.c_int, ctypes.c_ulong]
    x.XSetInputFocus(d, c.value, 2, 0)
    x.XSync.argtypes = [ctypes.c_void_p, ctypes.c_int]
    x.XSync(d, 0)
    x.XCloseDisplay.argtypes = [ctypes.c_void_p]
    x.XCloseDisplay(d)


def drawn(s, box):
    """The most common colour drawn inside a box of the screen (a row's background: its text,
    icon and edges are fewer pixels), as [r, g, b]."""
    import numpy as np
    data = subprocess.run([str(BIN / 'xwd'), '-root', '-silent'], env=_env(s.display), capture_output=True, check=True).stdout
    _w, _h, rgb = _xwd_to_rgb(data)
    x, y, w, h = (int(round(v * s.scale)) for v in box)
    px = rgb[y + 2:y + h - 2, x + 6:x + w - 6].reshape(-1, 3)
    colours, counts = np.unique(px, axis=0, return_counts=True)
    return [int(v) for v in colours[counts.argmax()]]


def run(out, mod, name, saved, theme, base):
    app = configparser.ConfigParser()
    app.read(Path(zenprobe.ZEN).parent / 'application.ini')
    prefs = {'ui.systemUsesDarkTheme': 1 if theme == 'dark' else 0, 'sine.is-cosine': False,
             'zen.updates.last-build-id': app['App']['BuildID'], 'zen.updates.last-version': app['App']['Version']}
    raw = None if saved == 'none' else SAVED % ('true' if saved == 'on' else 'false')
    if raw:
        prefs[PREF] = raw
    result = {'mod': str(mod), 'saved': saved, 'theme': theme, 'raw': raw, 'menus': {}, 'zen': {}, 'checks': {}}
    with Screen(scale=2, size=(1280, 800), display=os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:99')) as s, \
            s.zen(f'cme-hover-{name}-{theme}', mods=[mod], prefs=prefs) as z:
        z.ready()
        time.sleep(2)
        js = lambda body, *a: z.m.chrome(WRAP % body, *a)
        js('window.moveTo(0, 0); window.resizeTo(1280, 800); await sleep(800); return 1;')
        # Tabs (one per staged page), a folder of two of them, a bookmark on the toolbar.
        js('''const SP = Services.scriptSecurityManager.getSystemPrincipal(), first = gBrowser.tabs[0];
              document.querySelectorAll('zen-sidebar-notification').forEach(n => n.remove());
              for (let i = 0; i < 5; i++) gBrowser.addTab(arguments[0] + '/' + i, {triggeringPrincipal: SP});
              gBrowser.selectedTab = gBrowser.tabs[1]; gBrowser.removeTab(first); await sleep(2500);
              await until(() => window.__contextMenuEditor?.controller);
              const byLabel = label => gBrowser.tabs.find(t => t.label === label);
              gZenFolders.createFolder([byLabel('Travel ideas'), byLabel('Field notes')], {label: 'Research', renameFolder: false});
              await sleep(800); gBrowser.selectedTab = byLabel('Weekly plan'); await sleep(800);
              const PU = ChromeUtils.importESModule('resource://gre/modules/PlacesUtils.sys.mjs').PlacesUtils;
              await PU.bookmarks.insert({parentGuid: PU.bookmarks.toolbarGuid, url: arguments[0] + '/2', title: 'Recipes'});
              setToolbarVisibility(document.getElementById('PersonalToolbar'), true, false); await sleep(1200);
              return 1;''', base)
        live = js('return Services.prefs.getStringPref(arguments[0], "");', PREF)
        read = js('const r = window.__contextMenuEditor.store.read(); return {error: r.error ? String(r.error.message || r.error) : null, options: r.state?.options};')
        result['load'] = {'errors': js(ERRORS), 'readError': read['error'], 'options': read['options'],
                          'version': js('return window.__contextMenuEditor?.version || null;')}
        result['checks']['loadedWithoutModErrors'] = not result['load']['errors'] and read['error'] is None
        result['checks']['savedValueUntouched'] = live == (raw or '')
        js(CLOSE)
        pin_focus(s.display)
        # Zen names some rows only when a menu first opens: open each once.
        for key, (menu_id, trigger, target) in MENUS.items():
            try:
                js(opener(trigger) + 'return 1;', menu_id, target)
            except Exception as error:  # noqa: BLE001
                print(f'{key}: first open failed: {str(error)[:160]}', flush=True)
            js(CLOSE)
        for phase in ('mod', 'zen'):
            if phase == 'zen':
                # Use My Changes off: Zen's normal menus, the reference for Zen's own highlight.
                js('const r = window.__contextMenuEditor.store.read(); const st = JSON.parse(JSON.stringify(r.state)); st.options.enabled = false;'
                   'Services.prefs.setStringPref(arguments[0], JSON.stringify(st)); await sleep(800); return 1;', PREF)
            for key, (menu_id, trigger, target) in MENUS.items():
                try:
                    info = js(opener(trigger), menu_id, target)
                except Exception as error:  # noqa: BLE001
                    result[('menus' if phase == 'mod' else 'zen')][key] = {'error': str(error)[:200]}
                    print(f'{name} {theme} {phase} {key}: {str(error)[:160]}', flush=True)
                    js(CLOSE)
                    continue
                info['drawnRow'] = drawn(s, info['row'])
                info['drawnOther'] = drawn(s, info['other'])
                if phase == 'mod' and key in ('page', 'tab'):
                    x, y, w, h = info['menu']
                    s.grab(out / f'{name}-{key}-{theme}.png', crop=(x - 10, y - 10, w + 20, h + 20))
                    s.grab(out / f'{name}-{key}-{theme}-row.png', crop=info['rows'])
                result['menus' if phase == 'mod' else 'zen'][key] = info
                print(name, theme, phase, key, info['id'] or info['label'], info['background'], info['drawnRow'], flush=True)
                js(CLOSE)
    for key in MENUS:
        mine, zens = result['menus'].get(key, {}), result['zen'].get(key, {})
        if 'error' in mine or 'error' in zens or not mine or not zens:
            result['checks'][f'{key}Measured'] = False
            continue
        result['checks'][f'{key}Managed'] = mine['managed'] and not zens['managed']
        # Zen's own highlight: the same colour (computed and drawn) as with Use My Changes off.
        result['checks'][f'{key}ZenHighlight'] = (mine['background'] == zens['background'] and mine['colour'] == zens['colour']
                                                  and max(abs(a - b) for a, b in zip(mine['drawnRow'], zens['drawnRow'])) <= 2)
    (out / f'{name}-{theme}.json').write_text(json.dumps(result, indent=1))
    return result


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('out', type=Path)
    ap.add_argument('--mod', type=Path, default=REPO / 'context-menu-editor')
    ap.add_argument('--name', default='after')
    ap.add_argument('--saved', choices=['on', 'off', 'none'], default='on')
    ap.add_argument('--themes', default='light,dark')
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), Handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    failed = []
    try:
        for theme in a.themes.split(','):
            r = run(a.out, a.mod.resolve(), a.name, a.saved, theme, f'http://127.0.0.1:{srv.server_address[1]}')
            failed += [f'{theme}:{k}' for k, v in r['checks'].items() if not v]
            print(theme, json.dumps(r['checks']), flush=True)
    finally:
        srv.shutdown()
    print('FAILED' if failed else 'PASS', failed)
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())

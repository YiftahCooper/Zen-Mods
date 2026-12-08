"""Hover Shading pictures for Context Menu Editor: the same menu, with the mouse over one
row, with Hover Shading on and off, in a disposable Zen on a private Xvfb screen.

Run from the collection checkout on Linux/WSL (numpy is needed, so no -I):

    python3 development/context-menu-editor/tools/hover-shading-shots.py <output folder>

For the Page menu (right-click on a staged page) and the Tab menu (right-click on a tab),
in light and dark mode, it writes:

    cme-hover-<win|linux>-<page|tab>-<light|dark>-<on|off>.png      the whole menu
    cme-hover-<win|linux>-<page|tab>-<light|dark>-<on|off>-row.png  the hovered row and one each side
    hover-measurements.json                                         colours read from the pictures

Zen draws the row under the mouse in the system's menu-highlight colours (-moz-menuhover and
-moz-menuhovertext, toolkit menu.css). This test Zen runs on Linux, where they are GTK's blue
and white. "win" sets them, and the menu text colour, to the values Firefox uses on Windows 10
and 11 without high contrast or Mica pop-ups (widget/windows/nsLookAndFeel.cpp: #e0e0e6 on
#15141a text in light mode; nsXPLookAndFeel.cpp's dark values #52525e and #fbfbfe), through
Firefox's own ui.* colour prefs. "linux" leaves them alone.

The mouse is moved with a real (native) pointer move (with X focus pinned to the browser
window: Xvfb has no window manager, so focus would follow the pointer into the menu and Zen
would close it), so the row gets both Zen's own
highlight (_moz-menuactive) and CSS :hover, exactly as under a user's mouse. The pointer
itself is not drawn by xwd. Settings are written straight to the mod's settings pref
(only `hoverShade` differs between the two pictures). Uses the built runtime folder
context-menu-editor/ and fresh disposable profiles. The private screen is 127.0.0.1:99
unless ZENSHOT_DISPLAY names another.
"""
import configparser, ctypes, http.server, json, os, socketserver, sys, threading, time
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
MOD = REPO / 'context-menu-editor'
sys.path.insert(0, str(REPO / 'development' / 'tools'))
from zenshot import Screen, _png  # noqa: E402
import zenprobe  # noqa: E402

# Firefox's Windows menu colours (see the docstring), as ui.* colour prefs.
WINDOWS_COLOURS = {'ui.-moz_menuhover': '#e0e0e6', 'ui.-moz_menuhovertext': '#15141a', 'ui.menutext': '#15141a',
                   'ui.-moz_menuhover.dark': '#52525e', 'ui.-moz_menuhovertext.dark': '#fbfbfe', 'ui.menutext.dark': '#fbfbfe'}
TABS = ['Weekly plan', 'Project notes', 'Recipes']
PREF = 'extension.context-menu-editor.settings'
# The row the mouse rests on, by ID, in each menu.
TARGET = {'page': 'context-savepage', 'tab': 'context_duplicateTab'}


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
        '%s })(args);')

OPEN = '''
const which = arguments[0], target = arguments[1];
const {event: nativeEvent} = ChromeUtils.importESModule('chrome://remote/content/shared/webdriver/Event.sys.mjs');
const menu = document.getElementById(which === 'page' ? 'contentAreaContextMenu' : 'tabContextMenu');
const U = Ci.nsIDOMWindowUtils, dpr = window.devicePixelRatio;
if (which === 'page') {
  // A real right-click on the page (a synthesized DOM event does not reach the page here).
  const r = gBrowser.selectedBrowser.getBoundingClientRect(), b = gBrowser.selectedBrowser;
  const X = Math.round((window.mozInnerScreenX + r.x + 420) * dpr), Y = Math.round((window.mozInnerScreenY + r.y + 300) * dpr);
  window.windowUtils.sendNativeMouseEvent(X, Y, U.NATIVE_MOUSE_MESSAGE_MOVE, 0, 0, b); await sleep(200);
  window.windowUtils.sendNativeMouseEvent(X, Y, U.NATIVE_MOUSE_MESSAGE_BUTTON_DOWN, 2, 0, b); await sleep(80);
  window.windowUtils.sendNativeMouseEvent(X, Y, U.NATIVE_MOUSE_MESSAGE_BUTTON_UP, 2, 0, b);
} else {
  const tab = gBrowser.selectedTab, r = tab.getBoundingClientRect();
  await nativeEvent.synthesizeMouseAtPoint(r.x + 30, r.y + r.height / 2, {type: 'contextmenu', button: 2}, window);
}
await until(() => menu.state === 'open'); await sleep(900);
const row = document.getElementById(target);
if (!row || row.hidden || !(row.getBoundingClientRect().height > 0)) throw new Error('target row not shown: ' + target);
// A real pointer move (XWarpPointer on Xvfb), in device pixels.
const rb = row.getBoundingClientRect();
const x = row.screenX + rb.width / 2, y = row.screenY + rb.height / 2;
window.windowUtils.sendNativeMouseEvent(Math.round(x * dpr), Math.round(y * dpr),
  U.NATIVE_MOUSE_MESSAGE_MOVE, 0, 0, document.documentElement);
await until(() => row.matches(':hover') && row.hasAttribute('_moz-menuactive'), 5000); await sleep(600);
const box = menu.getOuterScreenRect();
// The row and one shown row above and below it, across the menu's full width.
const shown = [...menu.children].filter(n => !n.hidden && n.localName !== 'menuseparator' && n.getBoundingClientRect().height > 0);
const i = shown.indexOf(row), near = [shown[i - 1], row, shown[i + 1]].filter(Boolean);
const top = Math.min(...near.map(n => n.screenY)), bottom = Math.max(...near.map(n => n.screenY + n.getBoundingClientRect().height));
const style = getComputedStyle(row), next = shown[i + 1], nb = next.getBoundingClientRect();
return {below: [next.screenX, next.screenY, nb.width, nb.height], menu: [box.left, box.top, box.width, box.height], rows: [box.left - 6, top, box.width + 12, bottom - top],
        row: [row.screenX, row.screenY, rb.width, rb.height], label: row.getAttribute('label'),
        hoverAttr: menu.getAttribute('data-cme-hover'), background: style.backgroundColor, colour: style.color,
        otherBackground: getComputedStyle(next).backgroundColor, otherColour: getComputedStyle(next).color,
        hover: row.matches(':hover'), active: row.hasAttribute('_moz-menuactive')};
'''

CLOSE = '''
for (const id of ['contentAreaContextMenu', 'tabContextMenu']) document.getElementById(id).hidePopup();
// Park the pointer over the sidebar's empty bottom so no row stays hovered.
const dpr = window.devicePixelRatio;
window.windowUtils.sendNativeMouseEvent(Math.round((window.mozInnerScreenX + 5) * dpr), Math.round((window.mozInnerScreenY + window.innerHeight - 5) * dpr),
  Ci.nsIDOMWindowUtils.NATIVE_MOUSE_MESSAGE_MOVE, 0, 0, document.documentElement);
await sleep(700); return 1;
'''


def pin_focus(display):
    """Xvfb has no window manager, so X keyboard focus follows the pointer (PointerRoot).
    Moving the pointer into a menu then takes focus from the browser window, and Zen closes
    the menu. Give focus to the top-level window under the pointer explicitly instead."""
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
    x.XSetInputFocus(d, c.value, 2, 0)  # RevertToParent, CurrentTime
    x.XSync.argtypes = [ctypes.c_void_p, ctypes.c_int]
    x.XSync(d, 0)
    x.XCloseDisplay.argtypes = [ctypes.c_void_p]
    x.XCloseDisplay(d)
    return c.value


def pad(box, n=10):
    x, y, w, h = box
    return (x - n, y - n, w + 2 * n, h + 2 * n)


def background(s, box):
    """The most common colour inside a box of the screen (a row's background: the text,
    icon and edges are fewer pixels), as [r, g, b]."""
    import subprocess
    import numpy as np
    from zenshot import _xwd_to_rgb, BIN, _env
    data = subprocess.run([str(BIN / 'xwd'), '-root', '-silent'], env=_env(s.display), capture_output=True, check=True).stdout
    _w, _h, rgb = _xwd_to_rgb(data)
    x, y, w, h = (int(round(v * s.scale)) for v in box)
    px = rgb[y + 2:y + h - 2, x + 4:x + w - 4].reshape(-1, 3)
    colours, counts = np.unique(px, axis=0, return_counts=True)
    return [int(v) for v in colours[counts.argmax()]]


def main(out):
    out.mkdir(parents=True, exist_ok=True)
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), Handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{srv.server_address[1]}'
    app = configparser.ConfigParser()
    app.read(Path(zenprobe.ZEN).parent / 'application.ini')
    results = {}
    try:
        for platform, theme in [(p, t) for p in ('win', 'linux') for t in ('light', 'dark')]:
            prefs = {'ui.systemUsesDarkTheme': 1 if theme == 'dark' else 0, 'sine.is-cosine': False,
                     'zen.updates.last-build-id': app['App']['BuildID'], 'zen.updates.last-version': app['App']['Version']}
            if platform == 'win':
                prefs.update(WINDOWS_COLOURS)
            with Screen(scale=2, size=(1280, 800), display=os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:99')) as s, \
                    s.zen(f'cme-hover-{platform}-{theme}', mods=[MOD], prefs=prefs) as z:
                z.ready()
                time.sleep(2)
                js = lambda body, *a: z.m.chrome(WRAP % body, *a)
                js('window.moveTo(0, 0); window.resizeTo(1280, 800); await sleep(800); return 1;')
                js('''const SP = Services.scriptSecurityManager.getSystemPrincipal(), first = gBrowser.tabs[0];
                      for (let i = 0; i < 3; i++) gBrowser.addTab(arguments[0] + "/" + i, {triggeringPrincipal: SP});
                      gBrowser.selectedTab = gBrowser.tabs[1]; gBrowser.removeTab(first); await sleep(2500);
                      await until(() => window.__contextMenuEditor?.controller); return 1;''', base)
                js(CLOSE)
                pin_focus(s.display)
                # Zen names some rows only when a menu first opens: open each once.
                for which in ('page', 'tab'):
                    js(OPEN + 'return 1;', which, TARGET[which])
                    js(CLOSE)
                for which in ('page', 'tab'):
                    for option in ('on', 'off'):
                        js('Services.prefs.setStringPref(arguments[0], JSON.stringify({version: 1, options: {hoverShade: arguments[1]}, roots: {}}));'
                           'await sleep(500); return 1;', PREF, option == 'on')
                        info = js(OPEN, which, TARGET[which])
                        name = f'cme-hover-{platform}-{which}-{theme}-{option}'
                        whole = s.grab(out / f'{name}.png', crop=pad(info['menu']))
                        rows = s.grab(out / f'{name}-row.png', crop=info['rows'])
                        info['hoveredRowColour'] = background(s, info['row'])
                        info['menuColour'] = background(s, info['below'])
                        info['sizes'] = {'menu': whole, 'rows': rows}
                        results[name] = info
                        print(name, json.dumps(info), flush=True)
                        js(CLOSE)
    finally:
        srv.shutdown()
        (out / 'hover-measurements.json').write_text(json.dumps(results, indent=1))


if __name__ == '__main__':
    main(Path(sys.argv[1]))

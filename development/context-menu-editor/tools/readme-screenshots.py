"""README screenshots for Context Menu Editor, from a disposable Zen on a private Xvfb screen.

Run from the collection checkout on Linux/WSL (numpy is needed, so no -I):

    python3 development/context-menu-editor/tools/readme-screenshots.py <output folder>

It uses the Zen that development/tools/setup-linux-zen.sh unpacked (or ZENPROBE_ZEN) and
draws at twice the normal resolution, so text stays sharp on high-density screens.

Writes editor.png, icon-picker.png, appearance.png, menu-options.png and menu-result.png. Review them, then
copy them into development/context-menu-editor/screenshots/ and run `npm run build`.
Needs development/tools/zenshot.py and its Xvfb. Uses the built runtime folder
context-menu-editor/ and a fresh disposable profile; tab pages come from a local server
with neutral titles. Edits are made through the real editor UI (clicks and key events
dispatched to its controls), not by writing the saved settings. CME_SHOTS_DARK=1 draws
them in dark mode (for checking; the README uses the light ones). The private screen is
127.0.0.1:99 unless ZENSHOT_DISPLAY names another (for example when that one is in use).
"""
import configparser, http.server, os, socketserver, sys, threading, time
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
MOD = REPO / 'context-menu-editor'
sys.path.insert(0, str(REPO / 'development' / 'tools'))
from zenshot import Screen  # noqa: E402
import zenprobe  # noqa: E402

# The screen, and the window for the Appearance and Menu Options shots: tall enough for
# the whole Appearance panel with Rows and Lines open (round 4). The editor shots use 800.
HEIGHT = 1000
TABS = ['Project notes', 'Weekly plan', 'Recipes', 'Reading list']


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        key = self.path.strip('/')
        title = TABS[int(key) % len(TABS)] if key.isdigit() else TABS[0]
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.end_headers()
        self.wfile.write((f'<!doctype html><meta charset="utf-8"><title>{title}</title>'
                          f'<body style="font:18px sans-serif;margin:60px;background:#fafaf8"><h1>{title}</h1>').encode())


WRAP = ('const args = arguments; return (async (arguments) => { const sleep = ms => new Promise(r => setTimeout(r, ms));'
        'const until = async (f, ms = 10000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = f(); if (v) return v; await sleep(150); } throw new Error("timed out"); };'
        '%s })(args);')

# Helpers for the editor inside Sine's settings dialog (about:preferences runs in the parent process).
EDITOR = '''
const t = gBrowser.selectedTab, win = t.linkedBrowser.contentWindow, d = win.document;
const ed = () => d.querySelector('[mod-id="context-menu-editor"] .cme-settings');
const row = key => [...ed().querySelectorAll('[data-cme-key]')].find(r => r.dataset.cmeKey === key);
const rowByName = name => [...ed().querySelectorAll('[data-cme-key]')].find(r => r.querySelector('[data-action="label"]')?.textContent === name);
const key = (el, k) => el.dispatchEvent(new win.KeyboardEvent('keydown', {key: k, bubbles: true, cancelable: true}));
const change = (el, v) => { if (typeof v === 'boolean') el.checked = v; else el.value = v; el.dispatchEvent(new win.Event('change', {bubbles: true})); };
const rect = els => { const rs = els.filter(Boolean).map(e => e.getBoundingClientRect());
  const x = Math.min(...rs.map(r => r.left)), y = Math.min(...rs.map(r => r.top));
  const r = Math.max(...rs.map(r => r.right)), b = Math.max(...rs.map(r => r.bottom));
  return [win.mozInnerScreenX + x, win.mozInnerScreenY + y, r - x, b - y]; };
const dialog = () => d.querySelector('[mod-id="context-menu-editor"] dialog');
const popover = () => ed().querySelector('.cme-popover');
// Scroll the row list so the row cut by its bottom edge ends exactly there; the row
// text near the top is then under the icon window, so no visible name is cut.
const alignRows = () => { const tree = ed().querySelector('[data-cme-tree]'), box = tree.getBoundingClientRect();
  const bottom = box.top + tree.clientTop + tree.clientHeight;
  const cut = [...tree.querySelectorAll('[data-cme-key]')].find(r => { const b = r.getBoundingClientRect(); return b.top < bottom && b.bottom > bottom; });
  if (cut) tree.scrollTop += cut.getBoundingClientRect().bottom - bottom; };
'''

# A native menu opens when a contextmenu event reaches the tab; it is its own pop-up window.
OPEN_TAB_MENU = '''
const tab = gBrowser.tabs[1], r = tab.getBoundingClientRect();
tab.dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, cancelable: true, button: 2,
  clientX: r.x + 30, clientY: r.y + r.height / 2, screenX: r.x + 30, screenY: r.y + r.height / 2}));
const menu = document.getElementById('tabContextMenu');
await until(() => menu.state === 'open'); await sleep(800);
'''


def main(out):
    out.mkdir(parents=True, exist_ok=True)
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), Handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{srv.server_address[1]}'
    app = configparser.ConfigParser()
    app.read(Path(zenprobe.ZEN).parent / 'application.ini')
    prefs = {'ui.systemUsesDarkTheme': 1 if os.environ.get('CME_SHOTS_DARK') else 0, 'sine.is-cosine': False,
             # Mark this Zen build as seen so no "Update Complete" card covers the sidebar.
             'zen.updates.last-build-id': app['App']['BuildID'], 'zen.updates.last-version': app['App']['Version']}
    try:
        with Screen(scale=2, size=(1280, HEIGHT), display=os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:99')) as s, s.zen('cme-shots', mods=[MOD], prefs=prefs) as z:
            z.ready()
            time.sleep(2)
            js = lambda body, *a: z.m.chrome(WRAP % body, *a)

            def park():
                # The Xvfb pointer rests mid-screen and would leave a hover shade on a row.
                # Move Marionette's pointer to the window's top-left corner first.
                z.m.command('Marionette:SetContext', {'value': 'chrome'})
                z.m.command('WebDriver:PerformActions', {'actions': [{'type': 'pointer', 'id': 'park',
                    'parameters': {'pointerType': 'mouse'}, 'actions': [{'type': 'pointerMove', 'x': 3, 'y': 3, 'duration': 0}]}]})
                time.sleep(0.4)
            js('window.moveTo(0, 0); window.resizeTo(1280, 800); await sleep(800); return 1;')
            js('''const SP = Services.scriptSecurityManager.getSystemPrincipal(), first = gBrowser.tabs[0];
                  for (let i = 0; i < 4; i++) gBrowser.addTab(arguments[0] + "/" + i, {triggeringPrincipal: SP});
                  gBrowser.selectedTab = gBrowser.tabs[1]; gBrowser.removeTab(first); await sleep(2500); return 1;''', base)
            # Right-click a tab once, as the README tells users to: Zen names some rows only
            # when the menu first opens, and the editor shows ID-based names until then.
            js(OPEN_TAB_MENU + 'menu.hidePopup(); await sleep(600); return 1;')

            # Open the editor: Settings -> Sine Mods -> the mod's settings (gear) button.
            js('''const t = gBrowser.addTrustedTab('about:preferences'); gBrowser.selectedTab = t;
                  const gear = () => t.linkedBrowser.contentWindow?.document?.querySelector('.sineItem[mod-id="context-menu-editor"] .sineItemConfigureButton');
                  await until(gear, 15000); t.linkedBrowser.contentWindow.gotoPref('paneSineMods'); await sleep(800);
                  gear().click(); await sleep(1500); return 1;''')

            # Tab menu: add an "Organise" submenu after Reload Tab and move three rows into it,
            # rename Reload Tab to Refresh, untick Mute Tab.
            js(EDITOR + '''
                change(ed().querySelector('[data-cme-menu]'), 'tabContextMenu'); await sleep(600);
                row('context_reloadTab').querySelector('[data-action="label"]').focus(); await sleep(100);
                ed().querySelector('[data-cme-toolbar="add"]').click(); await sleep(300);
                ed().querySelector('[data-cme-add="submenu"]').click(); await sleep(400);
                const name = ed().querySelector('[data-action="name"]'); name.value = 'Organise'; key(name, 'Enter'); await sleep(400);
                const sub = [...ed().querySelectorAll('[data-cme-key]')].find(r => r.dataset.cmeKey.startsWith('custom-submenu-')).dataset.cmeKey;
                for (const id of ['context_pinTab', 'context_duplicateTab', 'context_unloadTab']) {
                  row(id).querySelector('[data-action="more"]').click(); await sleep(250);
                  popover().querySelector('[data-action="move"]').click(); await sleep(250);
                  change(popover().querySelector('[data-action="move-to"]'), sub); await sleep(400);
                }
                row('context_reloadTab').querySelector('[data-action="label"]').click(); await sleep(200);
                const rename = ed().querySelector('[data-action="name"]'); rename.value = 'Refresh'; key(rename, 'Enter'); await sleep(400);
                change(row('context_toggleMuteTab').querySelector('[data-action="enabled"]'), false); await sleep(400);
                return sub;''')

            # icon-picker.png: the submenu's icon, Built-in tab, "folder" typed in the search box
            # (a short list, so no icon or name is cut off by the list's scrolling), folder chosen.
            box = js(EDITOR + '''
                rowByName('Organise').querySelector('[data-action="icon"]').click(); await sleep(800);
                const find = popover().querySelector('input[type="search"]'); find.value = 'folder';
                find.dispatchEvent(new win.Event('input', {bubbles: true})); await sleep(600);
                const pick = [...popover().querySelectorAll('[data-icon-asset]')].find(b => b.dataset.iconAsset === 'folder');
                pick.click(); await sleep(600); alignRows(); await sleep(300);
                d.activeElement?.blur(); await sleep(200);
                return rect([dialog(), popover()]);''')
            park()
            print('icon-picker', s.grab(out / 'icon-picker.png', crop=pad(box)), flush=True)
            js(EDITOR + '''popover().querySelector('[data-icon-action="save"]').click(); await sleep(600); return 1;''')

            # editor.png: the Tab menu list with the submenu open, the renamed row and the unticked row.
            box = js(EDITOR + '''
                const toggle = rowByName('Organise').querySelector('[data-action="expand"]');
                if (toggle.getAttribute('aria-expanded') !== 'true') toggle.click(); await sleep(300);
                // Start the view at the separator above Refresh, so Refresh, the open submenu and Mute Tab show.
                const tree = ed().querySelector('[data-cme-tree]'), top = rowByName('Refresh').previousElementSibling;
                tree.scrollTop += top.getBoundingClientRect().top - tree.getBoundingClientRect().top - 4; await sleep(300);
                d.activeElement?.blur(); await sleep(200);
                return rect([dialog()]);''')
            park()
            print('editor', s.grab(out / 'editor.png', crop=pad(box)), flush=True)

            # The panels below are taller than the editor: give the window room for them.
            js('window.resizeTo(1280, arguments[0]); await sleep(1000); return 1;', HEIGHT)
            # appearance.png: Appearance with "Rows and Lines" open.
            box = js(EDITOR + '''
                ed().querySelector('[data-cme-toolbar="appearance"]').click(); await sleep(400);
                popover().querySelector('.cme-appearance-more').open = true; await sleep(500);
                d.activeElement?.blur(); await sleep(200);
                return rect([dialog(), popover()]);''')
            park()
            print('appearance', s.grab(out / 'appearance.png', crop=pad(box)), flush=True)

            # menu-options.png: the editor's options panel (the ⋯ button in its top bar).
            box = js(EDITOR + '''
                ed().querySelector('[data-cme-toolbar="appearance"]').click(); await sleep(300);
                ed().querySelector('[data-cme-toolbar="options"]').click(); await sleep(500);
                d.activeElement?.blur(); await sleep(200);
                return rect([dialog(), popover()]);''')
            park()
            print('menu-options', s.grab(out / 'menu-options.png', crop=pad(box)), flush=True)
            js(EDITOR + '''ed().querySelector('[data-cme-toolbar="options"]').click(); await sleep(300); return 1;''')

            # menu-result.png: the real Tab menu with the Organise submenu open.
            js('gBrowser.removeTab(gBrowser.selectedTab); gBrowser.selectedTab = gBrowser.tabs[0]; await sleep(800); return 1;')
            box = js(OPEN_TAB_MENU + '''
                const sub = [...menu.children].find(n => n.localName === 'menu' && n.getAttribute('label') === 'Organise');
                sub.openMenu(true); await until(() => sub.menupopup.state === 'open'); await sleep(800);
                const rs = [menu, sub.menupopup].map(p => p.getOuterScreenRect());
                const x = Math.min(...rs.map(r => r.left)), y = Math.min(...rs.map(r => r.top));
                return [x, y, Math.max(...rs.map(r => r.right)) - x, Math.max(...rs.map(r => r.bottom)) - y];''')
            print('menu-result', s.grab(out / 'menu-result.png', crop=pad(box, 0)), flush=True)
    finally:
        srv.shutdown()


def pad(box, n=10):
    x, y, w, h = box
    return (x - n, y - n, w + 2 * n, h + 2 * n)


if __name__ == '__main__':
    main(Path(sys.argv[1]))

"""README screenshots for Glance Controls, from a disposable Zen on a private Xvfb screen (Linux/WSL).

Run from the collection checkout (numpy needed, so no -I):
    python3 development/glance-controls/tests/screenshots_linux.py [output folder]
The default output folder is glance-controls/screenshots/. Writes, at double resolution:
- left-centred.png: the buttons on the left, centred at 50%, normal size.
- right-compact.png: on the right at 70%, size 0.8, Copy URL first, Split hidden.
- follow-sidebar.png: Follow the Sidebar with the tab sidebar on the right.
- large-narrow.png: size 2.5 in a 900 px wide window: the column moves in over the
  Glance's edge instead of reaching over the tab sidebar.
- settings.png: the mod's settings in Sine, with the Height and Size sliders, the drawing
  and the order arrows, as a new install shows them (Side: Follow the Sidebar), with Glance Bubbles installed so its Minimise row
  shows.
Needs development/tools/zenshot.py and its Xvfb. ZENSHOT_DISPLAY picks the private
screen (default 127.0.0.1:93). Glance Bubbles is installed too, for the settings picture;
its Minimise button is hidden in the Glance pictures, which show Glance Controls alone.
Never touches any other profile.
"""
import http.server, os, socketserver, sys, threading, time
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / 'development' / 'tools'))
from zenshot import FONTS, Screen  # noqa: E402

FONT = "'Segoe UI', system-ui, sans-serif"
# The Glance page. Its text sits in a narrow column on the side the picture shows (?side=left
# or right), so no line is cut off by the crop.
READING = (f'<!doctype html><meta charset="utf-8"><title>Reading in Glance</title><link rel="icon" href="/icon/book.svg">'
           f'<style>html{{background:#f6f5f1;color:#24312d;font:17px/1.6 {FONT}}}body{{width:330px;margin:56px 44px}}'
           '.right body{margin-left:auto;margin-top:84px}.inset body{margin-left:150px;margin-top:84px}'
           f'h1{{font:600 34px/1.2 {FONT};margin:12px 0 22px}}small{{font-size:12px;letter-spacing:.12em;color:#66736d}}'
           'hr{border:0;border-top:1px solid #d8ddd7;margin:26px 0}</style>'
           '<small>FIELD NOTES</small><h1>Reading in Glance</h1><p>Open a link, take a quick look, and return to the page you were reading.</p>'
           '<hr><p>The round buttons beside this panel close it, expand it into a full tab, open it in a split view, or copy its link.</p>'
           '<p>Glance Controls lets you choose where those buttons sit, how big they are, their order, and which ones appear.</p>')
# Tabs in the sidebar: a title and a favicon each (a white glyph on a coloured square).
TABS = [('Project notes', 'notes', '#2f6fdf'), ('Weekly plan', 'plan', '#c2410c'),
        ('Lentil soup', 'soup', '#2e9d57'), ('Reading list', 'book', '#7b5cd6')]
GLYPHS = {
    'notes': '<path d="M9 11h14M9 16h14M9 21h9" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>',
    'plan': '<rect x="8.5" y="10" width="15" height="13" rx="2" fill="none" stroke="#fff" stroke-width="2.2"/>'
            '<path d="M8.5 14.5h15M12.5 8v4M19.5 8v4" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>',
    'soup': '<path d="M7.5 15h17a8.5 8.5 0 0 1-17 0z" fill="#fff"/><path d="M13 7.5c-1 1.5 1 2.5 0 4M18 7.5c-1 1.5 1 2.5 0 4" '
            'stroke="#fff" stroke-width="1.8" fill="none" stroke-linecap="round"/>',
    'book': '<path d="M16 10.5c-2-1.6-5-2-8-1.5v13c3-.5 6-.1 8 1.5 2-1.6 5-2 8-1.5V9c-3-.5-6-.1-8 1.5zM16 10.5v13" fill="none" '
            'stroke="#fff" stroke-width="2" stroke-linejoin="round"/>',
}
COLOURS = {kind: colour for _, kind, colour in TABS}


def favicon(kind):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x="1" y="1" width="30" height="30" rx="8" '
            f'fill="{COLOURS.get(kind, "#64748b")}"/>{GLYPHS.get(kind, "")}</svg>').encode()


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        if self.path.startswith('/icon/'):
            body, kind = favicon(self.path[6:].removesuffix('.svg')), 'image/svg+xml'
        elif self.path.startswith('/reading'):
            side = 'right' if 'side=right' in self.path else 'left inset' if 'inset' in self.path else 'left'
            body, kind = READING.replace('<title>', f'<html class="{side}"><title>', 1).encode(), 'text/html; charset=utf-8'
        else:
            key = self.path.strip('/')
            title, icon, _ = TABS[int(key) % len(TABS) if key.isdigit() else 0]
            body = (f'<!doctype html><meta charset="utf-8"><title>{title}</title><link rel="icon" href="/icon/{icon}.svg">'
                    f'<body style="font:17px/1.6 {FONT};margin:48px 140px;color:#222"><h1 style="font-size:34px">{title}</h1>'
                    '<p>Notes for the week, kept short.</p>').encode()
            kind = 'text/html; charset=utf-8'
        self.send_response(200)
        self.send_header('Content-Type', kind)
        self.end_headers()
        self.wfile.write(body)


srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), Handler)
srv.daemon_threads = True
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{srv.server_address[1]}'
WRAP = 'const args = arguments; return (async (arguments) => { const sleep = ms => new Promise(r => setTimeout(r, ms)); %s })(args);'
W, H = 1100, 660   # window size in CSS pixels: small enough that the whole Glance fits a README

CASES = [
    dict(name='left-centred', side='left', percent='50', scale='1', order='close,expand,split,copy', split=True, right=False),
    dict(name='right-compact', side='right', percent='70', scale='0.8', order='copy,close,expand,split', split=False, right=False),
    dict(name='follow-sidebar', side='follow', percent='50', scale='1', order='close,expand,split,copy', split=True, right=True),
    dict(name='large-narrow', side='left', percent='50', scale='2.5', order='close,expand,split,copy', split=True, right=False,
         width=900),
]


def main(out):
    out.mkdir(parents=True, exist_ok=True)
    display = os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:93')
    # Light theme; let page content read the screenshot fonts (Segoe UI, if set up; see zenshot.py).
    prefs = {'zen.view.window.scheme': 1}
    if FONTS.exists():
        prefs['security.sandbox.content.read_path_whitelist'] = str(FONTS.parent) + '/'
    prefs['glance.position.show.minimise'] = False   # Glance Bubbles' button, shown only in the settings picture
    mods = [REPO / 'glance-controls', REPO / 'glance-bubbles']
    with Screen(size=(1280, 800), scale=2, display=display) as s, s.zen('gc-shots', mods=mods, prefs=prefs) as z:
        z.ready()
        time.sleep(2)
        js = lambda body, *a: z.m.chrome(WRAP % body, *a)
        js(f'window.moveTo(0, 0); window.resizeTo({W}, {H}); await sleep(800); return 1;')
        # Zen 1.26 adds a developer toolbar to loopback pages by default. Turn
        # it off for this test origin so the screenshots match ordinary sites.
        js("""Services.perms.addFromPrincipal(Services.scriptSecurityManager.createContentPrincipal(
            Services.io.newURI(arguments[0]), {}), 'zen-developer-mode', Services.perms.DENY_ACTION); return true;""", BASE)
        js('''const SP = Services.scriptSecurityManager.getSystemPrincipal();
              const first = gBrowser.tabs[0];
              for (let i = 0; i < 4; i++) gBrowser.addTab(arguments[0] + "/" + i, {triggeringPrincipal: SP});
              gBrowser.selectedTab = gBrowser.tabs[1]; gBrowser.removeTab(first); await sleep(2500); return 1;''', BASE)

        def pointer(x, y):
            z.m.command('Marionette:SetContext', {'value': 'chrome'})
            z.m.command('WebDriver:PerformActions', {'actions': [{'type': 'pointer', 'id': 'mouse',
                'parameters': {'pointerType': 'mouse'}, 'actions': [{'type': 'pointerMove', 'x': int(x), 'y': int(y)}]}]})

        for c in CASES:
            box = js('''const c = arguments[0], G = gZenGlanceManager;
                window.resizeTo(c.width || arguments[2], arguments[3]); await sleep(600);
                Services.prefs.setBoolPref("zen.tabs.vertical.right-side", c.right);
                for (const k of ["side", "percent", "scale", "order"]) Services.prefs.setStringPref("glance.position." + k, c[k]);
                Services.prefs.setBoolPref("glance.position.show.split", c.split);
                await SineAPI.manager.rebuildMods(false, false); await sleep(800);
                await G.openGlance({url: arguments[1], triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
                                    clientX: 500, clientY: 300, width: 100, height: 30});
                await sleep(2500);
                const g = [...document.querySelectorAll(".zen-glance-sidebar-container")].find(e => e.getBoundingClientRect().width > 0);
                const p = g.parentElement.getBoundingClientRect(), b = g.getBoundingClientRect();
                const url = document.getElementById("urlbar")?.getBoundingClientRect();
                return {p: [p.left, p.top, p.right, p.bottom], b: [b.left, b.top, b.right, b.bottom], url: url ? url.bottom : 0};''',
                     c, BASE + '/reading?side=' + ('right' if c['side'] in ('right', 'follow') else 'left')
                     + ('&inset' if c.get('width') else ''), W, H)
            pointer(W / 2, H - 4)   # off the buttons, so none shows hover shading
            time.sleep(0.4)
            p, b = box['p'], box['b']
            top, bottom = p[1] - 8, min(H, p[3] + 8)
            if c['side'] == 'follow':
                # The Glance's right part, its buttons and the tab sidebar they follow
                # (below the address field, which shows the test server's address).
                left, right, top = p[2] - 380, W, box['url'] + 6
            elif c.get('width'):
                # The tab sidebar (below the address field), the large buttons over the
                # Glance's edge, and the Glance's left part with whole lines of its text.
                left, right, top = 0, p[0] + 520, box['url'] + 6
            elif b[0] < p[0]:      # buttons on the left: the dimmed page, the buttons, the Glance's left part
                left, right = b[0] - 40, p[0] + 420
            else:                  # buttons on the right
                left, right = p[2] - 420, b[2] + 40
            size = s.grab(out / f"{c['name']}.png", crop=(left, top, right - left, bottom - top))
            print(c['name'], size, flush=True)
            js('await gZenGlanceManager.closeGlance({onTabClose: true}); await sleep(800); return 1;')

        # Sine's settings for this mod, with the order arrows.
        # A new install's values: Sine writes each default when it draws the settings.
        r = js('''const P = Services.prefs; P.setBoolPref("zen.tabs.vertical.right-side", false);
            for (const k of ["side", "percent", "scale", "order", "show.split", "show.minimise"]) P.clearUserPref("glance.position." + k);
            window.resizeTo(1280, 800); await sleep(800);
            const tab = gBrowser.addTrustedTab("about:preferences"); gBrowser.selectedTab = tab;
            const until = async (fn, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(50); } return false; };
            const item = () => tab.linkedBrowser.contentWindow?.document?.querySelector('.sineItem[mod-id="glance-button-position"]');
            await until(() => item()); const w = tab.linkedBrowser.contentWindow; w.gotoPref("paneSineMods"); await sleep(600);
            item().querySelector(".sineItemConfigureButton").click(); await sleep(900);
            const d = w.document.querySelector("dialog[open]").getBoundingClientRect(), o = tab.linkedBrowser.getBoundingClientRect();
            return [d.left + o.left, d.top + o.top, d.width, d.height];''')
        pointer(20, 790)
        time.sleep(0.4)
        size = s.grab(out / 'settings.png', crop=(r[0] - 10, r[1] - 10, r[2] + 20, r[3] + 20))
        print('settings', size, flush=True)


if __name__ == '__main__':
    try:
        main(Path(sys.argv[1]) if len(sys.argv) > 1 else REPO / 'glance-controls' / 'screenshots')
    finally:
        srv.shutdown()

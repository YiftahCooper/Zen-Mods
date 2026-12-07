"""README screenshots for Glance Controls, from a disposable Zen on a private Xvfb screen (Linux/WSL).

Run from the collection checkout (numpy needed, so no -I):
    python3 glance-controls/development/tests/screenshots_linux.py <output folder>
Writes left-centred.png, right-compact.png and follow-sidebar.png. Review them before
replacing glance-controls/screenshots/. Needs development/tools/zenshot.py and its Xvfb.
"""
import http.server, socketserver, sys, threading, time
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / 'development' / 'tools'))
from zenshot import Screen  # noqa: E402

READING = ('<!doctype html><meta charset="utf-8"><title>Reading in Glance</title><style>html{background:#f6f5f1;color:#24312d;'
           'font:18px/1.65 sans-serif}body{max-width:560px;margin:90px auto;padding:0 35px}h1{font:600 38px/1.2 sans-serif;margin:16px 0 28px}'
           'small{font-size:13px;letter-spacing:.12em;color:#66736d}hr{border:0;border-top:1px solid #d8ddd7;margin:32px 0}</style>'
           '<small>ZEN BROWSER</small><h1>Reading in Glance</h1><p>Open a link, take a quick look, and return to the page you were reading.</p>'
           '<hr><p>The buttons beside this panel let you close it, expand it, open a split view, or copy its link.</p>'
           '<p>With Glance Controls, you choose where those buttons sit and which ones appear.</p>')
TABS = ['Project notes', 'Weekly plan', 'Recipes', 'Reading list']


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.end_headers()
        if self.path.startswith('/reading'):
            body = READING
        else:
            key = self.path.strip('/')
            title = TABS[int(key) % len(TABS) if key.isdigit() else 0]
            body = f'<!doctype html><meta charset="utf-8"><title>{title}</title><body style="font:18px sans-serif;margin:60px"><h1>{title}</h1>'
        self.wfile.write(body.encode())


srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), Handler)
srv.daemon_threads = True
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{srv.server_address[1]}'
WRAP = 'const args = arguments; return (async (arguments) => { const sleep = ms => new Promise(r => setTimeout(r, ms)); %s })(args);'

CASES = [
    dict(name='left-centred', side='left', percent='50', scale='1', order='close,expand,split,copy', split=True, follow=False, right=False),
    dict(name='right-compact', side='right', percent='70', scale='0.8', order='copy,close,expand,split', split=False, follow=False, right=False),
    # Sidebar on the right with Follow the Sidebar on; the shot keeps the sidebar but not its address field.
    dict(name='follow-sidebar', side='left', percent='50', scale='1', order='close,expand,split,copy', split=True, follow=True, right=True),
]


def main(out):
    out.mkdir(parents=True, exist_ok=True)
    with Screen(display='127.0.0.1:97') as s, s.zen('gc-shots', mods=[REPO / 'glance-controls']) as z:
        z.ready()
        time.sleep(2)
        js = lambda body, *a: z.m.chrome(WRAP % body, *a)
        js('window.moveTo(0, 0); window.resizeTo(1280, 800); await sleep(800); return 1;')
        js('''const SP = Services.scriptSecurityManager.getSystemPrincipal();
              const first = gBrowser.tabs[0];
              for (let i = 0; i < 4; i++) gBrowser.addTab(arguments[0] + "/" + i, {triggeringPrincipal: SP});
              gBrowser.selectedTab = gBrowser.tabs[1]; gBrowser.removeTab(first); await sleep(2000); return 1;''', BASE)
        for c in CASES:
            box = js('''const c = arguments[0], G = gZenGlanceManager;
                Services.prefs.setBoolPref("zen.tabs.vertical.right-side", c.right);
                for (const k of ["side", "percent", "scale", "order"]) Services.prefs.setStringPref("glance.position." + k, c[k]);
                Services.prefs.setBoolPref("glance.position.show.split", c.split);
                Services.prefs.setBoolPref("glance.position.follow-sidebar", c.follow);
                await SineAPI.manager.rebuildMods(false, false); await sleep(800);
                await G.openGlance({url: arguments[1], triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
                                    clientX: 500, clientY: 300, width: 100, height: 30});
                await sleep(2500);
                const g = [...document.querySelectorAll(".zen-glance-sidebar-container")].find(e => e.getBoundingClientRect().width > 0);
                const p = g.parentElement.getBoundingClientRect(), b = g.getBoundingClientRect();
                const url = document.getElementById("urlbar")?.getBoundingClientRect();
                return {p: [p.left, p.top, p.right, p.bottom], b: [b.left, b.top, b.right, b.bottom], url: url ? url.bottom : 0};''',
                     c, BASE + '/reading')
            p, b = box['p'], box['b']
            left, right = min(p[0], b[0]) - 18, max(p[2], b[2]) + 18
            top, bottom = max(0, p[1] - 8), min(800, p[3] + 8)
            if c['follow']:
                right = 1280                       # include the tab sidebar the buttons follow
                top = max(top, box['url'] + 6)     # but not the address field above the tabs
            size = s.grab(out / f"{c['name']}.png", crop=(max(0, left), top, right - max(0, left), bottom - top))
            print(c['name'], size, flush=True)
            js('await gZenGlanceManager.closeGlance({onTabClose: true}); await sleep(800); return 1;')


if __name__ == '__main__':
    main(Path(sys.argv[1]))

"""Glance Bubbles spike 2: what survives a restart, and can bubbles be re-linked to their home tab?"""
import http.server, json, socketserver, sys, threading, time
sys.path.insert(0, str(__import__('pathlib').Path(__file__).resolve().parents[2] / 'tools'))
from zenprobe import Zen


class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        b = f'<title>{self.path}</title><body>{self.path}</body>'.encode()
        self.send_response(200)
        self.send_header('Content-Type', 'text/html')
        self.send_header('Content-Length', str(len(b)))
        self.end_headers()
        self.wfile.write(b)


srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), H)
srv.daemon_threads = True
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{port}'
PREFS = {'browser.startup.page': 3, 'browser.sessionstore.interval': 1000}
WRAP = "const args = arguments; return (async (arguments) => { const G = gZenGlanceManager, SP = Services.scriptSecurityManager.getSystemPrincipal(), sleep = ms => new Promise(r => setTimeout(r, ms));%s})(args);"
DESC = '''return [...gBrowser.tabs].map(t => ({url: t.linkedBrowser?.currentURI?.spec, hidden: t.hidden,
  bubbleOf: SessionStore.getCustomTabValue(t, 'glance-bubble-home') || null,
  homeId: SessionStore.getCustomTabValue(t, 'glance-bubble-id') || null, pending: t.hasAttribute('pending')}));'''
out = {}
z = z2 = None
try:
    z = Zen('bubbles-restart', prefs=PREFS)
    z.ready()
    run = lambda js, *a: z.m.chrome(WRAP % js, *a)
    run('''const home = gBrowser.addTab(arguments[0], {triggeringPrincipal: SP}); gBrowser.selectedTab = home; await sleep(1200);
        await G.openGlance({url: arguments[1], clientX: 200, clientY: 200, width: 40, height: 40, triggeringPrincipal: SP}); await sleep(1200);
        const page = gBrowser.selectedTab;
        G.fullyOpenGlance({forSplit: true}); gBrowser.selectedTab = home; gBrowser.hideTab(page);
        const id = Services.uuid.generateUUID().toString();
        SessionStore.setCustomTabValue(home, 'glance-bubble-id', id);
        SessionStore.setCustomTabValue(page, 'glance-bubble-home', id);
        await sleep(3000); return true;''', BASE + '/home', BASE + '/minimised')
    out['before'] = z.m.chrome(DESC)
    z.close(graceful=True)
    z2 = Zen('bubbles-restart', prefs=PREFS, profile=z.profile)
    z2.ready()
    time.sleep(3)
    out['after_restart'] = z2.m.chrome(DESC)
    # Re-link and re-hide, then restore as a Glance (the page is still unloaded/pending here).
    out['relink_and_restore'] = z2.m.chrome(WRAP % '''
        const tabs = [...gBrowser.tabs];
        const page = tabs.find(t => SessionStore.getCustomTabValue(t, 'glance-bubble-home'));
        const home = tabs.find(t => SessionStore.getCustomTabValue(t, 'glance-bubble-id') === SessionStore.getCustomTabValue(page, 'glance-bubble-home'));
        gBrowser.selectedTab = home; await sleep(800);
        gBrowser.hideTab(page); const hidden = page.hidden;
        gBrowser.showTab(page);
        const res = await G.openGlance({clientX: 50, clientY: 50, width: 40, height: 40}, page, home); await sleep(2000);
        return {found: !!page && !!home, hidden, restored: res === page, glance: page.hasAttribute('zen-glance-tab'),
                loadedUrl: page.linkedBrowser.currentURI.spec, title: page.linkedBrowser.contentTitle, pending: page.hasAttribute('pending')};''')
except Exception as e:
    out['error'] = repr(e)[:600]
finally:
    for b in (z2, z):
        if b and b.p.poll() is None:
            b.close()
    srv.shutdown()
print(json.dumps(out, indent=1))

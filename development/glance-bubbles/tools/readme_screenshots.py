"""Capture the screenshots used in glance-bubbles/README.md.

Runs a disposable Zen with only Glance Bubbles installed (what a new user sees) on a
private, invisible Xvfb screen (see development/tools/zenshot.py), so the right-click
menu shows in the picture. Test pages come from a local server and have their own small
icons, like real sites. Saves double-resolution PNGs to glance-bubbles/screenshots/:

- bubbles.png: a tab with two bubbles on its left edge (new bubbles start there because
  Zen's Glance buttons are on the right); the lower one still loading (an arc in the
  accent colour). The tab sidebar shows, without the address field.
- minimise-button.png: an open Glance (its right part) with its button column;
  Minimise is the bottom button.
- bubble-close.png: a bubble under the pointer, showing its ×.
- size-28.png, size-44.png, size-80.png: the same two bubbles at the smallest, default and
  largest Bubble Size, at one crop.
- right-click-menu.png: a bubble with its right-click menu open.
- settings.png: the mod's settings in Sine (size slider and preview).

Run (WSL; python3 without -I, because numpy is in the user site):

    python3 development/glance-bubbles/tools/readme_screenshots.py [--full]

--full also saves each uncropped screen to .backup-scratch/gb-shots/ for checking crops.
ZENSHOT_DISPLAY picks the private screen (default 127.0.0.1:93). Never touches any
other profile.
"""
import http.server, os, socketserver, sys, threading, time
from pathlib import Path
from urllib.parse import parse_qs, urlparse

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / 'development' / 'tools'))
from zenshot import FONTS, Screen  # noqa: E402

MOD = REPO / 'glance-bubbles'
OUT = MOD / 'screenshots'
SCRATCH = REPO / '.backup-scratch' / 'gb-shots'
W, H = 1100, 660   # window size in CSS pixels

# Neutral pages, each with its own icon: a white glyph on a coloured square.
PAGES = {
    '/notes': ('Reading notes', '#2f6fdf', '<path d="M9 11h14M9 16h14M9 21h9" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>'),
    '/recipe': ('Lentil soup', '#2e9d57', '<path d="M7.5 15h17a8.5 8.5 0 0 1-17 0z" fill="#fff"/><path d="M13 7.5c-1 1.5 1 2.5 0 4M18 '
                '7.5c-1 1.5 1 2.5 0 4" stroke="#fff" stroke-width="1.8" fill="none" stroke-linecap="round"/>'),
    '/weather': ('Weather this week', '#d9822b', '<circle cx="16" cy="16" r="4.5" fill="#fff"/><path d="M16 6.5v3M16 22.5v3M6.5 16h3M22.5 '
                 '16h3M9.3 9.3l2.1 2.1M20.6 20.6l2.1 2.1M9.3 22.7l2.1-2.1M20.6 11.4l2.1-2.1" stroke="#fff" stroke-width="2" stroke-linecap="round"/>'),
    '/plan': ('Weekly plan', '#c2410c', '<rect x="8.5" y="10" width="15" height="13" rx="2" fill="none" stroke="#fff" stroke-width="2.2"/>'
              '<path d="M8.5 14.5h15M12.5 8v4M19.5 8v4" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>'),
}
FONT = "'Segoe UI', system-ui, sans-serif"
TEXT = ''.join(f'<p>{t}</p>' for t in (
    'Start with the chapter summaries, then go back to the parts marked for a second read. '
    'Short notes in the margin are easier to find later than long ones.',
    'Keep one page per topic. When two notes say the same thing, merge them and keep the clearer wording.',
    'Links to related pages open in a Glance. Minimise the ones you want to read later; '
    'they wait as bubbles at the edge of this page.',
    'At the end of the week, move anything you still need into the main list and archive the rest.',
))


def icon(colour, glyph):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x="1" y="1" width="30" height="30" rx="8" '
            f'fill="{colour}"/>{glyph}</svg>').encode()


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        try:
            self.serve()
        except (BrokenPipeError, ConnectionResetError):
            pass

    def serve(self):
        url = urlparse(self.path)
        if url.path.startswith('/icon/'):
            _, colour, glyph = PAGES.get('/' + url.path.split('/')[2].removesuffix('.svg'), PAGES['/notes'])
            self.send_response(200)
            self.send_header('Content-Type', 'image/svg+xml')
            self.end_headers()
            self.wfile.write(icon(colour, glyph))
            return
        title = PAGES.get(url.path, ('Page',))[0]
        q = parse_qs(url.query)
        ms = int(q.get('ms', ['0'])[0])
        # right: a narrow column at the right, so whole lines show in a crop of the Glance's right part
        # low: the title sits lower, below the crop that leaves out the address field, and the
        # text starts 200 px in, clear of bubbles at the left edge and of their menu
        place = ('width: 24em; margin: 32px 44px 32px auto' if 'right' in q
                 else 'max-width: 36em; margin: 100px 44px 32px 200px' if 'low' in q else 'max-width: 40em; margin: 32px 44px')
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.end_headers()
        self.wfile.write(f'<!doctype html><meta charset="utf-8"><title>{title}</title><link rel="icon" href="/icon{url.path}.svg">'
                         f'<body style="font: 17px/1.6 {FONT}; color: #222; {place}">'
                         f'<h1 style="font-size: 32px">{title}</h1>'.encode())
        self.wfile.flush()
        for i in range(10):
            time.sleep(ms / 10000)
            body = ('<p>Rinse the lentils and dice a carrot and an onion. Warm a spoonful of olive oil in a pot.</p>'
                    '<p>Soften the vegetables over low heat. Add the lentils and cover with stock.</p>'
                    if url.path == '/recipe' else TEXT)
            self.wfile.write(body.encode() if i == 0 else b' ')
            self.wfile.flush()
        self.wfile.write(b'</body>')


LIB = r'''
const G = gZenGlanceManager, SP = Services.scriptSecurityManager.getSystemPrincipal();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(30); } return false; };
window.__gbs = {
  sleep, until,
  bubbles: () => [...(document.getElementById('glance-bubbles-layer')?.children || [])],
  async home(url) { const t = gBrowser.addTab(url, {triggeringPrincipal: SP}); gBrowser.selectedTab = t;
    await until(() => !t.hasAttribute('busy') && t.linkedBrowser.currentURI.spec === url); await sleep(500); return t; },
  async glance(url, wait = true) {
    await G.openGlance({url, clientX: 400, clientY: 300, width: 40, height: 40, triggeringPrincipal: SP});
    const p = gBrowser.selectedTab;
    await until(() => !G._animating && !G.animatingOpen);
    if (wait) await until(() => !p.hasAttribute('busy'));
    await until(() => p.hasAttribute('image'), 3000);
    await sleep(300); return p;
  },
  async minimise() { await window.gGlanceBubbles.minimise(); await until(() => !window.gGlanceBubbles.busy); await sleep(400); },
  // Rect in CSS pixels of the screen (the window sits at 0,0).
  rect(el) { const r = el.getOuterScreenRect?.() ?? el.getBoundingClientRect();
    const dx = el.getOuterScreenRect ? 0 : window.mozInnerScreenX, dy = el.getOuterScreenRect ? 0 : window.mozInnerScreenY;
    return {x: r.left + dx, y: r.top + dy, w: r.width, h: r.height}; },
};
return true;
'''
WRAP = ('const args = arguments; return (async (arguments) => { const T = window.__gbs, G = gZenGlanceManager;'
        ' const {sleep, until} = T; %s })(args);')


def main():
    full = '--full' in sys.argv
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), Handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{srv.server_address[1]}'
    OUT.mkdir(exist_ok=True)
    SCRATCH.mkdir(parents=True, exist_ok=True)
    display = os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:93')
    # Light theme; let page content read the screenshot fonts (Segoe UI, if set up; see zenshot.py).
    prefs = {'zen.view.window.scheme': 1}
    if FONTS.exists():
        prefs['security.sandbox.content.read_path_whitelist'] = str(FONTS.parent) + '/'
    try:
        with Screen(size=(1280, 800), scale=2, display=display) as s, s.zen('gb-shots', mods=[MOD], prefs=prefs) as z:
            z.ready()
            time.sleep(2)
            js = lambda body, *a: z.m.chrome(WRAP % body, *a)
            z.m.chrome(LIB)
            js(f'window.moveTo(0, 0); window.resizeTo({W}, {H}); await sleep(1000); return true;')

            def grab(name, crop):
                if full:
                    s.grab(SCRATCH / f'{name}-full.png')
                w, h = s.grab(OUT / f'{name}.png', crop=crop)
                print(f'{name}.png {w}x{h}', flush=True)

            def pointer(x, y):
                z.m.command('Marionette:SetContext', {'value': 'chrome'})
                z.m.command('WebDriver:PerformActions', {'actions': [{'type': 'pointer', 'id': 'mouse',
                    'parameters': {'pointerType': 'mouse'}, 'actions': [{'type': 'pointerMove', 'x': int(x), 'y': int(y)}]}]})

            # Zen 1.26 adds a developer toolbar to loopback pages by default. Turn
            # it off for this test origin so the screenshots match ordinary sites.
            js("""Services.perms.addFromPrincipal(Services.scriptSecurityManager.createContentPrincipal(
                Services.io.newURI(arguments[0]), {}), 'zen-developer-mode', Services.perms.DENY_ACTION); return true;""", base)
            # A few tabs in the sidebar, then the home tab with an open Glance.
            g = js('''const first = gBrowser.tabs[0];
                await T.home(arguments[0] + '/plan'); await T.home(arguments[0] + '/weather'); gBrowser.removeTab(first);
                await T.home(arguments[0] + '/notes?low=1'); await T.glance(arguments[0] + '/recipe?right=1'); await sleep(600);
                const panel = T.rect(G.browserWrapper.querySelector('.browserStack') || G.browserWrapper);
                const col = T.rect(G.browserWrapper.querySelector('.zen-glance-sidebar-container'));
                return {panel, col};''', base)
            pointer(W / 2, H - 4)   # off the buttons, so none shows hover shading
            time.sleep(0.5)
            pn, col = g['panel'], g['col']
            right = col['x'] + col['w'] + 40
            top = max(0, pn['y'] - 8)
            # The Glance's right part and its buttons, large enough to see on a phone. The
            # bottom edge falls in the gap after the second paragraph, so no line is cut.
            left = pn['x'] + pn['w'] - 490
            grab('minimise-button', (left, top, right - left, col['y'] + col['h'] + 100 - top))

            # Two bubbles: the Glance above (loaded), then one still loading below it.
            r = js('''await T.minimise();
                await T.glance(arguments[0] + '/weather?ms=90000', false); await T.minimise();
                await sleep(1200);
                const b = T.bubbles(); const url = document.getElementById('urlbar').getBoundingClientRect();
                return {n: b.length, loading: b.map(x => x.hasAttribute('loading')), rects: b.map(T.rect), urlBottom: url.bottom,
                        icons: b.map(x => x.firstElementChild.getAttribute('src'))};''', base)
            print(r, flush=True)
            pointer(400, H - 60)   # well away from the bubbles
            time.sleep(0.5)
            # The tab sidebar (below the address field, which shows the test server) and the page.
            grab('bubbles', (0, r['urlBottom'] + 6, W, 240))


            # The × under the pointer, with some page on the side away from the edge.
            b0 = r['rects'][0]
            pointer(b0['x'] + b0['w'] / 2, b0['y'] + b0['h'] / 2)
            time.sleep(0.15)   # before the title tooltip covers the bubble below
            on_left = b0['x'] < W / 2
            grab('bubble-close', (b0['x'] - 32 if on_left else b0['x'] + b0['w'] + 32 - 200, b0['y'] - 60, 200, 194))
            pointer(400, H - 60)
            time.sleep(0.3)

            # Right-click menu on the upper bubble. The window fills the screen first, so the
            # menu opens leftwards at the screen's edge, as it does in a maximised window.
            m = js('''window.resizeTo(1280, 800); await sleep(1000); const b = T.bubbles()[0]; const r = b.getBoundingClientRect();
                const x = r.left + r.width / 2, y = r.top + r.height / 2;
                b.dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y,
                  screenX: window.mozInnerScreenX + x, screenY: window.mozInnerScreenY + y, button: 2}));
                const menu = document.getElementById('glance-bubbles-menu');
                await until(() => menu?.state === 'open', 3000); await sleep(500);
                return {state: menu?.state, menu: T.rect(menu), bubble: T.rect(b)};''')
            print(m, flush=True)
            mr, br = m['menu'], m['bubble']
            left = min(mr['x'], br['x']) - 24
            top = min(mr['y'], br['y']) - 24
            right = max(mr['x'] + mr['w'], br['x'] + br['w']) + 16
            bottom = max(mr['y'] + mr['h'], br['y'] + br['h']) + 24
            grab('right-click-menu', (left, top, right - left, bottom - top))
            js('document.getElementById("glance-bubbles-menu")?.hidePopup(); await sleep(300); return true;')

            # The same two bubbles at the smallest, default and largest Bubble Size, at one
            # crop (the window now fills the screen): from the page's left edge to just before its text (200 px in), tall enough
            # for both bubbles at 80 px. Smallest first: a larger size spaces them out.
            for v in (28, 44, 80):
                b = js('''Services.prefs.setIntPref('glance.bubbles.bubble-size', arguments[0]); await sleep(900);
                    return T.bubbles().map(T.rect);''', v)
                if v == 28:
                    left = b[0]['x'] - 10
                    crop = (left, b[0]['y'] - 24, 186, 2 * 80 + 14 + 48)
                grab(f'size-{v}', crop)
            js('''Services.prefs.setIntPref('glance.bubbles.bubble-size', 44); await sleep(900); return true;''')

            # Sine's settings for the mod: the size slider and its preview.
            d = js('''const tab = gBrowser.addTrustedTab('about:preferences'); gBrowser.selectedTab = tab;
                const item = () => tab.linkedBrowser.contentWindow?.document?.querySelector('.sineItem[mod-id="glance-bubbles"]');
                await until(() => item(), 10000); const w = tab.linkedBrowser.contentWindow; w.gotoPref('paneSineMods'); await sleep(600);
                item().querySelector('.sineItemConfigureButton').click(); await sleep(900);
                const r = w.document.querySelector('dialog[open]').getBoundingClientRect(), o = tab.linkedBrowser.getBoundingClientRect();
                return [r.left + o.left, r.top + o.top, r.width, r.height];''')
            pointer(20, 790)
            time.sleep(0.4)
            grab('settings', (d[0] - 10, d[1] - 10, d[2] + 20, d[3] + 20))
    finally:
        srv.shutdown()


if __name__ == '__main__':
    main()

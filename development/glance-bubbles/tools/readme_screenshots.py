"""Capture the bubble screenshots used in glance-bubbles/README.md.

Runs a disposable Zen with Glance Controls and Glance Bubbles on a private, invisible
Xvfb screen (see development/tools/zenshot.py), so the right-click menu shows in the
picture. Test pages come from a local server and have their own small icons. Saves
cropped PNGs to glance-bubbles/screenshots/:

- minimise-button.png: an open Glance (its left part) with its button column; Minimise
  is the bottom button.
- bubbles.png: two bubbles on the right edge; the upper one loaded, the lower one still
  loading (blue arc). No keyboard focus and no pointer on them.
- right-click-menu.png: a bubble with its right-click menu open.
- bubble-close.png: the page's right edge with a bubble under the pointer, showing its ×.

Run (WSL; python3 without -I, because numpy is in the user site):

    ZENPROBE_ZEN=<path to Linux zen> ZENSHOT_XVFB=<unpacked Xvfb root> \
        python3 development/glance-bubbles/tools/readme_screenshots.py [--full]

--full also saves each uncropped screen to .backup-scratch/gb-shots/ for checking crops.
ZENSHOT_DISPLAY picks the private screen (default 127.0.0.1:99). settings.png still
comes from tools/screenshots.py (headless). Never touches any other profile.
"""
import http.server, os, socketserver, sys, threading, time
from pathlib import Path
from urllib.parse import parse_qs, urlparse

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / 'development' / 'tools'))
from zenshot import Screen  # noqa: E402

MOD = REPO / 'glance-bubbles'
OUT = MOD / 'screenshots'
SCRATCH = REPO / '.backup-scratch' / 'gb-shots'

# Neutral pages, each with its own icon (a coloured disc with a letter).
PAGES = {
    '/notes': ('Reading notes', '#2f6fdf', 'N'),
    '/recipe': ('Lentil soup', '#2e9d57', 'R'),
    '/weather': ('Weather this week', '#d9822b', 'W'),
}
TEXT = ''.join(f'<p>{t}</p>' for t in (
    'Start with the chapter summaries, then go back to the parts marked for a second read. '
    'Short notes in the margin are easier to find later than long ones.',
    'Keep one page per topic. When two notes say the same thing, merge them and keep the clearer wording.',
    'Links to related pages open in a Glance. Minimise the ones you want to read later; '
    'they wait as bubbles at the edge of this page.',
    'At the end of the week, move anything you still need into the main list and archive the rest.',
))


def icon(colour, letter):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="15" fill="{colour}"/>'
            f'<text x="16" y="22" font-family="sans-serif" font-size="17" font-weight="bold" fill="#fff" '
            f'text-anchor="middle">{letter}</text></svg>').encode()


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
            title, colour, letter = PAGES.get('/' + url.path.split('/')[2].removesuffix('.svg'), PAGES['/notes'])
            self.send_response(200)
            self.send_header('Content-Type', 'image/svg+xml')
            self.end_headers()
            self.wfile.write(icon(colour, letter))
            return
        title = PAGES.get(url.path, ('Page', '', ''))[0]
        q = parse_qs(url.query)
        ms = int(q.get('ms', ['0'])[0])
        width = '26em' if 'narrow' in q else '46em'   # narrow: whole lines inside a cropped shot
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.end_headers()
        self.wfile.write(f'<!doctype html><title>{title}</title><link rel="icon" href="/icon{url.path}.svg">'
                         f'<body style="font: 17px/1.6 sans-serif; max-width: {width}; margin: 32px 40px">'
                         f'<h1>{title}</h1>'.encode())
        self.wfile.flush()
        for i in range(10):
            time.sleep(ms / 10000)
            self.wfile.write(TEXT.encode() if i == 0 else b' ')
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
  // Rect in screen pixels (the window sits at 0,0, so these are also client pixels).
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
    display = os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:99')
    try:
        with Screen(display=display) as s, s.zen('gb-shots', mods=[REPO / 'glance-controls', MOD]) as z:
            z.ready()
            time.sleep(2)
            js = lambda body, *a: z.m.chrome(WRAP % body, *a)
            z.m.chrome(LIB)
            js('window.moveTo(0, 0); window.resizeTo(1280, 800); await sleep(1000); return true;')

            def grab(name, crop):
                if full:
                    s.grab(SCRATCH / f'{name}-full.png')
                w, h = s.grab(OUT / f'{name}.png', crop=crop)
                print(f'{name}.png {w}x{h}', flush=True)

            def pointer(x, y):
                z.m.command('WebDriver:PerformActions', {'actions': [{'type': 'pointer', 'id': 'mouse',
                    'parameters': {'pointerType': 'mouse'}, 'actions': [{'type': 'pointerMove', 'x': int(x), 'y': int(y)}]}]})

            # An open Glance with its button column, Minimise at the bottom.
            g = js('''await T.home(arguments[0] + '/notes'); await T.glance(arguments[0] + '/recipe?narrow=1'); await sleep(600);
                const panel = T.rect(G.browserWrapper.querySelector('.browserStack') || G.browserWrapper);
                const col = T.rect(G.browserWrapper.querySelector('.zen-glance-sidebar-container'));
                const min = T.rect(G.browserWrapper.querySelector('.glance-bubbles-minimise'));
                return {panel, col, min};''', base)
            print(g, flush=True)
            z.m.command('Marionette:SetContext', {'value': 'chrome'})
            pointer(700, 790)   # off the buttons, so none shows hover shading
            time.sleep(0.5)
            pn, col = g['panel'], g['col']
            left = min(pn['x'], col['x']) - 50
            top = max(0, min(pn['y'], col['y']) - 8)
            # The Glance's left part only: the buttons stay large enough to see on a phone.
            grab('minimise-button', (left, top, pn['x'] + 540 - left, col['y'] + col['h'] + 90 - top))

            # Two bubbles: the Glance above (loaded), then one still loading below it.
            r = js('''await T.minimise();
                await T.glance(arguments[0] + '/weather?ms=90000', false); await T.minimise();
                await sleep(1200);
                const b = T.bubbles(); const panels = T.rect(document.getElementById('tabbrowser-tabpanels'));
                return {n: b.length, loading: b.map(x => x.hasAttribute('loading')), rects: b.map(T.rect), panels,
                        icons: b.map(x => x.firstElementChild.getAttribute('src'))};''', base)
            print(r, flush=True)
            z.m.command('Marionette:SetContext', {'value': 'chrome'})
            pointer(400, 600)   # well away from the bubbles
            time.sleep(0.5)
            p = r['panels']
            grab('bubbles', (p['x'] - 6, p['y'] - 6, p['w'] + 12, 330))

            # The × under the pointer.
            b0 = r['rects'][0]
            pointer(b0['x'] + b0['w'] / 2, b0['y'] + b0['h'] / 2)
            time.sleep(0.15)   # before the title tooltip covers the bubble below
            right = p['x'] + p['w'] + 8   # the page's edge and a little window frame
            grab('bubble-close', (right - 210, b0['y'] - 70, 210, 200))
            pointer(400, 600)
            time.sleep(0.3)

            # Right-click menu on the upper bubble.
            m = js('''const b = T.bubbles()[0]; const r = b.getBoundingClientRect();
                const x = r.left + r.width / 2, y = r.top + r.height / 2;
                b.dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y,
                  screenX: window.mozInnerScreenX + x, screenY: window.mozInnerScreenY + y, button: 2}));
                const menu = document.getElementById('glance-bubbles-menu');
                await until(() => menu?.state === 'open', 3000); await sleep(500);
                return {state: menu?.state, menu: T.rect(menu), bubble: T.rect(b)};''')
            print(m, flush=True)
            mr, br = m['menu'], m['bubble']
            left = min(mr['x'], br['x']) - 30
            top = min(mr['y'], br['y']) - 30
            right = max(mr['x'] + mr['w'], br['x'] + br['w']) + 20
            bottom = max(mr['y'] + mr['h'], br['y'] + br['h']) + 30
            grab('right-click-menu', (left, top, right - left, bottom - top))
            js('document.getElementById("glance-bubbles-menu")?.hidePopup(); return true;')
    finally:
        srv.shutdown()


if __name__ == '__main__':
    main()

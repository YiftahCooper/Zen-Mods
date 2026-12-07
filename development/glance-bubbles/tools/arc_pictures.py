"""Pictures and contrast numbers for the loading arc round a bubble (Round 3, r2-3-arc).

Draws two bubbles (one loaded, one still loading) on the left edge of a page, in light
Zen and dark Zen, over a dark page, a white page and four greys (#808080, #a0a0a0,
#b8b8b8, #c8c8c8), all at the same crop. The arc is held still at the same angle in every
picture so they compare. --accent sets Zen's accent colour (for example a pale one).

For each case it prints, and saves to <out>/<label>-contrast.json:
- the window's colour scheme as Zen applied it (the root's computed color-scheme);
- the arc's colours, resolved from the live CSS, and its opacity;
- the WCAG contrast of each of the arc's tones with the page, and of the two tones with
  each other; "worst plain page" is the lowest contrast its stronger tone can have on any
  plain page colour;
- a pixel check: the same bubble is captured with the arc shown and hidden, and the
  highest contrast with the page among the pixels that changed.

Run (WSL; python3 without -I, because numpy is in the user site):

    python3 development/glance-bubbles/tools/arc_pictures.py --mod <glance-bubbles folder> \\
        --label today --out <folder> [--accent '#ffe9a8']

ZENSHOT_DISPLAY picks the private screen (default 127.0.0.1:93). Uses only disposable
profiles (see development/tools/zenprobe.py).
"""
import argparse, http.server, json, os, socketserver, sys, threading, time
from pathlib import Path
from urllib.parse import parse_qs, urlparse

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / 'development' / 'tools'))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from zenshot import Screen  # noqa: E402
from readme_screenshots import PAGES, FONT, icon  # noqa: E402

W, H = 900, 560
BACKGROUNDS = {'dark': ('#1c1b22', '#fbfbfe'), 'light': ('#ffffff', '#222222'), 'grey-808080': ('#808080', '#ffffff'),
               'grey-a0a0a0': ('#a0a0a0', '#111111'), 'grey-b8b8b8': ('#b8b8b8', '#111111'), 'grey-c8c8c8': ('#c8c8c8', '#111111')}
TEXT = '<p>Short notes, kept for later.</p><p>Links open in a Glance.</p>'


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
        q = parse_qs(url.query)
        bg, fg = BACKGROUNDS[q.get('bg', ['light'])[0]]
        title = PAGES.get(url.path, ('Page',))[0]
        ms = int(q.get('ms', ['0'])[0])
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.end_headers()
        self.wfile.write(f'<!doctype html><meta charset="utf-8"><title>{title}</title><link rel="icon" href="/icon{url.path}.svg">'
                         f'<body style="font: 17px/1.6 {FONT}; color: {fg}; background: {bg}; margin: 40px 40px 40px 90px">'
                         f'<h1 style="font-size: 30px; margin-top: 0">{title}</h1>{TEXT}'.encode())
        self.wfile.flush()
        if ms:
            time.sleep(ms / 1000)
        self.wfile.write(b'</body>')


LIB = r'''
const G = gZenGlanceManager, SP = Services.scriptSecurityManager.getSystemPrincipal();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(30); } return false; };
window.__arc = {
  sleep, until,
  bubbles: () => [...(document.getElementById('glance-bubbles-layer')?.children || [])],
  async home(url) { const t = gBrowser.addTab(url, {triggeringPrincipal: SP}); gBrowser.selectedTab = t;
    await until(() => !t.hasAttribute('busy') && t.linkedBrowser.currentURI.spec === url); await sleep(400); return t; },
  async glance(url, wait = true) {
    await G.openGlance({url, clientX: 400, clientY: 300, width: 40, height: 40, triggeringPrincipal: SP});
    const p = gBrowser.selectedTab;
    await until(() => !G._animating && !G.animatingOpen);
    if (wait) await until(() => !p.hasAttribute('busy'));
    await until(() => p.hasAttribute('image'), 3000);
    await sleep(300); return p;
  },
  async minimise() { await window.gGlanceBubbles.minimise(); await until(() => !window.gGlanceBubbles.busy); await sleep(400); },
};
return true;
'''
WRAP = ('const args = arguments; return (async (arguments) => { const T = window.__arc, G = gZenGlanceManager;'
        ' const {sleep, until} = T; %s })(args);')


def lum(c):
    ch = lambda v: v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    r, g, b = (ch(x / 255) for x in c[:3])
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a, b):
    a, b = lum(a), lum(b)
    return round((max(a, b) + 0.05) / (min(a, b) + 0.05), 2)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--mod', required=True, type=Path)
    ap.add_argument('--label', required=True)
    ap.add_argument('--out', required=True, type=Path)
    ap.add_argument('--pages', default=','.join(BACKGROUNDS))
    ap.add_argument('--accent', help="Zen's accent colour (zen.theme.accent-color), for example '#ffe9a8'")
    ap.add_argument('--style', default='{}', help='JSON of CSS properties set on the held ring, to try variants')
    a = ap.parse_args()
    style = json.loads(a.style)
    import numpy as np
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), Handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{srv.server_address[1]}'
    a.out.mkdir(parents=True, exist_ok=True)
    display = os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:93')
    prefs = {'zen.view.window.scheme': 1}
    if a.accent:
        prefs['zen.theme.accent-color'] = a.accent
    results = {}
    try:
        with Screen(size=(1100, 700), scale=2, display=display) as s, \
                s.zen('gb-arc-' + a.label, mods=[a.mod.resolve()], prefs=prefs) as z:
            z.ready()
            time.sleep(2)
            js = lambda body, *args: z.m.chrome(WRAP % body, *args)
            z.m.chrome(LIB)
            js(f'window.moveTo(0, 0); window.resizeTo({W}, {H}); await sleep(1000); return true;')
            for theme, scheme in (('light-zen', 1), ('dark-zen', 0)):
                for page in a.pages.split(','):
                    r = js('''Services.prefs.setIntPref('zen.view.window.scheme', arguments[1]);
                        const want = arguments[1] ? 'light' : 'dark', root = document.documentElement;
                        const switched = await until(() => getComputedStyle(root).colorScheme === want, 5000); await sleep(500);
                        const home = await T.home(arguments[0] + '/notes?bg=' + arguments[2]);
                        await T.glance(arguments[0] + '/recipe?bg=' + arguments[2]); await T.minimise();
                        await T.glance(arguments[0] + '/weather?ms=120000&bg=' + arguments[2], false); await T.minimise();
                        await sleep(1500);
                        const b = T.bubbles();
                        const ring = b[1]?.querySelector('.glance-bubble-ring');
                        // Hold the arc still, at the same angle in every picture.
                        if (ring) { ring.style.animation = 'none'; ring.style.transform = 'rotate(100deg)';
                          for (const [k, v] of Object.entries(arguments[3] || {})) ring.style.setProperty(k, v); }
                        await sleep(300);
                        const rgba = css => { const c = InspectorUtils.colorToRGBA(css, document); return c && [c.r, c.g, c.b, c.a]; };
                        const circles = ring ? [...ring.querySelectorAll('circle')].map(c => { const s = getComputedStyle(c);
                          return {cls: c.getAttribute('class') || 'arc', css: s.stroke, rgba: rgba(s.stroke), width: s.strokeWidth}; }) : [];
                        const page = home.linkedBrowser.closest('.browserSidebarContainer').getBoundingClientRect();
                        return {loading: b.map(x => x.hasAttribute('loading')), circles, fill: getComputedStyle(b[1]).backgroundColor,
                                scheme: getComputedStyle(root).colorScheme, switched,
                                accent: getComputedStyle(b[1]).getPropertyValue('--zen-primary-color').trim(),
                                opacity: ring ? +getComputedStyle(ring).opacity * +getComputedStyle(b[1]).opacity : 0,
                                rects: b.map(x => { const q = x.getBoundingClientRect();
                                  return {x: q.left + mozInnerScreenX, y: q.top + mozInnerScreenY, w: q.width, h: q.height}; }),
                                page: {x: page.left + mozInnerScreenX, y: page.top + mozInnerScreenY}};''',
                           base, scheme, page, style)
                    b0, b1 = r['rects'][:2]
                    # Same crop in every picture and every version: the two bubbles (with room
                    # for a 14px gap between them) and a little of the page's text.
                    crop = (r['page']['x'], b0['y'] - 44, 330, 2 * b0['h'] + 14 + 84)
                    name = f'r2-3-arc-{a.label}-{theme}-{page}-page.png'
                    s.grab(a.out / name, crop=crop)
                    _half_size(a.out / name, a.out / name.replace('.png', '-1x.png'))
                    # Pixel check: the same place with the arc hidden; the pixels that change
                    # are the arc's, compared with the page colour.
                    hidden = a.out / f'.{name}.hidden.png'
                    js('''T.bubbles()[1].querySelector('.glance-bubble-ring').style.visibility = 'hidden'; await sleep(300); return true;''')
                    s.grab(hidden, crop=crop)
                    shown, bare = _read_png(a.out / name).astype(int), _read_png(hidden).astype(int)
                    hidden.unlink()
                    page_bg = tuple(int(BACKGROUNDS[page][0][i:i + 2], 16) for i in (1, 3, 5))
                    arc_px = shown[np.abs(shown - bare).sum(axis=2) > 24]
                    best = max((contrast(tuple(p), page_bg) for p in {tuple(p) for p in arc_px.tolist()}), default=None)
                    op = r['opacity']
                    eff = lambda c: tuple(c[i] * c[3] * op + page_bg[i] * (1 - c[3] * op) for i in range(3))
                    tones = [{'tone': c['cls'], 'colour': c['css'], 'width': c['width'], 'vs page': contrast(eff(c['rgba']), page_bg)}
                             for c in r['circles']]
                    entry = {'colour scheme (root)': r['scheme'], 'switched': r['switched'], 'loading': r['loading'],
                             'page': BACKGROUNDS[page][0], 'bubble fill': r['fill'], 'accent': r['accent'], 'arc opacity': op,
                             'arc': tones, 'stronger tone vs page': max(t['vs page'] for t in tones) if tones else None,
                             'best arc pixel vs page': best, 'arc pixels': len(arc_px)}
                    if len(r['circles']) == 2:
                        e, c = (r['circles'][0]['rgba'], r['circles'][1]['rgba'])
                        ratio = contrast(e, c)
                        entry['core vs edge'] = ratio
                        entry['worst plain page'] = round(ratio ** 0.5, 2)
                    results[name] = entry
                    print(name, json.dumps(entry), flush=True)
                    js('''for (const b of T.bubbles()) b.querySelector('.glance-bubble-close')?.click();
                        await sleep(600); for (const t of [...gBrowser.tabs]) if (t !== gBrowser.selectedTab && !t.hasAttribute('zen-empty-tab')) gBrowser.removeTab(t);
                        return true;''')
                    js('const t = gBrowser.selectedTab; if (!t.hasAttribute("zen-empty-tab")) { gBrowser.addTab("about:blank", {triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()}); gBrowser.removeTab(t); } await sleep(300); return true;')
        (a.out / f'{a.label}-contrast.json').write_text(json.dumps(results, indent=1))
    finally:
        srv.shutdown()


def _half_size(src, dest):
    """The same picture at real size (1 CSS pixel = 1 pixel), as on a normal screen."""
    import numpy as np, zlib, struct
    img = _read_png(src).astype('u2')
    h, w = img.shape[0] // 2 * 2, img.shape[1] // 2 * 2
    img = ((img[0:h:2, 0:w:2] + img[1:h:2, 0:w:2] + img[0:h:2, 1:w:2] + img[1:h:2, 1:w:2] + 2) // 4).astype('u1')
    h, w = img.shape[:2]
    raw = b''.join(b'\x00' + img[y].tobytes() for y in range(h))
    chunk = lambda tag, data: struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    Path(dest).write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0))
                           + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))


def _read_png(path):
    import numpy as np, zlib, struct
    data = Path(path).read_bytes()
    pos, idat, w = 8, b'', 0
    while pos < len(data):
        n, tag = struct.unpack('>I4s', data[pos:pos + 8])
        body = data[pos + 8:pos + 8 + n]
        if tag == b'IHDR':
            w, h = struct.unpack('>II', body[:8])
        elif tag == b'IDAT':
            idat += body
        pos += 12 + n
    raw = zlib.decompress(idat)
    rows = np.frombuffer(raw, dtype='u1').reshape(h, 1 + w * 3)
    assert (rows[:, 0] == 0).all(), 'zenshot writes unfiltered rows'
    return rows[:, 1:].reshape(h, w, 3)


if __name__ == '__main__':
    main()

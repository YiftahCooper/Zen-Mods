"""Pictures and contrast numbers for the loading arc round a bubble (Round 3, r2-3-arc).

Draws two bubbles (one loaded, one still loading) on the left edge of a page, in light
Zen and dark Zen, over a dark page, a light page and a mid-grey page, all at the same
crop. The arc is held still at the same angle in every picture so they compare.

For each case it prints, and saves to <out>/<label>-contrast.json:
- the colours the arc is drawn in (resolved from the live CSS), the page colour, and
  the WCAG contrast of each arc colour against the page and against each other;
- a pixel check: the highest contrast between any pixel of the drawn arc and the page.

Run (WSL; python3 without -I, because numpy is in the user site):

    python3 development/glance-bubbles/tools/arc_pictures.py --mod <glance-bubbles folder> \\
        --label today --out <folder>

ZENSHOT_DISPLAY picks the private screen (default 127.0.0.1:93). Uses only disposable
profiles (see development/tools/zenprobe.py).
"""
import argparse, http.server, json, os, re, socketserver, sys, threading, time
from pathlib import Path
from urllib.parse import parse_qs, urlparse

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / 'development' / 'tools'))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from zenshot import Screen  # noqa: E402
from readme_screenshots import PAGES, FONT, icon  # noqa: E402

W, H = 900, 560
BACKGROUNDS = {'dark': ('#1c1b22', '#fbfbfe'), 'light': ('#ffffff', '#222222'), 'grey': ('#808080', '#ffffff')}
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


def rgb(css):
    """'rgb(1, 2, 3)', 'rgba(...)' or 'color(srgb r g b / a)' -> (r, g, b, a) with 0-255 channels."""
    m = re.match(r'color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: / ([\d.]+))?\)', css)
    if m:
        r, g, b = (float(v) * 255 for v in m.groups()[:3])
        return (r, g, b, float(m.group(4) or 1))
    v = [float(x) for x in re.findall(r'[\d.]+', css)]
    return (v[0], v[1], v[2], v[3] if len(v) > 3 else 1)


def lum(c):
    ch = lambda v: v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    r, g, b = (ch(x / 255) for x in c[:3])
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a, b):
    a, b = lum(a), lum(b)
    return round((max(a, b) + 0.05) / (min(a, b) + 0.05), 2)


def over(c, bg):
    """c (with alpha) drawn over an opaque bg."""
    a = c[3]
    return tuple(c[i] * a + bg[i] * (1 - a) for i in range(3))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--mod', required=True, type=Path)
    ap.add_argument('--label', required=True)
    ap.add_argument('--out', required=True, type=Path)
    ap.add_argument('--pages', default='dark,light,grey')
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
    results = {}
    try:
        with Screen(size=(1100, 700), scale=2, display=display) as s, \
                s.zen('gb-arc-' + a.label, mods=[a.mod.resolve()], prefs={'zen.view.window.scheme': 1}) as z:
            z.ready()
            time.sleep(2)
            js = lambda body, *args: z.m.chrome(WRAP % body, *args)
            z.m.chrome(LIB)
            js(f'window.moveTo(0, 0); window.resizeTo({W}, {H}); await sleep(1000); return true;')
            for theme, scheme in (('light-zen', 1), ('dark-zen', 0)):
                for page in a.pages.split(','):
                    r = js('''Services.prefs.setIntPref('zen.view.window.scheme', arguments[1]); await sleep(800);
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
                        const circles = ring ? [...ring.querySelectorAll('circle')].map(c => { const s = getComputedStyle(c);
                          return {cls: c.getAttribute('class') || '', stroke: s.stroke, width: s.strokeWidth}; }) : [];
                        const bs = getComputedStyle(b[1]);
                        const page = home.linkedBrowser.closest('.browserSidebarContainer').getBoundingClientRect();
                        return {loading: b.map(x => x.hasAttribute('loading')), circles, fill: bs.backgroundColor,
                                dark: matchMedia('(prefers-color-scheme: dark)').matches,
                                rects: b.map(x => { const q = x.getBoundingClientRect();
                                  return {x: q.left + mozInnerScreenX, y: q.top + mozInnerScreenY, w: q.width, h: q.height}; }),
                                page: {x: page.left + mozInnerScreenX, y: page.top + mozInnerScreenY}};''',
                           base, scheme, page, style)
                    b0, b1 = r['rects'][:2]
                    # Same crop in every picture: the two bubbles and a little of the page's text.
                    crop = (r['page']['x'], b0['y'] - 44, 330, b1['y'] + b1['h'] - b0['y'] + 84)
                    name = f'r2-3-arc-{a.label}-{theme}-{page}-page.png'
                    s.grab(a.out / name, crop=crop)
                    _half_size(a.out / name, a.out / name.replace('.png', '-1x.png'))
                    # Pixel check: the pixels round the loading bubble that differ from the
                    # same place round the loaded one (the arc), against the page colour.
                    img = _read_png(a.out / name).astype(int)
                    sc = s.scale
                    page_bg = tuple(int(BACKGROUNDS[page][0][i:i + 2], 16) for i in (1, 3, 5))
                    dy = round((b1['y'] - b0['y']) * sc)
                    cx, cy = round((b1['x'] + b1['w'] / 2 - crop[0]) * sc), round((b1['y'] + b1['h'] / 2 - crop[1]) * sc)
                    # The held arc runs from below the bubble round to its left side; leave out
                    # the top, near the other bubble and its shadow.
                    half, top = round((b1['w'] / 2 + 9) * sc), round(10 * sc)
                    near = img[cy - top:cy + half, cx - half:cx + half]
                    ref = img[cy - dy - top:cy - dy + half, cx - half:cx + half]
                    yy, xx = np.mgrid[cy - top:cy + half, cx - half:cx + half]
                    outside = np.hypot(xx - cx, yy - cy) > (b1['w'] / 2 + 1.5) * sc   # beyond the bubble and its hairline
                    arc_px = near[(np.abs(near - ref).sum(axis=2) > 40) & outside]
                    best = max((contrast(tuple(p), page_bg) for p in {tuple(p) for p in arc_px.tolist()}), default=None)
                    fill = rgb(r['fill'])
                    tones = [{'class': c['cls'] or 'arc', 'colour': c['stroke'], 'width': c['width'],
                              'vs page': contrast(over(rgb(c['stroke']), page_bg), page_bg)} for c in r['circles']]
                    if len(tones) == 2:
                        tones.append({'core vs edge': contrast(over(rgb(r['circles'][1]['stroke']), page_bg),
                                                               over(rgb(r['circles'][0]['stroke']), page_bg))})
                    results[name] = {'zen dark (CSS)': r['dark'], 'loading': r['loading'], 'page': BACKGROUNDS[page][0],
                                     'bubble fill': r['fill'], 'arc': tones, 'best arc pixel vs page': best}
                    print(name, json.dumps(results[name]), flush=True)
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

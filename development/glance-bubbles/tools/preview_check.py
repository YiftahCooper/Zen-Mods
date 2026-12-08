"""Check that the Bubble Size preview in the settings matches a real bubble, pixel for pixel.

Runs a disposable Zen with Glance Bubbles on a private Xvfb screen (development/tools/
zenshot.py), minimises a Glance into a real bubble, opens the mod's settings in a tab, and
for each size (28, 44, 80), Zen theme (light, dark) and page (light #f4f4f5 like the
preview's left half, dark #1c1c1f like its right half) grabs the real bubble and the
preview bubble and compares them inside the bubble's circle. Then: a saved odd size (45,
which the slider's steps of 2 can't land on); a Space's text colour and a Space's dark
toolbar, set on the browser window's root style as Zen does, with nothing else changed;
and the settings page zoomed to 50%, 90%, 110% and 133% with sizes 80 and 44 (the preview
at the real bubble's screen size, and wholly inside its box). Last, Sine rebuilds its list
of mods while the settings are open (the open dialog leaves the page, still marked open):
the preview's observer on the browser window must go at once, and come back when the
settings are opened again.

Pass: within the circle no pixel differs by more than 24 (sum of R, G and B, out of 765).
On 2026-12-08 (Zen 1.25.1b) all 26 checks passed, worst pixel 6 (0.1.14 at 0e19478 kept
the observer after the rebuild). main's 0.1.13 preview
failed every pixel case (black ring and icon instead of Zen's toolbar colour, a half-pixel
offset, and 48 px instead of 44 at 110% zoom); 0.1.14 as first reviewed failed the four
later cases (46 px for 45, stale colours twice, clipped at 50%).

Run (WSL; numpy needed, so no -I):
    python3 development/glance-bubbles/tools/preview_check.py [--keep]
--keep saves the crops and an 8x side-by-side (real | preview | difference) per case in
.backup-scratch/gb-preview-check/. ZENSHOT_DISPLAY picks the screen (default 127.0.0.1:93).
"""
import http.server, math, os, socketserver, struct, sys, threading, time, zlib
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import numpy as np

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / 'development' / 'tools'))
from zenshot import Screen  # noqa: E402

OUT = REPO / '.backup-scratch' / 'gb-preview-check'
LIMIT = 24


class Pages(http.server.BaseHTTPRequestHandler):
    """/bg/<hex>: an empty page in that colour."""
    def log_message(self, *a):
        pass

    def do_GET(self):
        url = urlparse(self.path)
        colour = url.path.split('/')[-1]
        title = parse_qs(url.query).get('t', ['Page'])[0]
        self.send_response(200)
        self.send_header('Content-Type', 'text/html')
        self.end_headers()
        self.wfile.write(f'<!doctype html><title>{title}</title><body style="margin:0;background:#{colour};height:100vh">'.encode())


def load_png(path):
    data = Path(path).read_bytes()
    i, idat, w, h = 8, b'', 0, 0
    while i < len(data):
        n = struct.unpack('>I', data[i:i + 4])[0]
        tag, chunk = data[i + 4:i + 8], data[i + 8:i + 8 + n]
        i += 12 + n
        if tag == b'IHDR':
            w, h = struct.unpack('>II', chunk[:8])
        elif tag == b'IDAT':
            idat += chunk
    raw = np.frombuffer(zlib.decompress(idat), 'u1').reshape(h, w * 3 + 1)[:, 1:]
    return raw.reshape(h, w, 3).astype(int)


def save_png(path, a):
    a = a.astype('u1')
    h, w = a.shape[:2]
    raw = b''.join(b'\x00' + a[y].tobytes() for y in range(h))
    chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    Path(path).write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0))
                           + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))


def compare(a, b, size, keep_as=None):
    """Worst pixel difference inside the bubble (its circle plus 3 px for the hairline)."""
    h, w = a.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    mask = ((yy + 0.5 - h / 2) ** 2 + (xx + 0.5 - w / 2) ** 2) <= (size / 2 + 3) ** 2
    d = np.abs(a - b).sum(2) * mask
    if keep_as:
        big = lambda x: x.repeat(8, 0).repeat(8, 1)
        gap = np.full((h * 8, 6, 3), 255)
        save_png(keep_as, np.concatenate([big(a), gap, big(b), gap, big(np.clip(np.stack([d] * 3, 2) * 4, 0, 255))], 1))
    return int(d.max()), round(float(d[mask].mean()), 2)


WRAP = ('const args = arguments; return (async (arguments) => { const sleep = ms => new Promise(r => setTimeout(r, ms));'
        ' const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true;'
        ' await sleep(30); } return false; }; %s })(args);')
SETUP = '''
const base = arguments[0], SP = Services.scriptSecurityManager.getSystemPrincipal(), G = gZenGlanceManager;
window.moveTo(0, 0); window.resizeTo(1280, 800); await sleep(800);
const home = gBrowser.addTab(base + '/bg/f4f4f5?t=Home', {triggeringPrincipal: SP}); gBrowser.selectedTab = home;
await until(() => !home.hasAttribute('busy')); await sleep(500);
await G.openGlance({url: base + '/bg/ffffff?t=Glance', clientX: 400, clientY: 300, width: 40, height: 40, triggeringPrincipal: SP});
await until(() => !G._animating && !G.animatingOpen); await sleep(800);
await window.gGlanceBubbles.minimise(); await until(() => !window.gGlanceBubbles.busy); await sleep(800);
const prefs = gBrowser.addTrustedTab('about:preferences'); gBrowser.selectedTab = prefs; await sleep(2500);
const w = prefs.linkedBrowser.contentWindow, d = w.document;
w.gotoPref('paneSineMods'); await until(() => d.querySelector('.sineItem[mod-id="glance-bubbles"]'), 10000); await sleep(500);
d.querySelector('.sineItem[mod-id="glance-bubbles"] .sineItemConfigureButton').click(); await sleep(1000);
window.__check = {home, prefs};
return !!d.querySelector('.glance-bubbles-sample');'''
REAL = '''
const [base, scheme, size, page] = arguments, {home} = window.__check;
Services.prefs.setIntPref('zen.view.window.scheme', scheme); Services.prefs.setIntPref('glance.bubbles.bubble-size', size);
if (!home.linkedBrowser.currentURI.spec.includes(page)) {
  home.linkedBrowser.loadURI(Services.io.newURI(base + '/bg/' + page + '?t=Home'), {triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()});
  await sleep(800);
}
gBrowser.selectedTab = home; await sleep(1200);
const r = document.querySelector('.glance-bubble').getBoundingClientRect();
return [r.left + r.width / 2 + mozInnerScreenX, r.top + r.height / 2 + mozInnerScreenY, r.width];'''
PREVIEW = '''
const [base, half] = arguments, {prefs} = window.__check; gBrowser.selectedTab = prefs; await sleep(1200);
const w = prefs.linkedBrowser.contentWindow, o = prefs.linkedBrowser.getBoundingClientRect();
const r = w.document.querySelectorAll('.glance-bubbles-sample')[half].getBoundingClientRect();
const k = w.devicePixelRatio / devicePixelRatio;   // this page's zoom
return [(r.left + r.width / 2) * k + o.left + mozInnerScreenX, (r.top + r.height / 2) * k + o.top + mozInnerScreenY, r.width * k];'''
# A Space's theme, as Zen applies one: a property on the browser window's root style
# (ZenGradientGenerator sets --toolbox-textcolor and --toolbar-color-scheme there).
THEME = '''
const [base, name, value] = arguments, root = document.documentElement;
if (value === null) root.style.removeProperty(name); else root.style.setProperty(name, value);
await sleep(300); return true;'''
# Each zoom with the largest and the default size: the sample's size on screen, and
# whether it lies wholly inside the preview box (not clipped).
# Sine rebuilding its list of mods (SineAPI.manager.loadMods) while this mod's settings
# are open: Sine empties the list and the open dialog leaves the page still marked open.
# The drawing's observer on the browser window's root (the one whose filter includes
# zen-default-theme) must go at once, with no other event; opening the settings again
# must bring the drawing and its observer back. Counted through MutationObserver's
# prototype, restored afterwards.
REBUILD = r'''
const [base, modId, drawingSel, sliderSel] = arguments, {prefs} = window.__check;
gBrowser.selectedTab = prefs; await sleep(500);
const w = prefs.linkedBrowser.contentWindow, d = w.document, out = {};
const mine = new Set(), proto = MutationObserver.prototype, observe = proto.observe, disconnect = proto.disconnect;
proto.observe = function (target, options) {
  if (target === document.documentElement && options?.attributeFilter?.includes('zen-default-theme')) mine.add(this);
  return observe.call(this, target, options);
};
proto.disconnect = function () { mine.delete(this); return disconnect.call(this); };
try {
  const item = () => d.querySelector(`.sineItem[mod-id="${modId}"]`);
  d.querySelector('dialog[open]')?.close(); await sleep(500);
  item().querySelector('.sineItemConfigureButton').click(); await sleep(1200);
  out.open = mine.size;
  const dialog = item().querySelector('dialog');
  await SineAPI.manager.loadMods(); await sleep(600);
  out.detachedStillOpen = !dialog.isConnected && dialog.hasAttribute('open');
  out.afterRebuild = mine.size;
  await until(() => item()?.querySelector('.sineItemConfigureButton'), 10000); await sleep(500);
  item().querySelector('.sineItemConfigureButton').click(); await sleep(1200);
  out.reopened = mine.size;
  const drawing = d.querySelector(drawingSel);
  out.drawing = !!drawing && !drawing.hidden;
  out.sliders = d.querySelectorAll(sliderSel).length;
} finally { proto.observe = observe; proto.disconnect = disconnect; }
return out;'''
ZOOM = '''
const {prefs} = window.__check;
gBrowser.selectedTab = prefs; await sleep(1000);
const b = prefs.linkedBrowser, w = b.contentWindow, out = [];
for (const size of [80, 44]) {
  Services.prefs.setIntPref('glance.bubbles.bubble-size', size);
  for (const z of [0.5, 0.9, 1.1, 1.33, 1]) {
    b.fullZoom = z; await sleep(1200);
    const r = w.document.querySelector('.glance-bubbles-sample').getBoundingClientRect();
    const box = w.document.querySelector('.glance-bubbles-preview').getBoundingClientRect();
    const inside = r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5 && r.left >= box.left - 0.5 && r.right <= box.right + 0.5;
    out.push([size, z, +(r.width * w.devicePixelRatio / devicePixelRatio).toFixed(2), inside]);
  }
}
return out;'''


def main():
    keep = '--keep' in sys.argv
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), Pages)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{srv.server_address[1]}'
    OUT.mkdir(parents=True, exist_ok=True)
    failures = 0
    display = os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:93')
    try:
        with Screen(size=(1280, 800), display=display) as s, \
                s.zen('gb-preview-check', mods=[REPO / 'glance-bubbles'], prefs={'zen.view.window.scheme': 1}) as z:
            z.ready()
            time.sleep(2)
            js = lambda body, *a: z.m.chrome(WRAP % body, base, *a)
            assert js(SETUP), 'the preview did not appear in the settings'

            def crop(name, centre, half):
                path = OUT / f'{name}.png'
                # Half up, not Python's half to even: an odd size centres on .5 for both.
                s.grab(path, crop=(math.floor(centre[0] - half + 0.5), math.floor(centre[1] - half + 0.5), 2 * half, 2 * half))
                return load_png(path)

            def case(name, scheme, size, page, half_index):
                half = size // 2 + 14
                real = js(REAL, scheme, size, page)
                a = crop(f'real-{name}', real, half)
                prev = js(PREVIEW, half_index)
                b = crop(f'preview-{name}', prev, half)
                worst, mean = compare(a, b, size, OUT / f'compare-{name}.png' if keep else None)
                ok = worst <= LIMIT and abs(real[2] - prev[2]) < 0.05
                print(f'{"ok  " if ok else "FAIL"} {name}: real {real[2]} px, preview {prev[2]:.2f} px, '
                      f'worst pixel {worst}/765, mean {mean}', flush=True)
                return ok

            for scheme, theme in ((1, 'light'), (0, 'dark')):
                for size in (28, 44, 80):
                    for half_index, page in ((0, 'f4f4f5'), (1, '1c1c1f')):
                        failures += not case(f'{theme}-{size}-{page}', scheme, size, page, half_index)
            # A saved odd size: the slider moves in steps of 2, the preview shows 45.
            failures += not case('light-45-f4f4f5 (odd size)', 1, 45, 'f4f4f5', 0)
            # A Space's theme changes the toolbar text colour, then the colour scheme, while
            # the settings stay open; the preview must follow without a light/dark switch.
            # (The size is set first, so the theme is the only change the preview sees.)
            js("Services.prefs.setIntPref('glance.bubbles.bubble-size', 44); await sleep(800); return true;")
            js(THEME, '--toolbox-textcolor', 'rgba(190, 40, 70, 0.9)')
            failures += not case('light-44-f4f4f5 (Space text colour)', 1, 44, 'f4f4f5', 0)
            js(THEME, 'color-scheme', 'dark')
            failures += not case('light-44-1c1c1f (Space dark scheme)', 1, 44, '1c1c1f', 1)
            js(THEME, 'color-scheme', None)
            js(THEME, '--toolbox-textcolor', None)
            for size, zoom, width, inside in js(ZOOM):
                ok = abs(width - size) < 0.05 and inside
                failures += not ok
                print(f'{"ok  " if ok else "FAIL"} settings page at {zoom:.0%} zoom, size {size}: preview {width} px on screen, '
                      f'{"inside its box" if inside else "CLIPPED"}', flush=True)

            r = js(REBUILD, 'glance-bubbles', '.glance-bubbles-preview', '.glance-bubbles-size')
            ok = r == {'open': 1, 'detachedStillOpen': True, 'afterRebuild': 0, 'reopened': 1, 'drawing': True, 'sliders': 1}
            failures += not ok
            print(f'{"ok  " if ok else "FAIL"} Sine rebuilds its list with the settings open: the observer goes at once, and comes back on reopening: {r}', flush=True)
    finally:
        srv.shutdown()
        if not keep:
            for f in OUT.glob('*.png'):
                f.unlink()
    print('PASS' if not failures else f'{failures} FAILED')
    sys.exit(1 if failures else 0)


if __name__ == '__main__':
    main()

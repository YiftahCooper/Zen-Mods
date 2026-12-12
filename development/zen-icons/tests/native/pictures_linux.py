"""Add Your Own Picture check in a disposable Zen (Linux/WSL).

Starts Zen on a private Xvfb screen (development/tools/zenshot.py) with the built package
and a local test web server on 127.0.0.1, then checks the picker's three ways to add a
picture and removal:
- From a web address: saved under zen-icon-packs/Added Pictures/ as "<name> (<tag>).png",
  named from the address (after redirects), recorded in the profile's ledger, sent without
  cookies, HTTP logins or referrer, fetched exactly once (choosing it, showing it and
  restarting fetch nothing more); every picture is decoded and redrawn as a PNG, big ones
  shrunk to 512 pixels; a real AVIF (one of Zen's own wallpapers) and an icon file with
  three sizes work; 404, a web page, GIF, SVG, more than 5 MB (declared or streamed),
  more than 16 megapixels or 8192 pixels on a side are refused with a message and save
  nothing.
- Addresses: this computer and local networks are refused, also when a redirect leads
  there, before any request; a redirect to file: or data: is refused; an address with a
  user name and password is refused; a site that asks for an HTTP login gets none. The
  second check, on the address actually connected to, is called directly: a response from
  127.0.0.1 is refused before any of it is used, and through an HTTP proxy (the test
  server acting as one) a response is refused as unverified. With
  ZEN_ICONS_TEST_PUBLIC_URL set (needs the internet), a real public picture is also
  downloaded with every check on.
  Because the test server is on 127.0.0.1, the test sets ZEN_ICONS_TEST_DOWNLOAD_ORIGIN
  to its exact origin (the only exception the mod allows, and only from the environment).
- One task at a time: closing and reopening the picker during a slow download shows it
  busy and then its result; loading the mod a second time during a download stops it
  (the server sees the connection close) and saves nothing.
- From a file: through a stand-in file chooser (the real one is a separate window), and
  with the real GTK chooser opened and cancelled, the picker stays open; a file over 5 MB
  is refused.
- From the clipboard: Copy Image on a web page, then the Paste Picture button and Ctrl+V
  in the search box (real keys); ordinary text still pastes into the search box; with a
  picture and an address on the clipboard the search box gets the text; a copied picture
  over 32 MB is refused before it is read.
- Removal: right-click, Cancel keeps the file, Remove deletes it; a tab using it falls
  back; pictures in other packs, and files put in Added Pictures by hand, can't be
  removed here.
- The picture survives a restart and the mod being loaded twice.

Run (WSL; python3 without -I, numpy is in the user site), after npm run build:sine:

    ZENSHOT_DISPLAY=127.0.0.1:92 XDOTOOL=<path to xdotool> python3 \\
        development/zen-icons/tests/native/pictures_linux.py [package folder]

Prints one line per check and exits non-zero on any failure. Never touches any other
profile, and the web server listens on 127.0.0.1 only.
"""
import base64, http.server, os, re, shutil, socketserver, subprocess, sys, threading, time, zlib, struct
from pathlib import Path

REPO = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(REPO / 'development' / 'tools'))
sys.path.insert(0, str(REPO / 'development' / 'zen-icons' / 'scripts'))
import readme_screenshots as rs  # noqa: E402
import zenprobe  # noqa: E402
from zenshot import Screen, _env  # noqa: E402

PACKAGE = Path(sys.argv[1]) if len(sys.argv) > 1 else \
    REPO / 'development' / 'zen-icons' / 'dist' / 'sine' / 'zen-icons'
DISPLAY = os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:98')
XDOTOOL = Path(os.environ.get('XDOTOOL') or
               zenprobe._first(REPO / '.backup-scratch' / 'xdo' / 'root' / 'usr' / 'bin' / 'xdotool',
                               zenprobe.SHARED / 'xdo' / 'root' / 'usr' / 'bin' / 'xdotool'))
WORK = REPO / '.backup-scratch' / 'zen-icons-pictures'


def png(width, height, pixel):
    rows = b''.join(b'\x00' + b''.join(bytes(pixel(x, y)) for x in range(width)) for y in range(height))
    chunk = lambda tag, data: struct.pack('>I', len(data)) + tag + data + \
        struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(rows, 9)) + chunk(b'IEND', b''))


def disc(rgb):
    def pixel(x, y, n=96):
        d = ((x - n / 2 + .5) ** 2 + (y - n / 2 + .5) ** 2) ** .5
        return (*rgb, 255) if d < n * .42 else ((30, 30, 30, 255) if d < n * .47 else (0, 0, 0, 0))
    return png(96, 96, pixel)


def photo_bytes():
    import numpy as np
    w, h = 1600, 1000
    y, x = np.mgrid[0:h, 0:w]
    img = np.zeros((h, w, 4), 'u1')
    img[..., 0] = (x * 255 // w).astype('u1')
    img[..., 1] = (y * 255 // h).astype('u1')
    img[..., 2] = 160
    img[..., 3] = 255
    img[(abs(x - 800) < 300) & (abs(y - 500) < 300)] = (250, 250, 250, 255)
    raw = b''.join(b'\x00' + img[r].tobytes() for r in range(h))
    chunk = lambda tag, data: struct.pack('>I', len(data)) + tag + data + \
        struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(raw, 6)) + chunk(b'IEND', b''))


def blank_png(w, h):
    raw = (b'\x00' + b'\x00\x00\x00\xff' * w) * h
    chunk = lambda tag, data: struct.pack('>I', len(data)) + tag + data + \
        struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(raw, 1)) + chunk(b'IEND', b''))


def square(size, rgb):
    return png(size, size, lambda x, y: (*rgb, 255))


def bmp_entry(size, rgb):
    """A classic (BMP) icon entry: header, BGRA pixels bottom-up, then the AND mask."""
    header = struct.pack('<IiiHHIIiiII', 40, size, size * 2, 1, 32, 0, size * size * 4, 0, 0, 0, 0)
    return header + bytes([rgb[2], rgb[1], rgb[0], 255]) * (size * size) + b'\0' * (((size + 31) // 32) * 4 * size)


def ico(entries):
    """An icon file with several sizes: [(size, bytes)], PNG or BMP entries."""
    out, offset, data = struct.pack('<HHH', 0, 1, len(entries)), 6 + 16 * len(entries), b''
    for size, blob in entries:
        out += struct.pack('<BBBBHHII', size % 256, size % 256, 0, 0, 1, 32, len(blob), offset + len(data))
        data += blob
    return out + data


APPLE, PEAR, PLUM, FILE_PICTURE = disc((220, 50, 50)), disc((150, 200, 60)), disc((120, 60, 160)), disc((40, 120, 220))
WIDE = png(9000, 2, lambda x, y: (0, 0, 0, 255))
ICON = ico([(16, bmp_entry(16, (230, 30, 30))), (32, square(32, (30, 200, 30))), (48, square(48, (30, 60, 230)))])
FILES = {
    '/img/Red-Apple.png': ('image/png', APPLE),
    '/img/Pear.png': ('image/png', PEAR),
    '/img/Plum.png': ('image/png', PLUM),
    '/img/holiday-photo.png': ('image/png', None),
    '/img/wide.png': ('image/png', WIDE),
    '/img/huge.png': ('image/png', None),
    '/img/three-sizes.ico': ('image/x-icon', ICON),
    '/img/wallpaper.avif': ('image/avif', None),
    '/img/dancing.gif': ('image/gif', b'GIF89a\x01\x00\x01\x00\x80\x00\x00\x00\x00\x00\xff\xff\xff!\xf9\x04\x00\x00\x00\x00\x00,\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02D\x01\x00;'),
    '/img/logo.svg': ('image/svg+xml', b'<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'),
    '/page.html': ('text/html', b'<!doctype html><title>Not a picture</title><p>Hello'),
}
REQUESTS = []
TAG = re.compile(r' \([a-z2-9]{8}\)\.png$')
labels = lambda files: sorted(TAG.sub('', f) for f in files)


class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.0'

    def log_message(self, *a):
        pass

    def do_GET(self):
        path = self.path.split('?')[0]
        entry = {'path': path, 'full': self.path, 'host': self.headers.get('Host'), 'cookie': self.headers.get('Cookie'),
                 'auth': self.headers.get('Authorization'),
                 'referer': self.headers.get('Referer'), 'accept': self.headers.get('Accept')}
        REQUESTS.append(entry)
        port = self.server.server_address[1]
        redirects = {'/to-localhost': f'http://localhost:{port}/img/Plum.png?via=localhost',
                     '/to-ipv6': f'http://[::1]:{port}/img/Plum.png?via=ipv6',
                     '/to-private': f'http://192.168.1.1/img/Plum.png?via=private',
                     '/to-file': 'file:///etc/hostname',
                     '/to-data': 'data:image/png;base64,' + base64.b64encode(APPLE).decode()}
        if path in redirects:
            self.send_response(302)
            self.send_header('Location', redirects[path])
            self.end_headers()
            return
        if path.startswith('/secret/'):
            if self.headers.get('Authorization') == 'Basic ' + base64.b64encode(b'tester:letmein').decode():
                self.send_response(200)
                self.send_header('Content-Type', 'text/html' if path.endswith('.html') else 'image/png')
                self.end_headers()
                self.wfile.write(b'<title>logged in</title>ok' if path.endswith('.html') else APPLE)
            else:
                self.send_response(401)
                self.send_header('WWW-Authenticate', 'Basic realm="pictures"')
                self.send_header('Content-Type', 'text/html')
                self.end_headers()
                self.wfile.write(b'<title>login needed</title>')
            return
        if path == '/slow-ok.png':
            self.send_response(200)
            self.send_header('Content-Type', 'image/png')
            self.send_header('Content-Length', str(len(PLUM)))
            self.end_headers()
            # Keep the request in flight until the reopened picker has been inspected.
            self.server.resume_download.wait(timeout=18)
            self.wfile.write(PLUM)
            return
        if path == '/slow.png':
            self.send_response(200)
            self.send_header('Content-Type', 'image/png')
            self.send_header('Content-Length', str(1024 * 1024))
            self.end_headers()
            start = time.time()
            try:
                self.wfile.write(APPLE[:64])
                while time.time() - start < 30:
                    time.sleep(0.2)
                    self.wfile.write(b'\0' * 16)
                    self.wfile.flush()
                entry['slow'] = 'finished'
            except OSError:
                entry['slow'] = 'hung-up'
            return
        if path == '/set-cookie':
            self.send_response(200)
            self.send_header('Set-Cookie', 'secret=yes; Path=/; SameSite=Lax')
            self.send_header('Content-Type', 'text/html')
            self.end_headers()
            self.wfile.write(b'<title>cookie set</title>ok')
            return
        if path == '/plum-page':
            self.send_response(200)
            self.send_header('Content-Type', 'text/html')
            self.end_headers()
            self.wfile.write(b'<title>Plum</title><body style="margin:0"><img id=p src="/img/Plum.png" width=96 height=96>')
            return
        if path == '/go':
            self.send_response(302)
            self.send_header('Location', '/img/Pear.png')
            self.end_headers()
            return
        if path == '/big-declared.png':
            self.send_response(200)
            self.send_header('Content-Type', 'image/png')
            self.send_header('Content-Length', str(6 * 1024 * 1024))
            self.end_headers()
            try:
                self.wfile.write(APPLE[:64])
            except OSError:
                pass
            return
        if path == '/big-stream.png':
            self.send_response(200)
            self.send_header('Content-Type', 'image/png')
            self.end_headers()
            sent = 0
            try:
                self.wfile.write(APPLE[:64])
                while sent < 1024 * 1024 * 1024:
                    self.wfile.write(b'\0' * 65536)
                    sent += 65536
                REQUESTS[-1]['streamed'] = 'all'
            except OSError:
                REQUESTS[-1]['streamed'] = sent
            return
        if path not in FILES:
            self.send_response(404)
            self.end_headers()
            return
        kind, data = FILES[path]
        self.send_response(200)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)


LIB = r'''
const T = window.__ziShots;
const {sleep, until} = T;
T.packDir = PathUtils.join(PathUtils.profileDir, 'zen-icon-packs', 'Added Pictures');
T.added = async () => (await IOUtils.exists(T.packDir))
  ? (await IOUtils.getChildren(T.packDir)).map(p => PathUtils.filename(p)).sort() : [];
T.section = () => T.root()?.querySelector('.zen-icons-add-section');
T.action = label => [...T.root().querySelectorAll('.zen-icons-add-action')].find(b => b.textContent === label);
T.result = () => { const s = T.root()?.querySelector('.zen-icons-add-status');
  return {status: s?.textContent ?? null, state: s?.dataset.state ?? null,
          active: T.root()?.querySelector('.zen-icons-result[zen-icons-active]')?.dataset.iconId ?? null,
          picker: T.picker().state}; };
T.idle = async () => { await sleep(150);
  await until(() => !T.root() || !T.root().querySelector('.zen-icons-add-action:disabled'), 30000); await sleep(400); };
T.openPicker = async () => { await T.closeMenus();
  await T.viaMenu(T.tab, 'tabContextMenu', 'context_zen-edit-tab-icon');
  if (T.section()?.hidden) T.root().querySelector('.zen-icons-add-button').click();
  await sleep(200); return T.picker().state; };
T.download = async url => { const input = T.root().querySelector('.zen-icons-add-address-input');
  input.value = url; T.action('Download').click(); await T.idle();
  return {...T.result(), files: await T.added()}; };
T.size = async name => { const bytes = await IOUtils.read(PathUtils.join(T.packDir, name));
  const url = URL.createObjectURL(new Blob([bytes])); const img = new Image(); img.src = url;
  await img.decode(); URL.revokeObjectURL(url); return [img.naturalWidth, img.naturalHeight, bytes.length]; };
T.button = id => [...T.root().querySelectorAll('.zen-icons-result')].find(b => b.dataset.iconId === id);
T.fileOf = async label => (await T.added()).find(f => f.replace(/ \([a-z2-9]{8}\)\.png$/, '') === label) ?? null;
T.idOf = async label => { const f = await T.fileOf(label); return f ? 'custom:Added%20Pictures:' + encodeURIComponent(f) : null; };
T.ledger = async () => { const p = PathUtils.join(PathUtils.profileDir, 'zen-icons-added-pictures.json');
  return (await IOUtils.exists(p)) ? JSON.parse(await IOUtils.readUTF8(p)) : null; };
// The stored picture: its size, its centre pixel, and whether it is a PNG.
T.pixel = async name => { const bytes = await IOUtils.read(PathUtils.join(T.packDir, name));
  const url = URL.createObjectURL(new Blob([bytes], {type: 'image/png'})); const img = new Image(); img.src = url;
  await img.decode(); const c = document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
  const d = x.getImageData(c.width >> 1, c.height >> 1, 1, 1).data; URL.revokeObjectURL(url);
  return {w: c.width, h: c.height, rgba: [...d], png: bytes[0] === 0x89 && bytes[1] === 0x50, size: bytes.length}; };
return true;
'''


def main():
    if not (PACKAGE / 'theme.json').exists():
        sys.exit('Build the package first: npm run build:sine')
    shutil.rmtree(WORK, ignore_errors=True)
    WORK.mkdir(parents=True)
    FILES['/img/holiday-photo.png'] = ('image/png', photo_bytes())
    FILES['/img/huge.png'] = ('image/png', blank_png(4200, 4200))
    chosen = WORK / 'Blue Marble.png'
    chosen.write_bytes(FILE_PICTURE)
    (WORK / 'plum.png').write_bytes(PLUM)
    import numpy as np
    noise = np.random.default_rng(7).integers(0, 256, (3000, 3000, 4), dtype='u1')
    noise[..., 3] = 255
    raw = b''.join(b'\x00' + noise[r].tobytes() for r in range(3000))
    chunk = lambda tag, data: struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    (WORK / 'noise.png').write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 3000, 3000, 8, 6, 0, 0, 0))
                                     + chunk(b'IDAT', zlib.compress(raw, 1)) + chunk(b'IEND', b''))

    env = _env(DISPLAY)
    lib = XDOTOOL.parents[1] / 'lib' / 'x86_64-linux-gnu'
    if lib.exists():
        env['LD_LIBRARY_PATH'] = f'{lib}:{env.get("LD_LIBRARY_PATH", "")}'
    failures = []

    def check(name, ok, detail=''):
        print(('ok    ' if ok else 'FAIL  ') + name + (f'  ({detail})' if detail and not ok else ''), flush=True)
        if not ok:
            failures.append(name)

    server = socketserver.ThreadingTCPServer(('127.0.0.1', 0), Handler)
    server.resume_download = threading.Event()
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{server.server_address[1]}'
    # The one exception to "public websites only", for this test server; read by Zen at start.
    os.environ['ZEN_ICONS_TEST_DOWNLOAD_ORIGIN'] = base
    requests_for = lambda path: [r for r in REQUESTS if r['path'] == path]
    profile = None
    try:
        with Screen(size=(1280, 800), scale=1, display=DISPLAY) as s:
            with s.zen('zen-icons-pictures', mods=[PACKAGE], prefs=rs.PREFS) as z:
                profile = z.profile
                z.ready()
                z.m.sock.settimeout(300)
                z.m.command('WebDriver:SetTimeouts', {'script': 200000})
                js = lambda body, *a: z.m.chrome(rs.WRAP % body, *a)
                z.m.chrome(rs.LIB)
                z.m.chrome(LIB)
                s.fit(z)

                def xdo(*args, pause=0.3):
                    subprocess.run([str(XDOTOOL), *args], env=env, check=True)
                    time.sleep(pause)

                # A cookie for the test site, set the normal way, to prove downloads don't send it.
                js('''const SP = Services.scriptSecurityManager.getSystemPrincipal();
                  gNavToolbox.style.width = '300px';
                  T.tab = gBrowser.addTab(arguments[0] + '/set-cookie', {triggeringPrincipal: SP});
                  gBrowser.selectedTab = T.tab;
                  await until(() => T.tab.label === 'cookie set', 10000);
                  T.tab.linkedBrowser.loadURI(Services.io.newURI(arguments[0] + '/page.html'), {triggeringPrincipal: SP});
                  await until(() => T.tab.label === 'Not a picture', 10000); await sleep(300); return true;''', base)
                check('the test site has a cookie (sent with a normal page load)',
                      requests_for('/page.html')[-1]['cookie'] == 'secret=yes', requests_for('/page.html'))
                REQUESTS.clear()

                state = js('return await T.openPicker();')
                section = js('''const b = T.root().querySelector('.zen-icons-add-button');
                  return {open: !T.section().hidden, expanded: b.getAttribute('aria-expanded'), label: b.getAttribute('aria-label'),
                          order: [...T.root().querySelector('.zen-icons-toolbar').children].map(e => e.className)};''')
                check('the tab picker opens with an Add Your Own Picture button that opens its section',
                      state == 'open' and section['open'] and section['expanded'] == 'true'
                      and section['label'] == 'Add Your Own Picture', section)

                # 1. From a web address.
                r = js('return await T.download(arguments[0]);', base + '/img/Red-Apple.png?size=96')
                check('a web address is downloaded and saved as Added Pictures/Red-Apple (<tag>).png',
                      labels(r['files']) == ['Red-Apple'] and TAG.search(r['files'][0]) and r['state'] == 'done', r)
                apple_id = js('return await T.idOf("Red-Apple");')
                check('the new picture is highlighted, so Enter chooses it', r['active'] == apple_id, r)
                ledger = js('return await T.ledger();')
                entry = (ledger or {}).get('pictures', {}).get(r['files'][0] if r['files'] else '', {})
                check('the ledger in the profile records it, with its name, size and SHA-256',
                      entry.get('label') == 'Red-Apple' and re.fullmatch('[0-9a-f]{64}', entry.get('sha256', '')), ledger)
                px = js('return await T.pixel(arguments[0]);', r['files'][0] if r['files'] else '')
                check('a small picture is redrawn as a PNG of the same size and colours',
                      px['png'] and [px['w'], px['h']] == [96, 96] and abs(px['rgba'][0] - 220) < 4
                      and abs(px['rgba'][1] - 50) < 4, px)
                req = requests_for('/img/Red-Apple.png')
                check('the download sent no cookie and no referrer',
                      len(req) == 1 and req[0]['cookie'] is None and req[0]['referer'] is None, req)
                check('the category Added Pictures shows it',
                      js('''return [...T.root().querySelectorAll('.zen-icons-group-header')].some(h => h.textContent.endsWith('Added Pictures (1)'));'''))
                js('''T.button(arguments[0]).click(); await sleep(800); return true;''', apple_id)
                icon = js('''const img = T.tab.querySelector('.tab-icon-image');
                  return {value: String(T.tab.zenStaticIcon || ''), src: img?.src, loaded: img?.naturalWidth > 0};''')
                check('choosing it sets the tab icon to the local copy, and it shows',
                      icon['value'].startswith('chrome://zen-icons-custom/content/Added%20Pictures/Red-Apple%20(')
                      and icon['loaded'], icon)
                time.sleep(1)
                check('choosing and showing it fetched nothing more', len(requests_for('/img/Red-Apple.png')) == 1)

                r = js('return await T.download(arguments[0]);', base + '/go')
                check('a redirect is followed and the name comes from the final address',
                      'Pear' in labels(r['files']) and len(requests_for('/go')) == 1, r)
                r = js('return await T.download(arguments[0]);', base + '/img/holiday-photo.png')
                size = js('return await T.size(await T.fileOf("holiday-photo"));')
                check('a 1600 x 1000 picture is shrunk to 512 x 320', 'holiday-photo' in labels(r['files'])
                      and size[:2] == [512, 320], size)

                # A real AVIF (one of Zen's own new-tab wallpapers) and an icon file with three sizes.
                avif = js('''const r = await fetch('chrome://newtab/content/data/content/assets/wallpapers/light-color.avif');
                  const b = new Uint8Array(await r.arrayBuffer()); let s = ''; for (const x of b) s += String.fromCharCode(x);
                  return btoa(s);''')
                FILES['/img/wallpaper.avif'] = ('image/avif', base64.b64decode(avif))
                r = js('return await T.download(arguments[0]);', base + '/img/wallpaper.avif')
                px = js('return await T.pixel(await T.fileOf("wallpaper"));') if 'wallpaper' in labels(r['files']) else None
                check('a real AVIF picture is decoded and saved as a PNG',
                      r['state'] == 'done' and px and px['png'] and max(px['w'], px['h']) <= 512 and px['rgba'][3] == 255,
                      {'r': r, 'px': px, 'avif bytes': len(FILES['/img/wallpaper.avif'][1])})
                print(f'      (AVIF {len(FILES["/img/wallpaper.avif"][1])} bytes, saved as {px and [px["w"], px["h"]]})', flush=True)
                r = js('return await T.download(arguments[0]);', base + '/img/three-sizes.ico')
                px = js('return await T.pixel(await T.fileOf("three-sizes"));') if 'three-sizes' in labels(r['files']) else None
                check('an icon file with three sizes (16 BMP, 32 and 48 PNG) is saved as one PNG of one of them',
                      r['state'] == 'done' and px and px['png'] and [px['w'], px['h']] in ([16, 16], [32, 32], [48, 48]), {'r': r, 'px': px})
                print(f'      (the icon file gave {px and [px["w"], px["h"]]} with centre colour {px and px["rgba"]})', flush=True)

                before = r['files']
                for path, words, name in [
                        ('/missing.png', 'error (404)', '404'), ('/page.html', "isn't a picture", 'a web page'),
                        ('/img/dancing.gif', "GIF pictures aren't supported", 'a GIF'),
                        ('/img/logo.svg', "SVG pictures aren't supported", 'an SVG'),
                        ('/big-declared.png', 'larger than 5 MB', 'declared over 5 MB'),
                        ('/big-stream.png', 'larger than 5 MB', 'streamed over 5 MB'),
                        ('/img/wide.png', 'too large', '9000 pixels wide'),
                        ('/img/huge.png', 'too large', '4200 x 4200 (17.6 megapixels)')]:
                    r = js('return await T.download(arguments[0]);', base + path)
                    check(f'refused with a message, nothing saved: {name}',
                          words in (r['status'] or '') and r['state'] == 'error' and r['files'] == before, r)
                streamed = requests_for('/big-stream.png')[-1].get('streamed')
                check('the client hung up on an endless over-size stream (well before 1 GB)',
                      isinstance(streamed, int) and streamed < 512 * 1024 * 1024, streamed)
                print(f'      (the server had sent {streamed // (1024 * 1024) if isinstance(streamed, int) else streamed} MB when the client hung up)', flush=True)
                r = js('return await T.download("ftp://example.com/a.png");')
                check('a non-web address is refused without a request', 'https://' in r['status'] and r['state'] == 'error', r)

                # Addresses on this computer or a local network, directly or through a redirect.
                port = server.server_address[1]
                for address, words, name in [
                        (f'http://localhost:{port}/img/Plum.png?via=direct-localhost', 'local network', 'localhost'),
                        (f'http://127.0.0.2:{port}/img/Plum.png?via=direct-127', 'local network', 'another 127.x address'),
                        (f'http://user:secret@127.0.0.1:{port}/img/Plum.png?via=credentials', 'user name or password',
                         'an address with a user name and password'),
                        (base + '/to-localhost', 'local network', 'a redirect to localhost'),
                        (base + '/to-ipv6', 'local network', 'a redirect to [::1]'),
                        (base + '/to-private', 'local network', 'a redirect to 192.168.1.1'),
                        (base + '/to-file', "doesn't follow", 'a redirect to file:'),
                        (base + '/to-data', "doesn't follow", 'a redirect to data:')]:
                    r = js('return await T.download(arguments[0]);', address)
                    check(f'refused with a message, nothing saved: {name}',
                          words in (r['status'] or '') and r['state'] == 'error' and r['files'] == before, r)
                sneaked = [q['full'] for q in REQUESTS if 'via=' in q['full']]
                check('no request reached a refused address', sneaked == [], sneaked)

                # The second check, on the address actually connected to, when the response starts.
                # The transport is called directly (no test allowance), so the earlier name check
                # can't stop it first: the request reaches 127.0.0.1, and its response is refused
                # before any of it is used. A proxy hides the address, so the response is refused too.
                peer_js = '''const {channelTransport} = ChromeUtils.importESModule(
                    'chrome://sine/content/zen-icons-local/modules/src/zen-icons-sine/picture-network.mjs');
                  const got = {start: null, data: 0};
                  try {
                    await channelTransport({})(new URL(arguments[0]), {signal: new AbortController().signal,
                      onStart: s => { got.start = s; }, onData: c => { got.data += c.length; }});
                    return {code: null, got};
                  } catch (e) { return {code: e.code ?? String(e), got}; }'''
                r = js(peer_js, base + '/img/Plum.png?peer=direct')
                check('the address connected to is checked when the response starts: 127.0.0.1 is refused, nothing used',
                      r['code'] == 'blocked-address' and r['got'] == {'start': None, 'data': 0}
                      and any('peer=direct' in q['full'] for q in REQUESTS), r)
                js('''for (const [k, v] of [['network.proxy.type', 1], ['network.proxy.http_port', arguments[0]]])
                    Services.prefs.setIntPref(k, v);
                  Services.prefs.setStringPref('network.proxy.http', '127.0.0.1');
                  Services.prefs.setStringPref('network.proxy.no_proxies_on', '');
                  Services.prefs.setBoolPref('network.proxy.allow_hijacking_localhost', true);
                  return true;''', port)
                r = js(peer_js, 'http://example.com/img/Plum.png?peer=proxy')
                js('''for (const k of ['network.proxy.type', 'network.proxy.http_port', 'network.proxy.http',
                    'network.proxy.no_proxies_on', 'network.proxy.allow_hijacking_localhost']) Services.prefs.clearUserPref(k);
                  return true;''')
                check('through a proxy the address can\'t be checked, so the response is refused ("unverified")',
                      r['code'] == 'unverified' and r['got'] == {'start': None, 'data': 0}
                      and any(q['full'].startswith('http://example.com/') for q in REQUESTS), r)

                # Optional, needs the internet: a real public picture downloads with all the checks on
                # (no test allowance), so the connected address is known and public.
                public_url = os.environ.get('ZEN_ICONS_TEST_PUBLIC_URL')
                if public_url:
                    r = js('return await T.download(arguments[0]);', public_url)
                    check('a real public picture downloads with every check on (ZEN_ICONS_TEST_PUBLIC_URL)',
                          r['state'] != 'error' and len(r['files']) == len(before) + 1, r)
                    before = r['files']

                # A site that asks for an HTTP login: Zen has the login saved, the download sends none.
                js('''const am = Cc['@mozilla.org/network/http-auth-manager;1'].getService(Ci.nsIHttpAuthManager);
                  am.setAuthIdentity('http', '127.0.0.1', arguments[0], 'basic', 'pictures', '', '', 'tester', 'letmein');
                  // The same context as the download, but allowed to use logins: it sends the saved one.
                  const r = await fetch(arguments[1] + '/secret/page.html', {credentials: 'include', cache: 'no-store'});
                  T.loginStatus = r.status; return true;''', port, base)
                check('setup: a request that may use logins sends the saved HTTP login',
                      any(q['auth'] for q in requests_for('/secret/page.html')), requests_for('/secret/page.html'))
                windows = js('return [...Services.wm.getEnumerator(null)].length;')
                r = js('return await T.download(arguments[0]);', base + '/secret/pic.png')
                pic = requests_for('/secret/pic.png')
                check('a download sends no HTTP login and asks for none: the site answers 401, nothing saved',
                      '(401)' in (r['status'] or '') and r['files'] == before and pic and all(q['auth'] is None for q in pic)
                      and js('return [...Services.wm.getEnumerator(null)].length;') == windows, {'r': r, 'requests': pic})

                # 2. From a file: a stand-in chooser (the real chooser is a separate window).
                js('''const registrar = Components.manager.QueryInterface(Ci.nsIComponentRegistrar);
                  const contract = '@mozilla.org/filepicker;1';
                  T.realPickerCID = registrar.contractIDToCID(contract);
                  T.fakeCID = Components.ID('{5b0d2d7e-3b9b-4c55-9b57-2f6e3bf0e2a1}');
                  const path = arguments[0];
                  const fake = {
                    QueryInterface: ChromeUtils.generateQI(['nsIFilePicker']),
                    init(bc, title, mode) { T.fakeTitle = title; }, appendFilter(title, filter) { (T.fakeFilters ??= []).push(filter); },
                    appendFilters() {}, get file() { const f = Cc['@mozilla.org/file/local;1'].createInstance(Ci.nsIFile); f.initWithPath(T.fakePath ?? path); return f; },
                    open(cb) { setTimeout(() => cb.done(Ci.nsIFilePicker.returnOK), 50); },
                  };
                  T.fakeFactory = {createInstance: iid => fake.QueryInterface(iid)};
                  registrar.registerFactory(T.fakeCID, 'fake file picker', contract, T.fakeFactory);
                  return true;''', str(chosen))
                js('T.action("From a File…").click(); await T.idle(); return true;')
                r = js('return {...T.result(), files: await T.added(), title: T.fakeTitle, filters: T.fakeFilters};')
                marble_id = js('return await T.idOf("Blue Marble");')
                check('From a File… copies the chosen file in, named after it',
                      'Blue Marble' in labels(r['files']) and r['active'] == marble_id, r)
                big_file = WORK / 'Big Photo.png'
                big_file.write_bytes(APPLE + b'\0' * (6 * 1024 * 1024))
                js('T.fakePath = arguments[0]; T.action("From a File…").click(); await T.idle(); T.fakePath = null; return true;', str(big_file))
                r = js('return {...T.result(), files: await T.added()};')
                check('From a File… refuses a file over 5 MB', 'larger than 5 MB' in (r['status'] or '')
                      and 'Big Photo' not in labels(r['files']), r)
                js('''const registrar = Components.manager.QueryInterface(Ci.nsIComponentRegistrar);
                  registrar.unregisterFactory(T.fakeCID, T.fakeFactory);
                  registrar.registerFactory(T.realPickerCID, '', '@mozilla.org/filepicker;1', null); return true;''')

                # The real GTK chooser closes the picker (it takes focus); the picker then
                # reopens on the same tab with the outcome.
                second = WORK / 'Green Leaf.png'
                second.write_bytes(PEAR)
                js('Services.prefs.setBoolPref("ui.popup.disable_autohide", false); return true;')

                def real_chooser(path=None):
                    js('T.action("From a File…").click(); await sleep(2500); return true;')
                    found = subprocess.run([str(XDOTOOL), 'search', '--name', 'Add a Picture'], env=env,
                                           capture_output=True, text=True).stdout.split()
                    during = js('return T.picker().state;')
                    if found:
                        xdo('windowfocus', '--sync', found[-1], pause=0.5)
                        if path:
                            xdo('key', 'ctrl+l', pause=0.5)
                            xdo('type', '--delay', '20', str(path), pause=0.5)
                            xdo('key', 'Return', pause=2.5)
                        else:
                            xdo('key', 'Escape', pause=2.5)
                    r = js('await until(() => T.picker().state === "open", 5000); await T.idle(); return {...T.result(), files: await T.added()};')
                    return bool(found), during, r

                found, during, r = real_chooser()
                check('the real file chooser opens ("Add a Picture")', found)
                check('cancelling the real chooser brings the picker back, nothing added',
                      r['picker'] == 'open' and r['status'] == 'Right-click a picture you added to remove it.'
                      and 'Green Leaf' not in labels(r['files']), {'during': during, **r})
                found, during, r = real_chooser(second)
                leaf_id = js('return await T.idOf("Green Leaf");')
                check('choosing a file in the real chooser adds it and reopens the picker with it highlighted',
                      found and 'Green Leaf' in labels(r['files']) and r['picker'] == 'open' and r['state'] == 'done'
                      and leaf_id and r['active'] == leaf_id, {'during': during, **r})
                print(f'      (picker state while the chooser was open: {during})', flush=True)
                js('Services.prefs.setBoolPref("ui.popup.disable_autohide", true); await T.closeMenus(); await T.openPicker(); return true;')

                # 3. From the clipboard: Copy Image on a web page, then Paste Picture and Ctrl+V.
                def copy_image():
                    js('''await T.closeMenus(); const SP = Services.scriptSecurityManager.getSystemPrincipal();
                      T.page ??= gBrowser.addTab(arguments[0] + '/plum-page', {triggeringPrincipal: SP});
                      gBrowser.selectedTab = T.page; await until(() => T.page.label === 'Plum', 10000); await sleep(700);
                      return true;''', base)
                    box = js('''const b = T.page.linkedBrowser.getBoundingClientRect();
                      return [Math.round(mozInnerScreenX + b.left + 48), Math.round(mozInnerScreenY + b.top + 48)];''')
                    xdo('mousemove', str(box[0]), str(box[1]))
                    xdo('click', '3', pause=1.0)
                    copied = js('''const m = document.getElementById('contentAreaContextMenu');
                      const item = document.getElementById('context-copyimage-contents');
                      if (m.state !== 'open' || item.hidden) { m.hidePopup?.(); return false; }
                      m.activateItem(item); await sleep(600); return true;''')
                    js('gBrowser.selectedTab = T.tab; await sleep(400); return true;')
                    return copied
                copied = copy_image()
                check('Copy Image on a web page works on this screen (setup)', copied)
                n_plum = len(requests_for('/img/Plum.png'))
                js('await T.openPicker(); T.action("Paste Picture").click(); await T.idle(); return true;')
                r = js('return {...T.result(), files: await T.added()};')
                pasted = [f for f in r['files'] if f.startswith('Pasted ')]
                check('Paste Picture adds the copied picture as "Pasted <date time>.png"',
                      len(pasted) == 1 and r['state'] == 'done' and (r['active'] or '').endswith('.png'), r)
                check('pasting fetched nothing from the site', len(requests_for('/img/Plum.png')) == n_plum)
                if pasted:
                    size = js('return await T.size(arguments[0]);', pasted[0])
                    check('the pasted picture has the copied size', size[:2] == [96, 96], size)

                time.sleep(1.1)  # a new second, so the next paste gets a new name
                js('T.root().querySelector(".zen-icons-search").focus(); return true;')
                xdo('key', 'ctrl+v', pause=0.3)
                r = js('await T.idle(); return {...T.result(), files: await T.added(), search: T.root().querySelector(".zen-icons-search").value};')
                check('Ctrl+V in the search box adds a copied picture (real keys)',
                      len([f for f in r['files'] if f.startswith('Pasted ')]) == 2 and r['search'] == '', r)
                # A picture and an address together on the clipboard (Copy Image puts both on
                # some systems): in the search box, Ctrl+V pastes the text.
                js('''const bytes = await IOUtils.read(arguments[0]);
                  const image = Cc['@mozilla.org/image/tools;1'].getService(Ci.imgITools).decodeImageFromArrayBuffer(bytes.buffer, 'image/png');
                  const trans = Cc['@mozilla.org/widget/transferable;1'].createInstance(Ci.nsITransferable); trans.init(null);
                  trans.addDataFlavor('application/x-moz-nativeimage'); trans.setTransferData('application/x-moz-nativeimage', image);
                  const text = Cc['@mozilla.org/supports-string;1'].createInstance(Ci.nsISupportsString); text.data = arguments[1];
                  trans.addDataFlavor('text/plain'); trans.setTransferData('text/plain', text);
                  Services.clipboard.setData(trans, null, Services.clipboard.kGlobalClipboard);
                  const box = T.root().querySelector('.zen-icons-search'); box.value = ''; box.focus(); return true;''', str(WORK / 'plum.png'), base + '/img/Plum.png')
                files_before = js('return await T.added();')
                xdo('key', 'ctrl+v', pause=0.8)
                r = js('await T.idle(); return {files: await T.added(), search: T.root().querySelector(".zen-icons-search").value};')
                check('with a picture and an address on the clipboard, Ctrl+V in the search box pastes the address',
                      r['search'] == base + '/img/Plum.png' and r['files'] == files_before, r)
                js('''const box = T.root().querySelector('.zen-icons-search'); box.value = '';
                  box.dispatchEvent(new Event('input', {bubbles: true})); await T.settle(); return true;''')
                # A copied picture of more than 32 MB is refused before it is read.
                js('''const bytes = await IOUtils.read(arguments[0]);
                  const image = Cc['@mozilla.org/image/tools;1'].getService(Ci.imgITools).decodeImageFromArrayBuffer(bytes.buffer, 'image/png');
                  const trans = Cc['@mozilla.org/widget/transferable;1'].createInstance(Ci.nsITransferable); trans.init(null);
                  trans.addDataFlavor('application/x-moz-nativeimage'); trans.setTransferData('application/x-moz-nativeimage', image);
                  Services.clipboard.setData(trans, null, Services.clipboard.kGlobalClipboard); return true;''', str(WORK / 'noise.png'))
                files_before = js('return await T.added();')
                r = js('T.action("Paste Picture").click(); await T.idle(); return {...T.result(), files: await T.added()};')
                check('a copied picture over 32 MB is refused', 'larger than 32 MB' in (r['status'] or '')
                      and r['files'] == files_before, r)
                js('''Cc['@mozilla.org/widget/clipboardhelper;1'].getService(Ci.nsIClipboardHelper).copyString('red apple');
                  T.root().querySelector('.zen-icons-search').focus(); return true;''')
                files_before = js('return await T.added();')
                xdo('key', 'ctrl+v', pause=0.8)
                r = js('return {files: await T.added(), search: T.root().querySelector(".zen-icons-search").value};')
                check('Ctrl+V with ordinary text still pastes into the search box',
                      r['search'] == 'red apple' and r['files'] == files_before, r)
                js('''const box = T.root().querySelector('.zen-icons-search'); box.value = '';
                  box.dispatchEvent(new Event('input', {bubbles: true})); await T.settle(); return true;''')
                js('T.action("Paste Picture").click(); await T.idle(); return true;')
                r = js('return T.result();')
                check('Paste Picture with only text on the clipboard explains what to do',
                      'no picture on the clipboard' in (r['status'] or '') and r['state'] == 'error', r)

                # 4. Removal.
                target = js('return await T.idOf("Pear");')
                # Keyboard only: Delete on a focused picture, then Enter on the focused Cancel.
                js('''T.button(arguments[0]).scrollIntoView({block: 'center'}); T.button(arguments[0]).focus(); await sleep(200); return true;''', target)
                xdo('key', 'Delete', pause=0.6)
                r = js('return {shown: !T.root().querySelector(".zen-icons-remove-bar").hidden, focus: document.activeElement?.className};')
                check('Delete on a focused added picture asks to remove it (real keys)',
                      r['shown'] and r['focus'] == 'zen-icons-remove-cancel', r)
                xdo('key', 'Return', pause=0.6)
                r = js('return {files: await T.added(), shown: !T.root().querySelector(".zen-icons-remove-bar").hidden, focus: document.activeElement?.dataset?.iconId};')
                check('Enter on Cancel keeps it and puts focus back on the picture (real keys)',
                      'Pear' in labels(r['files']) and not r['shown'] and r['focus'] == target, r)
                # On this screen without a window manager, real keys stop reaching Zen after a
                # real mouse click inside the picker, so the keyboard checks come first.

                def right_click(icon_id):
                    pos = js('''const b = T.button(arguments[0]); b.scrollIntoView({block: 'center'}); await sleep(200);
                      const r = b.getBoundingClientRect();
                      return [Math.round(mozInnerScreenX + r.left + r.width / 2), Math.round(mozInnerScreenY + r.top + r.height / 2)];''', icon_id)
                    xdo('mousemove', str(pos[0]), str(pos[1]))
                    xdo('click', '3', pause=0.6)
                right_click(target)
                bar = js('''const bar = T.root().querySelector('.zen-icons-remove-bar');
                  return {shown: !bar.hidden, text: bar.textContent, focus: document.activeElement?.className,
                          menus: [...document.querySelectorAll('menupopup')].filter(m => m.state !== 'closed').map(m => m.id),
                          picker: T.picker().state};''')
                check('right-clicking an added picture asks to remove it, with Cancel focused (real mouse)',
                      bar['shown'] and 'Remove “Pear” from Added Pictures?' in bar['text']
                      and bar['focus'] == 'zen-icons-remove-cancel' and bar['picker'] == 'open', bar)
                def click_on(selector):
                    pos = js('''const r = T.root().querySelector(arguments[0]).getBoundingClientRect();
                      return [Math.round(mozInnerScreenX + r.left + r.width / 2), Math.round(mozInnerScreenY + r.top + r.height / 2)];''', selector)
                    xdo('mousemove', str(pos[0]), str(pos[1]))
                    xdo('click', '1', pause=0.6)
                click_on('.zen-icons-remove-cancel')
                r = js('return {files: await T.added(), shown: !T.root().querySelector(".zen-icons-remove-bar").hidden};')
                check('Cancel keeps the picture (real mouse)', 'Pear' in labels(r['files']) and not r['shown'], r)

                right_click(target)
                js('T.root().querySelector(".zen-icons-remove-confirm").click(); await T.idle(); return true;')
                r = js('return {...T.result(), files: await T.added(), still: !!T.button(arguments[0])};', target)
                check('Remove deletes the file and takes it out of the picker',
                      'Pear' not in labels(r['files']) and not r['still'] and r['status'] == 'Removed “Pear”.', r)
                ledger = js('return await T.ledger();')
                check('the ledger keeps the removed file name, so it is never used again',
                      any(TAG.sub('', n) == 'Pear' for n in ledger['removed'])
                      and not any(TAG.sub('', n) == 'Pear' for n in ledger['pictures']), ledger)

                # A picture in the user's own pack is not removable here.
                js('''const dir = PathUtils.join(PathUtils.profileDir, 'zen-icon-packs', 'My Icons');
                  await IOUtils.makeDirectory(dir, {createAncestors: true});
                  await IOUtils.copy(PathUtils.join(T.packDir, await T.fileOf('Blue Marble')), PathUtils.join(dir, 'Globe.png'));
                  await IOUtils.copy(PathUtils.join(T.packDir, await T.fileOf('Blue Marble')), PathUtils.join(T.packDir, 'Manual.png'));
                  await T.closeMenus(); return true;''')
                js('await T.openPicker(); return true;')
                own = js('''const b = T.button('custom:My%20Icons:Globe.png');
                  return {exists: !!b, removable: b?.dataset.removable ?? null, title: b?.title};''')
                right_click('custom:My%20Icons:Globe.png')
                shown = js('return !T.root().querySelector(".zen-icons-remove-bar").hidden;')
                check("a picture from the user's own pack can't be removed here",
                      own['exists'] and own['removable'] is None and not shown, own)
                manual = js('''const b = T.button('custom:Added%20Pictures:Manual.png');
                  return {exists: !!b, removable: b?.dataset.removable ?? null};''')
                right_click('custom:Added%20Pictures:Manual.png')
                shown = js('return !T.root().querySelector(".zen-icons-remove-bar").hidden;')
                check("a file put in Added Pictures by hand is listed but can't be removed here",
                      manual['exists'] and manual['removable'] is None and not shown, manual)

                # Removing a picture a tab uses: the tab falls back to a plain icon.
                js('''T.button(arguments[0]).click(); await sleep(800); return true;''', marble_id)
                right_click(marble_id)
                js('T.root().querySelector(".zen-icons-remove-confirm").click(); await T.idle(); await T.closeMenus(); await sleep(800); return true;')
                fallback = js('''const img = T.tab.querySelector('.tab-icon-image');
                  return {src: img?.src ?? '', value: String(T.tab.zenStaticIcon || '')};''')
                check('a tab whose picture was removed shows a plain icon instead',
                      'Blue%20Marble' not in fallback['src'], fallback)

                # Put the apple back on the tab for the restart check.
                js('''await T.openPicker(); T.button(arguments[0]).click(); await sleep(800);
                  await T.closeMenus(); return true;''', apple_id)

                # One task at a time: close and reopen the picker during a slow download.
                try:
                    busy = js('''await T.openPicker(); T.root().querySelector('.zen-icons-add-address-input').value = arguments[0];
                      T.action('Download').click(); await sleep(400); await T.closeMenus(); await sleep(300);
                      await T.openPicker(); await sleep(200);
                      const busy = {...T.result(), disabled: T.action('Paste Picture').disabled};
                      T.action('Paste Picture').click(); return busy;''', base + '/slow-ok.png')
                finally:
                    server.resume_download.set()
                check('a picker reopened during a slow download shows it busy, with its buttons off',
                      busy['status'] == 'Downloading…' and busy['disabled'] is True, busy)
                after = js('''await T.idle(); return {...T.result(), files: await T.added()};''')
                check('...and then shows its result, with the picture added once',
                      labels(after['files']).count('slow-ok') == 1 and after['state'] == 'done'
                      and 'Added “slow-ok”' in (after['status'] or ''), after)

                # Loaded a second time (Sine #790) while a download runs: it stops, nothing is saved.
                files_before = js('return await T.added();')
                js('''T.root().querySelector('.zen-icons-add-address-input').value = arguments[0];
                  T.action('Download').click(); await sleep(900);
                  const {initializeZenIcons} = ChromeUtils.importESModule('chrome://sine/content/zen-icons-local/runtime.sys.mjs');
                  initializeZenIcons(window); await sleep(1500); return true;''', base + '/slow.png')
                deadline = time.time() + 8
                while time.time() < deadline and not any(q.get('slow') for q in requests_for('/slow.png')):
                    time.sleep(0.3)
                slow = [q.get('slow') for q in requests_for('/slow.png')]
                check('a second load during a download closes the connection (the server saw it)', slow == ['hung-up'], slow)
                check('...and saves nothing', js('return await T.added();') == files_before)

                # Loaded twice (Sine #790): one picker, and adding still works.
                js('''const {initializeZenIcons} = ChromeUtils.importESModule('chrome://sine/content/zen-icons-local/runtime.sys.mjs');
                  initializeZenIcons(window); await sleep(1500); return true;''')
                js('await T.openPicker(); return true;')
                twice = js('return {buttons: document.querySelectorAll(".zen-icons-add-button").length, roots: document.querySelectorAll("#zen-icons-sine-root").length};')
                r = js('return await T.download(arguments[0]);', base + '/img/Plum.png')
                check('after a double load: one picker, one Add button, and a download works',
                      twice == {'buttons': 1, 'roots': 1} and 'Plum' in labels(r['files']) and r['state'] == 'done', {**twice, **r})
                js('await T.closeMenus(); return true;')
                files_before_restart = js('return await T.added();')
                apple_requests = len(requests_for('/img/Red-Apple.png'))
                z.close(graceful=True)

            # 5. Restart with the same profile.
            prefs = {**rs.PREFS, 'browser.startup.page': 3}
            (profile / 'user.js').write_text((profile / 'user.js').read_text() + '\nuser_pref("browser.startup.page", 3);\n')
            with s.zen('zen-icons-pictures', profile=profile, prefs=prefs) as z:
                z.ready()
                z.m.command('WebDriver:SetTimeouts', {'script': 200000})
                js = lambda body, *a: z.m.chrome(rs.WRAP % body, *a)
                z.m.chrome(rs.LIB)
                z.m.chrome(LIB)
                time.sleep(3)
                r = js('''T.tab = gBrowser.tabs.find(t => String(t.zenStaticIcon || '').includes('Red-Apple'));
                  if (!T.tab) return {found: false, files: await T.added()};
                  const img = T.tab.querySelector('.tab-icon-image');
                  await until(() => img?.naturalWidth > 0, 5000);
                  return {found: true, loaded: img?.naturalWidth > 0, files: await T.added()};''')
                check('after a restart the pictures are still there and the tab still shows its picture',
                      r.get('found') and r.get('loaded') and r['files'] == files_before_restart, r)
                js('await T.openPicker(); return true;')
                listed = js('''return [...T.root().querySelectorAll('.zen-icons-result')].filter(b => b.dataset.iconId?.startsWith('custom:Added%20Pictures:'))
                  .map(b => ({id: b.dataset.iconId, title: b.title, removable: b.dataset.removable ?? null}));''')
                apple = next((b for b in listed if b['id'] == apple_id), {})
                check('after a restart the picker lists them, under their names, still removable',
                      len(listed) == len(files_before_restart) and apple.get('title', '').startswith('Red-Apple')
                      and '(' not in apple.get('title', '').split('.')[0] and apple.get('removable') == 'true', listed)
                check('nothing was downloaded again after the restart',
                      len(requests_for('/img/Red-Apple.png')) == apple_requests)
    finally:
        server.shutdown()
        if profile:
            shutil.rmtree(profile, ignore_errors=True)
        shutil.rmtree(WORK, ignore_errors=True)
    print(f'\n{"all checks passed" if not failures else f"{len(failures)} failed"}', flush=True)
    sys.exit(1 if failures else 0)


if __name__ == '__main__':
    main()

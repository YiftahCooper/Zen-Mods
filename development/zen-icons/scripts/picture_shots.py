"""Screenshots of Add Your Own Picture (zen-icons/screenshots/add-picture.png).

Runs a disposable Zen on a private Xvfb screen at double resolution, like
readme_screenshots.py (whose helpers it reuses), with a local test server that serves
pictures drawn by this script (simple shapes, no third-party artwork). It downloads one
picture from that server in the picker and captures the result.

Run (WSL; python3 without -I, numpy is in the user site):

    ZENSHOT_DISPLAY=127.0.0.1:92 python3 development/zen-icons/scripts/picture_shots.py [--owner DIR]

--owner DIR also saves light and dark pictures of the add, remove and error states to DIR
(same crop for each pair), for reviewing the feature. One Zen runs at a time; never touches
any other profile.
"""
import hashlib, json, os, shutil, socketserver, sys, threading
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import readme_screenshots as rs  # noqa: E402
from zenshot import Screen  # noqa: E402

DARK = {'ui.systemUsesDarkTheme': 1, 'layout.css.prefers-color-scheme.content-override': 0,
        'browser.theme.content-theme': 0, 'browser.theme.toolbar-theme': 0}


def drawings(folder):
    """A heart, a star and an apple, as PNG bytes."""
    import numpy as np
    folder.mkdir(parents=True, exist_ok=True)
    out = {}
    img, x, y = rs._canvas()
    u, v = (x - 64) / 50, (68 - y) / 50
    rs._paint(img, (u * u + v * v - 1) ** 3 - u * u * v ** 3 < 0, (230, 70, 120))
    rs._rgba_png(folder / 'Heart.png', img)
    img, x, y = rs._canvas()
    ang = np.arctan2(y - 66, x - 64)
    r = np.hypot(x - 64, y - 66)
    rs._paint(img, r < 30 + 26 * np.abs(np.cos(2.5 * (ang + np.pi / 2))) ** 3, (245, 185, 30))
    rs._rgba_png(folder / 'Star.png', img)
    img, x, y = rs._canvas()
    body = (np.hypot(x - 48, y - 76) < 38) | (np.hypot(x - 80, y - 76) < 38)
    rs._paint(img, body & (y > 34), (215, 45, 45))
    rs._paint(img, (np.hypot((x - 80) / 1.8, y - 26) < 10), (70, 160, 70))
    rs._paint(img, (np.abs(x - 64) < 3) & (y > 14) & (y < 44), (110, 70, 40))
    rs._rgba_png(folder / 'Apple.png', img)
    for name in ('Heart', 'Star', 'Apple'):
        out[name] = (folder / f'{name}.png').read_bytes()
    return out


PICTURES = {}


class Handler(rs.Handler):
    def do_GET(self):
        path = self.path.split('?')[0]
        if path.startswith('/pictures/'):
            name = path.rsplit('/', 1)[-1]
            if name == 'large.png':
                self.send_response(200)
                self.send_header('Content-Type', 'image/png')
                self.send_header('Content-Length', str(6 * 1024 * 1024))
                self.end_headers()
                return
            data = PICTURES.get(name)
            self.send_response(200 if data else 404)
            if data:
                self.send_header('Content-Type', 'image/png')
                self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            if data:
                self.wfile.write(data)
            return
        super().do_GET()


STEP = r'''
  const step = arguments[0], base = T.base;
  const status = () => T.root().querySelector('.zen-icons-add-status');
  const idle = async () => { await sleep(200);
    await until(() => !T.root().querySelector('.zen-icons-add-action:disabled'), 20000); await sleep(700); };
  if (step === 'add') {
    await T.closeMenus();
    await T.viaMenu(T.tabs.reading, 'tabContextMenu', 'context_zen-edit-tab-icon');
    T.root().querySelector('.zen-icons-add-button').click(); await sleep(300);
    T.root().querySelector('.zen-icons-add-address-input').value = base + '/pictures/Red%20Apple.png';
    [...T.root().querySelectorAll('.zen-icons-add-action')].find(b => b.textContent === 'Download').click();
    await idle();
  } else if (step === 'remove') {
    const heart = [...T.root().querySelectorAll('.zen-icons-result')].find(b => b.dataset.iconId === 'custom:Added%20Pictures:Heart%20(hrt2star).png');
    heart.dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, cancelable: true, button: 2}));
    await sleep(500);
  } else if (step === 'error') {
    T.root().querySelector('.zen-icons-remove-cancel')?.click(); await sleep(200);
    T.root().querySelector('.zen-icons-add-address-input').value = base + '/pictures/large.png';
    [...T.root().querySelectorAll('.zen-icons-add-action')].find(b => b.textContent === 'Download').click();
    await idle();
    T.root().querySelector('.zen-icons-search').focus(); await sleep(300);
  }
  return {state: T.picker().state, status: status()?.textContent, rect: T.pickerArea(),
          active: T.root().querySelector('[zen-icons-active]')?.dataset.iconId ?? null};
'''


def main():
    owner = Path(sys.argv[sys.argv.index('--owner') + 1]) if '--owner' in sys.argv else None
    display = os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:98')
    rs.OUT.mkdir(exist_ok=True)
    rs.SCRATCH.mkdir(parents=True, exist_ok=True)
    PICTURES.update({f'{k.replace(" ", "%20")}.png': v for k, v in drawings(rs.SCRATCH / 'drawn').items()})
    PICTURES['Red%20Apple.png'] = PICTURES.pop('Apple.png')
    PICTURES['Red Apple.png'] = PICTURES['Red%20Apple.png']
    crop = profile = None
    for theme in (['light', 'dark'] if owner else ['light']):
        srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), Handler)
        srv.daemon_threads = True
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        prefs = {**rs.PREFS, **(DARK if theme == 'dark' else {})}
        # The mod only downloads from public websites; this lets it use the local server.
        os.environ['ZEN_ICONS_TEST_DOWNLOAD_ORIGIN'] = f'http://127.0.0.1:{srv.server_address[1]}'
        try:
            with Screen(size=(1280, 800), scale=2, display=display) as s, \
                    s.zen('zen-icons-picture-shots', mods=[rs.MOD], prefs=prefs) as z:
                z.ready()
                z.m.sock.settimeout(600)
                z.m.command('WebDriver:SetTimeouts', {'script': 500000})
                js = lambda body, *a: z.m.chrome(rs.WRAP % body, *a)
                z.m.chrome(rs.LIB)
                s.fit(z)
                js('T.base = arguments[0]; await sleep(800); return true;',
                   f'http://127.0.0.1:{srv.server_address[1]}')
                # Two pictures "added before", recorded in the ledger like real ones.
                added = z.profile / 'zen-icon-packs' / 'Added Pictures'
                added.mkdir(parents=True)
                ledger = {'version': 1, 'pictures': {}, 'removed': []}
                for label, tag in (('Heart', 'hrt2star'), ('Star', 'str3hart')):
                    data = PICTURES[f'{label}.png']
                    (added / f'{label} ({tag}).png').write_bytes(data)
                    ledger['pictures'][f'{label} ({tag}).png'] = {
                        'label': label, 'size': len(data), 'sha256': hashlib.sha256(data).hexdigest(),
                        'added': '2026-12-07T12:00:00.000Z'}
                (z.profile / 'zen-icons-added-pictures.json').write_text(json.dumps(ledger))
                rs.setup(js)
                for step in ('add', 'remove', 'error'):
                    r = js(STEP, step)
                    print(theme, step, {k: v for k, v in r.items() if k != 'rect'}, flush=True)
                    if r['state'] != 'open':
                        continue
                    crop = crop or rs.picker_crop(r['rect'])
                    if step == 'add' and theme == 'light':
                        w, h = s.grab(rs.OUT / 'add-picture.png', crop=crop)
                        print(f'add-picture.png {w}x{h}', flush=True)
                    if owner:
                        owner.mkdir(parents=True, exist_ok=True)
                        w, h = s.grab(owner / f'r2-4-{step}-picture-{theme}.png', crop=crop)
                        print(f'r2-4-{step}-picture-{theme}.png {w}x{h}', flush=True)
                profile = z.profile
        finally:
            srv.shutdown()
        shutil.rmtree(profile, ignore_errors=True)


if __name__ == '__main__':
    main()

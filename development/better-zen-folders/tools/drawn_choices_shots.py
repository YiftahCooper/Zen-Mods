"""Pictures of the drawn choices (0.3.38): Subfolders in the Folder Preview and Sticky
Marker in the settings window, and each drawn choice next to the real thing it produces.

Runs a disposable Zen with one package of the mod (a folder holding theme.json) on a
private Xvfb screen (development/tools/zenshot.py) and builds the README's staged sidebar
(fictional sites from readme_screenshots.py). Then, for each of the two settings:

  <OUT>/<name>-<setting>-<theme>.png        the setting's row in the settings window
  <OUT>/real-<setting>-<choice>-<theme>.png the real folder preview / Sticky tab
  <OUT>/drawn-<setting>-<choice>-<theme>.png that choice's drawing (drawn packages only)
  <OUT>/compare-<setting>-<theme>.png       each drawing (left) next to the real thing

Every row crop is padded with the dialog's background to --height (CSS px), so a
dropdown and a drawn version can share one crop. tools/drawn_choices_native.py checks the
control with real mouse and keyboard input.

    ZENSHOT_DISPLAY=127.0.0.1:88 python3 development/better-zen-folders/tools/drawn_choices_shots.py \
        PACKAGE_DIR OUT_DIR [--name=drawn] [--dark] [--height=preview:260,sticky:150]

To photograph the previous release's dropdowns, export it first, for example
`git archive 2d544ef better-zen-folders | tar -x -C .backup-scratch/bzf-0.3.37` and pass
.backup-scratch/bzf-0.3.37/better-zen-folders with --name=dropdown.
"""
import json, os, socketserver, sys, threading
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import readme_screenshots as rs  # noqa: E402
from zenshot import Screen, _png  # noqa: E402

ROWS = {'preview': 'better-zen-folders-preview-subfolders', 'sticky': 'better-zen-folders-sticky-marker'}
CHOICES = {'preview': ['expanded', 'children', 'collapsed', 'hide'], 'sticky': ['underline', 'corner']}
PREF = {'preview': 'better-zen-folders.preview-subfolders', 'sticky': 'better-zen-folders.sticky-marker'}
DARK = {'ui.systemUsesDarkTheme': 1, 'layout.css.prefers-color-scheme.content-override': 0,
        'browser.theme.content-theme': 0, 'browser.theme.toolbar-theme': 0}

# The real Sticky tab: the closed Work folder's row and Weekly plan, over the same
# 196 x 88 px area the drawing covers (from the sidebar's edge, 4 px above the folder).
REAL_STICKY = r"""
  await T.closeMenus();
  const work = T.folders.work; work.collapsed = true;
  Services.prefs.setStringPref('better-zen-folders.sticky-marker', arguments[0]); await sleep(1200);
  for (const el of gNavToolbox.querySelectorAll('*')) if (el.scrollTop > 0) el.scrollTop = 0;
  await sleep(400);
  const label = T.screenRect(T.label(work)), side = T.screenRect(gNavToolbox);
  return {x: side.x, y: label.y - 4};
"""

ROW = r"""
  const {tab, w} = T.settings, d = w.document, o = tab.linkedBrowser.getBoundingClientRect();
  const row = d.getElementById(arguments[0]); row.scrollIntoView({block: 'center'}); await sleep(600);
  const box = T.settings.dialog.getBoundingClientRect(), r = row.getBoundingClientRect();
  const arts = [...row.querySelectorAll('.bzf-drawn-choice')].map(b => {
    const a = b.getBoundingClientRect(); return {value: b.dataset.value, x: o.left + a.left, y: o.top + a.top, w: a.width, h: a.height}; });
  return {x: o.left + box.left, w: box.width, y: o.top + r.top, h: r.height, arts,
          value: row.querySelector('menulist')?.getAttribute('label'),
          chosen: [...row.querySelectorAll('.bzf-drawn-choice[aria-checked="true"]')].map(b => {
            const c = w.getComputedStyle(b); return [b.dataset.value, c.borderTopColor, c.borderTopWidth, c.backgroundColor]; })};
"""

SET = r"""
  Services.prefs.setStringPref(arguments[0], arguments[1]); await sleep(500); return true;
"""

def pad_to(path, height_px):
    """Pad a crop at its bottom with its own background (bottom-middle pixel) to height_px."""
    import numpy as np
    img = rs.load_png(path)
    if img.shape[0] >= height_px:
        return
    canvas = np.empty((height_px, img.shape[1], 3), 'u1')
    canvas[:] = img[-1, img.shape[1] // 2]
    canvas[:img.shape[0]] = img
    _png(path, canvas.shape[1], height_px, canvas.tobytes())


def compare(rows, out, gap=24, scale=2):
    """rows: [(drawn.png, real.png)] -> one sheet, drawing left, real thing right, top-aligned."""
    import numpy as np
    pics = [(rs.load_png(a), rs.load_png(b)) for a, b in rows]
    lw = max(a.shape[1] for a, _ in pics)
    rw = max(b.shape[1] for _, b in pics)
    gap *= scale
    h = sum(max(a.shape[0], b.shape[0]) for a, b in pics) + gap * (len(pics) - 1)
    bg = pics[0][0][1, 1]  # the settings window's background
    canvas = np.empty((h, lw + gap + rw, 3), 'u1')
    canvas[:] = bg
    y = 0
    for a, b in pics:
        canvas[y:y + a.shape[0], :a.shape[1]] = a
        canvas[y:y + b.shape[0], lw + gap:lw + gap + b.shape[1]] = b
        y += max(a.shape[0], b.shape[0]) + gap
    _png(out, canvas.shape[1], h, canvas.tobytes())


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    opts = dict(a[2:].split('=', 1) if '=' in a else (a[2:], True) for a in sys.argv[1:] if a.startswith('--'))
    package, out = Path(args[0]).resolve(), Path(args[1]).resolve()
    name, dark = opts.get('name', 'drawn'), bool(opts.get('dark'))
    heights = dict((k, int(v)) for k, v in (p.split(':') for p in opts.get('height', '').split(',') if p))
    out.mkdir(parents=True, exist_ok=True)
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), rs.Handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{srv.server_address[1]}'
    prefs = dict(rs.PREFS, **(DARK if dark else {}))
    theme = 'dark' if dark else 'light'
    display = os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:98')
    with Screen(size=(1280, 1000), scale=2, display=display) as s, s.zen('bzf-drawn', mods=[package], prefs=prefs) as z:
        z.ready()
        s.fit(z)
        js = lambda body, *a: z.m.chrome(rs.WRAP % body, *a)
        z.m.chrome(rs.LIB)
        js('T.base = arguments[0]; await sleep(800); return true;', base)
        print('setup', js(rs.SETUP, rs.SIDEBAR), js(rs.PREVIEW_TREE), flush=True)
        real = {}
        # The real thing for every choice.
        for value in CHOICES['preview']:
            r = js(rs.OPEN_PREVIEW, value)
            if r['state'] != 'open':
                print('preview did not open', value, r, flush=True)
                continue
            p = r['popup']
            box = (p['x'] - 6, p['y'] - 6, p['w'] + 12, p['h'] + 12)
            real[('preview', value)] = out / f'real-preview-{value}-{theme}.png'
            s.grab(real[('preview', value)], crop=box)
        js("await T.closeMenus(); T.folders.weekend.collapsed = false; await sleep(800); return true;")
        for value in CHOICES['sticky']:
            r = js(REAL_STICKY, value)
            real[('sticky', value)] = out / f'real-sticky-{value}-{theme}.png'
            s.grab(real[('sticky', value)], crop=(r['x'], r['y'], 196, 88))
        js("T.folders.work.collapsed = false; await sleep(800); return true;")
        # The settings window, with First Level Open and Folded Corner chosen.
        js(rs.OPEN_SETTINGS, json.loads((package / 'theme.json').read_text())['id'])
        # OPEN_SETTINGS changes preset 8 for the README; keep the default colours here.
        js("Services.prefs.clearUserPref('better-zen-folders.preset-colour-8'); await sleep(500); return true;")
        js(SET, PREF['preview'], 'children')
        js(SET, PREF['sticky'], 'corner')
        # Park the pointer in the screen's corner, so no choice shows its hover state.
        import xdo_helpers
        xdo_helpers.xdo('mousemove', str(s.size[0] - 2), str(s.size[1] - 2))
        for key, row in ROWS.items():
            r = js(ROW, row)
            print(key, {k: v for k, v in r.items() if k != 'arts'}, flush=True)
            path = out / f'{name}-{key}-{theme}.png'
            s.grab(path, crop=(r['x'], r['y'] - 1, r['w'], r['h'] + 2))
            if key in heights:
                pad_to(path, int(heights[key] * s.scale))
            if r['arts']:
                rows = []
                for art in r['arts']:
                    drawn = out / f'drawn-{key}-{art["value"]}-{theme}.png'
                    s.grab(drawn, crop=(art['x'] - 4, art['y'] - 4, art['w'] + 8, art['h'] + 8))
                    if (key, art['value']) in real:
                        rows.append((drawn, real[(key, art['value'])]))
                compare(rows, out / f'compare-{key}-{theme}.png', scale=s.scale)
    srv.shutdown()


if __name__ == '__main__':
    main()

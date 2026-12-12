"""Check the drawing in Glance Controls' settings against a real Glance.

Runs a disposable Zen with Glance Controls and Glance Bubbles on a private Xvfb screen
(development/tools/zenshot.py), opens a Glance in one tab and the mod's settings in another,
then for several settings (side, height, size, order, a hidden button, a narrow and a short
window, the sidebar on the right):

- moves the Height and Size sliders the way a user does, and checks Sine saved the values;
- checks the drawn buttons have the real buttons' icons in the real order, and that each
  drawn button, scaled back up to the window, lands within 1.5 px of the real one;
- checks the row of actual-size buttons is as wide as the real buttons on screen.

More layouts: a height typed into Sine's box as "37.5px" (CSS can't read it, so the
column is at the top) and as "calc(25 + 25)" (CSS works it out: the middle); height 75 and
size 2.5, then "50 !important" and "2 !important" (Sine's rule accepts !important: the
middle at size 2, not the previous values); and Glance Bubbles turned off (no Minimise, a shorter column) and
on again. Then the browser window is resized with nothing else changed, and the drawing
must take its shape. (With the settings in a tab of that window the page resizes too, so
this passes on 0.6.0 as reviewed; the unit tests cover a separate settings window.)

At the end it turns the mod off in Sine (the sliders and drawing must go) and on again
(they must come back), then has Sine rebuild its list of mods with the settings open (the
open dialog leaves the page, still marked open): the drawing's observer on the browser
window must go at once, and come back when the settings are opened again.

Then, in light and dark and at size 1 and 1.5, it grabs the first and fourth actual-size
button and the real one and compares them pixel by pixel inside the circle (worst pixel
at most 24 of 765, the sum of R, G and B). The circle's outermost pixel is left out: it
blends with whatever is behind the button (the dimmed page behind a Glance, the dialog
behind the preview), so it differs by up to 65 although the buttons are the same. One more
pixel case applies a Space's dark toolbar (`--toolbar-color-scheme: dark` on the browser
window's root style, as Zen does) in light Zen, changing nothing else: the real buttons
turn light grey and the preview must follow. Matching alone missed unreadable blue icons,
so also require 4.5:1 contrast inside each sampled circle.

On 2026-12-08 (Zen 1.25.1b) the worst position error was 1.13 px (in a 1280 x 420 window,
where one drawn pixel is 2.9 window pixels) and the buttons were identical (worst pixel 0),
22 checks in all; 0.6.0 as reviewed failed three (typed height, Bubbles off, Space colours).
With the calc() height and the rebuild, 24 checks; 642c629 failed both (the column drawn
261 px too high, and the observer kept after the rebuild). With the two !important layouts,
26 checks.

Run (WSL; numpy needed, so no -I):
    python3 development/glance-controls/tests/preview_check.py [--keep]
--keep saves the crops and 8x side-by-sides (real | preview | difference) in
.backup-scratch/gc-preview-check/. ZENSHOT_DISPLAY picks the screen (default 127.0.0.1:93).
"""
import numpy as np
import importlib.util, math, os, socketserver, sys, threading, time
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / 'development' / 'tools'))
from zenshot import Screen  # noqa: E402

# Shares the test pages, PNG reader and pixel compare with Glance Bubbles' preview check.
_spec = importlib.util.spec_from_file_location('gb_preview_check', REPO / 'development' / 'glance-bubbles' / 'tools' / 'preview_check.py')
_gb = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_gb)
Pages, compare, load_png, WRAP = _gb.Pages, _gb.compare, _gb.load_png, _gb.WRAP

OUT = REPO / '.backup-scratch' / 'gc-preview-check'
LIMIT_PX, LIMIT_PIXEL = 1.5, 24

SETUP = '''
const base = arguments[0], SP = Services.scriptSecurityManager.getSystemPrincipal(), G = gZenGlanceManager;
window.moveTo(0, 0); window.resizeTo(1280, 800); await sleep(800);
const home = gBrowser.addTab(base + '/bg/f4f4f5?t=Home', {triggeringPrincipal: SP}); gBrowser.selectedTab = home;
await until(() => !home.hasAttribute('busy')); await sleep(500);
await G.openGlance({url: base + '/bg/ffffff?t=Glance', clientX: 400, clientY: 300, width: 40, height: 40, triggeringPrincipal: SP});
await until(() => !G._animating && !G.animatingOpen); await sleep(800);
const prefs = gBrowser.addTrustedTab('about:preferences'); gBrowser.selectedTab = prefs; await sleep(2500);
const w = prefs.linkedBrowser.contentWindow, d = w.document;
const item = () => d.querySelector('.sineItem[mod-id="glance-button-position"]');
w.gotoPref('paneSineMods'); await until(item, 10000); await sleep(500);
item().querySelector('.sineItemConfigureButton').click(); await sleep(1000);
window.__check = {home, prefs};
return !!d.querySelector('#glance-controls-preview .gcp-window');'''

# Sets one configuration, then measures the drawing and the real Glance.
SET = r'''
const [base, c] = arguments, P = Services.prefs, {home, prefs} = window.__check;
if (c.win) { window.resizeTo(c.win[0], c.win[1]); await sleep(800); }
if ('bubbles' in c) {
  // Glance Bubbles turned off or on in Sine (it stays installed and listed).
  const mods = await SineAPI.utils.getMods();
  if (!!mods['glance-bubbles']?.enabled !== c.bubbles) { await SineAPI.manager.toggleTheme(mods, 'glance-bubbles'); await sleep(2500); }
}
gBrowser.selectedTab = prefs; await sleep(500);
P.setBoolPref('zen.tabs.vertical.right-side', !!c.rightSidebar); await sleep(300);
P.setStringPref('glance.position.side', c.side);
P.setStringPref('glance.position.order', c.order || '');
for (const k of ['close', 'expand', 'split', 'copy', 'minimise']) P.setBoolPref('glance.position.show.' + k, !(c.hide || []).includes(k));
const w = prefs.linkedBrowser.contentWindow, d = w.document;
for (const [key, v] of [['percent', c.percent], ['scale', c.scale]]) {
  if (c.typed?.[key] !== undefined) {
    // Typed into Sine's own box (as with Sine's JS off, or from an older version).
    const box = d.querySelector('#glance-position-' + key + ' input:not([type=range])');
    box.value = c.typed[key]; box.dispatchEvent(new w.Event('change'));
    continue;
  }
  const s = d.querySelector('#glance-position-' + key + ' input[type=range]');
  s.value = v; s.dispatchEvent(new w.Event('input')); s.dispatchEvent(new w.Event('change'));
}
await sleep(1200);
const saved = [P.getStringPref('glance.position.percent'), P.getStringPref('glance.position.scale')];
const R = (r, o = {left: 0, top: 0}, k = 1) => [(r.left - o.left) / k, (r.top - o.top) / k, r.width / k, r.height / k];
const icon = s => s.split('/').pop().replace('")', '');
const frame = d.querySelector('#glance-controls-preview .gcp-window'), fr = frame.getBoundingClientRect();
const k = fr.width / innerWidth;
const drawn = [...frame.querySelectorAll('.gcp-button')].map(b => [icon(b.querySelector('img').src), R(b.getBoundingClientRect(), fr, k)]);
const zoom = w.devicePixelRatio / devicePixelRatio;
const actual = [...d.querySelectorAll('#glance-controls-preview .gcp-actual > span')].map(b => b.getBoundingClientRect().width * zoom);
gBrowser.selectedTab = home; await sleep(1500);
const col = gZenGlanceManager.browserWrapper?.querySelector('.zen-glance-sidebar-container');
const real = col ? [...col.children].filter(b => b.getBoundingClientRect().width > 0)
  .map(b => [icon(getComputedStyle(b).listStyleImage), R(b.getBoundingClientRect())]) : [];
gBrowser.selectedTab = prefs; await sleep(300);
return {saved, k, drawn, real, actual};'''

# Puts actual-size button idx and the real one at the same settings; returns both centres.
PIXELS = r'''
const [base, scheme, scale, idx, touch] = arguments, P = Services.prefs, {home, prefs} = window.__check;
gBrowser.selectedTab = prefs;
const w = prefs.linkedBrowser.contentWindow, d = w.document;
if (touch) {
  P.setIntPref('zen.view.window.scheme', scheme); P.setStringPref('glance.position.side', 'right'); await sleep(400);
  const s = d.querySelector('#glance-position-scale input[type=range]');
  s.value = scale; s.dispatchEvent(new w.Event('input')); s.dispatchEvent(new w.Event('change'));
}
await sleep(1500);
const o = prefs.linkedBrowser.getBoundingClientRect(), k = w.devicePixelRatio / devicePixelRatio;
const b = d.querySelectorAll('#glance-controls-preview .gcp-actual > span')[idx].getBoundingClientRect();
const prev = [(b.left + b.width / 2) * k + o.left + mozInnerScreenX, (b.top + b.height / 2) * k + o.top + mozInnerScreenY, b.width * k];
gBrowser.selectedTab = home; await sleep(1500);
const r = gZenGlanceManager.browserWrapper.querySelector('.zen-glance-sidebar-container').children[idx].getBoundingClientRect();
return {prev, real: [r.left + r.width / 2 + mozInnerScreenX, r.top + r.height / 2 + mozInnerScreenY, r.width]};'''
# Turns the mod off and on again in Sine, the way the Mods page's switch does.
TOGGLE = r'''
const {prefs} = window.__check; gBrowser.selectedTab = prefs; await sleep(500);
const w = prefs.linkedBrowser.contentWindow, d = w.document, out = {};
d.querySelector('dialog[open]')?.close();
const toggle = async () => SineAPI.manager.toggleTheme(await SineAPI.utils.getMods(), 'glance-button-position');
await toggle(); await sleep(1500);
out.off = {script: !!w.__glanceControlsSettings, style: !!d.getElementById('glance-controls-settings-style'),
  drawing: !!d.getElementById('glance-controls-preview'), sliders: d.querySelectorAll('.glance-controls-slider').length};
await toggle(); await sleep(1500);
const item = () => d.querySelector('.sineItem[mod-id="glance-button-position"]');
await until(() => item()?.querySelector('#glance-position-scale input[type=range]'), 10000);
item().querySelector('.sineItemConfigureButton').click(); await sleep(800);
out.on = {drawing: !!d.querySelector('#glance-controls-preview .gcp-window'), sliders: d.querySelectorAll('.glance-controls-slider').length};
return out;'''
# A Space's theme, as Zen applies one: a property on the browser window's root style.
THEME = '''
const [base, name, value] = arguments, root = document.documentElement;
if (value === null) root.style.removeProperty(name); else root.style.setProperty(name, value);
await sleep(300); return true;'''
# The browser window resized while the settings stay open, nothing else changed: the
# drawing must take the window's new shape.
RESIZE = '''
const [base, width, height] = arguments, {prefs} = window.__check;
window.resizeTo(width, height); await sleep(1000);
gBrowser.selectedTab = prefs; await sleep(800);
const f = prefs.linkedBrowser.contentWindow.document.querySelector('#glance-controls-preview .gcp-window').getBoundingClientRect();
return [f.width, f.height, innerWidth, innerHeight];'''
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
SHOW_PREFS = 'gBrowser.selectedTab = window.__check.prefs; await sleep(1200); return true;'
SHOW_HOME = 'gBrowser.selectedTab = window.__check.home; await sleep(1200); return true;'

CONFIGS = [
    dict(name='default', side='follow', percent=0, scale=1),
    dict(name='right, middle', side='right', percent=50, scale=1),
    dict(name='left, bottom, small', side='left', percent=100, scale=0.7),
    dict(name='follow a right sidebar', side='follow', rightSidebar=True, percent=37, scale=1.5),
    dict(name='right, size 3', side='right', percent=50, scale=3),
    dict(name='own order, one hidden', side='left', percent=25, scale=1.2,
         order='minimise,copy,split,expand,close', hide=['split']),
    dict(name='narrow window', side='follow', percent=50, scale=3, win=[900, 700]),
    dict(name='short window', side='right', percent=50, scale=3, win=[1280, 420]),
    # A height typed with a unit: chrome.css can't read it, so the column is at the top.
    dict(name='height typed as "37.5px"', side='right', percent='37.5px', scale=1, win=[1280, 800], typed={'percent': '37.5px'}),
    # A height CSS works out: Zen puts the column in the middle.
    dict(name='height typed as "calc(25 + 25)"', side='right', percent='calc(25 + 25)', scale=1, typed={'percent': 'calc(25 + 25)'}),
    # Glance Bubbles installed but turned off: no Minimise, a shorter column.
    dict(name='Glance Bubbles turned off', side='left', percent=100, scale=3, bubbles=False),
    dict(name='Glance Bubbles back on', side='left', percent=100, scale=3, bubbles=True),
]
# "!important" is allowed where Sine puts the text (a style rule): Zen reads 50 and 2.
# Saved after 75 and 2.5, so a drawing that keeps the previous values fails. Run last:
# Sine adds a stylesheet for each change and never removes the old ones (Zen 1.25.1b,
# Sine fb0bd4c), so an !important value stays in force in that window whatever is saved
# after it, and every later case would measure size 2.
LAST_CONFIGS = [
    dict(name='height 75, size 2.5', side='right', percent='75', scale='2.5', typed={'percent': '75', 'scale': '2.5'}),
    dict(name='height "50 !important", size "2 !important"', side='right', percent='50 !important', scale='2 !important',
         typed={'percent': '50 !important', 'scale': '2 !important'}),
]


def icon_contrast(image, diameter):
    # Include the glyph and its background, never the shadow or the page outside.
    y, x = image.shape[0] // 2, image.shape[1] // 2
    r = round(diameter * 0.30)
    rgb = image[y-r:y+r, x-r:x+r, :3].astype(float) / 255
    linear = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    luminance = linear @ np.array([0.2126, 0.7152, 0.0722])
    return (luminance.max() + 0.05) / (luminance.min() + 0.05)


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
                s.zen('gc-preview-check', mods=[REPO / 'glance-controls', REPO / 'glance-bubbles'],
                      prefs={'zen.view.window.scheme': 1}) as z:
            z.ready()
            time.sleep(2)
            js = lambda body, *a: z.m.chrome(WRAP % body, base, *a)
            assert js(SETUP), 'the drawing did not appear in the settings'

            def pixels(name, label, scheme, scale, idx, touch):
                r = js(PIXELS, scheme, scale, idx, touch)
                half = int(r['real'][2] / 2) + 8
                # Half up, not Python's half to even, so both crops round the same way.
                crop = lambda c: (math.floor(c[0] - half + 0.5), math.floor(c[1] - half + 0.5), 2 * half, 2 * half)
                js(SHOW_HOME)
                s.grab(OUT / f'real-{name}.png', crop=crop(r['real']))
                js(SHOW_PREFS)
                s.grab(OUT / f'preview-{name}.png', crop=crop(r['prev']))
                real, preview = (load_png(OUT / f'{which}-{name}.png') for which in ('real', 'preview'))
                contrast = min(icon_contrast(image, r['real'][2]) for image in (real, preview))
                worst, mean = compare(real, preview, r['real'][2] - 8, OUT / f'compare-{name}.png' if keep else None)
                ok = contrast >= 4.5 and worst <= LIMIT_PIXEL and abs(r['real'][2] - r['prev'][2]) < 0.1
                print(f'{"ok  " if ok else "FAIL"} {label}: real {r["real"][2]:.2f} px, '
                      f'preview {r["prev"][2]:.2f} px, worst pixel {worst}/765, mean {mean}, contrast {contrast:.2f}:1', flush=True)
                return ok

            def config(c):
                nonlocal failures
                r = js(SET, c)
                icons_ok = [a[0] for a in r['real']] == [b[0] for b in r['drawn']] and r['real']
                err = max((max(abs(a - b) for a, b in zip(rr, dr)) for (_, rr), (_, dr) in zip(r['real'], r['drawn'])), default=99)
                widths_ok = all(abs(a - rr[2]) < 0.1 for a, (_, rr) in zip(r['actual'], r['real'])) and len(r['actual']) == len(r['real'])
                saved_ok = r['saved'] == [str(c['percent']), str(c['scale'])]
                ok = bool(icons_ok) and err <= LIMIT_PX and widths_ok and saved_ok
                failures += not ok
                print(f'{"ok  " if ok else "FAIL"} {c["name"]}: {len(r["real"])} buttons, icons and order '
                      f'{"match" if icons_ok else "DIFFER"}, worst position error {err:.2f} px '
                      f'(1 drawn px = {1 / r["k"]:.1f} window px), actual-size widths {"match" if widths_ok else "DIFFER"}, '
                      f'saved {r["saved"]}', flush=True)
                if not ok:
                    print('     real ', r['real'], '\n     drawn', r['drawn'], '\n     actual', r['actual'])

            for c in CONFIGS:
                config(c)
            fw, fh, ww, wh = js(RESIZE, 1000, 700)
            ok = abs(fw / fh - ww / wh) < 0.02
            failures += not ok
            print(f'{"ok  " if ok else "FAIL"} browser window resized to {ww} x {wh}, settings untouched: drawing {fw:.0f} x {fh:.0f} '
                  f'(shape {fw / fh:.3f}, window {ww / wh:.3f})', flush=True)
            js(RESIZE, 1280, 800)

            for scheme, theme in ((1, 'light'), (0, 'dark')):
                for scale in (1, 1.5):
                    for idx in (0, 3):
                        failures += not pixels(f'{theme}-{scale}-{idx}', f'{theme}, size {scale}, button {idx + 1}', scheme, scale, idx, True)
            # A Space's theme that makes the toolbar dark in light Zen: the real buttons take
            # the toolbar's scheme. Only the theme changes here (no setting is touched).
            pixels('light-1-0-before', 'light, size 1 (settle)', 1, 1, 0, True)
            js(THEME, '--toolbar-color-scheme', 'dark')
            failures += not pixels('light-1-0-space-dark', 'light Zen, dark Space toolbar, button 1', 1, 1, 0, False)
            js(THEME, '--toolbar-color-scheme', None)

            r = js(TOGGLE)
            ok = r['off'] == {'script': False, 'style': False, 'drawing': False, 'sliders': 0} and r['on']['drawing'] and r['on']['sliders'] == 2
            failures += not ok
            print(f'{"ok  " if ok else "FAIL"} turning the mod off in Sine removes the sliders and drawing; on brings them back: {r}', flush=True)

            r = js(REBUILD, 'glance-button-position', '#glance-controls-preview', '.glance-controls-slider')
            ok = r == {'open': 1, 'detachedStillOpen': True, 'afterRebuild': 0, 'reopened': 1, 'drawing': True, 'sliders': 2}
            failures += not ok
            print(f'{"ok  " if ok else "FAIL"} Sine rebuilds its list with the settings open: the observer goes at once, and comes back on reopening: {r}', flush=True)
            for c in LAST_CONFIGS:
                config(c)
    finally:
        srv.shutdown()
        if not keep:
            for f in OUT.glob('*.png'):
                f.unlink()
    print('PASS' if not failures else f'{failures} FAILED')
    sys.exit(1 if failures else 0)


if __name__ == '__main__':
    main()

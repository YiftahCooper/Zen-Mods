"""Capture the screenshots used in better-zen-folders/README.md.

Runs a disposable Zen with only this mod on a private, invisible Xvfb screen (see
development/tools/zenshot.py), builds a small neutral sidebar from a local test
server, and saves cropped PNGs to better-zen-folders/screenshots/.

Run (WSL, from anywhere; python3 without -I, because numpy is in the user site):

    ZENPROBE_ZEN=<path to Linux zen> ZENSHOT_XVFB=<unpacked Xvfb root> \
        python3 development/better-zen-folders/tools/readme_screenshots.py [shot ...]

With no shot names it captures all of them (when naming shots, put setup first).
--full also saves an uncropped screen per shot to .backup-scratch/bzf-shots/ for
checking crops. ZENSHOT_DISPLAY picks the private screen (default 127.0.0.1:98).
Never touches any other profile.

There is no shot of the drag destination chooser: it needs a real drag session.
Synthetic DragEvents pass the mod's start check, but the chooser then sees the pointer
as outside the window and the window as blurred, so it never appears.
"""
import base64, http.server, os, socketserver, struct, sys, threading, zlib
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / 'development' / 'tools'))
from zenshot import Screen, _png  # noqa: E402
import shutil, types, zenprobe  # noqa: E402

# zenprobe.install_mods copies each manifest file without creating its folder, and this
# mod's script lives in scripts/. Give zenprobe a copy() that creates the folder first.
zenprobe.shutil = types.SimpleNamespace(
    copytree=shutil.copytree,
    copy=lambda src, dst: (Path(dst).parent.mkdir(parents=True, exist_ok=True), shutil.copy(src, dst))[1])

MOD = REPO / 'better-zen-folders'
OUT = MOD / 'screenshots'
SCRATCH = REPO / '.backup-scratch' / 'bzf-shots'

PAGES = {
    'notes': 'Project notes', 'plan': 'Weekly plan', 'report': 'Quarterly report',
    'draft': 'Draft letter', 'specs': 'Design specs', 'budget': 'Budget sheet',
    'recipes': 'Recipes', 'travel': 'Travel ideas', 'reading': 'Reading list',
    'music': 'Music', 'news': 'Morning news', 'photos': 'Photo album', 'calendar': 'Calendar',
}
COLOURS = {'notes': '#5f95eb', 'plan': '#51c67c', 'report': '#e3bd41', 'draft': '#e76565',
           'specs': '#9b79ea', 'budget': '#ef8f4b', 'recipes': '#e46da9', 'travel': '#3ebcd2',
           'reading': '#5f95eb', 'music': '#9b79ea', 'news': '#e76565', 'photos': '#51c67c',
           'calendar': '#ef8f4b'}


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        slug = self.path.strip('/').split('?')[0]
        if slug == 'favicon.ico':
            self.send_response(404)
            self.end_headers()
            return
        title = PAGES.get(slug, 'Example page')
        colour = COLOURS.get(slug, '#888')
        svg = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">'
               f'<rect width="16" height="16" rx="4" fill="{colour}"/></svg>')
        icon = 'data:image/svg+xml;base64,' + base64.b64encode(svg.encode()).decode()
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.end_headers()
        self.wfile.write(f'<!doctype html><title>{title}</title><link rel="icon" href="{icon}">'
                         f'<body style="font:16px sans-serif;margin:40px;color:#333;background:#fafafa">'
                         f'<h1>{title}</h1><p>An example page.</p></body>'.encode())


PREFS = {
    # Light chrome and pages.
    'ui.systemUsesDarkTheme': 0, 'layout.css.prefers-color-scheme.content-override': 1,
    'browser.theme.content-theme': 1, 'browser.theme.toolbar-theme': 1,
    # Answer the one-time Folder URL Pins question in advance, as "Enable".
    'better-zen-folders.folder-url-pins-consent-version': 1,
    'zen.pinned-tab-manager.restore-pinned-tabs-to-pinned-url': False,
    'zen.view.sidebar-expanded': True,
}

LIB = r'''
const SP = Services.scriptSecurityManager.getSystemPrincipal();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(30); } return false; };
const T = window.__bzfShots = {
  sleep, until,
  ctl: () => window.__betterZenFoldersController,
  manager(name) { return (T.ctl()?.managers ?? T.ctl()?.options?.managers ?? []).find(m => m?.constructor?.name === name); },
  async tab(slug) {
    const url = arguments.length && slug ? T.base + '/' + slug : 'about:blank';
    const t = gBrowser.addTab(url, {triggeringPrincipal: SP, inBackground: true});
    await until(() => !t.hasAttribute('busy') && t.linkedBrowser.currentURI.spec === url && t.label !== url);
    return t;
  },
  center(el) { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; },
  mouse(type, x, y, target, button = 0, extra = {}) {
    const t = target || document.elementFromPoint(x, y);
    const C = type === 'contextmenu' || type.startsWith('mouse') ? MouseEvent : PointerEvent;
    t.dispatchEvent(new C(type, {bubbles: !['mouseenter','mouseleave'].includes(type), cancelable: true, composed: true,
      clientX: x, clientY: y, screenX: window.mozInnerScreenX + x, screenY: window.mozInnerScreenY + y,
      button, pointerId: 1, isPrimary: true, pointerType: 'mouse', ...extra}));
  },
  rect(el) { const r = el.getBoundingClientRect(); return {x: r.left, y: r.top, w: r.width, h: r.height}; },
  label(folder) { return folder.querySelector(':scope > .tab-group-label-container'); },
};
return true;
'''
WRAP = ('const args = arguments; return (async (arguments) => { const T = window.__bzfShots;'
        ' const {sleep, until} = T; %s })(args);')


def main():
    names = [a for a in sys.argv[1:] if not a.startswith('--')]
    full = '--full' in sys.argv
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), Handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{srv.server_address[1]}'
    OUT.mkdir(exist_ok=True)
    SCRATCH.mkdir(parents=True, exist_ok=True)
    display = os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:98')
    with Screen(display=display) as s, s.zen('bzf-shots', mods=[MOD], prefs=PREFS) as z:
        z.ready()
        js = lambda body, *a: z.m.chrome(WRAP % body, *a)
        z.m.chrome(LIB)
        js('T.base = arguments[0]; window.moveTo(0, 0); window.resizeTo(1280, 800); await sleep(800); return true;', base)
        for name in names or list(SHOTS):
            SHOTS[name](s, js, full)
    srv.shutdown()


def grab(s, name, crop, full):
    if full:
        s.grab(SCRATCH / f'{name}-full.png')
    w, h = s.grab(OUT / f'{name}.png', crop=crop)
    print(f'{name}.png {w}x{h}', flush=True)


SETUP = r'''
  document.querySelectorAll('zen-sidebar-notification').forEach(n => n.remove());
  gNavToolbox.style.width = '300px';
  const managers = T.ctl().adapters.managers;
  T.m = name => managers.find(m => m?.constructor?.name === name);
  const tabs = {};
  for (const slug of ['notes','plan','report','draft','specs','budget','recipes','travel','calendar','reading','news'])
    tabs[slug] = await T.tab(slug);
  gBrowser.pinTab(tabs.calendar);
  const work = gZenFolders.createFolder([tabs.notes, tabs.plan, tabs.report], {label: 'Work', renameFolder: false});
  await sleep(300);
  const docs = gZenFolders.createFolder([tabs.draft, tabs.specs, tabs.budget],
    {label: 'Docs', renameFolder: false, insertAfter: work.groupContainer.lastElementChild});
  await sleep(300);
  const home = gZenFolders.createFolder([tabs.recipes, tabs.travel], {label: 'Home', renameFolder: false});
  await sleep(300);
  const colours = T.m('FolderColorManager');
  colours.setPresetColor(work, 1); colours.setPresetColor(docs, 6); colours.setPresetColor(home, 4);
  gBrowser.selectedTab = tabs.reading;
  T.tabs = tabs; T.folders = {work, docs, home};
  await sleep(800);
  return {work: work.isConnected && docs.group === work, pinned: tabs.notes.pinned,
          managers: managers.map(m => m?.constructor?.name)};
'''


def setup(s, js, full):
    print(js(SETUP), flush=True)
    js(RECT)


# Rectangles come back in CSS pixels relative to the window, which sits at the screen's
# top-left corner, so they are also screen pixels.
RECT = r'''
  T.screenRect = el => { const r = el.getOuterScreenRect?.() ?? el.getBoundingClientRect();
    return {x: r.left - (el.getOuterScreenRect ? window.mozInnerScreenX : 0),
            y: r.top - (el.getOuterScreenRect ? window.mozInnerScreenY : 0), w: r.width, h: r.height}; };
  T.union = (...rs) => { rs = rs.filter(r => r && r.w > 0 && r.h > 0);
    const x = Math.min(...rs.map(r => r.x)), y = Math.min(...rs.map(r => r.y));
    return {x, y, w: Math.max(...rs.map(r => r.x + r.w)) - x, h: Math.max(...rs.map(r => r.y + r.h)) - y}; };
  T.openContext = async (target, popupId) => {
    const popup = document.getElementById(popupId);
    const shown = new Promise(r => popup.addEventListener('popupshown', r, {once: true}));
    const [x, y] = T.center(target);
    T.mouse('contextmenu', x + 20, y, target, 2);
    await Promise.race([shown, sleep(3000)]); await sleep(400);
    return popup.state;
  };
  T.closeMenus = async () => { for (const p of document.querySelectorAll('menupopup, panel'))
    if (p.state === 'open' || p.state === 'showing') p.hidePopup(); await sleep(400); };
  return true;
'''


def pad(r, p=8):
    return (r['x'] - p, r['y'] - p, r['w'] + 2 * p, r['h'] + 2 * p)


def sticky_and_colours(s, js, full):
    """Two crops side by side: Work open, then Work collapsed with its two Sticky tabs."""
    area = js('''
      const v = T.m('StickyFolderVisibilityManager');
      v.setSticky(T.tabs.plan, true); v.setSticky(T.tabs.specs, true);
      T.folders.work.collapsed = false; await sleep(1200);
      return T.union(T.screenRect(T.tabs.calendar), T.screenRect(T.folders.home));''')
    crop = (0, area['y'] - 10, 300, area['h'] + 20)
    a, b = SCRATCH / 'sticky-open.png', SCRATCH / 'sticky-collapsed.png'
    s.grab(a, crop=crop)
    js('T.folders.work.collapsed = true; await sleep(1500); return true;')
    s.grab(b, crop=crop)
    if full:
        s.grab(SCRATCH / 'sticky-and-colours-full.png')
    side_by_side(a, b, OUT / 'sticky-and-colours.png')


def load_png(path):
    """Read back a PNG written by zenshot (8-bit RGB, filter type 0 on every row)."""
    import numpy as np
    data = Path(path).read_bytes()
    w, h = struct.unpack('>II', data[16:24])
    pos, idat = 8, b''
    while pos < len(data):
        n, tag = struct.unpack('>I4s', data[pos:pos + 8])
        if tag == b'IDAT':
            idat += data[pos + 8:pos + 8 + n]
        pos += 12 + n
    return np.frombuffer(zlib.decompress(idat), 'u1').reshape(h, 1 + w * 3)[:, 1:].reshape(h, w, 3)


def side_by_side(a, b, out, gap=24):
    import numpy as np
    left, right = load_png(a), load_png(b)
    h = max(left.shape[0], right.shape[0])
    bg = left[0, 0]
    canvas = np.empty((h, left.shape[1] + gap + right.shape[1], 3), 'u1')
    canvas[:] = bg
    canvas[:left.shape[0], :left.shape[1]] = left
    canvas[:, left.shape[1] + gap // 2 - 1:left.shape[1] + gap // 2 + 1] = (bg.astype(int) * 0.8).astype('u1')
    canvas[:right.shape[0], left.shape[1] + gap:] = right
    _png(out, canvas.shape[1], h, canvas.tobytes())
    print(f'{out.name} {canvas.shape[1]}x{h}', flush=True)


def folder_preview(s, js, full):
    r = js('''
      const work = T.folders.work; work.collapsed = true; await sleep(800);
      const label = T.label(work), popup = document.getElementById('zen-folder-tabs-popup');
      const shown = new Promise(r => popup.addEventListener('popupshown', r, {once: true}));
      const [x, y] = T.center(label);
      T.mouse('mouseenter', x, y, label); T.mouse('mouseover', x, y, label);
      await Promise.race([shown, sleep(4000)]); await sleep(600);
      return {state: popup.state, pref: Services.prefs.getBoolPref('zen.folders.search.enabled', null),
              rect: T.union(T.screenRect(label), T.screenRect(popup))};''')
    print(r, flush=True)
    if r['state'] == 'open':
        grab(s, 'folder-preview', pad(r['rect'], 10), full)
    js('await T.closeMenus(); return true;')


def folder_menu(s, js, full):
    r = js('''
      const label = T.label(T.folders.work);
      const state = await T.openContext(label, 'zenFolderActions');
      const popup = document.getElementById('zenFolderActions');
      const items = [...popup.children].filter(c => !c.hidden && c.localName !== 'menuseparator').map(c => c.label);
      return {state, items, rect: T.union(T.screenRect(label), T.screenRect(popup))};''')
    print(r, flush=True)
    if r['state'] == 'open':
        grab(s, 'folder-menu', pad(r['rect'], 10), full)


def folder_colour(s, js, full):
    r = js('''
      const popup = document.getElementById('zenFolderActions');
      if (popup.state !== 'open') await T.openContext(T.label(T.folders.work), 'zenFolderActions');
      popup.activateItem(document.getElementById('better-zen-folders-folder-colour')); await sleep(1200);
      const panel = document.querySelector('panel.better-zen-folders-colour-panel');
      return {state: panel?.state, rect: panel && T.union(T.screenRect(T.label(T.folders.work)), T.screenRect(panel))};''')
    print(r, flush=True)
    if r['state'] == 'open':
        grab(s, 'folder-colour', pad(r['rect'], 10), full)
    js('await T.closeMenus(); return true;')


def pinned_url(s, js, full):
    r = js('''
      const tab = T.tabs.plan, menu = document.getElementById('tabContextMenu');
      await T.openContext(tab, 'tabContextMenu');
      let sub = document.getElementById('better-zen-folders-url-pin-menu');
      const pin = [...sub.querySelectorAll('menuitem')].find(i => i.label === 'Pin URL' && !i.hidden);
      if (pin) { sub.openMenu(true); await sleep(400); sub.menupopup.activateItem(pin); await sleep(800); }
      await T.closeMenus(); await sleep(600);
      await T.openContext(tab, 'tabContextMenu');
      sub = document.getElementById('better-zen-folders-url-pin-menu');
      const shown = new Promise(r => sub.menupopup.addEventListener('popupshown', r, {once: true}));
      sub.openMenu(true); await Promise.race([shown, sleep(2000)]); await sleep(500);
      return {pinned: !!pin, badge: !!tab.querySelector('.better-zen-folders-url-pin'), sub: sub.menupopup.state,
              items: [...sub.menupopup.children].filter(c => !c.hidden).map(c => c.label),
              rect: T.union(T.screenRect(tab), T.screenRect(menu), T.screenRect(sub.menupopup)),
              cut: T.screenRect(sub.menupopup)};''')
    print(r, flush=True)
    if r['sub'] == 'open':
        # The tab menu is long: stop a little below the submenu.
        x, y, w, _ = pad(r['rect'], 10)
        grab(s, 'pinned-url', (x, y, w, r['cut']['y'] + r['cut']['h'] + 3 - y), full)
    js('await T.closeMenus(); return true;')


SHOTS = {'setup': setup, 'sticky-and-colours': sticky_and_colours, 'folder-preview': folder_preview,
         'folder-menu': folder_menu, 'folder-colour': folder_colour, 'pinned-url': pinned_url}

if __name__ == '__main__':
    main()



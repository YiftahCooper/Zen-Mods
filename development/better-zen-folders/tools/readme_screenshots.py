"""Capture the screenshots used in better-zen-folders/README.md.

Runs a disposable Zen with only this mod on a private, invisible Xvfb screen (see
development/tools/zenshot.py) at double resolution, builds a small sidebar of
fictional sites from a local test server, and saves cropped PNGs to
better-zen-folders/screenshots/.

Run (WSL, from anywhere; python3 without -I, because numpy is in the user site):

    ZENSHOT_DISPLAY=127.0.0.1:91 python3 development/better-zen-folders/tools/readme_screenshots.py [shot ...]

With no shot names it captures all of them (when naming shots, put setup first;
'first-run' uses a second, fresh profile).
--full also saves an uncropped screen per shot to .backup-scratch/bzf-shots/ for
checking crops. ZENSHOT_DISPLAY picks the private screen (default 127.0.0.1:98);
ZENPROBE_ZEN and ZENSHOT_XVFB override the Zen build and the unpacked Xvfb.
Never touches any other profile.

There is no shot of the drag destination list: it needs a real drag session.
Synthetic DragEvents pass the mod's start check, but the list then sees the pointer
as outside the window, so it never appears; and on Xvfb a real (XTEST) drag fires
dragstart but Gecko never starts the drag session (checked with Zen 1.25.1b).
"""
import base64, html, http.server, os, re, socketserver, struct, sys, threading, zlib
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / 'development' / 'tools'))
from zenshot import Screen, _png  # noqa: E402


MOD = REPO / 'better-zen-folders'
OUT = MOD / 'screenshots'
SCRATCH = REPO / '.backup-scratch' / 'bzf-shots'
SIDEBAR = 268  # CSS pixels: a typical sidebar width

# Fictional sites. Each gets a favicon like a real site's: a coloured rounded square
# with a white Lucide glyph (Lucide is ISC-licensed and ships in this repo's zen-icons).
PAGES = {
    'calendar': ('Calendar', '#e5484d', 'calendar-days'),
    'chat': ('Team chat', '#7c5cdb', 'message-square-text'),
    'plan': ('Weekly plan', '#3b82f6', 'kanban'),
    'report': ('Quarterly report', '#16a34a', 'chart-column'),
    'notes': ('Meeting notes', '#eab308', 'notebook-pen'),
    'brand': ('Brand guide', '#db2777', 'pen-tool'),
    'specs': ('Design specs', '#f97316', 'layout-grid'),
    'slides': ('Launch slides', '#0ea5e9', 'presentation'),
    'recipes': ('Recipes', '#ea580c', 'chef-hat'),
    'trip': ('Trip to Lisbon', '#0d9488', 'luggage'),
    'budget': ('Home budget', '#65a30d', 'piggy-bank'),
    'news': ('Morning news', '#475569', 'newspaper'),
    'reading': ('Reading list', '#a16207', 'book-open'),
    'music': ('Focus music', '#c026d3', 'headphones'),
    'mail': ('Inbox', '#2563eb', 'mailbox'),
    'shop': ('Shopping list', '#dc2626', 'shopping-cart'),
}
LUCIDE = REPO / 'zen-icons' / 'lucide'


def favicon(colour, icon):
    """A 32x32 SVG favicon: rounded square in `colour`, white Lucide glyph."""
    inner = ''
    path = LUCIDE / f'{icon}.svg'
    if path.exists():
        body = path.read_text()
        inner = body[body.index('>', body.index('<svg')) + 1:body.rindex('</svg>')]
        inner = re.sub(r'<!--.*?-->', '', inner, flags=re.S)
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">'
            f'<rect width="32" height="32" rx="8" fill="{colour}"/>'
            '<g transform="translate(6 6) scale(0.8333)" fill="none" stroke="#fff" stroke-width="2.2"'
            f' stroke-linecap="round" stroke-linejoin="round">{inner}</g></svg>')


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        from urllib.parse import parse_qs, urlsplit
        parts = urlsplit(self.path)
        slug = parts.path.strip('/')
        if slug == 'favicon.ico':
            self.send_response(404)
            self.end_headers()
            return
        query = parse_qs(parts.query)
        title, colour, icon = PAGES.get(slug, (None, '#64748b', 'globe'))
        title = query.get('t', [title or 'Example page'])[0]
        colour = query.get('c', [colour])[0]
        icon = query.get('i', [icon])[0]
        href = 'data:image/svg+xml;base64,' + base64.b64encode(favicon(colour, icon).encode()).decode()
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.end_headers()
        self.wfile.write(f'<!doctype html><meta charset="utf-8"><title>{html.escape(title)}</title>'
                         f'<link rel="icon" href="{href}">'
                         '<body style="font:16px system-ui,sans-serif;margin:48px;color:#333;background:#fafafa">'
                         f'<h1>{html.escape(title)}</h1><p>An example page.</p></body>'.encode())


PREFS = {
    # Light chrome and pages.
    'ui.systemUsesDarkTheme': 0, 'layout.css.prefers-color-scheme.content-override': 1,
    'browser.theme.content-theme': 1, 'browser.theme.toolbar-theme': 1,
    # Answer the one-time Pinned URLs in Folders question in advance, as "Enable".
    'better-zen-folders.folder-url-pins-consent-version': 1,
    'zen.pinned-tab-manager.restore-pinned-tabs-to-pinned-url': False,
    'zen.view.sidebar-expanded': True,
    'sine.is-cosine': False,
}

LIB = r"""
const SP = Services.scriptSecurityManager.getSystemPrincipal();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(30); } return false; };
const T = window.__bzfShots = {
  sleep, until,
  async tab(slug) {
    const url = T.base + '/' + slug;
    const t = gBrowser.addTab(url, {triggeringPrincipal: SP, inBackground: true});
    await until(() => !t.hasAttribute('busy') && t.linkedBrowser.currentURI.spec === url && t.label !== url);
    return t;
  },
  center(el) { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; },
  mouse(type, x, y, target, button = 0) {
    const t = target || document.elementFromPoint(x, y);
    const C = type === 'contextmenu' || type.startsWith('mouse') ? MouseEvent : PointerEvent;
    t.dispatchEvent(new C(type, {bubbles: !['mouseenter','mouseleave'].includes(type), cancelable: true, composed: true,
      clientX: x, clientY: y, screenX: window.mozInnerScreenX + x, screenY: window.mozInnerScreenY + y,
      button, pointerId: 1, isPrimary: true, pointerType: 'mouse'}));
  },
  label(folder) { return folder.querySelector(':scope > .tab-group-label-container'); },
  // Rectangles in CSS pixels relative to the window, which fills the screen from its
  // top-left corner, so they are also screen positions.
  screenRect(el) { const o = el.getOuterScreenRect?.();
    if (o) return {x: o.left - window.mozInnerScreenX, y: o.top - window.mozInnerScreenY, w: o.width, h: o.height};
    const r = el.getBoundingClientRect(); return {x: r.left, y: r.top, w: r.width, h: r.height}; },
  union(...rs) { rs = rs.filter(r => r && r.w > 0 && r.h > 0);
    const x = Math.min(...rs.map(r => r.x)), y = Math.min(...rs.map(r => r.y));
    return {x, y, w: Math.max(...rs.map(r => r.x + r.w)) - x, h: Math.max(...rs.map(r => r.y + r.h)) - y}; },
  async openContext(target, popupId) {
    const popup = document.getElementById(popupId);
    const shown = new Promise(r => popup.addEventListener('popupshown', r, {once: true}));
    const [x, y] = T.center(target);
    T.mouse('contextmenu', x + 20, y, target, 2);
    await Promise.race([shown, sleep(3000)]); await sleep(400);
    return popup.state;
  },
  async openSubmenu(menu) {
    const shown = new Promise(r => menu.menupopup.addEventListener('popupshown', r, {once: true}));
    menu.openMenu(true); await Promise.race([shown, sleep(2000)]); await sleep(500);
    return menu.menupopup.state;
  },
  async closeMenus() { for (const p of document.querySelectorAll('menupopup, panel'))
    if (p.state === 'open' || p.state === 'showing') p.hidePopup(); await sleep(400); },
};
return true;
"""
WRAP = ('const args = arguments; return (async (arguments) => { const T = window.__bzfShots;'
        ' const sleep = ms => new Promise(r => setTimeout(r, ms));'
        ' const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) {'
        ' if (fn()) return true; await sleep(30); } return false; }; %s })(args);')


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
    with Screen(size=(1280, 1000), scale=2, display=display) as s, \
            s.zen('bzf-shots', mods=[MOD], prefs=PREFS) as z:
        z.ready()
        s.fit(z)
        js = lambda body, *a: z.m.chrome(WRAP % body, *a)
        z.m.chrome(LIB)
        js('T.base = arguments[0]; await sleep(800); return true;', base)
        for name in names or list(SHOTS):
            if name in SHOTS:
                SHOTS[name](s, js, full)
    if not names or 'first-run' in names:
        with Screen(size=(1280, 800), scale=2, display=display) as s:
            first_run(s, full)
    srv.shutdown()


def first_run(s, full):
    """The one-time Pinned URLs in Folders question, in a fresh profile that hasn't answered it
    (with Zen's startup reset on, so the dialog shows its longer form)."""
    prefs = {k: v for k, v in PREFS.items() if k != 'better-zen-folders.folder-url-pins-consent-version'}
    prefs['zen.pinned-tab-manager.restore-pinned-tabs-to-pinned-url'] = True
    with s.zen('bzf-shots-first-run', mods=[MOD], prefs=prefs) as z:
        z.ready()
        s.fit(z)
        r = z.m.chrome(WRAP % FIRST_RUN)
        print(r, flush=True)
        if r:
            grab(s, 'first-run', pad(r, 16), full)


FIRST_RUN = r"""
  await until(() => document.querySelector('#window-modal-dialog .dialogBox')?.getBoundingClientRect().height > 100, 15000);
  await sleep(800);
  const box = document.querySelector('#window-modal-dialog .dialogBox');
  if (!box) return null;
  const r = box.getBoundingClientRect();
  return {x: r.left, y: r.top, w: r.width, h: r.height};
"""


def grab(s, name, crop, full):
    if full:
        s.grab(SCRATCH / f'{name}-full.png')
    w, h = s.grab(OUT / f'{name}.png', crop=crop)
    print(f'{name}.png {w}x{h}', flush=True)


def pad(r, p=8):
    return (r['x'] - p, r['y'] - p, r['w'] + 2 * p, r['h'] + 2 * p)


SETUP = r"""
  document.querySelectorAll('zen-sidebar-notification').forEach(n => n.remove());
  gNavToolbox.style.width = arguments[0] + 'px';
  const managers = window.__betterZenFoldersController.adapters.managers;
  T.m = name => managers.find(m => m?.constructor?.name === name);
  const tabs = {};
  for (const slug of ['calendar','mail','chat','plan','report','brand','specs','slides','recipes','trip','news','reading'])
    tabs[slug] = await T.tab(slug);
  gBrowser.pinTab(tabs.calendar); gBrowser.pinTab(tabs.mail);
  const work = gZenFolders.createFolder([tabs.chat, tabs.plan, tabs.report], {label: 'Work', renameFolder: false});
  await sleep(300);
  const design = gZenFolders.createFolder([tabs.brand, tabs.specs, tabs.slides],
    {label: 'Design', renameFolder: false, insertAfter: work.groupContainer.lastElementChild});
  await sleep(300);
  const home = gZenFolders.createFolder([tabs.recipes, tabs.trip], {label: 'Home', renameFolder: false});
  await sleep(300);
  const colours = T.m('FolderColorManager');
  colours.setPresetColor(work, 1); colours.setPresetColor(design, 6); colours.setPresetColor(home, 4);
  const sticky = T.m('StickyFolderVisibilityManager');
  sticky.setSticky(tabs.plan, true); sticky.setSticky(tabs.specs, true);
  gBrowser.selectedTab = tabs.news;
  T.tabs = tabs; T.folders = {work, design, home};
  await sleep(1000);
  return {nested: design.group === work, pinned: tabs.chat.pinned};
"""


def setup(s, js, full):
    print(js(SETUP, SIDEBAR), flush=True)


SCROLL_TOP = r"""
  // Scroll the Space's tab list back to the top (Zen keeps the selected tab in view).
  for (const el of gNavToolbox.querySelectorAll('*')) if (el.scrollTop > 0) el.scrollTop = 0;
  await sleep(500);
  return T.union(T.screenRect(T.tabs.calendar), T.screenRect(T.folders.home));
"""


def sidebar_crop(js):
    """From the first pinned tab to the end of the Home folder, full sidebar width."""
    a = js(SCROLL_TOP)
    return (0, a['y'] - 8, SIDEBAR - 8, a['h'] + 16)


def sticky_and_colours(s, js, full):
    """Two crops side by side: Work open, then Work collapsed with its two Sticky tabs."""
    js('T.folders.work.collapsed = false; await sleep(1200); return true;')
    a, b = SCRATCH / 'sticky-open.png', SCRATCH / 'sticky-collapsed.png'
    s.grab(a, crop=sidebar_crop(js))
    js('T.folders.work.collapsed = true; await sleep(1500); return true;')
    s.grab(b, crop=sidebar_crop(js))
    if full:
        s.grab(SCRATCH / 'sticky-and-colours-full.png')
    side_by_side(a, b, OUT / 'sticky-and-colours.png', s.scale)
    js('T.folders.work.collapsed = false; await sleep(1200); return true;')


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


def side_by_side(a, b, out, scale=1, gap=24):
    import numpy as np
    gap *= scale
    left, right = load_png(a), load_png(b)
    h = max(left.shape[0], right.shape[0])
    bg = left[0, 0]
    canvas = np.empty((h, left.shape[1] + gap + right.shape[1], 3), 'u1')
    canvas[:] = bg
    canvas[:left.shape[0], :left.shape[1]] = left
    mid = left.shape[1] + gap // 2
    canvas[:, mid - scale:mid + scale] = (bg.astype(int) * 0.8).astype('u1')
    canvas[:right.shape[0], left.shape[1] + gap:] = right
    _png(out, canvas.shape[1], h, canvas.tobytes())
    print(f'{out.name} {canvas.shape[1]}x{h}', flush=True)


NEW_TAB_BUTTON = r"""
  Services.prefs.setStringPref('better-zen-folders.new-tab-button-visibility', 'always'); await sleep(600);
  return T.union(T.screenRect(T.label(T.folders.home)), T.screenRect(T.tabs.trip));
"""


def new_tab_button(s, js, full):
    """The folder + button. It shows on hover; it is set to Always Visible here,
    because synthetic events don't trigger :hover."""
    r = js(NEW_TAB_BUTTON)
    grab(s, 'new-tab-button', (0, r['y'] - 6, SIDEBAR, r['h'] + 12), full)
    js("Services.prefs.clearUserPref('better-zen-folders.new-tab-button-visibility'); await sleep(400); return true;")


FOLDER_MENU = r"""
  const label = T.label(T.folders.work);
  const state = await T.openContext(label, 'zenFolderActions');
  const popup = document.getElementById('zenFolderActions');
  const items = [...popup.children].filter(c => !c.hidden && c.localName !== 'menuseparator').map(c => c.label);
  return {state, items, rect: T.union(T.screenRect(label), T.screenRect(popup))};
"""


def folder_menu(s, js, full):
    r = js(FOLDER_MENU)
    print(r, flush=True)
    if r['state'] == 'open':
        x, y, w, h = pad(r['rect'], 10)
        grab(s, 'folder-menu', (0, y, x + w, h), full)


MOVE_TO_FOLDER = r"""
  await T.closeMenus();
  const popup = document.getElementById('zenFolderActions');
  await T.openContext(T.label(T.folders.home), 'zenFolderActions');
  const menu = document.getElementById('better-zen-folders-move-folder');
  const state = await T.openSubmenu(menu);
  return {state, items: [...menu.menupopup.children].filter(c => !c.hidden).map(c => c.label),
          popup: T.screenRect(popup), sub: T.screenRect(menu.menupopup), menu: T.screenRect(menu)};
"""


def move_to_folder(s, js, full):
    r = js(MOVE_TO_FOLDER)
    print(r, flush=True)
    if r['state'] == 'open':
        # The folder menu around Move to Folder, and the open submenu.
        top = min(r['menu']['y'] - 70, r['sub']['y'] - 10)
        bottom = max(r['menu']['y'] + r['menu']['h'] + 70, r['sub']['y'] + r['sub']['h'] + 10)
        left = r['popup']['x'] - 10
        right = r['sub']['x'] + r['sub']['w'] + 10
        grab(s, 'move-to-folder', (left, top, right - left, bottom - top), full)
    js('await T.closeMenus(); return true;')


FOLDER_COLOUR = r"""
  await T.closeMenus();
  const popup = document.getElementById('zenFolderActions');
  await T.openContext(T.label(T.folders.work), 'zenFolderActions');
  popup.activateItem(document.getElementById('better-zen-folders-folder-colour')); await sleep(1200);
  const panel = document.querySelector('panel.better-zen-folders-colour-panel');
  return {state: panel?.state, rect: panel && T.union(T.screenRect(T.label(T.folders.work)), T.screenRect(panel))};
"""


def folder_colour(s, js, full):
    r = js(FOLDER_COLOUR)
    print(r, flush=True)
    if r['state'] == 'open':
        x, y, w, h = pad(r['rect'], 10)
        grab(s, 'folder-colour', (0, y, x + w, h), full)
    js('await T.closeMenus(); return true;')


PINNED_URL = r"""
  const tab = T.tabs.plan, menu = document.getElementById('tabContextMenu');
  await T.openContext(tab, 'tabContextMenu');
  let sub = document.getElementById('better-zen-folders-url-pin-menu');
  const pin = [...sub.querySelectorAll('menuitem')].find(i => i.label === 'Pin URL' && !i.hidden);
  if (pin) { sub.openMenu(true); await sleep(400); sub.menupopup.activateItem(pin); await sleep(800); }
  await T.closeMenus(); await sleep(600);
  await T.openContext(tab, 'tabContextMenu');
  sub = document.getElementById('better-zen-folders-url-pin-menu');
  await T.openSubmenu(sub);
  return {pinned: !!pin, badge: !!tab.querySelector('.better-zen-folders-url-pin'), sub: sub.menupopup.state,
          items: [...sub.menupopup.children].filter(c => !c.hidden).map(c => c.label),
          tab: T.screenRect(tab), menu: T.screenRect(sub), cut: T.screenRect(sub.menupopup)};
"""


def pinned_url(s, js, full):
    r = js(PINNED_URL)
    print(r, flush=True)
    if r['sub'] == 'open':
        # The tab menu is long: show from just above the tab to a little below the submenu.
        top = r['tab']['y'] - 8
        bottom = max(r['cut']['y'] + r['cut']['h'], r['menu']['y'] + r['menu']['h']) + 10
        grab(s, 'pinned-url', (0, top, r['cut']['x'] + r['cut']['w'] + 10, bottom - top), full)
    js('await T.closeMenus(); return true;')


STICKY_MARKER = r"""
  const work = T.folders.work; work.collapsed = true; await sleep(1200);
  Services.prefs.setStringPref('better-zen-folders.sticky-marker', arguments[0]); await sleep(800);
  for (const el of gNavToolbox.querySelectorAll('*')) if (el.scrollTop > 0) el.scrollTop = 0;
  await sleep(400);
  return T.union(T.screenRect(T.label(work)), T.screenRect(T.tabs.plan), T.screenRect(T.tabs.specs));
"""


def sticky_markers(s, js, full):
    """The closed Work folder with each Sticky Marker choice, side by side."""
    files = []
    for value in ('underline', 'corner'):
        r = js(STICKY_MARKER, value)
        files.append(SCRATCH / f'sticky-marker-{value}.png')
        s.grab(files[-1], crop=(0, r['y'] - 8, SIDEBAR - 8, r['h'] + 16))
    side_by_side(*files, OUT / 'sticky-markers.png', s.scale)
    js("Services.prefs.clearUserPref('better-zen-folders.sticky-marker'); T.folders.work.collapsed = false;"
       " await sleep(1200); return true;")


PREVIEW_TREE = r"""
  const tabs = {};
  for (const slug of ['budget', 'shop', 'reading', 'music']) tabs[slug] = await T.tab(slug);
  const weekend = gZenFolders.createFolder([tabs.budget, tabs.shop], {label: 'Weekend', renameFolder: false});
  await sleep(300);
  const media = gZenFolders.createFolder([tabs.reading],
    {label: 'Media', renameFolder: false, insertAfter: weekend.groupContainer.lastElementChild});
  await sleep(300);
  const music = gZenFolders.createFolder([tabs.music],
    {label: 'Music', renameFolder: false, insertAfter: media.groupContainer.lastElementChild});
  await sleep(300);
  T.colours = T.m('FolderColorManager');
  T.colours.setPresetColor(weekend, 5); T.colours.setPresetColor(media, 7); T.colours.setPresetColor(music, 8);
  T.folders.work.collapsed = true; T.folders.home.collapsed = true;
  weekend.collapsed = true; await sleep(1200);
  T.folders.weekend = weekend;
  return {nested: media.group === weekend && music.group === media};
"""

OPEN_PREVIEW = r"""
  await T.closeMenus();
  const label = T.label(T.folders.weekend), popup = document.getElementById('zen-folder-tabs-popup');
  const [x, y] = T.center(label);
  T.mouse('mouseout', x, y, label); T.mouse('mouseleave', x, y, label); await sleep(600);
  Services.prefs.setStringPref('better-zen-folders.preview-subfolders', arguments[0]); await sleep(500);
  const shown = new Promise(r => popup.addEventListener('popupshown', r, {once: true}));
  T.mouse('mouseenter', x, y, label); T.mouse('mouseover', x, y, label);
  await Promise.race([shown, sleep(4000)]); await sleep(900);
  return {state: popup.state, label: T.screenRect(label), popup: T.screenRect(popup)};
"""

PREVIEW_KINDS = {'expanded': 'all-open', 'children': 'first-level-open', 'collapsed': 'all-closed', 'hide': 'not-shown'}


def folder_previews(s, js, full):
    """The folder preview of Weekend{Media{Music}} with each Subfolders in the Folder
    Preview choice, all at the size of the tallest (All Open)."""
    print(js(PREVIEW_TREE), flush=True)
    box = None
    for value, name in PREVIEW_KINDS.items():
        r = js(OPEN_PREVIEW, value)
        print(name, r, flush=True)
        if r['state'] != 'open':
            continue
        if box is None:
            p = r['popup']
            box = (p['x'] - 4, p['y'] - 12, p['w'] + 16, p['h'] + 24)  # not the sidebar's edge
        grab(s, f'preview-{name}', box, full)
    js("await T.closeMenus(); Services.prefs.clearUserPref('better-zen-folders.preview-subfolders'); return true;")


OPEN_SETTINGS = r"""
  await T.closeMenus();
  Services.prefs.setStringPref('better-zen-folders.preset-colour-8', '#8f5bd9');
  const id = arguments[0];
  const tab = gBrowser.addTrustedTab('about:preferences'); gBrowser.selectedTab = tab;
  await until(() => tab.linkedBrowser.contentWindow?.document?.querySelector(`.sineItem[mod-id="${id}"]`), 20000);
  const w = tab.linkedBrowser.contentWindow; w.gotoPref('paneSineMods'); await sleep(800);
  w.document.querySelector(`.sineItem[mod-id="${id}"] .sineItemConfigureButton`).click();
  await until(() => w.document.getElementById('better-zen-folders-preset-colours'), 15000); await sleep(1500);
  T.settings = {tab, w, dialog: w.document.querySelector(`.sineItem[mod-id="${id}"] dialog`)};
  return true;
"""

SETTINGS_RECT = r"""
  const {tab, w, dialog} = T.settings, d = w.document, o = tab.linkedBrowser.getBoundingClientRect();
  const at = el => { const r = el.getBoundingClientRect(); return {x: o.left + r.left, y: o.top + r.top, w: r.width, h: r.height}; };
  const [first, last] = arguments[0].map(id => id === 'dialog' ? dialog : d.getElementById(id) ?? d.querySelector(id));
  if (first === dialog) dialog.scrollTop = 0; else first.scrollIntoView({block: 'center'});
  await sleep(500);
  const a = at(first), b = at(last), box = at(dialog);
  return {x: box.x, w: box.w, top: a.y, bottom: b.y + b.h};
"""


def settings(s, js, full):
    """The top of the settings window, and its Folder Colours group with one preset changed."""
    import json as _json
    js(OPEN_SETTINGS, _json.loads((MOD / 'theme.json').read_text())['id'])
    r = js(SETTINGS_RECT, ['dialog', '#better-zen-folders-subfolder-collapse-policy'])
    grab(s, 'settings', (r['x'], r['top'], r['w'], r['bottom'] - r['top'] + 4), full)
    r = js(SETTINGS_RECT, ['#better-zen-folders-use-space-colour', '#better-zen-folders-preset-colours'])
    grab(s, 'settings-colours', (r['x'], r['top'] - 32, r['w'], r['bottom'] - r['top'] + 40), full)


DRAWN_ROW = r"""
  const {tab, w, dialog} = T.settings, d = w.document, o = tab.linkedBrowser.getBoundingClientRect();
  const row = d.getElementById(arguments[0]); row.scrollIntoView({block: 'center'}); await sleep(600);
  const box = dialog.getBoundingClientRect(), r = row.getBoundingClientRect();
  return {x: o.left + box.left, y: o.top + r.top, w: box.width, h: r.height, drawn: !!row.querySelector('.bzf-drawn')};
"""


def drawn_settings(s, js, full):
    """Sticky Marker and Subfolders in the Folder Preview in the settings window: each
    choice drawn (0.3.38), the defaults chosen, preset colours at their defaults."""
    import json as _json
    if not js('return !!T.settings;'):
        js(OPEN_SETTINGS, _json.loads((MOD / 'theme.json').read_text())['id'])
    saved = js("const v = Services.prefs.getStringPref('better-zen-folders.preset-colour-8', '');"
               " Services.prefs.clearUserPref('better-zen-folders.preset-colour-8');"
               " Services.prefs.clearUserPref('better-zen-folders.preview-subfolders');"
               " Services.prefs.clearUserPref('better-zen-folders.sticky-marker'); await sleep(600); return v;")
    # Park the pointer in the screen's corner, so no choice shows its hover tint.
    import xdo_helpers
    xdo_helpers.xdo('mousemove', str(s.size[0] - 2), str(s.size[1] - 2))
    for name, row in (('settings-sticky-marker', 'better-zen-folders-sticky-marker'),
                      ('settings-preview-subfolders', 'better-zen-folders-preview-subfolders')):
        r = js(DRAWN_ROW, row)
        print(name, r, flush=True)
        grab(s, name, (r['x'], r['y'] - 2, r['w'], r['h'] + 6), full)
    if saved:
        js("Services.prefs.setStringPref('better-zen-folders.preset-colour-8', arguments[0]); return true;", saved)


SHOTS = {'setup': setup, 'sticky-and-colours': sticky_and_colours, 'sticky-markers': sticky_markers,
         'new-tab-button': new_tab_button, 'folder-menu': folder_menu, 'move-to-folder': move_to_folder,
         'folder-colour': folder_colour, 'pinned-url': pinned_url, 'folder-previews': folder_previews,
         'settings': settings, 'drawn-settings': drawn_settings}

if __name__ == '__main__':
    main()

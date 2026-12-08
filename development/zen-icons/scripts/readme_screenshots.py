"""Capture the screenshots used in zen-icons/README.md.

Runs a disposable Zen on a private, invisible Xvfb screen at double resolution (see
development/tools/zenshot.py), builds a small neutral sidebar from a local test server,
and saves cropped PNGs to zen-icons/screenshots/. The folder-colour shot runs a second
disposable Zen with Better Zen Folders as well. Only one Zen runs at a time.

Run (WSL, from anywhere; python3 without -I, because numpy is in the user site):

    ZENSHOT_DISPLAY=127.0.0.1:92 python3 development/zen-icons/scripts/readme_screenshots.py [shot ...]

With no shot names it captures all of them. --full also saves an uncropped screen per
shot to .backup-scratch/zen-icons-shots/ for checking crops. ZENSHOT_DISPLAY picks the
private screen (default 127.0.0.1:98). Never touches any other profile.

Colour emoji and Segoe UI come from the fonts zenshot finds (see zenshot.py). The
custom-icon pack is drawn by this script (simple shapes, no third-party artwork) into
the disposable profile's zen-icon-packs folder.
"""
import base64, http.server, json, os, socketserver, sys, threading
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / 'development' / 'tools'))
from zenshot import Screen, _png  # noqa: E402

MOD = REPO / 'zen-icons'
BZF = REPO / 'better-zen-folders'
OUT = MOD / 'screenshots'
SCRATCH = REPO / '.backup-scratch' / 'zen-icons-shots'

PAGES = {
    'reading': ('Reading list', '#5f95eb'), 'notes': ('Project notes', '#51c67c'),
    'plan': ('Weekly plan', '#e3bd41'), 'recipes': ('Recipes', '#e46da9'),
    'travel': ('Travel ideas', '#3ebcd2'), 'music': ('Music', '#9b79ea'),
    'news': ('Morning news', '#e76565'), 'budget': ('Budget sheet', '#ef8f4b'),
    'garden': ('Garden journal', '#6fbf5a'), 'photos': ('Photo album', '#d98b4a'),
    'mail': ('Inbox', '#4a7fd9'),
    # No icon: these tabs show Zen's blank square (blank-tabs shot).
    'draft': ('Draft letter', None), 'scratch': ('Scratch pad', None),
}


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        slug = self.path.strip('/').split('?')[0]
        if slug not in PAGES:
            self.send_response(404)
            self.end_headers()
            return
        title, colour = PAGES[slug]
        svg = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">'
               f'<rect width="16" height="16" rx="4" fill="{colour}"/></svg>')
        icon = 'data:image/svg+xml;base64,' + base64.b64encode(svg.encode()).decode() if colour else ''
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.end_headers()
        link = f'<link rel="icon" href="{icon}">' if icon else ''
        self.wfile.write(f'<!doctype html><title>{title}</title>{link}'
                         f'<body style="font:16px sans-serif;margin:40px;color:#333;background:#fafafa">'
                         f'<h1>{title}</h1><p>An example page.</p></body>'.encode())


# --- A small licence-clean custom pack, drawn here -----------------------------------

def _canvas(n=128):
    import numpy as np
    y, x = np.mgrid[0:n, 0:n].astype(float)
    return np.zeros((n, n, 4), 'u1'), x, y


def _paint(img, mask, rgb):
    img[mask] = (*rgb, 255)


def _rgba_png(path, img):
    import zlib, struct
    h, w = img.shape[:2]
    raw = b''.join(b'\x00' + img[r].tobytes() for r in range(h))
    chunk = lambda tag, data: (struct.pack('>I', len(data)) + tag + data
                               + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff))
    path.write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0))
                     + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))


def make_pack(root):
    import numpy as np
    pack = root / 'My Icons'
    sports, weather = pack / 'Sports', pack / 'Weather'
    sports.mkdir(parents=True, exist_ok=True)
    weather.mkdir(parents=True, exist_ok=True)
    c = 64
    # Basketball: orange disc with dark seams.
    img, x, y = _canvas()
    r = np.hypot(x - c, y - c)
    _paint(img, r < 58, (235, 125, 40))
    seams = (np.abs(x - c) < 3) | (np.abs(y - c) < 3) | (np.abs(np.hypot(x + 20, y - c) - 76) < 3) \
        | (np.abs(np.hypot(x - 148, y - c) - 76) < 3)
    _paint(img, seams & (r < 58), (60, 30, 20))
    _rgba_png(sports / 'Basketball.png', img)
    # Football pitch: green rectangle with white lines.
    img, x, y = _canvas()
    field = (x > 8) & (x < 120) & (y > 24) & (y < 104)
    _paint(img, field, (60, 160, 80))
    lines = field & ((np.abs(x - c) < 2) | (np.abs(np.hypot(x - c, y - c) - 16) < 2)
                     | (x < 12) | (x > 116) | (y < 28) | (y > 100))
    _paint(img, lines, (245, 245, 245))
    _rgba_png(sports / 'Football-Pitch.png', img)
    # Tennis ball: yellow-green disc with a white curve.
    img, x, y = _canvas()
    r = np.hypot(x - c, y - c)
    _paint(img, r < 56, (205, 220, 60))
    _paint(img, (r < 56) & ((np.abs(np.hypot(x + 30, y - c) - 70) < 4) | (np.abs(np.hypot(x - 158, y - c) - 70) < 4)),
           (250, 250, 240))
    _rgba_png(sports / 'Tennis-Ball.png', img)
    # Medal: red ribbon and a gold disc.
    img, x, y = _canvas()
    _paint(img, (np.abs(x - c) < 18) & (y < 60) & (y > 4), (200, 50, 60))
    r = np.hypot(x - c, y - 84)
    _paint(img, r < 38, (230, 180, 40))
    _paint(img, (r < 28) & (r > 24), (190, 140, 20))
    _rgba_png(sports / 'Gold-Medal.png', img)
    # Sun, cloud and raindrop.
    img, x, y = _canvas()
    r = np.hypot(x - c, y - c)
    ang = np.arctan2(y - c, x - c)
    _paint(img, (r < 58) & (r > 40) & (np.cos(8 * ang) > 0.55), (245, 170, 30))
    _paint(img, r < 32, (250, 200, 40))
    _rgba_png(weather / 'Sun.png', img)
    img, x, y = _canvas()
    cloud = (np.hypot(x - 44, y - 74) < 26) | (np.hypot(x - 74, y - 60) < 32) | (np.hypot(x - 98, y - 80) < 20) \
        | ((x > 44) & (x < 98) & (y > 74) & (y < 100))
    _paint(img, cloud, (150, 170, 195))
    _rgba_png(weather / 'Cloud.png', img)
    img, x, y = _canvas()
    drop = (np.hypot(x - c, y - 80) < 32) | ((y > 14) & (y < 80) & (np.abs(x - c) < (y - 14) * 0.48))
    _paint(img, drop, (60, 130, 220))
    _rgba_png(weather / 'Raindrop.png', img)
    (pack / 'icons.json').write_text(json.dumps({
        '$categories': {'Sports': {'icon': '🏅', 'aliases': ['sport', 'games']},
                        'Weather': {'icon': '🌦️', 'aliases': ['forecast']}},
        'Sports/Football-Pitch.png': {'name': 'Football pitch', 'tags': ['soccer', 'field']},
    }, ensure_ascii=False, indent=2))


PREFS = {
    'ui.systemUsesDarkTheme': 0, 'layout.css.prefers-color-scheme.content-override': 1,
    'browser.theme.content-theme': 1, 'browser.theme.toolbar-theme': 1,
    'zen.view.sidebar-expanded': True,
    # Xvfb has no window manager, so opening the Filter panel (a second top-level popup)
    # makes GTK roll up both popups. Keep popups open; the script closes them itself.
    'ui.popup.disable_autohide': True,
    # Better Zen Folders asks about Folder URL Pins on first use; not part of these shots.
    'better-zen-folders.folder-url-pins-enabled': False,
}

LIB = r'''
const SP = Services.scriptSecurityManager.getSystemPrincipal();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(30); } return false; };
const T = window.__ziShots = {
  sleep, until,
  async tab(slug) {
    const url = T.base + '/' + slug;
    const t = gBrowser.addTab(url, {triggeringPrincipal: SP, inBackground: true});
    await until(() => !t.hasAttribute('busy') && t.linkedBrowser.currentURI.spec === url && t.label !== url);
    return t;
  },
  rect(el) { const r = el.getBoundingClientRect(); return {x: r.left, y: r.top, w: r.width, h: r.height}; },
  center(el) { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; },
  mouse(type, x, y, target, button = 0) {
    target.dispatchEvent(new MouseEvent(type, {bubbles: true, cancelable: true, composed: true,
      clientX: x, clientY: y, screenX: window.mozInnerScreenX + x, screenY: window.mozInnerScreenY + y, button}));
  },
  screenRect(el) { const r = el.getOuterScreenRect?.() ?? el.getBoundingClientRect();
    return {x: r.left - (el.getOuterScreenRect ? window.mozInnerScreenX : 0),
            y: r.top - (el.getOuterScreenRect ? window.mozInnerScreenY : 0), w: r.width, h: r.height}; },
  union(...rs) { rs = rs.filter(r => r && r.w > 0 && r.h > 0);
    const x = Math.min(...rs.map(r => r.x)), y = Math.min(...rs.map(r => r.y));
    return {x, y, w: Math.max(...rs.map(r => r.x + r.w)) - x, h: Math.max(...rs.map(r => r.y + r.h)) - y}; },
  async openContext(target, popupId) {
    const popup = document.getElementById(popupId);
    const shown = new Promise(r => popup.addEventListener('popupshown', r, {once: true}));
    const [x, y] = T.center(target);
    T.mouse('contextmenu', x, y, target, 2);
    await Promise.race([shown, sleep(3000)]); await sleep(300);
    return popup;
  },
  async closeMenus() { for (const p of document.querySelectorAll('menupopup, panel'))
    if (p.state === 'open' || p.state === 'showing') p.hidePopup(); await sleep(500); },
  picker: () => document.getElementById('PanelUI-zen-emojis-picker'),
  root: () => document.getElementById('zen-icons-sine-root'),
  filter: () => document.getElementById('zen-icons-sine-filter-panel'),
  // The picker's own box, stretched down to include the tab it was opened from.
  pickerArea() { const p = T.rect(T.root()), u = T.union(p, T.screenRect(T.tabs.reading));
    return {x: p.x, y: u.y, w: p.w, h: u.h}; },
  // Wait until the picker is open and every visible grid has finished filling.
  async settle() {
    await until(() => T.picker().state === 'open' && T.root());
    await until(() => !T.root().querySelector('.zen-icons-grid[aria-busy="true"]'), 10000);
    await sleep(700);
  },
  async viaMenu(target, popupId, itemId) {
    const popup = await T.openContext(target, popupId);
    popup.activateItem(document.getElementById(itemId));
    await T.settle();
  },
  async search(text) {
    const box = T.root().querySelector('.zen-icons-search');
    box.value = text; box.dispatchEvent(new Event('input', {bubbles: true}));
    await sleep(400); await T.settle();
  },
  async openFilter() {
    T.root().querySelector('.zen-icons-filter-button').click();
    await until(() => T.filter()?.state === 'open'); await sleep(500);
  },
  setBox(input, checked) { if (input.checked !== checked) { input.checked = checked;
    input.dispatchEvent(new Event('change', {bubbles: true})); } },
  async pick(query, provider, name = '') {
    await T.search(query);
    const b = [...T.root().querySelectorAll(`.zen-icons-result[data-provider="${provider}"]`)]
      .find(b => b.title.toLowerCase().startsWith(name));
    b?.click(); await sleep(500); return b?.title;
  },
  // Better Zen Folders: Folder Colour... in the folder's menu, then the n-th swatch.
  async colour(folder, n) {
    const popup = await T.openContext(folder.querySelector('.tab-group-label'), 'zenFolderActions');
    popup.activateItem(document.getElementById('better-zen-folders-folder-colour')); await sleep(800);
    const panel = document.getElementById('better-zen-folders-colour-panel');
    [...panel.querySelectorAll('button')].filter(b => / folder colour$/.test(b.getAttribute('aria-label') || ''))[n]?.click();
    await sleep(500); panel.hidePopup(); await sleep(300);
    return folder.getAttribute('data-better-zen-folders-color');
  },
};
return true;
'''
WRAP = ('const args = arguments; return (async (arguments) => { const T = window.__ziShots;'
        ' const {sleep, until} = T; %s })(args);')


def grab(s, name, crop, full):
    if full:
        s.grab(SCRATCH / f'{name}-full.png')
    w, h = s.grab(OUT / f'{name}.png', crop=crop)
    print(f'{name}.png {w}x{h}', flush=True)


def pad(r, p=8):
    return (r['x'] - p, r['y'] - p, r['w'] + 2 * p, r['h'] + 2 * p)


SETUP = r'''
  document.querySelectorAll('zen-sidebar-notification').forEach(n => n.remove());
  gNavToolbox.style.width = '300px';
  const tabs = {};
  for (const slug of arguments[0]) tabs[slug] = await T.tab(slug);
  // Close other tabs, but never Zen's own empty tab: closing it makes Zen hang on quit.
  for (const t of [...gBrowser.tabs]) if (!Object.values(tabs).includes(t) && !t.pinned && !t.closing
      && !t.hasAttribute('zen-empty-tab')) gBrowser.removeTab(t);
  T.tabs = tabs;
  await sleep(600);
  return {ready: !!window.gZenEmojiPicker, enhanced: T.picker()?.getAttribute('zen-icons-enhanced'),
          tabs: gBrowser.tabs.length};
'''


def setup(js):
    print(js(SETUP, ['reading', 'notes', 'plan', 'recipes', 'travel', 'music', 'news', 'budget']), flush=True)
    print(js('''T.folder = gZenFolders.createFolder([T.tabs.recipes, T.tabs.travel], {label: 'Home', renameFolder: false});
      await sleep(400); gBrowser.selectedTab = T.tabs.reading; await sleep(800); return T.folder.isConnected;'''), flush=True)


def picker_crop(r):
    return (r['x'] - 4, r['y'] - 8, r['w'] + 8, r['h'] + 16)


def picker_overview(s, js, full):
    r = js('''
      await T.closeMenus();
      await T.viaMenu(T.tabs.reading, 'tabContextMenu', 'context_zen-edit-tab-icon');
      return {state: T.picker().state, rect: T.pickerArea(),
              groups: [...T.root().querySelectorAll('.zen-icons-group-header')].slice(0, 6).map(h => h.textContent)};''')
    print(r, flush=True)
    if r['state'] == 'open':
        grab(s, 'picker-overview', picker_crop(r['rect']), full)


def picker_search(s, js, full):
    r = js('''
      if (T.picker().state !== 'open') await T.viaMenu(T.tabs.reading, 'tabContextMenu', 'context_zen-edit-tab-icon');
      await T.search('camera');
      T.root().querySelector('.zen-icons-search').blur();
      const providers = new Set([...T.root().querySelectorAll('.zen-icons-result[data-provider]')].map(b => b.dataset.provider));
      return {state: T.picker().state, providers: [...providers],
              groups: [...T.root().querySelectorAll('.zen-icons-group-header')].map(h => h.textContent),
              rect: T.pickerArea()};''')
    print(r, flush=True)
    if r['state'] == 'open':
        grab(s, 'picker-search', picker_crop(r['rect']), full)
    js('await T.closeMenus(); return true;')


# Where to cut a half of the Filter panel so no category row is cut through: the top
# half ends just below the last row it shows whole, the bottom half starts just above the
# first (3 px: half the gap between rows, so no sliver of the next row shows).
FILTER_CUT = '''
  const scroller = [T.filter(), ...T.filter().querySelectorAll('*')].find(e => e.scrollHeight > e.clientHeight + 4
    && ['auto', 'scroll'].includes(getComputedStyle(e).overflowY));
  if (scroller) scroller.scrollTop = arguments[0] === 'top' ? 0 : scroller.scrollHeight;
  await sleep(500);
  const panel = T.screenRect(T.filter()), view = scroller ? T.screenRect(scroller) : panel;
  const rows = [...T.filter().querySelectorAll('.zen-icons-category-option')].map(T.screenRect.bind(T))
    .filter(r => r.h > 0 && r.y >= view.y - 0.5 && r.y + r.h <= view.y + view.h + 0.5);
  const top = arguments[0] === 'top' ? panel.y : Math.max(view.y, Math.min(...rows.map(r => r.y)) - 3);
  const bottom = arguments[0] === 'top' ? Math.min(view.y + view.h, Math.max(...rows.map(r => r.y + r.h)) + 3) : panel.y + panel.h;
  return {scrolled: !!scroller, rows: rows.length, rect: {x: panel.x, y: top, w: panel.w, h: bottom - top}};'''


def picker_filter(s, js, full):
    '''The Filter panel scrolls, so show its top and its bottom side by side, each cut
    between category rows (Codex review of 0.4.2: the bottom half cut through a row).'''
    r = js('''
      await T.closeMenus();
      gZenFolders.changeFolderUserIcon(T.folder); await T.settle();
      await T.openFilter();
      document.activeElement?.blur();
      const toggle = [...T.filter().querySelectorAll('.zen-icons-category-toggle')]
        .find(i => i.dataset.categoryToggle === 'Animals') ?? T.filter().querySelector('.zen-icons-category-toggle');
      T.setBox(toggle, false); await sleep(600);
      document.activeElement?.blur();
      return {state: T.filter().state, hidden: toggle.dataset.categoryToggle,
              save: T.filter().querySelector('.zen-icons-save-defaults')?.textContent,
              outline: !!T.filter().querySelector('.zen-icons-folder-shape'),
              rect: T.screenRect(T.filter())};''')
    print(r, flush=True)
    if r['state'] != 'open':
        return
    top, bottom = SCRATCH / 'filter-top.png', SCRATCH / 'filter-bottom.png'
    if full:
        s.grab(SCRATCH / 'picker-filter-full.png')
    for half, path in (('top', top), ('bottom', bottom)):
        cut = js(FILTER_CUT, half)
        print(half, cut, flush=True)
        s.grab(path, crop=pad(cut['rect'], 2))
    side_by_side(top, bottom, OUT / 'picker-filter.png', gap=16 * s.scale)
    js('await T.closeMenus(); return true;')


def load_png(path):
    '''Read back a PNG written by zenshot (8-bit RGB, filter type 0 on every row).'''
    import numpy as np, struct, zlib
    data = Path(path).read_bytes()
    w, h = struct.unpack('>II', data[16:24])
    pos, idat = 8, b''
    while pos < len(data):
        n, tag = struct.unpack('>I4s', data[pos:pos + 8])
        if tag == b'IDAT':
            idat += data[pos + 8:pos + 8 + n]
        pos += 12 + n
    return np.frombuffer(zlib.decompress(idat), 'u1').reshape(h, 1 + w * 3)[:, 1:].reshape(h, w, 3)


def side_by_side(a, b, out, gap=16):
    import numpy as np
    left, right = load_png(a), load_png(b)
    h = max(left.shape[0], right.shape[0])
    canvas = np.full((h, left.shape[1] + gap + right.shape[1], 3), 255, 'u1')
    canvas[:left.shape[0], :left.shape[1]] = left
    canvas[:right.shape[0], left.shape[1] + gap:] = right
    _png(out, canvas.shape[1], h, canvas.tobytes())
    print(f'{out.name} {canvas.shape[1]}x{h}', flush=True)


def custom_icons(s, js, full, profile):
    make_pack(profile / 'zen-icon-packs')
    r = js('''
      await T.closeMenus();
      await T.viaMenu(T.tabs.reading, 'tabContextMenu', 'context_zen-edit-tab-icon');
      await T.openFilter();
      for (const input of T.filter().querySelectorAll('input[data-provider]'))
        T.setBox(input, input.dataset.provider === 'custom');
      await sleep(300);
      T.filter().hidePopup(); await sleep(400); await T.settle();
      T.root().querySelector('.zen-icons-filter-button').blur();
      return {state: T.picker().state, custom: T.root().querySelectorAll('.zen-icons-result[data-provider="custom"]').length,
              groups: [...T.root().querySelectorAll('.zen-icons-group-header')].map(h => h.textContent),
              rect: T.pickerArea()};''')
    print(r, flush=True)
    if r['state'] == 'open' and r['custom']:
        grab(s, 'custom-icons', picker_crop(r['rect']), full)
    js('await T.closeMenus(); return true;')


def sidebar_result(s, js, full):
    '''A Lucide icon, a Zen icon and an emoji on tabs, an emoji folder without its outline, and
    one of your own images on the Space.'''
    r = js('''
      await T.closeMenus();
      const tabPick = async (tab, query, provider, name) => {
        await T.viaMenu(tab, 'tabContextMenu', 'context_zen-edit-tab-icon');
        const t = await T.pick(query, provider, name); await T.closeMenus(); return t;
      };
      const picked = [await tabPick(T.tabs.reading, 'book open', 'lucide', 'book open'),
                      await tabPick(T.tabs.plan, 'rocket', 'zen', ''),
                      await tabPick(T.tabs.music, 'musical note', 'emoji', 'musical note')];
      gZenFolders.changeFolderUserIcon(T.folder); await T.settle();
      picked.push(await T.pick('house', 'emoji', 'house'));
      await T.openFilter();
      T.setBox(T.filter().querySelector('.zen-icons-folder-shape input'), false); await sleep(400);
      await T.closeMenus();
      gZenWorkspaces.changeWorkspaceIcon(); await T.settle();
      picked.push(await T.pick('sun', 'custom')); await T.closeMenus(); await sleep(800);
      return {picked, rect: T.screenRect(gNavToolbox),
              indicator: T.screenRect(document.querySelector('.zen-current-workspace-indicator')),
              last: T.screenRect(T.tabs.reading)};''')
    print(r, flush=True)
    top = r['indicator']['y'] + 2
    bottom = r['last']['y'] + r['last']['h'] + 6
    grab(s, 'sidebar-result', (0, top, r['rect']['w'], bottom - top), full)


def folder_colours(s, js, full):
    '''With Better Zen Folders: a coloured folder with its outline, without it, and with an emoji.'''
    print(js(SETUP, ['garden', 'photos', 'mail', 'reading']), flush=True)
    r = js('''
      const make = async (tab, label) => {
        const f = gZenFolders.createFolder([tab], {label, renameFolder: false}); await sleep(400); return f; };
      const set = async (folder, query, provider, name, outline) => {
        gZenFolders.changeFolderUserIcon(folder); await T.settle();
        const t = await T.pick(query, provider, name);
        if (!outline) { await T.openFilter();
          T.setBox(T.filter().querySelector('.zen-icons-folder-shape input'), false); await sleep(300); }
        await T.closeMenus(); return t;
      };
      const a = await make(T.tabs.garden, 'Garden');
      const b = await make(T.tabs.photos, 'Photos');
      const c = await make(T.tabs.mail, 'Letters');
      const picked = [await set(a, 'leaf', 'lucide', 'leaf', true), await set(b, 'camera', 'lucide', 'camera', false),
                      await set(c, 'love letter', 'emoji', 'love letter', true)];
      const colours = [await T.colour(a, 3), await T.colour(b, 5), await T.colour(c, 6)];
      gBrowser.selectedTab = T.tabs.reading; await sleep(800);
      const box = T.union(...[a, b, c].map(f => T.rect(f)));
      return {picked, colours, box, width: T.screenRect(gNavToolbox).w};''')
    print(r, flush=True)
    b = r['box']
    grab(s, 'folder-colours', (0, b['y'] - 6, r['width'], b['h'] + 12), full)


def blank_tabs(s, js, full):
    '''Tabs with no website icon, with Tint Blank Tab Icons in the Space's Colour on and off.'''
    rects = []
    for on in (True, False):
        r = js('''
          await T.closeMenus();
          for (const slug of ['draft', 'scratch']) T.tabs[slug] = T.tabs[slug] ?? await T.tab(slug);
          gBrowser.selectedTab = T.tabs.reading;
          Services.prefs.setBoolPref('zen-icons.tab.use-space-colour', arguments[0]); await sleep(800);
          const a = T.screenRect(T.tabs.draft), b = T.screenRect(T.tabs.scratch);
          return {x: a.x, y: Math.min(a.y, b.y), w: a.w, h: Math.max(a.y + a.h, b.y + b.h) - Math.min(a.y, b.y)};''', on)
        print(on, r, flush=True)
        name = SCRATCH / f'blank-tabs-{"on" if on else "off"}.png'
        s.grab(name, crop=pad(r, 6))
        rects.append(name)
    js("Services.prefs.clearUserPref('zen-icons.tab.use-space-colour'); return true;")
    side_by_side(*rects, OUT / 'blank-tabs.png', gap=24 * s.scale)


SHOTS = ['picker-overview', 'picker-search', 'picker-filter', 'custom-icons', 'sidebar-result', 'blank-tabs',
         'folder-colours']


def session(display, mods, run):
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), Handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{srv.server_address[1]}'
    try:
        with Screen(size=(1280, 800), scale=2, display=display) as s, s.zen('zen-icons-shots', mods=mods, prefs=PREFS) as z:
            z.ready()
            z.m.sock.settimeout(600)
            z.m.command('WebDriver:SetTimeouts', {'script': 500000})
            js = lambda body, *a: z.m.chrome(WRAP % body, *a)
            z.m.chrome(LIB)
            s.fit(z)
            js('T.base = arguments[0]; await sleep(800); return true;', base)
            run(s, js, z)
    finally:
        srv.shutdown()


def main():
    names = [a for a in sys.argv[1:] if not a.startswith('--')] or SHOTS
    full = '--full' in sys.argv
    OUT.mkdir(exist_ok=True)
    SCRATCH.mkdir(parents=True, exist_ok=True)
    display = os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:98')
    icons_only = [n for n in names if n != 'folder-colours']

    def run_icons(s, js, z):
        setup(js)
        for name in icons_only:
            if name == 'picker-overview':
                picker_overview(s, js, full)
            elif name == 'picker-search':
                picker_search(s, js, full)
            elif name == 'picker-filter':
                picker_filter(s, js, full)
            elif name == 'custom-icons':
                custom_icons(s, js, full, z.profile)
            elif name == 'blank-tabs':
                blank_tabs(s, js, full)
            elif name == 'sidebar-result':
                if not (z.profile / 'zen-icon-packs' / 'My Icons').exists():
                    make_pack(z.profile / 'zen-icon-packs')
                sidebar_result(s, js, full)

    if icons_only:
        session(display, [MOD], run_icons)
    if 'folder-colours' in names:
        session(display, [MOD, BZF], lambda s, js, z: folder_colours(s, js, full))


if __name__ == '__main__':
    main()

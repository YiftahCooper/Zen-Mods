"""Context Menu Editor 0.2.12 checks in a disposable Zen on a private Xvfb screen.

Two checks, each in a fresh disposable profile (never the everyday one):

  icons  The real Tab menu of the last tab, with a test extension that adds a
         coloured-icon row and a checked checkbox row. Saved settings give the
         checked row the Spell Check icon, one row a red custom PNG, one row an
         emoji, and hide one row. From the screen pixels it checks that every
         built-in icon has its row's text colour (highlighted, open-submenu,
         normal, checked, checked and highlighted, greyed-out rows) and that
         the PNG, the emoji and the extension icon keep their own colours. In
         the editor it checks the list and gallery icons, and that a hidden
         row's icon is dimmed like its name.
  tidy   Seeds the saved settings the way 0.2.10 saved whole menus, then uses the
         real editor's Tidy Saved Menus: nothing is ticked; a second window that
         has not opened the Tab menu makes it "not sure"; a row added while the
         list is open makes Reset save nothing; then a reset, Undo and a second
         reset. Its r2-9-tidy-list.png is the README's screenshots/tidy-saved-menus.png.

Every check is asserted: the script prints the failed checks and exits 1. Pass
--no-assert for comparison pictures of an older build (with --mod).

Run from a Linux/WSL checkout (numpy is needed, so no -I):

    python3 development/context-menu-editor/tools/native-colour-tidy.py <out> icons \
        [--mod DIR] [--label after] [--theme light|dark] [--no-assert]
    python3 development/context-menu-editor/tools/native-colour-tidy.py <out> tidy [--mod DIR]

--mod defaults to the built context-menu-editor/ folder. The private screen is
127.0.0.1:94 unless ZENSHOT_DISPLAY says otherwise. Results are written to
<out>/r2-8-icons-<label>-<theme>.json and <out>/r2-9-tidy.json, with the
package's version and the sha256 of its script.
"""
import argparse, configparser, hashlib, http.server, json, os, socketserver, struct, sys, threading, time, zlib
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / 'development' / 'tools'))
from zenshot import Screen  # noqa: E402
import zenprobe  # noqa: E402

TABS = ['Project notes', 'Weekly plan', 'Recipes', 'Reading list']
SETTINGS = 'extension.context-menu-editor.settings'
RED, BLUE = (230, 20, 20), (20, 90, 230)
EMOJI = '\U0001F34E'  # red apple


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        key = self.path.strip('/')
        title = TABS[int(key) % len(TABS)] if key.isdigit() else TABS[0]
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.end_headers()
        self.wfile.write((f'<!doctype html><meta charset="utf-8"><title>{title}</title>'
                          f'<body style="font:18px sans-serif;margin:60px"><h1>{title}</h1>').encode())


def png(rgb, size=32):
    """A solid square PNG (RGB, unfiltered rows)."""
    raw = b''.join(b'\x00' + bytes(rgb) * size for _ in range(size))
    chunk = lambda tag, data: struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 2, 0, 0, 0)) +
            chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b''))


def extension(folder, name, row):
    """A temporary test extension that adds one row to the Tab menu. (Two rows, or a
    lone checkbox row, would go into a submenu named after the extension.)"""
    folder.mkdir(parents=True, exist_ok=True)
    (folder / 'blue.png').write_bytes(png(BLUE))
    (folder / 'manifest.json').write_text(json.dumps({
        'manifest_version': 2, 'name': name, 'version': '1.0',
        'browser_specific_settings': {'gecko': {'id': f'{folder.name}@example.invalid'}},
        # A top-level extension row shows the manifest icon, not the row's own.
        'icons': {'16': 'blue.png', '32': 'blue.png'},
        'permissions': ['menus'], 'background': {'scripts': ['background.js']}}))
    (folder / 'background.js').write_text(f'browser.menus.create({json.dumps(row)});\n')
    return folder


TEST_ROWS = {
    'colour-test': ('Colour test', {'id': 'colour', 'title': 'Colour test row', 'contexts': ['tab'], 'icons': {'16': 'blue.png', '32': 'blue.png'}}),
}


WRAP = ('const args = arguments; return (async (arguments) => { const sleep = ms => new Promise(r => setTimeout(r, ms));'
        'const until = async (f, ms = 10000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = f(); if (v) return v; await sleep(150); } throw new Error("timed out"); };'
        '%s })(args);')

OPEN_TAB_MENU = '''
const tab = gBrowser.tabs[1], r = tab.getBoundingClientRect();
tab.dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, cancelable: true, button: 2,
  clientX: r.x + 30, clientY: r.y + r.height / 2, screenX: r.x + 30, screenY: r.y + r.height / 2}));
const menu = document.getElementById('tabContextMenu');
await until(() => menu.state === 'open'); await sleep(800);
'''
OPEN_LAST_TAB_MENU = OPEN_TAB_MENU.replace('gBrowser.tabs[1]', 'gBrowser.tabs[gBrowser.tabs.length - 1]')

# A menu as 0.2.10 saved it: every row, in the order it has now.
ROOT_OF = '''
const rootOf = (inv, id, skip = []) => { const menu = inv.find(m => m.id === id); if (!menu) return null;
  const seen = new Map(); for (const item of menu.items) seen.set(item.key, (seen.get(item.key) || 0) + 1);
  const items = menu.items.filter(item => !item.remembered && seen.get(item.key) === 1 && !skip.includes(item.key));
  const keys = new Set(items.map(item => item.key));
  const out = {children: [], records: {}};
  for (const item of items) { if (item.parentKey !== null && !keys.has(item.parentKey)) continue;
    out.records[item.key] = {kind: item.kind, hidden: false, removed: false, showIcon: true, ...(item.kind === 'native-menu' ? {children: []} : {})};
    (item.parentKey === null ? out.children : out.records[item.parentKey].children).push(item.key); }
  return out; };
'''

OPEN_EDITOR = '''const t = gBrowser.addTrustedTab('about:preferences'); gBrowser.selectedTab = t;
  const gear = () => t.linkedBrowser.contentWindow?.document?.querySelector('.sineItem[mod-id="context-menu-editor"] .sineItemConfigureButton');
  await until(gear, 15000); t.linkedBrowser.contentWindow.gotoPref('paneSineMods'); await sleep(800);
  gear().click(); await sleep(1500); return 1;'''

EDITOR = '''
const t = gBrowser.selectedTab, win = t.linkedBrowser.contentWindow, d = win.document;
const ed = () => d.querySelector('[mod-id="context-menu-editor"] .cme-settings');
const popover = () => ed().querySelector('.cme-popover');
const dialog = () => d.querySelector('[mod-id="context-menu-editor"] dialog');
const rect = els => { const rs = els.filter(Boolean).map(e => e.getBoundingClientRect());
  const x = Math.min(...rs.map(r => r.left)), y = Math.min(...rs.map(r => r.top));
  const r = Math.max(...rs.map(r => r.right)), b = Math.max(...rs.map(r => r.bottom));
  return [win.mozInnerScreenX + x, win.mozInnerScreenY + y, r - x, b - y]; };
const screen = el => { const b = el.getBoundingClientRect(); return [win.mozInnerScreenX + b.left, win.mozInnerScreenY + b.top, b.width, b.height]; };
const openTidy = async () => { ed().querySelector('[data-cme-toolbar="options"]').click(); await sleep(400);
  ed().querySelector('[data-cme-tidy]').click(); await sleep(700); return popover(); };
const tidyState = () => { const p = popover(); return {text: p?.innerText || '',
  boxes: [...(p?.querySelectorAll('[data-cme-tidy-menu]') || [])].map(b => [b.dataset.cmeTidyMenu, b.checked]),
  confirm: p?.querySelector('[data-cme-tidy-confirm]')?.textContent ?? null,
  confirmDisabled: p?.querySelector('[data-cme-tidy-confirm]')?.disabled ?? null}; };
const tick = id => { const b = popover().querySelector(`[data-cme-tidy-menu="${id}"]`); if (b && !b.checked) b.click(); return Boolean(b); };
'''

# Rows of an open menu or submenu, in screen pixels (popups are their own windows).
DESCRIBE = '''
const off = n => n.hasAttribute('disabled') && n.getAttribute('disabled') !== 'false';
const visible = popup => [...popup.children].filter(n => ['menu', 'menuitem'].includes(n.localName) && !n.hidden && n.getBoundingClientRect().height > 0);
const describe = (name, n) => { if (!n) return {name, missing: true};
  const popup = n.parentElement, deco = n.querySelector('.cme-decoration'), img = deco?.querySelector('img');
  const text = n.querySelector('.menu-text, .menu-iconic-text, label');
  const pr = popup.getOuterScreenRect(), m = popup.getBoundingClientRect();
  const shift = n2 => { const b = n2.getBoundingClientRect(); return [pr.left + b.left - m.left, pr.top + b.top - m.top, b.width, b.height]; };
  return {name, id: n.id, label: n.getAttribute('label'), active: n.hasAttribute('_moz-menuactive'), disabled: off(n),
    checked: n.hasAttribute('checked') && n.getAttribute('checked') !== 'false', color: getComputedStyle(n).color,
    image: n.getAttribute('image')?.slice(0, 80) ?? null, cme: [...n.attributes].filter(a => a.name.startsWith('data-cme')).map(a => a.name + '=' + a.value),
    src: img?.getAttribute('src')?.slice(0, 120) ?? null, decoration: deco ? (img ? 'image' : 'text') : null,
    row: shift(n), icon: deco ? shift(img || deco) : null, text: text ? shift(text) : null}; };
'''


def start(s, mod, theme):
    app = configparser.ConfigParser()
    app.read(Path(zenprobe.ZEN).parent / 'application.ini')
    prefs = {'ui.systemUsesDarkTheme': 1 if theme == 'dark' else 0, 'sine.is-cosine': False,
             'zen.updates.last-build-id': app['App']['BuildID'], 'zen.updates.last-version': app['App']['Version']}
    return s.zen('cme-r3', mods=[mod], prefs=prefs)


def setup_tabs(js, base):
    js('window.moveTo(0, 0); window.resizeTo(1280, 800); await sleep(800); return 1;')
    js('''const SP = Services.scriptSecurityManager.getSystemPrincipal(), first = gBrowser.tabs[0];
          for (let i = 0; i < 4; i++) gBrowser.addTab(arguments[0] + "/" + i, {triggeringPrincipal: SP});
          gBrowser.selectedTab = gBrowser.tabs[1]; gBrowser.removeTab(first); await sleep(2500); return 1;''', base)


def park(z):
    z.m.command('Marionette:SetContext', {'value': 'chrome'})
    z.m.command('WebDriver:PerformActions', {'actions': [{'type': 'pointer', 'id': 'park',
        'parameters': {'pointerType': 'mouse'}, 'actions': [{'type': 'pointerMove', 'x': 3, 'y': 3, 'duration': 0}]}]})
    time.sleep(0.4)


def luminance(rgb):
    def channel(c):
        c = c / 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (channel(v) for v in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a, b):
    la, lb = sorted((luminance(a), luminance(b)), reverse=True)
    return round((la + 0.05) / (lb + 0.05), 2)


def distance(a, b):
    return sum(abs(int(x) - int(y)) for x, y in zip(a, b))


def ink(img, box, scale):
    """The box's background (its most common colour) and the pixel furthest from it."""
    import numpy as np
    x, y, w, h = (int(round(v * scale)) for v in box)
    part = img[max(0, y):y + h, max(0, x):x + w].reshape(-1, 3)
    colours, counts = np.unique(part, axis=0, return_counts=True)
    background = colours[counts.argmax()]
    far = part[np.abs(part.astype(int) - background.astype(int)).sum(axis=1).argmax()]
    return [int(v) for v in background], [int(v) for v in far]


def most_saturated(img, box, scale):
    """The most colourful pixel in the box (largest spread between channels)."""
    import numpy as np
    x, y, w, h = (int(round(v * scale)) for v in box)
    part = img[max(0, y):y + h, max(0, x):x + w].reshape(-1, 3).astype(int)
    spread = part.max(axis=1) - part.min(axis=1)
    return [int(v) for v in part[spread.argmax()]], int(spread.max())


def read_png(path):
    import numpy as np
    data = Path(path).read_bytes()
    pos, idat, width = 8, b'', 0
    while pos < len(data):
        length, tag = struct.unpack('>I4s', data[pos:pos + 8])
        chunk = data[pos + 8:pos + 8 + length]
        if tag == b'IHDR':
            width, height = struct.unpack('>II', chunk[:8])
        elif tag == b'IDAT':
            idat += chunk
        pos += 12 + length
    raw = zlib.decompress(idat)
    rows = np.frombuffer(raw, dtype='u1').reshape(height, 1 + width * 3)
    assert not rows[:, 0].any(), 'zenshot writes unfiltered rows'
    return rows[:, 1:].reshape(height, width, 3)


def package(mod):
    theme = json.loads((mod / 'theme.json').read_text())
    script = mod / 'context-menu-editor.uc.js'
    return {'version': theme.get('version'), 'updatedAt': theme.get('updatedAt'),
            'scriptSha256': hashlib.sha256(script.read_bytes()).hexdigest()}


class Checks:
    def __init__(self):
        self.results = {}

    def __call__(self, name, ok, detail=None):
        self.results[name] = {'ok': bool(ok), **({'detail': detail} if detail is not None else {})}
        return ok

    @property
    def failed(self):
        return [name for name, result in self.results.items() if not result['ok']]


def measure_rows(img, rows, origin):
    ox, oy = origin
    local = lambda b: (b[0] - ox, b[1] - oy, b[2], b[3])
    for row in rows:
        if row.get('missing') or not row.get('icon'):
            continue
        bg, icon_ink = ink(img, local(row['icon']), 2)
        _, text_ink = ink(img, local(row['text']), 2) if row.get('text') else (None, None)
        colourful, spread = most_saturated(img, local(row['icon']), 2)
        row['pixels'] = {'background': bg, 'icon': icon_ink, 'text': text_ink, 'mostColourful': colourful, 'colourSpread': spread,
                         'iconContrast': contrast(icon_ink, bg), 'textContrast': contrast(text_ink, bg) if text_ink else None}


def install_extension(z, js):
    for folder, (name, row) in TEST_ROWS.items():
        path = extension(Path(z.profile) / folder, name, row)
        js('''const {AddonManager} = ChromeUtils.importESModule('resource://gre/modules/AddonManager.sys.mjs');
              const file = Cc['@mozilla.org/file/local;1'].createInstance(Ci.nsIFile); file.initWithPath(arguments[0]);
              await AddonManager.installTemporaryAddon(file); await sleep(1500); return 1;''', str(path))


def icons(out, mod, label, theme, base, check):
    with Screen(scale=2, display=os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:94')) as s, start(s, mod, theme) as z:
        z.ready()
        time.sleep(2)
        js = lambda body, *a: z.m.chrome(WRAP % body, *a)
        setup_tabs(js, base)
        install_extension(z, js)
        # First opening: the rows the test can use, and the menu built with the extension row.
        # The checked row is Firefox's own Hide Toolbars (shown in full screen, checked by default).
        picks = js(OPEN_LAST_TAB_MENU + DESCRIBE + '''
            const usable = visible(menu).filter(n => n.id && n.localName === 'menuitem' && !off(n) && n.querySelector('.cme-decoration img') &&
              !/colour-test/.test(n.id));
            const byLabel = l => visible(menu).find(n => n.getAttribute('label') === l);
            const result = {ids: usable.map(n => n.id), colour: byLabel('Colour test row')?.id, checked: document.getElementById('context_fullscreenAutohide') ? 'context_fullscreenAutohide' : null};
            menu.hidePopup(); await sleep(600); return result;''')
        check('the test extension row and Hide Toolbars are in the Tab menu', picks.get('colour') and picks.get('checked'), picks)
        check('four ordinary rows with built-in icons to test', len(picks['ids']) >= 4, picks['ids'])
        png_id, emoji_id, hidden_id, normal_id = picks['ids'][:4]
        # Saved settings: the checked row gets Spell Check, one row a red PNG, one an emoji, one is hidden.
        seeded = js(ROOT_OF + '''
            const [ids, png, emoji, checkedId, settings] = arguments;
            const inv = window.__contextMenuEditor.controller.getInventory(), root = rootOf(inv, 'tabContextMenu');
            const keyOf = id => inv.find(m => m.id === 'tabContextMenu').items.find(i => i.nativeId === id)?.key;
            const set = (id, patch) => { const key = keyOf(id); if (key && root.records[key]) Object.assign(root.records[key], patch); return key; };
            const keys = {png: set(ids[0], {icon: {kind: 'image', data: png}}), emoji: set(ids[1], {icon: {kind: 'text', text: emoji}}),
              hidden: set(ids[2], {hidden: true}), checked: set(checkedId, {icon: {kind: 'asset', pack: 'fluent', id: 'spell-check'}})};
            Services.prefs.setStringPref(settings, JSON.stringify({version: 1, options: {}, roots: {tabContextMenu: root}}));
            await sleep(800); return keys;''', [png_id, emoji_id, hidden_id], 'data:image/png;base64,' + __import__('base64').b64encode(png(RED)).decode(),
            EMOJI, picks['checked'], SETTINGS)
        check('settings seeded for every test row', all(seeded.values()), seeded)
        # Pass 1: the Close Multiple Tabs submenu open, one submenu row highlighted.
        info = js(OPEN_LAST_TAB_MENU + DESCRIBE + '''
            const [ids, colourId, checkedId] = arguments;
            const dark = matchMedia('(prefers-color-scheme: dark)').matches;
            const parent = document.getElementById('context_closeTabOptions');
            parent.openMenu(true); await until(() => parent.menupopup.state === 'open'); await sleep(700);
            const sub = parent.menupopup, subRows = visible(sub);
            const disabled = subRows.find(n => off(n) && n.querySelector('.cme-decoration img'));
            const disabledMain = visible(menu).find(n => off(n) && n.querySelector('.cme-decoration img'));
            const active = subRows.find(n => !off(n) && n.querySelector('.cme-decoration img'));
            sub.activeChild = active; await sleep(700);
            if (!active.hasAttribute('_moz-menuactive')) { active.setAttribute('_moz-menuactive', 'true'); await sleep(500); }
            const byId = id => document.getElementById(id);
            const rs = [menu, sub].map(p => p.getOuterScreenRect());
            const x = Math.min(...rs.map(r => r.left)), y = Math.min(...rs.map(r => r.top));
            return {dark, menu: [x, y, Math.max(...rs.map(r => r.right)) - x, Math.max(...rs.map(r => r.bottom)) - y],
              hiddenRowShown: !byId(ids[2]) ? null : !byId(ids[2]).hidden && byId(ids[2]).getBoundingClientRect().height > 0,
              rows: [describe('highlighted (submenu row)', active), describe('open submenu row', parent), describe('normal', byId(ids[3])),
                describe('greyed out (submenu)', disabled), describe('greyed out', disabledMain),
                describe('custom PNG', byId(ids[0])), describe('emoji', byId(ids[1])), describe('extension icon', byId(colourId))]};''',
            picks['ids'], picks['colour'], picks['checked'])
        shot = out / f'r2-8-icons-{label}-{theme}.png'
        s.grab(shot, crop=tuple(info['menu']))
        measure_rows(read_png(shot), info['rows'], info['menu'][:2])
        # Pass 2: Firefox's own Hide Toolbars row, a checkbox that its menu code shows
        # (checked, from browser.fullscreen.autohide) only in full screen. Xvfb has no
        # window manager to grant full screen, so window.fullScreen reads true for this
        # opening only. The row has the Spell Check icon from the settings above.
        js('for (const p of document.querySelectorAll("menupopup")) if (p.state === "open") p.hidePopup(); await sleep(600);'
           'Object.defineProperty(window, "fullScreen", {configurable: true, get: () => true}); return 1;')
        info2 = js(OPEN_LAST_TAB_MENU + DESCRIBE + '''
            const row = document.getElementById(arguments[0]);
            if (!row || row.hidden) throw new Error('Hide Toolbars is not shown in full screen');
            const mr = menu.getOuterScreenRect(), plain = describe('checked', row);
            return {menu: [mr.left, mr.top, mr.width, mr.height], rows: [plain]};''', picks['checked'])
        shot_plain = out / f'r2-8-icons-checked-plain-{label}-{theme}.png'
        s.grab(shot_plain, crop=tuple(info2['menu']))
        measure_rows(read_png(shot_plain), info2['rows'], info2['menu'][:2])
        hi = js(DESCRIBE + '''
            const menu = document.getElementById('tabContextMenu'), row = document.getElementById(arguments[0]);
            menu.activeChild = row; await sleep(700);
            if (!row.hasAttribute('_moz-menuactive')) { row.setAttribute('_moz-menuactive', 'true'); await sleep(500); }
            const r = menu.getOuterScreenRect();
            return {menu: [r.left, r.top, r.width, r.height], rows: [describe('checked and highlighted', row)]};''', picks['checked'])
        shot2 = out / f'r2-8-icons-checked-{label}-{theme}.png'
        s.grab(shot2, crop=tuple(hi['menu']))
        measure_rows(read_png(shot2), hi['rows'], hi['menu'][:2])
        js('for (const p of document.querySelectorAll("menupopup")) if (p.state === "open") p.hidePopup(); await sleep(600);'
           'delete window.fullScreen; await sleep(300); return window.fullScreen === false;')
        rows = {row['name']: row for row in info['rows'] + info2['rows'] + hi['rows']}
        check('the hidden test row is not shown in the menu', info['hiddenRowShown'] is False, info['hiddenRowShown'])
        for name in ('highlighted (submenu row)', 'open submenu row', 'normal', 'checked', 'checked and highlighted',
                     'greyed out (submenu)', 'greyed out'):
            row = rows[name]
            px = row.get('pixels')
            check(f'{name}: built-in icon has the text colour', px and px['text'] and distance(px['icon'], px['text']) <= 45,
                  px and {'icon': px['icon'], 'text': px['text'], 'iconContrast': px['iconContrast'], 'textContrast': px['textContrast']})
        check('checked rows are checked', rows['checked'].get('checked') and rows['checked and highlighted'].get('checked'))
        check('checked and highlighted row is highlighted', rows['checked and highlighted'].get('active'))
        check('the checked row shows the Spell Check icon', 'spell-check.svg' in (rows['checked'].get('src') or ''), rows['checked'].get('src'))
        check('highlighted rows are highlighted', rows['highlighted (submenu row)'].get('active'))
        check('greyed-out rows are disabled', rows['greyed out (submenu)'].get('disabled') and rows['greyed out'].get('disabled'))
        for name, colour in (('custom PNG', RED), ('extension icon', BLUE)):
            px = rows[name].get('pixels')
            check(f'{name} keeps its own colour', px and distance(px['mostColourful'], colour) <= 90,
                  px and {'mostColourful': px['mostColourful'], 'expected': colour, 'src': rows[name].get('src')})
        px = rows['emoji'].get('pixels')
        check('emoji keeps its own colours', px and rows['emoji'].get('decoration') == 'text' and px['colourSpread'] >= 100,
              px and {'mostColourful': px['mostColourful'], 'spread': px['colourSpread']})
        # The editor: list and gallery icons take the text colour; a hidden row's icon is dimmed like its name.
        js('for (const p of document.querySelectorAll("menupopup")) if (p.state === "open") p.hidePopup(); await sleep(600); return 1;')
        js(OPEN_EDITOR)
        hidden = js(EDITOR + '''
            const select = ed().querySelector('[data-cme-menu]'); select.value = 'tabContextMenu'; select.dispatchEvent(new win.Event('change', {bubbles: true})); await sleep(600);
            const rowOf = key => [...ed().querySelectorAll('[data-cme-key]')].find(r => r.dataset.cmeKey === key);
            const row = rowOf(arguments[0]); row.scrollIntoView({block: 'center'}); await sleep(400); d.activeElement?.blur(); await sleep(200);
            const rows = [row.previousElementSibling, row, row.nextElementSibling].filter(Boolean);
            const icon = r => r.querySelector('[data-action="icon"] img, [data-action="icon"] > *'), name = r => r.querySelector('[data-action="label"]');
            const shown = rows.find(r => r !== row && !r.classList.contains('cme-item-hidden') && r.querySelector('[data-action="icon"] img'));
            return {box: rect(rows), hiddenClass: row.classList.contains('cme-item-hidden'),
              hiddenIcon: screen(icon(row)), hiddenName: screen(name(row)), shownIcon: screen(icon(shown)), shownName: screen(name(shown)),
              hiddenIconOpacity: win.getComputedStyle(icon(row)).opacity, hiddenNameOpacity: win.getComputedStyle(name(row)).opacity};''', seeded['hidden'])
        park(z)
        hshot = out / f'r2-8-editor-hidden-{label}-{theme}.png'
        hbox = pad(hidden['box'], 4)
        s.grab(hshot, crop=hbox)
        himg = read_png(hshot)
        local = lambda b: (b[0] - hbox[0], b[1] - hbox[1], b[2], b[3])
        for name in ('hiddenIcon', 'hiddenName', 'shownIcon', 'shownName'):
            bg, far = ink(himg, local(hidden[name]), 2)
            hidden[name + 'Pixels'] = {'background': bg, 'ink': far, 'contrast': contrast(far, bg)}
        check('editor: the hidden row is marked hidden', hidden['hiddenClass'])
        check('editor: a hidden row\'s icon is dimmed like its name',
              hidden['hiddenIconOpacity'] == hidden['hiddenNameOpacity'] == '0.5' and
              distance(hidden['hiddenIconPixels']['ink'], hidden['hiddenNamePixels']['ink']) <= 45 and
              hidden['hiddenIconPixels']['contrast'] < hidden['shownIconPixels']['contrast'] * 0.8,
              {k: hidden[k] for k in ('hiddenIconOpacity', 'hiddenNameOpacity', 'hiddenIconPixels', 'hiddenNamePixels', 'shownIconPixels')})
        editor = js(EDITOR + '''
            const row = [...ed().querySelectorAll('[data-cme-key]')].find(r => r.dataset.cmeKey === 'context_closeTabOptions');
            row.scrollIntoView({block: 'center'}); await sleep(300);
            row.querySelector('[data-action="icon"]').click(); await sleep(900);
            d.activeElement?.blur(); await sleep(200);
            const chosen = popover().querySelector('.cme-chosen'), plain = [...popover().querySelectorAll('[data-icon-asset]')].find(t => t !== chosen && t.dataset.iconPack === 'fluent');
            // A list row the icon window does not cover.
            const below = popover().getBoundingClientRect().bottom, tree = ed().querySelector('[data-cme-tree]').getBoundingClientRect();
            const shown = [...ed().querySelectorAll('[data-cme-key]')].find(r => { const b = r.getBoundingClientRect();
              return b.top > below + 4 && b.bottom < tree.bottom - 4 && !r.classList.contains('cme-item-hidden') && r.querySelector('[data-action="icon"] img'); });
            return {box: rect([dialog(), popover()]), rowIcon: screen(shown.querySelector('[data-action="icon"] img')), rowText: screen(shown.querySelector('[data-action="label"]')),
              tileIcon: screen(plain.querySelector('img')), tileText: screen(plain.querySelector('span')),
              fill: getComputedStyle(shown.querySelector('[data-action="icon"] img')).fill, dark: win.matchMedia('(prefers-color-scheme: dark)').matches};''')
        park(z)
        eshot = out / f'r2-8-editor-{label}-{theme}.png'
        box = pad(editor['box'])
        s.grab(eshot, crop=box)
        eimg = read_png(eshot)
        local = lambda b: (b[0] - box[0], b[1] - box[1], b[2], b[3])
        for name in ('row', 'tile'):
            bg, icon_ink = ink(eimg, local(editor[name + 'Icon']), 2)
            _, text_ink = ink(eimg, local(editor[name + 'Text']), 2)
            editor[name + 'Pixels'] = {'background': bg, 'icon': icon_ink, 'text': text_ink,
                                       'iconContrast': contrast(icon_ink, bg), 'textContrast': contrast(text_ink, bg)}
            # The gallery label is drawn at 85% opacity; the icon at full text colour is at least as strong.
            check(f'editor {name}: built-in icon has the text colour',
                  distance(icon_ink, text_ink) <= 45 or (name == 'tile' and contrast(icon_ink, bg) >= contrast(text_ink, bg)),
                  editor[name + 'Pixels'])
        check('the page is in the requested theme', info['dark'] == (theme == 'dark') and editor['dark'] == (theme == 'dark'))
        report = {'package': package(mod), 'label': label, 'theme': theme, 'checks': check.results, 'failed': check.failed,
                  'rows': info['rows'] + info2['rows'] + hi['rows'], 'editor': {k: editor[k] for k in ('fill', 'dark', 'rowPixels', 'tilePixels')},
                  'editorHidden': hidden, 'pictures': [str(shot), str(shot_plain), str(shot2), str(hshot), str(eshot)]}
        (out / f'r2-8-icons-{label}-{theme}.json').write_text(json.dumps(report, indent=1))
        return report


def open_tab_menu_in(js, window_expr):
    """Opens and closes the Tab menu of the selected tab of another window."""
    return js(f'''const w = {window_expr}, tab = w.gBrowser.selectedTab, r = tab.getBoundingClientRect();
        tab.dispatchEvent(new w.MouseEvent('contextmenu', {{bubbles: true, cancelable: true, button: 2,
          clientX: r.x + 20, clientY: r.y + r.height / 2, screenX: r.x + 20, screenY: r.y + r.height / 2}}));
        const menu = w.document.getElementById('tabContextMenu');
        await until(() => menu.state === 'open'); await sleep(800); menu.hidePopup(); await sleep(600); return 1;''')


def tidy(out, mod, base, check):
    with Screen(scale=2, display=os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:94')) as s, start(s, mod, 'light') as z:
        z.ready()
        time.sleep(2)
        js = lambda body, *a: z.m.chrome(WRAP % body, *a)
        setup_tabs(js, base)
        # Open the Tab menu once, as a user would, and note its rows in the order shown.
        order_before = js(OPEN_TAB_MENU + '''const ids = [...menu.children].filter(n => n.id && !n.hidden).map(n => n.id);
            menu.hidePopup(); await sleep(600); return ids;''')
        # Seed the saved settings the way 0.2.10 saved them: whole menus. The Tab menu
        # untouched but saved before Duplicate Tab existed (so that row now sits at its
        # bottom); the Page menu with one renamed row; the Folder menu, never opened.
        seed = js(ROOT_OF + '''
            const inv = window.__contextMenuEditor.controller.getInventory();
            const state = {version: 1, options: {}, roots: {}};
            const tab = rootOf(inv, 'tabContextMenu', [arguments[0]]), page = rootOf(inv, 'contentAreaContextMenu'), folder = rootOf(inv, 'zenFolderActions');
            if (page) { const first = page.children.find(k => page.records[k].kind === 'command'); page.records[first].name = 'My renamed row'; }
            if (tab) state.roots.tabContextMenu = tab; if (page) state.roots.contentAreaContextMenu = page; if (folder) state.roots.zenFolderActions = folder;
            const raw = JSON.stringify(state);
            Services.prefs.setStringPref(arguments[1], raw);
            return {raw, menus: Object.keys(state.roots), opened: window.__contextMenuEditor.controller.getOpenScans().map(scan => scan.id)};''', 'context_duplicateTab', SETTINGS)
        check('seeded the Tab, Page and Folder menus', seed['menus'] == ['tabContextMenu', 'contentAreaContextMenu', 'zenFolderActions'], seed['menus'])
        check('only the Tab menu was opened before Tidy', seed['opened'] == ['tabContextMenu'], seed['opened'])
        # The frozen menu as a user sees it: Duplicate Tab at the bottom.
        frozen = js(OPEN_TAB_MENU + '''const ids = [...menu.children].filter(n => n.id && !n.hidden).map(n => n.id);
            const mr = menu.getOuterScreenRect(); return {ids, box: [mr.left, mr.top, mr.width, mr.height]};''')
        s.grab(out / 'r2-9-tab-menu-before-tidy.png', crop=tuple(frozen['box']))
        js('document.getElementById("tabContextMenu").hidePopup(); await sleep(600); return 1;')
        js(OPEN_EDITOR)
        # Codex finding 2: a second window that has not opened the Tab menu. Its tab shows
        # a web page: Firefox builds the Tab menu's Share submenu only for those, and a
        # saved row missing from an opening makes Tidy "not sure".
        js('''const w = OpenBrowserWindow(); await until(() => w.__contextMenuEditor?.controller && w.gBrowser?.tabs?.length, 20000);
              w.moveTo(700, 300); w.resizeTo(560, 420); await sleep(1000);
              const t = w.gBrowser.addTab(arguments[0] + '/2', {triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()});
              w.gBrowser.selectedTab = t; await sleep(2500); window.focus(); await sleep(500); return 1;''', base)
        two = js(EDITOR + 'await openTidy(); const state = tidyState(); ed().querySelector("[data-cme-tidy-cancel]")?.click(); await sleep(300); return state;')
        check('second window not opened yet: the Tab menu is "not sure" and not offered',
              'Tab menu: Open this menu once in every Zen window' in two['text'] and not any(b[0] == 'tabContextMenu' for b in two['boxes']), two)
        open_tab_menu_in(js, "[...Services.wm.getEnumerator('navigator:browser')].find(w => w !== window)")
        missing = js('''const saved = JSON.parse(Services.prefs.getStringPref(arguments[0])).roots.tabContextMenu;
            const w = [...Services.wm.getEnumerator('navigator:browser')].find(w => w !== window);
            const scans = w.__contextMenuEditor.controller.getOpenScans().find(s => s.id === 'tabContextMenu')?.scans || [];
            return scans.map(items => { const keys = new Set(items.filter(i => !i.remembered).map(i => i.key));
              return Object.keys(saved.records).filter(k => !keys.has(k) && saved.records[k].kind !== 'submenu'); });''', SETTINGS)
        two_opened = js(EDITOR + 'await openTidy(); const state = tidyState(); ed().querySelector("[data-cme-tidy-cancel]")?.click(); await sleep(300); return state;')
        # Once the second window has opened it, Tidy judges that opening: offered unticked
        # if both windows show the same rows, or "not sure" naming missing rows. (In this
        # disposable second window Firefox does not build the Share submenu for the
        # probe's synthetic right-click, so it reports that row missing.)
        check('after the second window opened it, Tidy judges that opening instead of waiting for it',
              'Tab menu: Open this menu once in every Zen window' not in two_opened['text'] and
              (['tabContextMenu', False] in two_opened['boxes'] or
               ('Tab menu: Some of its saved rows are not in the menu now' in two_opened['text'] and any(missing))),
              {'boxes': two_opened['boxes'], 'missingRows': missing})
        js('''const w = [...Services.wm.getEnumerator('navigator:browser')].find(w => w !== window); w.close(); await sleep(1500);
              window.focus(); await sleep(500); return 1;''')
        # The list as the README shows it.
        box = js(EDITOR + 'await openTidy(); d.activeElement?.blur(); await sleep(200); return rect([dialog(), popover()]);')
        park(z)
        s.grab(out / 'r2-9-tidy-list.png', crop=pad(box))
        listed = js(EDITOR + 'return {...tidyState(), saved: Services.prefs.getStringPref(arguments[0])};', SETTINGS)
        check('Codex finding 1: nothing is ticked, and Reset is off until a menu is ticked',
              listed['boxes'] == [['tabContextMenu', False]] and listed['confirmDisabled'] is True and listed['confirm'] == 'Reset 0 menus', listed['boxes'])
        check('the Tab menu is offered under "Reset only if you never moved their rows", naming Duplicate Tab',
              'Reset only if you never moved their rows' in listed['text'] and 'Duplicate Tab' in listed['text'])
        check('the Page menu is kept for its renamed row', 'Page menu: renamed rows.' in listed['text'] or 'Page: renamed rows.' in listed['text'], listed['text'])
        check('the Folder menu is "not sure" until opened', 'Open this menu once in every Zen window' in listed['text'])
        check('nothing saved before Reset', listed['saved'] == seed['raw'])
        # Codex finding 3: a row added while the list is open makes Reset save nothing and say why.
        stale = js(EDITOR + '''
            tick('tabContextMenu'); await sleep(200);
            const menu = document.getElementById('tabContextMenu'), late = document.createXULElement('menuitem');
            late.id = 'probe-late-row'; late.setAttribute('label', 'Late row');
            menu.insertBefore(late, document.getElementById('context_duplicateTab')?.nextElementSibling || menu.firstElementChild); await sleep(1200);
            popover().querySelector('[data-cme-tidy-confirm]').click(); await sleep(900);
            const after = {saved: Services.prefs.getStringPref(arguments[0]), status: ed().querySelector('[data-cme-status]').textContent, ...tidyState()};
            late.remove(); await sleep(1200);
            return after;''', SETTINGS)
        check('Codex finding 3: a list gone stale saves nothing', stale['saved'] == seed['raw'])
        check('Codex finding 3: it says what changed', 'Nothing was reset. Tab menu changed while this list was open' in stale['status'], stale['status'])
        check('Codex finding 3: the changed menu is no longer ticked', ['tabContextMenu', True] not in stale['boxes'], stale['boxes'])
        result = js(EDITOR + '''
            ed().querySelector('[data-cme-tidy-cancel]')?.click(); await sleep(300);
            await openTidy(); const before = tidyState(); tick('tabContextMenu'); await sleep(200);
            popover().querySelector('[data-cme-tidy-confirm]').click(); await sleep(900);
            const undo = ed().querySelector('[data-cme-undo]');
            return {before, after: Services.prefs.getStringPref(arguments[0]), status: ed().querySelector('[data-cme-status]').textContent, undoEnabled: !undo.disabled};''', SETTINGS)
        check('after the row went away the Tab menu is offered again', ['tabContextMenu', False] in result['before']['boxes'], result['before'])
        box = js(EDITOR + 'd.activeElement?.blur(); await sleep(200); return rect([dialog()]);')
        park(z)
        s.grab(out / 'r2-9-tidy-done.png', crop=pad(box))
        # Undo straight after, in the same editor, then tidy again for the menu check.
        undone = js(EDITOR + '''ed().querySelector('[data-cme-undo]').click(); await sleep(800);
            const raw = Services.prefs.getStringPref(arguments[0]);
            await openTidy(); const again = tidyState(); tick('tabContextMenu'); await sleep(200);
            popover().querySelector('[data-cme-tidy-confirm]').click(); await sleep(900);
            return {raw, again, retidied: Services.prefs.getStringPref(arguments[0])};''', SETTINGS)
        # The Tab menu now follows Zen again.
        js('gBrowser.removeTab(gBrowser.selectedTab); gBrowser.selectedTab = gBrowser.tabs[0]; await sleep(800); return 1;')
        tidied = js(OPEN_TAB_MENU + '''const ids = [...menu.children].filter(n => n.id && !n.hidden).map(n => n.id);
            const mr = menu.getOuterScreenRect(); return {ids, box: [mr.left, mr.top, mr.width, mr.height]};''')
        s.grab(out / 'r2-9-tab-menu-after-tidy.png', crop=tuple(tidied['box']))
        js('document.getElementById("tabContextMenu").hidePopup(); await sleep(600); return 1;')
        before, after = json.loads(seed['raw']), json.loads(result['after'])
        check('Reset removed only the Tab menu', sorted(after['roots']) == ['contentAreaContextMenu', 'zenFolderActions'], sorted(after['roots']))
        check('the Page and Folder menus are byte-identical',
              after['roots'].get('contentAreaContextMenu') == before['roots'].get('contentAreaContextMenu') and
              after['roots'].get('zenFolderActions') == before['roots'].get('zenFolderActions'))
        # The seed saved no options; every save writes them out with their defaults.
        defaults = js('return window.__contextMenuEditor?.controller ? 1 : 0;') and {
            'enabled': True, 'showIcons': True, 'iconPack': 'fluent', 'iconSize': 16, 'iconAlignment': 'center', 'iconGap': 8,
            'rowSpacing': 2, 'rounded': True, 'hoverShade': True, 'separatorOpacity': 0.5, 'monochromeExtensions': False,
            'hideUnavailable': False, 'shiftBypass': True, 'showSeparators': True, 'preferCleanLinks': False}
        check('the saved options are unchanged (the defaults, written out)', after['options'] == {**defaults, **before['options']},
              {'before': before['options'], 'after': after['options']})
        check('status says the menu was reset', result['status'] == '1 menu reset. Undo puts it back.', result['status'])
        check('Undo is available after Reset', result['undoEnabled'])
        check('Undo restores the exact saved value', undone['raw'] == seed['raw'])
        check('a second Tidy after Undo offers the Tab menu, unticked', ['tabContextMenu', False] in undone['again']['boxes'], undone['again']['boxes'])
        check('the second Reset saves the same result', undone['retidied'] == result['after'])
        check('Duplicate Tab sat at the bottom of the frozen menu',
              'context_duplicateTab' in frozen['ids'] and
              frozen['ids'].index('context_duplicateTab') > max(i for i, key in enumerate(frozen['ids'])
                                                                if key in before['roots']['tabContextMenu']['records']), frozen['ids'])
        check('after Reset the Tab menu has the order of its first opening', tidied['ids'] == order_before,
              {'first': order_before, 'after': tidied['ids']})
        report = {'package': package(mod), 'checks': check.results, 'failed': check.failed,
                  'seededMenus': seed['menus'], 'openedAtSeed': seed['opened'],
                  'secondWindowNotOpened': two, 'secondWindowOpened': two_opened, 'secondWindowMissingRows': missing, 'listed': listed, 'stale': stale,
                  'reset': result, 'undo': undone,
                  'tabOrderFirstOpening': order_before, 'tabOrderFrozen': frozen['ids'], 'tabOrderAfterTidy': tidied['ids']}
        (out / 'r2-9-tidy.json').write_text(json.dumps(report, indent=1))
        return report


def pad(box, n=10):
    x, y, w, h = box
    return (x - n, y - n, w + 2 * n, h + 2 * n)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('out', type=Path)
    parser.add_argument('check', choices=['icons', 'tidy'])
    parser.add_argument('--mod', type=Path, default=REPO / 'context-menu-editor')
    parser.add_argument('--label', default='after')
    parser.add_argument('--theme', choices=['light', 'dark'], default='light')
    parser.add_argument('--no-assert', action='store_true', help='Record results without failing (older builds).')
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), Handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{srv.server_address[1]}'
    check = Checks()
    try:
        if args.check == 'icons':
            report = icons(args.out, args.mod.resolve(), args.label, args.theme, base, check)
        else:
            report = tidy(args.out, args.mod.resolve(), base, check)
    finally:
        srv.shutdown()
    for name, result in report['checks'].items():
        print(('PASS ' if result['ok'] else 'FAIL ') + name + ('' if result['ok'] else f"  {json.dumps(result.get('detail'))[:400]}"))
    print(json.dumps({'package': report['package'], 'failed': report['failed']}))
    if report['failed'] and not args.no_assert:
        raise SystemExit(1)


if __name__ == '__main__':
    main()

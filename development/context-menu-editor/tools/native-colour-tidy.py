"""Context Menu Editor 0.2.12 checks in a disposable Zen on a private Xvfb screen.

Two checks, each in a fresh disposable profile (never the everyday one):

  icons  The real Tab menu with a highlighted row, a normal row and a greyed-out row.
         Saves the menu at double resolution and reports, from the screen pixels, the
         colour of each row's icon and words and their contrast with the row.
  tidy   Seeds the saved settings the way 0.2.10 saved whole menus, then uses the real
         editor: Menu options -> Tidy Saved Menus..., takes a picture of the list,
         confirms, checks what was saved, and checks that Undo restores the old value.
         Its r2-9-tidy-list.png is the README's screenshots/tidy-saved-menus.png.

Run from a Linux/WSL checkout (numpy is needed, so no -I):

    python3 development/context-menu-editor/tools/native-colour-tidy.py <out> icons \
        [--mod DIR] [--label after] [--theme light|dark]
    python3 development/context-menu-editor/tools/native-colour-tidy.py <out> tidy [--mod DIR]

--mod defaults to the built context-menu-editor/ folder; pass an older build's folder
for "before" pictures. The private screen is 127.0.0.1:94 unless ZENSHOT_DISPLAY says
otherwise. Results print as JSON lines and are written to <out>/<label>-<theme>.json.
"""
import argparse, configparser, http.server, json, os, socketserver, sys, threading, time
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / 'development' / 'tools'))
from zenshot import Screen  # noqa: E402
import zenprobe  # noqa: E402

TABS = ['Project notes', 'Weekly plan', 'Recipes', 'Reading list']
SETTINGS = 'extension.context-menu-editor.settings'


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


def ink(img, box, scale):
    """The row's background (its most common colour) and the pixel in `box` furthest from it."""
    import numpy as np
    x, y, w, h = (int(round(v * scale)) for v in box)
    part = img[y:y + h, x:x + w].reshape(-1, 3)
    colours, counts = np.unique(part, axis=0, return_counts=True)
    background = colours[counts.argmax()]
    far = part[np.abs(part.astype(int) - background.astype(int)).sum(axis=1).argmax()]
    return [int(v) for v in background], [int(v) for v in far]


def read_png(path):
    import numpy as np, zlib, struct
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


def icons(out, mod, label, theme, base):
    with Screen(scale=2, display=os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:94')) as s, start(s, mod, theme) as z:
        z.ready()
        time.sleep(2)
        js = lambda body, *a: z.m.chrome(WRAP % body, *a)
        setup_tabs(js, base)
        js(OPEN_TAB_MENU + 'menu.hidePopup(); await sleep(600); return 1;')
        park(z)
        # The last tab's menu: its Close Multiple Tabs submenu has a greyed-out row
        # (Close Tabs to the Right or Below). The submenu opens from Close Multiple
        # Tabs, which stays highlighted, and one submenu row is highlighted too.
        info = js(OPEN_TAB_MENU.replace('gBrowser.tabs[1]', 'gBrowser.tabs[gBrowser.tabs.length - 1]') + '''
            const dark = matchMedia('(prefers-color-scheme: dark)').matches;
            const visible = popup => [...popup.children].filter(n => ['menu', 'menuitem'].includes(n.localName) && !n.hidden && n.getBoundingClientRect().height > 0);
            const parent = document.getElementById('context_closeTabOptions');
            parent.openMenu(true); await until(() => parent.menupopup.state === 'open'); await sleep(700);
            const sub = parent.menupopup, subRows = visible(sub);
            const off = n => n.hasAttribute('disabled') && n.getAttribute('disabled') !== 'false';
            const disabled = subRows.find(n => off(n) && n.querySelector('.cme-decoration img'));
            const disabledMain = visible(menu).find(n => off(n) && n.querySelector('.cme-decoration img'));
            const active = subRows.find(n => !off(n) && n.querySelector('.cme-decoration img'));
            sub.activeChild = active; await sleep(700);
            if (!active.hasAttribute('_moz-menuactive')) { active.setAttribute('_moz-menuactive', 'true'); await sleep(500); }
            const normal = visible(menu).find(n => n !== parent && n.querySelector('.cme-decoration img') && !off(n));
            const describe = (name, n) => { if (!n) return {name, missing: true};
              const popup = n.parentElement, img = n.querySelector('.cme-decoration img'), text = n.querySelector('.menu-text, .menu-iconic-text, label');
              const pr = popup.getOuterScreenRect(), m = popup.getBoundingClientRect();
              // Popups are their own windows: convert from the popup to screen pixels.
              const shift = n2 => { const b = n2.getBoundingClientRect(); return [pr.left + b.left - m.left, pr.top + b.top - m.top, b.width, b.height]; };
              return {name, id: n.id, label: n.getAttribute('label'), active: n.hasAttribute('_moz-menuactive'), disabled: off(n),
                color: getComputedStyle(n).color, opacity: getComputedStyle(n).opacity,
                fill: img ? getComputedStyle(img).fill : null, filter: img ? getComputedStyle(img).filter : null, src: img?.getAttribute('src'),
                row: shift(n), icon: img ? shift(img) : null, text: text ? shift(text) : null}; };
            const rs = [menu, sub].map(p => p.getOuterScreenRect());
            const x = Math.min(...rs.map(r => r.left)), y = Math.min(...rs.map(r => r.top));
            return {dark, menu: [x, y, Math.max(...rs.map(r => r.right)) - x, Math.max(...rs.map(r => r.bottom)) - y],
              rows: [describe('highlighted (submenu row)', active), describe('open submenu row', parent), describe('normal', normal), describe('greyed out (submenu)', disabled), describe('greyed out', disabledMain)]};''')
        shot = out / f'r2-8-icons-{label}-{theme}.png'
        s.grab(shot, crop=tuple(info['menu']))
        img = read_png(shot)
        ox, oy = info['menu'][0], info['menu'][1]
        for row in info['rows']:
            if row.get('missing') or not row.get('icon'):
                continue
            local = lambda b: (b[0] - ox, b[1] - oy, b[2], b[3])
            bg, icon_ink = ink(img, local(row['icon']), 2)
            _, text_ink = ink(img, local(row['text']), 2) if row.get('text') else (None, None)
            row['pixels'] = {'background': bg, 'icon': icon_ink, 'text': text_ink,
                             'iconContrast': contrast(icon_ink, bg), 'textContrast': contrast(text_ink, bg) if text_ink else None}
        # The editor itself: the row list and the icon window's gallery draw the
        # same artwork in about:preferences, so check it there too.
        js('for (const p of document.querySelectorAll("menupopup")) if (p.state === "open") p.hidePopup(); await sleep(600); return 1;')
        js(OPEN_EDITOR)
        editor = js(EDITOR + '''
            const select = ed().querySelector('[data-cme-menu]'); select.value = 'tabContextMenu'; select.dispatchEvent(new win.Event('change', {bubbles: true})); await sleep(600);
            const row = [...ed().querySelectorAll('[data-cme-key]')].find(r => r.dataset.cmeKey === 'context_closeTabOptions');
            row.scrollIntoView({block: 'center'}); await sleep(300);
            row.querySelector('[data-action="icon"]').click(); await sleep(900);
            d.activeElement?.blur(); await sleep(200);
            const screen = el => { const b = el.getBoundingClientRect(); return [win.mozInnerScreenX + b.left, win.mozInnerScreenY + b.top, b.width, b.height]; };
            const chosen = popover().querySelector('.cme-chosen'), plain = [...popover().querySelectorAll('[data-icon-asset]')].find(t => t !== chosen && t.dataset.iconPack === 'fluent');
            // A list row the icon window does not cover.
            const below = popover().getBoundingClientRect().bottom, tree = ed().querySelector('[data-cme-tree]').getBoundingClientRect();
            const shown = [...ed().querySelectorAll('[data-cme-key]')].find(r => { const b = r.getBoundingClientRect();
              return b.top > below + 4 && b.bottom < tree.bottom - 4 && r.querySelector('[data-action="icon"] img'); });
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
        info['editor'] = {k: editor[k] for k in ('fill', 'dark', 'rowPixels', 'tilePixels')}
        info.update(label=label, theme=theme, picture=str(shot), editorPicture=str(eshot))
        (out / f'r2-8-icons-{label}-{theme}.json').write_text(json.dumps(info, indent=1))
        print(json.dumps(info), flush=True)


def tidy(out, mod, base):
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
        seed = js('''
            const inv = window.__contextMenuEditor.controller.getInventory();
            const root = (id, edit) => { const menu = inv.find(m => m.id === id); if (!menu) return null;
              const seen = new Map(); for (const item of menu.items) seen.set(item.key, (seen.get(item.key) || 0) + 1);
              const items = menu.items.filter(item => !item.remembered && seen.get(item.key) === 1 && item.key !== arguments[0]);
              const keys = new Set(items.map(item => item.key));
              const out = {children: [], records: {}};
              for (const item of items) { if (item.parentKey !== null && !keys.has(item.parentKey)) continue;
                out.records[item.key] = {kind: item.kind, hidden: false, removed: false, showIcon: true, ...(item.kind === 'native-menu' ? {children: []} : {})};
                (item.parentKey === null ? out.children : out.records[item.parentKey].children).push(item.key); }
              if (edit) { const first = out.children.find(k => out.records[k].kind === 'command'); out.records[first].name = 'My renamed row'; }
              return out; };
            const state = {version: 1, options: {}, roots: {}};
            const tab = root('tabContextMenu'), page = root('contentAreaContextMenu', true), folder = root('zenFolderActions');
            if (tab) state.roots.tabContextMenu = tab; if (page) state.roots.contentAreaContextMenu = page; if (folder) state.roots.zenFolderActions = folder;
            const raw = JSON.stringify(state);
            Services.prefs.setStringPref(arguments[1], raw);
            return {raw, menus: Object.keys(state.roots), opened: window.__contextMenuEditor.controller.getOpenScans().map(scan => scan.id)};''', 'context_duplicateTab', SETTINGS)
        # The frozen menu as a user sees it: Duplicate Tab at the bottom.
        frozen = js(OPEN_TAB_MENU + '''const ids = [...menu.children].filter(n => n.id && !n.hidden).map(n => n.id);
            const mr = menu.getOuterScreenRect(); return {ids, box: [mr.left, mr.top, mr.width, mr.height]};''')
        s.grab(out / 'r2-9-tab-menu-before-tidy.png', crop=tuple(frozen['box']))
        js('document.getElementById("tabContextMenu").hidePopup(); await sleep(600); return 1;')
        js('''const t = gBrowser.addTrustedTab('about:preferences'); gBrowser.selectedTab = t;
              const gear = () => t.linkedBrowser.contentWindow?.document?.querySelector('.sineItem[mod-id="context-menu-editor"] .sineItemConfigureButton');
              await until(gear, 15000); t.linkedBrowser.contentWindow.gotoPref('paneSineMods'); await sleep(800);
              gear().click(); await sleep(1500); return 1;''')
        box = js(EDITOR + '''
            ed().querySelector('[data-cme-toolbar="options"]').click(); await sleep(400);
            ed().querySelector('[data-cme-tidy]').click(); await sleep(700);
            d.activeElement?.blur(); await sleep(200);
            return rect([dialog(), popover()]);''')
        park(z)
        s.grab(out / 'r2-9-tidy-list.png', crop=pad(box))
        listed = js(EDITOR + '''const p = popover();
            return {text: p.innerText, ticked: [...p.querySelectorAll('[data-cme-tidy-menu]')].map(b => [b.dataset.cmeTidyMenu, b.checked]),
              confirm: p.querySelector('[data-cme-tidy-confirm]')?.textContent,
              saved: Services.prefs.getStringPref(arguments[0])};''', SETTINGS)
        result = js(EDITOR + '''
            popover().querySelector('[data-cme-tidy-confirm]').click(); await sleep(900);
            const after = Services.prefs.getStringPref(arguments[0]);
            const status = ed().querySelector('[data-cme-status]').textContent;
            const undo = ed().querySelector('[data-cme-undo]');
            return {after, status, undoEnabled: !undo.disabled};''', SETTINGS)
        box = js(EDITOR + 'd.activeElement?.blur(); await sleep(200); return rect([dialog()]);')
        park(z)
        s.grab(out / 'r2-9-tidy-done.png', crop=pad(box))
        # Undo straight after, in the same editor, then tidy again for the menu check.
        undone = js(EDITOR + '''ed().querySelector('[data-cme-undo]').click(); await sleep(800);
            const raw = Services.prefs.getStringPref(arguments[0]);
            ed().querySelector('[data-cme-toolbar="options"]').click(); await sleep(400);
            ed().querySelector('[data-cme-tidy]').click(); await sleep(700);
            const again = popover().querySelector('[data-cme-tidy-confirm]').textContent;
            popover().querySelector('[data-cme-tidy-confirm]').click(); await sleep(900);
            return {raw, again, retidied: Services.prefs.getStringPref(arguments[0])};''', SETTINGS)
        # The Tab menu now follows Zen again.
        js('gBrowser.removeTab(gBrowser.selectedTab); gBrowser.selectedTab = gBrowser.tabs[0]; await sleep(800); return 1;')
        tidied = js(OPEN_TAB_MENU + '''const ids = [...menu.children].filter(n => n.id && !n.hidden).map(n => n.id);
            const mr = menu.getOuterScreenRect(); return {ids, box: [mr.left, mr.top, mr.width, mr.height]};''')
        s.grab(out / 'r2-9-tab-menu-after-tidy.png', crop=tuple(tidied['box']))
        js('document.getElementById("tabContextMenu").hidePopup(); await sleep(600); return 1;')
        effective = js('''const v = JSON.parse(arguments[0]); return Object.assign({enabled: true, showIcons: true, iconPack: 'fluent', iconSize: 16,
            iconAlignment: 'center', iconGap: 8, rowSpacing: 2, rounded: true, hoverShade: true, separatorOpacity: 0.5, monochromeExtensions: false,
            hideUnavailable: false, shiftBypass: true, showSeparators: true, preferCleanLinks: false}, v.options);''', seed['raw'])
        before, after = json.loads(seed['raw']), json.loads(result['after'])
        report = {
            'seededMenus': seed['menus'], 'openedAtSeed': seed['opened'],
            'listText': listed['text'], 'ticked': listed['ticked'], 'confirmLabel': listed['confirm'],
            'nothingSavedBeforeConfirm': listed['saved'] == seed['raw'],
            'menusAfter': sorted(after['roots']),
            'tabMenuReset': 'tabContextMenu' not in after['roots'],
            'pageMenuUnchanged': after['roots'].get('contentAreaContextMenu') == before['roots'].get('contentAreaContextMenu'),
            'folderMenuUnchanged': after['roots'].get('zenFolderActions') == before['roots'].get('zenFolderActions'),
            'optionsUnchanged (effective values)': after['options'] == effective,
            'status': result['status'], 'undoEnabledAfterTidy': result['undoEnabled'],
            'undoRestoresExactValue': undone['raw'] == seed['raw'], 'secondTidyOffers': undone['again'],
            'secondTidySameResult': undone['retidied'] == result['after'],
            'tabOrderFirstOpening': order_before, 'tabOrderFrozen': frozen['ids'], 'tabOrderAfterTidy': tidied['ids'],
            'duplicateTabAtBottomWhenFrozen': frozen['ids'][-1:] == ['context_duplicateTab'] or
                                              frozen['ids'].index('context_duplicateTab') > frozen['ids'].index(before['roots']['tabContextMenu']['children'][-1])
                                              if 'context_duplicateTab' in frozen['ids'] else None,
            'tabOrderAfterTidyMatchesFirstOpening': tidied['ids'] == order_before,
        }
        (out / 'r2-9-tidy.json').write_text(json.dumps(report, indent=1))
        print(json.dumps(report, indent=1), flush=True)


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
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), Handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{srv.server_address[1]}'
    try:
        if args.check == 'icons':
            icons(args.out, args.mod.resolve(), args.label, args.theme, base)
        else:
            tidy(args.out, args.mod.resolve(), base)
    finally:
        srv.shutdown()


if __name__ == '__main__':
    main()

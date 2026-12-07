"""Icon audit: every right-click menu, with the icon Context Menu Editor gives each row.

Run on Linux/WSL from the collection checkout (numpy is needed, so no -I):

    python3 development/context-menu-editor/tools/icon-audit.py <output folder> \
        [--cme <runtime folder>] [--forks <folder>] [--dark]

It starts a disposable Zen on a private Xvfb screen (zenshot.py, scale 2) with this
collection's mods and the three forks installed side by side: Context Menu Editor, Define
Word, Better Zen Folders, Zen Icons, Glance Controls, Glance Bubbles, Search Engine Select,
Zen Site Appearance Toggle and Even Better New Tab Button. `--cme` picks the editor build
to test (default: the built context-menu-editor/ folder), so an older copy gives the
"before" side of a comparison. `--forks` is a folder holding the forks' runtime folders by
repository name (for example a `git archive main` of each clone); default
.backup-scratch/forks/.

It right-clicks a local page (plain, selected word, link, image, text box), a tab, a
folder, the Space name, the empty sidebar and a bookmark, opens the submenus that hold
commands, and for each opening writes a PNG of the menu (with its submenu) and a row
list. Everything goes to <output folder>: <menu>.png and rows.json (menu, submenu, label,
row ID, which mod added it, and the icon file shown). Nothing is edited: these are the
default icons a new user sees. The private screen is 127.0.0.1:99 unless ZENSHOT_DISPLAY
names another.
"""
import argparse, configparser, http.server, json, os, re, socketserver, sys, threading, time
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / 'development' / 'tools'))
from zenshot import Screen  # noqa: E402
import zenprobe  # noqa: E402

PAGE = '''<!doctype html><meta charset="utf-8"><title>Field notes</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect width='16' height='16' rx='4' fill='%232f7d6d'/%3E%3C/svg%3E">
<style>body{font:18px/1.5 sans-serif;margin:0;background:#fafaf8;color:#222}
#plain{position:absolute;left:40px;top:30px;width:600px;height:60px}
#sel{position:absolute;left:40px;top:110px}#link{position:absolute;left:40px;top:170px}
#img{position:absolute;left:40px;top:230px;width:160px;height:100px}
#inp{position:absolute;left:40px;top:360px;width:300px;font:18px sans-serif}</style>
<div id="plain"><h1 style="margin:0">Field notes</h1></div>
<p id="sel">A <span id="word">resilient</span> garden needs little water.</p>
<a id="link" href="/notes">Read the full article</a>
<img id="img" alt="" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='100'%3E%3Crect width='160' height='100' fill='%23b7dccf'/%3E%3Ccircle cx='50' cy='60' r='26' fill='%232f7d6d'/%3E%3C/svg%3E">
<input id="inp" value="Weekly plan">'''
TABS = [('Field notes', '#2f7d6d'), ('Weekly plan', '#c0623b'), ('Recipes', '#6b5fb5'), ('Reading list', '#3a78b5'),
        ('Travel ideas', '#b5833a'), ('Garden log', '#5a9a3c')]


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        key = self.path.strip('/')
        if key.isdigit():
            title, colour = TABS[int(key) % len(TABS)]
            body = (f'<!doctype html><meta charset="utf-8"><title>{title}</title><link rel="icon" href="data:image/svg+xml,'
                    f'%3Csvg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 16 16\'%3E%3Crect width=\'16\' height=\'16\' rx=\'4\' '
                    f'fill=\'{colour.replace("#", "%23")}\'/%3E%3C/svg%3E"><body style="font:18px sans-serif;margin:60px"><h1>{title}</h1>')
        else:
            body = PAGE
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.end_headers()
        self.wfile.write(body.encode())


WRAP = ('const args = arguments; return (async (arguments) => { const sleep = ms => new Promise(r => setTimeout(r, ms));'
        'const until = async (f, ms = 10000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = f(); if (v) return v; await sleep(150); } throw new Error("timed out"); };'
        'const {event: nativeEvent} = ChromeUtils.importESModule("chrome://remote/content/shared/webdriver/Event.sys.mjs");'
        '%s })(args);')

# Rows of every open popup, with the icon shown. `own` is the row's own artwork
# (a mod or Zen drew it); `cme` is the editor's decoration.
ROWS = r'''
const iconOf = node => {
  const deco = node.querySelector(':scope > .cme-decoration img, :scope > .cme-decoration .cme-symbol');
  if (deco) return {cme: deco.getAttribute('src') || ('symbol:' + deco.textContent)};
  const own = node.getAttribute('image') || node.querySelector(':scope > img.menu-icon, :scope > .menu-iconic-icon')?.getAttribute('src');
  const css = getComputedStyle(node).listStyleImage;
  return {own: own || (css && css !== 'none' ? css : null)};
};
const rowsOf = (popup, menuName, submenu) => [...popup.children].filter(n => ['menu', 'menuitem'].includes(n.localName) && n.getBoundingClientRect().height > 0)
  .map(n => ({menu: menuName, submenu, label: n.getAttribute('label') || '', id: n.id || null, type: n.getAttribute('type') || null,
    source: window.__contextMenuEditor?.resolveSource(n)?.name || null, ...iconOf(n)}));
const box = popups => { const rs = popups.map(p => p.getOuterScreenRect());
  const x = Math.min(...rs.map(r => r.left)), y = Math.min(...rs.map(r => r.top));
  return [x, y, Math.max(...rs.map(r => r.right)) - x, Math.max(...rs.map(r => r.bottom)) - y]; };
'''

CLOSE = '''for (const p of document.querySelectorAll('menupopup')) if (p.state === 'open' || p.state === 'showing') p.hidePopup();
await sleep(400); return 1;'''


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('out', type=Path)
    ap.add_argument('--cme', type=Path, default=REPO / 'context-menu-editor')
    ap.add_argument('--forks', type=Path, default=REPO / '.backup-scratch' / 'forks')
    ap.add_argument('--dark', action='store_true')
    a = ap.parse_args()
    out = a.out
    out.mkdir(parents=True, exist_ok=True)
    mods = [a.cme] + [REPO / m for m in ('define-word', 'better-zen-folders', 'zen-icons', 'glance-controls', 'glance-bubbles')]
    mods += [a.forks / m for m in ('Search-Engine-Select', 'Zen-Site-Appearance-Toggle', 'zen-even-better-new-tab-button')]
    missing = [str(m) for m in mods if not (m / 'theme.json').exists()]
    if missing:
        sys.exit('Missing mod folders: ' + ', '.join(missing))
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), Handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{srv.server_address[1]}'
    app = configparser.ConfigParser()
    app.read(Path(zenprobe.ZEN).parent / 'application.ini')
    prefs = {'ui.systemUsesDarkTheme': 1 if a.dark else 0, 'sine.is-cosine': False,
             'better-zen-folders.folder-url-pins-enabled': False, 'better-zen-folders.folder-url-pins-consent-version': 1,
             'zen.updates.last-build-id': app['App']['BuildID'], 'zen.updates.last-version': app['App']['Version']}
    rows, shots = [], []
    try:
        with Screen(scale=2, display=os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:99')) as s, \
                s.zen('cme-icon-audit', mods=mods, prefs=prefs) as z:
            z.ready()
            time.sleep(2)
            js = lambda body, *args: z.m.chrome(WRAP % body, *args)

            def content(script):
                # Marionette's content target is a tab; point it at the fixture page.
                z.m.command('Marionette:SetContext', {'value': 'content'})
                for handle in z.m.command('WebDriver:GetWindowHandles'):
                    z.m.command('WebDriver:SwitchToWindow', {'handle': handle, 'focus': False})
                    if z.m.command('WebDriver:GetCurrentURL').get('value', '').endswith('/page'):
                        break
                try:
                    return z.m.command('WebDriver:ExecuteScript', {'script': script, 'args': []}).get('value')
                finally:
                    z.m.command('Marionette:SetContext', {'value': 'chrome'})

            def park():
                z.m.command('Marionette:SetContext', {'value': 'chrome'})
                z.m.command('WebDriver:PerformActions', {'actions': [{'type': 'pointer', 'id': 'park',
                    'parameters': {'pointerType': 'mouse'}, 'actions': [{'type': 'pointerMove', 'x': 3, 'y': 3, 'duration': 0}]}]})
                time.sleep(0.3)

            def shoot(name, open_js, submenus=()):
                """open_js opens one top-level popup and returns it as `popup`. Each entry in
                submenus is (file suffix, CSS selector of the <menu> row) opened on top."""
                js(CLOSE)
                park()
                for suffix, selector in [('', None), *submenus]:
                    js(CLOSE)
                    result = js(ROWS + open_js + '''
                      const sel = arguments[1], popups = [popup];
                      if (sel) { const m = popup.querySelector(sel); if (!m || m.hidden || !m.getBoundingClientRect().height) return null;
                        m.openMenu(true); await until(() => m.menupopup.state === 'open', 5000); await sleep(700); popups.push(m.menupopup); }
                      await sleep(300);
                      const list = rowsOf(popup, arguments[0], null);
                      if (sel) list.push(...rowsOf(popups[1], arguments[0], popup.querySelector(sel).getAttribute('label')));
                      return {rows: list, box: box(popups)};''', name, selector)
                    if not result:
                        print(f'{name}{suffix}: not shown', flush=True)
                        continue
                    file = f'{name}{suffix}.png'
                    x, y, w, h = result['box']
                    s.grab(out / file, crop=(x - 8, y - 8, w + 16, h + 16))
                    shots.append(file)
                    for r in result['rows']:
                        if not suffix or r['submenu']:
                            rows.append(r)
                    print(file, len(result['rows']), 'rows', flush=True)
                js(CLOSE)

            js('window.moveTo(0, 0); window.resizeTo(1280, 800); await sleep(800); return 1;')
            # Tabs: the fixture page (selected), a plain tab, a pinned tab, two tabs in a
            # folder (Better Zen Folders adds rows for those) and a bookmark on the toolbar.
            js('''const SP = Services.scriptSecurityManager.getSystemPrincipal(), first = gBrowser.tabs[0];
                  document.querySelectorAll('zen-sidebar-notification').forEach(n => n.remove());
                  const add = path => gBrowser.addTab(arguments[0] + path, {triggeringPrincipal: SP});
                  const page = add('/page'); for (let i = 1; i < 6; i++) add('/' + i);
                  gBrowser.selectedTab = page; gBrowser.removeTab(first); await sleep(2500);
                  const byLabel = label => gBrowser.tabs.find(t => t.label === label);
                  gBrowser.pinTab(byLabel('Reading list'));
                  gZenFolders.createFolder([byLabel('Recipes'), byLabel('Travel ideas')], {label: 'Research', renameFolder: false});
                  await sleep(800); gBrowser.selectedTab = byLabel('Field notes'); await sleep(800);
                  const PU = ChromeUtils.importESModule('resource://gre/modules/PlacesUtils.sys.mjs').PlacesUtils;
                  await PU.bookmarks.insert({parentGuid: PU.bookmarks.toolbarGuid, url: arguments[0] + '/2', title: 'Recipes'});
                  setToolbarVisibility(document.getElementById('PersonalToolbar'), true, false); await sleep(1200);
                  return 1;''', base)

            def page(selector, select=False):
                # Point at the element in the page, then right-click it with a trusted event.
                r = content(f'''const el = document.querySelector({json.dumps(selector)}); el.scrollIntoView({{block: 'center'}});
                    {"const g = getSelection(); g.removeAllRanges(); const range = document.createRange(); range.selectNodeContents(el); g.addRange(range);" if select else "getSelection().removeAllRanges();"}
                    const b = el.getBoundingClientRect(); return [b.x + Math.min(20, b.width / 2), b.y + b.height / 2];''')
                return '''const b = gBrowser.selectedBrowser.getBoundingClientRect(), popup = document.getElementById('contentAreaContextMenu');
                  await nativeEvent.synthesizeMouseAtPoint(b.x + %f, b.y + %f, {type: 'contextmenu', button: 2}, window);
                  await until(() => popup.state === 'open', 6000); await sleep(900);''' % tuple(r)

            at = lambda selector, popup_id, dy='b.height / 2': '''const t = %s, id = %s;
                  const b = t.getBoundingClientRect();
                  await nativeEvent.synthesizeMouseAtPoint(b.x + Math.min(30, b.width / 2), b.y + %s, {type: 'contextmenu', button: 2}, window);
                  const popup = await until(() => document.getElementById(id)?.state === 'open' && document.getElementById(id), 6000);
                  await sleep(900);''' % (selector, json.dumps(popup_id), dy)

            shoot('page-plain', page('#plain'))
            shoot('page-selection', page('#word', select=True))
            shoot('page-link', page('#link'))
            shoot('page-image', page('#img'))
            shoot('page-text-box', page('#inp'))
            label = lambda name: f"gBrowser.tabs.find(t => t.label === {json.dumps(name)})"
            # Every visible submenu of a menu, by position, so ID-less mod submenus are included.
            mark = '''const list = [...popup.children].filter(n => n.localName === 'menu' && n.getBoundingClientRect().height > 0);
                list.forEach((n, i) => n.setAttribute('data-audit-menu', String(i)));
                return list.map(n => n.getAttribute('label'));'''

            def with_submenus(name, open_js):
                labels = js(ROWS + open_js + mark) or []
                js(CLOSE)
                print(name, 'submenus:', labels, flush=True)
                slug = lambda text: re.sub(r'[^a-z0-9]+', '-', text.lower()).strip('-')[:24]
                shoot(name, open_js, [(f'-{slug(t)}', f'menu[data-audit-menu="{i}"]') for i, t in enumerate(labels)])

            with_submenus('tab', at(label('Weekly plan'), 'tabContextMenu'))
            with_submenus('tab-pinned', at(label('Reading list'), 'tabContextMenu'))
            with_submenus('tab-in-folder', at(label('Recipes'), 'tabContextMenu'))
            with_submenus('folder', at("gBrowser.tabGroups.find(g => g.label === 'Research')?.labelElement", 'zenFolderActions'))
            with_submenus('space', at("document.querySelector('.zen-current-workspace-indicator')", 'zenWorkspaceMoreActions'))
            with_submenus('toolbar', at("[...document.querySelectorAll('#tabbrowser-arrowscrollbox-periphery, .zen-workspace-empty-space, #zen-tabs-wrapper')].find(n => n.getBoundingClientRect().height > 20)",
                                        'toolbar-context-menu', 'b.height - 6'))
            try:
                with_submenus('bookmark', at("[...document.getElementById('PlacesToolbarItems').children].find(n => n.label === 'Recipes')", 'placesContext'))
            except RuntimeError as error:  # The bookmarks toolbar does not always show in a fresh profile.
                print('bookmark menu not opened:', str(error)[:120], flush=True)
                js(CLOSE)
            # Glance Bubbles' own menu: open a Glance, minimise it to a bubble, right-click the bubble.
            ok = js('''const G = gZenGlanceManager, SP = Services.scriptSecurityManager.getSystemPrincipal();
                if (!G?.openGlance || !window.gGlanceBubbles) return false;
                await G.openGlance({url: arguments[0] + '/5', clientX: 200, clientY: 200, width: 40, height: 40, triggeringPrincipal: SP});
                await sleep(2500);
                const b = gBrowser.selectedTab.linkedBrowser.closest('.browserContainer')?.querySelector('.glance-bubbles-minimise');
                if (!b) return false; b.doCommand(); await sleep(1500);
                return Boolean(document.getElementById('glance-bubbles-layer')?.children.length);''', base)
            if ok:
                shoot('glance-bubble', at("document.getElementById('glance-bubbles-layer').firstElementChild", 'glance-bubbles-menu'))
            inventory = js('return window.__contextMenuEditor.controller.getInventory().map(m => ({id: m.id, label: m.label, '
                           'items: m.items.map(i => ({key: i.key, kind: i.kind, label: i.label, parentKey: i.parentKey, nativeId: i.nativeId, '
                           'l10nId: i.l10nId, iconURL: i.iconURL, available: i.available, source: i.source}))}));')
    finally:
        srv.shutdown()
    (out / 'rows.json').write_text(json.dumps({'rows': rows, 'shots': shots}, indent=1, ensure_ascii=False))
    (out / 'inventory.json').write_text(json.dumps(inventory, indent=1, ensure_ascii=False))
    print('wrote', out, flush=True)


if __name__ == '__main__':
    main()

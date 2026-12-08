"""Pictures behind the limits of the two size boxes (0.3.37): Folder Name Size (px) and
Outline-Free Icon Size in Move to Folder (%).

Draws a disposable Zen with this mod and Zen Icons on a private Xvfb screen (see
development/tools/zenshot.py), at double resolution, and saves to OUT_DIR:
- names-<size>.png: the sidebar at each folder name size, same crop;
- menu-icon-<percent>.png: Move to Folder with an outline-free folder icon at each size;
- settings-saved-30.png / settings-clamped.png: the Folder Name Size box holding a size
  saved before 0.3.37 (30), then after typing 31 (brought to 24).

    ZENSHOT_DISPLAY=127.0.0.1:88 python3 development/better-zen-folders/tools/size_limit_shots.py OUT_DIR [--dark]
        [--names=8,10,14,24,28] [--icons=40,50,120,200,250]

Never touches any other profile.
"""
import json, os, socketserver, sys, threading
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import readme_screenshots as rs  # noqa: E402
from zenshot import Screen  # noqa: E402

NAME_SIZES = ['8', '10', '14', '24', '28']
ICON_SIZES = ['40', '50', '120', '200', '250']

TREE = r"""
  document.querySelectorAll('zen-sidebar-notification').forEach(n => n.remove());
  gNavToolbox.style.width = arguments[0] + 'px';
  const managers = window.__betterZenFoldersController.adapters.managers;
  T.m = name => managers.find(m => m?.constructor?.name === name);
  const tabs = {};
  for (const slug of ['chat','plan','report','brand','specs','recipes','trip','news']) tabs[slug] = await T.tab(slug);
  const work = gZenFolders.createFolder([tabs.chat, tabs.plan, tabs.report], {label: 'Work', renameFolder: false});
  await sleep(300);
  const design = gZenFolders.createFolder([tabs.brand, tabs.specs],
    {label: 'Design and brand reviews', renameFolder: false, insertAfter: work.groupContainer.lastElementChild});
  await sleep(300);
  const home = gZenFolders.createFolder([tabs.recipes, tabs.trip], {label: 'Home', renameFolder: false});
  await sleep(300);
  const colours = T.m('FolderColorManager');
  colours.setPresetColor(work, 1); colours.setPresetColor(design, 6); colours.setPresetColor(home, 4);
  // Home gets a Lucide icon from Zen Icons, drawn without the folder outline.
  // (Zen Icons repaints on an icon change, so the outline is hidden first.)
  if ('showFolderShape' in home) home.showFolderShape = false;
  else Services.prefs.setStringPref('zen.icons.folder-shapes', JSON.stringify({[home.id]: false}));
  gZenFolders.setFolderUserIcon(home, 'chrome://sine/content/zen-icons-local/lucide/house.svg'); await sleep(1500);
  if (!home.hasAttribute('zen-icons-enlarge-inner-icon')) {
    gZenFolders.setFolderUserIcon(home, 'chrome://sine/content/zen-icons-local/lucide/house-plus.svg'); await sleep(600);
    gZenFolders.setFolderUserIcon(home, 'chrome://sine/content/zen-icons-local/lucide/house.svg'); await sleep(1500);
  }
  gBrowser.selectedTab = tabs.news;
  T.tabs = tabs; T.folders = {work, design, home};
  return {nested: design.group === work, outlineFree: home.hasAttribute('zen-icons-enlarge-inner-icon'), native: 'showFolderShape' in home, shape: home.showFolderShape};
"""

NAMES = r"""
  Services.prefs.setStringPref('better-zen-folders.folder-name-size', arguments[0]); await sleep(900);
  for (const el of gNavToolbox.querySelectorAll('*')) if (el.scrollTop > 0) el.scrollTop = 0;
  await sleep(300);
  const {work, home} = T.folders;
  const label = T.label(work).querySelector('.tab-group-label');
  return {rect: T.union(T.screenRect(T.label(work)), T.screenRect(T.label(home)), T.screenRect(T.tabs.trip)),
          font: getComputedStyle(label).fontSize, row: T.screenRect(T.label(work)).h};
"""

MENU = r"""
  await T.closeMenus();
  Services.prefs.setStringPref('better-zen-folders.menu-icon-size-percent', arguments[0]); await sleep(400);
  const tab = T.tabs.news;
  await T.openContext(tab, 'tabContextMenu');
  const menu = [...document.querySelectorAll('#tabContextMenu menu')].find(m => /Move to Folder/i.test(m.label) && !m.hidden);
  if (!menu) return {state: 'no menu'};
  const state = await T.openSubmenu(menu);
  const home = [...menu.menupopup.children].find(i => i.label === 'Home');
  return {state, menu: T.screenRect(menu), sub: T.screenRect(menu.menupopup),
          scale: home?.querySelector('svg .icon')?.style.scale ?? null};
"""


def main():
    out = Path(sys.argv[1]).resolve()
    dark = '--dark' in sys.argv
    global NAME_SIZES, ICON_SIZES
    for arg in sys.argv[2:]:
        if arg.startswith('--names='):
            NAME_SIZES = arg.split('=', 1)[1].split(',')
        if arg.startswith('--icons='):
            ICON_SIZES = arg.split('=', 1)[1].split(',')
    out.mkdir(parents=True, exist_ok=True)
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), rs.Handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{srv.server_address[1]}'
    prefs = dict(rs.PREFS)
    if dark:
        prefs.update({'ui.systemUsesDarkTheme': 1, 'layout.css.prefers-color-scheme.content-override': 0,
                      'browser.theme.content-theme': 0, 'browser.theme.toolbar-theme': 0})
    mods = [rs.REPO / 'zen-icons', rs.MOD]
    display = os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:98')
    with Screen(size=(1280, 900), scale=2, display=display) as s, s.zen('bzf-size-limits', mods=mods, prefs=prefs) as z:
        z.ready()
        s.fit(z)
        js = lambda body, *a: z.m.chrome(rs.WRAP % body, *a)
        z.m.chrome(rs.LIB)
        js('T.base = arguments[0]; await sleep(800); return true;', base)
        print(js(TREE, rs.SIDEBAR), flush=True)
        # One crop for every size: the largest one's.
        rects = {size: js(NAMES, size) for size in reversed(NAME_SIZES)}
        big = rects[NAME_SIZES[-1]]['rect']
        for size in NAME_SIZES:
            r = js(NAMES, size)
            print('names', size, r['font'], r['row'], flush=True)
            s.grab(out / f'names-{size}.png', crop=(0, big['y'] - 8, rs.SIDEBAR - 8, big['h'] + 16))
        js("Services.prefs.clearUserPref('better-zen-folders.folder-name-size'); await sleep(600); return true;")
        boxes = []
        for size in ICON_SIZES:
            r = js(MENU, size)
            print('menu', size, r, flush=True)
            boxes.append((size, r))
        left = min(r['menu']['x'] for _, r in boxes if 'menu' in r) - 10
        top = min(min(r['menu']['y'], r['sub']['y']) for _, r in boxes if 'sub' in r) - 10
        right = max(r['sub']['x'] + r['sub']['w'] for _, r in boxes if 'sub' in r) + 10
        bottom = max(r['sub']['y'] + r['sub']['h'] for _, r in boxes if 'sub' in r) + 10
        for size in ICON_SIZES:
            js(MENU, size)
            s.grab(out / f'menu-icon-{size}.png', crop=(left, top, right - left, bottom - top))
        js("await T.closeMenus(); Services.prefs.clearUserPref('better-zen-folders.menu-icon-size-percent'); return true;")
        # The settings window with a size saved before 0.3.37, then a new edit (31, saved as 24).
        z.m.chrome("Services.prefs.setStringPref('better-zen-folders.folder-name-size', '30'); return true;")
        js(rs.OPEN_SETTINGS, json.loads((rs.MOD / 'theme.json').read_text())['id'])
        r = js(rs.SETTINGS_RECT, ['#better-zen-folders-folder-state-chevron', '#better-zen-folders-show-empty-folder-active-indicator'])
        s.grab(out / 'settings-saved-30.png', crop=(r['x'], r['top'] - 8, r['w'], r['bottom'] - r['top'] + 16))
        print(js(r"""const d = T.settings.w.document, input = d.querySelector('#better-zen-folders-folder-name-size input');
          input.focus(); input.value = '31'; input.dispatchEvent(new Event('input', {bubbles: true}));
          input.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true, cancelable: true}));
          await sleep(800); input.blur(); await sleep(300);
          return {box: input.value, saved: Services.prefs.getStringPref('better-zen-folders.folder-name-size')};"""), flush=True)
        r = js(rs.SETTINGS_RECT, ['#better-zen-folders-folder-state-chevron', '#better-zen-folders-show-empty-folder-active-indicator'])
        s.grab(out / 'settings-clamped.png', crop=(r['x'], r['top'] - 8, r['w'], r['bottom'] - r['top'] + 16))
    srv.shutdown()


if __name__ == '__main__':
    main()

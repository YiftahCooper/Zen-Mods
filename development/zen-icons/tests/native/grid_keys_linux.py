"""Keyboard check for the picker in a disposable Zen (Linux/WSL), with real key presses.

Starts Zen on a private Xvfb screen (development/tools/zenshot.py) with the built package,
opens the tab, folder and Space pickers and presses real keys with xdotool (Marionette's
synthetic keys do not exercise the popup's focus handling). Checks that:
- the search box has focus when each picker opens;
- Down goes from the search box to the Default tile, then into the first category;
- Right/Left move one icon, Up/Down keep the column across categories, Up from the
  Default tile returns to the search box;
- typing a letter on an icon goes back to the search box;
- Enter chooses the focused icon; Tab and Esc keep their usual meaning;
- a web page still receives arrow keys and Enter when the picker is closed.

Run (WSL; python3 without -I, numpy is in the user site), after npm run build:sine:

    ZENSHOT_DISPLAY=127.0.0.1:92 XDOTOOL=<path to xdotool> python3 \\
        development/zen-icons/tests/native/grid_keys_linux.py

XDOTOOL may point at an unpacked xdotool (apt-get download xdotool libxdo3; dpkg -x into
.backup-scratch/xdo/root); its library folder is added to LD_LIBRARY_PATH. Prints one
line per check and exits non-zero on any failure. Never touches any other profile.
"""
import os, subprocess, sys, time
from pathlib import Path

REPO = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(REPO / 'development' / 'tools'))
sys.path.insert(0, str(REPO / 'development' / 'zen-icons' / 'scripts'))
import readme_screenshots as rs  # noqa: E402
from zenshot import Screen, _env  # noqa: E402

PACKAGE = REPO / 'development' / 'zen-icons' / 'dist' / 'sine' / 'zen-icons'
DISPLAY = os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:98')
XDOTOOL = Path(os.environ.get('XDOTOOL') or
               REPO / '.backup-scratch' / 'xdo' / 'root' / 'usr' / 'bin' / 'xdotool')

STATE = r'''
  const a = document.activeElement, grid = a?.parentNode;
  return {cls: a?.className ?? '', title: a?.title ?? '', state: T.picker().state,
    group: a?.closest?.('.zen-icons-group')?.dataset.category ?? null,
    index: grid ? [...grid.children].indexOf(a) : -1,
    search: T.root()?.querySelector('.zen-icons-search')?.value ?? null};
'''


def main():
    if not (PACKAGE / 'theme.json').exists():
        sys.exit('Build the package first: npm run build:sine')
    env = _env(DISPLAY)
    lib = XDOTOOL.parents[1] / 'lib' / 'x86_64-linux-gnu'
    if lib.exists():
        env['LD_LIBRARY_PATH'] = f'{lib}:{env.get("LD_LIBRARY_PATH", "")}'
    failures = []

    def check(name, ok, detail=''):
        print(('ok    ' if ok else 'FAIL  ') + name + (f'  ({detail})' if detail and not ok else ''), flush=True)
        if not ok:
            failures.append(name)

    with Screen(size=(1280, 800), scale=1, display=DISPLAY) as s, \
            s.zen('zen-icons-keys', mods=[PACKAGE], prefs=rs.PREFS) as z:
        z.ready()
        z.m.sock.settimeout(300)
        z.m.command('WebDriver:SetTimeouts', {'script': 200000})
        js = lambda body, *a: z.m.chrome(rs.WRAP % body, *a)
        z.m.chrome(rs.LIB)
        s.fit(z)

        def keys(*names):
            for name in names:
                subprocess.run([str(XDOTOOL), 'key', name], env=env, check=True)
                time.sleep(0.25)

        def type_text(text):
            subprocess.run([str(XDOTOOL), 'type', '--delay', '80', text], env=env, check=True)
            time.sleep(0.6)

        state = lambda: js(STATE)
        js('''const SP = Services.scriptSecurityManager.getSystemPrincipal();
          T.tab = gBrowser.addTab('about:blank', {triggeringPrincipal: SP}); gBrowser.selectedTab = T.tab;
          T.folder = gZenFolders.createFolder([T.tab], {label: 'Keys', renameFolder: false});
          await sleep(800); return true;''')

        # Tab picker.
        js('''await T.viaMenu(T.tab, 'tabContextMenu', 'context_zen-edit-tab-icon'); return true;''')
        check('tab picker opens with the search box focused', state()['cls'] == 'zen-icons-search')
        keys('Down')
        check('Down from search reaches the Default tile', 'zen-icons-default-choice' in state()['cls'])
        keys('Down')
        first = state()
        check('Down from Default reaches the first icon', first['group'] is not None and first['index'] == 0, first)
        cols = js('''const g = T.root().querySelector('.zen-icons-grid:not([hidden])');
          return getComputedStyle(g).gridTemplateColumns.split(/\\s+/).length;''')
        size = js('''return T.root().querySelector('.zen-icons-grid:not([hidden])').children.length;''')
        keys('Right')
        check('Right moves one icon', state()['index'] == 1)
        keys('Left')
        check('Left moves back', state()['index'] == 0)
        if size > cols:
            keys('Down')
            check('Down keeps the column', state()['index'] == cols, f'{cols} columns')
            keys('Up')
            check('Up keeps the column', state()['index'] == 0)
        keys('Up')
        check('Up from the first row reaches Default', 'zen-icons-default-choice' in state()['cls'])
        keys('Up')
        check('Up from Default reaches the search box', state()['cls'] == 'zen-icons-search')
        keys('Down', 'Down')
        type_text('dog')
        st = state()
        check('typing on an icon continues the search', st['cls'] == 'zen-icons-search' and st['search'] == 'dog', st)
        keys('Left', 'Left')
        type_text('X')
        check('Left/Right still move the caret in the search box', state()['search'] == 'dXog')
        keys('BackSpace', 'Tab')
        check('Tab still moves to the Filter button', 'zen-icons-filter-button' in state()['cls'])
        keys('shift+Tab', 'Down', 'Down')
        chosen = state()['title']
        keys('Return')
        time.sleep(0.5)
        icon = js('return String(T.tab.zenStaticIcon || T.tab.getAttribute("image") || "");')
        check('Enter chooses the focused icon', bool(icon) and 'dog' in chosen.lower(), chosen)
        keys('Escape')
        time.sleep(0.5)
        check('Esc closes the picker', state()['state'] == 'closed')

        # Folder and Space pickers.
        js('''await T.closeMenus(); gZenFolders.changeFolderUserIcon(T.folder); await T.settle(); return true;''')
        check('folder picker opens with the search box focused', state()['cls'] == 'zen-icons-search')
        type_text('leaf')
        keys('Down', 'Down', 'Return')
        time.sleep(0.6)
        href = js('''return T.folder.querySelector('.tab-group-folder-icon svg .icon image')?.getAttribute('href') ?? '';''')
        check('Enter chooses a folder icon', bool(href))
        keys('Escape')
        js('''await T.closeMenus(); gZenWorkspaces.changeWorkspaceIcon(); await T.settle(); return true;''')
        check('Space picker opens with the search box focused', state()['cls'] == 'zen-icons-search')
        keys('Escape')
        time.sleep(0.5)

        # A web page keeps its keys while the picker is closed.
        js('''await T.closeMenus();
          const url = 'data:text/html,<title>keys:</title><script>addEventListener("keydown",e=>{document.title+=" "+e.key})</script>';
          T.page = gBrowser.addTab(url, {triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()});
          gBrowser.selectedTab = T.page; await sleep(1500); T.page.linkedBrowser.focus(); await sleep(300); return true;''')
        keys('Down', 'Up', 'Left', 'Right', 'Return')
        label = js('return T.page.label;')
        check('a page still gets arrow keys and Enter', label == 'keys: ArrowDown ArrowUp ArrowLeft ArrowRight Enter', label)

    print(f'{len(failures)} failure(s)')
    sys.exit(1 if failures else 0)


if __name__ == '__main__':
    main()

"""Keyboard check for the picker in a disposable Zen (Linux/WSL), with real key presses.

Starts Zen on a private Xvfb screen (development/tools/zenshot.py) with the built package,
opens the tab, folder and Space pickers and presses real keys with xdotool (Marionette's
synthetic keys do not exercise the popup's focus handling or input methods). Checks that:
- the search box has focus when each picker opens;
- from the search box, Down highlights the Default tile, then the first icon; the arrows
  move the highlight (Up/Down keep the column across categories) while focus stays in the
  search box; Up from the Default tile ends the highlight; Enter chooses the highlighted icon;
- Down right after fast typing uses the latest search, and the highlight is not lost when
  the pending search update arrives;
- with scrollbars that take space, a scrollbar appearing (fewer columns) is followed;
- typing an accent with a dead key works after moving through icons;
- on an icon focused with Tab, the arrows move focus and a capital letter starts a search;
- Tab and Esc keep their usual meaning; a web page still receives arrow keys and Enter
  when the picker is closed.

Run (WSL; python3 without -I, numpy is in the user site), after npm run build:sine:

    ZENSHOT_DISPLAY=127.0.0.1:92 XDOTOOL=<path to xdotool> python3 \\
        development/zen-icons/tests/native/grid_keys_linux.py [package folder]

XDOTOOL may point at an unpacked xdotool (apt-get download xdotool libxdo3; dpkg -x into
.backup-scratch/xdo/root); its library folder is added to LD_LIBRARY_PATH. The package
folder defaults to dist/sine/zen-icons. Prints one line per check and exits non-zero on
any failure. Never touches any other profile.
"""
import os, subprocess, sys, time
from pathlib import Path

REPO = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(REPO / 'development' / 'tools'))
sys.path.insert(0, str(REPO / 'development' / 'zen-icons' / 'scripts'))
import readme_screenshots as rs  # noqa: E402
from zenshot import Screen, _env  # noqa: E402

PACKAGE = Path(sys.argv[1]) if len(sys.argv) > 1 else \
    REPO / 'development' / 'zen-icons' / 'dist' / 'sine' / 'zen-icons'
DISPLAY = os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:98')
XDOTOOL = Path(os.environ.get('XDOTOOL') or
               REPO / '.backup-scratch' / 'xdo' / 'root' / 'usr' / 'bin' / 'xdotool')
# Classic scrollbars take space, so a scrollbar appearing can drop a grid column.
PREFS = {**rs.PREFS, 'widget.gtk.overlay-scrollbars.enabled': False}

# "cur" is the highlighted icon while the search box has focus, else the focused element.
STATE = r'''
  const a = document.activeElement, root = T.root();
  const h = root?.querySelector('.zen-icons-result[zen-icons-active]') ?? null;
  const cur = h && a?.classList?.contains('zen-icons-search') ? h : a;
  const grid = cur?.parentNode;
  const g = root?.querySelector('.zen-icons-grid:not([hidden])');
  return {focus: a?.className ?? '', cls: cur?.className ?? '', title: cur?.title ?? '',
    highlighted: !!h, state: T.picker().state,
    group: cur?.closest?.('.zen-icons-group')?.dataset.category ?? null,
    index: grid ? [...grid.children].indexOf(cur) : -1,
    columns: g ? getComputedStyle(g).gridTemplateColumns.split(/\s+/).length : 0,
    first: g?.children[0]?.title ?? '',
    search: root?.querySelector('.zen-icons-search')?.value ?? null};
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
            s.zen('zen-icons-keys', mods=[PACKAGE], prefs=PREFS) as z:
        z.ready()
        z.m.sock.settimeout(300)
        z.m.command('WebDriver:SetTimeouts', {'script': 200000})
        js = lambda body, *a: z.m.chrome(rs.WRAP % body, *a)
        z.m.chrome(rs.LIB)
        s.fit(z)

        def xdo(*args, pause=0.25):
            subprocess.run([str(XDOTOOL), *args], env=env, check=True)
            time.sleep(pause)

        keys = lambda *names: [xdo('key', name) for name in names]
        type_text = lambda text: xdo('type', '--delay', '80', text, pause=0.6)
        state = lambda: js(STATE)
        clear = lambda: (xdo('key', 'ctrl+a'), xdo('key', 'BackSpace', pause=0.6))
        in_search = lambda st: st['focus'] == 'zen-icons-search'

        js('''const SP = Services.scriptSecurityManager.getSystemPrincipal();
          gNavToolbox.style.width = '292px';
          T.tab = gBrowser.addTab('about:blank', {triggeringPrincipal: SP}); gBrowser.selectedTab = T.tab;
          T.folder = gZenFolders.createFolder([T.tab], {label: 'Keys', renameFolder: false});
          await sleep(800); return true;''')

        # Tab picker: the highlight moves while focus stays in the search box.
        js('''await T.viaMenu(T.tab, 'tabContextMenu', 'context_zen-edit-tab-icon'); return true;''')
        check('tab picker opens with the search box focused', in_search(state()))
        keys('Down')
        st = state()
        check('Down from search highlights the Default tile',
              'zen-icons-default-choice' in st['cls'] and st['highlighted'] and in_search(st), st)
        keys('Down')
        st = state()
        check('Down from Default highlights the first icon', st['group'] is not None and st['index'] == 0, st)
        cols = st['columns']
        keys('Right')
        check('Right moves the highlight one icon', state()['index'] == 1)
        keys('Left')
        check('Left moves it back', state()['index'] == 0)
        keys('Down')
        check('Down keeps the column', state()['index'] == cols, f'{cols} columns')
        keys('Up')
        st = state()
        check('Up keeps the column, focus still in the search box', st['index'] == 0 and in_search(st), st)
        keys('Up')
        check('Up from the first row highlights Default', 'zen-icons-default-choice' in state()['cls'])
        keys('Up')
        st = state()
        check('Up from Default ends the highlight', in_search(st) and not st['highlighted'], st)

        # Review finding 1: Down right after fast typing.
        xdo('type', '--delay', '15', 'cat', pause=0)
        xdo('key', '--delay', '10', 'Down', 'Down', pause=0.7)
        st = state()
        check('Down right after fast typing highlights the latest search\'s first icon',
              st['highlighted'] and st['search'] == 'cat' and st['index'] == 0 and st['title'] == st['first'], st)
        keys('Return')
        time.sleep(0.4)
        icon = js('return String(T.tab.zenStaticIcon || "");')
        check('Enter chooses the highlighted icon', bool(icon), st['title'])

        # Review finding 3: a scrollbar appearing drops a column.
        clear()
        type_text('dog')
        keys('Down', 'Down', 'Right')
        short = state()
        keys('Up', 'Up', 'Up')
        clear()
        keys('Down', 'Down', 'Down')
        full = state()
        if short['columns'] != full['columns']:
            check(f'Down follows the scrollbar ({short["columns"]} then {full["columns"]} columns)',
                  full['index'] == full['columns'], full)
        else:
            check('scrollbar changes the column count at this width (setup)', False,
                  f'{short["columns"]} columns both times; adjust the sidebar width')

        # Review finding 2: dead key after moving through icons; capital letter on a focused icon.
        keys('Up', 'Up', 'Up')
        clear()
        keys('Down', 'Down', 'Right')
        keys('dead_acute', 'e')
        time.sleep(0.4)
        st = state()
        check('a dead-key accent typed after moving through icons lands in the search box',
              st['search'] == 'é' and in_search(st), st)
        clear()
        keys('Tab')
        check('Tab moves to the Add Your Own Picture button', 'zen-icons-add-button' in state()['focus'])
        keys('Tab')
        check('Tab then moves to the Filter button', 'zen-icons-filter-button' in state()['focus'])
        keys('Tab', 'Tab')
        st = state()
        check('Tab reaches the Default tile itself', 'zen-icons-default-choice' in st['focus'], st)
        keys('Down', 'Right')
        st = state()
        check('on a focused icon the arrows move focus', st['index'] == 1 and not in_search(st), st)
        type_text('Dog')
        st = state()
        check('a capital letter on a focused icon starts the search', st['search'] == 'Dog' and in_search(st), st)
        keys('Escape')
        time.sleep(0.5)
        check('Esc closes the picker', state()['state'] == 'closed')

        # Folder and Space pickers.
        js('''await T.closeMenus(); gZenFolders.changeFolderUserIcon(T.folder); await T.settle(); return true;''')
        check('folder picker opens with the search box focused', in_search(state()))
        type_text('leaf')
        keys('Down', 'Down', 'Return')
        time.sleep(0.6)
        href = js('''return T.folder.querySelector('.tab-group-folder-icon svg .icon image')?.getAttribute('href') ?? '';''')
        check('Enter chooses a folder icon', bool(href))
        keys('Escape')
        js('''await T.closeMenus(); gZenWorkspaces.changeWorkspaceIcon(); await T.settle(); return true;''')
        check('Space picker opens with the search box focused', in_search(state()))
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

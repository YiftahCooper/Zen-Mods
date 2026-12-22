"""Exercise folder controls with X11 input on a private zenshot display.

    development/tools/run-test.sh python3 -B development/better-zen-folders/tests/native_controls_linux.py

Requires the zenshot and xdo_helpers prerequisites. Set ZENPROBE_ZEN to test
a different build. Uses the two shipped packages, Better Zen Folders and Zen
Icons, with a local server serving the README's fictional pages. Review the
cropped pictures in .backup-scratch/bzf-controls/ after each run. No screenshots
or profile data go in either mod.
"""
import json
import socketserver
import sys
import threading
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
from readme_screenshots import Handler, LIB, MOD, PREFS, REPO, SETUP, SIDEBAR, Screen, WRAP
from xdo_helpers import DISPLAY, WATCH_QUESTION, click, focus_x_window, pos_script, xdo

OUT = REPO / '.backup-scratch' / 'bzf-controls'
WORK = 'js:return window.__bzfShots.folders.work.labelElement'
HOME = 'js:return window.__bzfShots.folders.home.labelElement'
CHAT = 'js:return window.__bzfShots.tabs.chat'
LINE = CHAT + ".querySelector('.better-zen-folders-sticky-underline')"
BADGE = CHAT + ".querySelector('.better-zen-folders-url-pin')"


def exercise(screen, zen, base):
    m = zen.m
    zen.ready()
    screen.fit(zen)
    focus_x_window(m)
    m.chrome(LIB)

    def js(body, *args):
        return m.chrome(WRAP % body, *args)

    def check(label, expr):
        if not js('return await until(() => (' + expr + '), 4000);'):
            raise AssertionError(label)
        print('PASS', label, flush=True)

    def move(target, pause=0.2):
        xy = m.chrome(pos_script(target))
        if not xy:
            raise RuntimeError(f'Not visible: {target}')
        xdo('mousemove', *map(str, xy), pause=pause)

    def press(target, button='1'):
        click(m, target, button=button, wait=0.45)

    def pin_action(action):
        press(CHAT, '3')
        move('#better-zen-folders-url-pin-menu', 0.6)
        press('#better-zen-folders-' + action + '-url')

    print('Zen', m.chrome('return Services.appinfo.version'), flush=True)
    js('T.base = arguments[0];', base)
    js(SETUP, SIDEBAR)
    # Dismiss the first-run Developer Mode tip on the local sample page.
    js('await T.closeMenus();')
    check('nested folder fixture', 'T.folders.design.group === T.folders.work && T.tabs.chat.pinned')

    move(HOME)
    xdo('click', '--repeat', '2', '--delay', '100', '1')
    xdo('key', 'ctrl+a')
    xdo('type', 'Trips')
    xdo('key', 'Return')
    check('double-click rename', "T.folders.home.label === 'Trips' && !T.folders.home.collapsed")
    press(HOME, '3')
    press('#better-zen-folders-sticky-folder')
    check('Sticky Folder menu sets the marker',
          "T.label(T.folders.home).querySelector('.better-zen-folders-sticky-underline').getAttribute('aria-pressed') === 'true'")

    press(LINE)
    sticky = "T.tabs.chat.querySelector('.better-zen-folders-sticky-underline').getAttribute('aria-pressed')"
    check('Sticky line sets without selecting', sticky + " === 'true' && gBrowser.selectedTab === T.tabs.news")
    move(LINE)
    xdo('click', '--repeat', '2', '--delay', '120', '1', pause=0.7)
    check('a second click during the grace period restores Sticky', sticky + " === 'true'")
    js("Services.prefs.setBoolPref('better-zen-folders.show-folder-unload-button', true);")
    press(WORK)
    check('closed folder shows Sticky rows only',
          'T.folders.work.collapsed && T.tabs.chat.getBoundingClientRect().height > 0'
          ' && !T.tabs.report.getBoundingClientRect().height')
    move(WORK)
    press("js:return window.__bzfShots.folders.work.querySelector('.tab-group-label-container > .tab-reset-button')")
    check('minus unloads direct and nested tabs',
          "['chat','plan','report','brand','specs','slides'].every(k => T.tabs[k].hasAttribute('pending'))")
    move(HOME)
    move(WORK, 1.3)
    check('preview omits Sticky rows',
          "document.getElementById('zen-folder-tabs-popup').state === 'open' && "
          "document.querySelectorAll('#zen-folder-tabs-list .folders-tabs-list-item-label').length === 3")
    screen.grab(OUT / 'preview.png', crop=(0, 150, 600, 400))
    press('.better-zen-folders-preview-folder')
    check('preview heading leaves sidebar unchanged',
          "document.querySelector('.better-zen-folders-preview-folder').getAttribute('aria-expanded') === 'false'"
          ' && !T.folders.design.collapsed')
    press('#zen-folder-tabs-list-search')
    xdo('type', 'launch')
    press('#zen-folder-tabs-list [data-label^="launch"]')
    check('search opens a tab hidden under a closed heading', 'gBrowser.selectedTab === T.tabs.slides')

    press(HOME, '3')
    press('#context_zenFolderChangeIcon')
    xdo('type', 'couch')
    press('.zen-icons-result[title^="Sofa"]')
    check('Zen Icons search and choice', "T.folders.home.hasAttribute('zen-icons-has-inner-icon')")
    js("""T.icon = f => f.querySelector(':scope > .tab-group-label-container .icon image')?.getAttribute('href');
          T.sofa = T.icon(T.folders.home);""")
    check('chosen icon has a saved image', '!!T.sofa')

    press(CHAT)
    check('unloaded Sticky tab reopens', "T.tabs.chat.label === 'Team chat' && !T.tabs.chat.hasAttribute('pending')")
    pin_action('pin')
    check('Pin URL displays its badge', "!!T.tabs.chat.querySelector('.better-zen-folders-url-pin')")
    # No Marionette command while the native dialog is open: it would dismiss it.
    pin_action('edit')
    xdo('type', base + '/budget')
    xdo('key', 'Return')
    check('Edit keeps the current page', "T.tabs.chat.linkedBrowser.currentURI.spec === T.base + '/chat'")
    pin_action('reset')
    check('Reset opens edited address', "T.tabs.chat.label === 'Home budget'")
    xdo('key', 'ctrl+l')
    xdo('type', base + '/recipes')
    xdo('key', 'Return')
    check('navigation leaves the pin alone',
          "T.tabs.chat.label === 'Recipes' && T.tabs.chat._zenPinnedInitialState?.entry?.url === T.base + '/budget'")
    pin_action('update')
    check('Use Current Page updates the pin', "T.tabs.chat._zenPinnedInitialState?.entry?.url === T.base + '/recipes'")
    screen.grab(OUT / 'pinned-tab.png', crop=(0, 150, 270, 380))
    press(BADGE)
    check('badge unpins without closing',
          "T.tabs.chat.isConnected && T.tabs.chat.pinned && !T.tabs.chat.querySelector('.better-zen-folders-url-pin')")
    if js('return T.folders.work.collapsed;'):
        press(WORK)
    check('folder expanded', '!T.folders.work.collapsed && T.tabs.report.getBoundingClientRect().height > 0')
    js('await sleep(700);')
    check('Sticky tabs remain accessible after expansion',
          "[T.tabs.chat, T.tabs.plan].every(t => t.getAttribute('aria-hidden') !== 'true')")
    js("Services.prefs.setStringPref('better-zen-folders.sticky-marker', 'corner'); await sleep(500);")
    press(CHAT + ".querySelector('.better-zen-folders-sticky-ear')")
    check('folded corner removes Sticky',
          "T.tabs.chat.querySelector('.better-zen-folders-sticky-toggle').getAttribute('aria-pressed') === 'false'")
    press(CHAT, '3')
    press('#better-zen-folders-sticky-tab')
    check('Sticky Tab menu toggles the same marker',
          "T.tabs.chat.querySelector('.better-zen-folders-sticky-toggle').getAttribute('aria-pressed') === 'true'")

    press(HOME, '3')
    press('#better-zen-folders-folder-colour')
    press('.better-zen-folders-colour-swatch:nth-child(7)')
    check('preset colour changed', "T.folders.home.getAttribute('data-better-zen-folders-color') === '#9b79ea'")
    question = Path(zen.profile) / 'folder-question.json'
    m.chrome(WATCH_QUESTION, str(question))
    press(HOME, '2')
    for _ in range(60):
        if question.exists():
            break
        time.sleep(0.1)
    prompt = json.loads(question.read_text())
    if 'Trips' not in prompt['text']:
        raise AssertionError('Wrong folder in delete confirmation')
    time.sleep(0.6)
    screen.grab(OUT / 'confirm.png', crop=(300, 300, 680, 490))
    xdo('mousemove', str(prompt['x']), str(prompt['y']))
    xdo('click', '1', pause=1.5)
    check('middle click and confirmation delete', '!T.folders.home.isConnected')
    xdo('key', 'ctrl+shift+t', pause=1.5)
    check('undo restores both tabs, icon and colour', """gBrowser.tabGroups.some(g =>
          g.label === 'Trips' && T.icon(g) === T.sofa && g.getAttribute('data-better-zen-folders-color') === '#9b79ea'
          && [...g.tabs].filter(t => !t.hasAttribute('zen-empty-tab')).map(t => t.label).join('|') === 'Recipes|Trip to Lisbon')""")
    screen.grab(OUT / 'undo.png', crop=(0, 80, 270, 780))


def main():
    OUT.mkdir(exist_ok=True, parents=True)
    with socketserver.ThreadingTCPServer(('127.0.0.1', 0), Handler) as server:
        server.daemon_threads = True
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with Screen(size=(1280, 1100), display=DISPLAY) as screen, \
                    screen.zen('bzf-controls', mods=[MOD, REPO / 'zen-icons'], prefs=PREFS) as zen:
                try:
                    exercise(screen, zen, f'http://127.0.0.1:{server.server_address[1]}')
                except Exception:
                    screen.grab(OUT / 'failure.png')
                    raise
        finally:
            server.shutdown()


if __name__ == '__main__':
    main()

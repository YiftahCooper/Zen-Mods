"""Real folder drops, menu moves and settings input on a private Xvfb screen.

Run with development/tools/run-test.sh python3 development/better-zen-folders/tests/native_drag_settings_linux.py.
Set up xdotool, zenshot and zenprobe as in ../tools/xdo_helpers.py. To use a newer
Zen, set ZENPROBE_ZEN. ZENSHOT_DISPLAY chooses the private screen.
"""
import http.server
import json
import shutil
import sys
import threading
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
import settings_native as sn
import xdo_helpers as x


SETUP = """
  document.querySelectorAll('zen-sidebar-notification').forEach(n => n.remove());
  gNavToolbox.style.width = '268px';
  const t = window.__dragFixture = {drops:0};
  for (const n of 'abcdefghi') t[n] = gBrowser.addTrustedTab('about:blank', {inBackground:true});
  await sleep(400);
  t.work = gZenFolders.createFolder([t.a,t.b], {label:'Work', renameFolder:false});
  await sleep(300);
  t.media = gZenFolders.createFolder([t.c,t.d], {label:'Media', renameFolder:false,
      insertAfter:t.work.groupContainer.lastElementChild});
  await sleep(300);
  t.home = gZenFolders.createFolder([t.e,t.f], {label:'Home', renameFolder:false});
  t.header = t.home.querySelector(':scope > .tab-group-label-container');
  gBrowser.selectedTab = t.i;
  for (const n of 'abcdefghi') t[n].setAttribute('label', n.toUpperCase() + ' project');
  window.addEventListener('drop', e => { if (e.isTrusted) t.drops++; }, true);
  await sleep(600);
  return t.media.group === t.work && !t.g.pinned;
"""


def move(xy, pause=.2):
    x.xdo('mousemove', *map(str, xy), pause=pause)


def press_drag(start, end):
    # XTEST needs several mouse moves while the button is down so Gecko
    # starts a native drag session before the pointer reaches its destination.
    move(start)
    x.xdo('mousedown', '1', pause=.2)
    for i in range(1, 19):
        move([round(a + (b - a) * i / 18) for a, b in zip(start, end)], .04)


class Page(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header('Content-Type', 'text/html')
        self.end_headers()
        self.wfile.write(f'<title>{self.path}</title>'.encode())

    def log_message(self, *args):
        pass


def exercise(screen, z, out, base):
    def js(body, *args):
        return sn.js(z, 'const T = window.__dragFixture; ' + body, *args)

    def center(expr):
        return js(f"""const r = ({expr}).getBoundingClientRect();
            if (!r.width || !r.height) throw Error('Missing target');
            return [Math.round(r.x + r.width/2), Math.round(r.y + r.height/2)]""")

    z.ready()
    screen.fit(z)
    x.focus_x_window(z.m)
    assert js(SETUP)
    end = center('T.d')
    end[1] += 14
    try:
        press_drag(center('T.g'), end)
        assert js("""return await until(() => document.querySelectorAll('.better-zen-folders-drop-row').length === 3, 3000)""")
        rows = "document.querySelectorAll('.better-zen-folders-drop-row')"
        assert js(f'return [...{rows}].map(r => r.innerText)') == [
            'End of Media', 'After Media in Work', 'After Work in Pinned Tabs']
        screen.grab(out / 'places.png', (0, 90, 310, 490))
        for i in [0, 2, 1]:
            move(center(f'{rows}[{i}]'))
            state = js(f"""const row = {rows}[{i}], line = document.querySelector('#zen-drag-indicator');
                return [row.hasAttribute('data-bzf-drop-active'), row.getBoundingClientRect().bottom,
                  line?.getBoundingClientRect().top, line?.getBoundingClientRect().width];""")
            screen.grab(out / f'destination-{i}.png', (0, 90, 310, 760))
            active, bottom, top, width = state
            assert active and width and abs(bottom - top) <= 1, state
            print('PASS drop destination', i, 'row bottom and line', bottom, top)
    finally:
        x.xdo('mouseup', '1', pause=.8)
    assert js("""return T.drops === 1 && T.g.group === T.work && T.g.previousElementSibling === T.media
        && !document.querySelector('.better-zen-folders-drop-footer')""")
    print('PASS trusted drop placed the tab after Media, inside Work')

    # While dragging an ordinary tab, a closed target opens temporarily.
    move(center('T.header'))
    x.xdo('click', '1', pause=.9)
    assert js('return T.home.collapsed')
    try:
        press_drag(center('T.h'), center('T.header'))
        assert js('return await until(() => !T.home.collapsed, 2500)')
        move(center('T.a'))
        assert js('return await until(() => T.home.collapsed, 2500)')
    finally:
        x.xdo('key', 'Escape', 'mouseup', '1', pause=.8)
    assert js('return T.drops === 1 && !T.h.pinned && !T.h.group')
    print('PASS hover opens, moving away closes, Escape leaves tab in place')

    x.click(z.m, 'js:return window.__dragFixture.header', button='3', wait=.4)
    menu = "document.querySelector('#better-zen-folders-move-folder')"
    move(center(menu), .6)
    assert js(f"return [...{menu}.querySelectorAll('menuitem')].map(e=>e.label)") == ['Work', 'Work / Media']
    screen.grab(out / 'move-menu.png', (0, 350, 520, 540))
    move(center(menu + ".querySelectorAll('menuitem')[1]"))
    x.xdo('click', '1', pause=.8)
    assert js("""return T.home.group === T.media && T.media.groupContainer.lastElementChild === T.home &&
        T.e.group === T.home && T.f.group === T.home""")
    print('PASS Move to Folder nested Home with both its tabs')

    # Moving a tab goes through Zen's own Move Tab menu, with its folders decorated.
    for name, position in [('g', 'bottom'), ('h', 'top')]:
        js("Services.prefs.setStringPref('better-zen-folders.moved-tab-position', arguments[0]); await sleep(350)", position)
        move(center('T.' + name))
        x.xdo('click', '3', pause=.5)
        move(center("document.querySelector('#context_moveTabOptions')"), .7)
        space = "document.querySelector('#moveTabOptionsMenu > menu')"
        # Enter the submenu, then rest on the Space, as a hand would.
        xy = center(space)
        move([xy[0] - 20, xy[1]])
        move(xy, .7)
        rows = js(f"""return [...{space}.querySelectorAll('.better-zen-folders-decorated-folder-item')].map(e =>
            [e.label, e.querySelector('svg').getBoundingClientRect().x - e.getBoundingClientRect().x])""")
        assert [row[0] for row in rows] == ['Work', 'Media', 'Home'], rows
        assert rows[0][1] < rows[1][1] < rows[2][1], rows
        if name == 'g':
            screen.grab(out / 'move-tab-menu.png', (0, 350, 900, 900))
        move(center(f"[...{space}.querySelectorAll('menuitem')].find(e => e.label === 'Media')"))
        x.xdo('click', '1', pause=.8)
        assert js("""const tab = T[arguments[0]];
            return tab.group === T.media && (arguments[1] === 'top'
              ? tab.nextElementSibling === T.c : tab === T.media.groupContainer.lastElementChild)""", name, position)
        print('PASS Move Tab to Folder', position)

    # Going from one Space's submenu to the next must not strip the open one.
    js("""const first = gZenWorkspaces.activeWorkspace;
        await gZenWorkspaces.createAndSaveWorkspace('Second'); await sleep(500);
        const tabs = [1, 2].map(() => gBrowser.addTrustedTab('about:blank', {inBackground:true})); await sleep(300);
        const trip = gZenFolders.createFolder([tabs[0]], {label:'Trip', renameFolder:false}); await sleep(300);
        gZenFolders.createFolder([tabs[1]], {label:'Bags', renameFolder:false,
            insertAfter:trip.groupContainer.lastElementChild}); await sleep(300);
        await gZenWorkspaces.changeWorkspaceWithID(first); await sleep(700);""")
    move(center('T.i'))
    x.xdo('click', '3', pause=.5)
    move(center("document.querySelector('#context_moveTabOptions')"), .7)
    spaces = "document.querySelectorAll('#moveTabOptionsMenu > menu')"
    xy = center(spaces + '[0]')
    move([xy[0] - 20, xy[1]])
    for index, names in [(0, ['Work', 'Media', 'Home']), (1, ['Trip', 'Bags']), (0, ['Work', 'Media', 'Home'])]:
        xy = center(f'{spaces}[{index}]')
        move([xy[0] - 20, xy[1]])
        move(xy, 1)
        rows = js(f"""const menu = {spaces}[{index}];
            return [menu.menupopup.state, [...menu.querySelectorAll('.better-zen-folders-decorated-folder-item')]
                .filter(e => e.querySelector('svg')?.getBoundingClientRect().width > 8).map(e => e.label)]""")
        assert rows == ['open', names], (index, rows)
    screen.grab(out / 'move-tab-spaces.png', (0, 350, 900, 900))
    x.xdo('key', 'Escape', 'Escape', 'Escape', pause=.5)
    print('PASS every Space submenu keeps its folder icons')

    # Zen's own menu moves tabs to another Space, which the mod used to do itself.
    def move_to_second(position, pinned, row):
        js("""Services.prefs.setStringPref('better-zen-folders.moved-tab-position', arguments[0]);
            await gZenWorkspaces.changeWorkspaceWithID(gZenWorkspaces.getWorkspaces()[0].uuid); await sleep(500);
            T.moved = [1, 2].map(() => gBrowser.addTrustedTab('about:blank', {inBackground:true})); await sleep(400);
            if (arguments[1]) { T.work.addTabs(T.moved); await sleep(400); }
            gBrowser.selectedTab = T.moved[0]; await sleep(300);
            gBrowser.addToMultiSelectedTabs(T.moved[1]); T.moved = gBrowser.selectedTabs;
            T.moved[0].scrollIntoView({block:'center', behavior:'instant'}); await sleep(300);""", position, pinned)
        move(center('T.moved[0]'))
        x.xdo('click', '3', pause=.5)
        xy = center("document.querySelector('#context_moveTabOptions')")
        move([xy[0] - 20, xy[1]])
        move(xy, .8)
        xy = center(spaces + '[1]')
        move([xy[0] - 20, xy[1]])
        move(xy, .8)
        move(center(f"[...{spaces}[1].querySelectorAll('menuitem')].find(e => {row})"))
        x.xdo('click', '1', pause=1.5)
        return js("""const second = gZenWorkspaces.getWorkspaces()[1].uuid;
            const trip = gBrowser.tabGroups.find(g => g.label === 'Trip');
            const inTrip = [...trip.groupContainer.children].filter(e => gBrowser.isTab(e) && !e.hasAttribute('zen-empty-tab'));
            return T.moved.map(t => [t.isConnected, t.getAttribute('zen-workspace-id') === second, t.pinned,
                t.group?.label ?? null, inTrip.indexOf(t), inTrip.length])""")

    for position in ('bottom', 'top'):
        got = move_to_second(position, False, "e.label === 'Trip'")
        first = 0 if position == 'top' else got[0][5] - 2
        assert got == [[True, True, True, 'Trip', first + i, got[0][5]] for i in range(2)], (position, got)
        print('PASS two tabs moved to a folder in another Space', position)
    for from_folder in (False, True):
        for name, pinned in (('pinned', True), ('unpinned', False)):
            got = move_to_second('bottom', from_folder, f"e.dataset.l10nId === 'zen-move-tab-{name}'")
            assert [row[:4] for row in got] == [[True, True, pinned, None]] * 2, (from_folder, name, got)
            print('PASS two tabs moved to another Space,', name, 'from a folder' if from_folder else 'from the list')

    # Zen pins a split view as a whole, so one tab leaving must not cost the other its URL.
    for pinned in (0, 1):
        js("""await gZenWorkspaces.changeWorkspaceWithID(gZenWorkspaces.getWorkspaces()[0].uuid); await sleep(500);
            const open = path => gBrowser.addTrustedTab(arguments[0] + path, {inBackground:true});
            T.split = [open('/left'), open('/right')]; await sleep(900);
            const saved = T.split[arguments[1]];
            gBrowser.pinTab(saved); await sleep(500);
            T.work.addTabs(T.split); await sleep(500);
            gBrowser.selectedTab = saved;
            saved.linkedBrowser.loadURI(Services.io.newURI(arguments[0] + '/elsewhere'),
                {triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()}); await sleep(900);
            gZenViewSplitter.splitTabs(T.split, 'vsep', 0); await sleep(900);
            T.split[0].scrollIntoView({block:'center', behavior:'instant'}); await sleep(300);""", base, pinned)
        move(center('T.split[0]'))
        x.xdo('click', '3', pause=.5)
        xy = center("document.querySelector('#context_moveTabOptions')")
        move([xy[0] - 20, xy[1]])
        move(xy, .8)
        xy = center(spaces + '[1]')
        move([xy[0] - 20, xy[1]])
        move(xy, .8)
        move(center(f"[...{spaces}[1].querySelectorAll('menuitem')].find(e => e.dataset.l10nId === 'zen-move-tab-pinned')"))
        x.xdo('click', '1', pause=1.5)
        got = js("""return T.split.map(t => [t.pinned, Boolean(t.closest('zen-folder')),
            t._zenPinnedInitialState?.entry?.url?.replace(arguments[0], '')])""", base)
        assert got == [[True, False, '/left'], [True, False, '/right']], (pinned, got)
        print('PASS a split view moved to Pinned keeps the pinned URL of tab', pinned + 1)

    # Zen's Developer Mode pop-up for local sites would swallow the first press.
    js("""Services.perms.addFromPrincipal(Services.scriptSecurityManager.createContentPrincipal(
        Services.io.newURI(arguments[0]), {}), 'zen-developer-mode', Services.perms.DENY_ACTION);""", base)
    # A tab with a pinned URL stays pinned when dropped among the unpinned tabs, on that URL.
    for split, pinned in ((False, 1), (True, 1), (True, 2)):
        js("""await gZenWorkspaces.changeWorkspaceWithID(gZenWorkspaces.getWorkspaces()[0].uuid); await sleep(500);
            const open = path => gBrowser.addTrustedTab(arguments[0] + path, {inBackground:true});
            T.below = ['/1', '/2', '/3'].map(open); T.split = [open('/left'), open('/right')]; await sleep(900);
            T.split.slice(0, arguments[2]).forEach(t => gBrowser.pinTab(t)); await sleep(500);
            gZenFolders.createFolder(T.split, {label:'Drag', renameFolder:false}); await sleep(800);
            for (const tab of T.split.slice(0, arguments[2])) {
              gBrowser.selectedTab = tab;
              tab.linkedBrowser.loadURI(Services.io.newURI(arguments[0] + '/elsewhere'),
                  {triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()}); await sleep(900);
            }
            if (arguments[1]) { gZenViewSplitter.splitTabs(T.split, 'vsep', 0); await sleep(900); }""", base, split, pinned)
        # Grab a split view away from the first tab's pin badge.
        end = center('T.below[1]')
        start = center('T.split[1]' if split else 'T.split[0]')
        press_drag([start[0] + 12 * (pinned - 1), start[1]], [end[0], end[1] + 8])
        screen.grab(out / 'drag-out.png')
        x.xdo('mouseup', '1', pause=2)
        got = js("""return T.split.map(t => [t.pinned, Boolean(t.closest('zen-folder')),
            t._zenPinnedInitialState?.entry?.url?.replace(arguments[0], '') ?? null])""", base)
        assert got == [[True, False, '/left'], [True, False, '/right'] if split else [True, True, None]], (split, pinned, got)
        print('PASS', f'a split view ({pinned} pinned)' if split else 'a tab', 'dragged to the unpinned tabs keeps its pinned URL')
    js('await gZenWorkspaces.changeWorkspaceWithID(gZenWorkspaces.getWorkspaces()[0].uuid); await sleep(500)')

    js(sn.OPEN_SETTINGS)
    fits = js(sn.FITS)
    assert not fits['problems'] and not fits['overflow'], fits

    def choose(key, part, keys, want):
        xy = js("""const w = window.__settings.w, d = w.document;
          const el = d.querySelector('#better-zen-folders-' + arguments[0] + ' ' + arguments[1]);
          el.scrollIntoView({block:'center', behavior:'instant'}); await sleep(60);
          const r = el.getBoundingClientRect(); if (!r.height) return null;
          return [Math.round(w.mozInnerScreenX+r.left+r.width/2), Math.round(w.mozInnerScreenY+r.top+r.height/2)];
        """, key, part)
        assert xy, (key, part)
        move(xy, .05)
        x.xdo('click', '1', pause=.18)
        if keys:
            x.xdo('key', *keys, pause=.18)
        saved = js(sn.PREFS, [key])[key]
        assert saved == want, (key, saved, want)

    for row in json.loads((sn.MOD / 'preferences.json').read_text()):
        if 'property' not in row:
            continue
        key = row['property'].split('.')[-1]
        default = row['defaultValue']
        if key in ('sticky-removal-delay-seconds', 'url-unpin-grace-seconds',
                   'rename-on-double-click', 'drag-timing'):
            continue  # Typed in milliseconds: tools/settings_native.py delays.
        if row['type'] == 'checkbox':
            for value in (not default, default):
                choose(key, 'checkbox', [], value)
        elif row['type'] == 'dropdown':
            options = row['options']
            for i, option in sorted(enumerate(options), key=lambda item: item[1]['value'] == default):
                if key in ('sticky-marker', 'preview-subfolders'):
                    choose(key, f'.bzf-drawn-choice[aria-label="{option["label"]}"]', [], option['value'])
                else:
                    choose(key, 'menulist', ['Home'] + ['Down'] * i + ['Return'], option['value'])
        elif key == 'folder-name-size':
            choose(key, 'input', ['ctrl+a', '2', '4', 'Tab'], '24')
            choose(key, 'input', ['ctrl+a', '1', '4', 'period', '5', 'Tab'], '14.5')
        elif key == 'menu-icon-size-percent':
            choose(key, 'input', ['ctrl+a', '3', '0', '0', 'Tab'], '200')
        else:
            raise AssertionError(f'Unhandled setting {key}')
        print('PASS', key, flush=True)
    screen.grab(out / 'settings.png')


def main():
    out = sn.zenprobe.HERE / 'bzf-drag'
    out.mkdir(parents=True, exist_ok=True)
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Page)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with sn.Screen(display=x.DISPLAY, size=(1280, 950)) as screen:
        with screen.zen('bzf-drag', mods=[sn.MOD], prefs=sn.BASE) as z:
            exercise(screen, z, out, f'http://127.0.0.1:{server.server_port}')
        shutil.rmtree(z.profile)


if __name__ == '__main__':
    main()

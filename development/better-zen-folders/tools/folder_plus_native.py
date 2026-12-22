"""Exercise both + buttons with real clicks and keys in disposable Linux Zen.

    ZENSHOT_DISPLAY=127.0.0.1:88 development/tools/run-test.sh python3 -B development/better-zen-folders/tools/folder_plus_native.py

Pass --with-mod PATH once per additional mod, e.g. --with-mod ../zen-even-better-new-tab-button.
Zen, Xvfb and xdotool setup is in zenprobe.py, zenshot.py and xdo_helpers.py.
"""
import argparse
import shutil
import socketserver
import threading
from pathlib import Path

import readme_screenshots as rs
import xdo_helpers as x

REGULAR = """js:return [...document.querySelectorAll('#tabs-newtab-button,#vertical-tabs-newtab-button')]
  .find(b => b.getBoundingClientRect().width)"""
ROW = 'zen-folder zen-folder > .tab-group-label-container'
PLUS = ROW + ' > .better-zen-folders-new-tab-button'

SETUP = """
  T.base = arguments[0];
  const plan = await T.tab('plan'), other = await T.tab('calendar');
  const parent = gZenFolders.createFolder([plan], {label:'Work',renameFolder:false});
  await sleep(300);
  const tabs = await Promise.all(Array.from({length: 26}, (_,i) => T.tab('item?t=Note' + i)));
  T.folder = gZenFolders.createFolder(tabs, {label:'Reading',renameFolder:false,
    insertAfter:parent.groupContainer.lastElementChild});
  await sleep(400);
  T.previous = other;
  gBrowser.selectedTab = tabs[0];
  await sleep(500);
  T.shown = tab => {
    const r = tab.getBoundingClientRect();
    return r.height > 0 && [r.top + 2, r.bottom - 2].every(y =>
      document.elementFromPoint(r.left + r.width / 2,y)?.closest('tab') === tab);
  };
  T.opens = [];
  window.addEventListener('TabOpen', e => {
    const t = e.target;
    T.opens.push({inFolder:t.group === T.folder, pinned:t.pinned});
  }, true);
  return T.folder.group === parent && !T.folder.collapsed;
"""

RESULT = """
  const url = arguments[0];
  await until(() => !gURLBar.hasAttribute('zen-newtab') &&
    gBrowser.selectedBrowser.currentURI.spec === url && !gBrowser.selectedTab.hasAttribute('busy'));
  await sleep(450);
  const tab = gBrowser.selectedTab;
  const tabs = T.folder.tabs.filter(t => !t.hasAttribute('zen-empty-tab'));
  return {loaded:tab.linkedBrowser.currentURI.spec === url, opens:T.opens,
    inFolder:tab.group === T.folder, position:tabs[0] === tab ? 'top' : tabs.at(-1) === tab ? 'bottom' : null,
    shown:T.shown(tab), collapsed:T.folder.collapsed};
"""


def run(screen, zen, base):
    m = zen.m
    zen.ready()
    screen.fit(zen)
    x.focus_x_window(m)
    m.chrome(rs.LIB)

    def js(source, *args):
        return m.chrome(rs.WRAP % source, *args)

    def check(label, ok, detail=''):
        if not ok:
            raise AssertionError(f'{label} {detail}')
        print(f'PASS {label}', detail, flush=True)

    def activate(kind):
        js('T.opens = []; T.before = gBrowser.selectedTab;')
        if kind == 'regular':
            # Zen's non-sticky + can be just below the last visible folder tab.
            js("""const button = [...document.querySelectorAll('#tabs-newtab-button')]
               .find(b => b.getBoundingClientRect().width);
               if (button) { button.scrollIntoView({block:'center',behavior:'instant'}); await sleep(250) }""")
            x.click(m, REGULAR, wait=.25)
        elif kind == 'shortcut':
            x.xdo('key', 'ctrl+t')
        else:
            js("T.label(T.folder).scrollIntoView({block:'center',behavior:'instant'}); await sleep(250)")
            if kind == 'menu':
                x.click(m, ROW, button='3', wait=.4)
                x.click(m, '#better-zen-folders-new-tab-menu', wait=.25)
            else:
                x.click(m, PLUS, wait=.25)
        check(kind + ' opens the address bar',
              js("return await until(() => gURLBar.focused && gURLBar.hasAttribute('zen-newtab'), 2000)"))

    def cancel(kind):
        activate(kind)
        x.xdo('key', 'Escape')
        check(kind + ' Escape preserves the selected tab',
              js("return !gURLBar.hasAttribute('zen-newtab') && !T.opens.length && T.before === gBrowser.selectedTab"))

    def enter(kind, slug, position=None, collapsed=False, reused=False):
        activate(kind)
        url = base + '/' + slug
        x.xdo('type', '--delay', '12', url, pause=.25)
        x.xdo('key', 'Return')
        result = js(RESULT, url)
        folder = position is not None
        opens = [] if reused else [{'inFolder': folder, 'pinned': folder}]
        check(kind + ' ' + slug, result['loaded'] and result['inFolder'] == folder
              and result['opens'] == opens and js('return T.before === gBrowser.selectedTab') == reused
              and result['position'] == position and result['collapsed'] == collapsed
              and result['shown'], result)

    check('tall nested folder', js(SETUP, base))
    check("folder icon leaves the plus clear", js("""
      const head = T.label(T.folder);
      const icon = head.querySelector('.tab-group-folder-icon').getBoundingClientRect();
      const plus = head.querySelector('.better-zen-folders-new-tab-button').getBoundingClientRect();
      return icon.width > 0 && plus.width > 0 &&
        (head.matches(':dir(rtl)') ? icon.left >= plus.right : icon.right <= plus.left);
    """))
    # In two-toolbar mode the folder + remains clickable during a local search.
    # Zen used to carry the filter into the empty prompt, so Enter did nothing.
    if js("return !Services.prefs.getBoolPref('zen.view.use-single-toolbar', true)"):
        x.click(m, 'js:return gURLBar.inputField', wait=.45)
        x.xdo('type', '--delay', '20', '` Def', pause=.4)
        check('Spaces search active on a folder tab',
              js('return gURLBar.searchMode?.source === window.UrlbarShared.RESULT_SOURCE.WORKSPACES'))
        enter('folder', 'report', 'bottom')
        x.click(m, 'js:return gURLBar.inputField', wait=.45)
        x.xdo('type', '--delay', '20', '% Note', pause=.4)
        check('Tabs search active on a folder tab',
              js('return gURLBar.searchMode?.source === window.UrlbarShared.RESULT_SOURCE.TABS'))
    enter('folder', 'recipes', 'bottom')
    cancel('regular')
    cancel('shortcut')
    js("Services.prefs.setStringPref('better-zen-folders.folder-tab-close', 'close')")
    x.xdo('key', 'ctrl+w')
    x.xdo('key', 'ctrl+shift+t')
    check('reopened in folder', js("""return await until(() => gBrowser.selectedTab.group === T.folder &&
        gBrowser.selectedBrowser.currentURI.spec === T.base + '/recipes')"""))
    cancel('folder')
    js("gBrowser.selectedTab = gBrowser.addTrustedTab('about:newtab', {inBackground:true}); await sleep(600)")
    enter('folder', 'notes', 'bottom', reused=True)
    # A blank already in the folder is reused too. Check both the strip and
    # the tab order Zen uses for keyboard navigation after moving it.
    js("""Services.prefs.setBoolPref('zen.tabs.open-pinned-in-new-tab', false);
       const blank = gBrowser.addTrustedTab('about:newtab', {inBackground:true});
       gBrowser.pinTab(blank); T.folder.addTabs([blank]);
       const second = T.folder.tabs.filter(t => !t.hasAttribute('zen-empty-tab'))[1];
       gBrowser.zenHandleTabMove(blank, () => T.folder.groupContainer.insertBefore(blank, second));
       gBrowser.selectedTab = blank; await sleep(600); return gBrowser.tabs.indexOf(blank);""")
    enter('folder', 'journal', 'bottom', reused=True)
    order = js("""const tab = gBrowser.selectedTab, tabs = gBrowser.tabs;
       return [tab.index, tabs.indexOf(tab), tabs.filter(t => t.group === T.folder).at(-1) === tab];""")
    check('moved blank has matching browser order', order[0] == order[1] and order[2], order)
    if js('return !!window.__evenBetterNewTabSlotSizing'):
        # With Keep in View, the regular + can reuse an off-screen blank.
        # There is no TabSelect to tell the separate scroller to reveal it.
        check('selected blank scrolled out of view', js("""
           const blank = gBrowser.addTrustedTab('about:newtab', {inBackground:true});
           gBrowser.pinTab(blank); T.folder.addTabs([blank]); gBrowser.selectedTab = blank;
           await sleep(600);
           T.label(T.folder).scrollIntoView({block:'start',behavior:'instant'});
           await sleep(300); return !T.shown(blank);"""))
        enter('regular', 'calendar', 'bottom', reused=True)
    js("Services.prefs.clearUserPref('zen.tabs.open-pinned-in-new-tab')")
    # Open a Glance on the last row, where its promoted tab starts below
    # the visible part of the pinned section.
    check('Glance from last folder tab', js("""
       T.source = gBrowser.selectedTab;
       T.source.scrollIntoView({block:'end',behavior:'instant'});
       await sleep(350);
       await gZenGlanceManager.openGlance({url:T.base + '/preview', clientX:420, clientY:260,
         width:100, height:30, triggeringPrincipal:Services.scriptSecurityManager.getSystemPrincipal()});
       await sleep(800); T.preview = gBrowser.selectedTab;
       return T.preview.hasAttribute('zen-glance-tab') && T.folder.tabs.at(-1) === T.source;"""))
    x.click(m, 'js:return gZenGlanceManager.browserWrapper.querySelector(".zen-glance-sidebar-open")')
    check('expanded Glance visible after its source', js("""
       const tabs = T.folder.tabs;
       return gBrowser.selectedTab === T.preview && !T.preview.hasAttribute('zen-glance-tab')
          && tabs.at(-2) === T.source && tabs.at(-1) === T.preview && T.shown(T.preview);"""))
    enter('regular', 'mail')
    js("Services.prefs.setStringPref('better-zen-folders.new-tab-position','top')")
    enter('menu', 'reading', 'top')
    js('T.folder.collapsed = true; await sleep(600)')
    enter('folder', 'trip', 'top', collapsed=True)
    enter('regular', 'news', collapsed=True)
    js("""T.folder.collapsed = false; Services.prefs.setBoolPref('zen.urlbar.replace-newtab',false);
       gBrowser.selectedTab = T.previous; await sleep(600)""")
    enter('folder', 'budget', 'top')


def main(checks=run, description=__doc__):
    parser = argparse.ArgumentParser(description=description)
    parser.add_argument('--package', type=Path, default=rs.MOD)
    parser.add_argument('--with-mod', type=Path, action='append', default=[])
    parser.add_argument('--rtl', action='store_true', help='Exercise the mirrored interface')
    parser.add_argument('--two-toolbars', action='store_true', help='Keep the address bar above the page')
    args = parser.parse_args()
    prefs = {**rs.PREFS, 'zen.tabs.show-newtab-vertical': True, 'zen.view.show-newtab-button-top': True,
             'btrnewtab.sticky': True, 'uc.pins.stay-at-top': True, 'uc.pins.auto-grow': False,
             'zen.urlbar.replace-newtab': True, 'ui.prefersReducedMotion': 0}
    if args.two_toolbars:
        prefs['zen.view.use-single-toolbar'] = False
    if args.rtl:
        prefs['intl.l10n.pseudo'] = 'bidi'
    with socketserver.ThreadingTCPServer(('127.0.0.1', 0), rs.Handler) as server:
        server.daemon_threads = True
        threading.Thread(target=server.serve_forever, daemon=True).start()
        profile = None
        try:
            with rs.Screen(display=x.DISPLAY) as screen, screen.zen(
                    'bzf-folder-plus', mods=[args.package, *args.with_mod], prefs=prefs) as zen:
                profile = zen.profile
                if args.rtl:
                    zen.ready()
                    if not zen.m.chrome("return document.documentElement.matches(':dir(rtl)')"):
                        raise AssertionError('Zen did not switch to a right-to-left interface')
                    print('PASS right-to-left interface', flush=True)
                checks(screen, zen, f'http://127.0.0.1:{server.server_address[1]}')
        finally:
            server.shutdown()
            if profile is not None and zen.p.poll() is not None:
                shutil.rmtree(profile)


if __name__ == '__main__':
    main()

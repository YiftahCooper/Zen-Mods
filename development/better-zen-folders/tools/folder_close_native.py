"""Real folder-tab buttons and shortcuts on a private screen. Same options as folder_plus_native.py."""
from folder_plus_native import main, rs, x


def run(screen, zen, base):
    zen.ready()
    screen.fit(zen)
    m = zen.m
    x.focus_x_window(m)
    m.chrome(rs.LIB)

    def js(source, *args):
        return m.chrome(rs.WRAP % source, *args)

    print(js("""
        T.base = arguments[0];
        T.pref = name => 'better-zen-folders.' + name;
        T.set = (name, value) => Services.prefs.setStringPref(T.pref(name), value);
        T.native = 'zen.pinned-tab-manager.close-shortcut-behavior';
        T.set('folder-url-pins', 'off');
        T.home = await T.tab('mail');
        T.folder = gZenFolders.createFolder([await T.tab('calendar')], {label:'Work', renameFolder:false});
        await sleep(600);
        return [Services.appinfo.version, Services.prefs.getStringPref(T.native),
                Services.prefs.getStringPref(T.pref('folder-tab-close'), 'zen')];
    """, base), flush=True)

    def exercise(action, closes):
        pos = js("""
            T.target = await T.tab('plan?t=Report');
            T.folder.addTabs([T.target]);
            await sleep(400);
            gBrowser.selectedTab = T.target;
            await sleep(500);
            if (!T.target.pinned || T.target.group !== T.folder) return null;
            return T.center(T.target);
        """)
        assert pos, 'setup failed to pin a folder tab'
        x.xdo('mousemove', *map(str, map(round, pos)), pause=.3)
        visible = js("""return ['.tab-reset-button','.tab-close-button'].map(s =>
            T.target.querySelector(s).getBoundingClientRect().width > 0)""")
        mode = js("""return [Services.prefs.getStringPref(T.pref('folder-url-pins')),
            Services.prefs.getStringPref(T.pref('folder-tab-close'), 'zen')]""")
        assert visible == ([False, True] if mode[1] == 'close' else [True, False]), (mode, visible)
        if action == 'button':
            selector = '.tab-close-button' if closes else '.tab-reset-button'
            x.click(m, f'js:return window.__bzfShots.target.querySelector("{selector}")')
        elif action == 'middle':
            x.xdo('click', '2', pause=.8)
        else:
            x.xdo('key', 'ctrl+w', pause=.8)
        state = js("""return [T.target.isConnected, T.folder.tabs.includes(T.target),
            T.target.hasAttribute('pending')]""")
        assert (state[:2] == [False, False] if closes else state == [True, True, True]), (mode, action, state)
        print('PASS', mode, action, 'removed' if closes else 'unloaded in place', flush=True)

    for pins in ('off', 'chosen'):
        assert js("""T.set('folder-url-pins', arguments[0]);
            return await until(() => !!window.__betterZenFoldersFolderPins?.policy?.active === (arguments[0] !== 'off'));
        """, pins)
        for mode in ('zen', 'close'):
            if mode == 'close' or pins != 'off':
                js("T.set('folder-tab-close', arguments[0])", mode)
            for action in ('button', 'middle', 'keyboard'):
                exercise(action, mode == 'close')
            if mode == 'close':
                x.xdo('key', 'ctrl+shift+t', pause=1)
                assert js("return gBrowser.selectedTab.group === T.folder && gBrowser.selectedBrowser.currentURI.spec.endsWith('/plan?t=Report')")
                print('PASS undo in folder', flush=True)
    # A tab can still carry Zen's original address after Unpin URL. Native
    # reset must apply only while the user wants that address.
    js("T.set('folder-tab-close', 'zen')")
    for pinned, multi, menu in ((True, False, False), (False, False, False),
                                (False, True, False), (False, True, True)):
        ok = js("""
            T.target = await T.tab('plan');
            T.folder.addTabs([T.target]);
            gBrowser.selectedTab = T.target;
            await sleep(650);
            const {policy} = window.__betterZenFoldersFolderPins;
            if (!(await policy.pin(T.target)).ok) return 'pin failed';
            if (!arguments[0] && !(await policy.unpin(T.target)).ok) return 'unpin failed';
            const url = T.base + '/notes';
            T.target.linkedBrowser.fixupAndLoadURIString(url,
                {triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()});
            if (!await until(() => T.target.linkedBrowser.currentURI.spec === url && !T.target.hasAttribute('busy')))
              return 'navigation failed';
            if (arguments[1]) {
              gBrowser.addToMultiSelectedTabs(T.target);
              gBrowser.addToMultiSelectedTabs(T.folder.tabs.find(t => t !== T.target && !t.hasAttribute('zen-empty-tab')));
              if (gBrowser.multiSelectedTabsCount !== 2) return 'selection failed';
            }
            return true;
        """, pinned, multi)
        assert ok is True, ok
        if menu:
            js("document.getElementById('cmd_close').doCommand(); await sleep(1200);")
        else:
            x.xdo('key', 'ctrl+w', pause=1.2)
        result = js("""gBrowser.clearMultiSelectedTabs();
            if (!T.target.isConnected || !T.folder.tabs.includes(T.target)) return 'removed';
            gBrowser.selectedTab = T.target;
            await sleep(800);
            return T.target.linkedBrowser.currentURI.spec;
        """)
        assert result == base + ('/plan' if pinned else '/notes'), (pinned, multi, result)
        print('PASS address after', 'Close Tab' if menu else 'Ctrl+W', pinned, multi, result, flush=True)
    js("Services.prefs.setStringPref(T.native, 'close')")
    exercise('keyboard', True)


if __name__ == '__main__':
    main(run, __doc__)

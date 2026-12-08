"""Check the Appearance panel's controls against the real Tab menu, in a disposable Zen.

Run from the collection checkout on Linux/WSL (numpy is needed, so no -I):

    ZENSHOT_DISPLAY=127.0.0.1:92 python3 development/context-menu-editor/tools/native-appearance-check.py [out folder]

Opens the editor through Sine's settings (as a user would), moves the round 4 controls with
the events a user's input fires (Icon Size and Separator Lines sliders, the Icon Style
choices), then opens the real Tab menu and reads what it draws: the icon's size, the
separators' visibility and strength, and which pack's picture the Reload Tab row uses.
With an out folder it also saves the Tab menu at each step as PNGs. Prints PASS/FAIL per
check and exits non-zero on any failure. Uses context-menu-editor/ (npm run build first)
and a fresh disposable profile; touches nothing else.
"""
import importlib.util, os, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('shots', HERE / 'readme-screenshots.py')
shots = importlib.util.module_from_spec(spec)
spec.loader.exec_module(shots)

OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else None
results = []


def check(name, ok, detail=''):
    results.append(ok)
    print('PASS' if ok else 'FAIL', name, detail if not ok else '', flush=True)


# What the open Tab menu draws: Reload Tab's icon (size and picture) and the separators.
MENU_STATE = '''
const tabMenu = menu;
const reload = document.getElementById('context_reloadTab');
const img = reload?.querySelector('.cme-decoration img');
const seps = [...tabMenu.children].filter(n => n.localName === 'menuseparator' && !n.hidden);
const shown = seps.filter(s => getComputedStyle(s).display !== 'none');
return {icon: img ? Math.round(img.getBoundingClientRect().width) : 0, src: img?.getAttribute('src') || '',
        separators: seps.length, shown: shown.length, opacity: shown.length ? Number(getComputedStyle(shown[0]).opacity) : null};
'''


def main():
    import configparser, http.server, socketserver, threading, time
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), shots.Handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{srv.server_address[1]}'
    app = configparser.ConfigParser()
    app.read(Path(shots.zenprobe.ZEN).parent / 'application.ini')
    prefs = {'ui.systemUsesDarkTheme': 0, 'sine.is-cosine': False,
             'zen.updates.last-build-id': app['App']['BuildID'], 'zen.updates.last-version': app['App']['Version']}
    try:
        with shots.Screen(scale=1, display=os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:99')) as s, \
                s.zen('cme-appearance-check', mods=[shots.MOD], prefs=prefs) as z:
            z.ready()
            time.sleep(2)
            js = lambda body, *a: z.m.chrome(shots.WRAP % body, *a)
            js('window.moveTo(0, 0); window.resizeTo(1280, 800); await sleep(800); return 1;')
            js('''const SP = Services.scriptSecurityManager.getSystemPrincipal(), first = gBrowser.tabs[0];
                  for (let i = 0; i < 3; i++) gBrowser.addTab(arguments[0] + "/" + i, {triggeringPrincipal: SP});
                  gBrowser.selectedTab = gBrowser.tabs[1]; gBrowser.removeTab(first); await sleep(2000); return 1;''', base)
            js(shots.OPEN_TAB_MENU + 'menu.hidePopup(); await sleep(500); return 1;')
            settings_tab = '''const t = gBrowser.addTrustedTab('about:preferences'); gBrowser.selectedTab = t; window.__cmeSettingsTab = t;
                  const gear = () => t.linkedBrowser.contentWindow?.document?.querySelector('.sineItem[mod-id="context-menu-editor"] .sineItemConfigureButton');
                  await until(gear, 15000); t.linkedBrowser.contentWindow.gotoPref('paneSineMods'); await sleep(800);
                  gear().click(); await sleep(1500); return 1;'''
            js(settings_tab)

            def set_controls(body):
                return js(shots.EDITOR + '''
                    const slider = (key, value) => { const el = ed().querySelector(`[data-option="${key}"]`); el.value = String(value);
                      el.dispatchEvent(new win.Event('input', {bubbles: true})); el.dispatchEvent(new win.Event('change', {bubbles: true})); };
                    if (!popover() || popover().dataset.cmePopover !== 'appearance') ed().querySelector('[data-cme-toolbar="appearance"]').click();
                    await sleep(300); ''' + body + ' await sleep(500); return 1;')

            def menu(label):
                js('gBrowser.selectedTab = gBrowser.tabs[0]; await sleep(500); return 1;')
                state = js(shots.OPEN_TAB_MENU + MENU_STATE)
                if OUT:
                    OUT.mkdir(parents=True, exist_ok=True)
                    box = js('const r = document.getElementById("tabContextMenu").getOuterScreenRect(); return [r.left, r.top, r.width, r.height];')
                    s.grab(OUT / f'tab-menu-{label}.png', crop=tuple(box))
                js('document.getElementById("tabContextMenu").hidePopup(); await sleep(400); gBrowser.selectedTab = window.__cmeSettingsTab; await sleep(600); return 1;')
                print(label, state, flush=True)
                return state

            before = menu('defaults')
            check('defaults: 16 px icons', before['icon'] == 16, before)
            check('defaults: separators shown at 50%', before['shown'] == before['separators'] > 0 and abs(before['opacity'] - 0.5) < 0.01, before)

            set_controls("slider('iconSize', 22); slider('separatorOpacity', 0);")
            after = menu('size22-hidden')
            check('Icon Size 22 draws 22 px icons in the real menu', after['icon'] == 22, after)
            check('Separator Lines all the way left hides every separator', after['separators'] > 0 and after['shown'] == 0, after)

            set_controls("slider('separatorOpacity', 85);")
            strong = menu('lines85')
            check('Separator Lines 85% shows them at 0.85', strong['shown'] == strong['separators'] and abs(strong['opacity'] - 0.85) < 0.01, strong)

            # Icon Style: the sample the panel draws for Reload is the picture the menu uses.
            samples = js(shots.EDITOR + '''
                if (!popover() || popover().dataset.cmePopover !== 'appearance') ed().querySelector('[data-cme-toolbar="appearance"]').click(); await sleep(300);
                const pick = pack => [...ed().querySelectorAll(`[data-option-choice="${pack}"] img`)].map(i => i.getAttribute('src'));
                const r = {fluent: pick('fluent'), zen: pick('zen'), size: ed().querySelector('.cme-style-icons img').getBoundingClientRect().width};
                ed().querySelector('[data-option-choice="zen"]').click(); await sleep(600); return r;''')
            check('Icon Style samples are drawn at the chosen Icon Size', round(samples['size']) == 22, samples['size'])
            check('Fluent sample for Reload is what the menu showed', samples['fluent'][0] == strong['src'], (samples['fluent'][0], strong['src']))
            zen = menu('zenui')
            check('choosing ZenUI switches the real menu to the ZenUI picture shown in its sample', zen['src'] == samples['zen'][0] and zen['src'] != strong['src'], (zen['src'], samples['zen'][0]))
    finally:
        srv.shutdown()
    print('all appearance checks passed' if all(results) else 'SOME CHECKS FAILED')
    sys.exit(0 if all(results) else 1)


if __name__ == '__main__':
    main()

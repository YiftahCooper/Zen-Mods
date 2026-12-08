"""Check the Appearance panel's controls against the real Tab menu, in a disposable Zen.

Run from the collection checkout on Linux/WSL (numpy is needed, so no -I):

    ZENSHOT_DISPLAY=127.0.0.1:92 python3 development/context-menu-editor/tools/native-appearance-check.py [out folder]

Opens the editor through Sine's settings (as a user would), moves the round 4 controls with
the events a user's input fires (Icon Size and Separator Lines sliders, the Icon Style
choices), then opens the real Tab menu and reads what it draws: the icon's size, the
separators' visibility and strength, and which pack's picture the Reload Tab row uses.
After the Codex review of 88afc15 it also checks: older saves (lines on at 0%, an imported 0.4%, lines at
33%) against the slider and the menu, including the menu's height; Icon Style with real
key presses (one Tab stop, arrow keys change the style); and the icon editor's preview
against the real Reload Tab row (same size, and empty exactly when the row has no icon).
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
        separators: seps.length, shown: shown.length, opacity: shown.length ? Number(getComputedStyle(shown[0]).opacity) : null,
        height: Math.round(tabMenu.getBoundingClientRect().height)};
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

            # Older saves, written straight to the pref as an older version left them.
            def legacy(show, opacity):
                return js(shots.EDITOR + '''
                    const P = 'extension.context-menu-editor.settings', state = JSON.parse(Services.prefs.getStringPref(P));
                    state.options.showSeparators = arguments[0]; state.options.separatorOpacity = arguments[1];
                    Services.prefs.setStringPref(P, JSON.stringify(state)); await sleep(800);
                    if (!popover() || popover().dataset.cmePopover !== 'appearance') ed().querySelector('[data-cme-toolbar="appearance"]').click(); await sleep(300);
                    const el = ed().querySelector('[data-option="separatorOpacity"]');
                    return {value: el.value, text: el.nextElementSibling.textContent};''', show, opacity)
            set_controls("slider('separatorOpacity', 0);")
            off = menu('lines-off')
            panel0 = legacy(True, 0)
            old0 = menu('legacy-on-at-0')
            check('older save, lines on at 0%: the slider reads Hidden', panel0 == {'value': '0', 'text': 'Hidden'}, panel0)
            check('older save, lines on at 0%: no separator is drawn and the menu is as tall as with lines off',
                  old0['shown'] == 0 and old0['height'] == off['height'], (old0, off['height']))
            panel04 = legacy(True, 0.004)
            old04 = menu('legacy-0.4')
            check('imported 0.4%: the slider reads Hidden', panel04 == {'value': '0', 'text': 'Hidden'}, panel04)
            check('imported 0.4%: the menu draws no lines and keeps no space for them',
                  old04['shown'] == 0 and old04['height'] == off['height'], (old04, off['height']))
            panel33 = legacy(True, 0.33)
            old33 = menu('legacy-33')
            check('older save, lines at 33%: the slider keeps 33%', panel33 == {'value': '33', 'text': '33%'}, panel33)
            check('older save, lines at 33%: the menu draws them at 0.33', old33['shown'] == old33['separators'] > 0 and abs(old33['opacity'] - 0.33) < 0.01, old33)

            # Icon Style with real key presses (nsITextInputProcessor, as a keyboard sends them).
            keys = js(shots.EDITOR + '''
                if (!popover() || popover().dataset.cmePopover !== 'appearance') ed().querySelector('[data-cme-toolbar="appearance"]').click(); await sleep(300);
                window.focus(); win.focus();
                const tip = Cc['@mozilla.org/text-input-processor;1'].createInstance(Ci.nsITextInputProcessor);
                if (!tip.beginInputTransactionForTests(win)) throw new Error('no key input');
                const press = async (k, shift) => { const code = {Tab: 9, ArrowRight: 39, ArrowLeft: 37}[k];
                  if (shift) tip.keydown(new win.KeyboardEvent('', {key: 'Shift', code: 'ShiftLeft', keyCode: 16}));
                  const e = new win.KeyboardEvent('', {key: k, code: k, keyCode: code}); tip.keydown(e); tip.keyup(e);
                  if (shift) tip.keyup(new win.KeyboardEvent('', {key: 'Shift', code: 'ShiftLeft', keyCode: 16}));
                  await sleep(500); };
                const where = () => { const a = d.activeElement; return a?.dataset?.optionRadio ? 'radio:' + a.dataset.optionRadio + (a.checked ? ':checked' : '') : (a?.dataset?.option || a?.dataset?.focus || a?.localName || ''); };
                const pack = () => JSON.parse(Services.prefs.getStringPref('extension.context-menu-editor.settings')).options.iconPack || 'fluent';
                const focusables = [...popover().querySelectorAll('input, button, select, summary')].filter(e => !e.disabled && e.getClientRects().length);
                const radios = focusables.filter(e => e.dataset.optionRadio), before = focusables[focusables.indexOf(radios[0]) - 1];
                before.focus(); await sleep(200);
                const r = {start: pack(), before: where()};
                await press('Tab'); r.tab1 = where();
                await press('Tab'); r.tab2 = where();
                await press('Tab', true); r.back = where();
                await press(r.start === 'zen' ? 'ArrowLeft' : 'ArrowRight'); r.arrow = where(); r.saved = pack();
                await press(r.start === 'zen' ? 'ArrowRight' : 'ArrowLeft'); r.arrowBack = where(); r.savedBack = pack();
                return r;''')
            print('keys', keys, flush=True)
            other = 'fluent' if keys['start'] == 'zen' else 'zen'
            check('Tab reaches Icon Style once, on the chosen style', keys['tab1'] == f"radio:{keys['start']}:checked", keys)
            check('the next Tab leaves Icon Style (one Tab stop for both cards)', not keys['tab2'].startswith('radio:'), keys)
            check('Shift+Tab comes back to the chosen style', keys['back'] == f"radio:{keys['start']}:checked", keys)
            check('an arrow key picks the other style, saves it and keeps the focus on it',
                  keys['arrow'] == f'radio:{other}:checked' and keys['saved'] == other, keys)
            check('the opposite arrow key goes back and saves that', keys['arrowBack'] == f"radio:{keys['start']}:checked" and keys['savedBack'] == keys['start'], keys)

            # The icon editor's preview against the real Reload Tab row.
            shown_menu = menu('before-preview')
            preview = js(shots.EDITOR + '''
                popover()?.querySelector('[data-cme-popover-close], [data-action="close"]')?.click(); await sleep(200);
                change(ed().querySelector('[data-cme-menu]'), 'tabContextMenu'); await sleep(600);
                row('context_reloadTab').querySelector('[data-action="icon"]').click(); await sleep(800);
                const box = () => ed().querySelector('.cme-icon-preview'), img = () => box().querySelector('img');
                const r = {size: img() ? Math.round(img().getBoundingClientRect().width) : 0, src: img()?.getAttribute('src') || ''};
                const show = ed().querySelector('[data-icon-show]'); change(show, false); await sleep(300);
                r.bar = rect([ed().querySelector('.cme-icon-preview-bar')]); r.hiddenDrawn = box().querySelectorAll('img, .cme-symbol').length; r.hiddenText = box().textContent; r.hiddenMarked = box().hasAttribute('data-icon-hidden');
                return r;''')
            if OUT:
                s.grab(OUT / 'preview-no-icon.png', crop=tuple(preview['bar']))
            js(shots.EDITOR + 'ed().querySelector(\'[data-icon-action="save"]\').click(); await sleep(800); return 1;')
            hidden_menu = menu('reload-icon-hidden')
            print('preview', preview, flush=True)
            check('the preview draws Reload Tab at the size the menu does (22 px)', preview['size'] == shown_menu['icon'] == 22, (preview, shown_menu['icon']))
            check('the preview shows the picture the menu shows', preview['src'] == shown_menu['src'], (preview['src'], shown_menu['src']))
            check('unticking Show This Icon empties the preview (it says No icon)', preview['hiddenDrawn'] == 0 and preview['hiddenText'] == 'No icon' and preview['hiddenMarked'], preview)
            check('and the saved row has no icon in the real menu either', hidden_menu['icon'] == 0 and hidden_menu['src'] == '', hidden_menu)
    finally:
        srv.shutdown()
    print('all appearance checks passed' if all(results) else 'SOME CHECKS FAILED')
    sys.exit(0 if all(results) else 1)


if __name__ == '__main__':
    main()

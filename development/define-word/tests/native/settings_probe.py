"""Define Word's settings window in a disposable Zen (Linux/WSL), with real key events.

    python3 development/define-word/tests/native/settings_probe.py [<output folder>]

Starts a fresh profile with the built mod folder define-word/ on a private Xvfb screen
(127.0.0.1:94 unless ZENSHOT_DISPLAY names another), seeds settings an older version
could have left, and checks:
- startup clears a blank ("None") English default and the removed Lexicala Hebrew default;
- Sine's dictionary lists have no "None" entry and show the defaults;
- the text size, menu icon and shortcut controls change the browser window at once,
  without a restart;
- recording a shortcut saves it at once, the new keys open the popup, a key Zen already
  uses is refused with the command's menu name and the box goes back to the saved
  shortcut, Tab cancels recording and moves on, Reset and Turn off work;
- the slider moves in half pixels, so a half size can be chosen again;
- the dictionary names fit at the default and minimum popup widths, including
  at the largest text size;
- the size sample uses the popup's font and colours, and an older fractional size is
  kept until the slider moves.
It saves settings.png (the settings dialog) in the output folder when one is given.
Needs no internet: the popup opens even when the lookup fails.
"""
import http.server, json, os, socketserver, sys, threading, time
from pathlib import Path

REPO = Path(__file__).resolve().parents[4]
MOD = REPO / 'define-word'
sys.path.insert(0, str(REPO / 'development' / 'tools'))
from zenshot import Screen  # noqa: E402

WRAP = ('const args = arguments; return (async (arguments) => { const sleep = ms => new Promise(r => setTimeout(r, ms));'
        'const until = async (f, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = f(); if (v) return v; await sleep(150); } throw new Error("timed out"); };'
        '%s })(args);')
KEYS = '''
const press = (win, mods, key, code, keyCode) => {
  const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
  tip.beginInputTransactionForTests(win);
  const M = {Control: ['ControlLeft', 17], Alt: ['AltLeft', 18], Shift: ['ShiftLeft', 16]};
  for (const m of mods) tip.keydown(new KeyboardEvent('', {key: m, code: M[m][0], keyCode: M[m][1]}));
  tip.keydown(new KeyboardEvent('', {key, code, keyCode})); tip.keyup(new KeyboardEvent('', {key, code, keyCode}));
  for (const m of [...mods].reverse()) tip.keyup(new KeyboardEvent('', {key: m, code: M[m][0], keyCode: M[m][1]}));
};
const prefsTab = () => gBrowser.tabs.find(t => t.linkedBrowser.currentURI.spec.startsWith('about:preferences'));
const pw = () => prefsTab().linkedBrowser.contentWindow;
const dialog = () => pw().document.querySelector('.sineItem[mod-id="define-word"] dialog');
const button = text => [...dialog().querySelectorAll('button')].find(b => b.textContent === text);
const status = () => dialog().querySelector('[data-shortcut-status]').textContent;
const field = () => dialog().querySelector('.dw-settings input[readonly]');
'''
P = 'extension.define-word.'
PAGE = b'<!doctype html><meta charset="utf-8"><p style="font:20px sans-serif;margin:40px">A <span id="w">resilient</span> hedge.</p>'


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.end_headers()
        self.wfile.write(PAGE)


def sample_colours(js):
    """The settings sample's text and background colours next to the popup's own."""
    got = js('''const shell = document.querySelector('#define-word-panel .dw-shell'), smp = dialog().querySelector('.dw-size-sample');
        const a = getComputedStyle(shell), b = pw().getComputedStyle(smp);
        return {popup: [a.color, a.backgroundColor], sample: [b.color, b.backgroundColor]};''')
    return got['popup'] == got['sample'], got


def main(out):
    prefs = {'ui.systemUsesDarkTheme': 0, 'sine.is-cosine': False, 'ui.popup.disable_autohide': True,
             # What older versions could leave: Sine's blank "None" entry and the removed Lexicala.
             P + 'english': '', P + 'hebrew': 'lexicala-he'}
    results = []
    # The selection actor runs on http(s) and file pages only, so serve the page locally.
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), Handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{srv.server_address[1]}/page'

    def check(name, ok, detail=''):
        results.append((name, bool(ok)))
        print(('PASS ' if ok else 'FAIL ') + name + (f'  [{detail}]' if detail and not ok else ''), flush=True)

    with Screen(size=(1280, 900), scale=2, display=os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:94')) as s, \
            s.zen('dw-settings-probe', mods=[MOD], prefs=prefs) as z:
        z.ready()
        time.sleep(2)
        js = lambda body, *a: z.m.chrome(WRAP % (KEYS + body), *a)
        js('window.moveTo(0, 0); window.resizeTo(1280, 900); await sleep(500); return 1;')

        got = js(f'return [Services.prefs.prefHasUserValue("{P}english"), Services.prefs.prefHasUserValue("{P}hebrew")];')
        check('startup cleared the blank English and the Lexicala Hebrew defaults', got == [False, False], got)

        # A page with a word, selected, in the first tab.
        js('openTrustedLinkIn(arguments[0], "current");'
           'await until(() => gBrowser.selectedBrowser.currentURI.spec === arguments[0]); window.pageTab = gBrowser.selectedTab; await sleep(1500); return 1;', url)

        # Open the settings dialog: about:preferences -> Sine Mods -> the gear.
        box = js('''const t = gBrowser.addTrustedTab('about:preferences'); gBrowser.selectedTab = t;
            const gear = () => t.linkedBrowser.contentWindow?.document?.querySelector('.sineItem[mod-id="define-word"] .sineItemConfigureButton');
            await until(gear, 20000); const win = t.linkedBrowser.contentWindow; win.gotoPref('paneSineMods'); await sleep(800);
            gear().click(); await until(() => dialog()?.open && field()); await sleep(1200); win.document.activeElement?.blur(); await sleep(300);
            const r = dialog().getBoundingClientRect(); return [win.mozInnerScreenX + r.x, win.mozInnerScreenY + r.y, r.width, r.height];''')
        if out:
            out.mkdir(parents=True, exist_ok=True)
            print('settings.png', s.grab(out / 'settings.png', crop=box), flush=True)

        lists = js('''return [...dialog().querySelectorAll('menulist')].map(m => ({label: m.getAttribute('label'),
            items: [...m.querySelectorAll('menuitem')].map(i => i.getAttribute('label'))}));''')
        check('dictionary lists show the defaults', [l['label'] for l in lists] == ['Wiktionary', 'האקדמיה ללשון העברית'], lists)
        check('dictionary lists have no "None" entry', all('None' not in l['items'] for l in lists), lists)
        check('keyed dictionaries say they need a key', 'Merriam-Webster Collegiate (Needs a Key)' in lists[0]['items'], lists)

        # Every label fits: nothing in the dialog is wider than the dialog's content box.
        cut = js('''const d = dialog(), box = d.getBoundingClientRect();
            return [...d.querySelectorAll('label, p, h3, button, menulist, .sineItemPreferenceLabel')]
              .filter(n => { const r = n.getBoundingClientRect(); return r.width && (r.right > box.right - 8 || n.scrollWidth > n.clientWidth + 1); })
              .map(n => n.textContent.trim().slice(0, 50));''')
        check('no label, description or button is cut off', not cut, cut)

        # Text size: typed value saves on change and the browser window's popup follows at once.
        size = js(f'''const input = dialog().querySelector('#dw-text-size'); input.value = '18'; input.dispatchEvent(new (pw().Event)('change'));
            await sleep(300); return [Services.prefs.getStringPref('{P}text-size', ''),
              document.querySelector('#define-word-panel .dw-shell')?.style.getPropertyValue('--dw-text-size') ?? 'no popup yet'];''')
        check('text size saves and reaches the popup without a restart', size[0] == '18' and size[1] in ('18px', 'no popup yet'), size)

        # Menu icon: Sine's checkbox -> the Define menu item loses its icon at once.
        icon = js(f'''const box = [...dialog().querySelectorAll('.sineItemPreferenceCheckbox')][0]; box.click(); await sleep(300);
            const off = [Services.prefs.getBoolPref('{P}show-icon'), document.getElementById('define-word-menu').hasAttribute('image')];
            box.click(); await sleep(300);
            return [...off, Services.prefs.getBoolPref('{P}show-icon'), document.getElementById('define-word-menu').hasAttribute('image')];''')
        check('menu icon setting applies at once, both ways', icon == [False, False, True, True], icon)

        # Shortcut: record Ctrl+Alt+E with real key events; it saves with no Save button.
        rec = js(f'''button('Record new shortcut').click(); await sleep(200);
            press(pw(), ['Control', 'Alt'], 'e', 'KeyE', 69); await sleep(300);
            return [field().value, Services.prefs.getStringPref('{P}shortcut', ''), status(), !!button('Save shortcut')];''')
        check('a recorded shortcut saves at once', rec[0] == 'Ctrl+Alt+E' and json.loads(rec[1])['code'] == 'KeyE' and not rec[3], rec)

        # The new keys open the popup on the selected word (first tab).
        index = js('gBrowser.selectedTab = pageTab; await sleep(500); return gBrowser.tabs.indexOf(pageTab);')
        z.m.command('Marionette:SetContext', {'value': 'content'})
        handles = z.m.command('WebDriver:GetWindowHandles')
        handles = handles.get('value', handles) if isinstance(handles, dict) else handles
        z.m.command('WebDriver:SwitchToWindow', {'handle': handles[index]})  # handles follow tab order
        z.m.command('WebDriver:ExecuteScript', {'script': 'const r = document.createRange(); r.selectNodeContents(document.getElementById("w"));'
                                                          'getSelection().removeAllRanges(); getSelection().addRange(r); return 1;', 'args': []})
        z.m.command('Marionette:SetContext', {'value': 'chrome'})
        opened = js('''window.focus(); gBrowser.selectedBrowser.focus(); await sleep(300);
            press(window, ['Control', 'Alt'], 'e', 'KeyE', 69);
            const p = document.getElementById('define-word-panel');
            try { await until(() => p?.state === 'open', 8000); } catch { return [false, '']; }
            const v = p.querySelector('.dw-search input')?.value ?? ''; const size = p.querySelector('.dw-shell').style.getPropertyValue('--dw-text-size');
            await until(() => p.querySelector('[data-result] h2, [data-result] li, [data-result] p'), 12000).catch(() => {});
            const cs = n => n ? [getComputedStyle(n).fontFamily, getComputedStyle(n).fontSize, getComputedStyle(n).fontWeight] : null;
            window.popupFonts = {body: cs(p.querySelector('.dw-shell')), head: cs(p.querySelector('[data-result] h2'))};
            const input = p.querySelector('.dw-search input');
            return [true, v, size, document.activeElement === input && input.selectionStart === 0 && input.selectionEnd === v.length];''')
        check('the recorded keys open the popup on the selected word', opened[0] and opened[1] == 'resilient', opened)
        check('typing immediately replaces the selected word in the popup', opened[0] and opened[3], opened)
        check('the popup uses the new text size', opened[0] and opened[2] == '18px', opened)

        # Gecko's select reports scrollWidth == clientWidth even if it clips
        # the selected option. Measure the actual names at the rendered font.
        if opened[0]:
            for width in (480, 320):
                for size in (10, 14, 32):
                    layout = js('''const p = document.getElementById('define-word-panel');
                        const shell = p.querySelector('.dw-shell'), select = p.querySelector('.dw-bar select');
                        shell.style.width = arguments[0] + 'px';
                        Services.prefs.setStringPref('extension.define-word.text-size', String(arguments[1]));
                        await sleep(250);
                        const canvas = document.createElementNS('http://www.w3.org/1999/xhtml','canvas');
                        const ctx = canvas.getContext('2d'), style = getComputedStyle(select);
                        ctx.font = style.fontSize + ' ' + style.fontFamily;
                        const texts = Array.from(select.options, o => ctx.measureText(o.text).width);
                        const bar = p.querySelector('.dw-bar'), close = bar.querySelector('button');
                        const edge = close.getBoundingClientRect(), bounds = bar.getBoundingClientRect();
                        return {width:shell.clientWidth, size:getComputedStyle(shell).fontSize,
                            longest:Math.max(...texts), count:texts.length,
                            available:select.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)-20,
                            overflow:bar.scrollWidth-bar.clientWidth, closeFits:edge.left >= bounds.left && edge.right <= bounds.right,
                            rect:p.getOuterScreenRect().toJSON()};''', width, size)
                    check(f'dictionary labels fit at {width}px wide with {size}px text',
                          layout['width'] == width and layout['size'] == f'{size}px'
                          and layout['count'] >= 4 and layout['longest'] <= layout['available']
                          and layout['overflow'] <= 1 and layout['closeFits'], layout)
                    if out:
                        r = layout['rect']
                        s.grab(out / f'header-{width}-{size}.png', crop=(r['x'], r['y'], r['width'], min(230, r['height'])))
            body = js('''const p=document.getElementById('define-word-panel'), shell=p.querySelector('.dw-shell');
                shell.style.height='200px'; shell.dataset.resized=''; await sleep(250);
                const card=p.querySelector('.dw-card'); card.scrollTop=card.scrollHeight;
                return {height:card.clientHeight, scroll:card.scrollTop, fits:card.scrollWidth<=card.clientWidth+1};''')
            check('320 by 200 popup keeps a scrollable definition at 32px',
                  body['height'] >= 48 and body['scroll'] > 0 and body['fits'], body)
            js('''const p=document.getElementById('define-word-panel'), shell=p.querySelector('.dw-shell');
                shell.style.removeProperty('width'); shell.style.removeProperty('height'); delete shell.dataset.resized;
                Services.prefs.setStringPref('extension.define-word.text-size', '18');
                p.hidePopup(); await sleep(400); return 1;''')

        # The settings sample draws text exactly as the popup does at the same size.
        fonts = js('''const pf = window.popupFonts; const smp = dialog().querySelector('.dw-size-sample');
            const cs = n => [pw().getComputedStyle(n).fontFamily, pw().getComputedStyle(n).fontSize, pw().getComputedStyle(n).fontWeight];
            return {popup: pf, sample: {body: cs(smp), head: cs(smp.querySelector('.dw-size-sample-head'))}};''')
        print('   fonts:', fonts, flush=True)
        check("the size sample uses the popup's font and size", fonts['popup']['body'][:2] == fonts['sample']['body'][:2], fonts)
        if fonts['popup']['head']:
            check('the sample heading matches the popup heading', fonts['popup']['head'] == fonts['sample']['head'], fonts)
        check("the size sample uses the popup's colours (light)", *sample_colours(js))

        # Old keys no longer do anything.
        stale = js('''press(window, ['Control', 'Alt'], 'd', 'KeyD', 68); await sleep(1200);
            return document.getElementById('define-word-panel')?.state ?? 'closed';''')
        check('the old keys stop working', stale != 'open', stale)

        # A key Zen already uses is refused, with the command's menu name.
        clash = js(f'''gBrowser.selectedTab = prefsTab(); await sleep(500); button('Record new shortcut').click(); await sleep(200);
            press(pw(), ['Control', 'Shift'], 'P', 'KeyP', 80); await sleep(300);
            const r = [status(), Services.prefs.getStringPref('{P}shortcut', ''), field().value];
            field().blur(); await sleep(200); return [...r, field().value, status()];''')
        check('a shortcut Zen uses is refused and named', 'Zen already uses Ctrl+Shift+P' in clash[0] and json.loads(clash[1])['code'] == 'KeyE', clash)
        check('after a refusal the box shows the saved shortcut, also after leaving it',
              clash[2] == 'Ctrl+Alt+E' and clash[3] == 'Ctrl+Alt+E' and clash[4] == clash[0], clash)
        print('   conflict message:', clash[0], flush=True)

        # Tab while recording moves to the next control and cancels recording.
        tab = js(f'''button('Record new shortcut').click(); await sleep(200); const during = field().value;
            press(pw(), [], 'Tab', 'Tab', 9); await sleep(300);
            return [during, field().value, pw().document.activeElement === field(), pw().document.activeElement?.textContent ?? '',
                    JSON.parse(Services.prefs.getStringPref('{P}shortcut'))?.code];''')
        check('Tab cancels recording and moves focus on', tab[0].startswith('Press') and tab[1] == 'Ctrl+Alt+E' and not tab[2]
              and tab[3] == 'Record new shortcut' and tab[4] == 'KeyE', tab)

        reset = js(f'''button('Reset to Ctrl+Alt+D').click(); await sleep(200); const a = [field().value, JSON.parse(Services.prefs.getStringPref('{P}shortcut'))?.code];
            button('Turn off').click(); await sleep(200); const b = [field().value, Services.prefs.getStringPref('{P}shortcut')];
            return [...a, ...b];''')
        check('Reset and Turn off save at once', reset == ['Ctrl+Alt+D', 'KeyD', 'Disabled', 'null'], reset)

        off = js('''gBrowser.selectedTab = pageTab; await sleep(400); window.focus(); gBrowser.selectedBrowser.focus(); await sleep(200);
            press(window, ['Control', 'Alt'], 'd', 'KeyD', 68); await sleep(1200);
            return document.getElementById('define-word-panel')?.state ?? 'closed';''')
        check('with the shortcut turned off, the keys do nothing', off != 'open', off)

        # Dark mode: the dialog stays readable (captured only when an output folder is given).
        if out:
            js('''Services.prefs.setIntPref('ui.systemUsesDarkTheme', 1); gBrowser.selectedTab = prefsTab(); await sleep(1500);
                if (!dialog().open) { pw().document.querySelector('.sineItem[mod-id="define-word"] .sineItemConfigureButton').click(); await sleep(1500); }
                return 1;''')
            box = js('''pw().document.activeElement?.blur(); await sleep(300); const r = dialog().getBoundingClientRect(); const win = pw();
                return [win.mozInnerScreenX + r.x, win.mozInnerScreenY + r.y, r.width, r.height];''')
            print('settings-dark.png', s.grab(out / 'settings-dark.png', crop=box), flush=True)
            check("the size sample uses the popup's colours (dark)", *sample_colours(js))
            js('Services.prefs.setIntPref("ui.systemUsesDarkTheme", 0); await sleep(1000); return 1;')

        # A fractional size from an older version (15.5) is shown and kept until the slider moves.
        frac = js(f'''Services.prefs.setStringPref('{P}text-size', '15.5'); gBrowser.selectedTab = prefsTab(); await sleep(300);
            if (dialog().open) dialog().close(); await sleep(300);
            pw().document.querySelector('.sineItem[mod-id="define-word"] .sineItemConfigureButton').click(); await until(() => dialog().open); await sleep(800);
            const d = dialog();
            return [d.querySelector('#dw-text-size-value').textContent, pw().getComputedStyle(d.querySelector('.dw-size-sample')).fontSize,
                    Services.prefs.getStringPref('{P}text-size')];''')
        check('an older fractional text size is shown and kept until the slider moves', frac == ['15.5 px', '15.5px', '15.5'], frac)
        # Half-pixel steps: after a move, 15.5 can be chosen again (Gecko snaps a
        # slider's value to its step, so with whole steps it would become 16).
        again = js(f'''const d = dialog(), input = d.querySelector('#dw-text-size'), w = pw(), saved = [];
            for (const v of ['16', '15.5']) {{ input.value = v; input.dispatchEvent(new w.Event('input'));
              input.dispatchEvent(new w.Event('change')); await sleep(200); saved.push(input.value, Services.prefs.getStringPref('{P}text-size')); }}
            return [input.step, ...saved, d.querySelector('#dw-text-size-value').textContent];''')
        check('a half size can be chosen again after the slider moves', again == ['0.5', '16', '16', '15.5', '15.5', '15.5 px'], again)

        # A narrow tab at 200% zoom used to put the dictionary selectors
        # outside the dialog. Check the actual Sine controls, including Close.
        js('ZoomManager.setZoomForBrowser(gBrowser.selectedBrowser, 2); await sleep(400); return true;')
        for width in (320, 223):
            layout = js('''window.resizeBy(2 * (arguments[0] - pw().innerWidth), 0);
                await sleep(450);
                const d = dialog(), box = d.getBoundingClientRect();
                const controls = [...d.querySelectorAll('menulist, .sineItemPreferenceDialogTopBar > button, #dw-text-size')];
                return [pw().innerWidth, d.scrollWidth - d.clientWidth, controls.length, controls.every(el => {
                    const r = el.getBoundingClientRect();
                    return r.width > 0 && r.left >= box.left && r.right <= box.right;
                })];''', width)
            check(f'controls fit the settings dialog at {width}px',
                  abs(layout[0] - width) <= 1 and layout[1] <= 1 and layout[2:] == [4, True], layout)

            names = js("""const menu = dialog().querySelector('menulist'), results = [];
                for (const value of ['mw-collegiate', 'mw-learners']) {
                    menu.value = value;
                    await sleep(100);
                    const label = menu.shadowRoot.getElementById('label');
                    results.push(menu.value === value && label.clientWidth > 0 &&
                        label.scrollWidth <= label.clientWidth + 1 && label.scrollHeight <= label.clientHeight + 1);
                }
                return results;""")
            check(f'both Merriam-Webster names are readable at {width}px', names == [True, True], names)

    srv.shutdown()
    failed = [n for n, ok in results if not ok]
    print(f'{len(results) - len(failed)}/{len(results)} passed')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main(Path(sys.argv[1]) if len(sys.argv) > 1 else None))

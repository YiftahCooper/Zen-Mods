"""README screenshots for Define Word, from a disposable Zen on a private Xvfb screen.

Run from the collection checkout on Linux/WSL (numpy is needed, so no -I):

    python3 development/define-word/tools/readme-screenshots.py <output folder>

Writes popup-english.png, popup-hebrew.png, context-menu.png and settings.png. Review them,
then copy them into define-word/screenshots/ and development/define-word/screenshots/.
It uses the Zen that development/tools/setup-linux-zen.sh unpacked (or ZENPROBE_ZEN), the
built mod folder define-word/ and a fresh disposable profile, and draws at twice the normal
resolution. The page is a staged local page; the definitions are real lookups in
Wiktionary and the Hebrew Academy dictionary, so the machine needs internet access.
The private screen is 127.0.0.1:99 unless ZENSHOT_DISPLAY names another.

Test-only setting: ui.popup.disable_autohide keeps the popup open, because a bare Xvfb
screen has no window manager and would close it as soon as focus moves.
"""
import configparser, http.server, os, socketserver, sys, threading, time
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
MOD = REPO / 'define-word'
sys.path.insert(0, str(REPO / 'development' / 'tools'))
from zenshot import FONTS, Screen  # noqa: E402
import zenprobe  # noqa: E402

PAGE = '''<!doctype html><html><head><meta charset="utf-8"><title>Garden notes</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect width='16' height='16' rx='4' fill='%2310b981'/%3E%3C/svg%3E">
<style>body{font:18px/1.7 'Segoe UI',sans-serif;margin:0;background:#fafaf8;color:#222}main{max-width:720px;margin:40px 64px}
h1{font-weight:600}</style></head><body><main>
<h1>Garden notes</h1>
<p id="en">The committee chose a <span id="w-en">resilient</span> hedge for the windy corner,
and planted a row of flat stones along the path to the shed.</p>
<p id="he" dir="rtl" lang="he">בערב הוצאנו <span id="w-he">שולחן</span> קטן לגינה, ליד הבית.</p>
</main></body></html>'''


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.end_headers()
        self.wfile.write(PAGE.encode())


WRAP = ('const args = arguments; return (async (arguments) => { const sleep = ms => new Promise(r => setTimeout(r, ms));'
        'const until = async (f, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = f(); if (v) return v; await sleep(150); } throw new Error("timed out"); };'
        '%s })(args);')

# Ctrl+Alt+D as real key events in the browser window (Marionette's own key actions stay in the page).
SHORTCUT = '''
window.focus(); gBrowser.selectedBrowser.focus(); await sleep(200);
const tip = Cc["@mozilla.org/text-input-processor;1"].createInstance(Ci.nsITextInputProcessor);
tip.beginInputTransactionForTests(window);
const K = (key, code, keyCode) => new KeyboardEvent('', {key, code, keyCode});
tip.keydown(K('Control', 'ControlLeft', 17)); tip.keydown(K('Alt', 'AltLeft', 18)); tip.keydown(K('d', 'KeyD', 68));
tip.keyup(K('d', 'KeyD', 68)); tip.keyup(K('Alt', 'AltLeft', 18)); tip.keyup(K('Control', 'ControlLeft', 17));
const p = document.getElementById('define-word-panel');
await until(() => p.state === 'open' && p.querySelector('[data-result] ol > li'), 20000); await sleep(1200);
const r = p.getOuterScreenRect(); return [r.x, r.y, r.width, r.height];
'''


def main(out):
    out.mkdir(parents=True, exist_ok=True)
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), Handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{srv.server_address[1]}/notes'
    app = configparser.ConfigParser()
    app.read(Path(zenprobe.ZEN).parent / 'application.ini')
    prefs = {'ui.systemUsesDarkTheme': 0, 'sine.is-cosine': False, 'ui.popup.disable_autohide': True,
             # The page's content process may read the screenshot fonts, so the page draws in
             # Segoe UI like the browser around it (zenshot keeps those fonts in scratch).
             'security.sandbox.content.read_path_whitelist': str(FONTS.parent) + '/',
             'zen.updates.last-build-id': app['App']['BuildID'], 'zen.updates.last-version': app['App']['Version']}
    try:
        with Screen(size=(1280, 900), scale=2, display=os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:99')) as s, \
                s.zen('dw-shots', mods=[MOD], prefs=prefs) as z:
            z.ready()
            time.sleep(2)
            js = lambda body, *a: z.m.chrome(WRAP % body, *a)

            def content(script, *a):
                # Content window handles follow the tab order; switching to one selects that tab.
                index = js('return gBrowser.tabs.indexOf(gBrowser.selectedTab);')
                z.m.command('Marionette:SetContext', {'value': 'content'})
                handles = z.m.command('WebDriver:GetWindowHandles')
                handles = handles.get('value', handles) if isinstance(handles, dict) else handles
                z.m.command('WebDriver:SwitchToWindow', {'handle': handles[index]})
                try:
                    return z.m.command('WebDriver:ExecuteScript', {'script': script, 'args': list(a)}).get('value')
                finally:
                    z.m.command('Marionette:SetContext', {'value': 'chrome'})

            def park():
                z.m.command('WebDriver:PerformActions', {'actions': [{'type': 'pointer', 'id': 'park',
                    'parameters': {'pointerType': 'mouse'}, 'actions': [{'type': 'pointerMove', 'x': 3, 'y': 3, 'duration': 0}]}]})
                time.sleep(0.4)

            def select(word_id):
                # Select one word and return its screen box.
                return content('''const w = document.getElementById(arguments[0]), r = document.createRange();
                    r.selectNodeContents(w); getSelection().removeAllRanges(); getSelection().addRange(r);
                    // Show only this word's paragraph, so the other language does not peek into the crop.
                    for (const p of document.querySelectorAll('main p')) p.style.visibility = p.contains(w) ? '' : 'hidden';
                    const b = w.getBoundingClientRect();
                    return [mozInnerScreenX + b.x, mozInnerScreenY + b.y, b.width, b.height];''', word_id)

            js('window.moveTo(0, 0); window.resizeTo(1280, 900); await sleep(800);'
               'openTrustedLinkIn(arguments[0], "current"); await sleep(2500); return 1;', url)

            for name, word in (('popup-english', 'w-en'), ('popup-hebrew', 'w-he')):
                para = select(word)
                popup = js(SHORTCUT)
                park()
                print(name, s.grab(out / f'{name}.png', crop=union(para, popup)), flush=True)
                js('document.getElementById("define-word-panel").hidePopup(); await sleep(500); return 1;')

            # context-menu.png: right-click the selected word; Define sits under "Search ... for".
            para = select('w-en')
            spot = content('''const b = document.getElementById('w-en').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2];''')
            z.m.command('Marionette:SetContext', {'value': 'content'})
            z.m.command('WebDriver:PerformActions', {'actions': [{'type': 'pointer', 'id': 'm', 'parameters': {'pointerType': 'mouse'},
                'actions': [{'type': 'pointerMove', 'duration': 0, 'origin': 'viewport', 'x': int(spot[0]), 'y': int(spot[1])},
                            {'type': 'pointerDown', 'button': 2}, {'type': 'pointerUp', 'button': 2}]}]})
            z.m.command('WebDriver:ReleaseActions')
            z.m.command('Marionette:SetContext', {'value': 'chrome'})
            menu = js('''const m = document.getElementById('contentAreaContextMenu'); await until(() => m.state === 'open'); await sleep(800);
                const item = document.getElementById('define-word-menu'); item.setAttribute('_moz-menuactive', 'true');
                await sleep(300); const r = m.getOuterScreenRect(); return [r.x, r.y, r.width, r.height];''')
            # Start the crop at the paragraph's left edge so the sentence reads from its first word.
            line = content('''const p = document.getElementById('en').getBoundingClientRect(); return [mozInnerScreenX + p.x, mozInnerScreenY + p.y, 1, 1];''')
            print('context-menu', s.grab(out / 'context-menu.png', crop=union(para, menu, line)), flush=True)
            js('document.getElementById("contentAreaContextMenu").hidePopup(); await sleep(500); return 1;')

            # settings.png: Settings -> Sine Mods -> the gear on Define Word's card.
            box = js('''const t = gBrowser.addTrustedTab('about:preferences'); gBrowser.selectedTab = t;
                const gear = () => t.linkedBrowser.contentWindow?.document?.querySelector('.sineItem[mod-id="define-word"] .sineItemConfigureButton');
                await until(gear, 15000); const win = t.linkedBrowser.contentWindow; win.gotoPref('paneSineMods'); await sleep(800);
                gear().click(); await sleep(1500); win.document.activeElement?.blur(); await sleep(300);
                const dlg = win.document.querySelector('.sineItem[mod-id="define-word"] dialog'), r = dlg.getBoundingClientRect();
                return [win.mozInnerScreenX + r.x, win.mozInnerScreenY + r.y, r.width, r.height];''')
            park()
            print('settings', s.grab(out / 'settings.png', crop=box), flush=True)
    finally:
        srv.shutdown()


def union(*boxes, n=24):
    x = min(b[0] for b in boxes) - n
    y = min(b[1] for b in boxes) - n
    r = max(b[0] + b[2] for b in boxes) + n
    b = max(b[1] + b[3] for b in boxes) + n
    return (x, y, r - x, b - y)


if __name__ == '__main__':
    main(Path(sys.argv[1]))

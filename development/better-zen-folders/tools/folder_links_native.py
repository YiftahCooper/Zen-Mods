"""Links opened from a tab in a folder, with real page clicks in a disposable headless Zen (about 30 s).

A closed folder must stay closed: Firefox opens a closed group when a tab is added to it.
Run: development/tools/run-test.sh python3 -B development/better-zen-folders/tools/folder_links_native.py
"""
import http.server, sys, threading, time
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / 'development' / 'tools'))
from zenprobe import Zen  # noqa: E402

PREFS = {'better-zen-folders.folder-url-pins-consent-version': 1,
         'zen.pinned-tab-manager.restore-pinned-tabs-to-pinned-url': False}
WRAP = """return (async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const until = async f => { for (let i = 0; i < 100; i++) { if (await f()) return true; await sleep(50); } return false; };
  const T = window.__links ??= {}; const path = t => t.linkedBrowser.currentURI.pathQueryRef;
  const fresh = () => gBrowser.tabs.find(t => T.before && !T.before.has(t));
  %s })();"""


class Page(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        port = self.server.server_port
        body = (f'<!doctype html><title>{self.path}</title><p><a id=other href="http://b.localhost:{port}/other">other</a>'
                f'<p><a id=blank target=_blank href="http://a.localhost:{port}/blank">blank</a>'
                f'<p><a id=back href="http://a.localhost:{port}/back">back</a>').encode()
        self.send_response(200)
        self.send_header('content-type', 'text/html')
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


def main():
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Page)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f'http://a.localhost:{server.server_port}/'
    failed = 0
    with Zen('folder-links', mods=[REPO / 'better-zen-folders'], prefs=PREFS) as zen:
        zen.ready()
        m = zen.m

        def js(source, *args):
            return m.chrome(WRAP % source, *args)

        def content(name, params=None):
            m.command('Marionette:SetContext', {'value': 'content'})
            return m.command(name, params or {})

        def click(selector, button, page):
            for handle in content('WebDriver:GetWindowHandles'):
                content('WebDriver:SwitchToWindow', {'handle': handle, 'focus': False})
                state = content('WebDriver:ExecuteScript',
                                {'script': 'return document.visibilityState + location.href', 'args': []})['value']
                if state == 'visible' + page:
                    break
            else:
                raise RuntimeError('source page not found')
            link = content('WebDriver:FindElement', {'using': 'css selector', 'value': selector})['value']
            content('WebDriver:PerformActions', {'actions': [{
                'type': 'pointer', 'id': 'mouse', 'parameters': {'pointerType': 'mouse'}, 'actions': [
                    {'type': 'pointerMove', 'x': 0, 'y': 0, 'origin': link},
                    {'type': 'pointerDown', 'button': button}, {'type': 'pointerUp', 'button': button}]}]})
            content('WebDriver:ReleaseActions')

        assert js("return await until(() => window.__betterZenFoldersFolderPins)"), 'the mod did not start'
        print(m.chrome('return AppConstants.MOZ_APP_VERSION_DISPLAY'), flush=True)
        js("""T.open = async url => { const tab = gBrowser.addTab(url, {skipAnimation: true,
              triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()});
            await until(() => tab.linkedBrowser.currentURI.spec === url && !tab.hasAttribute('busy')); return tab; };
            T.home = await T.open(arguments[0] + 'home');""", base)
        # link, mouse button, closed folder, expected: new tab in the folder, rows shown
        cases = [('#blank', 0, True, True, ['/blank']), ('#blank', 1, True, True, ['/', '/blank']),
                 ('#other', 0, True, False, ['/']), ('#blank', 1, False, True, ['/', '/blank', '/k1', '/k2', '/k3'])]
        for number, (link, button, closed, inside, rows) in enumerate(cases):
            # Its own address, so that a click can't reach a page left from another case.
            source = f'{base}source{number}'
            rows = [f'/source{number}' if row == '/' else row for row in rows]
            js("""const [base, closed, source] = arguments; T.source = await T.open(source); const keep = [];
                for (const i of [1, 2, 3]) keep.push(await T.open(base + 'k' + i));
                T.folder = await gZenFolders.createFolder([T.source, ...keep], {label: 'Work', renameFolder: false});
                gBrowser.selectedTab = T.source; await sleep(300); if (closed) T.folder.collapsed = true;
                await sleep(500); T.before = new Set(gBrowser.tabs);""", base, closed, source)
            click(link, button, source)
            got = js("""await until(() => fresh() && path(fresh()) !== 'blank' && !fresh().hasAttribute('busy')); await sleep(700);
                T.rows = () => T.folder.tabs.filter(t => !t.hasAttribute('zen-empty-tab')
                  && t.getBoundingClientRect().height > 5).map(path);
                return {closed: T.folder.collapsed, inside: fresh()?.group === T.folder, rows: T.rows()};""")
            ok = got == {'closed': closed, 'inside': inside, 'rows': rows}
            if ok and closed and button == 1:
                # Opening and closing the folder by hand puts the extra row away again.
                got['after'] = js("""T.folder.collapsed = false; await sleep(700); const open = T.rows().length;
                    T.folder.collapsed = true; await sleep(700); return [open, T.rows()];""")
                ok = got['after'] == [5, [f'/source{number}']]
            if ok and link == '#other':
                # Closing the Glance, or turning it into a full tab, leaves the folder closed too.
                got['glance closed'] = js("gBrowser.removeTab(fresh()); await sleep(900); return [T.folder.collapsed, T.rows()];")
                click(link, button, source)
                got['expanded'] = js("""await until(() => fresh()?.hasAttribute('zen-glance-tab') && !fresh().hasAttribute('busy'));
                    await sleep(700); await gZenGlanceManager.fullyOpenGlance(); await sleep(900);
                    return [T.folder.collapsed, fresh()?.group === T.folder, T.rows(), fresh().linkedBrowser.browsingContext.isAppTab];""")
                js("gBrowser.removeTab(fresh()); T.folder.collapsed = true; gBrowser.selectedTab = T.source; await sleep(900);")
                # An ordinary link inside the Glance, to another site, loads in the same Glance.
                click(link, button, source)
                js("await until(() => fresh()?.hasAttribute('zen-glance-tab') && !fresh().hasAttribute('busy')); await sleep(700);")
                click('#back', 0, base.replace('a.localhost', 'b.localhost') + 'other')
                got['ordinary link in Glance'] = js("""const news = () => gBrowser.tabs.filter(t => !T.before.has(t));
                    await until(() => news().some(t => path(t) === '/back')); await sleep(900);
                    const result = news().map(t => [path(t), t.hasAttribute('zen-glance-tab')]);
                    for (const t of news()) gBrowser.removeTab(t); await sleep(900); return result;""")
                # A link inside the Glance goes to the folder too.
                click(link, button, source)
                js("await until(() => fresh()?.hasAttribute('zen-glance-tab') && !fresh().hasAttribute('busy')); await sleep(700);")
                click('#blank', 1, base.replace('a.localhost', 'b.localhost') + 'other')
                got['link in Glance'] = js("""const find = () => gBrowser.tabs.find(t => !T.before.has(t) && path(t) === '/blank');
                    await until(find); await sleep(900); const result = [T.folder.collapsed, find()?.group === T.folder, T.rows()];
                    gBrowser.removeTab(fresh()); await sleep(900); return result;""")
                ok = got['ordinary link in Glance'] == [['/back', True]] and got['link in Glance'] == [True, True, [f'/source{number}', '/blank']] and got['glance closed'] == [True, [f'/source{number}']] and got['expanded'] == [True, True, ['/other'], True]
            failed += not ok
            print('PASS' if ok else 'FAIL', 'closed' if closed else 'open', 'folder,', link,
                  'middle-click' if button else 'click', got, flush=True)
            js("""for (const t of gBrowser.tabs) if (!T.before.has(t)) gBrowser.removeTab(t, {animate: false});
                gBrowser.selectedTab = T.home; await T.folder.delete(); await sleep(300);""")
    server.shutdown()
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())

"""Glance Bubbles spike 1: can a Glance be minimised to a hidden tab and restored as a Glance?"""
import http.server, json, socketserver, sys, threading, time
from urllib.parse import urlparse, parse_qs

sys.path.insert(0, str(__import__('pathlib').Path(__file__).resolve().parents[2] / 'tools'))
from zenprobe import Zen


class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        q = parse_qs(urlparse(self.path).query)
        ms = int(q.get('ms', ['0'])[0])
        # Slow page: send the head, then dribble the body over `ms` milliseconds.
        self.send_response(200)
        self.send_header('Content-Type', 'text/html')
        self.end_headers()
        self.wfile.write(f'<title>{urlparse(self.path).path}</title><body>'.encode())
        self.wfile.flush()
        steps = 10
        for i in range(steps):
            time.sleep(ms / 1000 / steps)
            self.wfile.write(f'<p>chunk {i}</p>'.encode())
            self.wfile.flush()
        # A timer-driven title change, to see whether page scripts keep running.
        self.wfile.write(b'<script>setTimeout(()=>document.title="timer-done",500)</script></body>')


srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), H)
srv.daemon_threads = True
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{port}'

LIB = r'''
const G = gZenGlanceManager, SP = Services.scriptSecurityManager.getSystemPrincipal();
const sleep = ms => new Promise(r => setTimeout(r, ms));
window.__spike = window.__spike || {};
const S = window.__spike;
S.openHome = async url => { const t = gBrowser.addTab(url, {triggeringPrincipal: SP}); gBrowser.selectedTab = t; await sleep(1200); return t; };
S.openGlance = async url => { await G.openGlance({url, clientX: 200, clientY: 200, width: 40, height: 40, triggeringPrincipal: SP}); await sleep(600); return gBrowser.selectedTab; };
S.waitLoaded = async (tab, want) => { const t0 = performance.now(); while (performance.now() - t0 < 20000) { if (!tab.hasAttribute('busy') && (!want || tab.linkedBrowser.contentTitle === want)) return Math.round(performance.now() - t0); await sleep(25); } return -1; };
S.minimise = () => {
  const page = gBrowser.selectedTab;
  if (!page.hasAttribute('zen-glance-tab')) throw new Error('not a glance');
  const home = G.getTabOrGlanceParent(page);
  const log = [];
  const onSel = e => log.push('select:' + (e.target === page ? 'page' : e.target === home ? 'home' : 'other'));
  const onPaint = () => log.push('paint');
  gBrowser.tabContainer.addEventListener('TabSelect', onSel);
  window.addEventListener('MozAfterPaint', onPaint);
  page.setAttribute('glance-bubble', 'pending');
  const r = G.fullyOpenGlance({forSplit: true});
  log.push('converted');
  if (page.pinned) { gBrowser.unpinTab(page); log.push('unpinned'); }
  gBrowser.selectedTab = home;
  gBrowser.hideTab(page);
  log.push('hidden:' + page.hidden);
  setTimeout(() => { gBrowser.tabContainer.removeEventListener('TabSelect', onSel); window.removeEventListener('MozAfterPaint', onPaint); }, 1500);
  S.lastLog = log;
  return {page, home, isPromise: r instanceof Promise};
};
S.state = (page, home) => ({
  pageGlanceTab: page.hasAttribute('zen-glance-tab'), pageGlanceId: page.getAttribute('glance-id'),
  homeGlanceId: home.getAttribute('glance-id'), pageHidden: page.hidden, pagePinned: page.pinned,
  pageInVisibleTabs: gBrowser.visibleTabs.includes(page), selectedIsHome: gBrowser.selectedTab === home,
  pageWorkspace: page.getAttribute('zen-workspace-id'), homeWorkspace: home.getAttribute('zen-workspace-id'),
  pageNested: !!page.parentElement?.closest('tab'), pageBusy: page.hasAttribute('busy'),
  pageTitle: page.linkedBrowser?.contentTitle, overlayClasses: document.querySelectorAll('.zen-glance-overlay').length,
});
S.restore = async (page, home) => {
  gBrowser.showTab(page);
  page.removeAttribute('glance-bubble');
  const res = await G.openGlance({clientX: 50, clientY: 50, width: 40, height: 40}, page, home);
  await sleep(800);
  const wrap = page.linkedBrowser.closest('.browserContainer');
  return {resolvedToPage: res === page, selectedIsPage: gBrowser.selectedTab === page,
          buttons: !!wrap?.querySelector('.zen-glance-sidebar-container'),
          closeBtn: !!wrap?.querySelector('.zen-glance-sidebar-close'),
          expandBtn: !!wrap?.querySelector('.zen-glance-sidebar-open'),
          splitBtn: !!wrap?.querySelector('.zen-glance-sidebar-split')};
};
return true;
'''

out = {}
try:
    with Zen('bubbles-spike1') as z:
        z.ready()
        m = z.m
        m.chrome(LIB)
        run = lambda js, *a: m.chrome('const args = arguments; return (async (arguments) => { const S = window.__spike, G = gZenGlanceManager, sleep = ms => new Promise(r => setTimeout(r, ms));' + js + '})(args);', *a)

        # 1. Minimise a loaded Glance: event order, resulting state.
        run('S.home = await S.openHome(arguments[0]); S.page = await S.openGlance(arguments[1]); await S.waitLoaded(S.page); return true;', BASE + '/home', BASE + '/glanced')
        out['1_before'] = run('return S.state(S.page, S.home)')
        out['1_minimise'] = run('const r = S.minimise(); return {isPromise: r.isPromise};')
        out['1_log'] = run('await sleep(1600); return S.lastLog;')
        out['1_after'] = run('return S.state(S.page, S.home)')

        # 2. New Glance on the same home tab while the bubble exists, then close it.
        out['2_new_glance'] = run('''const g = await S.openGlance(arguments[0]); const ok = g !== S.page && g.hasAttribute('zen-glance-tab');
            G.closeGlance({}); await sleep(900); return {opened: ok, bubbleStillHidden: S.page.hidden, bubbleAlive: !S.page.closing && S.page.isConnected};''', BASE + '/second')

        # 3. Restore the bubble as a Glance on its home tab; then expand it to a normal tab.
        out['3_restore'] = run('return await S.restore(S.page, S.home);')
        out['3_state'] = run('return S.state(S.page, S.home)')
        out['3_expand'] = run('await G.fullyOpenGlance(); await sleep(900); const s = S.state(S.page, S.home); gBrowser.removeTab(S.page); await sleep(300); return s;')

        # 4. Loading while minimised vs a normal Glance (3 s dribbled page + 0.5 s timer).
        timings = {}
        for mode in ['normal', 'minimised', 'normal', 'minimised']:
            r = run('''const h = await S.openHome(arguments[0]);
                await G.openGlance({url: arguments[1], clientX: 200, clientY: 200, width: 40, height: 40, triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()});
                const p = gBrowser.selectedTab; const t0 = performance.now();
                if (arguments[2] === 'minimised') { await sleep(100); S.minimise(); }
                while (performance.now() - t0 < 20000 && p.linkedBrowser.contentTitle !== 'timer-done') await sleep(25);
                const ms = Math.round(performance.now() - t0);
                if (arguments[2] === 'minimised') { gBrowser.showTab(p); }
                else { G.closeGlance({}); await sleep(900); }
                if (!p.closing) gBrowser.removeTab(p); gBrowser.removeTab(h); await sleep(300);
                return ms;''', BASE + '/home', BASE + f'/slow?ms=3000&r={time.time_ns()}', mode)
            timings.setdefault(mode, []).append(r)
        out['4_load_ms_until_timer_done'] = timings

        # 5. Space switching: does Zen un-hide the bubble tab?
        out['5_spaces'] = run('''const h = await S.openHome(arguments[0]); const p = await S.openGlance(arguments[1]); S.minimise(); await sleep(500);
            const first = gZenWorkspaces.activeWorkspace;
            const ws = await gZenWorkspaces.createAndSaveWorkspace('Spike space'); await sleep(500);
            await gZenWorkspaces.changeWorkspace(ws); await sleep(800);
            const inOther = {hidden: p.hidden};
            await gZenWorkspaces.changeWorkspace(gZenWorkspaces.getWorkspaceFromId ? gZenWorkspaces.getWorkspaceFromId(first) : first); await sleep(800);
            S.page = p; S.home = h;
            return {inOtherSpace: inOther, backHome: S.state(p, h), active: gZenWorkspaces.activeWorkspace === first};''', BASE + '/home3', BASE + '/glanced3')
except Exception as e:
    out['error'] = repr(e)[:600]
finally:
    srv.shutdown()
print(json.dumps(out, indent=1))

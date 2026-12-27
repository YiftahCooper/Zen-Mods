"""Native tests for Glance Bubbles in a disposable headless Zen with Sine.

Run: python3 -I development/glance-bubbles/tests/native_bubbles.py
Needs development/tools/setup-linux-zen.sh and a Sine checkout (see zenprobe.py).
Starts its own local test server; never touches any other profile.
"""
import http.server, json, shutil, socketserver, sys, threading, time
from pathlib import Path
from urllib.parse import urlparse, parse_qs

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / 'development' / 'tools'))
from zenprobe import HERE, Zen  # noqa: E402

MOD = REPO / 'glance-bubbles'


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        try:
            self.serve()
        except (BrokenPipeError, ConnectionResetError):
            pass  # the test closed the page while it was still loading

    def serve(self):
        url = urlparse(self.path)
        q = parse_qs(url.query)
        ms = int(q.get('ms', ['0'])[0])
        self.send_response(200)
        self.send_header('Content-Type', 'text/html')
        self.end_headers()
        dark = ' style="background:#18181b;color:#eee;color-scheme:dark"' if 'dark' in q else ''
        self.wfile.write(f'<title>{url.path}</title><body{dark}><h1>{url.path}</h1>'.encode())
        self.wfile.flush()
        for i in range(10):
            time.sleep(ms / 10000)
            self.wfile.write(f'<p>{i}</p>'.encode())
            self.wfile.flush()
        if 'unload' in q:
            self.wfile.write(b'<script>onbeforeunload = e => { e.preventDefault(); return "x"; }</script>')
        self.wfile.write(b'</body>')


srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), Handler)
srv.daemon_threads = True
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f'http://127.0.0.1:{srv.server_address[1]}'


def lum(c):
    ch = lambda v: v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    r, g, b = (ch(x / 255) for x in c[:3])
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a, b):
    a, b = lum(a), lum(b)
    return (max(a, b) + 0.05) / (min(a, b) + 0.05)

# Helpers available to every check as `T`.
LIB = r'''
const G = gZenGlanceManager, SP = Services.scriptSecurityManager.getSystemPrincipal();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(30); } return false; };
const T = window.__gbt = {
  sleep, until,
  api: () => window.gGlanceBubbles,
  layer: () => document.getElementById('glance-bubbles-layer'),
  bubbles: () => [...(document.getElementById('glance-bubbles-layer')?.children || [])],
  visible: () => { const l = document.getElementById('glance-bubbles-layer'); return !!l && !l.hidden; },
  async home(url) { const t = gBrowser.addTab(url, {triggeringPrincipal: SP}); gBrowser.selectedTab = t; await until(() => !t.hasAttribute('busy') && t.linkedBrowser.currentURI.spec === url); await sleep(300); return t; },
  async glance(url, wait = true) {
    await G.openGlance({url, clientX: 200, clientY: 200, width: 40, height: 40, triggeringPrincipal: SP});
    const p = gBrowser.selectedTab;
    await until(() => !G._animating && !G.animatingOpen);
    if (wait) await until(() => !p.hasAttribute('busy'));
    await sleep(200); return p;
  },
  button() { const sel = gBrowser.selectedTab; return sel.linkedBrowser.closest('.browserContainer')?.querySelector('.glance-bubbles-minimise'); },
  async clickMinimise() { const b = T.button(); if (!b) return false; b.doCommand(); await sleep(0); await until(() => !T.api().busy); await sleep(30); return true; },
  center(el) { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; },
  // Pointer events dispatched at the element under the point (this Gecko has no
  // windowUtils.sendMouseEvent). hit() checks the point really lands on the bubble.
  hit(el) { const [x, y] = T.center(el); const at = document.elementFromPoint(x, y); return !!at && (at === el || el.contains(at)); },
  mouse(type, x, y, target, button = 0) {
    const t = target || document.elementFromPoint(x, y);
    const C = type === 'contextmenu' ? MouseEvent : PointerEvent;
    t.dispatchEvent(new C(type, {bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y,
      screenX: window.mozInnerScreenX + x, screenY: window.mozInnerScreenY + y, button, pointerId: 1, isPrimary: true, pointerType: 'mouse'}));
  },
  async click(el) { const [x, y] = T.center(el); const t = document.elementFromPoint(x, y); T.mouse('pointerdown', x, y, t); T.mouse('pointerup', x, y, t); await sleep(50); },
  async drag(el, dx, dy) { const [x, y] = T.center(el); const t = document.elementFromPoint(x, y); T.mouse('pointerdown', x, y, t);
    for (let i = 1; i <= 5; i++) T.mouse('pointermove', x + dx * i / 5, y + dy * i / 5, t); T.mouse('pointerup', x + dx, y + dy, t); await sleep(100); },
  inSidebar(tab) { return tab.isConnected && getComputedStyle(tab).display !== 'none'; },
  async closeAll() { for (const t of [...gBrowser.tabs]) if (t !== gBrowser.tabs[0]) gBrowser.removeTab(t, {skipPermitUnload: true}); await sleep(300); },
};
return true;
'''
WRAP = ('const args = arguments; return (async (arguments) => { const T = window.__gbt, G = gZenGlanceManager;'
        ' const {sleep, until} = T; %s })(args);')

results = []


def check(name, ok, detail=None):
    results.append((name, bool(ok), detail))
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f'  {detail}'), flush=True)


def run_checks(z):
    js = lambda body, *a: z.m.chrome(WRAP % body, *a)
    z.m.chrome(LIB)

    r = js('return {api: T.api()?.version, tpl: !!document.getElementById("zen-glance-sidebar-template").content.querySelector(".glance-bubbles-minimise")};')
    version = json.loads((MOD / 'theme.json').read_text())['version']
    check('mod loads and adds Minimise to the Glance template', r['api'] == version and r['tpl'], r)

    # Glance unchanged when Minimise isn't used.
    r = js('''const h = await T.home(arguments[0]); const p = await T.glance(arguments[1]);
        const hasButtons = ['close', 'open', 'split'].every(c => p.linkedBrowser.closest('.browserContainer').querySelector('.zen-glance-sidebar-' + c));
        const hasMin = !!T.button(); G.closeGlance({}); await until(() => !p.isConnected);
        return {hasButtons, hasMin, closed: !p.isConnected, bubbles: T.bubbles().length};''', BASE + '/plain-home', BASE + '/plain-glance')
    check('a Glance still has Close/Expand/Split, plus Minimise, and closes normally',
          r['hasButtons'] and r['hasMin'] and r['closed'] and r['bubbles'] == 0, r)

    # Real links in both modes, including a slow page replaced before it finishes.
    r = js('''const base = arguments[0], home = await T.home(base + '/reading');
        const key = 'glance.bubbles.open-mode', pref = Services.prefs;
        const open = path => G.openGlance({url:base + path, triggeringPrincipal:home.linkedBrowser.contentPrincipal});
        let selections = 0;
        const selected = () => ++selections;
        gBrowser.tabContainer.addEventListener('TabSelect', selected);
        const out = {};
        try {
          pref.setStringPref(key, 'replace');
          const slow = await open('/slow?ms=1800');
          await sleep(150);
          out.loading = slow.hidden && slow.hasAttribute('busy') && T.bubbles().length === 1;
          const next = await open('/next');
          const last = await open('/last');
          await until(() => last.label === '/last' && !last.hasAttribute('busy'));
          out.latest = !slow.isConnected && !next.isConnected && last.hidden &&
            T.bubbles().length === 1 && T.bubbles()[0]._page === last && last.label === '/last';
          pref.setStringPref(key, 'stack');
          const extra = await open('/extra');
          await until(() => extra.label === '/extra'); await sleep(150);
          out.stack = extra.hidden && T.bubbles().length === 2 && T.bubbles().every(T.hit);
          out.undisturbed = !selections && gBrowser.selectedTab === home && !home.hasAttribute('glance-id');
          await T.click(T.bubbles()[0]); await until(() => !G._animating);
          out.restore = gBrowser.selectedTab === last && last.hasAttribute('zen-glance-tab');
          await T.api().minimise();
          pref.setStringPref(key, 'replace');
          const replacement = await open('/replacement');
          await sleep(350);
          out.manual = !last.isConnected && extra.hidden && replacement.hidden &&
            T.bubbles().length === 2 && T.bubbles().every(T.hit);
          const other = await T.home(base + '/another');
          const solo = await open('/solo');
          await sleep(200);
          out.separate = T.bubbles().length === 1 && T.bubbles()[0]._page === solo;
          gBrowser.removeTab(other);
          gBrowser.selectedTab = home; await sleep(250);
          out.separate &&= T.bubbles().length === 2 && T.bubbles().every(T.hit);
        } finally {
          gBrowser.tabContainer.removeEventListener('TabSelect', selected);
          pref.clearUserPref(key);
          gBrowser.removeTab(home); await sleep(300);
        }
        return out;''', BASE)
    check('a background Glance loads without selecting a tab or showing the overlay', r['loading'] and r['undisturbed'], r)
    check('rapid replacement keeps only the latest page', r['latest'], r)
    check('stacked links are clickable and restore as expanded Glances', r['stack'] and r['restore'], r)
    check('replace targets the most recently minimised page on this tab only', r['manual'] and r['separate'], r)

    # Zen 1.26's Library clones the Glance toolbar for an editor without a page tab.
    if js("return typeof G.openDetachedGlance === 'function'"):
        r = js('''const pop = await G.openDetachedGlance({url: arguments[0], clientX: 200, clientY: 200,
                    triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()});
            const width = cls => document.querySelector('#zen-glance-detached ' + cls)?.getBoundingClientRect().width || 0;
            const out = {opened: !!pop, close: width('.zen-glance-sidebar-close'), min: width('.glance-bubbles-minimise')};
            await G.closeDetachedGlance(); return out;''', BASE + '/detached')
        check('a detached Glance keeps Close and has no unusable Minimise button',
              r['opened'] and r['close'] > 0 and r['min'] == 0, r)

    # Minimise a loading page: bubble with loading ring, page hidden from the sidebar.
    r = js('''const h = await T.home(arguments[0]); const p = await T.glance(arguments[1], false);
        window.__h = h; window.__p = p;
        // Freeze the minimise animation at several moments: the Glance must fade into the
        // bubble with no moment where neither shows, and end exactly on the bubble.
        const wrapper = G.browserWrapper; const before = new Set(document.getAnimations());
        T.button().doCommand(); await sleep(0);
        const anims = document.getAnimations().filter(a => !before.has(a)); anims.forEach(a => a.pause());
        const ghost = T.bubbles().find(x => x._page === p);
        const frames = [];
        // The page's clip, as it looks on screen: visible width and height, corner radius.
        const stack = p.linkedBrowser.closest('.browserStack'); const clips = {};
        const clipAt = () => { const v = getComputedStyle(stack).clipPath;
          const m = /inset\\(([^)]*?)(?:\\s+round\\s+([\\d.]+)px)?\\)/.exec(v); if (!m) return {v};
          const [t, r = t, b = t, l = r] = m[1].trim().split(/\\s+/).map(parseFloat);
          const f = stack.getBoundingClientRect().width / stack.offsetWidth;
          return {w: Math.round((stack.offsetWidth - l - r) * f), h: Math.round((stack.offsetHeight - t - b) * f), radius: Math.round((+m[2] || 0) * f)}; };
        for (const t of [0, 100, 130, 150, 170, 190, 210, 230, 250, 280, 300, 319]) {
          anims.forEach(a => { a.currentTime = t; });
          frames.push([t, +(+getComputedStyle(wrapper).opacity).toFixed(2), ghost ? +(+getComputedStyle(ghost).opacity).toFixed(2) : -1]);
          if (t === 0 || t === 230 || t === 319) clips[t] = clipAt();
          if (t === 230 && ghost) { const g = ghost.getBoundingClientRect(), wr = wrapper.getBoundingClientRect();
            clips.ride = {size: Math.round(g.width), off: Math.round(Math.hypot(g.left + g.width / 2 - (wr.left + wr.width / 2), g.top + g.height / 2 - (wr.top + wr.height / 2)))}; }
        }
        const end = wrapper.getBoundingClientRect(); const ghostRect = ghost?.getBoundingClientRect();
        anims.forEach(a => a.play()); await until(() => !T.api().busy); await sleep(30);
        const ok = p.hidden;
        const b = T.bubbles()[0];
        const br = b?.getBoundingClientRect();
        const behind = getComputedStyle(h.linkedBrowser.closest('.browserSidebarContainer'));
        const anim = {count: anims.length, frames, sameBubble: T.bubbles()[0] === ghost,
                      ghostMoved: ghostRect && br && Math.round(Math.abs(ghostRect.left - br.left) + Math.abs(ghostRect.top - br.top)), dx: br && Math.round(end.left + end.width / 2 - (br.left + br.width / 2)),
                      dy: br && Math.round(end.top + end.height / 2 - (br.top + br.height / 2)), endWidth: Math.round(end.width),
                      behindAfter: [behind.opacity, behind.transform], left: wrapper.getAnimations().length, clips,
                      clipAfter: getComputedStyle(stack).clipPath,
                      corner: b && getComputedStyle(b).getPropertyValue('corner-top-left-shape'),
                      plainCorner: getComputedStyle(T.layer()).getPropertyValue('corner-top-left-shape')};
        return {ok, selectedHome: gBrowser.selectedTab === h, hidden: p.hidden, sidebar: T.inSidebar(p),
                visibleTabs: gBrowser.visibleTabs.includes(p), count: T.bubbles().length, visible: T.visible(),
                loading: b?.hasAttribute('loading'), hit: !!b && T.hit(b), css: {layer: getComputedStyle(T.layer()).position, inContent: !!T.layer().closest('#tabbrowser-tabbox'),
                  underUI: (() => { const a = T.layer().closest('#tabbrowser-tabbox'); const t = document.getElementById('navigator-toolbox');
                    return !!a && !!t && a.closest('#browser') === t.closest('#browser'); })(), tab: getComputedStyle(p).display, round: b && getComputedStyle(b).borderTopLeftRadius, icon: getComputedStyle(document.querySelector('.glance-bubbles-minimise') || document.documentElement).listStyleImage}, glanceLeft: document.querySelectorAll('.zen-glance-overlay').length, anim};''',
           BASE + '/home-a', BASE + '/slow-a?ms=2500')
    check('Minimise hides the page and shows one bubble on its tab',
          r['ok'] and r['selectedHome'] and r['hidden'] and not r['sidebar'] and not r['visibleTabs']
          and r['count'] == 1 and r['visible'] and r['hit'] and r['glanceLeft'] == 0, r)
    a = r['anim']
    check('Minimise animates the Glance into the spot where its bubble appears',
          a['count'] >= 2 and abs(a['dx']) <= 2 and abs(a['dy']) <= 2 and a['endWidth'] <= 70, a)
    fr = a['frames']
    c = a['clips']
    check('the Glance rounds into a circle the size of its bubble as it shrinks',
          c['0'].get('w', 0) > 300 and c['0'].get('radius', 99) < 20 and c['230'].get('w') is not None
          and abs(c['230']['w'] - c['230']['h']) <= 1 and 2 * c['230']['radius'] >= c['230']['w'] - 1
          and 43 <= c['319'].get('w', 0) <= 45 and 43 <= c['319'].get('h', 0) <= 45 and 21 <= c['319'].get('radius', 0) <= 23
          and a['clipAfter'] == 'none', a)
    check('the bubble fades in riding on the shrinking Glance: same centre, same size as its circle',
          c.get('ride') and c['ride']['off'] <= 2 and abs(c['ride']['size'] - c['230'].get('w', 0)) <= 2, c)
    check('the bubble fades in while the Glance lands, with no gap between them',
          a['sameBubble'] and a['ghostMoved'] is not None and a['ghostMoved'] <= 1 and fr[0][2] == 0 and fr[-1][2] >= 0.95
          and all(max(w, b) >= 0.9 for _, w, b in fr), fr)
    check('the page behind is fully back after Minimise, and no animation is left running',
          a['behindAfter'] == ['1', 'none'] and a['left'] == 0, a)
    check('the bubble is round even where Zen makes corners squircles',
          a['corner'] in ('round', 'superellipse(1)') and a['plainCorner'] not in ('round', 'superellipse(1)'), a)
    check('the stylesheet applies and bubbles live inside the content area, under Zen\'s own UI',
          r['css']['layer'] == 'absolute' and r['css']['inContent'] and r['css']['underUI'] and r['css']['tab'] == 'none'
          and r['css']['round'] == '50%', r['css'])
    check('the bubble shows a loading ring while the page loads', r['loading'], r)

    # The × sits half outside the circle. Reaching that corner must count as hovering the
    # bubble, and the × must be there at once (no fade-in), ready to click.
    r = js('''const b = T.bubbles()[0]; const x = b.querySelector('.glance-bubble-close'); const xr = x.getBoundingClientRect();
        // A point on the × that lies outside the bubble's circle (towards the corner).
        const cx = xr.left + xr.width * 0.8, cy = xr.top + xr.height * 0.2;
        const r0 = b.getBoundingClientRect(); const [bx, by] = T.center(b);
        const outside = Math.hypot(cx - bx, cy - by) > r0.width / 2;
        const corner = document.elementFromPoint(cx, cy) === b;
        InspectorUtils.addPseudoClassLock(b, ':hover');
        const op = getComputedStyle(x).opacity, hit = document.elementFromPoint(cx, cy) === x;
        InspectorUtils.removePseudoClassLock(b, ':hover');
        const cs = getComputedStyle(b);
        return {outside, corner, op, hit, border: cs.borderTopWidth, shadow: cs.boxShadow, width: Math.round(r0.width)};''')
    check('pointing at the corner where the × sits shows it at once, ready to click',
          r['outside'] and r['corner'] and r['op'] == '1' and r['hit'], r)
    check('the bubble has a two-tone outline and is exactly the chosen size',
          r['border'] == '2px' and ' 0px 0px 0px 1.5px' in r['shadow'] and r['width'] == 44, r)

    r = js('''const p = window.__p; const loaded = await until(() => !p.hasAttribute('busy'), 10000);
        await sleep(100); const b = T.bubbles()[0];
        return {loaded, loading: b.hasAttribute('loading'), ready: b.hasAttribute('ready'), title: b.getAttribute('title')};''')
    check('the page keeps loading while minimised; ring stops and the bubble pulses',
          r['loaded'] and not r['loading'] and r['ready'] and r['title'] == '/slow-a', r)

    # Bubbles belong to their tab.
    r = js('''const other = await T.home(arguments[0]); const away = T.visible();
        gBrowser.selectedTab = window.__h; await sleep(200); const back = T.visible();
        window.__other = other; return {away, back};''', BASE + '/other')
    check('bubbles hide on other tabs and come back on their own tab', not r['away'] and r['back'], r)

    # A second bubble on the same tab.
    r = js('''const p2 = await T.glance(arguments[0]); window.__p2 = p2; await T.clickMinimise(); await sleep(200);
        const [a, b] = T.bubbles().map(x => x.getBoundingClientRect());
        return {count: T.bubbles().length, hidden: p2.hidden, firstStill: window.__p.hidden,
                overlap: !!b && Math.abs(a.left - b.left) < a.width && Math.abs(a.top - b.top) < a.height};''', BASE + '/second')
    check('a new Glance opens on the same tab and minimises into a second bubble beside the first',
          r['count'] == 2 and r['hidden'] and r['firstStill'] and not r['overlap'], r)

    # Tile a window, then maximise it again. Temporary spacing must not replace saved positions.
    r = js('''const [w, h] = [outerWidth, outerHeight];
        const saved = () => T.bubbles().map(b => SessionStore.getCustomTabValue(b._page, 'glance-bubbles-position'));
        const tops = () => T.bubbles().map(b => b.getBoundingClientRect().top);
        const before = tops(), original = saved();
        window.resizeTo(w, 480); await sleep(600);
        const [a, b] = tops(), short = innerHeight, same = JSON.stringify(original) === JSON.stringify(saved());
        window.resizeTo(w, h); await sleep(600);
        return {short, tall: innerHeight, gap: Math.abs(a - b) - 44, same,
                back: tops().every((y, i) => Math.abs(y - before[i]) <= 1)};''')
    check('a shorter window separates bubbles and restoring it brings back their saved positions',
          r['short'] < r['tall'] and r['gap'] >= 0 and r['same'] and r['back'], r)

    # The size slider writes glance.bubbles.bubble-size; open bubbles follow at once, and
    # bubbles that the bigger size makes overlap move apart.
    r = js('''const P = Services.prefs; P.setIntPref('glance.bubbles.bubble-size', 80); await sleep(150);
        const bs = T.bubbles(); const rs = bs.map(b => b.getBoundingClientRect());
        const out = {big: rs.map(r => Math.round(r.width)), gap: Math.round(Math.abs(rs[0].top - rs[1].top) - rs[0].height),
                     close: Math.round(bs[0].querySelector('.glance-bubble-close').getBoundingClientRect().width)};
        P.setIntPref('glance.bubbles.bubble-size', 44); await sleep(150);
        out.small = T.bubbles().map(b => Math.round(b.getBoundingClientRect().width)); return out;''')
    check('changing the size resizes open bubbles at once and moves overlapping ones apart',
          r['big'] == [80, 80] and 0 <= r['gap'] <= 16 and r['close'] == 24 and r['small'] == [44, 44], r)

    # Drag moves one bubble on its own and snaps it to a side; its position is saved.
    r = js('''const before = Services.prefs.getStringPref('glance.bubbles.position', '');
        const [b, other] = T.bubbles(); const [x0] = T.center(b); const o0 = T.center(other);
        const panel = document.getElementById('tabbrowser-tabpanels').getBoundingClientRect();
        // Dragged to the other half of the page from where it started, 60 px short of that edge.
        const toRight = x0 < panel.left + panel.width / 2;
        await T.drag(b, (toRight ? panel.right - 60 : panel.left + 60) - x0, 120); await sleep(150);
        const after = Services.prefs.getStringPref('glance.bubbles.position', '');
        const [x1] = T.center(b); const o1 = T.center(other); const br = b.getBoundingClientRect();
        return {before, after, toRight, moved: Math.abs(x1 - x0) > 100, snapped: Math.round(toRight ? panel.right - br.right : br.left - panel.left),
                otherStayed: Math.abs(o1[0] - o0[0]) + Math.abs(o1[1] - o0[1]) < 1,
                saved: SessionStore.getCustomTabValue(b._page, 'glance-bubbles-position'),
                count: T.bubbles().length, stillHidden: window.__p.hidden};''')
    side = '1,' if r['toRight'] else '0,'
    check('dragging moves only that bubble, snaps it to a side and saves its position (no restore)',
          r['after'] and r['after'] != r['before'] and r['after'].startswith(side) and r['moved'] and r['snapped'] == 12
          and r['otherStayed'] and (r['saved'] or '').startswith(side) and r['count'] == 2 and r['stillHidden'], r)

    # Click restores as a normal Glance.
    r = js('''const b = T.bubbles().find(x => x._page === window.__p); await T.click(b);
        await until(() => window.__p.hasAttribute('zen-glance-tab') && !G._animating && !G.animatingOpen);
        const p = window.__p; const wrap = p.linkedBrowser.closest('.browserContainer');
        return {glance: p.hasAttribute('zen-glance-tab'), selected: gBrowser.selectedTab === p,
                parent: G.getTabOrGlanceParent(p) === window.__h, buttons: !!wrap.querySelector('.zen-glance-sidebar-split'),
                min: !!wrap.querySelector('.glance-bubbles-minimise'), count: T.bubbles().length, layerVisible: T.visible()};''')
    check('clicking a bubble reopens the page as a normal Glance on its tab',
          r['glance'] and r['selected'] and r['parent'] and r['buttons'] and r['min'] and r['count'] == 1, r)

    # Clicking another bubble while a Glance is open swaps them.
    r = js('''const b = T.bubbles()[0], [x, y] = T.center(b); await T.click(b);
        await until(() => window.__p2.hasAttribute('zen-glance-tab') && !G._animating && !G.animatingOpen);
        const [u, v] = T.center(T.bubbles()[0]);
        return {p2glance: window.__p2.hasAttribute('zen-glance-tab'), p1hidden: window.__p.hidden,
                offset: Math.hypot(u - x, v - y), count: T.bubbles().length, p1bubble: T.bubbles()[0]?._page === window.__p};''')
    check('clicking a bubble while a Glance is open swaps them',
          r['p2glance'] and r['p1hidden'] and r['count'] == 1 and r['p1bubble'], r)
    check('the replacement lands where you clicked after dragging another bubble', r['offset'] <= 2, r)

    # Expand still works on a restored Glance.
    r = js('''await G.fullyOpenGlance(); await until(() => !G.animatingFullOpen); await sleep(300); const p = window.__p2;
        return {normal: !p.hasAttribute('zen-glance-tab') && !p.hidden && gBrowser.selectedTab === p, inSidebar: T.inSidebar(p),
                siblingHidden: window.__p.hidden && !T.visible() && !T.bubbles().length};''')
    check('Expand on a restored Glance makes a normal visible tab', r['normal'] and r['inSidebar'], r)
    check('Expand leaves the other bubbles on the original tab', r['siblingHidden'], r)

    # Close button removes the page.
    r = js('''gBrowser.selectedTab = window.__h; await sleep(200); const b = T.bubbles()[0]; const p = b._page;
        const x = b.querySelector('.glance-bubble-close'); const [cx, cy] = T.center(x);
        // Hidden, it can't be hit (a tap on the bubble's corner restores instead of closing).
        const hiddenHit = document.elementFromPoint(cx, cy) === x;
        T.mouse('pointerdown', cx, cy, x); await sleep(100); const afterDown = p.isConnected;
        x.click(); await until(() => !p.isConnected);
        return {hiddenHit, afterDown, gone: !p.isConnected, count: T.bubbles().length, visible: T.visible()};''')
    check('the bubble close button closes the page on click, and only when shown',
          not r['hiddenHit'] and r['afterDown'] and r['gone'] and r['count'] == 0 and not r['visible'], r)

    # Open as tab (right-click menu action).
    r = js('''const p = await T.glance(arguments[0]); await T.clickMinimise(); await sleep(150);
        T.api().openAsTab(p); await sleep(200);
        return {selected: gBrowser.selectedTab === p, visible: !p.hidden && T.inSidebar(p), next: gBrowser.tabs.indexOf(p) === gBrowser.tabs.indexOf(window.__h) + 1,
                count: T.bubbles().length, saved: SessionStore.getCustomTabValue(p, 'glance-bubbles-page-of')};''', BASE + '/as-tab')
    check('"Open as tab" turns the page into a normal tab next to its tab',
          r['selected'] and r['visible'] and r['next'] and r['count'] == 0 and not r['saved'], r)

    # Right-click opens the menu.
    r = js('''gBrowser.selectedTab = window.__h; await sleep(100); const p = await T.glance(arguments[0]); await T.clickMinimise(); await sleep(150);
        const b = T.bubbles()[0]; const [x, y] = T.center(b);
        const shown = new Promise(res => document.addEventListener('popupshown', e => res(e.target.id), {once: true}));
        T.mouse('contextmenu', x, y, null, 2);
        const id = await Promise.race([shown, sleep(2000).then(() => null)]);
        const menu = document.getElementById('glance-bubbles-menu');
        const items = [...menu.children].map(i => i.label);
        // Context Menu Editor can put one row inside a submenu. Moving back
        // to the main menu must leave the other actions on this bubble usable.
        const row = document.createXULElement('menu'), child = document.createXULElement('menupopup');
        row.setAttribute('label', 'More');
        row.append(child);
        menu.append(row);
        const tab = menu.querySelector('[data-action="tab"]');
        child.append(tab);
        row.openMenu(true);
        const opened = await until(() => child.state === 'open');
        row.openMenu(false);
        const shut = await until(() => child.state === 'closed');
        await sleep(100);
        const stayedOpen = menu.state === 'open';
        menu.querySelector('[data-action="close"]').doCommand();
        menu.hidePopup();
        menu.insertBefore(tab, menu.querySelector('[data-action="close"]'));
        row.remove();
        await until(() => !p.isConnected, 2500);
        return {id, items, opened, shut, stayedOpen, closed: !p.isConnected};''', BASE + '/menu')
    check('right-clicking a bubble opens its menu', r['id'] == 'glance-bubbles-menu' and len(r['items']) == 3, r)

    check('leaving a submenu keeps Close page working on that bubble',
          r['opened'] and r['shut'] and r['stayedOpen'] and r['closed'], r)

    # A page that listens for "leave page?" but would not ask (you never interacted with
    # it) closes straight from its bubble, without opening as a Glance first.
    r = js('''const p = await T.glance(arguments[0]); await T.clickMinimise(); await sleep(150);
        let shown = false; const onSelect = () => { if (gBrowser.selectedTab === p) shown = true; };
        gBrowser.tabContainer.addEventListener('TabSelect', onSelect);
        const has = p.linkedBrowser.hasBeforeUnload; T.bubbles().find(b => b._page === p).querySelector('.glance-bubble-close').click();
        await until(() => !p.isConnected, 5000); gBrowser.tabContainer.removeEventListener('TabSelect', onSelect);
        return {has, gone: !p.isConnected, shown, glance: p.hasAttribute('zen-glance-tab')};''', BASE + '/unload?unload=1')
    check('a page that would not ask "leave page?" closes straight from its bubble',
          r['has'] and r['gone'] and not r['shown'] and not r['glance'], r)

    # A page that would ask. First fail the permission query, then cancel, then choose Leave.
    nav = js('''const p = await T.glance(arguments[0]); window.__ask = p;
        const {NavigableManager} = ChromeUtils.importESModule('chrome://remote/content/shared/NavigableManager.sys.mjs');
        return NavigableManager.getIdForBrowser(p.linkedBrowser);''', BASE + '/ask?unload=1')
    original = z.m.command('WebDriver:GetWindowHandle')['value']
    z.m.command('WebDriver:SwitchToWindow', {'handle': nav, 'focus': False})
    z.m.command('Marionette:SetContext', {'value': 'content'})
    z.m.command('WebDriver:PerformActions', {'actions': [{'type': 'pointer', 'id': 'gb', 'parameters': {'pointerType': 'mouse'},
        'actions': [{'type': 'pointerMove', 'x': 40, 'y': 40, 'origin': 'viewport'}, {'type': 'pointerDown', 'button': 0},
                    {'type': 'pointerUp', 'button': 0}]}]})
    z.m.command('WebDriver:ReleaseActions')
    active = z.m.command('WebDriver:ExecuteScript', {'script': 'return navigator.userActivation.hasBeenActive', 'args': []})['value']
    z.m.command('WebDriver:SwitchToWindow', {'handle': original, 'focus': False})
    r = js('''const p = window.__ask; await T.clickMinimise(); await sleep(150);
        const key = 'glance.bubbles.open-mode';
        Services.prefs.setStringPref(key, 'replace');
        const newer = await G.openGlance({url:arguments[0], triggeringPrincipal:Services.scriptSecurityManager.getSystemPrincipal()});
        await sleep(500);
        const accessible = [newer, p].every(page => T.bubbles().some(b => b._page === page && T.hit(b)));
        Services.prefs.clearUserPref(key);
        await T.api().closePage(newer);
        const browser = p.linkedBrowser, original = Object.getOwnPropertyDescriptor(browser, 'asyncPermitUnload');
        let calls = 0;
        try {
          Object.defineProperty(browser, 'asyncPermitUnload', {configurable: true, value: async () => {
            calls++; throw new Error('Simulated permission query failure');
          }});
          await T.api().closePage(p);
        } finally {
          if (original) Object.defineProperty(browser, 'asyncPermitUnload', original);
          else delete browser.asyncPermitUnload;
        }
        const kept = p.isConnected && p.hidden && T.bubbles().some(b => b._page === p);
        const dialogs = [];
        const observer = subject => {
          const action = dialogs.length ? 'accept' : 'cancel';
          dialogs.push(gBrowser.selectedTab === p && p.hasAttribute('zen-glance-tab'));
          // Answer at once: Marionette accepts every "Leave page?" question by itself a moment later.
          subject.setTimeout(() => subject.document.querySelector('dialog').getButton(action).click(), 20);
        };
        const click = () => T.bubbles().find(b => b._page === p)?.querySelector('.glance-bubble-close').click();
        Services.obs.addObserver(observer, 'common-dialog-loaded');
        let cancelled = false;
        try {
          if (kept) {
            click(); await until(() => dialogs.length); await sleep(400);
            cancelled = p.isConnected && !p.hidden && p.hasAttribute('zen-glance-tab') && gBrowser.selectedTab === p;
            if (cancelled) {
              await T.clickMinimise(); await sleep(150); click(); await until(() => !p.isConnected);
            }
          }
        } finally { Services.obs.removeObserver(observer, 'common-dialog-loaded'); }
        return {accessible, calls, kept, cancelled, dialogs, gone: !p.isConnected};''', BASE + '/newer')
    check('replace keeps both bubbles reachable when the old page would ask before leaving', active and r['accessible'], r)
    check('a failed permission check keeps the bubble and a retry lets you cancel',
          active and r['calls'] == 1 and r['kept'] and r['cancelled'], r)
    check('a page that would ask "leave page?" is shown as a Glance, asks, and closes on "Leave"',
          active and r['dialogs'] == [True, True] and r['gone'], {'active': active, **r})

    # Closing the home tab closes its bubbles.
    r = js('''const h = await T.home(arguments[0]); const p = await T.glance(arguments[1]); await T.clickMinimise(); await sleep(150);
        gBrowser.removeTab(h); await until(() => !p.isConnected); await sleep(100);
        return {pageGone: !p.isConnected, linked: T.api().pages.some(([pg, hm]) => pg === p || hm === h),
                bubble: T.bubbles().some(b => b._page === p)};''', BASE + '/home-b', BASE + '/b-page')
    check('closing a tab closes its minimised pages, like a normal Glance',
          r['pageGone'] and not r['linked'] and not r['bubble'], r)

    # Space switching keeps pages hidden.
    r = js('''const h = await T.home(arguments[0]); const p = await T.glance(arguments[1]); await T.clickMinimise(); await sleep(150);
        const first = gZenWorkspaces.activeWorkspace; const ws = await gZenWorkspaces.createAndSaveWorkspace('Bubbles test'); await sleep(400);
        await gZenWorkspaces.changeWorkspace(ws); await sleep(600); const inOther = {hidden: p.hidden, layer: T.visible()};
        await gZenWorkspaces.changeWorkspace(gZenWorkspaces.getWorkspaces().find(w => w.uuid === first)); await sleep(600);
        gBrowser.selectedTab = h; await sleep(200);
        window.__h = h; window.__p = p;
        return {inOther, back: {hidden: p.hidden, layer: T.visible(), count: T.bubbles().length}};''', BASE + '/home-c', BASE + '/c-page')
    check('switching Spaces keeps the page hidden; its bubble returns with its tab',
          r['inOther']['hidden'] and not r['inOther']['layer'] and r['back']['hidden'] and r['back']['layer'], r)

    # Double load (Sine #790) replaces the old copy and keeps the bubbles.
    r = js('''Services.scriptloader.loadSubScriptWithOptions('chrome://sine/content/glance-bubbles/glance-bubbles.uc.js', {target: window, ignoreCache: true});
        await sleep(300);
        return {layers: document.querySelectorAll('#glance-bubbles-layer').length, count: T.bubbles().length, hidden: window.__p.hidden,
                buttons: document.getElementById('zen-glance-sidebar-template').content.querySelectorAll('.glance-bubbles-minimise').length};''')
    check('loading the script twice keeps one copy and the bubbles',
          r['layers'] == 1 and r['count'] == 1 and r['hidden'] and r['buttons'] == 1, r)

    # 0.1.4 and earlier had a Small/Medium/Large menu: its choice carries over, once.
    r = js('''const P = Services.prefs; P.setStringPref('glance.bubbles.size', 'large'); P.clearUserPref('glance.bubbles.bubble-size');
        Services.scriptloader.loadSubScriptWithOptions('chrome://sine/content/glance-bubbles/glance-bubbles.uc.js', {target: window, ignoreCache: true});
        await sleep(300);
        const out = {size: P.getIntPref('glance.bubbles.bubble-size', 0), old: P.prefHasUserValue('glance.bubbles.size'),
                     width: T.bubbles()[0] && Math.round(T.bubbles()[0].getBoundingClientRect().width)};
        P.setIntPref('glance.bubbles.bubble-size', 44); await sleep(150); return out;''')
    check('a size chosen in the old Small/Medium/Large menu carries over once',
          r['size'] == 56 and not r['old'] and r['width'] == 56, r)

    # Sine rebuilds every mod (an update, or turning any mod on or off) by unloading and
    # reloading scripts. The bubbles must survive that without the page ever showing.
    r = js('''const p = window.__p; let shows = 0; const onShow = e => { if (e.target === p) shows++; };
        gBrowser.tabContainer.addEventListener('TabShow', onShow);
        const id = SessionStore.getCustomTabValue(p, 'glance-bubbles-page-of'); const oldApi = T.api();
        await SineAPI.manager.rebuildMods(); await sleep(4000);
        gBrowser.tabContainer.removeEventListener('TabShow', onShow);
        return {shows, hidden: p.hidden, count: T.bubbles().length, newCopy: !!T.api() && T.api() !== oldApi,
                sameId: SessionStore.getCustomTabValue(p, 'glance-bubbles-page-of') === id,
                layers: document.querySelectorAll('#glance-bubbles-layer').length};''')
    check('a Sine rebuild of all mods keeps the bubbles, and the page never shows',
          r['shows'] == 0 and r['hidden'] and r['count'] == 1 and r['newCopy'] and r['sameId'] and r['layers'] == 1, r)

    # Turning the mod off in Sine brings every page back as a normal tab next to its tab.
    # First open and close a settings page: its own "beforeunload" must not make the mod
    # think the window is closing.
    r = js('''const toggle = async () => SineAPI.manager.toggleTheme(await SineAPI.utils.getMods(), 'glance-bubbles');
        const prefsTab = gBrowser.addTab('about:preferences', {triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()});
        gBrowser.selectedTab = prefsTab; await until(() => prefsTab.linkedBrowser.contentDocument?.readyState === 'complete'); await sleep(300);
        gBrowser.removeTab(prefsTab); await sleep(300); gBrowser.selectedTab = window.__h; await sleep(200);
        await toggle(); await sleep(500); const soon = {hidden: window.__p.hidden, api: !!T.api()};
        await until(() => !window.__p.hidden, 6000); await sleep(200);
        const off = {hidden: window.__p.hidden, layer: !!T.layer(), api: !!T.api(),
                     next: gBrowser.tabs.indexOf(window.__p) === gBrowser.tabs.indexOf(window.__h) + 1,
                     buttons: document.querySelectorAll('.glance-bubbles-minimise').length +
                              document.getElementById('zen-glance-sidebar-template').content.querySelectorAll('.glance-bubbles-minimise').length,
                     saved: SessionStore.getCustomTabValue(window.__p, 'glance-bubbles-page-of') + SessionStore.getCustomTabValue(window.__h, 'glance-bubbles-home-id')};
        await toggle(); await sleep(1500);
        return {soon, off, on: {api: !!T.api(), hidden: window.__p.hidden, count: T.bubbles().length}};''')
    check('turning the mod off in Sine un-hides every page next to its tab and removes the UI',
          not r['soon']['api'] and not r['off']['hidden'] and not r['off']['layer'] and not r['off']['api']
          and r['off']['next'] and r['off']['buttons'] == 0 and not r['off']['saved'], r)
    check('turning it back on leaves those pages as normal tabs', r['on']['api'] and not r['on']['hidden'] and r['on']['count'] == 0, r)

    # Stale links: a reopened closed page must not be hidden again after a restart.
    r = js('''const h = await T.home(arguments[0]); const p = await T.glance(arguments[1]); await T.clickMinimise(); await sleep(150);
        gBrowser.removeTab(h); await until(() => !p.isConnected); await sleep(300);
        SessionStore.undoCloseTab(window, 0); await sleep(300); SessionStore.undoCloseTab(window, 0); await sleep(1500);
        const tabs = [...gBrowser.tabs].filter(t => /\\/(home-d|d-page)$/.test(t.linkedBrowser.currentURI.spec));
        return {n: tabs.length, saved: tabs.map(t => SessionStore.getCustomTabValue(t, 'glance-bubbles-page-of') + SessionStore.getCustomTabValue(t, 'glance-bubbles-home-id'))};''',
           BASE + '/home-d', BASE + '/d-page')
    check('reopened closed tabs carry no old bubble links', r['n'] == 2 and not any(r['saved']), r)

    # During the Minimise animation, a click on the page behind and Zen's close command
    # must not close the page (Zen ignores its own animation guard for both).
    r = js('''const h = await T.home(arguments[0]); const p = await T.glance(arguments[1]);
        const before = new Set(document.getAnimations()); T.button().doCommand(); await sleep(0);
        const anims = document.getAnimations().filter(a => !before.has(a)); anims.forEach(a => { a.pause(); a.currentTime = 150; });
        const panel = document.getElementById('tabbrowser-tabpanels').getBoundingClientRect();
        const at = document.elementFromPoint(panel.left + 30, panel.top + panel.height - 30);
        at.dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true, clientX: panel.left + 30, clientY: panel.top + panel.height - 30}));
        const cmd = document.getElementById('cmd_zenGlanceClose'); cmd?.doCommand();
        await sleep(100); anims.forEach(a => a.play()); await until(() => !T.api().busy); await sleep(100);
        return {hitOverlay: at === G.overlay, cmd: !!cmd, alive: p.isConnected, hidden: p.hidden,
                bubble: T.bubbles().some(b => b._page === p)};''', BASE + '/home-f', BASE + '/f-page')
    check('a click on the page behind or Zen\'s close shortcut during Minimise doesn\'t close the page',
          not r['hitOverlay'] and r['cmd'] and r['alive'] and r['hidden'] and r['bubble'], r)

    # A click beside an open Glance (on the dimmed tab behind it) minimises it; with the
    # setting off, Zen closes it as before.
    r = js('''const P = Services.prefs; const h = await T.home(arguments[0]); const p = await T.glance(arguments[1]);
        const panel = document.getElementById('tabbrowser-tabpanels').getBoundingClientRect();
        const x = panel.left + 30, y = panel.top + panel.height - 30;
        const clickBeside = () => { const at = document.elementFromPoint(x, y);
          at.dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true, clientX: x, clientY: y})); return at === G.overlay; };
        const hit = clickBeside(); await sleep(0); await until(() => !T.api().busy); await sleep(100);
        const on = {hit, alive: p.isConnected, hidden: p.hidden, bubble: T.bubbles().some(b => b._page === p), home: gBrowser.selectedTab === h};
        if (!on.bubble) { await until(() => !G._animating && !G.animatingOpen); if (p.isConnected) gBrowser.removeTab(p, {skipPermitUnload: true});
          gBrowser.removeTab(h); await sleep(300); return {on, off: {}}; }
        P.setBoolPref('glance.bubbles.click-outside', false);
        await T.click(T.bubbles().find(b => b._page === p));
        await until(() => p.hasAttribute('zen-glance-tab') && !G._animating && !G.animatingOpen); await sleep(300);
        const hit2 = clickBeside(); await until(() => !p.isConnected, 4000);
        const off = {hit: hit2, closed: !p.isConnected};
        P.setBoolPref('glance.bubbles.click-outside', true); gBrowser.removeTab(h); await sleep(200);
        return {on, off};''', BASE + '/home-beside', BASE + '/beside-page')
    check('a click beside a Glance minimises it to a bubble',
          r['on']['hit'] and r['on']['alive'] and r['on']['hidden'] and r['on']['bubble'] and r['on']['home'], r)
    check('with that setting off, a click beside a Glance closes it, as in Zen', r['off'].get('hit') and r['off'].get('closed'), r)

    # A page that finishes loading during the animation: its bubble shows that afterwards.
    r = js('''const p = await T.glance(arguments[0], false);
        const before = new Set(document.getAnimations()); T.button().doCommand(); await sleep(0);
        const anims = document.getAnimations().filter(a => !before.has(a)); anims.forEach(a => a.pause());
        const wasLoading = T.bubbles().find(b => b._page === p)?.hasAttribute('loading');
        await until(() => !p.hasAttribute('busy'), 8000); await sleep(100);
        anims.forEach(a => a.play()); await until(() => !T.api().busy); await sleep(50);
        const b = T.bubbles().find(x => x._page === p);
        return {wasLoading, loading: b?.hasAttribute('loading'), ready: b?.hasAttribute('ready')};''', BASE + '/g-page?ms=800')
    check('a page that finishes loading mid-animation shows as loaded (and pulses)',
          r['wasLoading'] and r['loading'] is False and r['ready'], r)

    # Closing a tab whose minimised page listens for "leave page?" but wouldn't ask.
    r = js('''const h = await T.home(arguments[0]); const p = await T.glance(arguments[1]); await T.clickMinimise(); await sleep(150);
        const has = p.linkedBrowser.hasBeforeUnload; gBrowser.removeTab(h); await until(() => !p.isConnected, 5000);
        return {has, gone: !p.isConnected};''', BASE + '/home-g', BASE + '/g2?unload=1')
    check('closing a tab also closes its minimised page that wouldn\'t ask "leave page?"', r['has'] and r['gone'], r)

    # Moving a tab to another window keeps its minimised pages, as normal tabs here.
    r = js('''const h = await T.home(arguments[0]); const p = await T.glance(arguments[1]); await T.clickMinimise(); await sleep(150);
        const w = gBrowser.replaceTabWithWindow(h); await new Promise(res => w.addEventListener('load', res, {once: true})); await sleep(1500);
        const out = {alive: p.isConnected, hidden: p.hidden, linked: T.api().pages.some(([pg]) => pg === p),
                     saved: SessionStore.getCustomTabValue(p, 'glance-bubbles-page-of')};
        w.close(); await sleep(500); return out;''', BASE + '/home-e', BASE + '/e-page')
    check('moving a tab to another window turns its minimised pages into normal tabs, not closed',
          r['alive'] and not r['hidden'] and not r['linked'] and not r['saved'], r)

    # "Animations" off in the settings (for slower computers): Minimise still works but
    # nothing moves, and the bubbles keep still; turning it on again restores motion.
    r = js('''const P = Services.prefs; P.setBoolPref('glance.bubbles.animations', false); await sleep(50);
        const h = await T.home(arguments[0]); const p = await T.glance(arguments[1], false);
        const w = G.browserWrapper, behind = h.linkedBrowser.closest('.browserSidebarContainer');
        const ours = a => { const t = a.effect?.target; return !!t && (w.contains(t) || t === behind || !!T.layer()?.contains(t)); };
        const before = new Set(document.getAnimations()); T.button().doCommand(); await sleep(0);
        const started = document.getAnimations().filter(a => !before.has(a) && ours(a)).length;
        await until(() => !T.api().busy); await sleep(50);
        const b = T.bubbles().find(x => x._page === p); const ring = b?.querySelector('.glance-bubble-ring');
        const out = {started, hidden: p.hidden, bubble: !!b, loading: b?.hasAttribute('loading'), noMotion: T.layer().hasAttribute('no-motion'),
                     ring: ring && getComputedStyle(ring).animationName};
        P.setBoolPref('glance.bubbles.animations', true); await sleep(50);
        out.backOn = !T.layer().hasAttribute('no-motion') && ring && getComputedStyle(ring).animationName;
        await T.api().closePage(p); gBrowser.removeTab(h); await sleep(200);
        return out;''', BASE + '/still-home', BASE + '/still-page?ms=3000')
    check('with Animations off, Minimise works without animating and bubbles keep still',
          r['started'] == 0 and r['hidden'] and r['bubble'] and r['loading'] and r['noMotion'] and r['ring'] == 'none'
          and r['backOn'] == 'glance-bubble-spin', r)

    # Sine's settings for the mod: the number box becomes a slider with a preview; turning
    # the mod off gives the number box back.
    r = js('''const P = Services.prefs; P.setBoolPref('glance.bubbles.animations', false);
        const tab = gBrowser.addTrustedTab('about:preferences'); gBrowser.selectedTab = tab;
        const item = () => tab.linkedBrowser.contentWindow?.document?.querySelector('.sineItem[mod-id="glance-bubbles"]');
        // Wait for Sine to draw the size row too: a click before that finds nothing to turn into a slider.
        const open = async () => { await until(() => item()?.querySelector('.sineItemConfigureButton') && item().querySelector('#glance-bubbles-bubble-size'), 10000);
          item().querySelector('.sineItemConfigureButton').click(); await sleep(300); };
        await until(() => item(), 10000); const w = tab.linkedBrowser.contentWindow; w.gotoPref('paneSineMods'); await open();
        const d = w.document; const row = d.getElementById('glance-bubbles-bubble-size');
        const slider = row?.querySelector('input[type=range]'), box = row?.querySelector('input:not([type=range])');
        const out = {slider: !!slider, start: slider?.value, boxShown: !!box && w.getComputedStyle(box).display !== 'none',
                     label: row?.querySelector('label')?.textContent};
        // Pulse shows only while Animations is on, from the first time the settings are drawn.
        const pulse = () => d.getElementById('glance-bubbles-pulse')?.getBoundingClientRect().height > 0;
        out.pulseOff = pulse(); P.setBoolPref('glance.bubbles.animations', true); await sleep(100); out.pulseOn = pulse();
        if (!slider) return out;
        slider.value = 60; slider.dispatchEvent(new w.Event('input', {bubbles: true})); await sleep(100);
        out.pref = P.getIntPref('glance.bubbles.bubble-size'); out.box = String(box.value);
        out.samples = [...d.querySelectorAll('.glance-bubbles-sample')].map(s => Math.round(s.getBoundingClientRect().width));
        d.querySelector('dialog[open]')?.close();
        const toggle = async () => SineAPI.manager.toggleTheme(await SineAPI.utils.getMods(), 'glance-bubbles');
        await toggle(); await sleep(1500);
        out.offScript = !!w.__glanceBubblesSettings; out.offStyle = !!d.getElementById('glance-bubbles-settings-style');
        await toggle(); await sleep(1500); await open();
        out.onSlider = !!d.getElementById('glance-bubbles-bubble-size')?.querySelector('input[type=range]');
        d.querySelector('dialog[open]')?.close(); gBrowser.removeTab(tab); P.setIntPref('glance.bubbles.bubble-size', 44); await sleep(200);
        return out;''')
    check("the mod's settings show a size slider with a preview that sets the size",
          r['slider'] and r['start'] == '44' and not r['boxShown'] and r['label'] == 'Bubble Size' and r.get('pref') == 60
          and r.get('box') == '60' and r.get('samples') == [60, 60], r)
    check('Pulse When a Page Has Loaded is hidden while Animations is off, from the first time the settings show',
          r.get('pulseOff') is False and r.get('pulseOn') is True, r)
    check('turning the mod off removes the slider; turning it on brings it back',
          r.get('offScript') is False and r.get('offStyle') is False and r.get('onSlider'), r)

    # A Glance opened from a tab in split view (0.1.10): after Minimise both halves of the
    # split show again; Zen 1.25.1b left the page's panel covering them with a blank page.
    # Each half must be selected-visible, drawn and the thing a click at its centre reaches,
    # also after switching to the other half and back.
    r = js('''const a = await T.home(arguments[0]); const b = await T.home(arguments[1]);
        gZenViewSplitter.splitTabs([a, b]); await sleep(1200); gBrowser.selectedTab = a; await sleep(400);
        const p = await T.glance(arguments[2]); await T.clickMinimise(); await sleep(300);
        const panel = t => t.linkedBrowser.closest('.browserSidebarContainer');
        const half = t => { const el = panel(t), cs = getComputedStyle(el), r = el.getBoundingClientRect();
          const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return {width: Math.round(r.width), visible: cs.visibility === 'visible' && cs.display !== 'none' && +cs.opacity > 0.9,
                  active: !!t.linkedBrowser.docShellIsActive, hit: !!at && el.contains(at)}; };
        const ok = h => h.width > 100 && h.visible && h.active && h.hit;
        const state = () => ({selected: gBrowser.selectedTab === a, split: gZenViewSplitter.currentView >= 0,
          pageShown: panel(p).classList.contains('deck-selected'), halves: [a, b].map(half)});
        const inside = () => { const r = a.linkedBrowser.getBoundingClientRect();
          const b = T.bubbles()[0]?.getBoundingClientRect();
          return !!b && b.left >= r.left && b.top >= r.top && b.right <= r.right && b.bottom <= r.bottom; };
        const out = {hidden: p.hidden, bubble: T.bubbles().length, afterMinimise: state(), inside: inside()};
        gBrowser.selectedTab = b; await sleep(500);
        out.otherHalf = {...state(), selected: gBrowser.selectedTab === b, hidden: !T.visible()};
        gBrowser.selectedTab = a; await sleep(500);
        out.back = {...state(), bubble: T.bubbles().length, bubbleHit: !!T.bubbles()[0] && T.hit(T.bubbles()[0]), inside: inside()};
        out.ok = [out.afterMinimise, out.otherHalf, out.back].every(s => s.selected && s.split && !s.pageShown && s.halves.every(ok));
        await T.click(T.bubbles()[0]); await until(() => p.hasAttribute('zen-glance-tab') && !G.animatingOpen); await sleep(300);
        out.restored = p.hasAttribute('zen-glance-tab');
        G.closeGlance({}); await until(() => !p.isConnected); await sleep(300);
        out.splitAfter = gZenViewSplitter.currentView >= 0 && [a, b].map(half).every(ok);
        await T.closeAll(); return out;''',
        BASE + '/split-a', BASE + '/split-b', BASE + '/split-glance')
    check('from a tab in split view, Minimise leaves both halves showing and clickable, also after switching halves',
          r['hidden'] and r['bubble'] == 1 and r['ok'] and r['back']['bubble'] == 1 and r['back']['bubbleHit'], r)
    check('a bubble in split view stays inside its own pane and hides on the other one',
          r['inside'] and r['otherHalf']['hidden'] and r['back']['inside'], r)
    check('in split view, the bubble restores the Glance and the split stays whole after closing it',
          r['restored'] and r['splitAfter'], r)

    # Firefox can refuse to hide a tab (for example when the page starts sharing the screen
    # while the Glance shrinks). Minimise must then keep the page as an ordinary tab: no
    # bubble, no hidden state, no leftover mark, and the page shown.
    r = js('''const h = await T.home(arguments[0]); const p = await T.glance(arguments[1]);
        const hideTab = gBrowser.hideTab;
        gBrowser.hideTab = function (tab, ...rest) { if (tab === p) return; return hideTab.call(this, tab, ...rest); };
        let done;
        try { done = await gGlanceBubbles.minimise(); } finally { gBrowser.hideTab = hideTab; }
        await sleep(300);
        const out = {done, bubbles: T.bubbles().length, hidden: p.hidden, connected: p.isConnected, glance: p.hasAttribute('zen-glance-tab'),
                     mark: p.hasAttribute('glance-bubble'), selected: gBrowser.selectedTab === p, next: gBrowser.tabs.indexOf(p) === gBrowser.tabs.indexOf(h) + 1,
                     shown: p.linkedBrowser.closest('.browserSidebarContainer').classList.contains('deck-selected')};
        gBrowser.removeTab(p); await sleep(200); await T.closeAll(); return out;''', BASE + '/refuse-home', BASE + '/refuse-page')
    check('when Firefox refuses to hide the page, Minimise leaves it as an ordinary tab next to its tab, shown',
          r['done'] is False and r['bubbles'] == 0 and not r['hidden'] and r['connected'] and not r['glance'] and not r['mark']
          and r['selected'] and r['next'] and r['shown'], r)

    # New bubbles never start on the Glance's buttons: with Zen's buttons on the right of the
    # Glance (tab sidebar on the left), a bubble that would start at the right edge starts at
    # the left edge; with the buttons on the left (sidebar on the right), it starts at the
    # right edge as before. Keep saved places, and make room for the buttons in a narrow window.
    r = js('''const P = Services.prefs; P.setStringPref('glance.bubbles.position', '1,0.2');
        const original = [outerWidth, outerHeight]; window.resizeTo(785, 548); await sleep(600);
        const where = p => SessionStore.getCustomTabValue(p, 'glance-bubbles-position');
        const side = () => { const c = G.browserWrapper.querySelector('.zen-glance-sidebar-container').getBoundingClientRect();
          const w = G.browserWrapper.getBoundingClientRect(); return c.left > w.left + w.width / 2 ? 'right' : 'left'; };
        const out = {};
        const h = await T.home(arguments[0]);
        const p1 = await T.glance(arguments[1]); out.buttons1 = side(); await T.clickMinimise(); await sleep(200);
        out.first = where(p1);
        const panel = document.getElementById('tabbrowser-tabpanels').getBoundingClientRect();
        const b1 = T.bubbles().find(b => b._page === p1);
        out.firstOnLeft = b1.getBoundingClientRect().left - panel.left < panel.width / 2;
        // The sidebar moves to the right: Zen moves the Glance's buttons to the left.
        P.setBoolPref('zen.tabs.vertical.right-side', true); await sleep(800);
        const p2 = await T.glance(arguments[2]); out.buttons2 = side(); await T.clickMinimise(); await sleep(200);
        out.second = where(p2); out.firstStayed = where(p1) === out.first;
        // Move the sidebar back while the Glance is already open, then swap.
        const p3 = await T.glance(arguments[3]);
        P.setBoolPref('zen.tabs.vertical.right-side', false); await sleep(800); out.buttons3 = side();
        const buttons = G.browserWrapper.querySelector('.zen-glance-sidebar-container').children;
        out.clear = [...buttons].every(button => T.hit(button)) && T.hit(T.bubbles().find(b => b._page === p2));
        out.kept = where(p2) === out.second;
        await T.click(T.bubbles().find(b => b._page === p2));
        await until(() => p2.hasAttribute('zen-glance-tab') && !G._animating && !G.animatingOpen); await sleep(300);
        out.swap = {open: p2.hasAttribute('zen-glance-tab') && gBrowser.selectedTab === p2, p3hidden: p3.hidden, p3: where(p3),
                    glances: gBrowser.tabs.filter(t => t.hasAttribute('zen-glance-tab') && G.getTabOrGlanceParent(t) === h).length,
                    bubbles: T.bubbles().map(b => b._page === p1 ? 'p1' : b._page === p3 ? 'p3' : '?').sort().join(',')};
        G.closeGlance({}); await sleep(500);
        for (const p of [p1, p3]) await gGlanceBubbles.closePage(p);
        window.resizeTo(...original); P.clearUserPref('glance.bubbles.position'); await T.closeAll(); return out;''',
        BASE + '/side-home', BASE + '/side-1', BASE + '/side-2', BASE + '/side-3')
    check("a new bubble starts on the left edge when the Glance's buttons are on the right",
          r['buttons1'] == 'right' and (r['first'] or '').startswith('0,') and r['firstOnLeft'], r)
    check('with the buttons on the left, a new bubble starts on the right edge; placed bubbles stay',
          r['buttons2'] == 'left' and (r['second'] or '').startswith('1,') and r['firstStayed'], r)
    check('moving the sidebar keeps the buttons clickable without overwriting the saved spot',
          r['clear'] and r['kept'], r)
    check('clicking a bubble with a Glance open swaps them: one Glance, the other a bubble, placed away from the buttons',
          r['buttons3'] == 'right' and r['swap']['open'] and r['swap']['p3hidden'] and (r['swap']['p3'] or '').startswith('0,')
          and r['swap']['glances'] == 1 and r['swap']['bubbles'] == 'p1,p3', r)

    # Where new bubbles start (review of 0.1.12): a free drop just right of the middle starts
    # the next bubble on the left edge, not mirrored into the middle; a drop on the left half
    # is kept. The search for a free spot finds a gap off its usual spacing instead of
    # covering a bubble. A swap puts the minimised Glance in the clicked bubble's place.
    r = js('''const P = Services.prefs;
        const where = p => SessionStore.getCustomTabValue(p, 'glance-bubbles-position');
        const out = {};
        const h = await T.home(arguments[0]);
        P.setBoolPref('glance.bubbles.snap', false);
        P.setStringPref('glance.bubbles.position', '0.51,0.3');
        const p1 = await T.glance(arguments[1]); await T.clickMinimise(); await sleep(200); out.justRight = where(p1);
        P.setStringPref('glance.bubbles.position', '0.3,0.6');
        const p2 = await T.glance(arguments[2]); await T.clickMinimise(); await sleep(200); out.leftHalf = where(p2);
        P.clearUserPref('glance.bubbles.snap');
        for (const p of [p1, p2]) await gGlanceBubbles.closePage(p);
        // Swap in place: the open Glance becomes a bubble where the clicked one was.
        P.setStringPref('glance.bubbles.position', '0,0.3');
        const p3 = await T.glance(arguments[3]); await T.clickMinimise(); await sleep(200); out.clicked = where(p3);
        const p4 = await T.glance(arguments[4]);
        await T.click(T.bubbles().find(b => b._page === p3));
        await until(() => p3.hasAttribute('zen-glance-tab') && !G._animating && !G.animatingOpen); await sleep(300);
        out.swapped = where(p4);
        G.closeGlance({}); await sleep(500);
        await gGlanceBubbles.closePage(p4);
        // 80 px bubbles placed so the only free spot on the left edge is off the usual spacing.
        const [w0, h0] = [outerWidth, outerHeight];
        window.resizeTo(1000, 480); await sleep(900);
        P.setIntPref('glance.bubbles.bubble-size', 80); P.setStringPref('glance.bubbles.position', '0,0.5'); await sleep(200);
        const area = document.getElementById('tabbrowser-tabpanels').getBoundingClientRect(), top0 = area.top + 12;
        const tops = () => T.bubbles().map(b => b.getBoundingClientRect().top - top0);
        const ps = [];
        for (const n of [5, 6, 7]) { ps.push(await T.glance(arguments[n])); await T.clickMinimise(); await sleep(200); }
        const [, b, c] = ps.map(p => T.bubbles().find(x => x._page === p));
        await T.drag(b, 0, 300 - (b.getBoundingClientRect().top - top0)); await sleep(300);
        await T.drag(c, 0, 20 - (c.getBoundingClientRect().top - top0)); await sleep(300);
        P.setStringPref('glance.bubbles.position', '0,0.5');
        ps.push(await T.glance(arguments[8])); await T.clickMinimise(); await sleep(300);
        const t = tops(), last = T.bubbles().findIndex(x => x._page === ps[3]);
        out.tops = t.map(Math.round);
        out.covers = t.some((y, i) => i !== last && Math.abs(y - t[last]) < 79.5);
        for (const p of ps) await gGlanceBubbles.closePage(p);
        P.clearUserPref('glance.bubbles.bubble-size'); P.clearUserPref('glance.bubbles.position');
        window.resizeTo(w0, h0); await sleep(600);
        await T.closeAll(); return out;''',
        *[BASE + f'/start-{i}' for i in range(9)])
    check('a free drop just right of the middle starts the next bubble on the left edge, not in the middle',
          (r['justRight'] or '').startswith('0,'), r)
    check('a free drop on the left half is where the next bubble starts', (r['leftHalf'] or '').startswith('0.3,'), r)
    check('a swap puts the minimised Glance in the clicked bubble\'s place', r['swapped'] == r['clicked'] and r['clicked'], r)
    check('a new bubble finds a free spot off the usual spacing instead of covering another',
          len(r['tops']) == 4 and not r['covers'], r)

    # The loading arc shows on any page (Round 3 and its review): a core line on a wider
    # edge in the bubble's own colour. On a page that keeps loading, in light and dark Zen
    # (waiting until the window's colour scheme really changed), with motion on, with the
    # mod's Animations off and with the system's reduce-motion, and with Zen's accent and a
    # pale one: the arc is fully opaque, and one of its tones contrasts at least 3:1 with
    # each test page. It never reaches more than half the gap between bubbles, hovered or not.
    r = js('''const P = Services.prefs, root = document.documentElement;
        const keep = n => P.prefHasUserValue(n) ? [n, P.getPrefType(n), P.getPrefType(n) === P.PREF_INT ? P.getIntPref(n) : P.getPrefType(n) === P.PREF_BOOL ? P.getBoolPref(n) : P.getStringPref(n)] : [n];
        const saved = ['zen.view.window.scheme', 'zen.theme.accent-color', 'ui.prefersReducedMotion', 'glance.bubbles.animations'].map(keep);
        const h = await T.home(arguments[0]); const p = await T.glance(arguments[1], false); await T.clickMinimise(); await sleep(200);
        const b = T.bubbles().find(x => x._page === p), ring = b.querySelector('.glance-bubble-ring');
        const rgba = css => { const c = InspectorUtils.colorToRGBA(css, document); return c && [c.r, c.g, c.b, c.a]; };
        const read = () => { const rs = getComputedStyle(ring), [edge, arc] = ['.glance-bubble-arc-edge', '.glance-bubble-arc'].map(q => getComputedStyle(ring.querySelector(q)));
          return {loading: b.hasAttribute('loading'), opacity: +rs.opacity * +getComputedStyle(b).opacity, spin: rs.animationName,
                  fill: rgba(getComputedStyle(b).backgroundColor), edge: rgba(edge.stroke), core: rgba(arc.stroke), coreCss: arc.stroke,
                  widths: [parseFloat(edge.strokeWidth), parseFloat(arc.strokeWidth)], dash: [edge.strokeDasharray, arc.strokeDasharray]}; };
        // How far the arc's outer edge reaches beyond the bubble's resting edge (an SVG
        // shape's client rect includes its stroke).
        const reach = () => { const c = ring.querySelector('.glance-bubble-arc-edge').getBoundingClientRect();
          return +(c.width / 2 - b.offsetWidth / 2).toFixed(2); };
        const out = {cases: {}, reach: {}};
        for (const [accent, a] of [['zen', null], ['pale', '#ffe9a8']]) {
          if (a) P.setStringPref('zen.theme.accent-color', a); else P.clearUserPref('zen.theme.accent-color');
          for (const [theme, v] of [['light', 1], ['dark', 0]]) {
            P.setIntPref('zen.view.window.scheme', v);
            const switched = await until(() => getComputedStyle(root).colorScheme === theme, 5000); await sleep(400);
            for (const motion of ['on', 'off', 'reduce']) {
              P.setBoolPref('glance.bubbles.animations', motion !== 'off');
              P.setIntPref('ui.prefersReducedMotion', motion === 'reduce' ? 1 : 0);
              await until(() => matchMedia('(prefers-reduced-motion: reduce)').matches === (motion === 'reduce') && T.layer().hasAttribute('no-motion') === (motion === 'off'), 3000);
              await sleep(150);
              out.cases[`${accent} ${theme} motion-${motion}`] = {scheme: getComputedStyle(root).colorScheme, switched,
                reduce: matchMedia('(prefers-reduced-motion: reduce)').matches, noMotion: T.layer().hasAttribute('no-motion'), ...read()};
            }
          }
        }
        out.reach.rest = reach();
        InspectorUtils.addPseudoClassLock(b, ':hover'); await sleep(400);
        out.reach.hover = reach(); out.reach.hoverScale = getComputedStyle(b).transform;
        InspectorUtils.removePseudoClassLock(b, ':hover');
        out.stillLoading = b.hasAttribute('loading');
        for (const [n, type, v] of saved) { if (type === undefined) P.clearUserPref(n);
          else if (type === P.PREF_INT) P.setIntPref(n, v); else if (type === P.PREF_BOOL) P.setBoolPref(n, v); else P.setStringPref(n, v); }
        await T.api().closePage(p); gBrowser.removeTab(h, {skipPermitUnload: true}); await sleep(300);
        return out;''', BASE + '/arc-home', BASE + '/arc-page?ms=60000')
    pages = {'dark': (28, 27, 34), 'white': (255, 255, 255), '#808080': (128, 128, 128), '#a0a0a0': (160, 160, 160),
             '#b8b8b8': (184, 184, 184), '#c8c8c8': (200, 200, 200)}
    bad, worst = [], {}
    for name, v in r['cases'].items():
        theme = name.split()[1]
        shape = (v['loading'] and v['switched'] and v['scheme'] == theme and v['opacity'] == 1 and v['edge'][:3] == v['fill'][:3]
                 and v['widths'] == [5.5, 2] and v['dash'][0] == v['dash'][1]
                 and (v['spin'] == 'glance-bubble-spin') == name.endswith('motion-on')
                 and (lum(v['core']) > lum(v['edge'])) == (theme == 'dark'))
        best = {}
        for page, bg in pages.items():
            over = lambda c: tuple(c[i] * c[3] * v['opacity'] + bg[i] * (1 - c[3] * v['opacity']) for i in range(3))
            best[page] = round(max(contrast(over(v['core']), bg), contrast(over(v['edge']), bg)), 2)
        worst[name] = min(best.values())
        if not shape or worst[name] < 3:
            bad.append({name: v, 'best per page': best})
    check('the loading arc is opaque and two-tone, and shows at least 3:1 on dark, light and grey pages, '
          'in light and dark Zen, in every motion setting and with a pale accent',
          not bad and len(r['cases']) == 12 and r['stillLoading'], {'bad': bad, 'worst': worst})
    check('the loading arc stays within half the gap between bubbles, hovered or not (and the bubble still grows)',
          0 < r['reach']['rest'] <= 7 and abs(r['reach']['hover'] - r['reach']['rest']) <= 0.25
          and r['reach']['hoverScale'] != 'none', r['reach'])

    errors = js('''return Services.console.getMessageArray().filter(m => m instanceof Ci.nsIScriptError && !(m.flags & 1)
        && /glance-bubbles/.test(m.sourceName + ' ' + m.errorMessage)).map(m => m.errorMessage);''')
    check('no errors from the mod in the Browser Console', not errors, errors)


def restart_check(how):
    # how: 'quit' (File > Quit) or 'window' (closing the last window, as with its X button)
    prefs = {'browser.startup.page': 3, 'browser.sessionstore.interval': 1000}
    z = Zen(f'gb-restart-{how}', mods=[MOD], prefs=prefs)
    z2 = None
    try:
        z.ready()
        z.m.chrome(LIB)
        z.m.chrome(WRAP % '''const h = await T.home(arguments[0]); const p = await T.glance(arguments[1]); await T.clickMinimise();
            await sleep(200); const b = T.bubbles()[0]; const panel = document.getElementById('tabbrowser-tabpanels').getBoundingClientRect();
            await T.drag(b, panel.left + 60 - T.center(b)[0], 0);
            await sleep(3000); return true;''', BASE + '/restart-home', BASE + '/restart-page')
        if how == 'quit':
            # Re-minimising an older page makes it the latest bubble. A
            # restart must not confuse tab-strip order with that chronology.
            z.m.chrome(WRAP % """const pref = Services.prefs;
                pref.setStringPref('glance.bubbles.open-mode', 'stack');
                const open = url => G.openGlance({url,triggeringPrincipal:Services.scriptSecurityManager.getSystemPrincipal()});
                const earlier = await open(arguments[0]); await open(arguments[1]);
                await sleep(500);
                await T.api().restore(earlier);
                await T.api().minimise();
                pref.setStringPref('glance.bubbles.open-mode','replace');
                await sleep(2000);""", BASE + '/earlier', BASE + '/later')
        if how == 'window':
            # Closing on a different Space must not detach the bubble from
            # its owner when the first Space is next selected.
            original = z.m.chrome(WRAP % """const id = gZenWorkspaces.activeWorkspace;
                await gZenWorkspaces.createAndSaveWorkspace('Notes', '🌿', false);
                await sleep(800);
                await T.home(arguments[0]); await sleep(2200);
                return id;""", BASE + '/other-space')
            z.m.chrome('setTimeout(() => window.close(), 100); return 1;')
            z.p.wait(timeout=30)
        z.close(graceful=True)
        z2 = Zen(f'gb-restart-{how}', prefs=prefs, profile=z.profile)
        z2.ready()
        time.sleep(3)
        z2.m.chrome(LIB)
        if how == 'quit':
            r = z2.m.chrome(WRAP % """const tab = suffix => [...gBrowser.tabs].find(t =>
                  t.linkedBrowser.currentURI.spec.endsWith(suffix));
                const home = tab('/restart-home'), earlier = tab('/earlier'), later = tab('/later');
                gBrowser.selectedTab = home; await sleep(350);
                const count = T.bubbles().length;
                const next = await G.openGlance({url:arguments[0],triggeringPrincipal:Services.scriptSecurityManager.getSystemPrincipal()});
                await sleep(350);
                const replaced = earlier && !earlier.isConnected && later?.hidden && next.hidden;
                for (const b of T.bubbles()) if (!b._page.linkedBrowser.currentURI.spec.endsWith('/restart-page'))
                  await T.api().closePage(b._page);
                return {count, replaced};""", BASE + '/fresh')
            check('after restart Replace Last Bubble respects the last manual minimise',
                  r['count'] == 3 and r.get('replaced'), r)
        if how == 'window':
            changed = z2.m.chrome(WRAP % """const id = arguments[0];
                if (id === gZenWorkspaces.activeWorkspace) return false;
                await gZenWorkspaces.changeWorkspace(gZenWorkspaces.getWorkspaceFromId(id));
                await sleep(800); return gZenWorkspaces.activeWorkspace === id;""", original)
            check('switched back to the Space with the bubble after a restart', changed)
        r = z2.m.chrome(WRAP % '''await sleep(500);
            const h = [...gBrowser.tabs].find(t => t.linkedBrowser.currentURI.spec.endsWith('/restart-home'));
            const p = [...gBrowser.tabs].find(t => t.linkedBrowser.currentURI.spec.endsWith('/restart-page'));
            gBrowser.selectedTab = h; await sleep(300);
            const panel = document.getElementById('tabbrowser-tabpanels').getBoundingClientRect();
            const state = {hidden: p.hidden, count: T.bubbles().length, visible: T.visible(),
                           left: T.bubbles()[0] && Math.round(T.bubbles()[0].getBoundingClientRect().left - panel.left)};
            await T.click(T.bubbles()[0]); await until(() => p.hasAttribute('zen-glance-tab') && !G.animatingOpen);
            await until(() => !p.hasAttribute('busy') && !p.hasAttribute('pending'));
            return {...state, restored: p.hasAttribute('zen-glance-tab'), url: p.linkedBrowser.currentURI.spec};''')
        check(f'after a restart ({how}) the page comes back as a bubble where you left it, and reopens as a Glance',
              r['hidden'] and r['count'] == 1 and r['visible'] and r['left'] == 12 and r['restored']
              and r['url'].endswith('/restart-page'), r)
    finally:
        for b in (z2, z):
            if b and b.p.poll() is None:
                b.close()


def side_by_side_check():
    # The owner also runs Glance Controls, which reorders, resizes and can hide the same
    # buttons, Minimise included. Both load orders.
    for mods in ([REPO / 'glance-controls', MOD], [MOD, REPO / 'glance-controls']):
        first = 'Glance Controls' if mods[0] != MOD else 'Glance Bubbles'
        with Zen('gb-with-controls', mods=mods) as z:
            z.ready()
            time.sleep(2)
            z.m.chrome(LIB)
            r = z.m.chrome(WRAP % '''const h = await T.home(arguments[0]); const out = {};
                const look = async () => { const p = await T.glance(arguments[1]); await sleep(400);
                  const wrap = p.linkedBrowser.closest('.browserContainer'); const box = wrap.querySelector('.zen-glance-sidebar-container');
                  const kids = [...box.children].filter(c => getComputedStyle(c).display !== 'none');
                  const size = c => { const r = c.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; };
                  const min = box.querySelector('.glance-bubbles-minimise'), close = box.querySelector('.zen-glance-sidebar-close');
                  const o = {order: kids.map(c => c.className.split(' ').find(n => /sidebar-|copy-url|minimise/.test(n))),
                             same: JSON.stringify(size(min)) === JSON.stringify(size(close)),
                             copy: !!box.querySelector('.glance-position-copy-url'), hit: T.hit(min)};
                  o.minimised = (await T.clickMinimise()) && (await sleep(200), p.hidden && T.bubbles().length === 1);
                  await gGlanceBubbles.closePage(p); await sleep(200); return o; };
                out.plain = await look();
                Services.prefs.setStringPref('glance.position.order', 'minimise,close,expand,split,copy'); await sleep(200);
                out.moved = await look();
                Services.prefs.clearUserPref('glance.position.order'); return out;''', BASE + '/gc-home', BASE + '/gc-page')
            a, b = r['plain'], r['moved']
            check(f'next to Glance Controls ({first} loads first): Minimise sits below its buttons at the same size and works',
                  a['copy'] and a['order'][-1] == 'glance-bubbles-minimise' and a['same'] and a['hit'] and a['minimised'], r)
            check(f'next to Glance Controls ({first} loads first): Minimise moved to the top still works',
                  b['order'][0] == 'glance-bubbles-minimise' and b['same'] and b['hit'] and b['minimised'], r)
            if mods[0] == MOD:
                continue
            # A tall window can hold five large bubbles in a single column.
            # Tile it and put the buttons on the same side as those bubbles.
            r = z.m.chrome(WRAP % '''const P = Services.prefs;
                P.setStringPref('glance.position.side', 'right');
                P.setStringPref('glance.position.percent', '65');
                P.setIntPref('glance.bubbles.bubble-size', 80);
                window.resizeTo(1100, 852); await sleep(600);
                for (let i = 0; i < 5; i++) {
                  await T.glance(arguments[0] + i); await T.clickMinimise(); await sleep(200);
                }
                const centers = () => T.bubbles().map(T.center);
                const before = centers();
                const separate = () => centers().every(([x,y], i, all) =>
                  all.slice(i+1).every(([a,b]) => Math.hypot(x-a,y-b) >= 79.5));
                window.resizeTo(785, 480); await sleep(700);
                const small = separate();
                P.setStringPref('glance.position.side', 'left'); await sleep(250);
                await T.glance(arguments[1]); await sleep(500);
                const reachable = () => {
                  const buttons = [...T.button().parentElement.children].filter(b => b.getBoundingClientRect().width);
                  return buttons.length === 5 && buttons.every(T.hit) &&
                    T.bubbles().length === 5 && separate() && T.bubbles().every(T.hit);
                };
                const clear = reachable();
                P.setStringPref('glance.position.scale', '3'); await sleep(600);
                const large = reachable();
                await G.closeGlance({}); window.resizeTo(1100, 852); await sleep(800);
                const after = centers();
                // In a small grid pane the fifth bubble used to cover the second,
                // even with free space in the next column. Size the pane, allowing
                // for the width of Zen's sidebar and the height of its toolbars.
                const owner = gBrowser.selectedTab, tabs = [owner];
                for (let i = 0; i < 3; i++) tabs.push(await T.home(arguments[0] + 'tile-' + i));
                gZenViewSplitter.splitTabs(tabs, 'grid'); await sleep(1200);
                gBrowser.selectedTab = owner; await sleep(400);
                const pane = owner.linkedBrowser;
                window.resizeBy(2 * (315 - pane.offsetWidth), 2 * (298 - pane.offsetHeight)); await sleep(700);
                const grid = owner.hasAttribute('split-view') && Math.abs(pane.offsetWidth - 315) <= 2 &&
                  Math.abs(pane.offsetHeight - 298) <= 2 && T.bubbles().length === 5 &&
                  separate() && T.bubbles().every(T.hit);
                const tiled = centers();
                P.setStringPref('glance.position.scale', '1');
                P.setStringPref('glance.position.percent', '50');
                await T.glance(arguments[1]); await sleep(500);
                return {small, clear, large, before, after, grid, pane: [pane.offsetWidth, pane.offsetHeight],
                        tiled, withGlance: reachable(), nextToButtons: centers()};''', BASE + '/stack-', BASE + '/stack-glance')
            check('shrinking the window keeps five large bubbles apart and the Glance buttons reachable',
                  len(r['before']) == 5 and r['small'] and r['clear'] and r['large'], r)
            check('the bubbles return to their places when the window grows again', r['before'] == r['after'], r)
            check('all five large bubbles stay separate and clickable in a small grid pane', r['grid'], r)
            check('the five bubbles and Glance buttons stay clickable together in the grid pane', r['withGlance'], r)


def main():
    start = time.time_ns()
    try:
        with Zen('gb-native', mods=[MOD]) as zen:
            zen.ready()
            time.sleep(2)
            run_checks(zen)
        restart_check('quit')
        restart_check('window')
        side_by_side_check()
    except Exception as e:
        check('test run finished without crashing', False, repr(e)[:800])
    finally:
        srv.shutdown()

    failed = [n for n, ok, _ in results if not ok]
    print(f'\n{len(results) - len(failed)}/{len(results)} passed')
    if not failed:  # keep the disposable profiles only when something needs looking at
        for d in (HERE / 'zenprobe-profiles').glob('gb-*'):
            if int(d.name.rsplit('-', 1)[-1]) > start:
                shutil.rmtree(d, ignore_errors=True)
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()

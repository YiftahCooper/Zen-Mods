"""Does a mod's cost grow with the number of tabs? Per-mod isolation with load-independent counters.

Built on perf_ab_linux.py (same disposable Zen, same prefs and first-run answers, same mod sets
folder), but with the tab count as a parameter and counters that do not move with other load on
the shared machine:

- windowUtils counters of the browser window: restyleGeneration (restyle passes), framesReflowed,
  framesConstructed (layout work, in frames);
- Gecko profiler markers of the parent's main thread: "Styles" markers (restyle passes and the
  elements they traversed / restyled / matched against selectors) and "Reflow" markers (count,
  time);
- profiler CPU per phase: the main-thread total, the share whose leaf frame is in the Layout
  category (style + layout), and each mod's own JavaScript ("self", as in perf_ab_linux.py).

Usage (interleave sets; at most two Zens at once from one agent):

    nice -n 10 python3 -I development/perf-audit-2026-11/tools/perf_scaling_linux.py \\
        [--sets DIR] [--out FILE.jsonl] [--tabs 300] none all only-better-zen-folders none all ...
    python3 -I development/perf-audit-2026-11/tools/perf_scaling_linux.py --summary FILE.jsonl

Phases (each reports cpuMs, the counters and the profile split):
- open:    open N background tabs (each retitles itself every second, as in perf_ab.py), +15 s.
- churn:   30 s of that title churn with nobody touching anything (--static: 30 s idle).
- events:  20 single events, 0.5 s apart: open 1 tab (x8), move a tab (x4), close the opened
           tabs (x8). This is the everyday case: one tab event while N tabs are open.
- switch:  40 tab switches.
The profiler always runs (markers need it), so CPU totals are higher than in unprofiled runs;
compare only rows from this tool with each other.

Pitfall (Zen 1.25.1b, 2026-12-10): in about a third of runs the profile held no samples at all of
Better Zen Folders' code (and none of Context Menu Editor's) although BZF was running
(row['live']), whether the profiler started at process start, after startup or was restarted.
The counters and totals are unaffected; only the per-mod "self" split is. --summary warns about
such rows; drop them before comparing a mod's own time. bzf_event_cost.py times BZF directly.
"""
import argparse, json, os, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import perf_ab_linux as ab  # noqa: E402
zenprobe = ab.zenprobe

BENCH = r"""
const done = arguments[arguments.length-1];
const N = arguments[0], STATIC = arguments[1];
(async () => {
const w = Services.wm.getMostRecentWindow("navigator:browser");
const pause = ms => new Promise(r => w.setTimeout(r, ms));
const cpu = async () => (await ChromeUtils.requestProcInfo()).cpuTime / 1e6;
const u = w.windowUtils;
const snap = async () => ({t: Date.now(), cpu: await cpu(), restyles: u.restyleGeneration,
  reflowed: u.framesReflowed, constructed: u.framesConstructed});
const phases = [];
let cur = null;
const begin = async name => { cur = {name, a: await snap()}; };
const end = async (extra = {}) => { cur.b = await snap(); phases.push({...cur, ...extra}); };
await w.gZenWorkspaces.promiseInitialized;
Services.profiler.StartProfiler(1 << 25, 10, ['js', 'cpu'], ['pid:' + Services.appinfo.processID]);
await pause(12000);
const gb = w.gBrowser, sp = Services.scriptSecurityManager.getSystemPrincipal();
const mk = i => 'data:text/html;charset=utf-8,' + encodeURIComponent(STATIC ? `<title>T${i}</title>`
  : `<title>T${i}</title><script>let n=0;setInterval(()=>{document.title='T${i} '+(++n)},1000)<\/script>`);
const tabs = [];
await begin('open');
const t0 = performance.now();
for (let i = 0; i < N; i++) {
  tabs.push(gb.addTab(mk(i), {triggeringPrincipal: sp, inBackground: true, skipAnimation: true}));
  if (i % 25 === 24) await pause(0);
}
const openWallMs = performance.now() - t0;
await pause(15000);
await end({openWallMs});
await begin('churn'); await pause(30000); await end();
// Everyday events: one tab event at a time.
await begin('events');
const extra = [];
for (let k = 0; k < 8; k++) {
  extra.push(gb.addTab(mk(1000 + k), {triggeringPrincipal: sp, inBackground: true, skipAnimation: true}));
  await pause(500);
}
for (let k = 0; k < 4; k++) {
  const tab = tabs[(k * 41 + 7) % N];
  gb.moveTabTo(tab, {tabIndex: (k * 53 + 13) % N});
  await pause(500);
}
for (const tab of extra) { gb.removeTab(tab, {animate: false}); await pause(500); }
await end();
const seq = Array.from({length: 40}, (_, k) => tabs[(k * 37 + 11) % N]);
await begin('switch');
const per = [];
for (const tab of seq) { const s = performance.now(); gb.selectedTab = tab; await new Promise(r => w.requestAnimationFrame(() => w.setTimeout(r, 0))); per.push(performance.now() - s); }
per.sort((a, b) => a - b);
await end({medianMs: per[20], p90Ms: per[36]});
done({phases, tabCount: gb.tabs.length, live: {'better-zen-folders': !!w.__betterZenFoldersController}});
})().catch(e => done({error: String(e) + '\n' + e.stack}));
"""

# Split the parent's main-thread profile by the BENCH phases (epoch boundaries): CPU total, CPU
# whose leaf frame is in the Layout category, each mod's own JavaScript, and the style/reflow
# markers. Mod attribution as in perf_ab_linux.PROFILE_ATTRIBUTE.
ATTRIBUTE = r"""
const done = arguments[arguments.length-1];
const bounds = arguments[0];   // [[name, startEpochMs, endEpochMs], ...]
(async () => {
const p = await Services.profiler.getProfileDataAsync();
Services.profiler.StopProfiler();
const th = p.threads.find(t => t.name === 'GeckoMain');
const strs = th.stringTable || th.stringArray;
const cats = p.meta.categories.map(c => c.name);
const OWN = [[/chrome:\/\/sine\/content\/([^/]+)\//, m => m[1]], [/resource:\/\/sat-site-appearance\//, () => 'zen-site-appearance-toggle'],
  [/chrome:\/\/zen-icons-custom\//, () => 'zen-icons-local'], [/chrome:\/\/userscripts\//, () => '(Sine itself)']];
const FT = th.frameTable, fs = FT.schema;
const frameMod = FT.data.map(f => {
  const s = strs[f[fs.location]] || '';
  for (const [re, name] of OWN) { const m = s.match(re); if (m) return name(m); }
  return null;
});
const isJS = FT.data.map(f => / \([a-z-]+:\/\/\S*:\d+:\d+\)(?:\[\d+\])?$/.test(strs[f[fs.location]] || ''));
const st = th.stackTable, ss = st.schema, inner = [], leafCat = [];
for (let i = 0; i < st.data.length; i++) {
  const row = st.data[i], f = row[ss.frame];
  inner[i] = isJS[f] ? f : row[ss.prefix] == null ? null : inner[row[ss.prefix]];
  const fc = FT.data[f][fs.category];   // a frame without a category inherits its caller's
  leafCat[i] = fc != null ? cats[fc] || '?' : row[ss.prefix] == null ? 'Other' : leafCat[row[ss.prefix]];
}
const S = th.samples.schema, unit = p.meta.sampleUnits?.threadCPUDelta || 'µs';
const scale = unit === 'ns' ? 1e-6 : unit === 'µs' ? 1e-3 : 1;
const base = p.meta.startTime;
const out = {};
for (const [name] of bounds) out[name] = {cpu: 0, byCat: {}, self: {}, styles: {n: 0, ms: 0, traversed: 0, styled: 0, matched: 0}, reflow: {n: 0, ms: 0}};
const topJS = {};   // CPU per script URL (innermost JS frame), all phases: shows unattributed mod code
const phaseAt = t => { for (const [name, a, b] of bounds) if (t >= a && t < b) return out[name]; return null; };
for (const s of th.samples.data) {
  const ph = phaseAt(base + s[S.time]); if (!ph) continue;
  const c = (s[S.threadCPUDelta] || 0) * scale; ph.cpu += c;
  if (s[S.stack] == null) continue;
  const cat = leafCat[s[S.stack]]; ph.byCat[cat] = (ph.byCat[cat] || 0) + c;
  const f = inner[s[S.stack]], own = f == null ? null : frameMod[f];
  if (own) ph.self[own] = (ph.self[own] || 0) + c;
  if (f != null) { const u = (strs[FT.data[f][fs.location]] || '').replace(/^.*\((\S+?):\d+:\d+\).*$/, '$1'); topJS[u] = (topJS[u] || 0) + c; }
}
const M = th.markers, ms = M.schema, names = {};
for (const m of M.data) {
  const name = strs[m[ms.name]], start = m[ms.startTime], endT = m[ms.endTime];
  names[name] = (names[name] || 0) + 1;
  const ph = phaseAt(base + (start ?? endT)); if (!ph) continue;
  const dur = start && endT && endT > start ? endT - start : 0, d = m[ms.data] || {};   // instant markers: 0
  if (name === 'Styles') { const x = ph.styles; x.n++; x.ms += dur; x.traversed += d.elementsTraversed || 0; x.styled += d.elementsStyled || 0; x.matched += d.elementsMatched || 0; }
  else if (name === 'Reflow (interruptible)' || name === 'Reflow (sync)' || name === 'Reflow') { ph.reflow.n++; ph.reflow.ms += dur; }
}
const r = v => Math.round(v);
for (const ph of Object.values(out)) {
  ph.cpu = r(ph.cpu); for (const k in ph.byCat) ph.byCat[k] = r(ph.byCat[k]); for (const k in ph.self) ph.self[k] = r(ph.self[k]);
  ph.styles.ms = r(ph.styles.ms); ph.reflow.ms = r(ph.reflow.ms);
}
out._topScripts = Object.fromEntries(Object.entries(topJS).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => [k, Math.round(v)]));
out._markerNames = Object.fromEntries(Object.entries(names).sort((a, b) => b[1] - a[1]).slice(0, 25));
out._unit = unit;
done(out);
})().catch(e => done({error: String(e) + '\n' + e.stack}));
"""

# Every error in the console (not only those from chrome://sine/ URLs), to find a mod that
# failed to start.
CONSOLE = r"""
return Services.console.getMessageArray()
  .filter(m => m instanceof Ci.nsIScriptError && !(m.flags & Ci.nsIScriptError.warningFlag))
  .map(m => (m.sourceName || '').slice(0, 120) + ': ' + String(m.errorMessage).slice(0, 300)).slice(-40);
"""

def run_one(sets, kind, tabs, static=False):
    if ab.running_zens() >= 2:
        raise SystemExit('two disposable Zens are already running; wait for one to finish')
    mods = ab.mod_folders(sets, kind)
    loadavg = os.getloadavg()[0]
    z = zenprobe.Zen(f'scale-{kind}', mods=mods, prefs=ab.PREFS)
    res = {}
    try:
        z.m.sock.settimeout(900)
        z.m.command('Marionette:SetContext', {'value': 'chrome'})
        z.m.command('WebDriver:SetTimeouts', {'script': 880000})
        res = z.m.command('WebDriver:ExecuteAsyncScript', {'script': BENCH, 'args': [tabs, static]}).get('value') or {}
        if not res.get('error'):
            bounds = [[p['name'], p['a']['t'], p['b']['t']] for p in res['phases']]
            res['profile'] = z.m.command('WebDriver:ExecuteAsyncScript', {'script': ATTRIBUTE, 'args': [bounds]}).get('value')
            for p in res['phases']:
                p['d'] = {k: round(p['b'][k] - p['a'][k]) for k in p['a']}
                del p['a'], p['b']
        res['modErrors'] = z.m.command('WebDriver:ExecuteScript', {'script': ab.ERRORS, 'args': []}).get('value')
        res['consoleErrors'] = z.m.command('WebDriver:ExecuteScript', {'script': CONSOLE, 'args': []}).get('value')
        res['openDialogs'] = z.m.command('WebDriver:ExecuteScript', {'script': ab.DIALOGS, 'args': []}).get('value')
    finally:
        z.close()
        if os.environ.get('PERF_SCALING_KEEP_PROFILE') != '1':
            import shutil
            shutil.rmtree(z.profile, ignore_errors=True)
    res.update(kind=kind, tabs=tabs, static=static, mods=[json.loads((m / 'theme.json').read_text())['version'] for m in mods],
               loadAvg=round(loadavg, 1), loadAvgAfter=round(os.getloadavg()[0], 1),
               at=time.strftime('%Y-%m-%dT%H:%M:%S'))
    return res


def rows_of(path):
    rows = [json.loads(line) for line in open(path, encoding='utf-8') if line.strip()]
    return [r for r in rows if not r.get('error') and r.get('phases')]


def flat(r):
    """One dict per phase: the numbers the summary compares."""
    out = {}
    for p in r['phases']:
        pr = r['profile'][p['name']]
        out[p['name']] = {
            'cpu (all threads)': p['d']['cpu'], 'main thread': pr['cpu'],
            'main: layout+style': pr['byCat'].get('Layout', 0),
            'main: mods own JS': sum(v for k, v in pr['self'].items() if k != '(Sine itself)'),
            'restyle passes': p['d']['restyles'], 'frames reflowed': p['d']['reflowed'],
            'frames constructed': p['d']['constructed'], 'elements styled': pr['styles']['styled'],
            'elements traversed': pr['styles']['traversed'], 'reflow markers': pr['reflow']['n'],
            **{f'self {k}': v for k, v in pr['self'].items()}}
    return out


def summarize(path, phases=None):
    rows = rows_of(path)
    for r in rows:   # see the profiler pitfall in the docstring
        bzf = sum(v for ph in r['profile'].values() if isinstance(ph, dict) and 'self' in ph
                  for k, v in ph['self'].items() if k.startswith('5b0aa51f'))
        if r.get('live', {}).get('better-zen-folders') and not bzf:
            print(f"warning: {r['kind']} {r['tabs']} tabs at {r['at']}: BZF ran but has no profiler samples")
    groups = {}
    for r in rows:
        groups.setdefault((r['tabs'], r.get('static', False), r['kind']), []).append(flat(r))
    for (tabs, static, kind), fl in sorted(groups.items()):
        print(f'\n## {kind}, {tabs} {"static " if static else ""}tabs, n={len(fl)}')
        for ph in phases or fl[0].keys():
            keys = list(dict.fromkeys(k for f in fl for k in f[ph]))
            cells = []
            for k in keys:
                v = sorted(f[ph].get(k, 0) for f in fl)
                cells.append(f'{k}: {sum(v) / len(v):,.0f} ({v[0]:,.0f}-{v[-1]:,.0f})')
            print(f'- {ph}: ' + '; '.join(cells))


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--sets', type=Path, default=zenprobe.HERE / 'perf-ab-2026-12')
    ap.add_argument('--out', type=Path)
    ap.add_argument('--tabs', type=int, default=300)
    ap.add_argument('--static', action='store_true',
                    help='tabs keep their titles (no churn): churn becomes 30 s idle, events are clean')
    ap.add_argument('--summary', type=Path)
    ap.add_argument('order', nargs='*')
    a = ap.parse_args()
    if a.summary:
        return summarize(a.summary)
    if not a.order:
        ap.error('give the sets to run, e.g. none all only-better-zen-folders')
    out = a.out or a.sets / 'scaling.jsonl'
    for kind in a.order:
        r = run_one(a.sets, kind, a.tabs, a.static)
        with open(out, 'a', encoding='utf-8') as f:
            f.write(json.dumps(r) + '\n')
        brief = {k: r.get(k) for k in ('kind', 'tabs', 'error', 'loadAvg', 'modErrors', 'openDialogs', 'tabCount')}
        if r.get('phases'):
            brief['phases'] = {k: {m: v[m] for m in ('main thread', 'main: layout+style', 'main: mods own JS',
                                                     'frames reflowed', 'elements styled')} for k, v in flat(r).items()}
        print(json.dumps(brief), flush=True)


if __name__ == '__main__':
    main()

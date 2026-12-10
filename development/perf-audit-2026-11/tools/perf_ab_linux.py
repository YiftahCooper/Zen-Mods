"""Linux (WSL) port of perf_ab.py: mod-set A/B benchmark in fresh disposable headless Zen profiles.

Runs the same benchmark script (BENCH, read from perf_ab.py so the two stay identical) in a
disposable Zen started by development/tools/zenprobe.py: the Linux Zen from setup-linux-zen.sh
and Sine from a checkout at the pinned commit (see zenprobe's docstring for both).

Each set is a folder of mod folders (each with theme.json), staged the way Sine installs them:

    <sets>/<set>/<any-name>/theme.json      e.g. .backup-scratch/perf-ab-2026-12/old/better-zen-folders/
    "none" is built in: no mods (Sine still loads).

Usage (interleave the sets; run it under nice so it yields to interactive work):

    nice -n 10 python3 -I development/perf-audit-2026-11/tools/perf_ab_linux.py \\
        [--sets DIR] [--out FILE.jsonl] [--profile] none old new old new none ...
    python3 -I development/perf-audit-2026-11/tools/perf_ab_linux.py --summary FILE.jsonl

Per run it prints one JSON row and appends it to --out (default <sets>/results.jsonl).
Phases, all main-process (parent) CPU from ChromeUtils.requestProcInfo:
- startupCpuMs: parent CPU from launch until Zen's Spaces are initialised (includes mod loading)
- idleCpuMs: parent CPU over 10 s idle with one tab (anything a mod runs continuously)
- openCpuMs / churn / switch / reload: as in perf_ab.py (300 tabs, each retitles every second)
Plus allProcCpuMsWholeBench (parent + content processes, the whole benchmark) and the console
errors that mention a mod's chrome://sine/ URL.

--profile adds Gecko-profiler attribution of the parent's main thread to each mod, for startup
and per phase: "self" is CPU whose innermost JavaScript frame is the mod's own code (including
DOM calls it makes); "incl" is CPU with any mod frame on the stack, which also counts Zen's own
work running inside a mod's wrapper of a Zen function (Better Zen Folders wraps gBrowser.addTab,
so its "incl" includes most of Zen's tab-opening work). "hot" lists the mods' costliest own
functions. Use self to judge a mod; profiled runs are slower, so don't mix their CPU totals
with unprofiled ones.

Pitfalls:
- Refuses to start when two disposable Zens (any `zen/zen ... -no-remote`) are already running.
- The machine is shared: CPU numbers move with other load. Interleave sets, run each at least
  twice, compare spreads, and look at loadAvg in each row before trusting a small difference.
- Mods start with their default settings, but as for a user who has already answered their
  first-run questions (FIRST_RUN_ANSWERED). An open modal question holds Zen in a nested event
  loop and can keep a mod's feature uninstalled for the whole run: Better Zen Folders' URL-pins
  question did exactly that until 2026-12-10. Each row's openDialogs must be empty.
"""
import argparse, ast, json, os, subprocess, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
sys.path.insert(0, str(REPO / 'development' / 'tools'))
import zenprobe  # noqa: E402


def _bench_from_perf_ab():
    tree = ast.parse((HERE / 'perf_ab.py').read_text(encoding='utf-8'))
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(getattr(t, 'id', '') == 'BENCH' for t in node.targets):
            return ast.literal_eval(node.value)
    raise RuntimeError('BENCH not found in perf_ab.py')


BENCH = _bench_from_perf_ab()

PRELUDE = r"""
const done = arguments[arguments.length-1];
(async () => {
const w = Services.wm.getMostRecentWindow("navigator:browser");
const pause = ms => new Promise(r => w.setTimeout(r, ms));
const cpu = async () => (await ChromeUtils.requestProcInfo()).cpuTime / 1e6;
await w.gZenWorkspaces.promiseInitialized;
const startupCpuMs = await cpu();
await pause(10000);
done({startupCpuMs, idleCpuMs: (await cpu()) - startupCpuMs});
})().catch(e => done({error: String(e)}));
"""

ALLPROC = r"""
const done = arguments[arguments.length-1];
ChromeUtils.requestProcInfo().then(p => done((p.cpuTime + p.children.reduce((s, c) => s + c.cpuTime, 0)) / 1e6));
"""

DIALOGS = r"""
const w = Services.wm.getMostRecentWindow("navigator:browser");
return [...(w.gDialogBox?.isOpen ? ['window-modal dialog in the browser window'] : []),
  ...[...Services.wm.getEnumerator(null)].map(x => x.document?.documentElement?.getAttribute('windowtype') || String(x.location))
    .filter(t => t !== 'navigator:browser')];
"""

ERRORS = r"""
return Services.console.getMessageArray()
  .filter(m => m instanceof Ci.nsIScriptError && !(m.flags & Ci.nsIScriptError.warningFlag))
  .map(m => (m.sourceName || '') + ': ' + m.errorMessage)
  .filter(s => s.includes('chrome://sine/'));
"""

# --profile: sample the parent's main thread through the whole benchmark and charge each
# sample's CPU to mods, per phase (see the docstring). The profiler's memory budget is shared
# by all processes, so profile only the parent (pid filter), with a buffer big enough for the
# whole run (smaller ones silently keep only the last minute). Work Gecko does later because of
# a mod (style, layout, observer bookkeeping, CSS) is not attributed.
PROFILE_START = r"""
Services.profiler.StartProfiler(1 << 25, 10, ['js', 'cpu'], ['pid:' + Services.appinfo.processID]);
"""

PROFILE_ATTRIBUTE = r"""
const done = arguments[arguments.length-1];
const openWallMs = arguments[0];
(async () => {
const p = await Services.profiler.getProfileDataAsync();
Services.profiler.StopProfiler();
const th = p.threads.find(t => t.name === 'GeckoMain');
const strs = th.stringTable || th.stringArray;
const OWN = [[/chrome:\/\/sine\/content\/([^/]+)\//, m => m[1]], [/resource:\/\/sat-site-appearance\//, () => 'zen-site-appearance-toggle'],
  [/chrome:\/\/zen-icons-custom\//, () => 'zen-icons-local'], [/chrome:\/\/userscripts\//, () => '(Sine itself)']];
const frameMod = th.frameTable.data.map(f => {
  const s = strs[f[th.frameTable.schema.location]] || '';
  for (const [re, name] of OWN) { const m = s.match(re); if (m) return name(m); }
  return null;
});
const isJS = th.frameTable.data.map(f => / \([a-z-]+:\/\/\S*:\d+:\d+\)(?:\[\d+\])?$/.test(strs[f[th.frameTable.schema.location]] || ''));
// mods[i]: every mod with a frame on stack i (inclusive: also charges Zen's own work that runs
// inside a mod's wrapper of a Zen function). inner[i]: the innermost JavaScript frame; the
// sample is the mod's own ("self") work when that frame is the mod's code (or a DOM call it made).
const st = th.stackTable, pi = st.schema.prefix, fi = st.schema.frame, mods = [], inner = [];
for (let i = 0; i < st.data.length; i++) {   // a prefix always comes before its stack
  const row = st.data[i], parent = row[pi] == null ? [] : mods[row[pi]], m = frameMod[row[fi]];
  mods[i] = m && !parent.includes(m) ? [...parent, m] : parent;
  inner[i] = isJS[row[fi]] ? row[fi] : row[pi] == null ? null : inner[row[pi]];
}
const frameName = f => (strs[th.frameTable.data[f][th.frameTable.schema.location]] || '')
  .replace(/chrome:\/\/sine\/content\/|resource:\/\/|chrome:\/\//g, '');
const S = th.samples.schema, unit = p.meta.sampleUnits?.threadCPUDelta || 'µs';
const scale = unit === 'ns' ? 1e-6 : unit === 'µs' ? 1e-3 : 1;
const times = th.samples.data.map(s => s[S.time]);
const t0 = p.meta.profilingStartTime ?? times[0];
// Phases by BENCH's timeline: 12 s wait, open + 15 s settle, 30 s churn, then switches and reloads.
// openWallMs null: a startup profile, one phase.
const ends = openWallMs == null ? [['startup', Infinity]]
  : [['open', 12000 + openWallMs + 15000], ['churn', 12000 + openWallMs + 45000], ['switchReload', Infinity]];
const out = {unit, samples: times.length, spanS: Math.round((times[times.length - 1] - times[0]) / 1000)};
for (const [name] of [['all'], ...ends]) out[name] = {total: 0, self: {}, incl: {}};
if (openWallMs == null) delete out.all;
const hot = {};
for (const s of th.samples.data) {
  const cpu = (s[S.threadCPUDelta] || 0) * scale, at = s[S.time] - t0;
  const phase = out[ends.find(([, end]) => at < end)[0]];
  for (const bucket of [out.all, phase].filter(Boolean)) {
    bucket.total += cpu;
    if (s[S.stack] == null) continue;
    for (const m of mods[s[S.stack]]) bucket.incl[m] = (bucket.incl[m] || 0) + cpu;
    const f = inner[s[S.stack]], own = f == null ? null : frameMod[f];
    if (own) bucket.self[own] = (bucket.self[own] || 0) + cpu;
  }
  const f = s[S.stack] == null ? null : inner[s[S.stack]];
  if (f != null && frameMod[f]) { const key = openWallMs == null ? 'startup' : phase === out.open ? 'open' : 'later'; (hot[key] ??= {})[f] = (hot[key][f] || 0) + cpu; }
}
// The mods' own functions that used the most CPU themselves, per phase.
out.hot = Object.fromEntries(Object.entries(hot).map(([k, v]) => [k, Object.entries(v).sort((a, b) => b[1] - a[1])
  .slice(0, 8).map(([f, ms]) => `${Math.round(ms)} ms ${frameName(f)}`)]));
for (const [n, b] of Object.entries(out)) if (n !== 'hot' && typeof b === 'object') {
  b.total = Math.round(b.total);
  for (const part of [b.self, b.incl]) for (const k in part) part[k] = Math.round(part[k]);
}
done(out);
})().catch(e => done({error: String(e)}));
"""

# Answers to first-run questions, so no modal dialog sits open during the benchmark.
FIRST_RUN_ANSWERED = {
    'better-zen-folders.folder-url-pins-consent-version': 1,   # "Pinned URLs in Folders": Enable
}

PREFS = {
    # As perf_ab.py: no network, no session restore, no updates.
    'browser.startup.homepage': 'about:blank', 'browser.startup.homepage_override.mstone': 'ignore',
    'browser.aboutwelcome.enabled': False, 'toolkit.telemetry.enabled': False,
    'toolkit.legacyUserProfileCustomizations.stylesheets': True, 'sine.mods.disable-all': False,
    'network.proxy.type': 1, 'network.proxy.http': '127.0.0.1', 'network.proxy.http_port': 9,
    'network.proxy.ssl': '127.0.0.1', 'network.proxy.ssl_port': 9, 'network.proxy.no_proxies_on': '',
    'browser.sessionstore.resume_from_crash': False, 'app.update.auto': False, 'app.update.enabled': False,
    **FIRST_RUN_ANSWERED,
}


def running_zens():
    out = subprocess.run(['pgrep', '-fc', '[z]en/zen .*-no-remote'], capture_output=True, text=True).stdout
    return int(out.strip() or 0)


def mod_folders(sets, kind):
    if kind == 'none':
        return []
    folders = sorted(p for p in (sets / kind).iterdir() if (p / 'theme.json').is_file())
    if not folders:
        raise SystemExit(f'no mod folders in {sets / kind}')
    return folders


def run_one(sets, kind, profile=False):
    if running_zens() >= 2:
        raise SystemExit('two disposable Zens are already running; wait for one to finish')
    mods = mod_folders(sets, kind)
    loadavg = os.getloadavg()[0]
    t0 = time.monotonic()
    # With --profile, also profile startup (until the PRELUDE reads it). zenprobe copies os.environ.
    startup_env = {'MOZ_PROFILER_STARTUP': '1', 'MOZ_PROFILER_STARTUP_FEATURES': 'js,cpu',
                   'MOZ_PROFILER_STARTUP_FILTERS': 'GeckoMain', 'MOZ_PROFILER_STARTUP_INTERVAL': '1',
                   'MOZ_PROFILER_STARTUP_ENTRIES': str(1 << 25)} if profile else {}
    saved = {k: os.environ.get(k) for k in startup_env}
    os.environ.update(startup_env)
    try:
        z = zenprobe.Zen(f'perf-{kind}', mods=mods, prefs=PREFS)
    finally:
        for k, v in saved.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
    try:
        z.m.sock.settimeout(600)
        z.m.command('Marionette:SetContext', {'value': 'chrome'})
        z.m.command('WebDriver:SetTimeouts', {'script': 580000})
        run = lambda script: z.m.command('WebDriver:ExecuteAsyncScript', {'script': script, 'args': []}).get('value')
        res = run(PRELUDE)
        res['startupWallS'] = round(time.monotonic() - t0 - 10, 1)
        if profile:   # the startup profile, up to 10 s after Spaces were ready
            res['profileStartup'] = z.m.command('WebDriver:ExecuteAsyncScript', {
                'script': PROFILE_ATTRIBUTE, 'args': [None]}).get('value')
        # Wrap BENCH so the churn phase also reports all-process CPU (read before and after it).
        before = run(ALLPROC)
        if profile:
            z.m.command('WebDriver:ExecuteScript', {'script': PROFILE_START, 'args': []})
        res.update(run(BENCH) or {})
        res['allProcCpuMsWholeBench'] = run(ALLPROC) - before
        if profile:
            res['profileCpuMsByMod'] = z.m.command('WebDriver:ExecuteAsyncScript', {
                'script': PROFILE_ATTRIBUTE, 'args': [res.get('openWallMs', 0)]}).get('value')
        res['modErrors'] = z.m.command('WebDriver:ExecuteScript', {'script': ERRORS, 'args': []}).get('value')
        res['openDialogs'] = z.m.command('WebDriver:ExecuteScript', {'script': DIALOGS, 'args': []}).get('value')
    finally:
        z.close()
    res.update(kind=kind, mods=[json.loads((m / 'theme.json').read_text())['version'] for m in mods],
               loadAvg=round(loadavg, 1), loadAvgAfter=round(os.getloadavg()[0], 1), profile=str(z.profile),
               at=time.strftime('%Y-%m-%dT%H:%M:%S'))
    return res


METRICS = [('startup', lambda r: r['startupCpuMs']), ('idle 10 s', lambda r: r['idleCpuMs']),
           ('open 300 tabs', lambda r: r['openCpuMs']), ('churn 30 s', lambda r: r['churn']['cpuMs']),
           ('80 switches', lambda r: r['switch']['cpuMs']), ('switch p90 (wall)', lambda r: r['switch']['p90Ms']),
           ('reload 60', lambda r: r['reload']['cpuMs']), ('all processes, whole bench', lambda r: r['allProcCpuMsWholeBench'])]


def summarize(path):
    """Mean (min-max, n) per set for each metric, in ms, as a Markdown table."""
    rows = [json.loads(line) for line in open(path, encoding='utf-8') if line.strip()]
    rows = [r for r in rows if not r.get('error')]
    kinds = list(dict.fromkeys(r['kind'] for r in rows))
    print('| ms | ' + ' | '.join(kinds) + ' |\n|---|' + '---|' * len(kinds))
    for name, get in METRICS:
        cells = []
        for k in kinds:
            v = [get(r) for r in rows if r['kind'] == k]
            cells.append(f'{sum(v) / len(v):,.0f} ({min(v):,.0f}-{max(v):,.0f}, n={len(v)})')
        print(f'| {name} | ' + ' | '.join(cells) + ' |')


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--sets', type=Path, default=zenprobe.HERE / 'perf-ab-2026-12')
    ap.add_argument('--out', type=Path)
    ap.add_argument('--summary', type=Path, help='print a table of an existing results file and exit')
    ap.add_argument('--profile', action='store_true',
                    help="also sample the main thread and charge its CPU to each mod's own code")
    ap.add_argument('order', nargs='*')
    a = ap.parse_args()
    if a.summary:
        return summarize(a.summary)
    if not a.order:
        ap.error('give the sets to run, e.g. none old new old new none')
    out = a.out or a.sets / 'results.jsonl'
    for kind in a.order:
        r = run_one(a.sets, kind, a.profile)
        with open(out, 'a', encoding='utf-8') as f:
            f.write(json.dumps(r) + '\n')
        print(json.dumps({k: r.get(k) for k in ('kind', 'error', 'startupCpuMs', 'idleCpuMs', 'openCpuMs', 'churn',
                                                 'switch', 'reload', 'tabCount', 'loadAvg', 'modErrors', 'openDialogs',
                                                 'profileCpuMsByMod')}), flush=True)


if __name__ == '__main__':
    main()

"""How much of Better Zen Folders' own code runs per tab event, and does it grow with the tab count?

Times BZF's code directly instead of sampling it (the profiler sometimes drops all of BZF's
samples; see perf_scaling_linux.py). In a fresh disposable Zen (perf_ab_linux.py's prefs and
staging) with only BZF installed, BZF's passes (refresh, synchronize, reconcile...) on every BZF
manager in the window are wrapped with a timer. Only time at the outermost BZF call counts, so
nested calls are not counted twice; BZF's wrappers of Zen functions (gBrowser.addTab, tab moves)
are not timed, since Zen's own work runs inside them. --all-methods times every BZF method,
which shows where the time goes but inflates the total (about 10,000 timed calls per tab event
with 20 folders).

The window has F folders of P tabs (--folders FxP, default 5x6; Zen pins folder tabs) plus N
ordinary background tabs with fixed titles (--churn: titles change every second, as in
perf_ab.py, and 10 s of that churn is timed too). At each N it does single events 0.3 s apart:
open one background tab (x10), move a tab (x6), close the opened tabs (x10), switch to a tab
(x10), and reports BZF's time per event (median, min, max) and the passes that took it.

Times are wall-clock time inside BZF's calls (performance.now), so a busy machine can only add
to them: compare medians, and read the max as interruptions.

    nice -n 10 python3 -I development/perf-audit-2026-11/tools/bzf_event_cost.py \\
        [--folders 5x6] [--tabs 30,100,300] [--churn] [--repeat 2] [--out FILE.jsonl]
"""
import argparse, json, os, shutil, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import perf_ab_linux as ab  # noqa: E402

SCRIPT = r"""
const done = arguments[arguments.length-1];
const COUNTS = arguments[0], CHURN = arguments[1], [FOLDERS, PER] = arguments[2], ALL_METHODS = arguments[3];
// By default only BZF's passes are timed: timing every small helper (about 10,000 calls per tab
// event with 20 folders) adds the timer's own cost and inflates the result.
const PASSES = /^(refresh|synchronize|synchronizeTabs|reconcileAll|reconcile|reconcileOnce|reconcileFolder|onFolderEvent|scheduleFromMutations|handleEvent|project|projectVisibility|captureTabRecord|captureClose|noteOpenedTab|finish|settle|begin)$/;
(async () => {
const w = Services.wm.getMostRecentWindow("navigator:browser");
const pause = ms => new Promise(r => w.setTimeout(r, ms));
await w.gZenWorkspaces.promiseInitialized;
await pause(3000);
const c = w.__betterZenFoldersController;
if (!c) return done({error: 'Better Zen Folders is not running'});
const gb = w.gBrowser, sp = Services.scriptSecurityManager.getSystemPrincipal();
const mk = i => 'data:text/html;charset=utf-8,' + encodeURIComponent(CHURN && i < 5000
  ? `<title>T${i}</title><script>let n=0;setInterval(()=>{document.title='T${i} '+(++n)},1000)<\/script>` : `<title>T${i}</title>`);
const add = i => gb.addTab(mk(i), {triggeringPrincipal: sp, inBackground: true, skipAnimation: true});
// FOLDERS folders of PER tabs (default 5 of 6).
for (let f = 0; f < FOLDERS; f++) {
  const tabs = Array.from({length: PER}, (_, k) => add(9000 + f * 100 + k));
  await w.gZenFolders.createFolder(tabs, {renameFolder: false, label: 'Folder ' + f});
  await pause(200);
}
// Wrap every method of every BZF manager (and the objects they hold) with a timer.
const stats = new Map(); let depth = 0, topMs = 0;
// Methods that call the Zen function they wrap (gBrowser.addTab, tab moves): not timed, since
// Zen's own work (and other listeners) runs inside them; BZF code they reach is timed by itself.
const PASSTHROUGH = new Set(['RelatedFolderTabsManager.openTab', 'FolderPinOriginHooks.transaction']);
const seen = new Set();
const wrapAll = (o, label) => {
  if (!o || typeof o !== 'object' || seen.has(o) || o === w || o instanceof w.Node) return;
  seen.add(o);
  const names = new Set();
  for (let p = Object.getPrototypeOf(o); p && p !== Object.prototype && p !== w.Object.prototype; p = Object.getPrototypeOf(p))
    for (const k of Object.getOwnPropertyNames(p)) if (!['constructor', 'start', 'destroy'].includes(k)) names.add(k);
  const cls = o.constructor?.name || label;
  if (!/^(Folder|Sticky|Restore|Related|Empty|Native|Collapsed|Moved|Move|Space|Subfolder|Hierarchy|BetterZen|Drag)/.test(cls)) return;
  for (const k of names) {
    if (!ALL_METHODS && !PASSES.test(k) && !PASSTHROUGH.has(cls + '.' + k)) continue;
    let fn; try { fn = o[k]; } catch { continue; }
    if (typeof fn !== 'function') continue;
    const key = cls + '.' + k;
    if (PASSTHROUGH.has(key)) {   // BZF's wrappers of Zen functions: Zen's own work runs inside
      o[k] = function (...args) {
        const saved = depth; depth = 0;   // BZF calls made from inside count on their own
        try { return fn.apply(this, args); } finally { depth = saved; }
      };
      continue;
    }
    o[k] = function (...args) {
      const t = w.performance.now(); depth++;
      try { return fn.apply(this, args); }
      finally {
        depth--; const d = w.performance.now() - t;
        const s = stats.get(key) || {n: 0, ms: 0}; s.n++; s.ms += d; stats.set(key, s);
        if (depth === 0) topMs += d;
      }
    };
  }
  for (const k of Object.keys(o)) { let v; try { v = o[k]; } catch { continue; } if (v && typeof v === 'object' && !Array.isArray(v)) wrapAll(v, k); }
};
for (const m of c.adapters.managers) wrapAll(m, 'manager');
const take = () => { const out = {top: topMs, by: Object.fromEntries(stats)}; topMs = 0; stats.clear(); return out; };
const results = [];
const ordinary = [];
for (const N of COUNTS) {
  while (ordinary.length < N) { ordinary.push(add(ordinary.length)); if (ordinary.length % 25 === 0) await pause(0); }
  await pause(5000); take();
  const ev = {open: [], move: [], close: [], select: []};
  const opened = [];
  for (let k = 0; k < 10; k++) { opened.push(add(5000 + k)); await pause(300); ev.open.push(take()); }
  for (let k = 0; k < 6; k++) { gb.moveTabTo(ordinary[(k * 41 + 7) % N], {tabIndex: 35 + (k * 53 + 13) % N}); await pause(300); ev.move.push(take()); }
  for (const tab of opened) { gb.removeTab(tab, {animate: false}); await pause(300); ev.close.push(take()); }
  for (let k = 0; k < 10; k++) { gb.selectedTab = ordinary[(k * 37 + 11) % N]; await pause(300); ev.select.push(take()); }
  const sum = list => {
    const tops = list.map(x => x.top).sort((a, b) => a - b);
    const by = {};
    for (const x of list) for (const [k, s] of Object.entries(x.by)) { by[k] ??= {n: 0, ms: 0}; by[k].n += s.n; by[k].ms += s.ms; }
    const top = Object.entries(by).sort((a, b) => b[1].ms - a[1].ms).slice(0, 8)
      .map(([k, s]) => `${k} ${(s.ms / list.length).toFixed(2)} ms, ${(s.n / list.length).toFixed(1)} calls`);
    return {medianMs: +tops[tops.length >> 1].toFixed(2), minMs: +tops[0].toFixed(2), maxMs: +tops[tops.length - 1].toFixed(2), perEvent: top};
  };
  const row = {tabs: gb.tabs.length, ordinary: N, open: sum(ev.open), move: sum(ev.move), close: sum(ev.close), select: sum(ev.select)};
  if (CHURN) { await pause(2000); take(); await pause(10000); row.churn10s = sum([take()]); }
  results.push(row);
}
done({results, folders: w.document.querySelectorAll('zen-folder').length});
})().catch(e => done({error: String(e) + '\n' + e.stack}));
"""


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--sets', type=Path, default=ab.zenprobe.HERE / 'perf-ab-2026-12')
    ap.add_argument('--set', default='only-better-zen-folders')
    ap.add_argument('--tabs', default='30,100,300')
    ap.add_argument('--repeat', type=int, default=1)
    ap.add_argument('--out', type=Path)
    ap.add_argument('--folders', default='5x6', help='folders x tabs per folder')
    ap.add_argument('--all-methods', action='store_true', help='time every BZF method (shows where time goes, but the timers inflate the total)')
    ap.add_argument('--churn', action='store_true', help='ordinary tabs retitle every second; adds 10 s of that churn per tab count')
    a = ap.parse_args()
    counts = [int(x) for x in a.tabs.split(',')]
    for _ in range(a.repeat):
        if ab.running_zens() >= 2:
            raise SystemExit('two disposable Zens are already running')
        load = os.getloadavg()[0]
        z = ab.zenprobe.Zen('bzf-cost', mods=ab.mod_folders(a.sets, a.set), prefs=ab.PREFS)
        try:
            z.m.sock.settimeout(900)
            z.m.command('Marionette:SetContext', {'value': 'chrome'})
            z.m.command('WebDriver:SetTimeouts', {'script': 880000})
            res = z.m.command('WebDriver:ExecuteAsyncScript', {'script': SCRIPT, 'args': [counts, a.churn, [int(x) for x in a.folders.split('x')], a.all_methods]}).get('value') or {}
            res['openDialogs'] = z.m.command('WebDriver:ExecuteScript', {'script': ab.DIALOGS, 'args': []}).get('value')
        finally:
            z.close()
            shutil.rmtree(z.profile, ignore_errors=True)
        res.update(set=a.set, churn=a.churn, foldersSpec=a.folders, allMethods=a.all_methods, loadAvg=round(load, 1), at=time.strftime('%Y-%m-%dT%H:%M:%S'))
        if a.out:
            with open(a.out, 'a', encoding='utf-8') as f:
                f.write(json.dumps(res) + '\n')
        print(json.dumps(res, indent=1), flush=True)


if __name__ == '__main__':
    main()

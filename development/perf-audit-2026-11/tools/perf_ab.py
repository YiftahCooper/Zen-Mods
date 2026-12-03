"""A/B perf benchmark: old vs new mod set in fresh disposable headless Zen profiles.

Never attaches to an existing browser; refuses if the port is occupied.
Usage: python -I perf_ab.py <order...>   e.g. none old new old new
"""
import importlib.util, json, os, shutil, socket, subprocess, sys, time, uuid
from pathlib import Path

# Paths. Originally hard-coded to the owner's Windows workspace; now set by environment
# variables, with defaults relative to this repository. Not re-run since 2026-11-07.
REPO = Path(__file__).resolve().parents[3]
ZEN = Path(os.environ.get("PERF_AB_ZEN", r"C:\Program Files\Zen Browser\zen.exe"))
BASE = Path(os.environ.get("PERF_AB_SETS", REPO / ".backup-scratch" / "perf-ab-2026-11"))
FIXTURE = Path(os.environ.get("PERF_AB_SINE_FIXTURE", REPO / ".backup-scratch" / "sine-chrome-fixture-fb0bd4c"))
WIRE = REPO / "development" / "define-word" / "tests" / "native" / "popup_probe.py"
PORT = 2871
spec = importlib.util.spec_from_file_location("wire", WIRE); wire = importlib.util.module_from_spec(spec); spec.loader.exec_module(wire)

BENCH = r"""
const done = arguments[arguments.length-1];
(async () => {
const w = Services.wm.getMostRecentWindow("navigator:browser");
const pause = ms => new Promise(r => w.setTimeout(r, ms));
const cpu = async () => (await ChromeUtils.requestProcInfo()).cpuTime / 1e6;
const out = {};
await pause(12000);
out.modMarkers = [...w.document.querySelectorAll('[id]')].map(n=>n.id).filter(id=>/appearance|glance|context-menu-editor|cme|zen-icons|bzf|better-zen/i.test(id)).slice(0,40);
out.sineMods = Object.keys(JSON.parse(await IOUtils.readUTF8(PathUtils.join(PathUtils.profileDir,'chrome','sine-mods','mods.json'))));
const gb = w.gBrowser, sp = Services.scriptSecurityManager.getSystemPrincipal();
let attr = 0, labelAttr = 0; gb.tabContainer.addEventListener('TabAttrModified', e => { attr++; if ((e.detail?.changed||[]).includes('label')) labelAttr++; });
const N = 300;
let c0 = cpu ? await cpu() : 0, t0 = performance.now();
const tabs = [];
for (let i = 0; i < N; i++) {
  const html = `<title>T${i}</title><script>let n=0;setInterval(()=>{document.title='T${i} '+(++n)},1000)<\/script>`;
  tabs.push(gb.addTab('data:text/html;charset=utf-8,' + encodeURIComponent(html), {triggeringPrincipal: sp, inBackground: true, skipAnimation: true}));
  if (i % 25 === 24) await pause(0);
}
out.openWallMs = performance.now() - t0; await pause(15000); out.openCpuMs = (await cpu()) - c0;
// Phase A: background title churn, idle user
attr = 0; labelAttr = 0; c0 = await cpu(); t0 = performance.now();
await pause(30000);
out.churn = {cpuMs: (await cpu()) - c0, wallMs: performance.now() - t0, tabAttrModified: attr, labelEvents: labelAttr};
// Phase B: 80 deterministic tab switches
const seq = Array.from({length: 80}, (_, k) => tabs[(k * 37 + 11) % N]);
c0 = await cpu(); t0 = performance.now(); const per = [];
for (const tab of seq) { const s = performance.now(); gb.selectedTab = tab; await new Promise(r => w.requestAnimationFrame(() => w.setTimeout(r, 0))); per.push(performance.now() - s); }
per.sort((a,b)=>a-b);
out.switch = {cpuMs: (await cpu()) - c0, wallMs: performance.now() - t0, medianMs: per[40], p90Ms: per[72], maxMs: per[79]};
// Phase C: reload 60 background tabs (page-load listeners)
await pause(3000); c0 = await cpu(); t0 = performance.now();
for (let k = 0; k < 60; k++) gb.reloadTab(tabs[(k * 5) % N]);
await pause(15000);
out.reload = {cpuMs: (await cpu()) - c0, wallMs: performance.now() - t0};
out.tabCount = gb.tabs.length;
done(out);
})().catch(e => done({error: String(e) + '\n' + e.stack}));
"""

def stage(kind, run):
    profile = run / "profile"; chrome = profile / "chrome"; chrome.mkdir(parents=True)
    for d in ("JS", "utils"): shutil.copytree(FIXTURE / d, chrome / d)
    mods = chrome / "sine-mods"; mods.mkdir(); entries = {}
    if kind != "none":
        for pkg in sorted((BASE / kind).iterdir()):
            theme = json.loads((pkg / "theme.json").read_text(encoding="utf-8"))
            shutil.copytree(pkg, mods / theme["id"])
            theme.update(enabled=True, origin="local", **{"no-updates": True}); entries[theme["id"]] = theme
    (mods / "mods.json").write_text(json.dumps(entries), encoding="utf-8")
    prefs = {"marionette.port": PORT, "browser.shell.checkDefaultBrowser": False, "browser.startup.page": 0,
        "browser.startup.homepage": "about:blank", "browser.startup.homepage_override.mstone": "ignore",
        "browser.aboutwelcome.enabled": False, "datareporting.policy.dataSubmissionEnabled": False,
        "toolkit.telemetry.enabled": False, "toolkit.legacyUserProfileCustomizations.stylesheets": True,
        "sine.auto-updates": False, "sine.engine.auto-update": False, "sine.mods.disable-all": False,
        "sine.allow-unsafe-js": True, "zen.welcome-screen.seen": True,
        "network.proxy.type": 1, "network.proxy.http": "127.0.0.1", "network.proxy.http_port": 9,
        "network.proxy.ssl": "127.0.0.1", "network.proxy.ssl_port": 9, "network.proxy.no_proxies_on": "",
        "browser.sessionstore.resume_from_crash": False, "app.update.auto": False, "app.update.enabled": False}
    (profile / "user.js").write_text("\n".join(f"user_pref({json.dumps(k)}, {json.dumps(v)});" for k, v in prefs.items()), encoding="utf-8")
    return profile

def run_one(kind):
    with socket.socket() as g:
        if g.connect_ex(("127.0.0.1", PORT)) == 0: raise SystemExit("port occupied")
    run = BASE / "runs" / f"{kind}-{uuid.uuid4().hex[:8]}"; profile = stage(kind, run)
    env = dict(os.environ, MOZ_HEADLESS="1", MOZ_HEADLESS_WIDTH="1440", MOZ_HEADLESS_HEIGHT="900", MOZ_REMOTE_ALLOW_SYSTEM_ACCESS="1")
    argv = [str(ZEN), "--headless", "--no-remote", "--new-instance", "--profile", str(profile), "--marionette", "--remote-allow-system-access", "about:blank"]
    log = open(run / "browser.log", "wb"); proc = subprocess.Popen(argv, stdout=log, stderr=subprocess.STDOUT, env=env)
    try:
        deadline = time.time() + 60; sock = None
        while time.time() < deadline:
            try: sock = socket.create_connection(("127.0.0.1", PORT), timeout=5); break
            except OSError: time.sleep(0.5)
        if not sock: raise RuntimeError("no marionette")
        sock.settimeout(300); c = wire.Marionette(sock)
        c.command("WebDriver:NewSession", {"capabilities": {"alwaysMatch": {}}})
        c.command("Marionette:SetContext", {"value": "chrome"})
        c.command("WebDriver:SetTimeouts", {"script": 280000})
        res = c.command("WebDriver:ExecuteAsyncScript", {"script": BENCH, "args": []})
        res = res.get("value", res)
        try: c.command("Marionette:Quit", {"flags": ["eForceQuit"]})
        except Exception: pass
    finally:
        try: proc.wait(20)
        except subprocess.TimeoutExpired: proc.kill(); proc.wait(10)
        log.close()
    res["kind"] = kind; res["run"] = str(run)
    (run / "result.json").write_text(json.dumps(res, indent=1), encoding="utf-8")
    return res

if __name__ == "__main__":
    results = []
    for kind in sys.argv[1:]:
        r = run_one(kind); results.append(r)
        print(json.dumps({k: r.get(k) for k in ("kind", "error", "openWallMs", "openCpuMs", "churn", "switch", "reload", "tabCount")}), flush=True)
        print("  mods:", r.get("sineMods"), "markers:", len(r.get("modMarkers") or []), flush=True)
    (BASE / f"summary-{int(time.time())}.json").write_text(json.dumps(results, indent=1), encoding="utf-8")

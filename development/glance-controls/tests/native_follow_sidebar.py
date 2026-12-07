"""Native checks for Glance Controls in a disposable headless Zen with Sine (Linux/WSL).

Checks Button Side and Follow the Sidebar (left-to-right, and right-to-left with Zen's
pseudo-bidi locale, normal and compact), the button order, and that both scripts survive
being loaded twice and unload cleanly through Sine's last unload callback.

Run from the collection checkout: python3 -I development/glance-controls/tests/native_follow_sidebar.py
Needs development/tools/setup-linux-zen.sh and a Sine checkout (see development/tools/zenprobe.py).
Set ZENPROBE_ZEN if the Zen build lives in another checkout. Never touches any other profile.
"""
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "development" / "tools"))
from zenprobe import Zen  # noqa: E402

PROBE = r"""
const [follow, side, rightSidebar] = arguments;
const SP = Services.scriptSecurityManager.getSystemPrincipal();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(30); } return false; };
const G = gZenGlanceManager;
if (G._animating || G.animatingOpen || gBrowser.selectedTab.hasAttribute("zen-glance-tab") || document.querySelector(".zen-glance-sidebar-container:not([hidden])")) {
  try { await G.closeGlance({onTabClose: true}); } catch (e) {}
  await sleep(400);
}
Services.prefs.setBoolPref("zen.tabs.vertical.right-side", rightSidebar);
Services.prefs.setStringPref("glance.position.side", side);
Services.prefs.setBoolPref("glance.position.follow-sidebar", follow);
// Sine copies dropdown values onto the page only when it rebuilds (its settings page does this).
try {
  const {default: sheets} = ChromeUtils.importESModule("chrome://userscripts/content/services/stylesheets.sys.mjs");
  await sheets.rebuildMods(false);
} catch (e) {}
await until(() => (document.documentElement.getAttribute("zen-right-side") === "true") === rightSidebar);
await until(() => document.querySelector(".sine-theme-strings")?.getAttribute("glance-position-side") === side, 3000);
await G.openGlance({url: "about:blank", clientX: 200, clientY: 200, width: 40, height: 40, triggeringPrincipal: SP});
await until(() => !G._animating && !G.animatingOpen);
await sleep(500);
const c = [...document.querySelectorAll(".zen-glance-sidebar-container")].find(e => e.getBoundingClientRect().width > 0);
if (!c) return {error: "no visible Glance buttons"};
const panel = c.parentElement.getBoundingClientRect();
const r = c.getBoundingClientRect();
const where = r.right <= panel.left + 1 ? "left" : r.left >= panel.right - 1 ? "right" : "inside";
const out = {where, sidebar: rightSidebar ? "right" : "left", attr: document.querySelector(".sine-theme-strings")?.getAttribute("glance-position-side")};
await G.closeGlance({onTabClose: true}); await sleep(400);
return out;
"""

# Follow the Sidebar must use the side the sidebar is really drawn on: in a right-to-left
# Zen the normal sidebar swaps sides, while compact mode floats it on the real side.
RTL_PROBE = r"""
const [follow, side, rightSidebar, compact, boolPrefs] = arguments;
const before = {};
for (const [k, v] of Object.entries(boolPrefs)) { before[k] = Services.prefs.getBoolPref(k, false); Services.prefs.setBoolPref(k, v); }
const SP = Services.scriptSecurityManager.getSystemPrincipal();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(30); } return false; };
const G = gZenGlanceManager;
Services.prefs.setBoolPref("zen.tabs.vertical.right-side", rightSidebar);
Services.prefs.setStringPref("glance.position.side", side);
Services.prefs.setBoolPref("glance.position.follow-sidebar", follow);
gZenCompactModeManager.preference = compact;
try {
  const {default: sheets} = ChromeUtils.importESModule("chrome://userscripts/content/services/stylesheets.sys.mjs");
  await sheets.rebuildMods(false);
} catch (e) {}
await until(() => (document.documentElement.getAttribute("zen-right-side") === "true") === rightSidebar);
await until(() => (document.documentElement.getAttribute("zen-compact-mode") === "true") === compact);
await sleep(800);
const t = document.getElementById("navigator-toolbox").getBoundingClientRect();
const sidebar = (t.left + t.right) / 2 < window.innerWidth / 2 ? "left" : "right";
await G.openGlance({url: "about:blank", clientX: 400, clientY: 300, width: 40, height: 40, triggeringPrincipal: SP});
await until(() => !G._animating && !G.animatingOpen);
await sleep(500);
const c = [...document.querySelectorAll(".zen-glance-sidebar-container")].find(e => e.getBoundingClientRect().width > 0);
const out = {dir: getComputedStyle(document.documentElement).direction, sidebar};
if (c) {
  const panel = c.parentElement.getBoundingClientRect(), r = c.getBoundingClientRect();
  out.where = r.right <= panel.left + 1 ? "left" : r.left >= panel.right - 1 ? "right" : "inside";
} else out.error = "no visible Glance buttons";
await G.closeGlance({onTabClose: true}); await sleep(400);
gZenCompactModeManager.preference = false; await sleep(400);
for (const [k, v] of Object.entries(before)) Services.prefs.setBoolPref(k, v);
await sleep(400);
return out;
"""

RTL_CASES = [
    # (follow, Button Side, sidebar on right?, compact?, expected side: "sidebar" or a side, other prefs)
    (True, "left", False, False, "sidebar", {}),
    (True, "left", True, False, "sidebar", {}),
    (True, "right", False, True, "sidebar", {}),
    (True, "right", True, True, "sidebar", {}),
    # Compact mode that hides only the top toolbar (two toolbars): the sidebar stays put.
    (True, "left", False, True, "sidebar", {"zen.view.use-single-toolbar": False, "zen.view.compact.hide-tabbar": False,
                                            "zen.view.compact.hide-toolbar": True}),
    (True, "left", True, True, "sidebar", {"zen.view.use-single-toolbar": False, "zen.view.compact.hide-tabbar": False,
                                           "zen.view.compact.hide-toolbar": True}),
    (False, "left", False, False, "left", {}),    # Button Side stays a real side on screen
    (False, "right", True, False, "right", {}),
]

# Load both scripts a second time, as Sine can (Sine #790), then unload them the way Sine
# does: it keeps only the callback registered last for each script and window.
RELOAD_PROBE = r"""
const SP = Services.scriptSecurityManager.getSystemPrincipal();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(30); } return false; };
const G = gZenGlanceManager, M = SineAPI.manager;
const BASE = "chrome://sine/content/glance-button-position/";
const FILES = ["button-order.uc.js", "copy-url.uc.js"];
const COPY = ".glance-position-copy-url";
const load = (file, target = window) => Services.scriptloader.loadSubScriptWithOptions(BASE + file, {target, ignoreCache: true});
const name = b => b.classList.contains("glance-position-copy-url") ? "copy" : b.classList.contains("zen-glance-sidebar-close") ? "close"
  : b.classList.contains("zen-glance-sidebar-open") ? "expand" : b.classList.contains("zen-glance-sidebar-split") ? "split" : "other";
const visible = () => [...document.querySelectorAll(".zen-glance-sidebar-container")].find(e => e.getBoundingClientRect().width > 0);
// Each copy of the Copy URL script that handles a click sets the tooltip once.
async function handlers(button) {
  let n = 0;
  const mo = new MutationObserver(records => { n += records.length; });
  mo.observe(button, {attributes: true, attributeFilter: ["tooltiptext"]});
  const ev = document.createEvent("XULCommandEvent");
  ev.initCommandEvent("command", true, true, window, 0, false, false, false, false, 0, null, 0);
  button.dispatchEvent(ev);
  await sleep(50); mo.disconnect();
  return n;
}
const out = {};
Services.prefs.setStringPref("glance.position.order", "close,expand,split,copy");
await G.openGlance({url: "about:blank", clientX: 400, clientY: 300, width: 40, height: 40, triggeringPrincipal: SP});
await until(() => !G._animating && !G.animatingOpen); await sleep(500);
for (const f of FILES) load(f);
await sleep(300);
let c = visible();
const template = document.getElementById("zen-glance-sidebar-template").content;
out.loadedTwice = {copyButtons: c.querySelectorAll(COPY).length, templateCopy: template.querySelectorAll(COPY).length,
                   clickHandlers: await handlers(c.querySelector(COPY))};
Services.prefs.setStringPref("glance.position.order", "copy,split,expand,close");
await sleep(300);
out.loadedTwice.order = [...c.children].map(name).join(",");
await G.closeGlance({onTabClose: true}); await sleep(400);

// Settings page: load the script twice into the open settings dialog.
const tab = gBrowser.addTrustedTab("about:preferences"); gBrowser.selectedTab = tab;
const item = () => tab.linkedBrowser.contentWindow?.document?.querySelector('.sineItem[mod-id="glance-button-position"]');
await until(() => item());
const w = tab.linkedBrowser.contentWindow;
w.gotoPref("paneSineMods"); await sleep(600);
item().querySelector(".sineItemConfigureButton").click();
await until(() => w.document.getElementById("glance-button-order-list"));
load("button-order.uc.js", w);
await sleep(300);
const d = w.document;
out.settingsTwice = {lists: d.querySelectorAll("#glance-button-order-list").length,
                     arrows: d.querySelectorAll("#glance-button-order-list button").length};
await M.triggerUnloadListener(BASE + "button-order.uc.js", w);
await sleep(200);
const marker = d.getElementById("glance-button-controls");
out.settingsUnloaded = {lists: d.querySelectorAll("#glance-button-order-list").length,
  checkboxesBack: ["close", "expand", "split", "copy"].every((k, i) => {
    let e = marker; for (let j = 0; j <= i; j++) e = e?.nextElementSibling; return e?.id === `glance-position-show-${k}`; })};
gBrowser.removeTab(tab); await sleep(300);

// Unload in the browser window: nothing of the mod's scripts may keep running.
Services.prefs.setStringPref("glance.position.order", "close,expand,split,copy");
for (const f of FILES) await M.triggerUnloadListener(BASE + f, window);
await sleep(200);
await G.openGlance({url: "about:blank", clientX: 400, clientY: 300, width: 40, height: 40, triggeringPrincipal: SP});
await until(() => !G._animating && !G.animatingOpen); await sleep(500);
c = visible();
const stray = document.createXULElement("toolbarbutton");
stray.className = "glance-position-copy-url"; stray.setAttribute("tooltiptext", "x");
out.unloaded = {copyButtons: document.querySelectorAll(COPY).length, templateCopy: template.querySelectorAll(COPY).length,
                measured: document.querySelectorAll("[glance-position-measured]").length};
c.append(stray);
out.unloaded.clickHandlers = await handlers(stray);
stray.remove();
Services.prefs.setStringPref("glance.position.order", "split,close,expand,copy");
await sleep(300);
out.unloaded.order = [...c.children].map(name).join(",");
await G.closeGlance({onTabClose: true}); await sleep(400);
return out;
"""

RELOAD_EXPECT = {
    "loadedTwice": {"copyButtons": 1, "templateCopy": 1, "clickHandlers": 1, "order": "copy,split,expand,close"},
    "settingsTwice": {"lists": 1, "arrows": 8},
    "settingsUnloaded": {"lists": 0, "checkboxesBack": True},
    "unloaded": {"copyButtons": 0, "templateCopy": 0, "measured": 0, "clickHandlers": 0, "order": "close,expand,split"},
}

ORDER_PROBE = r"""
const SP = Services.scriptSecurityManager.getSystemPrincipal();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const G = gZenGlanceManager;
Services.prefs.setStringPref("glance.position.order", arguments[0]);
await sleep(300);
await G.openGlance({url: "about:blank", clientX: 200, clientY: 200, width: 40, height: 40, triggeringPrincipal: SP});
await sleep(1500);
const c = [...document.querySelectorAll(".zen-glance-sidebar-container")].find(e => e.getBoundingClientRect().width > 0);
const name = b => b.classList.contains("glance-position-copy-url") ? "copy" : b.classList.contains("zen-glance-sidebar-close") ? "close"
  : b.classList.contains("zen-glance-sidebar-open") ? "expand" : b.classList.contains("zen-glance-sidebar-split") ? "split" : b.className;
const out = c ? [...c.children].map(name) : "no visible Glance buttons";
await G.closeGlance({onTabClose: true}); await sleep(400);
return out;
"""

CASES = [
    # (follow, Button Side, sidebar on right?, expected side of the panel)
    (False, "left", False, "left"),
    (False, "right", False, "right"),
    (False, "left", True, "left"),
    (False, "right", True, "right"),
    (True, "right", False, "left"),
    (True, "left", True, "right"),
    (True, "right", True, "right"),
    (True, "left", False, "left"),
    (False, "left", False, "left"),  # switching it off again restores Button Side
]


def main():
    mod = REPO / "glance-controls"
    fails = 0
    total = [len(CASES)]
    with Zen("glance-follow-sidebar", mods=[mod]) as z:
        z.ready()
        wrap = "const args = arguments; return (async (arguments) => { %s })(args);"
        for follow, side, right, want in CASES:
            got = z.m.chrome(wrap % PROBE, follow, side, right)
            ok = isinstance(got, dict) and got.get("where") == want
            fails += not ok
            bar = "right" if right else "left"
            print(("PASS" if ok else "FAIL"), f"follow={follow} side={side} sidebar={bar} -> want {want}", "" if ok else got, flush=True)
        # Button order, including Expand (Zen 1.25 renamed its command to cmd_zenExpand).
        for order in ("close,expand,split,copy", "copy,split,expand,close"):
            got = z.m.chrome(wrap % ORDER_PROBE, order)
            ok = got == order.split(",")
            fails += not ok
            total[0] += 1
            print(("PASS" if ok else "FAIL"), f"order {order}", "" if ok else got, flush=True)
        # Loaded twice, then unloaded (runs last: it leaves the scripts unloaded).
        got = z.m.chrome(wrap % RELOAD_PROBE)
        for key, want in RELOAD_EXPECT.items():
            ok = isinstance(got, dict) and got.get(key) == want
            fails += not ok
            total[0] += 1
            print(("PASS" if ok else "FAIL"), f"reload: {key}", "" if ok else got.get(key) if isinstance(got, dict) else got, flush=True)
    # Right-to-left Zen (pseudo-bidi locale: English text, mirrored layout).
    with Zen("glance-follow-sidebar-rtl", mods=[mod], prefs={"intl.l10n.pseudo": "bidi"}) as z:
        z.ready()
        wrap = "const args = arguments; return (async (arguments) => { %s })(args);"
        for follow, side, right, compact, want, extra in RTL_CASES:
            got = z.m.chrome(wrap % RTL_PROBE, follow, side, right, compact, extra)
            expect = got.get("sidebar") if want == "sidebar" and isinstance(got, dict) else want
            ok = isinstance(got, dict) and got.get("dir") == "rtl" and got.get("where") == expect
            fails += not ok
            total[0] += 1
            bar = "right" if right else "left"
            print(("PASS" if ok else "FAIL"), f"rtl follow={follow} side={side} sidebar-pref={bar} compact={compact}{' (top toolbar only)' if extra else ''} -> want {want}"
                  + (f" ({expect})" if want == "sidebar" else ""), "" if ok else got, flush=True)
    print(f"{total[0] - fails}/{total[0]} passed")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())

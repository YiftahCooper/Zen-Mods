"""Native checks for Glance Controls in a disposable headless Zen with Sine (Linux/WSL).

Checks Button Side and its Follow the Sidebar choice (left-to-right, and right-to-left with
Zen's pseudo-bidi locale, normal and compact), applied at once without a Sine rebuild; the
default for a new install, an existing install and the 0.4.7 checkbox carried over; the
button order; large buttons staying inside a narrow or short window; that both scripts
survive being loaded twice and unload cleanly through Sine's last unload callback; and
Glance Bubbles' Minimise button moved and hidden, with the two mods in both load orders and
each loaded twice.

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
// No Sine rebuild: since 0.5.0 the side applies as soon as the preference changes.
await until(() => (document.documentElement.getAttribute("zen-right-side") === "true") === rightSidebar);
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
    # follow=True is 0.4.7's checkbox; Button Side "follow" is the same since 0.5.0.
    (False, "follow", False, False, "sidebar", {}),
    (False, "follow", True, False, "sidebar", {}),
    (False, "follow", True, True, "sidebar", {}),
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
                     arrows: d.querySelectorAll("#glance-button-order-list button").length,
                     minimiseRowHidden: d.querySelector('#glance-button-order-list [data-button="minimise"]')?.hidden};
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
    "settingsTwice": {"lists": 1, "arrows": 10, "minimiseRowHidden": True},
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
    (False, "follow", False, "left"),
    (False, "follow", True, "right"),
    (False, "right", True, "right"),
    (False, "follow", True, "right"),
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


# Large buttons in a narrow or short window: the column stays inside the content area (never
# over the sidebar, never past the window's edge) and inside the Glance's height.
FIT_PROBE = r"""
const [w, h, scale, side, rightSidebar, compact] = arguments;
const SP = Services.scriptSecurityManager.getSystemPrincipal();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(30); } return false; };
const G = gZenGlanceManager, P = Services.prefs;
P.setBoolPref("zen.tabs.vertical.right-side", rightSidebar);
P.setStringPref("glance.position.side", side);
P.setStringPref("glance.position.scale", String(scale));
P.setStringPref("glance.position.percent", "50");
gZenCompactModeManager.preference = compact;
// Size and height reach the page as CSS variables when Sine rebuilds (its settings page does this).
await SineAPI.manager.rebuildMods(false, false);
window.resizeTo(w, h); await sleep(900);
await G.openGlance({url: "about:blank", clientX: 300, clientY: 300, width: 40, height: 40, triggeringPrincipal: SP});
await until(() => !G._animating && !G.animatingOpen); await sleep(900);
const c = [...document.querySelectorAll(".zen-glance-sidebar-container")].find(e => e.getBoundingClientRect().width > 0);
const R = e => { const b = e.getBoundingClientRect(); return {l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width}; };
const out = {};
if (c) {
  const col = R(c), panel = R(c.parentElement), area = R(document.getElementById("tabbrowser-tabpanels"));
  const btn = [...c.children].find(b => b.getBoundingClientRect().width > 0);
  out.where = (col.l + col.r) / 2 < (panel.l + panel.r) / 2 ? "left" : "right";
  out.inside = col.l >= area.l - 0.5 && col.r <= area.r + 0.5;
  out.inHeight = col.t >= panel.t - 0.5 && col.b <= panel.b + 0.5;
  out.button = Math.round(btn.getBoundingClientRect().width);
  out.touchesPanel = out.where === "left" ? Math.abs(col.r - panel.l) < 1 : Math.abs(col.l - panel.r) < 1;
  out.window = [innerWidth, innerHeight];
} else out.error = "no visible Glance buttons";
await G.closeGlance({onTabClose: true}); await sleep(400);
gZenCompactModeManager.preference = false;
for (const k of ["scale", "percent"]) P.clearUserPref("glance.position." + k);
await SineAPI.manager.rebuildMods(false, false);
P.setBoolPref("zen.tabs.vertical.right-side", false);
window.resizeTo(1280, 800); await sleep(600);
return out;
"""

FIT_CASES = [
    # (width, height, scale, Button Side, sidebar on right?, compact?) -> expectations
    (1280, 800, 1, "left", False, False, dict(button=32, touchesPanel=True)),     # normal size: unchanged
    (900, 800, 3, "left", False, False, dict(button=96)),                         # over the sidebar before
    (900, 800, 3, "right", False, False, dict(button=96)),                        # past the window's edge before
    (900, 800, 3, "follow", True, False, dict(button=96)),
    (900, 800, 2, "right", True, False, dict(button=64)),
    (900, 800, 3, "left", False, True, dict(button=96)),
    (900, 520, 3, "left", False, False, dict(smaller=True)),                      # too tall: smaller buttons
]

# Sine writes each setting's default when it draws the mod's settings: a new install gets
# Follow the Sidebar; an install that already has a side saved keeps it.
DEFAULT_PROBE = r"""
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(50); } return false; };
const P = Services.prefs, SP = Services.scriptSecurityManager.getSystemPrincipal(), G = gZenGlanceManager;
const out = {before: P.prefHasUserValue("glance.position.side") ? P.getStringPref("glance.position.side") : null,
             followBefore: P.prefHasUserValue("glance.position.follow-sidebar")};
const tab = gBrowser.addTrustedTab("about:preferences"); gBrowser.selectedTab = tab;
const item = () => tab.linkedBrowser.contentWindow?.document?.querySelector('.sineItem[mod-id="glance-button-position"]');
await until(() => item()); await sleep(800);
out.after = P.prefHasUserValue("glance.position.side") ? P.getStringPref("glance.position.side") : null;
out.follow = P.prefHasUserValue("glance.position.follow-sidebar");
const menu = item().querySelector('#glance-position-side menulist');
out.shown = menu?.getAttribute("label");
gBrowser.removeTab(tab); await sleep(300);
P.setBoolPref("zen.tabs.vertical.right-side", true); await sleep(600);
await G.openGlance({url: "about:blank", clientX: 300, clientY: 300, width: 40, height: 40, triggeringPrincipal: SP});
await until(() => !G._animating && !G.animatingOpen); await sleep(600);
const c = [...document.querySelectorAll(".zen-glance-sidebar-container")].find(e => e.getBoundingClientRect().width > 0);
const col = c.getBoundingClientRect(), panel = c.parentElement.getBoundingClientRect();
out.where = col.right <= panel.left + 1 ? "left" : col.left >= panel.right - 1 ? "right" : "inside";
await G.closeGlance({onTabClose: true}); await sleep(400);
return out;
"""

DEFAULT_CASES = [
    # (name, prefs in the profile before the mod starts, expected)
    ("new install", {}, dict(before=None, after="follow", shown="Follow the Sidebar", where="right")),
    ("existing install, side saved as Left", {"glance.position.side": "left"},
     dict(before="left", after="left", shown="Left", where="left")),
    ("0.4.7 with Follow the Sidebar ticked", {"glance.position.side": "left", "glance.position.follow-sidebar": True},
     dict(before="follow", followBefore=False, after="follow", follow=False, where="right")),
    ("0.4.7 with Follow the Sidebar unticked", {"glance.position.side": "right", "glance.position.follow-sidebar": False},
     dict(before="right", followBefore=False, after="right", where="right")),
]

# First use, before Sine has ever shown the settings, with the tab sidebar on the right (so
# Follow the Sidebar puts the buttons on the right and Left on the left). Then the settings:
# what Button Side shows and whether 0.4.7's checkbox is listed. `untick` then unticks that
# checkbox and looks again. Runs with JavaScript and without (CSS only).
FIRST_USE_PROBE = r"""
const [untick] = arguments;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(50); } return false; };
const P = Services.prefs, SP = Services.scriptSecurityManager.getSystemPrincipal(), G = gZenGlanceManager;
const side = () => P.getPrefType("glance.position.side") ? P.getStringPref("glance.position.side") : null;
const legacy = () => P.prefHasUserValue("glance.position.follow-sidebar") ? P.getBoolPref("glance.position.follow-sidebar") : null;
async function where() {
  await G.openGlance({url: "about:blank", clientX: 300, clientY: 300, width: 40, height: 40, triggeringPrincipal: SP});
  await until(() => !G._animating && !G.animatingOpen); await sleep(600);
  const c = [...document.querySelectorAll(".zen-glance-sidebar-container")].find(e => e.getBoundingClientRect().width > 0);
  const col = c.getBoundingClientRect(), panel = c.parentElement.getBoundingClientRect();
  await G.closeGlance({onTabClose: true}); await sleep(400);
  return col.right <= panel.left + 1 ? "left" : col.left >= panel.right - 1 ? "right" : "inside";
}
const out = {js: !!window.__glanceControlsButtonOrder, where: await where(), side: side(), legacy: legacy()};
const tab = gBrowser.addTrustedTab("about:preferences"); gBrowser.selectedTab = tab;
const doc = () => tab.linkedBrowser.contentWindow?.document;
const item = () => doc()?.querySelector('.sineItem[mod-id="glance-button-position"]');
await until(() => item()?.querySelector("#glance-position-side menulist")); await sleep(800);
const row = () => item().querySelector("#glance-position-follow-sidebar");
out.shown = item().querySelector("#glance-position-side menulist").getAttribute("label");
const shown = () => !!row() && tab.linkedBrowser.contentWindow.getComputedStyle(row()).display !== "none";
out.legacyRow = shown();
if (untick) {
  row().click(); await sleep(400);
  out.legacyRowAfter = shown();
  gBrowser.selectedTab = gBrowser.tabs[0]; await sleep(300);
  out.whereAfter = await where();
  out.legacyAfter = legacy();
}
gBrowser.removeTab(tab); await sleep(300);
return out;
"""

FIRST_USE_CASES = [
    # (name, CSS only?, prefs before the mod starts, untick?, expected)
    ("new install", False, {}, False, dict(where="right", side=None, shown="Follow the Sidebar", legacyRow=False)),
    ("side saved empty", False, {"glance.position.side": ""}, False, dict(where="right", side="follow", shown="Follow the Sidebar")),
    ("side saved unknown", False, {"glance.position.side": "middle"}, False, dict(where="right", side="follow", shown="Follow the Sidebar")),
    ("0.4.7 unticked, no side saved", False, {"glance.position.follow-sidebar": False}, False,
     dict(where="left", side="left", legacy=None, shown="Left", legacyRow=False)),
    ("0.4.7 ticked, Left saved", False, {"glance.position.side": "left", "glance.position.follow-sidebar": True}, False,
     dict(where="right", side="follow", legacy=None, shown="Follow the Sidebar", legacyRow=False)),
    ("new install", True, {}, False, dict(js=False, where="right", side=None, shown="Follow the Sidebar", legacyRow=False)),
    ("side saved unknown", True, {"glance.position.side": "middle"}, False, dict(js=False, where="right")),
    # (Sine then saves Follow the Sidebar as the missing side's default; without JavaScript
    # nothing can tell that from a choice. Only reachable by resetting the side by hand.)
    ("0.4.7 unticked, no side saved", True, {"glance.position.follow-sidebar": False}, False, dict(js=False, where="left", legacyRow=False)),
    ("0.4.7 ticked, Left saved; then unticked", True, {"glance.position.side": "left", "glance.position.follow-sidebar": True}, True,
     dict(js=False, where="right", shown="Left", legacyRow=True, legacyRowAfter=False, whereAfter="left", legacyAfter=False)),
    ("Right saved", True, {"glance.position.side": "right"}, False, dict(js=False, where="right", shown="Right")),
]

# Without JavaScript nothing measures the column: CSS alone must keep large buttons inside.
CSS_FIT_CASES = [
    (900, 800, 3, "left", False, False, dict(button=96)),
    (900, 800, 3, "right", False, False, dict(button=96)),
    (900, 800, 3, "follow", True, False, dict(button=96)),
    (900, 480, 3, "left", False, False, dict(smaller=True)),
]

# Glance Controls with Glance Bubbles: Minimise moved and hidden like the other buttons; each
# mod loaded twice; Glance Controls unloaded. Run once per load order.
TOGETHER_PROBE = r"""
const SP = Services.scriptSecurityManager.getSystemPrincipal();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(30); } return false; };
const G = gZenGlanceManager, P = Services.prefs, M = SineAPI.manager;
const GC = "chrome://sine/content/glance-button-position/", GB = "chrome://sine/content/glance-bubbles/";
const load = url => Services.scriptloader.loadSubScriptWithOptions(url, {target: window, ignoreCache: true});
const name = b => b.classList.contains("glance-position-copy-url") ? "copy" : b.classList.contains("glance-bubbles-minimise") ? "minimise"
  : b.classList.contains("zen-glance-sidebar-close") ? "close" : b.classList.contains("zen-glance-sidebar-open") ? "expand"
  : b.classList.contains("zen-glance-sidebar-split") ? "split" : "other";
const home = gBrowser.addTab("about:blank", {triggeringPrincipal: SP}); gBrowser.selectedTab = home; await sleep(500);
async function look(minimise = false) {
  await G.openGlance({url: "about:blank", clientX: 300, clientY: 300, width: 40, height: 40, triggeringPrincipal: SP});
  await until(() => !G._animating && !G.animatingOpen); await sleep(500);
  const page = gBrowser.selectedTab;
  const c = [...document.querySelectorAll(".zen-glance-sidebar-container")].find(e => e.getBoundingClientRect().width > 0);
  const shown = [...c.children].filter(b => b.getBoundingClientRect().width > 0);
  const size = b => Math.round(b.getBoundingClientRect().width);
  const m = c.querySelector(".glance-bubbles-minimise");
  const out = {order: shown.map(name).join(","), minimiseButtons: c.querySelectorAll(".glance-bubbles-minimise").length,
               copyButtons: c.querySelectorAll(".glance-position-copy-url").length,
               sameSize: !m || !shown.includes(m) || size(m) === size(c.querySelector(".zen-glance-sidebar-close"))};
  if (minimise) {
    m.doCommand(); await sleep(0); await until(() => !gGlanceBubbles.busy); await sleep(300);
    out.minimised = page.hidden && gGlanceBubbles.pages.some(([p]) => p === page);
    await gGlanceBubbles.closePage(page); await sleep(300);
  } else { await G.closeGlance({onTabClose: true}); await sleep(400); }
  return out;
}
const out = {};
P.setStringPref("glance.position.order", "close,expand,split,copy");
out.default = await look();
P.setStringPref("glance.position.order", "minimise,close,expand,split,copy");
out.moved = await look(true);
P.setBoolPref("glance.position.show.minimise", false);
out.hidden = await look();
P.setBoolPref("glance.position.show.minimise", true);
load(GB + "glance-bubbles.uc.js"); await sleep(400);
out.bubblesTwice = await look(true);
for (const f of ["button-order.uc.js", "copy-url.uc.js"]) load(GC + f);
await sleep(400);
out.controlsTwice = await look(true);
for (const f of ["button-order.uc.js", "copy-url.uc.js"]) await M.triggerUnloadListener(GC + f, window);
await sleep(300);
out.controlsOff = await look(true);
// Settings: the Minimise row shows, with Glance Bubbles installed.
const tab = gBrowser.addTrustedTab("about:preferences"); gBrowser.selectedTab = tab;
const item = () => tab.linkedBrowser.contentWindow?.document?.querySelector('.sineItem[mod-id="glance-button-position"]');
await until(() => item()); await until(() => tab.linkedBrowser.contentWindow.document.getElementById("glance-button-order-list"));
const row = tab.linkedBrowser.contentWindow.document.querySelector('#glance-button-order-list [data-button="minimise"]');
out.settingsRow = !!row && !row.hidden && row.textContent.includes("Minimise (Glance Bubbles)");
gBrowser.removeTab(tab); gBrowser.removeTab(home); await sleep(300);
const errors = Services.console.getMessageArray().filter(m => m instanceof Ci.nsIScriptError && !(m.flags & 1)
  && /glance-button-position|glance-bubbles/.test(m.sourceName + " " + m.errorMessage)).map(m => m.errorMessage);
out.errors = errors;
return out;
"""

TOGETHER_EXPECT = {
    "default": {"order": "close,expand,split,copy,minimise", "minimiseButtons": 1, "copyButtons": 1, "sameSize": True},
    "moved": {"order": "minimise,close,expand,split,copy", "minimiseButtons": 1, "copyButtons": 1, "sameSize": True, "minimised": True},
    "hidden": {"order": "close,expand,split,copy", "minimiseButtons": 1, "copyButtons": 1, "sameSize": True},
    "bubblesTwice": {"order": "minimise,close,expand,split,copy", "minimiseButtons": 1, "copyButtons": 1, "sameSize": True, "minimised": True},
    "controlsTwice": {"order": "minimise,close,expand,split,copy", "minimiseButtons": 1, "copyButtons": 1, "sameSize": True, "minimised": True},
    "controlsOff": {"order": "close,expand,split,minimise", "minimiseButtons": 1, "copyButtons": 0, "sameSize": True, "minimised": True},
    "settingsRow": True,
    "errors": [],
}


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
    wrap = "const args = arguments; return (async (arguments) => { %s })(args);"
    # Large buttons in narrow and short windows.
    with Zen("glance-fit", mods=[mod]) as z:
        z.ready()
        for w, h, scale, side, right, compact, want in FIT_CASES:
            got = z.m.chrome(wrap % FIT_PROBE, w, h, scale, side, right, compact)
            ok = isinstance(got, dict) and got.get("inside") and got.get("inHeight")
            if "button" in want:
                ok = ok and got.get("button") == want["button"]
            if "smaller" in want:
                ok = ok and 32 < got.get("button", 0) < 96
            if "touchesPanel" in want:
                ok = ok and got.get("touchesPanel") is True
            fails += not ok
            total[0] += 1
            print(("PASS" if ok else "FAIL"), f"fit {w}x{h} size {scale} side={side} sidebar={'right' if right else 'left'}"
                  f"{' compact' if compact else ''}", "" if ok else got, flush=True)
    # The default side: new install, existing install, and 0.4.7's checkbox carried over.
    for label, prefs, want in DEFAULT_CASES:
        with Zen("glance-default", mods=[mod], prefs=prefs) as z:
            z.ready()
            got = z.m.chrome(wrap % DEFAULT_PROBE)
            ok = isinstance(got, dict) and all(got.get(k) == v for k, v in want.items())
            fails += not ok
            total[0] += 1
            print(("PASS" if ok else "FAIL"), f"default side: {label}", "" if ok else got, flush=True)
    # First use before the settings were ever shown, with and without JavaScript.
    for label, css_only, prefs, untick, want in FIRST_USE_CASES:
        prefs = dict(prefs, **{"zen.tabs.vertical.right-side": True})
        if css_only:
            prefs["sine.allow-unsafe-js"] = False
        with Zen("glance-first-use", mods=[mod], prefs=prefs) as z:
            z.ready()
            got = z.m.chrome(wrap % FIRST_USE_PROBE, untick)
            ok = isinstance(got, dict) and all(got.get(k) == v for k, v in want.items())
            fails += not ok
            total[0] += 1
            print(("PASS" if ok else "FAIL"), f"first use{' (CSS only)' if css_only else ''}: {label}", "" if ok else got, flush=True)
    # Large buttons without JavaScript.
    with Zen("glance-fit-css", mods=[mod], prefs={"sine.allow-unsafe-js": False}) as z:
        z.ready()
        for w, h, scale, side, right, compact, want in CSS_FIT_CASES:
            got = z.m.chrome(wrap % FIT_PROBE, w, h, scale, side, right, compact)
            ok = isinstance(got, dict) and got.get("inside") and got.get("inHeight")
            if "button" in want:
                ok = ok and got.get("button") == want["button"]
            if "smaller" in want:
                ok = ok and 32 < got.get("button", 0) < 96
            fails += not ok
            total[0] += 1
            print(("PASS" if ok else "FAIL"), f"fit (CSS only) {w}x{h} size {scale} side={side} sidebar={'right' if right else 'left'}",
                  "" if ok else got, flush=True)
    # With Glance Bubbles, in both load orders.
    bubbles = REPO / "glance-bubbles"
    for mods in ([mod, bubbles], [bubbles, mod]):
        with Zen("glance-with-bubbles", mods=mods) as z:
            z.ready()
            got = z.m.chrome(wrap % TOGETHER_PROBE)
            first = "Glance Controls" if mods[0] == mod else "Glance Bubbles"
            for key, want in TOGETHER_EXPECT.items():
                ok = isinstance(got, dict) and got.get(key) == want
                fails += not ok
                total[0] += 1
                print(("PASS" if ok else "FAIL"), f"with Glance Bubbles ({first} loads first): {key}",
                      "" if ok else got.get(key) if isinstance(got, dict) else got, flush=True)
    print(f"{total[0] - fails}/{total[0]} passed")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())

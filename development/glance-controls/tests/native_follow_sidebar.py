"""Native check for Follow the Sidebar in a disposable headless Zen with Sine (Linux/WSL).

Run from the collection checkout: python3 -I glance-controls/development/tests/native_follow_sidebar.py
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
    print(f"{total[0] - fails}/{total[0]} passed")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())

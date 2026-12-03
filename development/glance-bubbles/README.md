# Glance Bubbles: design notes

Status on 2026-12-03: design agreed with the owner; no code yet. Next step is a small test
build that proves the risky mechanics (see "Plan").

## The idea

Glance opens a link as a floating preview over the current tab, and the page can take a
while to load. Glance Bubbles adds a **Minimise** action: the Glance shrinks to a small
round bubble (like Android chat bubbles), the page keeps loading, and clicking the bubble
brings it back as a normal Glance. The bubble can be dragged around.

Glance itself is unchanged: same triggers, same overlay, same buttons, same rules.

**Gap it fills.** A Glance already survives switching to another tab. What it blocks is
the page you opened it from: you can't keep reading that page while the link loads.

**Prior art (searched 2026-12-03):** nothing minimises a Glance. Checked: GitHub code
search for minimise/bubble code using `gZenGlanceManager`; the Sine store (72 mods; the
only Glance mod, Glance Plus, chooses which links open in a Glance); Zen docs, issues and
discussions. Related but different: Little Zen (a separate mini window, Zen 1.25b), Zia's
Glance thumbnails docked in the sidebar (`z1n-k/zia`), the GoPeek extension (its own
previews that collapse into a bubble).

## Owner's decisions (2026-12-03)

- **Bubbles belong to the tab they came from**, like Glance itself: leave the tab and its
  bubbles go with it; come back and they're there.
- **After a restart, minimised pages come back as bubbles on their tab.** (A normal Glance
  comes back as an ordinary tab; see below.)
- The owner rarely uses more than one Zen window: multi-window must not break, but is low
  priority.
- Glance Bubbles is its own mod. Glance Controls can learn to position the Minimise button
  later, as a separate change.

## How Zen's Glance works (Zen 1.25b, `ZenGlanceManager.mjs`)

- **A Glance is a real tab.** `#createBrowserElement` adds a tab (or reuses `existingTab`),
  `#configureNewTab` moves it inside the parent tab's `.tab-content`, and sets
  `zen-glance-tab` on it and the same `glance-id` on it and its parent. While a Glance
  shows, the selected tab is the Glance tab.
- **One Glance per parent tab**, and `openGlance` returns early while any Glance browser is
  current. When the sidebar is fully hidden (`gZenVerticalTabsManager.hidesTabsToolbar`)
  it refuses existing tabs entirely.
- **Zen re-shows a tab's Glance whenever you return to that tab** (`onLocationChange`).
  Keeping a minimised page as a real Glance would fight this on every visit.
- **Public methods** (private `#` members are unreachable from a mod):
  `openGlance(data, existingTab, ownerTab)` (Zen itself reopens an existing tab as a
  Glance this way), `closeGlance(...)`, `quickCloseGlance()`, `quickOpenGlance()`,
  `fullyOpenGlance({forSplit})`, `splitGlance()`, `getTabOrGlanceParent/Child(tab)`,
  `manageTabClose(tab)`.
- **`fullyOpenGlance` is not a quiet conversion.** It selects the page as a full tab,
  plays the sidebar "new tab" animation, moves it after the parent, rewrites
  `zen-workspace-id` to the active Space, and pins it into the parent's folder when
  `zen.folders.owned-tabs-in-folder` is on. `forSplit: true` skips only the big animation.
- **Window sync (new in 1.25):** Zen mirrors tabs into other windows but skips Glance tabs
  (`ZenWindowSync.sys.mjs`). A page converted to a normal tab gets mirrored.
- **Restart:** Zen saves `zenIsGlance`/`zenGlanceId`, but nothing reads them back. Tested
  2026-12-03 in a disposable profile: an open Glance comes back as an ordinary separate
  tab. `SessionStore.setCustomTabValue` values do survive a restart (tested), so a mod can
  remember "this page is a bubble of that tab".
- Zen un-hides every stored tab at startup (`ZenSpaceManager`), and window sync mirrors
  `hideTab`/`showTab`.
- Detached Glances (`openDetachedGlance`, new in 1.25b, used by Little Zen) are not tabs.
  Out of scope for v1.

## Chosen mechanism

Minimise turns the Glance into a hidden ordinary tab that belongs to its home tab, and the
bubble reopens it with `openGlance({clientX, clientY, width, height}, bubbleTab, homeTab)`
so it animates out of the bubble. This allows several bubbles per tab, and a new Glance on
the same tab while bubbles wait.

Known problems to solve, in order of risk:

1. **Flash on minimise.** `fullyOpenGlance` selects the page and animates the sidebar
   before the mod can hide it and re-select the home tab.
2. **Hiding properly.** CSS alone leaves the tab in Ctrl+Tab, keyboard tab cycling, "close
   other tabs" and tab counts. `gBrowser.hideTab` is the real tool, but Zen also uses it
   (window sync, startup un-hide).
3. **Restore refused** while another Glance is open (minimise it first) or when the
   sidebar is hidden.
4. Folder pinning and `zen-workspace-id` rewriting by `fullyOpenGlance`.
5. Window sync mirroring the hidden tab (low priority).

Also check: the page keeps loading at full speed while hidden; "leave site?" prompts and
fullscreen still work; closing goes through `permitUnload`; closing the home tab closes its
bubbles (as with a normal Glance); turning the mod off un-hides every page.

## Plan

1. **Test build** in a disposable profile (`development/tools/zenprobe.py`): minimise
   without a visible flash, page keeps loading (timed against normal), restore on the same
   tab, restart brings bubbles back. If the flash or hiding can't be solved cleanly, stop
   and reconsider before building the bubble UI.
2. **v1:** bubble UI (favicon, loading ring, title on hover, close on hover, right-click
   menu), drag with pointer capture, clamped inside the window, position remembered.
3. **Definition of done:** every Glance works exactly as before when Minimise isn't used;
   no stray tabs in the sidebar; no Browser Console errors; disabling the mod loses no
   pages. Then a short checklist for the owner's everyday use; installing there needs the
   owner's OK.

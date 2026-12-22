# Glance Bubbles: design notes

## Open New Glances (0.1.18, Zen 1.26b)

**Expanded** keeps Zen’s usual behaviour. **Stack Bubbles** and **Replace Last
Bubble** intercept fresh HTTP and HTTPS links before Zen selects a preview.
They preserve the triggering principal and container, hide the new tab and use
the existing bubble controls. Opening an existing tab as a preview, including
clicking a bubble, still goes through Zen. Better Zen Folders recognises the
`glanceBubble` option when a new page is later expanded into a folder.

The session value `glance-bubbles-order` records the order in which pages became
bubbles. On first upgrade, older bubbles without that value use tab order.
Replacement keeps pages that need a leave confirmation. Run
[`native_bubbles.py`](tests/native_bubbles.py) to check focus, fast replacements,
stacking, leave prompts and restoration after a restart.

## Earlier versions

Version 0.1.15 (2026-12-12) adjusts the icons in the Glance button column while
Minimise is present and lets the size slider wrap at high zoom. Keep the icon
colour in step with Glance Controls. Its `tests/narrow_settings.py` checks both
settings panels.

On 2026-12-10, version 0.1.14 ([`glance-bubbles/`](../../glance-bubbles/)) was on
`main`, including 0.1.13's loading arc that shows on any page (see "Round 3"). Trying 0.1.0-0.1.2 turned up three problems, all
fixed (see "Owner feedback"); 0.1.4 was released after a final review. 0.1.5 adds
the next three requests (see "Owner requests on 0.1.4"), 0.1.6 and 0.1.7 the three after that
(see "Owner requests on 0.1.5"). Two independent reviews and 47 native checks (see "Tests") back it.

## The idea

Glance opens a link as a floating preview over the current tab, and the page can take a
while to load. Glance Bubbles adds a **Minimise** action: the Glance shrinks to a small
round bubble (like Android chat bubbles), the page keeps loading, and clicking the bubble
brings it back as a normal Glance. The bubble can be dragged around.

In Expanded mode, Zen still handles opening the preview and drawing the overlay.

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
- Multiple windows must not break, but are low priority.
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

## Test build results (2026-12-03, Zen 1.25b, disposable headless Linux profile)

Scripts: `spike/spike1.py` and `spike/spike2_restart.py` (run with `python3 -I`; each
starts its own local test server and disposable Zen).

Minimise, as tested, runs in one go, without waiting:
`fullyOpenGlance({forSplit: true})` (returns synchronously), unpin if Zen pinned it,
`gBrowser.selectedTab = home`, `gBrowser.hideTab(page)`.

| Question | Result |
| --- | --- |
| Flash on minimise? | **No in-between frame.** Event order: converted, home selected, page hidden, then the first paint. (Headless; a real window still needs the owner's eyes.) |
| State after minimise | Page is an ordinary hidden tab: no `zen-glance-tab`/`glance-id`, out of `gBrowser.visibleTabs`, same Space as home, no Glance overlay left. |
| New Glance on the same tab while a bubble waits | Works; the bubble stays hidden and alive. |
| Restore with `openGlance(data, page, home)` | Works: a normal Glance with Close, Expand and Split buttons. Expand afterwards works too. |
| Loading while minimised | Download speed unchanged. A page that finishes 3.0 s in plus a 0.5 s timer reached "done" in 3.08 s as a Glance and 3.6 s minimised: the page's own timers are slowed, as in any background tab. |
| Space switching | The page stays hidden in another Space and after switching back. |
| Restart | Zen un-hides the page and restores it unloaded. Values from `SessionStore.setCustomTabValue` survive, so the mod can re-link page and home tab, hide the page again, and restore it as a Glance, which then loads it. |

Still open: whether the page shows briefly in the sidebar at startup before the mod hides
it again; folder-pinned home tabs (the unpin path is untested); essentials and split view;
"leave site?" prompts on close; and the look in a real window.

## Tests

`tests/native_bubbles.py` starts a disposable headless Zen with Sine and the mod
(`python3 -I development/glance-bubbles/tests/native_bubbles.py`; about 1 minute). It
runs its own local test pages, then four browser sessions: the main checks, a restart
by quitting, a restart by closing the window, and the mod next to Glance Controls. It
passed 47 of 47 on 2026-12-04 (Zen 1.25b, Linux), 50 of 50 on 2026-12-07 (Zen
1.25.1b, with the split view checks of 0.1.10 and the refused-hide check of 0.1.11), and
60 of 60 with 0.1.12 (Round 2, after its review), 62 of 62 with 0.1.13 (Round 3, after its review),
and 63 of 63 with 0.1.14 (Round 4).

What it checks: the stylesheet applies; the bubble is round; Minimise animates the
Glance into the exact spot where its bubble appears and leaves the page behind fully
restored; the page rounds into a circle exactly the bubble's size and the bubble rides on
it as it fades in; a click beside the Glance minimises it, or closes it with that
setting off; Animations off minimises without animating and keeps bubbles still;
Glance is unchanged when Minimise isn't used;
Minimise hides the page and shows a bubble you can click; the × appears at once when the
pointer reaches the bubble's corner; the outline and exact size; the loading ring, then the
pulse; a size change resizes open bubbles and moves overlapping ones apart; the old
Small/Medium/Large choice carries over once; the size slider and preview in Sine's
settings, and their removal when the mod is turned off; bubbles follow their tab and survive Space switches; two bubbles on a tab; drag,
snap and the saved position; click to restore as a normal Glance, swapping with an open
one, and Expand afterwards; the close button; Open as tab; the right-click menu; a page
with a "leave page?" handler closes through its Glance; closing the tab closes its
bubbles; loading the script twice; Sine's own "rebuild all mods" keeps the bubbles and
never shows the page; turning the mod off in Sine (after a settings page was opened and
closed) un-hides every page next to its tab; reopened closed tabs carry no old links;
moving a tab to another window keeps its pages as normal tabs; both kinds of restart;
Glance Controls side by side; no errors in the Browser Console.

An independent review on 2026-12-03 found four bugs, all fixed and each now covered by a
check that fails without its fix: a settings page closing made the mod think the window
was closing, so turning the mod off later left pages hidden with no bubble; moving a
tab to another window closed its pages; every Sine rebuild briefly showed the pages in
the sidebar; reopened closed tabs kept old links and could be hidden again at the next
restart. Turning the mod off now waits 3 seconds before showing the pages, so a Sine
rebuild (which unloads and reloads every mod) can hand them to the new copy.

Test notes:
- This Gecko has no `windowUtils.sendMouseEvent`, so the test dispatches pointer events
  at the element under the point and checks separately that the point hits the bubble.
- Zen's `-width`/`-height` command-line flags open a "Little Zen" mini window, where
  Glance doesn't run. Resize the normal window from a chrome script instead.
- `tab._tPos` no longer exists; use `gBrowser.tabs.indexOf(tab)`.
- Zen gives every element squircle corners (`corner-shape: superellipse(...)`) unless it
  has the class `no-squircles`; a `border-radius: 50%` circle then looks like a rounded
  square. The squircle is stronger on Windows than in the Linux build. Firefox reports
  `corner-shape: round` as `superellipse(1)`.
- An open Glance panel has `transform: none !important`, so animating `transform` on it
  does nothing. Animate the separate `translate` and `scale` properties instead.

## Owner feedback on 0.1.1 (2026-12-03), fixed in 0.1.2

- **The × opened the Glance before closing.** Many sites listen for "leave page?" without
  ever asking. The × now asks the page quietly first, the way Firefox does when it closes
  several tabs (`browser.asyncPermitUnload("dontUnload")`), and only a page that would
  really ask is shown as a Glance so its question is visible. Closing the home tab does
  the same.
- **Bubbles moved as a group.** Each bubble now has its own position (fractions of the
  content area, saved per page in the session as `glance-bubbles-position`). A new
  bubble goes where you last dropped one (the `glance.bubbles.position` pref), at the
  nearest spot no other bubble covers.
- **A gap between the Glance arriving and the bubble appearing.** The bubble now exists,
  invisible, from the start of Minimise and fades in on its spot exactly as the Glance
  fades out; the test samples seven moments and checks one of them is always at least
  half visible.

## Minimise animation (0.1.1)

Like Zen's own Glance closing: the Glance panel shrinks and moves to the spot where its
bubble will appear (worked out from the bubble settings, one layout read), fading out
near the end; its buttons fade; the page behind returns from its dimmed, 97% size. Only
`translate`, `scale` and `opacity` are animated (Web Animations API), so the compositor
does the work. The page is converted into a hidden tab in one step when the animation
ends, as before. The bubble fades in on its spot and is solid by 70% of the way; the
Glance fades out over it from 65% to the end (0.1.3). In 0.1.2 the two fades crossed at
the halfway point, and the owner still saw a dim moment where both were half
see-through; the test now requires something at least 90% solid at every sampled
moment. With the system's "reduce motion" setting
there is no animation. During the 320 ms, a second Minimise is ignored; if the Glance is
closed or switched meanwhile, Minimise is called off.

- Firefox shows a "leave page?" dialog only after you've interacted with the page. The
  test gives a page that interaction with a real click through Marionette: get the
  page's handle from chrome with `NavigableManager.getIdForBrowser(browser)`
  (`chrome://remote/content/shared/NavigableManager.sys.mjs`), `WebDriver:SwitchToWindow`
  to it (it isn't in `GetWindowHandles`, but switching works), then
  `WebDriver:PerformActions`. It answers the dialog from a `common-dialog-loaded`
  observer: `subject.document.querySelector('dialog').getButton('accept')` is "Leave".
- Sine's manager is reachable from chrome code as `SineAPI.manager` (`rebuildMods()`,
  `toggleTheme(await SineAPI.utils.getMods(), id)`).

`tools/readme_screenshots.py` captures all five README pictures (`bubbles.png`,
`minimise-button.png`, `bubble-close.png`, `right-click-menu.png`, `settings.png`) at double
resolution straight into `glance-bubbles/screenshots/`, on a private Xvfb screen so the
right-click menu shows (see `development/tools/zenshot.py` and the script's docstring).
Only Glance Bubbles is installed for them, so they show Zen's own button column.

`tools/arc_pictures.py` draws the loading arc in light and dark Zen over a dark, a light and
a mid-grey page, at one crop and with the arc held still, and measures its contrast (from
the live CSS colours and from the pixels). Pass `--mod` a copy of any version's
`glance-bubbles/` folder to compare versions.

Not proven by these tests (as written on 2026-12-04; the polish pass below has since
checked split view, dark mode and compact mode by hand): the look and feel in a real
window on Windows, with real pages and the owner's theme; essentials, split view and
folder-pinned tabs as the source tab; a real "leave page?" dialog and its "Stay on page"
answer; dark mode; compact mode; a page sharing the camera, microphone or screen (Firefox won't hide it, so
Minimise does nothing then); several windows with Zen's window sync on (other windows
would get a hidden copy of the page with no bubble).

## Polish pass (2026-12-07), in 0.1.10 and 0.1.11

Checked in a disposable Zen 1.25.1b on a private Xvfb screen (real pointer clicks), with
Glance Controls installed too: Shift+click opens a Glance; the Minimise button and a click
beside the Glance (setting on and off); bubbles per tab across tab and Space switches;
compact mode (the floating sidebar covers bubbles); dark theme and dark pages; a 900 px
window; every Glance Controls side, height, size, order and hiding setting (Minimise always
last, same size); both mods turned off and on in Sine with a Glance open; a Little Zen
window (both mods load, no errors).

- **Split view (fixed).** Minimising a Glance opened from a tab in split view left the
  page's panel marked `deck-selected`, so a blank white page covered both halves of the
  split until you switched tabs. Zen's `fullyOpenGlance({forSplit: true})` path doesn't
  reset it there. `convert()` now removes `deck-selected` from the hidden page's panel.
  Covered by a new native check that fails without the fix. Restoring the bubble and
  Expand afterwards work in split view. A bubble belongs to the half it came from, so it
  hides while the other half is selected.
- **Refused hide (fixed in 0.1.11, found by review).** Firefox can decline to hide a tab,
  for example when the page starts sharing the screen during the 320 ms animation (the
  check before Minimise can't see that). `convert()` used to register a bubble for a tab
  that was still visible. It now checks `page.hidden` right after `hideTab()`; on refusal
  it drops the mod's mark and shows the page as an ordinary tab next to its tab, and only
  then touches `deck-selected` or saves a bubble. Covered by a native check that makes
  `hideTab()` refuse (0.1.10 fails it: bubble made, page left visible).
- **Split view check strengthened (0.1.11).** The check now also requires each half to be
  visible, drawn (`docShellIsActive`) and hit by a click at its centre, after Minimise
  and after switching to the other half and back.
- **Settings preview (fixed).** Sine gives every row of its settings dialog `width: 100%`
  plus side padding; the preview box overflowed the dialog by about 12 px. It is now
  `border-box` with no padding.
- **Two points the owner then decided:** in Zen's dark theme on a dark page the loading
  arc (`--zen-primary-color`) was very dark and hard to see; and with the Glance buttons
  on the right (Zen's default with the sidebar on the left, or Glance Controls set to
  right) a bubble at the right edge could cover them in narrower windows (seen at 900 and
  1000 px wide, not at 1280 px). 0.1.12 starts new bubbles clear of the buttons (see
  "Round 2") and 0.1.13 makes the arc show on any page (see "Round 3").

## Round 4 (2026-12-08), in 0.1.14: settings and README

- **Settings wording.** Labels are short and in Title Case; a second line (after `\n`, which
  Sine shows under the label) says what the setting does or what Off does, in sentence
  case. Animations now comes before Pulse, and Pulse shows only while Animations is on
  (`conditions`), because the pulse is an animation. Sine applies `conditions` only when a
  preference changes, not when it first draws the settings (checked on Zen 1.25.1b: with
  Animations already off, Pulse showed), so the settings script also hides Pulse when it
  starts while Animations is off. Preference names and values are
  unchanged, so nothing migrates.
- **Bubble Size stays a slider** (28 to 80, step 2) with the size and "(default)" beside
  it. Size is a continuous visual choice, and a live preview at the real size answers it
  better than a number field or a menu of sizes.
- **The preview is now exact.** Measured against a real bubble on 0.1.13, it was wrong in
  three ways, all fixed in `glance-bubbles-settings.uc.js`:
  - *Colours.* The ring and icon used `--toolbox-textcolor`, which `about:preferences`
    doesn't define, so they fell back to black or white. The script now copies the bubble's
    colours (`--zen-dialog-background`, `--toolbox-textcolor` and the others in `COLOURS`)
    from the browser window's root, and copies them again when Zen's theme changes.
  - *Zoom.* The settings page's zoom scaled the preview but not the real bubbles (48 px
    for a 44 px bubble at 110%). The samples get CSS `zoom` = browser window
    `devicePixelRatio` / settings page `devicePixelRatio`, updated on `resize`.
  - *Half pixels.* The preview could sit half a pixel off the device grid and blur its
    edges. Each sample is nudged to whole screen pixels with `left`/`top` (position:
    relative). A `translate` nudge does not work: WebRender snaps the layout box first and
    then applies the transform.
  The two halves are labelled "Light page" and "Dark page", since a bubble sits on the page.
- **Review fixes (Codex, 2026-12-08), before release:**
  - *Stale preview.* It redrew only when the settings page itself resized. It now also
    follows the browser window: its `resize`, a change of its screen's scale (a
    `(resolution: Ndppx)` media query, re-armed after each change), `zen.view.window.scheme`,
    and a MutationObserver on the browser window's root (`style` and Zen's theme attributes
    only), because a Space's theme sets `--toolbox-textcolor` and `--toolbar-color-scheme`
    on the root's style (`ZenGradientGenerator.mjs`) without any light/dark media change.
    Redraws are coalesced to one per frame, attached only while the preview exists, and
    removed on unload or when that window closes.
  - *Colour scheme.* `--zen-dialog-background` is a `light-dark()`; the preview now takes
    the computed `color-scheme` of the bubbles' layer (`#glance-bubbles-layer`, else the
    content area) and reads the colours there, so a Space that darkens the toolbar in light
    Zen gives the same bubble.
  - *Saved odd sizes.* The slider steps by 2; a saved 45 (typed without the script, or set
    in about:config) used to be redrawn as the slider's 44 or 46. The preview and the value
    now show the saved size, and nothing is written until the slider moves.
  - *Clipping at low zoom.* The box was 120 CSS px, 60 screen px at 50% zoom, under an 80 px
    bubble. Its height is now `calc(80px * zoom + 40px)`.
  - *Failures.* The slider writes the size before drawing; drawing errors hide the preview
    and are logged; if adding the slider fails part way, Sine's box and label come back.
- **`tests/settings.test.mjs`** (jsdom; uses Glance Controls' jsdom install, see that
  folder's README): the saved odd size, the box height, colours and scheme following a
  Space's theme, the three failure paths, loading twice and unloading, and the Pulse
  condition. 8 tests (16 after the lifecycle rework below); all 8 fail on the reviewed script (the last two only because it
  called `matchMedia` unguarded, which jsdom lacks).
- **`tools/preview_check.py`** (needs numpy, so `python3 development/glance-bubbles/tools/preview_check.py`)
  grabs a real bubble and the preview at sizes 28, 44 and 80, in light and dark Zen, over a
  light and a dark page, and compares them inside the circle; then a saved 45; then a
  Space's text colour and a Space's dark toolbar applied to the browser window's root while
  the settings stay open (the size is set first, so the theme is the only change); then the
  settings page at 50%, 90%, 110% and 133% zoom with sizes 80 and 44 (size on screen, and the
  bubble wholly inside its box). On 2026-12-08 (Zen 1.25.1b) all 25 passed: worst pixel
  6 of 765 (sum of R, G, B). The reviewed script failed the four new cases (46 px for 45,
  stale colours twice, clipped at 50%). On 0.1.13 the worst pixel was up to 576. Crops
  round half up: Python's `round()` rounds half to even, which put two crops of an odd-size
  bubble a pixel apart.
- **README** rewritten in the collection's new outline (Features, then Settings, Limits,
  Install). `tools/readme_screenshots.py` now also writes `size-28.png`, `size-44.png` and
  `size-80.png` (the same bubbles at each size), and crops `bubble-close.png` 24 px taller so
  the lower bubble's arc is not cut.
- Native suite: 63 of 63 (new: Pulse hidden while Animations is off, from the first time
  the settings show). Unit tests: 8 of 8.
- **Lifecycle rework (Codex re-check, 2026-12-08), before release.** Codex found that the
  scheme observer queued a frame that teardown never cancelled: a theme change followed by
  a second load left two browser-window observers, and one stayed after Sine's unload. The
  preview's watchers are now one *session* (`createSession`, the same pattern as Glance
  Controls' settings script):
  - It runs only while the settings dialog is open with a preview in it (a
    MutationObserver on the dialog's `open` attribute). Opening draws from scratch.
  - One teardown (`stop()`) cancels the queued frame, the snap frame and the window-switch
    timer, and removes every listener and observer; a generation number makes anything
    queued before a stop or a restart do nothing. Loading twice, Sine's unload, the
    settings page closing and the browser window closing all go through it.
  - The browser window closing: the session starts again on another open browser window,
    or hides the preview if there is none (the user README now says so).
  - Cheap redraws: colours, scheme, zoom and size read from the browser window are compared
    with the last ones; nothing is redrawn when they match.
  - Zen's light or dark is applied a frame after its setting changes, so the setting's own
    redraw sees the old scheme, and the browser window's `prefers-color-scheme` query does
    not change (checked natively on 1.25.1b, which is how the first run of this rework
    failed three preview cases). The settings page's query does change; the session
    listens there.
  - `tests/settings.test.mjs`: 16 tests. Seven of the eight new ones (closed dialog,
    reopening, loading twice after a theme change, unload with a redraw queued, window
    closing with and without another, no work when unchanged) fail on the reviewed script;
    the eighth (the page's light/dark change) passes there and guards the regression this
    rework first had. Native: `preview_check.py` 25 of 25 (worst pixel 6), suite 63 of 63.
- **One rule for the session (Codex re-check of 0e19478, 2026-12-08), before release.** The
  same rule and code as Glance Controls' settings script: a session is alive only while
  the dialog is in the page, open, and its browser window not closed; every callback
  checks that first and stops the session there and then.
  - *Sine takes the open dialog away* (rebuilding its list empties `#sineModsList`, and
    the dialog leaves still marked `open`): `watchDialog` watches the `open` attribute and
    each ancestor's child list, so the session stops on the next microtask and this copy
    lets go of that row's slider and preview. Before, the browser observers stayed until
    a later resize.
  - *Browser window closing:* stopped in the unload event itself, not on a timer; a window
    that reports `closed` is never read.
  - *Copies:* an owner token, this copy's own list of rows, its own style element; its
    teardown runs once and removes only those (an older copy's late unload callback used
    to remove the newer copy's slider).
  - `tests/settings.test.mjs`: 20 tests; all four new ones fail on 0e19478.
    `preview_check.py` now ends with Sine rebuilding its list with the settings open
    (counted through `MutationObserver`'s prototype): 26 of 26, and 0e19478 fails that one
    (`afterRebuild: 1`). Native suite 63 of 63.
- **Re-check of 90ab6c0 (Codex, 2026-12-08), before release.** *Pulse stayed hidden after
  unload* (older than this round): with Animations off, the script set the Pulse row's
  inline `display: none`, and unloading left it hidden until Sine rebuilt the row. The
  row's inline style is now left to Sine: the script marks the row
  (`data-glance-bubbles-condition`, with this copy's id) and its stylesheet hides a
  marked row. Sine's own inline `flex` or `none`, set whenever Animations changes, wins
  over that rule; unloading removes the marker (only this copy's) and the stylesheet, and
  the row shows whatever Sine last gave it. `tests/settings.test.mjs`: 22 tests; both new
  ones fail on 90ab6c0. `preview_check.py` 26 of 26; native suite 63 of 63 (its Pulse
  check measures the row's height).

## Round 3 (2026-12-07), in 0.1.13

- **The loading arc shows on any page** (owner's choice r2-3: a lighter arc in dark Zen,
  but it must stay dark over light pages, with enough contrast in every case). The arc
  sits on the page, outside the bubble, so its background can be anything. It is two
  strokes on one path: an edge 5.5 px wide in the bubble's own colour
  (`--zen-dialog-background`, #fafafa or #1c1c1c), and a 2 px core on top, so 1.75 px of
  edge shows on each side.
- **The core's lightness is held, not taken from the accent** (review finding 1): light Zen
  `oklch(from accent min(l, 0.38) min(c, 0.2) h)`, dark Zen
  `oklch(from accent max(l, 0.82) min(c, 0.04) h)`. So the core keeps the accent's hue
  but is always dark in light Zen and light (nearly grey) in dark Zen, even with a pale
  accent or a Space colour. Core against edge is then about 9.8:1, and for any plain page
  colour one of the two tones contrasts at least the square root of that: 3.1:1 (the
  worst page is the grey where both tones contrast equally).
- **How dark Zen is told apart:** `prefers-color-scheme` does not follow Zen's theme in the
  browser window (it stayed `light` with `zen.view.window.scheme` set to dark, Zen
  1.25.1b), but the root's `color-scheme` does, so the core uses `light-dark()`, as Zen's
  own `--zen-dialog-background` does.
- **Still arc, full strength** (finding 2): with the mod's Animations off or the system's
  reduce-motion, the arc stands still at full opacity (it was 60%).
- **Room between bubbles** (finding 3): the arc runs from 1 px to 6.5 px beyond the bubble
  (its edge's first half pixel lies on the bubble's hairline, same colour), and the gap
  between bubbles placed by the mod went from 8 to 14 px, so two loading arcs never meet.
  The ring is scaled by 1/1.06 while its bubble is hovered, so it keeps its size when the
  bubble grows. Bubbles you drag next to each other, or the "touching" fallback of a full
  edge, can still bring arcs together.
- Contrast of the arc's stronger tone with the page (today's arc in brackets), Zen's
  default accent:

  | | dark | white | #808080 | #a0a0a0 | #b8b8b8 | #c8c8c8 |
  |---|---|---|---|---|---|---|
  | Dark Zen | 9.8 (1.2) | 17.0 (14.1) | 4.3 (3.6) | 6.5 (5.4) | 8.6 (7.1) | 10.2 (8.4) |
  | Light Zen | 16.4 (4.5) | 10.3 (3.8) | 3.8 (1.04) | 3.9 (1.45) | 5.2 (1.92) | 6.1 (2.27) |

  With a pale accent (`zen.theme.accent-color` #ffe9a8; Zen draws it as rgb(255,201,43)
  in light Zen and rgb(102,93,67) in dark Zen): new 3.78 to 17.0 everywhere; today 1.09
  to 11.1, under 2:1 on white and the light greys in light Zen and on #808080 in dark Zen.
- Native suite: 62 of 62. The arc checks keep a page loading for the whole check, wait until
  the root's computed `color-scheme` really changed, and cover light and dark Zen x motion
  on / Animations off / reduce-motion x Zen's accent / a pale accent (12 cases): the arc is
  fully opaque, two-tone, and its stronger tone contrasts at least 3:1 with a dark, white
  and four grey pages. A second check measures the arc's reach (6.5 px, half the gap
  or less) at rest and hovered.
- `tools/arc_pictures.py` captures the same bubble with the arc shown and hidden and
  measures only the pixels that change; it records the root's colour scheme.

## Round 2 (2026-12-07), in 0.1.12

- **New bubbles keep clear of the Glance's buttons** (owner's choice b13). At Minimise,
  `newBubbleSide()` reads where the open Glance's button column is (its centre against
  the panel's centre; geometry, so it works with Zen's own placement, Glance Controls and
  right-to-left Zen). When the column is on the right and the new-bubble spot
  (`glance.bubbles.position`, last drop) is on the right half, the new bubble starts at
  the left edge (`x = 0`, same height). A start on the left half is kept. Bubbles with
  a saved position never move. This includes the swap: clicking a bubble with a Glance
  open minimises that Glance first, and its bubble also starts on the left. With Zen's
  defaults (tabs on the left, buttons on the right) this means new bubbles now start on
  the left edge.
- **One Glance per tab** (the owner's question): Zen allows one Glance per tab. Clicking
  a bubble while a Glance is open on that tab minimises the open one into a bubble and
  opens the clicked one in its place (native check). Other tabs can each keep their own
  Glance open, as in Zen. If the open Glance can't be minimised at that moment (still
  opening, or sharing camera, microphone or screen), the click does nothing.
- **Glance Controls 0.5.0 can move and hide Minimise.** No change was needed here: the
  button is still appended at the end of the template and of open columns, and Glance
  Controls arranges each column when it is inserted. The side-by-side check now runs in
  both load orders, with Minimise moved to the top.
- **Title Case** for every setting label (`preferences.json`, and the slider row's
  label in `glance-bubbles-settings.uc.js`).
- Native suite: 56 of 56 on Zen 1.25.1b. The drag check now drags to the opposite half
  from where the bubble started; the settings check waits for Sine to draw the size row
  before clicking (it could fail on timing).
- **Loading ring in dark mode** (b12): unchanged, as the owner decided. Pictures of the
  ring in light and dark Zen on light and dark pages are in the Round 2 report.

### Review of 0.1.12 (Codex, 2026-12-07), fixed before release

Each was reproduced in a disposable Zen 1.25.1b first, and has a native check.
- **A free drop just right of the middle started the next bubble in the middle.** The first
  version mirrored the start (`1 - x`): with snapping off, a drop at 51% across gave 49%.
  A start on the right half now goes to the left edge (`x = 0`). A drop on the left half
  is still where the next bubble starts: it is clear of the buttons, and the README
  promises new bubbles start near where you last dropped one (the review asked for the
  left edge there too; kept on purpose).
- **The free-spot search could cover a bubble while a spot was free.** It stepped one
  bubble-and-gap at a time from the start height, so a gap off that grid was missed and it
  fell back to the start, on top of a bubble (reproduced with three 80 px bubbles placed
  by dragging: the fourth landed on the first). `freeSpot()` now tries the start, then
  every height just above or below a bubble in that column and the top and bottom of the
  edge, nearest first: with the usual 8 px gap, else touching.
- **Swap:** the Glance being minimised by a swap ignores the clicked bubble's spot, so it
  lands where that bubble was (`swapping`, set around `minimise()` in `restore()`).
- README: Minimise is found by its icon (it starts at the bottom, Glance Controls can move
  it), and "same height" became "about the same height".
- Native suite: 60 of 60 (four new checks: drop at 51% starts at the left edge; drop at 30%
  kept; the swap lands in the clicked bubble's place; no covering with three placed 80 px
  bubbles).

## Owner requests on 0.1.4 (2026-12-04), in 0.1.5

- **A size slider with a preview in the mod settings.** Sine's preference types are only checkbox, dropdown,
  text box and separator (`src/core/preferences.sys.mjs`), so the mod adds a second
  script, `glance-bubbles-settings.uc.js`, loaded into `about:preferences` (Sine loads a
  mod's `.uc.js` into any chrome document whose address matches its `include`). In
  `preferences.json` the size is a Sine number box (`glance.bubbles.bubble-size`, an
  integer, 28-80); the script hides that box and adds a range slider plus a preview of a
  bubble on a light and a dark page. It writes the pref directly, without Sine's
  "rebuild mods", and open bubbles resize live through the main script's pref observer.
  If the script can't run (for example Zen 1.26 moves settings to their own window,
  `CosmoCreeper/Sine#822`), the number box still works. The old `glance.bubbles.size`
  choice (small 36, medium 44, large 56) is carried over once and then cleared. When the
  size grows, bubbles that now overlap move to the nearest free spot just above or
  below, once per tab and size.
- **The × appeared a moment late on hover.** The × appeared a moment after the pointer arrives. Two causes, both
  fixed: the × faded in over 100 ms, and it pokes out of the circle's corner, where the
  pointer wasn't yet "on" the bubble (hit-testing follows the round shape), so it only
  appeared once the pointer moved into the circle. It now appears at once (it still fades
  out), and an invisible `::before` over that corner belongs to the bubble. A tap on the
  corner while the × is hidden still restores rather than closes.
- **An outline, so a bubble is visible when both pages are dark.** A 2 px ring in the text colour at 55 %, with a 1.5 px
  hairline in the bubble's own colour around it, so one of the two contrasts with any
  page. The bubble is now `box-sizing: border-box`, so it is exactly the chosen size, and
  the loading ring is drawn in CSS pixels at a fixed 4 px outside the edge for any size.

## Owner requests on 0.1.5 (2026-12-04), in 0.1.6

- **Minimise should fade into a circle, not a square.** Three changes to the Minimise animation:
  - The page's `.browserStack` gets an animated `clip-path: inset(... round ...)` that
    goes from the Glance's rounded rectangle to a centred circle (reached at 70% of the
    way), so it arrives as a circle exactly the bubble's size. The clip is on the page,
    not the whole Glance, because the Glance's buttons sit just outside the page.
  - The Glance shrinks geometrically (the same ratio each moment, five keyframes)
    instead of linearly. Linearly it stayed large until the end: still about twice the
    bubble's size when the bubble appeared.
  - The bubble no longer waits at its spot. It rides on the shrinking Glance with the
    same centre and size as its circle (Zen scales the Glance about its centre), so as
    it fades in the round Glance turns into it. The fade timings (bubble 40-70%, Glance
    65-100%) are unchanged, so the earlier "gap in time" fix holds.

  The clip is the one animated property that may not run on the compositor.
- **A setting to turn animations off, for weaker PCs.** Checkbox `glance.bubbles.animations` (on by default). Off: no Minimise
  animation (the Glance becomes its bubble at once), and the layer gets `no-motion`, which
  chrome.css treats like the system's "reduce motion" (no spin, pulse, × fade or hover
  transition; the loading ring shows still).

- **A click beside the Glance should minimise it, not close it, with a setting to
  switch this off.** (0.1.7)
  Zen closes on a `click` on `#tabbrowser-tabpanels` whose target is the Glance overlay
  and whose `originalTarget` isn't the page (`onOverlayClick`, bubble phase). The mod
  listens on the same element in the capture phase with the same test, stops Zen's
  handler and minimises. If the Glance can't be minimised at that moment (still opening,
  or sharing camera, microphone or screen), Zen's close runs as usual. Setting:
  `glance.bubbles.click-outside` (on by default).

## Pre-release review (0.1.4)

A second independent review before the move to `main` found, and 0.1.4 fixes:
- **A click on the page during the 320 ms Minimise animation could close the page.**
  Zen closes a Glance on a click on its backdrop, and on its close shortcut, with
  `closeGlance({onTabClose: true})`, which skips Zen's own animation guard. During the
  animation the Glance backdrop now lets clicks through to the page behind, and the
  mod holds Zen's `cmd_zenGlanceClose` until it's done. (In the test copy the click
  reached the backdrop without the fix; whether Zen then closed the page wasn't
  reproduced there, but Zen's code path is clear.)
- **Bubbles were drawn over Zen's own interface.** All of Zen's UI is inside `#browser`
  (`z-index: 1`); the bubble layer sat at body level with `z-index: 5`, above the address
  bar results and the compact-mode sidebar. It now lives in `#tabbrowser-tabbox`, so
  Zen's UI covers it while it still floats over pages and an open Glance.
- A page that finished loading during the animation kept its loading ring.
- An error inside Minimise could leave it stuck; everything now runs in one
  `try`/`finally`.
- "Open as tab" and turning the mod off now put the page in its tab's Space; closed
  pages no longer stay referenced; a page whose tab closed during a Sine rebuild becomes
  a normal tab; keyboard focus moves to the next bubble after Delete; the × is no
  longer a nested button for screen readers.

Known and accepted: in a narrow window a bubble can sit over the Glance's buttons
(bubbles must stay above an open Glance to allow swapping). Since 0.1.12 new bubbles
start clear of the buttons (see "Round 2"); a bubble dragged there can still cover them.

## Release (2026-12-03)

The trial ran on the `glance-bubbles` branch with `homepage` pointing there (Sine checks
for updates at `homepage`, and the folder didn't exist on `main` yet). The release commit
switches `homepage` to `main` and bumps `updatedAt`, then `main` fast-forwards to it. A
copy installed from the branch updates once from the branch, picks up the new
`homepage`, and follows `main` from then on. Such copies have since updated, and the
branch has been deleted.

## Plan

1. **Test build:** done; see the results above.
2. **v1 (0.1.0):** built and tested; see "Tests". Bubble UI (favicon, loading ring,
   title on hover, close on hover, right-click menu), drag with pointer capture, clamped
   inside the window, position remembered.
3. **Definition of done:** met in tests: every Glance works as before when Minimise
   isn't used; no stray tabs in the sidebar; no Browser Console errors; disabling the mod
   loses no pages. Released to `main` on 2026-12-03 (0.1.4); 0.1.5 to 0.1.9 on 2026-12-04 (0.1.8 and 0.1.9: clearer wording of the settings).

# Developing Glance Controls

The files in [`glance-controls/`](../../glance-controls/) are the complete mod; there is no build step or package manager. This folder (`development/glance-controls/`) holds the native-browser tests and screenshot capture code. It used to live inside the mod folder, but Sine copies a mod's whole folder into every user's profile, so it moved here in December 2026. Development does not require the original author's machine or browser profile.

## Where changes go

| File | Responsibility |
| --- | --- |
| `chrome.css` | Side, scaling, visibility, spacing, and the CSS-only position fallback. |
| `copy-url.uc.js` | Copy URL button, current Glance URL, feedback, and precise centring of the visible stack. |
| `button-order.uc.js` | Order, the consolidated settings list, and its visibility checkboxes. |
| `settings.uc.js` | In Sine's settings only: the Height and Size sliders and the live drawing of the Glance with its buttons. |
| `content.css` | Hides the 0.4.7 checkbox in Sine's settings unless it is ticked. |
| `preferences.json` | Sine's declarative settings and defaults. |
| `theme.json` | Stable identity, script registration, version, and update source. |

Keep the internal ID `glance-button-position` and the `glance.position.*` preference names stable. The display name and folder were renamed to **Glance Controls** without resetting installed preferences. The native button container is `.zen-glance-sidebar-container`; avoid selectors based on Sine's displayed mod name.

The percentage positions the centre of the visible stack along the Glance panel, with a 15px edge margin. CSS alone uses the available travel distance. Copy URL must read the currently displayed browser URI, including navigation after opening Glance, and must touch the clipboard only when clicked. Hidden buttons remain in the settings order and leave no gaps in the visible stack.

## Run unit tests

`tests/observers.test.mjs` runs both scripts in jsdom with stubbed `Services.prefs`, `ResizeObserver` and unload hook. It needs Node 20+ and no browser. It checks that unrelated tab-panel mutations trigger no document-wide search and that each new Glance container is arranged exactly once; loading twice; the settings list (the Minimise row only with Glance Bubbles installed, arrows that skip hidden rows); the 0.4.7 Follow the Sidebar checkbox carried over; Glance Bubbles' Minimise button in the saved order in either load order; and the arithmetic that keeps large buttons inside the window (with stubbed sizes). It proves nothing about native geometry or Sine. 14 tests on 2026-12-07.

`tests/settings.test.mjs` runs `settings.uc.js` against a stubbed Sine settings dialog: loading twice and unloading (Sine's text boxes come back), the sliders saving through Sine's box only when let go, a typed value such as 37.5 or `abc` read the way `chrome.css` reads it and left alone, and the drawing's arithmetic against positions measured in a real Zen (five layouts, including a narrow window and size 3), the drawing hiding while the sliders keep working when the browser window can't be read, Minimise drawn only while Glance Bubbles' button exists, heights and sizes parsed as CSS parses them, the preview hidden with no browser window, the drawing following the browser window (resize, a Space's theme, the toolbar's colour scheme), and its lifecycle: nothing watched while the dialog is closed, a fresh drawing on reopening, loading twice and Sine's unload with a redraw queued, the browser window closing (with and without another one), and no work when nothing changed; the session's rule (Sine taking the open dialog away, the browser window closing or reporting closed, an older copy's late unload) a Height of `calc(25 + 25)` and a Height and Size saved with `!important` read as the browser reads them, and a drag not let go of dropped when Sine rebuilds the dialog or the drawing moves to another browser window. 42 tests in all (27 here, 15 in `observers.test.mjs`) on 2026-12-08. Install jsdom once into ignored scratch, then run from the collection checkout:

```powershell
npm install --prefix .backup-scratch/glance-controls/unit-deps --no-audit --no-fund --ignore-scripts jsdom@26.1.0
node --test "development/glance-controls/tests/*.test.mjs"
```

Set `GLANCE_UNIT_DEPS` to use a different folder containing `node_modules/jsdom`.

## Run native tests

Use PowerShell 7 on Windows, Zen, and a **clean disposable profile with Sine installed**. Close that profile before running tests. Pass its `chrome` directory as `-SineChromePath`; the runner copies only `JS` and `utils`, never preferences, cookies, tabs, or passwords. Do not supply an everyday profile: unrelated user scripts in its `JS` directory would also be copied.

The original test baseline was Zen **1.22.2b–1.22.3b**, Sine **2.3.4.1c**. Sine's source is available at [the pinned v2.3.4.1c commit](https://github.com/CosmoCreeper/Sine/tree/b455623296b784c765786d680e69e4b7645f66e9); use its installation instructions to prepare the clean profile. Newer browser or Sine versions may require adapting the tests to their native APIs. The runners depend on Sine's `Sine.init();` entrypoint, `SineAPI`, and userChrome module loader.

From the collection checkout, set these paths to your own clean installation, then run:

```powershell
$sineChrome = 'D:\ZenTestProfile\chrome'
$zen = 'C:\Program Files\Zen Browser\zen.exe'
./development/glance-controls/tests/run.ps1 -SineChromePath $sineChrome -ZenPath $zen
./development/glance-controls/tests/run.ps1 -SineChromePath $sineChrome -ZenPath $zen -TestModule ButtonOrderTest.sys.mjs
```

- `GlancePositionTest.sys.mjs` exercises geometry, scaling, visibility, ordering, and copying. It substitutes the clipboard service so the test does not overwrite the system clipboard. Add `-HotInstall` to exercise initial activation.
- `ButtonOrderTest.sys.mjs` operates Sine's real Configure dialog, including checkboxes, arrows, keyboard interaction, and reopening the settings.
- `GlanceInUse.sys.mjs` (Windows) opens a neutral local example page in native Glance and captures `left-centred.png` and `right-compact.png`. Select it with `-TestModule GlanceInUse.sys.mjs`. Review images before replacing the published screenshots.

Each run creates a fresh profile under `.backup-scratch/glance-controls/`, disables automatic updates in that profile, and exits only the process it launched. Results and images are inside the run directory. Retain a useful result or accepted image, then delete the disposable run. Scratch is ignored by Git; that does not guarantee exclusion by a backup service.

## Linux native check (WSL)

`tests/native_follow_sidebar.py` checks Button Side and Follow the Sidebar in a disposable headless Zen on Linux, using `development/tools/zenprobe.py` (set up with `development/tools/setup-linux-zen.sh`). It tries both sidebar sides with the setting on and off. Run it from the collection checkout:

```sh
python3 -I development/glance-controls/tests/native_follow_sidebar.py
```

(Since 0.5.0 it covers much more; see the 0.5.0 notes below.) It also checks the button order, including Expand (Zen 1.25 renamed its command to `cmd_zenExpand`; buttons are found by class); both scripts loaded a second time and then unloaded through Sine's last unload callback, in the browser window and in the settings dialog (one Copy URL button, one click handler, one order list, nothing left running after unload); and, in a second Zen with the pseudo right-to-left locale (`intl.l10n.pseudo=bidi`), that Follow the Sidebar puts the buttons on the side the sidebar is really drawn on, normal and compact (both compact styles), while Button Side stays a real side on screen. On 2026-12-07 it passed 23 of 23 on Zen 1.25.1b with the pinned Sine fixture (0.4.6 fails 6 of them). It measures where the buttons sit; it does not prove how they look.

On Linux/WSL, `tests/screenshots_linux.py [folder]` captures the five README images (`left-centred.png`, `right-compact.png`, `follow-sidebar.png`, `large-narrow.png`, `settings.png`) at double resolution from a disposable Zen on a private Xvfb screen, using `development/tools/zenshot.py`; without a folder it writes straight into `glance-controls/screenshots/`. Test pages have small coloured favicons and their text sits on the side the crop shows. The 2026-12-07 images came from it, on Zen 1.25.1b.

### Checked by hand on Zen 1.25.1b (2026-12-07, polish pass)

In a disposable profile on a private Xvfb screen, with Glance Bubbles installed too: every side/Follow/sidebar combination, heights 0, 37.5, 50, 100 and invalid text, sizes 0.25 to 5 and invalid text, all buttons hidden, reordering; real pointer clicks on the buttons and Copy URL; compact mode; a Glance from a tab in split view; a 900 px window; dark theme; Sine's settings dialog (dropdown, number boxes, arrows and checkboxes all apply live); the mod turned off and on in Sine with a Glance open; both scripts loaded twice (one Copy URL button, no errors; that check was too weak, see 0.4.7 below); a Little Zen window (no errors). The settings dialog's arrows used to sit 10 px past the fields above them (Sine gives every row `width: 100%` plus padding); 0.4.6 adds `box-sizing: border-box` to the list.

### 0.5.0 (2026-12-07, Round 2 of the polish pass, the owner's choices)

- **Follow the Sidebar is the default for new installs.** Sine writes a setting's default into the user's preferences when it draws the mod's settings, which happens on install and whenever the Sine Mods page is shown (`src/core/preferences.sys.mjs`). A checkbox's `defaultValue: true` is written only when the preference doesn't exist; a dropdown's default likewise. So an existing install has `glance.position.side` saved as `left` (Sine's old default, or the user's choice) and can't be told apart from someone who picked Left. Making the old checkbox default to true would therefore have switched every existing install that never touched it, and racing a script against Sine's settings page to stop that is not reliable (an update re-draws the settings while the new scripts load). Instead Button Side got a third value, `follow`, as its default: Sine writes it only for an install with no side saved, so existing installs keep their side, chosen or not. With the sidebar on the left (most users) Left and Follow look the same.
- **The 0.4.7 checkbox** `glance.position.follow-sidebar` is no longer offered in the settings (it shows only while ticked; see the review section). `button-order.uc.js` carries it over once (ticked: Button Side becomes `follow`; then the preference is cleared). `chrome.css` still honours it until then, so behaviour never changes in between.
- **Side is read with `-moz-pref("glance.position.side", "right")`** (string values work in Zen 1.25.1b and update live) instead of Sine's `.sine-theme-strings` attribute, which changed only on a Sine rebuild. Size and height still come from Sine's CSS variables, so they still need Sine's rebuild (its settings page does it on change).
- **Minimise.** `minimise` (`.glance-bubbles-minimise`) is a fifth key in the order and has its own checkbox `glance.position.show.minimise`. Glance Bubbles appends its button at the end of the template and of open columns; each new column is arranged on insertion, as for Copy URL, so either load order works. The settings row shows only when Sine's list has a `glance-bubbles` card (shown if the list can't be read).
- **Large buttons.** Zen's Glance panel is 80% of the content area, so the strip beside it is a tenth of the content width (71 px in a 900 px window with the sidebar open; a size-3 column is 168 px). `copy-url.uc.js` measures layout sizes (`offsetWidth`, `clientWidth`; transform-free, so Zen's opening animation doesn't distort them) whenever a column or its panel resizes, in the next frame, and sets `--glance-inset` (the column moves that far in over the panel edge, via the margin on its anchored side) and, when the column is taller than the panel less 30 px, `--glance-fit-scale` (smaller buttons). `--glance-button-scale` and `--glance-wanted-scale` are registered numbers so the script can read them back. A small hysteresis stops a one-pixel rounding from resizing the column in a loop. (Without JavaScript, see the review section below.)
- **Title Case** for every setting label.
- Native suite: 57 of 57 on Zen 1.25.1b (new: Follow cases without a Sine rebuild; a new install gets Follow, an install with Left saved keeps it, the checkbox carried over ticked and unticked; seven fit cases in 900x800, 900x520 and 1280x800 windows, both sides, sidebar either side, compact; Glance Bubbles in both load orders with Minimise moved, hidden, each mod loaded twice and Glance Controls unloaded, and the settings row). On 0.4.7 six of the seven fit cases fail (all but the normal-size one): the column reaches over the sidebar or past the window edge, and in the 900x520 window it is also taller than the Glance.

### Review of 0.5.0 (Codex, 2026-12-07), fixed before release

Each layout finding was reproduced in a disposable Zen 1.25.1b first, and has a native check.
- **A missing Button Side meant Left.** A new install's buttons stayed on the left until
  Sine first drew the settings (and with an empty or unknown saved value, for good). The
  rules are now: `right` is Right, `left` is Left, `follow` **or anything else, missing
  included,** is Follow the Sidebar. `button-order.uc.js` also rewrites an empty or
  unknown value to `follow` (so Sine's menu shows it) and turns 0.4.7's checkbox, when
  unticked with no valid side, into `left` (what 0.4.7 showed) before clearing it.
- **Without JavaScript, 0.4.7's ticked checkbox could not be undone.** `chrome.css` honours
  it (as 0.4.7 did) and nothing can clear it without the script, so choosing Left or Right
  had no effect, with no visible reason. The review suggested new stored values for Left
  and Right; that would make Sine's menu show "false" for every existing install without
  JavaScript (Sine labels a value that is not among the options with the placeholder, here
  `false`). Instead the old checkbox is back in `preferences.json`, and the new
  `content.css` hides it in Sine's settings unless it is ticked. So someone who ticked it
  sees it under Button Side, ticked, labelled as overriding Button Side, and can untick it;
  everyone else never sees it. Sine's `conditions` would be the natural tool, but in the
  pinned Sine they don't hide anything at first (`setupPrefObserver` looks the row up
  before it is added to the page); they are kept for changes made while the page is open.
- **Without JavaScript, large buttons still overflowed.** `chrome.css` now estimates the fit
  for a column nothing has measured (`:not([glance-position-measured])`): the strip beside
  the Glance is 12.5% of the Glance's width, which is the column's containing block, so
  `--glance-inset` is `max(0px, (size + 24px) * scale - 12.5%)`; and only Zen's three
  buttons exist then, so `--glance-fit-scale` is `(100vh - 100px) / (3 * size + 48px)`
  (dividing lengths gives a number in Zen 1.25.1b).
- **Not changed: the floating sidebar in compact mode covers the buttons.** With Follow the
  Sidebar in compact mode, the sidebar slides out over the Glance's buttons when you point
  at that edge. This happens at every size (a size-1 column at 40 to 96 px is under the
  revealed sidebar at -4 to 198 px in a 900 px window), and the sidebar covers the Glance
  itself too (from 96 px). It is the same in 0.4.7. Moving the buttons out of the way while
  the sidebar is out would make them jump as the pointer heads for the tabs, so this is
  left as it is, and the README says so.
- Native suite: 71 of 71 (new: ten first-use cases with and without JavaScript, before
  Sine ever drew the settings, sidebar on the right; four size cases without JavaScript).
  Unit tests: 15 of 15.

### 0.6.0 (2026-12-08, Round 4: settings and README)

- **Height and Size are sliders**, with the value beside them ("Top", "Middle", "Bottom" or a
  percentage; "100% (Zen's size)" or a percentage). `settings.uc.js` runs only in
  `about:preferences` and replaces Sine's text boxes for `glance.position.percent` and
  `glance.position.scale`. Sine's box stays in the page, hidden, as the store: when the
  slider is let go the script sets the box's value and dispatches `change`, so Sine saves
  the string and rebuilds the CSS variables exactly as if it had been typed. Preference
  names and stored values are unchanged, so nothing migrates. A typed value outside the
  slider's range, or not a number, is read the way `chrome.css` reads it (clamped, or the
  default) and is not overwritten until the slider is moved. Without the script (Sine's
  JavaScript off), the text boxes show, and their descriptions give the ranges.
- **A live drawing** under the sliders: the user's window scaled down (tab sidebar when it
  is showing, with its side; the content area; the Glance page at 80% of its width), the
  buttons with their icons in their order and side, hidden ones left out, Minimise only
  with Glance Bubbles; and below it the same buttons at their actual size. It uses the
  same arithmetic as `copy-url.uc.js` and `chrome.css` (12 px padding and gaps, the 15 px
  edge, the fit scale and the inset for large buttons) and reads the real window's sizes
  and colours each time it draws. It redraws on changes to `glance.position.*`,
  `zen.tabs.vertical.right-side` and `zen.view.compact.*`, and on resize. The frame's edge
  is an inset shadow, so it takes no room, and the scale is rounded so the frame is a whole
  number of pixels wide; the drawn buttons then land within 0.04 px (scaled back to the
  window) of the real ones in a 1280 x 800 window, 0.25 px in 900 x 700 and 1.13 px in
  1280 x 420. The script keeps one copy per page and removes everything on unload. If
  Sine's Height and Size rows aren't there it adds nothing; if the browser window can't be
  read (a future Zen), it hides the drawing, logs the error and keeps the sliders.
- **Labels:** Button Side → Side; Vertical Position (%) → Height; Button Size Multiplier →
  Size; the 0.4.7 checkbox → "Follow the Sidebar (Old Setting)" with a line saying what it
  does; Copy URL gets a line. Descriptions are in sentence case after `\n`.
- **`tests/preview_check.py`** (needs numpy: `python3 development/glance-controls/tests/preview_check.py`)
  draws a disposable Zen on a private Xvfb screen with a Glance open in one tab and the
  settings in another, moves the sliders like a user, and checks the drawing against the
  real Glance in eight layouts (sides, heights, sizes 0.7 to 3, own order with a hidden
  button, sidebar on the right, a narrow and a short window): icons and order, position
  within 1.5 px, actual-size widths, saved values. It then compares the actual-size buttons
  with the real ones pixel by pixel (light and dark, sizes 1 and 1.5; identical on
  2026-12-08), and turns the mod off and on in Sine. All passed on Zen 1.25.1b.
- **Review fixes (Codex, 2026-12-08), before release:**
  - *Stale drawing.* It now also follows the browser window (resize, screen scale via a
    re-armed `(resolution: Ndppx)` media query, a MutationObserver on the root's `style`,
    theme attributes, `zen-right-side` and `zen-compact-mode`) and `zen.view.window.scheme`,
    coalesced to one redraw per frame, attached only while the drawing exists.
  - *Colours.* Zen's button colour is `light-dark()`, resolved in the column's
    `color-scheme: var(--toolbar-color-scheme)` (zen-glance.css), which a Space's theme can
    set apart from the settings page. The drawing copies `--toolbar-color-scheme` and uses it
    on its buttons; variables are read on `#tabbrowser-tabbox`, where the real column lives.
  - *Minimise.* Drawn only when Glance Bubbles' button is really in Zen's Glance template
    (`#zen-glance-sidebar-template`), not whenever Sine lists the mod: turned off, Bubbles
    removes it, and the column is one button shorter (so the fitted size changes too).
  - *Height and Size as CSS reads them.* Sine puts the text into a `<number>` property, so
    "37.5px" is invalid there and the column goes to the top. The drawing now accepts only a
    plain CSS number (`37.5`, `.5`, `+2`, `1e1`; not `5.` or `37.5px`), else the default.
  - *No browser window:* the whole preview hides (it used to unhide with a stale drawing).
- Native: `tests/preview_check.py` now also checks a height typed as "37.5px", Glance
  Bubbles turned off and on again, the browser window resized with nothing else changed,
  and a Space's dark toolbar in light Zen (pixel-identical). 22 checks; the reviewed script
  fails three (the "37.5px" height by 163 px, the four-button column, the Space colours).
  The resize check passes on both: with the settings in a tab of that window, the page
  resizes too, which the old script already followed; the unit test covers the browser
  window's own resize, for settings shown in another window.
- Native suite: 71 of 71. Unit tests: 27 of 27.
- **Lifecycle rework (Codex re-check, 2026-12-08), before release.** The drawing's watchers
  are one *session* (`createSession` in `settings.uc.js`; Glance Bubbles' settings script
  has the same pattern):
  - It runs only while the settings dialog is open with the drawing in it: a
    MutationObserver on the dialog's `open` attribute starts and stops it. Opening draws
    from scratch, which also catches what changed while it was closed (Glance Bubbles
    turned off changes only Zen's Glance template, which nothing can watch).
  - One teardown (`stop()`) cancels the queued frame, the snap frame and the window-switch
    timer, and removes every listener and observer. A generation number makes anything
    queued before a stop or a restart do nothing. Loading twice, Sine's unload, the
    settings page closing and the browser window closing all go through it.
  - The browser window closing: the session starts again on another open browser window
    (`Services.wm`), or hides the drawing if there is none.
  - Cheap redraws: the values read from the browser window (variables, layout, zoom, size)
    are compared with the last ones, and nothing is redrawn when they match; the buttons
    are rebuilt only when their list or order changes, otherwise moved.
  - Zen's light or dark is applied a frame after its setting changes, and the browser
    window's own `prefers-color-scheme` query does not change (checked natively on
    1.25.1b); the settings page's does, so the session listens there.
  - Unit tests: 34 of 34. On the reviewed script five of the seven new ones fail (closed
    dialog, reopening, the window closing with and without another, no work when
    unchanged), and so does the existing no-window test, which now also reopens the
    dialog. The double-load and unload ones pass there: that leak was in Glance Bubbles.
    Native: `preview_check.py` all 23 ok, native suite 71 of 71.
- **One rule for the session (Codex re-check of 642c629, 2026-12-08), before release.** A
  session is alive only while the dialog is in the page, open, and its browser window not
  closed. Every callback (frames, listeners, observers) checks that first, and the session
  stops there and then when it fails; if only the browser window closed, a new session
  starts on another window or hides the drawing.
  - *Sine takes the open dialog away.* Rebuilding its list (`loadMods`) empties
    `#sineModsList`; the dialog leaves the page still marked `open`, and the old session
    kept its browser observers until a later resize. `watchDialog` now watches the
    dialog's `open` attribute and the child list of each of its ancestors, so the
    removal stops the session on the next microtask; the drawing and this copy's sliders
    there are let go, and Configure mounts again.
  - *Browser window closing.* The unload handler stops the session in the event itself
    (it used a timer, and a frame queued before it read the closed window), then starts
    again on another window or none. A window that reports `closed` is never read.
  - *Copies.* Each copy of the script has an owner token and its own list of sliders, its
    own style element and drawing; its teardown removes only those and runs once. An older
    copy's late unload callback used to remove the newer copy's sliders.
  - *Height and Size read by the browser.* The settings page registers
    `--glance-controls-percent` and `--glance-controls-scale` as `<number>`, like
    `chrome.css`, and reads the saved text back from a hidden probe in the drawing:
    `calc(25 + 25)` is 50 as in Zen (the old parser gave 0). Out of range is clamped as
    `chrome.css` does. The hand-written parser stays only as the fallback without a probe.
  - Unit tests: 39 of 39; all five new ones fail on 642c629 (the calc() one uses a small
    stand-in for the browser's reading, as jsdom has no `@property`). Native:
    `preview_check.py` 24 checks, all passed; 642c629 fails the two new ones (calc() drawn
    261 px too high; observer kept after the rebuild, `afterRebuild: 1`). Native suite
    71 of 71.
- **Re-check of 92d0c3b (Codex, 2026-12-08), before release.**
  - *Previous values after `!important`.* Saving `75` and `2.5`, then `50 !important` and
    `2 !important`, moved the real buttons to the middle at size 2, but the drawing kept
    75% and 250%: the probe's inline setter refuses `!important` and kept its old value.
    Sine writes the text as a declaration in a style rule, where `!important` is legal, so
    the probe now does the same: a `<style>` of its own in the drawing gets
    `#glance-controls-preview > .gcp-probe { --glance-controls-<key>: <text>; }` for each
    read and is emptied after it, so no earlier value can be read.
  - *A drag carried into a rebuilt dialog.* A Height dragged to Bottom and not let go of
    still showed Bottom after Sine rebuilt the list and the dialog was opened again, with
    50 saved. Unmounting and starting a session now drop any drag in progress.
  - Found on the way, a Sine bug (Sine fb0bd4c on Zen 1.25.1b, checked natively): each
    change in the settings adds two stylesheets to every window's `adoptedStyleSheets`
    (`#rebuildDOM` pushes and never removes), so after `2 !important` is saved, later
    plain values (3, 1) never take effect in that window until it is reopened. The real
    buttons stay at size 2 while the drawing shows the saved value. Not worked around
    here; `preview_check.py` runs its two `!important` layouts last for that reason.
  - Unit tests: 41 of 41; both new ones fail on 92d0c3b (they use a stand-in for Gecko's
    reading, including its inline setter refusing `!important`). Native:
    `preview_check.py` 26 checks, all passed; 92d0c3b fails the `!important` layout
    (123 px off). Native suite 71 of 71.
- **Re-check of 4c239af (Codex, 2026-12-08), before release.** The drag reset ran only when
  the dialog opened, not when the session restarted on another browser window (the old
  window closing), which still showed a dragged Bottom with Middle saved. The session now
  calls an `onStart` hook on every start, whatever starts it, and the reset lives there
  (Glance Bubbles' copy of the block, already reviewed, has no hook and needs none). The
  user README now says to close and reopen the window if a Height or Size change doesn't
  show (the Sine stylesheet bug above). Unit tests 42 of 42 (the new one fails on 4c239af);
  `preview_check.py` all 26 checks pass.

### 0.6.1 (2026-12-12)

Zen 1.26b uses dark button backgrounds on light toolbars and the reverse on dark
toolbars. Both Glance mods adjust the same icon colour, so either can run alone.
The preview reads that colour from the browser. Run `tests/preview_check.py` for
pixel comparisons and contrast, and `tests/narrow_settings.py` for the first
draw of the preview and the sliders in both settings dialogs at 200% zoom.

Zen 1.27 made its own icons readable: 3.3:1 at worst (white accent, dark, hovered)
against 5.6:1 with this rule. Zen's are much greyer, so the rule stays for its look.

## Installation and migration tests

`tests/run-migration.ps1` exercises Sine's actual archive extraction and mod registry. By default only the network transport is replaced with local archives. It stages just the catalogue and Glance runtime files, not a whole development checkout.

For `-LegacyPackageRoot`, obtain the seven mod files from the [standalone v0.4.0 commit](https://github.com/YiftahCooper/zen-glance-button-position/tree/852ca128eea67a933a2732a52009b171e3e80f45): `theme.json`, `chrome.css`, `preferences.json`, `copy-url.uc.js`, `button-order.uc.js`, `LICENSE`, and `README.md`. Save them in a scratch folder and pass that folder explicitly.

```powershell
./development/glance-controls/tests/run-migration.ps1 -SineChromePath $sineChrome -ZenPath $zen -LegacyPackageRoot './.backup-scratch/legacy-glance'
```

The checks cover fresh installation, the inert root catalogue, migration without duplicate IDs, preference preservation, update source, and script paths. `-RuntimeTest` selects a runtime module. `-Live` installs the currently published package over the network, so it does **not** verify unpublished edits. `-Live -Bridge` also checks updating the legacy installation through its published compatibility metadata.

## Release checks and known pitfalls

Before publishing a behaviour change, run the affected native test and check the actual UI. Check both sides, top/centre/bottom, a decimal height, small/large sizes, hidden buttons, reordering, reopening Configure, and Copy URL after navigation. Browser geometry and Sine lifecycle behaviour cannot be proved by a text-only test. Document the browser/Sine versions actually tested.

The original Left Side Glance Buttons failure came from an installed Sine entry with empty `style.chrome` and `style.content`: no stylesheet was included. This mod declares `chrome.css` explicitly. A later rename required removing display-name-dependent CSS selectors. Clearing a string preference alone can leave Sine's generated CSS variable behind until rebuilding; tests reset values explicitly.

Keep `theme.json` pointing to the `glance-controls` folder URL, list scripts explicitly, and bump its version and `updatedAt` for runtime releases. The collection's root catalogue files are intentionally inert: preserve their installation guard. Do not publish local profile contents, installation backups, logs, credentials, or generated scratch files. Documentation-only changes do not require a mod version bump.

The original source tests recorded 128 geometry/copy checks and 20 settings checks. Later native migration and screenshot runs used Zen 1.22.3b. Those historical results describe those versions; rerun relevant checks after browser, Sine, or runtime changes.

On 2026-10-29, the portable runners passed on **Zen 1.23.4b / Sine 2.3.4.1c**: 128 geometry/copy checks, 20 Configure checks, and 13 local installation/migration checks followed by the 20 Configure checks. The migration fixture used the original local v0.4.0 package. This checked the local package and native UI; no live network update or everyday-profile changes were part of that run.

### 0.4.7 (2026-12-07, after an independent review)

- **Right-to-left Zen.** In a Hebrew or Arabic Zen the normal sidebar's "left" and "right" swap sides on screen (the layout is mirrored and Zen only changes the sidebar's order), so Follow the Sidebar put the buttons away from it. `chrome.css` now mirrors the Follow rules under `:root:dir(rtl)`, except in compact mode when the sidebar floats (`zen.view.compact.hide-tabbar` or `zen.view.use-single-toolbar`), where Zen uses the real sides. Button Side stays a real side on screen.
- **Loaded twice.** Sine keeps one unload callback per script and window, the last one registered, and can load a script twice (Sine #790). A second copy used to add a second click handler (two clipboard writes per click), a second order list in the settings dialog, and leave the first copy's observers running after unload. Each script now removes an older copy in its window before it starts (`window.__glanceControlsButtonOrder`, `window.__glanceControlsCopyUrl`), and its cleanup is safe to run twice. Covered by two new unit tests and the native reload checks.

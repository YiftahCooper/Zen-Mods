# Reproducing development checks

## Requirements

Node.js 24+, Python 3 (original package checks used Python 3.14), and PowerShell 7
for Windows staging checks. Rendering dependencies are Playwright **1.62.1** and
pngjs **7.0.0**. Install them from this directory with `npm install --ignore-scripts`,
then install Chromium with `npx playwright install chromium`. Rendering tests use
isolated Chromium surrogates with requests blocked; they never attach to Zen.

`npm test` creates a fresh scratch project and runs every `*.test.mjs`. It resolves
local Playwright automatically. `BZF_PLAYWRIGHT_MODULE` can point to an external
Playwright installation; `PLAYWRIGHT_BROWSERS_PATH` can select an existing browser
cache. Both are optional machine-local configuration, not repository constants.

`npm run test:python` runs the 16 package/documentation contract checks. Override
`BZF_PYTHON` when the Python executable is not named `python` on Windows or `python3`
elsewhere. `npm run test:prepare` assembles inputs without executing tests.

## Linux input and motion checks

Use the disposable Zen, Xvfb and xdotool setup in `../tools/zenprobe.py`,
`../tools/zenshot.py` and `tools/xdo_helpers.py`. Set `ZENPROBE_ZEN` to the
browser executable and `ZENSHOT_DISPLAY` to an unused private display. From
this directory run each command separately.

```sh
../tools/run-test.sh python3 -B tools/folder_plus_native.py
../tools/run-test.sh python3 -B tools/close_motion_native.py
../tools/run-test.sh python3 -B tools/folder_close_native.py
../tools/run-test.sh python3 -B tools/folder_links_native.py
../tools/run-test.sh python3 -B tools/settings_native.py close
../tools/run-test.sh python3 -B tests/native_controls_linux.py
../tools/run-test.sh python3 -B tests/native_drag_settings_linux.py
```

The third checks the tab button, middle-click, Ctrl+W, undo and saved addresses
across both close settings. The fourth checks link clicks from a closed and an open
folder. The fifth checks the Sine dropdown and live changes.

The first three accept `--package PATH` for a comparison build and a repeated
`--with-mod PATH` for other mod folders. The first checks both + buttons,
the folder menu, Ctrl+T, Escape, close and undo. It also checks that reusing
an empty tab reveals its new position in a long folder and keeps the
browser's tab order in sync with the visible rows. The second measures the
visible edge of a closing tab and the gap between its neighbours each frame.
Also inspect an actual close in a long folder, in the middle and at the end.
The last two cover folder controls, Sticky tabs, menu moves, drops and settings.

## Repository path length

Sine installs and updates a Zen-Mods mod by unpacking the whole repository inside
`chrome/sine-mods/<mod id>/`. Better Zen Folders has a 36-character id, so a repository
path much over 100 characters exceeds the Windows path limit in a normal profile and
aborts the update halfway. Fixtures that need deep paths are stored in
`long-fixtures/` and listed in `long-fixtures/map.json`; `tools/run-tests.mjs`
restores them to their original paths in the temporary test project and refuses to
run while any tracked repository path is over 100 characters.

## Proof boundaries and platform checks

- An absent historical screenshot is an explicit skip. Its original personal
  image is intentionally not public. Setting `BZF_ROUND10_SCREENSHOT` enables that
  historical measurement locally; ordinary product regressions still run without it.
- Installed-archive qualification is opt-in: set `BZF_CHECK_INSTALLED_ZEN=1`
  when intentionally comparing an installed Zen or explicitly supplied archives.
  The normal fixture suite does not require Zen. An opt-in missing archive or
  unreviewed source identity fails; it is not silently skipped.
- Windows-only installed-archive/staging checks are platform guarded. Other
  operating systems cannot claim those results from the reduced suite.
- The installed Zen receiver guard accepts only reviewed whole-entry hash pairs.
  Native `moveTabTo` remains replayed byte-for-byte. If the browser auto-updated,
  inspect the relevant archive methods before adding a new identity fixture.
- PowerShell staging checks use `pwsh` on PATH, or explicit `BZF_PWSH`.
- Native archive paths can be supplied via `BZF_NATIVE_ROOT_OMNI` and
  `BZF_NATIVE_BROWSER_OMNI`; ordinary installation defaults are non-personal paths.
- Frozen native, Sine and small Zen Icons source fixtures are checked in. They are
  implementation inputs, not a saved browser profile. See THIRD-PARTY.md.
- Historical proposal/fault-injection environment switches remain opt-in. Some
  intentionally exercise a rejected baseline or expect failure; they are not the
  normal release command. Frozen 0.3.6/0.3.11 inputs exist for those comparisons.

The suite writes renders, staging profiles and optional evidence under its fresh
scratch project. These outputs are reproducible and must not be committed. A
technical verification summary and changed source/tests are normally sufficient.

## Disposable native Zen probes

On Linux or WSL, the Python tools in `tools/` drive the Linux Zen 1.28b build from
`development/tools/` (`zenprobe.py`, `zenshot.py`) on a private Xvfb screen. Set
`ZENSHOT_DISPLAY` to your own display; `zenshot.py` refuses a display another run is
already using.

- `tools/settings_native.py [before] [migrate] [downgrade] [failwrite] [dropdowns] [unload] [window] [effects] [ionicons]`: the
  0.3.35 settings window and its migration. `migrate` builds Sine's settings page
  first with the mod's script switched off (Sine writes every dropdown's default),
  then lets the mod run and checks the old choices won. `window` checks conditional
  rows on first open, that choices save and that every label and choice fits, and
  saves light and dark screenshots; `effects` changes each merged setting and checks
  the sidebar (real middle-clicks and double-clicks via `tools/xdo_helpers.py`).
  `downgrade` and `before` use 0.3.33 from git (`BZF_OLD_REF`); `ionicons` needs
  `BZF_ZEN_ICONS` set to a Zen Icons package. The module docstring lists each case.
- `tools/nested_undo_native.py [--main] [case ...]`: 0.3.36's subfolder undo with real
  Ctrl+Shift+T, the delete question and the Recently Closed menu (xdotool). `records-*`
  run this build and `main` and compare what Firefox records, field by field (apart
  from the mod's own custom values); the other cases print PASS or FAIL for the
  build, or INFO when they only record what happens. The module docstring lists
  each case.
- `tools/readme_screenshots.py`: the user README's pictures.
- `tools/size_limit_shots.py OUT_DIR [--dark] [--names=...] [--icons=...]`: the pictures behind
  the two size boxes' limits (0.3.37), and the settings box with an old size and a clamped edit.
- `tools/size_limit_native.py`: the two size boxes with real keys (xdotool), 12 steps, each
  with its own starting size and a focus check: Enter and Tab separately on an untouched box
  and after Escape, the saved size typed again, real edits, Codex's Tab-away sequence, Tab out
  of the page, sizes changed in about:config, a saved `+30`. Prints PASS or FAIL per step.
- `tools/drawn_choices_native.py [PACKAGE_DIR]`: the drawn choices (0.3.38) with real clicks
  and keys (xdotool), 14 steps: both rows drawn and the dropdowns hidden; a click on All
  Closed saves it and the real folder preview then opens with Media closed; a click on
  Folded Corner saves it and the sidebar's Sticky tab shows the corner; Right, Left, End and
  Home; one Tab stop per group; a change in about:config while focus is in the group (the
  Tab stop stays on the focused choice, Tab still leaves in one step); the script imported
  a second time without unload (Sine #790) and Sine's own module loader run again (one
  control each); only the dropdown in a row replaced; forced colours; unload, then a row
  rebuilt afterwards stays a dropdown. Prints PASS or FAIL per step.
- `tools/drawn_choices_shots.py PACKAGE_DIR OUT_DIR [--name=...] [--dark] [--height=...]`:
  each setting's row in the settings window (dropdown or drawn, same crop), the real
  folder preview and Sticky tab for every choice, and `compare-*.png` with each drawing
  next to the real thing. `readme_screenshots.py drawn-settings` makes the README's two
  pictures of the drawn rows.
- `tools/windows_native.py [--package DIR] [case ...]` (0.3.39): two synced windows, headless,
  no screen needed. `intent` (Pin URL in one window, Unpin URL in the other: both copies
  and both windows' pins follow), `newwindow`, `conflict` (copies left disagreeing by 0.3.38,
  then the script loaded again: left as they are, no alert; Use Current Page waits; Unpin
  URL settles both), `later` (a later Pin URL in window 2 survives start-up passes in both
  orders), `syncoff` (sync off, Pin URL, sync on: no mismatch), `restart`, `duplicate`, `folderid` (an
  id used only in the other window is not free), `private` (a private window is never a
  copy), `reload` (loaded twice without unload in both windows, Pin URL, unload), `closing`
  (a URL-pin disagreement blocks neither the Unload or Close shortcut nor the close command),
  `unlisted` (window 2's copy missing from its workspace list is still written, found by
  id), `besteffort` (window 2's record write fails: Pin URL succeeds, a disagreement that one
  Unpin URL settles), `madefolder` (a folder made with two windows open: no error and no
  mark in either window since 0.3.40, and Close and Unload aren't blocked; Keep URL Unpinned is offered, records "ordinary" on both copies with no address, Unload works again, Pin URL
  on window 2's `about:blank` copy saves nothing), `madepin` (a new folder tab offers Pin URL
  in one window; Pin URL from window 1's real page pins both copies of a two-window fresh
  folder), `reloaded` (the same after the mod loads
  again in both windows: nothing blocked; a mark set by hand still gets Keep URL Unpinned), `moved` (a move from window 1 leaves window 2's pin), `freshclose` (tabs moved
  into a new and an existing folder, one window and two: Zen's pinned-tab × button, the close
  command and the Unload shortcut work at once, also on window 2's copy, which has no record). Prints
  PASS or FAIL per case; `--package` runs another build (for example 0.3.38 from git).
- `tools/nested_undo_native.py --versions`: checks that the build (version from theme.json)
  and the comparison package (0.3.35, commit 298bcd2, or `NESTED_UNDO_COMPARE_REF`) load.

`tools/native/run.mjs` retains the 0.3.26 folder-plus and earlier Settings-homepage
reproducers. It requires an installed Zen executable and a clean disposable Sine
bootstrap: install Sine in a new blank test profile, close that instance, and point
`BZF_SINE_BOOTSTRAP` to its `chrome` directory containing `JS` and `utils`. Never use
an everyday browser profile. Only bootstrap code is copied; history, cookies,
session files and user preferences are not copied.

Run `node tools/native/run.mjs folder-plus.js` from this directory. The runner
creates a new owned profile under `.backup-scratch/native`, installs the current
repository package there and serves synthetic pages on loopback. The base driver
checks the returned Marionette profile identity and quits only its own process.
External browser traffic is blocked by a dead proxy with a loopback exception.
Raw local receipts/logs may contain machine paths; keep them private.

Optional controls:

| Variable | Meaning |
| --- | --- |
| `BZF_ZEN_BINARY` | Installed Zen executable; default is the ordinary Windows installation path. |
| `BZF_CANDIDATE` | Another explicit package directory, for a baseline comparison. |
| `BZF_WITH_ICONS=1` | Add the repository's current Zen Icons package to the fresh profile. |
| `BZF_TEST_PINS=0` | Disable optional folder URL-pin separation in that fresh profile. |

`folder-plus-baseline.js` is the simple creation/frame assertion; version 0.3.25
should fail it. `settings-homepage.js` exercises the unchanged Sine homepage
handler against a synthetic disabled mod entry. A clean bootstrap may use a
different Sine version; record it and do not promote old qualification to a new
environment merely because the script starts.

Performance and checklist probes (0.3.27):

- `perf-observers.js` builds about 300 tabs and twelve folders, then counts each
  observer callback and reconcile through a chrome-context wrapper installed only
  while stock Sine reloads the mod. It drives title churn (Gecko `_setTabLabel` and
  real self-retitling pages), page reloads, 40 keystrokes typed into a page through
  `nsITextInputProcessor`, and a structural control that must still reconcile.
- `checklist.js` covers folder decorations, underline centring (LTR/RTL, outline-free
  icons with `BZF_WITH_ICONS=1`), restore metadata (folder rename, Undo Close Tab in a
  regular and a synthetic RSS live folder), URL-pin badges and Sine disable/re-enable.
- `node tools/native/run.mjs restart-move.js restart-verify.js` runs two phases on one
  profile: move a tab between folders and pin a URL from the tab menu, quit, resume.

Names given together run in order against the same owned profile, one Zen at a time.
Zen 1.24 / Gecko 159 needs `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1` for chrome-context
Marionette; the driver sets it on the launched process only. `BZF_NATIVE_TIMEOUT_MS`
raises the per-script timeout (default 40000) for the larger probes. The repository's
frozen Sine loader (`../better-pins/artifacts/review-runtime`) is a suitable clean
`BZF_SINE_BOOTSTRAP`.

Never turn a successful disposable test into authority to alter an everyday
profile. Saved preferences and real browsing sessions are outside these scripts'
scope. A native engine failure, harness failure and product assertion failure
must be recorded separately.

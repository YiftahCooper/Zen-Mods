# Developing Glance Controls

The files in [`glance-controls/`](../../glance-controls/) are the complete mod; there is no build step or package manager. This folder (`development/glance-controls/`) holds the native-browser tests and screenshot capture code. It used to live inside the mod folder, but Sine copies a mod's whole folder into every user's profile, so it moved here in December 2026. Development does not require the original author's machine or browser profile.

## Where changes go

| File | Responsibility |
| --- | --- |
| `chrome.css` | Side, scaling, visibility, spacing, and the CSS-only position fallback. |
| `copy-url.uc.js` | Copy URL button, current Glance URL, feedback, and precise centring of the visible stack. |
| `button-order.uc.js` | Order, the consolidated settings list, and its visibility checkboxes. |
| `preferences.json` | Sine's declarative settings and defaults. |
| `theme.json` | Stable identity, script registration, version, and update source. |

Keep the internal ID `glance-button-position` and the `glance.position.*` preference names stable. The display name and folder were renamed to **Glance Controls** without resetting installed preferences. The native button container is `.zen-glance-sidebar-container`; avoid selectors based on Sine's displayed mod name.

The percentage positions the centre of the visible stack along the Glance panel, with a 15px edge margin. CSS alone uses the available travel distance. Copy URL must read the currently displayed browser URI, including navigation after opening Glance, and must touch the clipboard only when clicked. Hidden buttons remain in the settings order and leave no gaps in the visible stack.

## Run unit tests

`tests/observers.test.mjs` runs both scripts in jsdom with stubbed `Services.prefs`, `ResizeObserver` and unload hook. It needs Node 20+ and no browser. It checks that unrelated tab-panel mutations trigger no document-wide search and that each new Glance container is arranged exactly once. It proves nothing about native geometry or Sine. Install jsdom once into ignored scratch, then run from the collection checkout:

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

It also checks the button order, including Expand (Zen 1.25 renamed its command to `cmd_zenExpand`; buttons are found by class); both scripts loaded a second time and then unloaded through Sine's last unload callback, in the browser window and in the settings dialog (one Copy URL button, one click handler, one order list, nothing left running after unload); and, in a second Zen with the pseudo right-to-left locale (`intl.l10n.pseudo=bidi`), that Follow the Sidebar puts the buttons on the side the sidebar is really drawn on, normal and compact (both compact styles), while Button Side stays a real side on screen. On 2026-12-07 it passed 23 of 23 on Zen 1.25.1b with the pinned Sine fixture (0.4.6 fails 6 of them). It measures where the buttons sit; it does not prove how they look.

On Linux/WSL, `tests/screenshots_linux.py [folder]` captures the four README images (`left-centred.png`, `right-compact.png`, `follow-sidebar.png`, `settings.png`) at double resolution from a disposable Zen on a private Xvfb screen, using `development/tools/zenshot.py`; without a folder it writes straight into `glance-controls/screenshots/`. Test pages have small coloured favicons and their text sits on the side the crop shows. The 2026-12-07 images came from it, on Zen 1.25.1b.

### Checked by hand on Zen 1.25.1b (2026-12-07, polish pass)

In a disposable profile on a private Xvfb screen, with Glance Bubbles installed too: every side/Follow/sidebar combination, heights 0, 37.5, 50, 100 and invalid text, sizes 0.25 to 5 and invalid text, all buttons hidden, reordering; real pointer clicks on the buttons and Copy URL; compact mode; a Glance from a tab in split view; a 900 px window; dark theme; Sine's settings dialog (dropdown, number boxes, arrows and checkboxes all apply live); the mod turned off and on in Sine with a Glance open; both scripts loaded twice (one Copy URL button, no errors; that check was too weak, see 0.4.7 below); a Little Zen window (no errors). The settings dialog's arrows used to sit 10 px past the fields above them (Sine gives every row `width: 100%` plus padding); 0.4.6 adds `box-sizing: border-box` to the list.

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

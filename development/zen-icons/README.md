# Zen Icons — Sine mod

This folder is the source of the Zen Icons mod published at `zen-icons/` in this
repository. It keeps the layout of the Zen browser source tree it was developed in,
so the paths match Zen's own files:

- `src/zen-icons-sine/` and `sine/zen-icons/`: the mod itself.
- `src/zen/common/emojis/`: the icon catalogue modules.
- `src/browser/themes/shared/zen-icons/common/selectable/`: Zen's own picker icons
  (MPL-2.0, from Zen). The tests check that the catalogue covers every one.
- `zen-desktop-patch/`: an earlier version of this work as changes to Zen itself,
  kept for reference. `BASE` is the `zen-browser/desktop` commit the patch applies to.
- `docs/history/`: notes from the September 2026 audit and repair rounds.

You do not need to compile Firefox. To build and test:

```sh
npm ci                  # installs the pinned lucide-static package
npm run generate:icons  # writes the Lucide icon assets (not stored in git)
npm run check:sine      # builds dist/sine/zen-icons and runs the test suite
```

To publish, copy `dist/sine/zen-icons/` (without `package-inventory.json`) over
`zen-icons/` at the repository root, and bump `version` and `updatedAt` in
`sine/zen-icons/theme.json` and the header of `sine/zen-icons/ZenIcons.uc.js`.

- `npm run test:icons` runs helper, runtime lifecycle, catalogue and synthetic
  Windows deployment regressions. Node's experimental VM-modules flag is used
  only by the offline runtime fixture; it is not required by Zen.
- `npm run build:sine` produces `dist/sine/zen-icons`, including a SHA-256 file
  inventory checked by the installer.
- `npm run check:sine` builds and runs the full icon suite.
- `node scripts/generate_zen_icon_catalog.mjs --check` verifies the pinned Lucide
  assets/catalogue without rewriting them.

See [custom packs](docs/zen-icon-packs.md) for supported images, naming, categories
and optional tags. No account or network service is needed. Images retain colour
and aspect ratio; do not add custom SVGs.

## Compatibility and testing

Zen Icons owns icon and outline selection. Better Zen Folders owns folder colour
and the native Move/Add Tab to Folder menu. Zen Icons consumes the shared colour
variable/attribute, never a second colour database. Tab, folder and space picker
targets are kept separate. The native `closeOnSelect` option applies consistently
to all providers.

`scripts/deploy_sine_mod.ps1` requires PowerShell 7, an existing Sine profile and
a complete generated package. `-DryRun` checks inputs without installing.
Installation refuses a locked profile. It stages and verifies a candidate before
swapping directories, retains the previous generation, and updates only this
mod's Sine entry/import. The result returns a specific backup path.

`-Rollback -BackupPath <returned path>` restores that operation's predecessor
code, preserving CURRENT custom images and unrelated mod settings. Legacy and
incomplete backups are not silently selected. An interrupted attempt is retained
with its phase and inventory; further installs refuse to obscure that evidence.
For a verified `ready` attempt, `-Recover -BackupPath <attempt path>` restores
its predecessor without requiring the original package. Earlier incomplete
`preparing` attempts require inspection; the utility refuses to guess.

The optional `tests/live/ZenIconsLiveTest.sys.mjs` harness is a separate, mutating
browser test. Offline success does not claim that harness ran or that the popup's
visual layout was accepted. Do not launch it automatically on the user's desktop.

## Round 1 follow-up (September 2026)

Tab and space Lucide selections use generated `display-lucide/` assets with
their own light/dark paint. Folder selections retain the original recolourable
assets, so Better Zen Folders remains the only owner of folder colours. Existing
saved Lucide choices also receive the missing stroke context in native tab and
space image elements; saved user values are not migrated.

Known folder callers offer emojis as colour-preserving SVG image values. The
same native font availability limits apply as for ordinary Zen emojis. Default
previews distinguish tab squares, space circles and native folder shapes. All
selections go through the callback bridge rather than hidden native buttons.

Round 1 repair evidence is in `artifacts/round1-2026-09-14/REPAIRS.md`.
The earlier broad audit is in `artifacts/audit-2026-09-06/REPAIRS.md`.

## Round 2 candidates (0.2.x)

Sine Mods now exposes **Zen Icons settings**, with separate provider defaults
for tabs, folders and spaces. All providers and categories start enabled.
Category visibility can be changed using the checkboxes beside category names
in Filter. Clicking a category name still jumps to it and reveals that category.
Filter changes last for the current picker opening only; **Save as Defaults**
stores them for that picker type. The settings panel also exposes the hidden
category list as comma-separated names, including custom categories.

The separate tab **Reset Icon** button, with a reset arrow, removes the custom override and restores the
previously remembered native favicon or the browser's local favicon cache.
The tab **Default** section contains only the explicit, persistent no-website
square as an image-only tile, with **Default Tab Icon** as its hover/accessibility
label, using Zen's native theme-aware placeholder styling. The Default section
stays pinned for every query, including `default`; it is not a tagged catalogue
entry and is not duplicated in the search results. Previously selected
blank squares use that same corrected presentation; no reselection is needed.
Reset never reloads the page or guesses a network favicon URL. If neither a
remembered icon nor a local cached favicon exists (for example a previously
customized private tab), it leaves the native no-icon fallback until the page
supplies an icon again. Space Default is Zen's small grey dot.

Optional isolated layout tests use `ZEN_ICONS_PLAYWRIGHT_MODULE` pointing to an
installed Playwright module. They run headless, block network requests, and
never connect to or launch the user's Zen profile. Without the variable those
layout tests report explicit skips; candidate verification runs them enabled.
On Windows set `PLAYWRIGHT_BROWSERS_PATH` to the existing browser cache when
the execution environment redirects Local AppData. Set `ZEN_ICONS_BZF_ROOT`
to a Better Zen Folders checkout to include both-load-order and RTL interaction
fixtures. Test-generated packages and profiles use `.backup-scratch/`.

## Release Candidate 0.3.0-rc.4

RC4 keeps custom artwork in `PathUtils.profileDir/zen-icon-packs`, outside the
directory stock Sine replaces on update. A small `chrome.manifest` maps that
directory for native tab/Space icons; Zen's native tab setter deliberately
rejects plain `file:` icon URLs, so its security allowlist is not overridden.
Folders keep their native local-file rendering. Legacy local-test packs and
saved choices migrate once without deleting originals or overwriting conflicts.
See the custom-pack guide's upgrade warning **before** stock-updating an older
local test installation. Uninstall retains artwork but does not promise native
icon rendering without the mod's resource registration.

RC3 also corrects a version-drift mismatch: the Default tab choice and preview
now use installed Zen 1.23's literal native blank asset and toolbar-element
background, not the older accent-colour/half-opacity approximation. Native
tests compare both against a real no-website tab in the same window. The
neutral-colour option still applies independently when selected.

RC2 fixes Filter popup keyboard focus/return and Default heading overflow at
narrow sidebar widths. Native keyboard checks use trusted WebDriver actions,
not synthetic DOM key events. Further native scenarios cover repeated picker
use, two browser windows, missing-file recovery, corrupt artwork, and actual
PNG/JPEG/WebP/AVIF/ICO decoding. These checks run in newly created headless
profiles only; they never attach to an existing browser or reuse its profile.

Category names now merge across packs regardless of case or repeated/outer
spaces. The reserved native Default controls remain separate; a pack category
named Default appears as **Default (Custom)**. Category images can come from a
`Category Icon` raster file or a local JSON image path, with bounded loading and
fallback decoration. See the included custom-pack guide for exact precedence.

**Use Space Colour for Default Tab Icons** starts enabled. Turn it off for
neutral default squares in both the picker and tab strip. Folder colour policy
continues to belong to Better Zen Folders.

**Double-Click an Icon to Open the Picker** starts disabled. When enabled it
applies to tab, folder and Space icons, including Space switcher icons. Normal
tab selection remains immediate. A single click on Zen's reset-to-pinned-URL
overlay waits 500 ms so a double-click can open the picker without resetting
the page. Modifier clicks retain native behaviour. URL-pin badges and Sticky
controls remain separate. Pending resets cancel on drag, tab movement,
navigation, close, or mod teardown.

Tabs, Folders and Spaces retain independent picker defaults. Settings headings
are larger; Save as Defaults also refreshes open Sine settings controls without
overwriting a focused text-field draft. No website is reloaded to restore a
favicon, and no network icon repository or account is required.

## Release Candidate 0.3.0-rc.7

- Filter: each category name is in its own box beside its icon, and the panel
  is 400 px wide (still capped by the window). Long names such as
  Communication stay on the icon's row; a name that cannot fit wraps beside
  the icon instead of dropping below it.
- Folders without the outline enlarge emoji by 1.5 instead of 1.36. An emoji
  is drawn as SVG text and fills less of its box than an image or icon. In a
  disposable Zen 1.25b the emoji went from about 13 px to 15 px, the size of a
  custom image (15 px) and close to a Space emoji (16 px). Emoji values are
  recognised by their SVG `<text>`, so earlier choices change too.
- The custom-pack guide was rewritten and checked against the code.

## Release Candidate 0.3.0-rc.8

- Lucide icons on folders show again. They were saved as `file://` URLs, and
  Gecko gives `context-stroke` only to `chrome://` and `resource://` images, so
  they painted nothing. Folders now keep the packaged
  `chrome://sine/content/zen-icons-local/lucide/` URL, and a folder saved with
  the old `file://` URL is moved to it on its next refresh (startup included),
  which Zen then saves. Checked in a disposable Zen 1.25b with and without the
  outline and with a Better Zen Folders colour; emoji folders are unchanged.

## Release Candidate 0.3.0-rc.9 (December 2026 polish pass)

Checked in a disposable Zen 1.25.1b (see the polish report for the full list).

- Loading the script twice in one window (Sine #790) gave the picker two sets of
  controls. The newest copy now disposes the earlier one first (a window-level
  `Symbol.for("zen-icons-local.instance")`), and `dispose` runs once, so Sine's
  later unload of the first copy cannot undo the second.
- A collapsed sidebar (about 60 px) made the picker 60 px wide. The picker is
  now at least 240 px (and at most the window width minus 16 px).
- Search: an icon named exactly what was typed ranks above icons that only have
  it as a tag, and during a search the categories are ordered by their best
  match instead of alphabetically ("star" used to show the star 70th of 73).
  A query without letters or digits, such as a pasted emoji, finds that emoji
  instead of showing everything.
- A search with no results (or a Filter that hides everything) shows a short
  message instead of an empty list. The search placeholder is "Search icons" so
  it fits a narrow sidebar; its accessible label is unchanged. The search box
  uses `dir="auto"` for Hebrew input.
- Filter: **Save as Defaults** is styled like **Open Custom Icons Folder**;
  both get hover and keyboard-focus styles.
- `tests/icons/sine-deploy.test.mjs` runs only on Windows (it calls
  PowerShell 7 by its Windows path).
- README screenshots: `scripts/readme_screenshots.py` (2x, Segoe UI; the
  folder-colour shot also stages Better Zen Folders). Note for harnesses: closing
  Zen's own empty start tab (`zen-empty-tab`) makes Zen 1.25.1b hang on quit and
  lose the session, with or without mods; the script leaves it open.

## Release Candidate 0.3.0-rc.10 (review fixes)

- A second load while the picker was open left it blank (the old copy removed
  its view but the popup stayed open). `dispose` now closes a picker it is
  showing, so Zen settles its open call and the next opening builds the new view.
- Emoji queries are recognised before text tokenisation: keycaps (`1️⃣`), flags,
  ZWJ sequences and skin tones (ignored) find the emoji. A query with no emoji
  part (a lone variation selector or joiner) finds nothing instead of everything.
- A sidebar that measures 0 px now gets the minimum width, capped by the window,
  instead of keeping a width from an earlier opening.
- Search reads at most 200 characters and 16 distinct words, so a long paste
  cannot stall the window.

## 0.3.0 (December 2026, round 2)

The first release that is not a release candidate.

- Keyboard: in the picker, Down from the search box highlights the Default tile,
  then the icons. Focus stays in the search box (`aria-activedescendant`, like a
  combo box), so typing, dead keys and input methods keep working there; the
  highlighted icon has the focus look. The arrow keys move the highlight
  (Left/Right cross into the next or previous category, Up/Down keep the column,
  a short last row is not skipped, right-to-left windows swap Left and Right),
  Enter chooses it, and Up from the Default tile or typing ends it. An icon
  reached with Tab or a click has real focus: the arrows move focus, and a
  printable key (capitals too) sends focus back to the search box. Only plain keys
  aimed at the search box or an icon are handled, so Tab, Esc, Space, Shift+arrows
  and shortcuts are unchanged. Down right after fast typing first applies the
  pending search. A catalogue refresh keeps the focused or highlighted icon (also
  one drawn later), or returns to the search box if it is gone. The column count
  comes from a category grid (not the Default row, which has no gap and so one
  more column) and is measured again by a `ResizeObserver` whenever the list
  changes size, for example when a scrollbar appears. The logic is
  `src/zen-icons-sine/grid-keyboard.mjs`; tests are
  `tests/icons/grid-keyboard.test.mjs`, `tests/icons/grid-keyboard-runtime.test.mjs`
  and, with real key presses, `tests/native/grid_keys_linux.py`. Left over: a
  dead-key accent typed as the very first key on an icon focused with Tab or a
  click is lost (the platform only composes in a text field); IME and
  right-to-left were not tested natively.
- Dark mode: a folder coloured by Better Zen Folders got a black outline in both
  themes, which vanished on the dark sidebar (with a near-black colour the whole
  folder vanished). `--zen-folder-stroke` is now
  `light-dark(#000000, color-mix(in srgb, var(--zen-colors-primary) 15%, #ebebeb))`:
  black in light mode, and in dark mode exactly Zen 1.25.1b's own dark folder
  stroke (`zen-folders.css`). Better Zen Folders uses the same value. The icon
  inside a folder with its outline stays black.

## 0.4.0 (December 2026, round 3)

Add Your Own Picture: the owner chose all three ways (upload, web address
downloaded once, paste). The logic is `src/zen-icons-sine/picture-import.mjs`;
the picker part is in `createPickerView` (`pictures` option) and the service in
`initializeZenIcons` (`pictures`).

- A toolbar button (`aria-expanded`) opens a section under the search box:
  **From a File…**, **Paste Picture**, a web-address field with **Download**, a
  limits note and a `role="status"` line. One task runs at a time; controls are
  disabled meanwhile.
- Every picture goes through one path: the type is sniffed from the first bytes
  (PNG, JPEG, WebP, AVIF via `ftyp` brands, ICO with at least one image; GIF and
  SVG get their own messages), it is opened as an image (refused above 8192 px on
  a side, read from the header before any decode), kept byte for byte up to
  512 px, otherwise shrunk to 512 px (halving steps, then the final size) and
  saved as PNG. It is written to a temporary name the scanner ignores and moved
  into `zen-icon-packs/Added Pictures/` with `noOverwrite`, so an existing file is
  never replaced ("Cat 2.png", ...). Linked folders are refused.
- Files: `nsIFilePicker`. The chooser takes focus and closes the picker (checked
  with the real GTK chooser; setting `noautohide` after the popup opened has no
  effect, since popups read it when they open). The runtime remembers the anchor
  and options and opens the picker again with the outcome; Zen's tab, folder and
  Space callers deliver choices through `onSelect`, which still works.
- Web address: `fetch` from the chrome window with `credentials: "omit"`,
  `referrerPolicy: "no-referrer"`, `cache: "no-store"`, redirects followed, a
  20 s limit, and 5 MB checked against `Content-Length` and while streaming.
  Only http and https. The name comes from the final address.
- Clipboard: `navigator.clipboard.read()` for the button. Ctrl+V with only a
  picture on the clipboard (Copy Image) fires no paste event in a text box, so
  the key itself is handled when `Services.clipboard` has an image flavour and
  no `text/plain`; with text, the paste event takes the picture only when the
  text is empty or an address (`pasteWantsPicture`).
- Pictures directly in **Added Pictures** form a category of that name
  (`ZenCustomIconPacks.mjs`). Only those are removable: right-click, the menu
  key or Delete on a focused one shows a confirmation bar (Cancel focused).
- Tests: `tests/icons/picture-import.test.mjs`,
  `tests/icons/picture-picker-runtime.test.mjs`, and in a disposable Zen
  `tests/native/pictures_linux.py` (40 checks: local web server with cookie,
  redirect, 404, page, over-size declared and streamed, too many pixels; stand-in
  and real GTK chooser; Copy Image, Paste Picture and real Ctrl+V; removal by
  keys and mouse; double load; restart). Screenshots: `scripts/picture_shots.py`.
- Not tested: Windows and macOS file choosers (the reopen is designed for the
  picker closing; if it stays open there, the outcome shows in place), a screen
  reader, private windows.

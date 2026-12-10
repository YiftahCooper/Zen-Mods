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
  assets/catalogue without rewriting them. The catalogue is built from
  lucide-static's `tags.json` plus `data/lucide-overrides.json` (names, aliases and
  search words); edit the overrides, then run the script without `--check`.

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
downloaded once, paste). The rules are in `src/zen-icons-sine/picture-import.mjs`,
the network side in `src/zen-icons-sine/picture-network.mjs`, the picker part in
`createPickerView` (`pictures` option) and the service in `initializeZenIcons`
(`pictures`). A Codex review of the first version led to the changes marked
"(review)".

- A toolbar button (`aria-expanded`) opens a section under the search box:
  **From a File…**, **Paste Picture**, a web-address field with **Download**, a
  limits note and a `role="status"` line.
- One task at a time per window, kept in the service, not the picker (review):
  closing and reopening the picker can't start a second one; a picker opened
  meanwhile shows the task as busy, then its outcome. Each task has an
  `AbortController`; `dispose()` (mod unloaded, or a second copy taking over,
  Sine #790) aborts it: the download channel is cancelled, and saving and
  reopening the picker check the signal first.
- Every picture goes through one path: the type is sniffed from the first bytes
  (PNG, JPEG, WebP, AVIF via the `ftyp` major and compatible brands read on
  four-byte boundaries (review), ICO with at least one image; GIF and SVG get
  their own messages). It is loaded as an image; the size from the header must be
  at most 8192 px a side and 16 megapixels (64 MB decoded) (review); then
  `img.decode()` must succeed and the frame is drawn to a canvas and always
  saved as a new PNG of at most 512 px (halving steps, then the final size)
  (review). This drops animation and metadata. Not a sandboxed decoder: Gecko's
  own decoders run in the parent process, as for any favicon.
- Byte limits (review): 5 MB for files (`IOUtils.read` with `maxBytes` = limit
  + 1, after a `stat` check) and downloads (`Content-Length`, then the running
  total; the request is cancelled at once, though Necko may already have read
  ahead: the test saw 8 to 9 MB arrive at the server before the hang-up); 32 MB
  for clipboard pictures (the system's copy is usually an uncompressed PNG),
  checked from the blob's size before it is read.
- Saving (review): the file name is `<name> (<8-letter tag>).png`, with a random
  tag never used before (not on disk, not in the ledger, not among removed
  names), so a removed picture's name is never reused. The label is cut so the
  name fits in 255 bytes of UTF-8, composed and decomposed (macOS) (re-check).
  The bytes go to a short temporary name independent of the label
  (`.adding-<tag>.tmp`, which the scanner ignores), then `IOUtils.move` with
  `noOverwrite`; a cancel (mod unloaded) is checked again just before the move;
  on any failure the temporary file is removed. The ledger
  `<profile>/zen-icons-added-pictures.json` records each file's name, size and
  SHA-256 (written with `tmpPath`); if it can't be written the picture is
  removed again. The catalogue shows the ledger's name instead of the file name
  (`addedPictureLabels` in `ZenCustomIconPacks.mjs`); without a ledger entry,
  a tag-shaped name is shown without its tag.
- The ledger is validated as a whole (`validLedger`: version 1, every entry with
  a label, an integer size and a 64-hex SHA-256, removed names without slashes)
  (re-check). A damaged one owns nothing. Before the next add or removal it is
  moved aside to `zen-icons-added-pictures.json.damaged-<time>` and replaced by a
  safe minimum: every tag-shaped file name in the folder is reserved (in
  `removed`), none is owned, so no earlier picture becomes removable by guess.
  A ledger that exists but can't be read or parsed counts as damaged. If even
  its existence can't be checked, or it can't be moved aside, adding and
  removing stop with a plain message ("ledger-unreadable").
- Removal (review, re-check): only files in the ledger, directly in **Added
  Pictures**, are offered. At confirmation the ledger is read again; the file is
  renamed to `.removing-<tag>.tmp` in the same folder (one atomic move), and
  that moved file must have the recorded size and SHA-256 ("changed"
  otherwise). Then the ledger is written and the moved file deleted. If the
  check or the ledger write fails, the file is moved back. So a file written at
  the old name during the check is never deleted, and a failed ledger write
  never leaves the picture gone. Saves and removals queue one after another.
- Files: `nsIFilePicker`. The chooser takes focus and closes the picker (checked
  with the real GTK chooser; setting `noautohide` after the popup opened has no
  effect, since popups read it when they open). The runtime remembers the anchor
  and options and opens the picker again with the outcome; Zen's tab, folder and
  Space callers deliver choices through `onSelect`, which still works.
- Web address (review): one Necko channel per hop, `LOAD_ANONYMOUS`,
  `SEC_COOKIES_OMIT`, no referrer, cache bypassed, notification callbacks that
  refuse every interface (no login prompts), `redirectionLimit = 0` so a 3xx comes
  back with its `Location`. Before each hop the address must be http or https
  without a user name or password, not `localhost`/`*.localhost`, and every
  address Firefox's resolver returns must be public (not loopback, private,
  shared, link-local, unique-local, multicast or reserved; IPv4-mapped and NAT64
  addresses are judged by their IPv4 part). "Public" means outside every range
  IANA's special-purpose registries list as not globally reachable; for IPv6,
  only global unicast `2000::/3`, without `2001::/23`, `2001:db8::/32`,
  `2002::/16` (6to4) and `3fff::/20` (re-check). The lookup gets the download's
  signal and is cancelled on the time limit or a cancel; the wait for it ends
  then too (re-check). When the response starts (`onStartRequest`), before any
  of it is read or used, the address actually connected to is checked
  (`checkConnectedPeer`): it must be public; if a proxy other than Gecko's
  `direct` was used, or no address is reported, the response is refused as
  "unverified" (re-check). At most 5 redirects; 20 s in all. The name comes from
  the final address. For tests only, `ZEN_ICONS_TEST_DOWNLOAD_ORIGIN` in the
  environment allows one exact origin.
- Limits of the address rules (re-check). They are defence in depth, not a
  guarantee: any web page can already make the browser load a picture from a
  local address, and these requests carry no cookies or logins. The lookup and
  the connection are separate, so a name that changes between them (DNS
  rebinding) can still make the request reach a local address; the second
  check then refuses the response, but the request itself was already sent.
  The connection is not pinned to the checked address: Gecko has no simple
  per-request way to do that. Users behind a proxy can't add pictures by web
  address at all.
- Clipboard: `navigator.clipboard.read()` for the button. Ctrl+V with only a
  picture on the clipboard (Copy Image) fires no paste event in a text box, so
  the key itself is handled when `Services.clipboard` has an image flavour and
  no `text/plain`. With text as well, a paste in a text field pastes the text
  (review); outside a field the picture is taken when the text is empty or an
  address (`pasteWantsPicture`). The review suggested image-only Ctrl+V only
  outside fields; it stays in the search box too, because the search box has
  the focus whenever the picker opens and there is no text to lose.
- Names (review): Windows device names are caught before the first dot and with
  superscript digits (`NUL.backup`, `COM¹`).
- Pictures directly in **Added Pictures** form a category of that name
  (`ZenCustomIconPacks.mjs`).
- Tests: `tests/icons/picture-import.test.mjs`,
  `tests/icons/picture-picker-runtime.test.mjs`, and in a disposable Zen
  `tests/native/pictures_linux.py` (69 checks; see its docstring).
  Screenshots: `scripts/picture_shots.py`.
- Not tested: Windows and macOS file choosers (the reopen is designed for the
  picker closing; if it stays open there, the outcome shows in place), a screen
  reader, private windows, DNS over HTTPS, two windows adding pictures
  at the same moment (saves and removals from all windows share one queue in
  the module, and the ledger is read again before every write).

Folders (option E, round 3): with the outline on, the inner icon is black, or
white when black would have less than 3:1 contrast with the folder colour
(near-black, navy, dark red). The Better Zen Folders presets and other mid
colours keep black. `innerIconColorOnFolder` in `folder-presentation.mjs`.

## 0.4.5 (December 2026, round 7: picker defaults only in Filter)

The owner's answers on the Round 7 page (cards r7-zi-hidden and r7-zi-show), by his rule
"one control per feature":

- The settings window lost the twelve Show rows (Show Emojis, Show Zen Icons, Show Lucide
  Icons, Show Custom Icons for each picker), the three Hidden Categories rows and the three
  picker headings (Tab Picker, Folder Picker, Space Picker). `createSinePreferences` now
  returns General (two settings) and the Picker Defaults heading with its note
  (`PICKER_DEFAULTS_NOTE`).
- The prefs themselves stay: `zen-icons.<kind>.show-<provider>` and
  `zen-icons.<kind>.hidden-categories` are still read by `readPickerDefaults` when a
  picker opens and written by `writePickerDefaults` from Filter's Save as Defaults. Sine
  never clears a pref when it leaves `preferences.json`, so a value saved before 0.4.5
  keeps working and shows unticked in Filter. Nothing rewrites saved prefs; no migration.
- `syncIconSettingsDocument` now only sizes the two group headings (18 px, bold). It no
  longer refreshes Sine's checkboxes and text field after Save as Defaults, because those
  rows are gone.
- Tests: `picker-defaults.test.mjs` (the window's rows, the note's wording, a value saved
  before 0.4.5 still read), `sine-package.test.mjs`, `combined-layout.test.mjs` (heading
  sizes only). Native: `tests/native/settings.js` checks the window in a disposable Zen;
  `tests/native/upgrade_defaults_linux.py` sets the old rows in 0.4.4, updates to the new
  package and checks Filter and Save as Defaults for tab, folder and Space pickers.

## 0.4.4 (December 2026, round 5: search order and headings)

The owner's answers of 8 Dec 2026 (Round 4 cards r4-zi-emoji, r4-zi-headings, r4-zi-star):

- Icons before emoji on an equal match. While searching, `rankIconRecords` breaks ties
  (same matched words, match level and score) by `SEARCH_PROVIDER_ORDER`: Zen, Lucide,
  custom, then emoji. An emoji that matches better still comes first; browsing keeps
  `ICON_PROVIDERS` order (emoji first). Same in the tab, folder and Space pickers.
- One heading per category. `groupIconRecords` makes one group per category, created at
  the category's best match, so groups come best match first and a group's `tier` is
  its best match; inside a group results keep the ranked order. The "More Matches",
  "Other Names" and "Partial Matches" headings are gone (`TIER_LABELS` removed from
  `picker-model.mjs`). Trade-off, by design: a category carries its weaker matches with
  it, so a loose match can come before the next category's first icon ("lorry": the
  truck emoji share the lorry emoji's group, so Lucide Truck is 4th, not 2nd).
- Lucide twins take their Zen icon's category (generator, `twinCategories`): 30 of the
  82 twins were elsewhere, often the catch-all Other, whose weaker matches then came
  before Zen's icon ("square check": Zen's Checkbox 38th; now 2nd, after Lucide's).
  Hidden Categories follows them: hiding Other no longer hides Lucide's Heart (now
  under Symbols); hiding Symbols hides both hearts (tested, and said in the README).
- No icon twice. `groupIconRecords` lists each id once (first, best-ranked copy wins).
  Nothing repeated before 0.4.4 (no duplicate ids or emoji, one category per record).
- Zen's unknown native icons (`native-reconciler.mjs`) are identified by their whole
  URL (`zen:native-<url>`), so two SVGs with one file name in different folders are two
  icons; the same URL twice is one. The id is never saved (choosing one stores its URL).
- Search ties between your own pictures go by their id (pack and path), not by the
  order the folder scan found them in.
- Tests: `tests/icons/search-groups-0.4.4.test.mjs`; `search-vs-0.4.2.test.mjs` now
  checks one group per category, best match first, ranked order inside a group, and
  allows "lorry" two places with emoji only (the three truck emoji pinned first; icons
  only, Truck stays first). Native: `tests/native/search_groups_linux.py` (tab, folder
  and Space pickers: first tiles, one heading per category, no tile twice, browsing and
  searching), which also takes the round's pictures (`--shots love,star`).

## 0.4.3 (December 2026, round 4: icon names, search words, restored Lucide icons)

- Duplicate rule: a Lucide icon is hidden only when a Zen record lists it in
  `lucideEquivalentIds`, now only `zen:code` (Lucide code) and `zen:logo-rss` (Lucide
  rss), the owner's choice. The other 90 hidden Lucide icons are back as the line-style
  versions of Zen's solid ones: 1,774 Lucide icons (lucide-static 1.33.0 has 1,776).
  The name-collision check and `lucideAllowedIds` / `allowConceptVariant` are gone,
  since a Lucide icon named like a Zen icon is now intended.
- Names: Codex agents audited all 1,868 icons in six slices (names, aliases, search
  words, categories). Lucide changes live in `data/lucide-overrides.json` (one icon a
  line; 1,715 icons, 237 renamed), applied by the generator, which rejects unknown ids,
  search words Lucide doesn't have, names not in Title Case and two Lucide icons with
  one name. Zen and Ionicons changes are in their hand-written records
  (`formerNames`, `removeTags`). Ids never change. Lucide's own name (its id words)
  is a renamed icon's former name, and so is the 0.4.2 name of every renamed Zen
  icon: records keep `formerNames` (also aliases), and a search for one ranks the icon
  as its name would ("celebration" finds Party Popper first).
- One Title Case rule for every name (`titleCaseName` in the generator): each word
  capitalised; a/an/the/and/or/of/in/on/to/from/with/for/at/by lower case unless first
  or last ("Log In", "Picture-in-Picture"); the rest of a word is kept, so acronyms stay.
- Search (`ZenIconRegistry.mjs`): British and American spellings match (colour/color,
  favourite/favorite, centre/center, grey/gray, organise/organize); a hyphenated or
  apostrophised name also matches as one word (Wi-Fi as `wifi`); and
  `ZenIconSynonyms.mjs` lists everyday synonym groups (bin/trash/garbage,
  couch/sofa, mobile/smartphone, aeroplane/airplane, ...). After the Codex review:
  - An icon joins a group only by what it is called: its name, a former name or an
    alias; an emoji by its name only, since its aliases are its tags. Search words and
    category aliases never bring in synonyms (a lamp tagged "home" isn't a house; the
    Finance alias "money" no longer makes every Finance icon match "cash").
  - Words with two meanings are one-way (`~tv`, `~pound`, `~group`, `~cloud`, `~chain`,
    `~graph`, `~place`, `~print`, `~cut`, `~cart`, `~trolley`): typing one finds the
    group, but an icon called by it doesn't join. `OTHER_MEANINGS` lists names whose
    words mean something else ("hot dog", "paw print", "QR code", "bell pepper", ...).
    Others (bolt, tablet, mouse, cell, telly on the TV icons) are added to the right
    icons directly.
  - Ranking: each query word matches directly (name, alias or search word), through a
    synonym, or partly (a prefix or part of a word). Results sort by the weakest word,
    then by score, so a synonym-only match never outranks a direct one but still beats
    a bare prefix ("bin" finds Trash before Binary).
  - Grouping (second review): `rankIconRecords` gives each result a tier from
    `MATCH_TIERS`: exact (the whole query is its name, a former name or an alias),
    direct, synonym (some word only through a synonym) or partial (not every word, or
    a word only partly). While searching, `groupIconRecords` groups by tier, then
    category, so a group never holds a weaker kind of match than a later group, and a
    category's later group follows its earlier one. The picker labels a category's
    later group "<Category>: More Matches | Other Names | Partial Matches". Before
    this, "copy" put Zen's Overlapping Squares 17th: Lucide Copy opened the Other group,
    which carried 15 weaker copy-* icons ahead of it.
  - Restored twins: 82 of the 90 restored Lucide icons draw the same thing as a Zen
    icon; that Zen record lists them in `lucideTwins` (also aliases), so searching the
    Lucide name finds Zen's icon in the first 3 (Lucide's may be 1st). The other 8 share
    only a word or a subject (globe-1/earth: Zen's globe-1 is a bulb; globe/globe: a
    stack of cards; lightning/bolt; school; weight; people/group; construct/construction:
    crossed tools, not a road barrier; planet/orbit: a ringed planet, not an orbit
    diagram) and are listed as not twins in the test.
  - Lucide trash icons are in Files, with Zen's Trash and Shredder (the `trash` search
    showed Shredder before Lucide Trash).
- Tests: `search-vs-0.4.2.test.mjs` compares the picker positions of 113 queries (the
  108 below and the reviews') with 0.4.2's (`fixtures/ranks-0.4.2.json`, made by
  `picker-ranks.mjs` from the 0.4.2 source) in two columns: `withEmoji`, the default
  picker everywhere (tab, Space and folder pickers all show emoji; the picker kind only
  sets the default choice, and a test checks the folder picker ranks like the tab
  picker), and `iconsOnly`, the picker with the Emojis set unticked in Filter. None may
  be lower, except colour/color (Lucide's Baseline is now named Text Colour), prize
  (Award and Trophy tie; 0.4.2 put Trophy in the trophy emoji's group) and a Zen icon
  behind its own restored twin, each by one place. It also checks the tier order, the
  group labels, "bin" and "love", and the 82 twins: Zen's icon in the first 3, and as
  high as in 0.4.2 (`fixtures/twins-0.4.2.json`, `picker-ranks.mjs --twins`) except
  the 22 listed in `TWIN_SLIPS`, one place lower behind their own Lucide twin (mostly
  1st to 2nd; "droplet" 3rd to 4th with emoji). `icon-names.test.mjs` (Title Case, no repeated name within a set, old names
  find renamed icons, the coordinator's queries, spelling pairs, a spot check per audit
  slice, the generated catalogue matches the overrides) and `discoverability.test.mjs`
  (108 everyday queries, read in the picker model's own grouped order: each icon among
  the first 10 of an icons-only picker, nearly all among the first 5, and found in the
  default picker with emoji, where matching emoji come first because their tags are
  aliases).
- Native: `tests/native/icon_names_linux.py` (disposable Zen on Xvfb) checks the first
  Zen/Lucide results for ten queries in a tab's picker, that Lucide code and rss stay
  hidden, that eight restored Lucide icons draw in the picker, and Lucide heart on a
  tab; and, for the reviews, the first results for celebration, love, cash, sterling,
  telly, trash and milestone's new name, "bin" (wastebasket before Binary File),
  "copy" (Overlapping Squares second, its weaker copy-* icons after it) and seven
  restored twins (Zen's version in the first 3). `arc_icons_linux.py` now searches "music note" (the Ionicons note's new name).
- The package list in `build_sine_mod.mjs` gained `ZenIconSynonyms.mjs`;
  `sine-package.test.mjs` now checks that every relative import in the built package
  resolves, which caught the missing file.

## 0.4.2 (December 2026, round 4: Arc's missing icons)

- Arc's Space icons are Ionicons, and so are Zen's selectable icons. Compared with all 87
  of Zen 1.25.1b's icons (`scripts/icon_compare_sheets.py arc`: measured overlap at 64 px
  plus a by-eye grid), Zen lacks 6 of the Arc icons the handoff listed: server, calendar,
  bandage, receipt, thumbs-up and train. The owner also wanted cloud-outline and
  musical-note. These 8 come from Ionicons v8.1.1 (`scripts/import_ionicons.mjs`, output
  committed in `src/browser/themes/shared/zen-icons/common/ionicons/` with the MIT
  notice), painted with `context-fill` like Zen's own, and listed in
  `ZenIoniconsIcons.mjs` (provider `zen`, served from `chrome://sine/content/zen-icons-local/ionicons/`).
  cloud-outline strokes with `context-fill` because tab and Space images forward only
  the fill. Folder recolouring accepts the new prefix (`isRecolorableFolderIconSource`).
- Zen already has Arc's star, medical, bulb and albums, under swapped or wrong file
  names: `star-1.svg` is the solid star, `star.svg` the six-armed asterisk, `globe-1.svg`
  a light bulb and `globe.svg` a stack of cards (each 100% overlap with the Ionicons
  drawing). Their records are now named Star, Asterisk, Light bulb and Albums, with
  matching search words, and `idTags: false` keeps the file names out of their tags.
  Ids and stored values are unchanged. Lucide asterisk, sparkle, lamp and lightbulb are
  marked as reviewed variants so they stay visible; the generated Lucide catalogue is
  unchanged (1,684 icons). The `lucideEquivalentIds` claims, including globe-1 → earth
  and globe → globe, are untouched until the owner decides on the duplicate rule
  (`icon_compare_sheets.py lucide` draws the 92 hidden pairs).
- Native: `tests/native/arc_icons_linux.py` (disposable Zen on Xvfb with Better Zen
  Folders) checks the picker, all 8 on tabs (ink colour equal to Zen's rocket), two on
  folders with the outline on and off (one coloured by Better Zen Folders) and one on
  the Space.
- After the Codex review of 88afc15: the added icons have no "arc" or "ionicons" search
  tag (they are found by what they show, like Zen's own); the Filter note and README say
  only icon sets and categories wait for Save, since Show Folder Outline saves per folder
  at once; the README's Limits list the 8 added icons among those that need the mod; and
  `picker-filter.png` is recropped so no category name is cut.

## 0.4.1 (December 2026, round 4: README and settings)

- The user README now leads with the features; each setting is explained where it
  changes a feature, and the Settings section has one table per group.
- Settings window (`createSinePreferences` in `picker-defaults.mjs`): no pref names
  changed, so no migration is needed. Groups are General and Picker Defaults (a
  `type: "text"` note, then Tab Picker, Folder Picker and Space Picker). Every
  setting has a description line (`\n` in the label). Labels: Double-Click an Icon
  to Change It; Tint Blank Tab Icons in the Space's Colour; Show Emojis / Zen Icons /
  Lucide Icons / Custom Icons; Hidden Categories. Sine ignores a separator's `size`
  for its label, so `syncIconSettingsDocument` sets the heading sizes (18 px groups,
  15 px picker headings). Sine logs "Unknown pref type 'text'" for the note; the
  label still renders (Context Menu Editor relies on the same).
- Picker Filter wording: "Providers" is now "Icon Sets"; "Categories: Show / Go To"
  is "Categories" with a hint line (`.zen-icons-filter-hint`); the unsaved/saved
  notes say what happens in plain words.
- `scripts/settings_shot.py` screenshots the settings window (`--width`, `--dark`,
  `--mod` for a before picture); `readme_screenshots.py blank-tabs` draws the tint
  on/off picture.

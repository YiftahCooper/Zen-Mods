# Development and disposable testing

Runtime installation and user settings are described in [README.md](README.md).
These instructions apply to this source checkout. Personal profile settings and
scratch fixtures are excluded from the runtime package.

## Repository layout

This folder, `development/context-menu-editor/` in `YiftahCooper/Zen-Mods`, is the
source of truth. `npm run build` produces the published Sine folder
`context-menu-editor/` at the repository root: it bundles `src/` into
`context-menu-editor.uc.js` and copies the runtime files (`theme.json`,
`preferences.json`, `style.css`, `README.md`, `LICENSE`, `THIRD_PARTY.md`,
`licenses/`, `assets/packs/`, `screenshots/`). The README screenshots come from
`tools/readme-screenshots.py` (a disposable Zen on a private Xvfb screen; see its
docstring). The icon catalog is bundled without its import
provenance fields; `assets/catalog.json` keeps them here, and
`assets/zen-browser-icons.json` is an importer input only. Never edit
`context-menu-editor/` by hand. The build takes the version from `theme.json`
(the bundle header and the `style.css?v=` cache-buster). Each page keeps one
`<link>` to `style.css` although Sine's `chrome.css` also imports it: Sine adds
that copy as a user sheet, which Zen's author rules outrank. Without the link,
row spacing and decoration layout were lost in the native settings-integrity
stage (0.2.0 development run).
`npm run check` fails unless that folder holds exactly the built files, byte for
byte. Scratch output, dependencies and native-test profiles stay in the ignored
`.backup-scratch/` folder here. Keep every repository path at 100 characters or
fewer: Sine unpacks the whole repository inside the profile on update.

## Try the candidate

Double-click **Open Compatibility Test Browser.cmd** in this folder. It opens
a separate Zen instance with a new disposable profile, Sine, this candidate,
and eight local mods: Define Word, Better Pins, Better Zen Folders, Zen Site
Appearance Toggle, Search Engine Select, Zen Icons, Glance Controls and Even
Better New Tab Button. The editor's Configure dialog opens automatically.
Another tab contains a local sample website. All changes stay in this test
profile. Each launch starts over. Leave the launcher running and close the
test browser when finished. Your usual Zen profile and instance are not used.

**Open Disposable Test Browser.cmd** opens the smaller test with Define Word
only. **Run Disposable Zen Tests.cmd** runs the automated headless suite, closes
its own browsers and prints PASS or the failed stage and report path. It does
not leave a browser open for manual editing.

These launchers use the installed `C:\Program Files\Zen Browser\zen.exe`, Python,
the local mod source folders selected in `tools/native-sine-probe.py`, and the
pinned Sine source under `.backup-scratch/native/upstream/`. They are development
tools in this checkout, not files in the runtime ZIP. Zen's welcome screen and
the local mods' initial consent screens are skipped only in these fresh test
profiles. The compatibility website is served by the launcher on its own
loopback port until that test browser closes.

Optional hands-on checks:

1. Click a name to rename it, press Enter, then drag its handle. Clear its
   checkbox and re-enable it. Its position should stay the same. Check the
   result by right-clicking the sample page or its tab.
2. Open **Add**, create a submenu, name it and move commands inside. Add and
   rearrange a separator. Use a row's **⋯** to remove it, then **Menu options →
   Restore removed items** to recover it. Try Undo.
3. Click an icon. Try both packs, a wide or tall file, an HTTPS image, a pasted
   image and a symbol. Save the preview. In **Appearance**, try the icon switch,
   style, size and spacing. Secondary style controls are under **Rows and
   Lines**.
4. In **Tab menu**, find the Better Pins and Better Zen Folders rows and expand
   their submenus. Their source tags should name the correct mod. Rename an
   item, change its icon, move it where allowed and run its original command.
   Create a disposable folder and right-click it to discover **Folder menu**.
5. Customize a Better Pins icon here. In Better Pins' own settings, turn its
   menu icons off and reopen the tab menu: the later setting should win.
   Save an icon here again: this editor should take control back. A name or
   arrangement you set here should survive an icon-only change elsewhere.
6. Move Define Word into a custom submenu. Select `browser` on the sample page,
   right-click and run the renamed command. Also try a disposable bookmark,
   Shift while right-clicking, and your preferred theme or display scale.

These checks are optional; the automated native suite covers the corresponding
editing, menu and compatibility behavior. Report the item, menu, source mod and
steps if something behaves wrongly. Physical input and the Windows system
clipboard remain separate from the headless automation described below.

## Development and verification

Use `npm run setup` once, then `npm run build` and `npm test`. Setup uses the
lockfile and puts dependencies under `.backup-scratch/deps`. `npm run check`
verifies generated runtime parity without writing it. Sine loads
`context-menu-editor.uc.js`; the retained source modules reproduce that file.

Run the current source, harness and native suites before selecting a release:
`npm test`, `npm run test:harness` and `npm run test:native` (add
`-- --keep-going` to run every stage, `--only a,b` for some, `--source DIR` to
test another runtime folder). `python -B
tests/native-harness.test.py` checks profile identity, foreign runtime copy/load
order, shutdown boundaries and rejection of incomplete or failed reports.
`python -B tools/run-native-tests.py` runs the complete native suite. Each stage
starts with its own fresh profile; the restart stage deliberately reuses only
its own newly created profile across two processes. The harness verifies exact
profile identity before mutating it and only closes its own Zen.

On Linux or WSL the probe uses the Zen and Sine that
`development/tools/setup-linux-zen.sh` and `zenprobe.py` set up (override with
`CME_ZEN` and `CME_SINE_SOURCE`). The local-mods stages use the collection's
runtime folders, the archived Better Pins candidate under `development/`, and
the sibling Search-Engine-Select, Zen-Site-Appearance-Toggle and
zen-even-better-new-tab-button checkouts. Both editor load orders passed
on Zen 1.26b on Linux. The process-restart, two-stage legacy-import and
launcher checks still require Windows. The pointer-behavior stage's
synthetic input did not start a Gecko drag on Linux. On Zen 1.26b, separate
XTest pointer checks on a private Xvfb display did start trusted drags. They
verified drops before and after a row and inside a submenu, scrolling at
the tree edge, stopping in the middle, and cancelling with Escape. This
passed with the editor alone and alongside the other mods, including RTL.

`tools/readme-screenshots.py` remakes the README screenshots on Linux/WSL at
double resolution (see its docstring), including `menu-options.png` (0.2.13). `tools/native-colour-tidy.py` (0.2.12)
checks, in a disposable Zen on a private Xvfb screen, that menu and editor icons
take their row's text colour (pixels measured on the highlighted, normal,
checked and greyed-out rows, light and dark), that a custom PNG, an emoji and a
coloured extension icon keep their colours, and that a hidden row's icon is
dimmed in the editor. It runs Tidy Saved Menus through the real editor on
seeded 0.2.10-style settings: nothing ticked, a second window that has not
opened the menu, a list that went stale before Reset, Undo. Every check is
asserted: it exits 1 and prints the failed checks. Pass `--mod` an older build
and `--no-assert` for comparison pictures. Its tidy picture is
`screenshots/tidy-saved-menus.png`.

Version 0.2.0 was qualified with Zen 1.24.1b / Gecko 159 and Sine revision
`fb0bd4ca6af888f10648e126947f7d1f82228433`. Development uses Node 24.18.0,
Python 3.14.3, jsdom 26.1.0 and esbuild 0.25.10. Native stages use Marionette
ports 2875-2879 and need `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1` on Gecko 159 (the
tools set it). Reports stay under `.backup-scratch/native/`; they are not kept
in the repository.

A fresh Zen 1.24 profile starts on a hidden placeholder tab (`zen-empty-tab`,
`display: none`) that has no bounds to right-click. The menu-behavior, restart
and legacy-import stages failed on 0.1.6 for that reason only; their scripts now
open a real tab first. Headless runs cannot prove physical input, the OS file
picker, the Windows clipboard or popup placement on a real display: use the
headed checks below for those.

The local-mod test copies unchanged runtime files from explicit local candidates
and verifies their bytes. It tests page, tab, folder and standalone mod menus,
source tags, ID-less recreated commands/submenus, icon precedence and reclaim,
native status, original node handling, and actual Better Pins, Better Zen
Folders and SAT commands. Mods without menu additions are loaded for coexistence,
not described as having editable context-menu items.

Define Word's separate tests use its actual selection actor, provider/parser and
popup from an editor-created submenu. Only dictionary HTTP responses are replaced
by a deterministic fixture; the hands-on launcher uses the real network.

The expanded native suite also checks:

- Fifteen actual page contexts: plain page, selection, link, mail link, phone
  link, image, linked image, canvas, text input, textarea, read-only input,
  password input, editable content, audio and video. Original command
  availability and handlers remain intact after customization.
- Actual bookmark and folder menus, including Open in New Tab, Open All,
  Copy and Delete on disposable bookmarks.
- Pointer-started dragging, hit-tested before/after/inside drops, held and
  continuously moving edge autoscroll, keyboard editing and movement, nested
  submenus, separators, removal/restoration, reset and Undo.
- All 285 gallery images, real HTTPS image retrieval, disk-backed file imports,
  aspect-fit transparent PNGs, oversized/invalid image rejection, pending and
  cancelled imports, symbols and error recovery. Native paste events and the
  Paste button use Gecko's isolated headless clipboard. Pasting into the URL
  field waits for Load image; image drafts wait for Save icon.
- Two browser windows, Sine unload/reload, corrupt-state recovery, and a complete
  Zen process restart. The second process reads the exact saved preference
  bytes and verifies custom names, Unicode/PNG icons, submenu structure, order,
  disabled/removed items, appearance and original native commands.
- Thirty repeated native menu openings with all eight compatibility mods,
  checking for duplicate decorations, leaked containers and lost edits.
- Dark appearance and 24 layout cases combining left/right direction, four
  browser zoom levels and three profile-only display scales. These include a
  223 CSS-pixel-wide viewport at 200% zoom and display scale 2.

The separate `tools/native-file-picker-test.py` check runs a fresh disposable
headed Zen instance because headless Zen has no OS file picker. It opens the
real Windows dialog, selects the retained SVG fixture through controls verified
to belong to that process, and checks trusted browser delivery, draft/save
behavior and the resulting transparent 32 × 32 PNG. It uses neither assigned
file lists nor global keyboard/mouse input. The browser and picker close at the
end. To reproduce this additional check, run:

```powershell
python -B tools/native-file-picker-test.py --launch --headed-hidden --script tests/native/file-picker-behavior.js --output .backup-scratch/native/new-file-picker-report.json
```

Use a new report filename for each run; existing reports are preserved.

The installed Gecko test helper starts a real pointer drag, then completes the
drop through trusted native test events; physical mouse release is a separate
proof boundary. Headless Zen does not provide an OS file picker, and its PNG
clipboard flavor is unavailable: the native clipboard image test uses PNG data
URL text. The source suite separately covers image-flavor paste with modeled
clipboard items and image Blob normalization. Windows system clipboard contents
are never accessed by these tests.

This is broad isolated-native coverage, not a guarantee for every future mod,
locale, external theme, input device or everyday-profile configuration. Native
test launchers never modify an everyday profile. Routine profiles and logs stay
under `.backup-scratch`.

RC3 fixes native HTTPS imports from Sine settings, ordinary text-field paste,
dedicated image-area paste, stale validation feedback, insertion-line and
continuous-drag autoscroll, and row overflow at extreme zoom/display scale.

The pinned Sine scratch input can be regenerated from its exact source commit
ZIP. Automatic updates are disabled in every disposable profile. No foreign mod
source is vendored into this package.

`npm run package` checks generated parity and atomically zips the built runtime
folder under `.backup-scratch/releases`. State uses
`extension.context-menu-editor.settings`. Invalid saved data disables
customization and offers an explicit reset with recovery. Unload restores
original nodes and removes the editor's owned containers and styles.

## Behavior rules that 0.2.0 settled

- **Owner settings (B1).** A mod owns only the exact preference names in its own
  `preferences.json`, each observed with its own observer (no `''` observer).
  Browser namespaces (`zen.`, `browser.`, `layout.`, `extensions.`, `ui.`,
  `widget.`, `network.`, `privacy.`, `toolkit.`, `devtools.` and the others in
  `src/owner-settings.mjs`) are never a mod's. No preference families are
  inferred. Field hints come only from explicit words (icon, name/label, order,
  hidden/visible). Since 0.2.18, size settings for names and labels do not
  change row names. Visibility hints require a menu or row term, except for
  enabled switches. Otherwise opening an ordinary tab's menu after changing
  Folder Lines can save Sticky Tab as hidden on all tabs.
- **Provenance (B2).** A created row names a mod only when that mod's file is the
  innermost frame outside this editor and Sine's helpers. One creation hook per
  document survives Sine reloads and is reused, never stacked.
- **Share (B3).** Share is identified by its class, root and localization ID. If
  two exist, the one directly after SharingUtils' anchor (`context_moveTabOptions`
  or `context_shareSelectedTabs`) keeps the edits. Both icon packs map
  `tab-context-share-url` to `share`. The cause of the reported Share loss was not
  reproduced in disposable profiles; `tests/native/submenu-geometry.js` records a
  diagnostic for each case.
- **Share rows (0.2.1).** Gecko 159 dropped the artwork of SharingUtils' Copy
  Link and QR rows (Firefox bug 2009747). Those rows, and More Options, have no
  ID and are rebuilt on every Share opening, so they get no editor identity. The
  controller decorates only the exact class plus localization ID pairs in
  `SHARE_SERVICE_ROWS` inside the identified native Share menu, with exact
  `byL10n` mappings only (0.2.2 replaces that list with the general rule
  below). It does this in the normal pass and in the owner-only submenu path,
  paused and recorded so closing restores the rows.
  `tools/import-cmi.py` adds these mappings and the local `qr-code` entries.
- **Icon coverage (0.2.2).** `toolbar-context-menu` and `zenWorkspaceMoreActions`
  are built-in roots (`ROOTS` and `BUILT_IN_ROOTS`); their markup rows are the
  browser's, never a mod's. The 0.2.1 Share-only rule is generalised:
  `decorateAnonymousRows` decorates any ID-less browser `menu`/`menuitem` in a
  managed menu that has an exact `byL10n` mapping, skipping transient rows, mod
  rows, rows CME already identified and CME-owned submenus. It is
  presentation-only, recorded and restored on close. A check or radio row gets
  no generic `fallback` placeholder; a real glyph or user choice still shows.
  Local glyph mappings live in `LOCAL_BY_ID`/`LOCAL_BY_L10N` in
  `tools/import-cmi.py`; new Fluent glyphs are adopted with
  `tools/adopt-fluent.py` and pinned by hash in `FLUENT_GLYPHS`.
- **Unmanaged menus (0.2.3).** `src/decorated-menus.mjs` lists right-click
  menus CME does not manage and their exact browser rows: by ID, else by exact
  localization ID plus one owner marker (class, `anonid`, `command`,
  `data-action`, or none for the Library button's bare download-stack rows).
  Menus are keyed by ID, by exact class for the ID-less Zen Library menus
  (`.zen-library-downloads-menu` and so on), or as `zen-library-download-stack`
  for a bare `menupopup` (no ID, no class) directly in `#mainPopupSet`. The
  controller's existing capture `popupshowing` listener makes one key lookup;
  for a listed top-level menu it queues one microtask and decorates rows whose
  mapping is an exact `builtin` image. It never makes the menu a root, adds no
  inventory or settings entry, saves nothing and adds no observer or timer.
  Writes are recorded and reverted on `popuphiding` (a superseded `popuphidden`
  is ignored) and on destroy. Rows are skipped when they are check/radio, carry
  `image` or `.menuitem-iconic`, are CME-owned or already marked, or resolve to
  a mod. `enabled`, `showIcons`, Shift bypass, pack, size and gap
  apply. If a mod adds rows so the menu becomes managed (B6), the managed
  overlay decorates it and this path steps aside. Customization-mode menus,
  user-item lists, left-click menus and rows with native artwork are left out.
  `tests/unmanaged-menu-icons.test.mjs` and the `unmanaged-menu-icons` native
  stage cover it.
- **Settings scroll (0.2.5).** Every commit re-renders the editor, which
  replaced the list and reset its scroll; `restoreFocus` then focused the
  clicked control and Gecko scrolled it to the middle of the list. `render`
  now keeps the list's `scrollTop` while the same menu is shown, and focus is
  restored with `preventScroll` plus `scrollIntoView({block:'nearest'})`. In a
  disposable profile with a 136-row page menu, ticking rows moved the clicked
  row 38-186 px before and at most 12 px (first status message only) after.
- **Settings scroll, collapsed submenus (0.2.6).** `renderRows` draws rows
  inside collapsed submenus and `updateExpanded` hides them afterwards. 0.2.5
  restored `scrollTop` between the two, so the hidden rows above still took up
  room and the list slid 150-220 px for rows below a collapsed submenu. `render`
  now restores `scrollTop` last. With the user's 158-row layout and the other
  installed mods in a disposable profile, Save Link As, Copy Link and Copy Link
  to Highlight moved 152-218 px before and 0 px after.
- **Settings page unload (0.2.7).** `unload` removed the owner-write
  observer, which only browser windows add. On a settings page Gecko throws
  `NS_ERROR_ILLEGAL_VALUE` for that. Sine calls every mod's unload from one
  `beforeunload` loop (`removeListenersForDOM`) without a try, so the throw
  ended the loop before Sine dropped this mod's entry for the page. Sine keys
  that entry by window, and a reloaded page is the same window, so a Sine with
  the duplicate-load guard (`#unloadListeners.get(path)?.has(window)`, the
  #790 fix) skipped the editor on the reloaded page: Configure showed only
  `preferences.json`'s label. Upstream `fb0bd4ca` has no guard and loaded it.
  `unload` now runs every step in its own try and removes that observer only
  if it was added. Reproduced natively with the user's Sine 2.3.4.1c: edit,
  reload, Configure is empty on 0.2.6 and filled on 0.2.7.
- **Rows Zen adds from its scripts (0.2.8).** Zen 1.25b adds many rows with
  `parseXULToFragment` or `createXULElement` from its own modules, not
  `browser.xhtml` (Tab menu: Add to Essentials, Change Label…, Change Icon…,
  Move to Folder, Add Split View, Edit Pinned URL and others; Page menu: Open
  Link in Glance, Split Link; Toolbar menu: Compact Mode, New Folder, Live
  Folder, Theme…, Set Profile, Tabs on the right, Firefox's Menu Bar). Most
  exist before any mod loads, so no creation record names them, and they showed
  "Source unknown". With no mod evidence (B2 still wins), `sources.mjs` now
  calls a row the browser's when its innermost creating frame is browser code
  (`chrome://browser|global/`, `resource:///`, `resource://gre/`, `moz-src:`)
  or when it has `data-l10n-id`/`data-lazy-l10n-id`: that text comes from the
  browser's Fluent files, and none of the compatibility mods use Fluent IDs.
  Zen's two ID'd separators there have neither; `discoverRoot` calls an
  unattributed separator the browser's when every adjacent row is (scans run
  on the restored native order). Residual risk: a mod row with a reused
  browser Fluent ID, created before this editor loads and with no handler in
  the mod's file, would show no tag. A disposable Zen 1.25b survey of all six
  menus found 28 such Zen rows tagged "Source unknown" before and none after.
  The same holds for a mod's separator inserted between two browser rows
  before the editor loads, and for a mod row that reuses a Zen Fluent ID while
  its click handler is delegated (so `handlerSource` finds nothing). A tighter
  rule (review, December 2026) would accept these fallbacks only for known
  menu/row IDs: an allowlist of the Zen rows above, broadened whenever a new
  Zen row is confirmed, keeping the creation and handler checks first. Not done
  yet: a missed row would show "Source unknown" again, so the list needs a
  survey of every menu on the current Zen first.
- **Icon names (0.2.8).** The icon window's names used `overflow-wrap:
  anywhere` in 68 px cells with 8 px padding, so 45 of 295 names broke inside a
  word ("Essentia / l add"). They now wrap only at spaces in cells of at least
  86 px with 3 px padding (four across in the usual window); the widest name
  word, "Accessibility", is 77 px on Zen 1.25b Linux. A wider word would end in
  an ellipsis; the button's tooltip has the full name. Five 72 px cells could not
  fit common words such as Microphone, Screenshot and Translations.
- **Unchanged owner rewrites (0.2.6).** Mods such as Open in Container Window
  and Define Word listen for `popupshowing` on `contentAreaContextMenu`, which
  also fires for every submenu opening (it bubbles), and re-set `hidden`,
  `oncommand` or `label` on their rows each time. `onRootMutations` drops
  attribute records whose attribute ends the batch as it started
  (`unchangedAttributes`; for `hidden` any two present values match) after
  `adoptForeign` has given the attribute to the owner, so they no longer
  rebuild the menu or count toward the per-opening limit. On a `menugroup` or
  other container the editor itself wrote, a same-value rewrite still rebuilds:
  the owner hiding the emptied navigation group means "hide its rows". With
  copies of those mods in a disposable profile, opening each submenu twice took
  16 rebuilds and ended in Zen's own menu on 0.2.5, and 0 rebuilds after.
  Extension rows with an `image` attribute also no longer rebuild when Gecko
  sets `srcset` on their icon slot on first opening (`derivedPresentation`).
- **Sine updates.** Sine replaces a JS mod's files on update but does not rerun
  its scripts in open windows (it shows `sine-toast-2`, "restart your
  browser"). A controller fix reaches users only after a restart.
  Sine offers an update only when `updatedAt` is later than the installed
  copy's; it ignores `version`. 0.2.5 first shipped with 0.2.4's date and was
  not offered. `tests/release-metadata.test.mjs` fails a version bump that
  does not move `updatedAt` forward against the committed `theme.json`.
- **Submenu first render (0.2.4).** Gecko renders a menu row's own parts
  (`img.menu-icon`, `label.menu-text`, `label.menu-accel` or
  `label.menu-highlightable-text`) the first time its popup opens, and clears
  the row first. That removed CME's prepended `.cme-decoration`, and
  `label.menu-highlightable-text` was not in the presentation list, so every
  first submenu opening ran a full `reconcile` (restore and reapply, about 300
  writes), which displaced the open submenus. Gecko also re-sets `accesskey` on
  every row of an opening submenu, and each of those label-only refreshes used
  one of the 24 reconciliations allowed per opening; at the limit the overlay
  released and the stock menu showed while still open. Now a record that only
  removes CME's own decoration puts the same node back (paused, no reconcile),
  the highlightable label counts as presentation, and only attribute records
  that overwrite one of this editor's own writes count toward the limit; the
  owner still takes ownership of every attribute it writes. A disposable
  native probe with an extension menu of four nested submenus, opened four
  times, went from 22 reconciliations and 6,497 menu mutations to 0 and 343.
- **Saved-state size (B4).** Settings up to 1 MiB / 40,000 records load. Saves aim
  for 512 KiB / 10,000 records: unedited remembered `mod:` rows go first, oldest
  first; edits are never dropped. Absent remembered rows are saved only once
  edited or moved, and each menu remembers at most 200 absent ID-less mod rows.
  Rows that are present but natively hidden keep their records, so native order
  is kept.
- **Owner writes across windows (B5).** A window announces the exact settings
  value it saves for an owner change (`context-menu-editor-owner-write`). Other
  windows treat that write as an owner change, not a user edit.
- **Only changed menus are saved (b22, 0.2.11).** Up to 0.2.10 every save merged
  and stored every inventoried menu, so an untouched menu was frozen in its old
  order and a row a mod added later showed at its end. Now `keepOnlyChangedRoots`
  (`model.mjs`) decides what a settings action writes: the options, each menu the
  action changed (its transform result differs from the editable view), and every
  other menu exactly as it was already saved (never added, rewritten, merged with
  new rows or dropped). Existing values are **not migrated**: a first version
  dropped saved menus that looked unedited, with a file backup, but review found
  it could not be made provably safe (a backup could be partial or skipped by a
  settings save; a saved order-only edit could match a startup scan and be lost;
  the write-budget trimming could touch another menu; a late pass could cancel an
  open draft or Undo). So a menu saved by 0.2.10 stays saved until the user resets
  it with Tidy Saved Menus (below) or Reset this menu. Saving fewer menus makes the setting smaller but does
  not keep it under Gecko's 4 KiB advisory warning: each saved menu still stores
  all its rows, and one 50-row menu with a single renamed command came to about
  5.7 KB in a synthetic fixture. Edits are kept whatever the size.
- **Tidy Saved Menus (r2-9, 0.2.12).** A command, not a migration: it runs only
  when the user opens it from **⋯**, lists every saved menu, and resets only the
  menus the user ticks. Tidy never ticks one itself. `judgeSavedMenu`
  (`model.mjs`) answers `candidate`, `keep` or `unsure` and is built around the
  review findings that removed the 0.2.11 migration and the Round 3 review.
  - **What it can tell:** a field of a row (name, icon, `showIcon`, `iconOwner`,
    hidden, removed), a user submenu or separator, a menu option
    (`hideUnavailable`, `legacyHiddenIds`), and a saved order that differs from
    any order the menu showed this session. All of these mean `keep`.
  - **What it can't tell:** whether a saved order that matches the menu's own
    order today was chosen. Moving A above B in a menu that was B, A saves A, B,
    which is the same as an untouched A, B, and if the menu is now A, X, B both
    look identical. This holds for menus saved by current versions too. So
    `candidate` means "no edit found", and the panel lists those menus unticked
    under "Reset only if you never moved their rows".
  - It judges the menu **as saved**, never merged with the live menu, so rows
    that arrived later cannot look like a reorder (finding 4).
  - Order is trusted only from scans taken **while the menu was open**. The
    controller keeps every distinct one for the session (`c.openings`, up to 8,
    then `overflow`; `getOpenScans()`), because every settings change rescans
    closed menus and a menu can open in different orders. Every browser window
    must have opened the menu; `getAllScans()` in `entry.mjs` reports
    `complete: false` when a window has no controller yet or the window list
    fails, and then nothing is offered (finding 3; Round 3 finding 2).
  - Every opening in every window must predict the same rows moving, and a
    closed scan may predict fewer (rows built on opening) but no other. Else
    `unsure`/`differs` (Round 3 finding 3).
  - The save is `withoutMenus`: the exact saved value minus those menus. It must
    fit the write limits as it is, so `fitWriteLimits` can never trim rows of
    another menu (finding 5); otherwise nothing is saved.
  - It runs from the editor itself, so it cannot cancel a draft in the
    background, and it is a normal store save, so **Undo** restores the menus
    (finding 6). A tick remembers the effect shown when it was ticked. Before
    saving it reads the settings and every window again; if the saved value
    changed, or a ticked menu would now do anything else, it saves nothing,
    redraws the list (unticking only the menus that changed), and says what
    changed.
- **Icons follow the text colour (r2-8, 0.2.12).** The Fluent artwork keeps its
  `context-fill`/`context-stroke` (`tools/import-cmi.py`, `tools/adopt-fluent.py`).
  Every image the editor draws (menus, the list, the gallery, the preview) sets
  `-moz-context-properties` with `fill`/`stroke: currentColor`, so an icon takes
  its row's text colour, including the highlighted and disabled rows. Up to
  0.2.11 the files were filled with a fixed `#667b91`, and built-in icons were
  also greyscaled; both are gone. `import-cmi.py` also turns the fills of an
  upstream `prefers-color-scheme` style into context paint (`spell-check.svg`
  was black or white whatever the row). Pictures, emoji, extension or mod
  artwork without context paint, and the full-colour `firefox-logo.svg` keep
  their own colours. In the editor a hidden row's icon is dimmed like its name.
- **Settings controls (round 4, 0.2.13).** One feature, one control. Icon Size,
  Space After Icons and Row Spacing are range sliders that update their readout on
  `input` and save on `change` (one Undo step per drag). Icon Style is a radio
  group (native `<input type=radio>` in each card, so one Tab stop and arrow keys,
  after the Codex review of 88afc15) whose two choices draw five real catalogue icons (`STYLE_SAMPLES`) with the
  same CSS fill as the menus, at the current Icon Size (`--cme-sample-size`, also
  updated while the size slider moves). **Separator Lines** replaces Show
  Separators plus Separator Strength: 0 saves `showSeparators:false` and keeps the
  stored opacity; any other value saves `showSeparators:true` and
  `separatorOpacity:v/100`. Both stored options are unchanged, so there is no
  migration: the slider moves in 1% steps so an older value such as 0.33 shows as
  33%. The slider and the menu share one rule, `separatorPercent()` in `model.mjs`:
  a strength that rounds to 0% (an older 0, an imported 0.004) reads Hidden and sets
  `data-cme-separators="off"`, so no gap is left where transparent lines were. The
  icon editor's preview draws at the Icon Size (`--cme-icon-size` on
  `.cme-icon-preview`) exactly what `rowIcon()` in `icons.mjs` returns, the one
  decision the controller also uses: a row owned by its mod (`iconOwner`) keeps the
  mod's own artwork (`descriptor.iconURL`) or none, whatever Show Icons or Show This
  Icon say; any other row needs both, then shows the chosen or suggested icon, and
  the placeholder is skipped beside a native tick or dot (`descriptor.status`, set
  by the registry). The preview applies it to the record Save Icon would leave;
  "No icon" is written, never drawn as a glyph. Show This Icon starts as the row is
  (ticked for a mod-owned row with artwork). Save Icon with nothing changed is a
  no-op, so it keeps the mod's ownership (0.2.12 and `main` cleared it). The unit
  tests check all 16 cells of owned x artwork x Show This Icon x Show Icons.
- **Icon Alignment removed (round 5, 0.2.14).** The owner chose to remove it
  (8 Dec 2026): it moved an icon within its `max(20px, size)` slot, so it did
  nothing at 20 px or more and moved a 12 px icon by up to 4 px. `.cme-decoration`
  now always uses `justify-content: center` (the old default) and
  `--cme-icon-align` is gone. `RETIRED_OPTIONS` in `model.mjs` lists removed
  option keys and `validateState` deletes them on every read, so a saved value
  (even an invalid one, or one an Undo writes back) has no effect and the next
  normal save leaves it out. There is deliberately no startup clean-up: an
  earlier draft rewrote the saved settings to drop the key, which changed hand
  formatting and could overwrite settings the store rejects (over 1 MiB) and keeps
  for Reset Saved Settings' backup (Codex review of 8e00866). Nothing writes the
  pref because of this change. `tools/native-retired-options-check.py` checks the
  pref on disk is byte-identical across a restart.
- **Hover Shading removed (round 6, 0.2.15).** The owner chose to remove the
  setting and its shade (9 Dec 2026, card `r5-cme-hover`). The rule
  `[data-cme-root][data-cme-hover="true"] [data-cme-item]:hover { background-color:
  color-mix(in srgb, currentColor 10%, transparent) }` did not add to Zen's
  highlight, it replaced it (`-moz-menuhover`, toolkit `menu.css`): on Linux in light
  mode the row became white text on near-white (round 5 pictures and measurements).
  The rule, the `data-cme-hover` attribute, the Appearance checkbox and the default
  are gone, so every edited menu's hovered row shows Zen's own highlight, exactly
  as Hover Shading off did. `hoverShade` joins `RETIRED_OPTIONS`, the same way as
  Icon Alignment: ignored on every read, left out of the next normal save, no
  startup clean-up. The legacy importer no longer maps
  `cmi-Disable-BCM-Gradient-Effect`, and `cmi-Disable-Better-Context-Menu` now sets
  Rounded Corners only. `native-style.test.mjs` checks that no rule of the mod
  paints a hovered menu row. `tools/hover-highlight-check.py` proves it in a
  disposable Zen for all six editable menus, Linux light and dark, and takes the
  before/after pictures (it replaces round 5's `hover-shading-shots.py`).
- **Windows native suite (round 4).** `settings-integrity.js`, `restart-setup.js`,
  `restart-verify.js`, `legacy-import-setup.js` and `legacy-import-verify.js` set
  Icon Style through its radios (`[data-option-radio]`) and Separator Lines in whole
  percent (0 hides them; no separate Show Separators control). On Linux,
  `tools/native-sine-probe.py --launch --script <file>` runs the single-process ones
  (settings-integrity, restart-setup, legacy-import-setup); the two `-verify` halves
  need `native-restart-test.py`, which is still Windows-only. Since 0.2.11 a global
  appearance edit leaves the saved menus alone. The legacy import test now checks
  that the pending choice stays intact until the Tab menu is edited, then checks
  the newly discovered row's own record (42 checks passed on Zen 1.26b Linux).
  The error-state Reset Saved Settings button is found
  by `data-cme-reset-invalid`, not its label: the Title Case rename had left it
  disabled, which settings-integrity caught. Menu Options is grouped into All Menus, This Menu and Menus Saved by
  Older Versions; `enabled` is labelled **Use My Changes**. Menu names in
  `ROOTS` are Title Case. `tools/native-appearance-check.py` opens the editor
  through Sine's settings, moves the sliders and Icon Style, and reads the real Tab
  menu (icon size, separators hidden and at 85%, sample size, the Fluent sample
  equal to the menu's icon, ZenUI switching the menu to Zen's own file).
- **Browser popups (B6).** A popup from `browser.xhtml` is adopted only for rows a
  mod added to it; listeners do not count. Decisions wait until that markup has
  loaded. Popups the browser markup does not contain keep the earlier rule.

The runtime is published to `YiftahCooper/Zen-Mods` under `context-menu-editor`.
The repository keeps normal defaults. User preferences belong to each Zen profile. See
[THIRD_PARTY.md](THIRD_PARTY.md) for artwork provenance and notices.

The native launcher marks the installed Zen build/version seen only in each
fresh profile. This prevents Zen's update sweep from covering the tab hit target
in a hidden Windows test window; it does not disable ordinary animations.
`tests/native/menu-layout.js` checks full normal and Essential tab menus at the
OS display scale, actual icon decoding, empty side space, duplicate icon slots,
and native submenu adjacency before and after Sine reload. Use
`--headed-hidden` with `tools/native-sine-probe.py` for Windows popup checks.
`tests/native/appearance-slots.js` separately measures small/large icons
(centred in their slot), gap changes, icons off, owner-controlled artwork, and the native
checkbox/radio slot's display and bounds.

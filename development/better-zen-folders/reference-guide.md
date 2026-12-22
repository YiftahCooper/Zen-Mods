> **Historical reference.** This is a sanitised snapshot of the original
> development record. Installation statements and local evidence paths describe
> the state at their recorded dates, not this checkout or a current user profile.
> Raw profiles, recordings and original release directories are not distributed.
> Start with [Current status](CURRENT-STATUS.md) and [Testing](TESTING.md).
> Use `npm test` / `npm run test:python` through the public assembly runner; do not
> run the old direct-project commands below against this directory.

# Better Zen Folders

Better Zen Folders is a local Sine mod for Zen Browser. It makes ordinary Zen
folders more compact, adds a folder New Tab control, preserves folder metadata
for native restore, supports per-folder colours, and provides optional folder
interactions and hierarchy styling.

## Install with Sine

The minimal public package is now available in
[Zen-Mods/better-zen-folders](https://github.com/YiftahCooper/Zen-Mods/tree/main/better-zen-folders).
Its short README explains installation and use. This checkout remains the
development source; profiles, diagnostics and development history are not part
of the public package. The shared test profile has the verified candidate;
the everyday profile has not been changed by this task.

Current source candidate **0.3.26** creates tabs from the folder `+` or
**New Tab in Folder** inside the target folder from the outset, applying Top/Bottom
placement before the first frame instead of briefly showing the regular area.
Cancellation, unrelated background opens and the native dialogue remain intact.
It retains **0.3.25**, which keeps live window.open creations, including
Sine's mod-homepage buttons in Settings, beside their actual source in its immediate
folder. Native window-opening flags remain intact, and real restores remain native.
New-folder-tab URL-pin defaults apply normally. It retains the **0.3.24** repair of external
monochrome icon paint on light
and dark themes, including the folder plus, destination and preview images, and
compatibility-mode menu icons. Floating drag choices use the popup's own foreground
colour. Chosen folder colours and custom artwork are not globally recoloured.
It retains **0.3.23**, which defaults **Show … on Folders Without an Icon**
to off, while preserving explicitly saved choices. It retains the **0.3.22**
repair which clears stale active-folder dots and animates
rows which disappear when selection leaves a collapsed folder. Appearance settings
can hide the dots on folders without a chosen icon. Related-tab and Glance behavior
from **0.3.21** is retained: related link tabs and expanded Glance
previews stay in their source tab's immediate folder, including nested folders. Native
related-tab ordering and foreground/background selection are preserved. The
folder's new-tab URL-pin default still applies; unrelated and restored tabs stay
native. The 0.3.20 accordion repair is retained. Publication and native verification
are recorded separately in [verification](verification-history.md).

The previous **0.3.19** repairs unloaded-tab drag initiation: restoring
a tab now leaves it attached when it is already in the correct position. Folder
menu icons use the settled appearance rather than freezing halfway through an
animation. The 0.3.18 internal drag-destination extension and optional colour
coding are retained. See [verification](verification-history.md) for the exact package,
closed-profile installation and remaining limits; testing is not alpha acceptance.

Folders assigned a preset swatch now follow edits to that swatch in settings.
Custom colours stay independent; applying a changed **Custom Colour** or **Reset
to Default** removes the preset link. An unchanged native-picker completion is
left alone because Windows can return the initial colour on Cancel. Existing colours are not guessed from their
hex values: reselect a preset once to link an older folder. Switching custom
presets off makes linked folders use the corresponding built-in swatches;
switching them back on restores the customised palette. Individual swatch Reset
also updates that swatch's followers. A running colour popup stays in sync with
external colour/slot changes, including Reset.

The original colour-storage format is unchanged. Older builds can read a linked
folder's last explicitly saved fallback colour, not necessarily its latest live
palette colour. A custom colour saved by an older build remains custom when
upgrading again. A concurrent save is reconciled, and failure compensation does
not overwrite a successful intervening writer.

The previous **0.3.17** repair fixed live seconds settings, individual Sticky Undo, duplicate URL-pin intent,
native modified/reset indicators, and a text-node gesture interception which
could cancel tab dragging. The URL commands now share a **Pinned URL** submenu;
the native root Unpin command receives matching menu artwork. An optional
**Show Pin Badge on Top-Level Pinned Tabs** setting is off by default and retains
native placement semantics: unpinning a root tab moves it to the regular area.
Previews show independent Sticky/URL-pin status and offer **Expand Child Folders
Only**. The settings dialog is narrower and default folder colours follow the
neutral/Space setting on Zen 1.23 as well as the older retained fixtures.
Those 0.3.17 changes were installed into the closed shared test profile on 2026-10-15,
with rollback copies and installed-file verification. The accompanying Icons
update changes only Settings-icon reset, retaining its previously installed code
elsewhere. Zen was not launched; everyday-profile installation is out of scope.
See the Round 6 repair and remaining issues (historical local reference; not distributed).

Predecessor **0.3.16** adds grouped collapsed-folder previews, with child
folder headings that expand within the popup only. Search reveals matching paths;
**Subfolders in Folder Previews** selects **Start Expanded**, **Start Collapsed**,
or **Hide Subfolders**. Native eligibility is retained: tabs already exposed by
the folder, hidden tabs and placeholders are not duplicated in the preview.
Headings are shown for branches containing eligible preview tabs.
Sticky menu artwork now follows the marker setting without replacing checkmarks.
The colour popup has extra clearance to keep its shadow off the anchor icon.
See the current alpha status (historical local reference; not distributed).

Unstaged source changes on 2026-09-28 repair preview eligibility for formerly
exposed tabs, remove the obsolete corner hit area in underline mode, and add a
cancellable **0.5-second** Sticky-removal delay. Only rows which become hidden
animate away; selected or otherwise exposed rows stay visible. The new default
folder colour option is separate from manually chosen colours. These changes
are not part of the installed 0.3.16 receipt and have no live-profile acceptance.
The explicit-pinning design (historical local reference; not distributed)
has an approved implementation plan. Its Sine-only startup rule resumes the last
saved page and keeps manual Reset for explicit URL pins; native automatic startup
reset must be off, with an explicit choice if it conflicts. The current source
now includes normal Sine startup activation, a separate pin badge, scoped menu
commands, creation/move handling, and persistence/recovery integration. Native
disposable tests have verified activation, commands, moves, duplication, Undo,
restart, lazy recovery and a flushed-state forced stop. The independent review's
five findings have been repaired and rechecked; the final full source suite passes
1,236 tests. These exact source files were subsequently installed into the closed
shared test instance on 2026-09-28 with user approval, without launching Zen.
The version label remains 0.3.16; the release receipt below distinguishes this
build from the older installation. This is not alpha-release acceptance. See the
integrated verification and remaining limits (historical local reference; not distributed).

Predecessor **0.3.15** introduced coloured icon underlines for Sticky items.
**Sticky Marker** switches between **Icon Underline** (the new default) and
**Folded Corner** (the retained triangle design). Changing it does not alter
Sticky choices, row spacing, icon positions or titles.

Predecessor **0.3.14** adds compact palette rows with individual swatch
reset buttons, an explicit circular default Space graphic, corrected Sticky
marker indentation, and header-drop placement preferences. Explicit positions
between items and choices in the hierarchy chooser remain authoritative.

Predecessor **0.3.13** reorganised settings into eight named sections,
adds independent **Place Moved Tabs** placement for the context-menu action,
and lets you customise the eight preset colours with validated hex fields and
colour previews. Clicking a preview opens the native picker when available;
otherwise it focuses the hex field. In that earlier build, switching custom
presets off kept saved colours static; 0.3.19's explicit links are described above.
Empty Space icons use a
grey circle instead of an initial. Hierarchy guides repeat solid, long-dash,
short-dash and dotted patterns; Sticky corners are separated from the guide.
See the Round 11 record (historical local reference; not distributed).

The retained palette sits midway between the original vivid
presets and 0.3.11's muted shades. Existing saved/custom colours are unchanged;
choose a revised swatch to apply its new shade. Zen 1.27's **Move Tab** menu
lists each Space's folders; the mod adds their icons and colours and leaves the
rest of that menu to Zen. In a folder's **Move to Space**, destinations use their
saved icons and theme colours (a solid or gradient marker, not the window's
texture or transparency effects). The shared decoration setting controls both
kinds of destination. Folder **Change Space** is labelled **Move to Space**.
Closed, outlined sidebar artwork is modestly smaller within the unchanged row
and icon slot; the already-shorter open artwork retains its native size.
The user reports the outline-free Move to Folder glyph is now correctly placed.
See the Round 10 record (historical local reference; not distributed).
That Round 10 batch did not launch or control Zen. Later authorised native tests
use fresh disposable profiles only. Existing opt-in multi-attempt diagnostics,
optional unload control, colour handling and other features remain.

Predecessor **0.3.7** addressed the returned Round 5 review: flat, more-rounded
Sticky corners, full-width drag destinations, separate Sticky menu artwork,
stable icon-mode settings width, and isolated SVG resources in copied menu icons.
See the repair record (historical local reference; not distributed).
The user reports that 0.3.6 ordinary top-level pinned URL-bar navigation works,
and that the bottom-of-folder drag destinations substantially improve placement.
The user reports that Sticky motion/quick clicks, separate Sticky switches and
outline-free icon centering work in 0.3.5; those behaviors are retained.

The returned fillable **Quick Check - Room for Notes** records Pass for checks
1–7; check 8 has notes but no selected result. The separate videos report further
defects, so those checks are not blanket acceptance. The filled original, older
worksheets, and adverse results are preserved. No new checklist is required
before addressing the reported defects.

**Historical installation (recorded at the time):** BZF 0.3.18 is installed in `.test-profile-v2`; all four
files match the verified chooser package. The existing Icons Settings-reset
repair is unchanged. Final readback verifies 3,539 protected files unchanged,
including installed Icons/custom artwork, profile settings, sessions and Sine
engine. Other registrations, local enablement and imports were preserved. The
previous BZF package is retained and verified for rollback. Shared activation/user
acceptance is pending; the shared test instance was not launched. The exact BZF
package passed native geometry checks in a fresh synthetic headless profile.
Receipt: `artifacts/releases/20261015-v0.3.18-drag-levels-local/shared-test-installation.json`.
Routine verified updates to this project's **closed shared test profile** are
authorised; they do not need a repeated approval request. The lock, scoped backup
and verification safeguards remain mandatory. This does not authorise touching
the everyday profile or launching/controlling Zen.

**Previous installation:** the folder-URL-pins build was staged in `.test-profile-v2`.
All four installed files match the source-stable 1,236-test suite-15 receipt.
The unchanged version label is 0.3.16; exact build receipt:
`artifacts/releases/20260928T160447Z-v0.3.16-round2-ac810204/receipt.json`.
The immediately preceding package and registry are retained for rollback, alongside
older backups. All 130 checked profile/session/Sine files, Icons core files,
other mod registrations and BZF local flags were unchanged. Zen was not launched.
Neither source checks nor installed hashes establish live acceptance. No everyday
profile change or publication is in scope; fresh disposable native tests have
separate, explicit authority.

**Current colour status:** collective fading when Zen loses focus is native
behaviour and is explicitly excluded from the alpha bug list. It is unchanged.
A separate possible persistent colour-darkening defect remains open. In the
latest screenshot, the green swatch, Custom Colour chip and upper folder fill
all match `#51c67c`; the lower icon and adjacent background darken together,
consistent with the picker shadow. The added popup clearance targets that
overlap; it is not a claim that every darkening report has been resolved.
Saved colours, palette values and native window-focus effects are unchanged.
The Tall-folder scrolling conflict remains deferred to the other mods; this
candidate contains no scrolling safeguard or shared-scrolling feature.
The guarded disposable-profile installer also refreshes BZF's registry metadata:
Sine needs `preferences` in `mods.json`, not just in `theme.json`, to show settings.
It preserves other mods, existing enablement, the previous BZF package, and a
registry backup. It refuses to run while the test profile is locked and never
starts or stops Zen.

## Settings

The Sine settings use these defaults:

| Setting | Default | What it does |
| --- | --- | --- |
| **Sticky Tabs and Folders** | — | — |
| What Can Be Sticky | Tabs and Folders | **Tabs and Folders**, **Tabs Only**, **Folders Only** or **Off**. Off makes saved Sticky choices dormant without erasing them. Replaces Enable Sticky Tabs and Enable Sticky Folders (0.3.35). |
| Sticky Marker | Line Under the Icon | **Line Under the Icon** (a short rounded line in the item's Sticky colour) or **Folded Corner** (the triangle). Hidden while Sticky is Off. |
| Time to Undo Removing Sticky | Half a Second | **No Wait**, **Half a Second**, **1 Second** or **2 Seconds**: clicking a marker dims it this long; click again to cancel. Older free-typed values stay in use and show as their own "(Custom)" choice. Menu commands apply immediately. |
| Subfolders in a Closed Folder | Hide Them | **Hide Them**, **Show the Open Ones** or **Show All of Them**. Sticky descendants and the paths to them always show. Remembered child collapse states are never rewritten. |
| **Folder Colours** | — | — |
| Uncoloured Folders Use the Space Colour | Enabled | Off gives neutral grey default folders, with native light/dark shading. Manual colours are unchanged; Reset to Default follows this choice. The mod draws a **Preset Colours** row after it (eight swatches; click to change, Reset per changed swatch), replacing Customise Preset Colours and Swatch 1-8. |
| **Folder Preview** | — | — |
| Subfolders in the Folder Preview | All Open | **All Open** opens every branch; **First Level Open** opens immediate children but starts deeper folders closed; **All Closed** shows their clickable headings first; **Not Shown** excludes their contents and headings, including from search. Choices reset when the preview reopens and never change the sidebar. |
| **Folder Buttons** | — | — |
| Folder + Button | When You Point at the Folder | **When You Point at the Folder** (hover or keyboard focus), **Always** or **Off**. New Tab in Folder stays in the context menu. |
| Unload Button on Folders | Disabled | Shows Zen's native minus on eligible hovered ordinary folders. Hiding it does not remove **Unload All Tabs** from the context menu or affect the New Tab button, chevron or live-provider actions. |
| **Renaming and Deleting** | — | — |
| Double-Click a Folder Name to Rename It | On (0.3 s) | **Off**, **On, Short Wait (0.2 s)**, **On (0.3 s)** or **On, Long Wait (0.5 s)**: how long a single click on the title text waits for a second click. Icons and blank row space stay immediate. Older values show as "(Custom)". Replaces the checkbox and Folder Title Click Delay (0.3.35). |
| Escape While Renaming | Keeps the New Name | **Keeps the New Name** or **Cancels the Change**, for tabs and folders. Clicking away saves. Uses Zen's native rename editor. |
| Closing Tabs in Folders | Follow Zen | **Follow Zen** uses Zen's pinned tab settings. **Always Close** removes the tab with ×, Ctrl+W or a middle-click. |
| Middle-Click a Folder Name | Asks, Then Deletes | **Asks, Then Deletes** (Zen's in-window dialog box; Cancel is the default button), **Deletes at Once** or **Does Nothing**. Zen's context-menu **Delete Folder** never asks. Replaces two checkboxes (0.3.35). |
| Delete Folders When They Become Empty | Enabled | Removes an ordinary folder after its final real tab is gone. Live folders are not affected. |
| **Tab and Folder Placement** | — | — |
| Place New Tabs | At the Bottom | **At the Top** or **At the Bottom** for tabs from the folder `+` and **New Tab in Folder**. Available even when the `+` is hidden. |
| Place Moved Tabs | At the Bottom | **At the Top** or **At the Bottom** for Zen's **Move Tab**, **Pin to Folder** in the address bar, and drops onto a folder header. Selected tabs retain their relative order. Dropping between items or using the hierarchy chooser keeps your chosen position. |
| Place New Subfolders | At the Bottom | **At the Top** or **At the Bottom**: where Zen's **New Subfolder…** inserts the subfolder. |
| Place Moved Folders | At the Bottom | **At the Top** or **At the Bottom** for **Move to Folder** and drops onto a folder header. Dropping between items keeps your chosen position. |
| **Dragging Tabs** | — | — |
| Drag Wait Times | Normal (0.5 s) | **Short (0.25 s)**, **Normal (0.5 s)** or **Long (1 s)**: expand-on-hover 250/500/1000 ms, destination list 150/300/600 ms, re-collapse after leaving 250/500/1000 ms. **Custom (Set in about:config)** reads the three about:config prefs `drag-hover-delay-ms`, `drag-destination-delay-ms` and `drag-recollapse-delay-ms` (never written by the mod); the settings page offers it only while those match no preset, or while it is chosen. Older values matching no preset migrate to it. Replaces three ms fields (0.3.35). |
| Folder Colours in the Drop List | Enabled | Show each receiving folder's colour strip and icon. Off removes the strips and uses neutral icons; labels and hover delay stay the same. |
| **Pinned URLs** | — | — |
| Pinned URLs in Folders | Only Tabs You Pin | **Only Tabs You Pin** (separate URL pins; first activation asks for consent before converting unknown old folder tabs or turning off native startup reset), **New Tabs Are Pinned** (also pins genuinely new folder tabs) or **Every Tab (Zen's Own Behaviour)** (native; keeps saved choices and leaves the startup-reset preference as it is). Replaces two checkboxes (0.3.35). |
| Time to Undo Unpinning | No Wait | **No Wait**, **Half a Second**, **1 Second** or **2 Seconds** to activate the pin again and cancel, without changing its saved address. Hidden while Pinned URLs is Zen's own behaviour. |
| Pin on Pinned Tabs Outside Folders | Disabled | Adds a badge to native root pins. Clicking it unpins the tab and moves it to the regular area. Hidden in the icon-only (collapsed) sidebar; the menu commands still work. |
| **Folder Appearance** | — | — |
| Folder Lines | Enabled | Draws non-layout guide lines: solid, long dashes, short dashes, dots; this four-level cycle repeats with depth. |
| Open or Closed Arrow | Only on Folders Without an Outline | **Only on Folders Without an Outline**, **On All Folders** or **Off**. The trailing arrow shows the effective expand/collapse action and leaves space for the folder New Tab control. |
| Folder Name Size (px) | 14 | Explicit CSS pixel size for folder labels, not tabs. Decimal values such as 14.5 are supported. Since 0.3.37 the settings window takes 10 to 24 (see below). |
| Dots on Closed Folders Without an Icon | Disabled | Enable active dots on iconless folders without changing their contents or Sticky visibility. |
| **Right-Click Menus** | — | — |
| Menu Icons | On | **Off** removes BZF decorative icons; **On** adds artwork to BZF commands; **On, Context Menu Icons Style** uses CMI for ordinary command icons and checkmarks. Sticky gets separate artwork matching **Sticky Marker**, never in place of its checkmark. |
| Icons and Colours in Move Menus | Enabled | Shows destination icons and colour markers for folders in **Move Tab** and **Move to Folder**, and for Spaces in a folder's **Move to Space**. Space themes may use a gradient. Native current-Space checkmarks remain functional. |
| Outline-Free Icon Size in Move Menus (%) | 120 | Move Tab and Move to Folder only: 100% retains the original copied glyph size, 120% enlarges it by 20%. Requires menu decoration and Zen Icons' outline-free presentation. Sidebar and outlined icons are unchanged. Since 0.3.37 the settings window takes 75 to 200 (see below). |

The two number fields (folder name size, outline-free icon size) accept free entry;
Enter saves and Escape discards the unfinished edit. Invalid input shows an
explanation without saving; sizes must be finite and greater than zero. They are
stored as strings to keep decimals. The BZF dialog is centred, capped at 54rem and
wraps within small windows; other mods keep their own settings layout.

**0.3.35 settings migration.** Several settings were merged into one control each.
`migrateLegacySettings` runs in whichever comes first, a browser window or the
settings page, before preferences are read.
- **Old prefs are only read, never changed**, so 0.3.33 still finds them after a
  downgrade. That is why the preset colours moved from `palette-N` to
  `preset-colour-N`.
- **Decisions come from the legacy prefs only.** Sine writes a dropdown's default on
  the user branch when it builds the settings page, so whether the new pref has a
  user value proves nothing.
- **Each legacy pref is read exactly as 0.3.33 read it:** a wrong type, or a value its
  validation rejected (such as a text `"425"` in an integer timer pref), counts as its
  default.
- **Each group writes one setting, once.** A group goes on the list of finished
  groups (`better-zen-folders.settings-migrated`, JSON) only after its value is saved;
  the list is saved after the values. A group whose write fails stays off the list
  and is tried again at the next start. A group with no legacy user value writes
  nothing: the new pref keeps what it holds.
- **A group writes only while its new pref has no user value, or still holds its
  default** (what Sine writes when it builds the page). So if the list itself could
  not be saved, the retry never replaces a choice made since; it just lists the group.
- `better-zen-folders.settings-version` = 2 is set once every group is finished; if
  that write fails it is retried at each start, without touching any setting.
- **The runtime never writes the three drag ms prefs** (`READ_ONLY_PREFERENCES`): an
  invalid value counts as its default, as the migration reads it, so a text value
  typed in about:config stays as typed.

Mapping:
- `sticky-tabs-enabled` + `sticky-folders-enabled` → `sticky` (all/tabs/folders/off).
- `middle-click-delete` + `middle-click-delete-confirm` → `middle-click-folder` (off
  when delete is off, else ask/delete).
- `double-click-rename` + `folder-title-click-delay-ms` → `rename-on-double-click`
  ("off" or the ms).
- `folder-url-pins-enabled` + `pin-new-folder-tab-urls` → `folder-url-pins`
  (off/new/chosen).
- The three drag ms prefs → `drag-timing`: the matching preset, else "custom", which
  keeps reading them.
- `custom-palette-enabled` + `palette-N` → `preset-colour-N`, one group per swatch,
  each from its own old value: written only when customising was on and the old value
  is valid and not the default (swatches saved while customising was off were not in
  use).

Known limit: changes made in 0.3.33 after going back to it don't carry over when you
upgrade again.

The settings page also applies the `conditions` of Sticky Marker, Time to Undo
Removing Sticky, Time to Undo Unpinning and Outline-Free Icon Size when the rows
first appear (Sine evaluates them before appending the row), and adds a "(Custom)"
choice to a dropdown whose saved value matches none of its options. The choice is
built from the number actually stored (the setting's own value; else the one
remembered in `better-zen-folders.custom-choices`, JSON; else, for the rename wait,
the legacy `folder-title-click-delay-ms`). Remembering lets the choice stay in the
list after a preset is picked and selecting it writes the number back. On unload the
page puts back a row's inline `display` only while it is still exactly what the page
set; a value another script set in between is what it puts back.

To change a preset colour, click its swatch in **Folder Colours → Preset Colours**
and pick a colour with the system picker (without one, type a code such as
`#51c67c`). A changed swatch shows **Reset**, which restores only that swatch.
The eight presets are picker swatches, not a second store of colours assigned to
folders: folders assigned a preset follow its edits; custom colours don't.

**Mod ownership:** Better Zen Folders owns folder behaviour, colour presets,
hierarchy guides and its move-menu presentation. Zen Icons owns icon selection,
its catalogue/custom artwork and folder-outline choices. **Outline-Free Icon
Size in Move to Folder (%)** affects only BZF's copied menu artwork, so it stays here;
it does not resize Zen Icons' sidebar artwork. No settings were migrated between
the mods, and either can still be installed independently.

**Optional minus button:** it is off by default, and if enabled Zen still decides
which folders are eligible. It is not a collapse control or a reliable loaded-tab
indicator. For regular folders, both it and **Unload All Tabs** now use a pure
unload action: current addresses, saved pin addresses and folder state are retained.

Context Menu Icons compatibility is opt-in. It uses that mod's icon channel and
spacing while supplying fallback artwork for BZF-added commands. Existing native
commands such as New Subfolder remain owned by Zen/CMI. Off never disables icons
owned by other mods. The selected-colour palette dot is part of **Mod Icons**;
Compatibility delegates painting to CMI rather than adding a second palette slot.
Both CMI FluentUI and ZenUI mappings were source-inspected;
live combined acceptance remains manual. BZF also works without CMI. No CMI or
Sine source files are modified.

Sticky Tab and Sticky Folder keep their native checkbox semantics in every mode
(`type="checkbox"` and `checked`; screen readers hear a "check menu item", checked
or not, verified with the accessibility service in disposable Zen 1.25.1b).
Since 0.3.33 (owner's choice r2-1), Mod Icons and Compatibility show the state in
the icon instead of a tick: the folder or tab glyph with a dotted line under it when
it isn't Sticky, and a solid line in the folder's colour when it is
(`--better-zen-folders-sticky-menu-color`, read from the folder's
`--better-zen-folders-folder-color`), so the label lines up with the rows above.
The dotted line is 1.6px with round dots 2.75px apart; at real size it measured
about 3.3:1 against Zen's light menu and 6:1 against the dark one. Because
CMI's stylesheet drops a ticked row's start padding, the mod pins the unticked
padding inline while the item is checked. **Folded Corner** keeps a filled corner
for Sticky and a dotted outline for not Sticky. Off shows Firefox's tick and no
artwork. The settings
selector reserves a stable font-relative width for all three labels and wraps on
narrow windows, without changing other Sine controls or saving a preference merely
to measure layout.

### Drag diagnostics

Since 0.3.35 this is not in the settings window. In `about:config`, set
`better-zen-folders.drag-diagnostics-enabled` to `true` (it takes effect at once),
try several drags (including leaving and returning), then right-click a regular
folder and choose **Copy Drag Diagnostics**.
Copy before turning recording off or closing the test window: either clears it.
Turning it off and on starts a fresh recording. Nothing is uploaded automatically.

The trace contains separate attempt numbers, relative times, anonymous item/event
tokens, pointer and boundary measurements, capture/post-native delivery observations,
acceptance checks, dwell changes, and chooser state. Several independent reasons
can coexist in an attempt. Missing observations mean **not observed**, not that a
particular native handler caused the failure. No tab URLs, titles, folder names,
profile paths, raw errors or drag payloads are included.
While enabled, cancellation-input events such as clicks are also recorded when
no drag is active. These contain timing/coordinates, not clicked text or contents;
a cancellation-input entry does not itself prove that a drag was cancelled.

Recording is bounded to 8192 entries. Unchanged repeated observations are combined
with counts and first/latest times and event tokens; changes are retained. If the
buffer fills, the report explicitly counts overwritten entries and events by type.
It is not an unlimited per-event recording and does not preserve every intermediate
event pairing. The current delay settings and the
delay used when each destination dwell starts are included. Native drag acceptance
and movement remain authoritative; diagnostics do not retry or repair them.

### Regular folders and live folders

**Move to Folder** moves the existing regular folder, including its entire nested
contents, without rebuilding it. It retains names, icons, colours, Sticky choices,
child order and collapse states. Destinations are regular folders in the current
Space. The folder itself, descendants and destinations exceeding Zen's nesting
limit are excluded. Moving the last child out can remove its now-empty old parent
if automatic empty-folder cleanup is enabled. An unsupported child type causes
the move to be refused, not silently misplaced.

The New Tab controls apply to **regular folders only**. Live folders do not get
the mod's `+` button, do not receive its top/bottom placement behavior, and are
not automatically removed when a provider currently has no results. The empty
folder cleanup option is likewise limited to regular folders. Existing native
live-folder behavior remains Zen's responsibility.

### What the optional minus button does

The row minus unloads the regular folder's tabs. It is **not a
collapse button or a reliable indicator that a folder contains loaded pages**.
Zen shows it using its active/exposed-tab state, which does not cover every
loaded background tab. Sticky adds visibility without making tabs stay loaded;
it does not turn that native state into a memory-usage indicator.

We recommend leaving **Show Unload Button on Folder Rows** off (the default).
**Unload All Tabs** remains available in the folder's right-click menu regardless
of the row button. Both commands target the regular folder and its nested tabs.
They may switch away from a selected tab to unload it, but do not reset addresses,
erase history, remove pin/Sticky metadata, or change expanded/collapsed states.
Native before-unload checks remain in force and can prevent a discard. Overlapping
parent/child requests share work for the same tabs rather than prompting twice.

BZF intentionally makes folder-tab close controls close tabs, rather than serve
as individual unload buttons. It does not add minus buttons to every loaded tab
or folder. The visibility of the optional minus still follows Zen's native
eligibility rules; enabling it does not provide a complete memory-usage indicator.
Live-folder providers and top-level native tab controls retain their own policies.

### URL pins inside folders

With **Separate URL Pins in Folders** enabled, being in a folder no longer means
that a tab has a saved reset destination. Right-click a folder tab and choose
**Pinned URL → Pin URL** to save its current page. A separate pin badge appears beside its
favicon; activating that badge, or **Unpin URL**, removes the URL pin without
navigating, moving or closing the tab. Sticky's coloured underline has a different
purpose and a separate control.

The same submenu contains the other three URL commands.
**Reset to Pinned URL** navigates to the saved destination. **Edit Pinned URL**
and **Use Current Page as Pinned URL** change that destination without resetting
the current page. **Unload Tab** releases a page without resetting it; Close
actually closes it and retains native Undo. Native permission checks still apply.

**Pin URLs for New Folder Tabs** is off by default. Moving a tab keeps its known
choice instead of applying this default. Duplicates start ordinary and do not
inherit Sticky. Undo retains the original saved choice. **Delay Before Unpinning
a URL** defaults to zero; with a delay, click the pending pin again to cancel.
This setting is separate from the Sticky-removal delay.

First activation explains that old folder tabs with unknown intent will start
ordinary, and asks before turning off Zen's automatic startup reset if necessary.
With that accepted rule, all tabs resume their last saved page on startup; manual
Reset remains available. Declining leaves the feature disabled. Turning the
feature off later retains saved choices but returns control to native Zen; it
does not re-enable automatic startup reset or undo native actions performed while
disabled. Explicit root Pin/Unpin choices are recognised on reactivation.

This URL-pin layer supports normal synchronized windows on the verified Zen build.
A choice is saved on every synced window's copy of the tab (0.3.39). The synced
windows are found as Zen 1.25's ZenWindowSync finds them: BrowserWindowTracker's
windows that SessionStore tracks, not closing, private or unsynced, whatever
zen.window-sync.enabled says. This window must pass the same checks; if it doesn't, or
anything is missing, the list is this window only (as on 0.3.38). A tab's copies are the
tabs with its id in those windows' documents, as Zen's own setter finds them. Zen writes
the saved address in every window; the mod writes the choice to this copy (verified,
rolled back on failure) and, for an explicit Pin URL or Unpin URL only, to the other
copies best effort. Moving a tab, undo, duplicate clean-up and start-up write this copy
only. A copy that isn't written keeps its old choice: a disagreement. A blank page or an
empty address is never saved as the pinned URL. Private/unsynchronised windows show an unavailable
notice and retain native pin behaviour. Essentials and live-provider folders remain
native. Invalid saved records are reported, not silently treated as ordinary tabs. Two
valid copies that disagree are never overwritten at start-up and raise no alert; that
tab's Edit, Use Current Page and Reset wait (Close and Unload don't) until an explicit
Pin URL or Unpin URL writes the user's choice to every copy. A tab with no record, or an
uncertain mark, whose copies all say "ordinary" or nothing (each in a regular folder)
also offers Keep URL Unpinned: it records "ordinary" on every copy, saves no address and
clears the mark (a folder made with two windows open gets one from the other window's
movement handler). Pin URL is offered there only while this copy has no record and shows a
real page, never Zen's about:blank placeholder.
Root pin placement, folder-only membership and the independent Better Pins
two-zone proposal are not redefined here.

### Sticky Tabs and Sticky Folders

Right-click a folder tab or a folder and toggle **Sticky Tab** or **Sticky Folder**.
Or hover just below its icon in **Icon Underline** mode; a faint underline
appears. **Folded Corner** uses the row's leading gutter instead. Only the
chosen marker has a click target. Click to toggle Sticky without selecting the tab or
expanding/collapsing the folder. Sticky markers remain visible after the pointer
leaves; non-Sticky previews do not appear when hovering the tab body itself.
The button also supports keyboard focus and Enter/Space. If turning Sticky off
hides the focused item, focus returns to a visible ancestor folder header.
The marker shortcut is hidden in the collapsed sidebar; the context command
remains available. Top-level pinned-area items also have a Sticky marker.
Essentials and empty placeholders have no shortcut.
This is not a native pin: it does not reorder, protect, load, or move the item.
**Icon Underline** is the default: a short, round-ended line below the icon,
in the same colour as the previous triangle. Folders use their own colour;
nested tabs inherit their folder colour. Root tabs retain the neutral fallback.
The underline itself also toggles Sticky when clicked; the favicon keeps its
normal action. Choose **Folded Corner** to restore the retained triangle.
In that mode the corner sits at the upper leading corner of the existing row: its
right-angle corner is upper-left in LTR, with the diagonal facing down/right.
Root and nested markers advance with their rows; favicon and text positions are
unchanged. RTL mirrors the corner. This follows the revised Round 3 placement,
replacing the outside-row position which aligned different depths together.
Selected tabs remain visible independently and are not automatically made Sticky.

With five tabs and tabs 3 and 4 Sticky, collapsing the folder shows 3 and 4 in
that order; expanding it returns 1, 2, 3, 4, 5. A Sticky descendant reveals its
real ancestor headers with their names, icons and colours. Those headers are
not themselves Sticky. A Sticky expanded folder shows its ordinary contents;
a Sticky collapsed folder still follows its own child visibility rules.

Clicking a header shown only as a path opens that branch, even if its remembered
state was already expanded. The containing parent stays collapsed. The branch
remains exposed until you collapse that branch, or expand its containing parent
and subsequently collapse that parent again. Child states are preserved.

Tab state is stored in native SessionStore custom values and tied to Zen's
stable tab ID: close/undo and restart preserve it, whereas native duplication
assigns a new ID and does not inherit Sticky. Folder state uses window-local
SessionStore values and the existing folder-restoration snapshots, including
collision-safe folder recreation. Moving a Sticky tab to the ordinary unpinned
tab list leaves the setting stored but inactive. Root pinned items retain active
Sticky behaviour: collapsing the workspace's pinned area hides ordinary items
while preserving Sticky items and paths to Sticky descendants in their existing
order. It never promotes them to Essentials or shares them across workspaces.
Expanding or collapsing the Space resets its temporary branch exposures, not
the remembered open/closed states of its folders or their Sticky settings.
Split rows are exposed when any constituent
is Sticky; their individual flags remain independent. The split row's shared
gutter button turns all its eligible members on, or clears Sticky from them if
any member is already Sticky; per-tab context commands remain independent.
Essentials are excluded.
Private state follows native window/session lifetime; no external store is used.

Sticky branches use a measured accordion: already visible rows keep their height,
and only hidden/revealed rows fold. New gestures interrupt the previous animation
without dropping the final state. This is a window-instance animation adapter,
not a prototype patch; native group events still reach SessionStore. Untouched
branches delegate to native motion. Disabling the mod returns managed branches
to native layout; reduced-motion users receive the final state immediately.

Ordinary URL-bar navigation in the selected regular-folder tab or ordinary
top-level pin stays in that tab, even when Zen's pinned cross-host preference
would open a new one. Explicit new-tab actions, live folders, Essentials and
root split-view members retain native routing. The native preference itself
is not modified.

### Drag-open cleanup

An initially collapsed folder opens only after the configured hover delay.
Moving within its descendants counts as staying inside. Leaving without a
successful drop starts the re-collapse timer; returning cancels it. A successful
same-window native move is confirmed by actual new folder membership before
committing the expanded state. A drop event alone cannot commit it. Cancellation
restores only drag-owned opens, while quick drops retain the collapsed view.
Copy/adoption and cross-window completion currently use conservative cleanup;
the same-object membership proof does not establish their success.

During an eligible same-window single-tab move, hold the pointer near a folder's
last visible row to reveal temporary labeled drop rows: **End of Child**,
**After Child in Parent**, and **After Parent in Pinned Tabs** (using the actual
names). The trigger spans the pinned section's width at that local folder boundary;
ordinary pinned tabs can follow the folder. **Drag Destination Hover Delay (ms)**
controls the wait: 300 by default, or 0 for immediate reveal on entry. It is
independent of the delay for expanding a collapsed folder. Crossing the boundary
or dropping before the wait finishes keeps native handling. Native Zen
still accepts, pins and moves the tab. Copy, multi-tab, external-window, split,
Essential and live-folder drags retain native handling rather than this footer.
The footer disappears on completion/cancellation and does not alter tab order
until a drop. Native drag/autoscroll acceptance remains a live-test requirement.
Choices remain while moving between the trigger and its rows, then hide on leave.
A new entry starts a fresh wait. Internal branch endings work even when later
tabs or folders remain in an outer folder. Every receiving ancestor is listed,
deepest first, using its actual name and icon. **Colour-Code Drag Destinations**
controls each receiving folder's own colour strip and coloured icon. The final
Pinned Tabs choice remains neutral. Internal choices overlay the local boundary
without changing native folder heights; a short viewport scrolls the choices.
The boundary follows the branch's rendered chain, not a hidden/offscreen
nearest-folder guess. A row already under
the pointer is dimmed if its destination becomes stale;
move off it to refresh the choices. A stale drop delegates to native without
replacing its destination or detaching the target during dispatch.
Hovering the chooser preserves an already drag-opened path without starting a
new folder-expansion timer. Ordinary folder-header hover keeps its own delay.

### Deferred tall-folder scrolling issue

The tall-folder investigation found a reproducible zero-height ordinary-tab viewport
when external split-scrolling rules meet tall pinned-folder content. At the
user's request, 0.3.1 removes the workaround previously included in 0.3.0.
Better Zen Folders does not change the ordinary section's scrolling layout or
provide a shared-scrolling setting. The external issue can therefore still
occur until the responsible rules are verified and fixed in a separate task.
The diagnosis, measurements and historical workaround tests remain available;
they do not imply that the current candidate fixes the tall-folder issue.

See `docs/reports/2026-09-20-tall-folder-investigation.md` for the proven CSS
mechanism and the limits of attribution to the real-profile recording, and
`docs/reports/2026-09-20-colour-cancel-investigation.md` for the unresolved
native-picker/paint evidence boundary. No real-profile fix is claimed without
the user's live test.

### Custom folder colours

Right-click any Zen folder and choose **Folder Colour…** to open the mod's
compact, keyboard-accessible colour picker beside the persistent folder icon
rather than the closing context menu. It presents eight circular presets in one
row. The current preset has a checkmark and outer selection ring; choosing a
preset applies it immediately and closes the picker. **Custom Colour…** opens
the native colour control and displays its current value as a full-size round
preview matching the preset swatches, rather than reusing the palette icon.
The native callback code ignores previews. The latest returned Cancel recording
does not reproduce lasting darkening, though earlier causality is not uniquely
established and automated callback tests are not native-dialog acceptance.
Custom-picker events now record colour-only evidence in the window-local
`__betterZenFoldersColourDiagnostics` array and the Browser Console. Records include
the saved/projected colour and computed paint/filter values, not tab contents or
folder identities. They are not uploaded or written to disk by the mod.
After a custom-picker attempt, reopen **Folder Colour…** and choose **Copy Colour
Diagnostic** to copy the latest 200 records. Copying is explicit, confirms success
or failure, and redacts URL-valued paints and unexpected raw text. Paste that
report with the observed Cancel result; the in-memory trace is lost when the
window closes. The diagnostic does not change colour acceptance.
If the privileged native picker is
unavailable, an explicit OK/Cancel **#RRGGBB** prompt is used instead; invalid
values and Cancel do not save. The unsafe HTML colour-input change fallback is
not used. This fallback is functional but intentionally less visual.
**Reset to Default** immediately returns the folder to Zen's theme colour and
is disabled when no custom colour exists. No extra Apply or Cancel footer is
required. The context-menu action uses a recognizable palette icon with one
paint well showing the folder's current colour, or a neutral theme-derived
well at the default; the BZF command-icon setting can hide that icon without removing
the action. The colour applies to the hierarchy line and fills the native
folder shape with a black outline (0.3.29; before that only Zen Icons painted
the shape). The coordinated Zen Icons presentation applies the same canonical colour to the complete native
folder shape, keeping a recolourable selected inner icon black while the
outline is enabled and using the custom colour when the outline is disabled.

The colour is stored by folder identity in a bounded, versioned preference and
is included in the mod's closed-tab restore metadata. A deleted folder that is
recreated by undo therefore receives its recorded colour even when Zen must
assign a collision-safe replacement ID. Open Zen windows observe the same
ledger and update their matching folder presentation.

For icon-mod interoperability, every coloured `zen-folder` exposes
`data-better-zen-folders-color`, `--better-zen-folders-custom-color`, and
`--better-zen-folders-folder-color`. It also emits the bubbling
`BetterZenFolderColorChanged` event with the normalized colour or `null`. Better
Zen Folders owns the colour store; an icon mod may consume this signal when its
folder-outline mode is disabled, without maintaining a second colour database.

### Folder context actions

Zen 1.22b (and the previously inspected 1.21.16b) supplies **New Subfolder…** in the folder context menu.
This mod preserves that single native menu item rather than inserting a
duplicate, but handles its command so the placement setting can choose the
first or last child slot. It retains Zen's ancestor expansion, workspace,
rename, and maximum-depth behavior.

The installed Zen build can create a nested folder whose native icon container
has no SVG. Zen's updater and icon writers then have nothing to update. Better
Zen Folders waits until Zen's synchronous `TabGroupCreate` setup has finished,
then checks only the folder's direct icon container. If the SVG is still
missing, it clones Zen's own `folder.constructor.rawIcon` template into that
container. This avoids racing Zen's own `connectedCallback()` and never
replaces or duplicates an existing icon. Zen Icons can then apply default,
built-in, or custom choices normally.

When **Icons and Colours in Move Menus** is enabled, the mod decorates the folder
rows of Zen's **Move Tab** menu in place. Zen doesn't expose which folder a row
stands for, so the mod rebuilds Zen's order and decorates a Space's rows only when
their number and names all match. It restores the missing
Firefox iconic class and preserves the original native image for cleanup. The
display source prefers the folder's own direct SVG image, then Zen Icons' live
compatibility source, then a safely owned native icon URL, with Zen's default
folder asset as fallback. Missing parent icons never borrow a nested child's
icon through Zen's unscoped getters.
When the folder's direct native SVG is available, a decorative snapshot carries
its current shape, inner icon, outline visibility and colour into the menu. This
works without an interactive icon-selection marker after restart. Both Gecko
155's direct menu image and the older icon wrapper are supported. It neither
rebuilds nor reorders Zen's menu commands and does not own Zen Icons' icon
state.
The menu snapshot uses a two-em viewport so its smaller inner glyph remains
legible and scales with menu text. Disabling decoration presents all folder
destinations as text-only, including native custom-image slots; command handlers
and original image attributes remain untouched and return on mod teardown.

Default and Reset colours are independent for each nested folder: a child does
not inherit its parent's custom guide colour.

With **Double-Click a Folder Name to Rename It** enabled, only a double-click on
the actual name label invokes Zen's native rename method. A first name click is
held for 300 ms by default; the title-delay setting can shorten, lengthen or
disable that wait. A second click inside the selected window cancels the pending
toggle, so the folder does not visibly expand and collapse before rename. A
single click still toggles after the window. Folder icons, child tabs, and row
controls are excluded. The event boundary follows Zen's retargeted XUL source
as well as the ordinary DOM target, and Zen's right-click **Rename** action
remains available.

### Deleting and undoing a folder

With the middle-click setting enabled, a direct ordinary-folder header calls
Zen's native `folder.delete()` path; Zen's own context-menu **Delete Folder**
uses the same native path. Since 0.3.32 the middle-click first asks
(**Ask Before Deleting a Folder**, on by default). Since 0.3.33 it is worded
like Zen's own Delete Space dialog: the title is a question ("Delete Folder?")
and the body is one paragraph. The question is an
`asyncConfirmEx` with `MODAL_TYPE_INTERNAL_WINDOW` (Zen's `gDialogBox`, falling
back to a window prompt) and `BUTTON_POS_1_DEFAULT`, so Enter and Escape both
cancel. Only one question is open at a time. Before asking and again after the
answer the manager checks that it is still loaded, the folder is still
connected and middle-click deletion is still on. `destroy()` aborts the
question's signal, which closes the dialog (or drops it from `gDialogBox`'s
queue) by matching its title and text.
Native group deletion creates a single closed-group history record for the
folder's real tabs, rather than separately closing every child.

Reopen Closed Tab (Ctrl+Shift+T), checked in disposable Zen 1.25.1b with real
keys (0.3.32, December 2026):

- **A folder without subfolders** (top-level or a subfolder) comes back in one
  step, identical to before: same place, id, name, colour, icon, collapsed
  state, tab order, addresses and Sticky choices.
- **Tabs SessionStore doesn't keep are not restored.** `#shouldSaveTabState`
  drops a tab whose only history entry is `about:blank`, `about:newtab`,
  `about:home` or `about:privatebrowsing`, and Zen's `zen-empty-tab`
  placeholder. An empty folder, or one holding only such new tabs, leaves a
  closed group with no tabs (or none at all), and Ctrl+Shift+T does not bring
  the folder back. With a mix, the folder comes back with only its kept tabs.
  The question uses `SessionStore.shouldSaveTabsToGroup([tab])` to word each
  case.
- **A folder that has subfolders comes back with them (0.3.36).** Firefox
  records the whole subtree as one closed group, but files each closed tab under
  its *direct* group (`closedInTabGroupId` and `state.groupId`), and the window's
  `lastClosedTabGroupId` comes from the last tab saved, in sidebar order. On
  undo, `#createTabsForSavedOrClosedTabGroup` passes only the outer group's data
  to `createTabsForSessionRestore`, so the subfolder tabs come back loose,
  pinned and unloaded; they send no `SSTabRestoring` until opened, so before
  0.3.36 the mod never saw them. The mod never writes to Firefox's record. At
  delete time (`captureGroupClose`) it writes, next to each tab's note, a
  deletion token `<nonce>:<index>` under its own key `DELETION_KEY`; Firefox
  copies both into the closed record. Every restored tab is announced with
  `TabOpen` in the same synchronous step (pinned tabs before the group's
  `TabGroupCreate`), so the restore manager remembers the tabs opened in the
  current task (`noteOpenedTab`, cleared by a microtask). At `TabGroupCreate`
  Firefox has not yet forgotten the closed group (`undoCloseTabGroup` calls
  `forgetClosedTabGroup` after `#createTabsForSavedOrClosedTabGroup`), so the
  guard also keeps copies of the records with that id (`browserClosedGroupRecords`:
  the public `getClosedTabGroups`, open and closed windows, both cloned by
  SessionStore; synced windows each record their own copy, with their own
  tokens, and exactly one must match). `restoreNativeGroupTransaction` then
  adds, via `nestedRestoreEntries`/`nestedRestoreMatch`, the recorded subfolder
  tabs, if and only if each record entry pairs with one opened tab by token,
  note and page, no other tab in the window carries a recorded token, no other
  opened tab has a note naming the folder or a recorded page, the group's own
  tabs are exactly the recorded direct ones, and no other undo of the same folder
  is under way (`registerNativeUndo`: every native group undo registers its
  original id in `browserUndoRegistry`, one map all windows share, when its guard
  is created and leaves it when it settles; a second registration marks both;
  `browserOtherNativeGroupCount`: no other native group with that id in any open
  window, read at `TabGroupCreate` and again in the step; every other record read
  at `TabGroupCreate` is still there, counted); the existing per-path
  rebuild (`ensureFolderPath`) recreates the subfolders, each registered for
  rollback before the step checks for cancellation. Otherwise every subfolder
  tab stays loose (the 0.3.35 result). The matched tabs' tokens are removed when
  the step settles.
  The group's own last tab still moves last, so the native group's removal is
  awaited as before. Firefox's records are compared with `main`'s by
  `tools/nested_undo_native.py records-*`.
  - The last tab is inside a subfolder: `SessionWindowUI.undoCloseTab` asks for
    that subfolder's group, throws `Tab group not found in source` and nothing
    happens (unchanged). History › Recently Closed Tabs › the folder › Reopen
    tab group restores the outer group, with the same result as above. The
    question names that route when the last kept tab is in a subfolder or other
    synced windows are open.
  - With other synced windows, Zen's sync clears `lastClosedTabGroupId`, and
    Ctrl+Shift+T reopens the last closed tab with its group (one tab), also
    without the mod. The sync's echo deletes also leave empty closed groups with
    the same name; with three windows or a re-delete the first Recently Closed
    entry reopened nothing (0.3.35 the same), so the question promises no
    step when `browserOtherSynchronizedWindowCount` is above zero.
  - Every kept tab inside subfolders: Firefox files none under the folder and
    builds no group, so neither route brings it back; Recently Closed lists the
    tabs one by one, and reopening one there puts it back in its subfolder
    (per-tab restore). The question says so before the general cases.
  The 0.3.34 attempt (filing the subfolder tabs under the outer folder while
  Firefox records the delete, by wrapping `TabState.collect`) was held after
  three Codex reviews; `NESTED-UNDO-OPTIONS.md` compares the options.

**Follow Zen** leaves the tab button, middle-click and Ctrl+W to Zen.
With separate URL pins enabled, a reset skips any address the user unpinned.
If a split includes such a pane, the whole split skips the reset. Zen still
performs the requested unload or switch. An explicit **Always Close** shows
× and uses native removal for individual folder tabs and selections made up
of eligible folder tabs. Neither option changes Zen's global pinned-tab
preference or bypasses native before-unload handling.

Group restoration shares remapped ancestor identities across nested sibling
paths, so an occupied old folder ID does not create multiple replacement parents.
New Tab in Folder selects only a newly opened tab that is selected when Zen
confirms the dialogue, or the initially empty tab Zen reused. Unrelated background
opens are not moved into the folder; switching to an existing tab remains native.

## Automated checks

Run `node --test tests/*.test.mjs` and `python -B -m unittest tests.test_package`.
The three CSS/DOM rendering checks are opt-in: set `BZF_PLAYWRIGHT_MODULE` to an
installed Playwright module path and run `node --test tests/css-rendering.test.mjs`.
They use a fresh headless Chromium fixture with network requests blocked, never
the user's browser/profile. They validate CSS cascade and matching markup, not
Zen's native XUL rendering or real-profile compatibility.

## Release status

This checkout is a local candidate only. Automated checks cover the package and
controller behavior; they do not activate Sine, inspect a profile, or operate
Zen. See [VERIFICATION.md](verification-history.md) for the precise source, automated,
and pending live-evidence boundaries.

## Size limits (0.3.37)

`NUMERIC_EDIT_LIMITS` holds the two size boxes' limits: Folder Name Size 10 to 24 px,
Outline-Free Icon Size in Move Menus 75% to 200%. They apply only to a size typed in
the settings window: `installNumericSettingsUi` brings a typed number to the nearest limit
(`clampNumericEdit`) before Sine's change handler saves it, and still refuses text that
isn't a number. The reader (`parseNumericSetting`) still takes any number above 0, so a
size saved earlier outside the limits, or set in about:config, keeps working; the box
shows it with a note (`savedOutsideLimitsNote`) until it is changed. Why these numbers:
`tools/size_limit_shots.py` in a disposable Zen 1.25.1b. Folder names stay readable at
10 px (8 px is not) and fit the 40 px row up to 24 px (28 px crowds it and long names
are cut early). The outline-free menu icon is about 6 px at 50% and can't be recognised;
from about 70% it reads as its glyph, so the floor is 75%. At 200% it is 26 px in a 33 px
menu row; at 250% it fills the row.

A box has no edit state. On Enter, or the change event when it loses focus, the box's
number is compared with the size saved at that moment (read from the preference). Equal
(also `30` over a saved `+30`): the change is stopped before Sine sees it, so an old
out-of-limits size is never clamped by accident. Different: it is clamped and Sine saves
it. Text that isn't a number is refused as before. Escape shows the saved size again;
Enter and Escape during an input method's composition (`isComposing`, keyCode 229) are
left to it. The note shows while the box holds the saved size and that size is outside
the limits. Each box shows the parsed saved number (`+30` shows as 30). The settings UI
subscribes to both preferences: a change made elsewhere refreshes every box that doesn't
have focus (focus meaning its page has focus and the box is the page's active element: a
page Tabbed out of keeps the box as its active element). A focused box keeps its text and
only its note is updated; the comparison on Enter protects the saved size.

## Drawn choices (0.3.38)

Subfolders in the Folder Preview and Sticky Marker show each choice as a small drawing
of what it produces (the owner's Round 5 decision, card `r5-bzf-drawn`).
`installDrawnChoicesUi` adds a radio group to each of the two Sine rows and hides the
row's dropdown (`display: none`; its original display is kept in
`data-bzf-drawn-display` on the dropdown). A click, or Arrow keys, Home and End (arrows
follow the reading direction), writes the string preference; Sine's hidden dropdown
follows through `installSettingsRowsUi`. Only the chosen drawing is a Tab stop, except
while focus is inside the group: then the focused drawing keeps it until focus leaves
(`focusout`), so a choice changed elsewhere can't make two Tab stops. A change of the
setting only moves the mark; a preset colour change redraws the pictures. If drawing
throws, the group is removed and the dropdown stays. Sine rebuilding a row, or only the
dropdown inside it, gets a new group and hides the new dropdown. In forced colours (high
contrast) the Sticky markers are painted `CanvasText` (`forced-color-adjust: none`) and the
chosen outline `Highlight`. Unload removes the groups and the style sheet
(`#bzf-drawn-style`) and shows the dropdowns. Sine #790: the installer releases an
earlier copy still installed in the window (`__betterZenFoldersDrawnRelease`) and
removes a group left in a row by an older copy; `bootstrapSettingsWindow` keeps each
part's release as soon as it is installed and runs the earlier copy's cleanup, which
runs only once.

What the drawings copy, measured in a disposable Zen 1.25.1b (light and dark):
- **Folder preview** (Zen's `#zen-folder-tabs-popup` with this mod's grouped rows), drawn
  at 60% with CSS `zoom` so four fit the settings window: 250 px wide, 1 px border
  (#b9b9b9 / #555), background #f4f4f4 / #1f1f1f; search header 49 px with a 16 px icon
  at 16 px and its 1 px line (#dbdbdb / #363636); list sides 4 px; tab rows 48 px, icon
  16 px at 12 px, labels 10 px after it, second line at 70% size, weight 500, 60%
  opacity; subfolder rows 32 px with the 3 px colour bar, 8 px padding and gaps, a 6 px
  chevron and the 20 px folder icon; 14 px indent per level. The chevron line is drawn
  2 px instead of 1.5 px so it reads at 60%.
- **Sticky tab** at its real size: sidebar background #e9e9e9 / #131313; the folder row
  (40 px, 28 px folder icon at 11 px, the name at 41 px in 14 px semibold); the tab row
  (40 px, icon at 30.3 px, title at 56.3 px); the folder's 2 px line at 17 px; the line
  under the icon 14 x 2 px, 29 px below the row's top; the folded corner 11 px at 19 px,
  1 px down, with chrome.css's own outline (`STICKY_EAR_MASK`).
- **Zen's folder icon**: its own SVG paths, the open state's two transforms, the faint
  gradient, and the outline #000 / #cacbcc. Folder colours come from the preset colours
  (Media 7, Music 8, Work 1). The favicons are the README's fictional sites (Lucide
  glyphs on coloured squares).

`tests/drawn-choices.test.mjs` checks the sizes that come from this mod's chrome.css
against it, so a change there fails the test until the drawing follows. Zen's own sizes
can change with a Zen update: rerun `tools/drawn_choices_shots.py` after one and compare
each drawing with the real thing in its `compare-*.png`.

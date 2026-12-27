# Current status and remaining investigation

Current release: **0.3.57** (27 Dec 2026). The original baseline was **0.3.26**, runtime commit
`56789780f376021d276634967961252954f5eee6`. Status is alpha, with limited user
testing. Publication, source checks, native checks and user acceptance are distinct.

## 0.3.57 (27 Dec 2026)

- An ordinary click on a link to another site, inside a Glance opened from a folder tab,
  opened a new tab in the folder instead of loading in the Glance. The mod pins that page
  before Zen makes it a Glance, and Firefox sends such links from any pinned page to a new
  tab (`browsingContext.isAppTab`). The flag is now off while the page is a Glance and back
  on when the Glance is expanded. Same fault on Zen 1.26b, so not caused by a Zen update.
- Zen's own rule stays: in a full folder tab, a link to another site opens as a Glance.
- `tools/folder_links_native.py` checks it with a real click and fails on 0.3.56.
- Links that still opened in new tabs after this release came from one website. It gives its
  menu links `target="_blank"` after a failed server request, until the page is reloaded.
  The same happened in a clean Zen without mods, in a folder and outside. For a report like
  this, first ask which site it is and check whether its links carry `target="_blank"`.

## 0.3.56 (27 Dec 2026)

- A link opened from a tab in a closed folder opened the whole folder, a Glance included.
  The mod places the new tab in the folder, and Firefox opens a closed group when a tab
  is added to it (bug 1997096, also in Zen 1.26b). That step is now ignored for a link
  when the closed folder already shows the tab it came from. A tab opened in the
  background gets its own row until the folder is opened and closed again.
- `tools/folder_links_native.py` checks it with real clicks: a closed and an open folder,
  closing or expanding a Glance, and a link inside the Glance. It fails on 0.3.55.
- Found in review, not changed: Zen itself opens a closed folder once all its tabs are in
  use, so a one-tab folder can still open. The folder can open in a second synced window.
  A background tab gets no row when only a parent folder is closed.
- Checked on Zen 1.28b, which changed nothing in how links from folder tabs open.

## 0.3.55 (22 Dec 2026)

- When a split view left its folder and only one of its tabs had a pinned URL, that URL
  was lost or replaced by the page shown, because Zen unpins and pins a split as a whole.
  The split now stays pinned, the pinned URL is kept, and the other tab saves its own
  page.
- A tab dragged from its folder to the unpinned tabs stays pinned if it has a pinned URL,
  but the URL became the page shown: Zen clears it after the move. It is now given back.
- `tests/native_drag_settings_linux.py` checks both with real clicks and drags. Not checked
  in a second synced window.

## 0.3.54 (22 Dec 2026)

- Choosing a Space's Pinned in Zen's Move Tab menu for a tab in a folder left the tab
  unpinned, because a folder tab without a pinned URL leaves its folder unpinned. The menu
  choice now wins. Dragging a tab out of a folder is unchanged.
- `tests/native_drag_settings_linux.py` now moves two tabs to another Space with real
  clicks: into a folder (top and bottom), Pinned and Unpinned, from the list and a folder.

## 0.3.53 (22 Dec 2026)

- Zen 1.27 replaced a tab's Move to Folder with a Move Tab menu that lists every
  Space and its folders. Folder icons, colours and Place Moved Tabs now work in that
  menu, and Place Moved Tabs also covers Pin to Folder in the address bar. The mod's
  own Move to Space and Move Elsewhere for tabs are gone, because Zen's menu does the
  same. A folder's own Move to Folder and Move to Space are unchanged.
- Zen 1.27 opens a folder's hover list after 400 ms instead of 500 ms. A click on the
  folder + at that moment left the list's search box with the keyboard focus, so the
  address bar ignored typing. The list is now closed before the address bar opens.
- Zen 1.27 clears an old address bar filter itself (zen-browser/desktop#17259), so the
  mod's own clearing is gone. `tools/folder_plus_native.py --two-toolbars` still checks it.
- With Zen 1.27, deleting a folder with subfolders and reopening it could put a subfolder
  in the wrong place: Zen now closes the tabs one by one, and each close replaced the saved
  positions of the rest. Tabs being deleted with their folder keep the record made before
  the first one closed.
- Nested-folder undo stays: zen-browser/desktop#17152 is not merged.
- Zen 1.27b made accents and folders light blue; 1.27.1b reverted that. The mod gives the
  same folder colours as plain Zen on 1.27.1b.

## 0.3.52 (16 Dec 2026)

- Closing Tabs in Folders defaults to Follow Zen for new and existing users.
  Always Close keeps the previous ×, middle-click and Ctrl+W behaviour.
  The saved URL setting stays separate. Unpinning a URL prevents a later
  Ctrl+W from resetting the tab to the old address.
- Why: another user lost tabs because Ctrl+W removed them instead of unloading them. An
  agent recommended the new default and the owner agreed. The owner designed folder tabs
  to close in one click, and was not told that this would change for them too. In their own
  Zen the setting is Always Close.

## 0.3.51 (13 Dec 2026)

- Both undo timers, double-click renaming and the three drag waits are editable
  in milliseconds. Sine's original menus are restored on unload. The undo
  preferences still store seconds. Editing a drag wait copies the active
  preset into the three existing integer preferences before selecting Custom.

## 0.3.50 (13 Dec 2026)

- The Sticky folded corner sits 3px inside each row, clear of the folder line.
  The settings illustration matches. The click area and row layout are unchanged.

## 0.3.49 (13 Dec 2026)

- Expanding a link opened directly in Glance Bubbles now respects **New Tabs Are Pinned**
  regardless of which mod loaded first.
- The settings window keeps **Jump to section…** and **Close** in view when space allows.
  The picker follows Sine's headings. Press Tab after choosing a section
  to reach its first control. Folder Buttons and Renaming and Deleting
  now have separate headings. All 28 preference keys and defaults stay
  unchanged.
- Test with `tools/settings_native.py window unload`. The window check
  exercises every section. Unload checks that the picker is removed.

## 0.3.48 (13 Dec 2026)

- When updating Undo records, read the tab order once per folder during that
  update. Previously, closing one tab in a large folder made the next close
  stutter while the mod read the same list for every remaining tab. Each
  update still captures the current order, including split views.
- Count an existing Zen split group as one row inside a folder. An ordinary
  tab just before a split now reopens before it, and the folder + at the
  top places the new tab above a leading split. This does not recreate a
  deleted split or change the order of folders in the Space.
- An empty folder + prompt now also clears a previous Spaces or Actions
  filter. The two-toolbar check in `tools/folder_plus_native.py` starts
  with a Spaces search and then repeats the sequence with Tabs.

## 0.3.47 (13 Dec 2026)

- With two toolbars, a folder + can be clicked while the address bar is
  filtering Tabs, History or Bookmarks. Zen could keep that filter in a new
  empty prompt, so Enter on a full address did nothing. Clear that filter and
  refresh the suggestions when the folder prompt opens. Leave an existing
  draft, a chosen engine and any later filter choice alone.
- Run `tools/folder_plus_native.py --two-toolbars` to exercise a Tabs
  search followed by a real folder + click, address entry and navigation.

## 0.3.46 (13 Dec 2026)

- A quick tap on another folder's + can arrive while the first address
  prompt is closing. Wait for dismissal before opening the new prompt,
  leaving a confirmed choice or a newer prompt alone.
- Ctrl+Tab can select a hidden row while it is still zero pixels tall.
  Reveal it when the folder finishes opening if it is still selected.
- Keep the last row of a reopened folder in the list until it finishes
  closing. Clip the empty header to its remaining space when Zen removes
  it. A tab closed during expansion uses its measured full height.
  `tools/close_motion_native.py` checks the last row and its header.
- Keep the animated height on the row and its tab stack. This avoids
  updating each label and icon with every frame in a long folder. Fade
  the contents in as the row opens, leaving retained Sticky rows alone.

## 0.3.45 (12 Dec 2026)

- Zen 1.26b puts the folder drawing and title padding on the physical left
  even in right-to-left windows. In the expanded sidebar this put the
  drawing directly over the folder +. Mirror both the drawing and the
  title padding, including during rename. Mirror the closed arrow just
  once so it points left. The open arrow points down in both the sidebar
  and the grouped preview. Run `tools/folder_plus_native.py` with `--rtl`
  for the mirrored case.

## 0.3.44 (12 Dec 2026)

- Closing a tab no longer refreshes unrelated URL pins when Zen checks
  Space membership. Keep the marker on the fading row and animate the last
  visible Sticky tab and its path in a collapsed folder. The native close
  test checks the space between neighbours, opacity, hidden siblings, the
  folded branch's height, distant scroll targets and reduced motion.
- A filtered preview now steps through matching tabs with the arrow keys.
  Unrelated title changes no longer rebuild it. Move to Folder destinations
  keep one icon when Context Menu Editor is running.
- A stale middle-click delete confirmation cannot authorise deleting a
  changed set of tabs. Warn about disabled undo and split views. A split
  in a flat folder reopened as separate pages outside the folder. With a
  nested split the shortcut restored nothing.
- Check the affected pins before a direct close. A failed or interrupted
  address change now rolls back the synced copies it still owns. A new
  tab that redirects during its first save gets one more read. Manual
  captures cancel on navigation.
- Checked in disposable Linux Zen 1.26b. Exercises included two synced
  windows, a private window, deleting and reopening nested folders, drags,
  both sidebar sides, both + buttons across a reload, and 280 tabs in one
  folder with the other active mods installed. The reported persistent
  ordinary + failure did not recur in those sequences.

## 0.3.43 (12 Dec 2026)

- Expanding a Glance from the last row of a long folder could leave the
  selected tab below the visible list. Reveal it when the animation finishes
  if it is still selected in that folder. Leave split view to Zen.
- In disposable Zen 1.26b with ten mods, checked direct expansion and expansion
  after minimising to a bubble. The selected tab was visible immediately after
  its source in both cases. The folder + and ordinary + also opened the right
  tabs from a split.
- With Even Better New Tab Button 1.0.11, the native tests now also cover
  regular + reuse of a scrolled-away blank and the whole list's motion on
  returning to a distant tab after a close. See `folder_plus_native.py` and
  `close_motion_native.py` in `tools/`.

## 0.3.42: reusing an empty tab in a long folder (12 Dec 2026)

- Zen can load a folder + result into the selected empty tab. Moving that tab
  into a long folder produces no new selection event, so its row could stay
  below the visible sidebar. Reveal the moved tab after placement. If it was
  already in that folder, move it to the requested end through Zen's tab move
  handler so its saved position agrees with the row on screen.
- Opening a link in a foreground tab from the last tab in a long folder could
  put the result just below the visible area. Reserve the row during the native
  opening animation as for the folder +. Checked with Ctrl+Shift+click.
- In disposable Zen 1.26b with the same ten mods as below, tested both placement
  options with an empty tab in the destination folder, in another folder and
  outside folders. All six results and the following ordinary + tabs were visible.
  This does not establish the cause of the reported regular + lockup.

## 0.3.41: scrolling folders and folder controls (12 Dec 2026)

- Zen's address bar now loads directly through its parent controller. Match the
  confirmed folder request using its history options, so the tab starts in its
  folder. Reserve its height before Zen scrolls it into view. On 0.3.40 the tab
  opened outside the folder and could end up entirely below the visible area.
- A closing folder row now clips its paint to the remaining gap as it fades.
  The Linux test samples both neighbours, including at the bottom scroll limit.
- Reset the native vertical offset while showing the folder-end drop line.
  When reopening a folder, keep Zen's accessibility update for visible Sticky tabs.
- Tested with real clicks and keys in disposable Zen 1.26b, including the six
  catalogue mods together with Even Better New Tab Button, SuperPins, Search
  Engine Select and Zen Site Appearance Toggle. The folder + also passed on
  1.25.1b. We could not reproduce a separate report of the regular + remaining
  unresponsive until switching tabs.

## 0.3.40: a folder made with two windows open is no longer marked; Close and Unload work on a tab just moved into a folder (11 Dec 2026)

- **The cause of finding 5** (0.3.38 and 0.3.39): Zen 1.25's window sync mirrors a move
  made in window 1 into window 2 from `ZenWindowSync.sys.mjs`: `#syncItemPosition` pins
  window 2's copy with `gBrowser.pinTab`, then `#moveItemToMatchOriginal` calls window 2's
  `gBrowser.zenHandleTabMove`. Window 2's movement handler (`FolderPinLifecycle.begin`,
  through the `zenHandleTabMove` origin hook) saw a natively pinned root tab with no record
  and took it for an explicit pin; with no saved address it reported "Moved explicit pin
  has no saved baseline" and marked the tab in every window. Proven in disposable Zen
  1.25.1b: the call stack of each such move runs through ZenWindowSync (same file in 1.25b
  and 1.25.1b).
- **The fix**: in `begin`, only where the old code would fail (a native pin, no record and
  no valid saved address), a move whose call stack includes `ZenWindowSync.sys.mjs`
  (adapter `isSyncMirror`) is not counted as a pin choice: no record, no error, no mark.
  Window 2's copy is then left as window 1's is, and as a new folder tab is in one window.
  The stack is read only in that rare case, so ordinary moves cost nothing extra. A user's
  own move is unchanged (still refused and marked), and so is a mirrored move of a tab
  with a saved address (still kept URL-pinned). If Zen renames the file, the check stops
  matching and the 0.3.39 behaviour (and its way out, Keep URL Unpinned) returns.
- **Close and Unload on a tab with no record yet** (found while testing the above,
  pre-existing): with two windows open, a tab moved into a folder (new or existing) gets an
  "ordinary" record in the window where it was moved, but Zen's copy in the other window
  gets none until the next start-up pass. On that copy the Unload shortcut and Zen's
  pinned-tab close (×) button (`onCloseTabShortcut`) refused it (`unknown-intent`) until Keep
  URL Unpinned or Pin URL was chosen. Ctrl+W (`cmd_close`) and a middle-click on the row
  already worked: the mod's own close handlers take those first and don't consult this policy.
  In one window, a tab that existed for a moment is recorded "ordinary" when it moves (checked
  native, new and existing folder); only a tab put into a folder before Zen gives it an id
  (the test harness's `folder_tab`) has no record there.
  **The fix**: `FolderPinPolicy.blocked` lets Close and Unload through on a *missing*
  record while no copy holds a URL pin (`canKeepUnpinned`, the rule Keep URL Unpinned uses).
  Both act the same for either choice (`removeTabs`, `explicitUnloadTabs`) and write no
  record or saved address. If another window's copy holds a URL pin this copy missed (a
  failed best-effort Pin URL write), they still wait: closing that copy would let Reopen
  Closed Tab bring it back with the current page as its address (Codex review of b7e577b,
  reproduced in a disposable Zen with the write failure injected). Before the first-run pass the
  feature is off (`inactive`), so no unconverted tab is affected. A malformed record and an
  uncertain mark still block them in this policy: one is unreadable data the start-up alert
  reports, the other a failed rollback. (Ctrl+W and a row middle-click don't go through the
  policy, so they close such a tab as before.) Edit, Use Current Page and Reset still wait for a choice.
  The refusal came from the first design's blanket rule (no command on a tab of unknown
  intent; `folder-pin-policy` "unknown states cause no mutations"), not a Close-specific risk.
- **Tests**: `tests/synced-windows.test.mjs`, three cases through the real `zenHandleTabMove`
  hook and the real `isSyncMirror` (a stand-in named `ZenWindowSync.sys.mjs` on the stack):
  the mirrored move (fails on 0.3.39 with that error), the user's own move, and a mirrored
  move with a saved address. Native `madefolder` and `reloaded` now expect no error and no
  mark (both fail on 0.3.39); `reloaded` sets a mark by hand to keep checking the way out.
  Missing record: `folder-pin-policy` (Close and Unload work, Edit/Use Current Page/Reset
  wait; a malformed record, a mark, or another copy's URL pin still blocks them; fails on
  the first 0.3.40 build, 4227a29); native `freshclose` (fails on 4227a29: Unload and the
  pinned-tab × button refused in window 2) and `madefolder` now expects Close and Unload unblocked.

## 0.3.39: Pin URL choices in every synced window (released 10 Dec 2026)

- **The bug** (pre-existing since 0.3.19, noted under 0.3.36): the mod's list of synced
  windows (`browserSynchronizedWindows`) required `__SSi`, which Zen 1.25 windows don't
  have, so it only ever held the current window. Proven in a disposable Zen 1.25.1b with
  two synced windows (`tools/windows_native.py`, run on 0.3.38):
  - **Real:** Pin URL or Unpin URL was saved on the clicked window's copy of the tab only.
    The other window showed no pin before the name, kept treating the tab the old way,
    and a later choice there disagreed with the first. A restart settled it: in the case
    tested (window 1 pinned, window 2 not), both copies held window 1's choice after it.
  - **Real, never fired:** the "conflicting choice" check compared a copy with itself.
  - **Real, constructed:** the folder-id check before the mod rebuilds a folder searched
    this window only, so an id used only in another synced window counted as free. (Zen
    would then skip creating that folder there, since an item with the id exists.) The
    test makes such an id with Zen's sync briefly off; how often it happens in normal
    use is not known.
  - **Not real:** the cleanup of a duplicated tab's state. The other window's copy of a
    duplicate never carries the source's saved address, Sticky value or undo note (Zen
    builds it from a blank tab). It only lacked the duplicate's "ordinary tab" record.
  - **Not affected:** a new window opened after a Pin URL keeps the choice (Zen copies the
    tab's saved values into it), and the saved address itself (Zen writes it in every
    window).
- **The fix**: the list now follows Zen 1.25's own `ZenWindowSync` (`#browserWindows`,
  `#runOnAllWindows`): this window, then `BrowserWindowTracker.orderedWindows` that
  `SessionStore.getWindowId` knows, not closed or closing (`_zenClosingWindow`), not
  private or unsynced (`privateWindowOrDisabled`), with the same `gZenWindowSync`. This
  window must pass the same checks first; `zen.window-sync.enabled` plays no part (Zen's
  setter ignores it too). A tab's copies are the elements with its id in those windows'
  documents, found as Zen's `setPinnedInitialState` finds them (`getItemFromWindow`).
  Anything missing or throwing: this window only, as on 0.3.38.
- **How a choice is written (simplified after three reviews)**: no cross-window
  transaction. Zen's setter writes the saved address in every window, as on 0.3.38. The
  mod writes the Pin URL choice to this window's copy with 0.3.38's own verification,
  rollback and uncertain mark (this tab only), then to the other copies best effort: a
  copy that can't be found or written keeps its old choice. That is a disagreement, a
  normal, recoverable state. Only an explicit Pin URL or Unpin URL (or Keep URL Unpinned)
  writes the other copies; moving a tab, undo, duplicate clean-up and the start-up pass
  write this window's copy only, as on 0.3.38, so a move never erases another copy's
  choice. A blank page (`about:blank`) or an empty address is never captured as a new
  pinned URL; an address saved before 0.3.39 is re-applied as it is (moves and undo).
- **Disagreeing copies** (left by 0.3.38, or a copy not written): on that tab only, Edit
  Pinned URL, Use Current Page and Reset wait; Close and Unload don't. One explicit Pin URL
  or Unpin URL (menu or the pin before the name) writes the choice to every copy, when
  each copy sits in a regular folder and holds a readable record. The start-up pass never
  overwrites them (a record holds no time, so no window can tell which choice is newer),
  counts them apart from malformed records and raises no alert. A malformed record keeps
  the old treatment (alert, commands blocked). A missing record is filled from another
  copy only when every copy sits in a regular folder. A duplicate's copy in another window
  gets its "ordinary" record from that window's start-up pass or Keep URL Unpinned.
- **Old, partly addressed**: a folder made while two windows are open is marked uncertain by
  the other window's copy of the mod ("Moved explicit pin has no saved baseline": its
  movement handler sees the tab Zen moved as a natively pinned root tab, so an explicit pin
  with no saved address), and no copy has a record. Seen on 0.3.38 too. Close, Unload,
  Edit, Use Current Page and Reset on that tab refuse until a restart. The way out added
  here: the Pinned URL menu adds **Keep URL Unpinned** on a tab with no record or an
  uncertain mark whose copies all say "ordinary" or nothing (each in a regular folder),
  also after the mod loads again. It records "ordinary" on every copy, saves no address
  and clears the mark; then Pin URL works as usual. Pin URL is offered beside it while
  this copy has no record and shows a real page (it pins every copy with that address and
  clears the mark); on a copy holding only Zen's `about:blank` placeholder it stays greyed
  out. In one window a new folder tab has no record until a restart either (0.3.38 greys
  out Pin URL there); it now offers both. The cause (the movement handler in the other window) is
  left for a later round: it should tell Zen's mirrored move apart from a user's pin.
- **Also left (nit, pre-existing)**: two windows' origin hooks wrap the same shared Zen
  service; unloading the first window before the second can leave an inert wrapper that
  forwards to native code (Codex, third check). One shared wrapper with per-window
  registrations would fix it.
- **Tests**: `tests/synced-windows.test.mjs` (which windows count, every fallback, the
  sync pref ignored, copies found by id, best-effort writes, a failed local write, the
  0.3.38 mark, a disagreement not blocking Close/Unload, the made-folder way out, the
  duplicate cleanup, the folder-id check); `folder-pin-intent` (best-effort copies, this
  copy's own rollback, internal writes stay local); Keep URL Unpinned (`folder-pin-menu`,
  `synced-windows`), the blank-address guard; the activation conflict rule; two-window
  fakes moved from `__SSi` to `BrowserWindowTracker`/`getWindowId`. Native:
  `tools/windows_native.py`, 17 cases (18 since 0.3.40, with `freshclose`) (intent, newwindow, conflict, later, syncoff, restart,
  duplicate, folderid, private, reload, closing, unlisted, besteffort, madefolder, madepin,
  reloaded, moved).
- **History**: 9972944 (first build) settled old mismatches at start-up (dropped: it
  erased a later choice); 6526b4b and 82a69a5 made every URL-pin write an all-or-nothing
  transaction across windows (verify, write, roll back, mark), which three reviews kept
  finding gaps in; the simplified build replaces it with the best-effort rule above.
  Codex's final review of that build: a move wrote other copies (erasing a pin made
  there), the way out could save `about:blank`, and a reload took the way out away; fixed
  by keeping internal writes local, Keep URL Unpinned, and the blank-address guard.
  Codex's last check: the guard also refused an `about:blank` pin saved before 0.3.39 when
  the tab moved, blocking it; fixed by checking only newly captured addresses (coordinator).
- Nested undo (0.3.36) doesn't use this list and is unchanged.

## 0.3.38: two settings drawn as pictures (released 9 Dec 2026)

- **Subfolders in the Folder Preview and Sticky Marker are drawn** (owner's Round 5
  answer, "Draw both settings' choices"). Each choice is a small drawing of what it
  produces, clicked to choose it: four drawings of the folder Weekend's preview at 60%
  (All Open, First Level Open, All Closed, Not Shown) and two drawings of the Sticky tab
  Weekly plan in the closed Work folder at real size (Line Under the Icon, Folded
  Corner). The chosen one has the accent outline, a tint, a tick and a bold name, in
  light and dark. Arrow keys, Home and End move and choose; each group is one Tab stop;
  each choice is a named radio button with its description as a tooltip.
- **Real-looking and checked against the real thing**: the drawings copy the real
  preview's and sidebar's measurements in Zen 1.25.1b, Zen's own folder icon and the
  README's fictional sites, and follow the preset colours. `tools/drawn_choices_shots.py`
  photographs each drawing next to the real preview or Sticky tab. Details:
  reference-guide.md, Drawn choices.
- **Safe**: Sine's dropdown stays on the page, hidden, and comes back if drawing fails
  or the mod unloads; a second load replaces the first copy's control (Sine #790).
  Proven with real clicks and keys by `tools/drawn_choices_native.py` (14 steps).
- **Review fixes** (Codex review of de4bc7c): in forced colours (Windows high contrast)
  the Sticky markers are painted in the system text colour, so both drawings keep their
  marker, and the chosen outline in the highlight colour. A choice changed elsewhere while
  focus is inside a group leaves the Tab stop on the focused choice until focus leaves,
  so Tab still leaves in one step. Sine replacing only the dropdown in a row hides the new
  dropdown (and shows it again on unload). A duplicate load (Sine #790) leaves nothing
  watching after the final cleanup: the installer releases an earlier copy in the same
  window, and the settings window's cleanup keeps each part's release as soon as it is
  installed and runs once. A choice change only moves the mark; the pictures are redrawn
  only for a preset colour change. Drawing only when the dialog opens was not done
  (more risk than gain). Unit tests 1,539 (5 new; on de4bc7c, 4 of them and the extended
  duplicate-load test fail); native 14 of 14.
- **Re-check fixes** (Codex re-check of 41e3e6b): when Sine replaces the dropdown in a
  row, the rebuilt group puts keyboard focus back on the choice that had it. If the first
  drawing fails part-way, the installer releases everything it started (observer,
  subscriptions, style sheet) before passing the error on, so nothing of that copy keeps
  watching the page. Two tests added to existing ones (both fail on 41e3e6b); unit tests
  1,540; native 14 of 14.
- No setting, preference name or stored value changes.

## 0.3.37: size limits and the first-run question's name (released 9 Dec 2026)

- **Size limits for new edits** (owner's Round 4 answer): Folder Name Size takes 10 to
  24 px and Outline-Free Icon Size in Move to Folder 75% to 200% in the settings window;
  a typed number outside is brought to the nearest limit. A size saved earlier outside
  them keeps working until it is changed, with a note under its box. The icon floor is
  75%, not the 50% first suggested: at 50% the icon is about 6 px and unrecognisable.
  Details and evidence: reference-guide.md, Size limits.
- **Review fixes** (two Codex rounds on round5/bzf): a box saves only a number different
  from the size saved at that moment, so Enter or leaving a box that holds the saved
  size never turns an old 30 px into 24 (typing 31 saves 24). Escape shows the saved
  size; an input method's own Enter and Escape are left alone. A size changed in
  about:config shows in every box without focus (also one whose page lost focus). A
  saved `+30` or `30.` shows as 30. Proven with real keys by `tools/size_limit_native.py`
  (12 steps; 268a568 fails 8).
- **The first-run question** (and its follow-up alert and the unavailable notice) is
  titled Pinned URLs in Folders, the setting's name. Its button reads Enable Pinned URLs
  in Folders, or Turn Off Startup Reset and Enable when Zen's startup reset is on.
- Not in this version: the multi-window helper (`__SSi`) noted under 0.3.36 (fixed in 0.3.39).

## 0.3.36: undo brings subfolders back (released 8 Dec 2026)

- **Ctrl+Shift+T brings a deleted folder back with its subfolders**, built on 0.3.35.
  Firefox records a deleted folder as one closed group with every tab of the subtree,
  each tab filed under its direct folder. On undo it rebuilds only the outer group and
  reopens the subfolder tabs loose and unloaded, so the mod never saw them.
- **What 0.3.36 writes.** It never writes to Firefox's closed record and doesn't
  change how Firefox records a delete. At delete time, next to each tab's folder note
  (as in 0.3.35), it writes a deletion token, `<nonce>:<index>`, one nonce per
  deletion, in its own session key (`betterZenFolders.deletion.v1`, so 0.3.35 reads
  the notes unchanged). Firefox copies a tab's custom values when it records the tab,
  so its closed record carries the token next to the note.
  On undo, while Firefox builds the restored group (`TabGroupCreate`), it reads a copy
  of Firefox's closed record for that group with the public
  `SessionStore.getClosedTabGroups` (Firefox forgets the record only after this step).
  It reads open and closed windows' records: SessionStore clones both before returning
  them, so this only reads. After the rebuild it refreshes the adopted tabs' notes and
  saved folder membership, as any restored folder tab's, and removes the tokens of the
  tabs it matched (only those: another undo's tokens are left alone). Each synced window records its own
  copy of a deleted folder under the same id (each with its own deletion's tokens),
  so every record with that id is tried and exactly one must match; the first build
  of this revision took only a lone record and failed `menu2` for that reason.
- **Which tabs it takes (`nestedRestoreMatch`).** Exactly the tabs Firefox's record
  lists, no guessing:
  - every recorded tab carries this deletion's token (each index once), a note and a
    page;
  - each record entry pairs with exactly one tab opened in the same step: the same
    token, the same note and the same page (`SessionStore.getTabState`);
  - no other tab in this window carries a recorded token (a tab of this deletion
    reopened on its own earlier keeps its token, but Firefox took it out of the record;
    other windows are left out: Zen's sync keeps copies of the same tabs there, and
    they can't be moved by this step anyway);
  - no other tab opened in the step has a note naming the folder or the page of a
    recorded tab: it could be a recorded tab that lost its values while a copy took
    them (Codex's substitution cases; a tab that lost both values is covered by a
    unit test, the native `substitute` case removes only the token), a separate
    restore in the same call, or another undo of the same folder;
  - no other undo of the same folder is under way in any window: every native group
    undo registers its original folder id in a map all windows share
    (`browserUndoRegistry`), from the moment its group appears until it settles, and
    a second registration of the id marks both; no other native (not folder) group
    has that id in any open window, when the group appears or when the step runs;
    and every other record seen when it appeared is still there (counted, since
    synced windows' copies can be identical);
  - the recorded tabs filed under the group are exactly the group's own tabs, and each
    subfolder tab's note places it below the group, at its recorded direct folder.
  All or none: anything else (a recorded tab without a note, no matching record or two
  matching, a loaded, grouped, split or duplicate tab, a live subfolder, disagreeing
  notes) leaves every subfolder tab loose and builds no subfolder, as in 0.3.35. If
  the mod unloads while it builds the subfolders, every folder the step built is
  removed (they are registered for removal before the step checks for an unload).
- Why this design, and what was tried before (the 0.3.34 collector override, held
  after three Codex rounds; the v3 first draft, which took every tab opened in the
  step): `NESTED-UNDO-OPTIONS.md`.
- **Limits.** If the folder's last kept tab sat in a subfolder, Ctrl+Shift+T reopens
  nothing (Firefox asks for the subfolder's group, which it never recorded); the
  question then names History › Recently Closed Tabs, which brings the tree back. If
  every kept tab sits in a subfolder, Firefox files none under the folder and builds
  no group: Ctrl+Shift+T and the menu bring nothing back, Recently Closed lists the
  tabs one by one, and reopening one puts it back in its subfolder (per-tab restore,
  also 0.3.35; `allsub`). The question says so. With other synced windows open, Zen's
  sync clears Firefox's last-closed group and leaves echo copies: Ctrl+Shift+T
  reopened one tab with two windows and none of the folder's with three, and the first
  Outer entry reopened the tree with two windows and nothing with three (`sync2`,
  `menu2`, `three`; 0.3.35 the same). The question promises no step there. Deleting
  the other window's copy (`redelete`: it showed `Outer{A,Sub{}}` plus an empty `Deep`)
  closed every tab of the folder in the first window; a later Ctrl+Shift+T brought
  all five back with their subfolders, Sub after E (0.3.35: the same tabs, loose).
  Split views inside: Ctrl+Shift+T brings back nothing, as on 0.3.35.
- **Startup and leftovers.** A tab left loose by a refused step keeps its 0.3.35 note
  and its token (no record carries that token any more, and closing the tab clears
  it). Restarting doesn't move it (`startup`, 0.3.35 the same).
- **Corrected: 0.3.35 after a restart.** Earlier notes said 0.3.35 also rebuilds the
  tree when the undo comes after a restart. That came from a downgrade check that never
  ran 0.3.35 (a restart reused the profile without re-staging the mod). True 0.3.35
  leaves the subfolder tabs loose then, both for its own deletion (`restart --main`, a
  fresh profile) and for one made by 0.3.36 (`removal`, `roundtrip`, with the running
  build read from inside Zen: 0.3.36, 0.3.35, 0.3.36).
- **"Leave page?" tabs no longer break the restore** (carried over from 0.3.34): when
  notes disagree only about a folder's look or place, the snapshot most tabs carry
  wins and every tab keeps its own path. Needed here because a subfolder tab's note
  holds an older copy of the outer folder's neighbours.
- Native checks: `tools/nested_undo_native.py`. It compares Firefox's records with
  `main`'s field by field, apart from the mod's own custom values (including Codex's
  re-entrant listener and read-only results), and runs Codex's cases (`separate`,
  `separate-token`, `nonote`, `substitute`), two undos of the same id in one call
  (`twoundo`), re-delete in one window (`redelete1`), restart after undo (`startup`)
  and 0.3.36 → 0.3.35 → 0.3.36 in one profile (`roundtrip`). A restart into another
  package re-stages it and clears the startup cache; the case logs the build running
  in the window.
- **Two undos of the same id in one call** (`twoundo`, two synced windows, each undoing
  its own record; the test first forgets the empty echo records, on which Firefox's
  `undoCloseTabGroup` throws with or without the mod): both versions end with each tab
  twice, as each window's record holds its own copies. 0.3.35 leaves every subfolder
  tab loose. The 3bcd986 build rebuilt one of the two trees and left empty Sub and Deep
  shells in the first window (0.3.35: empty Outer shells only); since revision 4 a
  second undo of the same folder makes both steps fall back to 0.3.35's result.
- **Left as it was (pre-existing since 0.3.19; fixed in 0.3.39):** `browserSynchronizedWindows`
  requires `__SSi`, which Zen 1.25 windows don't have, so it only ever returns the
  current window. The saved address of a folder tab is not affected: it goes through
  Zen's `gZenWindowSync.setPinnedInitialState`, which writes it in every synced
  window. Read from the code, not tested: with two or more synced windows, what the
  helper misses is the other windows' copies for Folder URL Pins' own intent records
  (Pin URL or Unpin URL is recorded on this window's tab only), its "conflicting
  choice" check, the cleanup of a duplicated tab's state, and the folder-id check
  when the mod rebuilds a folder (only this window is searched for an id in use).
  Fixing it means switching on multi-window code that hasn't run on Zen 1.25, which
  needs its own tests.

## 0.3.35: one control per feature (released 8 Dec 2026)

- Built on 0.3.33 from `main`, without 0.3.34: Ctrl+Shift+T and the delete question
  behave exactly as in 0.3.33. The subfolder undo (0.3.34) is being redesigned on
  `bzf/nested-undo-v2` and will ship as 0.3.36 or later.

- **Settings window rebuilt** for the owner's Round 4 brief: merged settings
  (What Can Be Sticky, Middle-Click a Folder Name, Double-Click a Folder Name to
  Rename It, Pinned URLs in Folders, Drag Wait Times), plain names, and Preset
  Colours drawn as clickable swatches (`installPresetColoursUi`) instead of a
  switch plus eight text rows. Record Drag Diagnostics left the window; it is the
  about:config pref `better-zen-folders.drag-diagnostics-enabled`.
- **Migration** (`migrateLegacySettings`, reference-guide.md) decides from the
  old prefs only, because Sine writes dropdown defaults when it builds the
  settings page. It never writes the old prefs (the preset colours moved to
  `preset-colour-N`), reads each one exactly as 0.3.33 did, and carries each group
  over once: a group is listed as finished only after its value is saved, a failed
  write is retried at the next start, and no write replaces a new setting that holds
  a choice of its own. Known limit: changes made in 0.3.33 after a
  downgrade don't carry over. Native checks: `tools/settings_native.py migrate
  downgrade failwrite`.
- **Custom choices** are built from the number actually stored (remembered in
  `better-zen-folders.custom-choices` after a preset is picked); Drag Wait Times
  offers Custom only while the about:config waits match no preset. Native check:
  `tools/settings_native.py dropdowns unload`.
- Review fixes (two Codex rounds, on branch `round4/bzf`): the above, a
  late colour-picker answer from a rebuilt row is dropped, unload restores only a row
  display that is still exactly its own, the runtime never writes the drag ms prefs,
  and `development/tools/zenshot.py` holds a fixed per-display lock
  (`/tmp/zenshot-display-<n>.lock`).
- **Conditions on first open**: Sine evaluates `conditions` before it appends a
  row, so the mod applies them itself (`installSettingsRowsUi`).
- **Ionicons in Move to Folder** get the same frozen paint as Lucide. On Zen
  1.25.1b the menu kept Ionicons' colour even without it (checked by eye, with and
  without the folder outline), so this only matters on builds that lose it.
- The user README was rewritten: features first, each folder preview kind shown.

## 0.3.33: owner's Round 3 choices (released 7 Dec 2026)

- **Undo with subfolders (r2-7) was taken out before release.** Ctrl+Shift+T
  behaves exactly as in 0.3.32, and the delete question still warns that a
  folder with subfolders can't come back as it was. The attempt is parked on
  branch `bzf/nested-undo-wip`; see `nested-folder-undo-wip.md` for the open
  findings.
- **The delete question reads like Zen's own dialogs** (d-b3): title "Delete
  Folder?" and one paragraph, as in Zen's Delete Space dialog. It was already
  Zen's own dialog box (same font, spacing, buttons, radius and colours, checked
  side by side in light and dark). Cancel stays the default button.
- **Sticky line in the right-click menu** (r2-1): Sticky Tab and Sticky Folder
  show the icon with a dotted line when not Sticky and a solid line in the
  folder's colour when Sticky, with no tick, so the words line up. Screen
  readers still get a checked/unchecked check menu item.

## 0.3.32: owner's Round 2 choices (released 7 Dec 2026)

- **Long right-to-left folder names show their start.** Zen lays the folder
  label out left to right, so a long Hebrew name lost its first words and got
  its ellipsis on the wrong side. The label now uses `unicode-bidi: plaintext`
  (direction from its own first letters), stays aligned to the interface's
  start side, clips at its content box (the icon sits in the label's padding,
  where right-to-left overflow used to paint over it) and has an ellipsis on
  either side. English names are unchanged.
- **Light folder outline in dark mode** for folders with a chosen colour:
  `light-dark(#000000, color-mix(in srgb, var(--zen-colors-primary) 15%, #ebebeb))`,
  Zen's own dark folder stroke and the same value Zen Icons 0.3.0 writes, so
  a coloured folder looks the same with or without Zen Icons. Near-black colours stay visible,
  expanded and collapsed. Light mode is unchanged.
- **Ask Before Deleting a Folder** (new, on by default,
  `better-zen-folders.middle-click-delete-confirm`): a folder-header
  middle-click asks Delete Folder / Cancel first (Zen's in-window dialog box,
  Cancel is the default so Enter and Escape cancel, one at a time). Nothing is
  deleted if the mod unloads, the folder is gone or middle-click deletion is
  turned off meanwhile, and unloading closes the open question. The question
  warns when Reopen Closed Tab can't restore the folder: an empty folder, only
  new tabs without a page, or subfolders (see reference-guide "Deleting and
  undoing a folder").
- Settings labels: "Re-collapse" is now "Re-Collapse" (Title Case everywhere).
- Checked in disposable Zen 1.25.1b with real mouse and keys (xdotool): the
  question, Cancel, Delete Folder, setting off (deletes at once, live), and
  Ctrl+Shift+T restoring a flat folder and a leaf subfolder identically
  (place, id, name, colour, icon, collapsed state, tab order, URLs, Sticky);
  a folder with a subfolder is not restored as it was (Firefox/Zen limitation,
  recorded).
- After Codex's review (same version): Enter and Escape cancel, a real click on
  Delete Folder deletes, unloading the mod closes the open question and keeps
  the folder, turning middle-click deletion off while it is open keeps the
  folder, an empty folder and a new-tab-only folder get the "can't bring it
  back" text and are indeed not restored, a mixed folder comes back with only
  its page, and a subfolder followed by an outer tab reopens the outer folder
  with the subfolder lost. All in disposable Zen 1.25.1b with real input.

## 0.3.31: fixes from an independent review (released 7 Dec 2026)

- **macOS submenu icons.** On macOS, a popup with a checkbox gutter gives every
  row a hidden checkmark `::before`. After a Sticky item was ticked, reopening the
  menu mistook it for another mod's icon and dropped the Move to Folder / Pinned
  URL icons. Hidden (`visibility: hidden|collapse`, `display: none`) pseudo-elements
  are now ignored; a visible external `::before` still wins. New unit test.
- **First-run question and README** now say exactly what changes: only folder tabs
  without a recorded Pin URL choice start ordinary; Zen's startup-reset setting is
  global, so top-level pins in every Space also stop returning to their address at
  startup (they keep it); turning the feature off later leaves that setting as it is.
- **Colour panel dividers** moved to a square `::after`, so they no longer taper
  where the rounded button outline clips them.
- **Docs:** placement is "by default", Reset follows the neutral-colour setting,
  the drag list needs a one-tab move in the same window and Space, the minus button
  shows only where Zen offers it, Folded Corner's hover target, and both URL-pin
  badges hide in the icon-only sidebar (new test covers collapsed/expanded and the
  top-level badge). Install links to the root Installation steps.
- Script version header added (the skill asks for one).

## 0.3.30: polish pass on Zen 1.25.1b (released 7 Dec 2026)

- **Sticky menu command lines up.** The 12px Sticky glyph took the place of a 16px
  menu icon, so an unticked **Sticky Tab** / **Sticky Folder** label sat 4px left
  of every other label. The glyph is now centred in an icon-sized slot (16px, or
  Context Menu Icons' size). The ticked state keeps its deliberate tick + glyph.
- **Folder Colour panel.** Its dividers were a `border-top` on rounded buttons, so
  their ends curled; they are now straight 1px lines. The **Reset to Default** icon
  never painted (Zen's arrow SVG strokes with `context-fill`, which a CSS mask
  can't resolve), leaving an empty, mis-sized slot; it is now drawn as an image
  with context properties, in the same slot width as the Custom Colour circle.
- **Collapsed sidebar.** URL-pin badges pushed folder tabs' favicons off centre
  when the sidebar was collapsed to icons; the badge now hides there (the
  Pinned URL menu still works).
- **First-run Folder URL Pins question** reworded in plain language (same
  buttons, same default, same behaviour).
- Clearer descriptions for six settings; "BZF Menu Command Icons" is now "Icons on
  This Mod's Menu Commands" (same preference).
- Tests: two Space-colour rendering tests modelled a Zen Icons folder without its
  inline black outline and failed after 0.3.29; the fixture now matches what Zen
  Icons writes. With Playwright installed the full suite passes (1,373 pass, 0
  fail, 6 expected skips); 16 Python checks pass.
- Checked in disposable Zen 1.25.1b (Linux, Xvfb, real window), alone and with
  all repository mods: colours with and without Zen Icons (including Lucide inner
  icons and Reset), Sticky, nested collapse, folder menus, second Space and second
  window, Sine disable/re-enable and a second module load, double-click rename
  with Hebrew text, + button with a typed address, Ctrl+W and Reopen Closed Tab,
  middle-click delete, empty-folder deletion, related-tab placement, collapsed
  and right-hand sidebar, dark mode. Not proven: the drag destination list (a real
  XTEST drag on Xvfb fires `dragstart` but Gecko never starts a drag session), Little
  Zen windows, Windows geometry.

## 0.3.29: folder colour reaches the icon; submenu icons

- **Folder icon colour without Zen Icons.** Sine loads `chrome.css` as a user
  sheet, and Zen (1.23.2b onwards, still in 1.25b) declares
  `--zen-folder-stroke`, `--zen-folder-front-bgcolor` and
  `--zen-folder-behind-bgcolor` on every `zen-folder` in its author sheet, so the
  coloured-folder rule (stroke only, not `!important`) never applied. Only Zen
  Icons, which writes these variables inline, coloured the icon. The rule now
  paints the whole shape as Zen Icons does (colour fill, black outline) with
  `!important`, and stands back when the folder already has inline paint.
- **Submenu icons.** `setBzfCommandIcon` gave `<menu>` items `menuitem-iconic`,
  which leaves a submenu's icon slot hidden (Move to Folder in the folder menu),
  and treated the native submenu arrow (`menupopup > menu::after`) as another
  mod's icon, so Pinned URL kept an empty slot. Submenus now get `menu-iconic`
  and only `::before` is checked for them.
- Checked in disposable Zen 1.25b (Linux) profiles, with and without Zen Icons
  and with Use Space Colour off. Unit regressions fail on 0.3.28.
- The drag and colour diagnostics' build stamp still said 0.3.27, so two
  version-match tests failed on 0.3.28; both stamps now say 0.3.29.

## 0.3.28: one-time URL-pin unavailable notice

The "Folder URL Pins are not available" notice used to appear in every popup
window. Popups (no toolbar) now never show it, and elsewhere it shows once:
the pref `better-zen-folders.url-pins-unavailable-notice-shown` records that it
was seen. Node checks pass (1,345 run, 988 pass, 0 fail; 357 rendering checks
skipped because Playwright is not installed here). A disposable Zen 1.24.1b
confirmed a popup window reports `toolbar.visible` false while an ordinary
window reports true.

## Unpublished candidate 0.3.27 (runtime performance)

Not published, not installed in an everyday profile, not user-accepted. It targets
lag with several hundred tabs without changing any behaviour contract. Tab-strip
observers ignore title-text and own-decoration records, restore metadata
re-serialises only retitled tabs, Sticky no longer re-projects on every keystroke
and reads layout once per pass, and unchanged colour/label values are not
rewritten. Inventory, costs and what remains: [PERFORMANCE.md](PERFORMANCE.md).

### Native verification (disposable profiles, 2026-11-07)

Synthetic headless runs of fresh disposable profiles: Zen **1.24.1b**, Gecko
159.0.1, build 20261106124806, with the repository's frozen Sine loader. The same
harness and probes ran against main's 0.3.26 for comparison. Probes and how to run
them are described in TESTING.md (`perf-observers.js`, `checklist.js`, restart pair).

**Regression found and repaired.** Native comparison showed that a URL pin made
from the tab menu left the tab's restore record at `urlPin.explicit: false` (0.3.26
had it current within the same task). The menu command's full pass runs before the
asynchronous intent write, and the badge that used to trigger the next pass is an
owned decoration the 0.3.27 observers now ignore. The restore synchronizer now
re-serialises that tab on the intent store's `BetterZenFoldersUrlPinChanged`
notification (a tab-local pass, no full pass). A unit regression was added; it fails
on the unrepaired runtime. The pin itself survived a restart in both versions, so
the stale record was found as a metadata mismatch, not as a lost pin.

Results on the final candidate (all checks programmatic, not physical input):

| Checklist item | Result |
| --- | --- |
| 1. Title churn, ~300 tabs | Pass. 309 Gecko `_setTabLabel` retitles, 320 real page retitles and 8 reloads: zero Sticky, colour, icon, folder-button, unload, URL-pin and full restore passes (0.3.26: one of each per retitle, 309-320, except timer-coalesced Sticky at 7-155). Only per-tab restore passes run. BZF time about 50 ms per scenario versus about 2,100-2,500 ms for 0.3.26. A structural control still reached every reconciler. |
| 2. Typing in a page | Pass. 40 keys through `nsITextInputProcessor` reached the page and chrome saw 40 keypresses; zero Sticky passes (0.3.26: 40). |
| 3. Underline centring | Pass for default and custom-icon folders, LTR and RTL, after collapse/expand and selection changes (within 0.1 px). See the open item below for Zen Icons' folder-shape switch. |
| 4. Folder decorations | Pass for new, nested-moved, renamed and later-created folders and for folders restored after restart: `+`, unload hiding/showing, colour and native icon repair. |
| 5. Restore metadata | Pass. Folder renames reach records; Undo Close Tab keeps folder and neighbours for a regular tab and folder, slot and renamed label for a synthetic RSS live-folder tab; a tab moved between folders keeps placement and colour after restart. |
| 6. URL-pin and root badges | Pass for pin, unpin (API and real badge click), move, Undo Close Tab, root pin/unpin and move into a folder. A menu URL pin survives restart. |
| 7. Sine disable/re-enable | Pass. No leftover classes, attributes or custom properties; all nine observers disconnected; listener counts return to the same values across two cycles; decorations and colour return. |

The existing native folder-plus probes also pass on 1.24.1b: seven cases with URL
pins, without URL pins and with Zen Icons 0.3.0-rc.4, plus the simple baseline and
six Settings-homepage cases. No console error or warning came from the mod (capture
control confirmed). Final runtime: Node suite 1,373 pass, 0 fail, 3 expected skips
(historical screenshot and two opt-in installed-Zen checks); 16 Python checks pass.

Pre-existing, unchanged by 0.3.27 (identical in 0.3.26):

- With Zen Icons, hiding a custom-icon folder's shape (outline-free icon) leaves the
  underline about 7.6 px off-centre until the next Sticky pass (collapse/expand
  corrects it). It persisted at least 1.5 s.
- Any structural change still runs every reconciler once; native Zen also rewrote
  ~280 artificially retitled tab labels after a folder creation in this session.

Still manual-only or unproven:

- A Firefox Profiler trace of an everyday-sized session, and perceived smoothness.
- Drag chooser re-evaluation while scrolling during a native drag session.
- Physical mouse and keyboard input, the real tab-rename editor UI and the Sine
  Settings toggle UI (the probes call the same native and Sine functions directly).
- Everyday-profile acceptance, other sidebar mods, and live RSS/GitHub providers.

## Recent completed repairs

- 0.3.26: folder-plus creation starts in its target folder and applies Top/Bottom
  before the first rendered frame. Native confirmation, cancellation, request
  replacement, teardown and error handling remain separately tested.
- 0.3.25: Sine Settings mod-homepage `window.open` follows the Settings tab's
  immediate folder. Live provisional `skipLoad` opens are distinguished from restore.
- 0.3.24: external monochrome SVG controls receive local Gecko context paint on
  dark and light themes. This includes folder plus and relevant preview, move and
  drag images; multicolour artwork and explicit folder colours remain intact.
- 0.3.23: iconless-folder activity dots default off without overwriting saved choices.
- 0.3.22: stale activity dots clear and rows animate when selection leaves collapsed
  folders. Visible projected descendants drive the artwork, not stale native membership.
- Earlier fixes include related-link/Glance placement, unloaded-tab drag admission,
  ancestor drag destinations with optional colour coding, separate folder URL-pin
  intent, grouped previews, folder moves, settings organisation and palette editing.

## Recorded proof for 0.3.26

The original developer run passed **1,373 JavaScript checks**, zero failures and
one unavailable historical-screenshot skip, plus **16 Python package checks**.
Native boundary verification used fresh synthetic Zen **1.23.4b / Gecko 158.0.1**,
build **20261020090730**, source stamp
`541ee55196395ee8082862b83c84c90ab41d9f6d`.

The prior package exposes the new tab in the regular area at TabOpen and for two
sampled frames. The repaired package has folder membership at TabOpen and correct
order/collapse state in every sampled frame across seven creation cases. These
cover root/nested folders, Top/Bottom, collapsed state, both URL-pin defaults,
unrelated background opens and stock Sine reload. They passed with Folders alone,
with Zen Icons 0.3.0-rc.4, and with folder URL-pin separation disabled. The earlier
Settings-homepage regression also passed. Review found two lifecycle/error issues;
regressions were added and the reviewer confirmed their repair.

Those native commands were invoked programmatically, not by physical mouse input.
They do not establish everyday-profile acceptance, every possible creation route,
or compatibility with later Zen versions. Requalify the affected native source
when it changes; do not update identity hashes merely to silence a failing check.

## Still open or not exhaustively accepted

1. **Possible persistent custom-colour darkening / swatch mismatch.** Several
   revisions improved this and exercised gradient-ID isolation and paint. User
   reports were not conclusively closed across themes/configurations. The collective
   colour change caused by native window focus is intentionally excluded from the
   bug list; leave Zen's focus effect alone. Reproduce and compare matching rendered
   artwork before claiming any remaining colour discrepancy fixed.
2. **Intermittent startup/rename crash or loader attachment anomaly.** Previous
   synthetic rename comparisons did not reproduce the reported xul.dll crash.
   Negative reproduction is not a repair or attribution. Preserve Sine-only
   compatibility; isolate versions, startup order and synthetic inputs if revisiting.
3. **Perceived pinned/regular spacing.** Source/isolated measurements and artwork
   sizing informed prior fixes. The user still perceived a difference. Do not claim
   that source measurements settle the appearance in every live configuration.
4. **Drag chooser usability.** The user regarded an earlier iteration as roughly
   95% satisfactory; later fixes improved unloaded-tab initiation and intermediate
   ancestor choices. Final everyday-profile acceptance is limited. Distinguish
   native drag admission, source restoration, chooser eligibility and delay when
   diagnosing; multi-reason diagnostics are intentional.
5. **Broader persistence, recovery and compatibility acceptance.** Several concrete
   recovery defects were repaired and tested; an exhaustive final user checklist
   has not been returned. Do not mark the whole mod finalised. Compatibility with
   arbitrary sidebar mods remains unproven.

The folder preview's anchor beside the reported example was later accepted as
working. The default marker and reorganised settings were also liked; they are
not outstanding defects merely because older historical notes asked for checks.

## Separate projects and deferred scope

**Better Pins** owns the proposed independent URL pinning plus upper/lower tab-zone
redesign and folders in either zone. Its feasibility experiments are not shipped
folder-mod features. Keep folder-specific pin/navigation/close/recovery fixes here.
Do not delay the folder release for the larger redesign or silently introduce it.

**Tall-folder sidebar scrolling** concerns external split-scrolling rules. Expanding a
tall folder made ordinary tabs inaccessible; collapse restored them. The supported
CSS mechanism can drive the regular-tab viewport to zero height while content
remains present. Early attribution was inferential; later separate native and
temporary everyday-window evidence superseded that limitation. See the
[tall-folder investigation recovery summary](../tall-folder-sidebar/README.md) and its
public SuperPins repair links. This is not a fixed Better Zen Folders bug, and
shared scrolling must not be added here as its workaround.

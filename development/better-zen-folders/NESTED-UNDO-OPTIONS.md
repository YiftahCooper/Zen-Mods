# Nested-folder undo: options after the third review (8 Dec 2026)

Goal: Ctrl+Shift+T brings a deleted folder back with its subfolders. Hard rule: never lose,
duplicate or wrongly move a tab; when unsure, the result is `main`'s.

**What `main` really does** (probe on Zen 1.25.1b, `main` package, one window): deleting
`Outer{A,Sub{B,Deep{C},D},E}` records **one** closed group, `Outer:5`, holding all five tabs.
Each tab's state names its *direct* folder (`B → Sub`). The mod's folder notes, written just
before the delete, hold every tab's full path. On undo, Firefox recreates group `Outer` with
A and E and the mod turns it back into a folder; B, C and D come back as **unloaded loose
pinned tabs**. The mod never looks at them: its per-tab restore runs on `SSTabRestoring`,
which an unloaded tab doesn't send until it's opened. So nothing is wrong with the record:
the tabs are all there, with their notes. Only the restore step ignores them.

| | A. Flatten, then delete | B. Edit the record afterwards | C. Restore-side adoption (recommended) | D. Wrap `undoCloseTabGroup` | E. Ship without |
|---|---|---|---|---|---|
| How | Before deleting, move subfolder tabs into the outer folder, so Firefox files them under its id. | Rewrite the saved record's group ids after the delete. | When the mod rebuilds a restored group, it also takes the loose tabs created **in the same step** whose note names that folder, and rebuilds their subfolders from the notes. Delete-time recording is untouched. (Revision 1. Revision 2, below, adds a deletion token next to each note and matches the tabs against Firefox's record.) | Like C, but get the created tabs from a wrapper around Firefox's public `SessionStore.undoCloseTabGroup`; also redirect a "not found" Ctrl+Shift+T to the record that holds the tabs. | Keep `main`; the question says subfolder tabs come back loose. |
| Can't handle | Deletes that don't pass the mod: Zen's own menu, keyboard, window-sync copies. A "Leave page?" Stay after the moves. | No API exists: closed records are private; `getClosedTabGroups` returns copies; `setWindowState` replaces and reloads the whole window. | Ctrl+Shift+T when the folder's **last** tab sits in a subfolder: Firefox points at the subfolder and restores nothing (as `main`; History › Recently Closed works). Other limits as `main`: several synced windows, blank tabs, split views, live folders. | Same limits as C except the last-tab case. | Everything. |
| User risk | Sidebar reshuffles in every synced window before the delete; Zen sync and the mod's note sync rewrite the moved tabs' notes (revision 1 saw this); emptied subfolders add extra Recently Closed entries; a failure between move and delete leaves the folder flattened. | Not viable. | Subfolder tabs show loose for a moment before they move (same as A and E today). A failure rolls back to `main`'s result. Wrong move only if an unrelated tab, created in the same synchronous step, carries a note naming the same folder id (Codex then showed a separate restore in the same call can; revision 2 closes this). | Process-wide wrapper again: double load, unload and other callers need the same care Codex found hard for the collector, for one edge case. | Users lose subfolders on undo (today's behaviour). |
| Proof | Revision 1 already failed; would need cancel/Stay, sync peers, split, URL pins, failure halfway. | — | Unit tests for the choice of tabs (all-or-nothing). Native: ordinary undo, subfolder deleted alone, restart before undo, private window, 2–3 synced windows and the menu, double load, a bad note (whole tree stays `main`). Codex's three scenarios: nothing at delete time is touched, so the records must equal `main`'s byte for byte (compared natively), and a re-delete after undo must work. | As C plus re-entrant calls, unload while wrapped, two copies wrapping. | None needed. |
| Size | Large | — | Small (about 60 lines plus tests; the collector override is removed) | Medium | None |

**Recommendation: C.** It uses only the mod's own notes, written at delete time, and writes
nothing into Firefox's records. (Revision 1 fixed the tabs it takes by the synchronous step
that opened them; Codex showed that still guesses. Revision 2 below matches them against
Firefox's own record, read-only.)
D can be added later only if the last-tab case matters enough; A and B are out. If C fails
its proof, ship E.

## Result: C built and proven (0.3.36, `bzf/nested-undo-v3`, on 0.3.35)

### Revision 5 (after Codex held `dd426d2`): an undo still under way

- **An undo under way is seen from every window.** Every native group undo registers
  its original folder id in one map that every window's copy of the mod shares
  (`browserUndoRegistry`), from the moment its group appears (before the id changes)
  until it settles, rolled back or not. A second undo of the same id marks both, and a
  marked undo builds no subfolders. `dd426d2` checked only for other groups with the
  id, which an undo already under way no longer has (it gives its group a temporary
  id), so a second window could build Sub meanwhile. Unit tests fail on `dd426d2`.
- **Records are counted.** Two synced windows' copies can be identical, so the check
  that no other record vanished counts copies instead of comparing a set (unit test
  failing on `dd426d2`).
- **Wording.** With a blank tab directly in the folder and the kept tabs in a
  subfolder, the question said "All its tabs are in subfolders". It now says "All the
  tabs Zen keeps are in subfolders" then, and the README says "all the tabs Zen kept".

### Revision 4 (after Codex held `3bcd986`): fall back when anything is unusual

- **Two undos of the same folder build nothing.** The step falls back to 0.3.35's
  result when another native group with the folder's id is open in any window (when
  the group appears or when the step runs), when another record seen when it appeared
  has gone, or when another tab opened in the step names the folder. The exception
  for another record's own tabs is gone. `3bcd986` rebuilt one tree and left empty Sub
  and Deep shells in the first window (`twoundo`). Unit tests fail on `3bcd986`.
- **A copy can't stand in for a tab that lost both values.** Any other tab opened in
  the step with the page of a recorded tab stops it (unit test failing on `3bcd986`;
  native `substitute` removes only the token, so the lost note is covered by the unit
  test alone).
- **An unload mid-build leaves no empty folders.** Folders a path built are registered
  for rollback before the cancellation check (unit test failing on `3bcd986`).
- README: "the last tab Zen kept", matching the delete question.

### Revision 3 (after Codex held `8411f55`)

- **A copy can't stand in for a recorded tab.** Each record entry now pairs with one
  tab by token, note and page; no other tab in the window may carry a recorded token;
  and any other tab opened in the step whose note names the folder must be another
  record's own tab (two undos of one id), or the step stops. Codex's substitution case
  (a copy with B's page, note and token while B lost its token) moves nothing, in a unit
  test that fails on `8411f55` and natively (`substitute`). A separate restore in the
  same call with a note naming the folder now stops the step too (`separate`).
- **Two undos don't interfere.** Only the matched record's tabs lose their tokens (unit
  test failing on `8411f55`; natively `twoundo`, see `RELEASE-HISTORY.md`).
- **Closed windows** are read too: SessionStore clones their data before returning it
  (the earlier reason for skipping them was wrong).
- **The downgrade checks now run 0.3.35.** The harness re-stages the package on a
  restart and logs the running build. True 0.3.35 leaves the subfolder tabs loose after
  a restart; revision 2's "0.3.35 also rebuilds the tree" was wrong.

### Revision 2 (after Codex held `af1660a`): the step knows its tabs

The first build took every tab opened in the same synchronous step whose note named the
folder. Codex showed natively that this guesses: a separate restore in the same JavaScript
call was adopted, and a recorded tab without a note was skipped while the others moved.
The step now knows which tabs belong to this undo:
- **At delete time** each tab gets a deletion token, `<nonce>:<index>` (one nonce per
  deletion), in its own session key next to the note. Firefox copies it into its closed
  record with the note. The mod never writes to that record.
- **On undo** the mod reads copies of Firefox's closed records for the group
  (`SessionStore.getClosedTabGroups`, public; Firefox forgets the record only after the
  group's tabs exist; each synced window keeps its own copy, so exactly one must match). It adopts only if the record's tabs, the tabs carrying this
  deletion's token and the group's own tabs match exactly, every note included.
  Otherwise nothing moves. Tabs without the token are ignored (revision 3: a tab
  whose note names the folder without the token stops the step).
- After the step the tokens are removed. The adopted tabs' notes and saved folder
  membership are refreshed, as for any restored folder tab.

Native, Zen 1.25.1b, real keys and clicks (`.backup-scratch/nested-undo-native/v4-*`):
- **Codex's cases.** `separate`: a loose tab restored separately in the same call with B's note
  stays loose, and the tree comes back. `separate-token`: the same tab also carrying B's token
  stops the step, with `main`'s result. `nonote`: Firefox recorded five tabs and B's note is
  missing, so nothing moves (`main`'s result).
- **New.** `redelete1`: delete, Ctrl+Shift+T, delete again, Ctrl+Shift+T in one window: the
  tree comes back both times, each tab once, with no tokens left. `startup`: the tree survives a
  restart after undo; tabs left loose by a refused step stay loose after a restart (as on
  0.3.35). `roundtrip`: deleted on 0.3.36, undone on 0.3.35 after a restart, back on 0.3.36,
  deleted and undone again (revision 3 found this never ran 0.3.35; see above). `allsub`: every tab in a subfolder, so nothing comes back
  as a folder (also on 0.3.35); the question now says so.
- The earlier cases were run again: see `RELEASE-HISTORY.md`.

### Revision 1 (`af1660a`)

Native, Zen 1.25.1b, `tools/nested_undo_native.py`, real keys and clicks:
- **Whole tree back**: ordinary undo through the question, deleting a subfolder, restart
  before undo, "Leave page?" (Stay changes nothing), private window, the Recently Closed
  menu in one and two windows, a second copy of the mod loaded; Sticky and Pinned URL
  state unchanged.
- **Codex's scenarios**: Firefox's records equal 0.3.35's field for field (`records-plain`),
  also with a listener calling `getTabState` during the delete and another script's
  `TabState.collect` returning read-only results for C and E (`records-reentrant`), and in
  both of two synced windows (`records-sync`; only the number of empty echo records varies,
  with 0.3.35 too). Nothing is claimed or wrapped, so nothing can outlive a delete.
  (Revision 2 adds the token key to each tab's custom values, which Firefox copies into
  the record; the comparison covers every other field.)
- **No worse than 0.3.35** (same result on both): a bad note, last tab in a subfolder
  (Ctrl+Shift+T nothing; Recently Closed brings the tree back), three windows, re-delete,
  repeated Ctrl+Shift+T, split views (nothing comes back), a live folder inside (outer
  folder back, other tabs loose), the mod unloaded or removed, flat folders and native
  groups.
- **Limit found**: with other synced windows, the first Recently Closed entry sometimes
  reopens nothing (empty echo copies, also on 0.3.35). The question and README therefore
  promise no single step there.

## Text fixes in the same round

- README recovery wording: the multi-window advice is for **synced** windows only; plain-Zen
  claims are narrowed to what the committed probes show.
- `RELEASE-HISTORY.md`: the `__SSi` note is corrected (the saved address goes through Zen's
  `setPinnedInitialState`, which writes it across synced windows; the helper misses peer
  intent records, conflict checks, duplicate cleanup and folder-id checks).

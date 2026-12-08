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
| How | Before deleting, move subfolder tabs into the outer folder, so Firefox files them under its id. | Rewrite the saved record's group ids after the delete. | When the mod rebuilds a restored group, it also takes the loose tabs created **in the same step** whose note names that folder, and rebuilds their subfolders from the notes. Delete-time recording is untouched. | Like C, but get the created tabs from a wrapper around Firefox's public `SessionStore.undoCloseTabGroup`; also redirect a "not found" Ctrl+Shift+T to the record that holds the tabs. | Keep `main`; the question says subfolder tabs come back loose. |
| Can't handle | Deletes that don't pass the mod: Zen's own menu, keyboard, window-sync copies. A "Leave page?" Stay after the moves. | No API exists: closed records are private; `getClosedTabGroups` returns copies; `setWindowState` replaces and reloads the whole window. | Ctrl+Shift+T when the folder's **last** tab sits in a subfolder: Firefox points at the subfolder and restores nothing (as `main`; History › Recently Closed works). Other limits as `main`: several synced windows, blank tabs, split views, live folders. | Same limits as C except the last-tab case. | Everything. |
| User risk | Sidebar reshuffles in every synced window before the delete; Zen sync and the mod's note sync rewrite the moved tabs' notes (revision 1 saw this); emptied subfolders add extra Recently Closed entries; a failure between move and delete leaves the folder flattened. | Not viable. | Subfolder tabs show loose for a moment before they move (same as A and E today). A failure rolls back to `main`'s result. Wrong move only if an unrelated tab, created in the same synchronous step, carries a note naming the same folder id: only tabs from the same closed record can. | Process-wide wrapper again: double load, unload and other callers need the same care Codex found hard for the collector, for one edge case. | Users lose subfolders on undo (today's behaviour). |
| Proof | Revision 1 already failed; would need cancel/Stay, sync peers, split, URL pins, failure halfway. | — | Unit tests for the choice of tabs (all-or-nothing). Native: ordinary undo, subfolder deleted alone, restart before undo, private window, 2–3 synced windows and the menu, double load, a bad note (whole tree stays `main`). Codex's three scenarios: nothing at delete time is touched, so the records must equal `main`'s byte for byte (compared natively), and a re-delete after undo must work. | As C plus re-entrant calls, unload while wrapped, two copies wrapping. | None needed. |
| Size | Large | — | Small (about 60 lines plus tests; the collector override is removed) | Medium | None |

**Recommendation: C.** It uses only the mod's own notes, written at delete time, and touches
nothing in Firefox. The tabs it takes are fixed by one synchronous Firefox step (the tabs
opened in the same task as the restored group, before any other script can run), not by
guessing from Firefox's pointers, which is where the earlier restore-side attempt failed.
D can be added later only if the last-tab case matters enough; A and B are out. If C fails
its proof, ship E.

## Result: C built and proven (0.3.36, `bzf/nested-undo-v3`, on 0.3.35)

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
- `CURRENT-STATUS.md`: the `__SSi` note is corrected (the saved address goes through Zen's
  `setPinnedInitialState`, which writes it across synced windows; the helper misses peer
  intent records, conflict checks, duplicate cleanup and folder-id checks).

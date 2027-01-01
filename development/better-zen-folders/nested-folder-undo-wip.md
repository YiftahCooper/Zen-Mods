# Nested-folder undo: parked work (December 2026)

> **Replaced on 8 December 2026.** Undo with subfolders was built another way and released
> in 0.3.36: see [the design](NESTED-UNDO-OPTIONS.md). This note is the record of the first
> attempt. Its branch `bzf/nested-undo-wip` no longer exists.

**Goal (owner's Round 3 choice r2-7):** Ctrl+Shift+T brings back a deleted folder
together with its subfolders. Today Firefox saves the folder as one closed group,
but each closed tab names only its direct folder. So Zen either reopens the outer
folder with the subfolders' tabs loose, or does nothing (see the reference guide,
"Deleting and undoing a folder").

**Status:** built over four rounds on `round3/bzf`. After three Codex reviews it
was still not reliable, and in the last version it could lose tabs. It was taken
out of 0.3.33 before release. The delete question and README keep the honest
warning: a folder with subfolders can't come back as it was.

**The code** is on the branch `bzf/nested-undo-wip` at `ae74dbd`:
`planNestedFolderUndo`, `clearDanglingClosedGroupPointer`, the batch adoption in
`FolderRestoreManager`, and `tests/nested-folder-undo.test.mjs`. That commit's
reference guide describes the design.

**Evidence** is Codex's probes and logs. They are local scratch on the
development machine, not in git, so they may be gone:
- review of `b0bc7a0`: findings only, in the Round 3 report;
- review of `ed281fe`: `.backup-scratch/bzf-rereview.mRx1Vw/`;
- review of `ae74dbd`: `.backup-scratch/bzf-final-review.Kmu6zA/`.

## Open findings

The last review's findings are still open. Earlier fixes may have reopened
earlier findings, so recheck them all before resuming.

### Review of `ae74dbd`: still open
1. **Two restored tabs were discarded after their undo records were consumed.**
   The rollback check saw a folder with the same id in another window, judged
   that the reopen had failed, and removed the tabs it had just created.
   Evidence: `duplicate-id.py` and `.log`.
2. **The mod cleared another window's pointer.** Clearing a dangling
   "last closed group" pointer acted on the window the tab came from. That
   changed what Firefox reopened compared with `main`. Evidence: `native.py`
   and `.log`.
3. **The mod took over a group Zen could still reopen.** When the pointer named
   a closed subfolder group that Zen could still reopen (a subfolder-id
   collision), the mod reopened the outer folder instead. A saved group that
   takes precedence in Zen's undo is overridden the same way. Evidence:
   `pointer-collision.py` and `.log`, and `focused.log`.
4. **Rollback removed an unrelated tab.** It removed every tab that appeared
   during a partial reopen, including one opened by something else at the same
   time. Evidence: `focused.log`.
5. **Reload recovery dropped the rest of a batch.** After an unload with one
   loose tab closed, the remaining tabs were dropped. Evidence: `focused.log`.

### Review of `ed281fe`: addressed in `ae74dbd`
1. Recently Closed Tabs left a stale pointer that swallowed the next undo.
2. History → Reopen Closed Tab reopened a folder one tab at a time.
3. A reused id in another window broke the History command.
4. Recently Closed adopted an identical older pending tab.
5. A tab that finished loading fell out of the batch.
6. The shortcut took over plain native groups.
7. A partial reopen duplicated tabs, a reload lost the batch, and errors were
   ignored.

### Review of `b0bc7a0`: addressed in `ed281fe`
1. A folder whose tabs were all in subfolders came back as loose tabs.
2. A stale pointer swallowed the next undo.
3. A tab closed after the folder broke the one-step folder undo.
4. The companion scan adopted unrelated pending tabs, and one conflicting record
   left every companion loose.
5. The README overstated the testing.

## Lesson for a next attempt

Each fix added a heuristic about SessionStore's private state (pointers,
closed-group ids, window lookups), and each heuristic had a new edge case. A
reliable version probably needs one of these instead:
- a Zen/Firefox change that saves nested groups in the closed-group data;
- the mod saving its own complete folder snapshot at delete time, and restoring
  only from that snapshot, never inferring from SessionStore's pointers.

Prove it natively with two windows, private windows, the History menu and
Recently Closed Tabs from the start.

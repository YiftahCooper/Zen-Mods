# Better Pins: performance and refactor audit (2026-11-07)

Scope: a read-only audit of `<workspace>\Better Pins` (local development copy) and
`git\Zen-Mods\development\better-pins` (published development copy). I ran no builds, browsers, Marionette sessions or
native tests. Line references point to `src/` unless stated otherwise. The bundle `scripts/better-pins.uc.mjs` is the
`src/` files joined together. I rebuilt it in memory and its SHA-256 (`0d849c8d…`) matches the file on disk, the frozen
`artifacts/review-0.1.0-candidate.4` and `evidence/public-handoff.json`. All findings come from reading the code. None
was measured or reproduced natively.

**Verdict.** The core idea is sound, and transaction safety is careful, even excessive. Runtime cost was never designed
for a profile with about 296 tabs. Two patterns grow with the number of tabs and fire during ordinary browsing:

- Every first restore of a lazy tab re-inserts every saved root in the window.
- Every DOM change in the tab strip, including tab-title text, runs a full rescan and forces synchronous layout.

Reading the code also suggests a latent bug: native reorders that Better Pins did not save can be reverted. All recorded
evidence predates the installed browser: Zen 1.23.2b / Gecko 157 and BZF 0.3.19, against an installed Zen 1.24.1b
(build 20261106124806, Gecko 159.0.1) and BZF 0.3.26 at the current published source. A broad refactor is not worth
doing now (§5). A small, targeted performance bundle is worth doing only if and when the user wants to trial Better Pins
in a large profile.

## 1. Runtime cost design review

Counts used below: N = stored tabs in the window (~296), P = URL-pinned tabs (~72 if adopted), R = root items
(tabs, folders and split groups), S = Spaces, W = synchronised windows.

| # | Cost | Evidence | Trigger frequency | Scales with | Severity |
|---|---|---|---|---|---|
| R1 | Projection re-inserts **every saved root in every Space**. `place()` calls `insertBefore` with no "already in place" check, and the lookup is O(R²) (`saved.map(id=>nodes.find(...))` plus `ordered.includes`). | `zones.mjs:26-29`, `47-62` (52-53, 57) | Every `SSTabRestored`, which fires on the first activation of any lazy tab and on eager restores at startup (`zones.mjs:44-45`) | R per call, R² for the lookup | **High** (likely; unmeasured) |
| R2 | A Presentation MutationObserver watches `gBrowser.tabContainer` with `subtree:true, childList:true` and triggers a full `refresh()`. Tab labels are text children, so title changes in any tab count as childList mutations. Refresh coalesces only per microtask, so each separate task triggers its own rescan. | `presentation.mjs:30-32`, `41` | Page loads, title churn, R1 re-inserts, its own button inserts (`:57`) | — | **High** |
| R3 | `refresh()` walks every stored tab (classify, SessionStore read, JSON.parse, setAttribute). For each URL-pinned tab it calls `policy.blocked()` → `getCommandBlockReason` → `mirrors()`. That enumerates windows and runs `allStoredTabs.find(id)` for each window. It then rescans every `zen-folder`. | `presentation.mjs:45-70`; `pin-engine.mjs:620-629`, `908-912`, `791-799`, `18-38` | Each R2 refresh | N + P·W·N (≈21k comparisons per window at P=72). Zen caches `allStoredTabs` (`ZenSpaceManager.mjs:3420`), so there is no querySelectorAll per call. | Medium |
| R4 | Forced synchronous layout. `refresh()` calls `zones.layout()` and then `controls.refresh()`, which writes styles, calls `getComputedStyle` and `getBoundingClientRect` for each Space, then runs `zones.layout()` again. `layout()` reads the arrowscrollbox rect and writes custom properties for each Space. That is a read/write interleave inside a microtask that a DOM mutation has already dirtied. | `presentation.mjs:72-73`; `controls.mjs:38-63`; `zones.mjs:118-150` | Each R2 refresh, ResizeObserver, pref changes | Up to ~2–3 reflows per Space per refresh, each over the whole sidebar (N tabs) | **High** with R2 |
| R5 | Dragging the divider calls `setIntPref` on every `pointermove`. The `better-pins.` pref-branch observer then runs `controls.refresh()` (R4), and `set()` runs `layout()` again. | `zones.mjs:128`, `136`; `controls.mjs:30-32` | Only during a divider drag | S | Medium (local) |
| R6 | The terminology MutationObserver watches the **whole chrome document** (`documentElement`, subtree). It runs `document.querySelectorAll` on every mutation batch anywhere: URL bar, popups, tabs. | `terminology.mjs:14` | Constant | Size of the chrome DOM (grows with N) | Low–Medium |
| R7 | Zone dragover reads `getBoundingClientRect` on every root in the pane, roughly 3 reads per root, then writes the marker style. | `presentation.mjs:133-141`; `controls.mjs:4` | Every dragover of a supported drag | R | Low (drag only) |
| R8 | Startup adoption runs `getIntentTargets()` (mirrors, O(W·N)) for each supported tab, which totals O(N²·W). It also **rewrites** the independent baseline of every URL-pinned tab in every mirror, even when nothing changed. | `controller.mjs:102-115`, `157-160` | Each window open | N² and P·W SessionStore writes | Medium (one-off) |
| R9 | `Zones.save()` snapshots all Spaces and writes the window value with a readback in every synchronised window. Peers then run `project()` (R1). | `zones.mjs:68-94` | Explicit moves only | W·R | Low |
| R10 | Several maps are never pruned when a Space is deleted: `dividers`, `controls.buttons` and `collapsers` (keyed by the Space or collapsible), and `coordinator.uncertain` (IDs, shared across windows). | `zones.mjs:20`; `controls.mjs:7`; `pin-engine.mjs:756-759` | — | Spaces created over the session | Low |

Timers: none. The `setTimer`-based grace class is never instantiated (§2). Session writes are event-driven, except for
R8. The settings-page observer (`settings.mjs:8`) runs only in about:preferences.

**Better Zen Folders (BZF) interaction.**

- **BZF reacts to every mutation Better Pins causes.** BZF 0.3.26 installs at least three subtree MutationObservers on
  `tabContainer` and two on `documentElement` (`better-zen-folders.uc.mjs:1988, 2070, 2292, 4284, 4435`). Every R1
  re-insert and every R2-triggered button insert also runs BZF's reconcile passes. The two mods amplify each other.
- **Ownership coupling crosses the mod boundary.** Better Pins suspends BZF's `FolderPinRuntime` by constructor name and
  wraps its `enable` (`controller.mjs:26-58`). It also publishes itself as `__betterZenFoldersFolderPins`
  (`controller.mjs:100`). BZF 0.3.26 calls `.origins.placeCreatedTab` and `.origins` on that object
  (`better-zen-folders.uc.mjs:167, 905, 11470`), and both copies share the lock map
  `Symbol.for("better-zen-folders.url-pin-coordinator.v1")` (`pin-engine.mjs:758`). Two divergent copies of the same
  engine are therefore an implicit API. Better Pins was proven only against BZF 0.3.19.
- **Methods are wrapped twice or more.** `gZenFolders.createFolder` is wrapped twice inside Better Pins alone
  (`pin-engine.mjs:457`, `controls.mjs:10`), and BZF managers wrap many of the same `gBrowser` and `gZenFolders`
  methods. The restore logic leaves inert passthrough wrappers when the order is wrong. That is safe, but the chains
  only ever grow.
- **Better Pins captures drags before BZF sees them.** Its window-level capture `dragover`/`drop` with
  `stopImmediatePropagation` (`presentation.mjs:34-36`, `133-146`) takes every supported same-Space root drag before
  BZF's drag guard and folder-end-drop handlers run. Drops into a folder fall back to native handling (`:126-127`). Drops
  just below an expanded folder become root moves. That interaction with BZF is untested.
- **SuperPins: no dependency, untested overlap.** The repository contains no reference to SuperPins: `grep` for
  `superpins` or `ad97bb70` finds nothing outside scratch. So the premise that Better Pins "builds on SuperPins" is not
  supported by the code. Both mods restyle `.zen-workspace-pinned-tabs-section`: Better Pins forces
  `height`/`flex`/`overflow` with `!important` (`chrome.css:1-18`), and SuperPins sets `max-height: unset !important`
  and has a scrolling-repair script (`SuperPins-Contribution\SuperPins\chrome.css:145-149`). That combination has never
  been tested.

## 2. Dead code, baggage and size

**Size.**

| Area | Size | Notes |
|---|---|---|
| `src/` | 105 KB, 8 files | `pin-engine.mjs` is 56 KB / 1,112 lines (53%). Better Pins' own code is about 49 KB, written in a very dense style: lines up to 1,604 characters (`settings.mjs:2` embeds a stylesheet) and a 607-character consent string (`controller.mjs:82`). |
| Bundle | 107 KB | |
| Model tests | 74 KB, 16 files, 96 `test()` calls | Handoff records 107 executed tests. |
| Native harness | 102 KB, 23 files | |
| `tests/fixtures/companions.zip` | 2.53 MB | |
| `evidence/` | 411 KB local / 246 KB published | |
| `artifacts/` | 931 KB | Sine runtime 301 KB, 4 candidate ZIPs, 4 unpacked packages |
| `private-local/` | 37 MB | Gitignored. Contains a manual-review profile *with session data*; not opened. |

Non-code material is roughly 30× the source.

**Dead in this runtime (proved by reading).**

- **`'root'` branches.** `classifyInDocument` returns only `unsupported`, `essential`, `regular-folder` or `live`
  (`pin-engine.mjs:773-781`), because the "root scope broadened" adaptation classifies roots as `regular-folder`.
  Every `=== 'root'` branch is therefore unreachable: `pin-engine.mjs:216, 250-252, 280, 376, 422-425, 447-452,
  480-487`. The tail of `onCloseTabShortcut` (`1065-1075`) is also unreachable: any non-folder target returns at
  `1058-1059`.
- **Adapter methods overridden by the controller.** `setRootPlacement` (`885-889`) is replaced by a no-op at
  `controller.mjs:155`. `resetToBaseline` and `nativeReset` (`964-972`, `753`) are replaced at `controller.mjs:146-153`.
- **Never used by `src`.** `FolderPinUnpinGrace` (`153-202`) is never instantiated; only `engine-grace.test.mjs` uses
  it, and the adapters lack `setTimer`. Also unused: `classifyIntentTarget` (`785-790`), the `flushTab` option (`943`),
  origin `'legacy'` (`146`), and the `FOLDER_PIN_INTENT_KEY` import in `controller.mjs:2`.
- **Event `ZenWorkspaceChanged`** (`zones.mjs:45`, `153`). It does not occur anywhere in the installed Zen 1.24.1b
  `omni.ja` files, which only use `ZenWorkspacesUIUpdate` and `ZenWorkspaceDataChanged`. On the current browser the
  listener never fires. Whether 1.23.2b dispatched it is unknown, and no test references it.
- **Not dead, despite looking unused:** `FolderPinOriginHooks.placeCreatedTab`, `.origins`, `.adapters` and `.store`.
  BZF calls them across the mod boundary (see §1), so keep them.

**Stale artifacts.**

- `artifacts/review-package/` is an unlabeled unpacked candidate 1 (bundle hash `725bc3a1…` equals candidate.1 in
  `delivery.json`).
- `artifacts/delivery.json` and `delivery-candidate.2.json` (local only) point to non-existent paths
  (`artifacts/final-1790616918173`, `artifacts/native/…`, `review-profile-preparation.json`) and contain absolute local
  paths.
- `evidence/settings-candidate-3-*.png` (local only) is superseded by candidate 4.
- `scripts/prepare-harness.mjs`, `import-pin-engine.mjs` and `import-engine-tests.mjs` are historical. They read a
  sibling BZF `.worktrees` path. The docs already label them historical.
- `VERIFICATION.md` "Proof limits" still says "nothing was published", which a later section of the same file
  contradicts.

## 3. Quality issues and latent bugs

1. **Projection can revert native order (Medium–High; by reading, not observed).**
   - The saved zone map changes only on explicit Better Pins moves (`zones.mjs:108`) and on folder creation
     (`controls.mjs:21`). It does not change on `TabMove`, keyboard moves (`moveTabForward` and similar), BZF placement,
     extension `moveTabTo`, or tabs leaving a folder.
   - The next `SSTabRestored` (R1) puts saved roots back into their saved order, ahead of every unsaved root
     (`zones.mjs:52-58`).
   - In daily use this means clicking any unloaded tab could make earlier native reorders jump back.
   - The lifecycle-audit and zones tests check only the ordering semantics, not this sequence.
2. **Evidence is out of date for the installed runtime (High for any readiness claim).**
   - The 91 native checks and the 0.3.19 BZF fixture predate both the installed Zen 1.24.1b / Gecko 159.0.1 and BZF
     0.3.26.
   - A presence probe of `omni.ja` found every other Zen hook name Better Pins wraps: `resetPinnedTab`,
     `setPinnedTabState`, `_createFolderNode`, `closeAllUnpinnedTabs`, `zenFolderActions` and others. Presence does not
     prove the same semantics.
3. **Divider drag rewrites a pref at pointer rate** (R5). The pref observer also re-enters layout while dragging.
4. **Keyboard divider steps use the wrong Space's ratio.** `this.ratio` is one field shared by all Spaces
   (`zones.mjs:130`, `142`), so keyboard steps start from whichever Space was laid out last. Low.
5. **A narrow race can throw in `controls.refresh()`.** With the upper button in the bottom position,
   `anchor.before(button)` throws if a Space exists before `layout()` has created its divider (`controls.mjs:54-55`).
   This can happen only from the pref-observer path. Low.
6. **The folder-menu target can go stale.** `folderContext` is captured on every `contextmenu` and never cleared
   (`presentation.mjs:27`, `87`). Low.
7. **Modal prompts on window open.** "Not Now" stores nothing, so every new window or restart asks again
   (`controller.mjs:79-84`). An activation failure shows a modal alert in every window (`controller.mjs:198`). This is
   UX that touches policy; it is reported only, not decided.
8. **Uncertain state has no recovery path.** Once a tab ID is marked uncertain, it is blocked for the rest of the
   session with no recovery action (`pin-engine.mjs:627`). This is by design, but the only UI is a status line.
9. **Maintainability.** The dense one-line style, an attributed engine carrying unreachable BZF paths, and two
   divergent engine copies (Better Pins' snapshot and BZF 0.3.26) sharing one lock key make changes risky to review.

## 4. Local development copy vs published development copy

The published repository is clean on `main...origin/main` (not fetched during this audit). Its only commit touching this
path is `abc6334 "Preserve Better Pins candidate 4 source, fixtures and development guide"`.

A SHA-256 comparison, excluding scratch, private and governance folders, found **154 files byte-identical**. That covers
all of `src/`, `scripts/`, the bundle, CSS, theme, prefs, `tests/`, `docs/`, the frozen packages and the runtime files.
There is **no product or test code drift**.

| Category | Files |
|---|---|
| Differ | `Launch Better Pins Candidate.cmd`: the local copy hard-codes `a personal Node runtime path`; the published copy uses `node`. |
| | `evidence/candidate-3.json`, `candidate-4.json` and `artifacts/review-runtime/identity.json`: the published copies have absolute paths removed and an `archiveNote` added. |
| | `.gitignore`: line endings only. |
| Local only | Governance files: `.ai-workspace.yaml`, `WORK/PARKED/PROPOSALS/WAITING/BACKGROUND.md`, `Agent Backlog/`, `Agent Proposals/` (one declined proposal). |
| | `artifacts/delivery*.json` (stale paths). |
| | Candidate-3 PNGs. |
| | `private-local/` (gitignored). |
| Published only | None. |

The local copy is the source of truth, and the published copy is a sanitised subset of it. The one local-only defect
worth fixing whenever the folder is next touched is the launcher path, which is machine- and Codex-specific.

## 5. Prioritized refactor plan

Do not treat this as a go-ahead. Every item changes product bytes. That needs a new candidate number and a fresh native
qualification, and the 91-check suite needs gigabytes of disposable profiles. Do none of it until the user decides to
resume development.

| Pri | Change | Value | Risk | Protecting tests (existing → new) | Native check |
|---|---|---|---|---|---|
| 0 | **Re-qualify first, with no code change.** Run activation, candidate, extended and Sine stages on Zen 1.24.1b with BZF 0.3.26. Record that `ZenWorkspaceChanged` is gone. | Establishes whether candidate 4 still works at all | None (disposable profile) | — | `qualify.mjs` subset; a full run before any readiness claim |
| 1 | **Make `project()` idempotent.** Build an id→node Map, skip nodes already in the correct position, and touch only changed Spaces. | Removes R1 and most of the cascade into BZF observers | Low | `lifecycle-audit` projection, `zones.test`, the `review-regressions` rollback tests → *new:* zero `insertBefore` calls when the order already matches | restart, layout-recovery, empty-restart, spaces-splits, windows |
| 2 | **Fix the order reversion.** Either save the zone snapshot after native reorders (debounced from `TabMove`/`TabGrouped`/`TabUngrouped`), or limit projection to startup restore. | Fixes a likely visible defect (§3.1) | Medium: it touches cross-window save | Write the failing model regression first (native reorder, then `SSTabRestored`) | lifecycle, revision, windows (both sync modes), drag-native |
| 3 | **Narrow the Presentation refresh.** Filter mutation records to tab, folder and container nodes, ignoring label text. Coalesce once per frame. Build one id→tab map per window per refresh instead of per-tab `mirrors()`. Separate layout from refresh: let the ResizeObserver and explicit moves own layout, and drop the duplicate `layout()` call. | Removes R2–R4 at N≈296 | Medium: marker/button release semantics | `interaction-audit` (marker release), `presentation.test` → *new:* refresh count per title change, and no layout read in refresh | candidate, extended, compact, settings, activation |
| 4 | **Divider:** write the pref on `pointerup` only, and lay out per frame. | R5 | Low | `revision` divider and settings tests | settings (divider pointer), compact |
| 5 | **Terminology:** scope it to `popupshowing` and the keyset, not a whole-document observer. | R6 | Low | *new* unit test | sine/settings |
| 6 | **Prune unreachable engine code** (§2: `root` branches, Grace, `legacy`, overridden adapters). | Readability only, about 6–8 KB | Medium: diverges further from BZF provenance and touches safety-critical transactions. Keep the BZF-called surface. | engine-* suites, with the grace tests deleted | full matrix |
| 7 | **Hygiene, no code** (needs separate authority to move or delete anything): label or retire `review-package/` and `delivery*.json`, fix the local launcher path and the stale VERIFICATION sentence. | Clarity | None | — | — |

**Is refactoring worth it now?** Mostly no. The candidate is not installed, and its three release policies (Clear,
adoption of existing profiles, disable/removal) are undecided. Those policies could reshape adoption, the persistence of
zone state, and teardown, which are exactly the areas items 1–3 touch. Any change also forces a new native
qualification that already has to be redone, because the browser and BZF have both moved on.

- **Cheap and worth doing now:** item 0 (does it still activate?) and a *model-only* reproduction of §3.1 to confirm or
  rule out the reversion bug.
- **Worth doing before any everyday-profile trial at ~296 tabs:** items 1–4 as one small performance candidate. At that
  size, R1 to R4 are the most likely source of perceived lag, and BZF's observers amplify them.
- **Not worth doing:** item 6 (engine pruning), and large structural rewrites until the product policies settle.

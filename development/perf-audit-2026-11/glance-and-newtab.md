# Glance Controls and Even Better New Tab Button: audit

Date: 2026-11-07. Read-only static audit. No builds, browsers, Marionette or native tests were run, and nothing was measured, so all costs are static estimates. No browsing data was read; the disposable test profiles were only sized.

## Verdict

- Neither mod has a continuously running loop. Neither runs timers or rAF while idle, and neither does layout work per tab. Both are minor contributors next to 25 mods and 296 tabs.
- The only cost that grows with tab count is in Glance Controls. Two identical `childList+subtree` MutationObservers on `#tabbrowser-tabpanels` each run a whole-document `querySelectorAll` on every batch of mutations. That cost is small and happens only when something changes, but it is worth fixing because the fix is cheap.
- New Tab Button: no performance fix is warranted. Its 5 rAF uses are one-shot or limited to a drag. The real issues are behavioural quirks and upstream CSS that a test deliberately keeps byte-identical to upstream.
- Recommendation: one targeted Glance fix plus housekeeping. A broad refactor of either mod is not justified (see section 5 of each mod).

---

## A. Glance Controls v0.4.3 (id `glance-button-position`)

Source: `git/Zen-Mods/glance-controls` at `53c905d` (main, in sync with origin). Three runtime files: `chrome.css` (78 lines), `button-order.uc.js` (117), `copy-url.uc.js` (92).

### A1. Runtime cost

| # | Item | Evidence | Scales with tabs? | Severity |
|---|---|---|---|---|
| G-P1 | MutationObserver on `#tabbrowser-tabpanels` with `{childList, subtree}`. Each callback runs `update()`, which does a template query plus `document.querySelectorAll('.zen-glance-sidebar-container')` and calls `arrange()` (4x `querySelector`) on every container | `button-order.uc.js:25-31` | Partly. Callbacks fire on chrome childList churn under tabpanels (browser/panel creation as tabs load or unload, notification and dialog boxes, findbar, Glance, split view). Each query walks the whole chrome DOM, which grows with the tab strip | Low–Medium (unmeasured) |
| G-P2 | A second, identical observer on the same target and options. Its `watchGroups()` also runs a whole-document `querySelectorAll` and then loops over the `groups` Set | `copy-url.uc.js:14-26, 73-76` | Same as G-P1. This doubles the work for every mutation batch | Low–Medium |
| G-P3 | Settings-page MutationObserver on `document.documentElement` with `{childList, subtree}`. It is never disconnected after mounting. `mount()` returns early when the list is already connected | `button-order.uc.js:102-103, 57` | No. It only runs in about:preferences / about:settings | Negligible |
| G-P4 | ResizeObserver on each live Glance container. The callback writes `--glance-half-height` and `setAttribute` with no change check. Nothing it writes affects the observed size, so there is no feedback loop | `copy-url.uc.js:6-12, 24` | No. One observation per open Glance | Negligible |
| G-P5 | Document-level `command` listener. Each event costs one `closest?.()` | `copy-url.uc.js:69, 44-46` | No | Negligible |
| G-P6 | Timers: a 1.5 s `setTimeout` per Copy click, cleared and replaced on each click | `copy-url.uc.js:55-63` | No | Negligible |
| G-P7 | `:root:has(.sine-theme-strings[glance-position-side="right"]) .zen-glance-sidebar-container`. A `:has()` anchored on the document root; Gecko has to consider DOM insertions anywhere for relative-selector invalidation. Sine adds `div.sine-theme-strings` to `body` for each mod that has a dropdown pref (`chrome/JS/services/stylesheets.sys.mjs:114-139`, installed engine) | `chrome.css:69-73` | Insertion checks are filtered by class and attribute, so they are cheap per mutation, but they apply to all chrome DOM churn | Low (unproven; profile before changing) |
| — | rAF: none. Layout reads in the runtime: none, apart from the ResizeObserver entries the engine supplies | grep | — | — |

Each browser window loads its own copy, so two windows mean two sets of observers.

### A2. Dead code and baggage

- Runtime code: nothing dead. Every constant and function is reachable. One coupling to note: the "precise centring" ResizeObserver lives in `copy-url.uc.js` (`theme.json:23-28` describes it that way). Switching off the Copy URL script therefore also turns off precise centring. This is by design, but the name does not reveal it.
- Stale local folders, both obsolete as sources:
  - `<workspace>\glance-button-position` (v0.4.0, last runtime edit 2026-09-21). Not a git repo.
    - `button-order.uc.js`, `copy-url.uc.js` and `preferences.json` are identical to v0.4.3 apart from line endings.
    - `chrome.css` differs only at line 69, which still has the old name-based selector `#theme-Glance-Button-Position`. That selector is the bug the rename removed.
    - `tests/` is superseded by `development/tests`. Two test files are identical; the rest are older, non-portable runners.
    - What it still holds that exists nowhere else: `artifacts/`, about 496 KB of install, publication and migration receipts, 4–5 copies of the user's Sine `mods.json` (`mods-before.json`, about 29 KB each), the `update-*.py` and `install-local.py` scripts, and the `pre-publication` test.
    - It served as the v0.4.0 legacy fixture for the 2026-10-29 migration run. That fixture can also be recovered from GitHub: the archived repo `YiftahCooper/zen-glance-button-position` commit `852ca128` exists (checked with `gh api`), and `development/README.md` points to it.
  - `<workspace>\Glance-Repair` (2026-09-21). An incident repair for the third-party **Left Side Glance Buttons** mod, which is no longer in the Sine registry.
    - Holds a 37 MB disposable `test-profile/`, logs, `repair.py` and `run-test.ps1`.
    - The only durable value is `diagnosis.md` plus `evidence/` (54 KB, including `mods-before-repair.json`). It records why Glance Controls declares `chrome.css` explicitly.
- Profile baggage, not loaded: the Better Zen Folders install folder `sine-mods/5b0aa51f-…/` holds a full collection copy that includes `glance-controls/`. Its `copy-url.uc.js` hash is identical to the published file. It is inert: the registry entry lists only `scripts/better-zen-folders.uc.mjs`, and its root `chrome.css` has no Glance rules. There are also Sine leftovers from 2026-10-30: `tmp-5b0aa51f-…/` and a 6.3 MB `5b0aa51f-….zip`. These are cross-mod housekeeping, not a Glance problem.

### A3. Quality issues and latent bugs

1. **Duplicate observer plus whole-document query.** Covered by G-P1 and G-P2: two scripts maintain separate copies of "which Glance containers exist".
2. **Script-order coupling.** Sine loads `button-order` before `copy-url` (`theme.json:14-29`), so the template is arranged before the Copy button exists. Copy ends up last in the template, and a new Glance clone only reaches the saved order when the tabpanels observer fires (a microtask, so there should be no visible flash). The observer in G-P1 is therefore load-bearing. Do not remove it without replacing this path.
3. `watchGroups` drops disconnected containers only when a later mutation fires, so detached nodes stay in `groups` until then (`copy-url.uc.js:15-20`). The leak is trivial.
4. The settings observer (G-P3) is never disconnected. This is deliberate, because a Sine dialog rebuild must remount (`ButtonOrderTest` covers "Sine rebuild retains one consolidated list"). It could be scoped to the dialog, but the gain is negligible.
5. Line endings: the published working tree is CRLF (Windows checkout) and the installed copy is LF, so plain `diff` reports every file as different. Use `--strip-trailing-cr` or compare hashes after normalising.
6. Positive points: `@property` with `<number>` gives a safe fallback for invalid string prefs. Unload restores the default order, the settings DOM, attributes and timers (`button-order.uc.js:34-38, 107-116`; `copy-url.uc.js:78-91`).

### A4. Divergence

| Copy | State |
|---|---|
| Published (`git/Zen-Mods/glance-controls`, `53c905d`) | v0.4.3. Runtime files are canonical |
| Installed (`sine-mods/glance-button-position`) | `theme.json`, `preferences.json`, `chrome.css` and both scripts are identical to published once line endings are normalised. The installed `README.md` (5338 B) is older than the published one (2883 B plus screenshots), which was a documentation-only change with no version bump, as the guide allows. Registry: v0.4.3, enabled, `no-updates: false` |
| Old dev (`glance-button-position`) | v0.4.0. See A2. Only `chrome.css:69` and `theme.json` identity/version differ in runtime files |
| `Glance-Repair` | Not this mod. A predecessor incident |

### A5. Refactor plan

| Pri | Change | Value | Risk | Protecting tests | Native check |
|---|---|---|---|---|---|
| 1 | Replace both `document.querySelectorAll` calls with a cached live `tabpanels.getElementsByClassName('zen-glance-sidebar-container')`. In `copy-url`, skip the work when the collection's members already match `groups`. In `button-order`, arrange only containers not yet arranged (track them in a WeakSet) and re-arrange everything on a pref change. Keep both observers (see A3.2); merging them across two Sine scripts would need a shared window-key protocol and is not worth it | Per-callback cost drops from scaling with the chrome DOM to scaling with the number of Glance containers (about 0–2) | Low. Nothing changes the DOM differently | `development/tests` GlancePositionTest (128 checks), ButtonOrderTest (20), plus `-HotInstall` | Disposable profile: open a Glance, check custom order and Copy, run split view, reorder while a Glance is open, unload and reload the script. Optional before/after: count observer callbacks during a 100-tab load |
| 2 | Only if a profile shows `:has` invalidation cost: replace `chrome.css:69` with a pref media query (`-moz-pref("glance.position.side", "right")`). Whether string prefs are supported in Fx159 is **unverified** | Small | Medium. The CSS-only fallback and Sine's dropdown handling must keep working | GlancePositionTest, both sides | Both sides, with JS mods on and off |
| 3 | Housekeeping (needs separate authority; this audit moved and deleted nothing). Retire the two stale folders after keeping `Glance-Repair/diagnosis.md` and `evidence/` (or record them as an ADR incident) and any receipts in `glance-button-position/artifacts` you still want. `test-profile/` is disposable. The BZF `tmp-` folder and `.zip` in the profile are Sine leftovers | Disk space and clarity | None to runtime | — | — |

A broad refactor is not justified. The code is about 210 lines of JavaScript, already tidy, with careful unload and rebuild handling that the native tests protect. Do item 1, measure if you want to, and stop.

---

## B. Even Better New Tab Button v1.0.5 (id `7f126d94-…`)

Source: `git/zen-even-better-new-tab-button` at `86ad4c9` (main, in sync with origin). Runtime: `newtab-layout.uc.mjs` (135 lines) and `userChrome.css` (244 lines, of which lines 1-110 are byte-pinned upstream).

### B1. Runtime cost

| # | Item | Evidence | Continuous? | Scales with tabs? | Severity |
|---|---|---|---|---|---|
| N-P1 | Injected author `<style>` with one `::part(items-wrapper)` rule under a three-pref media query | `newtab-layout.uc.mjs:8-15` | — | No | Negligible |
| N-P2 | Startup anchor repair: 2 nested rAFs, run once after `gZenStartup.promiseInitialized`. Then `getComputedStyle`, two `getBoundingClientRect` calls, and possibly one forced flush by toggling an attribute | `:33-63` | No, one-shot | No | Negligible |
| N-P3 | Eight capture-phase window listeners: TabSelect, focusin, resize, dragover, dragleave, drop, dragend, blur. They are shared with SuperPins through `window.__zenSectionScrollRepair` (`sine-mods/ad97bb70-…/dist/section-scrolling.uc.mjs`), so only one set is registered | `:118-121` | No | No | Low |
| N-P4 | `reveal`: coalesced to at most 1 rAF per frame, then `getBoundingClientRect` plus `scrollIntoView` (forces layout) on TabSelect, any tab or folder-label `focusin`, and **every window `resize` event** | `:75-88` | No | No (only the target tab) | Low |
| N-P5 | `dragOver`: on every dragover over the pinned pane it reads `getBoundingClientRect`, `scrollHeight` and `clientHeight`. Outside the pane it is one `closest()` call | `:101-114` | During drags only | No | Low |
| N-P6 | `tick` rAF auto-scroll loop. It reschedules itself only while a drag sits in the 40 px edge zone. It stops on leaving the edge or pane, drop, dragend, blur, the pref gate turning off, the pane disconnecting, or unload. It keeps running as a no-op if the pointer stays at the edge after `scrollTop` hits its limit, which is still limited to that drag | `:89-100, 115-117, 125` | Only for the length of a drag | No | Low |
| N-P7 | CSS: `.tabbrowser-tab:not(.zen-essentials-container .tabbrowser-tab) .tab-background` (upstream). Every tab matches it, and the complex `:not()` requires walking ancestors | `userChrome.css:67-74` | — | Yes, linear and per restyle; small | Low |
| N-P8 | CSS: `.workspace-arrowscrollbox:has(.zen-workspace-pinned-tabs-section:not([hide-separator])) #tabs-newtab-button` (upstream). The `:has()` is scoped to the workspace scrollbox, not `:root` | `:8-11` | — | Invalidation is checked on tab insertions within the workspace | Low |
| N-P9 | CSS: anchor positioning (`anchor-name` and `position-anchor`) for one button, plus section-level `overflow-y:auto` scrollers | `:215-242` | — | No | Negligible |

The brief's "5 rAF uses" are at lines 37, 38, 82, 99 and 113. None runs while idle.

### B2. Dead code and baggage

- Upstream CSS that does nothing in the default configuration:
  - When `btrnewtab.sticky` is true (the default, `preferences.json:68-73`), `#tabs-newtab-button` is `display:none` (`userChrome.css:132-134`). Every upstream `#tabs-newtab-button` rule (`:1-5, 8-11, 23-54, 57-64, 98-109`) is then inert. They are not dead code: they apply when sticky is off.
  - Commented-out block at `:13-17`, plus a confusing upstream comment mentioning "version 1.0.7" at `:7`.
  - All of this sits inside the byte-pinned upstream region. `tests/test_mod.py:100-109` asserts its SHA-256, so removing it means intentionally dropping the "exact upstream" invariant.
- The package ships development material: `docs/` (4 superpowers specs/plans), `tests/`, `VERIFICATION.md` (19 KB) and `assets/sticky-demo.gif` (319 KB). Sine copies the whole repo, so all of it ends up in the profile. It has no runtime cost.
- Local dev checkout `<workspace>\zen-even-better-new-tab-button` is obsolete as a source (see B4). What only it holds:
  - Its `.git` (4.6 MB), with the unsanitized pre-publication history `3f69f5c..dbe11c7` and the tracked `Errors/` and `verification/` evidence. That evidence is not in the published repo; `dbe11c7` is absent there.
  - `.tmp/` (456 MB). Mostly disposable Zen profiles (`hover-122-profile`, and `clean-candidate-profile` with a leftover `parent.lock`). It also contains **the only copy found** of the media tooling `build_readme_gif.py`, `capture_readme_media.py` and `build_privacy_contact_sheets.py`, plus prototype PNG/JSON files.
  - `.backup-scratch/` (40 MB).

### B3. Quality issues and latent bugs

1. **Reveal on every window `resize`** (`:118`). When the window is resized (and possibly on fullscreen or compact-mode changes), the selected tab is scrolled into view, which can undo a user's manual scroll position in the tab list. Possibly intentional, but unverified natively and not covered by a test name. Severity Low–Medium for UX; it needs your call on intended behaviour.
2. **Inconsistent pref gating.** The JS query requires `zen.tabs.vertical` (`:8`), but the CSS sticky block is gated only on `btrnewtab.sticky` (`userChrome.css:112`). That block hides `#tabs-newtab-button` and forces `#vertical-tabs-newtab-button` to `display:flex` even with horizontal tabs. Low severity: Zen is almost always vertical. Unverified natively.
3. Upstream rules apply even when their prefs are off. The tab-background margins and `overflow:hidden` (`:67-74`), `.tab-group-container{overflow:hidden}` (`:75-80`), and the folder pseudo-element `overflow:hidden` (`:83-88`) apply whatever the radius prefs say. This could clip other mods' decorations; ZenFolderTreeConnectors is installed. That is unproven, and the code is byte-pinned (see B2).
4. The rebuild in `repairStartupAnchor` relies on a forced synchronous flush (`:57-61`). That is intentional and covered by `tests/native/startup-anchor.js` and `runtime.test.mjs:133-171`.
5. Positive points: the shared-owner listener protocol survives peer unloads in either order (`runtime.test.mjs:258`). Repeated loads are idempotent (`:110`). Edge cases of the auto-scroll loop are tested (`:234, 246`).

### B4. Divergence

| Copy | State |
|---|---|
| Published (`git/zen-even-better-new-tab-button`, `86ad4c9`) | v1.0.5, canonical |
| Installed (`sine-mods/7f126d94-…`) | All 11 compared files hash-identical to published once line endings are normalised: theme, preferences, mjs, CSS, README, VERIFICATION, .gitignore, and the 4 test files. Registry: v1.0.5, enabled, `no-updates: false` |
| Dev checkout (`zen-even-better-new-tab-button`) | The working-tree files are **identical to v1.0.5**, but git sits on a separate, unsanitized line. HEAD is `dbe11c7`, "ahead 4, behind 1" relative to a stale `origin/main` (`63fabba`); the remote has moved on to `86ad4c9`. The 59 changes break down as: **49 D** (6 `Errors/` screenshots and 43 `verification/` receipts and screenshots that are tracked in dev history and gitignored in published), **6 M** (`.gitignore`, `README.md`, `VERIFICATION.md`, `tests/test_mod.py`, `theme.json`, `userChrome.css`, all now matching v1.0.5), and **4 ??** (`assets/`, `newtab-layout.uc.mjs`, `tests/native/`, `tests/runtime.test.mjs`). The v1.0.5 release was copied over an old checkout; nothing in the tracked files is unique. Not modified by this audit |

### B5. Refactor plan

| Pri | Change | Value | Risk | Protecting tests | Native check |
|---|---|---|---|---|---|
| 1 | Decide whether `resize` should trigger a reveal (B3.1). If not, remove it from `events` | UX; avoids scroll jumps | Low | Add a case to `runtime.test.mjs`; run the existing reveal tests (`:186-222`) | Scroll the tab list away from the selected tab, then resize the window and toggle compact mode |
| 2 | Gate the sticky CSS on `zen.tabs.vertical` to match the JS (B3.2) | Correctness edge case | Low | `test_mod.py` sticky tests, `runtime.test.mjs` | Toggle horizontal tabs, if Zen still supports it |
| 3 | Decide about the upstream CSS: keep the byte-pin (recommended), or fork it and gate margins and `overflow` behind their prefs | Lower clipping risk with other mods | Medium. Breaks the upstream-diff invariant and `test_mod.py:100` | Update the hash test deliberately | Tabs, folders and connectors with the radius prefs on and off |
| 4 | Housekeeping (needs separate authority). Before retiring the dev checkout, copy the three `.tmp/*.py` media scripts and decide whether the private unsanitized history and evidence are worth keeping (do not push them). The `.tmp` profiles and `.backup-scratch` are disposable | 500 MB of disk, clarity | None to runtime | — | — |

No performance refactor is recommended. The JS is already event-driven, limited by frame and drag, shared with SuperPins, and covered by 13 runtime tests plus the static tests. A broad refactor would mostly churn tested Sine lifecycle code.

---

## Cross-mod notes

- Glance's G-P1 and G-P2 are the only items in either mod whose cost grows with the 296-tab DOM. Nothing here runs continuously while idle.
- Not established: real callback rates and timings. Measure them with a disposable profile and the Firefox Profiler, not the everyday Zen profile.
- This audit changed no files apart from this report.

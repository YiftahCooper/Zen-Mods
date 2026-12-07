# Context Menu Editor (CME) — performance / refactor audit (2026-11-07)

Read-only source audit. No builds, browsers, Marionette or native runs. Line numbers are from the dev source
`<workspace>\Zen-Mods\context-menu-editor\src\*.mjs`. `context-menu-editor.uc.js` is the esbuild
bundle of these modules (6,632 lines, §4 shows all three copies are identical). Severity reflects static reasoning.
**Nothing here was measured.**

**Verdict:** CME does most of its work when a context menu opens or closes. Idle cost is small but not zero. Three
things run all the time: a whole-document `childList` observer, a pref observer on the *root* branch, and a wrapper
on `document.createXULElement`. The real waste is on the menu path. Every opening re-runs full discovery. Its own
submenu insertions also trigger a whole-document `sync()` rescan. Settings are re-parsed and re-validated from the
pref string on every `getState()`. CME is unlikely to be the main cause of general 296-tab lag. It is a plausible
cause of slow context-menu opening. A broad rewrite is **not** worth it. Do the four targeted fixes in §5 first.

## 1. Runtime cost

Every browser window runs one full instance. `about:preferences` runs a second instance that holds the settings UI
(`entry.mjs:38-46`).

### 1a. Always-on (idle) work, per browser window

| # | What | Evidence | Trigger / scaling | Sev |
|---|---|---|---|---|
| A1 | `MutationObserver(document,{childList,subtree})` (`rootObserver`) | `controller.mjs:396-397` | Runs on **every** childList mutation anywhere in browser.xhtml: tab strip, tab labels, urlbar results, other mods' DOM. For each added or removed element it runs `n.querySelector('menupopup')`, a subtree search. Any hit runs `sync()` (A5). Cost scales with chrome DOM churn, which grows with tab count and mod count. | **Med** |
| A2 | `prefs.addObserver('', observer)`: observes **every pref in the browser** | `owner-settings.mjs:74`, handler `:68-73` | Every pref write by Firefox, Zen or any mod calls into JS. Unmatched prefs do a `Map.get` plus a linear `startsWith` over the family prefixes (26 families from the installed mods). Matched prefs with a field hint run `noteOwnerSettingsChange` and a microtask `controller.refresh()`, which is a full `sync()` plus `reconcile()` of every context (`entry.mjs:78`, `controller.mjs:400`). | Low (idle) / Med (if a mod writes a "state"/"settings"/"menu"-named pref often) |
| A3 | Wrapper on `document.createXULElement` and `createElementNS(XUL)`. It captures `new Error().stack` and runs a regex for each menu/menuitem/menupopup/menuseparator/menugroup created from JS | `sources.mjs:51-57, 58-68` | Every JS-created menu element in the window: bookmarks folders, history menus, mods' menus. Microseconds each. | Low |
| A4 | Per-root `MutationObserver(root,{childList,subtree,attributes,attributeOldValue})`, reconnected after every close | `controller.mjs:86, 292-349, 383` | 4 built-in roots plus every mod-owned root found by `sync()`. While a menu is closed, any foreign write to it runs a microtask `reconcile()`: restore, full `discoverRoot`, `ownerChanges`, restore, `notify()`. Cheap if nothing touches closed menus. Costly if a mod updates menu labels on tab switches. Not verifiable statically. | Low–Med |
| A5 | `sync()`: `document.querySelectorAll('menupopup[id]')`. For each untracked top-level root it calls `resolveSource(root)` **and** `discoverRoot(root)`, with no negative cache | `controller.mjs:351-365`, `registry.mjs:17-85`, `sources.mjs:69-103` | Each `discoverRoot` calls `getComputedStyle` per item (`registry.mjs:18-19,27`) and `nsIEventListenerService.getListenerInfoFor` plus `Cu.getFunctionSourceLocation` per item and child popup (`sources.mjs:69-91`). Cost is O(all menu items in browser.xhtml) per call. Called by A1, by each opening of any untracked `menupopup[id]` (`controller.mjs:369-374`), and by every `refresh()`. | **Med** |
| A6 | Window/global listeners: `contextmenu`, `popupshowing`, `popupshown`, `popuphiding`, `popuphidden` (capture), `unload` | `controller.mjs:394-395,399` | One per popup event, tooltips included. O(1) early-outs for unknown targets. However, `onShow` on any untracked root popup with an id schedules a full `sync()`. | Low |

No timers, intervals, rAF, scroll, resize or mousemove listeners run in browser windows. The only timer there is
the 2 s owner-settle `setTimeout` (`controller.mjs:19-24`). It is armed only after an owner pref change.

### 1b. Per context-menu opening (the main cost)
- **Every opening re-discovers everything.** `onShow` runs `restore()`, then in a microtask `reconcile()`
  (`controller.mjs:377-381, 266-269`). That means a full `discoverRoot`, which uses `getComputedStyle` and the
  listener service for every row (A5), then `apply()`. `apply()` builds two maps over `root.querySelectorAll('*')`
  (`:201-202`), which includes label and image children. It also creates one HTML `<span>` plus `<img>` decoration
  per row (`:163-177`).
- **Self-triggered whole-document rescans.** CME appends its own `menu > menupopup` submenus (`:211-212`) and moves
  native submenus such as Share and Move to Folder/Space (`:252`). `rootObserver` is never paused, and its filter
  (`:396`) does not exclude `[data-cme-owned]` nodes. So each opening fires `sync()`, and each close fires it again
  when `restore()` removes the owned menus (`:121`). In the user's set-up, with reordered Share and folder menus,
  this is at least 2 extra full A5 scans per tab-menu opening. **Med (menu latency).**
- **Repeated settings parsing.** `getState()` → `store.read()` → `getStringPref` + `JSON.parse` + `validateState`
  (`jsonCopy`, 2× `TextEncoder`, PNG header validation per image icon). See `store.mjs:10-14` and
  `model.mjs:66-133`. Called in `onShow` (`:379`), `apply` (`:181`), and each observer branch (`:317, 336`).
  `resolveIcon` validates each custom PNG again on every opening (`icons.mjs:82`). Nothing is cached by raw
  string. **Low–Med.** It grows with the saved state, and the state grows without limit (§3 B4).
- **O(n²) row lookups.** `c.scan.items.find(item=>c.scan.nodes.get(item.key)===node)` is repeated 6× inside per-row
  loops (`:147, 151, 260, 273, 333, 338`). The "unknown owner rows" loop uses `slice().reverse().find(includes)`
  (`:239-241`). With ~100 rows this is sub-ms. **Low**, but it is duplicated logic (§3).
- Each `reconcile` and `sync` ends in `notify()`. That rebuilds the full inventory arrays and broadcasts the
  `context-menu-editor-inventory` observer topic (`:18`, `entry.mjs:74`), even when no settings page is open.
  **Low.**
- `onShown` calls `querySelectorAll('.cme-decoration > .cme-symbol')` plus layout reads in `fitSymbol`
  (`icon-view.mjs:16-21`). It runs only for text-symbol icons. **Low.**

### 1c. Startup, per browser window
- Parses the whole 288 KB bundle in every window and in `about:preferences`. Of that, 118 KB is the inlined icon
  catalog (bundle lines 461–3805) and 55 KB is the settings UI, which browser windows never use (bundle lines
  5167–6197). **Low–Med** (one-off per window).
- Fetches the **entire `chrome://browser/content/browser.xhtml`** and parses it with `DOMParser` as XML, only to
  collect native menu IDs (`entry.mjs:58-65`, `sources.mjs:7-20`). Done per window, every startup. **Med (one-off).**
- `loadMods()` runs twice per window: once in the source tracker (`sources.mjs:104`) and once for owner settings
  (`owner-settings.mjs:74`). Owner settings also fetches every installed mod's `preferences.json`
  (`owner-settings.mjs:50-52`; dozens of mods in a typical setup).
- Cascading refreshes: initial `sync()` (`controller.mjs:397`), then `controller.refresh()` (`entry.mjs:80`), then
  `setBrowserIds → onChange → refresh` (`sources.mjs:105`), then the first `loadMods` diff `→ onChange → refresh`
  (`sources.mjs:46-47`). That is about **3–4 full sync+reconcile passes per window at startup**, each with
  `getComputedStyle` style flushes. **Low–Med.**
- `style.css` loads twice in browser.xhtml. Sine already `@import`s it (`sine-mods/chrome.css:12`), and
  `entry.mjs:25-26` appends a second `<link>` with a hard-coded `?v=0.1.5`. **Low.**

### 1d. about:preferences only (when the Sine pane is open)
- `MutationObserver(document.documentElement,{childList,subtree})` runs `mount()` on every mutation
  (`sine-settings.mjs:28-29`). The settings UI attaches capture `pointerdown`, `keydown` and `scroll` listeners plus
  `resize` for its lifetime (`settings-ui.mjs:110-111`), along with a `ResizeObserver` (`:36-37`) and a 40 ms
  drag-autoscroll interval while dragging (`:536`). All are cleaned up in `destroy` (`:566`). **Low.**

## 2. Dead code / baggage
- **Runtime folder ships build-only data.** `assets/catalog.json` (117,624 B) and `assets/zen-browser-icons.json`
  (11,601 B) are never fetched at runtime. A grep of `src/` finds only the build-time `import` in
  `icon-catalog.mjs:1`, which esbuild inlines. `zen-browser-icons.json` is read only by `tools/import-cmi.py:32`
  and `tests/icon-catalog.test.mjs:14`. `tools/package.py:24` still zips all of `assets/`, and both files are in the
  published repo and the installed copy.
- **Unused catalog fields bundled.** These are inlined into the runtime but no `src/` code reads them:
  `sha256`/`originalSha256` per icon (276 occurrences, 25 KB of bundle lines), plus `revision`, `archiveSha256`,
  `unresolvedReferences`, `zenBrowserReference` and `transformation`. A grep of `src/` for these names finds
  nothing; the `revision` hits are an unrelated settings-UI variable. A slim, minified catalog (`id`, `label`,
  `tags`, `path`, `browserPath` + `mappings`) is 54 KB vs 77 KB of minified JSON. The bundle prints it
  unminified at 118 KB.
- **Shipped dev hook.** `sine-settings.mjs:23-26` auto-clicks Configure when the page URL has
  `?contextMenuEditorSettings=1`. No current tool or test uses it. A grep over `tools/`, `tests/` and `*.cmd`
  finds no match; it appears only in `src/` and old scratch bundles. `tests/native/interactive-setup.js:12` clicks
  the button directly.
- **Dead fallback.** In `icons.mjs:89`, `descriptor.l10n` is never produced. `registry.mjs:77` emits `l10nId` only.
- **Hard-coded version** in `entry.mjs:26` (`style.css?v=0.1.5`). It drifts unless it is bumped together with
  `theme.json` and `package.json`.
- **Duplicated logic.** The node→descriptor reverse lookup appears 6× (§1b). The "pause → mutate → observe"
  pattern is open-coded in 3 observer branches (`controller.mjs:319-322, 331-342`). The `loadMods` lambda is
  duplicated (`entry.mjs:51, 77`).
- Dev-only baggage, not shipped: `releases/` (6 zips, ~1 MB), `evidence/native-startup-blocker.json` (marked
  superseded in DEVELOPMENT.md), `tools/debug-native-startup.py`, and `preview/`. Fine to keep, but note that the
  dev folder **is not under version control**. `src/`, `tests/` and `tools/` exist only on this disk; the published
  repo carries only the runtime. That is a durability risk, not a performance one.
- `.backup-scratch/deps` is absent, so `npm test` and `npm run check` currently fail until `npm run setup` runs.
  `build.mjs --check` threw `MODULE_NOT_FOUND`.

## 3. Code quality issues and latent bugs
- **B1 — Pref-family misattribution (Med, correctness).** `owner-settings.mjs:56-64` makes any dotted prefix that
  one mod declares ≥2 times a "family" owned by that mod. With the installed mods this assigns **Zen-native
  `zen.workspaces.*`** and **`uc.tabs.*`** to SuperPins (`ad97bb70…`), and `extensions.downloads.*` to Tidy
  Downloads. I computed this from the installed mods' declared prefs: 324 props, 26 families. A Zen write to, for
  example, a `zen.workspaces.*show*` pref is then treated as a SuperPins setting change. That opens a 2 s owner
  window in which SuperPins rows' visibility, label, icon or placement are **written into the user's saved
  state** (`controller.mjs:31-44`, `entry.mjs:69-73`). The `settingFields` hints are also loose:
  `menu|context|state|settings|config` maps to all four fields (`owner-settings.mjs:11`).
- **B2 — Creation-stack provenance can misattribute native rows (Med).** `sources.mjs:54-56` tags a node with the
  *first* `chrome://sine/content/<mod>/` frame anywhere on the stack. A native element created while any mod
  frame is on the stack, for example when a mod opens a menu programmatically or wraps browser code, is labelled
  as that mod's. For ID-less rows this changes the identity key (`registry.mjs:49-56`). The unload path
  (`sources.mjs:64`) cannot restore if another mod wrapped later. The old wrapper stays installed as a no-op layer,
  so repeated Sine reloads can stack wrappers.
- **B3 — Share decoration loss (cause not proven; most likely candidates).** Share has no ID. It is decorated only
  if `registry.mjs:39-45` assigns `native:tab-context-share-url`. That requires exactly one `.share-tab-url-item`
  `menu` that is a **direct** child of the root, with `data-l10n-id="tab-context-share-url"` and a source that is
  not `mod`/`artwork`. If any condition fails, Share drops out of `scan.items`. `apply()` then neither places nor
  decorates it (`controller.mjs:204-230`), so both the custom position and the icon disappear. Ranked candidates:
  1. **Duplicate Share node.** Firefox's SharingUtils reuses the item only when it is the
     `nextElementSibling` of its anchor (platform knowledge, not checked against the Zen 159 source). If a
     restore does not return Share exactly behind its anchor before `TabContextMenu` runs, a second Share is
     inserted. With `length===2`, neither is identified.
  2. **Provenance flips to `mod`.** Via B2, or when any mod adds a `command`/`click`/`popupshowing` listener to the
     Share menu or its popup (`sources.mjs:69-91`, the `!source||['unknown','browser']` guard at
     `registry.mjs:41`). A Sine reload changes the order in which those listeners and CME's scan happen.
  3. **Overlay bail-out.** After more than 24 reconciliations in one opening, `c.open=false` and the overlay is
     released without re-applying it (`controller.mjs:344-348`).

  Also, `catalog.mappings.*.byL10n` has **no `tab-context-share-url` entry** (verified with node). The Share icon
  therefore comes from computed `list-style-image` owner art (`registry.mjs:27`, scale/theme-sensitive) or the
  `share` semantic regex (`icons.mjs:17,56-61`), not from a fixed mapping. **Test weakness:**
  `tests/native/submenu-geometry.js:49` overwrites `nativeShareHasVisibleIcon` on every iteration, so only the
  last (sine-reload, scale 2, position 0.7) case is asserted. `savedShareOrderRetained` (`:54`) checks the saved
  state, not the live DOM. Losses in earlier scale/phase cases are invisible to the suite. A native diagnostic
  that would decide between candidates 1–3: after each step, record the `.share-tab-url-item` count and parent,
  `sources.resolve(share)`, `c.reconciliations`, and whether the `native:` key is in `getInventory()`.
- **B4 — Saved state grows without limit (Low–Med, slow-burn).** `remembered` mod-label rows are never evicted
  (`controller.mjs:48`), and `notify()` re-exports them as `available:false` (`:18`). Every settings save merges
  the whole live inventory into persistent records (`settings-ui.mjs:161,558`, `model.mjs:163-182`), and nothing
  prunes. Dynamic ID-less mod labels, for example per-space or per-folder names, mint a new key per label. Hitting
  `MAX_RECORDS` (10k) or 512 KB makes `parseState` throw, and customization is then disabled until reset
  (`entry.mjs:66`). Before that, every `getState()` re-parses the growing blob (§1b). The live settings size was
  not inspected (profile prefs were not read).
- **B5 — Cross-window owner race (Low).** `ownerWrite` is per window (`entry.mjs:72-75`). Window A's owner write
  makes window B run `clearOwnerSettingsChanges()`, which drops B's pending owner fields.
- **B6 — Implicit adoption of mod-touched menus (Low, behaviour).** Any top-level `menupopup[id]` whose own
  listeners or rows resolve to a mod gets attached and restyled with default icons, rounding and hover
  (`controller.mjs:354-357`, `apply` defaults). A mod that only listens on `toolbar-context-menu` would make CME
  decorate that menu without any user action.
- **Style:** dense one-line code (for example, `controller.mjs:268,291,374,398` each pack 5–15 statements). The
  logic is careful and well commented, but review and diff are hard. The 209 source tests carry the correctness
  burden.

## 4. Divergences: dev vs published vs installed
| File | dev | published working tree | installed |
|---|---|---|---|
| `context-menu-editor.uc.js` | `2cfb0756ffec` | raw `fc802bb38d28` → LF-normalized **`2cfb0756ffec`** | `2cfb0756ffec` |
| `preferences.json`, `README.md`, `LICENSE` | — | differ raw, **identical LF-normalized** | identical to dev |
| `style.css`, `theme.json`, `THIRD_PARTY.md`, `assets/*.json`, 138 pack SVGs, `licenses/` | identical | identical | identical |

- All three copies carry the same 0.1.5 content. The only raw differences are CRLF line endings in the published
  clone (`core.autocrlf=true`; `git ls-files --eol` shows `i/lf w/crlf`). Published `main` is clean and level with
  `origin/main` (no fetch was made). The last CME commit is `e13fc45` ("0.1.5: tighten native menu spacing"), and
  HEAD is `53c905d` (2026-10-29, other mods).
- Source↔bundle parity could not be re-checked because esbuild deps are missing. The dev bundle and the installed
  bundle are byte-identical (same SHA-256).
- Caveat: if anyone installs from the published *working tree* rather than from GitHub, the installed bytes will
  have CRLF endings and different hashes. The content will still be the same.

## 5. Prioritized plan (targeted fixes; a broad refactor is not recommended)

**Candid assessment.** The overlay or reconciliation core (`controller.mjs`) encodes many hard-won native edge cases,
such as popup lifecycle, owner writes and access keys. They are pinned by 35 controller tests, 13 registry tests and
the native suites. A rewrite would throw that proof away for little gain. The perf waste sits in four seams:
whole-document observation, re-discovery without caching, re-parsing state, and the global pref observer. All of
them can be fixed locally.

| # | Change | Value | Risk | Existing protection | Native Zen check needed |
|---|---|---|---|---|---|
| 1 | `rootObserver`: ignore records whose nodes are `[data-cme-owned]` or are CME-moved nodes (`c.moves`). Better still, pause it inside `apply`/`restore`. Optionally drop it entirely and rely on `onShow` lazy discovery plus `refresh()`. | Removes ≥2 full `sync()` per menu open; dropping it also removes the idle document-wide observer (A1) | Low (filter) / Med (drop: late roots and same-ID replacement) | controller.test: "late source-owned standalone…", "discovered root replaced by an empty same-ID popup…", "late unknown roots attach"; retained-submenu.test | `menu-stress.js` (30 openings, no leaks), `local-mods-behavior.js`, `submenu-geometry.js`, `sine-integration.js` |
| 2 | `sync()`: cache a negative "no mod source" result per root element and invalidate it on that root's childList or `sources.onChange`. Skip `discoverRoot` for unchanged untracked roots. | Makes A5 near O(#roots) | Low–Med | foreign-mod.test (6), controller.test late-root cases | `local-mods-behavior.js` (BZF/Better Pins/SAT menus discovered and labelled) |
| 3 | `store.read()`: memoize `{raw → parsed}` and return a frozen object or structured clone. Cache the PNG validation per data string. | Removes repeated JSON parse/validate per opening | Low (watch for callers mutating `state`; `apply` only spreads) | store.test, model.test, controller.test, settings-ui.test | `settings-integrity.js`, `restart-verify.js` |
| 4 | Owner settings: replace `addObserver('')` with per-property and per-family prefix observers (prefix observers are native). Exclude browser namespaces (`zen.`, `browser.`, `layout.`, `uc.tabs.`?) from family inference, or require that a family is declared by >N props *and* no native default exists. | Removes global pref traffic (A2) and fixes B1 data writes | Low–Med (B1 policy needs a decision: which prefixes may be inferred) | owner-settings.test (11; the family tests at `:73,:87` must be updated) | `local-mods-behavior.js` steps 5 (Better Pins icon precedence/reclaim) |
| 5 | Share: fix the test to assert the icon and the live position in **every** case. Add the B3 diagnostic. Add a `byL10n` `tab-context-share-url → share` mapping to both packs. Then reproduce scale → reorder → Sine reload. | Turns the open bug into an observable failure; makes the icon deterministic | Low | registry.test Share cases (`:12-75`) | `submenu-geometry.js` (hardened), `menu-layout.js` `*_shareIconVisible` |
| 6 | Bundle diet: strip unused catalog fields at build time, minify, and stop shipping `assets/*.json` (package.py + package.test). Split the settings UI into a second script that only `about:preferences` loads, or lazy-import it. | About −40–60% parse bytes per window | Low (packaging) / Med (split: Sine script `include` lists) | package.test, icon-catalog.test, build `--check` | `sine-integration.js`, `settings-behavior.js`, fresh-install readback |
| 7 | Remove the `?contextMenuEditorSettings=1` hook and the duplicate `<link>` in browser.xhtml (keep it for `about:preferences` if Sine's chrome.css does not reach it). Derive `?v=` from `theme.json` at build time. | Hygiene | Low | settings-integrity (asserts exactly 1 `[data-cme-stylesheet]`; would need updating) | `settings-integrity.js` unload/reload style cleanup |
| 8 | Reverse map `scan.byNode` (WeakMap) to replace the 6 `items.find` scans; factor out `withPaused(c, fn)`. | Readability, small CPU | Low | controller.test (35) | none beyond the usual `menu-behavior.js` |
| 9 | B4 pruning policy: cap or evict `remembered` mod-label rows; do not persist `available:false` inventory rows that have no user edits. | Prevents slow state growth and eventual lock-out | **Med (touches user data; needs user decision)** | model.test, owner-settings.test | `restart-verify.js` (exact saved bytes), legacy import |
| 10 | Startup: cache the browser.xhtml native-ID set per Zen build ID, for example in a module-scoped ESM singleton shared across windows, instead of fetching and parsing per window. Coalesce the 3–4 startup refreshes into one. | Lower per-window startup cost | Low–Med | sources.test `:81-90` | `startup-diagnostic.js`, `process-restart` stage |

Order: do 1, 3 and 5 first. They are cheap, give the most value for the least risk, and 5 is diagnostic. Then do 2
and 4; B1 needs a user policy choice on inferred families. 6–8 are hygiene. 9 needs the user's decision.
Before any of this, profile once in a disposable profile with all 25 mods and ~300 tabs. Capture a Firefox Profiler
recording of (a) idle tab switching and (b) tab-context open/close. That shows whether A1/A5 actually register.
Today the severity ratings above are inferred, not measured.

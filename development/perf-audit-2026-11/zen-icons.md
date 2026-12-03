# Zen Icons 0.3.0-rc.4: performance and refactor audit (2026-11-07)

This is a read-only static audit. I did not build anything, open a browser or run native tests, and I changed no files except this report.
Evidence labels: **[code]** means read directly from source. **[measured]** means a file size, count or hash I computed on disk.
**[inferred]** means runtime behaviour reasoned from the code and not observed in Zen. I took no timings, so any cost described in milliseconds or "frequency" is inferred.

Paths: PUB = `git/Zen-Mods/zen-icons` (commit a9dc3c0 in the published repo). DEV = `Zen-Icons`.
INS = `<everyday profile>\chrome\sine-mods\zen-icons-local`. Line numbers refer to PUB `runtime.sys.mjs` unless a file is named.

## Verdict

- The mod is **idle-cheap per tab at the CSS level, but not at the JS level**. The biggest standing cost is one **whole-document subtree MutationObserver**.
  Every `childList` mutation in `browser.xhtml`, and every `src`/`href` change anywhere, triggers a full sweep with no debounce. The sweep visits all folders, all ~296 tabs, all workspaces and every `img` in the window.
  This is the only High finding.
- Startup is moderate: one 1.1 MB ESM catalogue is parsed per process, and a 344 KB emoji subscript is loaded and re-indexed for **every window**.
- The picker builds roughly 3.7k buttons on every open and rebuilds everything on every keystroke. This costs only while the picker is in use.
- Published, installed and dev code are **byte-identical once CRLF is normalized**. Only the documentation in DEV `dist` is stale.
- **Recommendation: targeted fixes, not a broad refactor.** About 90% of the runtime cost sits in two functions. The rest of the code is small, tested and defensive.

## 1. Runtime cost

### 1a. Startup (per process / per window)

| # | What | Evidence | Cost | Sev |
|---|---|---|---|---|
| S1 | `runtime.sys.mjs` statically imports `ZenLucideIcons.mjs`: 1,115,011 B, 58,440 lines of pretty-printed JSON-like literal, 1,684 records with precomputed `searchTokens`. Being a `.sys.mjs`, it is parsed **once per process** and shared across windows. | L3; [measured] minified JSON would be 688 KB (491 KB without `searchTokens`) | One-off parse plus a heap of a few MB [inferred]. It is paid even if the picker is never opened. | Med |
| S2 | `loadEmojiRecords()` runs `loadSubScript` on the 343,810 B `ZenEmojisData.min.mjs`, then calls `createIconRecord` on 1,923 emoji. Each call runs NFKD plus Unicode-regex normalisation over the name, tags and categories. This repeats **per window** because `initialize()` calls it at L1126-1130 and nothing caches it at module scope. | L48-69, L1126; `ZenIconRegistry.mjs:41-90` | Tens of thousands of regex passes for each new window, and about 2k record objects retained per window [inferred] | Med |
| S3 | `refreshCustomCatalog()` runs at init (L1219). It calls `ensureCustomStorage` (exists/readJSON on the marker), then a recursive `IOUtils` scan of `<profile>/zen-icon-packs`, then a full `refreshFolderShapes()` sweep (see O1). | L128-145, L968-1005; `ZenCustomIconPacks.mjs:194-310` | Async and off the main path. Cheap today because the pack dir holds only the marker file [measured], but it scales with the number of user images (a sequential `stat` per file). | Low |
| S4 | `chrome.manifest` registers one content root (`zen-icons-custom` → `../../../zen-icon-packs/`). `chrome.css` is imported globally and uses only attribute selectors: no `:has()`, and global rules only at L362-418. | chrome.manifest; chrome.css | Negligible | Low |
| S5 | Retry `setInterval`, 250 ms × up to 41 attempts (about 10 s). It runs only if the native picker or panel is absent at script time, and each tick is just a `getElementById`. It clears itself and `dispose` clears it (L1227). It is untested: the fixture throws on `setInterval` (`tests/icons/runtime-fixture.mjs:206`). | L1279-1292 | Bounded | Low |

### 1b. Observers, listeners, timers (standing cost)

| # | What | Evidence | Sev |
|---|---|---|---|
| O1 | **`folderObserver`** is set with `observe(document.documentElement, {childList, subtree, attributes, attributeFilter:[src, href, data-better-zen-folders-color]})`. Any batch containing a `childList` record outside the picker runs `refreshFolderShapes()`, and any `src` change runs `refreshCustomImages()`. Neither is debounced or idle-scheduled. | L1188-1214 | **High** |
| O1a | `refreshFolderShapes()` loops `querySelectorAll('zen-folder')`, then `refreshFolder` for each folder. Each call does 2× `readPaint` (4 style reads + 5 attributes each), 2× `querySelector`, and `canonicalSource()`. For Lucide folder values (`file:///…/zen-icons-local/lucide/*.svg`) that creates 2 `nsIFile` and 2 `newFileURI` XPCOM objects per folder per sweep. It also does `readFolderShape`, which re-reads and parses the `zen.icons.folder-shapes` pref twice for non-native folders, and then writes style properties. | L880-891, L954-966, L161-198; `custom-storage.mjs:32-46` | High |
| O1b | `refreshCustomImages()` always calls `migrateNativeCustomChoices()`, which iterates **every tab** (`gBrowser.tabs`, about 296) and every workspace. That migration is a one-time legacy step: it only rewrites `chrome://sine/content/zen-icons-local/custom/…` values. The function then does `document.querySelectorAll('img')` across the whole chrome document with `closest()` per image. | L841-858, L911-952 | High |
| O1c | The triggers are broad. Tab favicons (`.tab-icon-image`) carry a `src` attribute, so every favicon change on any of the ~296 tabs (loads, restores, background updates) fires O1b [inferred]. Any chrome DOM insert or remove (URL-bar results, menus, tab open/close, status panel, other mods) fires O1a+O1b [inferred]. The mod's own `image.src`/`href` writes re-trigger one extra sweep before converging (L948, L885). | L1205-1206, L1194-1197 | High |
| O2 | `connectIconGestures` adds 10 capture-phase window listeners. Click/dblclick does an `includes()` plus a `hasAttribute` check, and exits early when the setting is off. A tabs-progress listener on all tabs does a loop over an empty `pending` map. These are registered even when double-click is disabled. | `icon-gestures.mjs:32-77` | Low |
| O3 | `connectIconSettings` adds a `zen-icons.` pref observer that iterates `gBrowser.browsers` (about 296) at init and on each pref change. The capture listeners `DOMContentLoaded`/`pagehide` are on the window. A subtree observer runs on about:preferences only while that page is open. | `settings.mjs:52-87` | Low |
| O4 | rAF use #1: `deferGridRendering` renders 30 records per frame. Rendering all ~3.7k records takes about **120+ frames (~2 s) of continuous DOM work per picker open**. It is cancelled on hide (L787-788). rAF use #2 is the same queue restarted from `startDeferredRendering`. | L39, L522-553, L773-780 | Med (picker only) |
| O5 | The `BetterZenFolderColorChanged` window listener refreshes one folder per event. | `folder-presentation.mjs:69-79` | Low |

### 1c. Picker cost (user-initiated)

- Each open rebuilds the whole model twice (`buildPickerView` L1007-1053, then `updateCatalog` after the FS rescan L1083-1094).
  Each pass spread-copies every record twice in `picker-model.mjs:37-61` and calls `snapshot()` 3-4 times (L391, L411, L561). Each `snapshot()` runs a full search, sort and group over about 3.7k records (`picker-model.mjs:131-155`).
- The copying defeats the `WeakMap` search index (`ZenIconRegistry.mjs:95-114`) on every open. The first keystroke after each open therefore re-normalises about 3.7k records.
- Search has **no debounce**. Each `input` event runs the full search plus a full `groupsContainer.replaceChildren()` rebuild and restarts rAF rendering (L743-746, L555-741).
- Each result button gets its own click and error listeners, about 3.7k closures per open (L253-281). These could be delegated to one listener.
- Every picker open also triggers a fresh FS scan and a full O1 sweep (L1074, L998).

### 1d. Per-tab cost (~296 tabs)

The mod has no per-tab listeners, and its CSS is per-tab-neutral. The per-tab JS cost is indirect: O1b loops over all tabs **on every sweep**, and O1c means favicon churn on any tab causes such sweeps. That makes the steady-state cost O(tabs × chrome mutation rate) [inferred]. It is the main thing to fix for this user.

### 1e. Memory [inferred, not measured]

- Lucide catalogue: one shared copy per process.
- Emoji records: one copy per window (S2), plus 2 model copies per open picker.
- `imageStates` and `folderStates` Maps hold strong element references until the next sweep prunes them (L914-917, L956-959). That is acceptable only because sweeps are frequent; a debounced design must keep the pruning.
- After close, the picker DOM (about 3.7k nodes) is fully removed (L786-792).

### 1f. I/O and backups

- Runtime I/O is limited to the custom-pack scan at init and on each picker open, plus the one-time migration marker.
- `.zen-icons-backups`: 11 snapshots dated 2026-08-23 to 08-27, **26.96 MB actual / 77 MB allocated, 17,030 files** [measured]. None contain user custom art (every `target/custom` is empty) [measured].
  Their `metadata.json` has no `schema` field. The current `DEV/scripts/deploy_sine_mod.ps1:81` refuses non-schema-2 backups for rollback, so **these are unusable baggage** for the current tooling.
  The folder is not growing: there have been no deploys via that script since 08-27, and the Oct 15 install came from elsewhere.
- Latent risk: each future `deploy_sine_mod.ps1` run adds about 4.3 MB / 3.4k files (`candidate` + `replaced-target`, L126-129) and **never prunes**.

## 2. Dead code, baggage, package size

**What ships:** 3,401 files and 4.27 MB of actual bytes [measured]. Most of that is `lucide/` (1.23 MB, 1,685 files) and `display-lucide/` (1.38 MB, 1,685 files), followed by `ZenLucideIcons.mjs` (1.1 MB) and the emoji data (0.34 MB). The installed copy uses 15 MB of disk because of small-file cluster allocation.

**Are both Lucide sets needed?** Yes, in the current design.
- `lucide/` serves picker previews (`list-style-image`, L270), the filter and reset glyphs (L315, L418), and **folder values**, which are maskable and use `context-stroke` (`folder-icon-source.mjs:56-62`).
- `display-lucide/` is what tab and Space selections persist (L237-239).
- The two sets differ only by `stroke="currentColor"` plus an injected `<style>` (`build_sine_mod.mjs:115-122`) [measured: diff of activity.svg]. All 1,684 SVGs are referenced by the catalogue, and none is unreferenced [measured].
- The duplication can be removed by generating the display variant on demand as a `data:` URI. However, **persisted session values already point at `chrome://sine/content/zen-icons-local/display-lucide/*.svg`**, so the directory must stay for back-compatibility. That makes the saving about 1.4 MB of disk and download, at real compatibility risk. **Not worth it.**

**Dead or unused at runtime** [code: definition-only, zero call sites in PUB]:
- `openCustomIconFolder` (`ZenCustomIconPacks.mjs:320`); the runtime uses its own `openCustomFolder` at L147.
- `customIconValueToRelativePath` (`ZenCustomIconPacks.mjs:165`).
- `tabIcons.preview()` (`tab-default.mjs:38-41`).
- `categoryLabel` and `categoryAliases` in `snapshot()` (`picker-model.mjs:149-150`), and `unknownValues` returned by `reconcileNativeIcons`.
- The `supportsCustomIconIds` branch is never passed `true` (`folder-icon-source.mjs:44,49-51`).
- `lucideEquivalentIds`, `lucideAllowedIds` and `allowConceptVariant` on the 86 Zen built-ins are consumed only by `scripts/generate_zen_icon_catalog.mjs:256`, not at runtime.
- `records` is reassigned in `buildPickerView` (L1022) and read only for the init log (L1220).
- Each item is small. Remove them only when touching their files; do not remove them for size.

**Baggage, not dead:**
- `ZenEmojisData.min.mjs` is **not** a redundant copy of Zen's native file. It is an augmented build (1,923 entries with `category`/`order`, 344 KB vs the 186 KB upstream HEAD blob) [measured].
- The `searchTokens` stored in `ZenLucideIcons.mjs` cost about 200 KB minified. They could be computed lazily, but the parse saving is modest.
- The pretty-printing is the larger waste: 1.1 MB vs 0.69 MB minified.

## 3. Quality issues / latent bugs

1. **Path-coupled persisted values (Med, latent).**
   - Folder Lucide choices persist an **absolute** `file:///…/<profile>/chrome/sine-mods/zen-icons-local/lucide/x.svg` (`folder-icon-source.mjs:56-62`).
   - Tab and Space choices persist `chrome://sine/content/zen-icons-local/display-lucide/…`.
   - Moving or renaming the profile, changing the mod's install id, or uninstalling the mod breaks saved icons silently.
   - The custom-image fallback (`custom-image-fallback.mjs`) covers custom art only, not Lucide.
2. **Self-retriggering observer (Low-Med).** The sweep writes `href` (L885, via `updateFolderIcon`, which also dispatches `TabGroupUpdate` and so session-store work) and `src` (L949). Both are inside its own attribute filter, so each fix-up costs one extra full sweep. It converges, but the cost is doubled.
3. **One-time migration runs forever.** `migrateNativeCustomChoices` and `canonicalSource` run on every sweep for the session's lifetime (L841-858, L882-886). They should run once after `customStoragePrepared` and on picker selection.
4. **Unprovided-availability path.** `writeFolderShape` calls `applyFolderShape(folder)` without `customSources` (L217). The result is momentarily wrong, then corrected by the following `refreshFolder` (L354). This is harmless but redundant.
5. **Emoji data loaded as a classic subscript from a `.mjs` file** (L50-53). This works only because the file is `var ZenEmojisData = …` with no `export`. If the generator ever emits ESM, the mod breaks silently: `initialize` throws, and `dispose` leaves Zen native.
6. **Test-blind spots.** The fixture stubs `MutationObserver`, rAF and `setInterval` (`runtime-fixture.mjs:188-209`). The retry path and real mutation frequency are therefore unverified by `tests/icons`, and any O1 change needs native evidence.
7. Minor:
   - `canonicalCategoryName(record.categories[0], [...groups.keys()])` allocates an array per record (`ZenIconRegistry.mjs:203-205`).
   - `CSS.escape` is applied in a selector built for each category click (L668). This is fine.

## 4. Divergence: dev, published, installed

| Pair | Result [measured, CRLF-normalised, all files] |
|---|---|
| PUB ↔ INS | **3,401 / 3,401 identical.** PUB has CRLF in its working tree (`core.autocrlf`; the index is LF: `git ls-files --eol` shows `i/lf w/crlf`). INS is LF. Raw byte sizes differ only because of line endings (e.g. runtime 48,590 vs 47,295 B = +1,295 lines). |
| DEV `dist/sine/zen-icons` ↔ INS | 3,399 identical. Differences: `README.md` (dist 2,604 B, older text) and `CUSTOM-ICONS.md` (dist built 18:42, before `docs/zen-icon-packs.md` was edited at 18:43). `package-inventory.json` (495 KB) exists only in dist and is correctly not published. |
| DEV `src/zen-icons-sine/*.mjs` ↔ dist | Identical; every module is shipped. |
| DEV `sine/zen-icons/README.md` ↔ PUB/INS README | **Differs.** The published README was edited outside DEV and never back-ported. A rebuild from DEV would regress the README. |
| INS `mods.json` | `zen-icons-local` is 0.3.0-rc.4 and enabled. No second Zen Icons copy is installed. |

The DEV git history cannot be traversed (missing parent `e66e763…`, as already known), so I could not compare DEV's tracked state for the mod against a commit. The comparisons above use working-tree files only. The uncommitted DEV changes are in Zen-fork native sources, not in the Sine mod's shipped files.

## 5. Prioritised refactor plan

The recommendation is **targeted fixes**. A broad refactor, such as a rewrite of `runtime.sys.mjs` or of the module layout, would put the well-tested picker, selection-bridge and storage-migration logic at risk without addressing more cost than fixes 1-3 do. The 1.3k-line runtime is dense but coherent.

| P | Change | Value | Risk | Protecting tests | Native check |
|---|---|---|---|---|---|
| 1 | **Narrow and coalesce O1.** (a) Observe only the tab/folder container (`#tabbrowser-arrowscrollbox` / workspaces) plus the folder subtree, not `documentElement`. (b) Gate `childList` records on whether they add or remove `zen-folder` or `img[src]` matching `customSourceParts`. (c) Debounce the sweep to one per idle callback or rAF. (d) Treat `src` changes on `.tab-icon-image` as relevant only if old or new value is a custom source. | Removes the O(tabs) sweep on favicon churn and arbitrary chrome mutations: the main standing cost. | Med. Folder recolour, BZF colour bridge timing, and the custom-image fallback must still fire. | `audit-regressions`, `round1/round2-regressions`, `persistent-storage`, `sine-folder-presentation`, `category-artwork` (the fixture exposes `observerCallback`). **Add** tests for an irrelevant mutation (no sweep) and coalescing. | **Yes.** Disposable profile: BZF colour change, folder icon set/clear, missing custom image fallback, and a session with many tabs. Compare Gecko profiler sweep counts before and after. |
| 2 | **Run the migration once.** Call `migrateNativeCustomChoices` once when `customStoragePrepared` flips to true, and drop it from `refreshCustomImages`. Skip `canonicalSource` in `refreshFolder` when `href` is unchanged since the last visit (cache per folder in `folderStates`). | Removes the per-tab loop and per-folder XPCOM churn from every sweep. | Low | `persistent-storage.test.mjs`, `audit-regressions` | Light: a legacy-value fixture in a disposable profile |
| 3 | **Cache emoji and base records at module scope.** Build `baseRecords` once per process, lazily on the first `initialize`. | Faster opening of additional windows, and one set of records in memory instead of one per window. | Low (records are already treated as immutable) | `sine-picker-model`, `audit-regressions` | Open a second window and confirm the picker works there |
| 4 | **Picker:** debounce search by about 100 ms; stop spread-copying records in `indexRecords` (precompute category aliases into a side map) so the `WeakMap` index survives; memoise `snapshot()` per state; use one delegated click listener. | Smoother typing, roughly half the work per open | Low-Med | `sine-picker-model`, `combined-layout`, `picker-defaults`, `picker-css` | Manual picker smoke test (search, filter, category jump, save defaults) |
| 5 | Minify `ZenLucideIcons.mjs` in `build_sine_mod.mjs` (`JSON.stringify` without indentation). Optionally drop the stored `searchTokens`. | About −0.4 to −0.6 MB parse and download | Low | `ZenIconCatalogGeneration`, `sine-package`, `sine-deploy` | No |
| 6 | Back-port the PUB `README.md` and `CUSTOM-ICONS.md` into DEV (`sine/zen-icons/README.md`, `docs/`), then rebuild `dist`. | Prevents a doc regression on the next build | None | `sine-package` | No |
| 7 | Add backup retention to `deploy_sine_mod.ps1` (keep the last N complete schema-2 attempts). Separately, **with user approval**, delete the 11 legacy schema-less backups (27 MB, no custom art). | Disk use and profile-backup noise | Low (a user decision; nothing is a sole copy) | `sine-deploy.test.mjs` | No |
| 8 | Remove the dead exports and fields listed in §2. | Clarity | Very low | Whole `tests/icons` suite. No test references `customIconValueToRelativePath`, `openCustomIconFolder` or `.preview(` [measured: grep] | No |
| — | Not recommended: merging the two Lucide sets, or moving persisted values to a new scheme. | Small gain | Breaks saved icons | — | — |

**Order:** 1+2 together (one release), then 3, then 4. Items 5-8 can ride along. All test runs are `npm run test:icons` in DEV. The O1 change must not be accepted on fixture evidence alone: the fixture stubs `MutationObserver`, so it cannot show real trigger frequency.

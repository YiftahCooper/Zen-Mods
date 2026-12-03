# Search Engine Select (SES) — performance / refactor audit

Date: 2026-11-07. Scope: read-only static audit. No builds, browsers, Marionette or native runs; no profiling.
Line refs: `R:n` = `search-engine-select-runtime.uc.js` (dev = published = installed, see §4); `S:n` = `src/switcher.js`;
`SS:n` = `src/sine-settings.js`; `M:n` = `src/manager.js`.

## Verdict

SES is **not a plausible primary cause** of tab-switch/urlbar lag. Its per-event handlers are O(1) or O(engines),
never O(tabs), and it has **no urlbar/input listener at all**. The one standing cost worth fixing is the
**document-wide subtree MutationObserver** kept alive for a one-time legacy migration (R:1114-1119). It can be
narrowed to `subtree:false` with identical guarantees (upstream appended its root directly to
`document.documentElement`, upstream line 451), and the existing tests already model that insertion point.
Everything else is minor. Recommendation: **targeted fixes, not a broad refactor.**

All cost estimates below are static reasoning; none was measured. A Gecko profile would be needed to rank SES
against the other 24 mods.

## 1. Runtime cost inventory (browser.xhtml, per window)

| # | Mechanism | Target / options | Fires on | Work per fire | Non-search pages? | Scales w/ tabs? | Severity |
|---|---|---|---|---|---|---|---|
| 1 | `rootObserver` MutationObserver (R:1114-1119, S:547-552) | `document.documentElement`, `{childList, subtree:true}` | **every** childList mutation anywhere in the chrome document (tab strip, urlbar result rows, menus, popups, sidebar, other mods' DOM) | Gecko must build a MutationRecord per change; callback runs `querySelectorAll('#search-engine-switcher-container')` on **every added element's subtree** (R:1107-1117) | Yes, always | Indirectly: startup session restore and any tab-strip/workspace DOM churn generate records; work ∝ mutations, not ∝ open tabs at rest | **Medium** (highest SES cost) |
| 2 | Tabs progress listener `onLocationChange` (R:1081-1089, 936-939) | all browsers via `gBrowser.addTabsProgressListener` | location change in **any** tab, incl. background SPA pushState; no `isTopLevel` filter (subframe reports possible, unverified) | background: one identity compare, return. selected: `new URL` + loop over matchers (~10-20 regex tests), then show/hide | Yes (hide path: style writes) | Event count ∝ background activity, cost per event O(1) | Low |
| 3 | `TabSelect` (R:932-935) | `gBrowser.tabContainer` | every tab switch | `_hide` + match + `_show` (rebuilds `<img>`+`<span>`, resets `img.src`) + `handleSplitOrGlance` **twice** (once inside `_show` R:909, again R:933) + ResizeObserver disconnect/observe | Yes (cheap hide path) | No | Low |
| 4 | `ResizeObserver` (R:1089, 950-962) | selected `<browser>` | after each observe (i.e. every tab switch) and every browser resize | `updatePosition`: outside split/glance only `removeProperty` ×2; in split/glance `getBoundingClientRect` | Yes | No | Low |
| 5 | Split/glance layout read (R:970, via R:948) | — | TabSelect, split events, resize, RO | **synchronous `getBoundingClientRect()` inside the TabSelect handler** when in split view or a glance tab, even when the switcher is hidden on a non-search page | Yes | No | Low-Med (only split/glance users) |
| 6 | `document` `click` (R:1089, 1011-1015) | chrome document, bubble | every chrome click | unconditional style write + `classList.remove` + `setAttribute('aria-expanded')`, even when the popup is closed | Yes | No | Low |
| 7 | `TabClose` (R:1087-1088, 870-876) | tabContainer | every tab close | `updatePosition` + new 500 ms timer per close (closing 50 tabs = 50 timers; each early-returns) | Yes | Per-close | Low |
| 8 | `resize` window, `ZenViewSplitter:*`, `ZenCompactMode:Toggled` (R:1089) | window | rare | `updatePosition` (resize also re-triggers RO → double call) | Yes | No | Negligible |
| 9 | Pref observers `enabled`, `engines` + obs `browser-search-engine-modified` (R:1145-1149) | prefs/obs | rare | full matcher rebuild + list rebuild | — | No | Negligible |
| 10 | Drag `mousemove` (R:1066-1072) | document, only during drag | drag | reads `offsetHeight` after writing `style.top` each move (layout thrash, drag only) | — | No | Negligible |
| 11 | Timers | `schedulePosition` 500 ms (R:870), icon fetch 8 s (R:256, settings only) | event-driven, tracked in `_timers` and cleared on destroy | — | — | — | None (no intervals/polling) |

Not present: no urlbar/`input`/`keydown` listeners in the browser window, no `setInterval`, no
`requestAnimationFrame` loops, no attribute observers, no per-tab state.

Startup per window: `getVisibleEngines()` is awaited twice (R:879 via `allSearchEngines(true)`, R:1043), and
`readEngineSettings()` JSON-parses the engines pref 2-3 times. Fine for one-off cost.

about:preferences only (not browser windows): `mountSineSettings` adds a second **subtree** MutationObserver on
the preferences document (SS:31-32, R:747-748) whose callback runs a whole-document attribute-selector
`querySelector('[mod-id="search-engine-select"] …')` per mutation batch (R:731). Sine's mod list rebuilds a lot of
DOM, and SES's own `render()` mutations re-trigger it (converges). Low; confined to the settings tab while open.

CSS (style.css, 366 lines): ID-scoped, no `:has()`, no `backdrop-filter`, no global selectors beyond four `:root`
variables with `-moz-pref` media. `transition: all` on the button/span/handle (lines 93, 117, 131) only animates
the switcher itself. Negligible.

## 2. Dead code / baggage (with proof)

| Item | Evidence | Note |
|---|---|---|
| Deep-link auto-open `?searchEngineSelectSettings=1` (R:742-745, SS:26-28) | The only producer, `openTrustedLinkIn('about:preferences?searchEngineSelectSettings=1#sineMods')`, exists only in `.publication/pre-user-fixes-20260930-131119/src/switcher.js:540`; no current source, test or README references it. `published-1.1.34.json` already says "deep-link auto-opening … unverified". | Dead; it also writes `data-ses-settings-shown` on the prefs root and synthesises a click. Safe to delete. |
| `openLink` destinations `new tab`, `new window`, `incognito/private`, `vsplit/hsplit` (R:780-817) | Only `background tab`, `glance`, `current tab` are ever passed (R:988-992). | Upstream utility baggage; the `vsplit` branch also reaches into `gZenViewSplitter.splitTabs`. |
| `parseElement(…, "xul")` branch (R:68-69) | No caller passes `"xul"`. | Upstream utils. |
| `host` / `"Unknown search"` fallback (R:920-922) | `matchUrl` results are always `{engine, term}` (R:435); `engine` is always truthy. | Dead branch. |
| `PREFS.debugMode` setter, `enabled`/`rememberPosition` setters (R:138-142, 169-177) | No callers. | Trivial. |
| `escapeXmlAttribute` + `parseElement` for `<span>`/`<img>`/option HTML (R:922, 1049-1053) | Works, but parses HTML through `DOMParser` per render; `createElement`+`textContent` is the modern equivalent. | Style, not perf-material. |
| Persistent legacy `rootObserver` (R:1103-1121) | Its purpose (README:65, `tests/hot-update.test.mjs`) is to reclaim roots from pre-1.2.1 code still resident **in the same session** after Sine hot-updated to the renamed entry. Installed folder contains only `search-engine-select-runtime.uc.js` (no legacy entry), so after any browser restart there is nothing to reclaim. | Keep the one-shot `removeOrphans(document)`; narrow or drop the observer (see §5). |
| `setInitialPrefs()` writing user-branch defaults each window (R:1143, R:129-132) | `enabled`, `remember-position`, `debug-mode` already have Sine defaults in `preferences.json`; only `y-coor` lacks one. | Harmless pref-file noise. |

Dev-folder baggage (none of it is published; `.gitignore` excludes `upstream/`, `.publication/`):
`upstream/search-engine-select.uc.js` is byte-identical to `tests/fixtures/upstream-1.1.32.js` (sha256 8c3ac2f6…);
`.publication/` (484 KB of pre-1.2 snapshots), `artifacts/release-1.3.0|1.3.1` (318 KB), `.npm-cache/` (15 MB, in the
project root rather than `.backup-scratch/`), `.backup-scratch/` (65 MB). Not proposing deletion; retrospective cleanup
needs separate scope.

Published package (8 files): all are used or legitimately carried (`LICENSE` is required by upstream MIT; `README`
is the manifest `readme`). `.gitignore` and `UPSTREAM.json` ship into the installed folder because Sine copies the repo
tree; tiny and harmless.

Debug code: `PREFS2.debugLog/debugError` (7 call sites) gated by the `debug-mode` pref; no unconditional `console.*`.

## 3. Quality issues / latent bugs

1. **Init failure is terminal for the session** (R:853-855). If `getVisibleEngines()` throws at startup (search
   service not ready, `moz-src:///toolkit/components/search/SearchService.sys.mjs` path moved in a Gecko update, R:765),
   `destroy()` runs and nothing retries: `refreshEngines` early-returns when `_container` is null (R:1017), so even a
   later `browser-search-engine-modified` won't recover. Only toggling the pref or restarting does. Medium (silent).
2. **Saved position not clamped on restore/resize.** `y-coor` is saved as px (R:1077) and applied verbatim
   (R:1028); the `resize` handler only adjusts split-pane x (R:963-974). A position saved in a tall window can sit
   off-screen in a shorter one. Low; needs a native check.
3. **Unescaped pref interpolated into chrome HTML**: `style="top: ${PREFS2.yCoor};"` (R:1028, S:461). Only the user
   can set the pref, so this is robustness, not security. Use `style.top = …` after creation.
4. **Popup may not close on clicks inside page content.** The dismiss handler is on the chrome `document` (R:1089);
   clicks in a remote `<browser>` don't bubble to the chrome document. Probable upstream behaviour; unverified natively.
5. **Private Zen internals**: `gZenViewSplitter._data[currentView].gridType` (R:943), `gZenUIManager._lastClickPosition`
   (R:793). Breakage is caught/benign but silently drops split/glance positioning.
6. `onLocationChange` ignores `webProgress.isTopLevel` (R:936). Result stays correct because it re-reads the top
   `currentURI`, but iframe navigations on search pages can redo the icon rebuild. Low.
7. Every `_show` rebuilds the `<img>` and restarts its favicon fallback chain (R:917-925, R:44-56), including
   possible `origin/favicon.ico` or `s2.googleusercontent.com` requests for native engines without icons (R:32-39).
   This runs on every same-document URL change of a search page (Google/YouTube pushState). Low; cache the rendered
   engine key and skip if unchanged.
8. `destroy()` leaves `_currentSearchInfo` and `_engineCache` populated (R:862-869). Harmless today.

No correctness issues found in the engine-settings validation/merge code (manager/engines); it is defensive and
well covered by tests (`settings-draft`, `normal-engines`, `presets-icons-tabs`, `user-fixes`, `icon-download`).

## 4. Divergence: dev vs published vs installed

| Compare | Result |
|---|---|
| Dev runtime vs `src/*` | Identical: in-memory re-run of `build.mjs` concatenation (no write) equals the runtime file. |
| Dev vs installed (8 package files) | **Byte-identical** (raw sha256 equal, including CRLF in the `.js`/`.css`). |
| Dev/installed vs published git tree | Identical after CR stripping (`core.autocrlf=true` explains size deltas, e.g. LICENSE 1070 vs 1092). |
| Published git | HEAD `ba5254c` = local `origin/main`, clean worktree (no fetch done; remote freshness not re-read). |
| Version | 1.3.3 everywhere (`theme.json`, script header). Installed copy dated 2026-10-20. |

No drift. Dev-only material (src/, tests/, build.mjs, package.json, upstream/, .publication/) is intentionally unpublished.

## 5. Prioritised plan (targeted fixes)

| P | Change | Value | Risk | Protecting tests | Native check |
|---|---|---|---|---|---|
| 1 | `rootObserver.observe(documentElement, {childList:true})` (drop `subtree`); in the callback check `node.id` directly instead of `querySelectorAll`. Optionally only install it when the startup sweep found an orphan **or** disconnect after the first idle period. | Removes SES's only document-wide observer; cuts record creation for all chrome DOM churn. Same guarantee: upstream appended to `documentElement` (upstream:451), and `tests/user-fixes.test.mjs:7-10` + `hot-update.test.mjs` insert there too. | Low | `user-fixes` "orphan and late legacy…" (84-90), `hot-update` legacy session, `lifecycle` | Optional: one hot-update + restart in a disposable profile. A profiler comparison would quantify the gain. |
| 2 | Make init retryable: on failure, keep the pref/obs listeners and retry on `browser-search-engine-modified` (or one delayed retry). | Fixes silent dead-for-session state. | Low-Med (lifecycle generation logic) | `lifecycle`, `hot-update`, add a "getVisibleEngines rejects once" case to the harness | Yes: confirm on a cold start that SES still appears. |
| 3 | Gate cheap paths: `handleTabSelect` → single `updateSwitcherVisibility()`; call `handleSplitOrGlance`/`updatePosition` only when visible; skip `_show` DOM rebuild when engine key unchanged; make the document click handler return early when the popup is closed; one coalesced `schedulePosition` timer. | Removes the forced layout during tab switches in split/glance and redundant writes. | Low | `interaction`, `user-fixes`, `presets-icons-tabs`, `browser-qualification.mjs` (Chromium, simulated) | Yes for split view + glance positioning (Gecko geometry is not proven by jsdom/Chromium). |
| 4 | Remove the dead deep-link block, unused `openLink` destinations, `xul` branch, `host` fallback, unused setters. | Less code to port/merge; removes a synthetic `click()` on the prefs page. | Very low | Full `npm test`; `node build.mjs --check` | Settings dialog opens normally from Sine. |
| 5 | Clamp `y-coor` on create/resize; set `style.top` via property, not HTML interpolation. | Fixes off-screen restore. | Low | `user-fixes` drag cases | Yes (resize a window after dragging). |
| 6 | (Optional) Narrow the about:preferences observer to the Sine mods container once found. | Settings-page only. | Low | `sine-settings`, `settings-draft` | Yes (Sine's async card build). |

**Broad refactor: not recommended.** The fork is already restructured (src modules + build, versioned v4 settings
schema, owner/unload protocol) and has ~16 jsdom test files plus a Chromium qualification. The remaining upstream
style (comma-chained statements in R:1061-1099, `_boundListeners` bag) is ugly but cheap and well-tested; rewriting
it buys readability, not performance, and resets native verification of glance/split/drag that a static audit cannot
re-prove. Do P1 (biggest, smallest), then P2/P3 together with a single native acceptance pass.

**Upstream merge complications** (already significant, independent of this plan): the runtime differs from
upstream 1.1.32 in ~911 diff lines against a 513-line original; the entry file is renamed
(`search-engine-select-runtime.uc.js`, kept stable on purpose — do not rename again); detection uses fork-only
matcher/specificity logic and a fork-only pref schema (`extension.search-engine-select.engines`, v4); `theme.json`
homepage/readme point at the fork. Upstream changes must be ported by hand into `src/switcher.js`. P1-P5 touch only
code the fork already owns or upstream-era utilities, so they don't make merging harder; P4 (deleting upstream
utilities) slightly widens textual divergence, which is irrelevant at this level of drift. Upstream's current HEAD was
not checked (offline audit; `UPSTREAM.json` pins `b58353d`, retrieved 2026-09-29).

## Proof status

- Proven (static): file identity across dev/published/installed; observer/listener inventory; dead-code callers;
  upstream insertion point; tests' insertion point.
- Inferred, unmeasured: relative cost of #1 vs other mods; subframe `onLocationChange` delivery; content-click dismissal;
  off-screen restore.
- Not done: profiling, native Zen run, remote readback of GitHub.

# Define Word — performance / refactor audit (2026-11-07)

Read-only source audit. No builds, browsers, Marionette or native runs. All line numbers are from the real
dev source `<workspace>\Zen-Mods\define-word\` (see §4: the requested `Define-Word\` folder is a
stale prototype) unless prefixed `uc:` = published/installed bundle `define-word.uc.js` (identical content).

**Verdict:** Define Word is very unlikely to contribute to the suspected lag. The content-side actor does **nothing**
in idle frames: no event listeners, observers or timers. Chrome-side idle work is a fixed set of O(1) listeners per
browser window. None of them scales with the number of tabs. A broad refactor is not justified for performance. Do
the few targeted fixes in §5. Two latent bugs, stale module cache-busting and duplicate Merriam-Webster requests,
matter more than any performance item.

## 1. Runtime cost

### 1a. Content side (every frame, `allFrames:true`)
- Registration: `src/selection.sys.mjs:22-30` calls `ChromeUtils.registerWindowActor('DefineWordV031', {parent, child,
  safeForUntrustedWebProcess:true, allFrames:true, matches:[http, https, file]})`. The `child` entry has **no
  `events` key**. Nothing in the source asks Gecko to attach DOM listeners in content documents.
- `actors/DefineWordChild.sys.mjs:3-24` is a single `receiveMessage` handler for `DefineWord:GetSelection`. It reads
  `activeElement` or `getSelection()` plus one `getBoundingClientRect` and `toScreenRectInCSSUnits`, and only runs
  when queried. `actors/DefineWordParent.sys.mjs:1` is an empty class.
- The only places that send queries are `selection.sys.mjs:15` (context-menu path, 250 ms race) and `:52`
  (shortcut path). Both fire only on a user invocation (shortcut or the "Define" menu item).
- **Per-frame idle cost: none (source-proven).** By Gecko design (platform knowledge, not measured here), a
  JSWindowActor child without `events` is created lazily on the first `getActor()`/`sendQuery`. Its module loads in
  a content process only on the first query in that process. `allFrames`/`matches` are checked only at that point.
- Startup: one `registerWindowActor`, broadcast once per session. `selection.sys.mjs:69-72` keeps a module singleton
  (shared ESM, so one registration across all windows), with owner refcounting at `:21-23` and `:67`.
- Severity: **None**. The `allFrames:true` concern from the brief does not apply to this mod.

### 1b. Chrome side, per browser window (fixed count, independent of tab count)
| Listener / work | Evidence | Idle behaviour | Severity |
|---|---|---|---|
| `window` keydown (shortcut) | `shortcut.mjs:29`, `uc:804` | Compares code and modifiers, then returns. `findConflict` (`querySelectorAll('key')`) runs only on an exact match (`:26`) | Negligible |
| `TabSelect` → `close()` | `controller.mjs:71,74`, `uc:1569` | Runs on **every tab switch, even with no popup**. Bumps the generation counter, clears a timeout, and makes about 14 `removeEventListener` calls plus a `removeAttribute` (`position.mjs:38`, `resize.mjs:36-41`). Only then does `popup.close` return because `!active` (`popup.mjs:36`) | Negligible (cheap, but avoidable) |
| `TabClose`, tabs progress `onLocationChange` | `controller.mjs:72-76`, `uc:1570-1571` | One browser identity comparison per event, across all ~296 tabs | Negligible |
| `window` resize → resizer `windowResized` | `resize.mjs:94,97`, `uc:576,594` | **Runs while idle.** `constrainHeight()` (`resize.mjs:17-24`) calls `geometry()`: `getBoundingClientRect` on the hidden shell plus `getComputedStyle` on panel and panelContent. That forces a style/layout flush, then it writes `shell.style.maxHeight`, which is a read-then-write pattern | Low (OS window resizes only) |
| `window` resize → positioner `fit` | `position.mjs:53`, `uc:717` | Returns at once when closed | Negligible |
| ResizeObserver on the popup shell | `position.mjs:54` | Observes a hidden element; the callback returns early | Negligible |
| Pref-branch observer `extension.define-word.` | `entry.js:47-48`, `uc:1763` | Fires only on pref writes. Each popup resize stop or keyboard-resize step writes `popup-size` (`entry.js:44`, `resize.mjs:42,91`). That triggers `readSettings` plus `shortcut.update` → `findConflict` over every `<key>` **in every open window** | Low (user-triggered) |
| `contentAreaContextMenu` popupshowing | `controller.mjs:63,70` | String work per context-menu open | Negligible |
| Observer-service topic `define-word-credentials-changed` | `entry.js:49-50` | Event-driven only | Negligible |

- No `setInterval` calls, no polling, and no timers while idle. The only timers are the 350 ms suggestion debounce
  (`controller.mjs:22`) and the 10 s lookup deadline (`lookup.mjs:13`), both started by user action.
- Startup per window: the 92 KB IIFE is parsed and run in each browser window and also in about:preferences
  (`theme.json` include list). Work done:
  - builds the provider Map;
  - eagerly creates the menu item and the full popup DOM, about 40 nodes plus 8 resize buttons, and appends it to
    `#mainPopupSet` (`controller.mjs:5,16`, `popup.mjs:12-24`);
  - registers the listeners above.

  The login manager is **not** touched at startup (`credentials.sys.mjs:4` runs only on `get/set/remove`).
  Severity: Low.
- about:preferences only: a MutationObserver on `document.documentElement` with `{childList, subtree, attributes,
  attributeFilter:['open']}` calls `mount()` → `querySelector` on every mutation batch (`sine-settings.mjs:28`,
  `uc:1627`). It runs only while a settings tab is open. Severity: Low.

## 2. Dead code / baggage
- `saveSettings` (`settings.mjs:12`) is used only by `tests/settings.test.mjs:2,6-7`. esbuild tree-shakes it from the
  bundle (0 hits in `uc:`). Runtime-harmless; remove it together with its test or keep it as a documented test seam.
- Hand-maintained version tokens no longer match the 0.3.4 release (see bug 3.1):
  - `ACTOR_NAME='DefineWordV031'` (`selection.sys.mjs:2`);
  - `?v=0.3.1` in `selection.sys.mjs:24-25`, `entry.js:37` and `DefineWordChild.sys.mjs:1`;
  - export aliases `DefineWordV031Child/Parent` (`actors/*:last line`);
  - `style.css?v=0.3.2` (`sine-settings.mjs:9`).
- The `openPopup` fallback (`position.mjs:56`) is unreachable on a XUL `<panel>`, which always has
  `openPopupAtScreen`. It is a test seam only.
- Duplicate frame-inset math: `position.mjs:9-24 size()` and `resize.mjs:4-16 geometry()` compute the same
  panel/panelContent padding and border sum. This is a refactor candidate, not dead code.
- **Not dead:** the parallel `mousedown`/`pointerdown` handlers (`position.mjs:53`, `resize.mjs:96`) are an
  intentional fallback. `tests/position.test.mjs:62` covers it.
- Legacy login-manager fallbacks (`credentials.sys.mjs:10,16,19`: `findLogins`, sync `modifyLogin`/`removeLogin`)
  are probably unreachable on Gecko 157–159. Unverified, low value, so leave them.
- No debug code: there are no `console.log` or `debugger` statements. The only `console.error` is in the init
  failure path (`entry.js:52`). No migrations exist; `tests/migration.test.mjs` is a package-identity test,
  despite its name.
- Published package (`git/Zen-Mods/define-word`, 11 files) is lean. Every runtime file is referenced:
  - uc.js, `src/selection.sys.mjs`, both actors, style.css, preferences.json, theme.json, svg, png;
  - `README.md` is required because `theme.json.readme` points at it;
  - `assets/README.md` is the Merriam-Webster mark attribution and should be kept.

  Nothing needs removing.
- Dev-tree baggage. Archive or clean only with separate authority; nothing here is the sole copy of source:
  - `Zen-Mods\define-word\tests\native\__pycache__\*.pyc`;
  - `artifacts\` (0.3.1-era JSON from 2026-10-01);
  - `screenshots\settings.png`, which the published README does not reference;
  - `.backup-scratch\` (correctly classified as scratch);
  - `.gitignore` lists none of these except `artifacts/`.
- The whole `<workspace>\Define-Word\` tree is a superseded 0.1.1 prototype (§4). It includes
  `node_modules`, `.npm-cache`, docs and `tools/profile-install.ps1`.

## 3. Quality issues / latent bugs
1. **Stale module URLs survive in-session updates (Medium, latent).**
   - Commit `e213de4` (0.3.4) changed `src/selection.sys.mjs` to add `safeForUntrustedWebProcess:true` but kept the
     URL `selection.sys.mjs?v=0.3.1`. The actor and child URLs are also unchanged.
   - ESM modules are cached by URL in the shared system global. After a Sine in-session update or unload/reload
     (`supportsUnload:true`), `importESModule` (`entry.js:37`) therefore returns the **old** module until a restart.
   - Across restarts, whether the startup cache can also serve stale text for these profile-backed `chrome://`
     URLs is unproven.
   - The native passes in the README ran on fresh disposable profiles, so they do not cover the in-place update
     case.
   - Fix: derive one version constant at build time from `package.json` and use it in every URL and in the actor
     name.
2. **Duplicate Merriam-Webster requests (Medium, quota).**
   - `controller.mjs:43-44` fires `suggest()` and `lookup()` in parallel on every lookup.
   - For `mw-*`, both call the same URL `dictionaryapi.com/.../json/<q>?key=` (`merriam-webster.mjs:42,49`).
     Each definition therefore costs 2 key requests, plus 1 per debounced keystroke while typing.
   - Each of those calls also performs a login-manager search (`lookup.mjs:16`).
   - Fix: when the provider's suggest and lookup endpoints coincide (MW), skip the parallel suggest; line 49
     already renders `definition.matches`. Academy was not checked for the same pattern.
3. **Popup may close on in-page navigation (Low–Medium, needs native check).**
   - The progress listener `onLocationChange(browser)` (`controller.mjs:72`) closes on *any* location change of the
     origin browser.
   - It does not filter `webProgress.isTopLevel` or `LOCATION_CHANGE_SAME_DOCUMENT`, so SPA pushState/hash
     changes, and possibly subframe navigations, dismiss the popup.
   - `selection.isCurrent()` already guards real document replacement, which makes this listener largely
     redundant.
4. **Shadow-DOM inputs are not captured via the shortcut (Low).**
   - `DefineWordChild.sys.mjs:6` uses `document.activeElement`, which retargets to the shadow host. Text selected
     inside an `<input>` or `<textarea>` within a shadow root falls through to `getSelection()`, which returns an
     empty string.
   - The context-menu path is unaffected because it uses Gecko's `selectionInfo.text`.
5. **Shortcut conflicts are silent in the browser (Low).**
   - `entry.js:46` passes `onConflict:()=>{}`. If another mod or Zen later binds Ctrl+Alt+D, the shortcut just
     stops working; only Configure shows why (`settings.mjs:89`).
6. **Pref-write fan-out (Low).**
   - Saving the popup size or the provider re-runs `shortcut.update` → full `<key>` scan in every window
     (`entry.js:47`).
   - The observer could ignore `popup-size`, `english` and `hebrew` (the observer's `data` argument names the pref).
7. Verified-on versus running: the README's native evidence is Zen 1.23.2b / **Gecko 157.0.1**, while the user
   runs Gecko 159. Not re-verified here.
8. Credentials handling looks sound:
   - keys are stored in the login manager under origin `https://define-word.invalid`, realm
     `define-word:<provider>`, and limited to an allowlist of 3 providers (`credentials.sys.mjs:1-4`);
   - they are fetched only at lookup time;
   - requests go out with `credentials:'omit'`, `redirect:'error'`, `no-referrer` and a host allowlist
     (`uc:4-60`, `providers/http.mjs`);
   - the settings inputs are `type=password` with reveal and conceal-on-destroy.

   Merriam-Webster keys necessarily travel in the URL query (the provider requires it). No key values were read.

## 4. Divergence (SHA-256, CRLF-normalised)
| Copy | Version | Status |
|---|---|---|
| `Programming\Zen\Define-Word\` (named in the brief as dev source) | **0.1.1** (banner, package.json, theme.json) | **Stale prototype from 2026-09-29.** Missing position, resize, academy, milog and lexicala; actor `DefineWord` with no version. Not the source of anything shipped |
| `Programming\Zen\Zen-Mods\define-word\` | 0.3.4 | **Real dev source + 22 test files** (161 `test(` calls; README claims 158). Runtime files are byte-identical to the installed copy |
| `git\Zen-Mods\define-word\` (HEAD 53c905d; last DW commit 825543b) | 0.3.4 | Clean tree. Content-identical to dev/installed. The only byte differences are line endings (`core.autocrlf=true`; index stores LF for uc.js, selection, css, theme and README, CRLF for the actors and preferences) |
| Installed `<everyday profile>\sine-mods\define-word\` | 0.3.4 | Byte-identical to the dev runtime files (11 files) |

- Whether `define-word.uc.js` matches `src/` was **not** rechecked: that needs `node build.mjs --check`, which is
  excluded by the no-builds rule. File mtimes are from a single batch (2026-10-15 21:49:24), which is consistent
  with a single build-and-copy.
- Recommendation: point future audits and the TODO at `Zen-Mods\define-word`, and archive `Define-Word\` so it
  cannot be mistaken for source.

## 5. Prioritised plan (targeted fixes; no broad refactor)
| # | Change | Value | Risk | Protecting tests | Native check needed |
|---|---|---|---|---|---|
| 1 | Generate one `VERSION` constant at build time. Use it in `?v=`, `style.css?v=` and the actor name (or drop the versioned actor name and unregister on unload) | Removes stale-module hazard 3.1 | Low–Med: actor rename touches registration and unload | `package.test.mjs` (resource paths; currently asserts 6 distinct paths), `selection.test.mjs`, `selection-actor.test.mjs` | Yes: in-place update in a disposable profile, then shortcut on an isolated-process site and inside an iframe |
| 2 | Skip the parallel `suggest` when it would duplicate `lookup` (MW). Optionally cache the credential per lookup | Halves MW key usage | Low | `controller.test.mjs`, `lookup.test.mjs`, `lookup-popup.test.mjs`; add a "one MW request per lookup" test | No (transport stub is enough) |
| 3 | Gate idle handlers: `windowResized` and the TabSelect `dismiss` return when the popup is closed (`if(!opened)` / `isOpen()`) | Removes the only idle forced flush | Low, but keep the window-shrink clearance behaviour | `resize.test.mjs:18`, `position.test.mjs:146`, `interaction-review.test.mjs`, `controller.test.mjs:24` | Light: shrink the window while the popup is open and while it is closed, then reopen |
| 4 | Progress listener: ignore same-document and non-top-level changes (or remove it and rely on `isCurrent`) | Fewer spurious closes on SPAs | Low–Med | `controller.test.mjs` cancellation/navigation tests | Yes: popup over an SPA that calls pushState |
| 5 | Pref observer: react only to `shortcut`, `show-icon` and `text-size` | Avoids the `<key>` scan fan-out | Low | `settings.test.mjs`, `shortcut.test.mjs` | No |
| 6 | Optional: build the popup lazily on first `define()`; share the inset helper between position and resize | Small startup and maintainability gains | Medium: geometry code has delicate native history (resize-reopen bugs in 0.3.1–0.3.4) | `position.test.mjs`, `resize*.test.mjs` | Yes: the full popup geometry pass. **Defer**; the value is small |
| 7 | Hygiene (separate authority): archive `Define-Word\`; remove `__pycache__`; add `.backup-scratch/`, `screenshots/`, `__pycache__/` to `.gitignore` | Clarity | None | — | No |

Candid assessment: the codebase is small (954 source lines) and already defensive (generation tokens,
AbortControllers, deadline races). Its weaknesses are density (one-line functions and very long lines) and
manually managed version strings, not architecture. For performance, items 3 and 5 are the only changes, and their
measurable effect will be near zero. When hunting the 296-tab lag, rank this mod near the bottom. Items 1 and 2 are
correctness and quota fixes worth doing on their own merits.

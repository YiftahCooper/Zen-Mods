---
name: zen-sine-mod-dev
description: Use when writing, reviewing, refactoring, profiling or testing Zen Browser Sine mods in this repository or its forks (chrome .uc.js/.uc.mjs scripts, chrome.css, theme.json, preferences.json, JSWindowActors), especially anything touching tab events, MutationObservers, timers, layout reads or native disposable-profile tests.
---

# Zen / Sine mod development

The performance rules come from the November 2026 audit of these mods
(`development/perf-audit-2026-11/`). Everyday profiles can hold hundreds of tabs,
so any work that scales with the number of tabs runs hundreds of times per event.

Rules marked **(checked 2026-12-03)** were re-tested on Zen 1.25b (Firefox 161) in a
disposable Linux profile. Re-check anything here after a Zen update before relying on it.

## Hard boundaries

- Never launch, attach to, or write to the owner's everyday Zen profile. Test only in new
  disposable profiles, started `-headless -no-remote -new-instance -profile <scratch>`
  **(checked 2026-12-03)**.
- `main` of Zen-Mods is what Sine installs from, so pushing to `main` ships to every user,
  the owner's everyday browser included. Work on a branch. `AGENTS.md`, under "Publishing",
  says when you may merge and install. Submit to the Sine marketplace only after the owner accepts.
- Keep run output in the repository's `.backup-scratch/` folder, which is gitignored.
- The repository is public: no profile names, personal paths, keys or tab URLs in commits.

## Performance rules for chrome scripts

1. **Tab events must not cost O(all tabs).** Handle `event.target` only. Rebuild
   everything only on startup, on a pref change, or on a workspace switch.
2. **Filter `TabAttrModified`** by `event.detail.changed` against a `Set` of the
   attributes you actually use. Most events are `busy`, `progress`, `label` or `image`
   **(checked 2026-12-03: a reload fires `busy`, `progress`, then both)**.
3. **Filter progress listeners** to top-level document loads: `webProgress.isTopLevel`,
   plus `STATE_STOP` with `STATE_IS_WINDOW` or `STATE_IS_DOCUMENT`.
4. **Keep MutationObservers narrow.**
   - Observe the smallest container, not `document`.
   - Avoid `subtree:true` on the tab strip.
   - Use `attributeFilter`.
   - Never observe `characterData`, because tab labels churn.
   - Check `node.nodeType` and `node.id` or `classList` before running `querySelectorAll`
     on added nodes.
   - Disconnect the observer when the feature is disabled.
5. **Don't poll.** Use events instead of `setInterval`. If a fallback timer is truly
   needed, make it long (≥10 s) and run it only while the window is active and visible.
   Bound retries with backoff, and track them so you can clear them.
6. **Write only on change.** Use `setAttributeIfChanged` / `setStylePropertyIfChanged`
   helpers. A redundant attribute write still fires observers and restyles.
7. **Read layout once, then write.** Do not call `getBoundingClientRect`,
   `getComputedStyle` or `elementsFromPoint` inside loops, on keypress, or while the
   element is hidden. Coalesce work with `requestAnimationFrame` or one timer. Mark
   scroll and resize listeners `{passive:true}`.
8. **Cache prefs.** Read them once, then update the cache from a pref observer.
9. **Call `SessionStore.setCustomTabValue` only when the value changed.** Each call marks
   the window dirty and schedules a full session save (the session file can be many megabytes
   in a heavy profile). Calls are batched into the next save, at most one per save
   interval (about 15 s while active), so the cost is an extra save, not one per call
   **(checked 2026-12-03 in SessionStore/SessionSaver source)**. Values set this way
   survive a restart **(checked 2026-12-03)**.
10. **Tab titles are text nodes.** A `childList` + `subtree` observer on the tab strip
    fires on every title change in every background tab. Attribute each record to its
    tab, and ignore records whose added and removed nodes are only text or labels.
    This was SAT 1.3.3's last hot spot: it cost about 7 s of parent CPU per 30 s with
    300 tabs.
11. **Listen to Zen's Space event, not only the DOM.** React to Zen's
    `ZenWorkspaceDataChanged` window event, deferred out of the dispatch, when Space
    (workspace) data changes through `gZenWorkspaces.saveWorkspace`. Zen Icons rc.5
    regressed by relying on the DOM and rc.6 fixed it. **(checked 2026-12-03:** the event
    fires on `saveWorkspace`; in that test the DOM also changed, so the DOM is not always
    silent, but it is not a reliable signal.)
12. **Don't wake sleeping tabs.** A tab restored lazily has an unbound placeholder
    browser. Reading `tab.linkedBrowser` itself is safe, and so are `currentURI` and
    `contentTitle` (served from session data), but touching properties such as
    `messageManager`, `webProgress`, `reload` or `permitUnload` inserts the real browser
    **(checked 2026-12-03)**. The full list is `#browserBindingProperties` in
    `Tabbrowser.sys.mjs`. To test whether a node is a tab, `'linkedBrowser' in node` is fine.
13. **Keep actor round trips rare.** Coalesce `sendQuery` calls per tab, and always
    clear "busy" state on timeout and on rejection.

## Mod lifecycle

- Sine can load a `.uc.mjs` twice in one window (upstream `CosmoCreeper/Sine#790`, still
  open on 2026-12-03). Make setup idempotent (a window-level guard) and unload cleanly.
- Mods run side by side: check changes against the owner's other mods that touch the same
  sidebar, Glance or menus.
- Zen has no official mod API. Feature-check every internal (`gZenGlanceManager`,
  `gZenWorkspaces`, ...) you call, and fail quietly (hide your UI) rather than break Zen.

## Testing

### Linux (WSL) runtime: the default

- `development/tools/setup-linux-zen.sh [version]` (zenprobe expects 1.28b) downloads the Zen Linux build into
  `.backup-scratch/zen-<version>-linux/` and adds Sine's loader. The 1.25b Linux build has
  the same BuildID as the Windows one.
- `development/tools/zenshot.py` draws a disposable Zen on a private Xvfb screen so menus and
  pop-ups show in screenshots (`scale=2` for README images); give each parallel run its own
  display number. Its and zenprobe's docstrings list pitfalls (quit hang, focus, restart prefs).
- `development/tools/zenprobe.py` starts a disposable headless profile with Sine from a
  checkout of the Sine fork at the pinned commit (default `../Sine`), and gives you a
  Marionette client. A profile starts in about 4 s.
- Most existing native harnesses below still default to the Windows Zen (`zen.exe`
  paths, `CREATE_NO_WINDOW`, Windows-only file attributes, PowerShell). Port a harness
  to Linux when you next need it; until then, use `zenprobe.py` for new checks.
- Python reading Zen's Linux `omni.ja` fails ("Bad magic number"): it is an optimised
  jar. Read Zen's source from the Windows `omni.ja` of the same build, or upstream.

### Facts that bite

- **Unit tests:** `node --test`. Node 24+ prints its summary as `ℹ tests N` / `ℹ pass N`,
  not TAP `# pass` **(checked 2026-12-03 on Node 26)**.
- **Marionette chrome context** needs the environment variable
  `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1` on the Zen process (Gecko 159+). Without it, chrome
  scripts fail with "System access is required", even with `--remote-allow-system-access`
  and `remote.allowSystemAccess` **(checked 2026-12-03)**.
- **Sine bootstrap fixture** (pinned Sine commit `fb0bd4ca6af888f10648e126947f7d1f82228433`;
  the fork's `main` has the same Sine code plus `everyday-tools/`):
  - `chrome/JS/` holds Sine `src/*`, plus `engine.json` and `locales/`.
  - `chrome/utils/chrome.manifest` contains:
    ```
    content userscripts ../JS/
    content locales ../JS/locales/
    content sine ../sine-mods/
    ```
  - Loads Sine (`window.SineAPI`) **(checked 2026-12-03)**.
  - `Zen-Site-Appearance-Toggle/tools/fetch-sine-fixture.py` rebuilds a hash-checked copy,
    but uses Windows-only file attributes; on Linux, use a Sine checkout instead.
- **Mod-relative chrome URLs:** actors or resources loaded from `chrome://sine/...` only
  work if the test profile registers `content sine ../sine-mods/` and stages the mod
  under `sine-mods/<id>/`. Otherwise child actors silently fail to load, and queries
  wait out their timeout.
- **Navigation race.** `WebDriver:Navigate` on a freshly added tab often returns while
  the tab is still `about:blank` (9 of 15 tries on 2026-12-03). After navigating, poll
  `WebDriver:GetCurrentURL` until it matches and `document.readyState` is `complete`.
- **Chrome CSP blocks `new Function()` / `eval`** in chrome windows **(checked
  2026-12-03)**. Load sources with `Services.scriptloader.loadSubScript` from a
  `chrome://` or `resource://` URL (a `file://` URL is refused as untrusted) or a sandbox.
- **Known failures listed in the November audit were on Zen 1.24.1b.** They have not been
  re-baselined on 1.25b. Before calling a failure a regression, rerun the same check on a
  baseline worktree of `main` (`git worktree add ../<repo>-main-baseline main`). Call it a
  regression only if the baseline passes.
- **Everything that tests goes through `development/tools/run-test.sh COMMAND...`:** one at a
  time across all agents, at most 3 CPUs and 4 GB. Never run suites or Zens side by side.
  One Zen peaks near 1.2 GB. The Better Zen Folders suite peaks near 0.8 GB with its
  2 workers; without a cap Node starts 11, each able to open its own Chromium.

### Harnesses by repo

| Mod | Unit | Native (disposable, headless) |
| --- | --- | --- |
| Site Appearance Toggle (fork repo) | `node --test` | `python tests/native_appearance.py` etc. (`tests/native_support.py`; Windows) |
| Better Zen Folders | `npm test` in `development/better-zen-folders` (about 1,375 tests; about 3 min) | `npm run test:python`; native fixtures under `tests/*native*` |
| Context Menu Editor | `npm test` in `development/context-menu-editor` | `npm run test:native` (`tools/run-native-tests.py`; stops at first failure) |
| Glance Controls | `node --test development/glance-controls/tests/*.test.mjs` (first install jsdom: the test prints the exact `npm install --prefix ...` command) | Linux: `python3 -I development/glance-controls/tests/native_follow_sidebar.py`; Windows: `development/glance-controls/tests/run.ps1 -SineChromePath <fixture> -ZenPath <zen.exe> [-TestModule ButtonOrderTest.sys.mjs] [-HotInstall]` |
| Glance Bubbles | (native only) | `python3 -I development/glance-bubbles/tests/native_bubbles.py` (Linux) |
| Zen Icons | `npm run test:icons` in `development/zen-icons` | `python tests/native/qualify.py --package dist/sine/zen-icons --sine-source <fixture> --bzf-source <bzf pkg>` |
| Search Engine Select (fork repo) | `npm test` | `python tests/native-probe.py --launch --output <new.json>` (its settings check uses `new Function()`, which Gecko 159+ blocks) |
| Define Word | `npm test` in `development/define-word` | `python tests/native/popup_probe.py` (see `tests/native/README.md`) |

## Benchmarking mod overhead (disposable)

`development/perf-audit-2026-11/tools/perf_ab.py <set...>` stages each set's mod
folders from `.backup-scratch/perf-ab-2026-11/<set>/` into a fresh headless profile.
It opens 300 tabs whose titles change every second, then measures parent-process
CPU (`ChromeUtils.requestProcInfo`) during title churn, tab switches and reloads.
Interleave the sets (`none old new none old new`), and run a `only-<mod>` set to
find which mod is responsible. Paths are set by `PERF_AB_*` environment variables.
It was last run on 2026-11-07 on Windows.

On Linux use `perf_ab_linux.py` next to it (same benchmark, disposable Zen from
`zenprobe.py`; sets under `.backup-scratch/perf-ab-2026-12/<set>/`). Its `--profile` charges
main-thread CPU to each mod's own code per phase, which is far less sensitive to other load on
the shared machine than the CPU totals **(checked 2026-12-10 on 1.25.1b)**.

To ask whether a cost grows with the tab count, use `perf_scaling_linux.py` (any `--tabs`,
`--static` titles, single tab events) and judge style and layout work by its counters (elements
restyled, frames reflowed), which don't move with load. To time Better Zen Folders per tab event,
use `bzf_event_cost.py`. The profiler sometimes drops every sample of BZF's code (about a third
of runs on 2026-12-11), so check each row before trusting a mod's own time
**(checked 2026-12-11 on 1.25.1b)**.

## Profiling the real browser (the owner does this; agents only read the result)

1. Open `about:profiling` and choose the "Firefox Platform" preset.
2. Press Ctrl+Shift+1, reproduce the lag for 10–20 s, then press Ctrl+Shift+2.
3. Choose **Download** (not Upload). The file contains the URLs of open tabs, so keep
   it local and never commit it.

## Release hygiene

- Bump the version in the script header, `theme.json` (`version`, `updatedAt`) and
  the README.
- The package in the monorepo must be byte-identical to the dev build (`cmp`). Run
  the build's `--check`.
- Clones use `core.autocrlf=false` (some committed files have CRLF line endings). Confirm
  the diff is the same with and without ignoring CR.
- Don't share one checkout between Windows git and Linux git: each distrusts the other's
  index, so the checkout looks fully modified until git re-reads every file. Use separate
  clones.

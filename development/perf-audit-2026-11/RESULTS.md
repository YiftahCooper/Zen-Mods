# Mod performance work: results (2026-11-07)

> Archived from the owner's working folder on 2026-12-03. Paths that pointed into that
> folder now read `<workspace>`. Branch names and results are as they were on 2026-11-07;
> the branches have since been merged. The benchmark tool has not been re-run since.

**Verdict.** In a disposable 300-tab Zen 1.24.1b profile, the new versions of the
five mods that watch the tab strip (Site Appearance Toggle, Better Zen Folders,
Zen Icons, Context Menu Editor and Glance Controls) add almost no background cost.
Define Word and Search Engine Select were also fixed, but were not in the benchmark. The old versions roughly multiplied
Zen's main-process work by 6 while background tabs were busy.

At the time (2026-11-07), all of this was on pushed feature branches: nothing had been
merged to `main`, installed in the everyday Zen, or published to Sine. (All of it has
been merged since.)

## What was measured

**Setup.** A fresh headless Zen 1.24.1b profile with the pinned Sine `fb0bd4c`.
It opens 300 tabs, and each tab changes its title every second, which gives
9,000 title changes per 30 s. The benchmark measures Zen's main-process CPU
time. "Old" means the versions on `main`. "New" means the branches below.
The sets ran interleaved (none, old, new, none, old, new), and each figure is
the mean of two runs.

| Main-process CPU | No mods | Old mods | New mods |
| --- | --- | --- | --- |
| 30 s of background title changes | 2.9 s | 19.1 s | 3.6 s |
| Reloading 60 background tabs | 2.2 s | 9.7 s | 1.9 s |
| Tab switch, 90th percentile | 18 ms | 43 ms | 18 ms |
| Opening 300 tabs | 13.0 s | 23.5 s | 14.0 s |

During title churn, the mods' own cost fell from about 16 s to about 0.7 s per 30 s.
Measuring each new mod alone showed that, before the last fix, Site Appearance
Toggle was responsible for nearly all of the remaining cost (see below).

- Tool: `tools/perf_ab.py`.
- Raw rows: `benchmark-final-round-2026-11-07.jsonl`.

**What this does not prove:**
- That your everyday Zen *feels* smoother. Real pages, your real profile and the
  painting work that a headless browser skips all differ.
- Anything about other mods that are not yours.

## Per mod

| Mod | Branch, head | Version | Unit tests | Native (disposable, headless) |
| --- | --- | --- | --- | --- |
| Site Appearance Toggle | `perf/event-driven-sampling` @ `8169961` | 1.3.3 | 228/228 | appearance and favicons: same results as the 1.3.2 baseline (see "Known failures") |
| Better Zen Folders | `perf/bzf-observers` @ `5f89a96` | 0.3.27 | 1373 pass, 3 expected skips | all automated probes pass, including restart and Sine disable/re-enable |
| Zen Icons | `perf/zen-icons-observer` @ `15de77c` | 0.3.0-rc.6 | 185 pass | 17/17 qualification cases, with BZF 0.3.27 |
| Context Menu Editor | `perf/cme-observers` @ `fd2471b` | 0.1.6 | 230/230 | 19/22 stages pass; the other 3 also fail on 0.1.5 |
| Glance Controls | `perf/glance-controls-queries` @ `454bbf0` | 0.4.4 | 8/8 | position 128/128, button order 20/20, hot install 128/128 |
| Define Word | `fix/define-word-0.3.5` @ `537e8a5` | 0.3.5 | 168/168 | loads and works in CME's Define Word stages (both load orders) |
| Search Engine Select | `perf/ses-observer` @ `d1bdd65` | 1.3.4 | 89/89 | the harness cannot run on Gecko 159 (see "Known failures"); it loads cleanly beside the other mods |

The repositories are under `<workspace>\git\`. Zen-Mods branches
live in the `Zen-Mods-*` worktrees.

### Regressions found by native testing, and fixed

- **Zen Icons rc.5:** a Space (workspace) saved with an old custom-icon path after
  startup was no longer migrated to the new location. rc.4 handled it. **rc.6 fixes
  it** by listening to Zen's own Space-data event.
- **Better Zen Folders 0.3.27:** after "Pin URL" from the tab menu, the tab's saved
  restore record kept "not pinned" until something else refreshed it. The pin itself
  was never lost. Fixed in the same version: the record now updates on the pin event.
- **Site Appearance Toggle 1.3.3:** not a functional regression but a missed hot
  spot. The GitHub-favicon contrast feature re-checked every tab whenever any tab
  title changed, costing about 7 s of CPU per 30 s by itself. It now re-checks only
  the tab that changed.

### Known failures (all also fail on the old `main` versions on this Zen)

- **SAT:** "legacy browser-theme default toggles to rendered light", and "real GitHub
  Dark transition reaches stock white source". The second needs the live GitHub site.
- **CME:** `menu-behavior`, "Selected native tab has no visible bounds" (headless
  geometry), plus `process-restart` and `legacy-import`.
- **CME harness:** on Gecko 159 the harness sometimes started a test before its test
  page had loaded. I fixed this in the local dev folder,
  `Zen-Mods\context-menu-editor\tools\native-sine-probe.py`. It is now in git at `development/context-menu-editor/tools/native-sine-probe.py`.
- **SES:** the settings harness uses `new Function()`, which Gecko 159 now blocks in
  browser windows. The harness needs rewriting; the 1.3.4 code itself is not the cause.

### Not proven yet (needs you, or a later session)

- Everyday-profile acceptance for every mod.
- Define Word's in-place update from 0.3.4 to 0.3.5 in a running session, with two
  windows open. The checklist is in the branch's README and commit.
- A real Merriam-Webster key, giving one request per lookup.
- SES split view, glance and drag behaviour in Zen (checklist in the SES commit).
- Physical mouse and keyboard input, and real RSS or GitHub live folders, for Better
  Zen Folders.

## Decisions that were open on 2026-11-07

1. **Accept and install.** After you try the branches, they can be merged to `main`
   and installed.
2. **CME B1, preference-family misattribution:** see `context-menu-editor.md`.
   Zen-native `zen.workspaces.*` and `uc.tabs.*` prefs are currently treated as
   SuperPins settings. The fix needs a policy choice about which preference families
   count as a mod's own.
3. **Better Pins:** not installed and its policies are undecided, so it got no changes.

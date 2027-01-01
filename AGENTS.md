# Rules for agents working on Zen-Mods

This repository is a public collection of Sine mods for [Zen Browser](https://zen-browser.app/).
The owner uses these mods every day and judges changes as a user, not by reading code.
Read this file, then the
`zen-sine-mod-dev` skill (`.claude/skills/zen-sine-mod-dev/SKILL.md`) before writing,
reviewing or testing mod code.

Private notes, with the owner's decisions and the open work, are in the folder that holds the
main checkout (from a worktree, find that checkout with `git rev-parse --git-common-dir`). If
that folder has an `AGENTS.md`, read it too before you start. Never copy from those notes into
this public repository.

## The owner's everyday browser is protected

- Never launch, control or change the owner's everyday Zen, its profile, or anything in
  Zen's application-data folders without the owner's explicit OK for that action.
- Build and test in fresh disposable profiles only, kept in `.backup-scratch/` (gitignored).
  `development/tools/setup-linux-zen.sh` and `development/tools/zenprobe.py` set one up on
  Linux or WSL; `development/tools/zenshot.py` draws it on a private virtual screen for
  screenshots and menus.
- Start every test suite and disposable Zen through `development/tools/run-test.sh`. It runs
  one at a time across all agents and caps it at 3 CPUs and 4 GB. Never go around it or run
  tests side by side to finish sooner: on 2026-12-22 that used most of the owner's memory
  while they were working. Rerun only the test files a change affects, then the whole suite
  once before release. This limiter takes the place of any shared queue for heavy jobs on the
  machine, so don't wait in that queue as well.
- In tests, never pass a whole fixture, tab or manager to `assert.equal` or `deepEqual`.
  When it fails, Node prints everything it links to, which used over 4 GB in seconds.
  Compare first: `assert.ok(manager.batch === null)`.
- A disposable test does not prove real-window geometry, behaviour next to the owner's
  other mods, or everyday acceptance. Say what was and wasn't proven; the owner's own
  everyday use is the final acceptance.
- When the owner reports a visual or UI symptom that could mean several things, restate it
  in their words and wait for confirmation before diagnosing.
- Don't widen scope from one mod to others without agreement.
- When you recommend changing a default, tell the owner what it changes in their own browser.
  In December 2026 they agreed to a new closing default for other users' sake, and found out
  later that their own folder tabs now needed two middle-clicks to close.

## What the owner wants in a mod

- **Fixes in proportion to the problem.** Improving a mod is welcome. Don't add code, and the
  risk that comes with it, for a case that hardly ever happens. What the mod costs while
  browsing (observers, timers, layout reads, startup work) matters more than its length.
- **One control for one feature.** Merge settings that steer the same thing, and use the
  control that fits how a user thinks about the choice.
- **Times are numbers** the user types, in milliseconds. Don't offer words such as "Slow" or
  "Normal" instead.
- **A menu icon only where the mod is sure it fits.** Keep the icons that extensions and other
  mods bring, and otherwise show none. Don't take away fitting icons.

## Publishing

- `main` is what Sine installs from. Pushing to `main` ships the change to everyone who
  installed the mod, the owner's everyday browser included. Work on a branch, and merge to
  `main` once the change has passed tests in a disposable Zen and an independent review,
  unless the owner asked to review it first. Installing into the everyday browser is
  a separate step the owner does or approves.
- Follow the layout rules in `README.md`: one self-contained folder per mod, each with its
  own `theme.json`, version, `updatedAt`, LICENSE and README, plus a row in the root table.
  Development tools, tests and notes go under `development/<mod>/`.
- Mod READMEs are for users, including people who have never used the mod or Zen's feature
  it changes: plain, short sentences; what it does and why; each feature and setting with its
  default; tips, limits and the Zen version it was tested on. Keep the Install section short:
  the folder URL, one line on Sine's unofficial-JS setting, and where the settings are (link the
  root README's Installation section for the rest). Mention a restart only when the mod really
  needs one. Developer detail (internals, test commands) goes in `development/<mod>/`.
- Screenshots: sharp (`zenshot.py` with `scale=2`), cropped to the feature, staged fictional
  content only, and checked by eye before committing. Keep the script that regenerates them
  in `development/<mod>/`.
- When a pull request, issue or comment in someone else's repository needs a change, edit the
  one that is there instead of adding another or opening it again. Keep it short and in plain
  words. Show the owner the exact text first.
- Don't refresh the Sine store submissions (`sineorg/store` pull requests #1487 to #1492) after
  each round of work. Each refresh sends the owner a batch of emails, and the store's star
  updates bring the merge conflicts back within hours. Refresh them once, when the store merges
  `sineorg/store#1524` or a maintainer starts reviewing the mods.
- The repository is public. Never commit profile names, personal paths, API keys, session
  files, profiler output or tab URLs.

## Things that shape all mod work here

- **No official API.** Mods hook into Zen internals (`gBrowser`, `gZenGlanceManager`,
  `gZenWorkspaces`, ...), which change between Zen releases. Feature-check what you use
  and fail quietly. Re-check mods after each Zen update.
- **Mods run side by side.** Most of them change the same tab sidebar, Glance and menus,
  so check changes against the others.
- **Sine bugs to design around** (upstream, open on 2026-12-14):
  - `CosmoCreeper/Sine#790`: updating two mods from the same repo can delete them, and
    reloading mods can start a second copy of a `.uc.mjs`. Mod code must survive being
    loaded twice and must unload cleanly. The owner's Sine fork carries fixes; its
    `everyday-tools/` folder has a script that patches an installed Sine.
  - `CosmoCreeper/Sine#822`: direct users to **Settings → More settings → Sine Mods**.
    On Zen 1.26b with Sine 2.3.3 or 2.3.4.1c, **Mods** can miss the list and
    `about:preferences#sineMods` opens Sync. Both routes worked on Sine's development
    branch at `f21fc3f`. Check the next release before recommending either route.
- **Forks** (Search Engine Select, Even Better New Tab Button, Zen Site Appearance Toggle,
  Zen Themes/SuperPins, Sine) stay in their own repositories to keep upstream history.

## Where things are

- `development/perf-audit-2026-11/`: the November 2026 performance audit and its benchmark.
- `development/glance-bubbles/`: design notes, tests and review history for the Glance Bubbles mod.
- `development/README.md`: what each folder under `development/` holds.
- `development/tools/`: the disposable Linux Zen (`setup-linux-zen.sh`), the test harness
  (`zenprobe.py`), the screenshot helper (`zenshot.py`) and the test limiter (`run-test.sh`); their docstrings list known pitfalls.
- `development/better-pins/` and the other `development/<mod>/` folders: build, test and
  screenshot tools for each mod. Nothing under a mod's own folder may be dev-only: Sine copies
  the whole folder into users' profiles.

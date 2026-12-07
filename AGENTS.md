# Rules for agents working on Zen-Mods

This repository is a public collection of Sine mods for [Zen Browser](https://zen-browser.app/).
The owner is not a programmer and uses these mods every day. Read this file, then the
`zen-sine-mod-dev` skill (`.claude/skills/zen-sine-mod-dev/SKILL.md`) before writing,
reviewing or testing mod code.

## The owner's everyday browser is protected

- Never launch, control or change the owner's everyday Zen, its profile, or anything in
  Zen's application-data folders without the owner's explicit OK for that action.
- Build and test in fresh disposable profiles only, kept in `.backup-scratch/` (gitignored).
  `development/tools/setup-linux-zen.sh` and `development/tools/zenprobe.py` set one up on
  Linux or WSL.
- A disposable test does not prove real-window geometry, behaviour next to the owner's
  other mods, or everyday acceptance. Say what was and wasn't proven; the owner's own
  everyday use is the final acceptance.
- When the owner reports a visual or UI symptom that could mean several things, restate it
  in their words and wait for confirmation before diagnosing.
- Don't widen scope from one mod to others without agreement.

## Publishing

- `main` is what Sine installs from. Pushing to `main` ships the change to everyone who
  installed the mod, the owner's everyday browser included. Work on a branch and merge to
  `main` only after the owner accepts the change. Installing into the everyday browser is
  a separate step the owner does or approves.
- Follow the layout rules in `README.md`: one self-contained folder per mod, each with its
  own `theme.json`, version, `updatedAt`, LICENSE and README, plus a row in the root table.
  Development tools, tests and notes go under `development/<mod>/`.
- Mod READMEs are for users: plain, short, correct, with a screenshot of each important visual
  feature. Don't tell users to restart Zen (usually not needed) or explain what mod settings are
  or how to reach them; the root README's Installation section covers that once. Saying a
  feature is "in the mod's settings" is fine. Each mod README keeps its install URL and a
  one-line note about Sine's unofficial-JS setting.
- The repository is public. Never commit profile names, personal paths, API keys, session
  files, profiler output or tab URLs.

## Things that shape all mod work here

- **No official API.** Mods hook into Zen internals (`gBrowser`, `gZenGlanceManager`,
  `gZenWorkspaces`, ...), which change between Zen releases. Feature-check what you use
  and fail quietly. Re-check mods after each Zen update.
- **Mods run side by side.** Most of them change the same tab sidebar, Glance and menus,
  so check changes against the others.
- **Sine bugs to design around** (upstream, open on 2026-12-03):
  - `CosmoCreeper/Sine#790`: updating two mods from the same repo can delete them, and
    reloading mods can start a second copy of a `.uc.mjs`. Mod code must survive being
    loaded twice and must unload cleanly. The owner's Sine fork carries fixes; its
    `everyday-tools/` folder has a script that patches an installed Sine.
  - `CosmoCreeper/Sine#822`: in Zen 1.26 the settings move to a separate window and Sine's
    mods page appears blank there.
- **Forks** (Search Engine Select, Even Better New Tab Button, Zen Site Appearance Toggle,
  Zen Themes/SuperPins, Sine) stay in their own repositories to keep upstream history.

## Where things are

- `development/perf-audit-2026-11/`: the November 2026 performance audit and its benchmark.
- `development/glance-bubbles/`: design notes, tests and review history for the Glance Bubbles mod.
- `development/better-pins/` and the other `development/<mod>/` folders: build and test
  tools for each mod.

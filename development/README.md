# Source, tests and build tools

Install the mod folders at the repository root through Sine, not this directory.

Context Menu Editor, Define Word and Zen Icons are built from the sources here. The other mods
are edited directly in their own folder at the root, and only their tests are here.

| Mod | Build | Tests |
| --- | --- | --- |
| [Better Zen Folders](better-zen-folders/) | none | `npm test`, `npm run test:python` |
| [Context Menu Editor](context-menu-editor/) | `npm run build`, `npm run check` | `npm test`, `npm run test:harness`, `npm run test:native` |
| [Define Word](define-word/) | `npm run build`, `npm run check` | `npm test`; in Zen: [tests/native](define-word/tests/native/) |
| [Zen Icons](zen-icons/) | `npm run build:sine` | `npm run test:icons`; in Zen: [tests/native](zen-icons/tests/native/) |
| [Glance Controls](glance-controls/) | none | `node --test tests/*.test.mjs`; in Zen: `python3 -I tests/native_follow_sidebar.py` |
| [Glance Bubbles](glance-bubbles/) | none | `node --test tests/*.test.mjs`; in Zen: `python3 -I tests/native_bubbles.py` |

Run a command in that mod's folder. You need Node.js 24 or later. First run `npm install --ignore-scripts`, with these
exceptions:

- Context Menu Editor: `npm run setup` instead.
- Zen Icons: `npm run generate:icons` after it.
- Glance Controls and Glance Bubbles: the unit tests print the one command they need.

`npm run check` fails unless the published folder is exactly what the build produces.

Shared tools:

- [tools/](tools/): a disposable Linux Zen (`setup-linux-zen.sh`), the test harness (`zenprobe.py`), screenshots
  (`zenshot.py`), a check of the settings windows (`check_settings_layout.py`) and `run-test.sh`, which runs one test
  command at a time with limited memory. Each file says at the top how to use it.
- [perf-audit-2026-11/tools/](perf-audit-2026-11/tools/): benchmarks with hundreds of tabs.

Tests start disposable browser profiles only. Never point them at a profile you use.

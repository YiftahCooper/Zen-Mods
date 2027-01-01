# Development sources and recovery notes

Each mod's source, tests and build tools. The installable mod folders at the repository
root are generated from these.

- [Better Zen Folders](better-zen-folders/README.md): architecture, current status,
  complete regression suite, versioned fixture inputs and disposable native probes.
- [Zen Icons](zen-icons/README.md): source, icon catalogue, build and test suite. The
  Lucide icon assets are regenerated from the pinned `lucide-static` package.
- [Glance Controls](glance-controls/README.md): unit tests (jsdom), native checks and the
  README screenshot script.
- [Glance Bubbles](glance-bubbles/README.md): design notes, native tests and the review
  history.
- [Context Menu Editor](context-menu-editor/DEVELOPMENT.md): source modules, unit and native
  tests, and the build that produces the published `context-menu-editor/` folder.
- [Define Word](define-word/README.md): source, build (`npm run build`, `npm run check`)
  and tests (`npm test`, plus native probes in `tests/native/`).
- [Better Pins](better-pins/README.md): preserved candidate source and fixtures; not
  currently published as a mod.

Shared by all mods:

- [Test tools](tools/): a disposable Linux Zen (`setup-linux-zen.sh`), the test harness
  (`zenprobe.py`), screenshots (`zenshot.py`), a check of the settings windows
  (`check_settings_layout.py`) and the limiter that every test run goes through
  (`run-test.sh`). Each file says at the top how to use it.
- [Speed audit, November 2026](perf-audit-2026-11/RESULTS.md): how the mods were made cheap
  with many tabs open, with the benchmarks in its `tools/`.
- [Tall-folder sidebar investigation](tall-folder-sidebar/README.md): diagnosis, later native
  verification and links to the independently published SuperPins repair.

These are development materials. Install individual mod folders from the repository
root through Sine; do not install this directory. No saved browser profiles, private
diagnostics or personal recordings belong in this public repository.

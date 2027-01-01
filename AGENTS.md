# Rules for agents working on Zen-Mods

The rules, decisions and development notes for these mods are in a private repository. It is the folder that holds the
main checkout of this one. **Read its `AGENTS.md` before you change anything.**

- In the main checkout that is `../AGENTS.md`.
- In a Git worktree, find the main checkout with `git rev-parse --git-common-dir`.
- In a worktree set made by T3 Code, it is the `zen` folder beside this one.

If you can't open it, these three still hold:

- Sine installs from `main`, so a push to `main` ships to everyone who installed a mod. Work on a branch.
- Never start, control or change the owner's everyday Zen or its profile. Test in disposable profiles.
- This repository is public. Commit no private notes, names, personal paths, keys or tab addresses.

[development/README.md](development/README.md) lists the build and test commands.

# Zen Mods

A collection of mods for [Zen Browser](https://zen-browser.app/), installed through [Sine](https://github.com/CosmoCreeper/Sine).

Each mod has its own settings, version and README. Install only the mods you want, using the individual links below. Bundled third-party material retains its accompanying licenses and credits.

## Mods in this repository

| Mod | What it does | Install source |
| --- | --- | --- |
| [Better Zen Folders](better-zen-folders/) | Sticky tabs, clearer folder controls, colours, grouped previews and precise drag destinations. | [Better Zen Folders folder](https://github.com/YiftahCooper/Zen-Mods/tree/main/better-zen-folders) |
| [Zen Icons](zen-icons/) | Searchable icons, emoji and custom images for tabs, folders and Spaces. | [Zen Icons folder](https://github.com/YiftahCooper/Zen-Mods/tree/main/zen-icons) |
| [Glance Controls](glance-controls/) | Choose the side (or follow the sidebar), vertical position, size, order, and visibility of Glance buttons, with a Copy URL button. | [Glance Controls folder](https://github.com/YiftahCooper/Zen-Mods/tree/main/glance-controls) |
| [Glance Bubbles](glance-bubbles/) | Minimise a Glance into a draggable bubble on its tab while the page keeps loading. | [Glance Bubbles folder](https://github.com/YiftahCooper/Zen-Mods/tree/main/glance-bubbles) |
| [Context Menu Editor](context-menu-editor/) | Arrange right-click menus, create submenus and customize item names and icons. | [Context Menu Editor folder](https://github.com/YiftahCooper/Zen-Mods/tree/main/context-menu-editor) |
| [Define Word](define-word/) | Compact English and Hebrew definitions, configurable dictionaries and a keyboard shortcut. | [Define Word folder](https://github.com/YiftahCooper/Zen-Mods/tree/main/define-word) |

## Forks

These stay in their existing fork repositories so upstream history and contributions remain connected. They are linked here for discovery; installing a mod from this collection does not install them.

| Fork | Upstream project |
| --- | --- |
| [Search Engine Select](https://github.com/YiftahCooper/Search-Engine-Select) | [Vertex-Mods/Search-Engine-Select](https://github.com/Vertex-Mods/Search-Engine-Select) |
| [Even Better New Tab Button](https://github.com/YiftahCooper/zen-even-better-new-tab-button) | [themaster5209/zen-better-new-tab-button](https://github.com/themaster5209/zen-better-new-tab-button) |
| [Zen Site Appearance Toggle](https://github.com/YiftahCooper/Zen-Site-Appearance-Toggle) | [ravenothere/Zen-Site-Appearance-Toggle](https://github.com/ravenothere/Zen-Site-Appearance-Toggle) |
| [Zen Themes](https://github.com/YiftahCooper/Zen-Themes), including [SuperPins](https://github.com/YiftahCooper/Zen-Themes/tree/main/SuperPins) | [CosmoCreeper/Zen-Themes](https://github.com/CosmoCreeper/Zen-Themes) |

## Installation

1. Install [Sine](https://github.com/CosmoCreeper/Sine), then open Sine's page in Zen's settings. On Zen 1.25 and later, open Settings, choose **More settings**, then **Sine Mods** in the list on the left. (The **Mods** button in Zen's new settings window currently shows a blank page: [Sine issue #822](https://github.com/CosmoCreeper/Sine/issues/822).)
2. These mods run JavaScript and come from GitHub rather than Sine's store, so click the gear button beside the install box and turn on **Enable installing JS from unofficial sources**.
3. Paste the mod's **folder URL** (from its README) into the install box and click **Install**. For example:

   ```text
   https://github.com/YiftahCooper/Zen-Mods/tree/main/glance-controls
   ```

Each mod's settings open from the gear button on its card in Sine Mods (same route as step 1).

The repository root is a catalogue, not an install-all bundle. If you accidentally install **Zen Mods Catalogue**, remove that empty entry and install the individual mod instead.

## Repository layout

Each mod lives in an ordinary folder; there are no Git submodules. Its `theme.json` points to that folder's GitHub URL, and its files and license are self-contained. Updates are released independently through each mod's version and `updatedAt` fields. Keep existing mod IDs and preference names when moving a mod here so installed settings can be preserved.

The root `theme.json`, `catalogue.css`, and `catalogue-preferences.json` are intentionally inert compatibility files. Sine 2.3.4.1c identifies a collection by finding more than one theme manifest; these files let the first mod install with the same layout as later mods. They also prevent installing the root URL from accidentally selecting a child's stylesheet or settings. Do not add a `modules` list to the catalogue unless intentionally changing it into an install-all bundle.

## Licenses and credits

The mods in this repository are under the [Mozilla Public License 2.0](https://www.mozilla.org/MPL/2.0/), the same licence as Zen and Sine; each mod folder has its own copy. Bundled icons and other third-party material keep their own licences, listed in each mod's README. Linked forks keep their own licences and upstream credit.

## Development archives

Rules for people and AI agents working on these mods are in [AGENTS.md](AGENTS.md) and the [mod development skill](.claude/skills/zen-sine-mod-dev/SKILL.md). The [November 2026 performance audit](development/perf-audit-2026-11/) records how the mods were made cheap with many tabs open, and [Glance Bubbles](development/glance-bubbles/) holds that mod's design notes and tests. [development/tools](development/tools/) sets up a disposable Linux Zen for tests.

[Better Pins candidate 4](development/better-pins/) preserves experimental source, build and test tools, design decisions, known limitations and the inputs needed to resume development. It is a development archive, not an everyday-profile release or an entry in the installable catalogue.

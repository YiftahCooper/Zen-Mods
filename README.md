# Zen Mods

A collection of mods for [Zen Browser](https://zen-browser.app/), installed through [Sine](https://github.com/CosmoCreeper/Sine).

Choose a mod below to see its features, screenshots and settings. [Install each mod separately](#installation).

## Mods in this repository

| Mod | What it does | Install source |
| --- | --- | --- |
| [Better Zen Folders](better-zen-folders/) | Sticky tabs, folder colours, grouped previews and precise drag destinations. Choose whether Ctrl+W follows Zen or always closes a folder tab. | [Better Zen Folders folder](https://github.com/YiftahCooper/Zen-Mods/tree/main/better-zen-folders) |
| [Zen Icons](zen-icons/) | Searchable icons, emoji and custom images for tabs, folders and Spaces. | [Zen Icons folder](https://github.com/YiftahCooper/Zen-Mods/tree/main/zen-icons) |
| [Glance Controls](glance-controls/) | Choose the side (or follow the sidebar), vertical position, size, order, and visibility of Glance buttons, with a Copy URL button. | [Glance Controls folder](https://github.com/YiftahCooper/Zen-Mods/tree/main/glance-controls) |
| [Glance Bubbles](glance-bubbles/) | Open links in floating bubbles while you read, or minimise an open Glance (a link preview) to a bubble. | [Glance Bubbles folder](https://github.com/YiftahCooper/Zen-Mods/tree/main/glance-bubbles) |
| [Context Menu Editor](context-menu-editor/) | Arrange right-click menus, create submenus and customize item names and icons. | [Context Menu Editor folder](https://github.com/YiftahCooper/Zen-Mods/tree/main/context-menu-editor) |
| [Define Word](define-word/) | Compact English and Hebrew definitions, configurable dictionaries and a keyboard shortcut. | [Define Word folder](https://github.com/YiftahCooper/Zen-Mods/tree/main/define-word) |

## Forks

These four mods are maintained in their own repositories. Use the first link in each row for this version. The last link takes you to the original project.

| Mod and install source | What it does | Original project |
| --- | --- | --- |
| [Search Engine Select](https://github.com/YiftahCooper/Search-Engine-Select) | Repeat a search on another site without typing it again. | [Vertex-Mods/Search-Engine-Select](https://github.com/Vertex-Mods/Search-Engine-Select) |
| [Even Better New Tab Button](https://github.com/YiftahCooper/zen-even-better-new-tab-button) | Keep New Tab in view while you scroll and change how its button looks. | [themaster5209/zen-better-new-tab-button](https://github.com/themaster5209/zen-better-new-tab-button) |
| [Zen Site Appearance Toggle](https://github.com/YiftahCooper/Zen-Site-Appearance-Toggle) | Choose light or dark colours for individual sites. | [ravenothere/Zen-Site-Appearance-Toggle](https://github.com/ravenothere/Zen-Site-Appearance-Toggle) |
| [SuperPins](https://github.com/YiftahCooper/Zen-Themes/tree/main/SuperPins) | Arrange pins in a grid, scroll them separately or hide the divider and Clear button. | [CosmoCreeper/Zen-Themes](https://github.com/CosmoCreeper/Zen-Themes) |

## Installation

1. Install [Sine](https://github.com/CosmoCreeper/Sine). In Zen 1.25 and later, open **Settings → More settings → Sine Mods**. Use this route if the **Mods** button [opens a blank page](https://github.com/CosmoCreeper/Sine/issues/822).
2. Click the gear beside the install box. Turn on **Enable installing JS from unofficial sources**. Only install scripts you trust.
3. Paste the URL from the mod’s **Install** section and click **Install**. For Glance Controls, use this URL.

   ```text
   https://github.com/YiftahCooper/Zen-Mods/tree/main/glance-controls
   ```

To change a mod’s settings, click the gear on **that mod’s card** in Sine Mods.

The repository root is a catalogue, not an install-all bundle. If you accidentally install **Zen Mods Catalogue**, remove that empty entry and install the individual mod instead.

## Repository layout

Each mod lives in an ordinary folder. There are no Git submodules. Its `theme.json` points to that folder's GitHub URL, and its files and license are self-contained. Updates are released independently through each mod's version and `updatedAt` fields. Keep existing mod IDs and preference names when moving a mod here so installed settings can be preserved.

The root `theme.json`, `catalogue.css`, and `catalogue-preferences.json` are intentionally inert compatibility files. Sine 2.3.4.1c identifies a collection by finding more than one theme manifest. These files let the first mod install with the same layout as later mods. They also prevent installing the root URL from accidentally selecting a child's stylesheet or settings. Do not add a `modules` list to the catalogue unless intentionally changing it into an install-all bundle.

## Licenses and credits

The mods in this repository are under the [Mozilla Public License 2.0](https://www.mozilla.org/MPL/2.0/), the same licence as Zen and Sine. Each mod folder has its own copy. Bundled icons and other third-party material keep their own licences, listed in each mod's README. Linked forks keep their own licences and upstream credit.

## Development archives

Rules for people and AI agents working on these mods are in [AGENTS.md](AGENTS.md) and the [mod development skill](.claude/skills/zen-sine-mod-dev/SKILL.md). The [November 2026 performance audit](development/perf-audit-2026-11/) records how the mods were made cheap with many tabs open, and [Glance Bubbles](development/glance-bubbles/) holds that mod's design notes and tests. [development/tools](development/tools/) sets up a disposable Linux Zen for tests.

[Better Pins candidate 4](development/better-pins/) preserves experimental source, build and test tools, design decisions, known limitations and the inputs needed to resume development. It is a development archive, not an everyday-profile release or an entry in the installable catalogue.

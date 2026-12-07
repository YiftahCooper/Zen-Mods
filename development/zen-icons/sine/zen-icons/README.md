# Zen Icons

Zen Icons gives Zen's icon picker far more icons, and makes them easy to find.
It works for tabs, folders and Spaces.

- One picker with four sources: emoji, Zen's own icons, about 1,700
  [Lucide](https://lucide.dev) icons, and your own images.
- A search box that finds icons by name and by related words (tags).
- Icons sorted into categories. You can fold, hide or jump to a category.
- Separate starting choices for the tab, folder and Space pickers.
- Emoji for folders too. Zen on its own offers only plain icons there.
- An optional double-click on an icon in the sidebar to change it.

Everything stays on your computer. No account or online service is needed.

![The Zen Icons picker opened from a tab: a search box and Filter button at the top, Reset Icon and the Default tile below, then categories of emoji and icons](screenshots/picker-overview.png)

**Before you install:** Zen Icons has had less testing than the other mods in
this collection. It was last fully tested on Zen 1.24.1b. Back up your Zen
profile first.

## Install

Install it with [Sine](https://github.com/CosmoCreeper/Sine) from this folder
address:

```text
https://github.com/YiftahCooper/Zen-Mods/tree/main/zen-icons
```

Zen Icons needs Sine's **Enable installing JS from unofficial sources** setting
turned on. Install this folder, not the whole repository.
[Better Zen Folders](../better-zen-folders/) is optional; neither mod installs
the other.

Sine updates Zen Icons like any other mod. Your own images are kept, because
they are stored outside the mod's folder. (Only if you used an unpublished
test build from before version 0.3.0-rc.4: read
[Upgrading an Older Local Test Build](CUSTOM-ICONS.md#upgrading-an-older-local-test-build)
before updating.)

## Open the picker

Right-click one of these and choose **Change Icon…**:

- a tab;
- a folder;
- a Space: its name at the top of the sidebar, or its icon in the Space
  switcher.

The enhanced picker opens where Zen's usual picker would, as wide as the
sidebar.

## Use the picker

- **Search:** type in the box at the top. It matches icon names, tags and
  category names, and for your own images their file and folder names. Any
  word you type can match; icons that match more words come first.
- **Categories:** icons are grouped under headings that show how many icons
  each has. Click a heading to fold or unfold it.
- **Filter:** the button beside the search box opens these options:
  - **Providers:** tick the sources to show: Emojis, Zen Icons, Lucide and
    Custom Icons. Custom Icons is listed once you have added images.
  - **Categories: Show / Go To:** the tick box shows or hides a category.
    Click a category's name to jump to it.
  - **Show Folder Outline** (folders only): untick it to show just the icon,
    larger, without the folder shape.
  - **Open Custom Icons Folder:** see [Add your own images](#add-your-own-images).
  - **Save as Defaults for Tabs** (or Folders, or Spaces): Filter changes last
    only until the picker closes. Save them to use them every time you open
    this kind of picker. The other two kinds keep their own defaults.
- **Default:** the tile at the top, always shown, even while you search.
  - For a tab, **Default Tab Icon** gives it Zen's plain square, the one shown
    on pages without an icon. It stays until you change it.
  - For a folder, **Default Folder Icon** removes the icon and turns the folder
    outline back on.
  - For a Space, **Default Space Icon** (a small grey dot) removes its icon.
- **Reset Icon** (tabs only): removes your choice and brings back the website's
  own icon, if Zen still has it on your computer. It never reloads the page. If
  Zen has no saved icon, the tab shows the plain square until the site sends
  its icon again.

![The picker after typing "camera": matching icons and emoji, grouped under Development, Media, Objects and People](screenshots/picker-search.png)

![The Filter panel of a folder's picker, its top and bottom side by side: Providers, Show Folder Outline, category tick boxes with Animals unticked, Open Custom Icons Folder and Save as Defaults for Folders](screenshots/picker-filter.png)

If you also use Better Zen Folders, a coloured folder shows its colour on Zen
and Lucide icons too. With the outline on, the outline takes the colour and the
icon turns black so it stays clear; with the outline off, the icon itself takes
the colour. Emoji and your own images keep their own colours.

![The sidebar after choosing icons: the Space shows one of your own images (a sun), the Home folder an emoji with no outline, and the Reading list tab a Lucide book icon](screenshots/sidebar-result.png)

## Add your own images

1. In the picker, open **Filter → Open Custom Icons Folder**. This opens the
   `zen-icon-packs` folder inside your Zen profile.
2. Make a folder inside it for your set of images (a "pack"), for example
   `My Icons`. Images placed loose in `zen-icon-packs` itself are ignored.
3. Optional: folders inside the pack become categories. For example,
   `My Icons/Sports/football.png` appears under **Sports**. Images directly in
   the pack appear under **Other**.
4. Close and reopen the picker. Your images appear as **Custom Icons**.

Supported files: PNG, JPG/JPEG, WebP, AVIF and ICO, up to 5 MiB each. Your own
SVG and GIF files are not loaded; the built-in Zen and Lucide icons are SVGs
and work as normal. Images keep their shape and colours; wide or tall
images are shrunk to fit, not stretched or cropped.

File and folder names become searchable. `AmericanFootball-NFL.jpg` shows as
**American Football NFL**. For friendlier names, extra tags or category icons,
see the [custom icons guide](CUSTOM-ICONS.md).

![The picker with only Custom Icons ticked in Filter: a pack of your own images in its Sports and Weather categories](screenshots/custom-icons.png)

Your images folder belongs to your Zen profile, outside the mod. Updating or
removing Zen Icons does not delete it. Include it in your backups. If you
rename or move an image you are using, choose it again in the picker.

## Settings

### Icon Behaviour

- **Double-Click an Icon to Open the Picker** (off by default): double-click a
  tab's icon, a folder's icon or a Space's icon to change it. A single click
  still works as usual. One exception: when a pinned tab has left its pinned
  page, Zen shows a reset button in place of its icon. With this setting on, a
  single click on that button waits half a second before resetting, so that a
  double-click can open the picker instead.
- **Use Space Colour for Default Tab Icons** (on by default): tabs without a
  website icon show a plain square in the Space's colour, as Zen normally does.
  Turn it off to make that square neutral grey. Website icons and icons you
  have chosen are not affected.

### Picker Defaults

**Tabs: Picker Defaults**, **Folders: Picker Defaults** and **Spaces: Picker
Defaults** each have their own copy of these settings:

- **Show Emojis by Default** (on)
- **Show Zen Icons by Default** (on)
- **Show Lucide by Default** (on)
- **Show Custom Icons by Default** (on)
- **Hidden Categories** (empty): category names to hide, separated by commas,
  for example `Animals, Flags`. Capital letters don't matter. Hidden categories
  are also left out of search results. The easy way to fill this in is to
  choose categories in Filter and click Save as Defaults.

These settings change what the picker shows when it opens, not icons you have
already chosen.

## Turning the mod off or removing it

Zen keeps your icon choices. But on tabs and Spaces, Lucide icons, your own
images and the Default Tab Icon square need Zen Icons to display. While the mod
is off or removed, those tabs and Spaces lose those icons until you turn it back
on or choose other icons. Emoji and Zen's own icons do not depend on the mod.
Your images folder is never deleted.

## Credits

Zen Icons is under the [Mozilla Public License 2.0](LICENSE-MPL-2.0.txt), like the Zen code it builds on.
Lucide and its Feather-derived artwork retain the complete
[ISC and MIT notices](lucide/LICENSE.md), covering both included SVG variants.

[All mods](../README.md)

# Zen Icons

In Zen you can give a tab, a folder or a Space its own small icon, so you can spot it at a
glance. Zen's own icon picker offers a short list of plain icons. Zen Icons replaces that
picker with a bigger one: about 3,700 emoji and icons in categories, a search box, and your
own pictures: from a file, a web address or the clipboard.

![The Zen Icons picker opened from a tab: a search box and Filter button at the top, Reset Icon and the Default tile below, then the Accessibility and Activities categories](screenshots/picker-overview.png)

Everything stays on your computer. No account or online service is needed. The only time the
mod goes online is when you add a picture from a web address: it downloads it once.

## Background: icons in Zen

- **Tabs** normally show the website's own small picture (its *favicon*). An icon you
  choose replaces it, which helps for pinned tabs and for sites that all look alike.
- **Folders** group tabs in the sidebar. Zen draws a folder outline with a small icon
  inside it.
- **Spaces** are separate sets of tabs, for example Work and Home. You switch between them
  with the icons at the bottom of the sidebar, and each Space's icon also shows beside its
  name at the top.

In all three cases you change the icon by right-clicking and choosing **Change Icon…**.
With Zen Icons installed, that opens this picker.

## Install

Install it in [Sine](https://github.com/CosmoCreeper/Sine) from this URL:

```text
https://github.com/YiftahCooper/Zen-Mods/tree/main/zen-icons
```

The mod needs Sine's **Enable installing JS from unofficial sources** setting turned on.
Its settings are in Zen's settings window under **More settings → Sine Mods**, on the Zen
Icons card.

## Choose an icon

Right-click one of these and choose **Change Icon…**:

- a tab (pinned tabs and Essentials too);
- a folder;
- a Space: its name at the top of the sidebar, or its icon at the bottom.

The picker opens beside the sidebar and is usually as wide as it: at least 240 px, so
it stays usable next to a collapsed sidebar, and never wider than the window. Click an
icon to use it. The
picker stays open, so you can try a few; click outside it or press Esc to close it.

You can also use the keyboard. From the search box, press **Down** to highlight the icons;
the **arrow keys** then move the highlight and **Enter** chooses the highlighted icon.
The cursor stays in the search box, so you can keep typing (accents too) to search again.
**Tab** and **Esc** work as usual.

### Search

Type in the box at the top. Search finds icons by name and by related words: `camera`
finds cameras, video cameras and photo icons. Icons named exactly what you typed come
first. You can also paste an emoji to find it.

![The picker after typing "camera": camera emoji first, then camera and video icons, each group under its category](screenshots/picker-search.png)

The built-in icons have English names, so search in English. (Your own pictures can have
names in any language.) If nothing matches, the picker says so.

### Categories

Icons are grouped under headings such as **Animals** or **Weather**, with the number of
icons in each. Click a heading to fold or unfold it.

### Filter

The button beside the search box opens **Filter**:

- **Providers:** where icons come from. Tick the ones to show: **Emojis**, **Zen Icons**
  (Zen's own set), **Lucide** (about 1,700 simple line icons from
  [lucide.dev](https://lucide.dev)) and **Custom Icons** (your own pictures; listed once
  you have added some).
- **Categories: Show / Go To:** untick a category to hide it. Click a category's name to
  jump to it.
- **Show Folder Outline** (folder picker only): see [Folders](#folders).
- **Open Custom Icons Folder:** see [Your own pictures](#your-own-pictures).
- **Save as Defaults for Tabs** (or Folders, or Spaces): Filter changes last only until the
  picker closes. Save them to get the same choice every time you open this kind of picker.
  The tab, folder and Space pickers each keep their own defaults.

![The Filter panel of a folder's picker, its top and bottom side by side: Providers, Show Folder Outline, categories with Animals unticked, Open Custom Icons Folder and Save as Defaults for Folders](screenshots/picker-filter.png)

## Remove an icon

- **Reset Icon** (tabs only) removes your icon and brings back the website's own picture.
  It does not reload the page. If Zen has no saved copy of the site's picture, the tab shows
  a plain square until the site sends it again.
- **Default**, the tile near the top of the picker, is always there, even while you search:
  - for a tab, it shows Zen's plain square (the one shown on pages without a picture) and
    keeps it, even when the site has its own picture;
  - for a folder, it removes the icon and turns the folder outline back on;
  - for a Space, it removes the icon (Zen then shows a small grey dot).

## What it looks like

![The sidebar after choosing icons: the Space has one of your own pictures (a sun), the Home folder a house emoji without its outline, and tabs a music note emoji, a rocket from Zen's set and a book from Lucide](screenshots/sidebar-result.png)

## Folders

Folders get emoji too; Zen on its own offers only plain icons there.

Untick **Show Folder Outline** in Filter to show just the icon, larger, without the folder
shape, like the Home folder above. The choice is kept for that folder.

If you also use [Better Zen Folders](../better-zen-folders/) and give a folder a colour,
Zen's icons and Lucide icons take that colour too:

- with the outline, the folder is filled with the colour and the icon is drawn in black,
  or in white on a dark colour such as near-black, navy or dark red, so it stays clear. The
  folder's edge is black in light mode and light in dark mode, as on Zen's own folders, so
  even a near-black folder shows on a dark sidebar;
- without the outline, the icon itself is coloured.

Emoji and your own pictures keep their own colours. Neither mod needs the other.

![Three coloured folders with Better Zen Folders: Garden (green outline, black leaf), Photos (no outline, blue camera) and Letters (purple outline, love-letter emoji in its own colours)](screenshots/folder-colours.png)

## Your own pictures

Your own pictures work like any other icon. Zen Icons keeps a copy of each one in the
`zen-icon-packs` folder of your Zen profile, so they work offline and after a restart.

### Add a picture in the picker

Click **Add Your Own Picture**, the picture-with-a-plus button beside the search box. Then:

- **From a File…** opens your computer's file chooser. The chooser closes the picker for a
  moment; the picker comes back once you have chosen a file.
- **Paste Picture** adds a picture you copied, for example with **Copy Image** on a web
  page. **Ctrl+V** (Cmd+V on a Mac) in the picker does the same; if there is also text on
  the clipboard, Ctrl+V in the search box or the address field pastes the text.
- **Web address:** paste the address of a picture and click **Download** (or press Enter).
  The picture is downloaded once, saved on your computer and used from that copy; the
  address isn't used again. The download sends no cookies or logins. Only public websites
  work: addresses on your computer or local network (such as a router) are refused, also
  when a website redirects there. With a proxy, web addresses can't be used, because Zen
  Icons can't see where the picture comes from.

The picture appears under **Added Pictures**, highlighted: click it or press Enter to use it.

![The picker with Add Your Own Picture open: From a File…, Paste Picture, a Web address field with Download, the limits, the message Added “Red Apple”, and the new apple highlighted under Added Pictures](screenshots/add-picture.png)

- **Types:** PNG, JPG, WebP, AVIF or ICO (not SVG or GIF). The type is checked from the
  picture itself, not from its name.
- **Size:** up to 5 MB for a file or a download, 32 MB for a copied picture (the system
  makes a bigger copy than the original file), and at most 16 megapixels (for example
  4096 × 4096) and 8192 pixels on a side.
- **Sharpness:** every picture is redrawn and saved as a PNG. Pictures wider or taller than
  512 pixels are shrunk to 512 pixels: plenty for an icon, sharp, and small on disk. Smaller
  pictures keep their size. Below 32 pixels a picture may look blurry; the picker tells you.
  Animation and hidden details (such as where a photo was taken) are not kept.
- **Names:** from the file name, the web address, or for a pasted picture the date and time
  (`Pasted 2026-12-07 14.03.22`). Search finds pictures by these names. The file itself gets
  a short tag, for example `Red Apple (k3j9x2a8).png`, so the name of a removed picture is
  never used again and a tab that used it never shows a different picture by mistake.

**Remove a picture you added:** right-click it in the picker, or move to it with Tab and press
Delete, then choose **Remove**. A tab, folder or Space that uses it shows a plain icon
instead. Only pictures added in the picker can be removed there (Zen Icons keeps a list of
them in your profile). Pictures in your own packs (below), or put into the Added Pictures
folder by hand, are removed in the folder instead. A picture whose file was changed after
it was added is not removed from the picker either.

### Packs of pictures

For many pictures at once, or to sort them into categories, put them in the folder yourself:

1. In the picker, choose **Filter → Open Custom Icons Folder**. This opens the
   `zen-icon-packs` folder in your Zen profile.
2. Make a folder inside it for your pictures (a *pack*), for example `My Icons`. Pictures
   placed directly in `zen-icon-packs` are ignored.
3. Optional: folders inside the pack become categories. `My Icons/Sports/football.png`
   appears under **Sports**. Pictures directly in the pack appear under **Other**.
4. Close and open the picker again. Your pictures appear under **Custom Icons**.

Use PNG, JPG, WebP, AVIF or ICO files up to 5 MB each (not SVG or GIF). Pictures keep
their shape and colours; wide or tall ones are shrunk to fit. File names become the names
you search for: `AmericanFootball-NFL.jpg` is found as **American Football NFL**.

![The picker with only Custom Icons ticked in Filter: a pack of your own pictures in its Sports and Weather categories](screenshots/custom-icons.png)

Your pictures belong to your Zen profile, not to the mod: updating or removing Zen Icons
does not delete them. Include them in your backups. If you rename or move a picture you
use, choose it again.

For names, extra search words, category icons and sharing packs, see the
[custom icons guide](CUSTOM-ICONS.md).

## Settings

### Icon Behaviour

- **Double-Click an Icon to Open the Picker** (off): double-click a tab's icon, a folder's
  icon or a Space's icon to change it. A single click still works as usual. One exception:
  a pinned tab that has left its pinned page shows a reset button in place of its icon.
  With this setting on, a single click on that button waits half a second before resetting,
  so a double-click can open the picker instead.
- **Use Space Colour for Default Tab Icons** (on): tabs without a picture show Zen's normal
  faint square, tinted by the Space's theme. Turn it off for a neutral grey square instead.
  Website pictures and icons you chose are not affected.

### Picker Defaults

**Tabs: Picker Defaults**, **Folders: Picker Defaults** and **Spaces: Picker Defaults**
each have their own copy of these:

- **Show Emojis by Default**, **Show Zen Icons by Default**, **Show Lucide by Default**,
  **Show Custom Icons by Default** (all on): which providers are ticked when the picker
  opens.
- **Hidden Categories** (empty): categories to hide, separated by commas, for example
  `Animals, Flags`. Capital letters don't matter. Hidden categories are left out of search
  results too. The easy way to fill this in is to untick categories in Filter and click
  **Save as Defaults**.

These settings change what the picker shows the next time it opens, not icons you have
already chosen.

## Tips, limits and compatibility

- Version 0.4.0, tested on Zen 1.25.1b (December 2026), on its own and with Better Zen
  Folders.
- The mod changes Zen's existing picker and relies on Zen's internal code, so a Zen update
  can break it. If the mod cannot find the picker, Zen keeps its own.
- With a collapsed sidebar (icons only), the picker is still wide enough to use.
- Little Zen windows have no sidebar, so there is nothing to change there.
- **Turning the mod off or removing it:** Zen keeps your choices, and emoji and Zen's own
  icons keep showing. Lucide icons, your own pictures and the Default tab square need the
  mod: on tabs, folders and Spaces they can disappear while it is off, until you turn it
  back on or choose other icons. Your original pictures stay in the `zen-icon-packs`
  folder of your Zen profile; removing the mod never deletes them.

## Troubleshooting

- **The picker looks like Zen's small one.** The mod is not running. In Sine Mods, check
  that Zen Icons is installed and turned on, and that **Enable installing JS from
  unofficial sources** is on.
- **The Mods page in Zen's new settings window is blank.** That is a known Sine problem
  with Zen 1.25. Use **More settings → Sine Mods** instead.
- **My pictures don't appear.** Check that they are inside a pack folder
  (`zen-icon-packs/<pack>/…`), not loose in `zen-icon-packs`; that they are PNG, JPG, WebP,
  AVIF or ICO; and that **Custom Icons** is ticked in Filter. Then close and reopen the
  picker.
- **Adding from a web address fails.** Some websites refuse downloads without cookies or
  from outside their pages. Copy the picture on the website and use **Paste Picture**, or save
  it and use **From a File…**. Addresses on your computer or local network are always
  refused, and so is every address when Zen uses a proxy; save such a picture and use
  **From a File…**.
- **Pictures I added can't be removed in the picker any more.** Zen Icons's list of added
  pictures (`zen-icons-added-pictures.json` in your Zen profile) was damaged. Zen Icons kept
  it as `zen-icons-added-pictures.json.damaged-<date>` and started a new list. The pictures
  still show under their names; remove the older ones from the Added Pictures folder.
- **A tab or Space shows a plain picture instead of my image.** The image was renamed,
  moved or deleted. Put it back, or choose it again.
- Only if you used an unpublished test build from before 0.3.0-rc.4: read
  [Upgrading an Older Local Test Build](CUSTOM-ICONS.md#upgrading-an-older-local-test-build)
  before updating.

## Credits

Zen Icons is under the [Mozilla Public License 2.0](LICENSE-MPL-2.0.txt), like the Zen code it builds on.
Lucide and its Feather-derived artwork retain the complete
[ISC and MIT notices](lucide/LICENSE.md), covering both included SVG variants.

[All mods](../README.md)

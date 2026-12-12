# Zen Icons

Zen lets you give a tab, a folder or a Space (Zen's separate sets of tabs, such as Work
and Home) its own small icon. Zen Icons swaps Zen's short list of plain icons for a picker
with about 3,800 emoji and icons, a search box, and room for your own pictures.

![The Zen Icons picker opened from a tab: a search box and Filter button at the top, Reset Icon and the Default tile below, then the Accessibility and Activities categories](screenshots/picker-overview.png)

Everything stays on your computer. The mod goes online only when you add a picture from a
web address, and then only once.

## Features

### A bigger picker in the usual place

Right-click a tab (pinned tabs and Essentials too), a folder, or a Space's name or icon,
and choose **Change Icon…**. Zen Icons opens in place of Zen's picker, beside the sidebar.
Click an icon to use it. The picker stays open so you can try a few; click outside it or
press Esc to close it.

The icons come in three sets: **Emojis** (1,923), **Zen Icons** (94) and **Lucide** (1,774
simple line icons from [lucide.dev](https://lucide.dev)), plus **Custom Icons**, your own
pictures. Zen Icons are Zen's own 86 solid icons plus 8 in the same style that Arc browser
users will know and Zen lacks: server, calendar, bandage, receipt, thumbs up, train, an
outline cloud and a single music note (from [Ionicons](https://ionic.io/ionicons), like
Zen's own). Lucide also has line-style versions of everyday icons in Zen's set, such as
heart, star, bell, book and lightning, so you can choose the solid or the line look.
They are grouped in categories such as Animals or Weather; click a category's heading to
fold it.

To change icons faster, turn on **Double-Click an Icon to Change It** in the settings.
Then a double-click on a tab's, folder's or Space's icon opens the picker. A single click
still does what it always did. (One small catch: a pinned tab that has left its pinned page
shows a reset button where its icon was. With this setting on, a click on that button waits
half a second before it resets, in case it becomes a double-click.)

The picker also works from the keyboard. In the search box, press Down to move into the
icons, use the arrow keys to move around and Enter to choose. The cursor stays in the
search box, so you can keep typing to search again.

### Search

Type in the box at the top. Search finds icons by name and by related words: `camera`
finds cameras, video cameras and photo icons. A name is only a label: search also knows
the other everyday names for things, so `bin` or `rubbish` finds Trash, `couch` finds
Sofa, `mobile` finds Smartphone and `screw` finds Hex Nut.

Results are grouped by category, and each category appears once, under its own name. The
category with the best match comes first. Inside a category the best matches come first:
icons named (or also called) exactly what you typed, then other icons that match all your
words, then icons found only through another name, then icons that match only part of a
word. When an icon and an emoji match equally well, the icon comes first. So `heart` shows
Zen's solid heart and Lucide's line heart under Symbols, then the heart emoji under Smileys
& Emotion. A category keeps its weaker matches with it, so it can show a few loose matches
before the next category starts: `bin` shows Zen's Trash, Lucide's two trash cans and then
File Digit (a partial match) under Files, before the litter-in-bin emoji under Symbols.

No icon is shown twice. Zen's Heart and Lucide's Heart are different drawings, so both are
listed. A Lucide icon that draws the same thing as one of Zen's sits in the same category.

An icon's old name still finds it (`zap`, `nut`), British and American spellings both work
(`colour` or `color`, `favourite` or `favorite`), and `wifi` finds Wi-Fi. You can also paste an emoji to find
it. The built-in icons have English names, so search in English; your own pictures can
have names in any language.

![The picker after typing "camera": Media first, with Lucide's camera, Zen's video camera and other camera and video icons, then the camera emoji under Objects](screenshots/picker-search.png)

### Filter

Open **Filter** beside the search box. Untick an icon set or a category to hide it.
Click a category name to clear the search and jump there. If the name is dimmed, turn
on an icon set that includes it. In a folder's picker, **Show Folder Outline** is here
too (see [Folders](#folders)).

Ticking or unticking icon sets and categories lasts until the picker closes. To start
with the same choice every time, click **Save as Defaults for Tabs** (or Folders, or
Spaces). The tab, folder and Space pickers each keep their own defaults, and Filter is the
only place to change them. Out of the box every icon set is ticked and no category is
hidden. Defaults change what the picker shows next time, not icons you already chose. A
hidden category is left out of search too. **Show Folder Outline** is different: it
changes that folder at once and stays that way.

Since 0.4.4, a Lucide icon that draws the same thing as one of Zen's sits in Zen's
category: Lucide's Heart is under Symbols, not Other. So hiding Other no longer hides
Lucide's Heart, and hiding Symbols hides both hearts.

![The Filter panel of a folder's picker, its top and bottom side by side: Icon Sets, Show Folder Outline, categories with Animals unticked, Open Custom Icons Folder and Save as Defaults for Folders](screenshots/picker-filter.png)

### Removing an icon

On a tab, **Reset Icon** removes your icon and brings back the website's own icon (its
favicon) without reloading the page. If Zen has no saved copy of that icon, the tab shows a
blank square until the site sends it again.

The **Default** tile near the top of the picker is always there, even while you search:

- on a tab it keeps Zen's blank square, even when the site has an icon of its own;
- on a folder it removes the icon and brings the folder outline back;
- on a Space it removes the icon, and Zen shows a small grey dot.

### Blank tab icons

A tab without a website icon, or set to Default, shows Zen's faint square, tinted with the
Space's colour. If you'd rather see a clearer grey square, turn off **Tint Blank Tab Icons
in the Space's Colour**.

![Two tabs with no website icon: with the setting on, a faint square (left); with it off, a clearer grey square (right)](screenshots/blank-tabs.png)

### Folders

Zen on its own offers only plain icons for folders. With Zen Icons they can have emoji and
your own pictures too. Untick **Show Folder Outline** in Filter to show just the icon,
larger, without the folder shape, like the Home folder here. Each folder keeps its own
choice.

![The sidebar after choosing icons: the Space has one of your own pictures (a sun), the Home folder a house emoji without its outline, and tabs a music note emoji, a rocket from Zen's set and a book from Lucide](screenshots/sidebar-result.png)

If you also use [Better Zen Folders](../better-zen-folders/) and give a folder a colour,
Zen's icons and Lucide icons take that colour. With the outline, the folder is filled with
the colour and the icon is drawn in black, or in white on a dark colour such as navy, so it
stays clear. The folder's edge is black in light mode and light in dark mode, as on Zen's
own folders. Without the outline, the icon itself is coloured. Emoji and your own pictures
keep their own colours. Neither mod needs the other.

![Three coloured folders with Better Zen Folders: Garden (green outline, black leaf), Photos (no outline, blue camera) and Letters (purple outline, love-letter emoji in its own colours)](screenshots/folder-colours.png)

### Your own pictures

Click **Add Your Own Picture**, the picture-with-a-plus button beside the search box, and
add a picture in one of three ways:

- **From a File…** opens your computer's file chooser. The picker closes for a moment and
  comes back once you have chosen.
- **Paste Picture** adds a picture you copied, for example with Copy Image on a web page.
  Ctrl+V (Cmd+V on a Mac) in the picker does the same. If the clipboard holds text as
  well, Ctrl+V in the search box or the address field pastes the text.
- **Web address:** paste the address of a picture and click **Download** or press Enter.
  It is downloaded once, without your cookies or logins, and from then on used from the
  copy on your computer.

The picker highlights the new picture under **Added Pictures**. Press Enter or click
the picture to use it. If you start another search or open a different picker while
it downloads, the picture is still saved and your new selection stays put.

![The picker with Add Your Own Picture open: From a File…, Paste Picture, a Web address field with Download, the limits, the message Added “Red Apple”, and the new apple highlighted under Added Pictures](screenshots/add-picture.png)

What it accepts:

- PNG, JPG, WebP, AVIF or ICO, checked from the picture itself, not its name. Not SVG or GIF.
- Up to 5 MB for a file or a download, and 32 MB for a pasted picture (copied pictures
  take more room than the file they came from). At most 16 megapixels (for example
  4096 × 4096) and 8192 pixels on a side.
- Only public websites. Addresses on your computer or local network, such as a router,
  are refused, also when a website redirects there. With a proxy, web addresses can't be
  used at all, because Zen Icons can't see where the picture would come from.

Each picture is saved as a PNG in the `zen-icon-packs` folder of your Zen profile, so it
works offline and after a restart. Pictures wider or taller than 512 pixels are shrunk to
512, which is plenty for an icon; smaller ones keep their size. Below 32 pixels a picture
may look blurry, and the picker tells you so. Animation and hidden details, such as where a
photo was taken, are not kept.

A picture is named after its file or web address, or after the date and time when pasted
(`Pasted 2026-12-07 14.03.22`), and search finds it by that name. Its file also gets a short
tag, for example `Red Apple (k3j9x2a8).png`, so a removed picture's file name is never used
again and a tab that used it never shows a different picture by mistake.

To remove a picture you added, right-click it in the picker (or move to it with Tab and
press Delete) and choose **Remove**. Tabs, folders or Spaces that used it show a plain icon
instead. Pictures in your own packs, put in the folder by hand, or changed after they were
added are removed in the folder instead.

### Packs of your own pictures

For many pictures at once, or to sort them into categories, put them in folders yourself:

1. In the picker, choose **Filter → Open Custom Icons Folder**. This opens the
   `zen-icon-packs` folder in your Zen profile.
2. Make a folder inside it (a pack), for example `My Icons`. Pictures placed straight in
   `zen-icon-packs` are ignored.
3. Folders inside the pack become categories: `My Icons/Sports/football.png` shows under
   Sports. Pictures straight in the pack show under Other.
4. Close and reopen the picker.

The same types work as above, up to 5 MB each. Pictures keep their shape and colours. File
names become the names you search for: `AmericanFootball-NFL.jpg` is found as American
Football NFL. For extra search words, category icons and sharing packs, see the
[custom icons guide](CUSTOM-ICONS.md).

![The picker with only Custom Icons ticked in Filter: a pack of your own pictures in its Sports and Weather categories](screenshots/custom-icons.png)

Your pictures belong to your Zen profile, not to the mod: updating or removing Zen Icons
never deletes them, so include them in your backups. If you rename or move a picture you
use, choose it again.

## Settings

In Zen's settings, **More settings → Sine Mods**, then the settings button on the Zen
Icons card.

![The Zen Icons settings window: General with its two settings, then Picker Defaults with one line saying where to choose them](screenshots/settings.png)

**General**

| Setting | What it does | Default |
| --- | --- | --- |
| Double-Click an Icon to Change It | A double-click on a tab's, folder's or Space's icon opens the picker. See [A bigger picker](#a-bigger-picker-in-the-usual-place). | Off |
| Tint Blank Tab Icons in the Space's Colour | Off shows a clearer grey square on tabs without an icon. See [Blank tab icons](#blank-tab-icons). | On |

**Picker Defaults** has only a line that points to [Filter](#filter): each picker's icon
sets and hidden categories are chosen there, with **Save as Defaults**. Out of the box every
icon set is ticked and no category is hidden. Up to 0.4.4 the settings also had Show and
Hidden Categories rows for each picker; a choice saved there still works and shows in
Filter.

## Limits

- In a narrow window the filter list uses one column. If space is tight, scroll below
  the search box to reach the pictures.
- Tested on Zen 1.26b (December 2026), on its own and with Better Zen Folders. Zen has
  no official interface for mods, so a Zen update can break the picker. If Zen Icons can't
  find Zen's picker, Zen keeps its own.
- Zen's little pop-up windows have no sidebar, so there is nothing to change there.
- If you turn the mod off or remove it, Zen keeps your choices and emoji and Zen's own icons
  keep showing. Lucide icons, the 8 icons Zen Icons adds to the Zen Icons set (from
  Ionicons), your own pictures and the Default blank square need the mod, so tabs, folders
  and Spaces that use them show nothing there until you turn it back on or choose other
  icons.

## Troubleshooting

- **The picker looks like Zen's small one.** The mod isn't running. In Sine Mods, check
  that Zen Icons is on and that **Enable installing JS from unofficial sources** is on.
- **The Mods page in Zen's settings window is blank.** That's a known Sine problem with
  Zen 1.25. Use **More settings → Sine Mods** instead.
- **My pack pictures don't show.** They must be inside a pack folder
  (`zen-icon-packs/<pack>/…`), in one of the types above, with **Custom Icons** ticked in
  Filter. Then close and reopen the picker.
- **A web address doesn't work.** Some websites refuse downloads without cookies. Copy the
  picture on the website and use **Paste Picture**, or save it and use **From a File…**.
  Do the same for pictures on your own network or when Zen uses a proxy.
- **Pictures I added can't be removed in the picker any more.** Zen Icons' list of added
  pictures (`zen-icons-added-pictures.json` in your Zen profile) was damaged. Zen Icons
  kept it as `zen-icons-added-pictures.json.damaged-<date>` and started a new list. Remove
  the older pictures from the Added Pictures folder by hand.
- **A tab or Space shows a plain icon instead of my picture.** The picture was renamed,
  moved or deleted. Put it back or choose it again.
- Only if you used an unpublished test build from before 0.3.0-rc.4: read
  [Upgrading an Older Local Test Build](CUSTOM-ICONS.md#upgrading-an-older-local-test-build)
  before updating.

## Credits and licence

Version 0.4.7. Zen Icons is under the [Mozilla Public License 2.0](LICENSE-MPL-2.0.txt),
like the Zen code it builds on. Lucide and its Feather-derived artwork keep their complete
[ISC and MIT notices](lucide/LICENSE.md), covering both included SVG variants. The 8 added
icons in the Zen Icons set come from [Ionicons](https://github.com/ionic-team/ionicons)
v8.1.1 by Ionic, under the [MIT licence](ionicons/LICENSE.md).

## Install

Install it in [Sine](https://github.com/CosmoCreeper/Sine) from this folder URL:

```text
https://github.com/YiftahCooper/Zen-Mods/tree/main/zen-icons
```

Sine's **Enable installing JS from unofficial sources** must be on. See the
[Installation section](../README.md#installation) of the main README for the rest.

[All mods](../README.md)

# Zen Icons

Give a tab, folder or Space (a separate set of tabs, such as Work or Home) an icon
you can spot at a glance. Zen Icons adds search, about 3,800 icons and emoji, and
the option to use your own pictures.

For example, give your reading list a book, your Home folder a house emoji and
your Space a picture of the sun.

![The sidebar with a sun for the Space, a house for Home and a book for a reading tab](screenshots/sidebar-result.png)

## Choose an icon

Right-click a tab, a folder or a Space's name or icon. Choose **Change Icon…** to
open the picker (the panel of icons). Pinned tabs and Essentials (shortcuts at
the top of the sidebar) work too.

Click an icon to try it. The picker stays open so you can try a few. Click outside
it or press Escape when you're happy with your choice.

![The tab icon picker with a search box, Reset Icon, Default and two groups of icons](screenshots/picker-overview.png)

Click a category heading to fold or reopen it. You can choose from four sets.

- **Emojis** has 1,923 emoji.
- **Zen Icons** has Zen's 86 solid icons plus eight in the same style, including
  a calendar, train and server.
- **Lucide** has 1,774 line drawings. Try searching for `heart` to compare the
  outline with Zen's solid heart.
- **Custom Icons** holds [your own pictures](#add-your-own-picture).

### Search

Type `camera` to see cameras, video cameras and related icons. Results stay grouped
by category, with the best matching category first. Within a category, closer matches
come first. On a tie, icons appear before emoji.

![Search results for camera, with camera icons under Media and emoji under Objects](screenshots/picker-search.png)

Try everyday names like `bin` for Trash or `couch` for Sofa. British and American
spellings both work, and you can paste an emoji to find it. Search the built-in sets
in English. Your own pictures can have names in any language.

To use the keyboard, press ↓ in the search box, move with the arrow keys and press
Enter to choose. Start typing again to change the search.

### Filter

Open **Filter** beside the search box. All sets and categories start visible.
Untick one to hide it from both browsing and search. Click a category name to clear
the search and jump there. If it's dimmed, enable a set that includes that category.

Changes last until you close the picker. **Save as Defaults for Tabs**, **Save as
Defaults for Folders** and **Save as Defaults for Spaces** each save a separate
choice. For example, to see only line drawings when picking a folder icon, leave only
**Lucide** ticked in a folder's picker and click **Save as Defaults for Folders**.
Your tab and Space choices stay the same, and icons you've assigned stay in place.

![A folder's Filter panel with icon sets, Show Folder Outline, category choices and Save as Defaults for Folders](screenshots/picker-filter.png)

In a narrow window the list uses one column. Scroll below the search box to reach
pictures and controls further down.

## Change a folder's shape or colour

**Show Folder Outline** in **Filter** starts on. Untick it to make the icon larger
and hide the folder shape. The change takes effect immediately for that folder.
There's no need to click Save as Defaults.

If you also use [Better Zen Folders](../better-zen-folders/), try a folder colour.
With the outline on, the colour fills the folder and the icon appears in black or
white so it's easy to see. With the outline off, the icon itself takes the colour.
Emoji and pictures always keep their own colours.

![A green folder with a black leaf, a blue camera without an outline and a purple folder with a full-colour emoji](screenshots/folder-colours.png)

## Restore an icon or leave it blank

On a tab, **Reset Icon** brings back the website's own icon without reloading.
If Zen hasn't saved it, a blank square appears until the site sends the icon again.

The **Default** tile stays available while you search. Its effect depends on what
you're changing.

- **Tab** keeps a blank square even when the website supplies an icon.
- **Folder** removes the icon and restores the folder outline.
- **Space** removes the icon and leaves Zen's small grey dot.

A blank tab icon is a faint square in the Space's colour by default. For a clearer
grey square, turn off **Tint Blank Tab Icons in the Space's Colour** in settings.

![Blank tab icons with tint on at left and off at right](screenshots/blank-tabs.png)

## Add your own picture

Click **Add Your Own Picture** (the picture with a plus beside the search box).

- **From a File…** lets you choose a picture on your computer. The picker reopens
  after you choose.
- **Paste Picture** adds a copied image. Ctrl+V (Cmd+V on Mac) works too. If a text
  box pastes words instead, click **Paste Picture**.
- **Web address** accepts a direct link to a picture. Click **Download** or press
  Enter. The mod downloads the picture once without sending your cookies or login.
  This is the only time the mod needs an internet connection.

The new picture is highlighted under **Added Pictures**. **Press Enter or click
the picture to use it.** If you start another search or switch pickers while it
downloads, the picture is saved without changing your new selection.

![Add Your Own Picture with the three ways to add an image and a new apple highlighted below](screenshots/add-picture.png)

### Which pictures work?

- Use PNG, JPG, WebP, AVIF or ICO. SVG and GIF aren't supported.
- The limit is 5 MB for a file or download and 32 MB for a pasted picture.
  Images can be up to 16 megapixels (for example, 4096 × 4096), with neither
  side longer than 8192 pixels.
- Downloads work only from public websites. If a site requires a login, the
  picture is on your local network or Zen uses a proxy (a server that relays
  requests), save the picture or copy and paste it instead.

The picker saves a still PNG up to 512 pixels on its longest side. It removes
extra details such as a photo's location. Pictures smaller than 32 pixels can look
blurry. Search by the file name, the name from the link or, for pasted pictures,
the date and time you added them.

### Remove a picture

Right-click a picture you added and choose **Remove**. With the keyboard, Tab to
it, press Delete and confirm. Anything using that picture falls back to a plain
icon. To remove a picture you added by hand or edited after adding it, use the
folder on your computer.

### Add a whole collection

1. Choose **Filter → Open Custom Icons Folder**. This opens `zen-icon-packs` in your
   Zen profile (the folder where Zen saves your settings).
2. Create a folder inside it, such as `My Icons`. That's your pack. Loose pictures
   outside a pack are ignored.
3. Put pictures in the pack, up to 5 MB each. For example, `My Icons/Sports/football.png`
   appears under **Sports**. Pictures directly in `My Icons` appear under **Other**.
4. Close and reopen the picker. Make sure **Custom Icons** is ticked in **Filter**.

![A custom pack with Sports and Weather categories](screenshots/custom-icons.png)

File names become search terms. For extra names, category icons and sharing packs,
see the [custom icons guide](CUSTOM-ICONS.md). Updating or removing the mod leaves
your pictures in your profile. Include them in your backups.

## Settings

Open **More settings → Sine Mods** and click the gear on the Zen Icons card.

| Setting | Default | What it does |
| --- | --- | --- |
| **Double-Click an Icon to Change It** | Off | Open the picker by double-clicking a tab, folder or Space icon. |
| **Tint Blank Tab Icons in the Space's Colour** | On | Turn off for a [clearer grey square](#restore-an-icon-or-leave-it-blank). |
| **Picker Defaults** | All sets and categories visible | Choose what appears in each picker's [Filter](#filter) and save it there. |

![General settings and a reminder that picker defaults are saved in Filter](screenshots/settings.png)

If a pinned tab has left its original page, Zen shows a reset button over its icon.
With double-click enabled, a single click there waits half a second before resetting
the tab, in case you click twice.

## Tips and limits

- **A picture has disappeared.** Put the file back under its original name and reopen
  the picker, or choose it again. A folder shows the plain folder shape while the
  picture is missing. Its picture and outline choice return when the file is back.
- **Remove isn't available.** Use **Filter → Open Custom Icons Folder** to manage
  files directly. This also works if Zen Icons loses its list of added pictures.
  See [how added pictures are stored](CUSTOM-ICONS.md#adding-single-pictures-in-the-picker).
- **Only Zen's small picker opens.** Check that Zen Icons and Sine's **Enable
  installing JS from unofficial sources** are on. After a Zen update, check for a
  mod update too. Windows without a sidebar have no icons to change.
- **Turning the mod off** leaves your choices saved. Emoji and Zen's own icons
  keep working. Lucide, the eight extra icons, custom pictures and the Default
  square may appear empty until you turn the mod back on or choose another icon.

Zen Icons 0.4.9 was tested with Sine on Zen 1.27.1b for Linux, on its own and with
Better Zen Folders.

## Install

Use this folder URL in [Sine](../README.md#installation) with **Enable installing
JS from unofficial sources** turned on.

```text
https://github.com/YiftahCooper/Zen-Mods/tree/main/zen-icons
```

## Credits and licence

Zen Icons uses the [Mozilla Public License 2.0](LICENSE-MPL-2.0.txt), like the Zen
code it builds on. [Lucide](https://lucide.dev) and its Feather-derived artwork keep
their [ISC and MIT notices](lucide/LICENSE.md) for both included versions. The eight
extra icons are from [Ionicons](https://github.com/ionic-team/ionicons) v8.1.1 by
Ionic, under the [MIT licence](ionicons/LICENSE.md).

# Better Zen Folders

Better Zen Folders adds the things Zen's folders are missing:

- **Sticky:** keep chosen tabs and folders on screen when you collapse the folder
  they're in.
- **Folder colours:** give each folder one of eight colours, or your own.
- **Quicker folder controls:** a **+** button for new tabs, double-click to rename,
  and moving a folder into another folder or Space.
- **Tidier previews:** when you point at a collapsed folder, Zen's list of its tabs
  is grouped by subfolder.
- **Exact drag targets:** when nested folders end in the same place, choose which
  one a dragged tab goes into.
- **Pin addresses only when you want to:** a tab in a folder keeps a "home" address
  only if you choose **Pin URL**.

On the left, the folder **Work** is open. On the right, it's collapsed: only its two
Sticky tabs, **Weekly plan** and **Design specs**, stay in view, with the **Docs**
subfolder that leads to one of them. The short line under a tab's icon marks it as
Sticky. Each folder's icon and the coloured line down its side show its colour (red
for Work, blue for Docs, green for Home).

![Two views of the same sidebar side by side. Left: the Work folder open, with its tabs and the Docs subfolder. Right: Work collapsed, still showing Weekly plan, Docs and Design specs, each Sticky tab with a short coloured line under its icon.](screenshots/sticky-and-colours.png)

## Install

You need [Sine](https://github.com/CosmoCreeper/Sine), the mod manager for Zen
([how to install a mod](../README.md#installation)). Paste this URL into Sine's
install box and click **Install**:

```text
https://github.com/YiftahCooper/Zen-Mods/tree/main/better-zen-folders
```

This mod runs JavaScript, so Sine's **Enable installing JS from unofficial
sources** setting must be on.

Install this folder's URL, not the whole repository. [Zen Icons](../zen-icons/) is
optional: the two mods work alone or together.

The first time the mod runs, Zen asks once about **Folder URL Pins**. See
[URL pins in folders](#url-pins-in-folders) before you answer. If you're not sure,
choose **Not Now**: Zen's own pin behaviour stays, and you can turn the feature on
later with the **Separate URL Pins in Folders** setting.

## Using it

### Sticky tabs and folders

A Sticky tab or folder stays visible when you collapse the folder it's in. This
also works when you collapse a Space's pinned tabs. Sticky only changes what you
see. It doesn't move the tab, keep it loaded or protect it from closing.

- **Turn it on:** right-click a tab in a folder (or a pinned tab) and choose
  **Sticky Tab**. For a folder, right-click it and choose **Sticky Folder**.
- **Or use the marker:** point just below a tab's or folder's icon. A faint line
  appears. Click it.
- **What you see:** a short coloured line under the icon, in the folder's colour.
- **Turn it off:** click the line again. For half a second it fades. Click again
  in that time to keep it Sticky.

If you prefer, the settings offer a small folded corner instead of the line. The
marker is hidden when the sidebar is collapsed; the menu command still works.

### Adding tabs to a folder

- Point at a folder and click its **+** button, or right-click the folder and choose
  **New Tab in Folder**. Type an address as usual. The new tab opens inside that
  folder, at the bottom (you can choose the top in the settings).
- Links you open in a new tab from a folder tab stay in the same folder, next to
  the tab they came from. So does a Glance preview that you open as a full tab.
  Background tabs stay in the background.

The **+** button and the automatic placement work in ordinary folders, not in
Zen's live folders.

### Folder colours and the folder menu

Right-click a folder to see the mod's commands next to Zen's own:

- **Folder Colour…** opens eight colour circles. Click one to use it. **Custom
  Colour…** lets you pick any colour; **Reset to Default** goes back to the Space's
  colour. The colour shows on the folder's icon, its guide line and the Sticky lines
  of its tabs.
- **Sticky Folder** (see above).
- **New Tab in Folder** (see above).
- **Move to Folder** moves the whole folder, with everything in it, into another
  folder in the same Space.
- **Move to Space** moves the folder to another Space. (This is Zen's own command,
  renamed.)

The menu for the folder **Work**. The other commands are Zen's own:

![A folder's right-click menu: Rename Folder…, Change Icon…, Folder Colour…, Sticky Folder, Unload All Tabs, New Tab in Folder, New Subfolder…, Move to Folder, Move to Space, Convert folder to Space, Share Folder…, Unpack Folder, Delete Folder](screenshots/folder-menu.png)

**Folder Colour…** opens below the folder. The tick shows the colour it has now:

![The Folder Colour panel under the Work folder: eight round colour swatches with a tick on the red one, then Custom Colour… with a red circle, and Reset to Default](screenshots/folder-colour.png)

A tab's right-click menu also gets a **Move to Space** submenu, next to **Move to
Folder**, when you have more than one Space. Zen's own **Move Tab** submenu, with
what's left in it, is renamed **Move Elsewhere**. Both move menus show each
folder's and Space's icon and colour.

### Preview of a collapsed folder

Point at a collapsed folder's name. Zen shows a list of the tabs hidden inside it,
with a search box. The mod groups that list under subfolder headings, in the same
order as the sidebar. Click a heading to open or close it. This only changes the
list, not the folder.

Here **Work** is collapsed. The list shows the tabs that are hidden: two directly in
Work, then two under the **Docs** heading. (Weekly plan and Design specs aren't
listed, because as Sticky tabs they're still in view.)

![The preview list beside the collapsed Work folder: a "Search Work…" box, Project notes and Quarterly report, then a Docs heading with its folder icon and Draft letter and Budget sheet under it](screenshots/folder-preview.png)

### Dragging a tab into nested folders

At a folder's bottom edge, it's hard to say where a dropped tab will land: inside
the folder, or after it. With nested folders, several bottom edges meet. Drag one
tab to that edge and wait a moment. A small list appears: **End of** the innermost
folder, or **After** a folder in each folder around it, up to **Pinned Tabs** (the
top level). Drop on the line you want. Each line has its folder's colour (you can
turn that off).

While dragging, a collapsed folder opens after you hover over it for half a second.
If you then leave without dropping a tab inside, it closes again.

### URL pins in folders

In Zen, every tab in a folder is a pinned tab. A pinned tab remembers the address
it was pinned with. Zen can send it back there (**Reset to Pinned URL**), and if
Zen's startup reset is on, it does that every time Zen starts.

With this mod, tabs in folders act like ordinary tabs: they keep the page you left
them on. If you want a folder tab to remember an address, right-click it and choose
**Pinned URL → Pin URL**. A small pin badge then appears next to its icon. The same
submenu has **Reset to Pinned URL**, **Edit Pinned URL…** and **Use Current Page as
Pinned URL**. To remove the pin, choose **Unpin URL** or click the badge. Unpinning
doesn't move, reload or close the tab.

Below, **Weekly plan** has a pinned address: see the pin badge before its name.
Its menu also shows **Sticky Tab** ticked.

![The right-click menu of the Weekly plan tab, with Sticky Tab ticked and the Pinned URL submenu open: Unpin URL, Reset to Pinned URL, Edit Pinned URL… and Use Current Page as Pinned URL. In the sidebar, a small pin sits before the name Weekly plan.](screenshots/pinned-url.png)

The first time the mod starts, Zen asks before switching this on:

- Tabs already in folders become ordinary tabs. (Zen can't tell which ones you
  meant to pin.) Pin the ones you want again.
- If Zen's automatic reset to pinned addresses at startup is on, the mod turns it
  off, so every tab opens on its last page. You can still reset a tab by hand.
- **Not Now** turns the feature off in the settings, and Zen's own behaviour stays.

URL pins don't work in private windows. Zen's own pin behaviour applies there. Tabs
outside folders and Zen's Essentials aren't affected.

### Other changes

- **Rename:** double-click a folder's name.
- **Close a folder tab:** **Ctrl+W** or a middle-click closes it, like an ordinary
  tab. **Undo Close Tab** puts it back in its folder.
- **Middle-click a folder** deletes the whole folder and its tabs. This is on by
  default; turn it off in the settings if you might do it by accident.
- **Empty folders** are deleted when their last tab closes or moves out. This is on
  by default too.
- **Moving tabs:** tabs you move with **Move to Folder**, or drop onto a folder's
  name, go to the bottom of the folder. You can choose the top instead.
- **Guide lines** in each folder's colour show which tabs belong to which folder.
  Their pattern changes with each level: solid, long dashes, short dashes, dots.

Your Sticky choices, folder colours and URL pins are saved and survive a restart.

## Good to know

- Tested in fresh test profiles with Zen 1.24.1b (November 2026), alone and
  together with Zen Icons. The screenshots come from Zen 1.25b with only this mod
  installed and simple test pages. It hasn't been tested with other mods that
  change the sidebar.
- Zen has no official mod interface, so a Zen update can break parts of this mod
  until it's updated.
- As with any mod that changes tabs, back up your Zen profile before you install it.

## Settings

Times in **ms** are milliseconds: 500 ms is half a second, and 0 means no wait.

<details>
<summary>Show all settings</summary>

### Creating and Moving

| Setting | Default | What it does |
| --- | --- | --- |
| New Tab Position in Folder | Bottom | Where tabs from the folder **+** and **New Tab in Folder** go: **Top** or **Bottom**. |
| Place Moved Tabs | At the Bottom | Where tabs go when you use **Move to Folder** or drop them on a folder's name. If you drop a tab between two items, it stays where you dropped it. |
| New Subfolder Position | Bottom | Where Zen's **New Subfolder** puts the new folder: **Top** or **Bottom**. |
| Place Moved Folders | At the Bottom | The same as Place Moved Tabs, for whole folders. |

### URL Pins in Folders

| Setting | Default | What it does |
| --- | --- | --- |
| Show Pin Badge on Top-Level Pinned Tabs | Off | Shows a pin badge on pinned tabs that aren't in a folder. Clicking it unpins the tab, which moves it to the normal tab list. |
| Separate URL Pins in Folders | On | Folder tabs remember an address only when you choose **Pin URL**. Turning it off brings back Zen's behaviour and keeps your choices for later. |
| Pin URLs for New Folder Tabs | Off | New tabs in folders get **Pin URL** automatically. Tabs you move or restore keep their own choice. |
| Delay Before Unpinning a URL (seconds) | 0 | After you click a pin badge, the time you have to click it again and keep the pin. 0 unpins at once. |

### Sticky and Collapsing

| Setting | Default | What it does |
| --- | --- | --- |
| Enable Sticky Tabs | On | Lets tabs be Sticky. Turning it off keeps your choices for later. |
| Enable Sticky Folders | On | The same, for folders. |
| Sticky Marker | Icon Underline | **Icon Underline** (a line under the icon) or **Folded Corner** (a small triangle at the row's corner). |
| Delay Before Removing Sticky (seconds) | 0.5 | After you click a Sticky marker, the time you have to click it again and keep it Sticky. 0 removes it at once. Decimals work. |
| Subfolders When Parent Is Collapsed | Hide Non-Sticky Subfolders | What a collapsed folder still shows of its subfolders: **Hide Non-Sticky Subfolders**, **Show Expanded Subfolders Only** or **Show All Subfolders**. Sticky items, and the folders leading to them, always show. |

### Folder Previews

| Setting | Default | What it does |
| --- | --- | --- |
| Subfolders in Folder Previews | Start Expanded | How subfolders look when a preview opens: **Start Expanded**, **Expand Child Folders Only** (deeper levels start closed), **Start Collapsed**, or **Hide Subfolders** (their tabs aren't listed or searched). The sidebar doesn't change. |

### Folder Controls

| Setting | Default | What it does |
| --- | --- | --- |
| Show the New Tab Button | On Hover or Keyboard Focus | When the folder **+** shows: **On Hover or Keyboard Focus**, **Always Visible** or **Hidden**. **New Tab in Folder** stays in the menu either way. |
| Double-Click a Folder Name to Rename It | On | Turns double-click renaming on or off. Zen's **Rename** menu command always works. |
| Folder Title Click Delay (ms) | 300 | Shown only when double-click renaming is on. A single click on a folder's name waits this long for a second click before opening or closing the folder. A longer delay makes double-clicking easier. |
| Escape While Renaming a Tab or Folder | Save Name | What Escape does while you rename: **Save Name** or **Cancel Changes**. Clicking away always saves. |
| Middle-Click a Folder to Delete It | On | A middle-click on a folder's name deletes the folder and its tabs. |
| Delete Regular Folders When They Become Empty | On | Deletes an ordinary folder when its last tab closes or moves out. Live folders aren't affected. |
| Show Unload Button on Folder Rows | Off | Shows Zen's minus button when you point at a folder. It unloads the folder's tabs to free memory. It doesn't close, reset or collapse anything. Zen's **Unload All Tabs** menu command works either way. |

### Dragging

| Setting | Default | What it does |
| --- | --- | --- |
| Drag-to-Expand Delay (ms) | 500 | How long you hover a dragged tab over a collapsed folder before it opens. |
| Drag Destination Hover Delay (ms) | 300 | How long you wait at a folder's bottom edge before the list of drop places appears. |
| Colour-Code Drag Destinations | On | Shows each folder's colour in that list. Off uses plain icons. |
| Re-collapse Drag-Opened Folders After Leaving (ms) | 500 | A folder that opened during a drag closes again this long after you leave it, unless you dropped a tab inside. |

### Appearance

| Setting | Default | What it does |
| --- | --- | --- |
| Show … on Folders Without an Icon | Off | On a collapsed folder with no icon of its own, shows dots when some of its tabs are still visible. |
| Folder Name Font Size (px) | 14 | Text size of folder names. Decimals such as 14.5 work. Tab names don't change. |
| Show Folder State Chevron | Only for Folders With Outline Disabled | A small arrow at the end of the folder row that shows whether a click opens or closes it: **Only for Folders With Outline Disabled**, **All Folders** or **Hidden**. Turning off a folder's outline is a [Zen Icons](../zen-icons/) option, so without Zen Icons the default shows no arrows. |
| Show Folder Hierarchy Guide Lines | On | The coloured guide lines that show which tabs belong to which folder. |

### Menus

| Setting | Default | What it does |
| --- | --- | --- |
| BZF Menu Command Icons | Mod Icons | Icons next to this mod's menu commands: **Off**, **Mod Icons**, or **Context Menu Icons Compatibility** (if you use the Context Menu Icons mod). Sticky's tick is always shown. |
| Show Icons and Colours in Move Menus | On | Shows each folder's and Space's icon and colour in **Move to Folder** and **Move to Space**. |
| Outline-Free Icon Size in Move Menus (%) | 120 | Size of folder icons without an outline in **Move to Folder**. 100 is their normal size. The sidebar doesn't change. |

### Folder Colours

| Setting | Default | What it does |
| --- | --- | --- |
| Use Space Colour for Default Folders | On | Folders without a chosen colour use their Space's colour. Off makes them grey. Colours you chose don't change. |
| Customise Preset Colours | Off | Lets you change the eight colours in **Folder Colour…**. Folders using a preset follow your changes; custom colours don't. |
| Swatch 1 to Swatch 8 | #e76565, #ef8f4b, #e3bd41, #51c67c, #3ebcd2, #5f95eb, #9b79ea, #e46da9 | Shown when Customise Preset Colours is on. Type a colour code such as `#51c67c`, or click the colour circle to pick one. A changed swatch gets its own reset button. An older folder follows a preset only after you choose that preset for it once. |

### Diagnostics

| Setting | Default | What it does |
| --- | --- | --- |
| Record Drag Diagnostics | Off | For reporting a drag problem. Turn it on, repeat the problem a few times, then right-click an ordinary folder and choose **Copy Drag Diagnostics**. It doesn't record tab names or addresses, and nothing is sent anywhere. |

</details>

[Mozilla Public License 2.0](LICENSE). [All mods](../README.md)

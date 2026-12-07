# Better Zen Folders

Zen lets you group tabs into folders in its sidebar. Better Zen Folders makes those
folders easier to live with: keep your most-used tabs in view when a folder is
closed, give each folder its own colour, add tabs to a folder with one click, and
choose which folder tabs should remember a "home" address.

On the left, the folder **Work** is open. On the right it's closed, yet **Weekly
plan** and **Design specs** stay in view, because they are Sticky (the short
coloured line under a tab's icon). The **Design** subfolder stays too, because it
leads to one of them. Each folder's colour shows on its icon and on the line down
its side.

![Two views of the same sidebar. Left: the red Work folder open, with Team chat, Weekly plan, Quarterly report and the blue Design subfolder. Right: Work closed, still showing Weekly plan, Design and Design specs, each Sticky tab with a short coloured line under its icon.](screenshots/sticky-and-colours.png)

## New to Zen's folders?

- **Folders** live in the top part of a Space's sidebar, with your pinned tabs.
  Click a folder's name to close it (hide its tabs) or open it. Folders can hold
  other folders.
- **Spaces** are Zen's separate sets of tabs, such as "Work" and "Home". Each Space
  has its own folders.
- In Zen, every tab in a folder is a **pinned tab**: it stays when you close the
  window, and Zen can send it back to the address it was pinned with. This mod
  changes that last part (see [Folder tabs and pinned addresses](#folder-tabs-and-pinned-addresses)).

## Install

Install it with [Sine](https://github.com/CosmoCreeper/Sine), the mod manager for
Zen, from this folder's URL:

```text
https://github.com/YiftahCooper/Zen-Mods/tree/main/better-zen-folders
```

The mod runs JavaScript, so turn on Sine's **Enable installing JS from unofficial
sources** first ([step-by-step install](../README.md#installation)). Its settings
open from the gear on its card in Sine Mods (in Zen 1.25: **Settings → More
settings → Sine Mods**).

The first time the mod starts, Zen asks you one question about folder tabs:

![The Folder URL Pins question: tabs in folders can work like ordinary tabs; only tabs you mark with Pin URL keep an address to return to. Buttons: Not Now and Turn Off Startup Reset and Enable.](screenshots/first-run.png)

If you're not sure, choose **Not Now**: Zen keeps its own behaviour and you can
switch this on later. [What the choice means](#folder-tabs-and-pinned-addresses).

## Features

### Sticky tabs and folders

A Sticky tab or folder stays in view when you close the folder it's in, so a
closed folder can still show the two or three tabs you use all the time. It also
works when you collapse a Space's pinned tabs. Sticky only changes what you see: it
doesn't move, load or protect the tab.

- **Make a tab Sticky:** right-click it and choose **Sticky Tab**. For a folder,
  right-click it and choose **Sticky Folder**. The command's icon shows whether it
  is Sticky: a dotted line under the icon when it isn't, a solid line in the
  folder's colour when it is. With the **Folded Corner** marker it shows a dotted
  or filled corner instead, and with **Icons on This Mod's Menu Commands** set to
  **Off**, a tick.
- **Or click the marker:** point just below a tab's or folder's icon. A faint line
  appears there; click it. If you chose the **Folded Corner** marker in the
  settings, point at the row's top-left corner instead.
- **How it looks:** a short line under the icon, in the folder's colour (or a small
  folded corner).
- **Undo it:** click the line again. It fades for half a second first; click once
  more in that time if you changed your mind.

A subfolder that leads to a Sticky tab stays in view too, so you can see where the
tab lives. When the sidebar is collapsed to icons, the marker is hidden; the menu
command still works.

### Folder colours

Right-click a folder and choose **Folder Colour…**. Pick one of eight colours,
**Custom Colour…** for any colour, or **Reset to Default** to go back to the
default: the Space's colour, or grey if you turned off **Use Space Colour for
Default Folders**. The tick marks the current colour.

![The Folder Colour panel below the Work folder: eight colour swatches with a tick on red, then Custom Colour… and Reset to Default.](screenshots/folder-colour.png)

The colour shows on the folder's icon, on the line down the side of its tabs and on
the Sticky lines of its tabs. The icon gets a black outline in light mode and a
light one in dark mode, so even a very dark colour stays visible. Subfolders keep their own colour. The lines change
pattern with depth (solid, long dashes, short dashes, dots), so nested folders are
easy to tell apart.

### The folder menu

Right-click a folder to see the mod's commands next to Zen's own: **Folder
Colour…**, **Sticky Folder**, **New Tab in Folder** and **Move to Folder** come from
this mod. **Move to Space** is Zen's own command, given a clearer name.

![A folder's right-click menu: Rename Folder…, Change Icon…, Folder Colour…, Sticky Folder, Unload All Tabs, New Tab in Folder, New Subfolder…, Move to Folder, Move to Space, Convert folder to Space, Share Folder…, Unpack Folder, Delete Folder.](screenshots/folder-menu.png)

**Move to Folder** moves the whole folder, with everything in it, into another
folder in the same Space. Each folder in the list shows its icon and colour, and a
subfolder shows its path (**Work / Design**):

![The Move to Folder submenu for the Home folder, listing Work with a red folder icon and Work / Design with a blue one.](screenshots/move-to-folder.png)

A tab's right-click menu gets a **Move to Space** submenu too, when you have more
than one Space. What's left of Zen's **Move Tab** submenu (Move to Start, Move to
End, Move to New Window) is renamed **Move Elsewhere**.

### Adding tabs to a folder

Point at a folder and click the **+** at the end of its row (or right-click the
folder and choose **New Tab in Folder**). Type an address as usual: the new tab
opens inside that folder, at the bottom by default (the **New Tab Position in
Folder** setting can make it the top).

![The Home folder's row with a + button at its right end, above its tabs Recipes and Trip to Lisbon.](screenshots/new-tab-button.png)

Links you open in a new tab from a folder tab land in the same folder, right after
the tab they came from. So does a Glance preview that you open as a full tab.
Background tabs stay in the background. Zen's live folders (such as RSS folders)
keep their own behaviour and get no **+**.

### Peeking into a closed folder

Point at a closed folder's name and Zen lists the tabs hidden inside it, with a
search box. The mod groups that list by subfolder, in the same order as the
sidebar. Click a subfolder heading to open or close it in the list (the sidebar
doesn't change).

![The list beside the closed Work folder: a Search Work… box, Team chat and Quarterly report, then a Design heading with Brand guide and Launch slides under it.](screenshots/folder-preview.png)

Sticky tabs aren't listed, because they're already in view.

### Dropping a tab exactly where you mean

At the bottom of a folder, it's hard to say where a dropped tab will land: inside
the folder or just after it. With nested folders, several folder ends meet in the
same spot. Drag one tab there (within the same window and Space, not a Ctrl-drag copy) and
hold it still for a moment: a small list appears
with **End of** the innermost folder and **After** each folder around it, up to the
top level. Drop on the line you want. Each line shows its folder's colour.

While you drag, a closed folder opens when you hold the tab over it for half a
second, and closes again if you move on without dropping.

### Folder tabs and pinned addresses

Because Zen treats every folder tab as a pinned tab, it remembers the address each
tab had when it went into the folder. Zen's **Reset to Pinned URL** sends the tab
back there, and if Zen's startup reset is on, every folder tab jumps back to that
address each time Zen starts. That's handy for a dashboard, annoying for an
article you were halfway through.

With this mod (if you said yes to the first-run question), folder tabs act like
ordinary tabs: they stay on the page you left them on. To give a folder tab a
home address, right-click it and choose **Pinned URL → Pin URL**. A small pin then
appears before its name (only while the sidebar is expanded; in the icon-only
sidebar the pin is hidden, but the menu still works). The same submenu has **Reset to Pinned URL**, **Edit
Pinned URL…** and **Use Current Page as Pinned URL**. To remove it, choose **Unpin
URL** or click the pin. Unpinning doesn't move, reload or close the tab.

![The right-click menu of the Weekly plan tab, with Sticky Tab ticked and the Pinned URL submenu open: Unpin URL, Reset to Pinned URL, Edit Pinned URL… and Use Current Page as Pinned URL. In the sidebar, a small pin sits before the name Weekly plan.](screenshots/pinned-url.png)

What saying yes changes:

- Folder tabs that don't have a Pin URL choice yet become ordinary tabs, because
  Zen can't tell which ones you meant to pin. Pin the ones you want again.
- If Zen's **Restore pinned tabs to their originally pinned URL on startup**
  setting is on, the mod turns it off. That setting covers pinned tabs in every
  Space, so pinned tabs outside folders also stop going back to their address
  when Zen starts. They keep that address, and you can still reset any tab by hand.

**Not Now** turns the feature off (the **Separate URL Pins in Folders** setting)
and keeps Zen's behaviour. If you turn the feature off later, Zen's startup
setting stays as it is. Private windows always keep Zen's behaviour, and Zen's
Essentials aren't affected.

### Smaller changes

- **Rename a folder:** double-click its name. Type the new name, then press Enter
  or click elsewhere. Escape also keeps what you typed (you can change that).
- **Close a folder tab:** Ctrl+W or a middle-click closes it like an ordinary tab.
  **Reopen Closed Tab** puts it back in its folder.
- **Delete a folder:** middle-click its name. Zen asks first (**Delete Folder** or
  **Cancel**; Enter and Escape both cancel). You can turn the question off, or
  turn middle-click deleting off, in the settings. **Ctrl+Shift+T** (Reopen
  Closed Tab) brings a deleted folder back in one step, in the same place with
  its subfolders, colours, icons, tabs and Sticky choices. It can't bring back
  an empty folder or subfolder, or new tabs that never had a page. The question
  tells you when that's the case. Only the shortcut rebuilds subfolders: Zen's
  History menu and its Recently Closed Tabs list don't, so use Ctrl+Shift+T for
  a folder that had subfolders.
- **Empty folders** are deleted when their last tab closes or moves out.
- **Moving tabs into a folder** (with **Move to Folder**, or by dropping them on a
  folder's name) puts them at the bottom of the folder by default (see **Place
  Moved Tabs**).

Your Sticky choices, colours and pinned addresses survive a restart.

## Settings

Times in **ms** are milliseconds: 500 ms is half a second, and 0 means no wait.

<details>
<summary>Show all settings</summary>

### Creating and Moving

| Setting | Default | What it does |
| --- | --- | --- |
| New Tab Position in Folder | Bottom | Where tabs from the folder **+** and **New Tab in Folder** go: **Top** or **Bottom**. |
| Place Moved Tabs | At the Bottom | Where tabs go when you use **Move to Folder** or drop them on a folder's name: **At the Top** or **At the Bottom**. A tab dropped between two tabs stays where you dropped it. |
| New Subfolder Position | Bottom | Where Zen's **New Subfolder…** puts the new folder: **Top** or **Bottom**. |
| Place Moved Folders | At the Bottom | The same as Place Moved Tabs, for whole folders. |

### URL Pins in Folders

| Setting | Default | What it does |
| --- | --- | --- |
| Show Pin Badge on Top-Level Pinned Tabs | Off | Also shows the pin before pinned tabs that aren't in a folder. Clicking it unpins the tab, which moves it down to the ordinary tabs. Like the folder pin, it shows only while the sidebar is expanded. |
| Separate URL Pins in Folders | On | Folder tabs keep a pinned address only when you choose **Pin URL**. Off brings back Zen's behaviour and keeps your choices for later; Zen's startup setting stays as it is. |
| Pin URLs for New Folder Tabs | Off | New tabs in folders get **Pin URL** straight away. Tabs you move or restore keep their own choice. |
| Delay Before Unpinning a URL (seconds) | 0 | After you click a pin, the time you have to click it again and keep it. 0 unpins at once. |

### Sticky and Collapsing

| Setting | Default | What it does |
| --- | --- | --- |
| Enable Sticky Tabs | On | Lets tabs be Sticky. Off hides the effect but keeps your choices for later. |
| Enable Sticky Folders | On | The same, for folders. |
| Sticky Marker | Icon Underline | **Icon Underline** (a line under the icon) or **Folded Corner** (a small triangle at the row's corner). |
| Delay Before Removing Sticky (seconds) | 0.5 | After you click a Sticky marker, the time you have to click it again and keep it Sticky. 0 removes it at once. Decimals work. |
| Subfolders When Parent Is Collapsed | Hide Non-Sticky Subfolders | What a closed folder still shows of its subfolders: **Hide Non-Sticky Subfolders**, **Show Expanded Subfolders Only** or **Show All Subfolders**. Sticky items, and the subfolders leading to them, always show. |

### Folder Previews

| Setting | Default | What it does |
| --- | --- | --- |
| Subfolders in Folder Previews | Start Expanded | How subfolders look when the list of a closed folder's tabs opens: **Start Expanded**, **Expand Child Folders Only** (deeper levels start closed), **Start Collapsed**, or **Hide Subfolders** (their tabs aren't listed or searched). |

### Folder Controls

| Setting | Default | What it does |
| --- | --- | --- |
| Show the New Tab Button | On Hover or Keyboard Focus | When the folder **+** shows: **On Hover or Keyboard Focus**, **Always Visible** or **Hidden**. **New Tab in Folder** stays in the menu either way. |
| Double-Click a Folder Name to Rename It | On | Turns double-click renaming on or off. Zen's **Rename Folder…** command always works. |
| Folder Title Click Delay (ms) | 300 | Shown while double-click renaming is on. A single click on a folder's name waits this long for a second click before it opens or closes the folder. Longer makes double-clicking easier; shorter makes single clicks feel quicker. |
| Escape While Renaming a Tab or Folder | Save Name | What Escape does while you rename: **Save Name** or **Cancel Changes**. Clicking elsewhere always saves. |
| Middle-Click a Folder to Delete It | On | A middle-click on a folder's name deletes the folder and its tabs. |
| Ask Before Deleting a Folder | On | Shown while middle-click deleting is on. A middle-click first asks **Delete Folder** or **Cancel** (Enter cancels). Off deletes at once. Zen's own **Delete Folder** menu command never asks. |
| Delete Regular Folders When They Become Empty | On | Deletes a folder when its last tab closes or moves out. Live folders aren't affected. |
| Show Unload Button on Folder Rows | Off | Shows Zen's minus button when you point at a folder where Zen offers it: a closed folder that still shows a tab you're using. It unloads the folder's tabs to free memory; it doesn't close or reset them. Zen's **Unload All Tabs** command works either way. |

### Dragging

| Setting | Default | What it does |
| --- | --- | --- |
| Drag-to-Expand Delay (ms) | 500 | How long you hold a dragged tab over a closed folder before it opens. |
| Drag Destination Hover Delay (ms) | 300 | How long you wait at a folder's bottom edge, dragging one tab, before the list of drop places appears. |
| Colour-Code Drag Destinations | On | Shows each folder's colour in that list. Off shows plain icons. |
| Re-Collapse Drag-Opened Folders After Leaving (ms) | 500 | A folder that opened during a drag closes again this long after you move on, unless you dropped a tab inside. |

### Appearance

| Setting | Default | What it does |
| --- | --- | --- |
| Show … on Folders Without an Icon | Off | On a closed folder that has no icon of its own, shows dots when some of its tabs are still in view. |
| Folder Name Font Size (px) | 14 | Text size of folder names. Decimals such as 14.5 work. Tab names don't change. |
| Show Folder State Chevron | Only for Folders With Outline Disabled | A small arrow at the end of a folder's row that shows whether it's open: **Only for Folders With Outline Disabled**, **All Folders** or **Hidden**. Hiding a folder's outline is a [Zen Icons](../zen-icons/) option, so without Zen Icons the default shows no arrows. |
| Show Folder Hierarchy Guide Lines | On | The coloured lines down the side of each folder's tabs. |

### Menus

| Setting | Default | What it does |
| --- | --- | --- |
| Icons on This Mod's Menu Commands | Mod Icons | Icons next to the commands this mod adds: **Off**, **Mod Icons**, or **Context Menu Icons Compatibility** (use this one with the Context Menu Icons mod). With icons on, Sticky Tab and Sticky Folder show whether they are Sticky in their icon instead of a tick; with **Off**, a tick. |
| Show Icons and Colours in Move Menus | On | Shows each folder's and Space's icon and colour in **Move to Folder** and **Move to Space**. |
| Outline-Free Icon Size in Move Menus (%) | 120 | Size, in **Move to Folder**, of folder icons drawn without a folder outline (a Zen Icons option). 100 is their normal size. The sidebar doesn't change. |

### Folder Colours

| Setting | Default | What it does |
| --- | --- | --- |
| Use Space Colour for Default Folders | On | Folders without a chosen colour use their Space's colour. Off makes them grey. Colours you chose don't change. |
| Customise Preset Colours | Off | Lets you change the eight colours in **Folder Colour…**. Folders using a preset follow your change; custom colours don't. |
| Swatch 1 to Swatch 8 | #e76565, #ef8f4b, #e3bd41, #51c67c, #3ebcd2, #5f95eb, #9b79ea, #e46da9 | Shown while Customise Preset Colours is on. Type a colour code such as `#51c67c`, or click the colour square beside it to pick one. A changed swatch gets its own reset button. A folder coloured with an older version follows a preset only after you choose that preset for it once. |

### Diagnostics

| Setting | Default | What it does |
| --- | --- | --- |
| Record Drag Diagnostics | Off | For reporting a drag problem. Turn it on, repeat the problem a few times, then right-click an ordinary folder and choose **Copy Drag Diagnostics**. It doesn't record tab names or addresses, and nothing is sent anywhere. |

</details>

## Good to know

- Version 0.3.33. Tested on Zen 1.25.1b (December 2026) in fresh test profiles.
  Version 0.3.32 was also tested together with the other mods in this repository,
  including [Zen Icons](../zen-icons/), which also paints folder icons: the two work
  alone or together. 0.3.33's changes (undo with subfolders, the delete question
  and the Sticky menu icon) were tested with this mod alone.
- Folder names in Hebrew, Arabic or another right-to-left script read right to
  left: a long name shows its beginning and is cut at its end, like a tab title.
- Zen has no official mod interface, so a Zen update can break parts of this mod
  until it's updated.
- The mod changes how folder tabs are restored and closed. As with any mod that
  changes tabs, back up your Zen profile before you install it.
- Install only this folder's URL, not the whole repository.

## Troubleshooting

- **A tab went back to an old address after a restart.** Zen's **Restore pinned
  tabs to their originally pinned URL on startup** setting is on: you chose **Not
  Now** at the first-run question, or turned that setting back on later. Turn on
  **Separate URL Pins in Folders** and accept the question, or turn Zen's setting
  off. With it off, a tab returns to its pinned address only when you choose
  **Reset to Pinned URL**.
- **A single click on a folder name feels slow.** That's the wait for a possible
  double-click. Lower **Folder Title Click Delay**, or turn off double-click
  renaming.
- **A tab didn't land where you dropped it at the end of nested folders.** Wait at
  the folder's bottom edge until the list of drop places appears, then drop on a
  line. If it keeps going wrong, use **Record Drag Diagnostics** and send the copied
  text with your report.
- **The mod's settings page is blank.** In Zen 1.25's new settings window, Sine's
  mods page can appear empty. Open `about:preferences#sineMods` in a tab instead.

[Mozilla Public License 2.0](LICENSE). [All mods](../README.md)

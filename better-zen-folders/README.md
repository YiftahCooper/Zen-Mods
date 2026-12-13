# Better Zen Folders

Better Zen Folders adds to Zen's tab folders (groups of tabs in the sidebar). It keeps
the tabs you use most in view when a folder is closed, gives each folder its own
colour, adds a + button for opening a tab inside a folder, and lets you choose which
folder tabs keep a pinned address.

The folder **Work** is open on the left and closed on the right. **Weekly plan** and
**Design specs** stay in view because they are Sticky (the short coloured line under
the icon), and the **Design** subfolder stays because it holds one of them.

![Two views of the same sidebar. Left: the red Work folder open, with Team chat, Weekly plan, Quarterly report and the blue Design subfolder. Right: Work closed, still showing Weekly plan, Design and Design specs, each Sticky tab with a short coloured line under its icon.](screenshots/sticky-and-colours.png)

## Features

### Sticky tabs and folders

A Sticky tab or folder stays in view when you close the folder it's in. A closed
folder can then still show the two or three tabs you open all day. It also works when
you collapse a Space's pinned tabs (a Space is one of Zen's separate sets of tabs, such
as Work and Home). Sticky only changes what you see: it doesn't move, load or protect
the tab.

To make a tab Sticky, right-click it and choose **Sticky Tab** (for a folder, **Sticky
Folder**). Or point just below its icon, where a faint line appears, and click it.
Click the marker again to take Sticky off. It fades for half a second first, so a
second click in that time keeps it.

The **Sticky Marker** setting picks how a Sticky item is marked: **Line Under the
Icon** (left), a short line in the folder's colour under the icon, or **Folded
Corner** (right), a small triangle in the folder's colour at the top-left corner of
the row. With the corner, you click that corner instead.

![The closed Work folder twice. Left: Weekly plan and Design specs with a short red and blue line under their icons. Right: the same tabs with a small folded corner at the top left of each row.](screenshots/sticky-markers.png)

In the settings, each choice is drawn as a Sticky tab at its real size; click the one
you want. The arrow keys also move between them.

![Sticky Marker in the settings: two drawings of the Work folder with its Sticky tab Weekly plan, one with a short red line under the tab's icon (chosen, outlined and ticked), one with a red folded corner.](screenshots/settings-sticky-marker.png)

A subfolder that leads to a Sticky tab stays in view too, so you can see where the tab
lives. When the sidebar is collapsed to icons, the marker is hidden, but the menu
command still works. Your Sticky choices survive a restart.

Settings: **What Can Be Sticky** (Tabs and Folders, Tabs Only, Folders Only or Off;
Off keeps your choices for later), **Sticky Marker**, **Time to Undo Removing Sticky**
(No Wait, Half a Second, 1 Second or 2 Seconds) and **Subfolders in a Closed Folder**:
whether a closed folder hides its subfolders (the default), shows the open ones, or
shows all of them. Sticky items and the subfolders that lead to them always show.

### Folder colours

Right-click a folder and choose **Folder Colour…**. Pick one of eight preset colours,
**Custom Colour…** for any colour, or **Reset to Default**. The tick marks the current
colour.

![The Folder Colour panel below the Work folder: eight colour swatches with a tick on red, then Custom Colour… and Reset to Default.](screenshots/folder-colour.png)

The colour shows on the folder's icon, on the line down the side of its open folder
and on the Sticky lines of its tabs. The icon gets a thin outline (dark in light mode,
light in dark mode) so even a very dark colour stays visible. Subfolders keep their
own colour, and the side line changes pattern with depth (solid, long dashes, short
dashes, dots) so nested folders are easy to tell apart. **Folder Lines** turns the
side lines off.

You can change the eight presets themselves under **Preset Colours** in the settings:
click a colour to pick a new one, and **Reset** under it to go back. Folders that use
a preset change with it; folders with a custom colour don't.

![The Folder Colours part of the mod's settings: Uncoloured Folders Use the Space Colour, ticked, and Preset Colours with eight colour buttons, the last one changed to a darker purple with Reset under it.](screenshots/settings-colours.png)

A folder you haven't coloured takes its Space's colour. Turn off **Uncoloured Folders
Use the Space Colour** to make those folders grey.

### Peeking into a closed folder

Point at a closed folder's name and Zen opens the folder preview: a list of the tabs
hidden inside it, with a search box. The mod groups that list by subfolder, in the
same order as the sidebar, and leaves out Sticky tabs, which are already in view.
Click a subfolder's heading to open or close it in the list. The sidebar stays
as it was. When searching, use ↑ and ↓ to move between matching tabs and press
Enter to switch to the one you picked.

**Subfolders in the Folder Preview** picks how subfolders start out each time the
preview opens. Here is the same closed folder, **Weekend**, with each choice. It holds
two tabs, the subfolder **Media**, and inside that the subfolder **Music**.

| All Open (default) | First Level Open |
| --- | --- |
| ![The preview of Weekend: Home budget and Shopping list, then the Media heading with Reading list under it, then the Music heading with Focus music under it.](screenshots/preview-all-open.png) | ![The same preview with Media open, showing Reading list, and the Music heading closed.](screenshots/preview-first-level-open.png) |
| **All Closed** | **Not Shown** |
| ![The same preview with the Media heading closed.](screenshots/preview-all-closed.png) | ![The same preview listing only Home budget and Shopping list.](screenshots/preview-not-shown.png) |

With **Not Shown**, the search box also leaves out the subfolders' tabs.

In the settings, each choice is a small drawing of this same preview, at 60% of its
real size; click the one you want, or use the arrow keys. The drawings use your preset
colours, so Media and Music there have the colours of presets 7 and 8.

![Subfolders in the Folder Preview in the settings: four small drawings of the Weekend preview, one per choice, with All Open outlined and ticked.](screenshots/settings-preview-subfolders.png)

### Opening a tab in a folder

Point at a folder and click the **+** at the end of its row, or right-click the folder
and choose **New Tab in Folder**. Type an address as usual and the tab opens inside
that folder. To switch folders before choosing an address, click the other
folder’s **+**. If Zen’s search box covers it, press Escape first.

An empty folder prompt clears filters left over from a previous search, including
Tabs, History, Bookmarks, Spaces and Actions. You can still choose a filter in the
new prompt.

![The Home folder's row with a + button at its right end, above its tabs Recipes and Trip to Lisbon.](screenshots/new-tab-button.png)

Links you open in a new tab from a folder tab land in the same folder, right after the
tab they came from. So does a Glance (Zen's pop-up preview of a link) that you open as
a full tab. In a long folder, the list scrolls just enough to show that tab.
Zen's live folders (RSS or GitHub folders) keep their own behaviour and get no +.

Settings: **Folder + Button** shows the + **When You Point at the Folder** (default),
**Always**, or turns it **Off**. **Place New Tabs** puts new tabs **At the Bottom**
of the folder (default) or **At the Top**.

### Moving tabs and folders

Right-click a folder to find the mod's commands next to Zen's own. **Folder Colour…**,
**Sticky Folder**, **New Tab in Folder** and **Move to Folder** come from the mod.
**Move to Space** is Zen's own command with a clearer name.

![A folder's right-click menu: Rename Folder…, Change Icon…, Folder Colour…, Sticky Folder, Unload All Tabs, New Tab in Folder, New Subfolder…, Move to Folder, Move to Space, Convert folder to Space, Share Folder…, Unpack Folder, Delete Folder.](screenshots/folder-menu.png)

**Move to Folder** moves the whole folder, with everything in it, into another folder
in the same Space. Each folder in the list shows its icon and colour, and a subfolder
shows its path (**Work / Design**).

![The Move to Folder submenu for the Home folder, listing Work with a red folder icon and Work / Design with a blue one.](screenshots/move-to-folder.png)

A tab's right-click menu gets a **Move to Space** submenu too when you have more than
one Space. What's left of Zen's **Move Tab** submenu (Move to Start, Move to End, Move
to New Window) is renamed **Move Elsewhere**.

Tabs you move with Move to Folder, or drop on a folder's name, go to the bottom of the
folder. **Place Moved Tabs** can make that the top; a tab you drop between two tabs
stays where you dropped it. **Place Moved Folders** does the same for whole folders, and
**Place New Subfolders** for folders you make with **New Subfolder…**.

**Dropping at the end of a folder.** At the bottom of a folder it's hard to tell where a
dropped tab will land: inside the folder or just after it. With nested folders, several
folder ends meet in the same spot. Drag one tab there (in the same window and Space,
not a Ctrl-drag copy) and hold it still for a moment. A small list appears with **End
of** the innermost folder and **After** each folder around it, up to the top level.
Drop on the line you want. Each line shows its folder's colour (turn that off with
**Folder Colours in the Drop List**).

While you drag, a closed folder opens when you hold the tab over it, and closes again
if you move on without dropping. **Drag Wait Times** sets both waits: **Short
(0.25 s)**, **Normal (0.5 s)** (default) or **Long (1 s)**. The list of drop places
waits a little less than that. If you set your own times in about:config
(`better-zen-folders.drag-hover-delay-ms`, `drag-destination-delay-ms` and
`drag-recollapse-delay-ms`, in milliseconds), a **Custom** choice appears that uses
them.

**Icons and Colours in Move Menus** shows each folder's and Space's icon and colour in
Move to Folder and Move to Space; turn it off for plain text. **Menu Icons** sets the
icons beside the mod's own commands: **On** (default), **Off**, or **On, Context Menu
Icons Style** if you use the Context Menu Icons mod. With icons on, Sticky Tab and
Sticky Folder show their state in the icon (a dotted line when off, a solid coloured
line when on); with Off, a tick.

### Renaming and deleting folders

Double-click a folder's name to rename it. Type the new name, then press Enter or click
elsewhere. Escape also keeps what you typed; set **Escape While Renaming** to **Cancels
the Change** if you'd rather it undid your typing.

Because of the double-click, a single click on a folder's name waits a moment for a
second click before it opens or closes the folder. **Double-Click a Folder Name to
Rename It** sets that wait: **On, Short Wait (0.2 s)**, **On (0.3 s)** (default) or
**On, Long Wait (0.5 s)**. **Off** makes single clicks instant; Zen's **Rename
Folder…** command always works.

Middle-click a folder's name to delete the folder and its tabs. Zen asks first
(**Delete Folder** or **Cancel**; Enter and Escape both cancel). **Middle-Click a
Folder Name** can make it delete at once (**Deletes at Once**) or do nothing (**Does
Nothing**). Zen's own **Delete Folder** command never asks.

If the folder's name or contents change while the question is open, the mod
keeps the folder. Check it before trying again. If you've turned off closed-tab
history, you can't undo a deletion.

With one Zen window open, Reopen Closed Tab (Ctrl+Shift+T) brings a deleted folder
back in one step, right after you delete it: in the same place, with its colour,
icon, tabs, subfolders and Sticky choices. It can't bring back an empty folder, an
empty subfolder or new tabs that never had a page.

If the last tab Zen kept from the folder is inside a subfolder, Ctrl+Shift+T brings
back nothing (Zen doesn't keep new tabs that never had a page).
Open Zen's menu, then **History** › **Recently Closed Tabs**, point at the folder's
name and choose **Reopen tab group**. The question tells you when to do this.

If all the tabs Zen kept from the folder are inside subfolders, neither way brings
the folder back.
Recently Closed Tabs lists its tabs one by one; reopening one there puts it back in
its subfolder. The question tells you this too.

With more than one Zen window open (Zen keeps windows in sync by default), getting a
folder back is less reliable, as in earlier versions of this mod. Ctrl+Shift+T may
bring back only one of its tabs, or none, and the folder's entry under Recently Closed
Tabs may bring back nothing. The folder may be listed there several times, some of
them empty; its tabs stay listed there. Your other windows may show copies of the
folder with tabs missing, or empty copies of its subfolders. Don't delete them:
deleting such a copy can close the tabs you brought back. To be safe, delete a folder
with subfolders while only one Zen window is open.

Some folders can't come back as they were, as in earlier versions of this mod. With a
live folder inside, the folder comes back without its subfolders, and their tabs come
back outside it. If the folder contains a split view, Ctrl+Shift+T can reopen
tabs outside the folder or restore nothing. Separate the split before deleting
the folder if you want to reopen it. The question warns you about both.

Ctrl+W or a middle-click on a folder tab closes it like an ordinary tab, and Reopen
Closed Tab puts it back in its folder. A split view counts as one row. If you
closed a tab beside a split before updating to 0.3.48, it may reopen on the
other side of the split.

A folder is deleted when its last tab closes or moves out. Turn off
**Delete Folders When They Become Empty** to keep empty folders.
Live folders are never deleted this way.

### Pinned URLs in folders

In Zen, every tab in a folder is a pinned tab, and Zen remembers the address each one
had when it went into the folder. **Reset to Pinned URL** sends the tab back there. If
Zen's startup reset is on, every folder tab also jumps back to that address each time
Zen starts. That's handy for a dashboard and annoying for an article you were halfway
through.

With this mod, folder tabs act like ordinary tabs and stay on the page you left them
on. To give one a home address, right-click it and choose **Pinned URL** › **Pin URL**.
A small pin appears before its name (hidden in the icon-only sidebar). The same
submenu has **Reset to Pinned URL**, **Edit Pinned URL…** and **Use Current Page as
Pinned URL**. Choose **Unpin URL**, or click the pin, to remove it; that doesn't move,
reload or close the tab. With several Zen windows open, the choice applies to the tab in
every window Zen keeps in sync.

A tab that has just gone into a folder may also show **Keep URL Unpinned**. It records that
the tab stays an ordinary tab, without saving an address. If the other Pinned URL items
refuse such a tab, choose it once to fix that.

If the mod can't tell whether a tab has a pinned address, it can stop a close
to protect it. Check **Pinned URL** in the tab's menu before trying again.
If all its commands are greyed out, save any addresses you need. To close the
tab anyway, temporarily set **Pinned URLs in Folders** to **Every Tab (Zen's
Own Behaviour)**. Close the tab, then switch the setting back. This affects
all folder tabs while it's on.

![The right-click menu of the Weekly plan tab, with Sticky Tab ticked and the Pinned URL submenu open: Unpin URL, Reset to Pinned URL, Edit Pinned URL… and Use Current Page as Pinned URL. In the sidebar, a small pin sits before the name Weekly plan.](screenshots/pinned-url.png)

The first time the mod starts, Zen asks whether to switch this on:

![The Pinned URLs in Folders question: tabs in folders can work like ordinary tabs; only tabs you mark with Pin URL keep an address to return to. Buttons: Not Now and Turn Off Startup Reset and Enable (Enable Pinned URLs in Folders when Zen's startup reset is off).](screenshots/first-run.png)

Saying yes changes two things. Folder tabs without a Pin URL choice yet become ordinary
tabs, because Zen can't tell which ones you meant to pin; pin the ones you want again.
And if Zen's **Restore pinned tabs to their originally pinned URL on startup** setting
is on, the mod turns it off. That setting covers pinned tabs in every Space, so pinned
tabs outside folders also stop going back to their address at startup. They keep the
address, and you can still reset any tab by hand. **Not Now** keeps Zen's behaviour.
Private windows always keep Zen's behaviour, and Zen's Essentials aren't affected.

**Pinned URLs in Folders** changes this later:

- **Only Tabs You Pin** (default): only tabs you choose Pin URL for keep an address.
- **New Tabs Are Pinned**: new tabs in folders get Pin URL straight away. Tabs you
  move or restore keep their own choice.
- **Every Tab (Zen's Own Behaviour)**: turns the feature off. Your Pin URL choices are
  kept for later, and Zen's startup setting stays as it is.

**Time to Undo Unpinning** gives you time to click a pin again and keep it (No Wait by
default). **Pin on Pinned Tabs Outside Folders** shows the pin on other pinned tabs
too; clicking it unpins the tab, which moves it down to your other tabs.

### Folder rows

A few smaller settings change how folder rows look. **Folder Name Size (px)** sets the
text size of folder names (14 by default; from 10 to 24, and decimals such as 14.5 work). **Open or
Closed Arrow** adds a small arrow at the end of a folder's row: by default only on
folders without an outline (a [Zen Icons](../zen-icons/) option, so without Zen Icons
you see no arrows), or **On All Folders**, or **Off**. **Dots on Closed Folders
Without an Icon** shows … on such a folder while some of its tabs are still in view.
**Unload Button on Folders** shows Zen's minus button on a closed folder that still
shows a tab you're using; it unloads the folder's tabs to free memory.

## Settings

Open them from the gear on the mod's card in Sine's mods page. Settings that only
matter when another one is on are hidden until it is.

![The top of the mod's settings window: the Sticky Tabs and Folders group with What Can Be Sticky, Sticky Marker drawn as two Sticky tabs to click, Time to Undo Removing Sticky and Subfolders in a Closed Folder.](screenshots/settings.png)

| Setting | Default | What it does |
| --- | --- | --- |
| **Sticky Tabs and Folders** | | |
| What Can Be Sticky | Tabs and Folders | Which items can be [Sticky](#sticky-tabs-and-folders), or Off. |
| Sticky Marker | Line Under the Icon | Line Under the Icon or Folded Corner, each [drawn as a Sticky tab](#sticky-tabs-and-folders); click one. |
| Time to Undo Removing Sticky | Half a Second | How long a removed marker fades before Sticky is gone. |
| Subfolders in a Closed Folder | Hide Them | Hide Them, Show the Open Ones or Show All of Them. |
| **Folder Colours** | | |
| Uncoloured Folders Use the Space Colour | On | Off makes [uncoloured folders](#folder-colours) grey. |
| Preset Colours | Red to Pink | The eight colours in Folder Colour…; click one to change it. |
| **Folder Preview** | | |
| Subfolders in the Folder Preview | All Open | All Open, First Level Open, All Closed or Not Shown, each [drawn as the preview it gives](#peeking-into-a-closed-folder); click one. |
| **Folder Buttons and Clicks** | | |
| Folder + Button | When You Point at the Folder | When the [+ button](#opening-a-tab-in-a-folder) shows: also Always or Off. |
| Double-Click a Folder Name to Rename It | On (0.3 s) | [Off, or how long a single click waits](#renaming-and-deleting-folders) for a second one. |
| Escape While Renaming | Keeps the New Name | Or Cancels the Change. |
| Middle-Click a Folder Name | Asks, Then Deletes | Or Deletes at Once, or Does Nothing. |
| Delete Folders When They Become Empty | On | Deletes a folder when its last tab closes or moves out. |
| Unload Button on Folders | Off | Zen's minus button on [folder rows](#folder-rows). |
| **Adding and Moving** | | |
| Place New Tabs | At the Bottom | Where new tabs go in a folder. |
| Place Moved Tabs | At the Bottom | Where tabs you [move](#moving-tabs-and-folders) into a folder go. |
| Place New Subfolders | At the Bottom | Where New Subfolder… puts the new folder. |
| Place Moved Folders | At the Bottom | Where folders you move into a folder go. |
| **Dragging Tabs** | | |
| Drag Wait Times | Normal (0.5 s) | Short (0.25 s), Normal or Long (1 s); Custom (Set in about:config) once you set your own times. |
| Folder Colours in the Drop List | On | Folder colours in the list of drop places. |
| **Pinned URLs** | | |
| Pinned URLs in Folders | Only Tabs You Pin | Or New Tabs Are Pinned, or [Every Tab (Zen's Own Behaviour)](#pinned-urls-in-folders). |
| Time to Undo Unpinning | No Wait | Time to click a pin again and keep it. |
| Pin on Pinned Tabs Outside Folders | Off | Shows the pin on pinned tabs outside folders. |
| **Looks** | | |
| Folder Lines | On | The coloured line down the side of an open folder. |
| Open or Closed Arrow | Only on Folders Without an Outline | Or On All Folders, or Off. |
| Folder Name Size (px) | 14 | Text size of [folder names](#folder-rows), from 10 to 24. |
| Dots on Closed Folders Without an Icon | Off | Shows … while some of its tabs are in view. |
| **Menus** | | |
| Menu Icons | On | Off, On, or On, Context Menu Icons Style. |
| Icons and Colours in Move Menus | On | Icons and colours in Move to Folder and Move to Space. |
| Outline-Free Icon Size in Move to Folder (%) | 120 | Size of folder icons drawn without an outline, from 75 to 200. 100 is their normal size. |

In the dropdowns for the two Time to Undo settings, Double-Click a Folder Name to Rename
It and Drag Wait Times, a value the window doesn't offer (for example one set in
about:config) shows as an extra choice marked **(Custom)**.

The two size boxes take 10 to 24 px and 75% to 200% when you type in them; a number
outside becomes the nearest limit. A size outside those limits that was saved before
0.3.37, or set in about:config, keeps working, with a note under its box, until you
change it there.

### Upgrading from 0.3.33 or older

0.3.35 merged several settings into one each. Your choices carry over when 0.3.35
starts:

- **Enable Sticky Tabs** and **Enable Sticky Folders** became **What Can Be Sticky**.
- **Middle-Click a Folder to Delete It** and **Ask Before Deleting a Folder** became
  **Middle-Click a Folder Name**.
- **Double-Click a Folder Name to Rename It** and **Folder Title Click Delay** became
  one dropdown. A delay you typed yourself shows as a (Custom) choice, and it stays
  in the list after you try another choice. The same goes for the two Time to Undo
  settings.
- **Separate URL Pins in Folders** and **Pin URLs for New Folder Tabs** became
  **Pinned URLs in Folders**.
- The three drag delays became **Drag Wait Times**. Delays you changed show as
  **Custom (Set in about:config)** and keep working.
- **Customise Preset Colours** and the eight Swatch rows became **Preset Colours**.
  Your colours carry over if customising was on. If it was off, the presets start at
  their defaults, as they looked before.
- Your old settings are left as they were, so going back to an older version keeps
  them. Changes made there don't carry over when you upgrade again.
- If **Separate URL Pins in Folders** was off, you get **Every Tab (Zen's Own
  Behaviour)**, even if **Pin URLs for New Folder Tabs** was on. Pick **New Tabs Are
  Pinned** yourself if you want that back.
- **Record Drag Diagnostics** left the window. It is still the about:config setting
  `better-zen-folders.drag-diagnostics-enabled`, for reporting a drag problem.

## Limits and known problems

- Version 0.3.48 was tested on Zen 1.26b in fresh Linux profiles
  with other mods, including [Zen Icons](../zen-icons/), Even Better New Tab
  Button and SuperPins. We checked switching back to a tab in a closed
  folder, closing the last tab and closing tabs while a folder opens.
- Zen has no official mod interface, so a Zen update can break parts of this mod until
  it's updated.
- The mod changes how folder tabs are restored and closed. As with any mod that changes
  tabs, back up your Zen profile before you install it.
- Folder names in Hebrew, Arabic or another right-to-left script read right to left: a
  long name shows its beginning and is cut at its end, like a tab title.
- A tab went back to an old address after a restart? Zen's startup reset is on: you
  chose Not Now at the first question, or turned Zen's setting back on later. Set
  **Pinned URLs in Folders** to Only Tabs You Pin and accept the question, or turn Zen's
  setting off.
- In Zen 1.25's new settings window, Sine's **Mods** page can be blank. Use **More
  settings** › **Sine Mods**, or open `about:preferences#sineMods` in a tab.

## Install

Install it with [Sine](https://github.com/CosmoCreeper/Sine) from
`https://github.com/YiftahCooper/Zen-Mods/tree/main/better-zen-folders`, with Sine's
**Enable installing JS from unofficial sources** turned on. The
[root README](../README.md#installation) has the details.

[Mozilla Public License 2.0](LICENSE). [All mods](../README.md)

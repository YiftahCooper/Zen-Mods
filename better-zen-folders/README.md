# Better Zen Folders

Keep the tabs you use all day in sight when you close a folder (a group of
tabs in Zen's sidebar). Give folders different colours, search inside them
and open new tabs right where you want them. You can also choose which
tabs [remember an address to return to](#pinned-urls-in-folders).

## Sticky tabs and folders

Right-click a tab in a folder and choose **Sticky Tab**. Close the folder
by clicking its name. The tab stays in view. **Sticky Folder** does the
same for a subfolder (a folder inside another folder).

Here **Work** is open on the left and closed on the right. **Weekly plan**
and **Design specs** are Sticky. **Design** stays visible too, so you can
see where **Design specs** belongs.

![The Work folder open and closed. Short red and blue lines mark the two Sticky tabs.](screenshots/sticky-and-colours.png)

To make a folder, right-click a tab, point at **Move Tab** and your Space,
then choose **New Folder**. Give it a name and press Enter. Drag more tabs onto its name.
To make a subfolder, right-click the folder and choose **New Subfolder…**.

Sticky also works when you collapse the pinned tabs in a Space (one of
Zen's separate sets of tabs, such as Work or Home). It only changes what
you see. It doesn't move a tab, load it or stop you closing it. Zen remembers
your Sticky choices when you restart.

### Choose a Sticky marker

Point just below a tab or folder icon and click the faint line to make it
Sticky. Click again to remove it. If you change your mind, click while the
line fades to keep it.

**Sticky Marker** gives you two places to click. **Line Under the Icon**
(left, the default) uses the folder's colour. **Folded Corner** (right)
puts a small triangle at the top left of the row. If your sidebar shows
only icons, use the right-click menu. The markers are hidden there.

![The same two Sticky tabs with lines under the icons on the left and folded corners on the right.](screenshots/sticky-markers.png)

To change a setting, open **More settings → Sine Mods** in Zen and click
the gear on Better Zen Folders. Use **Jump to section…** at the top to
go straight to a group of settings. Press Tab to reach its first control.
For **Sticky Marker**, click a picture or use the arrow keys.

![The two Sticky Marker choices in settings with Line Under the Icon selected.](screenshots/settings-sticky-marker.png)

- **What Can Be Sticky** starts at **Tabs and Folders**. Choose **Tabs
  Only**, **Folders Only** or **Off**. Off keeps your choices for later.
- **Time to Undo Removing Sticky** starts at **500 ms** (half a second).
  Type a different wait, or enter **0** to remove Sticky immediately.
- **Subfolders in a Closed Folder** starts at **Hide Them**. You can
  **Show the Open Ones** or **Show All of Them**. Sticky items and the
  folders that lead to them stay visible with any of these choices.

![The Sticky Tabs and Folders settings together, with the default choices selected.](screenshots/settings.png)

## Folder colours

Right-click a folder and choose **Folder Colour…**. Pick one of eight
colours, use **Custom Colour…** to mix your own or choose **Reset to
Default**. A tick marks the current colour.

![The Work folder's colour picker with red selected.](screenshots/folder-colour.png)

The colour appears on the folder icon, its tabs' Sticky markers and the
line beside its tabs. Each subfolder can have its own colour. A thin outline
helps the icon stand out in light and dark themes.

- **Folder Lines** is on by default. As you go deeper into subfolders,
  the line changes from solid to long dashes, short dashes and dots.
- **Uncoloured Folders Use the Space Colour** is on by default. Turn it
  off for grey folders.
- **Preset Colours** starts with red, orange, yellow, green, cyan, blue,
  purple and pink. Click a colour to change it, or **Reset** below it to
  bring it back. Every folder using that preset changes with it. Folders
  with a custom colour keep it.

![The last preset changed to dark purple, with Reset below it.](screenshots/settings-colours.png)

## Peeking into a closed folder

Point at a closed folder's name to open its preview (a searchable list of
tabs). The mod groups tabs by subfolder in sidebar order. It leaves out
Sticky tabs because you can already see them.

Click a heading to open or close a subfolder in the preview. The sidebar
stays as it was. Type to search, use ↑ and ↓ to move through matches and
press Enter to switch tabs.

**Subfolders in the Folder Preview** decides what you see each time you
open the preview. Here **Weekend** contains **Media**, which contains
**Music**.

| **All Open** (default) shows every level. | **First Level Open** opens Media and leaves Music closed. |
| --- | --- |
| ![Weekend with the tabs in both Media and Music visible.](screenshots/preview-all-open.png) | ![Media shows Reading list and the closed Music folder.](screenshots/preview-first-level-open.png) |
| **All Closed** shows just the Media heading below Weekend's tabs. | **Not Shown** leaves subfolders out of both the list and the search. |
| ![Weekend with Media closed.](screenshots/preview-all-closed.png) | ![Only Home budget and Shopping list appear.](screenshots/preview-not-shown.png) |

Click the picture you want in settings, or use the arrow keys. The pictures
use your seventh and eighth preset colours for Media and Music.

![Four preview choices in settings with All Open selected.](screenshots/settings-preview-subfolders.png)

## Opening a tab in a folder

Point at a folder and click **+** at the end of its row. Type an address
and press Enter. You can also right-click the folder and choose **New Tab
in Folder**.

![The + button at the end of the Home folder's row, above Recipes and Trip to Lisbon.](screenshots/new-tab-button.png)

Clicked the wrong folder? Click the other folder's **+** before choosing
an address. If Zen's search box covers it, press Escape first. An empty
search starts fresh, even if you just searched Tabs, History, Bookmarks,
Spaces or Actions. You can pick a filter again.

- **Folder + Button** appears **When You Point at the Folder** by default.
  Choose **Always** to keep it visible or **Off** to use just the menu.
- **Place New Tabs** puts tabs opened either way **At the Bottom** by
  default. Choose **At the Top** to put them first.

Open a link in a new tab from a folder tab and it appears right after
the original tab. The same goes for a Glance (Zen's pop-up link preview)
that you turn into a full tab. The folder scrolls to show it. A closed
folder stays closed and shows the new tab below its name. If you open
a Glance from a split view (tabs shown side by side), Zen decides where
the full tab goes.

Live folders (feeds from RSS or GitHub) keep their usual behaviour and
have no **+**.

## Moving tabs and folders

To move a tab, right-click it, point at **Move Tab** and a Space, then pick a
folder. This is Zen's own menu. The mod adds each folder's icon and colour, and puts the
tab at the top or bottom of the folder as you choose below.

To move a folder with everything inside it, right-click it and choose **Move
to Folder**. Pick a destination in the same Space. **Work / Design** means the
Design folder inside Work.

![The Home folder's Move to Folder menu shows Work and Work / Design with their icons and colours.](screenshots/move-to-folder.png)

Choose **Move to Space** to move a folder to another Space.

![A folder's right-click menu with the colour, Sticky, new tab and move commands.](screenshots/folder-menu.png)

The default for all three settings is **At the Bottom**. Choose **At the
Top** for any of them.

- **Place Moved Tabs** applies to **Move Tab**, to **Pin to Folder** in the
  address bar, and to tabs you drop on a folder's name. Drop between two tabs to choose the exact spot.
- **Place Moved Folders** applies to **Move to Folder** and to folders you
  drop on another folder's name.
- **Place New Subfolders** applies to **New Subfolder…**.

### Dropping a tab at the end of a folder

Suppose Design is the last folder inside Work. Drag one tab to the bottom
edge of Design and pause. A list lets you drop it at the **End of** Design,
**After** Design (still in Work) or **After** Work (outside both). This
works within one window and Space when you move a tab. Holding Ctrl to
copy it skips the list.

Pause over a closed folder to open it. Move on without dropping and the
folder closes again.

- **Drag Wait Times** lets you set each pause separately. **Open folder**
  starts at **500 ms**, **Show drop list** at **300 ms** and **Close folder**
  at **500 ms**. Enter **0** for no wait.
- **Folder Colours in the Drop List** is on by default.

### Menu icons

- **Icons and Colours in Move Menus** is on by default. Turn it off for
  Zen's own **Move Tab** menu and plain text in **Move to Folder** and **Move
  to Space**.
- **Outline-Free Icon Size in Move Menus (%)** starts at **120**.
  If you use [Zen Icons](../zen-icons/) to remove folder outlines, choose
  75 to 200. At 100 the icons are their normal size.
- **Menu Icons** starts at **On**. The Sticky commands show a dotted
  line when off and a solid coloured line when on. Choose **Off** for
  a tick instead, or **On, Context Menu Icons Style** to match that mod.

## Renaming and deleting folders

Double-click a folder's name to rename it. Type the new name and press
Enter or click elsewhere.

- **Double-Click a Folder Name to Rename It** is on by default. A single
  click waits **300 ms** for a second click. If the folder opens before
  you finish double-clicking, increase the wait. Turn off renaming for
  instant single clicks. You can still
  right-click and choose **Rename Folder…**.
- **Escape While Renaming** starts at **Keeps the New Name**. Choose
  **Cancels the Change** to undo your typing with Escape. This applies to
  tab names too.

### Closing a tab

Under **Renaming and Deleting**, choose **Closing Tabs in Folders**.

- **Follow Zen** is the default, including after an update. With Zen's
  default settings, click **−**, press Ctrl+W (Cmd+W on Mac) or middle-click
  a loaded tab to free memory and keep it in the folder. If you set Zen
  to close pinned tabs with Ctrl+W, it will still close them.
  Depending on your Zen settings, a second middle-click on an unloaded
  tab can remove it.
- **Always Close** brings back the previous behaviour. Click **×**, press
  Ctrl+W or middle-click to remove the tab from the folder.

**Pinned URLs in Folders** controls which address a tab returns to.
You can use either close option with any URL setting.

If you close a tab by mistake, try **Reopen Closed Tab** (Ctrl+Shift+T).
A split view counts as one row.

**Delete Folders When They Become Empty** is on by default. Turn it off
to keep a folder when its last tab closes or moves out. Live folders stay
either way.

### Deleting a whole folder

**Middle-Click a Folder Name** starts at **Asks, Then Deletes**. The
question tells you what you can recover. Choose **Delete Folder** to close
the folder and all its tabs. Enter and Escape both cancel. If the folder's
name or contents change while the question is open, the mod keeps it.

The other choices are **Deletes at Once** and **Does Nothing**. Zen's own
**Delete Folder** command skips the question.

**Before deleting a folder with subfolders, close your other Zen windows.**
With several windows open, Zen may restore only one tab or none. Other
windows can show incomplete copies. Leave those copies alone. Deleting one
can close tabs you just brought back.

### Getting a deleted folder back

With one Zen window open, try **Ctrl+Shift+T** right after deleting. This
usually restores the folder in place with its icon, colour, tabs, subfolders
and Sticky choices. Zen needs closed-tab history to do this.

| If the folder contained… | What you can recover |
| --- | --- |
| Empty folders or new tabs that never had a page | Zen skips those items. |
| A mix of tabs and subfolders, with the last saved tab in a subfolder | The shortcut can do nothing. Open **History → Recently Closed Tabs**, point at the folder name and choose **Reopen tab group**. |
| Saved tabs only inside subfolders | Reopen individual tabs from **Recently Closed Tabs**. Each goes back into its subfolder. Neither method restores the whole folder at once. |
| A live folder | The main folder comes back without its subfolders. Their tabs reopen outside it. |
| A split view | Tabs may reopen outside the folder or fail to reopen. Separate the split before deleting. |

## Pinned URLs in folders

A pinned URL is a saved web address. **Reset to Pinned URL** takes you
back to it. Zen normally gives every folder tab one. You might want that
for a dashboard and prefer an article to stay on the page you reached.

### What the first question means

When you first use the mod, Zen asks about **Pinned URLs in Folders**.

- **Not Now** keeps Zen's usual behaviour. You can still use Sticky,
  colours and the other folder features.
- **Enable Pinned URLs in Folders** lets you choose which tabs keep a
  return address. Existing folder tabs without a previous choice start as
  ordinary tabs. Pin the ones you want again.
- If Zen resets pinned tabs at startup, the second button reads **Turn
  Off Startup Reset and Enable**. This also turns off **Restore pinned
  tabs to their originally pinned URL on startup** for **every Space**.
  Pinned tabs outside folders keep their addresses, but stop returning
  to them automatically. You can still reset them by hand.

![The first question when startup reset is on. The choices are Not Now and Turn Off Startup Reset and Enable.](screenshots/first-run.png)

### Giving a tab a return address

Right-click a single folder tab and choose **Pinned URL → Pin URL**.
A pin appears before the tab name unless the sidebar shows only icons.
Open **Pinned URL** again to reset the tab, choose **Edit Pinned URL…**
or **Use Current Page as Pinned URL**.

![Weekly plan with a pin before its name and the Pinned URL submenu open.](screenshots/pinned-url.png)

Click the pin or choose **Unpin URL** to remove the address. The tab stays
open where it is. The choice applies in every window Zen keeps in sync.
Private windows and windows outside that sync keep Zen's usual behaviour.
Essentials (Zen's shortcuts at the top of the sidebar) keep working as usual.

### Choosing which tabs get a pin

| Pinned URLs in Folders | What happens |
| --- | --- |
| **Only Tabs You Pin** (default once enabled) | Choose **Pin URL** for each tab that needs a return address. |
| **New Tabs Are Pinned** | New tabs in folders get an address automatically. Moved and restored tabs keep their previous choice. |
| **Every Tab (Zen's Own Behaviour)** | Zen manages the saved address of each folder tab. The mod keeps your choices for later and leaves Zen's startup setting as it is. |

- **Time to Undo Unpinning** starts at **0 ms**. Enter a wait such as
  **750 ms** to give yourself time to click the pin again and keep it.
- **Pin on Pinned Tabs Outside Folders** is off by default. If you turn
  it on, clicking one of those pins unpins the whole tab and moves it
  down to your ordinary tabs.

### If a tab won't close

The mod can block a close or unload when it can't tell which address to
keep. Check **Pinned URL** on a single tab. Choose **Keep URL Unpinned**
if it appears and you want an ordinary tab. If windows disagree, choose
**Pin URL** or **Unpin URL** again to update them together.

If everything is greyed out, save any addresses you need first. Temporarily
set **Pinned URLs in Folders** to **Every Tab (Zen's Own Behaviour)**,
close the tab, then switch back. This affects all folder tabs while it's on.

## Folder rows

- **Folder Name Size (px)** starts at **14**. Choose 10 to 24, including
  decimals such as 14.5. Tab names keep their size. Long names in Hebrew
  or Arabic show the beginning and cut off at the end.
- **Open or Closed Arrow** starts at **Only on Folders Without an Outline**
  (a [Zen Icons](../zen-icons/) option). Choose **On All Folders** to
  see the arrow without Zen Icons, or **Off** to hide it.
- **Dots on Closed Folders Without an Icon** is off by default. Turn it on
  to show … when some tabs in a closed folder are still visible.
- **Unload Button on Folders** is off by default. Turn it on and point at
  a closed folder that still shows a tab you're using. Zen's minus button
  unloads the folder's tabs (frees memory while keeping the tabs).

## Settings

Open **More settings → Sine Mods** and click the gear on Better Zen Folders.
Some settings appear only when you turn on the feature they control.

<details>
<summary>Custom sizes and delays</summary>

The size boxes use the nearest limit if you type a number outside their
range. Older sizes and sizes set in `about:config` (Zen's advanced settings)
keep working until you edit them here.

Type delays in whole milliseconds (1000 ms is one second). Press Enter
or leave the field to save. Press Escape to undo an edit. Your previous
waits carry over, including custom values and the three drag waits.

</details>

<details>
<summary>Upgrading from 0.3.33 or older</summary>

Version 0.3.35 combined several settings. Your choices carry over when you upgrade.

- **Enable Sticky Tabs** and **Enable Sticky Folders** became **What Can Be Sticky**.
- **Middle-Click a Folder to Delete It** and **Ask Before Deleting a Folder** became
  **Middle-Click a Folder Name**.
- **Double-Click a Folder Name to Rename It** now includes the wait for
  a second click.
- **Separate URL Pins in Folders** and **Pin URLs for New Folder Tabs** became
  **Pinned URLs in Folders**.
- The three drag delays are together under **Drag Wait Times**.
- **Customise Preset Colours** and the eight Swatch rows became **Preset Colours**.
  Your colours carry over if customising was on. If it was off, the presets start at
  their defaults, as they looked before.
- Editing a drag wait also updates the corresponding settings used by older versions.
- If **Separate URL Pins in Folders** was off, you get **Every Tab (Zen's Own
  Behaviour)**, even if **Pin URLs for New Folder Tabs** was on. Pick **New Tabs Are
  Pinned** yourself if you want that back.
- **Record Drag Diagnostics** left the window. It is still the about:config setting
  `better-zen-folders.drag-diagnostics-enabled`, for reporting a drag problem.

</details>

## Tips and limits

- If a tab returns to an old address after a restart, check Zen's startup
  reset setting. Choose **Only Tabs You Pin** and accept the question to
  switch it off, or turn it off in Zen.
- Back up your Zen profile before installing. This mod changes how Zen
  closes and restores tabs.
- Version **0.3.56** was tested with Sine in fresh Zen **1.28b** profiles
  on Linux alongside [Context Menu Editor](../context-menu-editor/) and
  [Zen Icons](../zen-icons/).
  The tab part of the move menus needs Zen 1.27 or later. A future Zen
  update could affect these features.

## Install

Use this folder URL in [Sine](../README.md#installation) with **Enable installing
JS from unofficial sources** turned on.

```text
https://github.com/YiftahCooper/Zen-Mods/tree/main/better-zen-folders
```

[Mozilla Public License 2.0](LICENSE) · [All mods](../README.md)

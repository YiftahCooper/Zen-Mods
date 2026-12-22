# Context Menu Editor

Put the commands you use most at the top of Zen's right-click menus
(context menus). Hide the ones you never use, rename them or give them
new icons. You can also group commands in a submenu (a menu that opens
from one row).

Here **Reload Tab** became **Refresh**. **Pin Tab**, **Duplicate Tab**
and **Unload Tab** share an **Organise** submenu. **Mute Tab** is hidden.

![Right-clicking a tab shows Refresh near the top and Organise open with three commands.](screenshots/menu-result.png)

## Move, hide or rename a command

Open **More settings → Sine Mods** in Zen. Click the gear on Context Menu
Editor and choose **Tab Menu** at the top. Each row stands for a command,
a submenu or a separator (a line between groups of commands).

![The same Tab Menu in the editor. The three commands sit under Organise and Mute Tab is unticked.](screenshots/editor.png)

- **Find a row** with the magnifying glass. Type part of the command or
  mod name. Press Enter for the next match or Shift+Enter for the previous
  one. Escape closes the search.
- **Move a row** by dragging its handle (⠿). You can also click **⋯** on
  the row and choose **Move Up**, **Move Down** or **Move To…**.
- **Hide a command** by clearing its tick. The row stays in the editor,
  greyed out. Tick it again to bring it back.
- **Rename a command** by clicking its name. Type the new name and press
  Enter to save. Escape cancels. Use **⋯ → Reset Name** to let Zen name
  it again. This is handy for names that change, like Mute and Unmute.
- **Remove a row** with **⋯ → Remove** to hide it in both the menu and
  the editor. To bring it back, use **Menu Options → Restore Removed Rows…** at
  the top of the editor.

The editor saves each change as you make it. Right-click a tab to see
the result. **Undo** at the bottom reverses one change. It becomes
unavailable if you save a change in another window.
To see the original menu just once, **hold Shift while you right-click**.

## Group commands in a submenu

1. Click the handle on the row above the spot you want.
2. Choose **Add → Add Submenu**, type a name such as **Organise** and
   press Enter.
3. Drag commands into it, or use **⋯ → Move To…** on a command and
   pick **Organise**. Choose **Main Menu** to move it back out.

Click the arrow on a submenu to see its rows in the editor. If you select
a submenu, **Add** puts the next item inside it. Use **Add → Add Separator**
to divide a long list into groups.

Zen hides a submenu with no visible commands. Removing a submenu you made
puts its commands back where the submenu was. Removing a separator you
added deletes the line.

You can rearrange rows within a menu. A tab command has to stay in the
Tab Menu, and commands inside Zen's own submenus stay inside them. The
AI chatbot row stays with its separator. Choose **⋯ → Row Details…** on
a row to check for restrictions.

## Which menu to choose

| Choose this in the editor | When you right-click… |
| --- | --- |
| Page Menu | A page, link, image, selection or text box on a website |
| Tab Menu | A tab |
| Bookmarks Menu | A bookmark |
| Folder Menu | A folder (a group of tabs in the sidebar) |
| Space Menu | The name of the current Space (one of Zen's sets of tabs) at the top of the sidebar |
| Toolbar Menu | An empty part of the sidebar or a toolbar |

The **Page Menu** is long because it covers different things you can
right-click. Move **Copy Link** to the top and you'll still see it only
on links. To remove tracking details from links where possible, turn on
**Prefer Clean Links** under **Menu Options** at the top. This replaces **Copy Link**
with **Copy Clean Link** when available.

Other menus can appear after you open them once in Zen. These include
menus added by mods, such as Zen Site Appearance Toggle's toolbar menu,
and Zen menus where a mod has added rows. If the editor can't reliably
recognise a row, Zen keeps displaying it as usual.

## Choose an icon

The editor adds icons to commands it recognises. Other commands keep
their own icons or stay blank. Extensions keep their own icons too.
You can choose an icon for any command or submenu in the editor.

Built-in icons match the text colour when you point at a row. Pictures,
emoji and extension icons normally keep their colours.

Click a row's icon or choose **⋯ → Change Icon…**. For the Organise
submenu, try typing *folder* in **Find an icon**.

![The Built-in tab with the Folder icon selected for Organise and a preview above the search.](screenshots/icon-picker.png)

- **Built-in** offers 284 choices. Search both styles with **All Packs**
  or narrow it to **FluentUI** or **ZenUI** (Zen's own icons).
  Searching for *Remove tab* or *Close all* finds the same ZenUI **Close** icon.
- **Image** lets you **Choose File**, **Paste** an image or enter a direct
  `https://` link under **Image Link** and click **Load Image**. Pasting a
  link into the paste area or using **Paste** loads it immediately.
- **Symbol** fits one to eight characters or emoji into the icon space.

The preview shows what you'll see in the menu at your chosen size.
**Show This Icon** is on by default for the editor's icons. Untick it to
hide this one. **Automatic** ticks the box again and restores the default
icon. If there’s no default, the preview says **No icon**.
Choose **Save Icon** to keep your choice or **Cancel** to discard it.

If another mod controls an icon, it keeps control until you save a different
icon, use **Automatic** or change **Show This Icon**.

<details>
<summary>Image limits and privacy</summary>

Files and pasted images can be up to 5 MB. A linked image must be at most
256 KB, load within 8 seconds and use a direct link without redirects.
The maximum width and height are 4096 pixels each. The editor refuses SVG
images with scripts or links to other files.

The editor requests the image without cookies or a referrer (the page
address the request came from). It saves a 32 × 32 copy in your Zen
profile. Opening the menu later doesn't fetch that picture again.

</details>

## Appearance

Click **Appearance** at the top. Compare five examples of each icon style
at the size you've chosen. Click a style or use the arrow keys.

![Appearance with Rows and Lines open and the default settings.](screenshots/appearance.png)

| Setting | Default | What it changes |
| --- | --- | --- |
| Show Icons | On | Show icons the editor adds, including ones you choose. Other mods can still show their own. |
| Icon Style | FluentUI | Switch to ZenUI to use Zen's icons where available. Icons you picked stay as they are. |
| Icon Size | 16 px | Choose 12 to 24 pixels. |
| Space After Icons | 8 px | Leave 0 to 16 pixels between the icon and the name. |

Some other menus get icons too. These include Zen's address bar and text
boxes, downloads, Library, extensions, the site panel's **…** menu, the
tab group list and the Picture-in-Picture button on videos. They keep
Zen's own spacing and lines.

Open **Rows and Lines** for settings that apply to the menus you can edit.

| Setting | Default | What it changes |
| --- | --- | --- |
| Row Spacing | 2 px | Add 0 to 8 pixels above and below each row. |
| Rounded Corners | On | Round the corners of Zen's highlight as you point at a row. |
| Separator Lines | 50% | Make lines stronger or fainter. Slide all the way left to hide them. |
| Grey Extension Icons | Off | Show extension icons in grey. |

## Menu Options

Click **Menu Options** at the top of the editor. **All Menus** affects the whole
browser. **This Menu** affects just the menu you selected.

![Menu Options for the Tab Menu with separate groups for All Menus, This Menu and Menus Saved by Older Versions.](screenshots/menu-options.png)

| Setting | Default | What it changes |
| --- | --- | --- |
| **All Menus** | | |
| Use My Changes | On | Turn off to see Zen's menus everywhere. Your changes are saved for later. |
| Shift Shows the Original Menu | On | Hold Shift while you right-click to see Zen's menu once. |
| Prefer Clean Links | Off | In the Page menu, offer **Copy Clean Link** in place of **Copy Link** where possible. |
| **This Menu** | | |
| Hide Unavailable Commands | Off | Hide greyed-out commands in the selected menu. |

To undo more than one edit, choose how much you want to restore.

- **Restore Removed Rows…** lists removed rows you can bring back.
- **Restore Original Order** puts rows back in Zen's order. Your names,
  icons and hidden rows stay.
- **Reset This Menu** clears every change to the selected menu. Click
  **Undo** straight away to reverse the reset.

### Tidy Saved Menus

Versions up to 0.2.10 saved the order of every menu. Later additions to
those menus can end up at the bottom. If you see this, open **Menu Options →
Tidy Saved Menus…** under **Menus Saved by Older Versions**.

![Tidy Saved Menus offers to reset the Tab Menu and explains why it leaves the Page and Folder menus alone.](screenshots/tidy-saved-menus.png)

Tick only menus whose rows you never moved. The editor lists what will
move back into place. It leaves menus with your changes alone. If it's
unsure, try opening that menu once in each Zen window and check again.

Nothing changes until you click **Reset**. If anything on the list has
changed, the editor stops and tells you. **Undo** puts the menus back
while the editor is still open.

## Moving from older mods

If you use **Zen Context Menu** or **Context-Menu-Icons**, turn them off
first to avoid conflicting styles. On first use, the editor copies the
settings it recognises if you have no saved edits here. These include
hidden rows, icons, separators, clean links, unavailable commands and
rounded corners. The old mods keep their settings. Custom styles and
pixel offsets stay with them.

## Tips and limits

- **Missing menu or odd name?** Right-click that menu in Zen once, then
  reopen the editor. Zen and other mods sometimes add or name commands
  only when a menu opens.
- **Missing Sticky Tab?** Older versions could hide this command from
  Better Zen Folders. Right-click a tab in a folder, then tick **Sticky
  Tab** in the editor's **Tab Menu**.
- **No changes showing?** Check **Menu Options → Use My Changes** and release Shift.
  For a missing icon, check both **Appearance → Show Icons** and **Show
  This Icon**.
- **A mod changed a command you edited?** If a setting in that mod moves
  or renames its command, edit the row here again. A grey tag names the
  mod. **Source unknown** means the editor couldn't tell who added it.
  **Icon: Mod name** means the mod supplied just the icon. **⋯ → Row
  Details…** shows the row's ID (its internal name). Without one, a
  renamed command may appear as a new row.
- **Saved settings can't be read?** The editor turns your changes off.
  **Reset Saved Settings** keeps a copy in your Zen profile before
  resetting them.

Context Menu Editor **0.2.23** was tested with Sine in fresh Zen **1.27.1b**
profiles on Linux, including alongside Better Zen Folders.
A future Zen update could affect these menus.

<details>
<summary>Where settings are saved</summary>

The editor uses `extension.context-menu-editor.settings` in your Zen
profile. When you reset unreadable settings, the old copy goes to
`extension.context-menu-editor.settings.recovery`.

[Developer notes and test records](https://github.com/YiftahCooper/Zen-Mods/blob/main/development/context-menu-editor/DEVELOPMENT.md)

</details>

<details>
<summary>Version history</summary>

- **0.2.23** drops built-in icons for two tab menu commands that Zen 1.27
  replaced with its own **Move Tab** menu.
- **0.2.22** shows each picture once in the icon picker. You can still
  search by its other names. Saved choices still work. **Reload outline**
  and **Stop outline** now show a single frame at menu size.
- **0.2.21** keeps familiar icons such as the pencil for **Edit Pinned URL → Edit…**.
  It stops guessing from words like “copy” and leaves unfamiliar commands
  and submenus without a default icon blank.
- **0.2.20** stops adding guessed icons to extension menus. For example,
  **Add login** inside a **Copy** submenu no longer gets a copy icon.
- **0.2.19** puts **Menu Options** on the toolbar. Use the **⋯** on a
  row to change just that command.
- **0.2.18** keeps your place after removing or moving a row. Pressing Enter
  without changing a name lets labels such as Mute and Unmute keep updating.
  The icon picker follows right-to-left layouts. Changing how folders look
  no longer hides commands or clears custom names.
- **0.2.17** keeps your latest icon choice if an earlier paste takes a while.
  Closing an edit also clears the instructions for that edit.
- **0.2.16** keeps the icon style previews and icon picker labels visible
  when you zoom in or make the settings window narrow.
- **0.2.15:** Hover Shading is gone from Appearance. It didn't add a shade: it
  swapped Zen's own highlight on the row under the mouse for a faint tint. That
  made the highlight weaker in dark mode, and on Linux in light mode it made the
  row unreadable (white text on near-white). The row under the mouse now always
  shows Zen's own highlight, as with Hover Shading off; a saved On or Off is
  ignored.
- **0.2.14:** Icon Alignment is gone from Appearance. It moved icons smaller
  than 20 px within their space (a 12 px icon by up to 4 px) and did nothing at
  20 px or more. Icons now always sit centred, its old default; a saved Left or
  Right is ignored.
- **0.2.13:** Clearer settings. Icon Style shows real icons from each style, at
  your icon size, instead of a plain list. Icon Size, Space After Icons and Row
  Spacing are sliders. Show Separators and Separator Strength are one
  **Separator Lines** slider. Menu Options is grouped into All Menus, This Menu
  and Menus Saved by Older Versions, and **Enable Customization** is now
  called **Use My Changes**. Menu names, buttons and settings are in Title Case,
  and the help lines say what each setting does. The arrow keys move between
  the two icon styles. The icon preview shows exactly what the row will show, at
  your Icon Size, or says "No icon", and the Built-in icons mark that same icon.
  The row's icon button follows the icon you're choosing, and is greyed when
  the row will show no icon. A checkbox or radio row with no icon of its own
  keeps just its tick or dot.
  **Save Icon** with nothing changed no longer takes the icon away from another
  mod that set it. Your saved settings carry over
  unchanged; separator lines that an older version set to 0% are now removed
  rather than drawn invisible.
- **0.2.12:** Built-in icons follow their row's text colour, so the icon on
  the highlighted row is as easy to see as its words. New **⋯ → Tidy Saved
  Menus…** lists the menus older versions saved with no changes of yours found,
  and resets the ones you tick.
- **0.2.11:** Better default icons: outline icons instead of the dark badges
  (Close Multiple Tabs, clearing downloads), and different icons for rows that
  shared one, including rows from Better Zen Folders, Glance Bubbles and Define
  Word. **Automatic** and **Reset icon** are now one button, and the Built-in
  grid marks the icon the row will show. A change now saves only the menu you
  changed, so menus you never touch keep up with Zen; menus saved by older
  versions are left exactly as they were. Setting names are in Title Case.
- **0.2.10:** Undo turns itself off when you change settings in another
  window, instead of failing when clicked.
- **0.2.9:** The editor's buttons, boxes and lists now look like the rest of
  Zen's settings, with proper icons on the small buttons. Undo is greyed out
  when there is nothing to undo. Icon names such as "AI" and "Unload tab" are
  spelled properly.
- **0.2.8:** Rows Zen adds itself, such as Add to Essentials and Change
  Label…, no longer show "Source unknown". Icon names in the icon window no
  longer break in the middle of a word.
- **0.2.7:** Fixes an empty settings window. After reloading Zen's settings
  page, the mod's settings sometimes showed only "Choose a menu to edit."
- **0.2.6:** Menus no longer jump or fall back to Zen's full menu when other
  mods (such as Open in Container Window or Define Word) refresh their rows.
  The editor list no longer slides when you tick a row below a closed submenu.
- **0.2.5:** The editor list keeps its place when you tick, rename or change
  an icon.
- **0.2.4:** Opening a submenu (an extension's, for example) no longer makes
  the menu jump and then turn back into Zen's full menu.
- **0.2.3:** Adds icons to menus the editor doesn't manage: text boxes,
  downloads, Zen Library, extensions, site panel, tab groups and
  Picture-in-Picture.
- **0.2.2:** Adds the Toolbar menu and Space menu, and fills in missing icons.
- **0.2.1:** Restores the icons in the tab menu's Share submenu, which
  Zen 1.24 dropped.
- **0.2.0:** Fewer cases where another mod's setting undid your edit; Share
  keeps its place and icon; better source names; smaller saved settings.
- **0.1.4–0.1.6:** Adds the Share submenu, tighter spacing and less background
  work.


</details>

## Credits and licence

KiKaraage's Zen Context Menu inspired the design of this editor.
The editor itself is new code. Starry-AXQG's Context-Menu-Icons (MIT)
provided the icons and the list of commands that use them.
The QR code, comment, highlight and the other icons
listed in THIRD_PARTY.md come from Microsoft's Fluent UI System Icons (MIT). The
ZenUI style shows the icons that come with your Zen and doesn't copy them.

The mod is under the [Mozilla Public License 2.0](LICENSE). See
[THIRD_PARTY.md](THIRD_PARTY.md) and the [licenses](licenses/) folder for the
icons' full notices.

## Install

Use this folder URL in [Sine](../README.md#installation) with **Enable installing
JS from unofficial sources** turned on.

```text
https://github.com/YiftahCooper/Zen-Mods/tree/main/context-menu-editor
```

[All mods](../README.md)

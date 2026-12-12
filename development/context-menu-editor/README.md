# Context Menu Editor

Change Zen's right-click menus (context menus) with the mouse, without writing
any CSS. Reorder rows, hide the ones you never use, rename them, group them into
your own submenus and give every row an icon. **Version 0.2.18.**

![The editor in Sine's settings showing the Tab Menu. Reload Tab is renamed Refresh, a new submenu called Organise holds Pin Tab, Duplicate Tab and Unload Tab, and Mute Tab is unticked.](screenshots/editor.png)

*The editor, showing the Tab Menu: Reload Tab renamed to Refresh, a new Organise
submenu with three rows moved into it, and Mute Tab unticked (hidden).*

![Zen's Tab menu after those edits. Refresh is near the top, the Organise submenu is open showing Pin Tab, Duplicate Tab and Unload Tab, Mute Tab is gone, and every row has an icon.](screenshots/menu-result.png)

*The same Tab menu in Zen after those edits, with the Organise submenu open.*

Open the editor from the gear on the mod's card in **More settings → Sine Mods**.
Every change is saved straight away and shows the next time you open that menu.

## Features

### Menus you can edit

Pick a menu from the list at the top of the editor.

| In the editor | What you right-click in Zen |
| --- | --- |
| Page Menu | A web page, link, image, selected text or text box on a page |
| Tab Menu | A tab |
| Bookmarks Menu | A bookmark |
| Folder Menu | A Zen folder in the sidebar |
| Space Menu | The current Space's name at the top of the sidebar |
| Toolbar Menu | An empty part of the sidebar or a toolbar |

Menus that other mods create, and other Zen menus that a mod adds rows to, also
appear in the list once you have opened them (for example Zen Site Appearance
Toggle's toolbar menu). A row another mod added shows that mod's name in a small
grey tag.

Each list holds every row the menu can show, not only the ones you see right
now. That is why the Page Menu list is long (link rows, image rows,
text-selection rows and so on). Zen still shows each row only where it makes
sense, so a link row moved to the top still appears only when you right-click a
link. A few rows the editor can't recognise reliably, such as some rows another
mod adds without an ID, aren't listed; they stay as Zen draws them.

### Arrange, hide and rename rows

Each row in the editor has a drag handle (⠿), a tick box, its icon, its name, an
arrow if it has a submenu, and **⋯** for more actions.

- **Move:** drag a row by its handle, or use **⋯ → Move Up**, **Move Down** or
  **Move To…**.
- **Hide:** untick the box. The row stays in the editor, greyed out, so you can
  tick it again later.
- **Rename:** click the name, type, then press Enter. Escape cancels.
  **⋯ → Reset Name** brings back the original name.
- **Remove:** **⋯ → Remove** hides the row and takes it out of the editor list
  too. Get it back with **⋯ (top bar) → Restore Removed Rows…**.
- **Find a row:** click the magnifying glass and type part of a row's name or a
  mod's name.
- **Undo:** the **Undo** button at the bottom reverses your last change. It goes
  back one step only.

To put a whole menu back, use **⋯ → Restore Original Order** (Zen's order, your
names, icons and hidden rows stay) or **⋯ → Reset This Menu** (every change to
that menu undone).

Some rows have limits, and the editor tells you why when you try:

- A row can't move to a different menu (for example from the Tab Menu to the
  Page Menu).
- A row inside one of Zen's own submenus must stay inside that submenu.
- The AI chatbot row stays together with the separator next to it.

### Your own submenus and separators

Click a row, then **Add → Add Submenu** or **Add Separator**. The new item goes
just below that row (or at the end of it, if that row is a submenu). Type the
submenu's name and press Enter, then drag rows into it. A submenu with nothing
visible in it is hidden. Removing your own submenu puts its rows back where it
was; removing your own separator deletes it.

### An icon on every row

As soon as you install the mod, the rows in the menus above get an icon. Rows
that show a tick or a dot, such as playback speed, may have none. A few menus
you can't edit get icons too: the menu of the address bar and other text boxes
in Zen's own interface, the download menus, the Zen Library's menus, the
extensions menu, the "…" menu in Zen's site panel, the tab group list and the
Picture-in-Picture button on videos.

The mod picks each icon from known Zen and Firefox commands, from the icon the
row already has, or from the row's meaning; when it can't tell, it uses a plain
placeholder. Built-in icons take the colour of their row's text, so they stay as
easy to read as the words on a highlighted or greyed-out row. Pictures, emoji,
extension icons and the full-colour Firefox logo keep their own colours.

Settings: **Show Icons** (on), **Icon Style** (FluentUI), **Icon Size** (16 px)
and **Space After Icons** (8 px), under **Appearance**. Icons sit centred in
their space.

### Choose a row's icon

Click a row's icon (or **⋯ → Change Icon…**). The icon window has three tabs:

- **Built-in:** 307 icons in two styles, FluentUI and ZenUI (Zen's own icons).
  Type in **Find an icon** to search by name.
- **Image:** choose a file, paste an image, or load an `https://` image link.
- **Symbol:** type 1 to 8 characters or emoji.

The box at the top shows the icon exactly as the row will show it, at your Icon
Size, or says "No icon". The icon the row will show has a coloured frame in the
Built-in grid. Untick **Show This Icon** to show no icon on that row. **Automatic**
goes back to the icon the mod picks for that row. Click **Save Icon** to keep your
choice, or **Cancel** to leave the row as it was. If another mod set the row's
icon, it keeps it until you choose another icon, press Automatic or change Show
This Icon.

![The icon window for the Organise submenu, open on the Built-in tab: the preview, Show This Icon and the Automatic button on one line, a search for "folder", and the chosen Folder icon framed in the grid.](screenshots/icon-picker.png)

*Choosing an icon for the Organise submenu from the Built-in icons.*

### Menu look

Row spacing, rounded corners, the separator lines and grey extension icons can
all be changed under **Appearance → Rows and Lines**. They apply to the menus
you can edit. The menus that only get icons, such as the address bar's, keep
Zen's own spacing and lines. The row under the mouse always shows Zen's own
highlight colour.

### Zen's normal menu, one click away

Hold Shift while you right-click to see Zen's normal menu for a moment, without
your changes. Setting: **Shift Shows the Original Menu** (on). To switch every
change off for longer, untick **Use My Changes** (on); your changes are kept.

### Clean links and greyed-out rows

**Prefer Clean Links** (off) shows Copy Clean Link in place of Copy Link in the
Page Menu, where Firefox can clean the link. **Hide Unavailable Commands** (off)
hides greyed-out rows; it is set for each menu separately.

### Tidy Saved Menus

Versions 0.2.10 and older saved whole menus, even ones you never changed, so a
row Zen or a mod adds later lands at the bottom of such a menu. Since 0.2.11 a
change saves only the menu you changed. **⋯ → Tidy Saved Menus…** finds the old
saved menus and sorts them into three lists:

- **Reset only if you never moved their rows.** No change of yours was found
  (no renamed, hidden or removed row, no chosen icon, no submenu or separator
  you added) and the saved order matches the menu's own order today. Tidy can't
  tell whether you once moved rows into that very order, so it ticks nothing
  here. Each menu says which rows will leave the bottom for their own place.
- **Left as they are: they have your changes**, with the changes it found.
- **Left as they are: not sure.** For example a menu you haven't opened in every
  Zen window since Zen started (right-click it once in each, then come back).

Nothing changes until you tick menus and click **Reset**. Just before it saves,
Tidy checks every window again; if a ticked menu would now do something other
than the list said, it resets nothing and tells you what changed. **Undo**,
while the editor is still open, puts the menus back.

![The Tidy Saved Menus panel beside the editor: the Tab Menu offered unticked under "Reset only if you never moved their rows", with Duplicate Tab named as the row that moves back into place; the Page Menu left as it is because it has renamed rows; the Folder Menu left as it is until it has been opened once in every window; and the Reset 0 Menus button.](screenshots/tidy-saved-menus.png)

*Tidy Saved Menus lists what it would reset and what it leaves alone.*

### Moving from older mods

This mod replaces Zen Context Menu (by KiKaraage) and Context-Menu-Icons (by
Starry-AXQG). The first time it runs with no saved settings of its own, it
copies the choices it can understand from them: hidden commands, icons on or
off, the icon style, separators, Copy Clean Link, hiding greyed-out rows and
rounded corners. It never changes the old mods' settings, and it doesn't
copy pixel offsets or custom CSS. Turn the old mods off before you turn this
one on: their styles can clash with it.

## Settings

### Appearance

Click **Appearance** in the editor. These apply to every menu. Icon Style shows
five real icons from each style, drawn at the size the Icon Size slider is set
to, so you can compare them before you choose.

![The Appearance panel beside the editor, with Rows and Lines open, at the default values.](screenshots/appearance.png)

*The Appearance panel with Rows and Lines open, all at their defaults.*

| Setting | What it does | Default |
| --- | --- | --- |
| Show Icons | An icon beside each row. Off hides them all, including icons you chose. | On |
| Icon Style | The style of the icons the mod picks: **FluentUI** or **ZenUI** (Zen's own icons). Icons you chose stay as they are. | FluentUI |
| Icon Size | How big the icons are, 12 to 24 px. | 16 px |
| Space After Icons | The gap between an icon and the row's name, 0 to 16 px. | 8 px |

Under **Rows and Lines** (for the menus you can edit; the menus that only get
icons keep Zen's own spacing and lines):

| Setting | What it does | Default |
| --- | --- | --- |
| Row Spacing | Extra space above and below each row, 0 to 8 px. | 2 px |
| Rounded Corners | Round the corners of the highlight on the row under the mouse. | On |
| Separator Lines | How strong the lines between groups of rows are. All the way left hides them. | 50% |
| Grey Extension Icons | Show the icons that extensions add in grey, to match the rest. | Off |

### Menu Options

Click **⋯** at the top of the editor.

![The Menu Options panel beside the editor, in three groups: All Menus, This Menu: Tab Menu, and Menus Saved by Older Versions.](screenshots/menu-options.png)

*Menu Options for the Tab Menu.*

| Setting | What it does | Default |
| --- | --- | --- |
| **All Menus** | | |
| Use My Changes | Off shows Zen's normal menus everywhere. Your changes are kept for when you turn it back on. | On |
| Shift Shows the Original Menu | Hold Shift while you right-click to see Zen's normal menu for a moment. | On |
| Prefer Clean Links | In the Page Menu, show Copy Clean Link in place of Copy Link where it works. | Off |
| **This Menu** | | |
| Hide Unavailable Commands | Hide greyed-out rows in this menu. | Off |
| Restore Removed Rows… | Bring back rows you removed from this menu. | |
| Restore Original Order | Put the rows back in Zen's order. Your names, icons and hidden rows stay. | |
| Reset This Menu | Undo every change to this menu. Undo can bring it back. | |
| **Menus Saved by Older Versions** | | |
| Tidy Saved Menus… | List the menus older versions saved with no changes of yours found, and reset the ones you tick. | |

## Tips and limits

- **Other mods' rows:** the editor keeps your changes to a mod's row as long as
  that mod keeps the row's ID or name. If you later change a setting in that mod
  which moves or renames the row, the mod's new choice wins for that part.
  Editing the row here again takes it back.
- Tested on Zen 1.26b on Linux (December 2026), including alongside other
  mods in this collection. Zen has no official interface for mods, so a future Zen update can
  break parts of the editor until the mod is updated.

## Troubleshooting

- **A menu is missing from the editor's list:** right-click that menu once in
  Zen, then come back. The same applies to rows another mod adds only when its
  menu opens.
- **Sticky Tab disappeared after changing a folder setting.** In older versions
  the editor could hide this command by mistake. Right-click a tab inside a
  folder, then tick **Sticky Tab** in the editor's **Tab Menu**.
- **Rows show rough names such as "reload Tab" instead of "Reload Tab":** Zen
  names some rows only when their menu first opens. Right-click that menu once
  and reopen the editor.
- **My changes don't show:** check that **⋯ → Use My Changes** is on, and that
  you are not holding Shift.
- **The editor says your settings can't be read:** it turns your changes off and
  offers **Reset Saved Settings**. A copy of the old value is kept first (see
  *Privacy* below).
- **To undo everything:** use **⋯ → Reset This Menu** on each menu, or turn the
  mod off in Sine; every menu then goes back to the way Zen draws it.

<details>
<summary>More detail: where rows come from, images and privacy</summary>

**Where a row came from.** The small grey tag on a row names the mod that added
it; Zen's own rows have no tag. **Source unknown** means the editor couldn't
tell. **Icon: Mod name** means that mod only supplied the icon. **⋯ → Row
Details…** shows the row's ID. If a mod renames a row that has no ID, it shows
up as a new row.

**When another mod changes the same row.** Only settings listed in that mod's
own settings file count; Zen's and Firefox's own settings never do. If a mod
changes its rows in a way the editor can't link to a setting, edit or reset the
row here.

**ZenUI icons.** The ZenUI style uses the icons already inside your Zen; if Zen
ever drops one, a FluentUI icon is used instead.

**Images.** Files and pasted images can be up to 5 MB. Image links must be
`https://`, up to 256 KB, load within 8 seconds and not redirect. Images can be
up to 4096 pixels on each side. SVG files with scripts or links to other files
are refused. Each image is shrunk to a 32 × 32 picture and stored in your
settings, so the original file or link is no longer needed.

**Privacy.** An image link is fetched only when you click **Load Image**, with
no cookies or referrer. The icons this mod adds never load anything from the
internet when a menu opens. Your settings are kept in your Zen profile, in the
preference `extension.context-menu-editor.settings`. If that value can't be
read, the editor turns your changes off and offers to reset it; it first keeps a
copy in `extension.context-menu-editor.settings.recovery`.

Developer notes and test records are in
[DEVELOPMENT.md](https://github.com/YiftahCooper/Zen-Mods/blob/main/development/context-menu-editor/DEVELOPMENT.md).

</details>

<details>
<summary>Version history</summary>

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

The editor is new code. Its design was informed by KiKaraage's Zen Context
Menu. The icons and their command mappings come from Starry-AXQG's
Context-Menu-Icons (MIT). The QR code, comment, highlight and the other icons
listed in THIRD_PARTY.md come from Microsoft's Fluent UI System Icons (MIT). The
ZenUI style shows the icons that come with your Zen and doesn't copy them.

The mod itself is under the [Mozilla Public License 2.0](LICENSE). See
[THIRD_PARTY.md](THIRD_PARTY.md) and the [licenses](licenses/) folder for the
icons' full notices.

## Install

Install it in [Sine](https://github.com/CosmoCreeper/Sine) from this folder URL:

```text
https://github.com/YiftahCooper/Zen-Mods/tree/main/context-menu-editor
```

Sine's **Enable installing JS from unofficial sources** must be on. See the
[Installation section](../README.md#installation) of the main README for the rest.

[All mods](../README.md)

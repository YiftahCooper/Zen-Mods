# Context Menu Editor

Change Zen's right-click menus without writing any CSS. Reorder rows, hide the
ones you never use, rename them, group them into your own submenus, add
separators and give any row a different icon. **Version 0.2.12.**

![The editor in Sine's settings showing the Tab menu. Reload Tab is renamed Refresh, a new submenu called Organise holds Pin Tab, Duplicate Tab and Unload Tab, and Mute Tab is unticked.](screenshots/editor.png)

*The editor, showing the Tab menu: Reload Tab renamed to Refresh, a new Organise submenu
with three rows moved into it, and Mute Tab unticked (hidden).*

## Why you might want it

When you right-click something in Zen (a page, a tab, a bookmark), a menu of
commands opens. Zen's menus are long: the tab menu alone has more than thirty
rows, and other mods and extensions add more. Firefox has no built-in way to
change them, so people usually hide rows with hand-written CSS, which breaks
when Zen renames something.

This mod gives you a settings window where you can see the rows of each menu
and change them with the mouse. It also puts an icon beside the rows, so you can
find commands at a glance.

![Zen's Tab menu after those edits. Refresh is near the top, the Organise submenu is open showing Pin Tab, Duplicate Tab and Unload Tab, Mute Tab is gone, and every row has an icon.](screenshots/menu-result.png)

*The same Tab menu in Zen after those edits, with the Organise submenu open.*

## Install

Paste this folder URL into Sine's install box and click **Install**:

```text
https://github.com/YiftahCooper/Zen-Mods/tree/main/context-menu-editor
```

The mod runs JavaScript, so Sine's **Enable installing JS from unofficial
sources** setting must be on.
The editor: the gear on the mod's card in **More settings → Sine Mods**.

## Menus you can edit

Pick a menu from the list at the top of the editor.

| In the editor | What you right-click in Zen |
| --- | --- |
| Page menu | A web page, link, image, selected text or text box on a page |
| Tab menu | A tab |
| Bookmarks menu | A bookmark |
| Folder menu | A Zen folder in the sidebar |
| Space menu | The current Space's name at the top of the sidebar |
| Toolbar menu | An empty part of the sidebar or a toolbar |

Menus that other mods create, and other Zen menus that a mod adds rows to,
also appear in the list once you have opened them. One example is Zen Site
Appearance Toggle's toolbar menu. Rows that other mods add show the mod's name
in a small grey tag, so you can tell where they came from.

**Icons:** as soon as you install the mod, the rows in the menus above get an
icon (rows that show a tick or a dot, such as playback speed, may have none). A few other menus get icons too, but you can't edit them: the menu of the
address bar and other text boxes in Zen's own interface, the download menus,
the Zen Library's menus, the extensions menu, the "…" menu in Zen's site panel,
the tab group list and the Picture-in-Picture button on videos.

## Edit a menu

Each row in the editor has: a drag handle (⠿), a tick box, the icon, the name,
an arrow if it has a submenu, and **⋯** for more actions.

- **Move:** drag a row by its handle. Or use **⋯ → Move up**, **Move down** or
  **Move to…**.
- **Hide:** untick the box. The row stays in the editor, greyed out, so you can
  tick it again later.
- **Rename:** click the name, type, then press Enter. Escape cancels.
  **⋯ → Reset name** brings back the original name.
- **Change the icon:** click the icon (see the next section).
- **Remove:** **⋯ → Remove** hides the row and takes it out of the editor list
  too. Get it back with **⋯ (top bar) → Restore removed items…**. Removing a
  separator or submenu you added deletes it.
- **Add a submenu or separator:** click a row, then **Add → Add submenu** or
  **Add separator**. The new item goes just below that row (or at the end of
  it, if that row is a submenu). Type the submenu's name and press Enter, then
  drag rows into it. Removing your own submenu puts its rows back where it
  was. A submenu with nothing visible in it is hidden.
- **Find a row:** click the magnifying glass and type part of a name or a
  mod's name.
- **Undo:** the **Undo** button at the bottom reverses your last change. It
  goes back one step only, and is greyed out when there is nothing to undo.

Every change is saved straight away and shows the next time you open that menu.
There is no overall Save button. From version 0.2.11 a change saves only the
menu you changed, so a menu you never touch keeps following Zen, including rows
Zen or a mod adds later. Version 0.2.10 and older saved whole menus, even ones
you never changed, and a row added later lands at the bottom of such a menu.
**⋯ → Tidy Saved Menus…** finds those menus and lists them before it resets
anything (see [Menu options](#menu-options)).

Each list holds the rows the menu can show, not only the ones you see right
now. That is why the Page menu list is long (link rows, image rows,
text-selection rows and so on), and why the Tab menu list has rows such as
Play Tab. Zen still shows each row only where it makes sense, so a link row
moved to the top still appears only when you right-click a link. A few rows
the editor can't recognise reliably, such as some rows another mod adds
without an ID, aren't listed; they stay as Zen draws them.

Some rows have limits, and the editor tells you why when you try:

- A row can't move to a different menu (for example from the Tab menu to the
  Page menu).
- A row inside one of Zen's own submenus must stay inside that submenu.
- The AI chatbot row stays together with the separator next to it.

## Change an icon

Click a row's icon. The icon window has three tabs:

- **Built-in:** pick from 307 icons in two styles, FluentUI and ZenUI (Zen's
  own icons). Type in **Find an icon** to search by name.
- **Image:** choose a file, paste an image, or load an `https://` image link.
- **Symbol:** type 1 to 8 characters or emoji.

Built-in icons take the colour of their row's text: dark or light like the
words, light on the highlighted row, and dimmed on a greyed-out row. Pictures,
emoji, extension icons and the full-colour **Firefox logo** keep their own
colours. The icon the row will show has a coloured
frame in the Built-in grid. Untick
**Show This Icon** to show no icon on that row. **Automatic** goes back to the
icon the mod suggests for that row and ticks **Show This Icon** again. Click
**Save icon** to keep your choice, or **Cancel** to leave the row as it was.

![The icon window for the Organise submenu, open on the Built-in tab: the preview, Show This Icon and the Automatic button on one line, a search for "folder", and the chosen Folder icon framed in the grid.](screenshots/icon-picker.png)

*Choosing an icon for the Organise submenu from the Built-in icons.*

## Settings

### Appearance

Click **Appearance** in the editor. These apply to all menus.

![The Appearance panel open beside the editor, with Spacing and Style expanded, showing every setting from the tables below at its default value.](screenshots/appearance.png)

*The Appearance panel with Spacing and Style open, all at their defaults.*

| Setting | What it does | Default |
| --- | --- | --- |
| Show Icons | Show icons beside menu rows. | On |
| Automatic Icon Pack | Style of the suggested icons: **FluentUI** or **ZenUI** (Zen's own icons). | FluentUI |
| Icon Size | Icon size in pixels, 12 to 24. | 16 |
| Icon Alignment | Left, Center or Right within the icon space. | Center |
| Icon Spacing | Gap between icon and text, 0 to 16 pixels. | 8 |

Under **Spacing and Style**:

| Setting | What it does | Default |
| --- | --- | --- |
| Row Spacing | Extra space above and below each row, 0 to 8 pixels. | 2 |
| Rounded Corners | Round the corners of each row. | On |
| Hover Shading | Shade the row under the mouse. | On |
| Show Separators | Show the dividing lines between groups. | On |
| Separator Strength | How visible separators are, from 0 (invisible) to 1 (solid). | 0.5 |
| Monochrome Extension Icons | Show extension icons in one colour. | Off |

### Menu options

Click **⋯** at the top of the editor.

| Option | What it does | Default |
| --- | --- | --- |
| Enable Customization | Turn all your changes on or off. Off shows Zen's normal menus. | On |
| Hide Unavailable Commands | Hide greyed-out rows. This one is set for each menu separately. | Off |
| Prefer Clean Links | In the Page menu, show Copy Clean Link instead of Copy Link when it works. | Off |
| Shift Shows the Original Menu | Hold Shift while you right-click to see Zen's normal menu. | On |
| Restore removed items… | Bring back rows you removed from this menu. | |
| Restore original order | Put this menu's rows back in Zen's order. Your names, icons and hidden rows stay. | |
| Reset this menu | Undo every change to this menu. Undo can bring it back. | |
| Tidy Saved Menus… | List the saved menus with no changes of yours found, and reset the ones you tick. | |

**Tidy Saved Menus** looks at every menu an older version saved and sorts them
into three lists:

- **Reset only if you never moved their rows.** No change of yours was found:
  no renamed, hidden or removed row, no chosen icon, no submenu or separator
  you added, and the saved order matches the menu's own order today. Tidy
  can't tell whether you once moved rows into that very order, so it ticks
  nothing here. Tick a menu only if you never moved its rows. Each one says
  which rows will leave the bottom for their own place.
- **Left as they are: they have your changes**, with the changes it found.
- **Left as they are: not sure.** For example a menu you haven't opened in
  every Zen window since Zen started (right-click it once in each, then come
  back), or one that has shown its rows in different orders.

Nothing changes until you click **Reset**. Just before it saves, Tidy checks
every window again; if a ticked menu would now do something other than the
list said, it resets nothing and tells you what changed. **Undo**, while the
editor is still open, puts the menus back.

![The Tidy Saved Menus panel beside the editor: the Tab menu offered unticked under "Reset only if you never moved their rows", with Duplicate Tab named as the row that moves back into place; the Page menu left as it is because it has a renamed row; the Folder menu left as it is until it has been opened once; and the Reset button.](screenshots/tidy-saved-menus.png)

*Tidy Saved Menus lists what it would reset and what it leaves alone.*

## Tips and limits

- **Hold Shift** while you right-click to see Zen's normal menu for a moment,
  without your changes.
- **Other menu mods:** if you use Zen Context Menu or Context-Menu-Icons, turn
  them off before turning this mod on. This mod does the same jobs, and their
  styles can clash with it. See [Moving from older mods](#moving-from-older-mods).
- **Other mods' rows:** the editor keeps your changes to a mod's row as long as
  that mod keeps the row's ID or name. If you later change a setting in that
  mod which moves or renames the row, the mod's new choice wins for that part.
- Tested on Zen 1.25.1b (December 2026), alongside the other mods in this
  collection. Zen has no official interface for mods, so a future Zen update
  can break parts of the editor until the mod is updated.

## Troubleshooting

- **A menu is missing from the editor's list:** right-click that menu once in
  Zen, then come back. The same applies to rows another mod adds only when its
  menu opens.
- **Rows show rough names such as "reload Tab" instead of "Reload Tab":** Zen
  names some rows only when their menu first opens. Right-click that menu once
  and reopen the editor.
- **My changes don't show:** check **⋯ → Enable Customization** is on, and that
  you are not holding Shift.
- **The editor says your settings can't be read:** it turns your changes off
  and offers to reset them. A copy of the old value is kept first (see
  *Privacy* below).
- **To undo everything:** use **⋯ → Reset this menu** on each menu, or turn
  the mod off in Sine; every menu then goes back to the way Zen draws it.

## Moving from older mods

This mod replaces Zen Context Menu (by KiKaraage) and Context-Menu-Icons (by
Starry-AXQG). The first time it runs with no saved settings of its own, it
copies over the choices it can understand from them: which commands were
hidden, icons on or off, the icon pack, separators, Copy Clean Link, hiding
greyed-out rows and a few style switches. It never changes the old mods'
settings, and it doesn't copy pixel offsets or custom CSS.

After that, it keeps your settings through restarts and updates. To start
fresh, use **Reset this menu** on each menu.

<details>
<summary>More detail: icons, other mods' settings, images and privacy</summary>

**Suggested icons.** The editor picks an icon for each row from known Zen and
Firefox commands, from icons the row already has, or from the row's meaning.
When it can't tell, it uses a plain placeholder. Rows with a tick or a dot
(such as playback speed) get no placeholder. The ZenUI pack uses the icons
already inside your Zen; if Zen ever drops one, a FluentUI icon is used
instead.

**Where a row came from.** The small grey tag on a row names the mod that
added it; Zen's own rows have no tag. **Source unknown** means the editor
couldn't tell. **Icon: Mod name**
means that mod only supplied the icon. **⋯ → Item details…** shows the row's
ID. The editor can only keep your changes for a mod row whose ID or name stays
the same; if a mod renames a row that has no ID, it shows up as a new row.

**When another mod changes the same row.** If you later change a setting in
the mod that owns a row, and that changes the row's name, icon, visibility or
place, the mod's new choice wins for that part. Editing the row here again
takes it back. Only settings listed in that mod's own settings file count;
Zen's and Firefox's own settings never do. If a mod changes its rows in a way
the editor can't link to a setting, edit or reset the row here.

**Images.** Files and pasted images can be up to 5 MB. Image links must be
`https://`, up to 256 KB, load within 8 seconds and not redirect. Images can
be up to 4096 pixels on each side. SVG files with scripts or links to other
files are refused. Each image is shrunk to a 32 × 32 picture and stored in
your settings, so the original file or link is no longer needed.

**Privacy.** An image link is fetched only when you click **Load image**, with
no cookies or referrer. The icons this mod adds never load anything from the
internet when a menu opens.
Your settings are kept in your Zen profile, in the preference
`extension.context-menu-editor.settings`. If that value can't be read, the
editor turns your changes off and offers to reset it; it first keeps a copy in
`extension.context-menu-editor.settings.recovery`.

**Turning the mod off** in Sine, or turning off **Enable Customization**, puts
every menu back the way Zen draws it.

Developer notes and test records are in
[DEVELOPMENT.md](https://github.com/YiftahCooper/Zen-Mods/blob/main/development/context-menu-editor/DEVELOPMENT.md).

</details>

<details>
<summary>Version history</summary>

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
listed in THIRD_PARTY.md come from Microsoft's Fluent UI System Icons (MIT). The ZenUI pack shows the icons that
come with your Zen and doesn't copy them.

The mod itself is under the [Mozilla Public License 2.0](LICENSE).

See [THIRD_PARTY.md](THIRD_PARTY.md) and the [licenses](licenses/) folder
for the icons' full notices.

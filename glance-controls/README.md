# Glance Controls

Glance Controls lets you decide where Zen's Glance buttons sit and which ones you see.
Put them beside your tabs, or on the left or right of the Glance; set their height and
size; change their order; hide the ones you never use. It also adds a **Copy URL**
button (a chain link) that copies the address of the page in the Glance. With
[Glance Bubbles](../glance-bubbles/) installed, it handles that mod's **Minimise** button
too. **Version 0.5.0.**

![A Glance with four round buttons on its left, centred halfway down: Close, Expand, Split and Copy URL](screenshots/left-centred.png)

## What Glance is

Glance is Zen's link preview. Open a link with Glance (by default, hold Shift and click
it) and the page floats in a panel over the tab you were reading, which dims behind it.
A column of round buttons sits beside the panel:

- **Close** (×) closes the preview and takes you back to your tab.
- **Expand** (two arrows) turns the preview into a normal tab.
- **Split** (a square split in two) puts the preview and your tab side by side.

Zen always puts these buttons near the top, on the side away from your tab sidebar, at
one size. This mod makes all of that adjustable.

## Install

Install it in [Sine](https://github.com/CosmoCreeper/Sine) from this folder URL:

```text
https://github.com/YiftahCooper/Zen-Mods/tree/main/glance-controls
```

The mod needs Sine's **Enable installing JS from unofficial sources** setting turned on.
Its settings open from the gear on its card in Sine Mods. In Zen 1.25 the **Mods** button
in Zen's Settings window opens a blank page; choose **More settings** there, then **Sine
Mods** in the list on the left.

Turn off any other mod that moves the Glance buttons, such as **Left Side Glance Buttons**.
Used the old **Glance Button Position** mod? Install from the URL above; your settings
carry over.

## What it does

**Choose the side.** Three choices:

- **Follow the Sidebar** (the default when you first install the mod): the buttons sit on
  the same side as your tab sidebar, close to where your pointer usually is. Move the
  sidebar to the other side and the buttons move with it. Note that this differs from Zen,
  which puts them on the side away from your tabs.
- **Left** or **Right**: always on that side of the Glance, wherever your tabs are.

If you installed an earlier version, your side stays as it was: Left, unless you chose
another one. (With your tabs on the left, Left and Follow the Sidebar look the same.) If
you had ticked version 0.4.7's **Follow the Sidebar** box, you get Follow the Sidebar.

![The right part of a Glance with its buttons on the right, next to a tab sidebar on the right](screenshots/follow-sidebar.png)

**Choose the height.** Place the column anywhere from the top to the bottom of the Glance.
The column stays whole and keeps a small gap from the top and bottom edges.

**Size, order and hiding.** Make the buttons smaller or larger, change their order, and
hide any of them. Hidden buttons leave no gap. Here the buttons are on the right, lower
down, a little smaller, with Copy URL first and Split hidden:

![A Glance with three smaller buttons low on its right: Copy URL, Close, Expand](screenshots/right-compact.png)

Large buttons always stay inside the window. Zen leaves only a narrow strip beside the
Glance, so in a narrow window large buttons don't fit there: the column then moves in
over the edge of the Glance instead of reaching over your tabs or past the window's edge,
and keeps the size you chose. In a window too short for the whole column, the buttons get
just small enough to fit.

![A 900-pixel-wide window: the tab sidebar on the left, then four very large buttons that sit over the left edge of the Glance instead of over the tabs](screenshots/large-narrow.png)

**Minimise (with Glance Bubbles).** [Glance Bubbles](../glance-bubbles/) adds a
**Minimise** button to the column. With both mods installed, it appears in this mod's
settings as **Minimise (Glance Bubbles)**: move it up or down, or untick it to hide it,
like the other buttons. It starts at the bottom. With Minimise hidden, a click beside the
Glance still minimises it (unless you turned that off in Glance Bubbles).

**Copy URL.** Click the chain-link button to copy the address of the page shown in the
Glance, including any link you followed inside it. Its tooltip says **Copied** for a
moment. The mod only touches the clipboard when you click, and makes no network requests.

## Settings

![Glance Controls settings in Sine as a new install shows them: Button Side set to Follow the Sidebar, height, size, and five buttons with up and down arrows, the last being Minimise (Glance Bubbles)](screenshots/settings.png)

Every change applies at once; no restart needed. In a number box, press Tab or click
elsewhere to apply what you typed.

| Setting | Default | What it does |
| --- | --- | --- |
| **Button Side** | Follow the Sidebar (new installs) | **Follow the Sidebar**: the same side as your tab sidebar, moving when it moves. **Left** or **Right**: always that side of the Glance. Earlier installs keep the side they had. |
| **Vertical Position (%)** | 0 (top) | Where the middle of the column sits: 0 is the top, 50 the middle, 100 the bottom. Decimals such as `37.5` work. Don't type `%`. Anything that isn't a number puts the buttons at the top. |
| **Button Size Multiplier** | 1.0 | `1` is Zen's size, `0.7` is 30% smaller, `1.2` is 20% larger. From 0.25 to 3; anything outside is held to that range, and anything that isn't a number means 1. |
| **Buttons (Top to Bottom)** | All shown: Close, Expand, Split, Copy URL, then Minimise | Untick a button to hide it. Use ↑ and ↓ to move it up or down the column. **Minimise (Glance Bubbles)** is listed only when Glance Bubbles is installed. |

## Tips, limits and compatibility

- Tested on Zen 1.25.1b (December 2026), with the tab sidebar on the left and on the
  right, in compact mode, in a right-to-left layout (as in Hebrew or Arabic), with a
  Glance opened from a tab in split view, in narrow and short windows, and next to
  [Glance Bubbles](../glance-bubbles/).
- **With Glance Bubbles:** Minimise takes the same size as the other buttons. When the
  buttons are on the right, Glance Bubbles starts new bubbles at the left edge, so they
  don't cover the buttons. A bubble you drag over them stays there until you move it.
- Without JavaScript (Sine's **Enable installing JS from unofficial sources** off), large
  buttons still stay inside the window, but the mod can only estimate the room, so they
  shrink a little sooner in a short window. If you had ticked version 0.4.7's **Follow the
  Sidebar** box, it stays in the settings under Button Side, ticked, and wins over Button
  Side until you untick it.
- In compact mode, when the floating tab sidebar slides out it covers whatever is at that
  edge of the window: with Follow the Sidebar, the Glance's buttons too, at any size. They
  are back when the sidebar slides away.
- Zen has no official interface for mods, so a Zen update can change the Glance buttons.
  If a button stops moving or hiding after an update, check for a newer version of this mod.

## Troubleshooting

- **Copy URL is missing, or the order doesn't change:** Sine's **Enable installing JS
  from unofficial sources** is off. Side, height, size and hiding still work without it,
  but the height is less exact.
- **The buttons cover part of the page:** they are too large for the strip beside the
  Glance in this window, so they moved in over its edge. Choose a smaller size, or widen
  the window.
- **The buttons are still where Zen puts them:** another mod that moves the Glance buttons
  is on, or this mod is turned off in Sine Mods.

## Credits and licence

Inspired by [psu's Left Side Glance Buttons](https://github.com/psu/zen-mods).
[Mozilla Public License 2.0](LICENSE). [All mods in this collection](../README.md).

For developers: source layout, tests and screenshot capture are in
[development/glance-controls](https://github.com/YiftahCooper/Zen-Mods/tree/main/development/glance-controls).

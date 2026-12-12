# Glance Controls

Choose where the Glance's buttons sit (Glance is Zen's pop-up preview of a link), how big
they are, their order, and which ones show. The mod also adds a **Copy URL** button.
**Version 0.6.2.**

![A Glance with four round buttons on its left, centred halfway down: Close, Expand, Split and Copy URL](screenshots/left-centred.png)

Zen puts the Glance's buttons (Close, Expand into a tab, Split beside your tab) near the
top, on the side away from your tab sidebar, at one size. Every part of that is a setting
here.

## Features

### Side

**Side** puts the buttons on the left or right of the Glance:

- **Follow the Sidebar** (the default for new installs): the same side as your tab
  sidebar, close to where your pointer usually is. Move the sidebar and the buttons move
  with it. Zen itself does the opposite.
- **Left** or **Right**: always that side, wherever your tabs are.

If you used an earlier version, you keep the side you had. If you had ticked version
0.4.7's Follow the Sidebar box, you get Follow the Sidebar.

![The right part of a Glance with its buttons on the right, next to a tab sidebar on the right](screenshots/follow-sidebar.png)

### Height

**Height** is a slider from the top of the Glance to the bottom. The column of buttons
stays whole and keeps a small gap from the Glance's top and bottom edges.

### Size

**Size** is a slider from 25% to 300% of Zen's size (100%).

Large buttons always stay inside the window. Zen leaves only a narrow strip beside the
Glance, so in a narrow window large buttons move in over the Glance's edge rather than
reach over your tabs or past the window's edge, and keep the size you chose. In a window
too short for the whole column, the buttons get just small enough to fit.

![A 900-pixel-wide window: the tab sidebar on the left, then four very large buttons over the left edge of the Glance instead of over the tabs](screenshots/large-narrow.png)

### Order and hiding

Under **Buttons (Top to Bottom)**, untick a button to hide it, and use ↑ and ↓ to move it
up or down the column. Hidden buttons leave no gap. The order also applies to the
buttons available in Zen's Library. Here the buttons are on the right, lower down and
smaller, with Copy URL first and Split hidden.

![A Glance with three smaller buttons low on its right: Copy URL, Close, Expand](screenshots/right-compact.png)

### See it before you open a Glance

The settings draw your current browser window, scaled down, with the buttons where they will
sit, and below it the buttons themselves at their actual size, colours and order. While the
settings are open, the drawing changes as you move a slider, pick a side, reorder or hide a
button, move your sidebar, resize the window or switch a Space's colours. If no browser
window can be read (for example, the last one was closed), the drawing hides; the sliders
still work. It is measured against real Glances: each drawn button lands within about a
pixel of where Zen draws it.

### Copy URL

The chain-link button copies the address of the page in the Glance, including any link you
followed inside it. Its tooltip says **Copied** for a moment. The mod only touches the
clipboard when you click, and makes no network requests.

### Minimise (with Glance Bubbles)

[Glance Bubbles](../glance-bubbles/) adds a **Minimise** button to the column. With both
mods installed, it appears in the list as **Minimise (Glance Bubbles)**: move or hide it
like the others. It takes the same size as the other buttons. Hidden, a click beside the
Glance still minimises it (unless you turned that off in Glance Bubbles). When the buttons
are on the right, Glance Bubbles starts new bubbles at the left edge so they don't cover
the buttons.

## Settings

![Glance Controls settings: Side, Height and Size, a drawing of the window with the buttons at the top left of the Glance, the five buttons at actual size, then the list of buttons with up and down arrows](screenshots/settings.png)

Every change applies at once. If a change to Height or Size doesn't show, close and reopen
the window to apply it (a Sine bug can keep an older value in force).

| Setting | Default | What it does |
| --- | --- | --- |
| **Side** | Follow the Sidebar (new installs) | Follow the Sidebar, Left or Right. See [Side](#side). |
| **Height** | Top | Where the column sits, top to bottom. See [Height](#height). |
| **Size** | 100% (Zen's size) | 25% to 300%. See [Size](#size). |
| **Buttons (Top to Bottom)** | All shown: Close, Expand, Split, Copy URL, then Minimise | Untick to hide, ↑ and ↓ to reorder. Minimise is listed only with Glance Bubbles installed. See [Order and hiding](#order-and-hiding). |

Without Sine's JavaScript (see Limits), Height and Size are number boxes: Height from 0
(top) to 100 (bottom), Size from 0.25 to 3. Press Tab or click elsewhere to apply what you
typed.

## Limits and tips

- Turn off any other mod that moves the Glance buttons, such as Left Side Glance Buttons.
  Used the old Glance Button Position mod? Install this one from the URL below; your
  settings carry over.
- In compact mode, the floating tab sidebar covers whatever is at that edge of the window
  when it slides out: with Follow the Sidebar, the buttons too. They're back when it
  slides away.
- With Sine's **Enable installing JS from unofficial sources** off, side, height, size and
  hiding still work, but there's no Copy URL, no reordering and no drawing, the height is
  less exact, and large buttons shrink a little sooner in a short window. If you had
  ticked version 0.4.7's Follow the Sidebar box, it then shows in the settings under Side
  and wins over Side until you untick it.
- Zen has no official interface for mods, so a Zen update can change the Glance buttons.
  If a button stops moving or hiding after an update, check for a newer version.
- The icons use your Space's colour, adjusted to stand out against the circles.
  Tested on Zen 1.26b in light and dark themes and with settings at 200% zoom.
- Also tested on Zen 1.26b with the tab sidebar on the left and right, compact
  mode, a right-to-left layout (as in Hebrew or Arabic), split view, narrow and short
  windows, and with [Glance Bubbles](../glance-bubbles/).

## Credits and licence

Inspired by [psu's Left Side Glance Buttons](https://github.com/psu/zen-mods).
[Mozilla Public License 2.0](LICENSE). [All mods in this collection](../README.md).
Source layout, tests and screenshot scripts:
[development/glance-controls](https://github.com/YiftahCooper/Zen-Mods/tree/main/development/glance-controls).

## Install

In Sine, install from this folder URL:

```text
https://github.com/YiftahCooper/Zen-Mods/tree/main/glance-controls
```

Turn on Sine's **Enable installing JS from unofficial sources**. To change the buttons,
open **More settings → Sine Mods** and choose Glance Controls.
See [Installation](../README.md#installation) for help.

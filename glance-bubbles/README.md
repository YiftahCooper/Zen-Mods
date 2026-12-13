# Glance Bubbles

Put a Glance (Zen's pop-up preview of a link) aside without closing it. Click **Minimise**
and the Glance shrinks into a small round bubble at the edge of your tab, where the page
keeps loading. Click the bubble and the page is back as a Glance, just as you left it.
**Version 0.1.17.**

![A tab with two bubbles at the left edge of the page, next to the tab sidebar: a soup icon above, and a sun icon with a loading arc below](screenshots/bubbles.png)

## Features

### Minimise a Glance

Open a link in a Glance (by default, hold Shift and click it). Its buttons now include
**Minimise**, the two arrows pointing at a line, at the bottom of the column. Click it and
the Glance shrinks into a circle and lands as a bubble at the edge of the page.

![The right part of an open Glance and its button column: Close, Expand, Split, and Minimise at the bottom](screenshots/minimise-button.png)

A click on the dimmed tab around the Glance minimises it too. In Zen that click closes the
Glance; turn off **Click Beside a Glance to Minimise It** to get that back.

With **Animations** off, the Glance turns into its bubble at once instead of shrinking.
[Glance Controls](../glance-controls/) can move or hide the Minimise button.

### Read a bubble

A bubble shows the page's icon; point at it to see the page's title. While the page loads,
an arc spins around the bubble. The arc is a line edged in the opposite shade, so you can
see it on light, dark and grey pages alike, in any accent colour. When the page has loaded, the
bubble pulses twice (**Pulse When a Page Has Loaded**). With **Animations** off, the arc
stands still and there is no pulse.

**Bubble Size** sets how big bubbles are, from 28 to 80 pixels (44 by default). Here are
the same two bubbles at 28, 44 and 80:

| 28 px | 44 px (default) | 80 px |
| :---: | :---: | :---: |
| ![Two small bubbles](screenshots/size-28.png) | ![Two bubbles at the default size](screenshots/size-44.png) | ![Two large bubbles](screenshots/size-80.png) |

In the settings, a slider sets the size in steps of 2 pixels, and a preview shows a bubble
on a light page and on a dark page, at that size. The preview takes its colours and its
light or dark theme from your current browser window, and keeps up with them while the
settings are open: switch Zen's theme or a Space's colours, or zoom the settings page, and
it follows. If no browser window can be read (for example, the last one was closed), the
preview hides; the slider still works. Open bubbles change size as you drag the slider.

### Bring the page back

Click the bubble and the page opens again as a Glance over the same tab. A tab shows one
Glance at a time. If another Glance is open there, the two swap places. The new bubble
normally takes the spot you clicked. If the buttons are on the right and you click a
bubble on that side, the new bubble goes to the left.

### Move bubbles

Drag a bubble anywhere. When you let go, it moves to the nearer side of the page, left or
right, at the height you dropped it. Turn off **Snap Bubbles to the Side** and it stays
exactly where you drop it. Each bubble keeps its place, even after a restart.

New bubbles start near where you last dropped one, in the nearest free spot. When the
Glance's buttons are on the right (Zen puts them there when your tabs are on the left), new
bubbles start at the left edge instead, so they don't cover the buttons.

### Close a page

Point at a bubble and click the small × on its corner. The page closes straight away,
unless it would ask "Leave this page?" (a half-filled form, say): then it opens first so
you can answer.

![A bubble under the pointer, with a small × on its top-right corner](screenshots/bubble-close.png)

Right-click a bubble for **Open as Glance**, **Open as tab** or **Close page**.
**Open as tab** puts the page next to yours. From a folder, pinned tab or Essential,
it goes to the top of the regular tabs and stays unpinned.

![A bubble's right-click menu: Open as Glance, Open as tab, Close page](screenshots/right-click-menu.png)

With the keyboard: press Tab to reach a bubble, Enter or Space to bring the page back,
Delete or Backspace to close it.

### Bubbles stay with their tab

A Glance belongs to the tab you opened it from, and so do its bubbles. Switch to another
tab or Space (Zen's sets of tabs) and the bubbles hide; come back and they're there. A tab
can hold several bubbles.

Closing a tab closes its bubbles, just as it would close its Glance. A page that would ask
"Leave this page?" becomes a normal tab instead, so nothing you typed is lost. After a
restart, bubbles come back on their tab, and a page loads again when you open it.

## Settings

![Glance Bubbles settings: a Bubble Size slider above a preview of a bubble on a light and a dark page, then four checkboxes](screenshots/settings.png)

Every change applies at once.

| Setting | Default | What it does |
| --- | --- | --- |
| **Bubble Size** | 44 px | Bubble size, 28 to 80 pixels, with a live preview. See [Read a bubble](#read-a-bubble). |
| **Click Beside a Glance to Minimise It** | On | Off: a click beside the Glance closes it, as in Zen. See [Minimise a Glance](#minimise-a-glance). |
| **Snap Bubbles to the Side** | On | Off: a bubble stays where you drop it. See [Move bubbles](#move-bubbles). |
| **Animations** | On | Off: the Glance turns into its bubble at once and the loading arc stands still. Your system's "reduce motion" setting does the same. |
| **Pulse When a Page Has Loaded** | On | Off: no pulse. Shown only while Animations is on. |

## Limits and tips

- Bubbles float over pages and over an open Glance, but under Zen's sidebar and address
  bar. They hide while a page is full screen (a video, say).
- Bubbles can move aside temporarily if you shrink the window or move the Glance
  buttons. If you drag a bubble onto a button yourself, drag it away to use the button.
  In a crowded split pane, bubbles can move to a free spot along the top or bottom.
  If large bubbles still overlap, drag one aside or reduce **Bubble Size**.
- In split view, bubbles show on the side they belong to while that side is selected.
- You can't minimise a page that is using your camera, microphone or screen.
- Made for one window. If you move a tab to another window, its bubbles stay behind as
  normal tabs.
- A minimised page is a hidden tab: it uses as much memory as an open one.
- If a Zen update changes Glance in a way the mod doesn't expect, the mod switches itself
  off (no button, no bubbles) rather than break Glance. Check for a newer version.
- Turning the mod off turns every bubble into a regular tab about 3 seconds later.
  No page is lost.
- The icons use your Space's colour, adjusted to stand out against the circles.
  Tested on Zen 1.26b in light and dark themes and with settings at 200% zoom.
- Tested on Zen 1.26b (December 2026) with the sidebar on either side, Spaces,
  split view, light and dark themes, restarts, and with
  [Glance Controls](../glance-controls/).

## Licence

[Mozilla Public License 2.0](LICENSE). [All mods in this collection](../README.md).
Design notes and tests:
[development/glance-bubbles](https://github.com/YiftahCooper/Zen-Mods/tree/main/development/glance-bubbles).

## Install

In Sine, install from this folder URL:

```text
https://github.com/YiftahCooper/Zen-Mods/tree/main/glance-bubbles
```

Turn on Sine's **Enable installing JS from unofficial sources**. To change how
bubbles work, open **More settings → Sine Mods** and choose Glance Bubbles.
See [Installation](../README.md#installation) for help.

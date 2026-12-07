# Glance Bubbles

Glance Bubbles lets you put a Glance aside without closing it. One click shrinks the
Glance into a small round bubble at the edge of your tab, and the page keeps loading
there while you go on reading. Click the bubble when you're ready and the page comes back
as a Glance, just as you left it. Handy for links you want to read in a moment, or pages
that take a while to load.

![A tab with two bubbles on the right edge of the page: a soup icon above, and a sun icon with a loading arc below](screenshots/bubbles.png)

## What Glance is

Glance is Zen's link preview. Open a link with Glance (by default, hold Shift and click
it) and the page floats in a panel over the tab you were reading. Normally you can only
close it, expand it into a tab, or split it beside your tab. This mod adds a fourth
choice: **Minimise**. Glance itself is unchanged; it opens the same way and keeps its own
buttons.

## Install

Install it in [Sine](https://github.com/CosmoCreeper/Sine) from this folder URL:

```text
https://github.com/YiftahCooper/Zen-Mods/tree/main/glance-bubbles
```

The mod needs Sine's **Enable installing JS from unofficial sources** setting turned on.
Its settings open from the gear on its card in Sine Mods. In Zen 1.25 the **Mods** button
in Zen's Settings window opens a blank page; choose **More settings** there, then **Sine
Mods** in the list on the left.

## Using it

**Minimise a Glance.** Click **Minimise**, the bottom button beside the Glance (two
arrows pointing at a line). The Glance shrinks into a circle and lands as a bubble at the
edge of the page.

![The right part of an open Glance and its button column: Close, Expand, Split, and Minimise at the bottom](screenshots/minimise-button.png)

**Or click beside it.** A click on the dimmed tab around the Glance also minimises it.
(In Zen that click closes the Glance; a setting brings that back.)

**Read the bubble.** It shows the page's icon; point at it to see the page's title. While
the page loads, an arc in your theme's accent colour spins around it. When loading
finishes, the bubble pulses twice.

**Bring the page back.** Click the bubble and the page opens again as a Glance over the
same tab. If another Glance is already open there, the two swap places: the open one
becomes a bubble.

**Move bubbles.** Drag a bubble anywhere. When you let go it snaps to the nearest side
(left or right), at the height you dropped it. Each bubble keeps its own place, even
after a restart. New bubbles start where you last dropped one: below any bubbles already
there, or above them when there's no room below.

**Close a page.** Point at its bubble and click the small × on its corner. The page closes
straight away. Only a page that would ask "Leave this page?" (for example a half-filled
form) opens first, so you can answer it.

![A bubble under the pointer, with a small × on its top-right corner](screenshots/bubble-close.png)

**Right-click a bubble** for **Open as Glance**, **Open as tab** (the page becomes a
normal tab next to yours, and you switch to it) and **Close page**.

![A bubble's right-click menu: Open as Glance, Open as tab, Close page](screenshots/right-click-menu.png)

**Keyboard.** Press Tab to reach a bubble, then Enter or Space to bring the page back, or
Delete or Backspace to close it.

## Where bubbles belong

A Glance belongs to the tab you opened it from, and so do its bubbles. Switch to another
tab or Space and the bubbles hide; come back and they're there again. Each tab can hold
several bubbles.

Closing a tab closes its minimised pages, just as closing a tab closes its Glance. A page
that would ask "Leave this page?" becomes a normal tab instead, so nothing you typed is
lost.

After a restart, minimised pages come back as bubbles on their tab. Like any tab after a
restart, a page loads again when you open it.

## Settings

![Glance Bubbles settings in Sine: a size slider above a preview of a bubble on a light and a dark page, then four checkboxes](screenshots/settings.png)

Every change applies at once.

| Setting | Default | What it does |
| --- | --- | --- |
| **Bubble size** | 44 px | A slider from 28 to 80 pixels, with a preview of a bubble on a light and a dark page. Open bubbles change size as you drag. |
| **Click outside a Glance to minimise it instead of closing it** | On | Off: a click beside the Glance closes it, as in Zen. |
| **Snap bubbles to the nearest edge when you drop them** | On | Off: a bubble stays exactly where you drop it. |
| **Pulse a bubble when its page finishes loading** | On | Off: no pulse. |
| **Animate minimising and bubbles** | On | Off: the Glance turns into its bubble at once, the loading arc stands still, and bubbles don't pulse. Turn it off if minimising feels slow on your computer. |

If the slider can't be added (for example after a change to Sine's settings page), a
number box labelled **Bubble size (28 to 80 pixels)** appears instead and works the same
way. Your system's "reduce motion" setting has the same effect as turning animations off.

## Tips, limits and compatibility

- Tested on Zen 1.25.1b (December 2026): tab sidebar on either side, compact mode, Spaces,
  a Glance opened from a tab in split view, light and dark themes, restarts, and next to
  [Glance Controls](../glance-controls/), which sizes Minimise like its other buttons
  (Minimise always stays at the bottom).
- Bubbles float over pages and over an open Glance, so you can swap pages, but Zen's
  sidebar and address bar cover them. They hide while a page is full screen (for
  example a video).
- In a narrow window a bubble at the right edge can cover the Glance's buttons. Drag the
  bubble to the left edge; new bubbles then appear there.
- In split view, a bubble belongs to the half you opened it from and hides while the other
  half is selected.
- You can't minimise a page that is using your camera, microphone or screen.
- Made for one window. If you move a tab to another window, its minimised pages stay
  behind as normal tabs.
- A minimised page is a hidden tab: it uses as much memory as an open tab, and like any
  background tab its timers run a little slower.

## Troubleshooting

- **No Minimise button:** Sine's **Enable installing JS from unofficial sources** is off,
  or a Zen update changed Glance. When the mod can't find what it needs in Zen, it stays
  switched off (no button, no bubbles) rather than break Glance; check for a newer version.
- **A page I minimised is gone:** look at the tab you opened it from; bubbles only show
  on their own tab.
- **Clicking beside a Glance doesn't close it any more:** that's the mod; turn off **Click
  outside a Glance to minimise it** to get Zen's behaviour back.
- **Turning the mod off:** about 3 seconds later every minimised page becomes a normal tab
  next to the tab it came from. No page is lost.

## Licence

[Mozilla Public License 2.0](LICENSE). [All mods in this collection](../README.md).

Development notes and tests:
[development/glance-bubbles](https://github.com/YiftahCooper/Zen-Mods/tree/main/development/glance-bubbles).

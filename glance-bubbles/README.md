# Glance Bubbles

Glance is Zen's link preview: a page that floats over the tab you're reading. This mod
lets you **minimise** a Glance into a small round bubble, so you can go back to your tab
while the page keeps loading. Click the bubble to bring the page back as a Glance.

Glance itself is unchanged. It opens the same way and keeps its own buttons. The mod adds
one more button, **Minimise**, at the bottom of the Glance's button column.

![An open Glance with its round buttons down its left side; Minimise, two arrows pointing at a line, is the bottom one](screenshots/minimise-button.png)

Two minimised pages wait as bubbles on the right edge, each showing its page's icon. The
upper one has finished loading. The lower one is still loading, so a blue arc spins
around it:

![A page with two bubbles on its right edge: a loaded one above, and below it one with a blue loading arc](screenshots/bubbles.png)

Screenshots: a test copy of Zen 1.25b with simple test pages, with Glance Controls also
installed.

## Install

Install it in [Sine](https://github.com/CosmoCreeper/Sine) from this URL:

```text
https://github.com/YiftahCooper/Zen-Mods/tree/main/glance-bubbles
```

The mod needs Sine's **Enable installing JS from unofficial sources** setting turned on.

## Using it

- **Minimise:** in an open Glance, click **Minimise** (the bottom button: two arrows
  pointing at a line). The Glance shrinks into a circle and becomes a bubble at the edge of
  the page. The page keeps loading.
- **Click beside the Glance:** a click on the dimmed tab around the Glance also minimises
  it. Normally Zen would close the Glance; a setting brings that back.
- **The bubble** shows the page's icon. Point at it to see the page's title.
- **Loading:** a blue ring spins around the bubble while the page loads. When it finishes,
  the bubble pulses twice.
- **Bring it back:** click the bubble. The page opens again as a Glance over the same tab.
  If another Glance is already open on that tab, the two swap: the open one becomes a
  bubble. If Zen can't open a Glance (for example when the sidebar is fully hidden), the
  page opens as a normal tab instead.
- **Move a bubble:** drag it. Each bubble moves on its own and snaps to the left or right
  edge, at the height you dropped it. It keeps its place, even after a restart.
- **Where new bubbles appear:** the first one on the right edge, near the top. After you
  drag one, new bubbles appear where you last dropped one, just below any bubble already
  there.
- **Close a page:** point at the bubble and click the small × on its corner. The page
  closes straight away. Only a page that would ask "Leave this page?" (for example a form
  you started filling in) opens first, so you can answer it.

  ![The right edge of a page with two bubbles; the upper one is under the pointer and shows a small × on its top-right corner](screenshots/bubble-close.png)

- **Right-click a bubble** for a menu: **Open as Glance**, **Open as tab** (the page
  becomes a normal tab next to yours, and you switch to it) and **Close page**.

  ![A bubble's right-click menu with three items: Open as Glance, Open as tab, Close page](screenshots/right-click-menu.png)

- **Keyboard:** press Tab to reach a bubble, then Enter or Space to bring it back, or
  Delete or Backspace to close it.

Bubbles are drawn under Zen's sidebar and address bar, and hide while a page is full
screen (for example a video).

## Where bubbles belong

A Glance belongs to the tab you opened it from, and so do its bubbles. Switch to another
tab and its bubbles hide. Come back and they're there again.

Closing a tab closes its minimised pages, just as closing a tab closes its Glance. A page
that would ask "Leave this page?" becomes a normal tab instead, so nothing you typed is
lost.

After a restart, minimised pages come back as bubbles on their tab. A page loads again
when you open it, like any tab after a restart.

## Settings

![The Glance Bubbles settings: a size slider above a preview of a bubble on a light and a dark page](screenshots/settings.png)

| Setting | Default | What it does |
| --- | --- | --- |
| **Bubble size** | 44 px | A slider from 28 to 80 pixels, with a preview of a bubble on a light and a dark page. Open bubbles change size as you drag it. |
| **Click outside a Glance to minimise it instead of closing it** | On | Off: a click beside the Glance closes it, as Zen normally does. |
| **Snap bubbles to the nearest edge when you drop them** | On | Off: a bubble stays exactly where you drop it. |
| **Pulse a bubble when its page finishes loading** | On | Off: no pulse. |
| **Animate minimising and bubbles** | On | Off: the Glance turns into its bubble at once, the loading ring stands still instead of spinning, and bubbles don't pulse. Turn it off if minimising feels slow on your computer. |

If the slider can't be added (for example after a change to Sine's settings page), a
number box labelled **Bubble size (28 to 80 pixels)** appears instead and works the same
way.

Your system's "reduce motion" setting has the same effect as turning animations off.

## Turning it off

Disable or remove the mod, and after about 3 seconds every minimised page becomes a
normal tab next to the tab it came from. No page is lost.

## How it works

A minimised page is an ordinary tab that Zen keeps hidden, so it loads like any
background tab. Like any background tab, its timers run a little slower while hidden. The
mod records which tab each page belongs to in Zen's saved session, which is how bubbles
survive a restart.

Zen has no official interface for mods, so this mod uses Zen's Glance internals. If a Zen
update changes them, the mod stays switched off (no button, no bubbles) instead of
breaking Glance.

Works alongside [Glance Controls](../glance-controls/): Minimise sits below its buttons, at
the same size.

## Known limits

- Tested on Zen 1.25b only. Not yet tested: a source tab that is in Essentials, in split
  view or pinned in a folder; compact mode; dark themes.
- You can't minimise a page that is using your camera, microphone or screen (Firefox never
  hides such a tab).
- Made for one window. If you move a tab to another window, its minimised pages stay
  behind as normal tabs.
- Each minimised page uses as much memory as an open tab.
- Bubbles stay clickable over an open Glance, so you can swap pages. In a narrow window a
  bubble at the edge can cover the Glance's buttons; drag it aside.

## License

[Mozilla Public License 2.0](LICENSE).

Development notes and tests:
[development/glance-bubbles](https://github.com/YiftahCooper/Zen-Mods/tree/main/development/glance-bubbles).

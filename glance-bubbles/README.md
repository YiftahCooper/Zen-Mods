# Glance Bubbles

Minimise a Glance into a small round bubble and keep reading the page you opened it from.
The minimised page keeps loading. Click the bubble to bring it back as a normal Glance.

Glance itself is unchanged: it opens the same way and keeps its Close, Expand and Split
buttons. This mod adds one more button, **Minimise**, at the bottom of that column.

![A Glance with the Minimise button at the bottom of its button column](screenshots/minimise-button.png)

Two minimised pages as bubbles on the right. The lower one is still loading; the upper
one is selected with the keyboard, showing its close button:

![Two bubbles on the right edge of the page, one with a loading ring](screenshots/bubbles.png)

Captured in a test copy of Zen 1.25b with simple test pages, next to Glance Controls.

## Install

With [Sine](https://github.com/CosmoCreeper/Sine) installed, paste this URL into
**Settings → Sine Mods → Install from GitHub**:

```text
https://github.com/YiftahCooper/Zen-Mods/tree/main/glance-bubbles
```

Allow JavaScript mods in Sine and restart Zen once after installing.

## Using it

- **Minimise:** in an open Glance, press the Minimise button (two arrows pointing
  at a line). The Glance shrinks and rounds into a circle that becomes the bubble on the
  page's edge, and the page keeps loading. Clicking beside the Glance, on the dimmed tab
  behind it, does the same (Zen would close it; there's a setting to keep Zen's way).
- **Loading:** a ring spins around the bubble while the page loads. When it finishes, the
  bubble pulses twice.
- **Bring it back:** click the bubble. The page opens again as a Glance over the same tab.
  If another Glance is open on that tab, the two swap: the open one becomes a bubble.
- **Move a bubble:** drag it. Each bubble moves on its own and snaps to the nearest side.
  Each one remembers its place, even after a restart. A new bubble appears where you last
  dropped one, below any bubble already there.
- **Close a page:** point at the bubble and click the small × on its corner, or right-click
  the bubble. It
  closes straight away. Only a page that would ask "Leave this page?" (for example a form
  you started filling in) opens again first, so you can answer it.
- **Right-click menu:** Open as Glance, Open as tab, Close page.
- **Keyboard:** Tab to a bubble, then Enter to bring it back, or Delete to close it.

## Where bubbles belong

A Glance belongs to the tab you opened it from, and so do its bubbles. Switch to another
tab and its bubbles hide; come back and they're there again. Closing a tab closes its
minimised pages, just as closing a tab closes its Glance. A page that would ask "Leave this
page?" becomes a normal tab instead, so nothing you typed is lost.

After a restart, minimised pages come back as bubbles on their tab. They reload when you
open them, like any tab after a restart.

## Settings

Open **Glance Bubbles → Configure** in Sine.

| Setting | What it does |
| --- | --- |
| **Bubble size** | A slider from 28 to 80 pixels (44 by default), with a preview of a bubble on a light and a dark page. Open bubbles change size as you drag it. |
| **Click outside a Glance to minimise it instead of closing it** | On by default. Off: a click outside the Glance closes it, as Zen normally does. |
| **Snap bubbles to the nearest edge when you drop them** | On by default. Off: bubbles stay exactly where you drop them. |
| **Pulse a bubble when its page finishes loading** | On by default. |
| **Animate minimising and bubbles** | On by default. Turn it off if minimising feels slow on your computer: the Glance then turns into its bubble at once, and bubbles don't spin, pulse or fade. |

![The Glance Bubbles settings: a size slider above a preview of a bubble on a light and a dark page](screenshots/settings.png)

If Sine's settings page changes in a future version and the slider can't be added, a plain
number box (28 to 80) appears in its place and works the same way.

The system's "reduce motion" setting has the same effect as turning animations off.

## Turning it off

Disabling or removing the mod turns every minimised page back into a normal tab next to
the tab it came from, after about 3 seconds. No page is lost.

## How it works

A minimised page is an ordinary tab that Zen keeps hidden, so it loads as any background
tab does. Like any background tab, its timers run a little slower while hidden. The mod
remembers which tab each page belongs to in Zen's saved session, which is how bubbles
survive a restart.

Zen has no official mod interface, so this mod uses Zen's Glance internals. It checks
for them when Zen starts and stays inactive if a Zen update changes them.

Works alongside [Glance Controls](../glance-controls/): Minimise sits below its buttons
at the same size.

## Known limits

- Tested on Zen 1.25b. Essentials and split view as the source tab are not yet tested.
- A page that is using your camera, microphone or screen can't be minimised (Firefox
  never hides such a tab).
- Made for one window. Moving a tab to another window turns its minimised pages into
  normal tabs.
- Minimised pages use as much memory as the same number of open tabs.
- Bubbles stay clickable over an open Glance, so you can swap pages. In a narrow window
  (content area under about 1,000 pixels wide) a bubble at the edge can sit over the
  Glance's buttons; drag it aside.

## License

MIT. See [LICENSE](LICENSE).

Development notes and tests:
[development/glance-bubbles](https://github.com/YiftahCooper/Zen-Mods/tree/main/development/glance-bubbles).

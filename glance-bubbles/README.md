# Glance Bubbles

Put a Glance (Zen's preview of a link) aside in a small bubble while it loads.
For example, open one recipe from a list, minimise it, then do the same with
another. Click either bubble to read the recipe again without losing your place.

![Two bubbles beside a page, one with a soup icon and one still loading](screenshots/bubbles.png)

## Put a preview aside

1. **Shift-click a link** to open a Glance with Zen's default shortcut.
2. Click **Minimise**, the two arrows pointing at a line at the bottom of the buttons.
   The preview shrinks into a bubble at the edge of the page.
3. Click the bubble to bring the preview back. If another Glance is open on that tab,
   the two swap places.

![The Minimise button below Close, Expand and Split on a Glance](screenshots/minimise-button.png)

**Clicking beside a Glance now minimises it.** To make this close it as usual,
go to **Clicking and Dragging** and turn off **Click Beside a Glance to Minimise It**.
You can always use the Glance's **Close** button to close it.

Point at a bubble to see the page title. A spinning arc means the page is loading.
The bubble pulses twice when the page is ready. You can turn off the pulse under
**Motion**.

## Load links in the background

Use **Open New Glances** to choose what happens when you Shift-click a web link
in the current tab.

- **Expanded** (default) opens the preview right away. Click **Minimise** to put it aside.
- **Replace Last Bubble** loads the link in a bubble and closes the most recent
  bubble on this tab, even if you minimised it yourself. Earlier bubbles stay.
  If there's no bubble yet, you get your first one.
- **Stack Bubbles** adds a bubble for every link. For example, Shift-click three
  recipes to let all three load while you keep reading the list.

Changing the setting leaves existing bubbles alone. Replace Last Bubble keeps a
page that would ask you to confirm leaving. Clicking a bubble always opens its preview.

## Move a bubble

Drag a bubble to the height you want. It snaps to the nearer side of the page.
Turn off **Snap Bubbles to the Side** to leave it where you drop it.

New bubbles look for a free spot near the last one you moved. When you minimise a preview,
the bubble starts on the left if it would otherwise cover the buttons on the right.
[Glance Controls](../glance-controls/) lets you move, resize or hide the Minimise button.

In split view (two pages side by side), select the page where you opened the Glance
to see its bubbles.
In a crowded pane, bubbles may move along the top or bottom to fit. If they still
overlap or cover a button, drag one aside or reduce **Bubble Size**.

## Keep a page or close it

Right-click a bubble and choose **Open as Glance**, **Open as tab** or **Close page**.
Choose **Open as tab** to keep a page when you close the tab you started from.
The page opens next to your tab. From a folder, pinned tab or Essential (a shortcut
at the top of the sidebar), it opens at the top of the regular tabs and stays unpinned.

![A bubble's right-click menu with the three page actions](screenshots/right-click-menu.png)

To close a page directly, point at its bubble and click the small **×**. If the page
would ask whether you want to leave, it opens first so you can answer.

![The close button on the top-right corner of a bubble](screenshots/bubble-close.png)

Press Tab to reach a bubble with the keyboard. Press Enter or Space to open it,
or Delete or Backspace to close it.

## Where your bubbles go

- Each tab keeps its own bubbles. Switch tabs or Spaces (Zen's separate groups of
  tabs) and you'll see them again when you return.
- **Closing the original tab closes its bubbles.** A page that would ask you to
  confirm leaving becomes a regular tab instead.
- When Zen restores your tabs after a restart, the bubbles return to their saved
  positions. Each page loads again when you open it. For bubbles saved before
  version 0.1.18, the mod uses tab order to decide which one came last.
- Move the original tab to another window and its bubbles become regular tabs in
  the old window. Turning the mod off also turns bubbles into regular tabs after
  about three seconds.

## Settings

Open **More settings → Sine Mods** and click the gear on the Glance Bubbles card.
Changes take effect straight away.

![Open New Glances set to Expanded, a size preview, and settings for clicking, dragging and motion](screenshots/settings.png)

| Setting | Default | What you can change |
| --- | --- | --- |
| **Open New Glances** | Expanded | [Show previews or load links in bubbles](#load-links-in-the-background). |
| **Bubble Size** | 44 px | Drag the slider from 28 to 80 pixels in steps of 2. Open bubbles resize as you drag. |
| **Click Beside a Glance to Minimise It** | On | Turn off to close the preview when you click the dimmed page around it. |
| **Snap Bubbles to the Side** | On | Turn off to leave bubbles anywhere on the page. |
| **Animations** | On | Turn off for an instant change to a bubble, a still loading arc and no pulse. Your system's reduced motion setting does the same. |
| **Pulse When a Page Has Loaded** | On | Turn off to skip the two pulses. This setting appears only when Animations is on. |

The preview shows your chosen size on light and dark pages. It follows your browser
colours. The Minimise icon uses your Space's colour, adjusted to stand out against
the button circle. If you close the last browser window, the slider still works.

| 28 px | 44 px (default) | 80 px |
| :---: | :---: | :---: |
| ![Two small bubbles](screenshots/size-28.png) | ![Two bubbles at the default size](screenshots/size-44.png) | ![Two large bubbles](screenshots/size-80.png) |

## Limits

- A bubble keeps a hidden tab open, so it can use as much memory as an ordinary tab.
- A Glance using your camera, microphone or screen can't be minimised. Clicking
  beside it can still close it.
- Bubbles float over pages and open Glances, under Zen's sidebar and address bar.
  They hide while a page is full screen.
- If Zen can't reopen a bubble as a Glance, the page can open in a regular tab.
  If the Minimise button disappears after a Zen update, check for a mod update.

Glance Bubbles 0.1.18 was tested with Sine on Zen 1.27.1b for Linux, including with
Glance Controls, split view, both sidebar positions, light and dark themes and
restored tabs.

## Install

Use this folder URL in [Sine](../README.md#installation) with **Enable installing
JS from unofficial sources** turned on.

```text
https://github.com/YiftahCooper/Zen-Mods/tree/main/glance-bubbles
```

## Licence

[Mozilla Public License 2.0](LICENSE) · [All mods](../README.md) · [Developer notes](../development/glance-bubbles/)

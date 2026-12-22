# Glance Controls

Move, resize, reorder or hide the buttons beside a Glance (Zen's preview of a link
over the page you're reading). Glance Controls also adds **Copy URL**.

By default, **Shift-click a link** to open a Glance. Zen puts the buttons near the
top, across the page from your tabs. Glance Controls brings them to the same side
as your tabs.

For example, if your tabs are on the left, set **Height** to **Middle** to put the
buttons halfway down the left edge.

![Four buttons halfway down the left edge of a Glance, beside the tab sidebar](screenshots/left-centred.png)

## What the buttons do

All the buttons are visible by default, in this order.

- **Close** dismisses the preview and leaves you on the original page.
- **Expand** opens the preview as a tab.
- **Split** shows both pages side by side.
- **Copy URL** copies the address of the page you're looking at in the Glance. Follow
  a link inside the preview and you'll get the new address. Click the chain icon and
  **Copied** appears briefly. The mod only writes to the clipboard when you click it
  and makes no network requests.
- **Minimise** appears if you also use [Glance Bubbles](../glance-bubbles/). It puts the
  page aside in a small circle you can click to bring it back.

## Settings

Open **More settings → Sine Mods** and click the gear on the Glance Controls card.
The small drawing shows where the buttons will sit in your window. The row below shows
their actual size, order and colours. The preview updates as you change settings, resize
the window or change the colours of a Space (one of Zen's separate sets of tabs).
The icons use your Space's colour, adjusted to stand out against the button circles.
If you close the last browser window, you can still use the sliders without the preview.

![Settings with a window preview, actual-size buttons and arrows for moving each button](screenshots/settings.png)

### Position and Size

**Side** starts at **Follow the Sidebar** for new installs. Move your tab sidebar
to the right and the buttons follow it. Choose **Left** or **Right** to keep them
on one side even when you move your tabs. Existing installs keep their previous choice.

![Glance buttons on the right next to a right-hand tab sidebar](screenshots/follow-sidebar.png)

- **Height** starts at **Top**. Drag towards **Bottom** to lower the whole column.
  At **Middle**, the visible buttons are centred as a group.
- **Size** starts at **100%**, Zen's usual size. The slider goes from 25% to 300%.
  Try 150% if the buttons are hard to click.

In a narrow window, large buttons can overlap the edge of the preview to keep your
tabs clear. In a short window they shrink just enough to fit.

![Large buttons overlapping the edge of a Glance in a narrow window, leaving the tabs clear](screenshots/large-narrow.png)

### Buttons (Top to Bottom)

Use **↑** and **↓** to move a button. Untick it to hide it without leaving a gap.
For example, if you often share links, move **Copy URL** to the top. Here **Split**
is hidden and the buttons are smaller and lower on the right.

![Three buttons low on the right, with Copy URL above Close and Expand](screenshots/right-compact.png)

Your order and height also apply to the buttons available in Zen's Library.

With Glance Bubbles installed, **Minimise (Glance Bubbles)** starts last and uses
the same size as the other buttons. If you hide it, you can still click beside a
Glance to minimise it unless you've turned that option off in Glance Bubbles.
When the buttons are on the right, new bubbles start on the left to keep them clear.

## Tips and limits

- In compact mode, the floating sidebar can cover the buttons. Move the pointer away
  from the sidebar to let it slide back.
- Changes normally take effect straight away. If **Height** or **Size** stays at the
  old value, close and reopen the browser window.
- Turn off other mods that move these buttons, such as Left Side Glance Buttons.
  If you used **Glance Button Position**, install Glance Controls from the address
  below. Your settings carry over.
- Without JavaScript, you can still choose a side, hide buttons and enter numbers
  for **Height** (0 to 100) and **Size** (0.25 to 3, where 1 is Zen's size).
  Press Tab to apply. Positioning is less precise and large buttons may shrink sooner.
  Copy URL, reordering and the preview need JavaScript. If **Follow the Sidebar
  (Old Setting)** appears, untick it to use **Side**.

Glance Controls 0.6.3 was tested with Sine on Zen 1.27.1b for Linux, including with
Glance Bubbles, split view, compact mode, right-to-left layouts and both light and
dark themes. If a Zen update changes the buttons, check for a mod update.

## Install

Use this folder URL in [Sine](../README.md#installation) with **Enable installing
JS from unofficial sources** turned on.

```text
https://github.com/YiftahCooper/Zen-Mods/tree/main/glance-controls
```

## Credits and licence

Inspired by [psu's Left Side Glance Buttons](https://github.com/psu/zen-mods).
[Mozilla Public License 2.0](LICENSE) · [All mods](../README.md) · [Developer notes](../development/glance-controls/)

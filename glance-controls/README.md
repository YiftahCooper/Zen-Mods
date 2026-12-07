# Glance Controls

Put Zen's Glance buttons where you want them. Choose their side, height, size and order, and hide the ones you don't use. An extra **Copy URL** button (a chain link) copies the address of the page in Glance.

## In use

All four buttons on the left, centred at 50%, at their normal size:

![Glance Controls on the left with all four buttons centred vertically](screenshots/left-centred.png)

On the right at 70%, with size set to 0.8, Copy URL moved to the top and Split hidden:

![Glance Controls lower on the right, with smaller buttons and Copy URL first](screenshots/right-compact.png)

With **Follow the Sidebar** on and the tab sidebar on the right, the buttons sit on the right, next to your tabs:

![Glance buttons on the right, beside a right-hand tab sidebar](screenshots/follow-sidebar.png)

## Install

You need [Sine](https://github.com/CosmoCreeper/Sine), the mod manager for Zen ([how to install a mod](../README.md#installation)). Paste this URL into Sine's install box and click **Install**:

```text
https://github.com/YiftahCooper/Zen-Mods/tree/main/glance-controls
```

This mod runs JavaScript, so Sine's **Enable installing JS from unofficial sources** setting must be on.

Turn off any other mod that moves the Glance buttons, such as **Left Side Glance Buttons**.

Used the old **Glance Button Position** mod? Install from the URL above. Your settings carry over.

## Settings

Changes apply straight away.

| Setting | What it does |
| --- | --- |
| **Button Side** | Left (the default) or right. |
| **Follow the Sidebar** | Puts the buttons on the same side as your tab sidebar, and moves them when you move the sidebar. When it's on, Button Side is ignored. Off by default. |
| **Vertical Position (%)** | Any number from 0 to 100: 0 is the top (the default), 50 the middle, 100 the bottom. Decimals work, such as `37.5`. Don't type `%`. |
| **Button Size Multiplier** | `1` is normal size, `0.7` is 30% smaller, `1.2` is 20% larger. Allowed range: 0.25 to 3. |
| **Buttons (Top to Bottom)** | Use ↑ and ↓ to change the order of Close, Expand, Split and Copy URL. Untick a button to hide it. |

The buttons stay together in one column, centred at the height you chose, and hidden buttons leave no gap. In a number field, press Tab or click elsewhere to apply what you typed.

**Copy URL** copies the address of the page shown in Glance, even if you clicked links inside it. Its tooltip changes to **Copied** when it worked. The mod makes no network requests.

Without this mod, Zen puts these buttons on the side away from your tab sidebar. This mod's default is the left side; turn on Follow the Sidebar to keep them beside your tabs.

## If something looks wrong

- **Buttons don't fit:** very large buttons may not fit a small Glance. Make them smaller or hide some.
- **Enable installing JS from unofficial sources is off:** side, size, height and hiding still work, but Copy URL and reordering don't, and the height is less exact.

Inspired by [psu's Left Side Glance Buttons](https://github.com/psu/zen-mods). [Mozilla Public License 2.0](LICENSE). [All mods](../README.md).

For developers: source layout, tests and screenshot capture are in [Developing Glance Controls](../development/glance-controls/README.md).

# Define Word

Select an English or Hebrew word on a page and press **Ctrl+Alt+D**. A popup (small window)
opens beside the word with definitions from an online dictionary. You can keep reading
without leaving the page.

![The word “resilient” selected on a page, with two Wiktionary meanings and an example below it](screenshots/popup-english.png)

## Look up a word or phrase

You can also right-click the selection and choose **Define “…”**. Look for the book
icon just below Zen's search command.

![The right-click menu with Define “resilient” below Search Google](screenshots/context-menu.png)

Select up to 100 characters, even across lines. For example, select **give up** to
look up the phrase as a whole. You can select text inside a text box too. Password
fields are excluded.

## Try another word or dictionary

- **Search again.** The word is already selected in the search box. Type over it and
  press Enter or click **Search**. To use a suggestion, click it or use ↑ and ↓,
  then press Enter.
- **Compare definitions.** Choose another dictionary at the top. Define Word looks up
  the same word again and **remembers your choice for that language**. It never
  switches dictionaries on its own when a search fails.
- **Read more.** Select and copy text in the popup, or click **View dictionary entry**
  when available to open the full entry in a new tab.

Define Word recognises the language from the letters. Use one language at a time.
Hebrew definitions read from right to left. If a word with a prefix or plural ending
has no entry, try the base word. For example, try בית for הבית.

![The Academy of the Hebrew Language entry for שולחן, with related words and two meanings](screenshots/popup-hebrew.png)

### Dictionaries

You can start with either language without creating an account. Only Merriam-Webster
requires an API key (a personal code from the dictionary).

| Language | Dictionary | Good to know |
| --- | --- | --- |
| English | **Wiktionary** (default) | Includes spelling suggestions. The popup credits Wiktionary under its CC BY-SA licence. |
| English | Free Dictionary API | A free community service that can be slow or unavailable. |
| English | Merriam-Webster Collegiate | Needs its own key. Free keys have a daily limit and are for non-commercial use ([terms](https://dictionaryapi.com/info/terms-of-service)). |
| English | Merriam-Webster Learner's | For people learning English. Needs a separate key under the same terms. |
| Hebrew | **האקדמיה ללשון העברית** (default) | The Academy of the Hebrew Language's dictionary (מילון ההווה). The mod uses the website's search, which has no published terms for this use. |
| Hebrew | מילוג (Milog) | [Milog's terms](https://milog.co.il/ראשי/a/תנאי_השימוש_של_מילוג) require written permission to copy or reorganise its entries. |
| Hebrew | ויקימילון (Hebrew Wiktionary) | The popup credits Wiktionary under its CC BY-SA licence. |

For Merriam-Webster, [register for a key](https://dictionaryapi.com/register/index)
for each dictionary you want and verify your email. Paste the code into the matching
box under **Merriam-Webster API Keys** in settings, then click outside the box to save.
Merriam-Webster receives a request only when you run a search, so typing alone doesn't
use your daily allowance.

## Move, resize or close the popup

Drag the top bar to move the popup if it covers part of a long selection. Drag an
edge or corner to resize it. Zen remembers the size. Double-click an edge or corner
to go back to automatic sizing.

With the keyboard, press Tab to reach the top bar to move the popup or the bottom-right
corner to resize it. Use the arrow keys, holding Shift for larger steps. Press Home
on the resize handle to reset the size.

Click **×** or press Escape to close. In the search box, Escape dismisses suggestions
first. Press it again to close. Switching tabs or leaving the page also closes the popup.

## Settings

Open **More settings → Sine Mods** and click the gear on the Define Word card.

| Setting | Default | What you can change |
| --- | --- | --- |
| **Default English Dictionary** | Wiktionary | Choose which [dictionary](#dictionaries) opens for English. |
| **Default Hebrew Dictionary** | האקדמיה ללשון העברית | Choose which opens for Hebrew. |
| **Show the Book Icon in the Right-Click Menu** | On | Turn off to hide the book while keeping the Define command. |
| **Popup Text Size** | 14 px | Drag from 10 to 32 pixels in half-pixel steps. The sample changes as you drag. Release to save. |
| **Keyboard Shortcut** | Ctrl+Alt+D | Choose **Record new shortcut**, **Turn off** or **Reset to Ctrl+Alt+D**. The right-click command works even with the shortcut off. |
| **Merriam-Webster API Keys** | Empty | Use the eye button to check a key. Clear its box and click outside to remove it. |

![Define Word settings with dictionary choices, a sample at 14 px, shortcut controls and two empty key boxes](screenshots/settings.png)

To record a shortcut, hold Ctrl, Alt or Meta and press a letter, number or F1–F12.
You can include Shift. The shortcut saves at once. Escape cancels recording.
If Zen already uses those keys, you'll see which command has them and keep your old
shortcut.

Under **Menu and Popup**, **Popup Text Size** changes the definitions, headings
and buttons. In a narrow popup, the dictionary list can move to its own line and
use smaller text to fit the names.

## Privacy

- The mod sends the selected word or phrase to your chosen dictionary. It leaves
  out your cookies, the page address and the surrounding text. The dictionary can
  see your IP address and keeps records under its own privacy policy.
- **Suggestions can send text as you type.** Both Wiktionaries and the Academy
  receive partial words when selected. English Wiktionary also checks that its
  suggestions are English. Hebrew Wiktionary may try a word again without an initial ה.
- Requests to Wiktionary and Milog identify Define Word. The mod keeps no search
  history and sends no usage reports. Zen may temporarily store answers from
  dictionaries that don't require a key.
- Zen stores keys in its saved passwords. Each key goes only to Merriam-Webster
  in the request address. **Removing the mod leaves your keys saved.** Clear the
  boxes first if you want to delete them.
- If you used Lexicala, the Academy replaces it as your Hebrew dictionary. Define
  Word removes the old Lexicala key when Zen's saved passwords are unlocked.

## If a lookup fails

- **No definition or suggestions.** Try a shorter phrase, a different spelling or
  another dictionary. Dictionaries vary in what they cover.
- **Slow or unavailable dictionary.** After ten seconds, press Enter to retry.
  If the site reports a request limit or refuses the request, wait or switch dictionaries.
- **Missing or rejected key.** Check that the key matches the dictionary and that
  your subscription is active. If Zen says the password store is locked, enter
  your Primary Password when asked and try again.
- **Shortcut does nothing.** Select the word again. Try the right-click command
  and check **Keyboard Shortcut** for a conflict with another command.

Define Word 0.4.5 was tested with Sine on Zen 1.27.1b for Linux, including with
[Context Menu Editor](../context-menu-editor/). Merriam-Webster lookups with real
keys haven't been tested.

## Install

Use this folder URL in [Sine](../README.md#installation) with **Enable installing
JS from unofficial sources** turned on.

```text
https://github.com/YiftahCooper/Zen-Mods/tree/main/define-word
```

## Credits and licence

Definitions come from Wiktionary, Free Dictionary API, the Academy of the Hebrew
Language (Milon HaHoveh), Milog and Merriam-Webster. Dictionary content and trademarks
remain their owners'. [Merriam-Webster attribution](assets/README.md) ·
[Mozilla Public License 2.0](LICENSE) · [Developer notes](../development/define-word/)

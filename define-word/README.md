# Define Word

Select an English or Hebrew word on any page and press **Ctrl+Alt+D**. A small popup
opens next to the word with its meanings from an online dictionary, so you don't have to
leave the page to look it up.

![A page with the word "resilient" selected and the Define Word popup open below it: a dictionary list set to Wiktionary, a search box with the word, suggested related words, and two numbered meanings with an example sentence.](screenshots/popup-english.png)

## Features

### Look up a selected word

Select a word, then either press **Ctrl+Alt+D** or right-click it and choose
**Define "…"**, which sits just below the "Search … for" row. It also works for a word
selected inside a text box, but never in a password box. You can also select a
short phrase (up to 100 characters). If it spans two lines, the words stay
separate.

![The right-click menu on the selected word "resilient". Define "resilient", with an open-book icon, sits just below Search Google for "resilient".](screenshots/context-menu.png)

- **Keyboard Shortcut** in the settings changes the keys (Ctrl+Alt+D by default) or turns
  them off. If Zen already uses the keys you press, the settings say which command has
  them and keep your old shortcut.
- **Show the Book Icon in the Right-Click Menu** (on by default) shows or hides the
  open-book icon on the Define row.

### The popup

The popup selects the word in the search box. Type a new word and press Enter to
look it up. The mod detects English or Hebrew from the letters. If matching entries
or other spellings appear below, click one or use the arrow keys and press Enter.

The list at the top switches to another dictionary for the same word. Whatever you choose
there also becomes your default for that language. **View dictionary entry** opens the
full entry on the dictionary's website in a new tab.

Drag the top bar to move the popup, and any edge or corner to resize it. Zen remembers the
size. With the keyboard, focus the top bar or a corner and use the arrow keys (Shift for
bigger steps). If a long selection leaves too little room, the popup can cover part
of it. You can select and copy text in the popup.

Press Escape or click **×** to close it. In the search box, Escape dismisses a list
of matches first. Press Escape again to close. Switching tabs or leaving the page
also closes the popup.

**Popup Text Size** in the settings sets the size of the popup's text, from 10 to 32 px
in half-pixel steps (14 by default). Headings and buttons grow with it. When space is
tight, the dictionary list moves to its own line and uses smaller text so the full
names fit. The settings show a sample as you drag the slider.

### English and Hebrew

Hebrew words are shown right to left, in a Hebrew dictionary.

![The popup for the Hebrew word שולחן, written right to left, showing the Hebrew Academy's entry with its pointed spelling, two meanings and related entries as buttons.](screenshots/popup-hebrew.png)

Dictionaries differ in what they cover, especially for Hebrew words with a prefix or a
plural ending (הבית, שושנים). When a word has no entry, the popup may suggest
similar words. Try the base form, or another dictionary from the list. A failed lookup
never switches dictionary on its own.

### Dictionaries

**Default English Dictionary** and **Default Hebrew Dictionary** in the settings choose
which one is asked first.

| Language | Dictionary | Key? | Terms |
| --- | --- | --- | --- |
| English | Wiktionary (default) | No | Free content (CC BY-SA); the popup credits it. |
| English | Free Dictionary API | No | A free community service; it can be slow or down. |
| English | Merriam-Webster Collegiate | Yes, your own | Free keys are for non-commercial use, with a daily limit ([terms](https://dictionaryapi.com/info/terms-of-service)). |
| English | Merriam-Webster Learner's | Yes, a second one | Same as Collegiate. |
| Hebrew | האקדמיה ללשון העברית, the Academy of the Hebrew Language (default) | No | Uses the search behind the Academy website's dictionary (מילון ההווה). The Academy publishes no terms for this kind of use. |
| Hebrew | מילוג (Milog) | No | Its [terms](https://milog.co.il/ראשי/a/תנאי_השימוש_של_מילוג) forbid copying or reorganising its content without written permission. |
| Hebrew | ויקימילון (Hebrew Wiktionary) | No | Free content (CC BY-SA); the popup credits it. |

To use Merriam-Webster, [register for API keys](https://dictionaryapi.com/register/index)
(an API key is a password-like code that lets a program use the service), ask for both
the Collegiate and the Learner's dictionary, and verify your email. Paste each key into
its box under **Merriam-Webster API Keys** in the settings, then choose that dictionary.
Merriam-Webster is asked only when you look a word up, never while you type, so typing
doesn't use up your daily limit.

## Settings

![The Define Word settings: the two default dictionaries, the book-icon checkbox, the Popup Text Size slider with a sample definition drawn at 14 px, the keyboard shortcut Ctrl+Alt+D with Record new shortcut, Turn off and Reset buttons, and two empty Merriam-Webster key boxes.](screenshots/settings.png)

Every setting applies at once, without a restart.

| Setting | What it does | Default |
| --- | --- | --- |
| Default English Dictionary | The dictionary asked first for English words ([Dictionaries](#dictionaries)). | Wiktionary |
| Default Hebrew Dictionary | The same for Hebrew words. | האקדמיה ללשון העברית |
| Show the Book Icon in the Right-Click Menu | The icon on the Define row ([Look up a selected word](#look-up-a-selected-word)). | On |
| Popup Text Size | Text size in the popup, 10 to 32 px, with a live sample ([The popup](#the-popup)). Saved when you let go of the slider. | 14 px |
| Keyboard Shortcut | **Record new shortcut**, then press the keys: they are saved at once. **Turn off** removes the shortcut; **Reset** brings back Ctrl+Alt+D. | Ctrl+Alt+D |
| Merriam-Webster API Keys | One box per Merriam-Webster dictionary. A key is saved when you leave its box; clearing the box removes it. The eye button shows or hides it. | Empty |

## Privacy

- The word you look up (or a phrase of up to 100 characters) goes only to the dictionary
  you chose. Cookies, the address of the page you're reading and the text around the
  word are never sent.
- While you type in the search box, Wiktionary and the Academy also get what you type, to
  suggest words. English Wiktionary then gets a second request with the suggested words,
  to check which are English. For a Hebrew word starting with ה, Hebrew Wiktionary is also
  asked about the word without it.
- Wiktionary's requests carry the mod's name and GitHub address, as Wikimedia asks of
  programs. Milog gets the mod's name instead of your browser's. As with any
  website, the dictionary can see the IP address your request comes from.
- API keys are kept in Zen's saved passwords, not in the mod's files. A Merriam-Webster
  key goes only to Merriam-Webster (dictionaryapi.com), inside the request address, as
  that service requires. Removing the mod doesn't delete saved keys: clear the boxes
  first if you want them gone.
- The mod keeps no history and sends no telemetry. Answers from dictionaries that need no
  key can sit in Zen's normal web cache, like any page, and each dictionary keeps its own
  records under its own privacy policy.

## Limits and problems

- A lookup waits at most ten seconds, then shows an error; press Enter to try again.
  Free dictionaries can be slow or busy, and some limit how many lookups one computer may
  make in a short time ("This dictionary's request limit has been reached"). Wait a
  moment, or choose another dictionary.
- "This dictionary refused the request" means the site is turning the mod away. Choose
  another dictionary for now.
- "Add your dictionary API key" or "The dictionary rejected the API key": add or check
  the key in the settings. Each Merriam-Webster dictionary needs its own key.
- "Credential storage is unavailable or locked": if you protect saved passwords with a
  Primary Password, unlock it when Zen asks, then look the word up again.
- Nothing happens when you press the shortcut: check that a word is selected, then look
  at **Keyboard Shortcut** in the settings. If another command has taken the keys, it
  says so there; record different keys.
- Merriam-Webster, the only dictionary that needs a key, hasn't been tested with real
  keys.
- Lexicala was removed in version 0.3.9. If it was your Hebrew dictionary, the Academy's
  is used instead, and its saved key is deleted.
- Version 0.4.4, tested on Zen 1.26b on Linux (December 2026), including with Context Menu Editor.
  Zen has no official interface for mods, so a Zen update can break parts of it.

## Credits and licence

Definitions come from Wiktionary, Free Dictionary API, the Academy of the Hebrew
Language (Milon HaHoveh), Milog and Merriam-Webster. The popup names each source and
links to the original entry. Dictionary content and trademarks remain their owners'.
[Merriam-Webster attribution](assets/README.md). [Mozilla Public License 2.0](LICENSE).
Developer notes and tests: [development/define-word](https://github.com/YiftahCooper/Zen-Mods/tree/main/development/define-word).

## Install

Install this folder in Sine:

```text
https://github.com/YiftahCooper/Zen-Mods/tree/main/define-word
```

It runs JavaScript, so Sine's **Enable installing JS from unofficial sources** must be on.
The settings are under the gear on the mod's card in **More settings → Sine Mods**. More
in the [collection's Installation section](../README.md#installation).

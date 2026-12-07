# Define Word

Look up an English or Hebrew word without leaving the page. Select the word,
then press **Ctrl+Alt+D** or right-click and choose **Define**. A small popup
opens next to the word with its meanings from an online dictionary.
**Version 0.3.9.**

![A page with the word "resilient" selected and the Define Word popup open below it: a dictionary list set to Wiktionary, a search box with the word, suggested related words, and two numbered meanings with an example sentence.](screenshots/popup-english.png)

*Looking up "resilient" in Wiktionary.*

## Why you might want it

Normally, checking a word means opening a new tab, typing it into a dictionary
site and coming back. Define Word does that lookup for you and shows the answer
over the page you are reading, so you don't lose your place. It knows English
and Hebrew, tells them apart by the letters of the word, and shows Hebrew
right to left.

The definitions come from free online dictionaries (listed below). You can
also connect Merriam-Webster's two dictionaries, which need your own key.

## Install

Paste this folder URL into Sine's install box and click **Install**:

```text
https://github.com/YiftahCooper/Zen-Mods/tree/main/define-word
```

The mod runs JavaScript, so Sine's **Enable installing JS from unofficial
sources** setting must be on.
Settings: the gear on the mod's card in **More settings → Sine Mods**.

## Look up a word

- **Keyboard:** select a word and press **Ctrl+Alt+D**. You can change or turn
  off this shortcut in the settings.
- **Right-click:** select a word, right-click it and choose **Define "…"**. It
  sits just below the "Search … for" row.
- **Text boxes:** this also works for a word selected inside a text box.
  Selections in password boxes are never looked up.

![The right-click menu on the selected word "resilient". Define "resilient", with an open-book icon, sits just below Search Google for "resilient".](screenshots/context-menu.png)

*The Define row in the right-click menu.*

## In the popup

- **Search box:** the selected word is already filled in. Type another word
  and press Enter (or click **Search**) to look it up. English or Hebrew is
  detected automatically.
- **Suggestions:** the buttons under the search box offer matching entries or
  spellings. Click one, or use the arrow keys and Enter, to look it up.
- **Dictionary list:** the list at the top looks the same word up in another
  dictionary. The dictionary you choose here becomes your default for that
  language.
- **View dictionary entry** opens the full entry on the dictionary's own
  website in a new tab.
- **Move and resize:** drag the top bar to move the popup, and drag any edge or
  corner to resize it. The size is remembered. With the keyboard, focus the top
  bar or a corner and use the arrow keys; Shift takes bigger steps.
- **Close:** press Escape or click **×**. Switching tabs or going to another
  page also closes it.
- You can select and copy text in the popup.

![The popup for the Hebrew word שולחן, written right to left, showing the Hebrew Academy's entry with its pointed spelling, two meanings and related entries as buttons.](screenshots/popup-hebrew.png)

*A Hebrew word in the Academy of the Hebrew Language's dictionary.*

## Dictionaries

| Language | Dictionary | Needs a key? | Terms to know |
| --- | --- | --- | --- |
| English | Wiktionary (default) | No | Free content (CC BY-SA); the popup credits it. |
| English | Free Dictionary API | No | A free community service; it can be slow or down. |
| English | Merriam-Webster Collegiate | Yes, your own key | Free keys are for non-commercial use, with a daily lookup limit ([terms](https://dictionaryapi.com/info/terms-of-service)). |
| English | Merriam-Webster Learner's | Yes, a second key | Same as Collegiate. |
| Hebrew | האקדמיה ללשון העברית, the Academy of the Hebrew Language (default) | No | The mod uses the search behind the Academy website's dictionary (מילון ההווה). The Academy publishes no terms for this kind of use. |
| Hebrew | מילוג (Milog) | No | Its [terms](https://milog.co.il/ראשי/a/תנאי_השימוש_של_מילוג) forbid copying or reorganising its content without written permission. |
| Hebrew | ויקימילון (Hebrew Wiktionary) | No | Free content (CC BY-SA); the popup credits it. |

Dictionaries differ in what they cover, especially for Hebrew words with a
prefix or a plural ending (for example הבית or שושנים). When a word has no
entry, the popup says so and offers similar words; try the base form, or choose
another dictionary from the list. A failed lookup never switches dictionary
on its own.

**Merriam-Webster:** [register for API keys](https://dictionaryapi.com/register/index),
ask for both the Collegiate Dictionary and the Learner's Dictionary, and verify
your email. Paste each key into its field in the settings, then choose that
dictionary. The free keys are for non-commercial use only.

**Lexicala** was removed in version 0.3.9. If it was your Hebrew dictionary,
the Academy's dictionary is used instead. A Lexicala key you saved is deleted
soon after the browser starts. If your saved passwords are locked with a
Primary Password, it is deleted after you next unlock them; the mod never asks
for that password just for this.

Dictionaries that need a key are asked only when you look up a word, never
while you type, so typing doesn't use up your quota.

## Settings

![The Define Word settings window: default dictionaries for English and Hebrew, the menu icon checkbox, popup text size 14, the keyboard shortcut Ctrl+Alt+D with Record, Disable and Save buttons, and two empty Merriam-Webster API-key fields.](screenshots/settings.png)

| Setting | What it does | Default |
| --- | --- | --- |
| Default English Dictionary | The dictionary used first for English words. | Wiktionary |
| Default Hebrew Dictionary | The dictionary used first for Hebrew words. | האקדמיה ללשון העברית |
| Show an Icon Next to Define in the Right-Click Menu | Show or hide the open-book icon on the Define row. | On |
| Popup Base Text Size (px) | Text size in the popup, from 10 to 32. Headings and buttons grow with it. Saved when you leave the box. | 14 |
| Keyboard Shortcut | Click **Record shortcut**, press the keys you want, then **Save shortcut**. **Disable shortcut** then **Save shortcut** turns it off. Keys that Zen already uses are refused, and the message gives Zen's internal name for that command. | Ctrl+Alt+D |
| Dictionary API Keys | One field for each dictionary that needs a key. A key saves when you leave its field; clearing the field removes it. The eye button shows or hides the key. | Empty |

**Get a Merriam-Webster API key** opens the sign-up page in a new tab.

## Privacy

- **Lookups:** the word you look up (or a short phrase, up to 100 characters)
  goes only to the dictionary you chose.
- **Suggestions while you type:** Wiktionary and the Academy also receive the
  words you type in the search box. English Wiktionary then gets a second
  request with the list of suggested words, to check which are English. For a
  Hebrew word starting with ה, Hebrew Wiktionary is also asked about the word
  without it.
- **Not sent:** cookies, the address of the page you are reading, and the text
  around the word.
- **How the mod names itself:** Wiktionary asks programs to say what they are,
  so its requests also carry the mod's name and its GitHub address. Milog gets
  the mod's name instead of your browser's name and version. Neither gets an
  email address or anything about you.
- **API keys** are kept in Firefox's saved-passwords storage, not in the mod's
  files. A Merriam-Webster key is sent only to Merriam-Webster's API
  (dictionaryapi.com), inside the request address, as that service requires.
  Removing the mod doesn't delete saved keys; clear the fields first if
  you want them gone.
- **History:** the mod keeps no lookup history and sends no telemetry. Answers
  from the dictionaries that need no key can sit in Zen's normal web cache, like
  any page you visit, and each dictionary keeps its own records under its own
  privacy policy.

## Tips and limits

- The mod needs internet access. Each lookup waits at most ten seconds for the
  dictionary (not counting time spent typing a Primary Password), then shows
  an error; press Enter to try again.
- Free dictionaries can be slow, busy or briefly unavailable, and some limit
  how many lookups one computer may make in a short time ("This dictionary's
  request limit has been reached"). Wait a moment, or choose another
  dictionary.
- If a dictionary says "This dictionary refused the request", it is turning
  the mod away; choose another dictionary for now.
- Merriam-Webster, the only dictionary that needs a key, has not been tested
  with real keys in this release.
- Tested on Zen 1.25.1b (December 2026), alongside the other mods in this
  collection. Zen has no official interface for mods, so a future Zen update
  can break parts of the mod until it is updated.

## Troubleshooting

- **Nothing happens when I press the shortcut:** check that a word is
  selected, then open the settings. If another command took the same keys, the
  shortcut section says the shortcut is inactive; record a different one.
- **"Add your dictionary API key"**: you chose a dictionary that needs a key.
  Add it in the settings, or pick a dictionary that needs none.
- **"The dictionary rejected the API key"**: check the key in the settings.
  Merriam-Webster's two dictionaries each need their own key.
- **"Credential storage is unavailable or locked"**: if you use a Primary
  Password in Zen, unlock it when asked, then look up the word again.

## Credits and licence

Definitions come from Wiktionary, Free Dictionary API, the Academy of the
Hebrew Language (Milon HaHoveh), Milog and Merriam-Webster. The popup
names each source and links to the original entry. Dictionary content and
trademarks retain their owners' rights. [Merriam-Webster attribution](assets/README.md).
[Mozilla Public License 2.0](LICENSE). [All mods](../README.md).

Developer notes, release history and test records are in
[development/define-word](https://github.com/YiftahCooper/Zen-Mods/tree/main/development/define-word).

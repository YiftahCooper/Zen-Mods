# Define Word: developer notes

The user guide is [define-word/README.md](../../define-word/README.md). This page keeps
release notes, dictionary-adapter details and test records.

## Build, test and package

- `npm test` runs the unit tests; `node build.mjs` rebuilds `define-word.uc.js` and stamps
  the version from `package.json` into the runtime modules; `node build.mjs --check` fails
  if anything is stale. `theme.json` must carry the same version. See
  [tests/README.md](tests/README.md).
- The installable folder `define-word/` is a copy of this folder's runtime files:
  `define-word.uc.js`, `theme.json`, `preferences.json`, `style.css`, `LICENSE`, `actors/`,
  `assets/`, `src/selection.sys.mjs` and `screenshots/`. Copy them after every build and
  check with `cmp`. The user README lives only in `define-word/`.
- `tools/readme-screenshots.py` makes the README screenshots in a disposable Zen on a
  private Xvfb screen (Linux/WSL; see its docstring). It looks words up live, so it needs
  internet access.

## New in 0.4.4

Keyboard and menu lookups now keep the space between words across a line break.
The popup stays usable after a tall selection and Configure reopens with the
current dictionary choices. Late suggestions leave an existing definition alone.
A missing Free Dictionary entry takes one request. A service limit or rejected
request gets its own message.

## New in 0.4.3

When the popup opens, you can start typing straight away to replace the selected word.
The instructions also work when there are no suggested spellings.

## New in 0.4.2

At high zoom or in a narrow settings tab, each dictionary selector moves below its label. The Close button and text size slider also wrap when needed.

## New in 0.4.1

A failed request for both definitions and suggestions now shows its error
once. The dictionary selector moves below the heading when there is too little room
for a single row. Its text scales to fit the longest dictionary name and API key
hint. The definitions still use the chosen size. The Linux native check in
`tests/native/settings_probe.py` measures the English names at 480 and 320 px
wide, each with 10, 14 and 32 px text. The native select can clip its text even
when its scroll width matches its visible width, so the check measures the
text itself and reserves room for the dropdown arrow.

## New in 0.4.0

Settings window review (Round 4 of the December 2026 polish).
- **Shortcut saves at once.** Recording a shortcut saves it as soon as the keys are
  pressed (modifier keys alone are ignored; Escape, Tab or leaving the box cancels, and
  Tab moves on as usual). A refused key (one Zen uses, or one without Ctrl, Alt or Meta) ends
  recording: the box shows the saved shortcut again and the message says why. **Turn
  off** and **Reset to Ctrl+Alt+D** also save at once. The separate **Save shortcut**
  button is gone. A conflict names the command the way Zen's menus do (the label of the
  menu item whose `key` attribute points at the clashing `<key>`), falling back to the
  key's id.
- **Popup Text Size is a slider** (10–32, step 0.5) with a live sample drawn the way the
  popup draws text: `font: menu`, the heading 1.35 em and weight 600. It writes the same
  string preference on `change` (release), never on load, so a saved size stays exact until
  the slider moves. 0.3.9's number box took any size. Half sizes such as 15.5
  are slider positions, so they can be chosen again after a move; any other older
  fraction (say 15.3) reads "15.3 px" until the slider moves, and the thumb sits on
  the nearest half. The sample takes
  the popup's own colours, copied from the popup in the browser window (Zen's panel
  colours), with `--arrowpanel-*` as the stylesheet fallback.
  `tests/native/settings_probe.py` compares the sample's computed font family, size,
  weight and colours with the real popup's.
- **Sine lists without "None".** The dictionary dropdowns set `"placeholder": false`.
  Before, Sine added a "None" entry that stored `""` (which already meant the default).
  `migrateSettings` (startup, every window) clears a stored English or Hebrew default
  that is not a dictionary of that language: `""`, `lexicala-he`, or anything else
  unknown. Real choices are kept.
- Plainer labels and descriptions: dictionary dropdowns carry a one-line description,
  keyed Merriam-Webster entries say "(Needs a Key)", the icon checkbox is "Show the Book
  Icon in the Right-Click Menu", and the key section is "Merriam-Webster API Keys".
- The user README was rewritten features first.

Native check (Zen 1.25.1b, disposable profile, display :94, real key events):
`python3 development/define-word/tests/native/settings_probe.py [<out>]` (21 checks:
migration, lists, text fit, text size live in the popup, icon, shortcut record/use/
conflict (box back to the saved shortcut)/Tab/reset/off, sample font and colours = the
popup's in light and dark, a fractional size kept; it also saves the dialog in light and
dark).

## New in 0.3.9

- **Lexicala removed** (a small free limit, and better dictionaries are available). The
  provider, its Configure field, sign-up button and note, its RapidAPI request path and
  its `lexicala.com` link host are gone. A Hebrew default set to `lexicala-he` is cleared
  at startup, so the Academy (the default) is used; other settings are untouched. A key
  saved for Lexicala is deleted (`forgetRetired` in `credentials.sys.mjs`, exact origin
  and realm only) once the browser is idle after startup, if Firefox's saved passwords
  are unlocked. If they are locked, each window waits for Firefox's
  `passwordmgr-crypto-login` notification or for the mod's own unlock prompt in a
  lookup, then tries again and stops waiting; Configure also tries whenever it loads
  keys. It never prompts for the Primary Password by itself; an unlock that sends no
  notification is caught at the next startup. Merriam-Webster keys are kept, and nothing
  can read or set the Lexicala key any more.
- **Wiktionary identifies the mod** (Wikimedia's User-Agent policy): every English and
  Hebrew Wiktionary request carries
  `Api-User-Agent: DefineWord/<version> (https://github.com/YiftahCooper/Zen-Mods/tree/main/define-word)`.
  The contact is the mod's GitHub page, never an email address.
- **Milog answered again in one trial.** Observed on 7 December 2026, from a disposable
  Zen 1.25.1b, with a few requests: for an uncached word, a request with Zen's Firefox
  User-Agent and the mod's usual headers got HTTP 403 from the site's own server (nginx
  behind Cloudflare, not a Cloudflare challenge page), while the same request naming the
  mod in `User-Agent` got 200 (a plain curl request also got 200). That shows only that
  the result depended on that header in that trial. It says nothing about why, and it
  can change at any time. The mod now sends `User-Agent: DefineWord/<version> (…)` to
  Milog only, so it says honestly what it is. It does not imitate a browser, solve any
  challenge, send cookies, or retry with another identity after a refusal; a refusal
  shows as "the dictionary refused the request". An HTTP 200 and the site's robots.txt
  are not permission to reuse definitions: Milog's terms restrict copying and
  reorganising its content without written permission, and separately restrict
  crawling. The user README states this, and this local adapter claims no approval.
- Configure: setting labels in Title Case (Popup Base Text Size, Keyboard Shortcut,
  Current Shortcut, Dictionary API Keys, each key field, and the Sine settings).
  Buttons and help text keep sentence case.

## New in 0.3.8

- Academy: entries are grouped by their pointed spelling compared in Unicode NFC, so the
  same word with its marks in a different order is one word (no look-alike suggestion).
  Every distinct sense from rows with that spelling is shown; only repeated senses are
  dropped. Only verbs get a part-of-speech label: the Academy's other item type
  (`AcItemShem`) also covers adjectives and adverbs, so 0.3.7's "שם" label is gone.
- The user README states each dictionary's terms where users choose one, and the privacy
  section says what each dictionary receives and where API keys go.

## New in 0.3.7

- The Hebrew Academy shows every entry spelled the same way, so a word that is both a verb
  and a noun (גִּנָּה) shows both instead of only the first one returned.
- The dictionary list puts the dictionaries that need no key first in each language.
- A dictionary that needs no key and answers HTTP 403 shows "This dictionary refused the
  request" instead of asking the user to check an API key they never entered.
- Configure: shortcut messages appear under the shortcut buttons (they used to appear at
  the end of the dialog), the text-size box is a small number field, the two API-key
  sign-up buttons sit side by side, and the key note names every keyless dictionary.
- The user README is a newcomer's guide with screenshots; these notes moved here.

Checked in a disposable Zen 1.25.1b with Sine and the other mods of this collection
(December 2026): English Wiktionary and Free Dictionary API, Hebrew Academy and Hebrew
Wiktionary lookups, a word with no entry, the browser offline and back online, popup
placement for words in all four corners of the window, the right-click row (and its
absence on password boxes), the shortcut (default, recorded, conflicting, saved and
restored, with real key presses), the menu-icon and text-size settings, and the
missing-key message for Merriam-Webster. Milog answered HTTP 403 to every request from the
mod. English Wiktionary answered HTTP 429 (retry after 10 s) after about fifteen quick
lookups from one machine. Merriam-Webster and Lexicala were not tested with real keys.
(0.3.9: Milog answered again in one trial; see above. Lexicala is removed.)

Look up selected English and Hebrew words in a compact popup. Select a word, right-click **Define**, or press **Ctrl+Alt+D**. Edit the search field and press Enter to look up another word; the language is detected automatically. Change dictionaries with the top-right selector. Hebrew definitions use right-to-left text.

## New in 0.3.6

- **Define** now sits right after the browser's own "Search for …" item instead of at the bottom of the menu. Opening a submenu no longer rewrites or hides it.
- The popup appears next to the selected word more reliably. Selections with a trailing space (a Windows double-click), line breaks or long text no longer fall back to the mouse position.
- The search box keeps the casing you typed or selected ("DNA", "iPhone", "may"). Headings only capitalise the first letter of an all-lowercase word.
- Typing in the search box no longer spends Merriam-Webster or Lexicala quota. Dictionaries that need an API key look up suggestions only when a search runs.
- The Academy makes one request per lookup, so its matching-entries list no longer changes after it appears.
- If your primary password is locked, a lookup asks for it once (Gecko's standard prompt). Cancel keeps the "locked" message; typing never prompts.
- Keyed requests (Merriam-Webster, Lexicala) are no longer stored in the HTTP cache.
- Unexpected failures (network or parse errors) and a keyboard shortcut that clashes with a browser shortcut are reported in the Browser Console, with no API key in the message. The popup still shows the same message as before.

Native check: in a disposable Zen 1.24.3b profile with Sine, the menu placement, the submenu case, the shortcut warning, and the primary-password prompt (cancel, then unlock after 11 seconds, then no prompt once unlocked) all passed, with network requests blocked. Restart Zen once after updating.

## New in 0.3.5

- Each release now loads its own selection and actor modules. Module URLs and the selection actor name come from one build-time version, so an in-session Sine update no longer reuses cached 0.3.1-era modules. Older actor registrations stay available to windows that have not reloaded yet and are removed once no window runs older code.
- A Merriam-Webster lookup makes one keyed request and reads the stored key once. Its definition, matching headwords and spelling suggestions come from the same response. Typing in the search field still requests suggestions after a short pause.
- With the popup closed, window resizes and tab switches no longer do popup work.
- The popup stays open for same-page address changes, such as single-page-app navigation and `#` links, and for unrelated frame loads. Real page navigation still closes it.
- Only shortcut, menu-icon and text-size changes refresh open windows. Saving the popup size or a dictionary choice no longer rescans browser shortcuts in every window.

These changes have automated source tests only; native Zen verification of 0.3.5 is pending. Until the in-session update has been checked natively, restart Zen once after updating.

## New in 0.3.4

- Restore selected-word capture on Gecko 157 by declaring the bounded selection actor safe for web content processes.
- Preserve popup clearance after shrinking a window, using current content dimensions while the native popup widget catches up.
- Keep headings visibly larger than definitions under Zen’s chrome styles, and remove Sine’s extra checkbox margin from this mod’s Configure dialog.

Update through Sine, then restart Zen once to load the updated selection module. Settings, popup dimensions and credential identities are unchanged.

## Dictionaries

| Language | Dictionary | Setup |
| --- | --- | --- |
| English | Wiktionary (default) | No key |
| English | Free Dictionary API | No key |
| English | Merriam-Webster Collegiate | Personal API key |
| English | Merriam-Webster Learner's | Separate personal API key |
| Hebrew | האקדמיה ללשון העברית (default for new settings) | No key |
| Hebrew | מילוג | No key; public-page adapter |
| Hebrew | ויקימילון | No key |

Set defaults in **Sine → Define Word → Configure**. A failed lookup does not switch providers. Dictionary coverage varies, especially for Hebrew inflections. Wiktionary can retry without niqqud; English searches can retry lowercase. The popup labels a different dictionary headword. Requests time out after ten seconds and show an error instead of loading indefinitely. If a provider is unavailable, retry or choose another dictionary; the mod does not silently substitute a different source.

**Merriam-Webster:** [register for API keys](https://dictionaryapi.com/register/index), request Collegiate Dictionary and Learner’s Dictionary, and complete the required verification. Paste each key into its matching masked field under **Configure → Merriam-Webster API Keys**. Then select that dictionary. The two products use separate keys.

The Academy adapter uses its public keyless dictionary interface, preserves vocalized headwords and explicit inflection mappings, and displays alternative entries. It does not silently treat a prefix suggestion as an exact definition. Academy content is based on Milon HaHoveh; its [terms](https://hebrew-academy.org.il/תנאי-שימוש/) permit study/research with attribution and restrict commercial use. The endpoint has no published third-party quota or stability guarantee.

Milog lookups read the requested public word page without executing site scripts, and name the mod in `User-Agent` (0.3.9). Definitions and examples remain separate; no remote autocomplete requests are made. This adapter depends on the site's HTML structure. Milog's [terms](https://milog.co.il/ראשי/a/תנאי_השימוש_של_מילוג) restrict copying and reorganization without written consent; inclusion of this local test adapter does not claim provider approval. Source attribution and entry links are preserved.

Existing valid default dictionary preferences are preserved on update. Select the Academy or Milog in Configure or in the popup to try them.

## Settings and popup

- **Search:** edit the prefilled word and press Enter or Search. Wiktionary and the Academy offer autocomplete; Merriam-Webster offers matching headwords and spelling suggestions when a search runs. English Wiktionary suggestions are checked for English entries and can propose spelling corrections. Milog, Free Dictionary API and Merriam-Webster do not request suggestions while typing; dictionaries that need an API key never do, so typing spends none of their request quota. Use arrow keys and Enter to select a match.
- **Text size:** move the slider in Configure from 10 to 32 px in half-pixel steps. Headings, definitions and controls scale proportionally.
- **Resize:** drag any edge or corner. There is no triangle icon; the resize cursor appears on hover. Width and height are remembered across sessions. The popup fits above or below the selection when there is room. If neither side offers 200 px of usable height, the popup can overlap the selection. With the corner focused, arrow keys resize, Shift makes larger steps, and Home or double-click resets.
- **Position:** opens near the selected word, below or above it as space allows. Drag the top header to move it, or focus the header and use arrow keys. Definition text can be selected and copied. Each new selection gets a fresh position. When selection geometry is unavailable for a context-menu lookup, its click location is used. Keyboard invocation without geometry falls back beside the content area.
- Choose **Record new shortcut** and press your keys. Changes save immediately. **Turn off** disables the shortcut and **Reset to Ctrl+Alt+D** restores the default. Some shortcuts can conflict with the browser or operating system.
- **Menu icon:** toggle the outlined open-book icon in Configure.
- **Settings:** open **Sine → Define Word → Configure**. There is no settings link in the popup. Configure is capped at 800 CSS pixels and fits narrower windows.
- **Close:** In the search box, Escape dismisses visible suggestions first. Closing the popup with Escape or the close button, switching tabs or navigating to another page cancels pending lookups. Same-page address changes and unrelated frame loads keep the popup open; if the frame that held the selection is replaced, the popup closes. Colors follow the browser theme.

Version **0.3.3** uses lowercase request URLs for Free Dictionary API, matching the provider's own case-insensitive lookup. This avoids separate capitalized cache misses: the live `Account` request timed out while `account` worked, and the repaired adapter resolved `Account` successfully. Original search/display text and other dictionaries' capitalization rules are preserved.

When there is room above or below a selection, the popup preserves clearance after window resizing or size reset, a short popup's height during horizontal resizing, and automatic sizing after a stationary resize click. Unrelated pointer releases cannot terminate an active drag. Firefox's own password reveal control is hidden in the key fields to prevent a second eye button.

Academy requests remove niqqud from the search parameter while retaining the original pointed word when choosing a headword. Merriam-Webster keeps different returned headwords separate, prioritizes the requested capitalization, and retains divided senses, substitute senses, examples and cross-reference text. Line breaks and repeated spaces become a single space. The search field preserves the spelling, so `DNA` and `iPhone` keep their casing and repeating `may` cannot change its meaning to the month `May`. Only the heading and match list capitalise the first letter of an all-lowercase English word.

The **194 automated tests** pass, including release-version consistency, Gecko-matching selection trimming, primary-password unlock, keyed-request cache bypass, one Merriam-Webster request per lookup, request deadlines and successful retry after a stalled request, provider parsing, credentials, controller cancellation, repeat-opening geometry, all eight resize boundaries and settings behavior. A disposable Chromium run passed **39 production-HTML/CSS input/layout checks**, including 30 stable reopens, real header dragging and eight resize directions, text selection, 10–32 px scaling, RTL/niqqud, keyboard suggestions and masked-key settings with synthetic credentials. Its native XUL panel and Firefox credential manager were simulated, so this does not establish native Zen acceptance.

On 13 December 2026, a disposable Zen 1.26b profile returned definitions for “resilient” through English Wiktionary and Free Dictionary API, and “שולחן” through the Academy, Milog and Hebrew Wiktionary. The two Merriam-Webster integrations were checked with simulated responses and keys.

Live keyless checks on 2026-10-15 resolved words through Wiktionary, the Academy and Milog; the English spelling query `snese` suggested `sense` first. Hebrew Wiktionary lacks some tested words. The Academy and Milog can return ambiguous readings of unpointed spelling; the pointed headword and alternative matches identify the available meanings. Explicitly pointed Milog searches preserved the intended reading. Free Dictionary API previously resolved `Hello` and `Account` after URL normalization, but a later Windows check resolved only `Hello` while `Account`, `Browser`, `Computer` and `Define` hit the ten-second deadline. Separate earlier diagnostics received Cloudflare HTTP 522, an origin timeout. Requests remain bounded, failures are not presented as missing words, and retry can recover without reopening the popup; the mod cannot guarantee the external service's availability. The provider's [lookup implementation](https://github.com/meetDeveloper/freeDictionaryAPI/blob/master/app.js) and [outage reports](https://github.com/meetDeveloper/freeDictionaryAPI/issues/253) document the relevant behavior. Actual Merriam-Webster and Lexicala authentication were not tested with personal keys.

Disposable headless Linux and Windows 11 Zen **1.23.2b / Gecko 157.0.1**, with pinned real Sine, verify the selection actor and trusted shortcut/context command, zoom and frame coordinates, popup drag/resize/text selection, window-shrink clearance, heading scaling, actual credential-manager save/replace/clear and process-restart persistence. Windows also passed the native password-eye paint check, with one visible custom eye and the synthetic key masked for capture. Synthetic provider transport verifies cancellation, retries, real ten-second stalled-header/body deadlines, MW capitalization and Hebrew rendering without personal keys. The supplied compatibility set did not move the visible New Tab button during the tested DW lifecycle. These controlled results do not establish universal compatibility, personal-key authentication or ordinary-profile acceptance. The everyday profile and desktop were not accessed.

## Privacy

Define and explicit searches send the word to the selected dictionary. Keyless providers with autocomplete also receive edited queries after a short pause. Requests omit cookies and page URL/context, reject redirects, and time out. Password selections are excluded. No persistent lookup history or telemetry is added.

Keys remain in Firefox credential storage. Merriam-Webster keys go only to its API. Clearing a key field in Configure deletes that dictionary's saved credential. Uninstalling the mod does not automatically erase keys.

Definitions render as text. **View dictionary entry** opens the original page when a safe entry URL is available. Dictionary content and trademarks retain their owners' rights. [Merriam-Webster attribution](assets/README.md). [Mozilla Public License 2.0](LICENSE). [All mods](../README.md).

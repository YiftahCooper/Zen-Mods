"""Native check of the two size boxes (0.3.37 review fixes) with real mouse and keyboard.

A disposable Zen on a private Xvfb screen (development/tools/zenshot.py), real input from
xdotool (tools/xdo_helpers.py). The profile starts with sizes saved outside the limits
(30 px and 250%) and checks, in the mod's settings window:
- untouched: clicking into a box, Enter, then Tab away saves nothing;
- Escape: typing, Escape, Enter and Tab save nothing, and the saved size shows again;
- edit: typing 30 again and Enter saves 24 (a real edit is clamped);
- elsewhere: a size changed in about:config shows in a box the user isn't editing,
  with or without the note, and an edit in progress is kept;
- spelling: a saved "+30" shows as 30, with its note.

    ZENSHOT_DISPLAY=127.0.0.1:88 python3 development/better-zen-folders/tools/size_limit_native.py

Prints PASS or FAIL per check. Never touches any other profile.
"""
import json, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import readme_screenshots as rs  # noqa: E402
import xdo_helpers as x  # noqa: E402
from zenshot import Screen  # noqa: E402

P = 'better-zen-folders.'
BOX = "js:return gBrowser.selectedBrowser.contentDocument.querySelector('#better-zen-folders-{}-size{} input')"
NAME, ICON = BOX.format('folder-name', ''), BOX.format('menu-icon', '-percent')

STATE = r"""
  const d = gBrowser.selectedBrowser.contentDocument, out = {};
  for (const [key, id] of [['name', 'folder-name-size'], ['icon', 'menu-icon-size-percent']]) {
    const box = d.querySelector(`#better-zen-folders-${id} input`), note = d.getElementById(`better-zen-folders-${id}-validation`);
    out[key] = {box: box.value, note: note && !note.hidden ? note.textContent : '', saved: Services.prefs.getStringPref('better-zen-folders.' + id)};
  }
  return out;
"""


def main():
    prefs = dict(rs.PREFS, **{P + 'folder-name-size': '30', P + 'menu-icon-size-percent': '250'})
    results = []

    def check(name, ok, detail):
        results.append(ok)
        print(f'[{"PASS" if ok else "FAIL"}] {name}: {json.dumps(detail)}', flush=True)

    with Screen(size=(1280, 900), display=x.DISPLAY) as s, s.zen('bzf-size-native', mods=[rs.MOD], prefs=prefs) as z:
        z.ready()
        s.fit(z)
        js = lambda body, *a: z.m.chrome(rs.WRAP % body, *a)
        z.m.chrome(rs.LIB)
        x.focus_x_window(z.m)  # before the settings tab takes over the window title
        js(rs.OPEN_SETTINGS, json.loads((rs.MOD / 'theme.json').read_text())['id'])
        js("""const d = gBrowser.selectedBrowser.contentDocument;
          d.querySelector('#better-zen-folders-folder-name-size').scrollIntoView({block: 'center'}); await sleep(500); return 1;""")
        state = lambda: z.m.chrome(STATE)

        x.click(z.m, NAME)
        x.xdo('key', 'Return'); x.xdo('key', 'Tab', pause=0.8)
        st = state()
        check('untouched: Enter and Tab save nothing', st['name']['saved'] == '30' and st['name']['box'] == '30'
              and '30 px' in st['name']['note'], st['name'])

        x.click(z.m, ICON)
        x.xdo('key', 'ctrl+a'); x.xdo('type', '150')
        typing = state()['icon']
        x.xdo('key', 'Escape'); escaped = state()['icon']
        x.xdo('key', 'Return'); x.xdo('key', 'Tab', pause=0.8)
        st = state()
        check('Escape: back to 250 with its note; Enter and Tab after it save nothing',
              typing['box'] == '150' and escaped['box'] == '250' and '250%' in escaped['note']
              and st['icon']['saved'] == '250', {'typing': typing, 'escaped': escaped, 'after': st['icon']})

        x.click(z.m, NAME)
        x.xdo('key', 'ctrl+a'); x.xdo('type', '30'); x.xdo('key', 'Return', pause=0.8)
        st = state()
        check('edit: typing 30 again saves 24', st['name']['saved'] == '24' and st['name']['box'] == '24'
              and st['name']['note'] == '', st['name'])

        z.m.chrome(f"Services.prefs.setStringPref('{P}folder-name-size', '14'); return 1"); time.sleep(0.5)
        inside = state()['name']
        z.m.chrome(f"Services.prefs.setStringPref('{P}folder-name-size', '30'); return 1"); time.sleep(0.5)
        outside = state()['name']
        check('elsewhere: an untouched box follows about:config, note and all',
              inside['box'] == '14' and inside['note'] == '' and outside['box'] == '30' and '30 px' in outside['note'],
              {'inside': inside, 'outside': outside})

        x.click(z.m, ICON)
        x.xdo('key', 'ctrl+a'); x.xdo('type', '130')
        z.m.chrome(f"Services.prefs.setStringPref('{P}menu-icon-size-percent', '90'); return 1"); time.sleep(0.5)
        editing = state()['icon']
        x.xdo('key', 'Escape'); after = state()['icon']
        check('elsewhere: an edit in progress is kept; Escape then shows the new saved size',
              editing['box'] == '130' and editing['saved'] == '90' and after['box'] == '90',
              {'editing': editing, 'escaped': after})

        x.xdo('key', 'Tab')
        z.m.chrome(f"Services.prefs.setStringPref('{P}folder-name-size', '+30'); return 1"); time.sleep(0.5)
        st = state()['name']
        check('spelling: a saved +30 shows as 30 with its note', st['box'] == '30' and '30 px' in st['note']
              and st['saved'] == '+30', st)
    return 0 if all(results) else 1


if __name__ == '__main__':
    sys.exit(main())

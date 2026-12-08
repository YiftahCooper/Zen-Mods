"""Native check of the two size boxes (0.3.37 review fixes) with real mouse and keyboard.

A disposable Zen on a private Xvfb screen (development/tools/zenshot.py), real input from
xdotool (tools/xdo_helpers.py). The rule under test: a box saves only a number different
from the size saved at that moment (then brought inside the limits); Escape shows the
saved size again; a size changed elsewhere shows in every box without focus.

Each step first sets its own starting size (focus moved out of the boxes, the preference
and the box set directly, both checked), then clicks into its box and checks that the box
has focus before any key is sent. Enter and Tab are separate steps:
- untouched box + Enter, untouched box + Tab: nothing saved (30 px stays 30);
- type 150, Escape: 250% and its note come back; then Enter, or Tab: nothing saved;
- type 30 again over a saved 30, Enter: nothing saved;
- type 31, Enter: 24 saved; type 180 and Tab: 180 saved;
- Codex's sequence: 30 saved, type 20, type 30, Tab away, about:config sets 42 (the box
  follows), click back in, Enter: 42 stays;
- click into the last box (250) and Tab out of the page: the box stays the page's active
  element; about:config sets 90 and the box shows it; click back in, Enter: 90 stays;
- a box without focus follows about:config (14, no note; 30, note); a focused box keeps
  what is typed (130 while 90 is set), Escape then shows 90;
- a saved "+30" shows as 30 with its note, and Enter in it saves nothing.

    ZENSHOT_DISPLAY=127.0.0.1:88 python3 development/better-zen-folders/tools/size_limit_native.py

Prints PASS or FAIL per step. Never touches any other profile.
"""
import json, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import readme_screenshots as rs  # noqa: E402
import xdo_helpers as x  # noqa: E402
from zenshot import Screen  # noqa: E402

P = 'better-zen-folders.'
IDS = {'name': 'folder-name-size', 'icon': 'menu-icon-size-percent'}
DOC = 'window.__bzfShots.settings.w.document'  # the settings tab, selected or not
TARGET = {k: f"js:return {DOC}.querySelector('#better-zen-folders-{v} input')" for k, v in IDS.items()}
NOTE30 = 'Your saved size, 30 px, is outside 10 to 24 px. It keeps working until you change it.'
NOTE42 = 'Your saved size, 42 px, is outside 10 to 24 px. It keeps working until you change it.'
NOTE250 = 'Your saved size, 250%, is outside 75 to 200%. It keeps working until you change it.'

STATE = f"""
  const d = {DOC}, id = arguments[0];
  const box = d.querySelector(`#better-zen-folders-${{id}} input`), note = d.getElementById(`better-zen-folders-${{id}}-validation`);
  return {{box: box.value, note: note && !note.hidden ? note.textContent : '',
    saved: Services.prefs.getStringPref('better-zen-folders.' + id), focused: d.activeElement === box && d.hasFocus(), active: d.activeElement === box}};
"""
# Focus out of the boxes, then the saved size and the box's text, set directly (no events).
SEED = f"""
  const d = {DOC}, [id, value] = arguments;
  d.activeElement?.blur?.();
  Services.prefs.setStringPref('better-zen-folders.' + id, value);
  d.querySelector(`#better-zen-folders-${{id}} input`).value = value;
  return 1;
"""
BLUR = f"{DOC}.activeElement?.blur?.(); return 1"


def main():
    prefs = dict(rs.PREFS, **{P + 'folder-name-size': '30', P + 'menu-icon-size-percent': '250'})
    results = []

    def check(name, ok, detail):
        results.append(bool(ok))
        print(f'[{"PASS" if ok else "FAIL"}] {name}: {json.dumps(detail)}', flush=True)

    with Screen(size=(1280, 900), display=x.DISPLAY) as s, s.zen('bzf-size-native', mods=[rs.MOD], prefs=prefs) as z:
        z.ready()
        s.fit(z)
        z.m.chrome(rs.LIB)
        x.focus_x_window(z.m)  # before the settings tab takes over the window title
        z.m.chrome(rs.WRAP % rs.OPEN_SETTINGS, json.loads((rs.MOD / 'theme.json').read_text())['id'])
        z.m.chrome(rs.WRAP % f"""{DOC}.querySelector('#better-zen-folders-folder-name-size')
          .scrollIntoView({{block: 'center'}}); await sleep(500); return 1;""")
        state = lambda k: z.m.chrome(STATE, IDS[k])

        def start(k, value):
            """Set the step's starting size and return the state, which must show it."""
            z.m.chrome(SEED, IDS[k], value); time.sleep(0.4)
            st = state(k)
            return st, st['saved'] == value and st['box'] == value and not st['focused']

        def into(k):
            x.click(z.m, TARGET[k])
            return state(k)['focused']

        def typed(text):
            x.xdo('key', 'ctrl+a'); x.xdo('type', text)

        def step(name, k, value, act, expect):
            first, ok_start = start(k, value)
            focused = into(k)
            extra = act() or {}
            end = state(k)
            # An act may add its own condition as 'ok'.
            ok = ok_start and focused and extra.get('ok', True) and all(end[f] == v for f, v in expect.items())
            check(name, ok, {'start': first, 'focused': focused, **extra, 'end': end})

        step('untouched box + Enter saves nothing', 'name', '30',
             lambda: x.xdo('key', 'Return', pause=0.8), {'saved': '30', 'box': '30', 'note': NOTE30})
        step('untouched box + Tab saves nothing', 'name', '30',
             lambda: x.xdo('key', 'Tab', pause=0.8), {'saved': '30', 'box': '30', 'note': NOTE30})

        for key in ('Return', 'Tab'):
            def act(key=key):
                typed('150'); typing = state('icon')
                x.xdo('key', 'Escape'); escaped = state('icon')
                x.xdo('key', key, pause=0.8)
                return {'typing': typing, 'escaped': escaped,
                        'ok': typing['box'] == '150' and escaped['box'] == '250' and escaped['note'] == NOTE250}
            step(f'type 150, Escape: 250 comes back; then {key} saves nothing', 'icon', '250', act,
                 {'saved': '250', 'box': '250'})

        step('type 30 over a saved 30, Enter: nothing saved', 'name', '30',
             lambda: (typed('30'), x.xdo('key', 'Return', pause=0.8)) and None, {'saved': '30', 'box': '30', 'note': NOTE30})
        step('type 31, Enter: 24 saved', 'name', '30',
             lambda: (typed('31'), x.xdo('key', 'Return', pause=0.8)) and None, {'saved': '24', 'box': '24', 'note': ''})
        step('type 180, Tab: 180 saved', 'icon', '250',
             lambda: (typed('180'), x.xdo('key', 'Tab', pause=0.8)) and None, {'saved': '180', 'box': '180', 'note': ''})

        def codex():
            typed('20'); typed('30'); x.xdo('key', 'Tab', pause=0.8)
            z.m.chrome(f"Services.prefs.setStringPref('{P}folder-name-size', '42'); return 1"); time.sleep(0.5)
            away = state('name')
            back = into('name')
            x.xdo('key', 'Return', pause=0.8)
            return {'away': away, 'refocused': back}
        first, ok_start = start('name', '30')
        focused = into('name')
        extra = codex()
        end = state('name')
        check("Codex's sequence: 20, 30, Tab, about:config 42, back in, Enter: 42 stays",
              ok_start and focused and extra['refocused'] and extra['away']['box'] == '42'
              and extra['away']['note'] == NOTE42 and end['saved'] == '42' and end['box'] == '42',
              {'start': first, 'focused': focused, **extra, 'end': end})

        def tab_out():
            x.xdo('key', 'Tab', pause=0.8); left = state('icon')
            z.m.chrome(f"Services.prefs.setStringPref('{P}menu-icon-size-percent', '90'); return 1"); time.sleep(0.5)
            moved = state('icon')
            refocused = into('icon')
            x.xdo('key', 'Return', pause=0.8)
            return {'left': left, 'moved': moved, 'refocused': refocused,
                    'ok': left['active'] and not left['focused'] and moved['box'] == '90' and refocused}
        step('Tab out of the last box (still its page\'s active element), about:config 90: the box follows; '
             'back in, Enter: 90 stays', 'icon', '250', tab_out, {'saved': '90', 'box': '90'})

        first, ok_start = start('name', '20')
        z.m.chrome(f"Services.prefs.setStringPref('{P}folder-name-size', '14'); return 1"); time.sleep(0.5)
        inside = state('name')
        z.m.chrome(f"Services.prefs.setStringPref('{P}folder-name-size', '30'); return 1"); time.sleep(0.5)
        outside = state('name')
        check('a box without focus follows about:config, note and all',
              ok_start and inside['box'] == '14' and inside['note'] == '' and outside['box'] == '30'
              and outside['note'] == NOTE30, {'start': first, 'inside': inside, 'outside': outside})

        def keeps():
            typed('130')
            z.m.chrome(f"Services.prefs.setStringPref('{P}menu-icon-size-percent', '90'); return 1"); time.sleep(0.5)
            editing = state('icon')
            x.xdo('key', 'Escape')
            return {'editing': editing, 'editing_ok': editing['box'] == '130' and editing['saved'] == '90'}
        first, ok_start = start('icon', '250')
        focused = into('icon')
        extra = keeps()
        end = state('icon')
        check('a focused box keeps what is typed while about:config sets 90; Escape shows 90',
              ok_start and focused and extra['editing_ok'] and end['box'] == '90' and end['saved'] == '90',
              {'start': first, 'focused': focused, **extra, 'end': end})

        z.m.chrome(BLUR)
        z.m.chrome(f"Services.prefs.setStringPref('{P}folder-name-size', '+30'); return 1"); time.sleep(0.5)
        spelt = state('name')
        focused = into('name')
        x.xdo('key', 'Return', pause=0.8)
        end = state('name')
        check('a saved +30 shows as 30 with its note; Enter saves nothing',
              spelt['box'] == '30' and spelt['note'] == NOTE30 and focused and end['saved'] == '+30',
              {'shown': spelt, 'focused': focused, 'end': end})
    print(f'{sum(results)} of {len(results)} passed' if all(results) else 'FAILED', flush=True)
    return 0 if all(results) else 1


if __name__ == '__main__':
    sys.exit(main())

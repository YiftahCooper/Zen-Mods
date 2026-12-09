"""Native check of the drawn choices (0.3.38) with real mouse and keyboard.

A disposable Zen on a private Xvfb screen (development/tools/zenshot.py), real input from
xdotool (tools/xdo_helpers.py), the README's staged sidebar (readme_screenshots.py), and
the mod's settings open in a tab. Steps:
- both settings show their drawn choices, the dropdowns are hidden, the saved choice is marked;
- a real click on All Closed saves it; the real folder preview of Weekend then opens with
  Media closed; a real click on Folded Corner saves it and the sidebar's Sticky tab gets
  the folded corner;
- keys: the clicked choice has focus; Right, Left, End and Home move the focus and save;
  Tab leaves the group (one Tab stop), Shift+Tab comes back to the chosen one;
- a choice saved in about:config moves the mark;
- loaded twice the way Sine #790 does it (a second import of the script, no unload
  first): still one control per setting; Sine's own reload of the mods (its module
  loader run again): still one; unload: no control, the dropdowns back.

    ZENSHOT_DISPLAY=127.0.0.1:88 python3 development/better-zen-folders/tools/drawn_choices_native.py [PACKAGE_DIR]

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
DOC = 'window.__bzfShots.settings.w.document'
CHOICE = "js:return " + DOC + ".querySelector('#better-zen-folders-{row} .bzf-drawn-choice[aria-label=\"{label}\"]')"

STATE = f"""
  const d = {DOC}, get = k => Services.prefs.getStringPref('{P}' + k, '');
  const group = id => {{ const row = d.getElementById('better-zen-folders-' + id);
    return {{groups: row.querySelectorAll('.bzf-drawn').length, dropdown: row.querySelector('menulist').style.display,
      dropdownLabel: row.querySelector('menulist').getAttribute('label'),
      checked: [...row.querySelectorAll('.bzf-drawn-choice[aria-checked="true"]')].map(b => b.getAttribute('aria-label')),
      tabStops: [...row.querySelectorAll('.bzf-drawn-choice')].filter(b => b.tabIndex === 0).map(b => b.getAttribute('aria-label'))}}; }};
  return {{preview: get('preview-subfolders'), sticky: get('sticky-marker'),
    focus: d.hasFocus() ? (d.activeElement?.getAttribute('aria-label') ?? d.activeElement?.localName) : null,
    rows: {{preview: group('preview-subfolders'), sticky: group('sticky-marker')}},
    sheets: d.querySelectorAll('#bzf-drawn-style').length}};
"""

# The real folder preview of Weekend, opened without touching the setting.
REAL_PREVIEW = r"""
  await T.closeMenus();
  const weekend = T.folders.weekend; weekend.collapsed = true; await sleep(800);
  const label = T.label(weekend), popup = document.getElementById('zen-folder-tabs-popup');
  const [x, y] = T.center(label);
  T.mouse('mouseout', x, y, label); T.mouse('mouseleave', x, y, label); await sleep(500);
  const shown = new Promise(r => popup.addEventListener('popupshown', r, {once: true}));
  T.mouse('mouseenter', x, y, label); T.mouse('mouseover', x, y, label);
  await Promise.race([shown, sleep(4000)]); await sleep(700);
  const rows = [...popup.querySelectorAll('#zen-folder-tabs-list > *')].filter(r => !r.hidden && r.getBoundingClientRect().height)
    .map(r => r.classList.contains('better-zen-folders-preview-folder')
      ? `${r.getAttribute('aria-expanded') === 'true' ? 'v' : '>'} ${r.getAttribute('aria-label')}`
      : r.querySelector('.folders-tabs-list-item-label')?.textContent);
  await T.closeMenus();
  return {state: popup.state, rows};
"""

SIDEBAR_MARKER = r"""
  const tab = T.tabs.plan;
  const toggle = tab.querySelector('.better-zen-folders-sticky-toggle'), ear = toggle?.querySelector('.better-zen-folders-sticky-ear');
  const line = tab.querySelector('.better-zen-folders-sticky-underline');
  return {toggle: toggle?.getAttribute('data-bzf-sticky-marker') ?? null, ear: ear ? getComputedStyle(ear).opacity : null,
    underline: line ? getComputedStyle(line).display !== 'none' && getComputedStyle(line).opacity === '1' : false};
"""


def main():
    package = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else rs.MOD
    mod_id = json.loads((package / 'theme.json').read_text())['id']
    prefs = dict(rs.PREFS, **{P + 'preview-subfolders': 'expanded', P + 'sticky-marker': 'underline'})
    results = []

    def check(name, ok, detail):
        results.append(bool(ok))
        print(f'[{"PASS" if ok else "FAIL"}] {name}: {json.dumps(detail)}', flush=True)

    with Screen(size=(1280, 1000), display=x.DISPLAY) as s, s.zen('bzf-drawn-native', mods=[package], prefs=prefs) as z:
        z.ready()
        s.fit(z)
        js = lambda body, *a: z.m.chrome(rs.WRAP % body, *a)
        z.m.chrome(rs.LIB)
        x.focus_x_window(z.m)
        server = __import__('socketserver').ThreadingTCPServer(('127.0.0.1', 0), rs.Handler)
        server.daemon_threads = True
        __import__('threading').Thread(target=server.serve_forever, daemon=True).start()
        js('T.base = arguments[0]; await sleep(800); return true;', f'http://127.0.0.1:{server.server_address[1]}')
        js(rs.SETUP, rs.SIDEBAR)
        js(rs.PREVIEW_TREE)
        js(rs.OPEN_SETTINGS, mod_id)
        js("Services.prefs.clearUserPref('better-zen-folders.preset-colour-8'); return true;")
        state = lambda: z.m.chrome(STATE)

        st = state()
        check('both settings drawn, dropdowns hidden, saved choices marked',
              st['rows']['preview'] == {'groups': 1, 'dropdown': 'none', 'dropdownLabel': 'All Open', 'checked': ['All Open'], 'tabStops': ['All Open']}
              and st['rows']['sticky']['checked'] == ['Line Under the Icon'] and st['rows']['sticky']['dropdown'] == 'none'
              and st['sheets'] == 1, st)

        x.click(z.m, CHOICE.format(row='preview-subfolders', label='All Closed'))
        st = state()
        real = js(REAL_PREVIEW)
        check('a real click on All Closed saves it, and the real preview opens with Media closed',
              st['preview'] == 'collapsed' and st['rows']['preview']['checked'] == ['All Closed']
              and st['rows']['preview']['dropdownLabel'] == 'All Closed' and st['focus'] == 'All Closed'
              and real['rows'] == ['Home budget', 'Shopping list', '> Media'], {'state': st, 'real': real})

        x.focus_x_window(z.m)
        js("gBrowser.selectedTab = T.settings.tab; await sleep(400); return true;")
        x.click(z.m, CHOICE.format(row='sticky-marker', label='Folded Corner'))
        st = state()
        side = js(SIDEBAR_MARKER)
        check('a real click on Folded Corner saves it, and the Sticky tab in the sidebar gets the corner',
              st['sticky'] == 'corner' and st['rows']['sticky']['checked'] == ['Folded Corner']
              and side['toggle'] != 'underline' and side['ear'] == '1' and not side['underline'], {'state': st, 'sidebar': side})

        x.click(z.m, CHOICE.format(row='preview-subfolders', label='All Closed'))
        seen = []
        for key, want in (('Right', ('hide', 'Not Shown')), ('Left', ('collapsed', 'All Closed')),
                          ('Left', ('children', 'First Level Open')), ('End', ('hide', 'Not Shown')),
                          ('Home', ('expanded', 'All Open'))):
            x.xdo('key', key, pause=0.6)
            st = state()
            seen.append([key, st['preview'], st['focus'], (st['preview'], st['focus']) == want])
        check('keys: Right, Left, Left, End, Home move the focus and save each choice', all(s[3] for s in seen), seen)

        x.xdo('key', 'Tab', pause=0.6)
        out = state()['focus']
        x.xdo('key', 'shift+Tab', pause=0.6)
        back = state()
        check('Tab leaves the group in one step; Shift+Tab comes back to the chosen one',
              out not in ('All Open', 'First Level Open', 'All Closed', 'Not Shown') and back['focus'] == 'All Open'
              and back['rows']['preview']['tabStops'] == ['All Open'], {'afterTab': out, 'back': back['focus']})

        z.m.chrome(f"Services.prefs.setStringPref('{P}preview-subfolders', 'children'); return 1")
        time.sleep(0.5)
        st = state()
        check('a choice saved in about:config moves the mark', st['rows']['preview']['checked'] == ['First Level Open']
              and st['rows']['preview']['tabStops'] == ['First Level Open'], st['rows']['preview'])

        # Loaded a second time without unloading first (Sine #790): a classic script in the
        # disposable profile's sine-mods folder imports the mod's script again into the page.
        helper = z.profile / 'chrome' / 'sine-mods' / 'bzf-import-again.js'
        helper.write_text(f'import("chrome://sine/content/{mod_id}/scripts/better-zen-folders.uc.mjs?v=again" + Date.now());\n')
        js("const s = await ChromeUtils.compileScript('chrome://sine/content/bzf-import-again.js');"
           " s.executeInGlobal(T.settings.w); await sleep(1500); return true;")
        st = state()
        check('loaded a second time without unload: one control per setting, one style sheet',
              st['rows']['preview']['groups'] == 1 and st['rows']['sticky']['groups'] == 1 and st['sheets'] == 1
              and st['rows']['preview']['dropdown'] == 'none', st)
        x.click(z.m, CHOICE.format(row='preview-subfolders', label='Not Shown'))
        st = state()
        check('the second copy works: a click saves Not Shown', st['preview'] == 'hide'
              and st['rows']['preview']['checked'] == ['Not Shown'], st['rows']['preview'])

        js("const s = await ChromeUtils.compileScript('chrome://userscripts/content/services/module_loader.mjs');"
           " s.executeInGlobal(T.settings.w); await sleep(2000); return true;")
        st = state()
        check("Sine's own reload of the mods: one control per setting, one style sheet",
              st['rows']['preview']['groups'] == 1 and st['rows']['sticky']['groups'] == 1 and st['sheets'] == 1, st)

        js("T.settings.w.__betterZenFoldersSettingsCleanup(); await sleep(500); return true;")
        st = state()
        check('unload: no control, no style sheet, the dropdowns back',
              st['rows']['preview']['groups'] == 0 and st['rows']['sticky']['groups'] == 0 and st['sheets'] == 0
              and st['rows']['preview']['dropdown'] == '' and st['rows']['sticky']['dropdown'] == '', st)
        server.shutdown()
    print(f'{sum(results)} of {len(results)} passed' if all(results) else 'FAILED', flush=True)
    return 0 if all(results) else 1


if __name__ == '__main__':
    sys.exit(main())

"""Native check of 0.2.14's Icon Alignment removal, in disposable headless Zens (Linux/WSL).

    python3 -I development/context-menu-editor/tools/native-retired-options-check.py

A fresh profile starts with settings as 0.2.13 saved them: Icon Alignment set to Right at a
14 px Icon Size (where it moved icons), plus other choices. It checks that:
- the first start clears iconAlignment once and leaves every other byte as it was;
- the Tab menu keeps the other choices, and the icon sits centred in its space;
- the editor's Appearance panel has no Icon Alignment control;
- a second start of the same profile leaves the cleaned settings exactly as they are.
Prints a JSON result; exits 1 if any check fails. Uses the built context-menu-editor/ folder.
"""
import json, shutil, sys, time
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
MOD = REPO / 'context-menu-editor'
sys.path.insert(0, str(REPO / 'development' / 'tools'))
import zenprobe  # noqa: E402

PREF = 'extension.context-menu-editor.settings'
CLEAN = {'version': 1,
         'options': {'enabled': True, 'showIcons': True, 'iconPack': 'fluent', 'iconSize': 14, 'iconGap': 8,
                     'rowSpacing': 2, 'rounded': True, 'hoverShade': False, 'separatorOpacity': 0.5,
                     'monochromeExtensions': False, 'hideUnavailable': False, 'shiftBypass': True,
                     'showSeparators': True, 'preferCleanLinks': False},
         'roots': {'tabContextMenu': {'children': ['context_reloadTab'], 'records': {'context_reloadTab': {
             'kind': 'command', 'hidden': False, 'removed': False, 'showIcon': True, 'name': 'Refresh'}}}}}
# As 0.2.13 wrote it: iconAlignment between iconSize and iconGap.
OLD = json.loads(json.dumps(CLEAN))
OLD['options'] = {k: v for k, v in [*list(CLEAN['options'].items())[:4], ('iconAlignment', 'right'),
                                    *list(CLEAN['options'].items())[4:]]}

WRAP = ('const args = arguments; return (async (arguments) => { const sleep = ms => new Promise(r => setTimeout(r, ms));'
        'const until = async (f, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = f(); if (v) return v; await sleep(150); } throw new Error("timed out"); };'
        '%s })(args);')

MENU = '''
await until(() => window.__contextMenuEditor?.controller); await sleep(1500);
const {event: nativeEvent} = ChromeUtils.importESModule('chrome://remote/content/shared/webdriver/Event.sys.mjs');
// A fresh profile starts on Zen's hidden placeholder tab, which has no bounds: use a real tab.
const tab = gBrowser.addTab('about:blank#cme-retired', {triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal()});
gBrowser.selectedTab = tab; await until(() => tab.getBoundingClientRect().width > 0);
const menu = document.getElementById('tabContextMenu'), r = tab.getBoundingClientRect();
await nativeEvent.synthesizeMouseAtPoint(r.x + r.width / 2, r.y + r.height / 2, {type: 'contextmenu', button: 2}, window);
await until(() => menu.state === 'open'); await sleep(800);
const row = document.getElementById('context_reloadTab'), deco = row.querySelector(':scope > .cme-decoration'), img = deco?.querySelector('img');
const d = deco?.getBoundingClientRect(), i = img?.getBoundingClientRect();
const result = {label: row.getAttribute('label'), justify: deco && getComputedStyle(deco).justifyContent,
  slot: d && [d.left, d.width], icon: i && [i.left, i.width],
  alignVar: menu.style.getPropertyValue('--cme-icon-align'), hoverAttr: menu.getAttribute('data-cme-hover')};
menu.hidePopup(); await sleep(400);
return result;
'''

PANEL = '''
const t = gBrowser.addTrustedTab('about:preferences'); gBrowser.selectedTab = t;
const doc = () => t.linkedBrowser.contentWindow?.document;
const gear = () => doc()?.querySelector('.sineItem[mod-id="context-menu-editor"] .sineItemConfigureButton');
await until(gear, 20000); t.linkedBrowser.contentWindow.gotoPref('paneSineMods'); await sleep(800);
gear().click(); await sleep(1500);
const ed = () => doc().querySelector('[mod-id="context-menu-editor"] .cme-settings');
await until(ed); ed().querySelector('[data-cme-toolbar="appearance"]').click(); await sleep(500);
const pop = ed().querySelector('.cme-popover'); pop.querySelector('.cme-appearance-more').open = true; await sleep(300);
return {control: Boolean(pop.querySelector('[data-option="iconAlignment"]')), mentions: /Alignment/.test(pop.textContent),
  size: pop.querySelector('[data-option="iconSize"]')?.value, hover: pop.querySelector('[data-option="hoverShade"]')?.checked,
  title: doc().querySelector('[mod-id="context-menu-editor"] dialog')?.textContent.match(/v0\\.\\d+\\.\\d+/)?.[0]};
'''


def main():
    old_raw, clean_raw = json.dumps(OLD, separators=(',', ':')), json.dumps(CLEAN, separators=(',', ':'))
    checks, details = {}, {}
    profile = None
    try:
        with zenprobe.Zen('cme-retired', mods=[MOD], prefs={PREF: old_raw}) as z:
            profile = z.profile
            z.ready()
            js = lambda body, *a: z.m.chrome(WRAP % body, *a)
            first = js('await until(() => window.__contextMenuEditor); return Services.prefs.getStringPref(arguments[0], "");', PREF)
            checks['firstStartClearsOnlyIconAlignment'] = first == clean_raw
            menu = js(MENU)
            details['menu'] = menu
            checks['otherChoicesKept'] = menu['label'] == 'Refresh' and menu['hoverAttr'] == 'false'
            checks['iconCentred'] = (menu['justify'] == 'center' and menu['alignVar'] == '' and menu['icon'][1] == 14
                                     and abs(menu['icon'][0] - menu['slot'][0] - (menu['slot'][1] - 14) / 2) < 0.6)
            panel = js(PANEL)
            details['panel'] = panel
            checks['appearanceHasNoIconAlignment'] = not panel['control'] and not panel['mentions']
            checks['appearanceShowsSavedChoices'] = panel['size'] == '14' and panel['hover'] is False
            checks['openingEditorWritesNothing'] = js('return Services.prefs.getStringPref(arguments[0], "");', PREF) == clean_raw
            z.close(graceful=True)
        with zenprobe.Zen('cme-retired-2', profile=profile, sine=False) as z:
            z.ready()
            js = lambda body, *a: z.m.chrome(WRAP % body, *a)
            second = js('await until(() => window.__contextMenuEditor); await sleep(1500); return Services.prefs.getStringPref(arguments[0], "");', PREF)
            checks['secondStartLeavesSettingsAsTheyAre'] = second == clean_raw
            details['version'] = js('return 1;')
    finally:
        if profile and Path(profile).exists():
            shutil.rmtree(profile, ignore_errors=True)
    failed = [k for k, v in checks.items() if not v]
    print(json.dumps({'checks': checks, 'failed': failed, 'details': details}, indent=1))
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())

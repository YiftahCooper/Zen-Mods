"""Native check of the retired options, Icon Alignment (0.2.14) and Hover Shading (0.2.15), in
disposable headless Zens (Linux/WSL).

    python3 -I development/context-menu-editor/tools/native-retired-options-check.py

The mod ignores a saved Icon Alignment or Hover Shading and never writes the saved settings to
remove them. Settings as 0.2.13 could have saved them (Icon Alignment Right at a 14 px Icon
Size, where it moved icons, Hover Shading off, then on in a second run, Reload Tab renamed,
formatted by hand with a number spelled 5e-1) are planted in a running disposable Zen, which
then quits. It checks that:
- prefs.js on disk holds them byte-for-byte after that first process exits;
- on the next start, with them loaded from disk, the Tab menu keeps the other choices and
  the icon sits centred in its space;
- the menu has no Hover Shading attribute (so Zen's own highlight shows; the picture check is
  hover-highlight-check.py);
- the editor's Appearance panel has no Icon Alignment or Hover Shading control and shows the
  saved Icon Size;
- nothing writes the settings: the live value, and prefs.js after the second process exits,
  are still byte-for-byte the planted ones.
Prints a JSON result; exits 1 if any check fails. Uses the built context-menu-editor/ folder.
"""
import json, re, shutil, sys, time
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
MOD = REPO / 'context-menu-editor'
sys.path.insert(0, str(REPO / 'development' / 'tools'))
import zenprobe  # noqa: E402

PREF = 'extension.context-menu-editor.settings'
# As a 0.2.13 user could have it: Icon Alignment set, formatted by hand.
OLD_RAW = """{ "version": 1,
  "options": { "iconSize": 14, "iconAlignment": "right", "hoverShade": HOVER, "separatorOpacity": 5e-1 },
  "roots": { "tabContextMenu": { "children": ["context_reloadTab"],
    "records": { "context_reloadTab": { "kind": "command", "hidden": false, "removed": false, "showIcon": true, "name": "Refresh" } } } } }"""


def on_disk(profile):
    """The settings pref as prefs.js holds it, or None."""
    for line in (Path(profile) / 'prefs.js').read_text(encoding='utf-8').splitlines():
        m = re.fullmatch(r'user_pref\("' + re.escape(PREF) + r'", (".*")\);', line)
        if m:
            return json.loads(m.group(1))
    return None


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
  size: pop.querySelector('[data-option="iconSize"]')?.value, hover: Boolean(pop.querySelector('[data-option="hoverShade"]')),
  hoverMentions: /Shading|shade/i.test(pop.textContent),
  title: doc().querySelector('[mod-id="context-menu-editor"] dialog')?.textContent.match(/v0\\.\\d+\\.\\d+/)?.[0]};
'''


def main():
    checks, details = {}, {}
    for hover in ('false', 'true'):
        c, d = run(OLD_RAW.replace('HOVER', hover))
        checks.update({f'{k}[hoverShade={hover}]': v for k, v in c.items()})
        details[f'hoverShade={hover}'] = d
    failed = [k for k, v in checks.items() if not v]
    print(json.dumps({'checks': checks, 'failed': failed, 'details': details}, indent=1))
    return 1 if failed else 0


def run(OLD_RAW):
    checks, details = {}, {}
    profile = None
    live = 'return Services.prefs.getStringPref(arguments[0], "");'
    try:
        with zenprobe.Zen('cme-retired', mods=[MOD]) as z:
            profile = z.profile
            z.ready()
            js = lambda body, *a: z.m.chrome(WRAP % body, *a)
            js('await until(() => window.__contextMenuEditor?.controller);'
               'Services.prefs.setStringPref(arguments[0], arguments[1]); await sleep(1500); return 1;', PREF, OLD_RAW)
            checks['plantedValueNotRewrittenWhileRunning'] = js(live, PREF) == OLD_RAW
            z.close(graceful=True)
        checks['onDiskAfterFirstExit'] = on_disk(profile) == OLD_RAW
        with zenprobe.Zen('cme-retired-2', profile=profile, sine=False) as z:
            z.ready()
            js = lambda body, *a: z.m.chrome(WRAP % body, *a)
            checks['loadedFromDiskUntouched'] = js('await until(() => window.__contextMenuEditor); await sleep(1500);' + live, PREF) == OLD_RAW
            menu = js(MENU)
            details['menu'] = menu
            checks['otherChoicesKept'] = menu['label'] == 'Refresh'
            checks['noHoverShadingOnMenu'] = menu['hoverAttr'] is None
            checks['iconCentred'] = (menu['justify'] == 'center' and menu['alignVar'] == '' and menu['icon'][1] == 14
                                     and abs(menu['icon'][0] - menu['slot'][0] - (menu['slot'][1] - 14) / 2) < 0.6)
            panel = js(PANEL)
            details['panel'] = panel
            checks['appearanceHasNoIconAlignment'] = not panel['control'] and not panel['mentions']
            checks['appearanceHasNoHoverShading'] = not panel['hover'] and not panel['hoverMentions']
            checks['appearanceShowsSavedChoices'] = panel['size'] == '14'
            checks['noWriteWhileRunning'] = js(live, PREF) == OLD_RAW
            z.close(graceful=True)
        checks['onDiskAfterSecondExit'] = on_disk(profile) == OLD_RAW
    finally:
        if profile and Path(profile).exists():
            shutil.rmtree(profile, ignore_errors=True)
    return checks, details


if __name__ == '__main__':
    sys.exit(main())

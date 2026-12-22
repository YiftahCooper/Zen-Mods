"""Check four Sine settings panels in disposable Zen. Run through heavy in WSL.

    development/tools/run-test.sh python3 development/tools/check_settings_layout.py --shots
    development/tools/run-test.sh python3 development/tools/check_settings_layout.py --dark-rtl

Use ZENPROBE_ZEN, ZENPROBE_SINE and ZENSHOT_DISPLAY as for zenshot.py.
--shots writes double-resolution crops to .backup-scratch/settings-layout.
Inspect them before copying each one to <mod>/screenshots/settings.png.
"""
import argparse
import json
import os
from pathlib import Path
import shutil

from zenshot import Screen
from zenprobe import HERE, REPO


# Mod folder, maximum width, visible preview images and inline eye icons.
PANELS = {
    'glance-controls': (620, 10, 0),
    'glance-bubbles': (580, 2, 0),
    'define-word': (660, 0, 2),
    'zen-icons': (580, 0, 0),
}

OPEN = """
const prev = document.querySelector('dialog[open]');
if (prev) prev.close();
const item = document.querySelector('.sineItem[mod-id="' + arguments[0] + '"]');
item.querySelector('.sineItemConfigureButton').click();
await sleep(650);
document.activeElement?.blur();
await sleep(100);
const dialog = item.querySelector('dialog[open]');
await Promise.allSettled(dialog.getAnimations().map(a => a.finished));
const r = dialog.getBoundingClientRect();
return [w.mozInnerScreenX + r.x, w.mozInnerScreenY + r.y, r.width, r.height];
"""

CHECK = """
const d = document.querySelector('dialog[open]'), b = d.getBoundingClientRect();
const all = s => Array.from(d.querySelectorAll(s)).filter(e => e.getBoundingClientRect().width);
const cut = all('label, h3, button, menulist, input, output, p, .separator-label').filter(e => {
  // Choices live in a separate popup. Measure the current selection below.
  if (e.closest('menupopup')) return false;
  const r = e.getBoundingClientRect();
  return r.left < b.left - 1 || r.right > b.right + 1 || e.scrollWidth > e.clientWidth + 1;
}).map(e => [e.id || e.textContent.slice(0, 35) || e.localName, e.className, e.scrollWidth, e.clientWidth]);
for (const list of all('menulist')) {
  const label = list.shadowRoot?.getElementById('label');
  if (label && (label.scrollWidth > label.clientWidth + 1 ||
      label.scrollHeight > label.clientHeight + 1)) cut.push(list.value);
}
const images = all('img').filter(e => e.complete && e.naturalWidth > 0);
const eyes = all('.dw-key-reveal svg');
return {page: w.innerWidth, width: Math.round(b.width), overflow: d.scrollWidth - d.clientWidth,
        cut, images: images.length, eyes: eyes.length, scroll: d.scrollHeight - d.clientHeight};
"""


def run(args):
    output = HERE / 'settings-layout'
    if args.shots:
        output.mkdir(parents=True, exist_ok=True)
    display = os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:93')
    prefs = {'ui.systemUsesDarkTheme': int(args.dark_rtl), 'zen.updates.last-version': '1.26b'}
    if args.dark_rtl:
        prefs['intl.l10n.pseudo'] = 'bidi'
    with Screen(size=(1780, 1060), scale=2 if args.shots else 1, display=display) as screen, \
            screen.zen('settings-layout', mods=[REPO / m for m in PANELS], prefs=prefs) as z:
        z.ready()
        screen.fit(z)
        z.m.chrome("""const tab = gBrowser.addTrustedTab('about:preferences#sineMods');
          gBrowser.selectedTab = tab;
          return (async () => {
            for (let i = 0; i < 150 && !tab.linkedBrowser.contentDocument?.querySelector(
              '.sineItem[mod-id="zen-icons-local"] .sineItemConfigureButton'); i++)
                await new Promise(r => setTimeout(r, 100));
            tab.linkedBrowser.contentWindow.gotoPref('paneSineMods');
            await new Promise(r => setTimeout(r, 800));
          })();""")

        def js(body, *values):
            return z.m.chrome("""return (async function() {
              const w = gBrowser.selectedBrowser.contentWindow, document = w.document;
              const sleep = ms => new Promise(r => setTimeout(r, ms));
              """ + body + '}).apply(null, arguments);', *values)

        print(js("return [Services.appinfo.version, Services.appinfo.appBuildID, w.getComputedStyle(document.body).direction];"))
        failures = []
        for width, zoom in ((1780, 1), (840, 1), (840, 2), (640, 2)):
            js("""document.querySelector('dialog[open]')?.close();
              window.resizeTo(arguments[0], arguments[0] === 1780 ? 1060 : 650);
              ZoomManager.setZoomForBrowser(gBrowser.selectedBrowser, arguments[1]);
              await sleep(600);""", width, zoom)
            for folder, (cap, images, eyes) in PANELS.items():
                uid = json.loads((REPO / folder / 'theme.json').read_text())['id']
                box = js(OPEN, uid)
                result = js(CHECK)
                print(width, zoom, folder, result, flush=True)
                if (result['width'] > min(cap, result['page']) or result['overflow'] > 1
                        or result['cut'] or result['images'] != images or result['eyes'] != eyes):
                    failures.append((width, zoom, folder))
                if args.shots and width == 1780:
                    assert result['scroll'] == 0, folder
                    # Xvfb can still show the previous frame on a busy system.
                    js('await sleep(1400);')
                    screen.grab(output / f'{folder}.png', crop=box)
                if folder == 'glance-bubbles':
                    # Exercise the longest label too. Changing the displayed
                    # selection alone must leave the saved default untouched.
                    values = js('''const menu = document.querySelector('#glance-bubbles-open-mode menulist');
                      const values = [menu.value, ...Array.from(menu.querySelectorAll('menuitem'), m => m.value)];
                      menu.value = 'replace'; await sleep(100); return values;''')
                    assert values == ['expanded', 'expanded', 'replace', 'stack'], values
                    longest = js(CHECK)
                    assert not longest['cut'] and longest['overflow'] <= 1, longest
                    js('''document.querySelector('#glance-bubbles-open-mode menulist').value = 'expanded';
                      if (Services.prefs.getStringPref('glance.bubbles.open-mode') !== 'expanded')
                        throw new Error('Settings preview changed the saved default');''')
    if z.p.poll() is not None:
        shutil.rmtree(z.profile)
    if failures:
        raise SystemExit(f'Layout failures: {failures}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dark-rtl', action='store_true')
    parser.add_argument('--shots', action='store_true')
    run(parser.parse_args())

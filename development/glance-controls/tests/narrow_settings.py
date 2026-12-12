"""Check both Glance settings panels in a narrow preferences tab at 200% zoom.

Run with heavy python3 development/glance-controls/tests/narrow_settings.py.
Pass --keep to save screenshots under .backup-scratch/glance-narrow.
"""
import os
from pathlib import Path
import shutil
import sys

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / 'development' / 'tools'))
from zenshot import Screen

SETUP = """
const tab = gBrowser.addTrustedTab('about:preferences');
gBrowser.selectedTab = tab;
for (let i = 0; i < 150 && !tab.linkedBrowser.contentWindow?.document?.querySelector('.sineItem[mod-id="glance-button-position"]'); i++) await sleep(100);
tab.linkedBrowser.contentWindow.gotoPref('paneSineMods');
await sleep(600);
ZoomManager.setZoomForBrowser(tab.linkedBrowser, 2);
await sleep(500);
"""
MEASURE = """
const w = gBrowser.selectedBrowser.contentWindow;
window.resizeBy(2 * (arguments[0] - w.innerWidth), 0);
await sleep(600);
const d = w.document.querySelector('dialog[open]');
const content = d.querySelector('.sineItemPreferenceDialogContent');
const sliders = [...d.querySelectorAll('input[type=range]')];
const controls = [...d.querySelectorAll('input[type=range], output, menulist, button')];
const box = d.getBoundingClientRect();
const fits = controls.every(c => {
  const r = c.getBoundingClientRect();
  return !r.width || (r.left >= box.left && r.right <= box.right);
});
const label = d.querySelector('menulist')?.shadowRoot?.getElementById('label');
const readable = !label || label.scrollWidth <= label.clientWidth + 1;
return [w.innerWidth, sliders.filter(s => s.clientWidth >= 80).length,
        content.scrollWidth - content.clientWidth, fits, readable];
"""


def main():
    out = ROOT / '.backup-scratch' / 'glance-narrow'
    out.mkdir(parents=True, exist_ok=True)
    mods = [ROOT / 'glance-controls', ROOT / 'glance-bubbles']
    display = os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:93')
    with Screen(size=(1380, 760), display=display) as s, s.zen('glance-narrow', mods=mods) as z:
        z.ready()
        s.fit(z)

        def js(source, *args):
            return z.m.chrome('return (async function() {const sleep = ms => new Promise(r => setTimeout(r, ms));'
                              + source + '}).apply(null, arguments);', *args)

        js(SETUP)
        for mod, count in [('glance-bubbles', 1), ('glance-button-position', 2)]:
            # First draw in a short window, before a resize could correct it.
            js("""window.resizeBy(2 * (223 - gBrowser.selectedBrowser.contentWindow.innerWidth), 440 - window.outerHeight);
               await sleep(550);""")
            js("""const d = gBrowser.selectedBrowser.contentWindow.document;
               d.querySelector('.sineItem[mod-id="' + arguments[0] + '"] .sineItemConfigureButton').click();
               await sleep(600);""", mod)
            first = js("""const d = gBrowser.selectedBrowser.contentWindow.document;
               const frame = d.querySelector('dialog[open] .gcp-window');
               return frame ? [frame.clientWidth, frame.parentElement.clientWidth] : null;""")
            if count == 2:
                assert first and 0 < first[0] <= first[1], first
            js("window.resizeTo(1380, 760); await sleep(600);")
            for width in (540, 400, 320, 223):
                result = js(MEASURE, width)
                if '--keep' in sys.argv:
                    s.grab(out / f'{mod}-{width}.png')
                assert result == [width, count, 0, True, True], (mod, width, result)
                print('PASS', mod, width)
            js("""gBrowser.selectedBrowser.contentWindow.document.querySelector('dialog[open]').close();
               window.resizeTo(1380, 760); await sleep(700);""")
    if z.p.poll() is not None:
        shutil.rmtree(z.profile)


if __name__ == '__main__':
    main()

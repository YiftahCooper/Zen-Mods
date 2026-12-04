"""Screenshots of Glance Bubbles next to Glance Controls, in a disposable headless Zen.

Run: python3 -I development/glance-bubbles/tools/screenshots.py <output folder>
Writes 1-glance.png (the Minimise button), 2-bubbles.png, 3-focus.png and 4-settings.png
(the size slider in Sine's settings).
"""
import base64, sys, time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tests'))
from native_bubbles import BASE, LIB, MOD, REPO, WRAP, Zen, srv  # noqa: E402

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
try:
    with Zen('gb-shot', mods=[REPO / 'glance-controls', MOD]) as z:
        z.ready()
        time.sleep(2)
        z.m.chrome('window.resizeTo(1280, 800); return 1;')
        time.sleep(1)
        z.m.chrome(LIB)

        def shot(name):
            z.m.command('Marionette:SetContext', {'value': 'chrome'})
            png = z.m.command('WebDriver:TakeScreenshot', {'full': False})['value']
            (out / f'{name}.png').write_bytes(base64.b64decode(png))

        z.m.chrome(WRAP % '''await T.home(arguments[0]); await T.glance(arguments[1]); await sleep(800); return 1;''',
                   BASE + '/home-page', BASE + '/glance-page')
        shot('1-glance')
        z.m.chrome(WRAP % '''await T.clickMinimise(); await sleep(300); await T.glance(arguments[0], false); await T.clickMinimise();
            await sleep(400); return 1;''', BASE + '/slow?ms=6000')
        shot('2-bubbles')
        z.m.chrome(WRAP % '''T.bubbles()[0].focus(); await sleep(300); return 1;''')
        shot('3-focus')
        z.m.chrome(WRAP % '''const t = gBrowser.addTrustedTab('about:preferences'); gBrowser.selectedTab = t;
            const item = () => t.linkedBrowser.contentWindow?.document?.querySelector('.sineItem[mod-id="glance-bubbles"] .sineItemConfigureButton');
            await until(() => item(), 10000); t.linkedBrowser.contentWindow.gotoPref('paneSineMods'); await sleep(500);
            item().click(); await sleep(500); return 1;''')
        shot('4-settings')
finally:
    srv.shutdown()

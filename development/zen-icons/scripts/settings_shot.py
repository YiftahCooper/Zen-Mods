"""Screenshot Zen Icons' settings window (Sine's dialog for the mod), from a disposable Zen.

Run (WSL, numpy needed, so no -I):

    ZENSHOT_DISPLAY=127.0.0.1:92 python3 development/zen-icons/scripts/settings_shot.py <out folder> [--dark] [--width <px>] [--mod <folder>]

Writes settings.png (the whole dialog, scrolled into one picture if it is taller than
the window) to <out folder>. --mod picks another copy of the mod folder (default
zen-icons/ in this checkout), for example a checkout of main for a "before" picture.
Uses a fresh disposable profile and the private Xvfb screen; touches nothing else.
"""
import configparser, os, sys, time
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / 'development' / 'tools'))
from zenshot import Screen  # noqa: E402
import zenprobe  # noqa: E402

WRAP = ('const args = arguments; return (async (arguments) => { const sleep = ms => new Promise(r => setTimeout(r, ms));'
        'const until = async (f, ms = 10000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = f(); if (v) return v; await sleep(150); } throw new Error("timed out"); };'
        '%s })(args);')


def main(argv):
    out = Path(argv[0])
    dark = '--dark' in argv
    mod = Path(argv[argv.index('--mod') + 1]) if '--mod' in argv else REPO / 'zen-icons'
    width = int(argv[argv.index('--width') + 1]) if '--width' in argv else 1280
    mod_id = __import__('json').loads((mod / 'theme.json').read_text())['id']
    out.mkdir(parents=True, exist_ok=True)
    app = configparser.ConfigParser()
    app.read(Path(zenprobe.ZEN).parent / 'application.ini')
    prefs = {'ui.systemUsesDarkTheme': 1 if dark else 0, 'sine.is-cosine': False,
             'zen.updates.last-build-id': app['App']['BuildID'], 'zen.updates.last-version': app['App']['Version']}
    with Screen(scale=2, size=(1280, 1000), display=os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:92')) as s, \
            s.zen('zen-icons-settings', mods=[mod], prefs=prefs) as z:
        z.ready()
        time.sleep(2)
        js = lambda body, *a: z.m.chrome(WRAP % body, *a)
        js('window.moveTo(0, 0); window.resizeTo(arguments[0], 1000); await sleep(800); return 1;', width)
        # Settings -> Sine Mods -> the mod's settings (gear) button, as a user would.
        box = js('''const id = arguments[0];
            const t = gBrowser.addTrustedTab('about:preferences'); gBrowser.selectedTab = t;
            const win = () => t.linkedBrowser.contentWindow;
            const gear = () => win()?.document?.querySelector(`.sineItem[mod-id="${id}"] .sineItemConfigureButton`);
            await until(gear, 15000); win().gotoPref('paneSineMods'); await sleep(800);
            gear().click(); await sleep(1500);
            const dialog = win().document.querySelector(`.sineItem[mod-id="${id}"] dialog`);
            dialog.style.maxHeight = 'none';
            for (const el of dialog.querySelectorAll('*')) if (el.scrollHeight > el.clientHeight + 4 && getComputedStyle(el).overflowY !== 'visible') el.style.maxHeight = 'none';
            win().document.activeElement?.blur(); await sleep(600);
            const r = dialog.getBoundingClientRect();
            return [win().mozInnerScreenX + r.left, win().mozInnerScreenY + r.top, r.width, r.height];''', mod_id)
        x, y, w, h = box
        # 1 px round the dialog: a wider margin shows dimmed page text cut at the edge.
        name = ('settings-dark' if dark else 'settings') + (f'-{width}' if width != 1280 else '') + '.png'
        print(name, box, s.grab(out / name, crop=(x - 1, y - 1, w + 2, min(h + 2, 1000 - y + 1))), flush=True)


if __name__ == '__main__':
    main(sys.argv[1:])

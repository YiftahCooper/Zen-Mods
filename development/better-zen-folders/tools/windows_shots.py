"""Before/after picture for 0.3.39: two synced Zen windows side by side, Pin URL chosen
in the left one. 0.3.38 shows the pin before the tab's name only in the left window;
0.3.39 shows it in both. The picture is the two sidebars, cropped to the folder, side by side. Fictional content (the README's Work folder and Weekly plan).

    python3 -I development/better-zen-folders/tools/windows_shots.py PACKAGE_DIR OUT.png [--dark]

Draws on a private Xvfb screen (zenshot.py; ZENSHOT_DISPLAY, default 127.0.0.1:91) in a
disposable profile, then stops Zen and deletes the profile.
"""
import base64, json, shutil, sys, time
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / 'development' / 'tools'))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import os  # noqa: E402
import subprocess  # noqa: E402
import numpy as np  # noqa: E402
from zenshot import BIN, Screen, _env, _png, _xwd_to_rgb  # noqa: E402
from readme_screenshots import favicon  # noqa: E402

DISPLAY = os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:91')
SIZE = (1440, 760)   # device pixels; CSS 720 x 380 at scale 2
PREFS = {'better-zen-folders.folder-url-pins-consent-version': 1,
         'zen.pinned-tab-manager.restore-pinned-tabs-to-pinned-url': False,
         'zen.window-sync.enabled': True, 'zen.view.sidebar-expanded': True, 'sine.is-cosine': False}
LIGHT = {'ui.systemUsesDarkTheme': 0, 'layout.css.prefers-color-scheme.content-override': 1,
         'browser.theme.content-theme': 1, 'browser.theme.toolbar-theme': 1}
DARK = {'ui.systemUsesDarkTheme': 1, 'layout.css.prefers-color-scheme.content-override': 0,
        'browser.theme.content-theme': 0, 'browser.theme.toolbar-theme': 0}


def page(title, colour, icon):
    href = 'data:image/svg+xml;base64,' + base64.b64encode(favicon(colour, icon).encode()).decode()
    body = (f'<!doctype html><meta charset="utf-8"><title>{title}</title><link rel="icon" href="{href}">'
            f'<body style="font:16px sans-serif;margin:48px"><h1>{title}</h1>')
    return 'data:text/html;base64,' + base64.b64encode(body.encode()).decode()


BUILD = r"""const [plan, notes] = arguments;
const SP = Services.scriptSecurityManager.getSystemPrincipal();
const add = url => gBrowser.addTab(url, {triggeringPrincipal: SP, inBackground: true});
const a = add(plan), b = add(notes);
const until = async fn => { for (let i = 0; i < 200; i++) { if (fn()) return true; await new Promise(r => setTimeout(r, 50)); } return false; };
await until(() => a.label === 'Weekly plan' && b.label === 'Meeting notes' && a.id && b.id);
gZenFolders.createFolder([a, b], {label: 'Work'});
await until(() => SessionStore.shouldSaveTabsToGroup([a]));
const pins = window.__betterZenFoldersFolderPins;
for (const t of [a, b]) pins.store.write(t, false);
return a.id"""


def js(z, script, *args):
    return z.m.chrome('return (async (arguments) => {' + script + '})(arguments)', *args)


def handles(z):
    hs = z.m.command('WebDriver:GetWindowHandles')
    return hs if isinstance(hs, list) else hs['value']


def main(argv):
    pkg, out = Path(argv[0]).resolve(), Path(argv[1]).resolve()
    dark = '--dark' in argv
    prefs = {**PREFS, **(DARK if dark else LIGHT)}
    with Screen(size=SIZE, display=DISPLAY, scale=2) as s:
        z = s.zen('bzf-windows-shot', mods=[pkg], prefs=prefs)
        try:
            assert z.ready()
            z.m.sock.settimeout(120)
            z.m.command('WebDriver:SetTimeouts', {'script': 60000})
            w, h = s.css_size
            for _ in range(100):
                if z.m.chrome('return !!window.__betterZenFoldersFolderPins?.result'):
                    break
                time.sleep(0.2)
            z.m.chrome(f'window.moveTo(0, 0); window.resizeTo({w // 2}, {h}); return 1')
            tid = js(z, BUILD, page('Weekly plan', '#3b82f6', 'kanban'), page('Meeting notes', '#eab308', 'notebook-pen'))
            first = handles(z)[0]
            z.m.chrome('OpenBrowserWindow(); return 1')
            for _ in range(100):
                hs = [x for x in handles(z) if x != first]
                if hs:
                    break
                time.sleep(0.2)
            second = hs[0]
            z.m.command('WebDriver:SwitchToWindow', {'handle': second, 'focus': False})
            for _ in range(100):
                if z.m.chrome('return !!window.__betterZenFoldersFolderPins?.result'):
                    break
                time.sleep(0.2)
            z.m.chrome(f'window.moveTo({w // 2}, 0); window.resizeTo({w // 2}, {h}); return 1')
            time.sleep(1.5)
            z.m.command('WebDriver:SwitchToWindow', {'handle': first, 'focus': False})
            result = js(z, 'const r = await window.__betterZenFoldersFolderPins.policy.pin(gZenWorkspaces.allStoredTabs.find(t => t.id === arguments[0])); return JSON.stringify(r)', tid)
            time.sleep(1.5)
            where = {}
            for handle in (first, second):
                z.m.command('WebDriver:SwitchToWindow', {'handle': handle, 'focus': False})
                where[handle] = z.m.chrome(
                    "const f = gBrowser.tabGroups.find(g => g.label === 'Work'), r = f.getBoundingClientRect();"
                    "const side = document.getElementById('navigator-toolbox').getBoundingClientRect();"
                    "return [window.mozInnerScreenX + side.left, window.mozInnerScreenY + r.top, side.width, r.height]")
            data = subprocess.run([str(BIN / 'xwd'), '-root', '-silent'], env=_env(s.display),
                                  capture_output=True, check=True).stdout
            _, _, rgb = _xwd_to_rgb(data)
            k, parts = s.scale, []
            for handle in (first, second):
                x, y, sw, sh = where[handle]
                parts.append(rgb[int((y - 10) * k):int((y + sh + 10) * k), int(x * k):int((x + sw) * k)])
            height = min(p.shape[0] for p in parts)
            gap = np.full((height, 12 * k, 3), 128, dtype=rgb.dtype)
            image = np.ascontiguousarray(np.hstack([parts[0][:height], gap, parts[1][:height]]))
            _png(str(out), image.shape[1], image.shape[0], image.tobytes())
            print(json.dumps({'package': str(pkg), 'pin': result, 'out': str(out)}))
        finally:
            profile = z.profile
            z.close()
            shutil.rmtree(profile, ignore_errors=True)


if __name__ == '__main__':
    main(sys.argv[1:])

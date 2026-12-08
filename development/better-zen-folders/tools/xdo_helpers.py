"""Real mouse and keyboard input for native checks on a zenshot.py virtual screen (xdotool).

xdotool comes unpacked into scratch like Xvfb (see zenshot.py): set XDOTOOL, or put it
under <shared .backup-scratch>/xdo/root/usr/bin/xdotool. The display is ZENSHOT_DISPLAY.
"""
import json, os, subprocess, sys, time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / 'development' / 'tools'))
import zenprobe  # noqa: E402
from zenshot import _env  # noqa: E402

DISPLAY = os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:88')
XDO = Path(os.environ.get('XDOTOOL') or zenprobe.SHARED / 'xdo' / 'root' / 'usr' / 'bin' / 'xdotool')
XENV = _env(DISPLAY)
# The unpacked xdotool needs its own libxdo next to it.
XENV['LD_LIBRARY_PATH'] = f"{XDO.parents[1] / 'lib' / 'x86_64-linux-gnu'}:{XENV.get('LD_LIBRARY_PATH', '')}"

# Writes Zen's open delete question (text and the Delete button's screen centre) to a file.
WATCH_QUESTION = r"""const path = arguments[0];
const timer = setInterval(() => {
  try {
    const frame = gDialogBox?.dialog?._frame; const args = frame?.contentWindow?.arguments?.[0];
    const button = frame?.contentDocument?.querySelector('dialog')?.getButton('accept');
    const r = button?.getBoundingClientRect(); if (!args || !r?.width) return;
    const w = button.ownerDocument.defaultView;
    clearInterval(timer);
    IOUtils.writeJSON(path, {text: args.getProperty('text'),
      x: Math.round(w.mozInnerScreenX + r.left + r.width / 2), y: Math.round(w.mozInnerScreenY + r.top + r.height / 2)});
  } catch {}
}, 100);
setTimeout(() => clearInterval(timer), 15000); return 1"""


def pos_script(target):
    """A chrome script returning the screen centre (left part) of a CSS selector or 'js:' target."""
    find = f"document.querySelector({json.dumps(target)})" if not target.startswith('js:') else f"(() => {{ {target[3:]} }})()"
    return ("const el = " + find + ";\n"
            "if (!el || !el.getBoundingClientRect) return null; const r = el.getBoundingClientRect();\n"
            "if (!r.width || !r.height) return null; const w = el.ownerGlobal || el.ownerDocument.defaultView; let x = w.mozInnerScreenX, y = w.mozInnerScreenY;\n"
            "return [Math.round(x + r.left + Math.min(r.width / 2, 40)), Math.round(y + r.top + r.height / 2)];")


def xdo(*args, pause=0.4):
    subprocess.run([str(XDO), *args], env=XENV, check=True, capture_output=True)
    time.sleep(pause)


def focus_x_window(m):
    """Xvfb has no window manager: X focus follows the pointer, so a mouse move closes Zen's
    popups. Give the current window explicit X focus (found by a temporary title) first."""
    m.chrome("window.__savedTitle = document.title; document.title = 'BZF-NATIVE-FOCUS'; return 1")
    time.sleep(0.5)
    wid = subprocess.run([str(XDO), 'search', '--name', 'BZF-NATIVE-FOCUS'], env=XENV,
                         capture_output=True, text=True).stdout.split()
    m.chrome("document.title = window.__savedTitle; return 1")
    if not wid:
        raise RuntimeError('Zen window not found on the X display')
    xdo('windowraise', wid[0]); xdo('windowfocus', wid[0])
    m.chrome('window.focus(); gBrowser.selectedBrowser.focus(); return 1')


def click(m, target, wait=1.0, button='1'):
    pos = None
    for _ in range(30):
        pos = m.chrome(pos_script(target))
        if pos:
            break
        time.sleep(0.2)
    if not pos:
        raise RuntimeError(f'not visible: {target}')
    xdo('mousemove', str(pos[0]), str(pos[1])); xdo('click', button, pause=wait)

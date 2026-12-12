"""Run after the Xvfb setup in zenshot.py. Uses private screens only."""
import os
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from zenshot import ROOT, Screen


def check():
    display = os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:97')
    # Start once more after a forced stop to check the display is reusable.
    for kill in (True, False):
        with Screen(display=display, size=(640, 480)) as screen:
            pid = screen.p.pid
            # The process sees a private /usr/bin and link directory. Other
            # processes must see neither its links nor its temporary mounts.
            assert not any((ROOT / '.zenshot-bin').iterdir())
            assert Path(f'/proc/{pid}/root/usr/bin/xkbcomp').is_file()
            if kill:
                screen.p.kill()
                screen.p.wait(10)
        for prefix in ('realbin', 'newbin'):
            assert not Path(f'/tmp/zenshot-{prefix}-{pid}').exists()
        assert not any((ROOT / '.zenshot-bin').iterdir())
    print('PASS Xvfb released the temporary links after normal exit and a forced stop')


if __name__ == '__main__':
    check()

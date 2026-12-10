"""Run settings.js (real Sine settings window) in a disposable headless Zen on Linux/WSL.

    python3 development/zen-icons/tests/native/settings_linux.py [package folder]

The package folder defaults to dist/sine/zen-icons (npm run build:sine). Uses
development/tools/zenprobe.py: a fresh profile in .backup-scratch/, headless, with Sine.
Prints each check and exits non-zero on any failure.
"""
import json, sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(REPO / 'development' / 'tools'))
import zenprobe  # noqa: E402

PACKAGE = Path(sys.argv[1]) if len(sys.argv) > 1 else REPO / 'development' / 'zen-icons' / 'dist' / 'sine' / 'zen-icons'
SCRIPT = (Path(__file__).parent / 'settings.js').read_text()

with zenprobe.Zen('zen-icons-settings-check', mods=[PACKAGE]) as z:
    z.ready()
    z.m.command('Marionette:SetContext', {'value': 'chrome'})
    z.m.command('WebDriver:SetTimeouts', {'script': 120000})
    result = z.m.command('WebDriver:ExecuteAsyncScript', {'script': SCRIPT, 'args': []}).get('value')
for check in result.get('checks', []):
    print('PASS' if check['passed'] else 'FAIL', check['name'])
for error in result.get('errors', []):
    print('logged:', error)
if not result.get('passed'):
    print('FAIL', result.get('error'))
    sys.exit(1)
print('all settings checks passed')

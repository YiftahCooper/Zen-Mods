"""Minimal disposable Zen + Sine harness for Linux (WSL).

Starts Zen headless with a brand-new profile under .backup-scratch/zenprobe-profiles/,
controls it over Marionette, and refuses to touch any other profile.

Setup: development/tools/setup-linux-zen.sh, plus a Sine checkout at the pinned commit
(default ../Sine next to this repo; override with ZENPROBE_SINE). Override the Zen binary
with ZENPROBE_ZEN.

    from zenprobe import Zen
    with Zen('my-test') as z:
        z.ready()
        print(z.m.chrome('return Services.appinfo.version'))
"""
import json, os, shutil, socket, subprocess, sys, time
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
HERE = REPO / '.backup-scratch'
ZEN = Path(os.environ.get('ZENPROBE_ZEN', HERE / 'zen-1.25b-linux' / 'zen' / 'zen'))
SINE = Path(os.environ.get('ZENPROBE_SINE', REPO.parent / 'Sine'))
SINE_PIN = 'fb0bd4ca6af888f10648e126947f7d1f82228433'


class Marionette:
    def __init__(self, port, profile):
        self.sock = socket.create_connection(('127.0.0.1', port), timeout=1)
        self.sock.settimeout(60)
        self.buf = b''
        self.seq = 0
        try:
            self.read()
            self.command('WebDriver:NewSession', {'capabilities': {'alwaysMatch': {}}})
        except Exception:
            self.sock.close()
            raise
        self.profile = profile

    def read(self):
        while b':' not in self.buf:
            part = self.sock.recv(65536)
            if not part:
                raise EOFError('disconnected')
            self.buf += part
        n, self.buf = self.buf.split(b':', 1)
        n = int(n)
        while len(self.buf) < n:
            part = self.sock.recv(65536)
            if not part:
                raise EOFError('disconnected')
            self.buf += part
        pkt, self.buf = self.buf[:n], self.buf[n:]
        return json.loads(pkt)

    def command(self, name, params=None):
        self.seq += 1
        pkt = json.dumps([0, self.seq, name, params or {}]).encode()
        self.sock.sendall(str(len(pkt)).encode() + b':' + pkt)
        r = self.read()
        if r[2]:
            raise RuntimeError(r[2])
        return r[3]

    def chrome(self, script, *args):
        self.command('Marionette:SetContext', {'value': 'chrome'})
        return self.command('WebDriver:ExecuteScript', {'script': script, 'args': list(args)}).get('value')


class Zen:
    def __init__(self, name, sine=True, system_env=True, extra_args=(), prefs=None, profile=None):
        fresh = profile is None
        self.profile = Path(profile or HERE / 'zenprobe-profiles' / f'{name}-{time.time_ns()}').resolve()
        if not self.profile.is_relative_to(HERE.resolve()):
            raise RuntimeError('Disposable profiles must live in .backup-scratch/')
        self.profile.mkdir(parents=True, exist_ok=True)
        with socket.socket() as s:
            s.bind(('127.0.0.1', 0))
            self.port = s.getsockname()[1]
        p = {'marionette.port': self.port, 'remote.allowSystemAccess': True,
             'zen.welcome-screen.seen': True, 'browser.startup.page': 0,
             'browser.shell.checkDefaultBrowser': False, 'app.update.disabledForTesting': True,
             'datareporting.policy.dataSubmissionEnabled': False,
             'sine.auto-updates': False, 'sine.engine.auto-update': False}
        p.update(prefs or {})
        (self.profile / 'user.js').write_text(
            '\n'.join(f'user_pref({json.dumps(k)}, {json.dumps(v)});' for k, v in p.items()))
        if sine and fresh:
            # Same Sine code as the pinned commit? (The fork's main adds files outside src/.)
            paths = ['src', 'engine.json', 'locales']
            same = subprocess.run(['git', '-C', str(SINE), 'diff', '--quiet', SINE_PIN, '--', *paths],
                                  capture_output=True).returncode == 0
            untracked = subprocess.run(['git', '-C', str(SINE), 'status', '--porcelain', '--', *paths],
                                       capture_output=True, text=True).stdout.strip()
            same = same and not untracked
            if not same:
                print(f'warning: Sine code in {SINE} differs from the pinned {SINE_PIN[:7]}', file=sys.stderr)
            js = self.profile / 'chrome' / 'JS'
            shutil.copytree(SINE / 'src', js)
            shutil.copy(SINE / 'engine.json', js / 'engine.json')
            shutil.copytree(SINE / 'locales', js / 'locales')
            (self.profile / 'chrome' / 'sine-mods').mkdir()
            u = self.profile / 'chrome' / 'utils'
            u.mkdir()
            (u / 'chrome.manifest').write_text(
                'content userscripts ../JS/\ncontent locales ../JS/locales/\ncontent sine ../sine-mods/\n')
        env = dict(os.environ)
        env.pop('MOZ_REMOTE_ALLOW_SYSTEM_ACCESS', None)
        if system_env:
            env['MOZ_REMOTE_ALLOW_SYSTEM_ACCESS'] = '1'
        args = [str(ZEN), '-headless', '-no-remote', '-new-instance', '-marionette',
                '--remote-allow-system-access', '-profile', str(self.profile), *extra_args]
        self.log = open(self.profile / 'process.log', 'ab')
        self.p = subprocess.Popen(args, env=env, stdout=self.log, stderr=self.log)
        self.m = None
        deadline = time.monotonic() + 60
        while time.monotonic() < deadline:
            if self.p.poll() is not None:
                raise RuntimeError(f'Zen exited: {self.p.returncode}')
            time.sleep(0.3)
            try:
                self.m = Marionette(self.port, self.profile)
                break
            except (ConnectionRefusedError, socket.timeout, EOFError):
                pass
        if not self.m:
            self.close()
            raise RuntimeError('Marionette never came up')

    def ready(self):
        return self.m.chrome('return Promise.race([gZenWorkspaces.promiseInitialized.then(()=>true),'
                             'new Promise(r=>setTimeout(()=>r(false),20000))]);')

    def close(self, graceful=False):
        try:
            if self.m:
                self.m.command('Marionette:Quit', {'flags': ['eAttemptQuit' if graceful else 'eForceQuit']})
        except Exception:
            pass
        try:
            self.p.wait(timeout=20)
        except subprocess.TimeoutExpired:
            self.p.kill()
            self.p.wait()
        self.log.close()

    def __enter__(self):
        return self

    def __exit__(self, *a):
        self.close()

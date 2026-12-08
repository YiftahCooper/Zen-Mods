"""Screenshots of a disposable Zen on a private virtual screen (Xvfb), menus included.

Headless Zen can't show right-click menus or other pop-ups in a screenshot, because
they are separate windows. This runs Zen normally, but on an invisible Xvfb screen of
its own, and grabs the whole screen with xwd, so open menus appear in the picture.

Xvfb needs no installation: unpack the Ubuntu packages into scratch once (no sudo).
xvfb/run-xvfb.sh then starts it in a private mount namespace (unshare), listening on
TCP only, because WSL's /tmp/.X11-unix is read-only and Xvfb runs xkbcomp from a fixed path:

    D=.backup-scratch/xvfb; mkdir -p $D/debs && cd $D/debs
    apt-get download xvfb xserver-common x11-xkb-utils libxfont2 libfontenc1 \
        libxkbfile1 xkb-data x11-apps libunwind8
    for f in *.deb; do dpkg -x $f ../root; done

Use:

    from zenshot import Screen
    with Screen() as s, s.zen('my-shots', mods=[...]) as z:
        z.ready()
        ...                      # drive Zen with z.m.chrome(...)
        s.grab('out.png', crop=(x, y, w, h))   # crop is optional, in screen pixels

Never touches any other profile or the real desktop: DISPLAY points only at the
private screen, and profiles are zenprobe's disposable ones.

Two runs on one display would draw over each other and steal each other's clicks. Each
Screen therefore holds an exclusive lock on its display for the whole run, in one fixed,
machine-wide place (/tmp/zenshot-display-<number>.lock, so every clone and worktree sees
the same lock), released on exit, even after a crash, because the kernel drops it when
the process ends. It also refuses a display that
already answers, in case an older copy of this file without the lock is using it.
"""
import fcntl, os, struct, subprocess, sys, time, zlib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import zenprobe  # noqa: E402

ROOT = Path(os.environ.get('ZENSHOT_XVFB') or zenprobe._first(
    zenprobe.HERE / 'xvfb' / 'root', zenprobe.SHARED / 'xvfb' / 'root')).resolve()
# Optional: Windows' Segoe UI for screenshots that look like Zen on Windows (most users).
# Copy segoeui*.ttf, seguisb.ttf and seguiemj.ttf from C:\\Windows\\Fonts into
# .backup-scratch/shotfonts/fonts/ and write a fonts.conf there that prefers them; the
# fonts stay local and are never committed.
FONTS = Path(os.environ.get('ZENSHOT_FONTCONFIG') or zenprobe._first(
    zenprobe.HERE / 'shotfonts' / 'fonts.conf', zenprobe.SHARED / 'shotfonts' / 'fonts.conf'))
LIB = ROOT / 'usr' / 'lib' / 'x86_64-linux-gnu'
BIN = ROOT / 'usr' / 'bin'


def _env(display):
    env = dict(os.environ)
    env['DISPLAY'] = display
    env.pop('WAYLAND_DISPLAY', None)
    env['LD_LIBRARY_PATH'] = str(LIB) + (':' + env['LD_LIBRARY_PATH'] if env.get('LD_LIBRARY_PATH') else '')
    env['PATH'] = str(BIN) + ':' + env['PATH']
    if FONTS.exists():
        env['FONTCONFIG_FILE'] = str(FONTS)
    return env


def _png(path, width, height, rgb):
    raw = b''.join(b'\x00' + rgb[y * width * 3:(y + 1) * width * 3] for y in range(height))
    chunk = lambda tag, data: struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    Path(path).write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0))
                           + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))


def _xwd_to_rgb(data):
    """Decode a 24/32-bit TrueColor ZPixmap xwd dump (what Xvfb -screen ...x24 gives)."""
    (header_size, _ver, _fmt, depth, width, height, _xoff, byte_order, _unit, _bit_order, _pad,
     bpp, bpl, _vclass, red_mask, green_mask, blue_mask, _bprgb, _entries, ncolors,
     *_rest) = struct.unpack('>25I', data[:100])
    if bpp not in (24, 32) or depth not in (24, 32):
        raise ValueError(f'unsupported xwd: depth {depth}, {bpp} bits per pixel')
    start = header_size + ncolors * 12
    order = '<' if byte_order == 0 else '>'
    shift = lambda m: (m & -m).bit_length() - 1
    rs, gs, bs = shift(red_mask), shift(green_mask), shift(blue_mask)
    try:
        import numpy as np
        if bpp == 24:  # packed 3-byte pixels (Xvfb picks this for some screen sizes)
            b = np.frombuffer(data, dtype='u1', count=height * bpl, offset=start).reshape(height, bpl)[:, :width * 3]
            b = b.reshape(height, width, 3).astype('u4')
            px = (b[..., 0] | (b[..., 1] << 8) | (b[..., 2] << 16)) if order == '<' else ((b[..., 0] << 16) | (b[..., 1] << 8) | b[..., 2])
        else:
            px = np.frombuffer(data, dtype=order + 'u4', count=height * bpl // 4, offset=start).reshape(height, bpl // 4)[:, :width]
        rgb = np.stack([(px >> rs) & 255, (px >> gs) & 255, (px >> bs) & 255], axis=-1).astype('u1')
        return width, height, rgb
    except ImportError:
        raise RuntimeError('numpy is needed to decode screenshots')


class Screen:
    def __init__(self, size=(1280, 800), display='127.0.0.1:97', scale=1):
        """size is in CSS pixels; scale=2 draws everything at double resolution (sharp
        README screenshots). grab() crops take CSS pixels and are multiplied by scale."""
        self.css_size, self.scale, self.display = size, scale, display
        self.size = (size[0] * scale, size[1] * scale)

    def _lock(self):
        """Take this display's lock, or fail at once if another run holds it."""
        number = self.display.rsplit(':', 1)[-1].split('.')[0]
        if not number.isdigit():
            raise RuntimeError(f'display {self.display} has no display number')
        self.lock = open(f'/tmp/zenshot-display-{number}.lock', 'a+')
        try:
            fcntl.flock(self.lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            self.lock.close()
            self.lock = None
            raise RuntimeError(f'display {self.display} is locked by another run')
        self.lock.seek(0)
        self.lock.truncate()
        self.lock.write(f'{os.getpid()}\n')
        self.lock.flush()

    def _unlock(self):
        if getattr(self, 'lock', None):
            fcntl.flock(self.lock, fcntl.LOCK_UN)
            self.lock.close()
            self.lock = None

    def __enter__(self):
        if not (BIN / 'Xvfb').exists():
            raise RuntimeError(f'Xvfb not found under {ROOT}; see this file\'s docstring')
        self._lock()
        try:
            self._start()
        except BaseException:
            if getattr(self, 'p', None) and self.p.poll() is None:
                self.p.kill()
            self._unlock()
            raise
        return self

    def _start(self):
        # A screen already answering on this display belongs to a run that has no lock
        # (an older copy of this file): drawing there would put this Zen over it.
        if subprocess.run([str(BIN / 'xwd'), '-root', '-silent'], env=_env(self.display),
                          capture_output=True).returncode == 0:
            raise RuntimeError(f'display {self.display} is already in use by another run')
        w, h = self.size
        env = dict(os.environ, ZENSHOT_XVFB=str(ROOT))
        self.p = subprocess.Popen([str(Path(__file__).resolve().parent / 'xvfb' / 'run-xvfb.sh'),
                                   ':' + self.display.split(':')[1], f'{w}x{h}x24'],
                                  env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(60):  # it links ~2,000 commands before starting
            time.sleep(0.5)
            if self.p.poll() is not None or subprocess.run([str(BIN / 'xwd'), '-root', '-silent'],
                    env=_env(self.display), capture_output=True).returncode == 0:
                break
        if self.p.poll() is not None:
            raise RuntimeError('Xvfb did not start')

    def __exit__(self, *a):
        try:
            self.p.terminate()
            try:
                self.p.wait(10)
            except subprocess.TimeoutExpired:
                self.p.kill()
        finally:
            self._unlock()

    def zen(self, name, **kw):
        """A zenprobe.Zen drawn on this screen (not headless)."""
        saved = dict(os.environ)
        os.environ.update(_env(self.display))
        os.environ.pop('WAYLAND_DISPLAY', None)
        if self.scale != 1:
            kw['prefs'] = {'layout.css.devPixelsPerPx': str(float(self.scale)), **(kw.get('prefs') or {})}
        if FONTS.exists():
            # Web pages draw in a sandboxed content process that can't read the font folder
            # otherwise, so staged pages would fall back to another font.
            kw['prefs'] = {'security.sandbox.content.read_path_whitelist': str(FONTS.parent) + '/',
                           **(kw.get('prefs') or {})}
        try:
            return zenprobe.Zen(name, headless=False, **kw)
        finally:
            os.environ.clear()
            os.environ.update(saved)

    def fit(self, z):
        """Make the Zen window fill the virtual screen exactly."""
        w, h = self.css_size
        z.m.chrome(f'window.moveTo(0, 0); window.resizeTo({w}, {h});')
        time.sleep(0.5)

    def grab(self, path, crop=None):
        data = subprocess.run([str(BIN / 'xwd'), '-root', '-silent'], env=_env(self.display),
                              capture_output=True, check=True).stdout
        width, height, rgb = _xwd_to_rgb(data)
        if crop:
            x, y, w, h = (int(round(v * self.scale)) for v in crop)
            x, y = max(0, x), max(0, y)
            rgb = rgb[y:min(height, y + h), x:min(width, x + w)]
        h, w = rgb.shape[:2]
        _png(path, w, h, rgb.tobytes())
        return w, h

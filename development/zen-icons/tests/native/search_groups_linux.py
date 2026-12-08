"""Zen Icons 0.4.4: search order and headings, in a disposable Zen 1.25.1b with Sine on a
private Xvfb screen.

Checks, each asserted (exit 1 on any failure), in the tab, folder and Space pickers:
  - icons first on an equal match: "love", "star", "cloud", "sun", "key", "bug" and "bin"
    show Zen's icon as the first tile; "plane" and "droplet" show Lucide's icon of that
    name, then Zen's twin;
  - each category has one heading, by its own name only (no "Other Names",
    "More Matches" or "Partial Matches");
  - no icon tile (data-icon-id) appears twice, browsing (every category open) or
    searching.

Pictures, with --shots (a list, comma-separated), go to <out>/:
  love    the picker searching "love": the first screen (zen-icons-love-<label>-top.png)
          and the whole list (zen-icons-love-<label>-full.png), headings in love-<label>.json
  star    the whole list for "star" (r4-zi-star-<label>.png), headings in star-<label>.json
A whole list is one tall picture: the list scrolled one screen at a time, joined.

Run from a Linux/WSL checkout after publishing the build to zen-icons/ (numpy needed):

    python3 development/zen-icons/tests/native/search_groups_linux.py <out> \\
        [--mod <mod folder>] [--label after] [--no-checks] [--shots love,star]

--mod picks another copy of the mod (default zen-icons/), such as main's for a
"before" picture. The screen is 127.0.0.1:92 unless ZENSHOT_DISPLAY names another.
"""
import json, os, sys
from pathlib import Path

HERE = Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[2] / 'scripts'))
import readme_screenshots as rs  # noqa: E402

SLUGS = ['reading', 'notes', 'recipes', 'travel']
FIRST = {
    'love': ['zen:heart'], 'star': ['zen:star-1'], 'cloud': ['zen:cloud'], 'sun': ['zen:sun'],
    'key': ['zen:key'], 'bug': ['zen:bug'], 'bin': ['zen:trash'],
    'plane': ['lucide:plane', 'zen:airplane'], 'droplet': ['lucide:droplet', 'zen:water'],
}
EXTRA = ['heart', 'camera', 'a', 'e']
failed = []

OPEN = {
    'tab': "await T.viaMenu(T.tabs.reading, 'tabContextMenu', 'context_zen-edit-tab-icon');",
    'folder': 'gZenFolders.changeFolderUserIcon(T.folder); await T.settle();',
    'space': 'gZenWorkspaces.changeWorkspaceIcon(); await T.settle();',
}

STATE = '''
  const tiles = [...T.root().querySelectorAll('.zen-icons-result')].filter(b => b.dataset.iconId)
    .map(b => b.dataset.iconId);
  const headers = [...T.root().querySelectorAll('.zen-icons-group-header')].map(h => h.textContent.trim());
  return {tiles, headers};'''


def check(name, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f'  {detail}'), flush=True)
    if not ok:
        failed.append(name)


def checks(js):
    for kind, opener in OPEN.items():
        js('await T.closeMenus();' + opener + 'return T.picker().state;')
        # Browsing: open every collapsed category, then no tile twice.
        r = js('''
          await T.search('');
          for (const h of T.root().querySelectorAll('.zen-icons-group-header[aria-expanded="false"]')) h.click();
          await T.settle();''' + STATE)
        dup = sorted({t for t in r['tiles'] if r['tiles'].count(t) > 1})
        check(f'{kind}: browsing shows {len(r["tiles"])} tiles, none twice', r['tiles'] and not dup, dup[:10])
        for q in [*FIRST, *EXTRA]:
            r = js('await T.search(arguments[0]);' + STATE, q)
            tiles, headers = r['tiles'], r['headers']
            dup = sorted({t for t in tiles if tiles.count(t) > 1})
            check(f'{kind} "{q}": {len(tiles)} tiles, none twice', tiles and not dup, dup[:10])
            names = [h.rsplit(' (', 1)[0] for h in headers]
            check(f'{kind} "{q}": {len(names)} headings, each category once, by its own name',
                  len(set(names)) == len(names) and not any(':' in n for n in names), names)
            if q in FIRST:
                want = FIRST[q]
                check(f'{kind} "{q}": first {want}', tiles[:len(want)] == want, tiles[:5])
    js('await T.closeMenus(); return true;')


SCROLLER = '''
  const root = T.root();
  const scroller = [...root.querySelectorAll('*')].find(e => e.scrollHeight > e.clientHeight + 4
    && ['auto', 'scroll'].includes(getComputedStyle(e).overflowY) && e.querySelector('.zen-icons-group'));
  return scroller;'''


def stitch_list(s, js, path, picker):
    '''The whole result list as one tall picture: the picker's top (search box down to
    where the list starts) once, then the list, scrolled one viewport at a time and
    joined without overlap, then the picker's bottom edge.'''
    import numpy as np
    from zenshot import _png
    view = js('''const scroller = (() => {''' + SCROLLER + '''})();
      scroller.style.scrollbarWidth = 'none'; scroller.scrollTop = 0; await sleep(400);
      const r = scroller.getBoundingClientRect();
      return {x: r.left, y: r.top, w: r.width, h: r.height, height: scroller.scrollHeight};''')
    k = s.scale
    x0, x1 = picker['x'] - 8, picker['x'] + picker['w'] + 8
    tmp = path.with_suffix('.part.png')
    s.grab(tmp, crop=(x0, picker['y'] - 8, x1 - x0, view['y'] - picker['y'] + 8))
    parts = [rs.load_png(tmp)]
    top = 0
    while top < view['height']:
        at, height = js('''const scroller = (() => {''' + SCROLLER + '''})();
          scroller.scrollTop = arguments[0]; await sleep(500); await T.settle();
          return [scroller.scrollTop, scroller.scrollHeight];''', top)
        view['height'] = height
        s.grab(tmp, crop=(x0, view['y'], x1 - x0, view['h']))
        img = rs.load_png(tmp)
        # The last page stops short of where it was asked to go: drop what was shown.
        skip = max(0, round((top - at) * k))
        parts.append(img[skip:])
        print('page', top, at, view['height'], flush=True)
        if at < top - 1 or at + view['h'] >= view['height'] - 1:
            break
        top = at + view['h']
    s.grab(tmp, crop=(x0, view['y'] + view['h'], x1 - x0, picker['y'] + picker['h'] - view['y'] - view['h'] + 8))
    parts.append(rs.load_png(tmp))
    tmp.unlink()
    w = min(p.shape[1] for p in parts)
    canvas = np.concatenate([p[:, :w] for p in parts])
    _png(path, w, canvas.shape[0], canvas.tobytes())
    print(path.name, w, canvas.shape[0], flush=True)


def shots(s, js, out, label, which):
    if 'love' in which:
        r = js('''await T.closeMenus();''' + OPEN['tab'] + '''
          await T.search('love'); T.root().querySelector('.zen-icons-search').blur(); await sleep(300);
          const headers = [...T.root().querySelectorAll('.zen-icons-group-header')].map(h => h.textContent.trim());
          return {rect: T.rect(T.root()), headers};''')
        (out / f'love-{label}.json').write_text(json.dumps(r['headers'], indent=1, ensure_ascii=False))
        print(s.grab(out / f'zen-icons-love-{label}-top.png', crop=rs.pad(r['rect'])), flush=True)
        stitch_list(s, js, out / f'zen-icons-love-{label}-full.png', r['rect'])
    if 'star' in which:
        r = js('''await T.closeMenus();''' + OPEN['tab'] + '''
          await T.search('star'); T.root().querySelector('.zen-icons-search').blur(); await sleep(300);
          const scroller = (() => {''' + SCROLLER + '''})();
          const headers = [...T.root().querySelectorAll('.zen-icons-group-header')].map(h => h.textContent.trim());
          return {rect: T.rect(T.root()), headers, height: scroller.scrollHeight, page: scroller.clientHeight};''')
        (out / f'star-{label}.json').write_text(json.dumps(r['headers'], indent=1, ensure_ascii=False))
        print(json.dumps(r, ensure_ascii=False), flush=True)
        stitch_list(s, js, out / f'r4-zi-star-{label}.png', r['rect'])
    js('await T.closeMenus(); return true;')


def main(argv):
    out = Path(argv[0]).resolve()
    out.mkdir(parents=True, exist_ok=True)
    mod = Path(argv[argv.index('--mod') + 1]).resolve() if '--mod' in argv else rs.MOD
    label = argv[argv.index('--label') + 1] if '--label' in argv else 'after'
    which = argv[argv.index('--shots') + 1].split(',') if '--shots' in argv else []
    display = os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:92')

    def run(s, js, z):
        print(js(rs.SETUP, SLUGS), flush=True)
        print(js('''T.folder = gZenFolders.createFolder([T.tabs.recipes, T.tabs.travel], {label: 'Home', renameFolder: false});
          await sleep(400); gBrowser.selectedTab = T.tabs.reading; await sleep(800); return T.folder.isConnected;'''), flush=True)
        if '--no-checks' not in argv:
            checks(js)
        if which:
            shots(s, js, out, label, which)

    rs.session(display, [mod], run)
    print(json.dumps({'failed': failed}))
    if failed:
        raise SystemExit(1)


if __name__ == '__main__':
    main(sys.argv[1:])

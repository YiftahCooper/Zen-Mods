"""Zen Icons 0.4.3: icon names, search words and the restored Lucide icons, in a
disposable Zen 1.25.1b with Sine on a private Xvfb screen.

Checks, each asserted (exit 1 on any failure):
  - the tab picker's search shows the expected icon among its first Zen and Lucide
    results (emoji come first in a tab's picker) for a handful of queries: an exact
    name, an old name, another everyday name, a spelling variant;
  - Lucide's code and rss stay hidden; restored Lucide icons (heart, star, globe, earth,
    bolt, music, brush, gamepad-2) are listed and draw in the picker (ink in the tile);
  - Lucide's heart, put on a tab, is that tab's image (its display-lucide copy) and draws;
  - the Codex review's searches (8 Dec 2026): celebration, love, cash, sterling, telly,
    trash and right arrow signpost find their icon first (Lucide Trash second, after
    Zen's; Zen's heart second for "love", after Clover, as in 0.4.2), "sterling" shows no punch emoji, "telly" no Tuvalu flag, "cash" no Bar
    Chart, and "love" puts the heart emoji found through "heart" in an "Other Names"
    group after the direct matches;
  - the second review's (8 Dec 2026): "bin" lists the wastebasket emoji before Lucide's
    Binary File; "copy" shows Zen's Overlapping Squares second, right after Lucide Copy,
    and Copy's weaker copy-* icons under "Other: More Matches" after it; searching a
    restored Lucide icon's name shows Zen's own version among the first 3 icons.

Pictures go to <out>/ (picker-heart.png, picker-bin.png, picker-love-other-names.png,
tab-heart.png, restored.png).
Run from a Linux/WSL checkout after publishing the build to zen-icons/ (numpy needed):

    python3 development/zen-icons/tests/native/icon_names_linux.py <out folder>

The screen is 127.0.0.1:92 unless ZENSHOT_DISPLAY names another.
"""
import json, os, sys
from pathlib import Path

HERE = Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[2] / 'scripts'))
sys.path.insert(0, str(HERE.parent))
import readme_screenshots as rs  # noqa: E402
from arc_icons_linux import ink  # noqa: E402

SLUGS = ['reading', 'notes', 'plan']
# query -> (expected id, within the first n Zen and Lucide results of the tab picker)
FIRST = {
    'heart': ('zen:heart', 1),
    'globe': ('lucide:globe', 1),
    'bin': ('zen:trash', 1),
    'couch': ('lucide:sofa', 1),
    'wifi': ('lucide:wifi', 1),
    'screw': ('lucide:bolt', 2),
    'zap': ('lucide:zap', 3),
    'colour': ('zen:palette', 2),
    'mobile': ('lucide:smartphone', 3),
    'aeroplane': ('zen:airplane', 1),
    'celebration': ('zen:tada', 1),
    # Second, as in 0.4.2: Clover's Nature group comes before Symbols.
    'love': ('zen:heart', 2),
    'cash': ('zen:coins', 1),
    'sterling': ('lucide:pound-sterling', 1),
    'telly': ('lucide:tv', 1),
    'trash': ('lucide:trash', 2),
    'right arrow signpost': ('lucide:milestone', 1),
    # Lucide Copy, the restored twin, may come first.
    'copy': ('zen:squares', 2),
    # Restored Lucide twins: Zen's own version stays in the first 3.
    'message circle': ('zen:chat', 3),
    'square check': ('zen:checkbox', 3),
    'map pin': ('zen:location', 3),
    'trash 2': ('zen:trash', 3),
    'utensils': ('zen:cutlery', 3),
    'users': ('zen:people', 3),
    'triangle alert': ('zen:warning', 3),
}
# query -> (a, b): a comes before b in the whole picker, emoji included
BEFORE = {
    'bin': ('emoji:u-1f5d1-fe0f', 'lucide:file-digit'),
    'copy': ('zen:squares', 'lucide:copy-check'),
}
# query -> ids that must not be found at all (another meaning of a word)
ABSENT = {
    'sterling': ['emoji:u-1f44a'],
    'telly': ['emoji:u-1f1f9-1f1fb'],
    'cash': ['zen:stats-chart'],
}
RESTORED = ['heart', 'star', 'globe', 'earth', 'bolt', 'music', 'brush', 'gamepad-2']
failed = []


def check(name, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f'  {detail}'), flush=True)
    if not ok:
        failed.append(name)


def run(s, js, z, out):
    print(js(rs.SETUP, SLUGS), flush=True)
    r = js('''
      await T.viaMenu(T.tabs.reading, 'tabContextMenu', 'context_zen-edit-tab-icon');
      const results = () => [...T.root().querySelectorAll('.zen-icons-result')].filter(b => b.dataset.iconId);
      const first = {};
      for (const q of Object.keys(arguments[0])) {
        await T.search(q);
        const all = results();
        first[q] = {
          icons: all.filter(b => b.dataset.provider !== 'emoji').slice(0, 6)
            .map(b => b.dataset.iconId + '=' + b.title.split(' —')[0]),
          emojiBefore: all.findIndex(b => b.dataset.provider !== 'emoji'),
          ids: all.map(b => b.dataset.iconId),
        };
      }
      const hidden = {};
      for (const id of ['code', 'rss']) {
        await T.search(id);
        hidden[id] = results().some(b => b.dataset.iconId === 'lucide:' + id);
      }
      await T.search('bin');
      return {first, hidden, rect: T.rect(T.root())};''', FIRST)
    for q in r['first']:
        ids = r['first'][q].pop('ids')
        r['first'][q]['count'] = len(ids)
        for absent in ABSENT.get(q, []):
            check(f'"{q}" does not find {absent}', absent not in ids, ids[:12])
        if q in BEFORE:
            a, b = BEFORE[q]
            pa = ids.index(a) + 1 if a in ids else None
            pb = ids.index(b) + 1 if b in ids else None
            check(f'"{q}": {a} (#{pa}) comes before {b} (#{pb})', pa and pb and pa < pb, ids[:12])
        for want, _ in [FIRST[q]]:
            r['first'][q]['position'] = ids.index(want) + 1 if want in ids else None
    print(json.dumps(r, ensure_ascii=False), flush=True)
    s.grab(out / 'picker-bin.png', crop=rs.pad(r['rect']))
    for q, (want, n) in FIRST.items():
        ids = [t.split('=')[0] for t in r['first'][q]['icons']]
        check(f'"{q}" shows {want} in the first {n} icons', want in ids[:n], r['first'][q])
    check('Lucide code and rss stay hidden', r['hidden'] == {'code': False, 'rss': False}, r['hidden'])

    # Restored Lucide icons: listed under their name, and ink in their tile.
    for id_ in RESTORED:
        r = js('''
          await T.search(arguments[0].replace(/-/g, ' '));
          const b = [...T.root().querySelectorAll('.zen-icons-result')].find(b => b.dataset.iconId === 'lucide:' + arguments[0]);
          if (!b) return null;
          b.scrollIntoView({block: 'center'}); await sleep(400);
          return {title: b.title, box: T.screenRect(b.querySelector('.zen-icons-result-image'))};''', id_)
        if not r:
            check(f'restored lucide:{id_} is listed', False, r)
            continue
        s.grab(out / 'restored.png')
        b = r['box']
        share, _ = ink(out / 'restored.png', (b['x'], b['y'], b['w'], b['h']), s.scale)
        check(f'restored lucide:{id_} ({r["title"]}) is listed and draws ({share:.0%} ink)', share > 0.03, r)

    r = js('''
      await T.search('heart');
      return {rect: T.rect(T.root())};''')
    s.grab(out / 'picker-heart.png', crop=rs.pad(r['rect']))

    # "love": the emoji found only through "heart" come after the direct matches,
    # under their category marked "Other Names".
    r = js('''
      await T.search('love');
      const headers = [...T.root().querySelectorAll('.zen-icons-group-header')].map(h => h.textContent.trim());
      const other = [...T.root().querySelectorAll('.zen-icons-group-header')].find(h => h.textContent.includes('Other Names'));
      other?.scrollIntoView({block: 'center'}); await sleep(400);
      return {headers, rect: T.rect(T.root())};''')
    print(json.dumps(r, ensure_ascii=False), flush=True)
    s.grab(out / 'picker-love-other-names.png', crop=rs.pad(r['rect']))
    h = r['headers']
    first_other = next((i for i, t in enumerate(h) if 'Other Names' in t), -1)
    symbols = next((i for i, t in enumerate(h) if 'Symbols (' in t), -1)
    check('"love": an "Other Names" group comes after the Symbols group with Zen\'s heart',
          first_other > symbols >= 0, h)

    # "copy": Lucide Copy's group holds only the exact match; its weaker copy-*
    # icons come after Zen's Overlapping Squares, under "Other: More Matches".
    r = js('''
      await T.search('copy');
      return [...T.root().querySelectorAll('.zen-icons-group-header')].map(h => h.textContent.trim());''')
    print(json.dumps(r, ensure_ascii=False), flush=True)
    layout = next((i for i, t in enumerate(r) if 'Layout (' in t), -1)
    more = next((i for i, t in enumerate(r) if 'Other: More Matches' in t), -1)
    check('"copy": "Other: More Matches" comes after the Layout group with Overlapping Squares',
          more > layout >= 0, r)
    js('await T.closeMenus(); return true;')

    r = js('''
      const tab = T.tabs.notes;
      await T.viaMenu(tab, 'tabContextMenu', 'context_zen-edit-tab-icon');
      await T.search('heart');
      const b = [...T.root().querySelectorAll('.zen-icons-result[data-provider="lucide"]')]
        .find(b => b.dataset.iconId === 'lucide:heart');
      b?.click(); await sleep(500); await T.closeMenus();
      gBrowser.selectedTab = T.tabs.plan; await sleep(800);
      return {image: tab.getAttribute('image'), box: T.screenRect(tab.querySelector('.tab-icon-image')),
              row: T.screenRect(tab)};''')
    print(json.dumps(r), flush=True)
    s.grab(out / 'tab-full.png')
    s.grab(out / 'tab-heart.png', crop=rs.pad(r['row'], 4))
    b = r['box']
    share, _ = ink(out / 'tab-full.png', (b['x'], b['y'], b['w'], b['h']), s.scale)
    check('tab: Lucide heart is the tab image',
          r['image'] == 'chrome://sine/content/zen-icons-local/display-lucide/heart.svg', r)
    check(f'tab: Lucide heart draws ({share:.0%} ink)', share > 0.03, r)


def main():
    out = Path(sys.argv[1]).resolve()
    out.mkdir(parents=True, exist_ok=True)
    display = os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:92')
    rs.session(display, [rs.MOD], lambda s, js, z: run(s, js, z, out))
    print(json.dumps({'failed': failed}))
    if failed:
        raise SystemExit(1)


if __name__ == '__main__':
    main()

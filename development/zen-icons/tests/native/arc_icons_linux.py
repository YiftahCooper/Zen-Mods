"""Zen Icons 0.4.2 (names as of 0.4.3): the added Arc icons (Ionicons) and the renamed star and globe files,
in a disposable Zen 1.25.1b with Sine on a private Xvfb screen.

Checks, each asserted (exit 1 on any failure):
  - searching each added icon's name finds it in the Zen Icons group, and it draws in the
    picker; "ionicons" and "arc" find none of them (no source tags);
  - "star" finds Zen's solid star named Star; "asterisk" finds Zen's star.svg named
    Asterisk; "light bulb" and "albums" find Zen's globe-1.svg and globe.svg;
  - each added icon, put on a tab, is that tab's image, draws (ink in the icon box) and
    has the same ink colour as Zen's own rocket icon on another tab;
  - on folders (with Better Zen Folders, one coloured): cloud-outline (the one outline
    icon) and train, each with the folder outline on and off, draw inside the folder;
  - on the Space: musical-note draws in the Space indicator.

Pictures go to <out>/ (tabs.png, folders.png, space.png, picker-*.png).
Run from a Linux/WSL checkout after publishing the build to zen-icons/ (numpy needed):

    python3 development/zen-icons/tests/native/arc_icons_linux.py <out folder>

The screen is 127.0.0.1:92 unless ZENSHOT_DISPLAY names another.
"""
import json, os, sys
from pathlib import Path

HERE = Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[2] / 'scripts'))
import readme_screenshots as rs  # noqa: E402

ADDED = ['server', 'calendar', 'bandage', 'receipt', 'thumbs-up', 'train', 'cloud-outline', 'musical-note']
NAMES = {'server': 'server', 'calendar': 'calendar', 'bandage': 'bandage', 'receipt': 'receipt',
         'thumbs-up': 'thumbs up', 'train': 'train', 'cloud-outline': 'cloud outline',
         'musical-note': 'music note'}  # named Music Note since 0.4.3
SLUGS = ['reading', 'notes', 'plan', 'recipes', 'travel', 'music', 'news', 'budget', 'garden']
failed = []


def check(name, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f'  {detail}'), flush=True)
    if not ok:
        failed.append(name)


def ink(png, crop, scale):
    """Share of pixels in crop (CSS px) that differ from the box's corner colour, and the
    darkest such colour."""
    import numpy as np
    img = rs.load_png(png).astype(int)
    x, y, w, h = (round(v * scale) for v in crop)
    box = img[y:y + h, x:x + w]
    bg = box[0, 0]
    diff = np.abs(box - bg).sum(axis=2) > 90
    share = float(diff.mean()) if diff.size else 0.0
    dark = box[diff].min(axis=0).tolist() if diff.any() else None
    return share, dark


def run(s, js, z, out):
    print(js(rs.SETUP, SLUGS), flush=True)
    scale = s.scale

    # The picker: the added set, and the renamed files.
    r = js('''
      await T.viaMenu(T.tabs.reading, 'tabContextMenu', 'context_zen-edit-tab-icon');
      const zenResults = () => [...T.root().querySelectorAll('.zen-icons-result[data-provider="zen"]')];
      const found = [];
      for (const [id, q] of Object.entries(arguments[0])) {
        await T.search(q);
        const b = zenResults().find(b => b.dataset.iconId === 'zen:' + id);
        if (b) found.push({id: b.dataset.iconId, title: b.title, drawn: (b.querySelector('img')?.naturalWidth ?? 0) > 0});
      }
      const sourceWords = {};
      for (const q of ['ionicons', 'arc']) {
        await T.search(q);
        sourceWords[q] = zenResults().map(b => b.dataset.iconId).filter(id => arguments[1].includes(id.slice(4)));
      }
      const names = {};
      for (const q of ['star', 'asterisk', 'light bulb', 'albums']) {
        await T.search(q);
        names[q] = [...T.root().querySelectorAll('.zen-icons-result[data-provider="zen"]')].slice(0, 3)
          .map(b => b.dataset.iconId + '=' + b.title);
      }
      await T.search('cloud outline');
      return {found, sourceWords, names, rect: T.rect(T.root())};''', NAMES, ADDED)
    print(json.dumps(r), flush=True)
    ids = sorted(f['id'] for f in r['found'])
    check('each added icon is found by its name', ids == sorted(f'zen:{n}' for n in ADDED), ids)
    check('"ionicons" and "arc" find none of the added icons', r['sourceWords'] == {'ionicons': [], 'arc': []}, r['sourceWords'])
    check('every added icon draws in the picker', all(f['drawn'] for f in r['found']), r['found'])
    check('Zen star-1.svg is named Star', any(t.startswith('zen:star-1=Star —') for t in r['names']['star']), r['names'])
    check('Zen star.svg is named Asterisk', any(t.startswith('zen:star=Asterisk') for t in r['names']['asterisk']), r['names'])
    check('Zen globe-1.svg is named Light Bulb', any(t.startswith('zen:globe-1=Light Bulb') for t in r['names']['light bulb']), r['names'])
    check('Zen globe.svg is named Albums', any(t.startswith('zen:globe=Albums') for t in r['names']['albums']), r['names'])
    s.grab(out / 'picker-ionicons.png', crop=rs.pad(r['rect']))
    js('await T.closeMenus(); return true;')

    # Tabs: each added icon on its own tab, Zen's rocket on the last for comparison.
    r = js('''
      const picks = arguments[0], names = arguments[1], slugs = arguments[2], out = [];
      for (let i = 0; i < picks.length + 1; i++) {
        const tab = T.tabs[slugs[i]], query = i < picks.length ? names[picks[i]] : 'rocket';
        await T.viaMenu(tab, 'tabContextMenu', 'context_zen-edit-tab-icon');
        const title = await T.pick(query, 'zen', query);
        await T.closeMenus();
        const icon = tab.querySelector('.tab-icon-image');
        out.push({slug: slugs[i], title, image: tab.getAttribute('image'), box: T.screenRect(icon)});
      }
      gBrowser.selectedTab = T.tabs.garden; await sleep(800);
      return {tabs: out, rect: T.screenRect(gNavToolbox)};''', ADDED, NAMES, SLUGS)
    print(json.dumps(r), flush=True)
    s.grab(out / 'tabs-full.png')
    tabs = r['tabs']
    top = min(t['box']['y'] for t in tabs) - 10
    bottom = max(t['box']['y'] + t['box']['h'] for t in tabs) + 10
    s.grab(out / 'tabs.png', crop=(0, top, r['rect']['w'], bottom - top))
    _, rocket_ink = ink(out / 'tabs-full.png', (lambda b: (b['x'], b['y'], b['w'], b['h']))(tabs[-1]['box']), scale)
    for name, t in zip(ADDED, tabs):
        b = t['box']
        share, dark = ink(out / 'tabs-full.png', (b['x'], b['y'], b['w'], b['h']), scale)
        check(f'tab: {name} is the tab image',
              t['image'] == f'chrome://sine/content/zen-icons-local/ionicons/{name}.svg', t)
        check(f'tab: {name} draws ({share:.0%} ink)', share > 0.05, t)
        check(f'tab: {name} ink colour matches Zen rocket', dark is not None and rocket_ink is not None
              and max(abs(a - b) for a, b in zip(dark, rocket_ink)) <= 40, (dark, rocket_ink))

    # Folders: cloud-outline and train, outline on and off; one coloured by Better Zen Folders.
    r = js('''
      const make = async (tab, label) => {
        const f = gZenFolders.createFolder([tab], {label, renameFolder: false}); await sleep(400); return f; };
      const set = async (folder, query, outline) => {
        gZenFolders.changeFolderUserIcon(folder); await T.settle();
        const t = await T.pick(query, 'zen', query);
        await T.openFilter();
        T.setBox(T.filter().querySelector('.zen-icons-folder-shape input'), outline); await sleep(300);
        await T.closeMenus(); return t;
      };
      const plan = [['Cloud A', 'cloud outline', true], ['Cloud B', 'cloud outline', false],
                    ['Train A', 'train', true], ['Train B', 'train', false]];
      const tabs = [T.tabs.reading, T.tabs.notes, T.tabs.plan, T.tabs.recipes];
      const out = [];
      for (const [i, [label, query, outline]] of plan.entries()) {
        const f = await make(tabs[i], label);
        out.push({label, outline, picked: await set(f, query, outline), folder: f});
      }
      const colour = await T.colour(out[0].folder, 3);
      await T.colour(out[2].folder, 5);
      gBrowser.selectedTab = T.tabs.garden; await sleep(1000);
      return {colour, folders: out.map(o => {
        const icon = o.folder.querySelector('.tab-group-icon') ?? o.folder.querySelector('.tab-group-label-container');
        const image = o.folder.querySelector('image[href*="ionicons"], svg image');
        return {label: o.label, outline: o.outline, picked: o.picked,
                href: image?.getAttribute('href') ?? null,
                box: T.screenRect(image?.closest('svg:not(svg svg)') ?? image?.ownerSVGElement ?? icon)};
      }), rect: T.screenRect(gNavToolbox)};''')
    print(json.dumps(r), flush=True)
    s.grab(out / 'folders-full.png')
    fs = r['folders']
    top = min(f['box']['y'] for f in fs) - 8
    bottom = max(f['box']['y'] + f['box']['h'] for f in fs) + 8
    s.grab(out / 'folders.png', crop=(0, top, r['rect']['w'], bottom - top))
    check('Better Zen Folders coloured a folder', bool(r['colour']), r['colour'])
    for f in fs:
        slug = f['picked'] and f['picked'].split(' —')[0].lower().replace(' ', '-')
        check(f'folder {f["label"]} (outline {"on" if f["outline"] else "off"}) uses the Ionicons file',
              bool(f['href']) and f['href'].endswith(f'/ionicons/{slug}.svg'), f)
        b = f['box']
        share, _ = ink(out / 'folders-full.png', (b['x'], b['y'], b['w'], b['h']), scale)
        check(f'folder {f["label"]} draws ({share:.0%} ink)', share > 0.05, f)

    # The Space.
    r = js('''
      gZenWorkspaces.changeWorkspaceIcon(); await T.settle();
      const t = await T.pick('music note', 'zen', 'music note'); await T.closeMenus(); await sleep(800);
      const img = document.querySelector('.zen-current-workspace-indicator-icon img')
        ?? document.querySelector('.zen-current-workspace-indicator-icon');
      return {picked: t, src: img?.getAttribute('src') ?? img?.style.listStyleImage,
              box: T.screenRect(document.querySelector('.zen-current-workspace-indicator-icon')),
              indicator: T.screenRect(document.querySelector('.zen-current-workspace-indicator'))};''')
    print(json.dumps(r), flush=True)
    s.grab(out / 'space-full.png')
    s.grab(out / 'space.png', crop=rs.pad(r['indicator'], 6))
    b = r['box']
    share, _ = ink(out / 'space-full.png', (b['x'], b['y'], b['w'], b['h']), scale)
    check('Space icon is musical-note', 'ionicons/musical-note.svg' in str(r['src']), r)
    check(f'Space icon draws ({share:.0%} ink)', share > 0.05, r)


def main():
    out = Path(sys.argv[1]).resolve()
    out.mkdir(parents=True, exist_ok=True)
    display = os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:92')
    rs.session(display, [rs.MOD, rs.BZF], lambda s, js, z: run(s, js, z, out))
    print(json.dumps({'failed': failed}))
    if failed:
        raise SystemExit(1)


if __name__ == '__main__':
    main()

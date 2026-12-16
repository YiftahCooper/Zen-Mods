"""Native checks for the 0.3.35 settings window and its migration, in disposable Zen 1.25.1b.

Cases (default: all; ionicons is skipped without BZF_ZEN_ICONS):

  migrate   The trap: Sine's settings page is built (and writes every dropdown's default)
            BEFORE the migration runs. Profile run 1 has old 0.3.33 settings and Sine's
            "unofficial JS" switch off, so Sine builds the settings page but the mod's
            script never runs. Run 2 turns the switch on: the migration must decide from
            the old settings, and the open settings page must show the migrated values.
            The old settings stay as they were (a text-typed timer too), and a later
            choice is never replaced.
  downgrade 0.3.35, then 0.3.33 (from git, BZF_OLD_REF) on the same profile, then 0.3.35 again:
            0.3.33 still finds its colours and checkboxes, and nothing is lost (changes
            made in 0.3.33 don't carry over: a known limit).
  failwrite A migration write that fails (a pref Zen refuses to change) leaves the
            migration unfinished, and the next start finishes it.
  dropdowns A custom number stays offered after a preset is picked, picking it brings it
            back (also after reopening the window), and Drag Wait Times' Custom choice
            goes back to the about:config numbers and leaves once they match a preset.
  delays    Type millisecond values into all six boxes, starting from Long drag waits.
            Check invalid input, Escape, toggling rename and reopening settings.
  unload    The settings page's cleanup (what Sine's second load or a page unload runs)
            shows the rows it hid again, keeps a change another script made, and removes
            the Custom choices it added.
  window    A fresh profile: conditional rows hidden from the first opening, each merged
            dropdown changes the setting, labels fit at Zen's default settings width,
            screenshots of the whole window in light and dark.
  effects   Each merged setting does what it says in the sidebar: What Can Be Sticky,
            Middle-Click a Folder Name (real middle-clicks), Double-Click to Rename (real
            double-clicks), Pinned URLs in Folders, Drag Wait Times, Preset Colours.
  ionicons  An Ionicons folder icon (Zen Icons 0.4.2+) gets the same frozen paint as a
            Lucide one in Move to Folder (needs the Zen Icons package folder in BZF_ZEN_ICONS).
  before    Screenshots of the 0.3.33 settings window, from git (BZF_OLD_REF), for comparison.

Run (WSL; python3 without -I, numpy is in the user site):

    ZENSHOT_DISPLAY=127.0.0.1:88 python3 development/better-zen-folders/tools/settings_native.py [case ...]

Pictures go to .backup-scratch/bzf-settings-native/. Never touches any other profile.
"""
import io, json, os, shutil, subprocess, sys, tarfile, time
from pathlib import Path

WT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(WT / 'development' / 'tools'))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import zenprobe  # noqa: E402
from zenshot import Screen  # noqa: E402
import xdo_helpers as nu  # noqa: E402  (real clicks via xdotool)

MOD = WT / 'better-zen-folders'
MOD_ID = json.loads((MOD / 'theme.json').read_text())['id']
DISPLAY = os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:88')
OUT = zenprobe.HERE / 'bzf-settings-native'
BASE = {'better-zen-folders.folder-url-pins-consent-version': 1,
        'zen.pinned-tab-manager.restore-pinned-tabs-to-pinned-url': False,
        'zen.view.sidebar-expanded': True, 'sine.is-cosine': False,
        'ui.systemUsesDarkTheme': 0, 'browser.theme.content-theme': 1, 'browser.theme.toolbar-theme': 1}
RESULTS = []
# The last 0.3.33 commit (on main before 0.3.35), for the downgrade and before cases.
OLD_REF = os.environ.get('BZF_OLD_REF', 'e64f7c436c574eb3c463032fdae32f9928503f9d')


def check(name, ok, detail=''):
    RESULTS.append((name, bool(ok)))
    print(f"{'PASS' if ok else 'FAIL'} {name}{': ' + detail if detail else ''}", flush=True)


WRAP = ('const args = arguments; return (async (arguments) => {'
        ' const sleep = ms => new Promise(r => setTimeout(r, ms));'
        ' const until = async (fn, ms = 10000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) {'
        ' try { if (await fn()) return true; } catch {} await sleep(50); } return false; }; %s })(args);')

# Opens about:preferences in a tab, goes to Sine Mods and opens this mod's settings dialog.
OPEN_SETTINGS = r"""
  const tab = gBrowser.addTrustedTab('about:preferences'); gBrowser.selectedTab = tab;
  await until(() => tab.linkedBrowser.contentWindow?.document?.querySelector('.sineItem[mod-id="%s"]'), 20000);
  const w = tab.linkedBrowser.contentWindow; window.__settings = {tab, w};
  w.gotoPref('paneSineMods'); await sleep(800);
  const item = w.document.querySelector('.sineItem[mod-id="%s"]');
  item.querySelector('.sineItemConfigureButton').click();
  await until(() => w.document.getElementById('better-zen-folders-menu-icon-size-percent'), 15000);
  await sleep(1200);
  return true;
""" % (MOD_ID, MOD_ID)

READ_SETTINGS = r"""
  const d = window.__settings.w.document;
  const row = id => d.getElementById('better-zen-folders-' + id);
  const menu = id => { const l = row(id)?.querySelector('menulist');
    return l && {value: l.getAttribute('value'), label: l.getAttribute('label'),
      items: [...l.querySelectorAll('menuitem')].map(i => i.getAttribute('label'))}; };
  const shown = id => !!row(id) && window.__settings.w.getComputedStyle(row(id)).display !== 'none';
  const preset = d.getElementById('better-zen-folders-preset-colours');
  return {
    menus: Object.fromEntries(['sticky', 'sticky-removal-delay-seconds', 'middle-click-folder', 'rename-on-double-click',
      'folder-url-pins', 'drag-timing', 'url-unpin-grace-seconds'].map(id => [id, menu(id)])),
    shown: Object.fromEntries(['sticky-marker', 'sticky-removal-delay-seconds', 'url-unpin-grace-seconds',
      'menu-icon-size-percent', 'subfolder-collapse-policy'].map(id => [id, shown(id)])),
    preset: preset && {after: preset.previousElementSibling?.id,
      colours: [...preset.querySelectorAll('.bzf-preset-swatch')].map(s => s.dataset.colour),
      resets: [...preset.querySelectorAll('.bzf-preset-reset')].map(r => !r.hidden)},
  };
"""

PREFS = r"""
  const P = 'better-zen-folders.', out = {};
  for (const name of arguments[0]) {
    const k = P + name, t = Services.prefs.getPrefType(k);
    out[name] = t === 32 ? Services.prefs.getStringPref(k) : t === 64 ? Services.prefs.getIntPref(k)
      : t === 128 ? Services.prefs.getBoolPref(k) : null;
  }
  return out;
"""

NEW = ['sticky', 'middle-click-folder', 'rename-on-double-click', 'folder-url-pins', 'drag-timing', 'settings-version',
       'palette-2', 'preset-colour-2', 'settings-migrated']
LEGACY = ['sticky-tabs-enabled', 'sticky-folders-enabled', 'middle-click-delete-confirm', 'double-click-rename',
          'folder-title-click-delay-ms', 'pin-new-folder-tab-urls', 'drag-hover-delay-ms', 'drag-destination-delay-ms',
          'custom-palette-enabled', 'palette-1', 'palette-2']


def js(z, body, *args):
    return z.m.chrome(WRAP % body, *args)


def case_migrate(s):
    legacy = {'better-zen-folders.sticky-folders-enabled': False,
              'better-zen-folders.middle-click-delete-confirm': False,
              'better-zen-folders.double-click-rename': True, 'better-zen-folders.folder-title-click-delay-ms': 450,
              'better-zen-folders.pin-new-folder-tab-urls': True,
              'better-zen-folders.drag-hover-delay-ms': 800, 'better-zen-folders.drag-destination-delay-ms': '150',
              'better-zen-folders.custom-palette-enabled': False, 'better-zen-folders.palette-2': '#00ff00',
              'better-zen-folders.sticky-removal-delay-seconds': '0.75'}
    z = s.zen('bzf-settings-migrate', mods=[MOD], prefs={**BASE, **legacy, 'sine.allow-unsafe-js': False})
    try:
        z.ready()
        js(z, OPEN_SETTINGS)
        before = js(z, PREFS, NEW)
        loaded = z.m.chrome('return !!window.__betterZenFoldersController')
        check('migrate: run 1, mod script not loaded (Sine unofficial JS off)', not loaded)
        check("migrate: run 1, Sine's page wrote the new dropdowns' defaults first",
              before['sticky'] == 'all' and before['middle-click-folder'] == 'ask'
              and before['rename-on-double-click'] == '300' and before['folder-url-pins'] == 'chosen'
              and before['drag-timing'] == 'normal' and before['settings-version'] is None, json.dumps(before))
        profile = z.profile
    finally:
        z.close(graceful=True)
    # Run 2: same profile, scripts allowed. user.js is rewritten: keep the old settings in it.
    z = s.zen('bzf-settings-migrate', mods=[MOD], profile=profile, prefs={**BASE, **legacy, 'sine.allow-unsafe-js': True})
    try:
        z.ready()
        time.sleep(1.5)
        after = js(z, PREFS, NEW)
        check('migrate: run 2, old settings won over Sine\'s defaults',
              after['sticky'] == 'tabs' and after['middle-click-folder'] == 'delete'
              and after['rename-on-double-click'] == '450' and after['folder-url-pins'] == 'new'
              and after['drag-timing'] == 'custom' and after['settings-version'] == 2, json.dumps(after))
        check('migrate: dormant swatch not applied, and left in the old setting',
              after['preset-colour-2'] is None and after['palette-2'] == '#00ff00', json.dumps(after))
        old = js(z, PREFS, LEGACY)
        check('migrate: the old settings are unchanged', old == {
            'sticky-tabs-enabled': None, 'sticky-folders-enabled': False, 'middle-click-delete-confirm': False,
            'double-click-rename': True, 'folder-title-click-delay-ms': 450, 'pin-new-folder-tab-urls': True,
            'drag-hover-delay-ms': 800, 'drag-destination-delay-ms': '150', 'custom-palette-enabled': False,
            'palette-1': None, 'palette-2': '#00ff00'},
            json.dumps(old))
        derived = js(z, r"""const p = window.__betterZenFoldersController.adapters.managers[0];
          return Object.fromEntries(['stickyTabsEnabled','stickyFoldersEnabled','middleClickDelete','middleClickDeleteConfirm',
            'doubleClickRename','folderTitleClickDelayMs','folderUrlPinsEnabled','pinNewFolderTabUrls','dragHoverDelayMs',
            'dragDestinationDelayMs','dragRecollapseDelayMs'].map(n => [n, p.get(n)]));""")
        check('migrate: the running mod reads the old behaviour', derived == {
            'stickyTabsEnabled': True, 'stickyFoldersEnabled': False, 'middleClickDelete': True,
            'middleClickDeleteConfirm': False, 'doubleClickRename': True, 'folderTitleClickDelayMs': 450,
            'folderUrlPinsEnabled': True, 'pinNewFolderTabUrls': True, 'dragHoverDelayMs': 800,
            'dragDestinationDelayMs': 300, 'dragRecollapseDelayMs': 500}, json.dumps(derived))
        js(z, OPEN_SETTINGS)
        shown = js(z, READ_SETTINGS)
        m = shown['menus']
        check('migrate: settings page shows the migrated values',
              m['sticky']['label'] == 'Tabs Only' and m['middle-click-folder']['label'] == 'Deletes at Once'
              and m['rename-on-double-click']['label'] == 'On, 0.45 s Wait (Custom)'
              and m['folder-url-pins']['label'] == 'New Tabs Are Pinned'
              and m['drag-timing']['label'] == 'Custom (Set in about:config)'
              and m['sticky-removal-delay-seconds']['label'] == '0.75 Seconds (Custom)', json.dumps(m))
        check('migrate: preset colours row shows the defaults (dormant colour not applied)',
              shown['preset'] and shown['preset']['colours'][1] == '#ef8f4b' and not any(shown['preset']['resets']),
              json.dumps(shown['preset']))
        z.close(graceful=True)
        # Run 3: with the old settings unchanged, a later choice is never replaced.
        z = s.zen('bzf-settings-migrate', mods=[MOD], profile=profile, prefs={**BASE, **legacy, 'sine.allow-unsafe-js': True})
        z.ready()
        js(z, "Services.prefs.setStringPref('better-zen-folders.sticky', 'all'); return 1")
        z.close(graceful=True)
        z = s.zen('bzf-settings-migrate', mods=[MOD], profile=profile, prefs={**BASE, **legacy, 'sine.allow-unsafe-js': True})
        z.ready(); time.sleep(1)
        again = js(z, PREFS, ['sticky'])
        check('migrate: a later choice survives a restart', again['sticky'] == 'all', json.dumps(again))
    finally:
        z.close()


SET_MENU = r"""
  // What Sine's command handler does when a choice is picked.
  const d = window.__settings.w.document, [id, value] = arguments;
  const list = d.getElementById('better-zen-folders-' + id).querySelector('menulist');
  const item = [...list.querySelectorAll('menuitem')].find(i => i.getAttribute('value') === value);
  list.selectedItem = item; list.dispatchEvent(new window.__settings.w.Event('command', {bubbles: true}));
  await sleep(300); return Services.prefs.getStringPref('better-zen-folders.' + id);
"""

FITS = r"""
  const w = window.__settings.w, d = w.document;
  const dialog = d.querySelector('.sineItem[mod-id="%s"] dialog');
  const content = dialog.querySelector('.sineItemPreferenceDialogContent');
  const problems = [];
  for (const row of content.children) {
    if (!row.id?.startsWith('better-zen-folders-') || w.getComputedStyle(row).display === 'none') continue;
    const rr = row.getBoundingClientRect();
    for (const el of row.querySelectorAll('.sineItemPreferenceLabel, menulist, input, button')) {
      const r = el.getBoundingClientRect();
      if (r.right > rr.right + 1 || el.scrollWidth > el.clientWidth + 1) problems.push(row.id + ' ' + el.localName);
    }
    const list = row.querySelector('menulist');
    if (list) {
      // Sine sizes a menulist to its choice: show each choice in turn (no command, so
      // nothing is saved) and check it fits in the row, uncut.
      const selected = list.selectedItem;
      for (const item of list.querySelectorAll('menuitem')) {
        list.selectedItem = item; await sleep(30);
        const label = list.shadowRoot?.querySelector('#label') ?? list;
        const r = list.getBoundingClientRect();
        if (r.right > rr.right + 1 || label.scrollWidth > label.clientWidth + 1)
          problems.push(row.id + ' option "' + item.getAttribute('label') + '"');
      }
      list.selectedItem = selected;
    }
  }
  return {problems, dialogWidth: Math.round(dialog.getBoundingClientRect().width),
    overflow: content.scrollWidth > content.clientWidth + 1, window: [w.innerWidth, w.innerHeight]};
""" % MOD_ID

SHOT_DIALOG = r"""
  const w = window.__settings.w, d = w.document;
  const dialog = d.querySelector('.sineItem[mod-id="%s"] dialog');
  dialog.scrollTop = arguments[0]; await sleep(400);
  const r = dialog.getBoundingClientRect(), o = window.__settings.tab.linkedBrowser.getBoundingClientRect();
  return {x: o.left + r.left, y: o.top + r.top, w: r.width, h: r.height, scroll: dialog.scrollTop,
    max: dialog.scrollHeight - dialog.clientHeight};
""" % MOD_ID


def shoot_dialog(s, z, name):
    """The whole settings dialog, as a few screenshots scrolled top to bottom."""
    files, top = [], 0
    for i in range(8):
        r = js(z, SHOT_DIALOG, top)
        path = OUT / f'{name}-{i + 1}.png'
        s.grab(path, crop=(r['x'] - 4, r['y'] - 4, r['w'] + 8, r['h'] + 8))
        files.append(path.name)
        if r['scroll'] >= r['max']:
            break
        top = r['scroll'] + r['h'] - 120
    return files


def case_close(s):
    z = s.zen('bzf-settings-close', mods=[MOD], prefs=BASE)
    try:
        z.ready()
        s.fit(z)
        js(z, OPEN_SETTINGS)
        label = js(z, """
          const row = window.__settings.w.document.getElementById('better-zen-folders-folder-tab-close');
          row.scrollIntoView({block: 'center'}); await sleep(400);
          return row.querySelector('menulist').getAttribute('label');
        """)
        check('Follow Zen is selected by default', label == 'Follow Zen', str(label))
        s.grab(OUT / 'close.png')
        fit = js(z, FITS)
        check('both close choices fit', not fit['overflow'] and
              not any('folder-tab-close' in p for p in fit['problems']), str(fit))
        for choice in ('close', 'zen'):
            saved = js(z, SET_MENU, 'folder-tab-close', choice)
            active = js(z, "return document.documentElement.hasAttribute('data-bzf-always-close')")
            check(f'{choice} takes effect immediately', saved == choice and active == (choice == 'close'))
    finally:
        z.close()


def case_window(s):
    prefs = {**BASE, 'better-zen-folders.sticky': 'off', 'better-zen-folders.folder-url-pins': 'off'}
    z = s.zen('bzf-settings-window', mods=[MOD], prefs=prefs)
    try:
        z.ready(); s.fit(z)
        js(z, OPEN_SETTINGS)
        first = js(z, READ_SETTINGS)
        check('window: rows hidden from the first opening while their setting is off',
              first['shown'] == {'sticky-marker': False, 'sticky-removal-delay-seconds': False,
                                 'url-unpin-grace-seconds': False, 'menu-icon-size-percent': True,
                                 'subfolder-collapse-policy': True}, json.dumps(first['shown']))
        check('window: Preset Colours drawn right after Use Space Colour',
              first['preset'] and first['preset']['after'] == 'better-zen-folders-use-space-colour'
              and len(first['preset']['colours']) == 8, json.dumps(first['preset']))
        for id_, value in [('sticky', 'all'), ('folder-url-pins', 'chosen'), ('middle-click-folder', 'off'),
                           ('rename-on-double-click', '500'), ('drag-timing', 'long'), ('sticky-marker', 'corner')]:
            got = js(z, SET_MENU, id_, value)
            check(f'window: choosing {id_} = {value} saves it', got == value, got)
        later = js(z, READ_SETTINGS)
        check('window: rows appear when their setting is turned on',
              later['shown']['sticky-marker'] and later['shown']['sticky-removal-delay-seconds']
              and later['shown']['url-unpin-grace-seconds'], json.dumps(later['shown']))
        for id_, value in [('middle-click-folder', 'ask'), ('rename-on-double-click', '300'), ('drag-timing', 'normal'),
                           ('sticky-marker', 'underline')]:
            js(z, SET_MENU, id_, value)
        fits = js(z, FITS)
        check('window: every label and choice fits', not fits['problems'] and not fits['overflow'], json.dumps(fits))
        jumps = js(z, r"""const w = window.__settings.w, d = w.document;
          const picker = d.querySelector('.bzf-jump');
          const dialog = picker.closest('dialog');
          const bar = dialog.querySelector('.sineItemPreferenceDialogTopBar');
          const headings = dialog.querySelectorAll('.separator-label');
          const failures = [];
          for (const [index, heading] of headings.entries()) {
            picker.focus();
            picker.selectedIndex = index + 1;
            picker.dispatchEvent(new w.Event('change'));
            const name = picker.value;
            picker.dispatchEvent(new w.KeyboardEvent('keydown', {key:'Tab', cancelable:true}));
            const first = heading.parentElement.nextElementSibling;
            const bounds = d.activeElement.getBoundingClientRect();
            if (name !== heading.textContent || !first.contains(d.activeElement) ||
                bounds.top < bar.getBoundingClientRect().bottom || bounds.bottom > dialog.getBoundingClientRect().bottom)
              failures.push(heading.textContent);
          }
          return {count:headings.length, failures, pickers:d.querySelectorAll('.bzf-jump').length};""")
        check('window: each jump and Tab reaches its first visible control',
              jumps == {'count': 10, 'failures': [], 'pickers': 1}, json.dumps(jumps))
        light = shoot_dialog(s, z, 'settings-light')
        js(z, "Services.prefs.setIntPref('ui.systemUsesDarkTheme', 1); Services.prefs.setIntPref('browser.theme.toolbar-theme', 0);"
              "Services.prefs.setIntPref('browser.theme.content-theme', 0); await sleep(1200); return 1")
        dark = shoot_dialog(s, z, 'settings-dark')
        print('pictures:', light + dark, flush=True)
    finally:
        z.close()


TREE = r"""
  const add = n => gBrowser.addTrustedTab('data:text/html,<title>' + n + '</title>' + n, {skipAnimation: true});
  const a = add('Alpha'), b = add('Beta'), c = add('Gamma'), k = add('Keep');
  const work = gZenFolders.createFolder([a, b], {label: 'Work', renameFolder: false}); await sleep(300);
  const home = gZenFolders.createFolder([c], {label: 'Home', renameFolder: false}); await sleep(300);
  gBrowser.selectedTab = k; await sleep(500);
  const managers = window.__betterZenFoldersController.adapters.managers;
  window.__t = {a, b, c, k, work, home, m: n => managers.find(x => x?.constructor?.name === n), p: managers[0],
    label: f => f.labelElement ?? f.querySelector(':scope > .tab-group-label-container')};
  return true;
"""


def case_effects(s):
    z = s.zen('bzf-settings-effects', mods=[MOD], prefs=BASE)
    try:
        z.ready(); s.fit(z)
        js(z, TREE)
        # What Can Be Sticky: a Sticky tab in a closed folder shows only while tabs can be Sticky.
        r = js(z, r"""const {a, work, m} = window.__t; const sticky = m('StickyFolderVisibilityManager');
          sticky.setSticky(a, true); work.collapsed = true; await sleep(1200);
          const seen = () => a.getBoundingClientRect().height > 0;
          const out = {all: seen()};
          for (const v of ['folders', 'tabs', 'off']) { Services.prefs.setStringPref('better-zen-folders.sticky', v); await sleep(900); out[v] = seen(); }
          Services.prefs.setStringPref('better-zen-folders.sticky', 'all'); await sleep(600); work.collapsed = false; await sleep(800);
          return out;""")
        check('effects: What Can Be Sticky shows or hides a Sticky tab in a closed folder',
              r == {'all': True, 'folders': False, 'tabs': True, 'off': False}, json.dumps(r))
        # Middle-Click a Folder Name, with real middle-clicks.
        label = 'js:return window.__t.label(window.__t.home)'
        js(z, "Services.prefs.setStringPref('better-zen-folders.middle-click-folder', 'off'); await sleep(300); return 1")
        nu.focus_x_window(z.m); nu.click(z.m, label, wait=1.2, button='2')
        off = js(z, "return {exists: window.__t.home.isConnected, dialog: !!gDialogBox?.isOpen}")
        check('effects: Middle-Click "Does Nothing" leaves the folder', off == {'exists': True, 'dialog': False}, json.dumps(off))
        js(z, "Services.prefs.setStringPref('better-zen-folders.middle-click-folder', 'ask'); await sleep(300); return 1")
        question = Path(z.profile) / 'question.json'
        question.unlink(missing_ok=True)
        z.m.chrome(nu.WATCH_QUESTION, str(question))
        nu.focus_x_window(z.m); nu.click(z.m, label, wait=0.5, button='2')
        for _ in range(60):
            if question.exists():
                break
            time.sleep(0.15)
        asked = question.exists()
        nu.xdo('key', 'Escape', pause=1.0)
        kept = js(z, "return window.__t.home.isConnected")
        check('effects: Middle-Click "Asks, Then Deletes" asks; Escape keeps the folder', asked and kept, f'asked={asked} kept={kept}')
        js(z, "Services.prefs.setStringPref('better-zen-folders.middle-click-folder', 'delete'); await sleep(300); return 1")
        nu.focus_x_window(z.m); nu.click(z.m, label, wait=1.5, button='2')
        gone = js(z, "return {exists: window.__t.home.isConnected, dialog: !!gDialogBox?.isOpen}")
        check('effects: Middle-Click "Deletes at Once" deletes without asking', gone == {'exists': False, 'dialog': False}, json.dumps(gone))
        # Double-Click a Folder Name to Rename It, with real double-clicks.
        work = 'js:return window.__t.label(window.__t.work)'
        js(z, "const w = window.__t.work, rename = w.rename; window.__renames = 0;"
              " w.rename = function (...a) { window.__renames++; return rename.apply(this, a); }; return 1")
        renaming = "const n = window.__renames; window.__renames = 0; return n > 0"
        js(z, "Services.prefs.setStringPref('better-zen-folders.rename-on-double-click', 'off'); await sleep(300); return 1")
        nu.focus_x_window(z.m)
        pos = z.m.chrome(nu.pos_script(work))
        nu.xdo('mousemove', str(pos[0]), str(pos[1])); nu.xdo('click', '--repeat', '2', '--delay', '80', '1', pause=1.0)
        off = js(z, renaming)
        nu.xdo('key', 'Escape', pause=0.5)
        js(z, "window.__t.work.collapsed = false; Services.prefs.setStringPref('better-zen-folders.rename-on-double-click', '300'); await sleep(500); return 1")
        nu.focus_x_window(z.m)
        pos = z.m.chrome(nu.pos_script(work))
        nu.xdo('mousemove', str(pos[0]), str(pos[1])); nu.xdo('click', '--repeat', '2', '--delay', '80', '1', pause=1.0)
        on = js(z, renaming)
        nu.xdo('key', 'Escape', pause=0.5)
        check('effects: Double-Click to Rename off/on', off is False and on is True, f'off={off} on={on}')
        # Pinned URLs in Folders: the folder pin policy follows the dropdown.
        r = js(z, r"""const pins = window.__t.m('FolderPinRuntime'); const out = {chosen: !!pins.activation};
          Services.prefs.setStringPref('better-zen-folders.folder-url-pins', 'off'); await sleep(800); out.off = !!pins.activation;
          Services.prefs.setStringPref('better-zen-folders.folder-url-pins', 'new'); await until(() => !!pins.activation, 5000);
          out.new = !!pins.activation; out.pinNew = window.__t.p.get('pinNewFolderTabUrls');
          Services.prefs.setStringPref('better-zen-folders.folder-url-pins', 'chosen'); await sleep(600); return out;""")
        check('effects: Pinned URLs in Folders switches the folder pin feature', r == {'chosen': True, 'off': False, 'new': True, 'pinNew': True}, json.dumps(r))
        # Drag Wait Times: the drag code reads the preset (a real drag does not start on Xvfb).
        r = js(z, r"""const p = window.__t.p, out = {};
          for (const v of ['short', 'normal', 'long']) { Services.prefs.setStringPref('better-zen-folders.drag-timing', v); await sleep(200);
            out[v] = [p.get('dragHoverDelayMs'), p.get('dragDestinationDelayMs'), p.get('dragRecollapseDelayMs')]; }
          Services.prefs.setStringPref('better-zen-folders.drag-timing', 'normal'); return out;""")
        check('effects: Drag Wait Times presets', r == {'short': [250, 150, 250], 'normal': [500, 300, 500], 'long': [1000, 600, 1000]}, json.dumps(r))
        # Preset Colours: a folder using preset 4 follows the swatch, and Reset.
        r = js(z, r"""const {work, m} = window.__t; const colours = m('FolderColorManager'); colours.setPresetColor(work, 4); await sleep(300);
          const out = {before: work.getAttribute('data-better-zen-folders-color')};
          Services.prefs.setStringPref('better-zen-folders.preset-colour-4', '#aa22cc'); await sleep(400);
          out.changed = work.getAttribute('data-better-zen-folders-color');
          Services.prefs.clearUserPref('better-zen-folders.preset-colour-4'); await sleep(400);
          out.reset = work.getAttribute('data-better-zen-folders-color'); return out;""")
        check('effects: Preset Colours recolour folders using that preset',
              r['before'] and r['changed'] == '#aa22cc' and r['reset'] == r['before'], json.dumps(r))
    finally:
        z.close()


def case_ionicons(s):
    icons = os.environ.get('BZF_ZEN_ICONS')
    if not icons:
        print('SKIP ionicons: set BZF_ZEN_ICONS to a Zen Icons 0.4.2 package folder', flush=True)
        return
    # Dark theme: there an unpainted icon (Gecko's context-fill lost in a menu) draws black on dark.
    z = s.zen('bzf-settings-ionicons', mods=[Path(icons), MOD], prefs={**BASE, 'ui.systemUsesDarkTheme': 1,
              'browser.theme.content-theme': 0, 'browser.theme.toolbar-theme': 0})
    try:
        z.ready(); s.fit(z)
        js(z, TREE)
        for pack, name in (('lucide', 'calendar'), ('ionicons', 'calendar')):
          r = js(z, r"""const {work, home, m} = window.__t, [pack, name] = arguments;
          m('FolderColorManager').setPresetColor(work, 4); await sleep(300);
          const icon = `chrome://sine/content/zen-icons-local/${pack}/${name}.svg`;
          const fetched = await fetch(icon).then(r => r.ok).catch(() => false);
          gZenFolders.setFolderUserIcon(work, icon); await sleep(1200);
          const popup = document.getElementById('zenFolderActions'), label = window.__t.label(home);
          const shown = new Promise(r => popup.addEventListener('popupshown', r, {once: true}));
          const lr = label.getBoundingClientRect(), x = lr.left + 30, y = lr.top + lr.height / 2;
          label.dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, cancelable: true, composed: true, button: 2,
            clientX: x, clientY: y, screenX: window.mozInnerScreenX + x, screenY: window.mozInnerScreenY + y}));
          await Promise.race([shown, sleep(3000)]); await sleep(400);
          const menu = document.getElementById('better-zen-folders-move-folder');
          const sub = new Promise(r => menu.menupopup.addEventListener('popupshown', r, {once: true}));
          menu.openMenu(true); await Promise.race([sub, sleep(3000)]); await sleep(1500);
          const items = [...menu.menupopup.children];
          const item = items.find(i => (i.label ?? i.getAttribute('label')) === 'Work');
          const images = item ? [...item.querySelectorAll('image, img')].map(i => i.getAttribute('href') ?? i.getAttribute('src') ?? '') : [];
          const href = images.find(h => h.startsWith('data:image/svg+xml')) ?? images[0] ?? null;
          for (const p of document.querySelectorAll('menupopup')) if (p.state === 'open') p.hidePopup();
          return {fetched, popup: popup.state, items: items.map(i => i.getAttribute('label')), images: images.map(h => h.slice(0, 60)),
            painted: href?.startsWith('data:image/svg+xml') ?? false,
            colour: href?.startsWith('data:') ? [...decodeURIComponent(href).matchAll(/(?:fill|stroke)="([^"]+)"/g)].map(m => m[1]).join(',') : null,
            folder: getComputedStyle(work.querySelector('svg image') ?? work).fill};""", pack, name)
          # Zen 1.25.1b keeps context paint in this menu either way (checked by eye, 0.3.34 vs
          # 0.3.35, with and without the folder outline): this only checks Ionicons get the
          # same frozen copy as Lucide, for builds that lose it.
          check(f'ionicons: Move to Folder freezes the paint of a {pack} folder icon like Lucide',
                r['fetched'] and r['painted'] and r['colour'] and 'context-fill' not in r['colour'], json.dumps(r))
    finally:
        z.close()


def case_before(s):
    """Screenshots of the 0.3.33 settings window (from git), for comparison."""
    import subprocess, tarfile, io
    old = zenprobe.HERE / 'bzf-0.3.33'
    if not (old / 'better-zen-folders' / 'theme.json').exists():
        data = subprocess.run(['git', '-C', str(WT), 'archive', OLD_REF,
                               'better-zen-folders'], capture_output=True, check=True).stdout
        tarfile.open(fileobj=io.BytesIO(data)).extractall(old)
    z = s.zen('bzf-settings-before', mods=[old / 'better-zen-folders'], prefs=BASE)
    try:
        z.ready(); s.fit(z)
        js(z, OPEN_SETTINGS)
        print('pictures:', shoot_dialog(s, z, 'before-light'), flush=True)
    finally:
        z.close()


def package(ref):
    """The mod folder as committed at ref, unpacked into scratch."""
    out = zenprobe.HERE / f'bzf-{ref.replace("/", "-")}'
    shutil.rmtree(out, ignore_errors=True)
    data = subprocess.run(['git', '-C', str(WT), 'archive', ref, 'better-zen-folders'], capture_output=True, check=True).stdout
    tarfile.open(fileobj=io.BytesIO(data)).extractall(out, filter='data')
    return out / 'better-zen-folders'


def swap(profile, folder):
    """Replace the installed copy of this mod, as an update or downgrade would."""
    dest = Path(profile) / 'chrome' / 'sine-mods' / MOD_ID
    shutil.rmtree(dest)
    shutil.copytree(folder, dest)


RUNTIME = r"""const p = window.__betterZenFoldersController.adapters.managers[0];
  return Object.fromEntries(arguments[0].map(n => [n, p.get(n)]));"""


def case_downgrade(s):
    old = package(OLD_REF)
    version = json.loads((old / 'theme.json').read_text())['version']
    legacy = {'better-zen-folders.custom-palette-enabled': True, 'better-zen-folders.palette-1': '#123456',
              'better-zen-folders.sticky-tabs-enabled': False}
    z = s.zen('bzf-settings-downgrade', mods=[MOD], prefs={**BASE, **legacy})
    try:
        z.ready(); time.sleep(1)
        first = js(z, PREFS, ['preset-colour-1', 'sticky', 'palette-1', 'custom-palette-enabled', 'sticky-tabs-enabled'])
        check('downgrade: 0.3.35 carried the colour and Sticky choice over, old settings unchanged', first == {
            'preset-colour-1': '#123456', 'sticky': 'folders', 'palette-1': '#123456', 'custom-palette-enabled': True,
            'sticky-tabs-enabled': False}, json.dumps(first))
        js(z, "Services.prefs.setStringPref('better-zen-folders.preset-colour-2', '#444444'); return 1")
        profile = z.profile
    finally:
        z.close(graceful=True)
    # The old version, same profile. user.js no longer sets the old settings: they live in prefs.js.
    swap(profile, old)
    z = s.zen('bzf-settings-downgrade', mods=[MOD], profile=profile, prefs=BASE, extra_args=('-purgecaches',))
    try:
        z.ready(); time.sleep(1)
        seen = js(z, RUNTIME, ['palette1', 'customPaletteEnabled', 'stickyTabsEnabled', 'stickyFoldersEnabled'])
        check(f'downgrade: {version} still finds its colours and checkboxes', seen == {
            'palette1': '#123456', 'customPaletteEnabled': True, 'stickyTabsEnabled': False, 'stickyFoldersEnabled': True},
            json.dumps(seen))
        js(z, "Services.prefs.setStringPref('better-zen-folders.palette-1', '#333333');"
              " Services.prefs.setBoolPref('better-zen-folders.sticky-folders-enabled', false); await sleep(300); return 1")
    finally:
        z.close(graceful=True)
    swap(profile, MOD)
    z = s.zen('bzf-settings-downgrade', mods=[MOD], profile=profile, prefs=BASE, extra_args=('-purgecaches',))
    try:
        z.ready(); time.sleep(1)
        again = js(z, PREFS, ['preset-colour-1', 'preset-colour-2', 'sticky', 'settings-version', 'palette-1',
                              'sticky-folders-enabled'])
        swatch = js(z, RUNTIME, ['palette1', 'palette2', 'stickyTabsEnabled', 'stickyFoldersEnabled'])
        check(f'downgrade: back on 0.3.35 nothing is lost (changes made in {version} stay there)', again == {
            'preset-colour-1': '#123456', 'preset-colour-2': '#444444', 'sticky': 'folders', 'settings-version': 2,
            'palette-1': '#333333', 'sticky-folders-enabled': False} and swatch == {
            'palette1': '#123456', 'palette2': '#444444', 'stickyTabsEnabled': False, 'stickyFoldersEnabled': True},
            json.dumps([again, swatch]))
    finally:
        z.close()


def case_failwrite(s):
    legacy = {'better-zen-folders.sticky-tabs-enabled': False, 'better-zen-folders.middle-click-delete-confirm': False}
    # Run 1: the mod is off at start. Give What Can Be Sticky a built-in true/false value, so
    # Zen refuses to save text in it, then let Sine load the mod into a new window.
    z = s.zen('bzf-settings-failwrite', mods=[MOD], prefs={**BASE, **legacy, 'sine.allow-unsafe-js': False})
    try:
        z.ready()
        loaded = js(z, r"""Services.prefs.getDefaultBranch('').setBoolPref('better-zen-folders.sticky', true);
          let refused = false; try { Services.prefs.setStringPref('better-zen-folders.sticky', 'tabs'); } catch { refused = true; }
          Services.prefs.setBoolPref('sine.allow-unsafe-js', true);
          const win = OpenBrowserWindow(); await until(() => win.__betterZenFoldersController, 20000); await sleep(800);
          const out = {refused, loaded: !!win.__betterZenFoldersController}; win.close(); return out;""")
        after = js(z, PREFS, ['middle-click-folder', 'settings-version', 'settings-migrated'])
        record = json.loads(after['settings-migrated'] or '[]')
        check('failwrite: the failed group is left to retry and the migration stays unfinished',
              loaded == {'refused': True, 'loaded': True} and after['middle-click-folder'] == 'delete'
              and after['settings-version'] is None and 'sticky' not in record and 'middle-click-folder' in record,
              json.dumps([loaded, after]))
        profile = z.profile
    finally:
        z.close(graceful=True)
    z = s.zen('bzf-settings-failwrite', mods=[MOD], profile=profile, prefs={**BASE, **legacy})
    try:
        z.ready(); time.sleep(1)
        again = js(z, PREFS, ['sticky', 'middle-click-folder', 'settings-version'])
        check('failwrite: the next start finishes it', again == {'sticky': 'folders', 'middle-click-folder': 'delete',
              'settings-version': 2}, json.dumps(again))
    finally:
        z.close()


def case_dropdowns(s):
    prefs = {**BASE, 'better-zen-folders.rename-on-double-click': '450', 'better-zen-folders.url-unpin-grace-seconds': '3',
             'better-zen-folders.drag-timing': 'custom', 'better-zen-folders.drag-hover-delay-ms': 800}
    z = s.zen('bzf-settings-dropdowns', mods=[MOD], prefs=prefs)
    try:
        z.ready(); s.fit(z)
        js(z, OPEN_SETTINGS)
        picked = {id_: js(z, SET_MENU, id_, value) for id_, value in
                  [('rename-on-double-click', '500'), ('url-unpin-grace-seconds', '0'), ('drag-timing', 'short')]}
        m = js(z, READ_SETTINGS)['menus']
        check('dropdowns: after a preset, the custom choices are still offered',
              picked == {'rename-on-double-click': '500', 'url-unpin-grace-seconds': '0', 'drag-timing': 'short'}
              and 'On, 0.45 s Wait (Custom)' in m['rename-on-double-click']['items']
              and '3 Seconds (Custom)' in m['url-unpin-grace-seconds']['items']
              and 'Custom (Set in about:config)' in m['drag-timing']['items'], json.dumps([picked, m]))
        back = {id_: js(z, SET_MENU, id_, value) for id_, value in [('rename-on-double-click', '450'), ('drag-timing', 'custom')]}
        runtime = js(z, RUNTIME, ['folderTitleClickDelayMs', 'dragHoverDelayMs', 'dragDestinationDelayMs'])
        m = js(z, READ_SETTINGS)['menus']
        check('dropdowns: picking Custom brings the number back, and the mod uses it',
              back == {'rename-on-double-click': '450', 'drag-timing': 'custom'}
              and m['rename-on-double-click']['label'] == 'On, 0.45 s Wait (Custom)'
              and runtime == {'folderTitleClickDelayMs': 450, 'dragHoverDelayMs': 800, 'dragDestinationDelayMs': 300},
              json.dumps([back, runtime, m['rename-on-double-click']]))
        js(z, SET_MENU, 'drag-timing', 'short')
        js(z, "Services.prefs.setIntPref('better-zen-folders.drag-hover-delay-ms', 500); await sleep(300); return 1")
        m = js(z, READ_SETTINGS)['menus']
        check('dropdowns: Custom for drag waits leaves once they match a preset',
              m['drag-timing']['items'] == ['Short (0.25 s)', 'Normal (0.5 s)', 'Long (1 s)'], json.dumps(m['drag-timing']))
        js(z, "gBrowser.removeTab(window.__settings.tab); await sleep(500); return 1")
        js(z, OPEN_SETTINGS)
        m = js(z, READ_SETTINGS)['menus']
        check('dropdowns: reopened later, a custom number not in use is still offered',
              m['url-unpin-grace-seconds']['label'] == 'No Wait' and '3 Seconds (Custom)' in m['url-unpin-grace-seconds']['items'],
              json.dumps(m['url-unpin-grace-seconds']))
    finally:
        z.close()


def case_delays(s):
    fields = ['stickyRemovalDelaySeconds', 'urlUnpinGraceSeconds', 'renameOnDoubleClick',
              'dragHoverDelayMs', 'dragDestinationDelayMs', 'dragRecollapseDelayMs']
    z = s.zen('bzf-settings-delays', mods=[MOD], prefs={**BASE, 'better-zen-folders.drag-timing': 'long'})

    def shown():
        return js(z, r"""const d = window.__settings.w.document;
          return arguments[0].map(name => d.querySelector('input[data-bzf-delay="' + name + '"]')?.value);""", fields)

    def focus(selector):
        ready = js(z, r"""const d = window.__settings.w.document, el = d.querySelector(arguments[0]);
          if (!el) return false;
          el.scrollIntoView({block: 'center', behavior: 'instant'});
          el.focus(); await sleep(100);
          return d.activeElement === el && el.getBoundingClientRect().width > 0;""", selector)
        if not ready:
            raise RuntimeError(f'Cannot focus {selector}')

    def edit(name, value, key='Tab'):
        focus(f'input[data-bzf-delay="{name}"]')
        if name in ('dragDestinationDelayMs', 'renameOnDoubleClick'):
            top = js(z, "return window.__settings.w.document.activeElement.closest('dialog').scrollTop")
            r = js(z, SHOT_DIALOG, top)
            s.grab(OUT / f'delays-{name}.png', crop=(r['x'], r['y'], r['w'], r['h']))
        nu.xdo('key', 'ctrl+a', pause=0.05)
        nu.xdo('type', '--delay', '25', value, pause=0.1)
        if key:
            nu.xdo('key', key, pause=0.25)

    try:
        z.ready(); s.fit(z)
        js(z, OPEN_SETTINGS)
        nu.focus_x_window(z.m)
        first = shown()
        check('delays: existing Long waits and defaults appear in milliseconds',
              first == ['500', '0', '300', '1000', '600', '1000'], json.dumps(first))
        edit('dragDestinationDelayMs', '415', 'Return')
        drag = js(z, RUNTIME, fields[3:])
        check('delays: editing only the drop list wait keeps both other Long waits',
              drag == {'dragHoverDelayMs': 1000, 'dragDestinationDelayMs': 415, 'dragRecollapseDelayMs': 1000}
              and shown()[3:] == ['1000', '415', '1000'], json.dumps(drag))
        edit('stickyRemovalDelaySeconds', '735')
        edit('urlUnpinGraceSeconds', '1234')
        edit('renameOnDoubleClick', '425')
        edit('dragHoverDelayMs', '645')
        edit('dragRecollapseDelayMs', '875')
        expected = ['735', '1234', '425', '645', '415', '875']
        runtime = js(z, RUNTIME, [*fields[:2], 'folderTitleClickDelayMs', *fields[3:]])
        check('delays: all six edits reach the mod, with only undo waits converted to seconds',
              runtime == {'stickyRemovalDelaySeconds': '0.735', 'urlUnpinGraceSeconds': '1.234',
                          'folderTitleClickDelayMs': 425, 'dragHoverDelayMs': 645,
                          'dragDestinationDelayMs': 415, 'dragRecollapseDelayMs': 875}, json.dumps(runtime))
        edit('dragHoverDelayMs', '4.5', None)
        invalid = js(z, """const el = window.__settings.w.document.activeElement;
          return !el.validity.valid && el.getAttribute('aria-invalid') === 'true';""")
        nu.xdo('key', 'Escape')
        restored = js(z, """const d = window.__settings.w.document;
          const el = d.querySelector('input[data-bzf-delay="dragHoverDelayMs"]');
          return el.closest('dialog').open && el.validity.valid && el.value === '645';""")
        check('delays: invalid input leaves the wait alone and Escape restores it without closing settings',
              invalid and restored and js(z, RUNTIME, ['dragHoverDelayMs'])['dragHoverDelayMs'] == 645)
        focus('input.bzf-rename-enabled')
        nu.xdo('key', 'space')
        off = js(z, RUNTIME, ['doubleClickRename'])
        focus('input.bzf-rename-enabled')
        nu.xdo('key', 'space')
        on = js(z, RUNTIME, ['doubleClickRename', 'folderTitleClickDelayMs'])
        check('delays: switching rename off and back on restores the typed wait',
              off == {'doubleClickRename': False} and on == {'doubleClickRename': True, 'folderTitleClickDelayMs': 425},
              json.dumps([off, on]))
        js(z, "gBrowser.removeTab(window.__settings.tab); await sleep(500); return 1")
        js(z, OPEN_SETTINGS)
        reopened = shown()
        check('delays: all six values survive reopening the page', reopened == expected, json.dumps(reopened))
        # A background tab remembers its last focused box. A change elsewhere
        # must still reach that box so the page doesn't show an obsolete wait.
        focus('input[data-bzf-delay="urlUnpinGraceSeconds"]')
        js(z, """const other = gBrowser.addTrustedTab('about:blank');
          gBrowser.selectedTab = other; await sleep(300);
          Services.prefs.setStringPref('better-zen-folders.url-unpin-grace-seconds', '0');
          await sleep(300); gBrowser.selectedTab = window.__settings.tab; await sleep(300);""")
        check('delays: a change in another tab updates the last focused wait', shown()[1] == '0')
    finally:
        z.close()


def case_unload(s):
    prefs = {**BASE, 'better-zen-folders.sticky': 'off', 'better-zen-folders.rename-on-double-click': '450'}
    z = s.zen('bzf-settings-unload', mods=[MOD], prefs=prefs)
    try:
        z.ready()
        js(z, OPEN_SETTINGS)
        r = js(z, r"""const w = window.__settings.w, d = w.document, row = id => d.getElementById('better-zen-folders-' + id);
          const state = () => ({marker: row('sticky-marker').style.display, undo: row('sticky-removal-delay-seconds').style.display,
            custom: [...d.querySelectorAll('menuitem')].filter(i => i.getAttribute('label')?.endsWith('(Custom)')).length,
            jump: !!d.querySelector('.bzf-jump'), preset: !!d.getElementById('better-zen-folders-preset-colours')});
          const before = state();
          // Another script shows a row; a refresh hides it again; unload must give it back.
          row('sticky-removal-delay-seconds').style.display = 'block';
          Services.prefs.setStringPref('better-zen-folders.folder-url-pins', 'off'); await sleep(300);
          w.__betterZenFoldersSettingsCleanup(); await sleep(300);
          return {before, after: state(), shown: w.getComputedStyle(row('sticky-marker')).display !== 'none'};""")
        check('unload: hidden rows show again, another script\'s change is kept, added choices and colour row removed',
              r['before'] == {'marker': 'none', 'undo': 'none', 'custom': 1, 'preset': True, 'jump': True}
              and r['after'] == {'marker': '', 'undo': 'block', 'custom': 0, 'preset': False, 'jump': False}
              and r['shown'], json.dumps(r))
    finally:
        z.close()


CASES = {'before': case_before, 'migrate': case_migrate, 'downgrade': case_downgrade, 'failwrite': case_failwrite,
         'dropdowns': case_dropdowns, 'delays': case_delays, 'unload': case_unload, 'window': case_window,
         'effects': case_effects, 'ionicons': case_ionicons, 'close': case_close}


def main(argv):
    names = argv or list(CASES)
    OUT.mkdir(parents=True, exist_ok=True)
    with Screen(size=(1280, 900), scale=1, display=DISPLAY) as s:
        for name in names:
            try:
                CASES[name](s)
            except Exception as error:  # report and go on to the next case
                check(f'{name}: ran without error', False, repr(error))
    failed = [n for n, ok in RESULTS if not ok]
    print(f'\n{len(RESULTS) - len(failed)}/{len(RESULTS)} passed' + (f'; failed: {failed}' if failed else ''), flush=True)
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))

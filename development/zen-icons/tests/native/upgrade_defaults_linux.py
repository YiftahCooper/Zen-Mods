"""Zen Icons 0.4.5: picker defaults saved with 0.4.4's settings rows still work after the update.

In one disposable Zen 1.25.1b profile with Sine, on a private Xvfb screen:

1. With the old package (0.4.4, which still had the rows), set the defaults the way a
   user did: in Sine's settings window untick Show Lucide Icons and type "Animals, Flags"
   for the tab picker, untick Show Emojis and type "Flags" for the folder picker, untick
   Show Zen Icons and type "Animals" for the Space picker. Quit.
2. Swap in the new package, as a Sine update would, and start the same profile again.
3. Check: the saved values are untouched; the settings window has none of the old rows;
   each picker (tab, folder, Space) opens with its saved icon set and categories unticked
   in Filter and missing from the list; Save as Defaults in each picker writes that
   picker's values only; no error from Zen Icons or Sine's settings code.

Run (WSL, numpy needed, so no -I):

    ZENSHOT_DISPLAY=127.0.0.1:92 python3 development/zen-icons/tests/native/upgrade_defaults_linux.py \\
        --old <0.4.4 mod folder> --new <0.4.5 mod folder> [--shots <out folder>]

--shots saves filter-after-update.png: the tab picker's Filter panel right after the update.
Exits non-zero on any failure. Never touches any other profile.
"""
import argparse, json, os, shutil, sys, time
from pathlib import Path

REPO = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(REPO / 'development' / 'tools'))
from zenshot import Screen  # noqa: E402

failed = []


def check(name, ok, detail=''):
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f'  {json.dumps(detail)[:600]}'), flush=True)
    if not ok:
        failed.append(name)


WRAP = ('const args = arguments; return (async (arguments) => { const sleep = ms => new Promise(r => setTimeout(r, ms));'
        'const until = async (f, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = f(); if (v) return v; await sleep(150); } throw new Error("timed out"); };'
        '%s })(args);')

KINDS = ('tab', 'folder', 'space')
# Xvfb has no window manager: opening Filter (a second top-level popup) would make GTK roll
# up both popups (see scripts/readme_screenshots.py). The script closes popups itself.
PREFS_ZEN = {'ui.popup.disable_autohide': True, 'ui.systemUsesDarkTheme': 0}
PROVIDERS = ('emoji', 'zen', 'lucide', 'custom')
# What the user set with 0.4.4's rows: (provider to untick, Hidden Categories text).
OLD = {'tab': ('lucide', 'Animals, Flags'), 'folder': ('emoji', 'Flags'), 'space': ('zen', 'Animals')}

OPEN_SETTINGS = '''
  const t = gBrowser.addTrustedTab('about:preferences'); gBrowser.selectedTab = t;
  const win = () => t.linkedBrowser.contentWindow;
  const gear = () => win()?.document?.querySelector('.sineItem[mod-id="zen-icons-local"] .sineItemConfigureButton');
  await until(gear); win().gotoPref('paneSineMods'); await sleep(800);
  gear().click(); await sleep(1500);
  window.__zi_settings = t;
  return 1;'''

# Error capture, as in settings.js: uncaught errors and console.error().
LISTEN = '''
  window.__zi_errors = [];
  const push = e => window.__zi_errors.push(e);
  window.__zi_l1 = {observe(m){ try { const e = m.QueryInterface(Ci.nsIScriptError);
    if (!(e.flags & Ci.nsIScriptError.warningFlag)) push(e.errorMessage + ' @ ' + e.sourceName); } catch { push(String(m.message ?? m)); } }};
  Services.console.registerListener(window.__zi_l1);
  window.__zi_api = Cc['@mozilla.org/consoleAPI-storage;1'].getService(Ci.nsIConsoleAPIStorage);
  window.__zi_l2 = ev => { const m = ev.wrappedJSObject ?? ev;
    if (m.level === 'error') push('console.error: ' + (m.arguments ?? []).map(String).join(' ') + ' @ ' + m.filename); };
  window.__zi_api.addLogEventListener(window.__zi_l2, Services.scriptSecurityManager.getSystemPrincipal());
  return 1;'''
UNLISTEN = '''Services.console.unregisterListener(window.__zi_l1); window.__zi_api.removeLogEventListener(window.__zi_l2);
  return window.__zi_errors;'''

# Open a picker of one kind, wait for it to settle.
OPEN_PICKER = '''
  const kind = arguments[0];
  const picker = () => document.getElementById('PanelUI-zen-emojis-picker');
  const root = () => document.getElementById('zen-icons-sine-root');
  if (picker().state === 'open') { picker().hidePopup(); await sleep(500); }
  if (kind === 'tab') {
    const tab = gBrowser.tabs.find(t => !t.hasAttribute('zen-empty-tab') && !t.closest('zen-folder')) ?? gBrowser.selectedTab;
    gZenEmojiPicker.open(tab.iconImage, {emojiAsSVG: true, closeOnSelect: false, onSelect() {}}).catch(() => {});
  } else if (kind === 'folder') {
    gZenFolders.changeFolderUserIcon(window.__zi_folder);
  } else {
    gZenWorkspaces.changeWorkspaceIcon();
  }
  await until(() => picker().state === 'open' && root());
  await until(() => !root().querySelector('.zen-icons-grid[aria-busy="true"]'), 15000);
  await sleep(700);
  return 1;'''

# The open picker's state: Filter ticks and what the list shows.
STATE = '''
  const root = document.getElementById('zen-icons-sine-root');
  const filter = document.getElementById('zen-icons-sine-filter-panel');
  const providers = Object.fromEntries([...filter.querySelectorAll('input[data-provider]')].map(i => [i.dataset.provider, i.checked]));
  const unticked = [...filter.querySelectorAll('input[data-category-toggle]')].filter(i => !i.checked).map(i => i.dataset.categoryToggle.toLowerCase());
  const listed = [...root.querySelectorAll('.zen-icons-group')].map(g => (g.dataset.category || '').toLowerCase());
  const tileProviders = [...new Set([...root.querySelectorAll('.zen-icons-result[data-provider]')].filter(b => b.dataset.iconId).map(b => b.dataset.provider))];
  return {providers, unticked, listed, tileProviders, save: filter.querySelector('.zen-icons-save-defaults')?.textContent};'''

PREFS = '''
  const out = {};
  for (const kind of ['tab', 'folder', 'space']) {
    for (const p of ['emoji', 'zen', 'lucide', 'custom']) { const k = `zen-icons.${kind}.show-${p}`;
      out[k] = Services.prefs.prefHasUserValue(k) ? Services.prefs.getBoolPref(k) : null; }
    const k = `zen-icons.${kind}.hidden-categories`;
    out[k] = Services.prefs.prefHasUserValue(k) ? Services.prefs.getStringPref(k) : null;
  }
  return out;'''


def main(argv):
    ap = argparse.ArgumentParser()
    ap.add_argument('--old', type=Path, required=True)
    ap.add_argument('--new', type=Path, required=True)
    ap.add_argument('--shots', type=Path)
    a = ap.parse_args(argv)
    old_version = json.loads((a.old / 'theme.json').read_text())['version']
    new_version = json.loads((a.new / 'theme.json').read_text())['version']
    print(f'old package {old_version}, new package {new_version}', flush=True)
    display = os.environ.get('ZENSHOT_DISPLAY', '127.0.0.1:92')
    with Screen(scale=2, size=(1280, 1000), display=display) as s:
        # ---- 1. The old package: set the defaults through its settings rows. ----
        with s.zen('zen-icons-upgrade', mods=[a.old], prefs=PREFS_ZEN) as z:
            z.ready()
            time.sleep(2)
            js = lambda body, *args: z.m.chrome(WRAP % body, *args)
            profile = z.profile
            js('window.moveTo(0, 0); window.resizeTo(1280, 1000); await sleep(500); return 1;')
            js(OPEN_SETTINGS)
            got = js('''const doc = window.__zi_settings.linkedBrowser.contentDocument; const old = arguments[0];
              const res = {};
              for (const [kind, [provider, hidden]] of Object.entries(old)) {
                const shell = doc.getElementById(`zen-icons-${kind}-show-${provider}`);
                if (!shell) { res[kind] = 'no row'; continue; }
                shell.click(); await sleep(200);
                const input = doc.querySelector(`#zen-icons-${kind}-hidden-categories input`);
                input.value = hidden; input.dispatchEvent(new Event('change', {bubbles: true})); await sleep(200);
                res[kind] = 'set';
              }
              return res;''', {k: list(v) for k, v in OLD.items()})
            check(f'{old_version}: the settings window has the rows, and they were used', got == {k: 'set' for k in KINDS}, got)
            before = js(PREFS)
            for kind, (provider, hidden) in OLD.items():
                check(f'{old_version}: {kind} picker saved {provider} off and "{hidden}" hidden',
                      before[f'zen-icons.{kind}.show-{provider}'] is False
                      and before[f'zen-icons.{kind}.hidden-categories'] == hidden, before)
            z.close(graceful=True)
        # ---- 2. Update: swap the mod folder, as Sine's update does. ----
        mods = profile / 'chrome' / 'sine-mods'
        target = mods / 'zen-icons-local'
        shutil.rmtree(target)
        shutil.copytree(a.new, target, ignore=shutil.ignore_patterns('package-inventory.json'))
        registry = json.loads((mods / 'mods.json').read_text())
        manifest = json.loads((a.new / 'theme.json').read_text())
        registry['zen-icons-local'].update({k: v for k, v in manifest.items() if k not in ('scripts',)})
        (mods / 'mods.json').write_text(json.dumps(registry))
        # ---- 3. The new package, same profile. ----
        with s.zen('zen-icons-upgrade', profile=profile, prefs=PREFS_ZEN) as z:
            z.ready()
            time.sleep(2)
            js = lambda body, *args: z.m.chrome(WRAP % body, *args)
            js('window.moveTo(0, 0); window.resizeTo(1280, 1000); await sleep(500); return 1;')
            js(LISTEN)
            running = js('return !!(await until(() => document.getElementById("PanelUI-zen-emojis-picker")?.hasAttribute("zen-icons-enhanced")));')
            installed = json.loads((target / 'theme.json').read_text())['version']
            check(f'the updated package ({installed}) runs in the same profile', running and installed == new_version, installed)
            after = js(PREFS)
            check('the update left every saved picker default as it was', after == before, {'before': before, 'after': after})
            js(OPEN_SETTINGS)
            rows = js('''const doc = window.__zi_settings.linkedBrowser.contentDocument;
              await until(() => doc.getElementById('zen-icons-defaults-heading'));
              const dialog = doc.getElementById('zen-icons-defaults-heading').closest('dialog');
              return {ids: [...dialog.querySelectorAll('[id^="zen-icons"]')].map(n => n.id), text: dialog.textContent.replace(/\\s+/g, ' ').trim()};''')
            check(f'{new_version}: the settings window shows none of the old rows',
                  rows['ids'] == ['zen-icons-behaviour-heading', 'zen-icons-double-click-icons', 'zen-icons-tab-use-space-colour',
                                  'zen-icons-defaults-heading', 'zen-icons-defaults-note']
                  and 'Hidden Categories' not in rows['text'] and 'Show Emojis' not in rows['text'], rows)
            js('gBrowser.removeTab(window.__zi_settings); await sleep(500); '
               'const tab = gBrowser.addTrustedTab("about:blank"); gBrowser.selectedTab = tab; await sleep(300);'
               'const other = gBrowser.addTrustedTab("about:blank"); await sleep(300);'
               'window.__zi_folder = await gZenFolders.createFolder([other], {label: "Home", renameFolder: false}); await sleep(500); return 1;')
            for kind in KINDS:
                provider, hidden = OLD[kind]
                hidden_keys = [h.strip().lower() for h in hidden.split(',')]
                js(OPEN_PICKER, kind)
                js('document.getElementById("zen-icons-sine-root").querySelector(".zen-icons-filter-button").click();'
                   'await until(() => document.getElementById("zen-icons-sine-filter-panel")?.state === "open"); await sleep(600); return 1;')
                st = js(STATE)
                check(f'{kind} picker: Filter shows the saved icon set unticked',
                      st['providers'].get(provider) is False
                      and all(v for p, v in st['providers'].items() if p != provider), st['providers'])
                check(f'{kind} picker: the list has no {provider} tiles', provider not in st['tileProviders'], st['tileProviders'])
                check(f'{kind} picker: Filter shows the saved hidden categories unticked',
                      sorted(st['unticked']) == sorted(hidden_keys), st['unticked'])
                check(f'{kind} picker: the hidden categories are missing from the list',
                      not set(hidden_keys) & set(st['listed']) and len(st['listed']) > 5, st['listed'])
                if kind == 'tab' and a.shots:
                    a.shots.mkdir(parents=True, exist_ok=True)
                    box = js('const r = document.getElementById("zen-icons-sine-filter-panel").getOuterScreenRect();'
                             'return [r.left, r.top, r.width, r.height];')
                    x, y, w, h = box
                    print('filter-after-update.png', s.grab(a.shots / 'filter-after-update.png', crop=(x - 8, y - 8, w + 16, min(h + 16, 1000 - y + 8))), flush=True)
                # Save as Defaults: tick the icon set back on and show the first hidden category again.
                saved = js('''const filter = document.getElementById('zen-icons-sine-filter-panel'); const [provider, show] = arguments;
                  const set = (i, v) => { if (i.checked !== v) { i.checked = v; i.dispatchEvent(new Event('change', {bubbles: true})); } };
                  set(filter.querySelector(`input[data-provider="${provider}"]`), true); await sleep(300);
                  set([...filter.querySelectorAll('input[data-category-toggle]')].find(i => i.dataset.categoryToggle.toLowerCase() === show), true); await sleep(300);
                  filter.querySelector('.zen-icons-save-defaults').click(); await sleep(300);
                  return filter.querySelector('.zen-icons-defaults-note').textContent;''', provider, hidden_keys[0])
                now = js(PREFS)
                rest = hidden_keys[1:]
                changed = {k: (after[k], now[k]) for k in now if now[k] != after[k]}
                check(f'{kind} picker: Save as Defaults writes this picker\'s choice',
                      now[f'zen-icons.{kind}.show-{provider}'] is True
                      and now[f'zen-icons.{kind}.hidden-categories'] == ', '.join(rest)
                      and all(now[k] is not False for k in now if k.startswith(f'zen-icons.{kind}.show-')), changed)
                check(f'{kind} picker: other pickers\' defaults are untouched',
                      all(now[k] == after[k] for k in now if not k.startswith(f'zen-icons.{kind}.')), changed)
                check(f'{kind} picker: the Filter note confirms the save', 'Saved' in saved, saved)
                js('document.getElementById("zen-icons-sine-filter-panel").hidePopup(); await sleep(300); return 1;')
                after = now
                # Reopen: the new default is what the picker opens with.
                js(OPEN_PICKER, kind)
                js('document.getElementById("zen-icons-sine-root").querySelector(".zen-icons-filter-button").click();'
                   'await until(() => document.getElementById("zen-icons-sine-filter-panel")?.state === "open"); await sleep(600); return 1;')
                st = js(STATE)
                check(f'{kind} picker: reopened with the newly saved defaults',
                      st['providers'].get(provider) is True and sorted(st['unticked']) == sorted(rest), st)
                js('document.getElementById("zen-icons-sine-filter-panel").hidePopup(); await sleep(200);'
                   'document.getElementById("PanelUI-zen-emojis-picker").hidePopup(); await sleep(400); return 1;')
            errors = js(UNLISTEN)
            for e in errors:
                print('logged:', e.splitlines()[0][:300], flush=True)
            known = "Unknown pref type 'text'"
            ours = [e for e in errors if ('zen-icons' in e.lower() or 'sine' in e.lower()) and known not in e]
            check('no errors from Zen Icons or Sine\'s settings code after the update', not ours, ours)
    print('FAILED: ' + ', '.join(failed) if failed else 'all upgrade checks passed', flush=True)
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))

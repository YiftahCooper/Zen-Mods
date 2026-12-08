"""Comparison sheets for Zen Icons' built-in sets, drawn by a disposable Zen (Gecko).

Two sheets, both for the owner to judge by eye:

  arc     Arc's Space icons (Ionicons) that Zen may lack, each with its best match
          among all of Zen's own selectable icons (measured overlap), then all of
          Zen's icons in one grid. Zen's file names don't always match the drawing.
  lucide  Every Lucide icon that Zen Icons hides because a Zen icon claims it
          (`lucideEquivalentIds` in ZenBuiltInIcons.mjs; since 0.4.3 only code and
          rss, so this sheet was made for 0.4.2's 92 pairs): Zen's icon, the Lucide
          icon, the two drawn on top of each other, and how much of their inked
          area they share (intersection over union, 0-100%, measured at 64 px).

Run from a Linux/WSL checkout:

    python3 -I development/zen-icons/scripts/icon_compare_sheets.py <out folder> \
        --zen-icons <folder of Zen's selectable/*.svg> [--ionicons <folder>] \
        [--verdicts <json>]

<folder of Zen's selectable/*.svg> is the real set from Zen's browser/omni.ja:
    unzip -j <zen>/browser/omni.ja 'chrome/browser/skin/classic/browser/zen-icons/selectable/*' -d <folder>
--ionicons defaults to src/browser/themes/shared/zen-icons/common/ionicons. Lucide comes from
node_modules/lucide-static/icons (npm ci). --verdicts is a JSON object {"zen-id>lucide-id":
"identical"|"similar"|"different"} shown as a last column. Writes arc.png, lucide.png,
arc.json and lucide.json (the measured scores). Uses development/tools/zenprobe.py (headless).
"""
import argparse, base64, html, json, re, subprocess, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROJECT = HERE.parent
REPO = PROJECT.parents[1]
sys.path.insert(0, str(REPO / 'development' / 'tools'))
import zenprobe  # noqa: E402

LUCIDE = PROJECT / 'node_modules' / 'lucide-static' / 'icons'
IONICONS = PROJECT / 'src' / 'browser' / 'themes' / 'shared' / 'zen-icons' / 'common' / 'ionicons'

# The Arc icons the handoff listed as missing from Zen, then the two the owner
# wanted as alternatives, then star and medical (which Zen has, under swapped names).
ARC_CANDIDATES = ['bulb', 'server', 'albums', 'calendar', 'bandage', 'receipt', 'thumbs-up',
                  'train', 'cloud-outline', 'musical-note', 'star', 'medical']
# Pairs that look alike by eye, drawn large and on top of each other.
CLOSE_PAIRS = [('server', 'coins'), ('cloud-outline', 'cloud'), ('musical-note', 'music'),
               ('calendar', 'time'), ('receipt', 'page')]


def painted(svg):
    """An SVG that paints in black without Gecko's context paint."""
    svg = re.sub(r'<\?xml[^>]*>', '', svg)
    svg = re.sub(r'^#.*\n', '', svg, flags=re.M)
    for key, value in (('context-fill-opacity', '1'), ('context-stroke-opacity', '1'),
                       ('context-fill', '#000'), ('context-stroke', '#000'), ('currentColor', '#000')):
        svg = svg.replace(key, value)
    return svg


def data_url(svg):
    return 'data:image/svg+xml;base64,' + base64.b64encode(painted(svg).encode()).decode()


def builtin_claims():
    script = ('import(process.argv[1]).then(m=>console.log(JSON.stringify(m.ZEN_BUILT_IN_ICONS'
              '.filter(r=>r.lucideEquivalentIds).map(r=>[r.id.slice(4),r.name,r.source.split("/").pop(),'
              'r.lucideEquivalentIds]))))')
    out = subprocess.run(['node', '-e', script, str(PROJECT / 'src/zen/common/emojis/ZenBuiltInIcons.mjs')],
                         capture_output=True, text=True, check=True).stdout
    return json.loads(out)


STYLE = """
body{font:13px system-ui,sans-serif;margin:16px;color:#111;background:#fff}
h1{font-size:18px;margin:0 0 4px} h2{font-size:15px;margin:18px 0 6px} p{margin:2px 0 8px;color:#333;max-width:1100px}
table{border-collapse:collapse} td,th{border:1px solid #ccc;padding:4px 6px;text-align:center;vertical-align:middle}
th{font-weight:600;background:#f3f3f3} .ic{width:40px;height:40px;display:block;margin:auto}
.ov{position:relative;width:40px;height:40px;margin:auto} .ov img{position:absolute;inset:0;width:40px;height:40px}
.big .ic,.big .ov,.big .ov img{width:96px;height:96px}
.ov .b{opacity:.85;filter:invert(27%) sepia(95%) saturate(4000%) hue-rotate(350deg)} .ov .a{opacity:.35}
.lab{font-size:11px;color:#444;max-width:110px;margin:auto} .cols{display:flex;gap:14px;align-items:flex-start}
.grid{display:grid;grid-template-columns:repeat(11,96px);gap:4px} .cell{border:1px solid #ddd;padding:6px 2px}
.identical{background:#e3f4e3} .similar{background:#fff3d6} .different{background:#fde2e2}
.score{font-variant-numeric:tabular-nums}
"""


def img(svg, cls='ic'):
    return f'<img class="{cls}" src="{data_url(svg)}" alt="">'


def overlay(a, b):
    return f'<div class="ov">{img(a, "a")}{img(b, "b")}</div>'


def arc_page(zen, ion):
    rows = ''.join(f'<tr class="best"><td>{img(ion[name])}<div class="lab">{name}</div></td>'
                   f'<td class="match"></td><td class="score" data-key="{name}"></td>'
                   f'<td class="second"></td></tr>' for name in ARC_CANDIDATES if name in ion)
    close = ''.join(f'<tr class="big"><td>{img(ion[a])}<div class="lab">Ionicons {a}</div></td>'
                    f'<td>{img(zen[b + ".svg"])}<div class="lab">Zen {b}.svg</div></td>'
                    f'<td>{overlay(zen[b + ".svg"], ion[a])}</td><td class="score" data-key="{a}>{b}"></td></tr>'
                    for a, b in CLOSE_PAIRS if a in ion)
    grid = ''.join(f'<div class="cell"><img class="ic zen" data-name="{html.escape(n[:-4])}" '
                   f'src="{data_url(svg)}" alt=""><div class="lab">{html.escape(n[:-4])}</div></div>'
                   for n, svg in sorted(zen.items()))
    return f"""<!doctype html><meta charset=utf-8><style>{STYLE}</style>
<h1>Arc's icons (Ionicons) against all {len(zen)} of Zen's own icons</h1>
<p>Each Ionicons drawing is compared with every Zen icon below. Best match: the Zen icon whose
inked area overlaps it most at 64 px (100% = the same shape; the same drawing exported twice
gives about 95-100%). File names in Zen do not always match the drawing.</p>
<table><tr><th>Ionicons</th><th>Best match in Zen (file)</th><th>Overlap</th><th>Next best</th></tr>
{rows}</table>
<h2>Look-alikes, larger ("On top": Zen in grey, Ionicons in red)</h2>
<table><tr><th>Ionicons</th><th>Zen</th><th>On top</th><th>Overlap</th></tr>{close}</table>
<h2>All of Zen's own selectable icons ({len(zen)}, Zen 1.25.1b), by file name</h2>
<div class="grid">{grid}</div>"""


def lucide_page(pairs, verdicts):
    rows = []
    for zen_id, name, zen_svg, lucide_id, lucide_svg in pairs:
        key = f'{zen_id}>{lucide_id}'
        verdict = verdicts.get(key, '')
        rows.append(f'<tr class="{verdict}"><td><div class="lab">{html.escape(name)}</div></td>'
                    f'<td>{img(zen_svg)}</td><td>{img(lucide_svg)}<div class="lab">{lucide_id}</div></td>'
                    f'<td>{overlay(zen_svg, lucide_svg)}</td><td class="score" data-key="{key}"></td>'
                    + (f'<td>{verdict}</td>' if verdicts else '') + '</tr>')
    third = -(-len(rows) // 3)
    head = ('<tr><th>Zen icon</th><th>Zen</th><th>Lucide it hides</th><th>On top</th><th>Overlap</th>'
            + ('<th>Verdict</th>' if verdicts else '') + '</tr>')
    tables = ''.join(f'<table>{head}{"".join(rows[i:i + third])}</table>' for i in range(0, len(rows), third))
    counts = {v: list(verdicts.values()).count(v) for v in ('identical', 'similar', 'different')} if verdicts else {}
    summary = (f'<p><b>Identical: {counts["identical"]}. Similar: {counts["similar"]}. '
               f'Different: {counts["different"]}.</b> Green = identical, yellow = similar, red = different.</p>'
               if verdicts else '')
    return f"""<!doctype html><meta charset=utf-8><style>{STYLE}</style>
<h1>Lucide icons hidden as duplicates of Zen icons ({len(pairs)} pairs, {len({p[0] for p in pairs})} Zen icons)</h1>
<p>Zen's icons are filled shapes; Lucide's are 2 px lines. "On top": Zen in grey, Lucide in red.
Overlap: share of inked area at 64 px (100% = the same shape).</p>{summary}
<div class="cols">{tables}</div>"""


MEASURE = """
function mask(src){return new Promise((ok,bad)=>{const i=new Image();i.onload=()=>{const c=document.createElement('canvas');
c.width=c.height=64;const g=c.getContext('2d');g.drawImage(i,0,0,64,64);const d=g.getImageData(0,0,64,64).data;
const m=new Uint8Array(4096);for(let p=0;p<4096;p++)m[p]=d[p*4+3]>127?1:0;ok(m);};i.onerror=bad;i.src=src;});}
function iou(a,b){let n=0,u=0;for(let p=0;p<4096;p++){n+=a[p]&b[p];u+=a[p]|b[p];}return u?Math.round(100*n/u):0;}
const out={};
const zen=await Promise.all([...document.querySelectorAll('img.zen')].map(async i=>({name:i.dataset.name,src:i.src,m:await mask(i.src)})));
for(const row of document.querySelectorAll('tr.best')){const a=await mask(row.querySelector('img.ic').src);
 const ranked=zen.map(z=>({...z,s:iou(a,z.m)})).sort((x,y)=>y.s-x.s);const [b1,b2]=ranked;
 row.querySelector('.match').innerHTML=`<img class="ic" src="${b1.src}"><div class="lab">${b1.name}.svg</div>`;
 row.querySelector('.score').textContent=b1.s+'%';row.querySelector('.second').textContent=`${b2.name} ${b2.s}%`;
 out[row.querySelector('.score').dataset.key]={best:b1.name,score:b1.s,next:b2.name,nextScore:b2.s};}
for(const cell of document.querySelectorAll('tr:not(.best) td.score')){const imgs=cell.parentElement.querySelectorAll('img.ic');
 const [a,b]=await Promise.all([mask(imgs[0].src),mask(imgs[1].src)]);const s=iou(a,b);
 cell.textContent=s+'%';out[cell.dataset.key]=s;}
return out;
"""


def render(z, page, png):
    m = z.m
    m.command('Marionette:SetContext', {'value': 'content'})
    m.command('WebDriver:Navigate', {'url': page.as_uri()})
    for _ in range(100):
        try:
            if m.command('WebDriver:ExecuteScript', {'script': 'return location.href+"|"+document.readyState',
                                                     'args': []})['value'] == page.as_uri() + '|complete':
                break
        except RuntimeError:
            pass
        time.sleep(0.2)
    scores = m.command('WebDriver:ExecuteAsyncScript', {'script': 'const done=arguments[arguments.length-1];'
                       '(async()=>{' + MEASURE + '})().then(done,e=>done({error:String(e)}));', 'args': []})['value']
    data = m.command('WebDriver:TakeScreenshot', {'full': True})['value']
    png.write_bytes(base64.b64decode(data))
    return scores


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('out', type=Path)
    ap.add_argument('--zen-icons', type=Path, required=True)
    ap.add_argument('--ionicons', type=Path, default=IONICONS)
    ap.add_argument('--verdicts', type=Path)
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    zen = {p.name: p.read_text() for p in sorted(a.zen_icons.glob('*.svg'))}
    ion = {p.stem: p.read_text() for p in sorted(a.ionicons.glob('*.svg'))}
    verdicts = json.loads(a.verdicts.read_text()) if a.verdicts else {}
    pairs = [(zid, name, zen[file], lid, (LUCIDE / f'{lid}.svg').read_text())
             for zid, name, file, lids in builtin_claims() for lid in lids]
    (a.out / 'arc.html').write_text(arc_page(zen, ion))
    (a.out / 'lucide.html').write_text(lucide_page(pairs, verdicts))
    with zenprobe.Zen('icon-sheets', sine=False, prefs={'layout.css.devPixelsPerPx': '2',
                                                         'ui.systemUsesDarkTheme': 0}) as z:
        z.ready()
        arc = render(z, (a.out / 'arc.html').resolve(), a.out / 'arc.png')
        lucide = render(z, (a.out / 'lucide.html').resolve(), a.out / 'lucide.png')
    (a.out / 'lucide.json').write_text(json.dumps(lucide, indent=1))
    print('arc overlaps:', json.dumps(arc))
    if 'error' in arc or 'error' in lucide:
        raise SystemExit(f"measuring failed: {arc.get('error') or lucide.get('error')}")
    (a.out / 'arc.json').write_text(json.dumps(arc, indent=1))
    print('lucide pairs:', len(lucide), 'overlap >= 80%:', sorted(k for k, v in lucide.items() if v >= 80))


if __name__ == '__main__':
    main()

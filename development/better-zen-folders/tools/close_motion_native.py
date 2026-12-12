"""Check a scrolling folder during real closes on Linux. Same options as folder_plus_native.py."""
from folder_plus_native import main, rs, x

# Watch the space between surviving neighbours. At the bottom scroll limit
# the previous tab can move down instead of the following tab moving up.
TRACE = r"""
  const t = T.target, prev = t.previousElementSibling, next = t.nextElementSibling;
  T.frames = [];
  function sample() {
    const gap = next.getBoundingClientRect().top - prev.getBoundingClientRect().bottom;
    const r = t.getBoundingClientRect(), style = getComputedStyle(t);
    const clip = Number(style.clipPath.match(/([\d.]+)%\)$/)?.[1] ?? 0);
    const overlap = t.isConnected && Number(style.opacity) > 0
      ? r.bottom - r.height * clip / 100 - next.getBoundingClientRect().top : 0;
    T.frames.push({gap, overlap, opacity:Number(style.opacity)});
  }
  sample();
  t.addEventListener('TabClose', () => {
    const start = performance.now();
    function frame() {
      sample();
      if (t.isConnected && performance.now() - start < 1500) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }, {once:true});
"""


def run(screen, zen, base):
    zen.ready()
    screen.fit(zen)
    m = zen.m
    x.focus_x_window(m)
    m.chrome(rs.LIB)

    def js(source, *args):
        return m.chrome(rs.WRAP % source, *args)

    if not js("""
        T.base = arguments[0];
        T.home = await T.tab('mail');
        const tabs = await Promise.all(Array.from({length:26}, (_,i) => T.tab('plan?t=Chapter' + i)));
        T.folder = gZenFolders.createFolder(tabs, {label:'Reading', renameFolder:false});
        await sleep(600);
        const pane = T.folder.closest('.zen-workspace-pinned-tabs-section');
        return pane.scrollHeight > pane.clientHeight && !gReduceMotion;
    """, base):
        raise AssertionError('Expected a scrolling folder with animations enabled')

    for action in ('middle', 'cross', 'shortcut', 'bottom', 'reduced'):
        if action == 'shortcut':
            js('T.folder.collapsed = true; await sleep(500); T.folder.collapsed = false; await sleep(500)')
        if action == 'reduced':
            if not js("Services.prefs.setIntPref('ui.prefersReducedMotion',1); return await until(() => gReduceMotion)"):
                raise AssertionError('Reduced motion did not take effect')
        pos = js("""
            const action = arguments[0], tabs = T.folder.tabs;
            T.target = action === 'bottom' ? tabs.at(-4) : tabs[12];
            gBrowser.selectedTab = action === 'middle' ? T.home : T.target;
            await sleep(400);
            T.target.scrollIntoView({block:'center',behavior:'instant'});
            await sleep(400);
            return T.center(T.target);
        """, action)
        x.xdo('mousemove', *map(str, map(round, pos)), pause=.25)
        js(TRACE)
        if action == 'cross':
            x.click(m, 'js:return window.__bzfShots.target.closeButton')
        elif action == 'middle':
            x.xdo('click', '2')
        else:
            x.xdo('key', 'ctrl+w')
        frames = js("""await until(() => !T.target.isConnected, 2000);
            await sleep(100); return !T.target.isConnected && T.frames""")
        if not frames or len(frames) < 2 or frames[0]['gap'] < 10 or abs(frames[-1]['gap']) > 1:
            raise AssertionError(f'{action} did not remove exactly one row: {frames}')
        moving = [f for f in frames if 1 < f['gap'] < frames[0]['gap'] - 1]
        if action == 'reduced':
            if moving:
                raise AssertionError(f'Unexpected motion: {frames}')
        elif (len(moving) < 2 or max(f['overlap'] for f in frames) > 1
              or not any(0 < f['opacity'] < 1 for f in moving)):
            raise AssertionError(f'{action} jumped, overlapped or did not fade: {frames}')
        print(f'PASS {action}, {len(moving)} intermediate frames')


if __name__ == '__main__':
    main(run, __doc__)

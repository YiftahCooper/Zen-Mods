"""Check a scrolling folder during real closes on Linux. Same options as folder_plus_native.py."""
from folder_plus_native import main, rs, x

# Watch the space between surviving neighbours. At the bottom scroll limit
# the previous tab can move down instead of the following tab moving up.
TRACE = r"""
  const t = T.target, prev = t.previousElementSibling, next = t.nextElementSibling;
  T.frames = [];
  T.pinWrites = 0;
  T.pinChanged = event => {
    if (event.target !== t && T.folder.contains(event.target)) T.pinWrites++;
  };
  window.addEventListener('BetterZenFoldersUrlPinChanged', T.pinChanged, true);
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
        Services.prefs.setStringPref('better-zen-folders.folder-tab-close', 'close');
        T.base = arguments[0];
        T.home = await T.tab('mail');
        const tabs = await Promise.all(Array.from({length:26}, (_,i) => T.tab('plan?t=Chapter' + i)));
        T.folder = gZenFolders.createFolder(tabs, {label:'Reading', renameFolder:false});
        await sleep(600);
        const pane = T.folder.closest('.zen-workspace-pinned-tabs-section');
        const outer = gZenWorkspaces.activeWorkspaceElement?.scrollbox?.scrollbox;
        return [pane, outer].some(el => el && el.scrollHeight > el.clientHeight) && !gReduceMotion;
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
            await sleep(100);
            window.removeEventListener('BetterZenFoldersUrlPinChanged', T.pinChanged, true);
            return !T.target.isConnected && T.frames""")
        changes = js("return T.pinWrites")
        if changes:
            raise AssertionError(f'{action} triggered {changes} unrelated URL pin changes')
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

    if js('return !!window.__evenBetterNewTabSlotSizing'):
        # Measuring the closing row alone misses an instant jump of the
        # entire list when Zen returns to a different part of the folder.
        for reduced, down in ((False, False), (False, True), (True, False)):
            ready = js("""
                const [reduced, down] = arguments;
                Services.prefs.setIntPref('ui.prefersReducedMotion', Number(reduced));
                if (!await until(() => gReduceMotion === reduced)) return false;
                const tabs = T.folder.tabs.filter(t => !t.hasAttribute('zen-empty-tab'));
                T.destination = down ? tabs.at(-1) : tabs[0];
                T.target = down ? tabs[2] : tabs.at(-3);
                gBrowser.selectedTab = T.destination; await sleep(300);
                gBrowser.selectedTab = T.target; await sleep(400);
                gBrowser.setSuccessor(T.target, T.destination);
                T.target.scrollIntoView({block:'center',behavior:'instant'}); await sleep(300);
                const pane = T.folder.closest('.zen-workspace-pinned-tabs-section');
                T.offsets = [pane.scrollTop];
                T.target.addEventListener('TabClose', () => {
                  const start = performance.now();
                  function record() {
                    T.offsets.push(pane.scrollTop);
                    if (performance.now() - start < 900) requestAnimationFrame(record);
                  }
                  requestAnimationFrame(record);
                }, {once:true});
                return true;
            """, reduced, down)
            if not ready:
                raise AssertionError('Motion preference did not take effect')
            x.xdo('key', 'ctrl+w', pause=1.1)
            shown, offsets = js("""
                const t = T.destination, r = t.getBoundingClientRect();
                return [gBrowser.selectedTab === t && [r.top+2, r.bottom-2].every(y =>
                  document.elementFromPoint(r.left+r.width/2, y)?.closest('tab') === t), T.offsets];
            """)
            lo, hi = sorted((offsets[0], offsets[-1]))
            motion = set(round(n) for n in offsets if lo + 1 < n < hi - 1)
            if not shown or hi - lo < 50 or (len(motion) < 2 if not reduced else motion):
                raise AssertionError(f'Return to distant tab, {down=} {reduced=} {shown=} {offsets=}')
            print(f'PASS distant return, {down=} {reduced=}, {len(motion)} intermediate positions')

    # In a folded branch, an opacity animation can be running inside a
    # container that has already disappeared. Measure the whole folder.
    for nested, selected in ((False, False), (False, True), (True, False)):
        pos = js("""
            Services.prefs.setIntPref('ui.prefersReducedMotion', 0);
            if (!await until(() => !gReduceMotion)) return null;
            gBrowser.selectedTab = T.home;
            T.folder.collapsed = false; await sleep(450);
            const [t, other] = T.folder.tabs.filter(tab => !tab.hasAttribute('zen-empty-tab'));
            if (arguments[0]) {
              const sub = gZenFolders.createFolder([t,other], {label:'Sub', renameFolder:false,
                insertAfter:T.folder.groupContainer.lastElementChild});
              await sleep(480); sub.collapsed = true; await sleep(400);
            }
            T.target = t;
            const sticky = window.__betterZenFoldersController.adapters.managers
              .find(manager => manager.constructor.name === 'StickyFolderVisibilityManager');
            sticky.setSticky(t,true); T.folder.collapsed = true; await sleep(550);
            if (arguments[1]) { gBrowser.selectedTab = t; await sleep(400); }
            t.scrollIntoView({block:'center',behavior:'instant'}); await sleep(220);
            const sample = () => [T.folder.getBoundingClientRect().height,
              t.getBoundingClientRect().height, other.getBoundingClientRect().height];
            T.samples = [sample()];
            t.addEventListener('TabClose', () => {
              const start = performance.now();
              function frame() {
                T.samples.push(sample());
                if (performance.now() - start < 420) requestAnimationFrame(frame);
              }
              requestAnimationFrame(frame);
            }, {once:true});
            return T.center(t);
        """, nested, selected)
        if not pos:
            raise AssertionError('Could not enable motion for the collapsed folder')
        x.xdo('mousemove', *map(str, map(round, pos)), pause=.2)
        x.xdo('click', '2', pause=.8)
        samples = js("return !T.target.isConnected && T.samples")
        if not samples or any(hidden > 0 for _, _, hidden in samples):
            raise AssertionError(f'Wrong tab closed or hidden sibling exposed: {samples}')
        moving = [height for height, row, _ in samples
                  if samples[-1][0]+1 < height < samples[0][0]-1 and row > 0]
        if len(set(map(round, moving))) < 2:
            raise AssertionError(f'Last Sticky row jumped, {nested=} {selected=}: {samples}')
        print(f'PASS last Sticky row, {nested=} {selected=}, {len(moving)} intermediate frames')

    # A reopened folder has two exits. The header can slide smoothly even
    # when the last ordinary tab above the next folder vanished in one frame.
    pos = js(r"""
        Services.prefs.setBoolPref('better-zen-folders.delete-empty-regular-folders', true);
        gBrowser.selectedTab = T.home;
        const t = T.target = await T.tab('plan?t=Article');
        const folder = T.single = gZenFolders.createFolder([t],
          {label:'Articles', renameFolder:false, insertBefore:T.folder});
        await sleep(450);
        folder.collapsed = true; await sleep(450);
        if (t.getBoundingClientRect().height) return null;
        folder.collapsed = false; await sleep(450);
        const next = T.label(T.folder), row = t.getBoundingClientRect();
        const top = next.getBoundingClientRect().top;
        if (!t.contains(document.elementFromPoint(...T.center(t))) || Math.abs(top-row.bottom)>1) return null;
        T.slide = []; T.overlaps = [];
        t.addEventListener('TabClose', () => {
          const start = performance.now();
          function frame() {
            if (!folder.isConnected) return;
            const y = next.getBoundingClientRect().top;
            if (t.isConnected) {
              if (1 < top-y && top-y < row.height-1) T.slide.push(Math.round(top-y));
            } else {
              const r = folder.getBoundingClientRect(), style = getComputedStyle(folder);
              const clip = Number(style.clipPath.match(/([\d.]+)%\)$/)?.[1] ?? 0);
              T.overlaps.push(Math.round(r.bottom - r.height * clip / 100 - y));
            }
            if (performance.now()-start < 600) requestAnimationFrame(frame);
          }
          requestAnimationFrame(frame);
        }, {once:true});
        return T.center(t);
    """)
    if not pos:
        raise AssertionError('Expected a reopened one-tab folder above the next folder')
    x.xdo('mousemove', *map(str, map(round, pos)), pause=.2)
    x.xdo('click', '2', pause=.8)
    gone, slide, overlaps = js("""return [!T.target.isConnected && !T.single.isConnected
        && T.folder.isConnected, T.slide, T.overlaps]""")
    if not gone or len(set(slide)) < 2 or not overlaps or max(overlaps) > 1:
        raise AssertionError(f'Last ordinary tab or empty header exit: {gone=} {slide=} {overlaps=}')
    print(f'PASS reopened folder, {len(set(slide))} intermediate positions and no header overlap')


if __name__ == '__main__':
    main(run, __doc__)

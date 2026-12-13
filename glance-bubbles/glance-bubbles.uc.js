// Glance Bubbles 0.1.18
// Minimise a Glance into a small bubble on its tab. The page keeps loading as a hidden
// ordinary tab; clicking the bubble reopens it as a normal Glance.
// Design notes and tests: development/glance-bubbles/ in the Zen-Mods repository.
(() => {
  const LOG = '[Glance Bubbles]';
  const G = window.gZenGlanceManager;
  const SS = window.SessionStore;
  // Zen has no mod API: check every internal this mod relies on, and stay out of the
  // way (no button, no bubbles) if any of them is missing.
  if (!G || !SS || !window.gBrowser
      || typeof G.openGlance !== 'function' || typeof G.fullyOpenGlance !== 'function'
      || typeof G.getTabOrGlanceParent !== 'function' || typeof G.closeGlance !== 'function'
      || typeof gBrowser.hideTab !== 'function' || typeof gBrowser.showTab !== 'function'
      || typeof SS.setCustomTabValue !== 'function') {
    console.warn(LOG, 'Zen Glance internals not found; the mod stays inactive.');
    return;
  }

  // Sine can load a script twice in one window (Sine #790). Replace an older copy,
  // handing its bubbles over instead of turning them into tabs.
  let handoff = null;
  if (window.gGlanceBubbles) {
    try { handoff = window.gGlanceBubbles.destroy({ reload: true }); } catch (e) { console.error(LOG, e); }
  } else if (window.__glanceBubblesHandoff) {
    // Sine unloaded the previous copy moments ago (a mod update or a rebuild of all
    // mods) and its pages are still hidden: take them over before they are un-hidden.
    clearTimeout(window.__glanceBubblesHandoff.timer);
    handoff = window.__glanceBubblesHandoff.pages;
  }
  delete window.__glanceBubblesHandoff;

  const XHTML = 'http://www.w3.org/1999/xhtml';
  const SVG = 'http://www.w3.org/2000/svg';
  const KEY_HOME = 'glance-bubbles-home-id';   // on a tab that has bubbles
  const KEY_PAGE = 'glance-bubbles-page-of';   // on a minimised page: its home's id
  const KEY_ORDER = 'glance-bubbles-order';  // tab order can differ from the order of minimising
  let lastOrder = 0;
  const KEY_POS = 'glance-bubbles-position';   // on a minimised page: its bubble's "x,y"
  const ATTR = 'glance-bubble';                // on a minimised page tab
  const BUTTON = 'glance-bubbles-minimise';
  const CONTAINER = 'zen-glance-sidebar-container';
  // Bubble size in pixels: a slider in the mod's settings (glance-bubbles-settings.uc.js).
  const SIZE_PREF = 'glance.bubbles.bubble-size', SIZE_MIN = 28, SIZE_MAX = 80, SIZE_DEFAULT = 44;
  const OLD_SIZES = { small: 36, medium: 44, large: 56 }; // 0.1.4 and earlier: a dropdown
  // GAP between bubbles: room for two loading arcs (each reaches 6.5px beyond its bubble,
  // and keeps that size on hover; see chrome.css), so they never meet.
  const MARGIN = 12, GAP = 14, DRAG_START = 4, RELEASE_DELAY = 3000;
  const WATCHED = new Set(['busy', 'image', 'label', 'pending']);

  const pages = new Map();          // page tab -> home tab
  const homeIds = new WeakMap();    // home tab -> id
  const positions = new Map();      // page tab -> saved and currently displayed [x, y] fractions
  const closingPages = new WeakSet();
  let incoming = null;              // { page, home, bubble } while Minimise animates
  let layer = null, menu = null, menuPage = null;
  let shownHome = null, frame = 0, closing = false, destroyed = false, started = false, minimising = false;
  const ownShows = new WeakSet();   // pages this mod is un-hiding itself

  // ---------- preferences (read once, then follow changes) ----------
  const prefs = {};
  function readSize() {
    const P = Services.prefs;
    const type = P.getPrefType(SIZE_PREF);
    const v = type === P.PREF_INT ? P.getIntPref(SIZE_PREF)
      : type === P.PREF_STRING ? parseInt(P.getStringPref(SIZE_PREF), 10) : SIZE_DEFAULT;
    return Number.isFinite(v) ? Math.min(SIZE_MAX, Math.max(SIZE_MIN, Math.round(v))) : SIZE_DEFAULT;
  }
  // Carry over a size chosen in the old dropdown, once.
  try {
    const P = Services.prefs, OLD = 'glance.bubbles.size';
    if (P.getPrefType(OLD) === P.PREF_STRING && P.prefHasUserValue(OLD)) {
      const old = OLD_SIZES[P.getStringPref(OLD)];
      P.clearUserPref(OLD);
      if (old) {
        if (P.getPrefType(SIZE_PREF) === P.PREF_STRING) P.clearUserPref(SIZE_PREF);
        P.setIntPref(SIZE_PREF, old);
      }
    }
  } catch (e) { console.error(LOG, e); }
  function readPrefs() {
    const P = Services.prefs;
    prefs.size = readSize();
    prefs.openMode = P.getStringPref('glance.bubbles.open-mode', 'expanded');
    prefs.snap = P.getBoolPref('glance.bubbles.snap', true);
    prefs.pulse = P.getBoolPref('glance.bubbles.pulse', true);
    prefs.animate = P.getBoolPref('glance.bubbles.animations', true);
    prefs.clickOutside = P.getBoolPref('glance.bubbles.click-outside', true);
    const [x, y] = P.getStringPref('glance.bubbles.position', '1,0.15').split(',').map(Number);
    prefs.x = Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 1;
    prefs.y = Number.isFinite(y) ? Math.min(1, Math.max(0, y)) : 0.15;
  }
  const prefObserver = { observe() { readPrefs(); syncMotion(); scheduleLayout(); } };
  // "Animations" off in the settings: no Minimise animation, and the bubbles keep still
  // (chrome.css, as with the system's "reduce motion").
  function syncMotion() {
    if (layer && layer.hasAttribute('no-motion') === prefs.animate) layer.toggleAttribute('no-motion', !prefs.animate);
  }
  readPrefs();
  Services.prefs.addObserver('glance.bubbles.', prefObserver);
  // The buttons can move while the Glance stays open, without a window resize.
  const buttonPrefs = ['glance.position.', 'zen.tabs.vertical.right-side'];
  const buttonObserver = { observe: scheduleLayout };
  for (const key of buttonPrefs) Services.prefs.addObserver(key, buttonObserver);

  // ---------- links between pages and their home tab (survive restarts) ----------
  function homeId(home) {
    let id = homeIds.get(home) || SS.getCustomTabValue(home, KEY_HOME);
    if (!id) {
      id = Services.uuid.generateUUID().toString();
      SS.setCustomTabValue(home, KEY_HOME, id);
    }
    homeIds.set(home, id);
    return id;
  }
  function link(page, home) {
    const id = homeId(home);
    if (SS.getCustomTabValue(page, KEY_PAGE) !== id) SS.setCustomTabValue(page, KEY_PAGE, id);
    const order = Number(SS.getCustomTabValue(page, KEY_ORDER));
    if (Number.isSafeInteger(order) && order > 0) lastOrder = Math.max(lastOrder, order);
    else SS.setCustomTabValue(page, KEY_ORDER, String(++lastOrder));
    pages.set(page, home);
  }
  function clearPageData(page) {
    for (const key of [KEY_PAGE, KEY_POS, KEY_ORDER]) {
      if (SS.getCustomTabValue(page, key)) SS.deleteCustomTabValue(page, key);
    }
  }
  function unlink(page) {
    const home = pages.get(page);
    pages.delete(page);
    positions.delete(page);
    clearPageData(page);
    if (home && ![...pages.values()].includes(home) && SS.getCustomTabValue(home, KEY_HOME)) {
      SS.deleteCustomTabValue(home, KEY_HOME);
      homeIds.delete(home);
    }
  }
  // A page shown again as a tab or Glance belongs in its home tab's Space.
  function syncSpace(page, home) {
    if (home?.hasAttribute('zen-workspace-id') && !home.hasAttribute('zen-essential')) {
      const id = home.getAttribute('zen-workspace-id');
      if (page.getAttribute('zen-workspace-id') !== id) page.setAttribute('zen-workspace-id', id);
    }
  }
  function unhide(page) {
    page.removeAttribute(ATTR);
    if (page.hidden) {
      ownShows.add(page);
      gBrowser.showTab(page);
      ownShows.delete(page);
    }
  }

  // ---------- minimise / restore / open as tab / close ----------
  function glanceBusy() {
    return minimising || G._animating || G.animatingOpen || G.animatingFullOpen || G.closingGlance;
  }
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // ---------- open links in the background ----------
  // Zen selects the preview before it sends GlanceOpen. For new web links,
  // create the same background tab directly so the page never loses focus.
  // Restoring a bubble or adopting an existing tab always goes through Zen.
  const originalOpen = G.openGlance;
  const originalDescriptor = Object.getOwnPropertyDescriptor(G, 'openGlance');
  function openGlance(...args) {
    const [data, existing, owner] = args;
    const home = gBrowser.selectedTab;
    const mode = prefs.openMode;
    if (destroyed || (mode !== 'replace' && mode !== 'stack') || this !== G ||
        existing || (owner && owner !== home) || !home || home.closing || glanceBusy() ||
        home.hasAttribute('zen-glance-tab') || home.hasAttribute('glance-id') ||
        window.gZenVerticalTabsManager?.hidesTabsToolbar || !data?.triggeringPrincipal ||
        typeof data.url !== 'string' || !/^https?:\/\//i.test(data.url)) {
      return originalOpen.apply(this, args);
    }
    let url;
    try {
      // Keep Zen's load check and the caller's principal and container.
      url = Services.io.newURI(data.url).spec;
      Services.scriptSecurityManager.checkLoadURIStrWithPrincipal(data.triggeringPrincipal, url);
    } catch {
      return originalOpen.apply(this, args);
    }
    const previous = mode === 'replace' && [...pages].reverse().find(([, h]) => h === home)?.[0];
    const page = gBrowser.addTab(url, {
      triggeringPrincipal: data.triggeringPrincipal, userContextId: home.userContextId,
      // Better Zen Folders needs to recognise a new Glance even if its
      // openGlance wrapper was installed before ours.
      glanceBubble: true, inBackground: true, skipBackgroundNotify: true, skipAnimation: true, skipRoute: true
    });
    if (!page) return Promise.resolve(null);
    if (home.hasAttribute('zenDefaultUserContextId')) page.setAttribute('zenDefaultUserContextId', true);
    page.setAttribute(ATTR, 'true');
    gBrowser.hideTab(page);
    if (!page.hidden) {
      page.removeAttribute(ATTR);
      return Promise.resolve(page);
    }
    const spot = positions.get(previous)?.placed;
    link(page, home);
    if (previous) retireBubble(previous);
    // If a leave check is still pending, its bubble still occupies the spot.
    savePosition(page, freeSpot(home, area(), spot));
    render();
    return Promise.resolve(page);
  }

  async function retireBubble(page) {
    // Never discard unsaved work or let a late answer close a restored page.
    const position = positions.get(page);
    if (!page.hasAttribute('pending') && page.linkedBrowser?.hasBeforeUnload) {
      try {
        const browser = page.linkedBrowser;
        const current = browser.browsingContext?.currentWindowGlobal;
        if (!(await browser.asyncPermitUnload('dontUnload')).permitUnload ||
            browser !== page.linkedBrowser || current !== browser.browsingContext?.currentWindowGlobal) return;
      } catch { return; }
    }
    if (destroyed || !pages.has(page) || positions.get(page) !== position || page.closing || !page.hidden) return;
    unlink(page);
    gBrowser.removeTab(page, { animate: false, skipPermitUnload: true });
    render();
  }

  // ---------- where bubbles sit ----------
  // A position is a pair of fractions across the content area, so bubbles keep their
  // place when the window or the sidebar changes size. The rect is relative to the
  // bubble layer; ox/oy is the layer's own place in the window.
  function splitPane(home) {
    return home?.hasAttribute('split-view') ? home.linkedBrowser : null;
  }
  function area() {
    const pane = splitPane(currentHome());
    const r = (pane || panels)?.getBoundingClientRect();
    const o = layer?.isConnected ? layer.getBoundingClientRect() : { left: 0, top: 0 };
    const box = r && r.width ? r : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    // Zen scales the tab behind a Glance. Aim at the size it returns to.
    const width = pane?.offsetWidth || box.width, height = pane?.offsetHeight || box.height;
    return { left: box.left - o.left + (box.width - width) / 2, top: box.top - o.top + (box.height - height) / 2,
             width, height, ox: o.left, oy: o.top };
  }
  function spans(rect) {
    return [Math.max(1, rect.width - 2 * MARGIN - prefs.size), Math.max(1, rect.height - 2 * MARGIN - prefs.size)];
  }
  function toPixels(rect, [fx, fy]) {
    const [sx, sy] = spans(rect);
    return [rect.left + MARGIN + fx * sx, rect.top + MARGIN + fy * sy];
  }
  const clamp = v => Math.min(1, Math.max(0, v));
  function savePosition(page, pos) {
    positions.set(page, { saved: pos, placed: pos });
    const value = pos.map(v => +v.toFixed(4)).join(',');
    if (SS.getCustomTabValue(page, KEY_POS) !== value) SS.setCustomTabValue(page, KEY_POS, value);
  }
  function savedPosition(page) {
    const [x, y] = (SS.getCustomTabValue(page, KEY_POS) || '').split(',').map(Number);
    return Number.isFinite(x) && Number.isFinite(y) ? [clamp(x), clamp(y)] : null;
  }
  // A free spot for a new bubble on this tab: where you last dropped a bubble (on side fx),
  // or else the nearest height on that side that no other bubble covers: just below or just
  // above a bubble already there, or the top or bottom of the edge. `except` is a bubble
  // about to open as a Glance (a swap), whose spot counts as free.
  function freeSpot(home, rect, pos = [prefs.x, prefs.y], except = null) {
    const placed = [...pages].filter(([p, h]) => h === home && p !== except && positions.has(p))
      .map(([p]) => toPixels(rect, positions.get(p).placed));
    return unoverlap(rect, pos, placed);
  }
  function unoverlap(rect, pos, placed, awayFromButtons = 0) {
    const [sx, sy] = spans(rect);
    const [x, y] = toPixels(rect, pos);
    const size = prefs.size;
    if (!placed.some(([px, py]) => Math.abs(px - x) < size && Math.abs(py - y) < size)) return pos;
    // Keep the same edge if possible. When a short pane has no free
    // height left, try beside the stack at the original height.
    function nearest(start, span, target, occupied, direction = 0) {
      for (const gap of [GAP, 0]) {
        const best = [start, start + span, ...occupied.flatMap(t => [t + size + gap, t - size - gap])]
          .filter(t => t >= start - 0.5 && t <= start + span + 0.5 && (t - target) * direction >= 0
            && occupied.every(p => Math.abs(p - t) >= size))
          .sort((a, b) => Math.abs(a - target) - Math.abs(b - target))[0];
        if (best !== undefined) return clamp((best - start) / span);
      }
    }
    const fy = nearest(rect.top + MARGIN, sy, y, placed.filter(([px]) => Math.abs(px - x) < size).map(p => p[1]));
    if (fy !== undefined) return [pos[0], fy];
    const fx = nearest(rect.left + MARGIN, sx, x,
      placed.filter(([, py]) => Math.abs(py - y) < size).map(p => p[0]), awayFromButtons);
    if (fx !== undefined) return [fx, pos[1]];
    // In a crowded split both axes can be full. Try the edges and centre
    // of three rows, keeping a loading arc clear of the next bubble.
    let best = pos, clearance = size + GAP / 2;
    for (const row of [pos[1], 0, 1]) {
      for (const column of [0, 0.5, 1]) {
        if ((column - pos[0]) * awayFromButtons < 0) continue;
        const [left, top] = toPixels(rect, [column, row]);
        const room = Math.min(...placed.map(([px, py]) => Math.hypot(px - left, py - top)));
        if (room > clearance) { best = [column, row]; clearance = room; }
      }
    }
    return best;
  }
  // A new bubble must not cover the Glance's own buttons: when they are on the right of the
  // Glance (Zen's default with the sidebar on the left, or Glance Controls set so), a bubble
  // that would start on the right half starts on the left edge instead, at the same height.
  // A start on the left half stays where you last dropped a bubble. Bubbles already placed,
  // and bubbles you move, stay where they are.
  function newBubbleSide(x) {
    if (x <= 0.5) return x;
    const wrapper = G.browserWrapper;
    const column = wrapper?.querySelector(`.${CONTAINER}`);
    if (!column || ![...column.children].some(b => b.getBoundingClientRect().width > 0)) return x;
    const c = column.getBoundingClientRect(), w = wrapper.getBoundingClientRect();
    return c.left + c.width / 2 > w.left + w.width / 2 ? 0 : x;
  }

  // Shrink the Glance into its bubble's spot while the page behind it comes back, the
  // way Zen closes a Glance, and fade the bubble in on that spot as the Glance arrives.
  // On the way the page's corners round off until it is a circle the bubble's size, so
  // it lands as the bubble's shape. translate, scale and opacity run on the compositor;
  // the clip is the one property that may not. Resolves when done (or at once with
  // animations off or reduced motion).
  const DURATION = 320;
  function animateMinimise(page, home, rect, spot, bubble) {
    const wrapper = G.browserWrapper;
    if (!prefs.animate || reducedMotion.matches || !wrapper?.isConnected || !wrapper.contains(page.linkedBrowser)) {
      return Promise.resolve([]);
    }
    const from = wrapper.getBoundingClientRect();
    if (!from.width || !from.height) return Promise.resolve([]);
    const [x, y] = toPixels(rect, spot);
    const left = x + rect.ox, top = y + rect.oy;
    const size = prefs.size;
    const dx = left + size / 2 - (from.left + from.width / 2);
    const dy = top + size / 2 - (from.top + from.height / 2);
    const scale = size / Math.min(from.width, from.height);
    const timing = { duration: DURATION, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' };
    // translate and scale, not transform: Zen pins an open Glance with
    // `transform: none !important`, which would win over the animation.
    // Staggered, never crossed: the bubble turns solid (40%-70% of the way) before the
    // Glance fades out over it (65%-100%), so there is no moment where both are faint.
    const fadeIn = { delay: DURATION * 0.4, duration: DURATION * 0.3, easing: 'ease-out', fill: 'both' };
    const fadeOut = { delay: DURATION * 0.65, duration: DURATION * 0.35, easing: 'ease-in', fill: 'both' };
    // Shrink by the same ratio in each moment (like a zoom), not the same number of
    // pixels: a straight line from 1 to 0.06 would leave the Glance large until the very
    // end, still twice the bubble's size when the bubble shows.
    const steps = [0, 0.25, 0.5, 0.75, 1];
    const animations = [
      wrapper.animate({ translate: ['0 0', `${dx}px ${dy}px`] }, timing),
      wrapper.animate(steps.map(t => ({ scale: `${scale ** t}`, offset: t })), timing),
      wrapper.animate({ opacity: [1, 0] }, fadeOut),
      // The bubble rides along: same centre and the same size as the Glance's circle at
      // every moment (Zen scales the Glance about its centre), so as it fades in the
      // round Glance turns into the bubble rather than landing beside it.
      bubble.animate(steps.map(t => ({
        transform: `translate(${-dx * (1 - t)}px, ${-dy * (1 - t)}px) scale(${scale ** (t - 1)})`, offset: t,
      })), { ...timing, fill: 'both' }),
      bubble.animate({ opacity: [0, 1] }, fadeIn),
    ];
    // The clip goes on the page, not the whole Glance: its buttons sit just outside the
    // page and fade out on their own. It reaches the full circle at 70% of the way, so
    // the Glance is round by the time the bubble shows through it.
    const stack = page.linkedBrowser.closest('.browserStack');
    const s = stack && wrapper.contains(stack) ? stack.getBoundingClientRect() : null;
    if (s?.width && s.height) {
      const m = Math.min(from.width, from.height);
      const cx = from.left + from.width / 2 - s.left, cy = from.top + from.height / 2 - s.top;
      const r0 = parseFloat(getComputedStyle(stack).borderTopLeftRadius) || 0;
      const end = `inset(${cy - m / 2}px ${s.width - cx - m / 2}px ${s.height - cy - m / 2}px ${cx - m / 2}px round ${m / 2}px)`;
      animations.push(stack.animate([
        { clipPath: `inset(0px 0px 0px 0px round ${r0}px)` },
        { clipPath: end, offset: 0.7 },
        { clipPath: end },
      ], timing));
    }
    const buttons = wrapper.querySelector(`.${CONTAINER}`);
    if (buttons) animations.push(buttons.animate({ opacity: [1, 0] }, { duration: 120, fill: 'forwards' }));
    const behind = home.linkedBrowser?.closest('.browserSidebarContainer');
    if (behind) {
      const cs = getComputedStyle(behind);
      animations.push(behind.animate(
        { transform: [cs.transform === 'none' ? 'none' : cs.transform, 'none'], opacity: [cs.opacity, 1] },
        timing));
    }
    wrapper.style.pointerEvents = 'none';
    return Promise.all(animations.map(a => a.finished)).then(() => animations, () => animations)
      .finally(() => { wrapper.style.pointerEvents = ''; });
  }

  // The open Glance and its tab, if it can be minimised now.
  function minimisable() {
    const page = gBrowser.selectedTab;
    if (minimising || !page?.hasAttribute('zen-glance-tab') || glanceBusy()) return null;
    const home = G.getTabOrGlanceParent(page);
    if (!home || home === page || home.closing) return null;
    // Firefox never hides a tab that is sharing the camera, microphone or screen.
    if (page.linkedBrowser?._sharingState?.webRTC?.sharing) return null;
    return { page, home };
  }
  async function minimise(swapping = null) {
    const target = minimisable();
    if (!target) return false;
    const { page, home } = target;
    minimising = true;
    // While the Glance shrinks, Zen would close it (and the page) on a click on its
    // backdrop or on its close shortcut, neither of which waits for animations. Let
    // clicks reach the page behind instead, and hold the close command until done.
    const overlay = G.overlay;
    if (overlay) overlay.style.pointerEvents = 'none';
    let animations = [], bubble = null, done = false;
    try {
      // The bubble exists from the start, invisible, so it can fade in as the Glance lands.
      ensureLayer();
      layer.style.setProperty('--glance-bubble-size', `${prefs.size}px`);
      layer.hidden = false;
      const rect = area();
      // A swap starts where you clicked, even if you last dragged a different bubble.
      const [x, y] = positions.get(swapping)?.placed || [prefs.x, prefs.y];
      const spot = freeSpot(home, rect, [newBubbleSide(x), y], swapping);
      bubble = makeBubble(page);
      incoming = { page, home, bubble };
      layer.append(bubble);
      layer.hidden = false;
      placeBubble(bubble, rect, spot);
      animations = await animateMinimise(page, home, rect, spot, bubble);
      done = convert(page, home, spot);
      if (done) updateBubble(bubble, true); // the page may have finished loading meanwhile
    } catch (e) {
      console.error(LOG, e);
    } finally {
      minimising = false;
      incoming = null;
      if (overlay) overlay.style.pointerEvents = '';
      // The animations hold their last frame until the page is converted, then let go.
      for (const a of animations) a.cancel();
      if (!done) bubble?.remove();
      render();
    }
    return done;
  }
  // A click beside the Glance, on the dimmed tab behind it, minimises the Glance instead of
  // closing it (unless turned off in the settings). Same test as Zen's onOverlayClick;
  // this runs first (capture phase on the same element) and stops Zen's. When the Glance
  // can't be minimised right now, Zen closes it as usual.
  function onOverlayClick(event) {
    if (!prefs.clickOutside || event.target !== G.overlay || !G.overlay
        || event.originalTarget === G.contentWrapper || !minimisable()) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    minimise();
  }
  function holdGlanceClose(event) {
    if (minimising && event.target?.id === 'cmd_zenGlanceClose') event.stopImmediatePropagation();
  }

  function convert(page, home, spot) {
    // Zen or you may have closed or switched the Glance during the animation.
    if (destroyed || gBrowser.selectedTab !== page || !page.hasAttribute('zen-glance-tab')
        || G.getTabOrGlanceParent(page) !== home || home.closing) return false;
    // Everything below runs in one go, so Zen never draws the in-between state
    // (the page briefly selected as a full tab).
    page.setAttribute(ATTR, 'true');
    G.fullyOpenGlance({ forSplit: true });
    if (page.hasAttribute('zen-glance-tab')) {   // Zen did not convert it
      page.removeAttribute(ATTR);
      return false;
    }
    // Zen pins it when the tab is in a folder and "owned tabs in folder" is on.
    if (page.pinned) gBrowser.unpinTab(page);
    if (gBrowser.selectedTab === page) gBrowser.selectedTab = home;
    gBrowser.hideTab(page);
    if (!page.hidden) {
      // Firefox refused to hide it (for example, the page started sharing your screen
      // during the animation). Keep it as an ordinary tab and show it.
      page.removeAttribute(ATTR);
      gBrowser.moveTabAfter(page, home);
      gBrowser.selectedTab = page;
      return false;
    }
    // From a tab in split view, Zen leaves the page's panel marked as the shown one, and
    // it covers the split with a blank page (Zen 1.25.1b). A hidden page is never shown.
    const panel = page.linkedBrowser?.closest('.browserSidebarContainer');
    if (panel?.classList.contains('deck-selected') && gBrowser.selectedTab !== page) panel.classList.remove('deck-selected');
    link(page, home);
    savePosition(page, spot);
    return true;
  }

  function contentPoint(el) {
    const a = (splitPane(currentHome()) || panels)?.getBoundingClientRect();
    const b = el?.getBoundingClientRect();
    if (!a || !b || !b.width) return { clientX: MARGIN, clientY: MARGIN, width: prefs.size, height: prefs.size };
    return { clientX: b.left - a.left, clientY: b.top - a.top, width: b.width, height: b.height };
  }

  async function restore(page, from) {
    const home = pages.get(page);
    if (!home) return null;
    const selected = gBrowser.selectedTab;
    if (selected !== home) {
      // A Glance is open over the home tab: swap it with this bubble.
      if (!(selected.hasAttribute('zen-glance-tab') && G.getTabOrGlanceParent(selected) === home)) return null;
      if (!await minimise(page)) return null;
      if (!pages.has(page)) return null; // closed meanwhile
    }
    const data = contentPoint(from);
    unlink(page);
    syncSpace(page, home);
    unhide(page);
    render();
    let result = null;
    try {
      result = await G.openGlance(data, page, home);
    } catch (e) {
      console.error(LOG, e);
    }
    if (result !== page && !page.closing && !page.hasAttribute('zen-glance-tab')) {
      // Zen refused (for example with the sidebar fully hidden): never lose the page.
      gBrowser.moveTabAfter(page, home);
      gBrowser.selectedTab = page;
    }
    return result;
  }

  function openAsTab(page) {
    const home = pages.get(page);
    if (!home) return;
    unlink(page);
    syncSpace(page, home);
    unhide(page);
    gBrowser.moveTabAfter(page, home);
    gBrowser.selectedTab = page;
    render();
  }

  // Close a page from its bubble. Like Firefox closing several tabs at once: ask the page
  // quietly whether it would show "Leave this page?" (most pages that listen for it never
  // ask). Only a page that would ask is reopened as a Glance, so you see its question.
  async function closePage(page) {
    if (!pages.has(page) || closingPages.has(page)) return;
    if (!page.hasAttribute('pending') && page.linkedBrowser?.hasBeforeUnload) {
      closingPages.add(page);
      let permit;
      try {
        ({ permitUnload: permit } = await page.linkedBrowser.asyncPermitUnload('dontUnload'));
      } catch (e) {
        console.error(LOG, e);
        return; // Keep the page and its bubble if the check failed. A later click can retry.
      } finally {
        closingPages.delete(page);
      }
      if (destroyed || !pages.has(page) || page.closing) return;
      if (!permit) {
        if (await restore(page) === page) G.closeGlance({});
        return;
      }
    }
    unlink(page);
    gBrowser.removeTab(page, { animate: false, skipPermitUnload: true });
    render();
  }

  // ---------- bubble layer ----------
  function el(tag, cls, ns = XHTML) {
    const node = document.createElementNS(ns, tag);
    if (cls) node.setAttribute('class', cls);
    return node;
  }
  function ensureLayer() {
    if (layer) return layer;
    layer = el('div');
    layer.id = 'glance-bubbles-layer';
    layer.hidden = true;
    layer.toggleAttribute('no-motion', !prefs.animate);
    layer.addEventListener('pointerdown', onPointerDown);
    layer.addEventListener('click', onClick);
    layer.addEventListener('keydown', onKeyDown);
    layer.addEventListener('contextmenu', onContextMenu);
    // Inside the content area, so Zen's own interface (sidebar, address bar results,
    // the floating compact-mode sidebar) is drawn over bubbles, and bubbles over pages.
    (document.getElementById('tabbrowser-tabbox') || document.body).append(layer);
    return layer;
  }

  function makeBubble(page) {
    // no-squircles: Zen gives every element squircle corners unless it opts out.
    const bubble = el('div', 'glance-bubble no-squircles');
    bubble.setAttribute('role', 'button');
    bubble.setAttribute('tabindex', '0');
    bubble._page = page;
    const icon = el('img', 'glance-bubble-icon');
    icon.setAttribute('alt', '');
    // Sized in CSS pixels (no viewBox), so the ring keeps the same gap and thickness
    // around a bubble of any size; pathLength makes the arc a share of the circle.
    // Two strokes on the same path: a wide edge underneath, the arc's core on top.
    const ring = el('svg', 'glance-bubble-ring', SVG);
    for (const part of ['glance-bubble-arc-edge', 'glance-bubble-arc']) {
      const circle = el('circle', part, SVG);
      circle.setAttribute('cx', '50%');
      circle.setAttribute('cy', '50%');
      circle.setAttribute('pathLength', '100');
      ring.append(circle);
    }
    const close = el('div', 'glance-bubble-close no-squircles');
    // Not a nested button for screen readers: Delete and the right-click menu do the same.
    close.setAttribute('aria-hidden', 'true');
    close.setAttribute('title', 'Close page');
    bubble.append(icon, ring, close);
    updateBubble(bubble, false);
    return bubble;
  }

  function updateBubble(bubble, announce) {
    const page = bubble._page;
    const icon = page.getAttribute('image') || 'chrome://global/skin/icons/defaultFavicon.svg';
    const img = bubble.firstElementChild;
    if (img.getAttribute('src') !== icon) img.setAttribute('src', icon);
    const title = page.getAttribute('label') || page.linkedBrowser?.currentURI?.spec || '';
    if (bubble.getAttribute('title') !== title) {
      bubble.setAttribute('title', title);
      bubble.setAttribute('aria-label', `${title} (minimised Glance)`);
    }
    const loading = page.hasAttribute('busy');
    const was = bubble.hasAttribute('loading');
    if (loading !== was) bubble.toggleAttribute('loading', loading);
    if (announce && was && !loading && prefs.pulse) {
      bubble.removeAttribute('ready');
      void bubble.offsetWidth; // restart the one-off animation
      bubble.setAttribute('ready', '');
    }
  }

  function currentHome() {
    const selected = gBrowser.selectedTab;
    if (!selected) return null;
    return selected.hasAttribute('zen-glance-tab') ? G.getTabOrGlanceParent(selected) : selected;
  }

  // Expand and Split convert the selected Glance in place, without a TabSelect.
  const glanceChange = new MutationObserver(render);
  const paneResize = new ResizeObserver(scheduleLayout);

  // Show the bubbles that belong to the tab you're on.
  function render() {
    if (destroyed) return;
    glanceChange.disconnect();
    paneResize.disconnect();
    const home = currentHome();
    const list = [...pages].filter(([, h]) => h === home).map(([p]) => p);
    const arriving = incoming?.home === home ? incoming.bubble : null;
    if (!list.length && !arriving) {
      if (layer && !layer.hidden) layer.hidden = true;
      layer?.replaceChildren();   // drop references to closed or restored pages
      shownHome = null;
      return;
    }
    ensureLayer();
    const have = new Map([...layer.children].filter(b => b !== incoming?.bubble).map(b => [b._page, b]));
    for (const [page, bubble] of have) if (!list.includes(page)) bubble.remove();
    if (incoming && !arriving) incoming.bubble.remove();
    for (const page of list) {
      if (have.has(page) || page === arriving?._page) continue;
      layer.append(makeBubble(page));
    }
    shownHome = home;
    glanceChange.observe(gBrowser.selectedTab, { attributeFilter: ['zen-glance-tab', 'split-view'] });
    const pane = splitPane(home);
    if (pane) paneResize.observe(pane);
    layer.hidden = false;
    scheduleLayout();
  }

  function placeBubble(bubble, rect, pos) {
    const [x, y] = toPixels(rect, pos);
    const value = `${Math.round(x)}px ${Math.round(y)}px`;
    if (bubble.style.translate !== value) bubble.style.translate = value;
  }
  // If the sidebar moved or the window narrowed, keep the Glance buttons clickable.
  // Slide just the bubbles over the column inward for the life of this Glance.
  function clearButtons(rect, pos, buttons) {
    if (!buttons?.width) return pos;
    const [left, top] = toPixels(rect, pos);
    const x = left + rect.ox, y = top + rect.oy;
    if (x + prefs.size <= buttons.left || x >= buttons.right ||
        y + prefs.size <= buttons.top || y >= buttons.bottom) return pos;
    const [span] = spans(rect);
    const start = rect.left + rect.ox + MARGIN;
    const target = buttons.left - start > start + span + prefs.size - buttons.right
      ? buttons.left - prefs.size : buttons.right;
    return [clamp((target - start) / span), pos[1]];
  }
  // Space bubbles out when their size or the window changes. A narrow window
  // must not overwrite their saved places, so they return when there's room.
  const spacedFor = new WeakMap();
  function layout() {
    if (!layer || layer.hidden) return;
    const size = `${prefs.size}px`;
    if (layer.style.getPropertyValue('--glance-bubble-size') !== size) layer.style.setProperty('--glance-bubble-size', size);
    const rect = area();
    const buttons = gBrowser.selectedTab?.hasAttribute('zen-glance-tab')
      ? G.browserWrapper?.querySelector(`.${CONTAINER}`)?.getBoundingClientRect() : null;
    const space = [size, rect.width, rect.height, buttons?.left, buttons?.top, buttons?.width, buttons?.height].join();
    const respace = shownHome && spacedFor.get(shownHome) !== space;
    if (shownHome) spacedFor.set(shownHome, space);
    const placed = [];
    for (const bubble of layer.children) {
      if (bubble === drag?.bubble || bubble === incoming?.bubble) continue;
      const page = bubble._page;
      if (!positions.has(page)) savePosition(page, freeSpot(pages.get(page), rect));
      const pos = positions.get(page);
      if (respace) {
        // Spacing two bubbles vertically can put one over Close. Check the
        // new height. A second column must keep moving away from the buttons.
        const spaced = unoverlap(rect, pos.saved, placed);
        const safe = clearButtons(rect, spaced, buttons);
        pos.placed = safe === spaced ? spaced : unoverlap(rect, safe, placed, safe[0] - spaced[0]);
      }
      placed.push(toPixels(rect, pos.placed));
      placeBubble(bubble, rect, pos.placed);
    }
  }
  function scheduleLayout() {
    if (frame || !layer || layer.hidden) return;
    frame = requestAnimationFrame(() => { frame = 0; layout(); });
  }

  // ---------- pointer: click to restore, drag one bubble to move it ----------
  let drag = null;
  function onPointerDown(event) {
    const bubble = event.target.closest?.('.glance-bubble');
    if (!bubble || event.button !== 0 || bubble === incoming?.bubble) return;
    event.preventDefault();
    if (event.target.closest('.glance-bubble-close')) return; // handled on click
    const rect = area();
    drag = { bubble, id: event.pointerId, x: event.clientX, y: event.clientY, rect,
             start: positions.get(bubble._page)?.placed || [prefs.x, prefs.y], moved: false };
    try { bubble.setPointerCapture(event.pointerId); } catch {}
    bubble.addEventListener('pointermove', onPointerMove);
    bubble.addEventListener('pointerup', onPointerUp);
    bubble.addEventListener('pointercancel', onPointerUp);
    bubble.addEventListener('lostpointercapture', onPointerUp);
  }
  function onClick(event) {
    const close = event.target.closest?.('.glance-bubble-close');
    if (close && event.button === 0) closePage(close.parentNode._page);
  }
  function dragged(d, event) {
    const [sx, sy] = spans(d.rect);
    return [clamp(d.start[0] + (event.clientX - d.x) / sx), clamp(d.start[1] + (event.clientY - d.y) / sy)];
  }
  function onPointerMove(event) {
    if (!drag || event.pointerId !== drag.id) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < DRAG_START) return;
    drag.moved = true;
    drag.bubble.setAttribute('dragging', '');
    placeBubble(drag.bubble, drag.rect, dragged(drag, event));
  }
  function onPointerUp(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const d = drag;
    const { bubble, moved } = d;
    drag = null;
    bubble.removeEventListener('pointermove', onPointerMove);
    bubble.removeEventListener('pointerup', onPointerUp);
    bubble.removeEventListener('pointercancel', onPointerUp);
    bubble.removeEventListener('lostpointercapture', onPointerUp);
    try { if (bubble.hasPointerCapture(event.pointerId)) bubble.releasePointerCapture(event.pointerId); } catch {}
    bubble.removeAttribute('dragging');
    if (moved) {
      let [fx, fy] = dragged(d, event);
      if (prefs.snap) fx = fx < 0.5 ? 0 : 1;
      if (!pages.has(bubble._page)) return;
      savePosition(bubble._page, [fx, fy]);
      placeBubble(bubble, d.rect, [fx, fy]);
      // New bubbles appear where you last put one.
      Services.prefs.setStringPref('glance.bubbles.position', `${+fx.toFixed(4)},${+fy.toFixed(4)}`);
      return;
    }
    if (event.type === 'pointerup' && bubble.isConnected) restore(bubble._page, bubble);
  }

  function onKeyDown(event) {
    const bubble = event.target.closest?.('.glance-bubble');
    if (!bubble) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      restore(bubble._page, bubble);
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      const next = bubble.nextElementSibling || bubble.previousElementSibling;
      closePage(bubble._page).then(() => { if (next?.isConnected) next.focus(); });
    }
  }

  // ---------- right-click menu ----------
  function ensureMenu() {
    if (menu) return menu;
    menu = document.createXULElement('menupopup');
    menu.id = 'glance-bubbles-menu';
    for (const [action, label] of [['glance', 'Open as Glance'], ['tab', 'Open as tab'], ['close', 'Close page']]) {
      const item = document.createXULElement('menuitem');
      item.setAttribute('label', label);
      item.dataset.action = action;
      menu.append(item);
    }
    menu.addEventListener('popuphidden', event => {
      // A submenu can close while the bubble's own menu is still in use.
      if (event.target === menu) setTimeout(() => { menuPage = null; });
    });
    menu.addEventListener('command', event => {
      const page = menuPage;
      menuPage = null;
      if (!page || !pages.has(page)) return;
      const action = event.target.dataset.action;
      if (action === 'glance') restore(page, [...layer.children].find(b => b._page === page));
      else if (action === 'tab') openAsTab(page);
      else if (action === 'close') closePage(page);
    });
    document.getElementById('mainPopupSet').append(menu);
    return menu;
  }
  function onContextMenu(event) {
    const bubble = event.target.closest?.('.glance-bubble');
    if (!bubble) return;
    event.preventDefault();
    menuPage = bubble._page;
    ensureMenu().openPopupAtScreen(event.screenX, event.screenY, true);
  }

  // ---------- Minimise button in Glance's button column ----------
  const template = document.getElementById('zen-glance-sidebar-template');
  function addButton(container) {
    if (!container || container.querySelector(`.${BUTTON}`)) return;
    const button = document.createXULElement('toolbarbutton');
    button.className = `no-squircles toolbarbutton-1 ${BUTTON}`;
    button.setAttribute('label', 'Minimise');
    button.setAttribute('aria-label', 'Minimise to a bubble');
    button.setAttribute('tooltiptext', 'Minimise to a bubble');
    container.append(button);
  }
  function onCommand(event) {
    const button = event.target.closest?.(`.${BUTTON}`);
    if (button && G.browserWrapper?.contains(button)) minimise();
  }

  // ---------- tab events (each handles only its own tab) ----------
  function onTabSelect() {
    if (pages.size || shownHome) render();
  }
  function onTabAttrModified(event) {
    const page = event.target;
    if (!pages.has(page) || !layer || layer.hidden) return;
    if (!event.detail?.changed?.some(name => WATCHED.has(name))) return;
    const bubble = [...layer.children].find(b => b._page === page);
    if (bubble) updateBubble(bubble, true);
  }
  function onTabClose(event) {
    const tab = event.target;
    if (pages.has(tab)) {
      pages.delete(tab);
      positions.delete(tab);
      render();
      return;
    }
    if (event.detail?.adoptedBy) {
      // The tab is moving to another window: its pages stay here as normal tabs.
      for (const [page, home] of [...pages]) {
        if (home !== tab) continue;
        pages.delete(page);
        positions.delete(page);
        clearPageData(page);
        unhide(page);
      }
      render();
      return;
    }
    // The home tab is closing. Like a normal Glance, its pages close with it, except a
    // page that would ask "Leave this page?": that one becomes a normal tab instead.
    for (const [page, home] of [...pages]) {
      if (home !== tab) continue;
      pages.delete(page);
      positions.delete(page);
      // Reopened later, it's a normal tab.
      clearPageData(page);
      if (!page.hasAttribute('pending') && page.linkedBrowser?.hasBeforeUnload) {
        // Ask quietly; a page that would ask "Leave this page?" stays, as a normal tab.
        gBrowser.moveTabAfter(page, tab);
        page.linkedBrowser.asyncPermitUnload('dontUnload').then(({ permitUnload }) => {
          if (page.closing || !page.isConnected) return;
          if (permitUnload) gBrowser.removeTab(page, { animate: false, skipPermitUnload: true });
          else unhide(page);
        }, () => { if (page.isConnected) unhide(page); });
      } else {
        gBrowser.removeTab(page, { animate: false, skipPermitUnload: true });
      }
    }
    render();
  }
  function onTabShow(event) {
    // Something else showed a minimised page (another mod, window sync): treat it as an
    // ordinary tab from now on rather than fight over it.
    const page = event.target;
    if (pages.has(page) && !ownShows.has(page)) {
      unlink(page);
      page.removeAttribute(ATTR);
      render();
    }
  }
  function onTabRestoring(event) {
    // A reopened closed tab or a duplicated tab carries old saved links; only tabs this
    // mod is tracking keep theirs.
    const tab = event.target;
    if (!started || pages.has(tab)) return;
    if (SS.getCustomTabValue(tab, KEY_PAGE)) clearPageData(tab);
    if (!homeIds.has(tab) && SS.getCustomTabValue(tab, KEY_HOME)) SS.deleteCustomTabValue(tab, KEY_HOME);
  }
  function onBeforeUnload(event) {
    // Only this window's own document; pages such as about:settings fire it too.
    if (event.target === document) closing = true; // leave pages hidden for session restore
  }

  // ---------- adopt bubbles: after a restart, a reload of this mod, or a double load ----------
  function adopt(pairs) {
    for (const [page, home] of pairs) {
      if (!page.isConnected || page.closing) continue;
      if (!home.isConnected || home.closing || gBrowser.selectedTab === page) {
        // Its tab is gone, or you're looking at it: it stays a normal tab.
        page.removeAttribute(ATTR);
        unhide(page);
        clearPageData(page);
        continue;
      }
      page.setAttribute(ATTR, 'true');
      if (!page.hidden) gBrowser.hideTab(page);
      link(page, home);
      const pos = savedPosition(page);
      if (pos) positions.set(page, { saved: pos, placed: pos });
    }
    render();
  }
  function scanSession() {
    const homes = new Map();
    const found = [];
    // gBrowser.tabs only includes the active Space in Zen 1.26.
    const tabs = window.gZenWorkspaces?.allStoredTabs || gBrowser.tabs;
    for (const tab of tabs) {
      const id = SS.getCustomTabValue(tab, KEY_HOME);
      if (id) homes.set(id, tab);
    }
    if (!homes.size) return;
    for (const tab of tabs) {
      const id = SS.getCustomTabValue(tab, KEY_PAGE);
      if (!id) continue;
      const home = homes.get(id);
      if (home) found.push([tab, home, Number(SS.getCustomTabValue(tab, KEY_ORDER)) || 0]);
      else clearPageData(tab); // its tab is gone: stays a normal tab
    }
    // Replace Last Bubble must choose the most recently minimised page
    // after a restart too. Older sessions fall back to tab order.
    adopt(found.sort((a, b) => a[2] - b[2]));
  }

  // ---------- start ----------
  G.openGlance = openGlance;
  addButton(template?.content.querySelector(`.${CONTAINER}`));
  for (const group of document.querySelectorAll(`.${CONTAINER}`)) addButton(group);
  document.addEventListener('command', onCommand);
  document.addEventListener('command', holdGlanceClose, true);
  const tabs = gBrowser.tabContainer;
  tabs.addEventListener('TabSelect', onTabSelect);
  tabs.addEventListener('GlanceOpen', scheduleLayout);
  tabs.addEventListener('TabAttrModified', onTabAttrModified);
  tabs.addEventListener('TabClose', onTabClose);
  tabs.addEventListener('TabShow', onTabShow);
  tabs.addEventListener('SSTabRestoring', onTabRestoring);
  // The content area also moves when the sidebar collapses or compact mode changes.
  const panels = document.getElementById('tabbrowser-tabpanels');
  const resizeObserver = new ResizeObserver(() => scheduleLayout());
  if (panels) resizeObserver.observe(panels);
  panels?.addEventListener('click', onOverlayClick, true);
  window.addEventListener('resize', scheduleLayout, { passive: true });
  // Capture phase: runs before Sine's own beforeunload handler unloads this script.
  window.addEventListener('beforeunload', onBeforeUnload, true);

  if (handoff) adopt(handoff.filter(([p, h]) => p && h));
  // Zen un-hides every tab while it starts, so look for saved bubbles only after that.
  Promise.all([SS.promiseAllWindowsRestored, window.gZenWorkspaces?.promiseInitialized])
    .then(() => { if (!destroyed) { scanSession(); started = true; } })
    .catch(e => console.error(LOG, e));

  // ---------- stop ----------
  function destroy({ reload = false } = {}) {
    if (destroyed) return null;
    destroyed = true;
    if (G.openGlance === openGlance) {
      if (originalDescriptor) Object.defineProperty(G, 'openGlance', originalDescriptor);
      else delete G.openGlance;
    }
    Services.prefs.removeObserver('glance.bubbles.', prefObserver);
    for (const key of buttonPrefs) Services.prefs.removeObserver(key, buttonObserver);
    document.removeEventListener('command', onCommand);
    document.removeEventListener('command', holdGlanceClose, true);
    tabs.removeEventListener('TabSelect', onTabSelect);
    tabs.removeEventListener('GlanceOpen', scheduleLayout);
    tabs.removeEventListener('TabAttrModified', onTabAttrModified);
    tabs.removeEventListener('TabClose', onTabClose);
    tabs.removeEventListener('TabShow', onTabShow);
    tabs.removeEventListener('SSTabRestoring', onTabRestoring);
    resizeObserver.disconnect();
    glanceChange.disconnect();
    paneResize.disconnect();
    panels?.removeEventListener('click', onOverlayClick, true);
    window.removeEventListener('resize', scheduleLayout);
    window.removeEventListener('beforeunload', onBeforeUnload, true);
    if (frame) cancelAnimationFrame(frame);
    incoming?.bubble.remove();
    incoming = null;
    template?.content.querySelectorAll(`.${BUTTON}`).forEach(b => b.remove());
    document.querySelectorAll(`.${BUTTON}`).forEach(b => b.remove());
    layer?.remove();
    menu?.remove();
    layer = menu = null;
    const pairs = [...pages];
    if (window.gGlanceBubbles === api) delete window.gGlanceBubbles;
    if (closing || reload) return pairs; // keep pages hidden and linked
    // Switched off: every minimised page becomes a normal tab next to its home tab. Wait
    // a moment first: Sine reloads mods by unloading and loading them again (updates,
    // turning any mod on or off), and the new copy cancels this. If the window closes
    // first, the pages stay hidden and linked for the next start.
    const handoff = { pages: pairs, timer: 0 };
    handoff.timer = setTimeout(() => {
      if (window.__glanceBubblesHandoff === handoff) delete window.__glanceBubblesHandoff;
      for (const [page, home] of pairs) {
        if (!page.isConnected || page.closing) continue;
        pages.set(page, home); // so unlink() also clears the home's id
        unlink(page);
        syncSpace(page, home);
        unhide(page);
        if (home.isConnected && !home.closing) gBrowser.moveTabAfter(page, home);
      }
    }, RELEASE_DELAY);
    window.__glanceBubblesHandoff = handoff;
    return pairs;
  }

  const api = { version: '0.1.18', minimise, get busy() { return minimising; }, restore, openAsTab, closePage, destroy,
                get pages() { return [...pages]; } };
  window.gGlanceBubbles = api;
  window.addUnloadListener?.(() => destroy());
})();

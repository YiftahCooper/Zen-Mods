// Glance Controls 0.6.3: Copy URL button; measured centring of the Glance buttons, and keeping
// large buttons inside the window.
(() => {
  // Sine can load a script twice in one window and keeps only the last unload callback
  // (Sine #790). Remove an older copy first, so exactly one copy runs per window.
  const INSTANCE = '__glanceControlsCopyUrl';
  try { window[INSTANCE]?.(); } catch (e) { console.error('[Glance Controls]', e); }

  const selector = '.glance-position-copy-url';
  const timers = new Map();
  const template = document.getElementById('zen-glance-sidebar-template');
  const groups = new Set();
  const panels = new Map();   // the Glance panel around each group -> that group
  const resizeObserver = new ResizeObserver(entries => {
    for (const { target, borderBoxSize } of entries) {
      if (groups.has(target)) {
        const halfHeight = borderBoxSize[0].blockSize / 2;
        target.style.setProperty('--glance-half-height', `${halfHeight}px`);
        target.setAttribute('glance-position-measured', '');
        scheduleFit(target);
      } else if (panels.has(target)) {
        scheduleFit(panels.get(target));
      }
    }
  });

  const containerClass = 'zen-glance-sidebar-container';

  // Large buttons in a small window. The column sits beside the Glance panel, in the space
  // the panel leaves free in the content area (Zen: a tenth of its width on each side).
  // - Wider than that space: move it in over the panel's edge (--glance-inset), so it
  //   never reaches over the sidebar or past the window's edge, at the size you chose.
  // - Taller than the panel: make the buttons smaller until it fits (--glance-fit-scale).
  // Runs only when a column or its panel changes size (window, sidebar, size setting or a
  // button shown or hidden), in the next frame: reads first, then writes only what changed.
  const EDGE = 15;            // chrome.css keeps the column this far from the panel's top and bottom
  const fitting = new Set();
  let fitFrame = 0;
  function scheduleFit(group) {
    fitting.add(group);
    if (!fitFrame) fitFrame = requestAnimationFrame(fitAll);
  }
  function fitAll() {
    fitFrame = 0;
    const plans = [];
    for (const group of fitting) {
      const panel = group.parentElement, area = panel?.parentElement;
      if (!group.isConnected || !area || !group.offsetHeight) continue;
      const style = getComputedStyle(group);
      const scale = parseFloat(style.getPropertyValue('--glance-button-scale')) || 1;
      const wanted = parseFloat(style.getPropertyValue('--glance-wanted-scale')) || 1;
      // Everything in the column grows in step with the scale, so its size per unit of
      // scale tells what any other scale would need. Layout sizes, so Zen's opening
      // animation (a transform) doesn't distort them.
      const unitHeight = group.offsetHeight / scale, unitWidth = group.offsetWidth / scale;
      const room = (area.clientWidth - panel.offsetWidth) / 2;
      const fit = Math.max(0.25, Math.min(3, (panel.offsetHeight - 2 * EDGE) / unitHeight));
      const inset = Math.max(0, Math.ceil(unitWidth * Math.min(wanted, fit) - room));
      // Layout sizes are whole pixels, so a measurement can wobble by a rounding step:
      // keep a value that is still close, so a column never resizes itself in a loop.
      const oldFit = parseFloat(group.style.getPropertyValue('--glance-fit-scale'));
      const oldInset = parseFloat(group.style.getPropertyValue('--glance-inset')) || 0;
      const newFit = fit >= wanted ? '' : Math.abs(oldFit - fit) < 0.02 ? group.style.getPropertyValue('--glance-fit-scale') : fit.toFixed(2);
      plans.push([group, newFit, Math.abs(oldInset - inset) <= 1 && oldInset ? `${oldInset}px` : inset ? `${inset}px` : '']);
    }
    fitting.clear();
    for (const [group, fit, inset] of plans) {
      if (group.style.getPropertyValue('--glance-fit-scale') !== fit) {
        if (fit) group.style.setProperty('--glance-fit-scale', fit);
        else group.style.removeProperty('--glance-fit-scale');
      }
      if (group.style.getPropertyValue('--glance-inset') !== inset) {
        if (inset) group.style.setProperty('--glance-inset', inset);
        else group.style.removeProperty('--glance-inset');
      }
    }
  }

  function track(group) {
    if (groups.has(group) || !group.isConnected) return;
    groups.add(group);
    resizeObserver.observe(group);
    const panel = group.parentElement;
    if (panel && !panels.has(panel)) {
      panels.set(panel, group);
      resizeObserver.observe(panel);
    }
  }
  function untrack(group) {
    resizeObserver.unobserve(group);
    groups.delete(group);
    for (const [panel, owner] of panels) {
      if (owner === group) {
        resizeObserver.unobserve(panel);
        panels.delete(panel);
      }
    }
  }

  // Look only at nodes added in this batch, never the whole document.
  function watchGroups(records) {
    let removed = false;
    for (const { target, addedNodes, removedNodes } of records) {
      if (removedNodes.length) removed = true;
      for (const node of addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        if (target === app && node.id !== 'zen-glance-detached') continue;
        if (node.classList.contains(containerClass)) track(node);
        else if (node.firstElementChild) {
          for (const group of node.getElementsByClassName(containerClass)) track(group);
        }
      }
    }
    if (!removed) return;
    for (const group of groups) {
      if (!group.isConnected) untrack(group);
    }
  }

  function addButton(container) {
    if (!container || container.querySelector(selector)) return;
    const button = document.createXULElement('toolbarbutton');
    button.className = 'no-squircles toolbarbutton-1 glance-position-copy-url';
    button.setAttribute('label', 'Copy URL');
    button.setAttribute('aria-label', 'Copy URL');
    button.setAttribute('tooltiptext', 'Copy URL');
    container.append(button);
  }

  function resetFeedback(button) {
    button.setAttribute('tooltiptext', 'Copy URL');
    button.setAttribute('aria-label', 'Copy URL');
    timers.delete(button);
  }

  function onCommand(event) {
    const button = event.target.closest?.(selector);
    if (!button) return;
    // Resolve the browser beside this button, not the parent tab or an address
    // captured when Glance opened. This follows navigation inside the Glance.
    const browser = button.closest('.browserContainer')?.querySelector('browser');
    const url = browser?.currentURI?.spec;
    if (!url) return;
    try {
      Cc['@mozilla.org/widget/clipboardhelper;1']
        .getService(Ci.nsIClipboardHelper).copyString(url);
      clearTimeout(timers.get(button));
      button.setAttribute('tooltiptext', 'Copied');
      button.setAttribute('aria-label', 'Copied');
      timers.set(button, setTimeout(() => resetFeedback(button), 1500));
    } catch {
      clearTimeout(timers.get(button));
      button.setAttribute('tooltiptext', 'Could not copy URL');
      button.setAttribute('aria-label', 'Could not copy URL');
      timers.set(button, setTimeout(() => resetFeedback(button), 1500));
    }
  }

  addButton(template?.content.querySelector(`.${containerClass}`));
  // One whole-document search at load covers a Glance that is already open.
  for (const group of document.querySelectorAll(`.${containerClass}`)) {
    addButton(group);
    track(group);
  }
  document.addEventListener('command', onCommand);
  // Glance clones the template when opening a new panel. Watch only browser
  // chrome child changes, never page content or attribute/animation updates.
  const mutationObserver = new MutationObserver(watchGroups);
  mutationObserver.observe(document.getElementById('tabbrowser-tabpanels'), {
    childList: true, subtree: true
  });
  // The Library opens its Glance directly under the app wrapper, outside the tab panels.
  const app = document.getElementById('zen-main-app-wrapper');
  if (app) mutationObserver.observe(app, { childList: true });

  let destroyed = false;
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (window[INSTANCE] === destroy) delete window[INSTANCE];
    mutationObserver.disconnect();
    resizeObserver.disconnect();
    if (fitFrame) cancelAnimationFrame(fitFrame);
    fitting.clear();
    for (const group of groups) {
      for (const name of ['--glance-half-height', '--glance-fit-scale', '--glance-inset']) group.style.removeProperty(name);
      group.removeAttribute('glance-position-measured');
    }
    groups.clear();
    panels.clear();
    document.removeEventListener('command', onCommand);
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
    template?.content.querySelectorAll(selector).forEach(button => button.remove());
    document.querySelectorAll(selector).forEach(button => button.remove());
  }
  window[INSTANCE] = destroy;
  window.addUnloadListener?.(destroy);
})();

// Glance Controls 0.4.7: Copy URL button and measured centring of the Glance buttons.
(() => {
  // Sine can load a script twice in one window and keeps only the last unload callback
  // (Sine #790). Remove an older copy first, so exactly one copy runs per window.
  const INSTANCE = '__glanceControlsCopyUrl';
  try { window[INSTANCE]?.(); } catch (e) { console.error('[Glance Controls]', e); }

  const selector = '.glance-position-copy-url';
  const timers = new Map();
  const template = document.getElementById('zen-glance-sidebar-template');
  const groups = new Set();
  const resizeObserver = new ResizeObserver(entries => {
    for (const { target, borderBoxSize } of entries) {
      const halfHeight = borderBoxSize[0].blockSize / 2;
      target.style.setProperty('--glance-half-height', `${halfHeight}px`);
      target.setAttribute('glance-position-measured', '');
    }
  });

  const containerClass = 'zen-glance-sidebar-container';

  function track(group) {
    if (groups.has(group) || !group.isConnected) return;
    groups.add(group);
    resizeObserver.observe(group);
  }

  // Look only at nodes added in this batch, never the whole document.
  function watchGroups(records) {
    let removed = false;
    for (const { addedNodes, removedNodes } of records) {
      if (removedNodes.length) removed = true;
      for (const node of addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        if (node.classList.contains(containerClass)) track(node);
        else if (node.firstElementChild) {
          for (const group of node.getElementsByClassName(containerClass)) track(group);
        }
      }
    }
    if (!removed) return;
    for (const group of groups) {
      if (!group.isConnected) {
        resizeObserver.unobserve(group);
        groups.delete(group);
      }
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

  let destroyed = false;
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (window[INSTANCE] === destroy) delete window[INSTANCE];
    mutationObserver.disconnect();
    resizeObserver.disconnect();
    for (const group of groups) {
      group.style.removeProperty('--glance-half-height');
      group.removeAttribute('glance-position-measured');
    }
    groups.clear();
    document.removeEventListener('command', onCommand);
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
    template?.content.querySelectorAll(selector).forEach(button => button.remove());
    document.querySelectorAll(selector).forEach(button => button.remove());
  }
  window[INSTANCE] = destroy;
  window.addUnloadListener?.(destroy);
})();

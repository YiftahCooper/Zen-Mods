// Glance Controls 0.6.3: applies the button order, and adds the up/down arrows to its settings.
(() => {
  // Sine can load a script twice in one window and keeps only the last unload callback
  // (Sine #790). Remove an older copy first, so exactly one copy runs per window.
  const INSTANCE = '__glanceControlsButtonOrder';
  try { window[INSTANCE]?.(); } catch (e) { console.error('[Glance Controls]', e); }
  let destroyed = false;
  function own(cleanup) {
    function destroy() {
      if (destroyed) return;
      destroyed = true;
      if (window[INSTANCE] === destroy) delete window[INSTANCE];
      cleanup();
    }
    window[INSTANCE] = destroy;
    window.addUnloadListener?.(destroy);
  }

  // Button Side is "follow", "left" or "right". 0.4.7 had a separate Follow the Sidebar
  // checkbox; since 0.5.0 it is a choice of Button Side. Carry it over once: ticked means
  // Follow; unticked with no valid side means Left, as 0.4.7 showed it. A side that is
  // empty or unknown (edited by hand) becomes Follow, the default, so Sine's menu can show
  // it. A missing side is left to Sine, which saves Follow when it first shows the settings;
  // chrome.css already treats it as Follow. Without JavaScript chrome.css honours the old
  // checkbox, and Sine shows it under Button Side while it is ticked.
  try {
    const P = Services.prefs, OLD = 'glance.position.follow-sidebar', SIDE = 'glance.position.side';
    const valid = ['follow', 'left', 'right'];
    const side = P.getPrefType(SIDE) === P.PREF_STRING ? P.getStringPref(SIDE) : null;
    if (P.getPrefType(OLD) === P.PREF_BOOL && P.prefHasUserValue(OLD)) {
      if (P.getBoolPref(OLD)) P.setStringPref(SIDE, 'follow');
      else if (!valid.includes(side)) P.setStringPref(SIDE, 'left');
      P.clearUserPref(OLD);
    } else if (side !== null && !valid.includes(side)) {
      P.setStringPref(SIDE, 'follow');
    }
  } catch (e) { console.error('[Glance Controls]', e); }

  // minimise is Glance Bubbles' button; it is simply missing when that mod is not loaded.
  const keys = ['close', 'expand', 'split', 'copy', 'minimise'];
  const labels = { close: 'Close', expand: 'Expand', split: 'Split', copy: 'Copy URL', minimise: 'Minimise' };
  const selectors = {
    // Zen 1.25 renamed Expand's command to cmd_zenExpand; the classes have stayed the same.
    close: '.zen-glance-sidebar-close, [command="cmd_zenGlanceClose"]',
    expand: '.zen-glance-sidebar-open, [command="cmd_zenGlanceExpand"], [command="cmd_zenExpand"]',
    split: '.zen-glance-sidebar-split, [command="cmd_zenGlanceSplit"]',
    copy: '.glance-position-copy-url',
    minimise: '.glance-bubbles-minimise'
  };
  const preference = 'glance.position.order';
  const readOrder = () => [...new Set([
    ...Services.prefs.getStringPref(preference, '').split(',').filter(key => keys.includes(key)),
    ...keys
  ])];

  if (window.gBrowser) {
    const containerClass = 'zen-glance-sidebar-container';
    function arrange(container, order) {
      if (!container) return;
      // Sine can replace Copy URL while a Library Glance is already open.
      if (!destroyed && container.closest('#zen-glance-detached'))
        domObserver.observe(container, { childList: true });
      const buttons = order.map(key => container.querySelector(selectors[key])).filter(Boolean);
      buttons.forEach((button, i) => {
        if (container.children[i] !== button) container.insertBefore(button, container.children[i] || null);
      });
    }
    const template = document.getElementById('zen-glance-sidebar-template');
    // Load, preference changes and unload are rare, so they may search the
    // whole document. The mutation path below never does.
    function update(order = readOrder()) {
      arrange(template?.content.querySelector(`.${containerClass}`), order);
      document.querySelectorAll(`.${containerClass}`).forEach(group => arrange(group, order));
      // Drop the records caused by our own moves.
      domObserver.takeRecords();
    }
    // Copy URL and Glance Bubbles' Minimise may be added to the template after it was
    // arranged (script load order), so each Glance clone must be arranged when it is inserted.
    // Only containers added in this batch, or containers that gained a child,
    // are arranged; text and unrelated chrome churn costs no query.
    function onMutations(records) {
      const pending = new Set();
      for (const { target, addedNodes } of records) {
        for (const node of addedNodes) {
          if (node.nodeType !== Node.ELEMENT_NODE) continue;
          if (target === app && node.id !== 'zen-glance-detached') continue;
          if (target.classList?.contains(containerClass)) {
            pending.add(target);
            break;
          }
          if (node.classList.contains(containerClass)) pending.add(node);
          else if (node.firstElementChild) {
            for (const group of node.getElementsByClassName(containerClass)) pending.add(group);
          }
        }
      }
      if (!pending.size) return;
      const order = readOrder();
      for (const group of pending) if (group.isConnected) arrange(group, order);
      domObserver.takeRecords();
    }
    const preferenceObserver = { observe: () => update() };
    const domObserver = new MutationObserver(onMutations);
    domObserver.observe(document.getElementById('tabbrowser-tabpanels'), { childList: true, subtree: true });
    // The Library opens its Glance directly under the app wrapper, outside the tab panels.
    const app = document.getElementById('zen-main-app-wrapper');
    if (app) domObserver.observe(app, { childList: true });
    Services.prefs.addObserver(preference, preferenceObserver);
    update();
    own(() => {
      domObserver.disconnect();
      Services.prefs.removeObserver(preference, preferenceObserver);
      update(keys);
    });
    return;
  }

  // Enhance only our own preference IDs. Reuse Sine's checkbox elements and
  // their existing handlers; no dependency on its dialog classes or methods.
  let mounted;
  // Glance Bubbles' Minimise row shows only when that mod is installed. If Sine's list of
  // mods can't be read, show it rather than hide it.
  function bubblesMissing() {
    const list = document.getElementById('sineModsList');
    return !!list?.querySelector('.sineItem') && !list.querySelector('.sineItem[mod-id="glance-bubbles"]');
  }
  // The order without the rows that are not shown, so the arrows never swap with them.
  const shownOrder = () => readOrder().filter(key => !mounted.rows.get(key).hidden);
  function refreshRows() {
    if (!mounted?.list.isConnected) return;
    const minimise = mounted.rows.get('minimise'), hideMinimise = bubblesMissing();
    if (minimise.hidden !== hideMinimise) {
      minimise.hidden = hideMinimise;
      minimise.style.display = hideMinimise ? 'none' : 'flex';
    }
    readOrder().forEach((key, i) => {
      const row = mounted.rows.get(key);
      if (mounted.list.children[i] !== row) mounted.list.insertBefore(row, mounted.list.children[i] || null);
    });
    const shown = shownOrder();
    shown.forEach((key, i) => {
      const row = mounted.rows.get(key);
      row.querySelector('[data-direction="-1"]').disabled = i === 0;
      row.querySelector('[data-direction="1"]').disabled = i === shown.length - 1;
    });
  }

  function mount() {
    if (mounted?.list.isConnected) return;
    const marker = document.getElementById('glance-button-controls');
    const controls = keys.map(key => document.getElementById(`glance-position-show-${key}`));
    if (!marker || controls.some(control => !control)) return;
    const list = document.createElement('div');
    list.id = 'glance-button-order-list';
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', 'Buttons, top to bottom');
    // Sine gives each row of the dialog `width: 100%` plus side padding; border-box keeps
    // the arrows in line with the fields above instead of 10px past them.
    list.style.cssText = 'display:grid;gap:4px;width:100%;box-sizing:border-box;';
    const rows = new Map();
    keys.forEach((key, i) => {
      const row = document.createElement('div');
      row.dataset.button = key;
      row.style.cssText = 'display:flex;align-items:center;gap:6px;';
      const checkbox = document.createElement('div');
      checkbox.style.cssText = 'flex:1;min-width:0;';
      checkbox.append(controls[i]);
      row.append(checkbox);
      for (const direction of [-1, 1]) {
        const button = document.createElement('button');
        const action = direction === -1 ? 'up' : 'down';
        button.type = 'button';
        button.dataset.direction = direction;
        button.textContent = direction === -1 ? '↑' : '↓';
        button.setAttribute('aria-label', `Move ${labels[key]} ${action}`);
        button.title = `Move ${labels[key]} ${action}`;
        button.style.cssText = 'min-width:32px;margin:0;padding:4px 8px;';
        button.addEventListener('click', () => {
          const order = readOrder(), shown = shownOrder();
          const other = shown[shown.indexOf(key) + direction];
          if (!other) return;
          const index = order.indexOf(key), next = order.indexOf(other);
          [order[index], order[next]] = [order[next], order[index]];
          Services.prefs.setStringPref(preference, order.join(','));
          // Keep keyboard focus on the moved row, including at either end.
          (button.disabled ? row.querySelector('button:not(:disabled)') : button)?.focus();
        });
        row.append(button);
      }
      rows.set(key, row);
      list.append(row);
    });
    marker.after(list);
    mounted = { marker, list, controls, rows };
    refreshRows();
  }
  // Sine builds its list of mods (and this dialog) bit by bit: mount once the rows exist,
  // and show or hide Minimise once Glance Bubbles' card is there or not.
  const domObserver = new MutationObserver(() => {
    if (!mounted?.list.isConnected) mount();
    else if (mounted.rows.get('minimise').hidden !== bubblesMissing()) refreshRows();
  });
  domObserver.observe(document.documentElement, { childList: true, subtree: true });
  const preferenceObserver = { observe: refreshRows };
  Services.prefs.addObserver(preference, preferenceObserver);
  mount();
  own(() => {
    domObserver.disconnect();
    Services.prefs.removeObserver(preference, preferenceObserver);
    if (mounted?.list.isConnected) {
      // Restore Sine's plain checkbox layout if this enhancement unloads.
      mounted.marker.after(...mounted.controls);
      mounted.list.remove();
    }
    mounted = null;
  });
})();

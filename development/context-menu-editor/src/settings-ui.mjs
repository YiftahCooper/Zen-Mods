import {
  createState, mergeInventory, pruneUnsavedAbsentRows, keepOnlyChangedRoots, moveItem, updateItem, addSubmenu, addSeparator,
  removeItem, restoreItem, resetRoot, restoreOriginalOrder, validatePlacement, judgeSavedMenu, withoutMenus,
  separatorPercent,
} from './model.mjs';
import {ROOTS} from './registry.mjs';
import {textIcon,rowIcon,loadableImage} from './icons.mjs';
import {appendFittedSymbol,fitSymbol} from './icon-view.mjs';

const HTML = 'http://www.w3.org/1999/xhtml';
const DRAG_TYPE = 'application/x-context-menu-editor';

/** One editable tree. Inventory and transient drafts never write on mount. */
export function createSettingsUI(window, {store, registry, icons}) {
  const document = window.document;
  const node = (tag, text, attributes = {}) => {
    const el = document.createElementNS(HTML, tag);
    if (text !== undefined && text !== null) el.textContent = text;
    for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, String(value));
    return el;
  };
  const element = node('div', null, {class:'cme-settings', 'data-cme-settings':''});
  function iconImage(src,fallbackSrc) {
    const image=node('img',null,{src,alt:''});
    if(fallbackSrc)image.addEventListener('error',()=>{image.src=fallbackSrc;},{once:true});
    return image;
  }
  const status = node('p', '', {class:'cme-status', role:'status', 'aria-live':'polite', 'data-cme-status':''});
  const renameHint = 'Enter to save · Escape to cancel.';
  const ownerToken = window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
  status.id=`cme-${ownerToken}-status`;
  const expanded = new Set();
  let currentRoot = '', inventory = [], view, expectedRaw, readError, revision = 0;
  let destroyed = false, draft = null, tree = null, renderedRoot = null, query = '', matchIndex = 0, selected = null;
  let dragged = null, autoscroll = null, scrollDirection = 0, statusMessage = '', sequence = 0;
  let inventoryFingerprint = '', inventoryDeferred = false, deferredRefresh = null;
  let popover = null, findOpen = false;
  const fitSymbols=()=>element.querySelectorAll('.cme-symbol').forEach(symbol=>fitSymbol(window,symbol));
  const symbolResize=typeof window.ResizeObserver==='function'?new window.ResizeObserver(fitSymbols):null;
  symbolResize?.observe(element);

  function announce(message) { statusMessage = message; status.textContent = message;const feedback=popover?.element.querySelector('[data-cme-feedback]');if(feedback)feedback.textContent=message; }
  function button(text, handler, attrs = {}) {
    const result = node('button', text, {type:'button', ...attrs});
    result.addEventListener('click', handler);
    return result;
  }
  function rootInfo() { return inventory.find(root => root.id === currentRoot); }
  function descriptors() { return rootInfo()?.items || []; }
  function records() { return view?.roots[currentRoot]?.records || {}; }
  function labelFor(key) {
    const record = records()[key], descriptor = descriptors().find(item => item.key === key);
    const raw=descriptor?.label,label=raw===key?raw.replace(/^context[-_]?(?:viewsource[-_])?/i,'').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/([A-Z])([A-Z][a-z])/g,'$1 $2').replace(/[_-]+/g,' '):raw;
    return record?.name || (label?label[0].toLocaleUpperCase()+label.slice(1):'') || (record?.kind === 'separator' ? 'Separator' : record?.kind === 'submenu' ? 'Submenu' : 'Unavailable command');
  }
  function parentOf(key) {
    const root = view?.roots[currentRoot];
    if (!root) return null;
    for (const [parent, record] of Object.entries(root.records)) if (record.children?.includes(key)) return parent;
    return null;
  }
  function childrenOf(parent) { return parent === null ? view.roots[currentRoot].children : records()[parent]?.children || []; }
  function cancelDraft() {
    if (!draft) return;
    draft.controller?.abort(); const editor=draft.element, key=draft.key; draft = null;
    if(popover?.element===editor)closePopover(false);else editor.remove();
    paintRowIcon(key);
  }
  function rowFor(key) { return [...element.querySelectorAll('[data-cme-key]')].find(row=>row.dataset.cmeKey===key); }
  function closePopover(restore=true) {
    const old=popover;if(!old)return;popover=null;
    if(old.kind==='icon')announce('');
    if(draft?.element===old.element){const key=draft.key;draft.controller?.abort();draft=null;paintRowIcon(key);flushDeferredInventory();}
    old.trigger?.setAttribute('aria-expanded','false');
    if(typeof old.element.hidePopover==='function')old.element.hidePopover();
    old.element.remove();if(restore&&old.trigger?.isConnected)old.trigger.focus();flushDeferredInventory();
  }
  function positionPopover() {
    if(!popover)return;
    const {element:panel,trigger}=popover,bounds=trigger.getBoundingClientRect();
    const width=Math.max(0,Math.min(popover.width,window.innerWidth-24)),height=window.innerHeight-24;
    panel.style.width=`${width}px`;panel.style.maxHeight=`${height}px`;
    const measured=panel.getBoundingClientRect(),below=window.innerHeight-bounds.bottom-12;
    const top=measured.height<=below?bounds.bottom+5:Math.max(12,bounds.top-measured.height-5);
    panel.style.left=`${Math.max(12,Math.min(bounds.left,window.innerWidth-width-12))}px`;
    panel.style.top=`${Math.min(top,Math.max(12,window.innerHeight-measured.height-12))}px`;
  }
  function openPopover(kind,trigger,title,{key=null,width=330,panel=null}={}) {
    closePopover(false);
    const popup=panel||node('div');popup.classList.add('cme-popover');
    popup.setAttribute('data-cme-popover',kind);popup.setAttribute('popover','manual');popup.setAttribute('role','dialog');
    if(key)popup.dataset.popoverKey=key;
    popup.setAttribute('aria-label',title);popup.id=`cme-${ownerToken}-popup`;
    const heading=node('div',null,{class:'cme-popover-heading'});
    heading.append(node('h3',title),button('×',()=>closePopover(),{'aria-label':'Close panel',class:'cme-close'}));popup.prepend(heading);
    trigger?.setAttribute('aria-expanded','true');trigger?.setAttribute('aria-controls',popup.id);
    popover={kind,key,element:popup,trigger,width};element.append(popup);
    // The top layer escapes Sine's scrolling dialog, including on small windows.
    if(typeof popup.showPopover==='function')popup.showPopover();
    positionPopover();return popup;
  }
  function focusPopover() { (popover?.element.querySelector('button:not(:disabled):not(.cme-close),input:not(:disabled),select:not(:disabled)')||popover?.element.querySelector('.cme-close'))?.focus();positionPopover(); }
  function outsidePointer(event) { if(popover&&!popover.element.contains(event.target)&&!popover.trigger?.contains(event.target))closePopover(false); }
  function popupKey(event) {
    if(!popover)return;
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closePopover();return;}
    if(!popover.element.contains(event.target))return;
    // Action lists support arrow keys as well as ordinary Tab navigation.
    if(['actions','add','move','removed'].includes(popover.kind)&&['ArrowDown','ArrowUp','Home','End'].includes(event.key)&&event.target.localName!=='select'){
      const controls=[...popover.element.querySelectorAll('button:not(:disabled):not(.cme-close),select:not(:disabled)')];
      let index=controls.indexOf(document.activeElement);index=event.key==='Home'?0:event.key==='End'?controls.length-1:(index+(event.key==='ArrowUp'?-1:1)+controls.length)%controls.length;
      event.preventDefault();controls[index]?.focus();
    }
  }
  document.addEventListener('pointerdown',outsidePointer,true);document.addEventListener('keydown',popupKey,true);
  window.addEventListener('resize',positionPopover);document.addEventListener('scroll',positionPopover,true);
  function editedKeys() {
    const keys=draft?[draft.key]:[];
    for(const input of element.querySelectorAll('[data-action="name"]')) {
      keys.push(input.closest('[data-cme-key]').dataset.cmeKey);
    }
    return keys;
  }
  function sameIdentity(key,nextInventory) {
    const nextRoot=nextInventory.find(root=>root.id===currentRoot);
    if(!nextRoot)return false;
    const record=records()[key];
    if(record?.kind==='submenu' || (record?.kind==='separator' && record.owned))return true;
    const before=descriptors().find(item=>item.key===key),after=nextRoot.items.find(item=>item.key===key);
    if(!before)return !after || after.kind===record?.kind;
    return Boolean(after && before.kind===after.kind && before.nativeId===after.nativeId);
  }
  function flushDeferredInventory() {
    if(!inventoryDeferred || deferredRefresh!==null || destroyed)return;
    // Let blur finish before rebuilding: a following click may open a new draft.
    deferredRefresh=window.setTimeout(()=>{deferredRefresh=null;if(inventoryDeferred)refresh();},0);
  }
  function stopScroll() { if (autoscroll !== null) window.clearInterval(autoscroll); autoscroll = null;scrollDirection=0; }
  function clearDrag() {
    stopScroll(); dragged = null;element.classList.remove('cme-dragging');
    element.querySelectorAll('.cme-drop-active').forEach(el => el.classList.remove('cme-drop-active'));
  }
  function capturedFocus() {
    const active = document.activeElement;
    if (!element.contains(active)) return null;
    return {id:active.dataset?.focus, start:active.selectionStart, end:active.selectionEnd};
  }
  function restoreFocus(focus, fallbackKey) {
    const target = focus?.id ? [...element.querySelectorAll('[data-focus]')].find(el => el.dataset.focus === focus.id) : null;
    const fallback = fallbackKey ? rowFor(fallbackKey)?.querySelector('[data-action="label"]') : null;
    const control = target || fallback;
    // A redraw keeps the list's scroll position; focusing must not then
    // scroll the clicked row to the middle of the list (0.2.4 jumped).
    control?.focus({preventScroll:true});
    control?.scrollIntoView?.({block:'nearest'});
    if (target && typeof focus.start === 'number' && target.setSelectionRange) {
      try { target.setSelectionRange(focus.start, focus.end); } catch { /* selects and checkboxes have no selection */ }
    }
  }
  function commit(transform, message, fallbackKey) {
    if (destroyed) return false;
    if (readError) { announce('Reset saved settings before making changes.'); return false; }
    const focus = capturedFocus(), raw = expectedRaw, reopen=['appearance','options','removed'].includes(popover?.kind)?popover.kind:null,moreOpen=popover?.element.querySelector('.cme-appearance-more')?.open;
    try {
      // Drafts can defer visual discovery, but a completed action always uses
      // fresh descriptors for discovery, native boundaries and owner groups.
      inventory=registry.getInventory() || [];
      let merged=view;
      for(const root of inventory)merged=mergeInventory(merged,root.id,root.items);
      const transformed = transform(merged);
      let next = transformed;
      // Guard all inventoried roots, including structural additions which do
      // not go through moveItem.
      for (const root of inventory) next = validatePlacement(next, root.id, root.items);
      // Remembered rows that are absent now are shown for editing, but saved
      // only once they carry an edit (B4).
      const saved = store.read().state;
      next = pruneUnsavedAbsentRows(next, saved, merged, inventory);
      // Save only the menus this action changed (b22, 0.2.11). Up to 0.2.10
      // every save stored every menu it knew, which froze untouched menus.
      // Now a menu this action did not change is written back exactly as it
      // was saved before (or stays unsaved), so new rows never get appended
      // to it and nothing already saved is dropped or rewritten.
      next = keepOnlyChangedRoots(next, transformed, merged, saved);
      store.save(next, raw);
      refresh(true);if(reopen){openTopPanel(reopen);const more=popover?.element.querySelector('.cme-appearance-more');if(more)more.open=Boolean(moreOpen);positionPopover();}announce(message); restoreFocus(focus, fallbackKey);
      return true;
    } catch (error) { refresh(true); announce(error.message || 'Could not save this change.'); return false; }
  }
  function itemChange(key, patch, message = 'Item updated.') {
    return commit(state => updateItem(state, currentRoot, key, patch), message, key);
  }
  // Appearance options apply to every menu. A change to the icon options drops
  // iconOwner marks so other mods' rows follow the new look.
  function commitOptions(patch, label) {
    return commit(state => {
      const next={...state,options:{...state.options,...patch}};
      if(Object.keys(patch).some(key=>['showIcons','iconPack','iconSize','iconGap','monochromeExtensions'].includes(key))){
        next.roots=Object.fromEntries(Object.entries(state.roots).map(([id,root])=>[id,{...root,records:Object.fromEntries(Object.entries(root.records).map(([item,record])=>{const copy={...record};delete copy.iconOwner;return[item,copy];}))}]));
      }return next;
    }, `${label} updated.`);
  }
  function settingShell(parent, key, label, help) {
    const group = node('div', null, {class:'cme-setting', 'data-cme-setting':key}), title = node('label', label);
    const id = `cme-${ownerToken}-${key}`; title.htmlFor = id;
    const helpText = node('p', help, {class:'cme-help', id:`${id}-help`});
    parent.append(group);
    return {group, title, id, helpText};
  }
  // An amount: a slider with its value beside it. It saves when released (one
  // Undo step), and the number updates while it moves.
  function sliderControl(parent, key, label, help, [min, max, step = 1], format, read = () => view.options[key], write = value => ({[key]:value})) {
    const {group, title, id, helpText} = settingShell(parent, key, label, help);
    const control = node('input', null, {type:'range', min, max, step, id, 'data-option':key, 'data-focus':`option:${key}`, 'aria-describedby':`${id}-help`});
    control.value = String(read());
    const value = node('output', format(read()), {class:'cme-slider-value', for:id, 'aria-hidden':'true'});
    control.setAttribute('aria-valuetext', format(read()));
    control.addEventListener('input', () => {
      const text = format(Number(control.value)); value.textContent = text; control.setAttribute('aria-valuetext', text);
      // Icon Style draws its sample icons at the size being chosen.
      if (key === 'iconSize') parent.closest('.cme-popover')?.querySelectorAll('.cme-style-icons').forEach(strip => strip.style.setProperty('--cme-sample-size', `${control.value}px`));
    });
    control.addEventListener('change', () => commitOptions(write(Number(control.value)), label));
    const row = node('div', null, {class:'cme-slider'}); row.append(control, value);
    group.classList.add('cme-setting-wide'); group.append(title, row, helpText);
    return control;
  }
  // Icon Style: one card per pack, each drawing the same five rows' real icons
  // from that pack at the current Icon Size, so the choice shows what it does.
  // Each card holds a native radio, so the pair is one Tab stop and the arrow
  // keys move the choice, as in any radio group.
  const px = value => `${value} px`;
  const STYLE_SAMPLES = ['reload', 'edit-copy', 'bookmark-hollow', 'duplicate-tab', 'close'];
  function iconStyleControl(parent) {
    const {group, title, id, helpText} = settingShell(parent, 'iconPack', 'Icon Style', 'The icons the mod picks for rows. Icons you chose yourself stay as they are.');
    title.removeAttribute('for'); title.id = id;
    const choices = node('div', null, {class:'cme-style-choices', role:'radiogroup', 'aria-labelledby':id, 'aria-describedby':`${id}-help`});
    const size = view.options.iconSize ?? 16;
    for (const [pack, name] of [['fluent','FluentUI'],['zen','ZenUI (Zen\'s own)']]) {
      const chosen = (view.options.iconPack || 'fluent') === pack;
      const choice = node('label', null, {'data-option-choice':pack, class:'cme-style-choice'});
      const radio = node('input', null, {type:'radio', name:`${id}-pack`, value:pack, class:'cme-style-radio', 'data-option-radio':pack, 'data-focus':`option:iconPack:${pack}`});
      radio.checked = chosen;
      radio.addEventListener('change', () => { if (radio.checked && (view.options.iconPack || 'fluent') !== pack) commitOptions({iconPack:pack}, 'Icon Style'); });
      const strip = node('span', null, {class:'cme-style-icons', 'aria-hidden':'true'});
      strip.style.setProperty('--cme-sample-size', `${size}px`);
      for (const sample of STYLE_SAMPLES) {
        const asset = icons.catalog().find(item => item.pack === pack && item.id === sample);
        if (asset) strip.append(iconImage(asset.src, asset.fallbackSrc));
      }
      choice.append(radio, strip, node('span', name, {class:'cme-style-name'}));
      choices.append(choice);
    }
    group.classList.add('cme-setting-wide'); group.append(title, choices, helpText);
  }
  // Separator Lines: one control for the lines between groups of rows. All the
  // way left hides them (showSeparators false); otherwise it sets their strength.
  function separatorControl(parent) {
    const read = () => separatorPercent(view.options);
    sliderControl(parent, 'separatorOpacity', 'Separator Lines', 'The lines between groups of rows. All the way left hides them.',
      [0, 100, 1], value => value === 0 ? 'Hidden' : `${value}%`, read,
      value => value === 0 ? {showSeparators:false} : {showSeparators:true, separatorOpacity:Math.round(value) / 100});
  }
  function optionControl(parent, key, label, help, kind = 'checkbox', values) {
    const group = node('div', null, {class:'cme-setting'}), title = node('label', label);
    const id = `cme-${ownerToken}-${key}`; title.htmlFor = id;
    let control;
    if (kind === 'select') {
      control = node('select');
      for (const [value, text] of values) control.append(node('option', text, {value}));
      control.value = String(view.options[key]);
    } else {
      control = node('input', null, {type:kind});
      if (kind === 'checkbox') control.checked = Boolean(key==='hideUnavailable'?view.roots[currentRoot]?.hideUnavailable??view.options[key]:view.options[key]);
      else { control.value = String(view.options[key]); control.min = values[0]; control.max = values[1]; control.step = values[2] || 1; }
    }
    control.id = id; control.dataset.option = key; control.dataset.focus = `option:${key}`;
    control.setAttribute('aria-describedby', `${id}-help`);
    control.addEventListener('change', () => {
      const value = kind === 'checkbox' ? control.checked : kind === 'number' ? Number(control.value) : control.value;
      if(key==='hideUnavailable'){commit(state=>({...state,roots:{...state.roots,[currentRoot]:{...state.roots[currentRoot],hideUnavailable:value}}}), `${label} updated.`);return;}
      commitOptions({[key]:value}, label);
    });
    group.append(title, control, node('p', help, {class:'cme-help', id:`${id}-help`})); parent.append(group);
    return control;
  }

  function move(key, parent, index) {
    if(parent!==null){expanded.add(parent);for(const ancestor of ancestorKeys(parent))expanded.add(ancestor);}
    return commit(state => moveItem(state, currentRoot, key, parent, index, descriptors()), `${labelFor(key)} moved.`, key);
  }
  function ancestorKeys(key) {
    const result = [], seen = new Set();
    for (let parent = parentOf(key); parent !== null && !seen.has(parent); parent = parentOf(parent)) {
      seen.add(parent); result.push(parent);
    }
    return result;
  }
  function applyFind(scroll = true) {
    const search = query.trim().toLocaleLowerCase(), rows = [...element.querySelectorAll('[data-cme-key]')];
    const matches = rows.filter(row => {
      const key=row.dataset.cmeKey,source=descriptors().find(item=>item.key===key)?.source?.name||'';
      return search && `${labelFor(key)} ${source}`.toLocaleLowerCase().includes(search);
    });
    rows.forEach(row => row.classList.toggle('cme-match', matches.includes(row)));
    for (const row of matches) for (const key of ancestorKeys(row.dataset.cmeKey)) expanded.add(key);
    updateExpanded();
    matchIndex = matches.length ? ((matchIndex % matches.length) + matches.length) % matches.length : 0;
    rows.forEach(row => row.classList.toggle('cme-current-match', row === matches[matchIndex]));
    const count = element.querySelector('[data-cme-find-count]');
    if (count) count.textContent = search ? `${matches.length ? matchIndex + 1 : 0} of ${matches.length}` : '';
    if (scroll) matches[matchIndex]?.scrollIntoView?.({block:'nearest'});
  }
  function updateExpanded() {
    for (const row of element.querySelectorAll('[data-cme-key]')) {
      row.hidden = ancestorKeys(row.dataset.cmeKey).some(key => !expanded.has(key));
      const toggle = row.querySelector('[data-action="expand"]');
      if (toggle) { const open = expanded.has(row.dataset.cmeKey); toggle.textContent = open ? '▾' : '▸'; toggle.setAttribute('aria-expanded', String(open)); }
      const inside = row.querySelector('[data-drop="inside"]');
      if (inside) inside.hidden = !expanded.has(row.dataset.cmeKey);
    }
    fitSymbols();
  }
  const previewSize = () => view.options.iconSize ?? 16;
  // The one icon decision for a row, shared by the menu (controller), the row's
  // icon button, the editor's preview, its help and its Built-in gallery:
  // rowIcon on the record as it stands, the open editor's draft included.
  // shown: what the menu shows. face: the same with Show Icons and Show This
  // Icon set aside, so a hidden icon can still be drawn (muted) and marked.
  function rowRecord(key) { return draft?.key===key&&draft.savedDraft ? draft.savedDraft() : records()[key] || {}; }
  // Gecko removes extension rows on close. For saved edits with no live row,
  // recognise its string menu ID without retaining the label or image.
  function iconDescriptor(key, live) {
    return live || {webExtension:/^[\w-]+-menuitem-_/.test(key)};
  }
  function iconDecision(descriptor, record) {
    const decide = (rec, options) => { try { return rowIcon(icons.resolve, descriptor || {}, rec, options); } catch { return null; } };
    return {shown:decide(record, view.options), face:decide({...record,showIcon:true}, {...view.options,showIcons:true}), owner:Boolean(record.iconOwner)};
  }
  function decorateIcon(target, descriptor, record) {
    target.replaceChildren();
    const {shown, face} = iconDecision(descriptor, record);
    target.classList.toggle('cme-icon-muted', !shown);
    try {
      if (face?.type === 'image') target.append(iconImage(face.src,face.fallbackSrc));
      else appendFittedSymbol(window,target,face?.text||'◇',17);
    } catch { target.replaceChildren(node('span', '◇', {'aria-hidden':'true'})); }
  }
  function paintRowIcon(key) {
    const target = rowFor(key)?.querySelector('[data-action="icon"]');
    if (target) decorateIcon(target, iconDescriptor(key, descriptors().find(item=>item.key===key)), rowRecord(key));
  }
  function dragStart(event, key) {
    if (!event.dataTransfer) return;
    closePopover(false);cancelDraft();element.classList.add('cme-dragging');dragged = {token:ownerToken, revision, root:currentRoot, key, raw:expectedRaw};
    event.dataTransfer.setData(DRAG_TYPE, JSON.stringify(dragged)); event.dataTransfer.effectAllowed = 'move';
    selected = key;
  }
  function validDrop(event) {
    try {
      const value = JSON.parse(event.dataTransfer?.getData(DRAG_TYPE) || '{}');
      return dragged && value.token === ownerToken && value.revision === revision && value.root === currentRoot && value.key === dragged.key && value.raw === expectedRaw ? value : null;
    } catch { return null; }
  }
  function dropTarget(row, key, edge) {
    const area = node('div', edge === 'inside' ? 'Move inside' : '', {class:`cme-drop cme-drop-${edge}`, 'data-drop':edge});
    area.addEventListener('dragover', event => {
      if (!dragged || dragged.revision !== revision || dragged.root !== currentRoot) return;
      event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = 'move';
      element.querySelectorAll('.cme-drop-active').forEach(el => el.classList.remove('cme-drop-active')); area.classList.add('cme-drop-active');
    });
    area.addEventListener('dragleave', () => area.classList.remove('cme-drop-active'));
    area.addEventListener('drop', event => {
      event.preventDefault(); event.stopPropagation(); const data = validDrop(event); clearDrag();
      if (!data) { announce('This drag is out of date. Try again.'); return; }
      if (data.key === key) return;
      const parent = edge === 'inside' ? key : parentOf(key);
      const peers = childrenOf(parent);
      let index = edge === 'inside' ? peers.length : peers.indexOf(key) + (edge === 'after' ? 1 : 0);
      // moveItem's index is the final position, after removing the moving row.
      if (parentOf(data.key) === parent && peers.indexOf(data.key) < index) index--;
      move(data.key, parent, index);
    });
    row.append(area);
  }
  function renderRows(parent = null, depth = 0) {
    const root = view.roots[currentRoot]; if (!root) return;
    for (const key of childrenOf(parent)) {
      const record = root.records[key]; if (!record || record.removed) continue;
      const descriptor = descriptors().find(item => item.key === key), label = labelFor(key);
      const row = node('div', null, {class:`cme-row cme-kind-${record.kind}`, 'data-cme-key':key, 'data-parent':parent || ''});
      row.style.setProperty('--cme-depth', depth);
      row.addEventListener('focusin', () => { selected = key;updateAddControls(); });
      dropTarget(row, key, 'before');
      const main = node('div', null, {class:'cme-row-main'});
      const actionButton = (text, action, callback, aria = `${text} ${label}`) => button(text, callback, {'data-action':action, 'data-focus':`${key}:${action}`, 'aria-label':aria});
      const drag = actionButton('⠿', 'drag', () => {}, `Drag ${label}`);drag.draggable = !descriptor?.locked;drag.disabled=Boolean(descriptor?.locked);drag.title = descriptor?.restriction || 'Drag to move';
      drag.addEventListener('dragstart', event => dragStart(event, key)); drag.addEventListener('dragend', clearDrag);
      main.append(drag);
      const enabled = node('input', null, {type:'checkbox','data-action':'enabled','data-focus':`${key}:enabled`,'aria-label':`Enable ${label}`});
      enabled.checked = !record.hidden; enabled.addEventListener('change', () => itemChange(key, {hidden:!enabled.checked}, `${label} ${enabled.checked ? 'enabled' : 'disabled'}.`)); main.append(enabled);
      if (record.kind !== 'separator') {
        const icon = actionButton('', 'icon', () => openIconEditor(key), `Edit icon for ${label}`);icon.setAttribute('aria-haspopup','dialog');icon.setAttribute('aria-expanded','false'); icon.classList.add('cme-icon-button');decorateIcon(icon, iconDescriptor(key, descriptor), rowRecord(key));main.append(icon);
      } else main.append(node('span', '—', {class:'cme-separator-preview','aria-hidden':'true'}));
      const name=actionButton(label,'label',()=>beginRename(key),`Rename ${label}`);name.classList.add('cme-name');name.dataset.focus=`${key}:name`;name.title='Click to rename';
      name.addEventListener('keydown',event=>{if(event.key==='F2'){event.preventDefault();beginRename(key);}});main.append(name);
      const badges = node('span', null, {class:'cme-badges'});
      const source=descriptor?.source,custom=record.kind==='submenu'||(record.kind==='separator'&&record.owned);
      const sourceName=custom?'Custom':source?.kind==='artwork'?`Icon: ${source.name}`:source?.name||'Source unknown';
      const tag=node('span',sourceName,{class:'cme-source','data-cme-source':custom?'custom':source?.id||source?.kind||'unknown','aria-label':`Source: ${sourceName}`,title:sourceName});tag.hidden=custom||source?.kind==='browser';badges.append(tag);
      const unavailable=!descriptor&&!custom?'Not currently available':descriptor?.available===false?'Unavailable here':'';
      if(unavailable)badges.append(node('span',unavailable,{class:'cme-sr-only'}));row.title=unavailable;
      main.append(badges);
      if (record.children) {
        const toggle = actionButton('▸', 'expand', () => { expanded.has(key) ? expanded.delete(key) : expanded.add(key);updateExpanded(); }, `Expand ${label}`);
        toggle.setAttribute('aria-expanded', String(expanded.has(key)));main.append(toggle);
      } else main.append(node('span', '', {class:'cme-expand-placeholder','aria-hidden':'true'}));
      main.append(actionButton('⋯','more',event=>openActions(key,event.currentTarget),`Options for ${label}`));
      main.lastChild.setAttribute('aria-haspopup','dialog');main.lastChild.setAttribute('aria-expanded','false');
      row.classList.toggle('cme-item-hidden',Boolean(record.hidden));row.append(main);
      if (record.kind === 'submenu') dropTarget(row, key, 'inside');
      dropTarget(row, key, 'after');tree.append(row);
      if (record.children) renderRows(key, depth + 1);
    }
  }

  function beginRename(key) {
    closePopover(false);const row=rowFor(key);if(!row)return;
    const existing=row.querySelector('[data-action="name"]');if(existing){existing.focus();existing.select();return;}
    const label=row.querySelector('[data-action="label"]'),value=labelFor(key);
    const input=node('input',null,{type:'text',class:'cme-name','data-action':'name','data-focus':`${key}:name`,'aria-label':`Name for ${value}`,'aria-describedby':status.id,maxlength:256});input.value=value;input.dataset.savedName=value;
    function finish(focus=false){
      if(statusMessage===renameHint)announce('');
      input.value=input.dataset.savedName;if(input.isConnected){input.replaceWith(label);if(focus)label.focus();}flushDeferredInventory();
    }
    input.addEventListener('keydown',event=>{
      if(event.key==='Enter'){
        event.preventDefault();
        const name=input.value.trim();
        // Saving an unchanged native label would freeze commands like Mute/Unmute.
        if(name===value.trim()){finish(true);return;}
        itemChange(key,{name:name||(records()[key]?.kind==='submenu'?'New submenu':null)},'Name saved.');
      }
      if(event.key==='Escape'){event.preventDefault();finish(true);}
    });input.addEventListener('blur',()=>finish());label.replaceWith(input);input.focus();input.select();announce(renameHint);
  }
  function openActions(key,trigger=rowFor(key)?.querySelector('[data-action="more"]')) {
    const record=records()[key],label=labelFor(key),descriptor=descriptors().find(item=>item.key===key);
    if(!record||!trigger)return;selected=key;
    const panel=openPopover('actions',trigger,label,{key});
    const parent=parentOf(key),peers=childrenOf(parent),index=peers.indexOf(key);
    // Removed rows stay in the saved order for Restore. Move to the next
    // displayed sibling, using its position in that full order.
    const previous=peers.findLastIndex((peer,i)=>i<index&&!records()[peer].removed);
    const next=peers.findIndex((peer,i)=>i>index&&!records()[peer].removed);
    const action=(text,id,callback,disabled=false)=>{const control=button(text,callback,{'data-action':id});control.disabled=disabled;panel.append(control);};
    action('Rename','rename',()=>beginRename(key));
    if(record.kind!=='separator')action('Change Icon…','change-icon',()=>openIconEditor(key));
    action('Move Up','up',()=>move(key,parent,previous),descriptor?.locked||previous<0);
    action('Move Down','down',()=>move(key,parent,next),descriptor?.locked||next<0);
    action('Move To…','move',()=>openMove(key,trigger),descriptor?.locked);
    action('Reset Name','reset-name',()=>itemChange(key,{name:record.kind==='submenu'?'New submenu':null},'Name reset.'));
    action('Row Details…','details',()=>{
      const details=openPopover('details',trigger,label,{key});
      const custom=record.kind==='submenu'||(record.kind==='separator'&&record.owned),source=descriptor?.source;
      details.append(node('p',`Source: ${custom?'Custom':source?.kind==='artwork'?`Icon: ${source.name}`:source?.name||'Source unknown'}`),node('code',descriptor?.nativeId||key));
      if(descriptor?.identity==='mod-label')details.append(node('p','Matched by mod and original label. If its mod changes the label, it appears as a new item.',{class:'cme-help'}));
      if(descriptor?.restriction||descriptor?.locked)details.append(node('p',descriptor.restriction||'This item stays in its original group.',{class:'cme-help'}));
      focusPopover();
    });
    action('Remove','remove',()=>{
      // Keep the same place even when removing a submenu changes several rows.
      const visibleRows=()=>tree.querySelectorAll('[data-cme-key]:not([hidden])');
      const position=[...visibleRows()].indexOf(rowFor(key));
      if(!commit(state=>removeItem(state,currentRoot,key),`${label} removed.`))return;
      const rows=visibleRows();
      if(rows.length)restoreFocus(null,rows[Math.min(position,rows.length-1)]?.dataset.cmeKey);
      else {
        selected=null; // Add at the top level when no row remains.
        restoreFocus({id:'toolbar:options'}); // Restore Removed Rows is here.
      }
    });
    if(descriptor?.restriction||descriptor?.locked)panel.append(node('p',descriptor.restriction||'This item stays in its original group.',{class:'cme-help'}));
    focusPopover();
  }
  function openMove(key,trigger) {
    const panel=openPopover('move',trigger,`Move ${labelFor(key)}`,{key});
    const destinations=node('select',null,{'data-action':'move-to','aria-label':'Destination submenu'});
    destinations.append(node('option','Choose Where…',{value:''}),node('option','Main Menu',{value:'@root'}));
    for(const [candidate,container] of Object.entries(records()))if(container.kind==='submenu'&&!container.removed&&candidate!==key&&!ancestorKeys(candidate).includes(key))destinations.append(node('option',labelFor(candidate),{value:candidate}));
    destinations.addEventListener('change',()=>{if(!destinations.value)return;const target=destinations.value==='@root'?null:destinations.value;move(key,target,childrenOf(target).length-(parentOf(key)===target?1:0));});
    const parent=parentOf(key),toParent=button('Move Out of This Submenu',()=>{if(parent===null)return;const next=parentOf(parent);move(key,next,childrenOf(next).indexOf(parent)+1);},{'data-action':'move-parent'});toParent.disabled=parent===null;
    panel.append(node('p','Move it into one of your submenus, or back to the main menu.',{class:'cme-help'}),destinations,toParent);focusPopover();
  }

  function addContext() {
    const parent=selected && records()[selected]?.children ? selected : selected ? parentOf(selected) : null;
    let blocked;
    for(const key of parent===null?[]:[parent,...ancestorKeys(parent)]) {
      const descriptor=descriptors().find(item=>item.key===key);
      if(records()[key]?.kind==='native-menu' && descriptor?.locked){blocked=descriptor.restriction || 'This group keeps its native children.';break;}
    }
    return {parent,blocked};
  }
  function updateAddControls() {
    const {blocked}=addContext();
    for(const button of element.querySelectorAll('[data-cme-add]')){button.disabled=!view.roots[currentRoot] || Boolean(blocked);button.title=blocked || '';}
    const help=element.querySelector('[data-cme-add-help]');if(help){help.textContent=blocked || 'It goes below the selected row, or inside it if that row is a submenu.';}
  }
  function add(kind) {
    const {parent,blocked}=addContext();if(blocked){announce(blocked);return;}
    const peers = childrenOf(parent), index = selected && peers.includes(selected) ? peers.indexOf(selected) + 1 : peers.length;
    const key = `custom-${kind}-${window.crypto?.randomUUID?.() || `${Date.now()}-${++sequence}`}`;
    const success = commit(state => kind === 'submenu' ? addSubmenu(state,currentRoot,'New submenu',parent,index,key) : addSeparator(state,currentRoot,parent,index,key), `${kind === 'submenu' ? 'Submenu' : 'Separator'} added.`, key);
    if (success) { expanded.add(key);for(const ancestor of ancestorKeys(key))expanded.add(ancestor);updateExpanded();selected = key;if(kind==='submenu')beginRename(key);else rowFor(key)?.querySelector('[data-action="label"]')?.focus(); }
  }

  function openIconEditor(key) {
    cancelDraft();const row = [...element.querySelectorAll('[data-cme-key]')].find(el => el.dataset.cmeKey === key);if (!row) return;
    const record = records()[key], label = labelFor(key), editor = node('div', null, {class:'cme-icon-editor','data-icon-editor':'',role:'group','aria-label':`Icon for ${label}`});
    const descriptor = () => iconDescriptor(key, descriptors().find(item=>item.key===key));
    // Show This Icon starts as the menu row is: a row whose icon belongs to its
    // mod shows the mod's artwork when there is some, whatever was saved.
    const initialShow = record.iconOwner ? Boolean(descriptor().iconURL) : record.showIcon !== false;
    draft = {key, raw:expectedRaw, revision, value:record.icon, show:initialShow, element:editor, controller:null, pending:false, valid:true};
    const local = draft;
    // The help follows the draft: once a change ends the mod's ownership it no
    // longer says the icon comes from the mod.
    const help = node('p','',{class:'cme-help'});editor.append(help);
    const helpText = () => savedDraft().iconOwner?'This icon comes from its mod. Choose another icon, or change Show This Icon, to replace it.':view.options.showIcons?'Choose an icon, then save.':'Choose an icon, then save. Icons are off in Appearance.';
    const preview = node('div',null,{class:'cme-icon-preview','aria-label':'Icon preview'});
    // The gallery marks the icon this row would show (b19, 0.2.11), with Show
    // Icons and Show This Icon set aside: a mod's own artwork is not a gallery
    // icon, so nothing is marked while the mod keeps the row. It is the face of
    // the same decision as the preview, the row button and Save (iconDecision
    // on savedDraft), so rowIcon's rules apply here too: a checkbox or radio row
    // shows no generic icon next to its tick or dot, and the gallery marks none.
    const draftIcon = () => iconDecision(descriptor(), savedDraft()).face;
    // Always the resolved icon, never the raw choice: a saved icon missing from
    // the catalogue shows its fallback, and a mod that still owns the row shows
    // its artwork over a saved choice (Codex re-check of 3c673b1).
    const chosenAsset = () => {
      const resolved = draftIcon();
      return resolved?.pack && resolved.id ? `${resolved.pack}:${resolved.id}` : null;
    };
    const markGallery = () => { const chosen=chosenAsset();
      for (const tile of editor.querySelectorAll('[data-icon-asset]')) {
        const on = `${tile.dataset.iconPack}:${tile.dataset.iconAsset}` === chosen;
        tile.classList.toggle('cme-chosen', on);tile.setAttribute('aria-pressed', String(on));
      }
    };
    // Nothing to save: the same icon, Show This Icon as it started, and
    // Automatic not pressed. Save Icon then changes nothing, so a mod keeps
    // its icon (0.2.12 and earlier cleared that on any save).
    const unchanged = () => !local.touched && local.show === initialShow && JSON.stringify(local.value ?? null) === JSON.stringify(record.icon ?? null);
    // The record Save Icon would leave: any change ends the mod's ownership.
    const savedDraft = () => {
      if (unchanged()) return record;
      const next = {...record, showIcon:local.show};delete next.iconOwner;
      if (local.value) next.icon = local.value; else delete next.icon;
      return next;
    };
    local.savedDraft = savedDraft;
    // The preview draws exactly what the menu would show for that record:
    // rowIcon, the menu's own decision, at the Icon Size from Appearance. When
    // the row would have no icon it says so in words, not with a glyph.
    const draw = () => { markGallery();help.textContent=helpText();paintRowIcon(key);preview.replaceChildren();
      preview.style.setProperty('--cme-icon-size', `${previewSize()}px`);
      const {shown} = iconDecision(descriptor(), savedDraft());
      preview.toggleAttribute('data-icon-hidden', !shown);
      preview.setAttribute('aria-label', shown ? 'Icon preview' : 'Icon preview: no icon in the menu');
      if (!shown) preview.append(node('span','No icon',{class:'cme-icon-preview-none'}));
      else if (shown.type === 'text') appendFittedSymbol(window,preview,shown.text,previewSize());
      else if (!shown.native || loadableImage(shown.src)) {
        const image = iconImage(shown.src,shown.fallbackSrc);if (shown.monochrome) image.setAttribute('data-cme-monochrome','true');preview.append(image);
      } else preview.append(node('span','Its mod\'s icon',{class:'cme-icon-preview-none'}));
    };
    const draftButton = (text,action,callback) => button(text,callback,{'data-icon-action':action,'aria-label':`${text} icon for ${label}`});
    // One button (b18, 0.2.11): the suggested icon, shown. It replaces Automatic
    // (suggested icon, visibility kept) and Reset icon (the same, and shown).
    const automatic=draftButton('Automatic','automatic',()=>{local.controller?.abort();local.pending=false;local.touched=true;local.value=undefined;local.show=true;show.checked=true;local.valid=true;local.error='';draw();announce('Automatic selected. Choose Save Icon.');});
    automatic.title=descriptor().webExtension?'Use the extension’s own icon, if it has one.':'Use the icon the editor suggests for this row, and show it.';
    const show=node('input',null,{type:'checkbox','data-icon-show':'','aria-label':`Show icon for ${label}`});show.checked=local.show;show.addEventListener('change',()=>{local.show=show.checked;draw();});
    const showLabel=node('label','Show This Icon');showLabel.prepend(show);const previewBar=node('div',null,{class:'cme-icon-preview-bar'});previewBar.append(preview,showLabel,automatic);editor.append(previewBar);
    const tabs=node('div',null,{role:'tablist','aria-label':'Icon source',class:'cme-icon-tabs'}),panels={};
    const selectTab=id=>{for(const [name,panel] of Object.entries(panels)){panel.hidden=name!==id;const tab=tabs.querySelector(`[data-icon-tab="${name}"]`);tab.setAttribute('aria-selected',String(name===id));tab.tabIndex=name===id?0:-1;}positionPopover();};
    for(const [id,title] of [['built-in','Built-in'],['image','Image'],['symbol','Symbol']]){
      const tab=button(title,()=>selectTab(id),{role:'tab','data-icon-tab':id,id:`cme-${ownerToken}-tab-${id}`,'aria-controls':`cme-${ownerToken}-panel-${id}`});
      tab.addEventListener('keydown',event=>{
        if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
        event.preventDefault();
        const choices=[...tabs.children],index=choices.indexOf(tab),count=choices.length;
        let step=event.key==='ArrowLeft'?-1:1;
        if(tabs.matches(':dir(rtl)'))step=-step;
        const next=choices[event.key==='Home'?0:event.key==='End'?count-1:(index+step+count)%count];
        next.click();next.focus();
      });tabs.append(tab);
      panels[id]=node('div',null,{role:'tabpanel','data-icon-panel':id,id:`cme-${ownerToken}-panel-${id}`,'aria-labelledby':tab.id});
    }editor.append(tabs,...Object.values(panels));
    const gallery=node('div',null,{class:'cme-gallery'});
    const gallerySearch=node('input',null,{type:'search',placeholder:'Find an icon','aria-label':'Find a built-in icon'}), galleryItems=node('div',null,{class:'cme-gallery-items'});
    const packFilter=node('select',null,{'aria-label':'Built-in icon pack'});packFilter.append(node('option','All Packs',{value:''}),node('option','FluentUI',{value:'fluent'}),node('option','ZenUI',{value:'zen'}));
    const renderGallery=()=>{galleryItems.replaceChildren();const search=gallerySearch.value.toLocaleLowerCase();
      for(const asset of icons.catalog().filter(asset=>(!packFilter.value||asset.pack===packFilter.value)&&`${asset.label} ${(asset.tags||[]).join(' ')}`.toLocaleLowerCase().includes(search))) {
        const pick=button('',()=>{local.controller?.abort();local.pending=false;local.touched=true;local.value={kind:'asset',pack:asset.pack,id:asset.id};local.valid=true;local.error='';draw();announce('Icon ready. Choose Save Icon.');},{'data-icon-asset':asset.id,'data-icon-pack':asset.pack,'aria-label':`${asset.label} (${asset.pack})`,title:asset.label});pick.append(iconImage(asset.src,asset.fallbackSrc),node('span',asset.label));galleryItems.append(pick);
      }
      markGallery();
    };gallerySearch.addEventListener('input',renderGallery);packFilter.addEventListener('change',renderGallery);gallery.append(gallerySearch,packFilter,galleryItems);panels['built-in'].append(gallery);renderGallery();
    async function importValue(method,value) {
      if(destroyed || draft!==local)return;
      local.controller?.abort();const controller=new window.AbortController();local.controller=controller;local.pending=true;local.valid=true;announce('Loading icon…');
      try {
        // Start the request before asking for clipboard access. Another choice
        // can cancel it while the clipboard is still waiting for permission.
        if(typeof value==='function'){
          value=await value();
          if(controller.signal.aborted)return;
        }
        const result=await icons[method](value,controller.signal);
        if (destroyed || draft!==local || controller.signal.aborted || local.controller!==controller) return;
        if(local.raw!==store.read().raw || local.revision!==revision){cancelDraft();refresh(true);announce('Settings changed. Open the icon editor again.');return;}
        if(result?.kind==='text')text.value=result.text;
        local.value=result;local.pending=false;draw();announce('Icon ready. Choose Save Icon.');
      } catch(error) {
        if (destroyed || draft!==local || controller.signal.aborted || local.controller!==controller) return;
        local.pending=false;local.valid=false;local.error=error.message || 'Could not load this image.';announce(local.error);
      }
    }
    const file=node('input',null,{type:'file',accept:'image/*','data-icon-file':'','aria-label':`Choose image file for ${label}`});file.addEventListener('change',()=>{if(file.files?.[0])importValue('importFile',file.files[0]);});
    const fileLabel=node('label','Choose File');fileLabel.append(file);panels.image.append(fileLabel);
    const url=node('input',null,{type:'url',placeholder:'https://…','data-icon-url':'','aria-label':`Image link for ${label}`});const urlLabel=node('label','Image Link');urlLabel.append(url);panels.image.append(urlLabel,draftButton('Load Image','load',()=>importValue('importURL',url.value)));
    async function readClipboard(){
      const clipboard=window.navigator.clipboard;
      if(clipboard?.read){
        const items=await clipboard.read();
        const image=items.find(item=>item.types.some(type=>type.startsWith('image/')));
        if(image)return image.getType(image.types.find(type=>type.startsWith('image/')));
        const text=items.find(item=>item.types.includes('text/plain'));
        if(text)return (await text.getType('text/plain')).text();
      }
      if(clipboard?.readText)return clipboard.readText();
      throw Error('Paste an image or text into this icon editor.');
    }
    const paste=draftButton('Paste','paste',()=>importValue('importPaste',readClipboard));
    const pasteTarget=node('div','Click here and paste an image, link or symbol.',{tabindex:0,contenteditable:'plaintext-only',role:'textbox','aria-multiline':'false','data-icon-paste-target':'',class:'cme-paste-target','aria-label':'Paste an image, link or symbol'});panels.image.append(paste,pasteTarget);
    editor.addEventListener('paste',event=>{
      // Keep native paste in the URL, symbol and gallery-search fields. Only
      // the dedicated target (or a non-editable surface) imports immediately.
      if(!pasteTarget.contains(event.target)&&event.target.closest?.('input,textarea,[contenteditable]'))return;
      const clipboard=event.clipboardData;if(!clipboard)return;
      const image=[...(clipboard.items||[])].find(item=>item.kind==='file'&&item.type.startsWith('image/'));
      const value=image?.getAsFile?.() || clipboard.getData('text/plain');if(!value)return;
      event.preventDefault();importValue('importPaste',value);
    });
    const text=node('input',null,{type:'text','data-icon-text':'','aria-label':`Unicode symbol for ${label}`,maxlength:64});text.value=local.value?.kind==='text'?local.value.text:'';
    text.addEventListener('input',()=>{local.controller?.abort();local.pending=false;
      try{local.value=textIcon(text.value,window);local.valid=true;local.error='';draw();announce('Symbol ready. Choose Save Icon.');}
      catch(error){local.valid=false;local.error=error.message;announce(local.error);}
    });const symbolLabel=node('label','Symbol or Emoji');symbolLabel.append(text);panels.symbol.append(symbolLabel,node('p','Use 1–8 symbols. They resize to fit.',{class:'cme-help'}));
    selectTab(local.value?.kind==='text'?'symbol':local.value?.kind==='image'?'image':'built-in');
    const footer=node('div',null,{class:'cme-popover-footer'});footer.append(draftButton('Save Icon','save',()=>{
      if (local.pending) { announce('Wait for this icon to finish loading.');return; }
      if (!local.valid) { announce(local.error || 'Choose an icon before saving.');return; }
      if(draft!==local || local.raw!==store.read().raw || local.revision!==revision){cancelDraft();refresh();announce('Settings changed. Open the icon editor again.');return;}
      if (unchanged()) { closePopover();announce('Nothing to save.');return; }
      commit(state=>updateItem(state,currentRoot,key,{icon:local.value || null,showIcon:local.show}),'Icon saved.',key);
    }),draftButton('Cancel','cancel',()=>closePopover()));editor.append(node('p','',{class:'cme-help','data-cme-feedback':''}),footer);
    openPopover('icon',row.querySelector('[data-action="icon"]'),`Icon for ${label}`,{key,width:400,panel:editor});draw();automatic.focus();positionPopover();
  }

  function openTopPanel(kind) {
    const trigger=element.querySelector(`[data-cme-toolbar="${['removed','tidy'].includes(kind)?'options':kind}"]`);if(!trigger)return;
    if(popover?.kind===kind){closePopover();return;}
    const panel=openPopover(kind,trigger,{add:'Add to This Menu',appearance:'Appearance',options:'Menu Options',removed:'Removed Rows',tidy:'Tidy Saved Menus'}[kind],{width:kind==='appearance'?360:kind==='tidy'?400:320});
    if(kind==='add'){
      panel.append(button('Add Submenu',()=>add('submenu'),{'data-cme-add':'submenu'}),button('Add Separator',()=>add('separator'),{'data-cme-add':'separator'}),node('p','',{class:'cme-help','data-cme-add-help':''}));updateAddControls();
    }else if(kind==='appearance'){
      panel.append(node('p','These icon settings apply to all menus.',{class:'cme-help'}));
      optionControl(panel,'showIcons','Show Icons','Show suggested icons and your own choices. Other mods can still show their icons.');
      iconStyleControl(panel);
      sliderControl(panel,'iconSize','Icon Size','How big the icons are.',[12,24],px);
      sliderControl(panel,'iconGap','Space After Icons','The gap between an icon and the row\'s name.',[0,16],px);
      const more=node('details',null,{class:'cme-appearance-more'});more.append(node('summary','Rows and Lines'),node('p','For the menus you can edit. Menus that only get icons, such as the address bar\'s, keep Zen\'s own spacing and lines.',{class:'cme-help'}));
      more.addEventListener('toggle',positionPopover);
      sliderControl(more,'rowSpacing','Row Spacing','Extra space above and below each row.',[0,8],px);
      optionControl(more,'rounded','Rounded Corners','Round the corners of the highlight on the row under the mouse.');
      separatorControl(more);
      optionControl(more,'monochromeExtensions','Grey Extension Icons','Show the icons that extensions add in grey, to match the rest.');panel.append(more);
    }else if(kind==='options'){
      panel.append(node('h4','All Menus',{class:'cme-panel-group'}));
      optionControl(panel,'enabled','Use My Changes','Off shows Zen\'s normal menus everywhere. Your changes are kept for when you turn it back on.');
      optionControl(panel,'shiftBypass','Shift Shows the Original Menu','Hold Shift while you right-click to see Zen\'s normal menu for a moment.');
      optionControl(panel,'preferCleanLinks','Prefer Clean Links','In the Page menu, replace Copy Link with Copy Clean Link when Zen can remove tracking details.');
      panel.append(node('h4',`This Menu: ${rootInfo()?.label||'Menu'}`,{class:'cme-panel-group'}));
      optionControl(panel,'hideUnavailable','Hide Unavailable Commands','Show only commands you can use here.');
      panel.append(button('Restore Removed Rows…',()=>openTopPanel('removed'),{'data-cme-restore-removed':''}));
      const order=button('Restore Original Order',()=>commit(state=>restoreOriginalOrder(state,currentRoot,descriptors()),'Original order restored.'),{'data-cme-restore-order':''});
      const reset=button('Reset This Menu',()=>commit(state=>resetRoot(state,currentRoot),'Menu reset.'),{'data-cme-reset-menu':''});order.disabled=reset.disabled=!view.roots[currentRoot];panel.append(order,reset);
      panel.append(node('p','Restore Original Order puts the rows back in Zen\'s order and keeps your names, icons and hidden rows. Reset This Menu undoes every change to it.',{class:'cme-help'}));
      panel.append(node('h4','Menus Saved by Older Versions',{class:'cme-panel-group'}));
      const tidy=button('Tidy Saved Menus…',()=>{tidyTicks.clear();openTopPanel('tidy');},{'data-cme-tidy':''});tidy.disabled=Boolean(readError);
      panel.append(tidy,node('p','If new commands appear at the bottom after an update, review old menus here. Only ticked menus are reset.',{class:'cme-help'}));
    }else if(kind==='tidy'){
      renderTidy(panel);
    }else{
      const tombstones=Object.entries(records()).filter(([,record])=>record.removed);
      for(const [key] of tombstones)panel.append(button(`Restore ${labelFor(key)}`,()=>commit(state=>restoreItem(state,currentRoot,key),'Row restored.',key),{'data-restore':key}));
      if(!tombstones.length)panel.append(node('p','No rows removed from this menu.',{class:'cme-help'}));
    }
    focusPopover();
  }

  // Tidy Saved Menus (r2-9, 0.2.12). Up to 0.2.10 every save stored every menu,
  // so menus the user never edited froze. This lists each saved menu with the
  // judgement of judgeSavedMenu and resets only the menus the user ticks. Tidy
  // never ticks one itself: a saved order that matches the menu's own order may
  // still be one the user chose. Before saving it checks again that each ticked
  // menu would do exactly what the list said. It never merges the live menu into
  // the saved one, never goes through commit(), and saves exactly the old value
  // minus those menus, so Undo restores them.
  const TIDY_REASONS={order:'a changed order',name:'renamed rows',icon:'chosen icons',hidden:'turned-off rows',
    removed:'removed rows',submenu:'your submenus',separator:'your separators','menu-setting':'a menu option'};
  const TIDY_UNSURE={'not-opened':'Open this menu once in every Zen window, then come back.',
    windows:'A Zen window could not be checked. Wait until every window has finished opening, then try again.',
    missing:'Some of its saved rows are not in the menu now: a mod may be off, or a row shows only in some places. Open the menu where those rows show, then come back.',
    differs:'It has looked different between openings or between windows, so Tidy can\'t say what a reset would do.',
    unclear:'Its rows could not be told apart reliably.'};
  // The menus the user ticked, with the effect they saw when they ticked them.
  const tidyTicks=new Map();
  const tidyEffect=menu=>`${menu.verdict}|${menu.moves.join('\u0000')}`;
  function tidyPlan() {
    const saved=store.read();
    const all=registry.getAllScans?.();
    const complete=Boolean(all&&all.complete===true&&Array.isArray(all.windows));
    const windows=(Array.isArray(all?.windows)?all.windows:[])
      .map(win=>({inventory:Array.isArray(win?.inventory)?win.inventory:[],opened:Array.isArray(win?.opened)?win.opened:[]}));
    const labels=new Map(ROOTS.map(root=>[root.id,root.label]));
    for(const win of windows)for(const root of win.inventory)if(root?.id&&root.label)labels.set(root.id,root.label);
    const menus=saved.error?[]:Object.entries(saved.state.roots).map(([id,root])=>{
      const perWindow=windows.map(win=>{
        const opened=win.opened.find(scan=>scan?.id===id),current=win.inventory.find(scan=>scan?.id===id);
        return {openings:Array.isArray(opened?.scans)?opened.scans:[],overflow:Boolean(opened?.overflow),current:Array.isArray(current?.items)?current.items:null};
      });
      const judgement=judgeSavedMenu(root,perWindow,{complete});
      const names=new Map();
      for(const win of perWindow)for(const items of [...win.openings,win.current||[]])for(const item of items)if(item?.key&&!names.has(item.key))names.set(item.key,item.label||item.key);
      return {id,label:labels.get(id)||id,...judgement,moveNames:judgement.moves.map(key=>names.get(key)||key)};
    });
    return {raw:saved.raw,error:saved.error,menus};
  }
  const tidyMoves=menu=>{
    const shown=menu.moveNames.slice(0,6),more=menu.moveNames.length-shown.length;
    return menu.moveNames.length?`These rows leave the bottom for their own place: ${shown.join(', ')}${more>0?`, and ${more} more`:''}.`:'Nothing moves now. Rows added later will appear in their own place.';
  };
  const tidyNow=menu=>!menu?'it is no longer saved.':menu.verdict==='candidate'?tidyMoves(menu):
    menu.verdict==='keep'?`it is now left as it is (${menu.reasons.map(reason=>TIDY_REASONS[reason]||reason).join(', ')}).`:
    `it is now left as it is: ${menu.reasons.map(reason=>TIDY_UNSURE[reason]||reason).join(' ')}`;
  function renderTidy(panel) {
    const plan=tidyPlan(),add=(...nodes)=>panel.append(...nodes),list=(items,heading,help)=>{
      if(!items.length)return;add(node('h4',heading,{class:'cme-tidy-heading'}));if(help)add(node('p',help,{class:'cme-help'}));
      const group=node('ul',null,{class:'cme-tidy-list'});for(const item of items)group.append(item);add(group);
    };
    if(plan.error){add(node('p','Saved settings could not be read, so nothing can be tidied.',{class:'cme-help'}));focusPopover();return;}
    const offered=plan.menus.filter(menu=>menu.verdict==='candidate'),kept=plan.menus.filter(menu=>menu.verdict==='keep'),unsure=plan.menus.filter(menu=>menu.verdict==='unsure');
    add(node('p','Older versions saved whole menus, even ones you never changed. A saved menu stays as it was: rows that Zen or your mods add later land at its bottom. Resetting a menu you never changed lets it follow Zen again.',{class:'cme-help'}));
    if(!plan.menus.length){add(node('p','No menu is saved, so there is nothing to tidy.',{class:'cme-tidy-empty'}));focusPopover();return;}
    // A tick survives a redraw only while the menu would still do what it did when ticked.
    for(const [id,effect] of tidyTicks){const menu=offered.find(entry=>entry.id===id);if(!menu||tidyEffect(menu)!==effect)tidyTicks.delete(id);}
    const boxes=[];
    list(offered.map(menu=>{
      const row=node('li'),box=node('input',null,{type:'checkbox','data-cme-tidy-menu':menu.id});
      box.checked=tidyTicks.get(menu.id)===tidyEffect(menu);boxes.push(box);
      box.addEventListener('change',()=>{if(box.checked)tidyTicks.set(menu.id,tidyEffect(menu));else tidyTicks.delete(menu.id);});
      const title=node('label',menu.label);title.prepend(box);
      row.append(title,node('p',tidyMoves(menu),{class:'cme-help'}));
      return row;
    }),'Reset only if you never moved their rows','No other changes of yours were found, and each saved order matches the menu\'s own order today. Tidy can\'t tell whether you chose that order, so it ticks nothing. Tick a menu only if you never moved its rows.');
    list(kept.map(menu=>node('li',`${menu.label}: ${menu.reasons.map(reason=>TIDY_REASONS[reason]||reason).join(', ')}.`)),'Left as they are: they have your changes','If you never made a change listed here, choose that menu above and use Menu Options, Reset This Menu.');
    list(unsure.map(menu=>node('li',`${menu.label}: ${menu.reasons.map(reason=>TIDY_UNSURE[reason]||reason).join(' ')}`)),'Left as they are: not sure');
    const footer=node('div',null,{class:'cme-popover-footer'});
    const confirm=button('',()=>{
      const chosen=offered.filter(menu=>tidyTicks.get(menu.id)===tidyEffect(menu));if(!chosen.length)return;
      // Check again: the saved value must be the one listed, and each ticked menu
      // must still do exactly what the list said, in every window.
      const now=tidyPlan();
      if(now.raw!==plan.raw||now.error){refresh(true);announce('Settings changed. Open Tidy Saved Menus again.');return;}
      const changed=chosen.filter(menu=>{const current=now.menus.find(entry=>entry.id===menu.id);return !current||tidyEffect(current)!==tidyEffect(menu);});
      if(changed.length){
        for(const menu of changed)tidyTicks.delete(menu.id);
        closePopover(false);openTopPanel('tidy');
        announce(`Nothing was reset. ${changed.map(menu=>`${menu.label} changed while this list was open: ${tidyNow(now.menus.find(entry=>entry.id===menu.id))}`).join(' ')} Check the list again.`);
        return;
      }
      try{
        const ids=chosen.map(menu=>menu.id);
        store.save(withoutMenus(store.read().state,ids),plan.raw);
        for(const id of ids)tidyTicks.delete(id);
        refresh(true);announce(`${ids.length===1?'1 menu':`${ids.length} menus`} reset. Undo puts ${ids.length===1?'it':'them'} back.`);
        element.querySelector('[data-cme-undo]')?.focus();
      }catch(error){refresh(true);announce(error.message||'Could not tidy the saved menus.');}
    },{'data-cme-tidy-confirm':''});
    const label=()=>{const count=boxes.filter(box=>box.checked).length;confirm.textContent=count===1?'Reset 1 Menu':`Reset ${count} Menus`;confirm.disabled=!count;};
    for(const box of boxes)box.addEventListener('change',label);label();
    if(!offered.length)confirm.hidden=true;
    footer.append(confirm,button(offered.length?'Cancel':'Close',()=>closePopover(),{'data-cme-tidy-cancel':''}));
    add(node('p','Your appearance settings and other menus stay as they are.',{class:'cme-help'}),footer);
    focusPopover();
  }

  function render() {
    // Rebuilding the list can remove a rename field without a blur event.
    if(statusMessage===renameHint)announce('');
    // Every change redraws the list; keep the same menu at the same scroll position.
    const keepScroll=tree&&renderedRoot===currentRoot?tree.scrollTop:null;
    element.replaceChildren();
    if(readError){element.append(node('p','Saved settings could not be read. Your original data is preserved.',{class:'cme-error'}),button('Reset Saved Settings',()=>{try{store.resetInvalid(expectedRaw);refresh();announce('Saved settings reset.');}catch(error){announce(error.message);}},{'data-cme-reset-invalid':''}));}
    const toolbar=node('div',null,{class:'cme-toolbar','aria-label':'Menu editor controls',role:'group'});element.append(toolbar);
    const menuChoice=node('select',null,{'aria-label':'Menu','data-cme-menu':'','data-focus':'menu'});
    for(const root of inventory)menuChoice.append(node('option',root.label,{value:root.id}));menuChoice.value=currentRoot;
    menuChoice.addEventListener('change',()=>{currentRoot=menuChoice.value;selected=null;query='';findOpen=false;matchIndex=0;refresh(true);});toolbar.append(menuChoice);
    for(const [id,title] of [['add','Add'],['appearance','Appearance'],['find','⌕'],['options','Menu Options']]){
      const control=button(title,()=>{
        if(id==='find'){findOpen=!findOpen;const bar=element.querySelector('.cme-find');bar.hidden=!findOpen;control.setAttribute('aria-expanded',String(findOpen));if(findOpen)bar.querySelector('input').focus();else{query='';bar.querySelector('input').value='';applyFind(false);}return;}
        openTopPanel(id);
      },{'data-cme-toolbar':id,'data-focus':`toolbar:${id}`,'aria-label':id==='find'?'Find a Row':id==='options'?'Menu Options':title,'aria-expanded':String(id==='find'&&findOpen)});
      if(id!=='find')control.setAttribute('aria-haspopup','dialog');toolbar.append(control);
    }
    const findbar=node('div',null,{class:'cme-find'}),find=node('input',null,{type:'search',placeholder:'Find in this menu','aria-label':'Find in this menu','data-cme-find':'','data-focus':'find'});find.value=query;
    find.addEventListener('input',()=>{query=find.value;matchIndex=0;applyFind();});findbar.hidden=!findOpen;
    find.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();element.querySelector('[data-cme-toolbar="find"]').click();element.querySelector('[data-cme-toolbar="find"]').focus();}if(event.key==='Enter'){event.preventDefault();matchIndex+=event.shiftKey?-1:1;applyFind();}});
    findbar.append(find,button('↑',()=>{matchIndex--;applyFind();},{'aria-label':'Previous match'}),button('↓',()=>{matchIndex++;applyFind();},{'aria-label':'Next match'}),node('span','',{'data-cme-find-count':'','aria-live':'polite'}));element.append(findbar);
    tree=node('div',null,{class:'cme-tree','data-cme-tree':'','aria-label':'Editable menu items'});
    tree.addEventListener('dragover',event=>{
      if(!dragged)return;const bounds=tree.getBoundingClientRect(),direction=event.clientY<bounds.top+32?-1:event.clientY>bounds.bottom-32?1:0;
      if(direction===scrollDirection)return;stopScroll();scrollDirection=direction;if(direction)autoscroll=window.setInterval(()=>{tree.scrollTop+=direction*12;},40);
    },true); // Insertion targets stop bubbling after accepting their drop.
    tree.addEventListener('dragleave',event=>{if(!tree.contains(event.relatedTarget))stopScroll();});tree.addEventListener('drop',stopScroll);
    element.append(tree);renderRows();renderedRoot=currentRoot;
    if(!inventory.length)tree.append(node('p','Right-click this menu once in Zen, then come back.',{class:'cme-help'}));
    const footer=node('div',null,{class:'cme-footer'});const undo=button('Undo',()=>{try{const undone=store.undo()!==false;refresh(true);announce(undone?'Last change undone.':'Nothing to undo.');}catch(error){announce(error.message || 'Could not undo.');}},{'data-cme-undo':'','data-focus':'undo'});
    // Undo goes back one step; it is greyed out when there is nothing to undo.
    if(typeof store.canUndo==='function'&&!store.canUndo()){undo.disabled=true;undo.title='Nothing to undo';}
    footer.append(undo,node('span','Drag to move · Click a name or icon to edit',{class:'cme-help'}));element.append(footer);
    status.textContent=statusMessage;element.append(status);updateExpanded();applyFind(false);
    // Everything but the reset button waits for it. It is found by its marker, not
    // its label (0.2.13's Title Case rename had disabled the button too).
    if(readError)element.querySelectorAll('input,select,button').forEach(control=>{if(!control.hasAttribute('data-cme-reset-invalid'))control.disabled=true;});
    fitSymbols();
    // Restore only now: rows inside collapsed submenus are hidden above, and
    // restoring while they still took up room made the list slide (0.2.6).
    if(keepScroll!==null)tree.scrollTop=keepScroll;
  }
  function refresh(force = false) {
    if(destroyed)return;
    const focus=capturedFocus(), saved=store.read();
    const nextInventory=registry.getInventory() || [],fingerprint=JSON.stringify(nextInventory);
    if(force!==true && view && saved.raw===expectedRaw && saved.error===readError){
      if(fingerprint===inventoryFingerprint){inventoryDeferred=false;return;}
      const edits=editedKeys();
      if(popover&&(!popover.key||sameIdentity(popover.key,nextInventory))){inventoryDeferred=true;return;}
      if(edits.length && edits.every(key=>sameIdentity(key,nextInventory))){inventoryDeferred=true;return;}
    }
    expectedRaw=saved.raw;readError=saved.error;inventory=nextInventory;inventoryFingerprint=fingerprint;inventoryDeferred=false;
    let next=saved.state || createState();
    for(const root of inventory)next=mergeInventory(next,root.id,root.items);
    view=next;if(!inventory.some(root=>root.id===currentRoot))currentRoot=inventory[0]?.id || '';
    revision++;cancelDraft();closePopover(false);clearDrag();render();restoreFocus(focus);
  }
  // Sine invokes reset while closing/rebuilding. It is a draft lifecycle operation.
  function reset() { cancelDraft();closePopover(false);announce('');clearDrag();query='';findOpen=false;matchIndex=0;selected=null;expanded.clear();refresh(true); }
  const unsubscribeStore=store.subscribe(refresh),unsubscribeInventory=registry.subscribe(refresh);
  refresh();
  return {element,refresh,reset,destroy(){if(destroyed)return;destroyed=true;cancelDraft();closePopover(false);clearDrag();symbolResize?.disconnect();if(deferredRefresh!==null)window.clearTimeout(deferredRefresh);document.removeEventListener('pointerdown',outsidePointer,true);document.removeEventListener('keydown',popupKey,true);window.removeEventListener('resize',positionPopover);document.removeEventListener('scroll',positionPopover,true);unsubscribeStore?.();unsubscribeInventory?.();element.remove();}};
}

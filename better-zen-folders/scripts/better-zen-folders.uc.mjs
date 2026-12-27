// Better Zen Folders 0.3.57
// Sticky tabs and folders, folder colours, a + button for new tabs in a folder,
// grouped folder previews, drop places at nested folder ends and separate URL pins.
// Design notes and tests: development/better-zen-folders/ in the Zen-Mods repository.
/** Zen 1.22.2b routes cross-host URL-bar loads in every pinned tab to a new tab.
 * Keep ordinary navigation in the selected regular-folder tab or top-level pin
 * without changing the native preference or any prototype. */
export class FolderNavigationManager {
  constructor(host) {
    this.host = host;
    this.ui = null;
    this.originalDescriptor = null;
    this.wrapper = null;
    this.signal = null;
    this.onAbort = () => this.destroy();
  }

  start(signal) {
    if (this.wrapper || signal?.aborted) return;
    const ui = this.host.gZenUIManager;
    const original = ui?.getOpenUILinkWhere;
    if (typeof original !== "function") return;
    const originalDescriptor = Object.getOwnPropertyDescriptor(ui, "getOpenUILinkWhere");
    const manager = this;
    const wrapper = function (...args) {
      // Preserve the native receiver, all arguments, result and thrown errors
      // before considering this one current-tab exception.
      const destination = Reflect.apply(original, this, args);
      if (manager.wrapper !== wrapper || this !== ui
          || args[2] !== "current" || destination !== "tab") return destination;
      try {
        return manager.isOrdinaryFolderNavigation(args[1]) ? "current" : destination;
      } catch {
        return destination;
      }
    };
    ui.getOpenUILinkWhere = wrapper;
    this.ui = ui;
    this.originalDescriptor = originalDescriptor;
    this.wrapper = wrapper;
    this.signal = signal;
    signal?.addEventListener("abort", this.onAbort, { once: true });
  }

  isOrdinaryFolderNavigation(browser) {
    const { gBrowser, gURLBar } = this.host;
    if (gURLBar?.focused !== true || gURLBar.hasAttribute("zen-newtab")
        || this.ui._urlbarOwner != null || browser !== gBrowser?.selectedBrowser) return false;
    const tab = gBrowser.getTabForBrowser(browser);
    if (!tab || tab !== gBrowser.selectedTab || tab.linkedBrowser !== browser
        || tab.pinned !== true || tab.isConnected !== true || tab.closing
        || tab.hasAttribute("zen-essential") || tab.hasAttribute("zen-empty-tab")) return false;
    // A split member's native group may be the workspace pins wrapper. Its
    // nearest actual folder still identifies membership without changing splits.
    const folder = tab.closest?.("zen-folder") ?? tab.group;
    if (folder?.isZenFolder === true) return !folder.isLiveFolder && folder.isConnected === true;
    // A root pin's group can be the collapsed workspace-pins wrapper. Require
    // direct native-section membership so unrelated groups/splits stay native.
    return tab.parentElement?.matches?.(".zen-workspace-pinned-tabs-section") === true;
  }

  destroy() {
    this.signal?.removeEventListener("abort", this.onAbort);
    if (this.ui && Object.getOwnPropertyDescriptor(this.ui, "getOpenUILinkWhere")?.value === this.wrapper) {
      if (this.originalDescriptor) {
        Object.defineProperty(this.ui, "getOpenUILinkWhere", this.originalDescriptor);
      } else {
        delete this.ui.getOpenUILinkWhere;
      }
    }
    this.ui = this.originalDescriptor = this.wrapper = this.signal = null;
  }
}

// BrowserDOMWindow initially creates window.open tabs with skipLoad=true; the
// navigation is handed off after addTab returns. That is a live creation, not
// SessionStore restoration, only when native window info identifies this opener.
function hasLiveWindowOpener(options) {
  const context = options.openerBrowser?.browsingContext;
  return Boolean(context && options.openWindowInfo?.parent?.top === context);
}

// Performance boundary for every tab-strip MutationObserver. Gecko replaces the
// text node of a tab label on each title change (and Fluent/sound/throbber text
// does the same), so a subtree childList observer sees a constant stream of
// text-only records with hundreds of tabs. No structural reconciler reads text:
// those records, and additions of this mod's own decorations, cannot change a
// reconcile result. Element removals always count, even of owned decorations,
// because another writer may have removed them. Anything unrecognised (empty
// batches, test fakes, attribute records) stays conservative and counts.
const NON_ELEMENT_NODE_TYPES = new Set([3, 4, 7, 8]); // text, CDATA, PI, comment
function isOwnedTabStripDecoration(node) {
  if (node?.getAttribute?.("data-better-zen-folders-owned") === "true") return true;
  const className = node?.getAttribute?.("class");
  return typeof className === "string" && /(?:^|\s)better-zen-folders-/.test(className);
}
export function isRelevantTabStripMutation(records, {ignoreOwnedAdditions = true} = {}) {
  if (!records || typeof records.length !== "number" || records.length === 0) return true;
  for (const record of Array.from(records)) {
    if (record?.type !== "childList") return true;
    for (const node of record.addedNodes ?? []) {
      if (NON_ELEMENT_NODE_TYPES.has(node?.nodeType)) continue;
      if (ignoreOwnedAdditions && isOwnedTabStripDecoration(node)) continue;
      return true;
    }
    for (const node of record.removedNodes ?? []) {
      if (!NON_ELEMENT_NODE_TYPES.has(node?.nodeType)) return true;
    }
  }
  return false;
}

// Attribute writes that leave the value unchanged still queue MutationObserver
// records (Gecko's AttributeSetToCurrentValue) for Zen's and this mod's
// observers. Projection code writes the same values on every pass.
function setAttributeIfChanged(node, name, value) {
  const text = String(value);
  if (node?.getAttribute?.(name) !== text) node?.setAttribute?.(name, text);
}
function setStylePropertyIfChanged(style, name, value) {
  if (style?.getPropertyValue?.(name) !== value || style?.getPropertyPriority?.(name)) style?.setProperty?.(name, value);
}

/** Ignore attempts to open this closed folder during one synchronous native call. */
function keepFolderClosed(folder, operation) {
  if (Object.hasOwn(folder,'collapsed')) return operation();
  Object.defineProperty(folder,'collapsed',{configurable:true,get:() => true,set() {}});
  try { return operation(); } finally { delete folder.collapsed; }
}

/** Firefox opens links to another site from an "app tab" (any pinned tab) in a new tab. */
function setLinksLeavePage(tab, value) {
  const context = tab.linkedBrowser?.browsingContext;
  if (context) context.isAppTab = value;
}

/** Related creations inherit a real opener's immediate folder. Supply native
 * insertion options before TabOpen instead of relocating an arbitrary new tab.
 * Glance stays transient until its native full-open move identifies both tabs. */
export class RelatedFolderTabsManager {
  constructor(host, visibility = null) {
    this.host = host;this.visibility = visibility;this.active = false;this.owned = [];
    this.openingGlance = 0;this.expandingGlance = null;this.freshGlances = new WeakSet();
    this.creatingRelated = null;
    this.folderCreationRequest = null;this.creatingFolderTab = null;
    this.onAbort = () => this.destroy();
  }
  wrap(owner, name, route) {
    const original = owner?.[name];
    if (typeof original !== 'function') return;
    const descriptor = Object.getOwnPropertyDescriptor(owner,name), manager = this;
    const wrapper = function(...args) {
      const native = replacement => Reflect.apply(original,this,replacement ?? args);
      return manager.active && this === owner ? route(args,native) : native();
    };
    Object.defineProperty(owner,name,{value:wrapper,writable:true,configurable:true,enumerable:descriptor?.enumerable??true});
    this.owned.push({owner,name,descriptor,wrapper});
  }
  sourceFolder(source) {
    if (!source || source.localName !== 'tab' || source.isConnected !== true || source.closing
        || (source.ownerGlobal ?? source.ownerDocument?.defaultView) !== this.host
        || source.hasAttribute('zen-essential') || source.hasAttribute('zen-empty-tab') || source.splitview) return null;
    const folder = source.group;
    return isRegularFolder(folder) && folder.isConnected === true
      && (folder.ownerGlobal ?? folder.ownerDocument?.defaultView) === this.host ? folder : null;
  }
  armFolderCreation(request) {
    if (!this.active) return () => {};
    this.folderCreationRequest = request;
    return () => { if (this.folderCreationRequest === request) this.folderCreationRequest = null; };
  }
  start(signal) {
    if (this.active || signal?.aborted) return;
    this.active = true;this.signal = signal;signal?.addEventListener('abort',this.onAbort,{once:true});
    const browser = this.host.gBrowser, glance = this.host.gZenGlanceManager;
    const folderLoad = (where, matches, native, replacement) => {
      const request = this.folderCreationRequest;
      if (!request?.isCurrent() || !['tab','tabshifted'].includes(where)) return native();
      // Scope the destination to the confirmed URL-bar load, never to every
      // TabOpen while its dialogue is waiting. Clear it across native addTab
      // callbacks so reentrant work cannot borrow this one-use capability.
      const previous = this.creatingFolderTab;
      const scope = {request,matches,claimed:false,created:null};
      this.creatingFolderTab = scope;
      try {
        const value = native(replacement);
        if (scope.created && this.active && this.folderCreationRequest === request) {
          request.onCreated(scope.created);
        }
        return value;
      } finally { this.creatingFolderTab = previous; }
    };
    this.wrap(this.host,'openTrustedLinkIn',([url,where,params],native)=>
      params?.initiatedByURLBar === true ? folderLoad(where, value => value === url, native) : native());
    // Zen 1.25+ calls URILoadingHelper directly. The per-window controller
    // passes the same history options object to addTab for both an address and
    // a search. Match that exact load, even if another tab opens during focus.
    // If Zen no longer exposes this controller, retain the close-event fallback.
    try {
      this.wrap(this.host.gURLBar?.parentController,'loadURL',([load,...rest],native)=>{
        if (!this.folderCreationRequest || !load?.params) return native();
        // Paste and Go has no selected result and can omit history options.
        // Give only that folder load its own identity, leaving the caller's
        // params and all ordinary new-tab loads untouched.
        const history = load.params.globalHistoryOptions ?? {};
        if (typeof history !== 'object') return native();
        const params = load.params.globalHistoryOptions === history ? load.params
          : {...load.params, globalHistoryOptions:history};
        return folderLoad(load.where, (_url, options) =>
          params.initiatedByURLBar === true && options.globalHistoryOptions === history,
          native, params === load.params ? undefined : [{...load,params},...rest]);
      });
    } catch {}
    this.wrap(this.host.gZenWorkspaces,'fixTabInsertLocation',([tab],native)=>{
      // Zen 1.23.2b otherwise takes a correctly inserted structural pin back
      // out of its folder before TabOpen. Exempt only our synchronous creation.
      if (this.creatingRelated && tab?.group === this.creatingRelated) return;
      return native();
    });
    this.wrap(glance,'openGlance',([,page],native)=>{
      this.openingGlance++;
      try { return native(); } finally {
        this.openingGlance--;
        // openTab pinned this page before Zen made it a Glance. Firefox sends
        // links to other sites from a pinned page to a new tab, so an ordinary
        // click in the Glance would leave it. Zen's own Glances aren't pinned.
        if (page?.pinned && page.hasAttribute('zen-glance-tab')) setLinksLeavePage(page,false);
      }
    });
    this.wrap(glance,'fullyOpenGlance',([options],native)=>{
      const previous = this.expandingGlance, promotion = {};
      this.expandingGlance = promotion;
      let result;
      try { result = native(); } finally { this.expandingGlance = previous; }
      // Glance is already selected. Zen moves it while the row is still
      // hidden, then animates its margin. Wait for the full scroll range.
      const {tab,folder} = promotion;
      if (tab?.pinned) setLinksLeavePage(tab,true);
      if (tab && !options?.forSplit) {
        Promise.resolve(result).then(() => {
          if (this.active && browser.selectedTab === tab && tab.isConnected && !tab.closing
              && !tab.hasAttribute('zen-glance-tab') && this.sourceFolder(tab) === folder) {
            tab.scrollIntoView?.({block:'nearest',inline:'nearest',behavior:'instant'});
          }
        }).catch(() => {});
      }
      return result;
    });
    this.wrap(glance,'getTabOrGlanceParent',([tab],native)=>this.pinningGlance === tab ? tab : native());
    this.wrap(browser,'addTab',(args,native)=>{
      const previous = this.creatingRelated, scope = this.creatingFolderTab;
      this.creatingRelated = null;this.creatingFolderTab = null;
      try { return this.openTab(args,native,scope); }
      finally { this.creatingRelated = previous;this.creatingFolderTab = scope; }
    });
    this.wrap(browser,'moveTabAfter',([tab,source],native)=>{
      if (!this.expandingGlance || !tab?.hasAttribute?.('zen-glance-tab') || !this.sourceFolder(source)) return native();
      const place = () => {
        // Native pinTab normally redirects a preview to its parent. During
        // this one promotion, pin the preview itself, without mutating IDs.
        const previous = this.pinningGlance;this.pinningGlance = tab;
        try { browser.pinTab(tab); } finally { this.pinningGlance = previous; }
        return native();
      };
      const hooks = this.host.__betterZenFoldersFolderPins?.origins;
      const origin = this.freshGlances.has(tab) ? 'new' : 'move';
      const result = hooks?.active ? hooks.placeCreatedTab(tab,origin,place) : place();
      this.freshGlances.delete(tab);
      if (tab.group === source.group) Object.assign(this.expandingGlance,{tab,folder:source.group});
      return result;
    });
  }
  openTab([url,options = {}],native,scope = null) {
      const browser = this.host.gBrowser, glance = this.host.gZenGlanceManager;
      if (this.openingGlance || options?.glanceBubble === true) {
        const tab = native();if (tab) this.freshGlances.add(tab);return tab;
      }
      if (options.fromExternal || (options.skipLoad && !hasLiveWindowOpener(options))
          || options.createLazyBrowser || options.insertTab === false
          || options._forZenEmptyTab || options.essential) return native();
      let source = options.openerBrowser ? browser.getTabForBrowser(options.openerBrowser) : null;
      if (!options.openerBrowser) {
        const related = options.relatedToCurrent ?? Boolean(options.referrerInfo?.originalReferrer);
        source = related ? browser.selectedTab : null;
      }
      if (source?.hasAttribute?.('zen-glance-tab')) source = glance?.getTabOrGlanceParent?.(source);
      const explicit = scope && !scope.claimed && scope.matches(url,options) && scope.request.isCurrent();
      const folder = explicit ? scope.request.folder : this.sourceFolder(source);
      if (!folder || (options.tabGroup != null && options.tabGroup !== folder)) return native();
      // "pinned" is native section membership here, not a saved URL choice.
      // Existing FolderPinOriginHooks apply the new-folder-tab URL-pin default.
      this.creatingRelated = folder;
      if (explicit) scope.claimed = true;
      // Zen's opening animation starts with a negative bottom margin. In a
      // scrolling folder the selected row is revealed before the scroll range
      // grows, so the entire new tab can end up below the viewport. Keep the
      // native fade and scale but reserve the row's full height from the start.
      const strip = this.host.gZenVerticalTabsManager;
      const animate = !options.skipAnimation
        && typeof strip?._canAnimateItemOpen === 'function'
        && typeof strip?._startItemOpenAnimation === 'function';
      const create = () => native([url,{...options,pinned:true,tabGroup:folder,...(animate && {skipAnimation:true})}]);
      // Firefox opens a closed group when a tab is added to it (bug 1997096).
      // A link leaves it closed, and a tab opened in the background still
      // gets a row under it.
      const stayClosed = !explicit && folder.collapsed && folder.hasAttribute('has-active');
      const tab = stayClosed ? keepFolderClosed(folder,create) : create();
      if (tab?.group === folder) {
        if (stayClosed && !tab.selected) this.visibility?.showInClosedFolder(tab);
        if (explicit) scope.created = tab;
        if (animate) {
          try {
            if (strip._canAnimateItemOpen(tab)) strip._startItemOpenAnimation(tab,['0px','0px']);
          } catch { /* The tab is already open, even if Zen changed its animation. */ }
        }
      }
      return tab;
  }
  destroy() {
    this.active = false;this.signal?.removeEventListener('abort',this.onAbort);this.signal = null;
    for (const {owner,name,descriptor,wrapper} of this.owned.reverse()) {
      if (Object.getOwnPropertyDescriptor(owner,name)?.value !== wrapper) continue;
      if (descriptor) Object.defineProperty(owner,name,descriptor);else delete owner[name];
    }
    this.owned = [];this.freshGlances = new WeakSet();
    this.folderCreationRequest = null;this.creatingFolderTab = null;
  }
}

/** Keep Zen's searchable preview beside its direct header. Zen 1.22.2b's
 * count-based negative Y offset can become a positive gap at the screen edge.
 * popupshowing runs after the native anchor is set; moveToAnchor accepts that
 * showing state. No native method, search content, timer or prototype is replaced. */
export class FolderPreviewAnchorManager {
  constructor(host) {
    this.host = host;
    this.panel = null;
    this.signal = null;
    this.onPopupShowing = this.onPopupShowing.bind(this);
    this.onAbort = () => this.destroy();
  }
  start(signal) {
    if (this.panel || signal?.aborted) return;
    const panel = this.host.document?.getElementById?.("zen-folder-tabs-popup");
    if (!panel || typeof panel.moveToAnchor !== "function") return;
    this.panel = panel;
    this.signal = signal;
    panel.addEventListener("popupshowing", this.onPopupShowing);
    signal?.addEventListener("abort", this.onAbort, { once: true });
  }
  onPopupShowing(event) {
    const panel = this.panel;
    if (!panel || event.target !== panel || event.defaultPrevented) return;
    try {
      const header = panel.anchorNode;
      const folder = header?.parentElement;
      if (!header?.isConnected || folder?.isZenFolder !== true || !folder.collapsed
        || !header.matches?.(".tab-group-label-container")
        || folder.querySelector?.(":scope > .tab-group-label-container") !== header
        || !this.host.gBrowser?.tabContainer?.contains?.(header)
        || header.closest?.('[data-bzf-visibility="hidden"]')) return;
      const rect = header.getBoundingClientRect();
      const style = this.host.getComputedStyle(header);
      if (rect.width <= 0 || rect.height <= 0
        || style.visibility === "hidden" || style.visibility === "collapse") return;
      const right = this.host.gZenVerticalTabsManager?._prefsRightSide === true;
      panel.moveToAnchor(header, right ? "topleft topright" : "topright topleft",
        right ? -10 : 10, 0, false);
    } catch (error) {
      this.host.console?.error?.("Better Zen Folders: preview header positioning", error);
    }
  }
  destroy() {
    this.panel?.removeEventListener("popupshowing", this.onPopupShowing);
    this.signal?.removeEventListener("abort", this.onAbort);
    this.panel = null;
    this.signal = null;
  }
}

/** Organise native preview rows without replacing their tab-activation handlers.
 * Headings and their expansion are transient popup state, never folder state. */
export class FolderPreviewHierarchyManager {
  constructor(host, preferences, state = {}) {
    this.host = host;
    this.preferences = preferences;
    this.state = state;
    this.session = null;
    this.onShow = event => {
      if (event.target !== this.panel) return;
      this.clear();
      try { this.open(); }
      catch (error) { this.clear(); this.host.console?.error?.('Better Zen Folders: preview grouping', error); }
    };
    this.onHide = event => { if (event.target === this.panel) this.clear(); };
    this.onInput = event => {
      if (!this.session || event.target !== this.session.search) return;
      // Native search assumes every direct child is a tab. Do not let it reveal
      // excluded descendants or count a heading as a search hit.
      event.stopImmediatePropagation();
      this.render();
    };
    this.onKey = event => this.key(event);
    this.onHover = event => {
      const s = this.session;
      const entry = s?.entries.find(entry => entry.row === event.target);
      if (!entry || entry.row.hidden) return;
      this.select(entry.row);
      // Keep keyboard focus aligned with pointer selection once navigating rows,
      // but never steal focus from someone typing in the search field.
      if (s.list.contains(this.host.document.activeElement)) entry.row.focus({preventScroll:true});
    };
    this.onClick = event => {
      const s = this.session;
      const entry = s?.entries.find(entry => entry.row.contains(event.target));
      if (!entry) return;
      const item = entry.tab ?? entry.folder;
      if (!s.root.isConnected || !s.root.contains(item) || entry.row.hidden) {
        event.preventDefault(); event.stopImmediatePropagation();
        this.panel.hidePopup?.();
      }
    };
    this.onAbort = () => this.destroy();
    this.statusEvents = ['BetterZenFolderStickyChanged','BetterZenFoldersUrlPinChanged','SSTabRestored'];
    this.onStatus = event => {
      const entry = this.session?.byItem.get(event.target);
      if (entry) this.decorateStatus(entry);
    };
  }
  start(signal) {
    if (this.panel || signal?.aborted) return;
    const panel = this.host.document?.getElementById?.('zen-folder-tabs-popup');
    if (!panel) return;
    this.panel = panel;
    this.signal = signal;
    const native = this.host.gZenFolders;
    if (typeof native?.openTabsPopup === 'function') {
      const original = native.openTabsPopup, descriptor = Object.getOwnPropertyDescriptor(native, 'openTabsPopup');
      const manager = this;
      const wrapper = function(event, ...args) {
        const root = event?.target?.parentElement;
        if (this !== native || !root?.isZenFolder || !root.collapsed) return original.call(this,event,...args);
        return manager.withPreviewEligibility(root, () => original.call(this,event,...args));
      };
      native.openTabsPopup = wrapper;
      this.nativeOpen = {native, descriptor, wrapper};
    }
    panel.addEventListener('popupshowing', this.onShow);
    panel.addEventListener('popuphidden', this.onHide);
    panel.addEventListener('input', this.onInput, true);
    panel.addEventListener('click', this.onClick, true);
    panel.addEventListener('mouseenter', this.onHover, true);
    this.host.document.addEventListener('keydown', this.onKey, true);
    for (const type of this.statusEvents) {
      this.host.addEventListener?.(type,this.onStatus);
    }
    this.unsubscribe = this.preferences?.subscribe?.('previewSubfolders', () => {
      if (!this.session) return;
      this.session.collapsed.clear();
      for (const entry of this.session.entries) {
        if (entry.folder && this.startsCollapsed(entry.depth)) this.session.collapsed.add(entry.folder);
      }
      this.render();
    });
    signal?.addEventListener('abort', this.onAbort, {once:true});
  }
  mode() { return this.preferences?.get?.('previewSubfolders') ?? 'expanded'; }
  startsCollapsed(depth) { return this.mode() === 'collapsed' || (this.mode() === 'children' && depth > 0); }
  withPreviewEligibility(root, open) {
    // Zen's activeTabs can retain formerly exposed tabs after our projection
    // hides them. Use actual projected visibility only for this synchronous
    // native preview build. Never clear native active flags/indentation or the
    // remembered active array merely to populate a popup.
    if (!root.activeTabs?.some(tab => tab.closest?.('[data-bzf-visibility="hidden"]'))) return open();
    const own = Object.getOwnPropertyDescriptor(root, 'activeTabs');
    if (own?.configurable === false || !Object.isExtensible(root)) return open();
    let owner = root, descriptor;
    while (owner && !(descriptor = Object.getOwnPropertyDescriptor(owner,'activeTabs'))) owner = Object.getPrototypeOf(owner);
    if (!descriptor) return open();
    let value = descriptor.value;
    const get = () => (descriptor.get ? descriptor.get.call(root) : value)
      .filter(tab => !tab.closest?.('[data-bzf-visibility="hidden"]'));
    const set = descriptor.set ? next => descriptor.set.call(root,next)
      : descriptor.writable ? next => {value=next;} : undefined;
    Object.defineProperty(root,'activeTabs',{configurable:true,enumerable:descriptor.enumerable,get,set});
    try { return open(); }
    finally {
      if (Object.getOwnPropertyDescriptor(root,'activeTabs')?.get === get) {
        if (own) Object.defineProperty(root,'activeTabs', 'value' in own ? {...own,value} : own);
        else delete root.activeTabs;
      }
    }
  }
  open() {
    const header = this.panel.anchorNode, root = header?.parentElement;
    if (!root?.isZenFolder || !root.collapsed || !header.isConnected
      || !header.matches?.('.tab-group-label-container')
      || !this.host.gBrowser?.tabContainer?.contains?.(root)) return;
    const list = this.panel.querySelector('#zen-folder-tabs-list');
    const search = this.panel.querySelector('#zen-folder-tabs-list-search');
    if (!list || !search) return;
    const rows = Array.from(list.children);
    // popupshowing may arrive after the synchronous native build wrapper has
    // restored activeTabs. Apply the same visibility rule to grouping too.
    const active = new Set((root.activeTabs ?? []).filter(tab => !tab.closest?.('[data-bzf-visibility="hidden"]')));
    const tabs = Array.from(root.tabs ?? []).filter(tab => !active.has(tab)
      && !tab.hidden && !tab.hasAttribute('zen-empty-tab'));
    // Fail back to the native list if an upstream change or another writer has
    // altered row eligibility. Never guess the tab belonging to an action.
    if (!tabs.length || rows.length !== tabs.length
      || rows.some(row => !row.classList.contains('folders-tabs-list-item'))) return;
    const session = this.session = {root, header, list, search, rows, entries:[], byItem:new Map(), collapsed:new Set(), restore:[]};
    const rootColour = stickyMenuColor(root, this.host);
    const headings = new Map();
    for (let i = 0; i < tabs.length; i++) {
      const tab = tabs[i], path = [];
      if (!root.contains(tab)) throw new Error('preview tab left its folder');
      // Native tab.group can resolve to the Space's pins wrapper for split-view
      // members. Preview hierarchy follows physical containment, not that getter.
      for (let parent = tab.parentElement; parent && parent !== root; parent = parent.parentElement) {
        if (parent.isZenFolder) path.unshift(parent);
      }
      for (let depth = 0; depth < path.length; depth++) {
        const folder = path[depth];
        if (headings.has(folder)) continue;
        const button = this.host.document.createElementNS('http://www.w3.org/1999/xhtml', 'button');
        button.type = 'button';
        button.className = 'folders-tabs-list-item better-zen-folders-preview-folder';
        button.setAttribute('data-bzf-preview-folder', folder.id);
        button.setAttribute('data-bzf-preview-name', folder.name || folder.label || 'Folder');
        button.setAttribute('data-label', '');
        button.setAttribute('aria-label', folder.name || folder.label || 'Folder');
        const icon = this.host.document.createElementNS('http://www.w3.org/1999/xhtml', 'span');
        icon.className = 'menu-iconic-left'; icon.setAttribute('aria-hidden','true');
        const label = this.host.document.createElementNS('http://www.w3.org/1999/xhtml', 'span');
        label.className = 'better-zen-folders-preview-name'; label.textContent = folder.name || folder.label || 'Folder';
        label.setAttribute('dir', 'auto');
        const chevron = this.host.document.createElementNS('http://www.w3.org/1999/xhtml','span');
        chevron.className = 'better-zen-folders-preview-chevron'; chevron.setAttribute('aria-hidden','true');
        button.append(chevron, icon, label);
        list.appendChild(button);
        const colour = stickyMenuColor(folder, this.host);
        if (!snapshotLiveFolderMenuIcon(this.host, button, folder, '100')) {
          const image = this.host.document.createElementNS('http://www.w3.org/1999/xhtml','img');
          image.src = resolveFolderMenuIconSource(folder); image.alt = ''; icon.appendChild(image);
        }
        const entry = {row:button, folder, path:path.slice(0,depth), depth, colour};
        headings.set(folder,entry); session.entries.push(entry);
        if (this.startsCollapsed(depth)) session.collapsed.add(folder);
        button.addEventListener('click', () => {
          if (this.session !== session || !root.isConnected || !root.contains(folder)) return;
          // Search expands matched paths temporarily; clicking still records a
          // choice for after search is cleared without hiding a matching result.
          if (session.collapsed.has(folder)) session.collapsed.delete(folder);
          else session.collapsed.add(folder);
          this.render();
        });
        button.addEventListener('mouseenter', () => this.select(button));
      }
      const row = rows[i];
      session.restore.push({row, hidden:row.hidden, tabindex:row.getAttribute('tabindex'), role:row.getAttribute('role'), padding:row.style.getPropertyValue('--bzf-preview-depth'), colour:row.style.getPropertyValue('--bzf-preview-colour')});
      row.setAttribute('tabindex','0'); row.setAttribute('role','button');
      session.entries.push({row, tab, path, depth:path.length, colour:path.length ? headings.get(path.at(-1)).colour : rootColour});
    }
    for (const entry of session.entries) {
      session.byItem.set(entry.tab ?? entry.folder, entry);
      entry.row.style.setProperty('--bzf-preview-depth', String(entry.depth));
      if (entry.colour) entry.row.style.setProperty('--bzf-preview-colour',entry.colour);
      this.decorateStatus(entry);
    }
    list.replaceChildren(...session.entries.map(entry => entry.row));
    list.setAttribute('data-bzf-grouped-preview','true');
    list.scrollTop = 0;
    this.render();
  }
  decorateStatus(entry) {
    const row = entry.row, item = entry.tab ?? entry.folder;
    const content = entry.folder ? row.querySelector('.menu-iconic-left')
      : row.querySelector('.folders-tabs-list-item-content');
    if (!content) return;
    const sticky = this.state.isSticky?.(item) === true;
    const pinned = !!entry.tab && this.state.isUrlPinned?.(entry.tab) === true;
    for (const [kind,show,label] of [['sticky',sticky,'Sticky'],['pin',pinned,'URL pinned']]) {
      let mark = row.querySelector('.better-zen-folders-preview-'+kind);
      if (!show) { mark?.remove(); continue; }
      if (!mark) {
        mark = this.host.document.createElementNS('http://www.w3.org/1999/xhtml','span');
        mark.className = 'better-zen-folders-preview-status better-zen-folders-preview-'+kind;
        mark.setAttribute('role','img');mark.setAttribute('aria-label',label);mark.setAttribute('title',label);
        if (kind === 'pin') mark.style.setProperty('background-image',`url("${URL_PIN_IMAGE}")`);
        content.appendChild(mark);
      }
    }
  }
  render() {
    const s = this.session; if (!s) return;
    const focused = this.host.document.activeElement;
    let restoreFocus = false;
    const query = s.search.value.toLowerCase().trim(), hide = this.mode() === 'hide';
    const matches = s.entries.filter(entry => entry.tab && (!hide || !entry.path.length)
      && (!query || entry.row.getAttribute('data-label').includes(query)));
    const matched = new Set(matches), ancestors = new Set(matches.flatMap(entry => entry.path));
    for (const entry of s.entries) {
      const excluded = hide && (entry.folder || entry.path.length);
      const visible = !excluded && (query
        ? entry.folder ? ancestors.has(entry.folder) : matched.has(entry)
        : !entry.path.some(folder => s.collapsed.has(folder)));
      if (entry.row.hidden === visible) entry.row.hidden = !visible;
      if (!visible && entry.row.contains(focused)) restoreFocus = true;
      if (!visible) entry.row.removeAttribute('selected');
      if (entry.folder) setAttributeIfChanged(entry.row,'aria-expanded', String(query
        ? ancestors.has(entry.folder) : !s.collapsed.has(entry.folder)));
    }
    const noResults = this.panel.querySelector('#zen-folder-tabs-search-no-results');
    if (noResults) noResults.hidden = query ? matches.length > 0 : s.entries.some(entry => !entry.row.hidden);
    if (restoreFocus) s.search.focus();
  }
  select(row) {
    for (const entry of this.session?.entries ?? []) entry.row.removeAttribute('selected');
    row?.setAttribute('selected','true');
  }
  key(event) {
    const s = this.session;
    if (!s || !this.panel.contains(event.target) || event.ctrlKey || event.altKey || event.metaKey) return;
    // While filtering, headings show the path to each hit. Navigate the hits.
    const filtering = !!s.search.value.trim();
    const rows = s.entries.filter(entry => !entry.row.hidden && (!filtering || entry.tab)).map(entry => entry.row);
    const current = rows.find(row => row.contains(event.target)) ?? rows.find(row => row.hasAttribute('selected'));
    const inSearch = event.target === s.search;
    let target = null, handled = true;
    if (['ArrowDown','ArrowUp'].includes(event.key)) {
      const index = rows.indexOf(current), step = event.key === 'ArrowDown' ? 1 : -1;
      target = index < 0 ? (step > 0 ? rows[0] : rows.at(-1)) : rows[(index + step + rows.length) % rows.length];
    } else if (event.key === 'Tab') {
      const stops = [s.search,...rows], index = stops.indexOf(inSearch ? s.search : current);
      target = stops[index + (event.shiftKey ? -1 : 1)];
      if (!target) { this.panel.hidePopup?.(); s.header.focus?.(); }
    } else if (!inSearch && ['Home','End'].includes(event.key)) {
      target = event.key === 'Home' ? rows[0] : rows.at(-1);
    } else if (event.key === 'Enter' || (!inSearch && event.key === ' ')) {
      current?.click();
    } else if (!inSearch && ['ArrowLeft','ArrowRight'].includes(event.key)) {
      const entry = s.entries.find(entry => entry.row === current && entry.folder);
      if (entry && !s.search.value) {
        const close = (event.key === 'ArrowLeft') !== (this.host.getComputedStyle(this.panel).direction === 'rtl');
        if (close) s.collapsed.add(entry.folder); else s.collapsed.delete(entry.folder);
        this.render();
      }
    } else handled = false;
    if (!handled) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (target) { this.select(target === s.search ? null : target); target.focus(); target.scrollIntoView?.({block:'nearest'}); }
  }
  clear() {
    const s = this.session; if (!s) return;
    this.session = null;
    for (const entry of s.entries) if (entry.folder) entry.row.remove();
    for (const saved of s.restore) {
      saved.row.hidden = saved.hidden;
      for (const name of ['tabindex','role']) {
        if (saved[name] === null) saved.row.removeAttribute(name); else saved.row.setAttribute(name,saved[name]);
      }
      if (saved.padding) saved.row.style.setProperty('--bzf-preview-depth',saved.padding);
      else saved.row.style.removeProperty('--bzf-preview-depth');
      if (saved.colour) saved.row.style.setProperty('--bzf-preview-colour',saved.colour);
      else saved.row.style.removeProperty('--bzf-preview-colour');
      for (const mark of saved.row.querySelectorAll('.better-zen-folders-preview-status')) mark.remove();
    }
    // Native population may already have replaced the list for a new opening.
    if (s.rows.some(row => row.parentElement === s.list)) s.list.replaceChildren(...s.rows);
    s.list.removeAttribute('data-bzf-grouped-preview');
  }
  destroy() {
    // Let Zen clear its query and per-opening handlers before restoring rows.
    if (this.session) this.panel?.hidePopup?.();
    this.clear();
    this.panel?.removeEventListener('popupshowing',this.onShow);
    this.panel?.removeEventListener('popuphidden',this.onHide);
    this.panel?.removeEventListener('input',this.onInput,true);
    this.panel?.removeEventListener('click',this.onClick,true);
    this.panel?.removeEventListener('mouseenter',this.onHover,true);
    if (this.panel) this.host.document.removeEventListener('keydown',this.onKey,true);
    for (const type of this.statusEvents) {
      this.host.removeEventListener?.(type,this.onStatus);
    }
    const hook = this.nativeOpen;
    if (hook && hook.native.openTabsPopup === hook.wrapper) {
      if (hook.descriptor) Object.defineProperty(hook.native,'openTabsPopup',hook.descriptor);
      else delete hook.native.openTabsPopup;
    }
    this.nativeOpen = null;
    this.unsubscribe?.(); this.unsubscribe=null;
    this.signal?.removeEventListener('abort',this.onAbort); this.signal=null; this.panel=null;
  }
}

/** Pure projection: keeps DOM order and never changes a remembered collapse state. */
export function projectFolderVisibility(roots, adapters, policy = "hide") {
  const anchors = new Map();
  const children = new Map();
  const measure = node => {
    if (anchors.has(node)) throw new TypeError("folder visibility requires an acyclic tree");
    anchors.set(node, false);
    const items = adapters.isFolder(node) ? Array.from(adapters.children(node)) : [];
    children.set(node, items);
    const descendantAnchors = items.map(measure).some(Boolean);
    const anchored = !!(adapters.isSticky(node) || adapters.isSelected(node)
      || adapters.isExposed(node) || descendantAnchors);
    anchors.set(node, anchored);
    return anchored;
  };
  roots.forEach(measure);
  const result = new Map();
  const visit = (node, visible, pathOnly, projected) => {
    const isFolder = adapters.isFolder(node);
    const collapsed = isFolder && adapters.isCollapsed(node);
    result.set(node, {visible, pathOnly, sticky: !!adapters.isSticky(node), projected});
    const full = visible && !collapsed && !pathOnly;
    for (const child of children.get(node)) {
      const childFolder = adapters.isFolder(child);
      const explicit = adapters.isSticky(child) || adapters.isExposed(child);
      const policyAllows = collapsed && !pathOnly && childFolder
        && (policy === "all" || (policy === "expanded" && !adapters.isCollapsed(child)));
      const normal = full || explicit || policyAllows;
      const childVisible = visible && !!(normal || anchors.get(child));
      visit(child, childVisible, childFolder && childVisible && !normal,
        projected || collapsed || pathOnly);
    }
  };
  roots.forEach(root => {
    const initial = adapters.rootInitialState?.(root, anchors.get(root));
    visit(root, initial?.visible ?? true, initial?.pathOnly ?? false, initial?.projected ?? false);
  });
  return result;
}

export const STICKY_TAB_KEY = "betterZenFolders.stickyTab.v1";
export const STICKY_FOLDER_KEY = "betterZenFolders.stickyFolders.v1";

export const FOLDER_PIN_INTENT_KEY = "better-zen-folders.url-pin.v1";
const folderPinDuplicates = new WeakSet();

/** No cache or external persistence: SessionStore controls private-session and
 * undo lifetimes. Missing, invalid and explicitly ordinary are different states.
 * Read errors propagate so callers cannot migrate an inaccessible record. */
export class FolderPinIntentStore {
  constructor(adapters) { this.adapters = adapters; }

  read(tab) {
    const id = this.adapters.getId(tab);
    if (typeof id !== "string" || !id.length) return {status: "invalid"};
    const raw = this.adapters.getTabValue(tab, FOLDER_PIN_INTENT_KEY);
    if (raw === "" || raw === null || raw === undefined) return {status: "missing"};
    let value;
    try { value = JSON.parse(raw); } catch { return {status: "invalid"}; }
    if (!value || value.schema !== 1 || value.tabId !== id
        || typeof value.explicit !== "boolean") return {status: "invalid"};
    return {status: "known", tabId: id, explicit: value.explicit};
  }

  // peers: only an explicit Pin URL or Unpin URL also writes the other windows' copies.
  // Movement, undo, duplicate clean-up and start-up write this copy only, as on 0.3.38.
  write(tab, explicit, {peers = false} = {}) {
    if (typeof explicit !== "boolean") throw new TypeError("URL pin intent must be boolean");
    const a = this.adapters, tabId = a.getId(tab);
    if (typeof tabId !== "string" || !tabId.length) {
      throw new TypeError("URL pin intent requires a stable native identity");
    }
    const previous = a.getTabValue(tab, FOLDER_PIN_INTENT_KEY) ?? "";
    const raw = JSON.stringify({schema: 1, tabId, explicit});
    try {
      if (previous !== raw) a.setTabValue(tab, FOLDER_PIN_INTENT_KEY, raw);
      const saved = this.read(tab);
      if (saved.status !== "known" || saved.tabId !== tabId || saved.explicit !== explicit) {
        throw new Error("Unable to verify saved URL pin intent");
      }
    } catch (cause) {
      try {
        if (a.getId(tab) !== tabId) throw new Error("URL pin identity changed during rollback");
        const current = a.getTabValue(tab, FOLDER_PIN_INTENT_KEY) ?? "";
        if (current !== previous) {
          if (current !== raw) throw new Error("URL pin rollback no longer owns the record");
          a.setTabValue(tab, FOLDER_PIN_INTENT_KEY, previous);
          if ((a.getTabValue(tab, FOLDER_PIN_INTENT_KEY) ?? "") !== previous) throw new Error("Unable to verify URL pin rollback");
        }
      } catch (rollback) {
        throw new AggregateError([cause, rollback], `URL pin rollback failed: ${cause.message}`);
      }
      throw cause;
    }
    // This tab's copies in the other synced windows: best effort, never rolled back or
    // marked uncertain. A copy that can't be found or written keeps its old choice and
    // shows as a disagreement, which one Pin URL or Unpin URL click settles.
    for (const other of peers ? a.getIntentTargets?.(tab) ?? [] : []) {
      if (other === tab || a.getId(other) !== tabId) continue;
      try {
        if (a.getTabValue(other, FOLDER_PIN_INTENT_KEY) !== raw) a.setTabValue(other, FOLDER_PIN_INTENT_KEY, raw);
      } catch (error) { a.reportError?.(error); }
    }
    try { a.notifyIntentChanged?.(tab); }
    catch (error) { a.reportError?.(error); }
    return {status: "known", tabId, explicit};
  }
}

/** The caller supplies a verified transaction origin, never guesses from the
 * final native pinned flag. null means defer/reject, not an ordinary default. */
export function resolveFolderPinIntent(record, {
  origin, settled = true, pinNew = false, incomingExplicit,
} = {}) {
  if (!settled) return null;
  if (origin === "duplicate") return false;
  if (record?.status === "known") return record.explicit;
  if (record?.status !== "missing") return null;
  if (origin === "new") return pinNew === true;
  if (origin === "legacy") return false;
  if (origin === "move" && typeof incomingExplicit === "boolean") return incomingExplicit;
  return null;
}

/** A grace period delays the actual write. Cancellation never repins the
 * current page or changes the previously saved destination. */
export class FolderPinUnpinGrace {
  constructor(adapters, store, policy, onChange = () => {}, onSettled = () => {}) {
    Object.assign(this, {adapters, store, policy, onChange, onSettled});
    this.pending = new Map();
    this.active = true;
  }
  cancel(tab) {
    const token = this.pending.get(tab);
    if (!token) return false;
    this.pending.delete(tab);
    this.adapters.clearTimer(token.timer);
    this.onChange(tab);
    if (this.active) this.onSettled({ok:true,reason:'cancelled'});
    return true;
  }
  async toggle(tab, delayMs = 0) {
    if (!this.active) return {ok: false, reason: "cancelled"};
    if (this.cancel(tab)) return {ok: true, reason: "cancelled"};
    const reason = this.policy.blocked(tab, {resolving: true});
    if (reason) return {ok: false, reason};
    const record = this.store.read(tab);
    if (record.status !== "known" || !record.explicit) return {ok: false, reason: "not-url-pinned"};
    if (!Number.isFinite(delayMs) || delayMs <= 0) {
      const result = await this.policy.unpin(tab);
      if (this.active) this.onChange(tab);
      return result;
    }
    const a = this.adapters;
    const token = {id: a.getId(tab), location: a.getLocation(tab), baseline: a.captureBaseline(tab)};
    this.pending.set(tab, token);
    token.timer = a.setTimer(async () => {
      if (!this.active || this.pending.get(tab) !== token) return;
      this.pending.delete(tab);
      let result = {ok:true,reason:'cancelled'};
      try {
        if (!a.isConnected(tab) || a.getId(tab) !== token.id || a.getLocation(tab) !== token.location
            || !a.ownsBaseline(tab, token.baseline) || this.policy.blocked(tab, {resolving: true})) return;
        const current = this.store.read(tab);
        if (current.status === "known" && current.explicit) result = await this.policy.unpin(tab);
      } catch (error) { a.reportError?.(error);result = {ok:false,reason:'failed'}; }
      finally { if (this.active) { this.onChange(tab);this.onSettled(result); } }
    }, delayMs);
    this.onChange(tab);
    return {ok: true, reason: "pending"};
  }
  destroy() {
    this.active = false;
    for (const tab of [...this.pending.keys()]) this.cancel(tab);
  }
}

/** Origin tokens are captured before native structural pinning and consumed
 * only at the verified end of that operation, never from final DOM flags. */
export class FolderPinLifecycle {
  constructor(adapters, store, policy) {
    this.adapters = adapters; this.store = store; this.policy = policy;
    this.active = false; this.generation = 0;
    this.repinned = new WeakMap(); // tab -> pinned URL to give back once Zen has cleared it
  }
  start() { this.active = true; }
  destroy() { this.active = false; this.generation++; }
  begin(tab, origin) {
    const a = this.adapters, record = this.store.read(tab), scope = a.classify(tab), baseline = a.getSavedBaseline(tab);
    let incomingExplicit = scope === "root" ? a.isNativePinned(tab) : undefined;
    // Zen's window sync mirrors another window's move here by pinning this copy, then
    // moving it: no choice of the user's. Checked only where it would fail (finding 5).
    if (incomingExplicit && record.status === "missing" && !isValidUrlPinRecovery({explicit: true, baseline})
        && a.isSyncMirror?.()) incomingExplicit = undefined;
    return {tab, origin, id: a.getId(tab), generation: this.generation, record, scope,
      location: a.getLocation(tab), incomingExplicit, baseline, done: false};
  }
  async settle(token, {settled = true, pinNew = false} = {}) {
    const a = this.adapters, tab = token?.tab;
    if (!token || !this.active || token.generation !== this.generation || a.getId(tab) !== token.id
        || !a.isConnected(tab)) return {ok: false, reason: "cancelled"};
    if (!settled) return {ok: false, reason: "unsettled"};
    if (token.done) return token.promise ?? token.result;
    if (a.coordinator?.uncertain.has(token.id)) return {ok:false,reason:'state-uncertain'};
    const held = a.coordinator?.locks.get(token.id);
    if (held) {
      if (!held.released) return {ok:false,reason:'busy'};
      const destination = a.getLocation(tab);
      await held.released;
      if (a.getLocation(tab) !== destination) return {ok:false,reason:'cancelled'};
      // Re-run every identity, intent, baseline and lifecycle check after the
      // command relinquishes ownership. Never lose an already completed move.
      return this.settle(token,{settled,pinNew});
    }
    if (a.getStartupResetEnabled() !== false || a.isRestorationReady() !== true) {
      return {ok: false, reason: "not-ready"};
    }
    const scope = a.classify(tab);
    if (!["root", "regular-folder"].includes(scope)) return {ok: false, reason: "unsupported"};
    const current = this.store.read(tab);
    // A later deliberate choice wins over an old movement/default token.
    if (token.origin !== "duplicate" && (current.status !== token.record.status
        || current.explicit !== token.record.explicit)) return {ok: false, reason: "changed-intent"};
    const explicit = resolveFolderPinIntent(token.record, {origin: token.origin, settled,
      pinNew, incomingExplicit: token.incomingExplicit});
    if (explicit === null) return {ok: false, reason: "unknown-intent"};
    // A new root tab is not a folder creation. Its native placement semantics
    // remain outside this feature; defaults cannot follow it indefinitely.
    if (scope === "root" && token.scope !== "regular-folder" && token.origin !== "duplicate") {
      return {ok: true, reason: "native-root"};
    }
    const baseline = a.getSavedBaseline(tab);
    if (explicit && token.origin !== "new" && baseline !== null && baseline !== undefined
        && JSON.stringify(baseline) !== JSON.stringify(token.baseline)) {
      return {ok: false, reason: "changed-baseline"};
    }
    token.done = true;
    const pinNewTab = explicit && token.origin === 'new' && token.record.status === 'missing';
    const lock = {}, previousBaseline = a.captureBaseline?.(tab);
    let changedBaseline = false, writtenBaseline;
    if (!pinNewTab) a.coordinator?.locks.set(token.id,lock);
    try {
      if (token.origin === "duplicate") {
        this.store.write(tab, false);
        a.clearDuplicateState(tab);
      } else if (pinNewTab) {
        this.store.write(tab, false);
        token.promise = this.policy.pin(tab, {newTab:true});
        token.result = await token.promise;
        return token.result;
      } else {
        if (explicit && !isValidUrlPinRecovery({explicit: true, baseline: token.baseline})) {
          throw new Error("Moved explicit pin has no saved baseline");
        }
        // Restoring before a root pin prevents Zen from inventing a new reset
        // destination. Ordinary export may delete that obsolete native state.
        if (explicit) { writtenBaseline = a.setSavedBaseline(tab, token.baseline);changedBaseline = true; }
        // A split view is pinned as a whole. Unpinning this tab would lose the other's
        // pinned URL, so it stays pinned and saves its own page, as Zen's pinning does.
        const staysPinned = scope === "root" && !explicit && a.isNativePinned(tab)
          && Boolean(a.splitTabs?.(tab).some(other => this.store.read(other).explicit));
        this.store.write(tab, explicit || staysPinned);
        if (staysPinned) {
          // Another window's copy may not have the page's history, and its save reaches every window.
          if (!a.isSyncMirror?.()) a.savePinnedPage(tab);
        } else if (scope === "root") {
          // Zen already unpinned a tab dropped among the unpinned ones. It clears the
          // address later, then asks for a new one (see setPinnedTabState below).
          // Re-pinning one tab of a split view re-pins them all.
          if (explicit && !a.isNativePinned(tab)) for (const one of [tab, ...a.splitTabs?.(tab) ?? []]) {
            if (this.store.read(one).explicit) this.repinned.set(one, a.getSavedBaseline(one));
          }
          a.setRootPlacement(tab, explicit);
        }
      }
      token.result = {ok: true};
    } catch (error) {
      if (changedBaseline && a.restoreBaseline && !a.restoreBaseline(tab,previousBaseline,writtenBaseline)) {
        a.reportError(new Error('Movement baseline rollback no longer owns the saved address'));
      }
      a.reportError(error);
      a.coordinator?.uncertain.add(token.id);
      token.result = {ok: false, reason: "failed"};
    } finally {
      if (a.coordinator?.locks.get(token.id) === lock) a.coordinator.locks.delete(token.id);
    }
    return token.result;
  }
}

/** Instance-owned origin hooks; wrappers retain native synchronous return types.
 * Duplicate provenance survives until SessionStore has restored chrome state. */
export class FolderPinOriginHooks {
  constructor(host, lifecycle, adapters, preferences) {
    Object.assign(this, {host, lifecycle, adapters, preferences});
    this.active = false; this.generation = 0; this.owned = [];
    this.transactions = new WeakMap(); this.duplicates = new Set();this.duplicateIdentities = new WeakMap();
    this.folders = new WeakSet(); this.pending = new Set(); this.creationOrigin = null; this.pinning = false;
    this.onRestore = event => {
      if (!this.active || !this.duplicates.has(event.target)) return;
      const identity = this.duplicateIdentities.get(event.target);
      if (identity && this.adapters.getId(event.target) === identity.source) {
        // Native duplicate clears zenSyncId, but legacy zenPinnedId can still
        // restore the source identity. Keep the native new-tab identity before
        // writing anything that propagates to synchronized mirrors.
        if (!identity.created || identity.created === identity.source) {
          this.adapters.reportError(new Error('Duplicate has no independent native identity'));return;
        }
        event.target.id = identity.created;
      }
      this.duplicates.delete(event.target);
      this.duplicateIdentities.delete(event.target);
      this.finish(this.lifecycle.begin(event.target, "duplicate"));
      // Other capture listeners in this dispatch must still know this is not
      // undo, even when native SessionStore copied the source's restore record.
      Promise.resolve().then(() => folderPinDuplicates.delete(event.target));
    };
    this.onAbort = () => this.destroy();
    this.onClose = event => { this.duplicates.delete(event.target);folderPinDuplicates.delete(event.target); };
  }
  wrap(owner, name, route) {
    const original = owner?.[name];
    if (typeof original !== "function") return;
    const descriptor = Object.getOwnPropertyDescriptor(owner, name), hooks = this, generation = this.generation;
    const wrapper = function(...args) {
      const native = () => Reflect.apply(original, this, args);
      return hooks.active && hooks.generation === generation ? route(args, native) : native();
    };
    Object.defineProperty(owner, name, {value: wrapper, writable: true, configurable: true,
      enumerable: descriptor?.enumerable ?? true});
    this.owned.push({owner, name, descriptor, wrapper});
  }
  members(items) {
    return [...new Set(Array.from(items ?? []).flatMap(item => item?.localName === "tab" ? [item]
      : Array.from(item?.tabs ?? item?.group?.tabs ?? [])))].filter(tab =>
      tab && !tab.hasAttribute?.("zen-empty-tab") && !tab.hasAttribute?.("zen-essential"));
  }
  finish(token, options = {pinNew: this.preferences?.get?.("pinNewFolderTabUrls") === true}) {
    const task = this.lifecycle.settle(token, options)
      .then(result => {
        if (!result.ok && !["unknown-intent", "unsupported", "cancelled"].includes(result.reason)) {
          this.adapters.reportError(new Error(`URL pin transition failed: ${result.reason}`));
        }
        return result;
      }).catch(error => { this.adapters.reportError(error); return {ok: false, reason: "failed"}; });
    this.pending.add(task);void task.finally(() => this.pending.delete(task));
    return task;
  }
  async flush() { while (this.pending.size) await Promise.all([...this.pending]); }
  adopt(source, native) {
    const owner = source?.ownerDocument?.defaultView?.__betterZenFoldersFolderPins;
    const origin = owner?.adapters, record = owner?.store?.read(source);
    if (!owner?.origins?.active || record?.status !== 'known'
        || !['root','regular-folder'].includes(origin.classify(source))) return native();
    if (origin.coordinator?.locks.has(record.tabId) || origin.coordinator?.uncertain.has(record.tabId)) {
      this.adapters.reportError(new Error('Window move refused while URL pin state is busy or uncertain'));
      return null;
    }
    // Clone data into this window's realm; strict recovery validation correctly
    // rejects objects whose prototypes belong to another window.
    const saved = JSON.parse(JSON.stringify({explicit:record.explicit,
      baseline:record.explicit ? origin.getSavedBaseline(source) : null}));
    const sourceRaw = origin.getTabValue(source,FOLDER_PIN_INTENT_KEY) ?? '';
    if (!isValidUrlPinRecovery(saved)) {
      this.adapters.reportError(new Error('Window move refused: saved URL is not recoverable'));return null;
    }
    const previous = this.creationOrigin;this.creationOrigin = 'adoption';
    let tab;
    try { tab = native(); } finally { this.creationOrigin = previous; }
    if (!tab) return tab;
    const generation = this.generation, id = this.adapters.getId(tab);
    const raw = this.adapters.getTabValue(tab,FOLDER_PIN_INTENT_KEY) ?? '';
    // Native drop can finish placing this returned tab later in the same
    // stack. Bind the transferred record only after that synchronous handoff.
    const task = Promise.resolve().then(() => {
      const a = this.adapters;
      if (!this.active || generation !== this.generation || a.getId(tab) !== id || !a.isConnected(tab)) return;
      if (raw && raw !== sourceRaw) throw new Error('Window move found conflicting destination intent');
      if ((a.getTabValue(tab,FOLDER_PIN_INTENT_KEY) ?? '') !== raw) throw new Error('Window move intent changed before handoff');
      const undo = new FolderPinRecovery(a,this.lifecycle.store).apply(tab,saved,{allowRoot:true});
      try { if (a.classify(tab) === 'root') a.setRootPlacement(tab,saved.explicit); }
      catch (error) { try { undo(); } catch (rollback) { a.reportError(rollback); }throw error; }
    }).catch(error => { this.adapters.coordinator?.uncertain.add(id);this.adapters.reportError(error); });
    this.pending.add(task);void task.finally(()=>this.pending.delete(task));
    return tab;
  }
  placeCreatedTab(tab, origin, operation) {
    if (!this.active) return operation();
    if (origin !== "new") return this.transaction([tab], "move", operation);
    const previous = this.creationOrigin;
    this.creationOrigin = "new";
    try {
      const value = operation();
      this.finishCreation(tab);
      return value;
    } finally { this.creationOrigin = previous; }
  }
  finishCreation(tab) {
    const generation = this.generation;
    const location = this.adapters.getLocation(tab);
    const pinNew = this.preferences?.get?.("pinNewFolderTabUrls") === true;
    const task = (async () => {
      if (this.adapters.waitForCreation && !await this.adapters.waitForCreation(tab, this.controller.signal, pinNew)) return;
      if (this.active && this.generation === generation && this.adapters.getLocation(tab) === location) {
        return this.finish(this.lifecycle.begin(tab, "new"), {pinNew});
      }
    })().catch(error => this.adapters.reportError(error));
    this.pending.add(task);void task.finally(() => this.pending.delete(task));
  }
  transaction(items, origin, native) {
    const actualOrigin = this.creationOrigin ?? origin;
    if (["new", "restore", "duplicate-pending", "adoption"].includes(actualOrigin)) return native();
    const tokens = [];
    for (const tab of this.members(items)) {
      if (this.transactions.has(tab) || this.duplicates.has(tab)) continue;
      const token = this.lifecycle.begin(tab, actualOrigin);
      this.transactions.set(tab, token);tokens.push(token);
    }
    const complete = success => {
      for (const token of tokens) {
        if (this.transactions.get(token.tab) !== token) continue;
        this.transactions.delete(token.tab);
        if (success && this.active) this.finish(token);
        // A root-to-root native drag may really be a Pin action. Defer its
        // automatic capture until placement is known, never discard it merely
        // because it travelled through the drop wrapper.
        if (this.active && token.nativeCapture && this.adapters.classify(token.tab) === 'root'
            && this.adapters.isNativePinned(token.tab) && !this.adapters.getSavedBaseline(token.tab)) {
          void Promise.resolve(token.nativeCapture()).catch(error => this.adapters.reportError(error));
        }
      }
    };
    try {
      const result = native();
      if (result?.then) return result.then(value => { complete(true);return value; }, error => { complete(false);throw error; });
      complete(true);return result;
    } catch (error) { complete(false);throw error; }
  }
  register(folder) {
    if (!isRegularFolder(folder) || this.folders.has(folder)) return;
    this.folders.add(folder);
    this.wrap(folder, "addTabs", ([tabs], native) => this.transaction(tabs, "move", native));
  }
  start(signal) {
    if (this.active || signal?.aborted) return;
    this.active = true;
    this.controller = new (this.host.AbortController ?? AbortController)();
    const browser = this.host.gBrowser, folders = this.host.gZenFolders;
    this.wrap(this.host.gZenWindowSync, 'setPinnedTabState', ([tab], native) => {
      const scope = this.adapters.classify(tab);
      if (scope === 'regular-folder') return Promise.resolve();
      if (scope === 'root' && this.creationOrigin === 'adoption') return Promise.resolve();
      const token = this.transactions.get(tab);
      if (scope === 'root' && token) {
        token.nativeCapture ??= native;
        return Promise.resolve();
      }
      const saved = this.lifecycle.repinned.get(tab);
      this.lifecycle.repinned.delete(tab);
      if (scope === 'root' && saved && !this.adapters.getSavedBaseline(tab)) {
        this.adapters.setSavedBaseline(tab, saved);
        return Promise.resolve();
      }
      return native();
    });
    this.wrap(folders, "_createFolderNode", (args, native) => { const folder = native();this.register(folder);return folder; });
    for (const folder of this.host.document.querySelectorAll("zen-folder")) this.register(folder);
    this.wrap(folders, "createFolder", ([tabs], native) => this.transaction(tabs, "move", native));
    this.wrap(folders, "on_TabOpen", ([event], native) => this.transaction([event.target], this.creationOrigin ?? "restore", native));
    this.wrap(browser, "addTab", ([url, options = {}], native) => {
      const previous = this.creationOrigin;
      this.creationOrigin ??= (options.skipLoad && !hasLiveWindowOpener(options))
        || options.insertTab === false ? "restore" : "new";
      try {
        const tab = native();
        // TabOpen precedes Zen's identity assignment and initial load. The
        // exact tab returned by genuine addTab is the verified handoff.
        if (tab && this.creationOrigin === "new" && this.adapters.classify(tab) === "regular-folder") {
          this.finishCreation(tab);
        }
        return tab;
      } finally { this.creationOrigin = previous; }
    });
    this.wrap(browser, "duplicateTab", (args, native) => {
      const previous = this.creationOrigin;this.creationOrigin = "duplicate-pending";
      try { const tab = native();if (tab) {
        this.duplicateIdentities.set(tab,{source:this.adapters.getId(args[0]),created:this.adapters.getId(tab)});
        this.duplicates.add(tab);folderPinDuplicates.add(tab);
      }return tab; }
      finally { this.creationOrigin = previous; }
    });
    this.wrap(browser,'adoptTab',([source],native)=>this.adopt(source,native));
    for (const [name, explicit] of [["pinTab",true],["unpinTab",false]]) {
      this.wrap(browser,name,([tab],native)=>{
        const ownsChoice = !this.creationOrigin && !this.transactions.has(tab) && !this.duplicates.has(tab)
          && this.adapters.classify(tab) === 'root' && this.lifecycle.store.read(tab).status === 'known'
          && this.adapters.isNativePinned(tab) !== explicit;
        const result = native();
        if (ownsChoice && this.adapters.classify(tab) === 'root' && this.adapters.isNativePinned(tab) === explicit) {
          try { this.lifecycle.store.write(tab,explicit); }
          catch (error) { this.adapters.coordinator?.uncertain.add(this.adapters.getId(tab));this.adapters.reportError(error); }
        }
        return result;
      });
    }
    for (const name of ["moveTabToExistingGroup", "moveSplitViewToExistingGroup", "moveTabTo", "zenHandleTabMove"]) {
      this.wrap(browser, name, ([item], native) => this.transaction([item], "move", native));
    }
    // A tab without a pinned URL leaves its folder unpinned. Choosing Pinned in
    // Zen's Move Tab menu asks for a pin, so it gets a new one once it is out.
    const menu = this.host.document.getElementById?.('moveTabOptionsMenu'), {signal: stopped} = this.controller;
    menu?.addEventListener('command', event => {
      this.pinning = event.target.getAttribute?.('data-l10n-id') === 'zen-move-tab-pinned';
    }, {capture: true, signal: stopped});
    menu?.addEventListener('command', () => { this.pinning = false; }, {signal: stopped});
    this.wrap(browser, "ungroupTab", ([item], native) => {
      const leaving = this.pinning ? this.members([item]).filter(tab => this.adapters.classify(tab) === 'regular-folder') : [];
      const result = this.transaction([item], "move", native);
      for (const tab of leaving) {
        if (this.adapters.classify(tab) === 'root' && !this.adapters.isNativePinned(tab)) browser.pinTab(tab);
      }
      return result;
    });
    for (const name of ['moveTabForward','moveTabBackward','moveTabToStart','moveTabToEnd']) {
      this.wrap(browser,name,(args,native)=>this.transaction([browser.selectedTab?.splitview ?? browser.selectedTab],'move',native));
    }
    this.wrap(this.host.gZenWorkspaces, 'moveTabsToWorkspace', ([tabs, id], native) => {
      // When choosing the next tab after a close, Zen calls this for every
      // tab without a Space id. It skips tabs already inside their container.
      // Starting a move for those would re-save every pin in a large folder.
      const space = this.host.gZenWorkspaces.workspaceElement?.(id);
      const moving = this.members(tabs).filter(tab => {
        const destination = tab.pinned ? space?.pinnedTabsContainer : space?.tabsContainer;
        return !destination?.contains?.(tab);
      });
      if (!moving.length) return native();
      return this.transaction(moving.flatMap(tab => tab.group?.hasAttribute?.('split-view-group')
        ? Array.from(tab.group.tabs) : [tab]), 'move', native);
    });
    const drag = browser?.tabContainer?.tabDragAndDrop;
    this.wrap(drag, "handle_drop", ([event], native) => {
      let source;
      try { source = event?.dataTransfer?.mozGetDataAt?.("application/x-moz-tabbrowser-tab", 0); } catch {}
      return this.transaction(source?._dragData?.movingTabs ?? (source ? [source] : []), "move", native);
    });
    this.host.addEventListener("SSTabRestoring", this.onRestore, true);
    this.host.addEventListener("TabClose", this.onClose, true);
    this.signal = signal;signal?.addEventListener("abort", this.onAbort, {once: true});
  }
  destroy() {
    this.active = false;this.generation++;
    this.controller?.abort();
    this.signal?.removeEventListener("abort", this.onAbort);this.signal = null;
    this.host.removeEventListener("SSTabRestoring", this.onRestore, true);
    this.host.removeEventListener("TabClose", this.onClose, true);
    for (const tab of this.duplicates) folderPinDuplicates.delete(tab);
    for (const {owner, name, descriptor, wrapper} of this.owned.reverse()) {
      if (owner[name] !== wrapper) continue;
      if (descriptor) Object.defineProperty(owner, name, descriptor);else delete owner[name];
    }
    this.owned = [];this.folders = new WeakSet();this.duplicates.clear();this.transactions = new WeakMap();this.duplicateIdentities = new WeakMap();
  }
}

/** Undo evidence is independent of placement and of the currently enabled UI.
 * Restores only verified records, never infers intent from a structural pin. */
export class FolderPinRecovery {
  constructor(adapters, store) { this.adapters = adapters; this.store = store; }

  capture(tab) {
    const scope = this.adapters.classifyForRecovery?.(tab) ?? this.adapters.classify(tab);
    if (scope !== "regular-folder") return null;
    const intent = this.store.read(tab);
    if (intent.status !== "known") return null;
    const value = {explicit: intent.explicit,
      baseline: intent.explicit ? JSON.parse(JSON.stringify(tab._zenPinnedInitialState ?? null)) : null};
    if (!isValidUrlPinRecovery(value)) throw new Error("Explicit pin has no recoverable baseline");
    return value;
  }

  apply(tab, value, {allowRoot = false} = {}) {
    const scope = this.adapters.classify(tab);
    if (!isValidUrlPinRecovery(value) || (scope !== "regular-folder" && !(allowRoot && scope === 'root'))) {
      throw new Error("Invalid or unsupported URL pin recovery");
    }
    const a = this.adapters, id = a.getId(tab), token = {};
    if (a.coordinator.locks.has(id)) throw new Error("URL pin recovery is busy");
    a.coordinator.locks.set(id, token);
    let before, records, after;
    try {
      before = a.captureBaseline(tab);
      records = [{tab, id, raw: a.getTabValue(tab, FOLDER_PIN_INTENT_KEY) ?? ""}];
      after = value.explicit ? a.setSavedBaseline(tab, value.baseline) : before;
      this.store.write(tab, value.explicit);
    } catch (cause) {
      if (after && after !== before && !a.restoreBaseline(tab, before, after)) {
        a.coordinator.uncertain.add(id);
        throw new AggregateError([cause], "URL pin recovery baseline rollback failed");
      }
      if (cause instanceof AggregateError) a.coordinator.uncertain.add(id);
      throw cause;
    } finally {
      if (a.coordinator.locks.get(id) === token) a.coordinator.locks.delete(id);
    }
    const written = JSON.stringify({schema: 1, tabId: id, explicit: value.explicit});
    let undone = false;
    return () => {
      if (undone) return;
      if (a.coordinator.locks.has(id) || !a.ownsBaseline(tab, after)
          || records.some(entry => a.getId(entry.tab) !== entry.id || a.getTabValue(entry.tab, FOLDER_PIN_INTENT_KEY) !== written)) {
        throw new Error("URL pin recovery rollback no longer owns state (later owner)");
      }
      // All ownership checked before restoring any part of the transaction.
      try {
        if (!a.restoreBaseline(tab, before, after)) throw new Error("URL pin recovery baseline rollback refused");
        for (const entry of records) {
          a.setTabValue(entry.tab, FOLDER_PIN_INTENT_KEY, entry.raw);
          if ((a.getTabValue(entry.tab, FOLDER_PIN_INTENT_KEY) ?? "") !== entry.raw) {
            throw new Error("URL pin recovery intent rollback refused");
          }
        }
        undone = true;
      } catch (error) { a.coordinator.uncertain.add(id); throw error; }
    };
  }
}

/** Semantic commands only. Native event interception/presentation own their
 * lifecycle separately. No command silently changes Zen's startup preference. */
export class FolderPinPolicy {
  constructor(adapters, store) {
    this.adapters = adapters;
    this.store = store;
    this.active = false;
    this.generation = 0;
    this.busy = new Set();
    this.uncertain = new WeakSet();
    this.coordinator = adapters.coordinator ?? {locks: new Map(), uncertain: new Set()};
    this.onAbort = () => this.destroy();
  }

  start(signal) {
    if (this.active || signal?.aborted) return;
    this.active = true;
    this.signal = signal;
    signal?.addEventListener("abort", this.onAbort, {once: true});
  }

  destroy() {
    this.active = false;
    this.generation++;
    this.signal?.removeEventListener("abort", this.onAbort);
    this.signal = null;
    // In-flight transactions retain their locks until their finally block.
  }

  // resolving: an explicit Pin URL or Unpin URL. Copies that hold different choices
  // (another window's copy wasn't written) block Edit, Use Current Page and Reset on
  // this tab, but not these two: the user's choice settles them. Only when each copy sits
  // in a regular folder and holds a readable record; a malformed record keeps blocking.
  // keepUnpinned: Keep URL Unpinned (see needsChoice). closing: Close and Unload don't
  // depend on the saved choice, so a disagreement doesn't block them, nor does a missing
  // record (a tab just moved into a folder, or another window's copy of it) while no copy
  // holds a URL pin: closing a copy that missed a Pin URL write would otherwise let Reopen
  // Closed Tab bring it back with the current page as its address. A malformed record or
  // an uncertain mark still blocks them.
  blocked(tab, {resolving = false, closing = false, keepUnpinned = false} = {}) {
    if (!this.active) return "inactive";
    if (this.adapters.getStartupResetEnabled() !== false) return "startup-reset-enabled";
    if (this.adapters.isRestorationReady() !== true) return "restoring";
    if (this.adapters.classify(tab) !== "regular-folder") return "unsupported";
    const nativeBlock = closing ? null : this.adapters.getCommandBlockReason?.(tab);
    if (nativeBlock && !(resolving && nativeBlock === "conflicting-intent"
      && this.adapters.canResolveConflict?.(tab) === true)) return nativeBlock;
    if (keepUnpinned && this.adapters.canKeepUnpinned?.(tab) === true) return null;
    // Pin URL on a copy with no record: only from a real page (never Zen's placeholder).
    if (resolving && this.store.read(tab).status === "missing" && this.adapters.canKeepUnpinned?.(tab) === true
      && this.adapters.hasPage?.(tab) === true) return null;
    if (this.uncertain.has(tab) || this.coordinator.uncertain.has(this.adapters.getId(tab))) return "uncertain-state";
    const status = this.store.read(tab).status;
    if (status !== "known" && !(closing && status === "missing" && this.adapters.canKeepUnpinned?.(tab) === true)) {
      return "unknown-intent";
    }
    return null;
  }

  // The way out for a tab with no record or an uncertain mark whose copies all say
  // "ordinary" or nothing (a new folder tab, in one window or several; a tab marked for
  // another reason, before or after a reload). Keep URL Unpinned records
  // "ordinary" on every copy and clears the mark, saving no address. Pin URL is offered
  // beside it while this copy has no record and shows a real page.
  needsChoice(tab) {
    return this.adapters.canKeepUnpinned?.(tab) === true && (this.store.read(tab).status !== "known"
      || this.uncertain.has(tab) || this.coordinator.uncertain.has(this.adapters.getId(tab)));
  }

  // After an explicit choice every copy holds it, so a mark from a missing record (see
  // needsChoice) no longer applies.
  settle(tab) {
    this.uncertain.delete(tab);
    this.coordinator.uncertain.delete(this.adapters.getId(tab));
  }

  async run(tabs, action, options) {
    const targets = [...new Set(tabs)];
    if (!targets.length) return {ok: false, reason: "no-tabs"};
    const ids = targets.map(tab => this.adapters.getId(tab));
    let release;
    const lock = {released:new Promise(resolve=>{release=resolve;})};
    if (targets.some(tab => this.busy.has(tab)) || ids.some(id => this.coordinator.locks.has(id))) {
      return {ok: false, reason: "busy"};
    }
    try {
      for (const tab of targets) {
        const reason = this.blocked(tab, options);
        if (reason) return {ok: false, reason};
      }
      for (const tab of targets) this.busy.add(tab);
      for (const id of ids) this.coordinator.locks.set(id, lock);
      return await action(targets);
    } catch (error) {
      if (error instanceof AggregateError) {
        for (const tab of targets) this.markUncertain(tab);
      }
      this.adapters.reportError(error);
      return {ok: false, reason: "failed"};
    } finally {
      for (const tab of targets) this.busy.delete(tab);
      for (const id of ids) if (this.coordinator.locks.get(id) === lock) this.coordinator.locks.delete(id);
      release();
    }
  }

  markUncertain(tab) {
    this.uncertain.add(tab);
    this.coordinator.uncertain.add(this.adapters.getId(tab));
  }

  pin(tab, options) { return this.changeBaseline(tab, "pin", options); }
  update(tab) { return this.changeBaseline(tab, "update"); }
  edit(tab) { return this.changeBaseline(tab, "edit"); }

  changeBaseline(tab, mode, {newTab = false} = {}) {
    const resolving = mode === "pin";
    return this.run([tab], async () => {
      const explicit = this.store.read(tab).explicit;
      if (mode === "pin" && explicit) {
        // Already pinned here; a copy elsewhere that disagrees takes this choice.
        if (this.adapters.getCommandBlockReason?.(tab) === "conflicting-intent") this.store.write(tab, true, {peers: true});
        return {ok: true};
      }
      if (mode !== "pin" && !explicit) return {ok: false, reason: "not-url-pinned"};
      const token = {generation: this.generation, id: this.adapters.getId(tab),
        location: this.adapters.getLocation(tab)};
      const stillCurrent = () => this.generation === token.generation && !this.blocked(tab, {resolving})
        && this.store.read(tab).explicit === explicit
        && this.adapters.getId(tab) === token.id && this.adapters.getLocation(tab) === token.location;
      let url;
      if (mode === "edit") {
        url = await this.adapters.promptBaselineUrl(tab);
        if (url === null || !stillCurrent()) return {ok: false, reason: "cancelled"};
      }
      const previous = this.adapters.captureBaseline(tab);
      let next;
      const rollback = () => {
        try {
          // A concurrent explicit choice may now own this same baseline. Even
          // equal bytes do not authorise us to undo that choice.
          if (this.adapters.getId(tab) === token.id
              && this.store.read(tab).explicit === explicit
              && this.adapters.restoreBaseline(tab, previous, next) === true) return true;
        } catch (error) { this.adapters.reportError(error); }
        this.markUncertain(tab);
        return false;
      };
      try {
        next = mode === "edit" ? await this.adapters.setUrlAsBaseline(tab, url)
          : await this.adapters.setCurrentAsBaseline(tab, {resolving, stillCurrent, newTab});
        if (next === null) return {ok: false, reason: "cancelled"};
        if (!stillCurrent() || this.adapters.ownsBaseline(tab, next) !== true) {
          if (!rollback()) return {ok: false, reason: "rollback-failed"};
          return {ok: false, reason: "cancelled"};
        }
        this.store.write(tab, true, {peers: resolving});
        if (resolving) this.settle(tab);
        return {ok: true};
      } catch (error) {
        // Adapters must roll back their own incomplete capture if they reject
        // before returning the new baseline; policy owns the completed capture.
        if (next !== undefined && !rollback()) {
          this.adapters.reportError(error);
          return {ok: false, reason: "rollback-failed"};
        }
        if (error instanceof AggregateError) this.markUncertain(tab);
        throw error;
      }
    }, {resolving});
  }

  unpin(tab) {
    return this.run([tab], () => {
      this.store.write(tab, false, {peers: true});
      this.settle(tab);
      return {ok: true};
    }, {resolving: true, keepUnpinned: true});
  }

  reset(tab) {
    return this.run([tab], async () => {
      if (!this.store.read(tab).explicit) return {ok: false, reason: "not-url-pinned"};
      await this.adapters.resetToBaseline(tab);
      return {ok: true};
    });
  }

  close(tabs, event) {
    return this.run(tabs, async targets => (await this.adapters.closeTabs(targets, event)) === true
      ? {ok: true} : {ok: false, reason: "refused"}, {closing: true});
  }

  unload(tabs) {
    return this.run(tabs, async targets => (await this.adapters.unloadTabs(targets)) === true
      ? {ok: true} : {ok: false, reason: "refused"}, {closing: true});
  }
}

/** Browser boundary for folder URL intent. Constructing it changes no tabs or
 * preferences. The controller must explicitly opt in after compatibility and
 * restoration gates; these adapters do not install native event hooks. */
export function createBrowserFolderPinAdapters(host, {flushTab} = {}) {
  const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  const reportError = error => host.console?.error?.("Better Zen Folders URL pins", error);
  const nativeReset = host.gZenPinnedTabManager?.resetPinnedTab;
  const nativeChanged = host.gZenPinnedTabManager?.pinHasChangedUrl;
  // Shared only with windows participating in the same native sync service.
  // No tab references, URLs or private data are retained by this coordinator.
  const coordinatorOwner = !host.gZenWorkspaces?.privateWindowOrDisabled && host.gZenWindowSync
    ? host.gZenWindowSync : host;
  const coordinatorKey = Symbol.for("better-zen-folders.url-pin-coordinator.v1");
  const coordinator = coordinatorOwner[coordinatorKey] ??= {locks: new Map(), uncertain: new Set()};
  let restorationReady = false;
  const startup = host.gZenStartup?.promiseInitialized;
  const workspaces = host.gZenWorkspaces?.promiseInitialized;
  // Native Zen never resolves pinned initialization in these window modes.
  // Skipping that promise alone would not make its sync-only baseline API safe.
  const unsupportedWindow = host.gZenWorkspaces?.privateWindowOrDisabled === true
    || host.gZenPinnedTabManager?.enabled === false;
  const ready = unsupportedWindow ? Promise.resolve(false) : Promise.all([startup, workspaces, host.SessionStore?.promiseAllWindowsRestored,
    host.gZenWorkspaces?.promisePinnedInitialized]).then(() => {
    restorationReady = Boolean(startup?.then && workspaces?.then && !host.closed);
    return restorationReady;
  }).catch(error => { reportError(error); return false; });
  const location = tab => tab?.closest?.("zen-folder") ?? null;
  const classifyInDocument = (tab, document, {allowClosing = false} = {}) => {
    if (!tab || !document || tab.ownerDocument !== document || tab.localName !== "tab"
        || !tab.isConnected || (!allowClosing && tab.closing) || tab.hasAttribute("zen-empty-tab")) return "unsupported";
    if (tab.hasAttribute("zen-essential")) return "essential";
    const folder = location(tab);
    if (!folder) return "root";
    if ([folder, ...browserFolderAncestors(folder)].some(item => item.isLiveFolder)) return "live";
    return tab.pinned && isRegularFolder(folder) ? "regular-folder" : "unsupported";
  };
  const classify = (tab, options) => classifyInDocument(tab,host.document,options);
  // Migration may inspect a verified synchronized mirror, but command routing
  // must continue rejecting tabs owned by another document.
  const classifyIntentTarget = tab => {
    if (tab?.ownerDocument === host.document) return classify(tab);
    const owner = browserSynchronizedWindows(host).find(win=>win.document === tab?.ownerDocument
      && win.gZenWorkspaces?.allStoredTabs?.includes(tab));
    return owner ? classifyInDocument(tab,owner.document) : 'unsupported';
  };
  // A tab's copies: this tab, then the element with its id in each other synced window's
  // document, found as Zen's setPinnedInitialState finds them (getItemFromWindow). Used to
  // read the copies' choices and to write them best effort. Zen broadcasts addresses.
  const mirrors = tab => {
    const found = [tab];
    try {
      for (const win of browserSynchronizedWindows(host)) {
        const other = win === host ? null : win.document.getElementById(tab.id);
        if (other?.localName === "tab" && other !== tab) found.push(other);
      }
    } catch (error) { reportError(error); }
    return found;
  };
  const snapshot = tab => [tab].map(item => ({tab: item, id: item.id,
    owner: item._zenPinnedInitialState, value: clone(item._zenPinnedInitialState)}));
  const ownsBaseline = (tab, expected) => expected.length === 1 && expected[0].tab === tab
    && tab.id === expected[0].id && tab.isConnected && tab._zenPinnedInitialState === expected[0].owner;
  const restoreBaseline = (tab, previous, expected) => {
    if (previous.length !== 1 || previous[0].tab !== tab || !ownsBaseline(tab, expected)) return false;
    if (previous[0].value === undefined) delete tab._zenPinnedInitialState;
    else tab._zenPinnedInitialState = clone(previous[0].value);
    // Undo only this native broadcast. A later reset target, even with the
    // same URL, or a replacement tab with the same id belongs to someone else.
    for (const copy of expected[0].copies ?? []) {
      if (!copy.tab.isConnected || copy.tab.id !== expected[0].id
          || copy.tab._zenPinnedInitialState !== copy.written) continue;
      if (copy.before === undefined) delete copy.tab._zenPinnedInitialState;
      else copy.tab._zenPinnedInitialState = copy.before;
    }
    return true;
  };
  const getState = tab => JSON.parse(host.SessionStore.getTabState(tab));
  const refreshNativePresentation = tab => {
    for (const target of mirrors(tab)) {
      if (classifyIntentTarget(target) !== 'regular-folder') continue;
      const raw = host.SessionStore.getCustomTabValue(target,FOLDER_PIN_INTENT_KEY);
      let record;
      try { record = JSON.parse(raw || 'null'); } catch { continue; }
      if (record?.schema !== 1 || record.tabId !== target.id || typeof record.explicit !== 'boolean') continue;
      const owner = target.ownerDocument?.defaultView ?? host;
      // Native resetPinChangedUrl returns early for a split row carrying only
      // had-zen-pinned-changed. Clear both native presentations before deriving.
      target.removeAttribute?.('zen-pinned-changed');target.removeAttribute?.('had-zen-pinned-changed');
      target.style?.removeProperty('--zen-original-tab-icon');
      if (!record.explicit || !target._zenPinnedInitialState?.entry?.url) continue;
      const state = (owner.SessionStore ?? host.SessionStore).getTabState(target);
      const saved = JSON.parse(state);
      const current = target.hasAttribute('pending') ? saved.entries?.[saved.index - 1]?.url
        : target.linkedBrowser?.currentURI?.spec ?? saved.entries?.[saved.index - 1]?.url;
      if (!current) continue;
      const canonical = value => {
        const withoutHash = value.split('#')[0];
        return (owner.Services ?? host.Services).io?.newURI(withoutHash).spec ?? withoutHash;
      };
      if (canonical(current) !== canonical(target._zenPinnedInitialState.entry.url)) {
        const manager = owner.gZenPinnedTabManager ?? host.gZenPinnedTabManager;
        if (nativeChanged) Reflect.apply(nativeChanged,manager,[target]);
      }
    }
  };
  // A copy's choice: true or false, null with no record, undefined when malformed or
  // outside a regular folder.
  const copyChoice = other => {
    if (classifyIntentTarget(other) !== "regular-folder") return undefined;
    const raw = adapters.getTabValue(other, FOLDER_PIN_INTENT_KEY) ?? "";
    if (raw === "") return null;
    try {
      const value = JSON.parse(raw);
      return value?.schema === 1 && value.tabId === other.id && typeof value.explicit === "boolean" ? value.explicit : undefined;
    } catch { return undefined; }
  };
  const commitBaseline = (tab, entry, image, previous = snapshot(tab)) => {
    const copies = mirrors(tab).slice(1).map(tab => ({tab, before:tab._zenPinnedInitialState}));
    const afterWrite = () => {
      const next = snapshot(tab);
      next[0].copies = copies.filter(copy => {
        copy.written = copy.tab._zenPinnedInitialState;
        return copy.written !== copy.before && copy.written?.entry === entry;
      });
      return next;
    };
    try {
      host.gZenWindowSync.setPinnedInitialState(tab, entry, image);
      const next = afterWrite();
      if (next.length !== previous.length || next.some((item, index) =>
        item.tab !== previous[index].tab || item.owner?.entry !== entry)) {
        throw new Error("Unable to verify URL pin baseline");
      }
      return next;
    } catch (cause) {
      const partial = afterWrite();
      if (partial.length !== previous.length || partial.some((item, index) =>
        item.tab !== previous[index].tab || (item.owner !== previous[index].owner
          && item.owner?.entry !== entry)) || !restoreBaseline(tab, previous, partial)) {
        throw new AggregateError([cause], "URL pin baseline rollback failed");
      }
      throw cause;
    }
  };
  const adapters = {
    ready, classify, classifyIntentTarget, getLocation: location, reportError, coordinator, getIntentTargets: mirrors,
    refreshNativePresentation, getTabForBrowser: browser => host.gBrowser.getTabForBrowser?.(browser),
    notifyIntentChanged: tab => {
      refreshNativePresentation(tab);
      for (const target of mirrors(tab)) {
        const owner = target.ownerDocument?.defaultView ?? host;
        if (owner.CustomEvent) target.dispatchEvent?.(new owner.CustomEvent('BetterZenFoldersUrlPinChanged',{bubbles:true}));
        owner.gBrowser?._tabAttrModified?.(target,['better-zen-folders-url-pin']);
      }
    },
    classifyForRecovery: tab => classify(tab, {allowClosing: true}),
    getId: tab => tab?.id,
    waitForCreation: (tab, signal, waitForHistory = false) => new Promise(resolve => {
      let observer, completed = false, checking = false, recheck = false;
      const finish = value => { if (completed) return;completed = true;
        observer?.disconnect();host.gBrowser.removeTabsProgressListener?.(progress);
        host.removeEventListener("TabClose", close, true);
        signal?.removeEventListener("abort", abort);resolve(value); };
      const check = async () => {
        if (completed) return;
        if (checking) { recheck = true;return; }
        if (signal?.aborted || tab.closing || !tab.isConnected) finish(false);
        else if (tab.id) {
          if (!waitForHistory) return finish(true);
          checking = true;
          try {
            await host.gBrowser.TabStateFlusher.flush(tab.linkedBrowser);
            const state = getState(tab);
            if (!signal?.aborted && !tab.closing && state.entries?.[state.index - 1]?.url) finish(true);
          } catch (error) { reportError(error);finish(false); }
          finally { checking = false;if (recheck && !completed) { recheck = false;void check(); } }
        }
      };
      const progress = {
        onLocationChange: (browser, webProgress) => { if (browser === tab.linkedBrowser && webProgress.isTopLevel) void check(); },
        onStateChange: (browser, webProgress) => { if (browser === tab.linkedBrowser && webProgress.isTopLevel) void check(); },
      };
      const close = event => { if (event.target === tab) finish(false); };
      const abort = () => finish(false);
      observer = new host.MutationObserver(check);
      observer.observe(tab, {attributes: true, attributeFilter: ["id"]});
      if (waitForHistory) host.gBrowser.addTabsProgressListener(progress);
      host.addEventListener("TabClose", close, true);signal?.addEventListener("abort", abort, {once: true});check();
    }),
    isNativePinned: tab => tab?.pinned === true,
    // Zen 1.25 mirrors a move into this window from ZenWindowSync.sys.mjs
    // (#moveItemToMatchOriginal calls this window's gBrowser.zenHandleTabMove).
    isSyncMirror: () => String(new Error().stack).includes("/ZenWindowSync.sys.mjs:"),
    isConnected: tab => tab?.isConnected === true && !tab.closing,
    getSavedBaseline: tab => clone(tab?._zenPinnedInitialState ?? null),
    splitTabs: tab => tab.group?.hasAttribute("split-view-group") ? tab.group.tabs.filter(other => other !== tab) : [],
    savePinnedPage: tab => host.gZenWindowSync.setPinnedTabState(tab)?.catch(reportError),
    setRootPlacement: (tab, pinned) => {
      if (location(tab)) throw new Error("Cannot export a tab before native movement completes");
      if (pinned !== tab.pinned) host.gBrowser[pinned ? "pinTab" : "unpinTab"](tab);
      if (pinned !== tab.pinned) throw new Error("Unable to verify exported tab placement");
    },
    clearDuplicateState: tab => {
      for (const other of mirrors(tab)) {
        delete other._zenPinnedInitialState;
        host.SessionStore.setCustomTabValue(other, STICKY_TAB_KEY, "");
        // A duplicate must not replay the source tab's undo snapshot.
        host.SessionStore.setCustomTabValue(other, RESTORE_KEY, "");
      }
    },
    getTabValue: (tab, key) => host.SessionStore.getCustomTabValue(tab, key),
    setTabValue: (tab, key, value) => host.SessionStore.setCustomTabValue(tab, key, value),
    getStartupResetEnabled: () => host.Services.prefs.getBoolPref(
      "zen.pinned-tab-manager.restore-pinned-tabs-to-pinned-url", false),
    isRestorationReady: () => restorationReady && !host.closed,
    captureBaseline: snapshot, restoreBaseline, ownsBaseline,
    setSavedBaseline: (tab, baseline) => {
      if (!isValidUrlPinRecovery({explicit: true, baseline})) throw new Error("Invalid saved URL baseline");
      return commitBaseline(tab, clone(baseline.entry), baseline.image);
    },
    getCommandBlockReason: tab => {
      const raw = adapters.getTabValue(tab, FOLDER_PIN_INTENT_KEY);
      return mirrors(tab).some(other => adapters.getTabValue(other, FOLDER_PIN_INTENT_KEY) !== raw)
        ? "conflicting-intent" : null;
    },
    // A disagreement an explicit Pin URL or Unpin URL may settle: every copy sits in a
    // regular folder and holds a readable record (or none yet).
    canResolveConflict: tab => mirrors(tab).every(other => copyChoice(other) !== undefined),
    // Keep URL Unpinned may settle it: every copy says "ordinary" or nothing yet.
    canKeepUnpinned: tab => mirrors(tab).every(other => [null, false].includes(copyChoice(other))),
    hasPage: tab => {
      try { const state = getState(tab), url = state.entries?.[state.index - 1]?.url; return Boolean(url) && url !== "about:blank"; }
      catch { return false; }
    },
    promptBaselineUrl(tab) {
      const value = {value: tab._zenPinnedInitialState?.entry?.url ?? ""};
      return host.Services.prompt.prompt(host, "Edit Pinned URL",
        "Change the saved address only. Use Reset to Pinned URL to open it.",
        value, null, {value: false}) ? value.value : null;
    },
    setCurrentAsBaseline(tab, options) { return adapters.writeBaseline(tab, undefined, options); },
    setUrlAsBaseline(tab, input) {
      try {
        if (typeof input !== "string" || !input.trim()) throw new Error("Enter a valid URL");
        const uri = host.Services.uriFixup
          ? host.Services.uriFixup.getFixupURIInfo(input.trim(),
            host.Ci.nsIURIFixup.FIXUP_FLAG_FIX_SCHEME_TYPOS).preferredURI
          : host.Services.io.newURI(input.trim());
        // Editing a destination is not permission to execute script or target
        // privileged browser chrome. Normal navigable page schemes only.
        if (!uri || !["http", "https", "file", "about", "moz-extension", "ftp"].includes(uri.scheme)) {
          throw new Error("Unsupported pinned URL");
        }
        return adapters.writeBaseline(tab, uri.spec);
      } catch (error) { return Promise.reject(error); }
    },
    async writeBaseline(tab, editedUrl, {resolving = false, stillCurrent, newTab = false} = {}) {
      const conflict = () => {
        const reason = adapters.getCommandBlockReason(tab);
        return Boolean(reason) && !(resolving && reason === "conflicting-intent" && adapters.canResolveConflict(tab));
      };
      if (conflict()) throw new Error("URL pin mirrors have conflicting intent");
      if (classify(tab) !== "regular-folder" || !adapters.isRestorationReady()
          || adapters.getStartupResetEnabled()) throw new Error("URL pin capture is not ready");
      const id = tab.id, folder = location(tab), previous = snapshot(tab);
      // Native setPinnedTabState mutates in finally(), even after a failed
      // flush. Flush ourselves and commit only after a successful read.
      if (editedUrl === undefined && !tab.hasAttribute("pending")) {
        // A new tab can redirect while its first history entry is being
        // saved. Read once more in that case. A manual pin or update is
        // specific to the page the user picked and must never follow it.
        for (let attempt = 0; ; attempt++) {
          const page = tab.linkedBrowser?.currentURI?.spec;
          if (flushTab) await flushTab(tab);
          else await host.gBrowser.TabStateFlusher.flush(tab.linkedBrowser);
          if (stillCurrent && !stillCurrent()) return null;
          if (tab.linkedBrowser?.currentURI?.spec === page) break;
          if (!newTab || attempt > 0) return null;
        }
      }
      const current = snapshot(tab);
      if (tab.id !== id || location(tab) !== folder || classify(tab) !== "regular-folder"
          || adapters.getStartupResetEnabled() || !adapters.isRestorationReady()
          || conflict()
          || current.length !== previous.length || current.some((entry, index) =>
            entry.tab !== previous[index].tab || entry.owner !== previous[index].owner)) {
        throw new Error("URL pin capture changed while flushing");
      }
      const state = getState(tab), saved = editedUrl === undefined ? state.entries?.[state.index - 1]
        : {url: editedUrl, title: tab.zenStaticLabel ?? editedUrl};
      if (!saved || typeof saved.url !== "string" || !saved.url.length) {
        throw new Error("URL pin capture has no current history entry");
      }
      // Zen's placeholder for a tab not loaded yet is never captured as a new pinned
      // address. Addresses saved earlier are re-applied as they are (setSavedBaseline).
      if (saved.url === "about:blank") throw new Error("A blank page can't be the pinned URL");
      const entry = {url: saved.url, title: saved.title ?? tab.label ?? ""};
      return commitBaseline(tab, entry, editedUrl === undefined ? state.image : tab.zenStaticIcon, previous);
    },
    async resetToBaseline(tab) {
      const url = tab._zenPinnedInitialState?.entry?.url;
      if (!url || typeof nativeReset !== "function") throw new Error("No native pinned URL reset available");
      Reflect.apply(nativeReset, host.gZenPinnedTabManager, [tab]);
      const state = getState(tab);
      if (state.entries?.length !== 1 || state.entries[0]?.url !== url) {
        throw new Error("Unable to verify pinned URL reset");
      }
    },
    async closeTabs(tabs, event) {
      // Native removeTabs returns void. Keep permission prompts and SessionStore
      // undo intact, then inspect actual removal instead of trusting that return.
      host.gBrowser.removeTabs(tabs, {animate: true, triggeringEvent: event});
      return tabs.every(tab => tab.closing || !tab.isConnected);
    },
    async unloadTabs(tabs) {
      const accepted = await host.gBrowser.explicitUnloadTabs(tabs);
      return accepted === true && tabs.every(tab => tab.hasAttribute("pending"));
    },
  };
  return adapters;
}

/** Owned runtime entry points, separate from migration/presentation. Kept
 * uninstalled by bootstrap until the full capability contract is established. */
export class FolderPinNativeHooks {
  constructor(host, policy, adapters, onResult = () => {}) {
    this.host = host;
    this.policy = policy;
    this.adapters = adapters;
    this.onResult = onResult;
    this.active = false;
    this.generation = 0;
    this.owned = [];
    this.onAbort = () => this.destroy();
    // The X and the tab context menu bypass cmd_close. Leave both native
    // unless a tab Zen is about to remove has an unresolved URL pin.
    this.onCloseClick = event => {
      if (event.button !== 0 || !event.target?.classList?.contains("tab-close-button")
          || event.getModifierState?.("Accel")) return;
      this.checkDirectClose(event, event.target.closest?.("tab"));
    };
    this.onCommand = event => {
      if (!this.active) return;
      if (event.target?.id === "context_closeTab") {
        this.checkDirectClose(event, this.host.TabContextMenu?.contextTab);
        return;
      }
      if (event.target !== this.host.document.getElementById("cmd_close")) return;
      const tab = this.host.gBrowser.selectedTab;
      if (this.host.gBrowser.multiSelectedTabsCount) {
        // Zen's bound handler can close the active pin even when the keyboard
        // command excludes pins from bulk removal. Keep safe mixed selections native.
        const active = tab.group?.hasAttribute?.("split-view-group") ? tab.group.tabs : [tab];
        const targets = event.ctrlKey || event.metaKey || event.altKey ? active : this.host.gBrowser.selectedTabs;
        if (!this.canClose(targets)) return this.consume(event);
        if (alwaysCloseFolderTabs(this.adapters)) return;
      }
      if (!this.isFolder(tab)) return;
      if (!alwaysCloseFolderTabs(this.adapters)) {
        // Zen bound the keyboard handler before our wrapper was installed.
        // Only replace it when a saved but unpinned address needs protection.
        const options = this.zenCloseOptions(event, [tab], {});
        if (options?.behavior) {
          this.consume(event);
          void this.host.gZenPinnedTabManager.onCloseTabShortcut(event, tab, options);
        }
        return;
      }
      this.consume(event);
      void this.complete(() => this.policy.close([tab], event));
    };
  }
  isFolder(tab) { return this.adapters.classify(tab) === "regular-folder"; }
  zenCloseOptions(event, tabs, options) {
    // Zen expands a split and resets every pane, including old addresses
    // retained for undo after Unpin URL. Keep its unload/switch actions.
    const targets = tabs.flatMap(t => t.group?.hasAttribute?.("split-view-group") ? t.group.tabs : [t]);
    if (!this.canClose(targets)) {
      this.consume(event);
      return null;
    }
    const behavior = options.behavior ?? this.host.Services.prefs.getStringPref(
      "zen.pinned-tab-manager.close-shortcut-behavior", "switch");
    if (!behavior.startsWith("reset") || targets.every(t => !this.isFolder(t)
        || (this.policy.store.read(t).explicit && !this.policy.blocked(t)))) return options;
    if (behavior === "reset") {
      this.consume(event);
      return null;
    }
    return {...options, behavior: behavior.replace(/^reset-/, "")};
  }
  checkDirectClose(event, tab) {
    if (!tab || event.defaultPrevented) return;
    if (!this.canClose(tab.multiselected ? this.host.gBrowser.selectedTabs : [tab])) this.consume(event);
  }
  canClose(tabs) {
    if (!this.active) return true;
    for (const tab of tabs) {
      if (!this.isFolder(tab)) continue;
      const reason = this.policy.coordinator.locks.has(this.adapters.getId(tab))
        ? 'busy' : this.policy.blocked(tab, {closing:true});
      if (!reason) continue;
      void this.complete(() => ({ok:false, reason}));
      return false;
    }
    return true;
  }
  consume(event) {
    event?.preventDefault?.();
    if (event?.stopImmediatePropagation) event.stopImmediatePropagation();
    else event?.stopPropagation?.();
  }
  async complete(operation) {
    const generation = this.generation;
    const outcome = await operation();
    if (this.active && this.generation === generation) {
      try { this.onResult(outcome); } catch (error) { this.adapters.reportError(error); }
    }
    return outcome;
  }
  wrap(name, route) {
    const owner = this.host.gZenPinnedTabManager;
    const original = owner[name];
    if (typeof original !== "function") throw new Error(`Missing native pin entry: ${name}`);
    const descriptor = Object.getOwnPropertyDescriptor(owner, name);
    const hooks = this;
    const generation = this.generation;
    const wrapper = function(...args) {
      if (!hooks.active || hooks.generation !== generation) return Reflect.apply(original, this, args);
      return route(args, (...replacement) => Reflect.apply(original, this, replacement.length ? replacement : args));
    };
    Object.defineProperty(owner, name, {value: wrapper, writable: true, configurable: true,
      enumerable: descriptor?.enumerable ?? true});
    this.owned.push({owner, name, descriptor, wrapper});
  }
  start(signal) {
    if (this.active || signal?.aborted || !this.policy.active
        || this.adapters.getStartupResetEnabled() !== false
        || this.adapters.isRestorationReady() !== true) return;
    this.active = true;
    try {
      this.wrap("resetPinnedTab", ([tab], native) => {
        const target = tab ?? this.host.TabContextMenu?.contextTab;
        return this.isFolder(target) ? this.complete(() => this.policy.reset(target)) : native();
      });
      for (const name of ['onLocationChange','pinHasChangedUrl']) {
        if (typeof this.host.gZenPinnedTabManager[name] !== 'function') continue;
        this.wrap(name, ([value, progress], native) => {
          const tab = name === 'onLocationChange' ? this.adapters.getTabForBrowser?.(value) : value;
          if (!this.isFolder(tab)) return native();
          if (name !== 'onLocationChange' || progress?.isTopLevel) this.adapters.refreshNativePresentation?.(tab);
        });
      }
      for (const [name, action] of [["editPinnedUrl", "edit"], ["replacePinnedUrlWithCurrent", "update"]]) {
        this.wrap(name, ([tab], native) => {
          const target = tab ?? this.host.TabContextMenu?.contextTab;
          return this.isFolder(target) ? this.complete(() => this.policy[action](target)) : native();
        });
      }
      this.wrap("onCloseTabShortcut", ([event, selected, options = {}], native) => {
        const selectedTabs = selected ?? this.host.gBrowser.selectedTab;
        const tabs = Array.isArray(selectedTabs) ? selectedTabs : [selectedTabs];
        if (!tabs.some(tab => this.isFolder(tab))) return native();
        if (!alwaysCloseFolderTabs(this.adapters) && !options.alwaysUnload && !options.folderToUnload && !options.noClose) {
          const adjusted = this.zenCloseOptions(event, tabs, options);
          if (!adjusted) return;
          return adjusted === options ? native() : native(event, selected, adjusted);
        }
        this.consume(event);
        const folders = tabs.filter(tab => this.isFolder(tab)), roots = tabs.filter(tab => !this.isFolder(tab));
        if (roots.some(tab => this.adapters.classify(tab) !== 'root')) {
          return this.complete(() => ({ok:false,reason:'unsupported-mixed-targets'}));
        }
        const unload = options.alwaysUnload || options.folderToUnload || options.noClose;
        const generation = this.generation;
        return this.complete(async () => {
          const result = await (unload ? this.policy.unload(folders) : this.policy.close(folders,event));
          if (!result.ok || !roots.length) return result;
          if (!this.active || this.generation !== generation) return {ok:false,reason:'cancelled'};
          // Never pass folder constituents to native's split/reset expansion.
          if (roots.some(tab => this.adapters.classify(tab) !== 'root')) return {ok:false,reason:'changed-targets'};
          if (unload) return await this.adapters.unloadTabs(roots) === true ? {ok:true} : {ok:false,reason:'refused'};
          const ordinary = roots.filter(tab => this.adapters.isNativePinned?.(tab) === false);
          const pinned = roots.filter(tab => !ordinary.includes(tab));
          if (ordinary.length && await this.adapters.closeTabs(ordinary,event) !== true) return {ok:false,reason:'refused'};
          if (!this.active || this.generation !== generation) return {ok:false,reason:'cancelled'};
          if (pinned.length) await native(event,pinned,options);
          return {ok:true,reason:'native-targets-dispatched'};
        });
      });
      this.wrap("_onTabResetPinButton", ([event, tab], native) => {
        if (!this.isFolder(tab)) return native();
        this.consume(event);
        // Native Accel duplicates then resets through a private callback. Do not
        // let that path bypass intent; the duplicate lifecycle is a rollout gate.
        if (event?.getModifierState?.("Accel")) {
          return this.complete(() => ({ok: false, reason: "unsupported-modified-reset"}));
        }
        return this.complete(() => this.policy.reset(tab));
      });
      // Zen bound its original handler before Sine loaded. A method wrapper
      // alone cannot protect keyboard Close, so capture that command earlier.
      this.host.document.addEventListener("command", this.onCommand, true);
      this.host.gBrowser.tabContainer?.addEventListener?.("click", this.onCloseClick, true);
      this.signal = signal;
      signal?.addEventListener("abort", this.onAbort, {once: true});
    } catch (error) {
      this.destroy();
      this.adapters.reportError(error);
    }
  }
  destroy() {
    this.active = false;
    this.generation++;
    this.signal?.removeEventListener("abort", this.onAbort);
    this.signal = null;
    this.host.document.removeEventListener("command", this.onCommand, true);
    this.host.gBrowser.tabContainer?.removeEventListener?.("click", this.onCloseClick, true);
    for (const {owner, name, descriptor, wrapper} of this.owned.reverse()) {
      if (owner[name] !== wrapper) continue;
      if (descriptor) Object.defineProperty(owner, name, descriptor);
      else delete owner[name];
    }
    this.owned = [];
  }
}

/** Consent is independent of per-tab conversion. Failed/malformed records stay
 * unresolved and are never labelled as a completed migration. */
export class FolderPinActivation {
  constructor(adapters, store) { this.adapters = adapters;this.store = store;this.generation = 0;this.active = false; }
  start() {
    if (this.operation) return this.operation;
    this.active = true;const generation = this.generation;
    const current = () => this.active && generation === this.generation;
    this.operation = (async () => {
      const a = this.adapters;
      if (!await a.ready || !current()) return {ok:false,reason:'cancelled'};
      if (!a.isRestorationReady()) return {ok:false,reason:'not-ready'};
      if (!a.hasConsent() || a.getStartupResetEnabled() !== false) {
        const accepted = await a.requestConsent({startupReset:a.getStartupResetEnabled() !== false,first:!a.hasConsent()});
        if (!current()) return {ok:false,reason:'cancelled'};
        if (!accepted) { a.disableFeature();return {ok:false,reason:'declined'}; }
        if (a.getStartupResetEnabled() !== false) a.setStartupResetOff();
        if (a.getStartupResetEnabled() !== false) return {ok:false,reason:'startup-reset-enabled'};
        a.acceptConsent();
      }
      this.cleanup = a.install();
      let migrated = 0, unresolved = 0, conflicting = 0;
      for (const tab of a.listTabs()) {
        if (!current() || !a.isRestorationReady() || a.getStartupResetEnabled() !== false) return {ok:false,reason:'cancelled'};
        const scope = a.classify(tab);
        if (scope !== 'regular-folder' && scope !== 'root') continue;
        try {
          const targets = [...new Set(a.getIntentTargets?.(tab) ?? [tab])];
          const records = targets.map(target => this.store.read(target));
          if (scope === 'root') {
            const record = this.store.read(tab);
            // Only settled roots have unambiguous native pin semantics while
            // the feature was absent. Mixed placement across mirrors is not a
            // trustworthy root boundary and must not silently change intent.
            if (record.status !== 'known') continue;
            if (targets.some(target=>(a.classifyIntentTarget ?? a.classify)(target) !== 'root')) { unresolved++;continue; }
            const native = a.isNativePinned?.(tab);
            if (typeof native !== 'boolean') continue;
            if (records.some(other=>other.status === 'invalid')
                || targets.some(target=>a.isNativePinned(target) !== native)) { unresolved++;continue; }
            if (records.some(other=>other.status !== 'known' || other.explicit !== native)) this.store.write(tab,native);
            continue;
          }
          const choices = new Set(records.filter(record=>record.status === 'known').map(record=>record.explicit));
          if (records.some(record=>record.status === 'invalid')) { unresolved++;continue; }
          // Valid copies that disagree (0.3.38 saved a choice on one window's copy
          // only) are never overwritten here: a record carries no time, so no window
          // knows which choice is newer. Only that tab's other commands wait; an
          // explicit Pin URL or Unpin URL on it settles every copy. No alert.
          if (choices.size > 1) { conflicting++;continue; }
          if (records.some(record=>record.status === 'missing')) {
            // A previously saved choice in another window defeats a legacy default,
            // written only when every copy sits in a regular folder.
            if (targets.some(target=>(a.classifyIntentTarget ?? a.classify)(target) !== 'regular-folder')) { unresolved++;continue; }
            this.store.write(tab,choices.size ? [...choices][0] : false);migrated++;
          }
          a.refreshNativePresentation?.(tab);
        } catch (error) { unresolved++;a.reportError(error); }
      }
      if (!current()) return {ok:false,reason:'cancelled'};
      return {ok:true,migrated,unresolved,conflicting};
    })().catch(error => {
      if (!current()) return {ok:false,reason:'cancelled'};
      this.cleanup?.();this.cleanup = null;this.adapters.reportError(error);return {ok:false,reason:'failed'};
    });
    return this.operation;
  }
  destroy() {
    this.active = false;this.generation++;this.cleanup?.();this.cleanup = null;this.operation = null;
  }
}

/** Browser wiring stays inside the existing controller lifetime. The native
 * startup preference is changed only by the clearly labelled consent action. */
export class FolderPinRuntime {
  constructor(host, preferences) {
    Object.assign(this,{host,preferences});this.active = false;this.generation = 0;
    this.onAbort = () => this.destroy();
    this.onNativePreference = {observe:()=>{
      if (this.active && !this.changingPreference && this.adapters?.getStartupResetEnabled()) void this.enable();
    }};
  }
  reportError(error) { this.host.console?.error?.('Better Zen Folders URL pins:',error); }
  unavailable(reason) {
    this.result = {ok:false,reason};
    const document = this.host.document;
    if (!document?.createElementNS || !document.documentElement?.appendChild) return;
    // Popups have no folders to pin, so they never show it. Elsewhere it is a
    // one-time notice: once shown in any window, later windows stay quiet.
    const chromeHidden = String(document.documentElement.getAttribute?.('chromehidden') ?? '');
    if (this.host.toolbar?.visible === false || /\b(toolbar|extrachrome)\b/.test(chromeHidden)) return;
    const prefs = this.host.Services?.prefs, shownKey = 'better-zen-folders.url-pins-unavailable-notice-shown';
    try { if (prefs?.getBoolPref?.(shownKey,false)) return;prefs?.setBoolPref?.(shownKey,true); }
    catch (error) { this.reportError(error); }
    const notice = this.notice = document.createElementNS('http://www.w3.org/1999/xhtml','div');
    notice.className = 'better-zen-folders-url-pin-status';
    notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');notice.setAttribute('data-bzf-error','true');
    notice.textContent = reason === 'unsupported-window-mode'
      ? 'Pinned URLs in Folders is not available in private or unsynchronised windows. Native Zen pin behaviour remains in effect here; saved choices have not been changed.'
      : 'Pinned URLs in Folders is not available with this window’s native browser capabilities. Native Zen pin behaviour remains in effect here; saved choices have not been changed.';
    const dismiss = document.createElementNS('http://www.w3.org/1999/xhtml','button');
    dismiss.type = 'button';dismiss.textContent = 'Dismiss';dismiss.setAttribute('aria-label','Dismiss URL pin message');
    dismiss.addEventListener('click',()=>notice.remove());notice.appendChild(dismiss);
    document.documentElement.appendChild(notice);
  }
  start(signal) {
    if (this.active || signal?.aborted) return;
    this.active = true;this.signal = signal;signal?.addEventListener('abort',this.onAbort,{once:true});
    this.roots = new FolderPinRootIntegration(this.host,this.preferences);this.roots.start(signal);
    this.unsubscribe = this.preferences.subscribe('folderUrlPinsEnabled',enabled => { if (enabled) void this.enable();else this.disable(); });
    this.host.Services?.prefs?.addObserver?.('zen.pinned-tab-manager.restore-pinned-tabs-to-pinned-url',this.onNativePreference);
    if (this.preferences.get('folderUrlPinsEnabled')) void this.enable();
  }
  async enable() {
    this.disable();
    if (!this.active || !this.preferences.get('folderUrlPinsEnabled')) return;
    const generation = this.generation;
    const host = this.host, prefs = host.Services?.prefs;
    if (host.gZenWorkspaces?.privateWindowOrDisabled === true || host.gZenPinnedTabManager?.enabled === false) {
      this.unavailable('unsupported-window-mode');return;
    }
    if (!host.gZenPinnedTabManager || !host.gZenWindowSync || !host.SessionStore || !prefs || !host.Services.prompt
        || typeof prefs.addObserver !== 'function' || typeof prefs.removeObserver !== 'function') {
      this.unavailable('unsupported-native-capabilities');return;
    }
    const a = this.adapters = createBrowserFolderPinAdapters(host);
    a.preferences = this.preferences;
    a.reportError = error => this.reportError(error);
    this.store = new FolderPinIntentStore(a);
    const consentKey = 'better-zen-folders.folder-url-pins-consent-version';
    const activation = this.activation = new FolderPinActivation({...a,
      listTabs:()=>Array.from(host.gZenWorkspaces.allStoredTabs ?? host.gBrowser.tabs),
      hasConsent:()=>prefs.getIntPref(consentKey,0) === 1,
      requestConsent:async ({startupReset,first})=>{
        if (a.coordinator.consentPrompt) return a.coordinator.consentPrompt;
        let resolve;
        const pending = a.coordinator.consentPrompt = new Promise(r=>resolve=r);
        try {
          const prompt = host.Services.prompt;
          const message = (first ? 'Better Zen Folders can make tabs in folders work like ordinary tabs: they stay on the page you left them on. Only tabs you mark with Pin URL keep an address to return to.\n\nFolder tabs that don\u2019t have a Pin URL choice yet start as ordinary tabs. To pin one, right-click it and choose Pinned URL \u2192 Pin URL. Sticky choices don\u2019t change.\n\n' : '')
            + (startupReset ? 'This also turns off Zen\u2019s setting \u201cRestore pinned tabs to their originally pinned URL on startup\u201d. That setting covers pinned tabs in every Space, so pinned tabs outside folders also stop going back to their pinned address when Zen starts. They keep that address, and you can still reset a tab by hand.\n\n' : 'You can still reset a tab to its pinned address by hand.\n\n')
            + 'Not Now keeps Zen\u2019s own behaviour; you can turn this on later with the Pinned URLs in Folders setting. If you turn it off later, Zen\u2019s startup setting stays as it is and your Pin URL choices are kept.';
          const flags = prompt.BUTTON_POS_0 * prompt.BUTTON_TITLE_IS_STRING
            + prompt.BUTTON_POS_1 * prompt.BUTTON_TITLE_IS_STRING + prompt.BUTTON_POS_1_DEFAULT;
          const accepted = prompt.confirmEx(host,'Pinned URLs in Folders',message,flags,
            startupReset ? 'Turn Off Startup Reset and Enable' : 'Enable Pinned URLs in Folders','Not Now',null,null,{value:false}) === 0;
          resolve(accepted);
        } catch (error) { resolve(false);throw error; }
        finally { if (a.coordinator.consentPrompt === pending) delete a.coordinator.consentPrompt; }
        return pending;
      },
      acceptConsent:()=>prefs.setIntPref(consentKey,1),
      disableFeature:()=>prefs.setStringPref(PREFERENCE_DEFINITIONS.folderUrlPins.property,'off'),
      setStartupResetOff:()=>{
        this.changingPreference = true;
        try { prefs.setBoolPref('zen.pinned-tab-manager.restore-pinned-tabs-to-pinned-url',false); }
        finally { this.changingPreference = false; }
      },
      install:()=>{
        const controller = new host.AbortController();
        const policy = this.policy = new FolderPinPolicy(a,this.store);
        const lifecycle = this.lifecycle = new FolderPinLifecycle(a,this.store,policy);
        const presentation = this.presentation = new FolderPinPresentation(host,this.preferences,this.store,policy);
        const hooks = this.hooks = new FolderPinNativeHooks(host,policy,a,result=>{
          if (!result.ok) presentation.run(()=>result);else presentation.refresh();
        });
        const origins = this.origins = new FolderPinOriginHooks(host,lifecycle,a,this.preferences);
        const cleanup = ()=>{
          controller.abort();presentation.destroy();origins.destroy();hooks.destroy();lifecycle.destroy();policy.destroy();
          if (host.__betterZenFoldersFolderPins === this) delete host.__betterZenFoldersFolderPins;
        };
        try {
          policy.start(controller.signal);lifecycle.start();hooks.start(controller.signal);
          if (!hooks.active) throw new Error('Native URL-pin protection could not be installed');
          origins.start(controller.signal);presentation.start(controller.signal);
          host.__betterZenFoldersFolderPins = this;
          return cleanup;
        } catch (error) { cleanup();throw error; }
      },
    },this.store);
    const result = await activation.start();
    if (!this.active || this.generation !== generation) return;
    this.result = result;this.presentation?.refresh();
    if ((result.ok && result.unresolved) || (!result.ok && !['declined','cancelled'].includes(result.reason))) {
      host.Services.prompt.alert(host,'Pinned URLs in Folders',result.ok
        ? `${result.unresolved} folder tab(s) have unreadable or unsaved URL-pin data. Those tabs have not been converted. Their pin commands are unavailable until the problem is resolved.`
        : `Pinned URLs in Folders could not be turned on (${result.reason}). Do not rely on ordinary-folder pin behaviour in this window. Saved choices have been retained.`);
    }
  }
  disable() {
    this.generation++;this.activation?.destroy();this.activation = null;this.result = null;
    this.notice?.remove();this.notice = null;
  }
  destroy() {
    if (!this.active) return;
    this.active = false;this.disable();this.roots?.destroy();this.unsubscribe?.();this.signal?.removeEventListener('abort',this.onAbort);
    this.host.Services?.prefs?.removeObserver?.('zen.pinned-tab-manager.restore-pinned-tabs-to-pinned-url',this.onNativePreference);
  }
}

const URL_PIN_PATH = "M16 3H8L9 10L5 14V16H11V22H13V16H19V14L15 10Z";
const URL_PIN_IMAGE = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="context-fill" d="${URL_PIN_PATH}"/></svg>`)}`;
const URL_PIN_COMMAND_IMAGES = Object.fromEntries(Object.entries({
  'reset-url':'M12 4a8 8 0 1 1-7.5 5.2L2 7h7v7L6 11a6 6 0 1 0 6-5Z',
  'edit-url':'M3 17v4h4L20 8l-4-4Zm15-15 4 4-2 2-4-4Z',
  'update-url':'M3 3h18v18H3Zm2 2v4h14V5Zm0 6v8h14v-8Zm6 1h2v2h2v2h-2v2h-2v-2H9v-2h2Z',
}).map(([name,path])=>[name,`data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="context-fill" d="${path}"/></svg>`)}`]));

/** Native root placement is independent of folder URL intent and its consent.
 * The optional badge calls native Unpin; it never invents a second pin area. */
export class FolderPinRootIntegration {
  constructor(host,preferences) {
    Object.assign(this,{host,preferences});this.active = false;this.buttons = new Map();
    this.onRefresh = () => this.refresh();this.onAbort = () => this.destroy();
    this.onMenu = event => { if (event.target === this.menu) this.showMenu(); };
    this.onMenuHidden = event => { if (event.target === this.menu) this.restoreMenu(); };
    this.onGesture = event => {
      const button = event.target?.closest?.('.better-zen-folders-url-pin'),tab = button?._bzfRootPinTab;
      if (!this.active || !tab || this.buttons.get(tab) !== button) return;
      if (['keydown','keypress','keyup'].includes(event.type)) {
        if (['Enter',' '].includes(event.key) && !event.ctrlKey && !event.altKey && !event.metaKey) event.stopImmediatePropagation();
        return;
      }
      if (event.button === 2) return;
      event.preventDefault();event.stopImmediatePropagation();
      if (event.type === 'click' && event.button === 0) {
        const result = this.unpin(tab);
        if (!result.ok) this.host.console?.error?.('Better Zen Folders native root Unpin',result.reason);
      }
    };
  }
  isRoot(tab) {
    return tab?.localName === 'tab' && tab.isConnected && !tab.closing && tab.pinned
      && !tab.hasAttribute('zen-essential') && !tab.hasAttribute('zen-empty-tab') && !tab.closest('zen-folder');
  }
  unpin(tab) {
    if (!this.active || !this.isRoot(tab)) return {ok:false,reason:'unsupported'};
    const id = tab.id;
    try {
      this.host.gBrowser.unpinTab(tab);
      return tab.isConnected && !tab.closing && tab.id === id && !tab.pinned && !tab.closest('zen-folder')
        ? {ok:true} : {ok:false,reason:'native-unpin-refused'};
    } catch (error) { this.host.console?.error?.(error);return {ok:false,reason:'native-unpin-refused'}; }
    finally { this.refresh(); }
  }
  refresh() {
    if (!this.active) return;
    const wanted = new Set();
    if (this.preferences.get('showRootPinBadge') === true) for (const tab of this.host.gBrowser.tabs ?? []) {
      if (!this.isRoot(tab)) continue;
      const content = tab.querySelector('.tab-content');if (!content) continue;
      wanted.add(tab);
      if (this.buttons.has(tab)) continue;
      const button = this.host.document.createElementNS('http://www.w3.org/1999/xhtml','button');
      button.type = 'button';button.className = 'better-zen-folders-url-pin';button._bzfRootPinTab = tab;
      button.setAttribute('aria-label','Unpin Tab');button.setAttribute('title','Unpin Tab');button.setAttribute('draggable','false');
      const svg = this.host.document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
      const path = this.host.document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',URL_PIN_PATH);
      svg.appendChild(path);button.appendChild(svg);content.insertBefore(button,content.querySelector('.tab-label-container'));
      this.buttons.set(tab,button);
    }
    for (const [tab,button] of this.buttons) if (!wanted.has(tab)) {button.remove();this.buttons.delete(tab);}
  }
  restoreMenu() {
    for (const id of ['context_unpinTab','context_unpinSelectedTabs']) setBzfCommandIcon(this.host.document.getElementById(id),null,'off',this.host);
  }
  showMenu() {
    if (!this.active) return;
    this.restoreMenu();const tab = this.host.TabContextMenu?.contextTab;
    const targets = tab?.multiselected ? Array.from(this.host.gBrowser.selectedTabs ?? []) : [tab];
    if (!targets.length || !targets.every(item=>this.isRoot(item))) return;
    for (const id of ['context_unpinTab','context_unpinSelectedTabs']) setBzfCommandIcon(this.host.document.getElementById(id),URL_PIN_IMAGE,this.preferences.get('commandIconMode'),this.host);
  }
  start(signal) {
    if (this.active || signal?.aborted || typeof this.host.document?.getElementById !== 'function'
        || !this.host.gBrowser?.tabContainer || typeof this.host.MutationObserver !== 'function') return;
    this.active = true;this.signal = signal;signal?.addEventListener('abort',this.onAbort,{once:true});
    this.events = ['TabPinned','TabUnpinned','TabMove','TabClose','SSTabRestored'];
    this.gestures = ['pointerdown','mousedown','mouseup','click','dblclick','auxclick','dragstart','keydown','keypress','keyup'];
    for (const name of this.events) this.host.addEventListener(name,this.onRefresh,true);
    for (const name of this.gestures) this.host.addEventListener(name,this.onGesture,true);
    this.systemOptions = {capture:true,mozSystemGroup:true};
    for (const name of ['keydown','keypress','keyup']) this.host.addEventListener(name,this.onGesture,this.systemOptions);
    this.menu = this.host.document.getElementById('tabContextMenu');
    this.menu?.addEventListener('popupshowing',this.onMenu);this.menu?.addEventListener('popuphidden',this.onMenuHidden);
    this.unsubscribes = [this.preferences.subscribe?.('showRootPinBadge',this.onRefresh),
      this.preferences.subscribe?.('commandIconMode',()=>this.showMenu())];
    this.observer = new this.host.MutationObserver(records => { if (isRelevantTabStripMutation(records)) this.refresh(); });
    this.observer.observe(this.host.gBrowser.tabContainer,{subtree:true,childList:true,attributes:true,attributeFilter:['pinned','zen-essential']});
    this.refresh();
  }
  destroy() {
    if (!this.active) return;this.active = false;this.signal?.removeEventListener('abort',this.onAbort);
    this.observer?.disconnect();for (const unsubscribe of this.unsubscribes ?? []) unsubscribe?.();
    for (const name of this.events ?? []) this.host.removeEventListener(name,this.onRefresh,true);
    for (const name of this.gestures ?? []) this.host.removeEventListener(name,this.onGesture,true);
    for (const name of ['keydown','keypress','keyup']) this.host.removeEventListener(name,this.onGesture,this.systemOptions);
    this.menu?.removeEventListener('popupshowing',this.onMenu);this.menu?.removeEventListener('popuphidden',this.onMenuHidden);
    this.restoreMenu();for (const button of this.buttons.values()) button.remove();this.buttons.clear();
  }
}

/** Presentation never persists intent itself. Badges identify one tab, even in
 * split views, and never share the favicon/Sticky action surface. */
export class FolderPinPresentation {
  constructor(host, preferences, store, policy) {
    Object.assign(this, {host, preferences, store, policy});
    this.adapters = policy.adapters;
    this.buttons = new Map();this.commands = new Map();this.hiddenNative = new Map();
    this.active = false;this.scheduled = false;
    this.grace = new FolderPinUnpinGrace({...this.adapters,
      setTimer: (fn, ms) => host.setTimeout(fn, ms), clearTimer: id => host.clearTimeout(id)},
      store, policy, () => this.refresh(), result => { void this.run(() => result); });
    this.onGesture = event => {
      const button = event.target?.closest?.('.better-zen-folders-url-pin');
      const tab = button?._bzfUrlPinTab;
      // Text nodes (including native drag origins) have no closest(). Without
      // a real tab, undefined === Map.get(undefined) falsely claims the gesture.
      if (!this.active || !tab || this.buttons.get(tab) !== button) return;
      if (['keydown','keypress','keyup'].includes(event.type)) {
        if (['Enter',' '].includes(event.key) && !event.ctrlKey && !event.altKey && !event.metaKey) event.stopImmediatePropagation();
        return; // Let the native HTML button emit one keyboard click.
      }
      if (event.button === 2) return;
      event.preventDefault();event.stopImmediatePropagation();
      if (event.type === 'click' && event.button === 0) void this.unpin(tab);
    };
    this.onEvent = event => {
      const tab = event.type === 'TabUngrouped' ? event.detail : event.target;
      if (['TabMove','TabClose','TabUngrouped','TabGrouped','TabPinned','TabUnpinned'].includes(event.type)) this.grace.cancel(tab);
      if (tab?.closing) {
        // Leave the badge on the fading row so its title doesn't jump left.
        // This tab is leaving the DOM. Other tabs' pin state hasn't changed.
        this.buttons.delete(tab);
        return;
      }
      this.schedule();
    };
    this.onMenu = event => { if (event.target === this.menu) this.showMenu(); };
    this.onMenuHidden = event => { if (event.target === this.menu) this.restoreMenu(); };
    this.onAbort = () => this.destroy();
  }
  async run(action) {
    let result;
    try { result = await action(); }
    catch (error) { this.adapters.reportError(error);result = {ok:false,reason:'failed'}; }
    if (this.active) {
      const cancelled = !result?.ok && result?.reason === 'cancelled';
      const recovery = 'Check Pinned URL in the tab menu. If its commands are disabled, save any addresses you need, then temporarily choose Every Tab under Pinned URLs in Folders to close the tab.';
      const errors = {
        'unknown-intent': 'Zen could not verify the pinned address. ' + recovery,
        'uncertain-state': 'Zen could not verify the last change to the pinned address. ' + recovery,
        'conflicting-intent': 'Zen windows disagree about this pin. Choose Pin URL or Unpin URL again to update both.',
        busy: 'Zen is still saving a change to this tab. Try again in a moment.',
        cancelled: 'Pinned address change cancelled.',
      };
      this.status.textContent = result?.ok ? (result.reason === 'pending' ? 'URL unpinning pending. Activate the pin again to cancel.'
        : result.reason === 'cancelled' ? 'URL unpinning cancelled.' : 'URL pin action completed.')
        : errors[result?.reason] ?? 'Zen could not complete the action. Check the tab’s pinned address before trying again.';
      if (!result?.ok && !cancelled) {
        this.status.setAttribute('data-bzf-error','true');
        const dismiss = this.host.document.createElementNS('http://www.w3.org/1999/xhtml','button');
        dismiss.type = 'button';dismiss.textContent = 'Dismiss';dismiss.setAttribute('aria-label','Dismiss URL pin message');
        dismiss.addEventListener('click',()=>{this.status.removeAttribute('data-bzf-error');this.status.textContent = '';});
        this.status.appendChild(dismiss);
      } else this.status.removeAttribute('data-bzf-error');
      this.refresh();
    }
    return result;
  }
  unpin(tab) { return this.run(() => this.grace.toggle(tab, Number(this.preferences.get('urlUnpinGraceSeconds')) * 1000)); }
  start(signal) {
    if (this.active || signal?.aborted) return;
    this.active = true;
    this.status = this.host.document.createElementNS('http://www.w3.org/1999/xhtml','div');
    this.status.className = 'better-zen-folders-url-pin-status';this.status.setAttribute('role','status');
    this.status.setAttribute('aria-live','polite');this.host.document.documentElement.appendChild(this.status);
    this.gestures = ['pointerdown','mousedown','mouseup','click','dblclick','auxclick','dragstart','keydown','keypress','keyup'];
    for (const name of this.gestures) this.host.addEventListener(name,this.onGesture,true);
    this.systemOptions = {capture:true,mozSystemGroup:true};
    for (const name of ['keydown','keypress','keyup']) this.host.addEventListener(name,this.onGesture,this.systemOptions);
    this.events = ['TabOpen','TabClose','TabMove','TabGrouped','TabUngrouped','TabPinned','TabUnpinned','SSTabRestored','BetterZenFoldersUrlPinChanged'];
    for (const name of this.events) this.host.addEventListener(name,this.onEvent,true);
    this.menu = this.host.document.getElementById('tabContextMenu');
    this.menu?.addEventListener('popupshowing',this.onMenu);this.menu?.addEventListener('popuphidden',this.onMenuHidden);
    this.observer = new this.host.MutationObserver(records => {
      // Closing removes the tab's decorations, then the row itself. Don't
      // re-read every remaining pin for either removal. Mixed batches still run.
      if (records.some(record => {
        if (record.type === 'childList' && !record.addedNodes.length
            && (record.target.closest?.('tab')?.closing ||
              Array.from(record.removedNodes).every(node => node.localName === 'tab' && node.closing))) return false;
        return isRelevantTabStripMutation([record]);
      })) this.schedule();
    });
    this.observer.observe(this.host.gBrowser.tabContainer,{subtree:true,childList:true,attributes:true,attributeFilter:['id','pinned','zen-essential']});
    this.unsubscribe = this.preferences.subscribe?.('commandIconMode',()=>this.showMenu());
    this.signal = signal;signal?.addEventListener('abort',this.onAbort,{once:true});this.refresh();
  }
  schedule() {
    if (!this.active || this.scheduled) return;
    this.scheduled = true;
    Promise.resolve().then(() => { this.scheduled = false;if (this.active) this.refresh(); });
  }
  refresh() {
    if (!this.active) return;
    const wanted = new Set();
    for (const tab of this.host.gBrowser.tabs ?? []) {
      if (this.adapters.classify(tab) !== 'regular-folder') continue;
      const record = this.store.read(tab);
      this.adapters.refreshNativePresentation?.(tab);
      if (record.status !== 'known' || !record.explicit) continue;
      const content = tab.querySelector('.tab-content');
      if (!content) continue; // No shared split-row badge: use the constituent menu.
      wanted.add(tab);
      let button = this.buttons.get(tab);
      if (!button) {
        button = this.host.document.createElementNS('http://www.w3.org/1999/xhtml','button');
        button.type = 'button';button.className = 'better-zen-folders-url-pin';
        button.setAttribute('draggable','false');button._bzfUrlPinTab = tab;
        const svg = this.host.document.createElementNS('http://www.w3.org/2000/svg','svg');
        svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('focusable','false');
        const path = this.host.document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',URL_PIN_PATH);
        svg.appendChild(path);button.appendChild(svg);
        content.insertBefore(button,content.querySelector('.tab-label-container'));
        this.buttons.set(tab,button);
      }
      const pending = this.grace.pending.has(tab);
      const label = pending ? 'Cancel unpinning URL' : 'Unpin URL';
      setAttributeIfChanged(button,'aria-label',label);setAttributeIfChanged(button,'title',label);
      button.toggleAttribute('data-bzf-url-unpin-pending',pending);
      const disabled = Boolean(this.policy.blocked(tab, {resolving: true}));
      if (button.disabled !== disabled) button.disabled = disabled;
    }
    for (const [tab,button] of this.buttons) if (!wanted.has(tab)) {
      this.grace.cancel(tab);button.remove();this.buttons.delete(tab);
    }
  }
  restoreMenu() {
    for (const [item,previous] of this.hiddenNative) if (item.hidden === true) item.hidden = previous;
    this.hiddenNative.clear();
    for (const command of this.commands.values()) command.hidden = true;
    if (this.urlMenu) this.urlMenu.hidden = true;
  }
  showMenu() {
    if (!this.active || !this.menu) return;
    this.restoreMenu();
    const tab = this.host.TabContextMenu?.contextTab;
    const targets = tab?.multiselected ? Array.from(this.host.gBrowser.selectedTabs ?? [tab]) : [tab];
    if (!targets.some(item => this.adapters.classify(item) === 'regular-folder')) return;
    const single = targets.length === 1 && this.adapters.classify(tab) === 'regular-folder';
    const record = single ? this.store.read(tab) : {status:'invalid'};
    const explicit = record.status === 'known' && record.explicit;
    for (const id of ['context_pinTab','context_unpinTab','context_pinSelectedTabs','context_unpinSelectedTabs',
      'context_zen-reset-pinned-tab','context_zen-edit-pinned-page']) {
      const item = this.host.document.getElementById(id);
      if (item) { this.hiddenNative.set(item,item.hidden);item.hidden = true; }
    }
    const choose = single && !explicit && this.policy.needsChoice?.(tab) === true;
    const definitions = [
      ['pin-url',single ? (explicit ? 'Unpin URL' : 'Pin URL') : 'URL pins: select one folder tab',
        () => explicit ? this.unpin(tab) : this.run(() => this.policy.pin(tab)),false],
      ['keep-url','Keep URL Unpinned',() => this.run(() => this.policy.unpin(tab)),false,!choose],
      ['reset-url','Reset to Pinned URL',() => this.run(() => this.policy.reset(tab)),true],
      ['edit-url','Edit Pinned URL…',() => this.run(() => this.policy.edit(tab)),true],
      ['update-url','Use Current Page as Pinned URL',() => this.run(() => this.policy.update(tab)),true],
    ];
    if (!this.urlMenu) {
      this.urlMenu = this.host.document.createXULElement('menu');this.urlMenu.id = 'better-zen-folders-url-pin-menu';
      this.urlMenu.setAttribute('label','Pinned URL');
      this.urlPopup = this.host.document.createXULElement('menupopup');this.urlMenu.appendChild(this.urlPopup);
      const anchor = this.host.document.getElementById('context_unpinTab');
      this.menu.insertBefore(this.urlMenu,anchor?.parentElement === this.menu ? anchor : null);
    }
    this.urlMenu.hidden = false;
    setBzfCommandIcon(this.urlMenu,URL_PIN_IMAGE,this.preferences.get('commandIconMode'),this.host);
    for (const [name,label,action,needsPin,hidden = false] of definitions) {
      let item = this.commands.get(name);
      if (!item) {
        item = this.host.document.createXULElement('menuitem');item.id = `better-zen-folders-${name}`;
        item.addEventListener('command',event=>{event.stopPropagation();if (!item.disabled && !item.hidden) void item._bzfAction?.();});
        this.urlPopup.appendChild(item);
        this.commands.set(name,item);
      }
      item.hidden = hidden;item.setAttribute('label',label);item._bzfAction = action;
      const keep = name === 'keep-url';
      item.disabled = !single || Boolean(this.policy.blocked(tab, {resolving: name === 'pin-url', keepUnpinned: keep})) || (needsPin && !explicit);
      setBzfCommandIcon(item,URL_PIN_COMMAND_IMAGES[name] ?? URL_PIN_IMAGE,this.preferences.get('commandIconMode'),this.host);
    }
  }
  destroy() {
    if (!this.active) return;
    this.active = false;this.grace.destroy();this.observer?.disconnect();this.unsubscribe?.();
    this.signal?.removeEventListener('abort',this.onAbort);
    for (const name of this.gestures) this.host.removeEventListener(name,this.onGesture,true);
    for (const name of ['keydown','keypress','keyup']) this.host.removeEventListener(name,this.onGesture,this.systemOptions);
    for (const name of this.events) this.host.removeEventListener(name,this.onEvent,true);
    this.menu?.removeEventListener('popupshowing',this.onMenu);this.menu?.removeEventListener('popuphidden',this.onMenuHidden);
    this.restoreMenu();for (const item of this.commands.values()) item.remove();this.commands.clear();
    this.urlMenu?.remove();this.urlMenu = this.urlPopup = null;
    for (const button of this.buttons.values()) button.remove();this.buttons.clear();this.status?.remove();
  }
}

/** SessionStore owns persistence, including private-window lifetime. Native Zen IDs
 * survive undo/restart; native duplicateTab deliberately creates a different ID. */
export class StickyStateStore {
  constructor(adapters) {
    this.adapters = adapters;
    this.folders = new Set();
    try {
      const stored = JSON.parse(adapters.getWindowValue() || "null");
      if (stored?.version === 1 && Array.isArray(stored.folders)) {
        this.folders = new Set(stored.folders.filter(id => typeof id === "string" && id.length));
      }
    } catch {}
  }
  has(item) {
    const id = this.adapters.getId(item);
    if (!id) return false;
    if (this.adapters.isFolder(item)) return this.folders.has(id);
    try {
      const value = JSON.parse(this.adapters.getTabValue(item) || "null");
      return value?.id === id && value?.sticky === true;
    } catch { return false; }
  }
  set(item, sticky) {
    const id = this.adapters.getId(item);
    if (!id) throw new TypeError("Sticky items require a native stable identity");
    if (this.adapters.isFolder(item)) {
      const next = new Set(this.folders);
      if (sticky) next.add(id); else next.delete(id);
      this.adapters.setWindowValue(JSON.stringify({version:1, folders:[...next]}));
      this.folders = next;
    } else {
      this.adapters.setTabValue(item, sticky ? JSON.stringify({id, sticky:true}) : "");
    }
  }
}

export class StickyBranchExposure {
  constructor(parent) { this.parent = parent; this.exposed = new Set(); this.expandedParents = new WeakSet(); }
  has(folder) { return this.exposed.has(folder); }
  expose(folder) { this.exposed.add(folder); }
  isWithin(folder, ancestor) {
    const seen = new Set();
    for (let current = folder; current && !seen.has(current); current = this.parent(current)) {
      if (current === ancestor) return true;
      seen.add(current);
    }
    return false;
  }
  onCollapseChanged(folder, collapsed) {
    if (!collapsed) { this.expandedParents.add(folder); return; }
    for (const branch of this.exposed) {
      if (branch === folder || (this.expandedParents.has(folder) && this.isWithin(branch, folder))) {
        this.exposed.delete(branch);
      }
    }
    this.expandedParents.delete(folder);
  }
  clear() { this.exposed.clear(); this.expandedParents = new WeakSet(); }
}

/** Browser projection owns attributes and decorations only. It does not patch
 * prototypes, reparent children, mutate native pins or change ancestor states. */
export class StickyFolderVisibilityManager {
  constructor(host, preferences) {
    this.host = host;
    this.preferences = preferences;
    this.started = false;
    this.records = new Map();
    this.decorations = new Set();
    this.projection = new Map();
    this.activeIconFolders = new Set();
    this.selectionChanged = false;
    this.nativeActiveAdditions = new Map();
    this.dragExposure = new Map();
    this.expansionHandoffs = new Map();
    this.stickyRemovals = new Map();
    this.motion = new StickyProjectionMotion(this);
    this.changingDragState = false;
    this.exposure = new StickyBranchExposure(folder => folder?.group?.isZenFolder
      ? folder.group : this.pinnedWorkspace(folder)?.collapsiblePins ?? null);
    this.onEvent = this.handleEvent.bind(this);
    this.onStickySystemKey = this.handleStickyToggle.bind(this);
    this.stickySystemKeyOptions = {capture:true, mozSystemGroup:true};
    this.pending = null;
    this.store = null;
    this.iconCentreQueue = null;
  }
  start(signal) {
    if (this.started || !this.host.gBrowser?.tabContainer || !this.host.document?.querySelectorAll
      || typeof this.host.SessionStore?.setCustomWindowValue !== "function") return;
    this.started = true;
    this.store = new StickyStateStore({
      getId: item => item?.id,
      isFolder: item => item?.isZenFolder === true,
      getTabValue: tab => this.host.SessionStore.getCustomTabValue(tab, STICKY_TAB_KEY),
      setTabValue: (tab, value) => this.host.SessionStore.setCustomTabValue(tab, STICKY_TAB_KEY, value),
      getWindowValue: () => this.host.SessionStore.getCustomWindowValue(this.host, STICKY_FOLDER_KEY),
      setWindowValue: value => this.host.SessionStore.setCustomWindowValue(this.host, STICKY_FOLDER_KEY, value),
    });
    this.events = ["TabSelect", "TabOpen", "TabClose", "TabMove", "SSTabRestoring", "SSTabRestored",
      "TabGroupCollapse", "TabGroupExpand", "TabGroupAnimationComplete", "click", "keydown", "keypress", "keyup",
      "pointerdown", "mousedown", "mouseup", "auxclick", "dblclick",
      "dragstart", "dragenter", "dragover", "drop", "TabPinned", "TabUnpinned", "TabMultiSelect",
      "ZenWorkspacesUIUpdate", "AfterWorkspacesSessionRestore"];
    for (const event of this.events) this.host.addEventListener(event, this.onEvent, true);
    // Gecko dispatches a separate system group after normal propagation. Its
    // tabstrip key handler may still retain the folder label as ariaFocusedItem.
    // Isolate only our button's activation keys in both groups; leave HTML's
    // native default activation intact instead of synthesising a second click.
    for (const type of ['keydown','keypress','keyup']) {
      this.host.addEventListener(type, this.onStickySystemKey, this.stickySystemKeyOptions);
    }
    // Native main-popupset initialises TabContextMenu on the popup itself.
    // Window capture runs before that, seeing null/the previously opened tab.
    this.menus = ['tabContextMenu', 'zenFolderActions']
      .map(id => this.host.document.getElementById(id)).filter(Boolean);
    for (const menu of this.menus) menu.addEventListener('popupshowing', this.onEvent);
    this.observer = typeof this.host.MutationObserver === "function"
      ? new this.host.MutationObserver(records => { if (isRelevantTabStripMutation(records)) this.schedule(); }) : null;
    this.observer?.observe(this.host.gBrowser.tabContainer, {subtree:true, childList:true, attributes:true,
      attributeFilter:["collapsed", "collapsedpinnedtabs", "active", "pinned", "hidden", "selected",
        "multiselected", "visuallyselected", "zen-workspace-id", "id",
        "zen-icons-enlarge-inner-icon", "zen-icons-custom-unavailable", "zen-essential", "href"]});
    const subscriptions = ['subfolderCollapsePolicy', 'folderStateChevron', 'stickyTabsEnabled', 'stickyFoldersEnabled', 'stickyMarker', 'showEmptyFolderActiveIndicator']
      .map(name => this.preferences?.subscribe?.(name, () => this.schedule()));
    subscriptions.push(this.preferences?.subscribe?.('commandIconMode', mode => {
      for (const id of ['better-zen-folders-sticky-tab', 'better-zen-folders-sticky-folder']) {
        setStickyMenuDecoration(this.host.document.getElementById(id), mode, this.host, this.preferences?.get?.('stickyMarker'));
      }
    }));
    this.unsubscribe = () => subscriptions.forEach(unsubscribe => unsubscribe?.());
    signal?.addEventListener?.("abort", () => this.destroy(), {once:true});
    this.installIconProjection();
    this.refresh();
    this.motion.start();
    Promise.all([this.host.SessionStore.promiseAllWindowsRestored,
      this.host.gZenWorkspaces?.promiseInitialized]).then(() => {
      if (!this.started) return;
      // Window values may have been unavailable until native session restore completed.
      this.store = new StickyStateStore(this.store.adapters);
      this.refresh();
    }).catch(error => this.report(error));
  }
  report(error) { this.host.console?.error?.("Better Zen Folders: Sticky visibility", error); }
  schedule() {
    if (!this.started || this.pending !== null) return;
    this.pending = this.host.setTimeout(() => { this.pending = null; this.refresh(); }, 0);
  }
  write(node, name, value) {
    if (!node?.getAttribute) return;
    let attributes = this.records.get(node);
    if (!attributes) this.records.set(node, attributes = new Map());
    if (!attributes.has(name)) {
      const before = node.getAttribute(name);
      const record = {before, last:null};
      // Zen marks unselected tabs hidden before TabGroupCollapse. That value
      // is valid only while the folder stays closed.
      if (name === 'aria-hidden' && before === 'true' && node.group?.isZenFolder && node.group.collapsed) {
        record.hiddenByCollapse = true;
      }
      attributes.set(name, record);
    }
    const record = attributes.get(name);
    const text = value === null ? null : String(value);
    if (node.getAttribute(name) !== text) {
      if (text === null) node.removeAttribute(name); else node.setAttribute(name, text);
    }
    record.last = text;
  }
  restoreAttribute(node, name) {
    const attributes = this.records.get(node), record = attributes?.get(name);
    if (!record) return;
    // On expansion Zen removes aria-hidden. For a Sticky tab that is also
    // our last value, so restoring the snapshot would hide it again.
    if (node.getAttribute(name) === record.last && !(record.hiddenByCollapse && !node.group?.collapsed)) {
      if (record.before === null) node.removeAttribute(name); else node.setAttribute(name, record.before);
    }
    attributes.delete(name);
    if (!attributes.size) this.records.delete(node);
  }
  isSticky(item) { return this.store?.has(item) === true; }
  stickyEnabled(item) {
    return this.preferences?.get(item?.isZenFolder ? 'stickyFoldersEnabled' : 'stickyTabsEnabled') !== false;
  }
  setSticky(item, sticky) {
    if (!this.store || item?.hasAttribute?.("zen-essential") || isEmptyDirectItem(item)) return false;
    for (const [row, pending] of this.stickyRemovals) {
      if (pending.targets.includes(item)) this.cancelStickyRemoval(row);
    }
    this.store.set(item, sticky);
    this.refresh();
    // Existing restore metadata observer will snapshot the changed folder flag.
    item.dispatchEvent?.(new this.host.CustomEvent("BetterZenFolderStickyChanged", {bubbles:true}));
    return true;
  }
  cancelStickyRemoval(item) {
    const pending = this.stickyRemovals.get(item);
    if (!pending) return false;
    this.host.clearTimeout(pending.timer);
    this.stickyRemovals.delete(item);
    return true;
  }
  validStickyRemoval(item, pending) {
    const targets = this.stickyToggleTargets(item);
    return this.started && item.isConnected && this.stickyEnabled(item)
      && this.isCurrentWorkspaceItem(item) && item.parentElement === pending.parent
      && this.preferences?.get('stickyMarker') === pending.marker
      && targets.length === pending.targets.length && targets.every((target,i) => target === pending.targets[i]);
  }
  toggleStickyFromMarker(item) {
    if (this.cancelStickyRemoval(item)) { this.refresh(); return; }
    const targets = this.stickyToggleTargets(item);
    if (!this.rowSticky(item)) {
      for (const target of targets) this.setSticky(target, true);
      return;
    }
    const delay = parseNumericSetting('stickyRemovalDelaySeconds', this.preferences?.get('stickyRemovalDelaySeconds')) ?? 0;
    const commit = () => {
      // Capture the outermost collapsed boundary before removing its final
      // Sticky anchor, so only rows which actually disappear animate away.
      let group = null;
      for (let parent = item.group; parent?.isZenFolder; parent = parent.group) if (parent.collapsed) group = parent;
      const workspace = this.pinnedWorkspace(item);
      if (workspace?.hasCollapsedPinnedTabs) group = workspace.collapsiblePins;
      try {
        if (group) this.motion.prepare(group);
        for (const target of targets) this.setSticky(target, false);
      } finally {
        // A rejected SessionStore write must clear pending paint and consume
        // the prepared snapshot against whatever state was actually saved.
        this.refresh();
        if (group && this.motion.before.has(group)) this.motion.animate(group).catch(error => this.report(error));
      }
    };
    if (!delay) { commit(); return; }
    const pending = {targets, parent:item.parentElement, marker:this.preferences?.get('stickyMarker'), timer:null};
    pending.timer = this.host.setTimeout(() => {
      if (this.stickyRemovals.get(item) !== pending) return;
      this.stickyRemovals.delete(item);
      try {
        if (this.validStickyRemoval(item, pending)) commit(); else this.refresh();
      } catch (error) { this.report(error); this.refresh(); }
    }, delay * 1000);
    this.stickyRemovals.set(item, pending);
    this.refresh();
  }
  items(folder) {
    return Array.from(folder.allItems ?? []).filter(item => this.isVisibilityItem(item));
  }
  activeWorkspace() {
    return this.host.gZenWorkspaces?.activeWorkspaceElement
      ?? this.host.document.querySelector?.('zen-workspace[active="true"]') ?? null;
  }
  isCurrentWorkspaceItem(item) {
    const workspace = item?.closest?.('zen-workspace');
    return !workspace || workspace === this.activeWorkspace();
  }
  pinnedWorkspace(item) {
    const workspace = item?.closest?.('zen-workspace');
    return workspace && workspace === this.activeWorkspace()
      && workspace.pinnedTabsContainer?.contains(item) ? workspace : null;
  }
  isVisibilityItem(item) {
    return !!item && !isEmptyDirectItem(item) && !item.hidden && !item.closing
      && !item.hasAttribute?.('zen-essential') && this.isCurrentWorkspaceItem(item)
      && (item.isZenFolder || this.host.gBrowser.isTab?.(item)
        || (this.host.gBrowser.isSplitViewWrapper?.(item)
          && !Array.from(item.tabs ?? []).some(tab => tab.hasAttribute?.('zen-essential'))));
  }
  isRootPinnedItem(item) {
    const workspace = this.pinnedWorkspace(item);
    return !!workspace && item.parentElement === workspace.pinnedTabsContainer
      && (item.isZenFolder || item.pinned || item.hasAttribute?.('pinned')
        || (this.host.gBrowser.isSplitViewWrapper?.(item)
          && Array.from(item.tabs ?? []).some(tab => tab.pinned)));
  }
  rowSticky(item) {
    if (!this.stickyEnabled(item)) return false;
    if (this.host.gBrowser.isSplitViewWrapper?.(item)) return Array.from(item.tabs ?? [])
      .some(tab => !tab.hasAttribute?.("zen-essential") && this.isSticky(tab));
    return !item.hasAttribute?.("zen-essential") && this.isSticky(item);
  }
  rowSelected(item, nativeWorkspace = false) {
    const tabs = this.host.gBrowser.isSplitViewWrapper?.(item) ? Array.from(item.tabs ?? []) : [item];
    return tabs.some(tab => tab.selected || tab.multiselected || (!nativeWorkspace
      && (tab === this.host.gBrowser.selectedTab || tab.hasAttribute?.("visuallyselected"))));
  }
  installIconProjection() {
    const native = this.host.gZenFolders, original = native?.updateFolderIcon;
    if (typeof original !== 'function') return;
    const descriptor = Object.getOwnPropertyDescriptor(native,'updateFolderIcon'), manager = this;
    const wrapper = function(group,...args) {
      const result = Reflect.apply(original,this,[group,...args]);
      if (manager.started) manager.projectFolderIcon(group,true);
      return result;
    };
    native.updateFolderIcon = wrapper;this.iconHook = {native,original,descriptor,wrapper};
  }
  projectFolderIcon(folder,nativeUpdated = false) {
    if (!isRegularFolder(folder) || !this.projection.has(folder)) return;
    const svg = folder.querySelector?.(':scope > .tab-group-label-container > .tab-group-folder-icon > svg');
    if (!svg) return;
    // Advance the handback value when native selection updates the artwork.
    // A startup projection may predate that selection without any row motion.
    const record = this.records.get(svg)?.get('active');
    if (nativeUpdated && record) record.before = svg.getAttribute('active');
    const icon = folder.iconURL ?? svg.querySelector('.icon image')?.getAttribute('href') ?? '';
    const show = this.preferences?.get('showEmptyFolderActiveIndicator') === true || Boolean(icon);
    // Native activeTabs can retain a previously selected tab. The artwork must
    // describe the rows actually exposed by this projection, not that old list.
    this.write(svg,'active',String(folder.collapsed && show && this.activeIconFolders.has(folder)));
  }
  refresh() {
    if (!this.started) return;
    // A nested pass (motion.animate re-projects synchronously) owns its own
    // queue and hands the outer one back when it finishes.
    const outerIconCentreQueue = this.iconCentreQueue, iconCentreQueue = this.iconCentreQueue = [];
    try {
      for (const [item, pending] of this.stickyRemovals) {
        if (!this.validStickyRemoval(item, pending)) this.cancelStickyRemoval(item);
      }
      const folders = Array.from(this.host.document.querySelectorAll("zen-folder"));
      const workspace = this.activeWorkspace(), pins = workspace?.pinnedTabsContainer;
      const roots = [...new Set([
        ...Array.from(pins?.children ?? []).filter(item => this.isVisibilityItem(item) && this.isRootPinnedItem(item)),
        ...folders.filter(folder => this.isVisibilityItem(folder) && !folder.group?.isZenFolder),
      ])];
      const projection = projectFolderVisibility(roots, {
        isFolder: item => item.isZenFolder === true,
        children: folder => this.items(folder), isCollapsed: folder => folder.collapsed === true,
        isSticky: item => this.rowSticky(item), isSelected: item => !item.isZenFolder
          && this.rowSelected(item, this.pinnedWorkspace(item)?.hasCollapsedPinnedTabs),
        isExposed: folder => this.exposure.has(folder),
        rootInitialState: (item, anchored) => {
          if (!workspace?.hasCollapsedPinnedTabs || !this.isRootPinnedItem(item)) return;
          // Space collapse is always anchor-only. The ordinary subfolder policy
          // applies below an explicitly visible folder, never to root pins.
          return {visible:anchored, projected:true, pathOnly:anchored && item.isZenFolder
            && !this.rowSticky(item) && !this.exposure.has(item)};
        },
      }, this.preferences?.get("subfolderCollapsePolicy") ?? "hide");
      const selected = this.selectionChanged ? this.host.gBrowser.selectedTab : null;
      const selectedRow = selected && (browserSplitWrapper(this.host, selected) ?? selected);
      const newlyVisible = selectedRow && this.projection.get(selectedRow)?.visible === false
        && projection.get(selectedRow)?.visible;
      const selectionMotion = this.selectionChanged ? this.motion.prepareSelection(projection) : [];
      this.selectionChanged = false;
      this.projection = projection;
      this.activeIconFolders.clear();
      for (const [item,state] of projection) {
        if (!state.visible || item.isZenFolder) continue;
        for (let folder = item.group; folder?.isZenFolder; folder = folder.group) this.activeIconFolders.add(folder);
      }
      if (pins) this.write(pins, 'data-bzf-workspace-projection', workspace.hasCollapsedPinnedTabs
        ? (roots.some(item => item.parentElement === pins && projection.get(item)?.visible) ? 'visible' : 'hidden') : null);
      if (pins) this.write(pins, 'data-bzf-stable-pins', this.motion.contains(pins) ? 'true' : null);
      this.projectNativeActiveTabs(projection);
      const active = this.host.document.activeElement;
      let focusFallback = null;
      for (const [item, state] of projection) {
        const projected = state.projected;
        this.write(item, 'data-bzf-stable-row', this.motion.contains(item)
          ? (state.visible ? 'visible' : 'hidden') : null);
        this.write(item, "data-bzf-visibility", projected ? (state.visible ? "visible" : "hidden") : null);
        if (!state.visible && item.contains?.(active)) {
          let ancestor = item.group;
          while (ancestor?.isZenFolder && !projection.get(ancestor)?.visible) ancestor = ancestor.group;
          focusFallback = ancestor?.labelElement ?? this.pinnedWorkspace(item)?.indicator ?? focusFallback;
        }
        if (item.isZenFolder) {
          let depth = 0;
          const ancestors = new Set([item]);
          for (let ancestor = item.group; ancestor?.isZenFolder && !ancestors.has(ancestor); ancestor = ancestor.group) {
            ancestors.add(ancestor); depth++;
          }
          this.write(item, 'data-bzf-guide-level', depth % 4);
          this.write(item, "data-bzf-projection", item.collapsed || projected ? "true" : null);
          this.write(item, "data-bzf-path-only", state.pathOnly ? "true" : null);
          this.write(item, "data-bzf-has-visible-children",
            this.items(item).some(child => projection.get(child)?.visible) ? "true" : null);
          if (projected) this.write(item.labelElement, "aria-hidden", state.visible ? null : "true");
          else this.restoreAttribute(item.labelElement, "aria-hidden");
          if (state.pathOnly) this.write(item.labelElement, "aria-expanded", "false");
          else this.write(item.labelElement, "aria-expanded", String(!item.collapsed));
          this.decorateChevron(item, state);
          this.projectFolderIcon(item);
        } else {
          const nodes = this.host.gBrowser.isSplitViewWrapper?.(item) ? [item,...Array.from(item.tabs ?? [])] : [item];
          for (const tab of nodes) {
            if (projected) this.write(tab, "aria-hidden", state.visible ? null : "true");
            else this.restoreAttribute(tab, "aria-hidden");
          }
        }
        this.decorateEar(item, true);
        const accessible = item.isZenFolder ? item.labelElement : item;
        if (state.sticky && this.stickyToggleTargets(item).length) {
          this.write(accessible, "aria-description", "Sticky: remains visible when containing folders or Space pins are collapsed.");
        } else this.restoreAttribute(accessible, "aria-description");
      }
      // Leaving a folder and its workspace pins makes Sticky inactive, not erased.
      for (const node of [...this.records.keys()]) {
        // Keep the marker attached through the fade. Release the rules that
        // force opacity to 1, without exposing a previously hidden row.
        if (node.closing && node.isConnected) {
          for (const name of ['data-bzf-stable-row', 'data-bzf-visibility']) {
            if (node.getAttribute(name) !== 'visible') continue;
            // A reopened folder uses the stable marker alone. Its last row
            // still needs a container until Zen finishes removing the tab.
            this.write(node, "data-bzf-closing", "true");
            this.restoreAttribute(node, name);
          }
          continue;
        }
        const item = node.isZenFolder || this.host.gBrowser.isTab?.(node)
          || this.host.gBrowser.isSplitViewWrapper?.(node) ? node : node.closest?.('zen-folder');
        const split = item && browserSplitWrapper(this.host, item);
        if (item && !projection.has(item)) {
          // A split wrapper is the projected row. Remove old constituent-row
          // controls, but retain accessibility/active state managed by the split.
          this.decorateEar(item, false);
          this.restoreAttribute(item, 'data-bzf-visibility');
          this.restoreAttribute(item, 'aria-description');
          if (!projection.has(split)) {
            for (const name of [...this.records.get(node)?.keys() ?? []]) this.restoreAttribute(node, name);
          }
        }
        if (!node.isConnected || !this.isCurrentWorkspaceItem(node)) {
          for (const name of [...this.records.get(node)?.keys() ?? []]) this.restoreAttribute(node, name);
        }
        if (node !== pins) this.restoreAttribute(node, 'data-bzf-workspace-projection');
        if (node !== pins) this.restoreAttribute(node, 'data-bzf-stable-pins');
      }
      for (const decoration of this.decorations) {
        const folder = decoration.classList?.contains('better-zen-folders-state-chevron')
          ? decoration.closest?.('zen-folder') : null;
        if (folder && !projection.has(folder)) { decoration.remove(); this.decorations.delete(decoration); }
      }
      for (const branch of this.exposure.exposed) if (!branch.isConnected) this.exposure.exposed.delete(branch);
      if (focusFallback?.classList?.contains('zen-current-workspace-indicator') && !focusFallback.hasAttribute('tabindex')) {
        this.write(focusFallback, 'tabindex', '-1');
      }
      focusFallback?.focus?.();
      this.host.gBrowser.tabContainer._invalidateCachedVisibleTabs?.();
      // Read phase: one layout flush serves underline centring, focusable-row
      // geometry and motion heights. The centring writes follow it; they move
      // only the absolutely positioned marker, never a row's box.
      const centres = this.measureIconCentres(iconCentreQueue.splice(0));
      this.projectNativeFocusableItems();
      this.motion.measure(projection);
      this.applyIconCentres(centres);
      if (selectionMotion.length || newlyVisible) {
        // Ctrl+Tab can select a hidden row before it has any height to reveal.
        void Promise.all(selectionMotion.map(group => this.motion.animate(group))).then(() => {
          if (newlyVisible && this.started && selected === this.host.gBrowser.selectedTab
              && selectedRow.isConnected && this.projection.get(selectedRow)?.visible) {
            selectedRow.scrollIntoView?.({block:'nearest', inline:'nearest',
              behavior:this.host.gReduceMotion ? 'instant' : 'smooth'});
          }
        }).catch(error => this.report(error));
      }
    } catch (error) { this.report(error); }
    finally { this.iconCentreQueue = outerIconCentreQueue ?? null; }
  }
  stickyToggleTargets(item) {
    if (!item?.isConnected || !this.stickyEnabled(item) || !this.isVisibilityItem(item)
      || !(item.group?.isZenFolder || this.isRootPinnedItem(item))) return [];
    const targets = this.host.gBrowser.isSplitViewWrapper?.(item)
      ? Array.from(item.tabs ?? []) : [item];
    return targets.filter(target => target?.isConnected && !isEmptyDirectItem(target)
      && !target.hasAttribute?.('zen-essential')
      && (target.isZenFolder || this.host.gBrowser.isTab?.(target)));
  }
  decorateEar(item, available) {
    const row = item.isZenFolder ? item.labelElement?.parentElement : item;
    if (!row) return;
    let button = Array.from(row.children ?? []).find(node => node.classList?.contains('better-zen-folders-sticky-toggle'));
    if (!available || !this.stickyToggleTargets(item).length) {
      this.removeUnderline(button);
      button?.remove(); if (button) this.decorations.delete(button); return;
    }
    if (!button) {
      button = this.host.document.createElementNS('http://www.w3.org/1999/xhtml', 'button');
      button.type = 'button';
      button.className = 'better-zen-folders-sticky-toggle';
      button.setAttribute('data-better-zen-folders-owned', 'true');
      button.setAttribute('draggable', 'false');
      button._bzfStickyTarget = item;
      const ear = this.host.document.createElementNS('http://www.w3.org/1999/xhtml', 'span');
      ear.className = 'better-zen-folders-sticky-ear';
      ear.setAttribute('aria-hidden', 'true');
      button.appendChild(ear);row.appendChild(button);this.decorations.add(button);
    }
    const sticky = this.rowSticky(item);
    if (this.isRootPinnedItem(item)) setAttributeIfChanged(button, 'data-bzf-root-sticky-control', 'true');
    else button.removeAttribute('data-bzf-root-sticky-control');
    const kind = item.isZenFolder ? 'Folder'
      : this.host.gBrowser.isSplitViewWrapper?.(item) ? 'Split View' : 'Tab';
    const pendingRemoval = this.stickyRemovals.has(item);
    // Resolve the final labels first: each pass otherwise rewrites the same
    // strings (or flips them twice while a removal is pending).
    setAttributeIfChanged(button, 'aria-label', pendingRemoval
      ? `Cancel removing Sticky from this ${kind.toLowerCase()}` : `Sticky ${kind}`);
    setAttributeIfChanged(button, 'aria-pressed', String(sticky));
    setAttributeIfChanged(button, 'title', pendingRemoval ? 'Removing Sticky shortly. Click again to keep it Sticky.'
      : sticky ? `Turn off Sticky for this ${kind.toLowerCase()}.`
        : `Make this ${kind.toLowerCase()} Sticky — keep visible when its folder or Space pins are collapsed.`);
    if (pendingRemoval) setAttributeIfChanged(button, 'data-bzf-sticky-pending', 'true');
    else button.removeAttribute('data-bzf-sticky-pending');
    // One active keyboard/pointer surface per mode. The hidden corner control
    // retains state only; it must never remain an invisible gutter target.
    const icon = this.preferences?.get('stickyMarker') === 'underline'
      ? row.querySelector?.(item.isZenFolder ? ':scope > .tab-group-folder-icon' : '.tab-icon-stack') : null;
    if (button._bzfUnderline?.parentElement !== icon) this.removeUnderline(button);
    if (icon && !button._bzfUnderline) {
      const mark = this.host.document.createElementNS('http://www.w3.org/1999/xhtml', 'button');
      mark.type = 'button';
      mark.className = 'better-zen-folders-sticky-underline';
      mark.setAttribute('draggable', 'false');
      mark._bzfStickyControl = button;
      icon.appendChild(mark); button._bzfUnderline = mark; this.decorations.add(mark);
    }
    if (button._bzfUnderline) {
      setAttributeIfChanged(button, 'data-bzf-sticky-marker', 'underline');
      setAttributeIfChanged(button, 'tabindex', '-1'); setAttributeIfChanged(button, 'aria-hidden', 'true');
      setAttributeIfChanged(button._bzfUnderline, 'data-bzf-sticky', String(sticky));
      setAttributeIfChanged(button._bzfUnderline, 'aria-label', button.getAttribute('aria-label'));
      setAttributeIfChanged(button._bzfUnderline, 'aria-pressed', String(sticky));
      setAttributeIfChanged(button._bzfUnderline, 'title', button.getAttribute('title'));
      button._bzfUnderline.toggleAttribute('data-bzf-sticky-pending', pendingRemoval);
      if (item.isZenFolder) {
        // Native folder fronts and outline-free glyphs can be translated inside
        // their slot. Centre under the visible artwork without moving that art.
        const art = icon.querySelector(item.hasAttribute('zen-icons-enlarge-inner-icon') ? 'svg .icon' : 'svg .front')
          ?? icon.querySelector('svg');
        // Geometry is read once per refresh, after every attribute write, and
        // applied afterwards. Measuring here interleaved reads and writes and
        // forced one synchronous reflow per folder.
        const job = {mark:button._bzfUnderline, icon, art};
        if (this.iconCentreQueue) this.iconCentreQueue.push(job);
        else this.applyIconCentres(this.measureIconCentres([job]));
      }
    } else {
      button.removeAttribute('data-bzf-sticky-marker');
      button.removeAttribute('tabindex'); button.removeAttribute('aria-hidden');
    }
  }
  measureIconCentres(jobs) {
    return jobs.map(({mark, icon, art}) => {
      const slot = icon.getBoundingClientRect(), paint = art?.getBoundingClientRect();
      if (!(paint?.width > 0 && slot.width > 0)) return {mark, value:null};
      const centre = paint.x + paint.width / 2;
      const offset = this.host.getComputedStyle(icon).direction === 'rtl' ? slot.right-centre : centre-slot.x;
      return {mark, value:`${offset}px`};
    });
  }
  applyIconCentres(centres) {
    for (const {mark, value} of centres) {
      if (value === null) mark.style.removeProperty('--bzf-sticky-icon-centre');
      else setStylePropertyIfChanged(mark.style, '--bzf-sticky-icon-centre', value);
    }
  }
  removeUnderline(button) {
    const mark = button?._bzfUnderline;
    if (!mark) return;
    mark.remove(); this.decorations.delete(mark); button._bzfUnderline = null;
  }
  handleStickyToggle(event) {
    const button = event.target?.closest?.('.better-zen-folders-sticky-toggle')
      ?? event.target?.closest?.('.better-zen-folders-sticky-underline')?._bzfStickyControl;
    if (!button || !this.decorations.has(button)) return false;
    if (button._bzfUnderline && !button._bzfUnderline.contains(event.target)) return false;
    if (['keydown','keypress','keyup'].includes(event.type)) {
      if (!['Enter', ' '].includes(event.key) || event.ctrlKey || event.altKey || event.metaKey) return false;
      // Let the HTML button generate its native keyboard click, exactly once.
      event.stopImmediatePropagation();return true;
    }
    if (!['pointerdown','mousedown','mouseup','click','dblclick','auxclick','dragstart'].includes(event.type)) return false;
    if (event.button === 2) return false; // Retain the ordinary right-click menu.
    // Native selection starts on mouse-down, before click. The gutter control
    // owns the entire gesture, including middle-click and attempted dragging.
    event.preventDefault();event.stopImmediatePropagation();
    if (event.type === 'click' && event.button === 0) {
      const item = button._bzfStickyTarget;
      try { this.toggleStickyFromMarker(item); }
      catch (error) { this.report(error); }
    }
    return true;
  }
  projectNativeActiveTabs(projection) {
    const wanted = new Map();
    for (const [item, state] of projection) {
      if (!state.visible || item.isZenFolder) continue;
      const tabs = this.host.gBrowser.isSplitViewWrapper?.(item) ? Array.from(item.tabs ?? []) : [item];
      for (const tab of tabs) {
        for (let folder = item.group; folder?.isZenFolder; folder = folder.group) {
          if (!folder.collapsed) continue;
          if (!wanted.has(folder)) wanted.set(folder, new Set());
          wanted.get(folder).add(tab);
        }
        const workspace = this.pinnedWorkspace(item);
        if (workspace?.hasCollapsedPinnedTabs && workspace.collapsiblePins && !tab.selected && !tab.multiselected) {
          const owner = workspace.collapsiblePins;
          if (!wanted.has(owner)) wanted.set(owner, new Set());
          wanted.get(owner).add(tab);
        }
      }
    }
    const active = new Set();
    for (const folder of new Set([...this.nativeActiveAdditions.keys(), ...wanted.keys()])) {
      if (!Array.isArray(folder.activeTabs)) continue;
      const previous = this.nativeActiveAdditions.get(folder) ?? new Set();
      const retained = folder.activeTabs.filter(tab => !previous.has(tab) || tab.selected || tab.multiselected);
      const additions = new Set([...wanted.get(folder) ?? []].filter(tab => !retained.includes(tab)));
      const next = [...retained, ...additions];
      for (const tab of additions) this.write(tab, 'folder-active', 'true');
      if (next.length !== folder.activeTabs.length || next.some((tab,index)=>tab !== folder.activeTabs[index])) {
        // The native setter can clear a different ancestor's indentation.
        // Borrow membership only; the attribute ledger owns our added flags.
        folder.activeTabs.splice(0, folder.activeTabs.length, ...next);
      }
      if (additions.size) this.nativeActiveAdditions.set(folder, additions);
      else this.nativeActiveAdditions.delete(folder);
      for (const tab of next) active.add(tab);
    }
    // The native setter does not clear removed entries when a nonempty list replaces it.
    for (const [node, attributes] of [...this.records]) {
      if (attributes.has('folder-active') && (node.selected || node.multiselected)) {
        // Selection has transferred ownership to Zen; do not undo its active flag.
        attributes.delete('folder-active');
        if (!attributes.size) this.records.delete(node);
        continue;
      }
      if (attributes.has('folder-active') && !active.has(node)) this.restoreAttribute(node, 'folder-active');
    }
  }
  projectNativeFocusableItems() {
    // Zen 1.22 uses this shared, mutable list for both keyboard focus and drop
    // geometry. Project its contents in place, never replace a browser getter
    // or prototype. Native invalidation rebuilds it; event capture reapplies the
    // projection before native input handling. No synthetic tab/folder nodes.
    const items = this.host.gBrowser.tabContainer.ariaFocusableItems;
    if (!Array.isArray(items) || !Object.isExtensible(items)) return;
    const candidates = new Set(items.filter(node => !node?.closest?.('[data-bzf-visibility="hidden"]')));
    for (const [item, state] of this.projection) {
      if (!state.projected || !state.visible) continue;
      const nodes = item.isZenFolder ? [item.labelElement]
        : this.host.gBrowser.isSplitViewWrapper?.(item) ? Array.from(item.tabs ?? []) : [item];
      for (const node of nodes) {
        const workspace = node?.closest?.('zen-workspace');
        const current = this.host.gZenWorkspaces?.activeWorkspaceElement;
        if (current && workspace !== current) continue;
        if (!current && workspace && workspace.getAttribute('active') !== 'true') continue;
        if ((workspace ?? current)?.hasCollapsedPinnedTabs
          && node.closest?.('.zen-workspace-pinned-tabs-section')?.getAttribute('data-bzf-workspace-projection') !== 'visible') continue;
        const rect = node?.getBoundingClientRect?.();
        // Never add a row from a hidden workspace/sidebar section.
        if (!rect || rect.width <= 0 || rect.height <= 0
          || this.host.getComputedStyle?.(node)?.visibility === 'hidden') continue;
        candidates.add(node);
      }
    }
    const ordered = [...candidates].sort((left,right) => {
      const position = left.compareDocumentPosition?.(right) ?? 0;
      return position & 4 ? -1 : position & 2 ? 1 : 0;
    });
    items.splice(0, items.length, ...ordered);
    items.forEach((item,index) => { item.elementIndex = index; });
  }
  decorateChevron(folder, state) {
    const row = folder.labelElement?.parentElement;
    if (!row) return;
    const mode = this.preferences?.get("folderStateChevron") ?? "outline-free";
    const show = mode === "always" || (mode === "outline-free"
      && folder.hasAttribute("zen-icons-enlarge-inner-icon"));
    this.write(folder, "data-bzf-chevron", show ? "true" : null);
    let chevron = Array.from(row.children ?? []).find(node => node.classList?.contains("better-zen-folders-state-chevron"));
    if (!show) { chevron?.remove(); if (chevron) this.decorations.delete(chevron); return; }
    if (!chevron) {
      // A decoration inside the existing folder toggle, not a second collapse control.
      chevron = this.host.document.createElementNS("http://www.w3.org/1999/xhtml", "span");
      chevron.className = "better-zen-folders-state-chevron";
      chevron.setAttribute("aria-hidden", "true"); row.appendChild(chevron);this.decorations.add(chevron);
    }
    const closed = folder.collapsed || state.pathOnly;
    chevron.setAttribute("data-closed", String(closed));
  }
  toggleFolder(folder) {
    if (!folder?.isZenFolder) return;
    this.motion.prepare(folder);
    if (folder.collapsed || this.projection.get(folder)?.pathOnly) {
      if (folder.group?.isZenFolder || this.pinnedWorkspace(folder)?.hasCollapsedPinnedTabs) this.exposure.expose(folder);
      folder.collapsed = false;
      this.exposure.onCollapseChanged(folder, false);
    } else {
      folder.collapsed = true;
      this.exposure.onCollapseChanged(folder, true);
    }
    this.refresh();
  }
  /** Show a tab under its closed folder until the folder is opened and closed again. */
  showInClosedFolder(tab) {
    if (!this.started) return;
    this.exposure.expose(tab);
    this.schedule();
  }
  commitDragExpansion(folder) {
    if (!folder?.isZenFolder) return;
    this.exposure.expose(folder);
    this.refresh();
  }
  beginDragExpansion(folder) {
    if (!this.started) return;
    if (!this.dragExposure.has(folder)) this.dragExposure.set(folder, {
      collapsed:folder.collapsed, exposed:this.exposure.has(folder),
    });
    this.exposure.expose(folder);
    this.changingDragState = true;
    this.motion.prepare(folder);
    try { folder.collapsed = false; } finally { this.changingDragState = false; }
    this.refresh();
  }
  cancelDragExpansion(folder) {
    const before = this.dragExposure.get(folder);
    if (!before) return false;
    this.dragExposure.delete(folder);
    if (!before.exposed) this.exposure.exposed.delete(folder);
    this.changingDragState = true;
    this.motion.prepare(folder);
    try { folder.collapsed = before.collapsed; } finally { this.changingDragState = false; }
    this.refresh();return true;
  }
  releaseDragExpansion(folder) { this.dragExposure.delete(folder); }
  prepareNativeExpansion(folder) {
    const workspace = folder.parentElement?.collapsiblePins === folder ? folder.parentElement : null;
    const owner = workspace?.pinnedTabsContainer ?? folder;
    const projectionAttribute = workspace ? 'data-bzf-workspace-projection' : 'data-bzf-projection';
    const expandingAttribute = workspace ? 'data-bzf-workspace-expanding' : 'data-bzf-expanding';
    if (!owner.hasAttribute(projectionAttribute)) return;
    const spacer = folder.groupStartElement
      ?? folder.groupContainer?.querySelector?.(':scope > .zen-tab-group-start');
    const token = {margin:spacer?.style?.getPropertyValue?.('margin-top') ?? ''};
    this.expansionHandoffs.set(folder, token);
    // Reveal the new layout BEFORE Zen measures its expansion keyframes. A
    // hidden nested label otherwise measures zero and overlaps the following
    // row until native cleanup. Keep the old negative spacer offset masked.
    this.write(owner, expandingAttribute, 'true');
    this.refresh();
    Promise.resolve().then(async () => {
      const animations = spacer?.getAnimations?.() ?? [];
      await Promise.allSettled(animations.map(animation => animation.finished));
      if (!this.started || this.expansionHandoffs.get(folder) !== token) return;
      // Native cancellation skips its final margin write, including cancellation
      // before getAnimations() can see the animation. Clear only the unchanged
      // obsolete collapse offset, never a newer writer's value or a closed state.
      if (!folder.collapsed && Number.parseFloat(token.margin) < 0
        && spacer?.style?.getPropertyValue?.('margin-top') === token.margin) {
        spacer.style.removeProperty('margin-top');
      }
      this.expansionHandoffs.delete(folder);
      this.restoreAttribute(owner, expandingAttribute);
      this.refresh();
    }).catch(error => this.report(error));
  }
  contextItem(event, folderMenu) {
    const candidates = [event.target?.triggerNode, event.explicitOriginalTarget,
      event.originalTarget, this.host.document.popupNode];
    for (const candidate of candidates) {
      if (folderMenu) {
        const folder = candidate?.isZenFolder ? candidate
          : candidate?.closest?.('zen-folder') ?? candidate?.group;
        if (folder?.isZenFolder) return folder;
      } else {
        const tab = candidate?.tab ?? candidate?.closest?.('tab');
        if (this.host.gBrowser.isTab?.(tab)) return tab;
      }
    }
    return folderMenu ? null : this.host.TabContextMenu?.contextTab ?? null;
  }
  showMenu(event) {
    const menu = event.target;
    if (!['zenFolderActions','tabContextMenu'].includes(menu?.id)) return;
    const folderMenu = menu.id === 'zenFolderActions';
    const item = this.contextItem(event, folderMenu);
    const eligible = item && this.stickyEnabled(item) && !isEmptyDirectItem(item) && !item.hasAttribute?.('zen-essential')
      && (folderMenu ? item.isZenFolder && item.localName !== 'zen-workspace-collapsible-pins'
        : this.stickyToggleTargets(browserSplitWrapper(this.host, item) ?? item).length > 0);
    const id = folderMenu ? 'better-zen-folders-sticky-folder' : 'better-zen-folders-sticky-tab';
    let command = this.host.document.getElementById(id);
    if (!command) {
      command = this.host.document.createXULElement('menuitem');
      command.id = id;command.setAttribute('type','checkbox');command.setAttribute('autocheck','false');
      command.addEventListener('command', () => {
        const target = command._bzfStickyTarget;
        if (!target?.isConnected) return;
        try { this.setSticky(target, !this.isSticky(target)); } catch(error) { this.report(error); }
        this.syncStickyMenuCheck(command);
      });
      menu.appendChild(command);this.decorations.add(command);
    }
    // Native appearance controls precede an anonymous separator. Use direct
    // children so a similarly named item in a submenu cannot become an anchor.
    const appearanceIds = folderMenu
      ? ['context_zenFolderRename', 'context_zenFolderChangeIcon', 'better-zen-folders-folder-colour']
      : ['context_zen-edit-tab-title', 'context_zen-edit-tab-icon'];
    const structuralIds = folderMenu
      ? ['context_zenFolderUnloadAll', 'context_zenFolderNewSubfolder', 'context_zenChangeFolderSpace',
        'context_zenFolderToSpace', 'context_zenShareFolder', 'context_zenFolderUnpack', 'context_zenFolderDelete']
      : ['context_pinTab', 'context_unpinTab', 'context_pinSelectedTabs', 'context_unpinSelectedTabs',
        'context_unloadTab', 'context_duplicateTab', 'context_duplicateTabs'];
    const children = Array.from(menu.children);
    const appearance = children.filter(child => appearanceIds.includes(child.id)).at(-1);
    const before = appearance ? appearance.nextSibling
      : children.find(child => structuralIds.includes(child.id)) ?? null;
    if (before !== command) menu.insertBefore(command, before);
    command.hidden = !eligible;command._bzfStickyTarget = eligible ? item : null;
    command.setAttribute('label',folderMenu ? 'Sticky Folder' : 'Sticky Tab');
    command.setAttribute('tooltiptext','Keep visible when containing folders are collapsed; original order is preserved.');
    const color = eligible ? stickyMenuColor(item, this.host) : null;
    if (color) command.style?.setProperty?.(STICKY_MENU_COLOR, color);
    else command.style?.removeProperty?.(STICKY_MENU_COLOR);
    // With icons off the tick uses the native .menu-icon slot. BZF's generic
    // command class hides that slot without [image]; CMI instead hides it
    // itself and supplies a [checked]::before checkmark.
    command.classList.remove('better-zen-folders-command-item');
    command.classList.add('menuitem-iconic');
    command.style.setProperty('--menu-image', 'none');
    // Sticky is a state, not a decorative command icon.
    command.removeAttribute('image');
    this.syncStickyMenuCheck(command);
  }
  syncStickyMenuCheck(command) {
    const mode = this.preferences?.get?.('commandIconMode') ?? 'mod';
    const sticky = Boolean(command._bzfStickyTarget && this.isSticky(command._bzfStickyTarget));
    command.style?.removeProperty?.('padding-inline-start');
    // Both installed Windows menu.css and CMI match presence, not value.
    if (sticky && ['mod', 'compatibility'].includes(mode)) {
      // Context Menu Icons clears a ticked row's leading padding to make room
      // for its tick. This row shows no tick, so keep the unticked padding
      // and its words stay in line with the other commands.
      command.removeAttribute('checked');
      const padding = this.menuItemPadding(command);
      command.setAttribute('checked', 'true');
      if (padding && this.menuItemPadding(command) !== padding) {
        command.style?.setProperty?.('padding-inline-start', padding, 'important');
      }
    } else if (sticky) command.setAttribute('checked', 'true');
    else command.removeAttribute('checked');
    setStickyMenuDecoration(command, mode, this.host, this.preferences?.get?.('stickyMarker'));
  }
  menuItemPadding(item) {
    try { return this.host.getComputedStyle?.(item)?.paddingInlineStart || null; } catch { return null; }
  }
  handleEvent(event) {
    if (!this.started) return;
    if (this.handleStickyToggle(event)) return;
    // keypress is registered only for the toggle isolation above. Gecko also
    // routes keys typed into web content through this chrome window, so it must
    // never schedule a full projection pass per keystroke.
    if (['pointerdown','mousedown','mouseup','auxclick','dblclick','keyup','keypress'].includes(event.type)) return;
    // The last Sticky tab can take a nested heading with it, even when
    // closing a background tab. Fold that path like a change of selection.
    if (event.type === 'TabClose' && this.projection.get(event.target)?.projected
        && this.projection.get(event.target).visible) this.selectionChanged = true;
    if (event.type === 'TabSelect') {
      this.selectionChanged = true;
      // Native animateSelect auto-expands a folder when all children are active.
      // Sticky contributes visibility, not selection intent: remove our loans
      // before that synchronous native guard, then re-project after dispatch.
      this.projectNativeActiveTabs(new Map());
    }
    if (event.type.startsWith('drag') || event.type === 'drop') {
      if (Array.from(event.dataTransfer?.types ?? []).includes('application/x-moz-tabbrowser-tab')) {
        this.projectNativeFocusableItems();
      }
      return;
    }
    if (event.type === 'keydown' && this.host.gBrowser.tabContainer.contains?.(event.target)) {
      this.projectNativeFocusableItems();
    }
    if (event.type === 'popupshowing') { this.showMenu(event); return; }
    if (event.type === 'click' || event.type === 'keydown') {
      if (event.defaultPrevented) return;
      const target = event.target;
      if (target?.closest?.('input, textarea, textbox, [contenteditable="true"]')
        || event.ctrlKey || event.altKey || event.metaKey) return;
      const row = target?.closest?.('.tab-group-label-container');
      const folder = row?.parentElement;
      if (!folder?.isZenFolder || folderHeaderTargetIsControl(event)) return;
      if (event.type === 'keydown') {
        if (!['Enter',' ','ArrowRight','ArrowLeft'].includes(event.key)) return;
        if (event.key === 'ArrowRight' && !folder.collapsed && !this.projection.get(folder)?.pathOnly) return;
        if (event.key === 'ArrowLeft' && folder.collapsed) return;
      } else {
        if (event.button !== 0) return;
        // Title-text clicks remain owned by the existing delayed rename adapter.
        const rename = createBrowserFolderDoubleClickRenameAdapters(this.host, this.preferences);
        if (this.preferences?.get('doubleClickRename') !== false
          && Number(this.preferences?.get('folderTitleClickDelayMs') ?? 300) > 0
          && rename.getLabelFolder(event)) return;
      }
      event.preventDefault();event.stopImmediatePropagation();this.toggleFolder(folder);return;
    }
    const groupChange = (event.type === 'TabGroupExpand' || event.type === 'TabGroupCollapse') && event.target?.isZenFolder;
    if (groupChange) this.motion.prepare(event.target);
    if (!this.changingDragState && groupChange) {
      const workspace = event.target.parentElement;
      if (workspace?.collapsiblePins === event.target) {
        // Both Space boundaries reset its pinned branches, including the first
        // collapse and events from an inactive Space. Ordinary folders keep their cycle rule.
        for (const branch of this.exposure.exposed) {
          if (workspace.pinnedTabsContainer?.contains(branch)) this.exposure.exposed.delete(branch);
        }
      } else this.exposure.onCollapseChanged(event.target, event.type === 'TabGroupCollapse');
    }
    if (event.type === 'TabGroupExpand' && event.target?.isZenFolder && !this.motion.owns(event.target)) {
      this.prepareNativeExpansion(event.target);
    }
    this.schedule();
  }
  destroy() {
    if (!this.started) return;
    for (const item of this.stickyRemovals.keys()) this.cancelStickyRemoval(item);
    for (const folder of this.dragExposure.keys()) this.cancelDragExpansion(folder);
    this.started = false;
    this.motion.destroy();
    const hook = this.iconHook;this.iconHook = null;
    if (hook && hook.native.updateFolderIcon === hook.wrapper) {
      if (hook.descriptor) Object.defineProperty(hook.native,'updateFolderIcon',hook.descriptor);
      else delete hook.native.updateFolderIcon;
    }
    this.projectNativeActiveTabs(new Map());
    if (this.pending !== null) this.host.clearTimeout(this.pending);
    this.pending = null;this.observer?.disconnect();this.unsubscribe?.();
    for (const event of this.events) this.host.removeEventListener(event, this.onEvent, true);
    for (const type of ['keydown','keypress','keyup']) {
      this.host.removeEventListener(type, this.onStickySystemKey, this.stickySystemKeyOptions);
    }
    for (const menu of this.menus ?? []) menu.removeEventListener('popupshowing', this.onEvent);
    for (const node of this.decorations) node.remove();this.decorations.clear();
    for (const [node, attributes] of [...this.records]) {
      for (const name of [...attributes.keys()]) this.restoreAttribute(node, name);
    }
    this.projection.clear();this.activeIconFolders.clear();this.selectionChanged=false;this.exposure.clear();this.expansionHandoffs.clear();
    this.motion.restoreNativeLayout();
    this.host.gBrowser.tabContainer._invalidateCachedVisibleTabs?.();
  }
}

/** A per-window animation adapter, never a prototype patch. Native collapse
 * events (including SessionStore observers) still run. Every branch whose rows
 * are projected here uses this measured accordion, including ordinary folders.
 * Unmanaged and live folders retain their native animation.
 * Height is interpolated on changed rows only. A new gesture snapshots the
 * current heights and retires the old writer before reversing direction. */
export class StickyProjectionMotion {
  constructor(manager) {
    this.manager = manager; this.host = manager.host;
    this.roots = new Set(); this.hooks = []; this.before = new Map(); this.running = new Map();
    this.managedGroups = new Set();
    this.measurements = new Map();
  }
  start() {
    if (this.hooks.length) return;
    const native = this.host.gZenFolders;
    for (const name of ['animateCollapse', 'animateExpand']) {
      if (typeof native?.[name] !== 'function') continue;
      const original = native[name], motion = this;
      const wrapper = function(group, ...args) {
        if (motion.manager.started && motion.owns(group)) return motion.animate(group);
        return original.call(this, group, ...args);
      };
      const descriptor = Object.getOwnPropertyDescriptor(native, name);
      native[name] = wrapper; this.hooks.push({native, name, original, wrapper, descriptor});
    }
    const strip = this.host.gZenVerticalTabsManager;
    const name = 'animateItemClose', original = strip?.[name], motion = this;
    if (typeof original !== 'function') return;
    const descriptor = Object.getOwnPropertyDescriptor(strip, name);
    if (descriptor ? !descriptor.writable : !Object.isExtensible(strip)) return;
    const wrapper = function(tab, ...args) {
      const folderTab = tab?.localName === 'tab' && tab.closing
        && tab.group?.localName === 'zen-folder' && isRegularFolder(tab.group)
        && !tab.hasAttribute('zen-empty-tab') && !tab.hasAttribute('zen-glance-tab');
      // Zen calls the same hook for the header after the final tab is gone.
      const emptyFolder = tab?.localName === 'zen-folder' && isRegularFolder(tab) && tab.tabs?.length === 0;
      if (this === strip && motion.manager.started && (folderTab || emptyFolder)
          && !tab.hasAttribute('zen-essential')
          && !tab.group?.hasAttribute('split-view-group') && motion.host.gZenUIManager?.motion
          && !motion.host.gReduceMotion && !motion.host.document.hidden) {
        try {
          // Zen fades a full-height row over the next tab as its margin shrinks.
          // Clip to the space left on each frame, including at the scroll limit
          // where the preceding rows move down instead of the next row moving up.
          // An opening tab will finish growing during the fade. Use its full
          // measured height, and leave rows already folding away to Zen.
          const height = tab.hasAttribute('data-bzf-motion')
            ? folderTab && motion.manager.projection?.get(tab)?.visible && motion.measurements.get(tab)
            : motion.host.windowUtils.getBoundsWithoutFlushing(tab).height;
          if (height > 0) {
            const animation = tab.animate({
              marginBottom: ['0px', `-${height}px`],
              clipPath: ['inset(0 0 0% 0)', 'inset(0 0 100% 0)'],
              // A reopened folder forces opacity to 1 while still in the tree.
              ...(emptyFolder ? {filter: ['opacity(1)', 'opacity(0)', 'opacity(0)']} : {opacity: [1, 0, 0, 0]}),
            }, {duration: emptyFolder ? 100 : 150, easing: 'ease-in-out', fill: 'forwards'});
            // Zen waits for this promise before removing the tab. Cancellation
            // (e.g. closing a window) must also let removal finish.
            return animation.finished.catch(() => {});
          }
        } catch { /* Fall back to Zen if the animation API changes. */ }
      }
      return original.call(this, tab, ...args);
    };
    if (!Reflect.set(strip, name, wrapper)) return;
    this.hooks.push({native:strip, name, original, wrapper, descriptor});
  }
  contains(item) { return [...this.roots].some(root => root === item || root.contains?.(item)); }
  measure(projection) {
    for (const root of this.roots) if (!root.isConnected) this.roots.delete(root);
    for (const group of this.managedGroups) if (!group.isConnected) this.managedGroups.delete(group);
    for (const [group, token] of this.running) if (!group.isConnected) token.finish();
    for (const group of this.before.keys()) if (!group.isConnected) this.before.delete(group);
    const next = new Map();
    for (const [item, state] of projection) {
      const height = state.visible && !item.hasAttribute('data-bzf-motion')
        ? item.getBoundingClientRect().height : 0;
      const retained = height > 0 ? height : this.measurements.get(item);
      if (retained) next.set(item, retained);
    }
    this.measurements = next;
  }
  owns(group) {
    if (!this.hooks.length || !group?.isZenFolder || group.isLiveFolder) return false;
    if (this.contains(group)) return true;
    const container = group.parentElement?.collapsiblePins === group ? group.groupContainer : group;
    // Projection hides ordinary children too. Delegating those branches to
    // native motion measures rows after they vanished and produces a snap.
    return [...this.manager.projection].some(([item]) => container?.contains?.(item));
  }
  prepareSelection(projection) {
    const groups = new Set();
    for (const [item,old] of this.manager.projection) {
      const next = projection.get(item);
      if (!next || old.visible === next.visible || (!old.projected && !next.projected)) continue;
      let group = null;
      for (let parent = item.group; parent?.isZenFolder; parent = parent.group) if (parent.collapsed) group = parent;
      const workspace = this.manager.pinnedWorkspace(item);
      if (workspace?.hasCollapsedPinnedTabs) group = workspace.collapsiblePins;
      if (group && this.owns(group)) groups.add(group);
    }
    const roots = [...groups].filter(group=>![...groups].some(other=>other!==group && other.contains?.(group)));
    for (const group of roots) this.prepare(group);
    return roots;
  }
  prepare(group) {
    if (!this.owns(group) || this.before.has(group)) return;
    const container = group.parentElement?.collapsiblePins === group ? group.groupContainer : group;
    const snapshot = new Map();
    for (const [item, state] of this.manager.projection) {
      if (container !== item && !container?.contains?.(item)) continue;
      const moving = item.hasAttribute('data-bzf-motion');
      const current = item.getBoundingClientRect().height;
      // Native groups may set aria-hidden before the collapse event. Do not
      // mistake that instant CSS hide for the previous visible geometry.
      const height = !moving && state.visible && current === 0
        ? this.measurements.get(item) ?? 0 : current;
      snapshot.set(item, {visible:state.visible, height, moving});
    }
    for (const token of [...this.running.values()]) {
      if (container === token.container || container?.contains?.(token.container)
        || token.container?.contains?.(container)) token.finish();
    }
    let root = group;
    if (group.parentElement?.collapsiblePins === group) root = group.groupContainer;
    else while (root.group?.isZenFolder) root = root.group;
    this.roots.add(root);
    this.managedGroups.add(group);
    for (const item of this.manager.projection.keys()) {
      if (item.isZenFolder && this.contains(item)) this.managedGroups.add(item);
    }
    this.before.set(group, snapshot);
  }
  async animate(group) {
    const manager = this.manager;
    if (!this.before.has(group)) this.prepare(group);
    const before = this.before.get(group) ?? new Map(); this.before.delete(group);
    this.host.gZenFolders?.cancelPopupTimer?.();
    // Native restoration can leave the container hidden. CSS projects it while
    // collapsed; an explicit expansion must also perform native unhide/cleanup.
    group.groupContainer?.removeAttribute('hidden');
    if (!group.collapsed) {
      group.removeAttribute('has-active');
      if (Array.isArray(group.activeTabs)) group.activeTabs = [];
    }
    manager.refresh();
    if (group.collapsed && group.activeTabs?.length) manager.write(group, 'has-active', 'true');
    this.host.gZenFolders?.updateFolderIcon?.(group);
    const changed = new Map();
    for (const [item, state] of manager.projection) {
      const old = before.get(item);
      if (!old || !this.contains(item) || (old.visible === state.visible && !old.moving)) continue;
      changed.set(item, {from:old.height, to:state.visible ? item.getBoundingClientRect().height : 0});
    }
    // A whole hidden subfolder is one accordion row, not a second animation
    // on every descendant inside it.
    for (const item of [...changed.keys()]) {
      for (let parent = item.parentElement; parent; parent = parent.parentElement) {
        if (changed.has(parent)) { changed.delete(item); break; }
      }
    }
    if (this.host.matchMedia?.('(prefers-reduced-motion: reduce)').matches || !changed.size) return;
    await new Promise(resolve => {
      const heights = new Map();
      const setHeight = (item, value) => {
        let record = heights.get(item);
        const current = item.style.getPropertyValue('--bzf-motion-height');
        const priority = item.style.getPropertyPriority('--bzf-motion-height');
        if (!record) {
          record = {before:current, priority, last:current, lastPriority:priority};
          heights.set(item, record);
        }
        // A later owner of this property wins, including at teardown.
        if (current !== record.last || priority !== record.lastPriority) return;
        item.style.setProperty('--bzf-motion-height', value);
        record.last = value; record.lastPriority = '';
      };
      const token = {frame:null,
        container:group.parentElement?.collapsiblePins === group ? group.groupContainer : group,
        finish:() => {
        if (this.running.get(group) !== token) return;
        if (token.frame !== null) this.host.cancelAnimationFrame(token.frame);
        for (const item of changed.keys()) {
          manager.restoreAttribute(item, 'data-bzf-motion');
          const record = heights.get(item);
          if (record && item.style.getPropertyValue('--bzf-motion-height') === record.last
            && item.style.getPropertyPriority('--bzf-motion-height') === record.lastPriority) {
            if (record.before) item.style.setProperty('--bzf-motion-height', record.before, record.priority);
            else item.style.removeProperty('--bzf-motion-height');
          }
        }
        this.running.delete(group); resolve();
      }};
      this.running.set(group, token);
      for (const [item, height] of changed) {
        setHeight(item, `${height.from}px`);
        manager.write(item, 'data-bzf-motion', 'true');
      }
      let start;
      const tick = time => {
        if (!manager.started || this.running.get(group) !== token) return token.finish();
        start ??= time;
        const progress = Math.min(1, (time - start) / 180);
        const eased = progress * progress * (3 - 2 * progress);
        for (const [item, height] of changed) setHeight(item, `${height.from + (height.to - height.from) * eased}px`);
        if (progress === 1) token.finish();
        else token.frame = this.host.requestAnimationFrame(tick);
      };
      token.frame = this.host.requestAnimationFrame(tick);
    });
    if (manager.started) manager.refresh();
  }
  destroy() {
    for (const token of [...this.running.values()]) token.finish();
    this.nativeHandoff = {
      groups:[...this.managedGroups],
      methods:new Map(this.hooks.map(hook => [hook.name, {native:hook.native, original:hook.original}])),
    };
    for (const root of this.roots) {
      const workspace = root.closest?.('zen-workspace');
      if (workspace?.pinnedTabsContainer === root && workspace.collapsiblePins) this.nativeHandoff.groups.push(workspace.collapsiblePins);
    }
    for (const {native,name,wrapper,descriptor} of this.hooks) {
      if (native[name] !== wrapper) continue;
      if (descriptor) Object.defineProperty(native,name,descriptor); else delete native[name];
    }
    this.hooks=[];this.before.clear();this.roots.clear();this.managedGroups.clear();this.measurements.clear();
  }
  restoreNativeLayout() {
    // Run only after the projection and borrowed active flags are gone. Zen
    // must recompute its own collapsed layout when the mod is disabled/reloaded.
    const handoff = this.nativeHandoff; this.nativeHandoff = null;
    if (!handoff) return;
    for (const group of handoff.groups.reverse()) {
      if (!group.isConnected) continue;
      // Hidden workspaces cannot supply a meaningful collapse height. With no
      // native active member, hiding the container is Zen's collapsed endpoint
      // and its next expansion removes that attribute normally.
      if (!this.manager.isCurrentWorkspaceItem(group) && group.collapsed
        && !group.activeTabs?.length) {
        group.groupContainer?.setAttribute('hidden', 'true');
        continue;
      }
      const method = handoff.methods.get(group.collapsed ? 'animateCollapse' : 'animateExpand');
      try { Promise.resolve(method?.original.call(method.native, group)).catch(error => this.manager.report(error)); }
      catch (error) { this.manager.report(error); }
    }
  }
}

export function isRegularFolder(folder) {
  return Boolean(folder?.isZenFolder && !folder?.isLiveFolder);
}

const DRAG_DIAGNOSTIC_TYPES = new Set([
  "dragstart-capture", "dragstart-postnative", "capture", "postnative", "acceptance", "track",
  "dwell-start", "dwell-cancel", "dwell-expiry", "suspend", "chooser-show", "chooser-hide",
  "layout-stale", "dragleave", "drop", "dragend", "cancel", "cleanup", "refresh",
  "copy-request", "copy-success", "copy-failure",
]);
const DRAG_DIAGNOSTIC_REASONS = new Set([
  "source_missing", "source_not_tab", "source_disconnected", "source_foreign", "source_outside_tabs",
  "source_unsupported", "source_placeholder", "source_multiselected", "source_tab_list", "source_workspace",
  "moving_items", "session_missing", "session_changed", "layout_missing", "target_outside_pins",
  "target_outside_root", "outside_viewport", "outside_trigger", "pointer_missing", "suspended",
  "finish_pending", "pointer_not_accepted", "layout_invalidated", "mime_missing", "multiple_transfer_items",
  "payload_mismatch", "native_rejected", "copy_effect", "release_not_move", "acceptance_exception",
  "source_ineligible", "default_not_prevented", "default_prevented", "geometry_unavailable", "sampling_failed",
]);

// Only fixed-schema primitives enter this buffer. No events, nodes, native data,
// names, URLs or error messages are retained; object correlation uses weak IDs.
export class DragDiagnosticRecorder {
  constructor({preferences = null, now = () => globalThis.performance?.now?.() ?? 0, capacity = 8192} = {}) {
    this.preferences = preferences;
    this.now = now;
    this.capacity = Number.isInteger(capacity) ? Math.max(1, Math.min(8192, capacity)) : 8192;
    this.enabled = false;
    this.started = false;
    this.clear();
  }

  clear() {
    this.entries = [];
    this.droppedEvents = {};
    this.truncated = this.sequence = this.attempt = this.nextToken = 0;
    this.lastStart = this.startedAt = null;
    this.tokens = new WeakMap();
    this.lastRecords = new Map();
  }

  start() {
    if (this.started) return;
    this.started = true;
    const update = value => {
      const enabled = value === true;
      if (enabled !== this.enabled) this.clear();
      this.enabled = enabled;
    };
    try {
      update(this.preferences?.get?.("dragDiagnosticsEnabled"));
      this.unsubscribe = this.preferences?.subscribe?.("dragDiagnosticsEnabled", update);
    } catch { this.enabled = false; }
  }

  token(object) {
    if (!this.enabled || !object || !["object", "function"].includes(typeof object)) return null;
    if (!this.tokens.has(object)) this.tokens.set(object, ++this.nextToken);
    return this.tokens.get(object);
  }

  beginAttempt(event) {
    if (!this.enabled) return;
    const token = this.token(event);
    if (token !== this.lastStart) { this.attempt++; this.lastStart = token; this.lastRecords.clear(); }
  }

  alias(pointer, event) {
    if (this.enabled && pointer && event) this.tokens.set(pointer, this.token(event));
  }

  record(type, fields = {}) {
    if (!this.enabled || !DRAG_DIAGNOSTIC_TYPES.has(type)) return;
    try {
      const now = this.now();
      if (this.startedAt === null) this.startedAt = Number.isFinite(now) ? now : 0;
      const entry = {seq: ++this.sequence, ms: Number.isFinite(now) ? Math.max(0, Math.round(now - this.startedAt)) : 0,
        attempt: this.attempt, type, reasons: []};
      for (const key of ["event", "source", "target", "candidate", "x", "y", "delay", "itemCount",
        "endTop", "endBottom", "triggerTop", "triggerBottom", "sectionLeft", "sectionRight",
        "viewportTop", "viewportBottom", "footerTop", "footerBottom"]) {
        const value = fields[key];
        if (typeof value === "number" && Number.isFinite(value)) entry[key] = Math.round(value * 10) / 10;
      }
      for (const key of ["suspended", "pointerAccepted", "finishPending", "invalidated", "footerVisible",
        "defaultPrevented", "sessionCurrent", "inTabs", "inPins", "inRoot", "inViewport", "inTrigger",
        "accepted", "mimePresent", "payloadMatches", "nativeChecked", "sourceValid", "activeDrag"]) {
        if (typeof fields[key] === "boolean") entry[key] = fields[key];
      }
      if (["dragstart", "dragover", "dragleave", "drop", "dragend", "blur", "pointerdown", "click", "keydown", "dragenter", "TabGroupExpand", "TabGroupCollapse"].includes(fields.eventType)) entry.eventType = fields.eventType;
      if (["source", "folder", "section", "footer", "separator", "tabs", "other", "none"].includes(fields.targetKind)) entry.targetKind = fields.targetKind;
      if (["move", "copy", "none", "link", "other"].includes(fields.nativeEffect)) entry.nativeEffect = fields.nativeEffect;
      if (Array.isArray(fields.reasons)) entry.reasons = [...new Set(fields.reasons.filter(reason => DRAG_DIAGNOSTIC_REASONS.has(reason)))];
      // Coalesce only unchanged per-type observations within this attempt. Keep
      // count/time ranges and first/latest event IDs, not an invented delivery cause.
      const coalescible = ["capture", "postnative", "acceptance", "track", "suspend"].includes(type);
      const key = `${type}:${entry.eventType ?? ""}`;
      const {seq, ms, event, ...stable} = entry;
      const fingerprint = coalescible ? JSON.stringify(stable) : null;
      const previous = this.lastRecords.get(key);
      if (coalescible && previous?.fingerprint === fingerprint) {
        previous.entry.repeatCount++;
        previous.entry.lastMs = ms;
        if (event !== undefined) previous.entry.lastEvent = event;
        return;
      }
      entry.repeatCount = 1; entry.lastMs = ms;
      if (event !== undefined) entry.lastEvent = event;
      if (this.entries.length === this.capacity) {
        const dropped = this.entries.shift(); this.truncated++;
        this.droppedEvents[dropped.type] = (this.droppedEvents[dropped.type] ?? 0) + dropped.repeatCount;
        const droppedKey = `${dropped.type}:${dropped.eventType ?? ""}`;
        if (this.lastRecords.get(droppedKey)?.entry === dropped) this.lastRecords.delete(droppedKey);
      }
      this.entries.push(entry);
      if (coalescible) this.lastRecords.set(key, {entry, fingerprint});
    } catch { /* Diagnostics must never participate in native drag decisions. */ }
  }

  snapshot() {
    const configuredDelays = {};
    for (const key of ["dragDestinationDelayMs", "dragHoverDelayMs", "dragRecollapseDelayMs"]) {
      try {
        const value = this.preferences?.get?.(key);
        configuredDelays[key] = Number.isInteger(value) && value >= 0 && value <= 2147483647 ? value : null;
      } catch { configuredDelays[key] = null; }
    }
    return {schema: 1, diagnosticBuild: "0.3.57", configuredDelays,
      enabled: this.enabled, capacity: this.capacity, truncated: this.truncated,
      droppedEvents: {...this.droppedEvents}, attempts: this.attempt,
      entries: this.entries.map(entry => ({...entry, reasons: [...entry.reasons]}))};
  }

  destroy() {
    try { this.unsubscribe?.(); } catch {}
    this.unsubscribe = null;
    this.enabled = this.started = false;
    this.clear();
  }
}

export class DragDiagnosticsMenuManager {
  constructor(host, preferences, recorder) {
    this.host = host; this.preferences = preferences; this.recorder = recorder;
    this.stops = []; this.item = this.menu = this.folder = null;
  }

  start(signal) {
    if (this.started || signal?.aborted) return;
    this.started = true;
    try {
      this.menu = this.host.document?.getElementById?.("zenFolderActions");
      this.onShowing = event => { if (event.target === this.menu) this.show(event); };
      this.menu?.addEventListener("popupshowing", this.onShowing);
      for (const key of ["dragDiagnosticsEnabled", "commandIconMode"]) {
        const stop = this.preferences?.subscribe?.(key, () => {
          try { if (!this.recorder.enabled) this.removeItem(); else this.decorate(); } catch {}
        });
        if (stop) this.stops.push(stop);
      }
      signal?.addEventListener?.("abort", () => this.destroy(), {once: true});
    } catch { this.destroy(); }
  }

  decorate() {
    setBzfCommandIcon(this.item, "chrome://global/skin/icons/edit-copy.svg",
      this.preferences?.get?.("commandIconMode") ?? "mod", this.host);
  }

  show(event) {
    try {
      this.folder = browserContextFolder(this.host, event);
      if (!this.recorder.enabled) { this.removeItem(); return; }
      const eligible = isRegularFolder(this.folder) && this.folder.isConnected;
      if (!this.item && eligible) {
        const item = this.host.document.createXULElement("menuitem");
        item.id = "better-zen-folders-copy-drag-diagnostics";
        item.setAttribute("label", "Copy Drag Diagnostics");
        this.onCommand = command => { if (command.target === item) this.copy(command); };
        item.addEventListener("command", this.onCommand);
        this.menu.appendChild(item); this.item = item;
      }
      if (this.item) { this.item.hidden = !eligible; this.decorate(); }
    } catch { /* Never break native popup delivery. */ }
  }

  copy(event) {
    try {
      if (!this.started || !this.recorder.enabled || !this.item || this.item.hidden
        || !isRegularFolder(this.folder) || !this.folder.isConnected) return;
      event.preventDefault(); event.stopPropagation();
      this.recorder.record("copy-request");
      const classes = this.host.Cc ?? this.host.Components?.classes;
      const interfaces = this.host.Ci ?? this.host.Components?.interfaces;
      // Native clipboard only, once, and only for this explicit command.
      const helper = classes?.["@mozilla.org/widget/clipboardhelper;1"]?.getService(interfaces?.nsIClipboardHelper);
      if (!helper) throw new Error();
      helper.copyString(JSON.stringify(this.recorder.snapshot(), null, 2));
      this.recorder.record("copy-success");
      this.item.setAttribute("tooltiptext", "Drag diagnostics copied");
    } catch {
      try { this.recorder.record("copy-failure"); this.item?.setAttribute("tooltiptext", "Unable to copy drag diagnostics"); } catch {}
    }
  }

  removeItem() {
    if (!this.item) return;
    this.item.removeEventListener("command", this.onCommand);
    setBzfCommandIcon(this.item, null, "off", this.host);
    this.item.remove(); this.item = null;
  }

  destroy() {
    try { this.menu?.removeEventListener("popupshowing", this.onShowing); } catch {}
    for (const stop of this.stops.splice(0)) { try { stop(); } catch {} }
    try { this.removeItem(); } catch {}
    this.menu = this.folder = null; this.started = false;
  }
}

// A drag-only footer supplies explicit hierarchy boundaries; native Zen still
// accepts the event, pins the tab, moves it, and owns autoscroll/drag teardown.
export class FolderEndDropManager {
  constructor(adapters) {
    this.adapters = adapters;
    this.listeners = [];
    this.source = null;
    this.footer = null;
    this.layout = null;
    this.pointer = null;
    this.restorePreview = null;
    this.restoreDrop = null;
    this.stopWatching = null;
    this.cancelRefresh = null;
    this.cancelFinish = null;
    this.suspended = false;
    this.invalidated = false;
    this.retiredFooter = null;
    this.dragData = null;
    this.cancelDwell = null;
    this.pointerAccepted = false;
  }

  diagnose(type, event = this.pointer, extra = {}) {
    try {
      const recorder = this.adapters.diagnostics;
      if (!recorder?.enabled) return;
      if (type === "dragstart-capture" || type === "dragstart-postnative") recorder.beginAttempt(event);
      const source = this.source ?? (type.startsWith("dragstart") ? this.adapters.getSource(event) : null);
      let sample;
      try { sample = this.adapters.diagnosticState?.(source, event, this.layout, this.footer) ?? {}; }
      catch { sample = {reasons: ["sampling_failed"]}; }
      const reasons = [...(sample.reasons ?? [])];
      if (this.suspended) reasons.push("suspended");
      if (this.cancelFinish) reasons.push("finish_pending");
      if (!this.pointerAccepted) reasons.push("pointer_not_accepted");
      if (this.invalidated) reasons.push("layout_invalidated");
      if (this.source && this.source._dragData !== this.dragData) reasons.push("session_changed");
      recorder.record(type, {...sample, event: recorder.token(event), source: recorder.token(source),
        target: recorder.token(event?.target), eventType: event?.type, x: event?.clientX, y: event?.clientY,
        suspended: this.suspended, pointerAccepted: this.pointerAccepted, finishPending: !!this.cancelFinish,
        invalidated: this.invalidated, footerVisible: !!this.footer, defaultPrevented: event?.defaultPrevented,
        ...extra, reasons: [...reasons, ...(extra.reasons ?? [])]});
    } catch { /* Observing a drag must not change its outcome. */ }
  }

  start(signal) {
    if (this.listeners.length || signal?.aborted) return;
    const root = this.adapters.eventTarget();
    const tabs = this.adapters.dragStartTarget();
    if (!root || !tabs) return;
    try { this.adapters.diagnostics?.start(); } catch {}
    const listen = (target, type, callback, capture = false) => {
      target.addEventListener(type, callback, capture);
      this.listeners.push(() => target.removeEventListener(type, callback, capture));
    };
    // Registered after native on the SAME target: stopPropagation in native
    // does not block this listener, whereas a window bubble listener would miss it.
    listen(tabs, "dragstart", event => this.begin(event));
    listen(root, "dragstart", event => this.diagnose("dragstart-capture", event), true);
    listen(root, "dragover", event => this.beforeDragOver(event), true);
    listen(tabs, "dragover", event => this.afterNativeDragOver(event));
    listen(root, "drop", event => this.prepareDrop(event), true);
    listen(root, "dragleave", event => this.leave(event), true);
    listen(root, "dragend", event => { this.diagnose("dragend", event); if (!this.cancelFinish) this.cleanup(); }, true);
    for (const type of ["pointerdown", "click"]) {
      listen(root, type, event => { this.diagnose("cancel", event); this.cleanup(); }, true);
    }
    listen(root, "blur", event => {
      this.diagnose("capture", event);
      if (event.target === root) this.suspend();
    }, true);
    listen(root, "keydown", event => { if (event.key === "Escape") { this.diagnose("cancel", event); this.cleanup(); } }, true);
    if (signal?.addEventListener) listen(signal, "abort", () => this.destroy());
  }

  begin(event) {
    this.cleanup();
    this.diagnose("dragstart-postnative", event);
    const source = this.adapters.getSource(event);
    if (!source || !this.adapters.accepts(source, event, false, true)) return;
    this.source = source;
    this.dragData = source._dragData;
    this.stopWatching = this.adapters.watch(() => {
      if (this.cancelRefresh || this.cancelFinish) return;
      this.cancelRefresh = this.adapters.defer(() => {
        this.cancelRefresh = null;
        this.diagnose("refresh");
        if (this.pointer && this.pointerAccepted) this.track(this.pointer);
      });
    });
  }

  clearPreview() {
    this.restorePreview?.();
    this.restorePreview = null;
  }

  hideFooter() {
    if (this.footer) this.diagnose("chooser-hide");
    this.clearPreview();
    this.footer?.element.remove();
    this.footer = null;
  }

  cancelDestinationDwell() {
    if (this.cancelDwell) this.diagnose("dwell-cancel");
    this.cancelDwell?.();
    this.cancelDwell = null;
  }

  sameLayout(a, b) {
    return Boolean(a && b && a.pins === b.pins && a.root === b.root
      && a.chain.length === b.chain.length && a.chain.every((folder, i) => folder === b.chain[i])
      && a.intents.every((intent, i) => intent.folder === b.intents[i]?.folder
        && intent.anchor === b.intents[i]?.anchor && intent.before === b.intents[i]?.before));
  }

  currentSession() {
    return Boolean(this.source && this.adapters.isSessionCurrent(this.source, this.dragData));
  }

  suspend() {
    this.diagnose("suspend");
    this.cancelDestinationDwell();
    this.hideFooter();
    this.layout = this.pointer = null;
    this.pointerAccepted = false;
    this.invalidated = false;
    this.suspended = true;
  }

  leave(event) {
    this.diagnose("dragleave", event);
    if (!this.source || this.cancelFinish) return;
    // A descendant transition can be delivered after entering its new target.
    // Preserve a valid trigger/chooser region, but never retain an outside one.
    const pointer = { ...this.pointer, target: event.relatedTarget,
      clientX: event.clientX, clientY: event.clientY };
    if (this.footer?.element.contains(event.relatedTarget)
      || (this.layout && this.adapters.inTrigger(this.layout, pointer))) return;
    if (event.relatedTarget && this.pointer?.target !== event.target
      && !event.target?.contains?.(this.pointer?.target)
      && this.adapters.inTrigger(this.layout, this.pointer)) return;
    this.suspend();
  }

  refresh({ target = this.pointer?.target, rearm = false, dropping = false } = {}) {
    if (!this.source || this.cancelFinish || this.suspended) return false;
    const next = this.adapters.getLayout(this.source, this.layout?.root);
    if (this.invalidated || !this.sameLayout(next, this.layout)) {
      this.diagnose("layout-stale");
      // Invalidation is not drag termination. Keep the source and watcher so a
      // hover expansion/recollapse can re-arm on a later accepted move.
      this.invalidated = true;
      this.clearPreview();
      const oldFooter = this.footer?.element ?? this.retiredFooter;
      const occupied = oldFooter?.contains(target) === true;
      if (dropping || (occupied && (next || rearm))) {
        // The event path is already fixed, but native pin routing reads LIVE
        // closest() ancestry. Never detach its target during drop capture.
        // Occupied rows also retain their old labels, with no custom receiver.
        this.footer?.element.setAttribute("data-bzf-drop-stale", "true");
        this.footer?.element.setAttribute("aria-disabled", "true");
        return false;
      }
      this.retiredFooter = oldFooter;
      this.hideFooter();
      this.layout = null;
      if (!next || !rearm || occupied) return false;
      this.invalidated = false;
      this.retiredFooter = null;
    }
    this.layout = next;
    if (this.footer) this.adapters.updateFooter(this.footer, next);
    return true;
  }

  track(pointer) {
    this.diagnose("track", pointer);
    if (!this.currentSession()) { this.cleanup(); return; }
    if (!this.adapters.accepts(this.source, pointer)) { this.suspend(); return; }
    this.clearPreview();
    const occupied = Boolean(this.adapters.hitTest(this.footer, pointer));
    if (this.footer) {
      if (!this.refresh({ target: pointer.target }) && occupied) return;
      if (this.footer && (occupied || this.adapters.inTrigger(this.layout, pointer))) {
        this.preview(pointer);
        return;
      }
      this.hideFooter();
    }
    const next = this.adapters.findLayout(this.source, pointer);
    if (!next) {
      this.cancelDestinationDwell(); this.layout = null; this.invalidated = false;
      return;
    }
    // Native drag handling can move the boundary after our capture check.
    // This fresh, accepted trigger restores eligibility; a previous outside
    // result must not strand the newly started dwell in the suspended state.
    this.suspended = false;
    if (this.cancelDwell && this.sameLayout(next, this.layout)) return;
    this.cancelDestinationDwell();
    this.layout = next; this.invalidated = false; this.retiredFooter = null;
    const delay = parseNumericSetting("dragDestinationDelayMs", this.adapters.getDestinationDelayMs()) ?? 300;
    const dragData = this.dragData;
    this.diagnose("dwell-start", pointer, {delay});
    const reveal = () => {
      this.diagnose("dwell-expiry");
      if (this.layout !== next || this.dragData !== dragData) return;
      this.cancelDwell = null;
      if (!this.currentSession()) { this.cleanup(); return; }
      if (this.suspended || this.cancelFinish || !this.pointerAccepted || this.layout !== next) return;
      const current = this.adapters.getLayout(this.source, next.root);
      if (!this.sameLayout(current, next) || !this.adapters.inTrigger(current, this.pointer)
        || !this.adapters.accepts(this.source, this.pointer)) { this.layout = null; return; }
      this.layout = current;
      this.footer = this.adapters.createFooter(current);
      this.diagnose("chooser-show");
    };
    if (delay === 0) reveal();
    else this.cancelDwell = this.adapters.setDestinationTimer(reveal, delay);
  }

  beforeDragOver(event) {
    this.diagnose("capture", event);
    this.clearPreview();
    this.pointer = null;
    this.pointerAccepted = false;
    if (!this.source || this.cancelFinish) return;
    if (!this.currentSession()) { this.cleanup(); return; }
    if (!this.adapters.accepts(this.source, event)) {
      this.suspend();
      return;
    }
    if (!this.adapters.hitTest(this.footer, event) && !this.adapters.findLayout(this.source, event)) {
      this.suspend();
      return;
    }
    this.suspended = false;
    if (this.footer) this.refresh({ target: event.target });
  }

  afterNativeDragOver(event) {
    this.diagnose("postnative", event, {reasons: event.defaultPrevented ? [] : ["default_not_prevented"]});
    if (!this.source || this.cancelFinish || !event.defaultPrevented
      || !this.adapters.accepts(this.source, event)) return;
    this.pointer = { target: event.target, clientX: event.clientX, clientY: event.clientY,
      dataTransfer: event.dataTransfer };
    try { this.adapters.diagnostics?.alias(this.pointer, event); } catch {}
    this.pointerAccepted = true;
    this.track(this.pointer);
  }

  preview(pointer) {
    if (this.invalidated) return;
    const hit = this.adapters.hitTest(this.footer, pointer);
    if (hit) this.restorePreview = this.adapters.showPreview(hit);
  }

  prepareDrop(event) {
    this.diagnose("drop", event);
    if (!this.source || this.cancelFinish) return;
    this.cancelDestinationDwell();
    this.clearPreview();
    // Re-read coordinates, projection, native acceptance, and anchors at release.
    if (this.currentSession() && this.footer && !event.defaultPrevented && this.adapters.accepts(this.source, event, true)) {
      this.suspended = false;
      if (this.refresh({ target: event.target, dropping: true })) {
        const hit = this.adapters.hitTest(this.footer, event);
        if (hit) this.restoreDrop = this.adapters.prepareNativeDrop(this.source, hit.intent);
      }
    }
    if (!this.source) return;
    // Keep target ancestry intact until native's bubble listener has pinned/moved
    // the tab and the hover guard has captured its semantic destination.
    this.cancelFinish = this.adapters.defer(() => {
      this.cancelFinish = null;
      this.cleanup();
    });
  }

  composeHoverAdapters(adapters) {
    const folderFor = (target, fallback) => {
      const entry = !this.invalidated && this.footer?.rows.find(row => row.element.contains(target));
      return entry ? entry.intent.folder : fallback();
    };
    return {
      ...adapters,
      // Chooser hover preserves an already-open path without starting a native
      // folder expansion. Drop resolution below still uses the selected intent.
      getDestinationHoverFolder: event => {
        if (!this.source || this.invalidated) return undefined;
        if (this.adapters.hitTest(this.footer, event)) return this.layout?.chain.at(-1);
        return this.adapters.findLayout(this.source, event)?.chain.at(-1);
      },
      getTargetFolder: event => {
        const hit = !this.invalidated && this.adapters.hitTest(this.footer, event);
        return hit ? hit.intent.folder : folderFor(event.target, () => adapters.getTargetFolder(event));
      },
      getRelatedTargetFolder: event => folderFor(event.relatedTarget, () => adapters.getRelatedTargetFolder(event)),
    };
  }

  cleanup() {
    if (this.source || this.footer || this.cancelDwell) this.diagnose("cleanup");
    this.cancelDestinationDwell();
    this.cancelRefresh?.();
    this.cancelFinish?.();
    this.cancelRefresh = this.cancelFinish = null;
    this.stopWatching?.();
    this.stopWatching = null;
    this.hideFooter();
    this.restoreDrop?.();
    this.restoreDrop = null;
    this.source = this.layout = this.pointer = null;
    this.dragData = null;
    this.pointerAccepted = false;
    this.suspended = false;
    this.invalidated = false;
    this.retiredFooter = null;
  }

  destroy() {
    this.cleanup();
    for (const remove of this.listeners.splice(0)) remove();
    try { this.adapters.diagnostics?.destroy(); } catch {}
  }
}

export class FolderPopulationRegistry {
  constructor() {
    this.holds = new WeakMap();
    this.releaseSubscribers = new Set();
  }

  hold(folder) {
    if (!folder || (typeof folder !== "object" && typeof folder !== "function")) {
      throw new TypeError("folder population hold requires an object");
    }
    this.holds.set(folder, (this.holds.get(folder) ?? 0) + 1);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const count = this.holds.get(folder) ?? 0;
      if (count > 1) {
        this.holds.set(folder, count - 1);
        return;
      }
      this.holds.delete(folder);
      for (const callback of [...this.releaseSubscribers]) {
        try { callback(folder); } catch {}
      }
    };
  }

  isHeld(folder) {
    return (this.holds.get(folder) ?? 0) > 0;
  }

  subscribeReleased(callback) {
    if (typeof callback !== "function") {
      throw new TypeError("folder population release subscriber must be a function");
    }
    this.releaseSubscribers.add(callback);
    let subscribed = true;
    return () => {
      if (!subscribed) return;
      subscribed = false;
      this.releaseSubscribers.delete(callback);
    };
  }
}

export const RESTORE_KEY = "betterZenFolders.restore.v1";
// "<deletion nonce>:<index>", written on each tab of a folder as it is deleted,
// in its own key so that versions without nested undo read the notes unchanged.
export const DELETION_KEY = "betterZenFolders.deletion.v1";
const DELETION_TOKEN = /^([A-Za-z0-9-]{8,64}):(\d{1,5})$/;
export const DEFAULT_MAX_FOLDER_DEPTH = 5;
export const DRAG_HOVER_DELAY_MS = 500;
export const FOLDER_DOUBLE_CLICK_DELAY_MS = 300;
export const PREFERENCE_BRANCH = "better-zen-folders.";
export const FOLDER_COLOR_LEDGER_PREF = "better-zen-folders.folder-colors.v1";
export const FOLDER_COLOR_BINDINGS_PREF = "better-zen-folders.folder-color-presets.v1";
export const MAX_FOLDER_COLOR_ENTRIES = 256;

const FOLDER_COLOR_RECORD_VERSION = 1;

export function normalizeFolderColor(value) {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)
    ? value.toLowerCase()
    : null;
}

function preferenceDefinition(property, kind, defaultValue, allowedValues = null) {
  return Object.freeze({
    property: `${PREFERENCE_BRANCH}${property}`,
    kind,
    defaultValue,
    allowedValues: allowedValues ? Object.freeze([...allowedValues]) : null,
  });
}

const DEFAULT_FOLDER_COLOR_SWATCHES = Object.freeze([
  ["Red", "#e76565"], ["Orange", "#ef8f4b"], ["Yellow", "#e3bd41"], ["Green", "#51c67c"],
  ["Cyan", "#3ebcd2"], ["Blue", "#5f95eb"], ["Purple", "#9b79ea"], ["Pink", "#e46da9"],
].map(Object.freeze));

export function folderColorSwatches(preferences) {
  // A preset keeps its colour name until you change it in the settings.
  return DEFAULT_FOLDER_COLOR_SWATCHES.map(([name, color], i) => {
    const chosen = normalizeFolderColor(preferences?.get?.(`palette${i + 1}`)) ?? color;
    return chosen === color ? [name, color] : [`Swatch ${i + 1}`, chosen];
  });
}

// Drag wait times, in ms: holding over a closed folder before it opens, waiting at a
// folder's bottom edge before the drop list shows, and closing a drag-opened folder.
export const DRAG_TIMING_PRESETS = Object.freeze({
  short: Object.freeze({hover: 250, destination: 150, recollapse: 250}),
  normal: Object.freeze({hover: 500, destination: 300, recollapse: 500}),
  long: Object.freeze({hover: 1000, destination: 600, recollapse: 1000}),
});

export const PREFERENCE_DEFINITIONS = Object.freeze({
  // Pinned URLs in Folders: "chosen" (only tabs you pin), "new" (new folder tabs are
  // pinned too) or "off" (Zen's own behaviour). Replaces two checkboxes in 0.3.35.
  folderUrlPins: preferenceDefinition("folder-url-pins", "string", "chosen", ["chosen", "new", "off"]),
  showRootPinBadge: preferenceDefinition("show-root-pin-badge", "boolean", false),
  showEmptyFolderActiveIndicator: preferenceDefinition("show-empty-folder-active-indicator", "boolean", false),
  urlUnpinGraceSeconds: preferenceDefinition("url-unpin-grace-seconds", "string", "0"),
  // What Can Be Sticky: replaces the separate tab and folder checkboxes in 0.3.35.
  sticky: preferenceDefinition("sticky", "string", "all", ["all", "tabs", "folders", "off"]),
  stickyMarker: preferenceDefinition("sticky-marker", "string", "underline", ["underline", "corner"]),
  stickyRemovalDelaySeconds: preferenceDefinition("sticky-removal-delay-seconds", "string", "0.5"),
  previewSubfolders: preferenceDefinition("preview-subfolders", "string", "expanded", ["expanded", "children", "collapsed", "hide"]),
  subfolderCollapsePolicy: preferenceDefinition("subfolder-collapse-policy", "string", "hide", ["hide", "expanded", "all"]),
  folderStateChevron: preferenceDefinition("folder-state-chevron", "string", "outline-free", ["outline-free", "always", "hidden"]),
  showFolderUnloadButton: preferenceDefinition("show-folder-unload-button", "boolean", false),
  // about:config only since 0.3.35 (see development/better-zen-folders/README.md).
  dragDiagnosticsEnabled: preferenceDefinition("drag-diagnostics-enabled", "boolean", false),
  // Drag Wait Times: preserve the previous preset until the first edit of an individual wait.
  dragTiming: preferenceDefinition("drag-timing", "string", "normal", ["short", "normal", "long", "custom"]),
  customDragHoverDelayMs: preferenceDefinition("drag-hover-delay-ms", "number", 500),
  customDragDestinationDelayMs: preferenceDefinition("drag-destination-delay-ms", "number", 300),
  customDragRecollapseDelayMs: preferenceDefinition("drag-recollapse-delay-ms", "number", 500),
  newTabButtonVisibility: preferenceDefinition(
    "new-tab-button-visibility",
    "string",
    "hover",
    ["hover", "always", "hidden"],
  ),
  newTabPosition: preferenceDefinition("new-tab-position", "string", "bottom", ["bottom", "top"]),
  movedTabPosition: preferenceDefinition("moved-tab-position", "string", "bottom", ["bottom", "top"]),
  movedFolderPosition: preferenceDefinition("moved-folder-position", "string", "bottom", ["bottom", "top"]),
  subfolderPosition: preferenceDefinition(
    "subfolder-position",
    "string",
    "bottom",
    ["bottom", "top"],
  ),
  colourCodeDragDestinations: preferenceDefinition("colour-code-drag-destinations", "boolean", true),
  folderTabClose: preferenceDefinition("folder-tab-close", "string", "zen", ["zen", "close"]),
  // Middle-Click a Folder Name: "ask", "delete" or "off". Replaces two checkboxes in 0.3.35.
  middleClickFolder: preferenceDefinition("middle-click-folder", "string", "ask", ["ask", "delete", "off"]),
  deleteEmptyRegularFolders: preferenceDefinition(
    "delete-empty-regular-folders",
    "boolean",
    true,
  ),
  decorateMoveToFolderMenu: preferenceDefinition(
    "decorate-move-to-folder-menu",
    "boolean",
    true,
  ),
  showFolderColourMenuIcon: preferenceDefinition(
    // Migration input only; the three-way setting below owns command icons.
    "show-folder-colour-menu-icon",
    "boolean",
    true,
  ),
  commandIconMode: preferenceDefinition("command-icon-mode", "string", "mod", ["off", "mod", "compatibility"]),
  // Double-Click a Folder Name to Rename It: "off", or how many ms a single click on
  // the name waits for a second click. Replaces a checkbox and a number in 0.3.35.
  renameOnDoubleClick: preferenceDefinition("rename-on-double-click", "string", "300"),
  renameEscapeAction: preferenceDefinition("rename-escape-action", "string", "save", ["save", "cancel"]),
  showHierarchyGuides: preferenceDefinition("show-hierarchy-guides", "boolean", true),
  folderNameSize: preferenceDefinition(
    "folder-name-size",
    "string",
    "14",
  ),
  menuIconSizePercent: preferenceDefinition("menu-icon-size-percent", "string", "120"),
  useSpaceColour: preferenceDefinition("use-space-colour", "boolean", true),
  ...Object.fromEntries(DEFAULT_FOLDER_COLOR_SWATCHES.map(([, color], i) => [
    `palette${i + 1}`, preferenceDefinition(`preset-colour-${i + 1}`, "string", color),
  ])),
});

const dragTimingValue = (get, key, custom) => {
  const timing = get("dragTiming");
  return timing === "custom" ? get(custom) : (DRAG_TIMING_PRESETS[timing] ?? DRAG_TIMING_PRESETS.normal)[key];
};

// The names the rest of the mod reads. Each one is worked out from the merged
// settings above, so the managers didn't have to change when the settings did.
export const DERIVED_PREFERENCES = Object.freeze({
  folderUrlPinsEnabled: Object.freeze({sources: ["folderUrlPins"], compute: get => get("folderUrlPins") !== "off"}),
  pinNewFolderTabUrls: Object.freeze({sources: ["folderUrlPins"], compute: get => get("folderUrlPins") === "new"}),
  stickyTabsEnabled: Object.freeze({sources: ["sticky"], compute: get => ["all", "tabs"].includes(get("sticky"))}),
  stickyFoldersEnabled: Object.freeze({sources: ["sticky"], compute: get => ["all", "folders"].includes(get("sticky"))}),
  middleClickDelete: Object.freeze({sources: ["middleClickFolder"], compute: get => get("middleClickFolder") !== "off"}),
  middleClickDeleteConfirm: Object.freeze({sources: ["middleClickFolder"], compute: get => get("middleClickFolder") === "ask"}),
  doubleClickRename: Object.freeze({sources: ["renameOnDoubleClick"], compute: get => get("renameOnDoubleClick") !== "off"}),
  folderTitleClickDelayMs: Object.freeze({sources: ["renameOnDoubleClick"], compute: get => {
    const value = get("renameOnDoubleClick");
    return value === "off" ? FOLDER_DOUBLE_CLICK_DELAY_MS : Number(value);
  }}),
  dragHoverDelayMs: Object.freeze({sources: ["dragTiming", "customDragHoverDelayMs"],
    compute: get => dragTimingValue(get, "hover", "customDragHoverDelayMs")}),
  dragDestinationDelayMs: Object.freeze({sources: ["dragTiming", "customDragDestinationDelayMs"],
    compute: get => dragTimingValue(get, "destination", "customDragDestinationDelayMs")}),
  dragRecollapseDelayMs: Object.freeze({sources: ["dragTiming", "customDragRecollapseDelayMs"],
    compute: get => dragTimingValue(get, "recollapse", "customDragRecollapseDelayMs")}),
});

// Strings retain fractional CSS sizes; native integer preferences retain timer compatibility.
export function parseNumericSetting(name, raw) {
  if (typeof raw !== "number" && typeof raw !== "string") return null;
  if (typeof raw === "string" && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw.trim())) return null;
  const value = Number(raw);
  if (!Number.isFinite(value)) return null;
  if (name === 'stickyRemovalDelaySeconds' || name === 'urlUnpinGraceSeconds') return value >= 0 && value <= 2147483.647 ? value : null;
  if (["dragHoverDelayMs", "dragDestinationDelayMs", "dragRecollapseDelayMs", "folderTitleClickDelayMs",
    "customDragHoverDelayMs", "customDragDestinationDelayMs", "customDragRecollapseDelayMs"].includes(name)) {
    return Number.isInteger(value) && value >= 0 && value <= 2147483647 ? value : null;
  }
  if (name === "folderNameSize" || name === "menuIconSizePercent") return value > 0 ? value : null;
  return null;
}

// Limits for the two size boxes in the settings window (0.3.37). They apply only to a
// size typed there: a size saved earlier outside them keeps working (the reader above
// still takes any number above 0) until it is changed, and about:config is not limited.
export const NUMERIC_EDIT_LIMITS = Object.freeze({
  folderNameSize: Object.freeze({min: 10, max: 24, unit: " px"}),
  menuIconSizePercent: Object.freeze({min: 75, max: 200, unit: "%"}),
});

// A size typed in the settings window, brought inside its limits, as text; null when
// it isn't a number at all.
export function clampNumericEdit(name, raw) {
  const limits = NUMERIC_EDIT_LIMITS[name];
  if (!limits || (typeof raw !== "string" && typeof raw !== "number")) return null;
  const text = String(raw).trim();
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) return null;
  const value = Number(text);
  if (!Number.isFinite(value)) return null;
  return String(Math.min(limits.max, Math.max(limits.min, value)));
}

// The note shown under a size box whose saved size is outside its limits; "" otherwise.
export function savedOutsideLimitsNote(name, raw) {
  const limits = NUMERIC_EDIT_LIMITS[name];
  const value = parseNumericSetting(name, raw);
  if (!limits || value === null || (value >= limits.min && value <= limits.max)) return "";
  return `Your saved size, ${value}${limits.unit}, is outside ${limits.min} to ${limits.max}${limits.unit}. `
    + "It keeps working until you change it.";
}

// "off", or a whole number of milliseconds as text.
export function parseRenameOnDoubleClick(raw) {
  if (raw === "off") return raw;
  return typeof raw === "string" && /^\d{1,10}$/.test(raw) && Number(raw) <= 2147483647 ? String(Number(raw)) : null;
}

// An invalid legacy drag wait uses its default. Do not change the stored value
// automatically. Only an explicit edit in Drag Wait Times should write here.
const KEEP_INVALID_DRAG_WAITS = new Set([
  "customDragHoverDelayMs", "customDragDestinationDelayMs", "customDragRecollapseDelayMs",
]);
const NUMERIC_SETTING_NAMES = new Set([
  "urlUnpinGraceSeconds",
  "stickyRemovalDelaySeconds",
  "customDragHoverDelayMs", "customDragDestinationDelayMs", "customDragRecollapseDelayMs", "folderNameSize", "menuIconSizePercent",
]);
// Native Sine size fields. The timer editors handle their own storage units.
const NUMERIC_FIELD_NAMES = new Set(["folderNameSize", "menuIconSizePercent"]);
const LEGACY_FONT_SIZES = Object.freeze({default:"13", "slightly-larger":"14", larger:"15", "extra-large":"16"});

const PREFERENCE_ENTRIES = Object.entries(PREFERENCE_DEFINITIONS);
const PREFERENCE_BY_PROPERTY = new Map(
  PREFERENCE_ENTRIES.map(([name, definition]) => [definition.property, [name, definition]]),
);

export function createBrowserPreferenceAdapters(host) {
  const prefs = host.Services?.prefs;
  const requiredMethods = [
    "getPrefType",
    "getStringPref",
    "getIntPref",
    "getBoolPref",
    "setStringPref",
    "setIntPref",
    "setBoolPref",
    "clearUserPref",
    "addObserver",
    "removeObserver",
  ];
  if (!prefs || requiredMethods.some(method => typeof prefs[method] !== "function")) {
    return Object.freeze({
      prefTypes: Object.freeze({ invalid: 0, string: 32, number: 64, boolean: 128 }),
      getPrefType: () => 0,
      read: () => null,
      write: () => {},
      clearUserPref: () => {},
      addObserver: () => {},
      removeObserver: () => {},
      warn: () => {},
    });
  }
  const observers = new Map();
  const prefTypes = Object.freeze({
    invalid: prefs.PREF_INVALID,
    string: prefs.PREF_STRING,
    number: prefs.PREF_INT,
    boolean: prefs.PREF_BOOL,
  });
  const getter = Object.freeze({
    string: property => prefs.getStringPref(property),
    number: property => prefs.getIntPref(property),
    boolean: property => prefs.getBoolPref(property),
  });
  const setter = Object.freeze({
    string: (property, value) => prefs.setStringPref(property, value),
    number: (property, value) => prefs.setIntPref(property, value),
    boolean: (property, value) => prefs.setBoolPref(property, value),
  });
  return Object.freeze({
    prefTypes,
    getPrefType: property => prefs.getPrefType(property),
    hasUserValue: property => typeof prefs.prefHasUserValue === "function"
      ? prefs.prefHasUserValue(property) : prefs.getPrefType(property) !== prefs.PREF_INVALID,
    read: (kind, property) => getter[kind](property),
    write: (kind, property, value) => setter[kind](property, value),
    clearUserPref: property => prefs.clearUserPref(property),
    addObserver(observer) {
      const browserObserver = { observe: (...args) => observer(...args) };
      observers.set(observer, browserObserver);
      prefs.addObserver(PREFERENCE_BRANCH, browserObserver);
    },
    removeObserver(observer) {
      const browserObserver = observers.get(observer);
      if (!browserObserver) return;
      observers.delete(observer);
      prefs.removeObserver(PREFERENCE_BRANCH, browserObserver);
    },
    warn: message => host.console?.warn?.(message),
  });
}

export class BetterZenFoldersPreferences {
  constructor(adapters) {
    this.adapters = adapters;
    this.values = new Map(PREFERENCE_ENTRIES.map(([name, definition]) => [name, definition.defaultValue]));
    this.subscribers = new Map([...PREFERENCE_ENTRIES.map(([name]) => name), ...Object.keys(DERIVED_PREFERENCES)]
      .map(name => [name, new Set()]));
    this.computeDerived();
    this.warnedProperties = new Set();
    this.started = false;
    this.destroyed = false;
    this.signal = null;
    this.boundObserve = this.observe.bind(this);
    this.boundDestroy = this.destroy.bind(this);
    this.normalizing = new Set();
  }

  get(name) {
    if (!PREFERENCE_DEFINITIONS[name] && !DERIVED_PREFERENCES[name]) throw new RangeError(`unknown Better Zen Folders preference: ${name}`);
    return this.values.get(name);
  }

  // Work out the derived names from the stored settings. Returns the names that changed.
  computeDerived(sources = null) {
    const changed = [];
    const read = name => this.values.get(name);
    for (const [name, derived] of Object.entries(DERIVED_PREFERENCES)) {
      if (sources && !derived.sources.some(source => sources.includes(source))) continue;
      const value = derived.compute(read);
      if (this.values.has(name) && Object.is(this.values.get(name), value)) continue;
      this.values.set(name, value);
      changed.push(name);
    }
    return changed;
  }

  notify(name) {
    const value = this.values.get(name);
    for (const callback of [...this.subscribers.get(name)]) {
      try { callback(value); } catch {}
    }
  }

  subscribe(name, callback) {
    if (!PREFERENCE_DEFINITIONS[name] && !DERIVED_PREFERENCES[name]) throw new RangeError(`unknown Better Zen Folders preference: ${name}`);
    if (typeof callback !== "function") throw new TypeError("preference subscriber must be a function");
    const subscribers = this.subscribers.get(name);
    subscribers.add(callback);
    let subscribed = true;
    return () => {
      if (!subscribed) return;
      subscribed = false;
      subscribers.delete(callback);
    };
  }

  start(signal) {
    if (this.started || this.destroyed || signal?.aborted) return;
    for (const [name, definition] of PREFERENCE_ENTRIES) {
      this.values.set(name, this.normalize(definition));
    }
    this.computeDerived();
    this.started = true;
    this.signal = signal ?? null;
    this.adapters.addObserver(this.boundObserve);
    this.signal?.addEventListener?.("abort", this.boundDestroy, { once: true });
  }

  observe(_, topic, property) {
    if (!this.started || topic !== "nsPref:changed") return;
    const entry = PREFERENCE_BY_PROPERTY.get(property)
      ?? PREFERENCE_BY_PROPERTY.get(`${PREFERENCE_BRANCH}${property}`);
    if (!entry) return;
    const [name, definition] = entry;
    if (this.normalizing.has(definition.property)) return;
    const previous = this.values.get(name);
    const value = this.normalize(definition);
    this.values.set(name, value);
    if (Object.is(previous, value)) return;
    const derived = this.computeDerived([name]);
    this.notify(name);
    for (const derivedName of derived) this.notify(derivedName);
  }

  normalize(definition) {
    const storedType = this.adapters.getPrefType(definition.property);
    // Only migrate when no user choice exists. Sine can materialize defaults on
    // the user branch; those are indistinguishable from an explicit choice and
    // must not be silently overwritten on a later startup.
    if (definition === PREFERENCE_DEFINITIONS.commandIconMode
      && (storedType === this.adapters.prefTypes.invalid
        || this.adapters.hasUserValue?.(definition.property) === false)) {
      const legacy = PREFERENCE_DEFINITIONS.showFolderColourMenuIcon;
      if (this.adapters.getPrefType(legacy.property) === this.adapters.prefTypes.boolean
        && this.adapters.hasUserValue?.(legacy.property) !== false) {
        const mode = this.adapters.read("boolean", legacy.property) ? "mod" : "off";
        this.normalizing.add(definition.property);
        try { this.adapters.write("string", definition.property, mode); }
        finally { this.normalizing.delete(definition.property); }
        return mode;
      }
    }
    if (storedType === this.adapters.prefTypes.invalid) return definition.defaultValue;
    let value;
    const name = PREFERENCE_BY_PROPERTY.get(definition.property)?.[0];
    try {
      if (storedType !== this.adapters.prefTypes[definition.kind]) throw new TypeError("wrong type");
      value = this.adapters.read(definition.kind, definition.property);
      if (name === "folderNameSize" && Object.hasOwn(LEGACY_FONT_SIZES, value)) {
        value = LEGACY_FONT_SIZES[value];
        this.adapters.write("string", definition.property, value);
      }
      if (NUMERIC_SETTING_NAMES.has(name) && parseNumericSetting(name, value) === null) {
        throw new RangeError("invalid numeric value");
      }
      if (name === "renameOnDoubleClick") {
        value = parseRenameOnDoubleClick(value.trim());
        if (value === null) throw new RangeError("invalid rename wait");
      }
      if (/^palette[1-8]$/.test(name)) {
        const normalized = normalizeFolderColor(value.trim());
        if (!normalized) throw new RangeError("invalid palette colour");
        value = normalized;
      }
      if (definition.allowedValues && !definition.allowedValues.includes(value)) {
        throw new RangeError("unsupported value");
      }
      return value;
    } catch {
      if (KEEP_INVALID_DRAG_WAITS.has(name)) return definition.defaultValue;
      const replacement = this.started && (NUMERIC_SETTING_NAMES.has(name) || name === "renameOnDoubleClick" || /^palette[1-8]$/.test(name))
        ? this.values.get(name) : definition.defaultValue;
      this.normalizing.add(definition.property);
      try {
        this.adapters.clearUserPref(definition.property);
        this.adapters.write(definition.kind, definition.property, replacement);
      } finally { this.normalizing.delete(definition.property); }
      if (!this.warnedProperties.has(definition.property)) {
        this.warnedProperties.add(definition.property);
        this.adapters.warn(`Better Zen Folders: reset invalid preference ${definition.property}`);
      }
      return replacement;
    }
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.started) this.adapters.removeObserver(this.boundObserve);
    this.started = false;
    this.signal?.removeEventListener?.("abort", this.boundDestroy);
    this.signal = null;
    for (const subscribers of this.subscribers.values()) subscribers.clear();
  }
}

// ---------------------------------------------------------------------------
// 0.3.35 settings migration. Several settings were merged into one control each.
// It runs before the preferences are read, in whichever comes first: a browser
// window or the settings page.
// - Every decision is made from the old settings only: Sine writes a dropdown's
//   default as a user value when it builds the settings page, so a new setting
//   having a value proves nothing.
// - The old settings are only read, never changed, so an older version still finds
//   them as they were (the preset colours moved to new prefs for this reason).
// - Each old setting is read exactly as 0.3.33 read it: a wrong type or an invalid
//   value counts as its default, as it did at run time.
// - Each group writes one setting and is carried over once. A group goes on the list
//   of finished groups (`settings-migrated`) only after its value is saved; a group
//   whose write fails stays off it and is tried again at the next start.
// - A group writes only while its new setting has no value of its own, or still
//   holds the default Sine writes. So if the list itself could not be saved, the
//   retry never replaces a choice made since.
// Known limit: changes made in 0.3.33 after going back to it don't carry over when
// you upgrade again.
export const SETTINGS_VERSION_PREF = `${PREFERENCE_BRANCH}settings-version`;
export const SETTINGS_VERSION = 2;
export const SETTINGS_MIGRATED_PREF = `${PREFERENCE_BRANCH}settings-migrated`;

// The three drag waits as 0.3.33 read them: a wrong type or an invalid number counts
// as its default. `prefs` is Services.prefs (or the same shape).
export function readLegacyDragWaits(prefs) {
  const read = (name, fallback) => {
    const key = PREFERENCE_BRANCH + name;
    try {
      if (prefs.getPrefType(key) !== prefs.PREF_INT) return fallback;
      if (typeof prefs.prefHasUserValue === "function" && !prefs.prefHasUserValue(key)) return fallback;
      return parseNumericSetting("customDragHoverDelayMs", prefs.getIntPref(key)) ?? fallback;
    } catch { return fallback; }
  };
  return {hover: read("drag-hover-delay-ms", 500), destination: read("drag-destination-delay-ms", 300),
    recollapse: read("drag-recollapse-delay-ms", 500)};
}

export const dragTimingPreset = waits => Object.entries(DRAG_TIMING_PRESETS).find(([, values]) =>
  Object.keys(values).every(key => values[key] === waits[key]))?.[0] ?? null;

export function migrateLegacySettings(prefs) {
  const done = {migrated: [], failed: [], skipped: false};
  if (!prefs || typeof prefs.getPrefType !== "function") return {...done, skipped: true};
  const P = PREFERENCE_BRANCH;
  const typeOf = name => { try { return prefs.getPrefType(P + name); } catch { return 0; } };
  const userSet = name => {
    try { return typeof prefs.prefHasUserValue === "function" ? prefs.prefHasUserValue(P + name) : typeOf(name) !== 0; }
    catch { return false; }
  };
  const bool = (name, fallback) => {
    if (!userSet(name) || typeOf(name) !== prefs.PREF_BOOL) return fallback;
    try { return prefs.getBoolPref(P + name); } catch { return fallback; }
  };
  // 0.3.33 kept these as integer prefs; text or a fraction was replaced by the default.
  const int = (name, fallback) => {
    if (!userSet(name) || typeOf(name) !== prefs.PREF_INT) return fallback;
    try { return parseNumericSetting("customDragHoverDelayMs", prefs.getIntPref(P + name)) ?? fallback; }
    catch { return fallback; }
  };
  const colour = (name, fallback) => {
    if (!userSet(name) || typeOf(name) !== prefs.PREF_STRING) return fallback;
    try { return normalizeFolderColor(prefs.getStringPref(P + name).trim()) ?? fallback; }
    catch { return fallback; }
  };
  const setString = (name, value) => {
    try {
      if (typeOf(name) !== 0 && typeOf(name) !== prefs.PREF_STRING) prefs.clearUserPref(P + name);
      prefs.setStringPref(P + name, value);
      return true;
    } catch { return false; }
  };
  // Each group: the old settings it reads, and the one [setting, value] it writes
  // (null: nothing to write).
  const groups = [
    // What Can Be Sticky <- Enable Sticky Tabs + Enable Sticky Folders.
    {key: "sticky", legacy: ["sticky-tabs-enabled", "sticky-folders-enabled"], read: () => {
      const tabs = bool("sticky-tabs-enabled", true), folders = bool("sticky-folders-enabled", true);
      return ["sticky", tabs && folders ? "all" : tabs ? "tabs" : folders ? "folders" : "off"];
    }},
    // Middle-Click a Folder Name <- Middle-Click a Folder to Delete It + Ask Before Deleting.
    {key: "middle-click-folder", legacy: ["middle-click-delete", "middle-click-delete-confirm"], read: () =>
      ["middle-click-folder", !bool("middle-click-delete", true) ? "off"
        : bool("middle-click-delete-confirm", true) ? "ask" : "delete"]},
    // Double-Click a Folder Name to Rename It <- the checkbox + Folder Title Click Delay.
    {key: "rename-on-double-click", legacy: ["double-click-rename", "folder-title-click-delay-ms"], read: () =>
      ["rename-on-double-click", !bool("double-click-rename", true) ? "off"
        : String(int("folder-title-click-delay-ms", FOLDER_DOUBLE_CLICK_DELAY_MS))]},
    // Pinned URLs in Folders <- Separate URL Pins in Folders + Pin URLs for New Folder Tabs.
    {key: "folder-url-pins", legacy: ["folder-url-pins-enabled", "pin-new-folder-tab-urls"], read: () =>
      ["folder-url-pins", !bool("folder-url-pins-enabled", true) ? "off"
        : bool("pin-new-folder-tab-urls", false) ? "new" : "chosen"]},
    // Drag Wait Times <- three millisecond fields. Values that match no preset stay in
    // use as Custom, which keeps reading these same fields.
    {key: "drag-timing", legacy: ["drag-hover-delay-ms", "drag-destination-delay-ms", "drag-recollapse-delay-ms"], read: () =>
      ["drag-timing", dragTimingPreset(readLegacyDragWaits(prefs)) ?? "custom"]},
    // Preset Colours <- Customise Preset Colours + Swatch 1-8, one swatch at a time.
    // Swatches saved while customising was off were not in use: nothing to carry.
    ...DEFAULT_FOLDER_COLOR_SWATCHES.map(([, color], i) => ({
      key: `preset-colour-${i + 1}`, legacy: ["custom-palette-enabled", `palette-${i + 1}`], read: () => {
        if (!bool("custom-palette-enabled", false)) return null;
        const value = colour(`palette-${i + 1}`, color);
        return value === color ? null : [`preset-colour-${i + 1}`, value];
      },
    })),
  ];
  let finished = [];
  try {
    if (typeOf("settings-migrated") === prefs.PREF_STRING) {
      const parsed = JSON.parse(prefs.getStringPref(SETTINGS_MIGRATED_PREF));
      if (Array.isArray(parsed)) finished = parsed.filter(key => typeof key === "string");
    }
  } catch { /* Start from the old settings again. */ }
  const save = keys => setString("settings-migrated", JSON.stringify(keys));
  // The marker only says the migration is complete; it is checked (and its write
  // retried) at every start.
  const markComplete = () => {
    try {
      if (typeOf("settings-version") === prefs.PREF_INT && prefs.getIntPref(SETTINGS_VERSION_PREF) === SETTINGS_VERSION) return;
      if (typeOf("settings-version") !== 0 && typeOf("settings-version") !== prefs.PREF_INT) prefs.clearUserPref(SETTINGS_VERSION_PREF);
      prefs.setIntPref(SETTINGS_VERSION_PREF, SETTINGS_VERSION);
    } catch { done.failed.push("settings-version"); }
  };
  const todo = groups.filter(group => !finished.includes(group.key));
  if (!todo.length) { markComplete(); return {...done, skipped: !done.failed.length}; }
  // No value of its own, or still the default Sine writes (or a value of the wrong type).
  const untouched = name => {
    if (!userSet(name) || typeOf(name) !== prefs.PREF_STRING) return true;
    try { return prefs.getStringPref(P + name) === PREFERENCE_BY_PROPERTY.get(P + name)?.[1].defaultValue; }
    catch { return true; }
  };
  const now = [...finished];
  for (const group of todo) {
    // Nothing set in the old settings: keep whatever the new setting holds.
    const write = group.legacy.some(userSet) ? group.read() : null;
    if (write && untouched(write[0])) {
      if (!setString(...write)) { done.failed.push(group.key); continue; }
      done.migrated.push(write);
    }
    now.push(group.key);
  }
  // Values first, then the list: a group is listed only once its value is saved.
  if (now.length > finished.length && !save(now)) done.failed.push("settings-migrated");
  else if (!done.failed.length) markComplete();
  return done;
}

// Enhance only this mod's existing Sine fields, before Sine's change handler saves.
// No Sine files, other mods' controls or browser prototypes are changed.
export function installNumericSettingsUi(host, preferences) {
  const document = host.document;
  const records = new Map();
  // Sine settings can live in content where this mod's chrome sheet is absent.
  // One owned sheet also handles closed dialogs and Sine's replacement rows.
  const menuSizing = document.createElementNS('http://www.w3.org/1999/xhtml', 'style');
  menuSizing.textContent = `
    dialog.sineItemPreferenceDialog:has(.sineItemPreferenceDialogContent [id^="better-zen-folders-"]) {
      width: min(54rem, calc(100vw - 32px)) !important;
      min-width: 0; max-width: calc(100vw - 32px);
      margin-inline: auto; scroll-padding-block-start: 5rem;
    }
    .sineItemPreferenceDialogContent:has([id^="better-zen-folders-"]) {
      width: 100%; min-width: 0; max-width: 100%; box-sizing: border-box;
    }
    .sineItemPreferenceDialogTopBar:has(.bzf-jump) {
      position: sticky; top: -20px; z-index: 2; background: Canvas;
      flex-wrap: wrap; gap: 6px 8px; padding-block: 4px;
    }
    .sineItemPreferenceDialogTopBar .bzf-jump {
      min-width: 0; max-width: 100%; margin-inline-start: auto; font-size: 14px;
      padding-block: 4px;
    }
    .sineItemPreferenceDialogTopBar .bzf-jump + button { margin-inline: 0 !important; }
    @media (max-width: 610px) {
      dialog.sineItemPreferenceDialog:has(.bzf-jump) { scroll-padding-block-start: 8rem; }
      .sineItemPreferenceDialogTopBar .bzf-jump { order: 1; width: 100%; }
      .sineItemPreferenceDialogTopBar .bzf-jump + button { margin-inline-start: auto !important; }
    }
    @media (max-width: 300px) {
      dialog.sineItemPreferenceDialog:has(.sineItemPreferenceDialogTopBar .bzf-jump) {
        width: 96vw !important; max-width: 96vw; padding: 8px !important;
        scroll-padding-block-start: 8px;
      }
      /* A three-line sticky header would cover half of a zoomed window. */
      .sineItemPreferenceDialogTopBar:has(.bzf-jump) { position: static; }
      .sineItemPreferenceDialogContent:has([id^="better-zen-folders-"]) {
        .separator-label { position: static; transform: none; margin: 0; }
        vbox:has(> .separator-label) hr { display: none; }
        menulist { min-width: 0; margin-inline: 0; padding-inline: 6px; height: auto; min-height: 35px; }
        menulist::part(label) { white-space: normal; overflow-wrap: anywhere; }
      }
    }
    .sineItemPreferenceDialogContent:has([id^="better-zen-folders-"]) .separator-label {
      color: inherit; font-weight: 700;
    }
    .sineItemPreferenceDialogContent:has([id^="better-zen-folders-"]) vbox:has(> .separator-label) {
      margin-block: 10px 4px;
    }
    .sineItemPreferenceDialogContent [id^="better-zen-folders-"] > .sineItemPreferenceLabel::first-line {
      font-weight: 600;
    }
    .sineItemPreferenceDialogContent hbox[id^="better-zen-folders-"] {
      display: flex; flex-wrap: wrap; gap: .5em 1em;
      min-inline-size: 0; max-inline-size: 100%; box-sizing: border-box;
    }
    .sineItemPreferenceDialogContent hbox[id^="better-zen-folders-"] > .sineItemPreferenceLabel {
      flex: 1 1 23em; min-inline-size: 0; white-space: pre-line; overflow-wrap: anywhere;
    }
    .sineItemPreferenceDialogContent hbox[id^="better-zen-folders-"] > :is(input,menulist) {
      max-inline-size: 100%; box-sizing: border-box;
    }
    .sineItemPreferenceDialogContent .bzf-delay-fallback { display: none !important; }
    .bzf-delays { display: grid; gap: 6px; min-width: 0; max-width: 100%; }
    .bzf-delays label { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin: 0; }
    .bzf-delays input[type="number"] {
      width: 8em; max-width: calc(100% - 2.5em); min-width: 0;
      margin: 0; margin-inline-start: auto; box-sizing: border-box;
    }
    .bzf-delays [role="alert"] { max-width: 18em; overflow-wrap: anywhere; }
    #better-zen-folders-command-icon-mode {
      display: flex; flex-wrap: wrap; gap: .5em 1em;
      min-inline-size: 0; max-inline-size: 100%; box-sizing: border-box;
    }
    #better-zen-folders-command-icon-mode > .sineItemPreferenceLabel {
      flex: 1 1 24em; min-inline-size: 0; white-space: normal; overflow-wrap: anywhere;
    }
    #better-zen-folders-command-icon-mode > menulist {
      inline-size: 24em; flex: 0 1 24em; min-inline-size: 0; max-inline-size: 100%;
      box-sizing: border-box; margin-inline: 0;
    }
  `;
  document.documentElement.appendChild(menuSizing);
  const ownedAttributes = ["type", "min", "max", "step", "inputmode", "aria-label", "aria-describedby", "aria-invalid"];
  const release = (input, record) => {
    record.message.remove();
    input.setCustomValidity("");
    for (const [name, value] of record.attributes) {
      if (value === null) input.removeAttribute(name);
      else input.setAttribute(name, value);
    }
    records.delete(input);
  };
  const refresh = () => {
    for (const [input, record] of records) if (!input.isConnected) release(input, record);
    for (const name of NUMERIC_FIELD_NAMES) {
      const definition = PREFERENCE_DEFINITIONS[name];
      const row = document.getElementById(definition.property.replaceAll(".", "-"));
      const input = row?.querySelector("input");
      if (!input || records.has(input)) continue;
      const attributes = new Map(ownedAttributes.map(key => [key, input.getAttribute(key)]));
      const integer = definition.kind === "number";
      const limits = NUMERIC_EDIT_LIMITS[name];
      input.type = "number";
      input.min = limits ? String(limits.min) : "0";
      if (limits) input.max = String(limits.max);
      if (integer) input.max = "2147483647";
      if (name === 'stickyRemovalDelaySeconds' || name === 'urlUnpinGraceSeconds') input.max = '2147483.647';
      input.step = integer ? "1" : "any";
      input.inputMode = integer ? "numeric" : "decimal";
      input.setAttribute("aria-label", row.querySelector(".sineItemPreferenceLabel")?.textContent
        || definition.property);
      input.value = shown(name);
      const message = document.createElementNS("http://www.w3.org/1999/xhtml", "span");
      message.id = `${row.id}-validation`;
      message.setAttribute("role", "alert");
      message.hidden = true;
      row.appendChild(message);
      input.setAttribute("aria-describedby", [attributes.get("aria-describedby"), message.id].filter(Boolean).join(" "));
      records.set(input, {name, attributes, message, integer});
      validate(input, records.get(input));
    }
  };
  // The saved size as a plain number: a number box shows nothing for spellings such as
  // "+30" or "30.", which the mod still reads. The stored text is left as it is.
  const shown = name => {
    const raw = preferences.get(name), value = parseNumericSetting(name, raw);
    return value === null ? String(raw ?? "") : String(value);
  };
  // The saved number right now, read from the preference itself; the stored text when
  // it is a number, otherwise what the mod uses in its place.
  const savedNumber = name => {
    const definition = PREFERENCE_DEFINITIONS[name];
    let raw;
    try { raw = preferences.adapters?.read?.(definition.kind, definition.property); } catch {}
    return parseNumericSetting(name, raw) ?? parseNumericSetting(name, preferences.get(name));
  };
  // A box holding the saved number has nothing to save (0.3.37 review): Enter or leaving
  // a box nobody changed, or changed back, never rewrites a saved size, so an old size
  // outside the limits keeps working until a different number is typed.
  const holdsSaved = (input, record) => {
    const typed = parseNumericSetting(record.name, input.value);
    return typed !== null && typed === savedNumber(record.name);
  };
  // Show the saved size again (Escape, a change made elsewhere).
  const showSaved = (input, record) => {
    input.value = shown(record.name);
    validate(input, record);
  };
  const validate = (input, record) => {
    const limits = NUMERIC_EDIT_LIMITS[record.name];
    const valid = (limits ? clampNumericEdit(record.name, input.value) : parseNumericSetting(record.name, input.value)) !== null;
    const error = valid ? "" : limits
      ? `Enter a number from ${limits.min} to ${limits.max}. Your previous setting is unchanged.`
      : record.integer
      ? "Enter a whole number from 0 to 2147483647 milliseconds. Your previous setting is unchanged."
      : (record.name === 'stickyRemovalDelaySeconds' || record.name === 'urlUnpinGraceSeconds')
        ? "Enter seconds from 0 to 2147483.647. Decimals are allowed. Your previous setting is unchanged."
        : "Enter a number greater than 0. Your previous setting is unchanged.";
    input.setCustomValidity(error);
    if (valid) input.removeAttribute("aria-invalid");
    else input.setAttribute("aria-invalid", "true");
    // While the box holds the saved size, a saved size outside the limits gets a quiet note.
    const note = valid && holdsSaved(input, record) ? savedOutsideLimitsNote(record.name, preferences.get(record.name)) : "";
    record.message.setAttribute("role", error ? "alert" : "status");
    record.message.textContent = error || note;
    record.message.hidden = !(error || note);
    return valid;
  };
  const onChange = event => {
    const record = records.get(event.target);
    if (!record) return;
    if (!validate(event.target, record) || holdsSaved(event.target, record)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    const limits = NUMERIC_EDIT_LIMITS[record.name];
    event.target.value = limits ? clampNumericEdit(record.name, event.target.value) : String(Number(event.target.value));
    record.message.hidden = true;
  };
  const onKey = event => {
    const record = records.get(event.target);
    if (!record || (event.key !== "Enter" && event.key !== "Escape")) return;
    // An input method's own Enter and Escape (confirm or cancel a composition).
    if (event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Escape") showSaved(event.target, record);
    else event.target.dispatchEvent(new host.Event("change", {bubbles:true, cancelable:true}));
  };
  const onInput = event => {
    const record = records.get(event.target);
    if (!record) return;
    // Errors only update while one shows; the note follows whether the box holds the
    // saved size.
    if (event.target.hasAttribute("aria-invalid") || parseNumericSetting(record.name, event.target.value) !== null) {
      validate(event.target, record);
    } else record.message.hidden = true;
  };
  // A size changed elsewhere (about:config, another window) shows in every box that
  // doesn't have focus; a focused box keeps its text (Enter then saves only a number
  // different from the new saved one) and only its note is brought up to date. A page
  // Tabbed out of keeps the box as its active element, so check the page has focus too.
  const focused = input => input.ownerDocument.activeElement === input && input.ownerDocument.hasFocus?.() !== false;
  const unsubscribes = [...NUMERIC_FIELD_NAMES].map(name => preferences.subscribe?.(name, () => {
    for (const [input, record] of records) {
      if (record.name !== name) continue;
      if (!focused(input)) showSaved(input, record);
      else if (!input.hasAttribute("aria-invalid")) validate(input, record);
    }
  }));
  document.addEventListener("change", onChange, true);
  document.addEventListener("keydown", onKey, true);
  document.addEventListener("input", onInput, true);
  const observer = new host.MutationObserver(refresh);
  observer.observe(document.documentElement, {childList:true, subtree:true});
  refresh();
  return () => {
    observer.disconnect();
    menuSizing.remove();
    document.removeEventListener("change", onChange, true);
    document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("input", onInput, true);
    for (const unsubscribe of unsubscribes) unsubscribe?.();
    for (const [input, record] of records) release(input, record);
  };
}

// Rows that only matter while another setting is on. Sine checks a row's condition
// before it puts the row on the page, so on first opening every conditional row
// shows; this applies the same conditions once the rows exist (Sine's own observer
// keeps them right after a change). Kept in step with preferences.json.
export const CONDITIONAL_SETTING_ROWS = Object.freeze({
  stickyMarker: preferences => preferences.get("sticky") !== "off",
  stickyRemovalDelaySeconds: preferences => preferences.get("sticky") !== "off",
  urlUnpinGraceSeconds: preferences => preferences.get("folderUrlPins") !== "off",
  menuIconSizePercent: preferences => preferences.get("decorateMoveToFolderMenu") === true,
});

// A number none of a dropdown's choices matches (an older free-typed number, or a
// delay migrated from 0.3.33) gets its own "(Custom)" choice. It is built from the
// number actually stored: the setting's own value, else the one remembered in
// `custom-choices` (so after trying a preset, picking it brings the number back),
// else, for the rename wait, the 0.3.33 Folder Title Click Delay. Drag Wait Times
// offers Custom only while the three about:config waits match no preset (or Custom
// is chosen).
const seconds = value => `${value} ${Number(value) === 1 ? "Second" : "Seconds"} (Custom)`;
export const CUSTOM_DROPDOWN_LABELS = Object.freeze({
  stickyRemovalDelaySeconds: seconds,
  urlUnpinGraceSeconds: seconds,
  renameOnDoubleClick: value => Number(value) === 0
    ? "On, No Wait (Custom)" : `On, ${Number(value) / 1000} s Wait (Custom)`,
  dragTiming: () => "Custom (Set in about:config)",
});
export const CUSTOM_CHOICES_PREF = `${PREFERENCE_BRANCH}custom-choices`;
const validCustomChoice = (name, value) => typeof value === "string" && (name === "dragTiming"
  ? value === "custom"
  : name === "renameOnDoubleClick"
    ? parseRenameOnDoubleClick(value) === value && value !== "off"
    : parseNumericSetting(name, value) !== null);
const DROPDOWN_SETTING_NAMES = Object.freeze(Object.entries(PREFERENCE_DEFINITIONS)
  .filter(([name, definition]) => definition.kind === "string" && (definition.allowedValues || CUSTOM_DROPDOWN_LABELS[name]))
  .map(([name]) => name));

export function installSettingsRowsUi(host, preferences) {
  const document = host.document;
  const prefs = host.Services?.prefs;
  const rowFor = name => document.getElementById?.(PREFERENCE_DEFINITIONS[name].property.replaceAll(".", "-")) ?? null;
  const owned = new Set();
  // Use the headings Sine drew, including when it rebuilds a dialog. Jumping
  // scrolls just this dialog and never changes a setting or hides a row.
  let jump, lastRow;
  const syncSections = () => {
    const row = rowFor("menuIconSizePercent");
    if (row === lastRow && jump?.isConnected) return;
    jump?.remove();
    const dialog = row?.closest?.("dialog.sineItemPreferenceDialog");
    const bar = dialog?.querySelector(".sineItemPreferenceDialogTopBar");
    const sections = dialog?.querySelectorAll(".sineItemPreferenceDialogContent .separator-label");
    if (!bar || !sections?.length) return;
    lastRow = row;
    const html = name => document.createElementNS("http://www.w3.org/1999/xhtml", name);
    jump = html("select");
    jump.className = "bzf-jump";
    jump.setAttribute("aria-label", "Jump to section");
    for (const title of ["Jump to section…", ...Array.from(sections, label => label.textContent)]) {
      const option = html("option");
      option.textContent = title;
      jump.append(option);
    }
    jump.addEventListener("change", () => {
      const heading = sections[jump.selectedIndex - 1]?.parentElement;
      if (!heading) return;
      const top = heading.getBoundingClientRect().top - dialog.getBoundingClientRect().top;
      const sticky = host.getComputedStyle(bar).position === "sticky";
      dialog.scrollTop += top - (sticky ? bar.getBoundingClientRect().height : 0) - 8;
    });
    // Preserve the select's arrow keys. Tab after a jump should enter the
    // chosen section, not send the user back to the first setting.
    jump.addEventListener("keydown", event => {
      if (event.key !== "Tab" || event.shiftKey) return;
      const first = sections[jump.selectedIndex - 1]?.parentElement?.nextElementSibling;
      const control = first?.querySelector('.bzf-drawn-choice[tabindex="0"]')
        ?? first?.querySelector('menulist, checkbox, input');
      if (!control) return;
      control.focus({preventScroll: true});
      if (document.activeElement === control) {
        event.preventDefault();
        if (control.getBoundingClientRect().bottom > dialog.getBoundingClientRect().bottom)
          control.scrollIntoView({block: "nearest", behavior: "instant"});
      }
    });
    jump.addEventListener("blur", () => { jump.selectedIndex = 0; });
    bar.insertBefore(jump, bar.querySelector("button"));
  };
  // Rows whose inline display this changed: row -> [display it had, display we set].
  const shaded = new Map();
  const remembered = () => {
    try {
      const parsed = JSON.parse(prefs?.getStringPref?.(CUSTOM_CHOICES_PREF, "{}") ?? "{}");
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch { return {}; }
  };
  const remember = (name, value) => {
    const choices = remembered();
    if (choices[name] === value) return;
    choices[name] = value;
    try { prefs?.setStringPref?.(CUSTOM_CHOICES_PREF, JSON.stringify(choices)); }
    catch (error) { host.console?.warn?.("Better Zen Folders: custom choice not remembered", error); }
  };
  const syncConditions = () => {
    for (const [row] of shaded) if (!row.isConnected) shaded.delete(row);
    for (const [name, visible] of Object.entries(CONDITIONAL_SETTING_ROWS)) {
      const row = rowFor(name);
      if (!row) continue;
      let show = true;
      try { show = visible(preferences); } catch {}
      const display = show ? "flex" : "none";
      const current = row.style.display, entry = shaded.get(row);
      // Someone else changed the row since: that is what unload puts back.
      if (entry && current !== entry[1]) entry[0] = current;
      if (current === display) { if (entry) entry[1] = display; continue; }
      if (entry) entry[1] = display; else shaded.set(row, [current, display]);
      row.style.display = display;
    }
  };
  // The 0.3.33 Folder Title Click Delay, read as 0.3.33 read it.
  const legacyRenameWait = () => {
    const key = `${PREFERENCE_BRANCH}folder-title-click-delay-ms`;
    try {
      if (prefs?.getPrefType?.(key) !== prefs.PREF_INT || prefs.prefHasUserValue?.(key) === false) return null;
      const value = parseNumericSetting("folderTitleClickDelayMs", prefs.getIntPref(key));
      return value === null ? null : String(value);
    } catch { return null; }
  };
  // Keep Sine's controls as an unload fallback. While the mod is active,
  // edit times directly, in ms, without changing the stored preference types.
  const delays = new Map();
  const dragFields = [
    ["dragHoverDelayMs", "Open folder", "customDragHoverDelayMs"],
    ["dragDestinationDelayMs", "Show drop list", "customDragDestinationDelayMs"],
    ["dragRecollapseDelayMs", "Close folder", "customDragRecollapseDelayMs"],
  ];
  const mountDelay = (name, menu) => {
    if (delays.has(menu)) return;
    const html = tag => document.createElementNS("http://www.w3.org/1999/xhtml", tag);
    const group = html("div");
    group.className = "bzf-delays";
    const drag = name === "dragTiming", rename = name === "renameOnDoubleClick";
    const fields = drag ? dragFields : [[name, menu.parentElement.querySelector(".sineItemPreferenceLabel").textContent.split("\n")[0]]];
    const write = value => prefs.setStringPref(PREFERENCE_DEFINITIONS[name].property, value);
    const enabled = rename ? html("input") : null;
    if (rename) {
      enabled.type = "checkbox";
      enabled.className = "bzf-rename-enabled";
      enabled.setAttribute("aria-label", "Double-click to rename a folder");
      const toggle = html("label");
      toggle.append(enabled, "Enabled");
      group.append(toggle);
      enabled.addEventListener("change", () => {
        if (!enabled.checked) remember(name, preferences.get(name));
        write(enabled.checked ? savedRename() : "off");
      });
    }
    const savedRename = () => {
      const last = remembered()[name];
      return validCustomChoice(name, last) ? last : legacyRenameWait() ?? "300";
    };
    const updates = fields.map(([key, title]) => {
      const line = html("label"), input = html("input"), error = html("span");
      input.type = "number";
      input.inputMode = "numeric";
      input.min = "0";
      input.max = "2147483647";
      input.step = "1";
      input.required = true;
      input.dataset.bzfDelay = key;
      input.setAttribute("aria-label", title + " (ms)");
      error.id = "bzf-delay-error-" + key;
      error.setAttribute("role", "alert");
      error.hidden = true;
      input.setAttribute("aria-describedby", error.id);
      if (drag) line.append(title);
      line.append(input, "ms");
      group.append(line, error);
      const current = () => {
        const value = preferences.get(key);
        if (rename) return Number(value === "off" ? savedRename() : value);
        return drag ? value : Math.round(Number(value) * 1000);
      };
      const validate = () => {
        const valid = input.validity.valid;
        if (valid) input.removeAttribute("aria-invalid");
        else input.setAttribute("aria-invalid", "true");
        error.hidden = valid;
        error.textContent = valid ? "" : "Enter a whole number from 0 to 2147483647 ms.";
        return valid;
      };
      const restore = () => { input.value = String(current()); validate(); };
      const save = () => {
        if (input.disabled || !validate()) return;
        const ms = input.valueAsNumber;
        if (ms === current()) return;
        if (drag) {
          // Switching from a preset must keep its other two effective waits.
          const preset = preferences.get(name) !== "custom";
          for (const [source, , target] of dragFields) {
            if (preset || key === source) prefs.setIntPref(PREFERENCE_DEFINITIONS[target].property,
              key === source ? ms : preferences.get(source));
          }
          if (preset) write("custom");
        } else write(String(rename ? ms : ms / 1000));
      };
      input.addEventListener("change", save);
      input.addEventListener("input", validate);
      input.addEventListener("keydown", event => {
        if (event.isComposing || event.keyCode === 229 || !["Enter", "Escape"].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.key === "Escape") restore();
        else save();
      });
      return () => {
        if (rename) {
          enabled.checked = preferences.get(name) !== "off";
          input.disabled = !enabled.checked;
        }
        if (input.disabled || document.activeElement !== input || document.hasFocus?.() === false) restore();
      };
    });
    menu.before(group);
    menu.classList.add("bzf-delay-fallback");
    delays.set(menu, {group, refresh: () => updates.forEach(update => update())});
  };
  const syncDropdown = name => {
    const menulist = rowFor(name)?.querySelector?.("menulist");
    const popup = menulist?.querySelector?.("menupopup");
    if (!popup) return;
    if (CUSTOM_DROPDOWN_LABELS[name]) {
      mountDelay(name, menulist);
      delays.get(menulist).refresh();
    }
    const value = String(preferences.get(name));
    const stock = [...popup.children].filter(child => !owned.has(child));
    let custom = null;
    const offered = candidate => validCustomChoice(name, candidate)
      && !stock.some(child => child.getAttribute?.("value") === candidate);
    if (name === "dragTiming") {
      if (value === "custom" || !dragTimingPreset({hover: preferences.get("customDragHoverDelayMs"),
        destination: preferences.get("customDragDestinationDelayMs"),
        recollapse: preferences.get("customDragRecollapseDelayMs")})) custom = "custom";
    } else if (CUSTOM_DROPDOWN_LABELS[name]) {
      if (offered(value)) {
        custom = value;
        remember(name, value);
      } else {
        custom = [remembered()[name], name === "renameOnDoubleClick" ? legacyRenameWait() : null].find(offered) ?? null;
      }
    }
    for (const item of [...popup.children]) {
      if (owned.has(item) && item.getAttribute("value") !== custom) { item.remove(); owned.delete(item); }
    }
    if (custom !== null && typeof document.createXULElement === "function"
      && ![...popup.children].some(child => owned.has(child))) {
      const item = document.createXULElement("menuitem");
      item.setAttribute("value", custom);
      item.setAttribute("label", CUSTOM_DROPDOWN_LABELS[name](custom));
      popup.appendChild(item);
      owned.add(item);
    }
    const item = [...popup.children].find(child => child.getAttribute?.("value") === value);
    if (!item) return;
    const label = item.getAttribute("label");
    if (menulist.getAttribute("value") !== value) menulist.setAttribute("value", value);
    if (menulist.getAttribute("label") !== label) menulist.setAttribute("label", label);
    try { if (menulist.selectedItem !== item) menulist.selectedItem = item; } catch {}
  };
  const refresh = () => {
    // Sine rebuilt the list: let go of choices left in the old, detached rows.
    for (const item of owned) if (!item.isConnected) owned.delete(item);
    for (const [menu, {group}] of delays) if (!menu.isConnected) { group.remove(); delays.delete(menu); }
    syncSections();
    syncConditions();
    for (const name of DROPDOWN_SETTING_NAMES) syncDropdown(name);
  };
  const unsubscribes = [];
  for (const name of new Set([...DROPDOWN_SETTING_NAMES, "sticky", "folderUrlPins", "decorateMoveToFolderMenu",
    "customDragHoverDelayMs", "customDragDestinationDelayMs", "customDragRecollapseDelayMs"])) {
    unsubscribes.push(preferences.subscribe(name, refresh));
  }
  // Rows arrive one at a time while Sine builds the page; react only to our own.
  const observer = new host.MutationObserver(records => {
    if (records.some(record => [...record.addedNodes].some(node =>
      node.nodeType === 1 && (node.id?.startsWith?.("better-zen-folders-")
        || node.querySelector?.('[id^="better-zen-folders-"]'))))) refresh();
  });
  observer.observe(document.documentElement, {childList: true, subtree: true});
  refresh();
  return () => {
    observer.disconnect();
    for (const unsubscribe of unsubscribes) unsubscribe();
    for (const item of owned) item.remove();
    owned.clear();
    for (const [menu, {group}] of delays) {
      group.remove();
      menu.classList.remove("bzf-delay-fallback");
    }
    delays.clear();
    jump?.remove();
    // Undo only our own inline display, and only where it is still exactly ours.
    for (const [row, [before, ours]] of shaded) {
      if (row.style.display === ours) row.style.display = before;
    }
    shaded.clear();
  };
}

// Preset Colours: the eight colours of Folder Colour…, drawn as they appear there.
// Click one to change it with the system colour picker; a changed colour gets a
// Reset button. It sits right after Use Space Colour and writes the palette
// preferences itself (they are not Sine rows).
export const PRESET_COLOURS_ROW_ID = "better-zen-folders-preset-colours";
export function installPresetColoursUi(host, preferences) {
  const document = host.document;
  const namespace = "http://www.w3.org/1999/xhtml";
  const html = (tag, className, text) => {
    const node = document.createElementNS(namespace, tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const sheet = html("style");
  sheet.textContent = `
    #${PRESET_COLOURS_ROW_ID} { display: flex; flex-wrap: wrap; align-items: center; gap: .5em 1em;
      box-sizing: border-box; margin-block: var(--space-small, 6px); }
    #${PRESET_COLOURS_ROW_ID} > .sineItemPreferenceLabel { flex: 1 1 23em; min-inline-size: 0; }
    #${PRESET_COLOURS_ROW_ID} .bzf-preset-swatches { display: flex; flex-wrap: wrap; gap: 4px; align-items: flex-start; }
    /* Every slot as wide as a Reset link, so a changed swatch doesn't push the others apart. */
    #${PRESET_COLOURS_ROW_ID} .bzf-preset-slot { display: grid; justify-items: center; gap: 4px; inline-size: 2.5em; min-inline-size: 28px; }
    #${PRESET_COLOURS_ROW_ID} .bzf-preset-swatch { appearance: none; box-sizing: border-box; cursor: pointer;
      width: 1.75em; height: 1.75em; min-width: 24px; min-height: 24px; padding: 0; margin: 0;
      border: 1px solid color-mix(in srgb, currentColor 40%, transparent); border-radius: 50%; }
    #${PRESET_COLOURS_ROW_ID} .bzf-preset-swatch:is(:hover, :focus-visible) { outline: 2px solid currentColor; outline-offset: 2px; }
    #${PRESET_COLOURS_ROW_ID} .bzf-preset-reset { appearance: none; border: 0; background: none; padding: 0 2px; min-width: 0;
      margin: 0; min-height: 0; font: inherit; font-size: .75em; white-space: nowrap; color: inherit; opacity: .8; cursor: pointer; text-decoration: underline; }
    #${PRESET_COLOURS_ROW_ID} .bzf-preset-reset[hidden] { visibility: hidden; display: block; }
    #${PRESET_COLOURS_ROW_ID} .bzf-preset-reset:focus-visible { outline: 2px solid currentColor; outline-offset: 1px; }
  `;
  document.documentElement.appendChild(sheet);
  const prefs = host.Services?.prefs;
  // `session` changes whenever the row is rebuilt or removed, so a colour picker
  // that answers late can't write from a swatch that is gone.
  let row = null, records = [], session = 0;
  const write = (index, color) => {
    const property = PREFERENCE_DEFINITIONS[`palette${index + 1}`].property;
    try {
      if (color === DEFAULT_FOLDER_COLOR_SWATCHES[index][1]) prefs?.clearUserPref?.(property);
      else prefs?.setStringPref?.(property, color);
    } catch (error) { host.console?.warn?.("Better Zen Folders: preset colour not saved", error); }
  };
  const paint = () => {
    const swatches = folderColorSwatches(preferences);
    records.forEach((record, i) => {
      const [name, color] = swatches[i];
      const changed = color !== DEFAULT_FOLDER_COLOR_SWATCHES[i][1];
      record.swatch.style.backgroundColor = color;
      record.swatch.setAttribute("data-colour", color);
      record.swatch.setAttribute("aria-label", `Preset colour ${i + 1}, ${changed ? color : name}. Change`);
      record.swatch.title = `${changed ? color : name}: click to change`;
      record.reset.hidden = !changed;
      record.reset.title = `Reset to ${DEFAULT_FOLDER_COLOR_SWATCHES[i][0].toLowerCase()} (${DEFAULT_FOLDER_COLOR_SWATCHES[i][1]})`;
    });
  };
  const choose = (index, record) => {
    const initial = folderColorSwatches(preferences)[index][1];
    const generation = ++record.generation, opened = session;
    const commit = value => {
      if (opened !== session || generation !== record.generation || !records.includes(record)
        || !record.swatch.isConnected) return;
      record.generation++;
      const selected = normalizeFolderColor(value);
      if (selected && selected !== initial) write(index, selected);
    };
    const classes = host.Cc ?? host.Components?.classes;
    const interfaces = host.Ci ?? host.Components?.interfaces;
    const context = host.browsingContext ?? host.docShell?.browsingContext;
    // Not HTML input[type=color]: Windows can report a sampled colour on Cancel.
    // As in Folder Colour…, accept only the native picker's completion.
    try {
      const factory = classes?.["@mozilla.org/colorpicker;1"];
      if (factory && interfaces?.nsIColorPicker && context) {
        const picker = factory.createInstance(interfaces.nsIColorPicker);
        picker.init(context, `Preset colour ${index + 1}`, initial, []);
        const callback = {update() {}, done: commit};
        if (host.ChromeUtils?.generateQI) callback.QueryInterface = host.ChromeUtils.generateQI(["nsIColorPickerShownCallback"]);
        picker.open(callback);
        return;
      }
    } catch { /* Fall back to typing the colour. */ }
    try {
      const value = {value: initial};
      if (host.Services?.prompt?.prompt?.(host, `Preset colour ${index + 1}`,
        "Type a colour code, such as #51c67c.", value, null, {value: false})) commit(String(value.value).trim());
    } catch {}
  };
  const build = anchor => {
    session++;
    row = html("div");
    row.id = PRESET_COLOURS_ROW_ID;
    const label = html("div", "sineItemPreferenceLabel");
    label.append("Preset Colours", html("br"),
      "Click a colour to change it for every folder that uses it.");
    const list = html("div", "bzf-preset-swatches");
    list.setAttribute("role", "group");
    list.setAttribute("aria-label", "Preset colours");
    records = DEFAULT_FOLDER_COLOR_SWATCHES.map(([, defaultColor], index) => {
      const slot = html("div", "bzf-preset-slot");
      const swatch = html("button", "bzf-preset-swatch");
      swatch.type = "button";
      const reset = html("button", "bzf-preset-reset", "Reset");
      reset.type = "button";
      const record = {swatch, reset, generation: 0};
      swatch.addEventListener("click", () => choose(index, record));
      reset.addEventListener("click", () => {
        record.generation++;
        write(index, defaultColor);
        swatch.focus();
      });
      slot.append(swatch, reset);
      list.appendChild(slot);
      return record;
    });
    row.append(label, list);
    anchor.after(row);
    paint();
  };
  const refresh = () => {
    const anchor = document.getElementById?.(PREFERENCE_DEFINITIONS.useSpaceColour.property.replaceAll(".", "-"));
    if (row && row.isConnected && row.previousElementSibling === anchor) return;
    session++;
    for (const record of records) record.generation++;
    row?.remove();
    row = null;
    records = [];
    if (anchor?.parentElement) build(anchor);
  };
  const unsubscribes = DEFAULT_FOLDER_COLOR_SWATCHES.map((_, i) => preferences.subscribe(`palette${i + 1}`, () => {
    for (const record of records) record.generation++;
    paint();
  }));
  const observer = new host.MutationObserver(records => {
    if (records.some(record => [...record.addedNodes, ...record.removedNodes].some(node =>
      node.nodeType === 1 && (node.id?.startsWith?.("better-zen-folders-")
        || node.querySelector?.('[id^="better-zen-folders-"]'))))) refresh();
  });
  observer.observe(document.documentElement, {childList: true, subtree: true});
  refresh();
  return () => {
    observer.disconnect();
    for (const unsubscribe of unsubscribes) unsubscribe();
    session++;
    for (const record of records) record.generation++;
    row?.remove();
    row = null;
    records = [];
    sheet.remove();
  };
}

// Subfolders in the Folder Preview and Sticky Marker, drawn: each choice is a small
// drawing of what it produces, and a click chooses it. The drawings copy the real
// thing as measured in Zen 1.25.1b: the folder preview (Zen's folder tabs panel with
// this mod's grouped rows) at 60% of its size, and a Sticky tab in the sidebar at its
// real size. Sizes that come from this mod's chrome.css are tested against it
// (drawn-choices.test.mjs); Zen's own sizes are written down here and in
// development/better-zen-folders/reference-guide.md ("Drawn choices"), and
// tools/drawn_choices_shots.py photographs each drawing next to the real thing.
// Sine's dropdown stays on the page, hidden, and comes back if drawing fails or the
// mod unloads.
export const DRAWN_CHOICES = Object.freeze({
  previewSubfolders: Object.freeze([
    Object.freeze(["expanded", "All Open", "Every subfolder starts open."]),
    Object.freeze(["children", "First Level Open", "Subfolders start open; the subfolders inside them start closed."]),
    Object.freeze(["collapsed", "All Closed", "Every subfolder starts closed."]),
    Object.freeze(["hide", "Not Shown", "Only the folder's own tabs are listed."]),
  ]),
  stickyMarker: Object.freeze([
    Object.freeze(["underline", "Line Under the Icon", "A short line in the folder's colour under the tab's icon."]),
    Object.freeze(["corner", "Folded Corner", "A folded corner in the folder's colour at the top corner of the tab."]),
  ]),
});
export const DRAWN_PREVIEW_ZOOM = 0.6;
export const DRAWN_CHOICES_CLASS = "bzf-drawn";
// The folded corner's outline, the same as .better-zen-folders-sticky-ear in chrome.css.
export const STICKY_EAR_MASK = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Cpath fill='white' d='M20 0H76Q100 0 83 17L17 83Q0 100 0 76V20Q0 0 20 0Z'/%3E%3C/svg%3E\")";
// Zen's folder icon (zen-folder's own SVG, 1.25.1b): back and front, each painted in
// the folder's colour, outlined, and shaded by a faint white-to-black gradient. An
// open folder leans its two halves apart.
const ZEN_FOLDER_BACK = "M8 5.625H11.9473C12.4866 5.625 13.0105 5.80861 13.4316 6.14551L14.2881 6.83105C14.9308 7.34508 15.7298 7.625 16.5527 7.625H20C21.3117 7.625 22.375 8.68832 22.375 10V20C22.375 21.3117 21.3117 22.375 20 22.375H8C6.68832 22.375 5.625 21.3117 5.625 20V8C5.625 6.68832 6.68832 5.625 8 5.625Z";
const ZEN_FOLDER_OPEN = Object.freeze({back: "matrix(0.85 0 0.243734 0.85 -3.42651 2)", front: "matrix(0.85 0 -0.243734 0.85 7.42651 2)"});
// Sites in the drawings get favicons like the README's fictional sites: a coloured
// rounded square with a white Lucide glyph (https://lucide.dev). The glyph paths are:
//   ISC License. Copyright (c) 2026 Lucide Icons and Contributors.
//   Permission to use, copy, modify, and/or distribute this software for any purpose
//   with or without fee is hereby granted, provided that the above copyright notice
//   and this permission notice appear in all copies.
//   THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD
//   TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN
//   NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR
//   CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR
//   PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION,
//   ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
const DRAWN_SITES = Object.freeze({
  budget: ["Home budget", "#65a30d", ["M11 17h3v2a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-3a3.16 3.16 0 0 0 2-2h1a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1h-1a5 5 0 0 0-2-4V3a4 4 0 0 0-3.2 1.6l-.3.4H11a6 6 0 0 0-6 6v1a5 5 0 0 0 2 4v3a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1z", "M16 10h.01", "M2 8v1a2 2 0 0 0 2 2h1"]],
  shop: ["Shopping list", "#dc2626", ["M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12", "M7 21a1 1 0 1 0 2 0a1 1 0 1 0-2 0", "M18 21a1 1 0 1 0 2 0a1 1 0 1 0-2 0"]],
  reading: ["Reading list", "#a16207", ["M12 5v16", "M20.001 19A2 2 0 0022 17V5a2 2 0 00-1.999-2L16 3.002A5 5 0 0012 5a5 5 0 00-4-2H4a2 2 0 00-2 2v12a2 2 0 001.999 2H8a5 5 0 014 2 5 5 0 014-2z"]],
  music: ["Focus music", "#c026d3", ["M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"]],
  plan: ["Weekly plan", "#3b82f6", ["M5 3v14", "M12 3v8", "M19 3v18"]],
});

export function installDrawnChoicesUi(host, preferences) {
  const document = host.document;
  const prefs = host.Services?.prefs;
  const HTML = "http://www.w3.org/1999/xhtml", SVG = "http://www.w3.org/2000/svg";
  const html = (tag, className, text) => {
    const node = document.createElementNS(HTML, tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const svg = (tag, attributes = {}, ...children) => {
    const node = document.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
    node.append(...children);
    return node;
  };
  const C = DRAWN_CHOICES_CLASS;
  const sheet = html("style");
  sheet.id = `${C}-style`;
  // Colours measured in Zen 1.25.1b, light and dark: the folder tabs panel, the
  // sidebar, its text, and the folder icon's outline.
  sheet.textContent = `
    .${C} { flex: 1 1 100%; display: flex; flex-wrap: wrap; align-items: flex-start; gap: 8px;
      margin-block: 2px 4px; min-inline-size: 0; }
    /* "button.…:enabled" outranks the settings page's own button states (hover, active). */
    .${C} > button.${C}-choice:enabled { appearance: none; box-sizing: border-box; display: flex; flex-direction: column;
      align-items: center; gap: 6px; margin: 0; padding: 6px; min-inline-size: 0; min-block-size: 0; font: inherit;
      color: inherit; background: none; cursor: pointer; border: 2px solid transparent; border-radius: 8px; }
    /* Pointing at a choice tints it; only the chosen one has the coloured outline. */
    .${C} > button.${C}-choice:enabled:is(:hover, :active) { background: color-mix(in srgb, currentColor 7%, transparent);
      border-color: transparent; }
    .${C} > button.${C}-choice:enabled:focus-visible { outline: 2px solid var(--focus-outline-color, currentColor); outline-offset: 2px; }
    .${C} > button.${C}-choice[aria-checked="true"]:enabled,
    .${C} > button.${C}-choice[aria-checked="true"]:enabled:is(:hover, :active) {
      border-color: var(--color-accent-primary, AccentColor);
      background: color-mix(in srgb, var(--color-accent-primary, AccentColor) 14%, transparent); }
    .${C}-name { font-size: .9em; white-space: nowrap; }
    .${C}-choice[aria-checked="true"] > .${C}-name { font-weight: 600; }
    .${C}-choice[aria-checked="true"] > .${C}-name::before { content: "\\2713\\00a0"; }
    .${C}-art { display: block; pointer-events: none; }
    .${C}-art svg { display: block; overflow: visible; }
    .${C}-outline { stroke: light-dark(#000, #cacbcc); }
    /* The folder preview: 250 px wide, at 60%. */
    .${C}-pv { zoom: ${DRAWN_PREVIEW_ZOOM}; box-sizing: border-box; inline-size: 250px; overflow: hidden; text-align: start;
      font: menu; border: 1px solid light-dark(#b9b9b9, #555); background: light-dark(#f4f4f4, #1f1f1f);
      color: light-dark(#000, #fff); }
    .${C}-pv-head { box-sizing: border-box; display: flex; align-items: center; gap: 9px; block-size: 49px;
      padding-inline: 16px 6px; border-block-end: 1px solid light-dark(#dbdbdb, #363636); }
    .${C}-pv-head > svg { flex: none; opacity: .7; }
    .${C}-pv-search { opacity: .55; white-space: nowrap; }
    .${C}-pv-list { padding-inline: 4px; }
    .${C}-pv-tab { display: flex; align-items: center; gap: 10px; block-size: 48px;
      padding-inline-start: calc(12px + var(--bzf-depth, 0) * 14px); }
    .${C}-pv-tab > svg { flex: none; }
    .${C}-pv-sub { font-size: .7em; font-weight: 500; opacity: .6; }
    .${C}-pv-labels > * { white-space: nowrap; }
    .${C}-pv-folder { box-sizing: border-box; display: flex; align-items: center; gap: 8px; block-size: 32px;
      margin-inline-start: calc(var(--bzf-depth, 0) * 14px); padding-inline: 8px;
      border-inline-start: 3px solid var(--bzf-colour); }
    /* The real chevron's 1.5 px line, drawn 2 px so that it still reads at 60%. */
    .${C}-pv-chevron { flex: 0 0 6px; inline-size: 6px; block-size: 6px; margin-inline-end: -0.5px;
      border-inline-end: 2px solid currentColor; border-block-end: 2px solid currentColor; transform: rotate(-45deg); }
    .${C}-pv-chevron[data-open] { transform: rotate(45deg); }
    .${C}-pv-chevron:dir(rtl):not([data-open]) { transform: rotate(135deg); }
    /* A Sticky tab in the sidebar, at its real size: the folder's row, then the tab. */
    .${C}-st { position: relative; box-sizing: border-box; inline-size: 196px; block-size: 88px; padding-block: 4px;
      overflow: hidden; text-align: start; font: menu; border-radius: 6px; background: light-dark(#e9e9e9, #131313);
      color: light-dark(rgb(18 22 28 / .9), rgb(227 230 233 / .9)); }
    .${C}-st-row { position: relative; block-size: 40px; display: flex; align-items: center; }
    .${C}-st-folder > svg { position: absolute; inset-inline-start: 11px; inset-block-start: 7px; }
    .${C}-st-name { position: absolute; white-space: nowrap; }
    .${C}-st-folder > .${C}-st-name { inset-inline-start: 41px; font-size: 14px; font-weight: 600; }
    .${C}-st-line { position: absolute; inset-inline-start: 17px; inset-block: 44px 0; inline-size: 2px; background: var(--bzf-colour); }
    .${C}-st-tab > svg { position: absolute; inset-inline-start: 30.3px; inset-block-start: 12px; }
    .${C}-st-tab > .${C}-st-name { inset-inline-start: 56.3px; }
    .${C}-st-under { position: absolute; inset-inline-start: 31.3px; inset-block-start: 29px; inline-size: 14px; block-size: 2px;
      border-radius: 999px; background: var(--bzf-colour); }
    .${C}-st-ear { position: absolute; inset-inline-start: 22px; inset-block-start: 3px; inline-size: 9px; block-size: 9px;
      background: var(--bzf-colour); mask: ${STICKY_EAR_MASK} center / 100% 100% no-repeat; }
    .${C}-st-ear:dir(rtl) { transform: scaleX(-1); }
    @media (max-width: 300px) {
      .${C}-st { zoom: .75; }
      .${C}-name { white-space: normal; overflow-wrap: anywhere; }
    }
    /* High contrast (forced colours) repaints every background in the page colour,
       which would hide the markers: paint them in the system text colour instead. The
       chosen one's outline takes the system highlight colour, as the tint is gone. */
    @media (forced-colors: active) {
      .${C}-st-line, .${C}-st-under, .${C}-st-ear { forced-color-adjust: none; background: CanvasText; }
      .${C} > button.${C}-choice[aria-checked="true"]:enabled,
      .${C} > button.${C}-choice[aria-checked="true"]:enabled:is(:hover, :active) { border-color: Highlight; }
    }
  `;
  document.getElementById?.(sheet.id)?.remove();
  document.documentElement.appendChild(sheet);
  let gradients = 0;
  const folderIcon = (colour, size, open) => {
    const ids = [`${C}-g${++gradients}`, `${C}-g${++gradients}`];
    const shade = (id, y1) => svg("linearGradient", {id, gradientUnits: "userSpaceOnUse", x1: 14, y1, x2: 14, y2: 22.375},
      svg("stop", {offset: 0, "stop-color": "#fff"}), svg("stop", {offset: 1, "stop-color": "#000"}));
    const lean = part => (open ? {transform: ZEN_FOLDER_OPEN[part]} : {});
    const outline = (id) => ({class: `${C}-outline`, "stroke-width": 1.5, fill: `url(#${id})`, "fill-opacity": 0.1});
    const front = {x: 5.625, y: 9.625, width: 16.75, height: 12.75, rx: 2.375};
    return svg("svg", {width: size, height: size, viewBox: "0 0 27 27", "aria-hidden": "true"},
      svg("defs", {}, shade(ids[0], 5.625), shade(ids[1], 9.625)),
      svg("path", {d: ZEN_FOLDER_BACK, fill: colour, ...lean("back")}),
      svg("path", {d: ZEN_FOLDER_BACK, ...outline(ids[0]), ...lean("back")}),
      svg("rect", {...front, fill: colour, ...lean("front")}),
      svg("rect", {...front, ...outline(ids[1]), ...lean("front")}));
  };
  const favicon = site => {
    const [, colour, paths] = DRAWN_SITES[site];
    return svg("svg", {width: 16, height: 16, viewBox: "0 0 32 32", "aria-hidden": "true"},
      svg("rect", {width: 32, height: 32, rx: 8, fill: colour}),
      svg("g", {transform: "translate(6 6) scale(0.8333)", fill: "none", stroke: "#fff", "stroke-width": 2.2,
        "stroke-linecap": "round", "stroke-linejoin": "round"}, ...paths.map(d => svg("path", {d}))));
  };
  const colour = index => folderColorSwatches(preferences)[index]?.[1] ?? DEFAULT_FOLDER_COLOR_SWATCHES[index][1];
  // The README's folder Weekend: Home budget, Shopping list, and the subfolder Media
  // (preset 7) holding Reading list and the subfolder Music (preset 8) with Focus music.
  const drawPreview = mode => {
    const box = html("div", `${C}-art ${C}-pv`);
    box.setAttribute("aria-hidden", "true");
    const head = html("div", `${C}-pv-head`);
    head.append(svg("svg", {width: 16, height: 16, viewBox: "0 0 16 16", "aria-hidden": "true", fill: "none",
      stroke: "currentColor", "stroke-width": 1.4, "stroke-linecap": "round"},
      svg("circle", {cx: 6.75, cy: 6.75, r: 5.25}), svg("path", {d: "M10.75 10.75 14.5 14.5"})),
      html("span", `${C}-pv-search`, "Search Weekend…"));
    const list = html("div", `${C}-pv-list`);
    const tab = (site, folder, depth) => {
      const row = html("div", `${C}-pv-tab`);
      row.style.setProperty("--bzf-depth", String(depth));
      const labels = html("div", `${C}-pv-labels`);
      labels.append(html("div", "", DRAWN_SITES[site][0]), html("div", `${C}-pv-sub`, `Just now • ${folder}`));
      row.append(favicon(site), labels);
      list.appendChild(row);
    };
    const folder = (name, index, depth, open) => {
      const row = html("div", `${C}-pv-folder`);
      row.style.setProperty("--bzf-depth", String(depth));
      row.style.setProperty("--bzf-colour", colour(index));
      const chevron = html("span", `${C}-pv-chevron`);
      if (open) chevron.dataset.open = "";
      row.append(chevron, folderIcon(colour(index), 20, true), html("span", "", name));
      list.appendChild(row);
    };
    tab("budget", "Weekend", 0);
    tab("shop", "Weekend", 0);
    if (mode !== "hide") {
      folder("Media", 6, 0, mode !== "collapsed");
      if (mode !== "collapsed") {
        tab("reading", "Media", 1);
        folder("Music", 7, 1, mode === "expanded");
        if (mode === "expanded") tab("music", "Music", 2);
      }
    }
    box.append(head, list);
    return box;
  };
  // The README's folder Work (preset 1), closed, with its Sticky tab Weekly plan.
  const drawSticky = marker => {
    const box = html("div", `${C}-art ${C}-st`);
    box.setAttribute("aria-hidden", "true");
    box.dataset.marker = marker;
    box.style.setProperty("--bzf-colour", colour(0));
    const folderRow = html("div", `${C}-st-row ${C}-st-folder`);
    folderRow.append(folderIcon(colour(0), 28, false), html("span", `${C}-st-name`, "Work"));
    const tabRow = html("div", `${C}-st-row ${C}-st-tab`);
    tabRow.append(favicon("plan"), html("span", `${C}-st-name`, DRAWN_SITES.plan[0]),
      html("span", marker === "corner" ? `${C}-st-ear` : `${C}-st-under`));
    box.append(html("span", `${C}-st-line`), folderRow, tabRow);
    return box;
  };
  const SETTINGS = [
    {name: "previewSubfolders", draw: drawPreview},
    {name: "stickyMarker", draw: drawSticky},
  ];
  const built = new Map();
  // Marks the chosen one. The group's one Tab stop is the chosen one, except while
  // focus is inside the group: then it stays on the focused one, so a choice changed
  // elsewhere can't leave two Tab stops in the group.
  const select = (setting, focused) => {
    const entry = built.get(setting.name);
    if (!entry) return;
    const value = preferences.get(setting.name);
    if (focused === undefined) focused = entry.buttons.find(button => button === document.activeElement);
    const stop = focused ?? entry.buttons.find(button => button.dataset.value === value) ?? entry.buttons[0];
    for (const button of entry.buttons) {
      const on = button.dataset.value === value;
      if (button.getAttribute("aria-checked") !== String(on)) button.setAttribute("aria-checked", String(on));
      button.tabIndex = button === stop ? 0 : -1;
    }
  };
  // Draws the pictures (again when a preset colour changes), then marks the chosen one.
  const paint = setting => {
    const entry = built.get(setting.name);
    if (!entry) return;
    for (const button of entry.buttons) button.firstChild.replaceWith(setting.draw(button.dataset.value));
    select(setting);
  };
  const choose = (setting, value) => {
    if (preferences.get(setting.name) === value) return;
    try { prefs?.setStringPref?.(PREFERENCE_DEFINITIONS[setting.name].property, value); }
    catch (error) { host.console?.warn?.("Better Zen Folders: choice not saved", error); }
  };
  // The dropdown's own display is kept on it, so a later copy of this script (Sine
  // can load it twice) puts back the original, not the copy's "none".
  const KEPT = "data-bzf-drawn-display";
  const release = entry => {
    entry.group.remove();
    const {row, list} = entry;
    if (!list || list.style.display !== "none" || row.querySelector(`:scope > .${C}`)) return;
    list.style.display = list.getAttribute(KEPT) ?? "";
    list.removeAttribute(KEPT);
  };
  const build = (setting, row) => {
    const list = row.querySelector(":scope > menulist");
    // A copy left by an earlier load of this mod (Sine can load a script twice).
    for (const stale of row.querySelectorAll(`:scope > .${C}`)) stale.remove();
    const group = html("div", C);
    group.setAttribute("role", "radiogroup");
    group.dataset.setting = setting.name;
    const name = row.querySelector(":scope > .sineItemPreferenceLabel")?.textContent?.split("\n")[0]?.trim();
    group.setAttribute("aria-label", name || setting.name);
    const choices = DRAWN_CHOICES[setting.name];
    const buttons = choices.map(([value, label, description]) => {
      const button = html("button", `${C}-choice`);
      button.type = "button";
      button.dataset.value = value;
      button.setAttribute("role", "radio");
      button.setAttribute("aria-label", label);
      // Also the accessible description; the picture itself is hidden from screen readers.
      button.title = description;
      button.append(html("span"), html("span", `${C}-name`, label));
      button.addEventListener("click", () => choose(setting, value));
      group.appendChild(button);
      return button;
    });
    group.addEventListener("keydown", event => {
      const index = buttons.indexOf(event.target);
      if (index < 0 || event.altKey || event.ctrlKey || event.metaKey) return;
      const rtl = host.getComputedStyle?.(group)?.direction === "rtl";
      const step = {ArrowDown: 1, ArrowUp: -1, ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1}[event.key];
      const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
        : step ? (index + step + buttons.length) % buttons.length : -1;
      if (next < 0) return;
      event.preventDefault();
      buttons[next].focus();
      choose(setting, choices[next][0]);
    });
    group.addEventListener("focusin", () => select(setting));
    group.addEventListener("focusout", event => {
      if (!group.contains(event.relatedTarget)) select(setting, null);
    });
    const entry = {row, group, list, buttons};
    try {
      row.appendChild(group);
      built.set(setting.name, entry);
      paint(setting);
      if (list && !list.hasAttribute(KEPT)) list.setAttribute(KEPT, list.style.display);
      if (list) list.style.display = "none";
    } catch (error) {
      // Drawing failed: keep Sine's dropdown, which still works.
      built.delete(setting.name);
      release(entry);
      host.console?.warn?.("Better Zen Folders: drawn choices not shown", error);
    }
  };
  const refresh = () => {
    for (const setting of SETTINGS) {
      const row = document.getElementById?.(PREFERENCE_DEFINITIONS[setting.name].property.replaceAll(".", "-"));
      const entry = built.get(setting.name);
      // Sine can rebuild the row, or only the dropdown inside it.
      if (entry && entry.row === row && entry.group.isConnected
        && entry.list === row.querySelector(":scope > menulist")) continue;
      // Rebuilding removes the focused choice: put focus back on the same choice.
      const focused = entry?.buttons.find(button => button === document.activeElement)?.dataset.value;
      if (entry) { release(entry); built.delete(setting.name); }
      if (row?.querySelector?.(":scope > menulist")) build(setting, row);
      if (focused !== undefined) built.get(setting.name)?.buttons.find(button => button.dataset.value === focused)?.focus();
    }
  };
  const unsubscribes = [
    ...SETTINGS.map(setting => preferences.subscribe(setting.name, () => select(setting))),
    ...DEFAULT_FOLDER_COLOR_SWATCHES.map((_, i) => preferences.subscribe(`palette${i + 1}`, () => SETTINGS.forEach(paint))),
  ];
  const observer = new host.MutationObserver(records => {
    if (records.some(record => [...record.addedNodes, ...record.removedNodes].some(node =>
      node.nodeType === 1 && (node.localName === "menulist" || node.id?.startsWith?.("better-zen-folders-")
        || node.querySelector?.('[id^="better-zen-folders-"]'))))) refresh();
  });
  // A copy of this script loaded earlier (Sine #790) that is still installed in this
  // window is released first, so only one copy ever watches the page.
  host.__betterZenFoldersDrawnRelease?.();
  const releaseAll = () => {
    if (host.__betterZenFoldersDrawnRelease === releaseAll) delete host.__betterZenFoldersDrawnRelease;
    observer.disconnect();
    for (const unsubscribe of unsubscribes.splice(0)) unsubscribe();
    for (const entry of built.values()) release(entry);
    built.clear();
    sheet.remove();
  };
  host.__betterZenFoldersDrawnRelease = releaseAll;
  // If the first drawing fails, nothing of this copy is left watching the page: the
  // caller never gets releaseAll back in that case.
  try {
    observer.observe(document.documentElement, {childList: true, subtree: true});
    refresh();
  } catch (error) {
    releaseAll();
    throw error;
  }
  return releaseAll;
}

export class FolderColorManager {
  constructor(adapters, preferences = null) {
    this.adapters = adapters;
    this.preferences = preferences;
    this.entries = new Map();
    this.bindings = new Map();
    this.paletteSubscriptions = [];
    this.projectedFolders = new Set();
    this.projectedColors = new Map();
    this.observer = null;
    this.signal = null;
    this.started = false;
    this.destroyed = false;
    this.warnedInvalidLedger = false;
    this.handlingLedgerChange = false;
    this.pendingLedgerChange = false;
    this.boundDestroy = this.destroy.bind(this);
    this.boundLedgerChanged = this.onLedgerChanged.bind(this);
  }

  start(signal) {
    if (this.started || this.destroyed || signal?.aborted) return;
    this.started = true;
    this.signal = signal ?? null;
    this.load();
    this.loadBindings();
    this.reconcileAll();
    this.adapters.addLedgerObserver?.(this.boundLedgerChanged);
    for (const name of Array.from({length:8}, (_, i) => `palette${i+1}`)) {
      const unsubscribe = this.preferences?.subscribe?.(name, () => this.onPaletteChanged());
      if (unsubscribe) this.paletteSubscriptions.push(unsubscribe);
    }
    const tabContainer = this.adapters.tabContainer?.();
    if (tabContainer) {
      this.observer = this.adapters.createMutationObserver?.(records => {
        if (isRelevantTabStripMutation(records)) this.reconcileAll();
      }) ?? null;
      this.observer?.observe?.(tabContainer, {
        attributes: true,
        attributeFilter: ["id"],
        childList: true,
        subtree: true,
      });
    }
    this.signal?.addEventListener?.("abort", this.boundDestroy, { once: true });
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.started = false;
    this.observer?.disconnect?.();
    this.observer = null;
    this.signal?.removeEventListener?.("abort", this.boundDestroy);
    this.adapters.removeLedgerObserver?.(this.boundLedgerChanged);
    for (const unsubscribe of this.paletteSubscriptions.splice(0)) unsubscribe();
    this.signal = null;
    const folders = new Set([
      ...this.projectedFolders,
      ...(this.adapters.listFolders?.() ?? []),
    ]);
    for (const folder of folders) this.clearProjection(folder);
    this.projectedFolders.clear();
  }

  getColor(folderOrId) {
    const id = this.folderId(folderOrId);
    const entry = id === null ? null : this.entries.get(id);
    if (!entry) return null;
    const index = this.getPresetIndex(id);
    return index === null ? entry.color : folderColorSwatches(this.preferences)[index - 1][1];
  }

  getPresetIndex(folderOrId) {
    const id = this.folderId(folderOrId), entry = this.entries.get(id), binding = this.bindings.get(id);
    return entry && binding?.color === entry.color && binding.updatedAt === entry.updatedAt
      ? binding.swatch : null;
  }

  setPresetColor(folder, index) {
    if (!Number.isInteger(index) || index < 1 || index > 8
      || typeof this.adapters.writeBindings !== 'function') return false;
    return this.setColor(folder, folderColorSwatches(this.preferences)[index - 1][1], index);
  }

  setColor(folder, value, preset = null) {
    const id = this.folderId(folder);
    const color = normalizeFolderColor(value);
    if (id === null || color === null || (preset !== null
      && (!Number.isInteger(preset) || preset < 1 || preset > 8))) return false;
    if (this.entries.get(id)?.color === color && this.getPresetIndex(id) === preset) return false;
    const previous = new Map(this.entries);
    const previousBindings = new Map(this.bindings);
    const updatedAt = Math.max(this.timestamp(), (this.entries.get(id)?.updatedAt ?? -1) + 1);
    if (!Number.isSafeInteger(updatedAt)) return false;
    this.entries.delete(id);
    this.entries.set(id, {color, updatedAt});
    this.bindings.delete(id);
    if (preset !== null) this.bindings.set(id, {swatch:preset, color, updatedAt});
    this.trim();
    if (!this.persistOrRollback(previous, previousBindings)) return false;
    const resolved = this.getColor(id);
    this.project(folder, resolved);
    this.adapters.dispatchColorChanged?.(folder, resolved);
    return true;
  }

  clearColor(folder) {
    const id = this.folderId(folder);
    if (id === null || !this.entries.has(id)) return false;
    const previous = new Map(this.entries);
    const previousBindings = new Map(this.bindings);
    this.entries.delete(id);
    this.bindings.delete(id);
    if (!this.persistOrRollback(previous, previousBindings)) return false;
    this.clearProjection(folder);
    this.adapters.dispatchColorChanged?.(folder, null);
    return true;
  }

  captureLedgerState(folder) {
    const id = this.folderId(folder);
    const entry = id === null ? null : this.entries.get(id) ?? null;
    const binding = this.getPresetIndex(id) === null ? null : this.bindings.get(id);
    return entry
      ? Object.freeze({ exists: true, color: entry.color, updatedAt: entry.updatedAt,
        ...(binding ? {binding:Object.freeze({...binding})} : {}) })
      : Object.freeze({ exists: false });
  }

  restoreLedgerState(folder, state) {
    const id = this.folderId(folder);
    if (id === null || !isPlainObject(state) || typeof state.exists !== "boolean") return false;
    const previous = new Map(this.entries);
    const previousBindings = new Map(this.bindings);
    if (state.exists) {
      const color = normalizeFolderColor(state.color);
      if (color === null || !Number.isSafeInteger(state.updatedAt) || state.updatedAt < 0) {
        return false;
      }
      if (state.binding !== undefined && (!this.validBinding(state.binding)
        || state.binding.color !== color || state.binding.updatedAt !== state.updatedAt)) return false;
      this.entries.delete(id);
      this.entries.set(id, { color, updatedAt: state.updatedAt });
      this.bindings.delete(id);
      if (state.binding) this.bindings.set(id, {...state.binding});
      this.trim();
    } else {
      this.entries.delete(id);
      this.bindings.delete(id);
    }
    if (!this.persistOrRollback(previous, previousBindings)) return false;
    const color = this.getColor(id);
    if (color === null) this.clearProjection(folder);
    else this.project(folder, color);
    this.adapters.dispatchColorChanged?.(folder, color);
    return true;
  }

  reconcileAll() {
    if (this.destroyed) return;
    const current = new Set();
    for (const folder of this.adapters.listFolders?.() ?? []) {
      if (this.adapters.isFolder?.(folder) !== true) continue;
      current.add(folder);
      const color = this.getColor(folder);
      if (color === null) this.clearProjection(folder);
      else this.project(folder, color);
    }
    for (const folder of [...this.projectedFolders]) {
      if (!current.has(folder)) this.clearProjection(folder);
    }
  }

  onLedgerChanged() {
    if (this.destroyed) return;
    if (this.handlingLedgerChange) { this.pendingLedgerChange = true; return; }
    this.handlingLedgerChange = true;
    try {
      do {
        this.pendingLedgerChange = false;
        const previous = new Map([...this.entries.keys()].map(id =>
          [id, [this.getColor(id), this.getPresetIndex(id)]]));
        this.load();
        this.loadBindings();
        this.reconcileAll();
        for (const folder of this.adapters.listFolders?.() ?? []) {
          if (this.adapters.isFolder?.(folder) !== true) continue;
          const id = this.folderId(folder);
          if (id === null) continue;
          const [beforeColor, beforePreset] = previous.get(id) ?? [null, null];
          const after = this.getColor(id);
          if (beforeColor !== after || beforePreset !== this.getPresetIndex(id)) {
            this.adapters.dispatchColorChanged?.(folder, after);
          }
        }
      } while (this.pendingLedgerChange && !this.destroyed);
    } finally {
      this.handlingLedgerChange = false;
    }
  }

  onPaletteChanged() {
    if (this.destroyed) return;
    const previous = new Map(this.projectedColors);
    this.reconcileAll();
    for (const [folder, color] of this.projectedColors) {
      if (previous.get(folder) !== color) this.adapters.dispatchColorChanged?.(folder, color);
    }
  }

  validBinding(value) {
    return isPlainObject(value) && hasOnlyFields(value, ['swatch','color','updatedAt'])
      && Number.isInteger(value.swatch) && value.swatch >= 1 && value.swatch <= 8
      && normalizeFolderColor(value.color) === value.color
      && Number.isSafeInteger(value.updatedAt) && value.updatedAt >= 0;
  }

  loadBindings() {
    this.bindings = new Map();
    try {
      const raw = this.adapters.readBindings?.() ?? '';
      if (!raw) return;
      const value = JSON.parse(raw);
      if (!isPlainObject(value) || !hasOnlyFields(value,['version','entries']) || value.version !== 1
        || !Array.isArray(value.entries) || value.entries.length > MAX_FOLDER_COLOR_ENTRIES) throw Error('invalid preset associations');
      for (const record of value.entries) {
        if (!isPlainObject(record) || !isNonEmptyString(record.id) || this.bindings.has(record.id)) throw Error('invalid preset identity');
        const {id,...binding} = record;
        if (!this.validBinding(binding)) throw Error('invalid preset association');
        this.bindings.set(id,binding);
      }
    } catch {
      this.bindings.clear();
      if (!this.warnedInvalidBindings) {
        this.warnedInvalidBindings = true;
        this.adapters.warn?.('Better Zen Folders: ignored invalid preset associations; saved folder colours are unchanged');
      }
    }
  }

  load() {
    let raw = "";
    try {
      raw = this.adapters.readLedger?.() ?? "";
      if (raw === "") {
        this.entries.clear();
        return;
      }
      const parsed = JSON.parse(raw);
      if (!isPlainObject(parsed)
        || !hasOnlyFields(parsed, ["version", "entries"])
        || parsed.version !== FOLDER_COLOR_RECORD_VERSION
        || !Array.isArray(parsed.entries)
        || parsed.entries.length > MAX_FOLDER_COLOR_ENTRIES) {
        throw new TypeError("invalid folder colour ledger");
      }
      const entries = new Map();
      for (const entry of parsed.entries) {
        if (!isPlainObject(entry)
          || !hasOnlyFields(entry, ["id", "color", "updatedAt"])
          || !isNonEmptyString(entry.id)
          || entries.has(entry.id)
          || normalizeFolderColor(entry.color) !== entry.color
          || !Number.isSafeInteger(entry.updatedAt)
          || entry.updatedAt < 0) {
          throw new TypeError("invalid folder colour ledger entry");
        }
        entries.set(entry.id, { color: entry.color, updatedAt: entry.updatedAt });
      }
      this.entries = entries;
    } catch {
      this.entries.clear();
      try {
        this.persist();
      } catch (error) {
        this.adapters.warn?.(`Better Zen Folders: unable to repair folder colour data: ${error}`);
      }
      if (!this.warnedInvalidLedger) {
        this.warnedInvalidLedger = true;
        this.adapters.warn?.("Better Zen Folders: reset invalid folder colour data");
      }
    }
  }

  folderId(folderOrId) {
    const value = typeof folderOrId === "string"
      ? folderOrId
      : this.adapters.getFolderId?.(folderOrId);
    return isNonEmptyString(value) ? value : null;
  }

  timestamp() {
    const value = this.adapters.now?.() ?? Date.now();
    return Number.isSafeInteger(value) && value >= 0 ? value : Date.now();
  }

  trim() {
    while (this.entries.size > MAX_FOLDER_COLOR_ENTRIES) {
      this.entries.delete(this.entries.keys().next().value);
    }
    for (const id of this.bindings.keys()) if (!this.entries.has(id)) this.bindings.delete(id);
  }

  persistOrRollback(previous, previousBindings = new Map(this.bindings)) {
    const bindingChanged = JSON.stringify([...previousBindings]) !== JSON.stringify([...this.bindings]);
    const wasHandling = this.handlingLedgerChange;
    this.handlingLedgerChange = true;
    const ledgerNext = JSON.stringify({version:FOLDER_COLOR_RECORD_VERSION,
      entries:[...this.entries].map(([id,entry])=>({id,...entry}))});
    const bindingsNext = JSON.stringify({version:1,
      entries:[...this.bindings].map(([id,binding])=>({id,...binding}))});
    let ledgerBefore, bindingsBefore, ledgerAttempted = false, bindingsAttempted = false;
    try {
      ledgerBefore = this.adapters.readLedger?.() ?? '';
      if (bindingChanged) bindingsBefore = this.adapters.readBindings?.() ?? '';
      ledgerAttempted = true;
      this.adapters.writeLedger?.(ledgerNext);
      // A synchronous preference observer may save another folder while this
      // write is notifying. Do not publish stale association snapshots over it.
      if (this.adapters.readLedger && this.adapters.readLedger() !== ledgerNext) {
        throw Error('folder colours changed during the save');
      }
      if (bindingChanged) {
        if (this.adapters.readBindings() !== bindingsBefore) throw Error('preset associations changed during the save');
        bindingsAttempted = true;
        this.adapters.writeBindings(bindingsNext);
      }
      if ((this.adapters.readLedger && this.adapters.readLedger() !== ledgerNext)
        || (bindingChanged && this.adapters.readBindings() !== bindingsNext)) {
        throw Error('folder colours changed during the save');
      }
      return true;
    } catch (error) {
      this.entries = previous;
      this.bindings = previousBindings;
      let uncertain = false;
      // Compensate only bytes still owned by this attempted save. Another
      // window's successful intervening write must never be rolled back.
      if (ledgerAttempted) {
        try {
          const current = this.adapters.readLedger?.();
          if (current === ledgerNext) this.adapters.writeLedger(ledgerBefore);
          else if (current !== ledgerBefore) uncertain = true;
        }
        catch { uncertain = true; this.adapters.warn?.('Better Zen Folders: unable to roll back a partial colour save'); }
      }
      if (bindingsAttempted) {
        try {
          const current = this.adapters.readBindings();
          if (current === bindingsNext) this.adapters.writeBindings(bindingsBefore);
          else if (current !== bindingsBefore) uncertain = true;
        } catch { uncertain = true; this.adapters.warn?.('Better Zen Folders: unable to roll back a partial preset association'); }
      }
      if (uncertain) this.pendingLedgerChange = true;
      this.adapters.warn?.(`Better Zen Folders: unable to save folder colour: ${error}`);
      return false;
    } finally {
      this.handlingLedgerChange = wasHandling;
      if (!wasHandling && this.pendingLedgerChange) this.onLedgerChanged();
    }
  }

  persist() {
    this.adapters.writeLedger?.(JSON.stringify({
      version: FOLDER_COLOR_RECORD_VERSION,
      entries: [...this.entries].map(([id, entry]) => ({ id, ...entry })),
    }));
  }

  project(folder, color) {
    if (!folder || this.adapters.isFolder?.(folder) !== true) return;
    this.adapters.projectColor?.(folder, color);
    this.projectedFolders.add(folder);
    this.projectedColors.set(folder, color);
  }

  clearProjection(folder) {
    if (!folder) return;
    this.adapters.clearProjectedColor?.(folder);
    this.projectedFolders.delete(folder);
    this.projectedColors.delete(folder);
  }
}

export class FolderColorMenuManager {
  constructor(adapters, colorManager) {
    this.adapters = adapters;
    this.colorManager = colorManager;
    this.menu = null;
    this.menuItem = null;
    this.contextFolder = null;
    this.unsubscribeIconPreference = null;
    this.signal = null;
    this.started = false;
    this.destroyed = false;
    this.boundPopupShowing = this.onPopupShowing.bind(this);
    this.boundPopupHidden = this.onPopupHidden.bind(this);
    this.boundCommand = this.onCommand.bind(this);
    this.boundDestroy = this.destroy.bind(this);
  }

  start(signal) {
    if (this.started || this.destroyed || signal?.aborted) return;
    this.menu = this.adapters.menuTarget?.() ?? null;
    this.menuItem = this.adapters.ensureMenuItem?.() ?? null;
    if (!this.menu || !this.menuItem) return;
    this.started = true;
    this.signal = signal ?? null;
    this.adapters.setMenuItemIconMode?.(this.menuItem,
      this.adapters.preferences?.get?.("commandIconMode") ?? "mod");
    this.unsubscribeIconPreference = this.adapters.preferences?.subscribe?.(
      "commandIconMode",
      mode => this.adapters.setMenuItemIconMode?.(this.menuItem, mode),
    ) ?? null;
    this.menu.addEventListener?.("popupshowing", this.boundPopupShowing);
    this.menu.addEventListener?.("popuphidden", this.boundPopupHidden);
    this.menu.addEventListener?.("command", this.boundCommand);
    this.signal?.addEventListener?.("abort", this.boundDestroy, { once: true });
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.started = false;
    this.menu?.removeEventListener?.("popupshowing", this.boundPopupShowing);
    this.menu?.removeEventListener?.("popuphidden", this.boundPopupHidden);
    this.menu?.removeEventListener?.("command", this.boundCommand);
    this.signal?.removeEventListener?.("abort", this.boundDestroy);
    this.signal = null;
    this.contextFolder = null;
    this.unsubscribeIconPreference?.();
    this.unsubscribeIconPreference = null;
    this.adapters.removeOwnedUi?.(this.menuItem);
    this.menuItem = null;
    this.menu = null;
  }

  onPopupShowing(event) {
    if (!this.started || event?.target && event.target !== this.menu) return;
    const folder = this.adapters.getContextFolder?.(event) ?? null;
    this.contextFolder = folder?.isZenFolder === true ? folder : null;
    this.adapters.setMenuItemState?.(this.menuItem, {
      folder: this.contextFolder,
      color: this.contextFolder ? this.colorManager.getColor(this.contextFolder) : null,
    });
  }

  onPopupHidden(event) {
    if (event?.target && event.target !== this.menu) return;
    this.contextFolder = null;
  }

  onCommand(event) {
    if (!this.started || event?.target !== this.menuItem || !this.contextFolder) return;
    event.preventDefault?.();
    event.stopPropagation?.();
    const folder = this.contextFolder;
    const color = this.colorManager.getColor(folder);
    this.adapters.openPicker?.(folder, color, {
      read: () => this.colorManager.getColor(folder),
      readPreset: () => this.colorManager.getPresetIndex(folder),
      applyPreset: index => this.colorManager.setPresetColor(folder, index),
      apply: value => {
        const normalized = normalizeFolderColor(value);
        return normalized === null ? false : this.colorManager.setColor(folder, normalized);
      },
      reset: () => this.colorManager.clearColor(folder),
    });
  }
}

export class MoveToFolderMenuDecorator {
  constructor(adapters, colorManager) {
    this.adapters = adapters;
    this.colorManager = colorManager;
    this.menu = null;
    this.decoratedItems = new Set();
    this.unsubscribe = null;
    this.signal = null;
    this.enabled = true;
    this.started = false;
    this.destroyed = false;
    this.boundPopupShowing = this.onPopupShowing.bind(this);
    this.boundPopupHidden = event => {
      // Each Space's submenu reports here too. Only the whole menu closing ends the decoration.
      if (event.target === this.menu) this.clearAll();
    };
    this.boundDestroy = this.destroy.bind(this);
  }

  start(signal) {
    if (this.started || this.destroyed || signal?.aborted) return;
    this.menu = this.adapters.menuTarget?.() ?? null;
    if (!this.menu) return;
    this.started = true;
    this.signal = signal ?? null;
    this.enabled = this.adapters.preferences?.get?.("decorateMoveToFolderMenu") ?? true;
    this.unsubscribe = this.adapters.preferences?.subscribe?.(
      "decorateMoveToFolderMenu",
      enabled => {
        this.enabled = enabled === true;
        if (!this.enabled) this.clearAll();
      },
    ) ?? null;
    this.menu.addEventListener?.("popupshowing", this.boundPopupShowing);
    this.menu.addEventListener?.("popuphidden", this.boundPopupHidden);
    this.signal?.addEventListener?.("abort", this.boundDestroy, { once: true });
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.started = false;
    this.menu?.removeEventListener?.("popupshowing", this.boundPopupShowing);
    this.menu?.removeEventListener?.("popuphidden", this.boundPopupHidden);
    this.signal?.removeEventListener?.("abort", this.boundDestroy);
    this.signal = null;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.clearAll();
    this.menu = null;
  }

  onPopupShowing(event) {
    if (event.target === this.menu) this.clearAll();
    if (!this.started || !this.enabled) return;
    for (const item of this.adapters.listNativeItems?.() ?? []) {
      // A row has no icon to replace until its own submenu opens.
      if (item.parentElement !== event.target) continue;
      const folder = this.adapters.getItemFolder?.(item) ?? null;
      if (folder?.isZenFolder !== true) continue;
      const customColor = this.colorManager?.getColor?.(folder) ?? null;
      const color = this.adapters.getFolderDisplayColor?.(folder, customColor) ?? customColor;
      try {
        this.adapters.decorateItem?.(item, folder, color);
        this.decoratedItems.add(item);
      } catch (error) {
        try { this.adapters.reportError?.(error); } catch {}
      }
    }
  }

  clearAll() {
    for (const item of this.decoratedItems) {
      try { this.adapters.clearItem?.(item); } catch {}
    }
    this.decoratedItems.clear();
  }
}

export class FolderIconIntegrityManager {
  constructor(adapters) {
    this.adapters = adapters;
    this.eventTarget = null;
    this.observer = null;
    this.signal = null;
    this.started = false;
    this.destroyed = false;
    this.pendingFolderCreateRepairs = new WeakSet();
    this.boundMutations = records => {
      if (isRelevantTabStripMutation(records)) this.reconcileAll();
    };
    this.boundFolderEvent = this.onFolderEvent.bind(this);
    this.boundDestroy = this.destroy.bind(this);
  }

  start(signal) {
    if (this.started || this.destroyed || signal?.aborted) return;
    this.started = true;
    this.signal = signal ?? null;
    this.eventTarget = this.adapters.eventTarget?.() ?? null;
    this.eventTarget?.addEventListener?.("TabGroupCreate", this.boundFolderEvent, true);
    const tabContainer = this.adapters.tabContainer?.() ?? null;
    if (tabContainer) {
      this.observer = this.adapters.createMutationObserver?.(this.boundMutations) ?? null;
      this.observer?.observe?.(tabContainer, { childList: true, subtree: true });
    }
    this.reconcileAll();
    this.signal?.addEventListener?.("abort", this.boundDestroy, { once: true });
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.started = false;
    this.eventTarget?.removeEventListener?.("TabGroupCreate", this.boundFolderEvent, true);
    this.observer?.disconnect?.();
    this.observer = null;
    this.eventTarget = null;
    this.signal?.removeEventListener?.("abort", this.boundDestroy);
    this.signal = null;
  }

  onFolderEvent(event) {
    const folder = event?.target;
    if (
      this.destroyed
      || this.adapters.isFolder?.(folder) !== true
      || this.pendingFolderCreateRepairs.has(folder)
    ) return;
    this.pendingFolderCreateRepairs.add(folder);
    const reconcileAfterNativeSetup = () => {
      this.pendingFolderCreateRepairs.delete(folder);
      if (!this.destroyed) this.reconcileFolder(folder);
    };
    try {
      const schedule = this.adapters.scheduleAfterFolderCreate;
      if (typeof schedule === "function") schedule(reconcileAfterNativeSetup);
      else Promise.resolve().then(reconcileAfterNativeSetup);
    } catch (error) {
      this.pendingFolderCreateRepairs.delete(folder);
      try { this.adapters.reportError?.(error); } catch {}
    }
  }

  reconcileAll() {
    if (!this.started || this.destroyed) return;
    for (const folder of this.adapters.listFolders?.() ?? []) this.reconcileFolder(folder);
  }

  reconcileFolder(folder) {
    if (this.destroyed || this.adapters.isFolder?.(folder) !== true) return false;
    if (this.adapters.hasNativeIcon?.(folder) === true) return false;
    try {
      return this.adapters.repairNativeIcon?.(folder) === true;
    } catch (error) {
      try { this.adapters.reportError?.(error); } catch {}
      return false;
    }
  }
}

export class SubfolderCreationManager {
  constructor(adapters) {
    this.adapters = adapters;
    this.menu = null;
    this.contextFolder = null;
    this.unsubscribe = null;
    this.signal = null;
    this.position = "bottom";
    this.started = false;
    this.destroyed = false;
    this.boundPopupShowing = this.onPopupShowing.bind(this);
    this.boundPopupHidden = this.onPopupHidden.bind(this);
    this.boundCommand = this.onCommand.bind(this);
    this.boundDestroy = this.destroy.bind(this);
  }

  start(signal) {
    if (this.started || this.destroyed || signal?.aborted) return;
    this.menu = this.adapters.menuTarget?.() ?? null;
    if (!this.menu) return;
    this.started = true;
    this.signal = signal ?? null;
    this.position = this.adapters.preferences?.get?.("subfolderPosition") === "top"
      ? "top"
      : "bottom";
    this.unsubscribe = this.adapters.preferences?.subscribe?.(
      "subfolderPosition",
      position => { this.position = position === "top" ? "top" : "bottom"; },
    ) ?? null;
    this.menu.addEventListener?.("popupshowing", this.boundPopupShowing);
    this.menu.addEventListener?.("popuphidden", this.boundPopupHidden);
    this.menu.addEventListener?.("command", this.boundCommand, { capture: true });
    this.signal?.addEventListener?.("abort", this.boundDestroy, { once: true });
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.started = false;
    this.menu?.removeEventListener?.("popupshowing", this.boundPopupShowing);
    this.menu?.removeEventListener?.("popuphidden", this.boundPopupHidden);
    this.menu?.removeEventListener?.("command", this.boundCommand, { capture: true });
    this.signal?.removeEventListener?.("abort", this.boundDestroy);
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.contextFolder = null;
    this.signal = null;
    this.menu = null;
  }

  onPopupShowing(event) {
    if (!this.started || event?.target && event.target !== this.menu) return;
    const folder = this.adapters.getContextFolder?.(event) ?? null;
    this.contextFolder = folder?.isZenFolder === true ? folder : null;
  }

  onPopupHidden(event) {
    if (event?.target && event.target !== this.menu) return;
    this.contextFolder = null;
  }

  onCommand(event) {
    if (
      !this.started
      || !this.contextFolder
      || this.adapters.isCreateCommand?.(event) !== true
    ) return;
    event.preventDefault?.();
    event.stopPropagation?.();
    const parent = this.contextFolder;
    try {
      this.adapters.createSubfolder?.(parent, this.position);
    } catch (error) {
      try { this.adapters.reportError?.(error); } catch {}
    }
  }
}

export class FolderDoubleClickRenameManager {
  constructor(adapters) {
    this.adapters = adapters;
    this.eventTarget = null;
    this.renameEventTarget = null;
    this.pendingClick = null;
    this.unsubscribe = null;
    this.unsubscribeDelay = null;
    this.clickDelayMs = FOLDER_DOUBLE_CLICK_DELAY_MS;
    this.signal = null;
    this.enabled = true;
    this.started = false;
    this.destroyed = false;
    this.boundClick = this.onClick.bind(this);
    this.boundDoubleClick = this.onDoubleClick.bind(this);
    this.boundPointerDown = this.onPointerDown.bind(this);
    this.boundRenameExit = this.onRenameExit.bind(this);
    this.boundDestroy = this.destroy.bind(this);
  }

  start(signal) {
    if (this.started || this.destroyed || signal?.aborted) return;
    this.eventTarget = this.adapters.eventTarget?.() ?? null;
    if (!this.eventTarget) return;
    this.started = true;
    this.signal = signal ?? null;
    this.enabled = this.adapters.preferences?.get?.("doubleClickRename") ?? true;
    this.clickDelayMs = this.adapters.preferences?.get?.("folderTitleClickDelayMs") ?? FOLDER_DOUBLE_CLICK_DELAY_MS;
    this.unsubscribeDelay = this.adapters.preferences?.subscribe?.("folderTitleClickDelayMs", value => {
      this.commitPendingClick();
      this.clickDelayMs = value;
    }) ?? null;
    this.unsubscribe = this.adapters.preferences?.subscribe?.(
      "doubleClickRename",
      enabled => {
        if (this.enabled && enabled !== true) this.commitPendingClick();
        this.enabled = enabled === true;
      },
    ) ?? null;
    this.eventTarget.addEventListener?.("click", this.boundClick, { capture: true });
    this.eventTarget.addEventListener?.("dblclick", this.boundDoubleClick, { capture: true });
    this.renameEventTarget = this.adapters.renameEventTarget?.() ?? this.eventTarget;
    this.renameEventTarget.addEventListener?.("pointerdown", this.boundPointerDown, { capture: true });
    for (const type of ["keydown", "blur", "compositionstart", "compositionend"]) {
      this.renameEventTarget.addEventListener?.(type, this.boundRenameExit, { capture: true });
    }
    this.signal?.addEventListener?.("abort", this.boundDestroy, { once: true });
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.started = false;
    this.eventTarget?.removeEventListener?.("click", this.boundClick, { capture: true });
    this.eventTarget?.removeEventListener?.("dblclick", this.boundDoubleClick, { capture: true });
    this.renameEventTarget?.removeEventListener?.("pointerdown", this.boundPointerDown, { capture: true });
    for (const type of ["keydown", "blur", "compositionstart", "compositionend"]) {
      this.renameEventTarget?.removeEventListener?.(type, this.boundRenameExit, { capture: true });
    }
    this.adapters.clearRenameState?.();
    this.renameEventTarget = null;
    this.signal?.removeEventListener?.("abort", this.boundDestroy);
    this.cancelPendingClick();
    this.signal = null;
    this.unsubscribeDelay?.();
    this.unsubscribeDelay = null;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.eventTarget = null;
  }

  blockNativeToggle(event) {
    event.preventDefault?.();
    event.stopPropagation?.();
  }

  onPointerDown(event) {
    if (!this.started) return;
    try {
      this.adapters.commitActiveRenameOnOutsidePointer?.(event);
    } catch (error) {
      try { this.adapters.reportError?.(error); } catch {}
    }
  }

  onRenameExit(event) {
    if (!this.started) return;
    try {
      this.adapters.handleRenameExit?.(event);
    } catch (error) {
      try { this.adapters.reportError?.(error); } catch {}
    }
  }

  onClick(event) {
    if (!this.started || !this.enabled || event?.button !== 0) return;
    const folder = this.adapters.getLabelFolder?.(event) ?? null;
    if (folder?.isZenFolder !== true) return;
    if (event.detail > 1) {
      if (this.pendingClick?.folder === folder) this.cancelPendingClick();
      this.blockNativeToggle(event);
      return;
    }
    if (event.detail !== 1) return;
    if (this.clickDelayMs === 0) return;
    if (this.pendingClick) this.commitPendingClick();
    this.blockNativeToggle(event);
    const pending = { folder, timer: null };
    this.pendingClick = pending;
    pending.timer = this.adapters.setTimeout?.(() => {
      if (this.pendingClick !== pending || this.destroyed) return;
      this.pendingClick = null;
      try {
        this.adapters.toggleFolder?.(folder);
      } catch (error) {
        try { this.adapters.reportError?.(error); } catch {}
      }
    }, this.clickDelayMs) ?? null;
    if (pending.timer === null) this.commitPendingClick();
  }

  cancelPendingClick() {
    const pending = this.pendingClick;
    this.pendingClick = null;
    if (pending?.timer !== null && pending?.timer !== undefined) {
      this.adapters.clearTimeout?.(pending.timer);
    }
  }

  commitPendingClick() {
    const pending = this.pendingClick;
    if (!pending) return;
    this.cancelPendingClick();
    try {
      this.adapters.toggleFolder?.(pending.folder);
    } catch (error) {
      try { this.adapters.reportError?.(error); } catch {}
    }
  }

  onDoubleClick(event) {
    if (!this.started || !this.enabled || event?.button !== 0) return;
    const folder = this.adapters.getLabelFolder?.(event) ?? null;
    if (folder?.isZenFolder !== true) return;
    if (this.pendingClick?.folder === folder) this.cancelPendingClick();
    else if (this.pendingClick) this.commitPendingClick();
    this.blockNativeToggle(event);
    try {
      this.adapters.renameFolder?.(folder);
    } catch (error) {
      try { this.adapters.reportError?.(error); } catch {}
    }
  }
}

const RECORD_VERSION = 1;
const FOLDER_FIELDS = [
  "id", "parentId", "slot", "previousId", "nextId", "workspaceId", "name", "iconUrl",
  "collapsed", "saved", "type", "color", "live", "dismissed", "sticky",
];
const PLACEMENT_FIELDS = ["folderId", "slot", "previousId", "nextId"];
const LIVE_FIELDS = ["providerType", "serializedState"];
const SERIALIZED_LIVE_FIELDS = ["state"];
const COMMON_LIVE_STATE_FIELDS = ["interval", "lastFetched", "options", "lastErrorId"];
const RSS_LIVE_STATE_FIELDS = [...COMMON_LIVE_STATE_FIELDS, "url", "maxItems", "timeRange"];
const GITHUB_LIVE_STATE_FIELDS = [
  ...COMMON_LIVE_STATE_FIELDS, "type", "url", "repos", "isJsonApi",
];
const GITHUB_OPTION_FIELDS = [
  "authorMe", "assignedMe", "reviewRequested", "includeDrafts", "repoExcludes",
];
const RSS_ITEM_LIMITS = new Set([5, 10, 25, 50]);
const RSS_TIME_RANGES = new Set([
  0,
  60 * 60 * 1000,
  6 * 60 * 60 * 1000,
  12 * 60 * 60 * 1000,
  24 * 60 * 60 * 1000,
  3 * 24 * 60 * 60 * 1000,
]);
const PRESENTATION_FIELDS = ["label", "iconUrl", "muted"];
const LIVE_TAB_FIELDS = ["itemId", "label"];
const SPLIT_FIELDS = ["id", "itemSlot"];
const RECORD_FIELDS = ["version", "placement", "folders", "presentation", "liveTab", "split", "urlPin", "sticky"];

function isPlainObject(value) {
  return value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype;
}

function ownDataDescriptors(value) {
  const entries = Reflect.ownKeys(value).map(key => ({
    key,
    descriptor: Object.getOwnPropertyDescriptor(value, key),
  }));
  return entries.some(({ key, descriptor }) =>
    typeof key !== "string" || !descriptor || !("value" in descriptor)
  ) ? null : entries;
}

function isArrayIndex(key, length) {
  if (key === "" || !/^(?:0|[1-9]\d*)$/.test(key)) return false;
  const index = Number(key);
  return Number.isSafeInteger(index) && index >= 0 && index < length && String(index) === key;
}

function isSafeData(value, seen = new Set()) {
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value !== "object" || seen.has(value)) return false;
  seen.add(value);
  const entries = ownDataDescriptors(value);
  if (!entries) return false;
  if (Array.isArray(value)) {
    const lengthDescriptor = entries.find(entry => entry.key === "length")?.descriptor;
    const length = lengthDescriptor?.value;
    if (!lengthDescriptor || lengthDescriptor.enumerable || !Number.isSafeInteger(length) || length < 0) {
      return false;
    }
    const indices = entries.filter(entry => entry.key !== "length");
    if (indices.length !== length || indices.some(({ key, descriptor }) =>
      !descriptor.enumerable || !isArrayIndex(key, length)
    )) return false;
    return indices.every(({ descriptor }) => isSafeData(descriptor.value, seen));
  }
  if (!isPlainObject(value) || entries.some(({ descriptor }) => !descriptor.enumerable)) return false;
  return entries.every(({ descriptor }) => isSafeData(descriptor.value, seen));
}

function hasOnlyFields(value, allowed) {
  return Object.keys(value).every(key => allowed.includes(key));
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.length > 0;
}

function isNullableId(value) {
  return value === null || isNonEmptyString(value);
}

function isSlot(value) {
  return Number.isInteger(value) && value >= 0;
}

function deepFreezeClone(value) {
  if (Array.isArray(value)) return Object.freeze(value.map(deepFreezeClone));
  if (isPlainObject(value)) {
    const clone = {};
    for (const [key, item] of Object.entries(value)) clone[key] = deepFreezeClone(item);
    return Object.freeze(clone);
  }
  return value;
}

function structurallyEqualData(left, right) {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left)
      && Array.isArray(right)
      && left.length === right.length
      && left.every((value, index) => structurallyEqualData(value, right[index]));
  }
  if (!isPlainObject(left) || !isPlainObject(right)) return false;
  const leftKeys = Object.keys(left).sort();
  const rightKeys = Object.keys(right).sort();
  return leftKeys.length === rightKeys.length
    && leftKeys.every((key, index) => key === rightKeys[index]
      && structurallyEqualData(left[key], right[key]));
}

function structurallyEqualSerializedState(left, right) {
  if (left === right) return true;
  try {
    const leftData = JSON.parse(left);
    const rightData = JSON.parse(right);
    return isSafeData(leftData)
      && isSafeData(rightData)
      && structurallyEqualData(leftData, rightData);
  } catch {
    return false;
  }
}

function structurallyEqualLiveState(left, right) {
  if (!isPlainObject(left) || !isPlainObject(right)) return false;
  return LIVE_FIELDS.every(field => {
    const leftHasField = Object.hasOwn(left, field);
    const rightHasField = Object.hasOwn(right, field);
    if (leftHasField !== rightHasField) return false;
    if (!leftHasField) return true;
    return field === "serializedState"
      ? structurallyEqualSerializedState(left[field], right[field])
      : structurallyEqualData(left[field], right[field]);
  });
}

function structurallyEqualFolderSnapshot(left, right) {
  return FOLDER_FIELDS.every(field => {
    const leftHasField = Object.hasOwn(left, field);
    const rightHasField = Object.hasOwn(right, field);
    if (leftHasField !== rightHasField) return false;
    if (!leftHasField) return true;
    return field === "live"
      ? structurallyEqualLiveState(left[field], right[field])
      : structurallyEqualData(left[field], right[field]);
  });
}

// Fields that say *which* folder this is and where it lives. Two snapshots of
// one id that differ here can't be reconciled safely.
const FOLDER_IDENTITY_FIELDS = ["id", "parentId", "workspaceId", "type", "live", "dismissed"];

function sameFolderIdentity(left, right) {
  if (left.type === "live" || right.type === "live") return structurallyEqualFolderSnapshot(left, right);
  return FOLDER_IDENTITY_FIELDS.every(field => {
    const leftHasField = Object.hasOwn(left, field);
    if (leftHasField !== Object.hasOwn(right, field)) return false;
    return !leftHasField || structurallyEqualData(left[field], right[field]);
  });
}

/**
 * One snapshot per folder id for a restored group. Notes taken at different
 * moments can disagree about a folder's name, colour, icon, Sticky, collapsed
 * state or place: a tab that asked "Leave page?" is saved after the others,
 * from an older copy of its note. The notes carry no timestamp, so the
 * snapshot held by the most tabs wins, and a tie goes to the tab Firefox saved
 * first (late-saved tabs come last). Each tab keeps its own folder path; only
 * folder metadata is shared. Identity conflicts (parent, Space, type) and any
 * conflict on a live folder still refuse, leaving the native group as it is.
 * Returns the chosen snapshots and rewrites each entry's record to use them.
 */
export function canonicalizeFolderSnapshotsById(entries) {
  const variantsById = new Map();
  entries.forEach(({ record }, index) => {
    for (const snapshot of record.folders) {
      let variants = variantsById.get(snapshot.id);
      if (!variants) variantsById.set(snapshot.id, variants = []);
      const variant = variants.find(item => structurallyEqualFolderSnapshot(item.snapshot, snapshot));
      if (variant) variant.count++;
      else variants.push({ snapshot, count: 1, first: index });
    }
  });
  const canonicalById = new Map();
  let changed = false;
  for (const [id, variants] of variantsById) {
    if (variants.length > 1) {
      if (variants.some(item => !sameFolderIdentity(item.snapshot, variants[0].snapshot))) {
        throw new Error(`conflicting restored folder snapshots: ${id}`);
      }
      changed = true;
    }
    const chosen = variants.reduce((best, item) =>
      item.count > best.count || (item.count === best.count && item.first < best.first) ? item : best);
    canonicalById.set(id, chosen.snapshot);
  }
  if (changed) {
    for (const entry of entries) {
      entry.record = {
        ...entry.record,
        folders: entry.record.folders.map(snapshot => canonicalById.get(snapshot.id)),
      };
    }
  }
  return canonicalById;
}

function serializedStateValidator(registered) {
  if (typeof registered === "function") return registered;
  if (registered === null || typeof registered !== "object") return null;
  const descriptor = Object.getOwnPropertyDescriptor(registered, "validateSerializedState");
  return descriptor && "value" in descriptor && typeof descriptor.value === "function"
    ? descriptor.value
    : null;
}

function providerValidator(providerValidators, providerType) {
  if (providerValidators instanceof Map) {
    return providerValidators.has(providerType)
      ? serializedStateValidator(providerValidators.get(providerType))
      : null;
  }
  if (providerValidators === null || typeof providerValidators !== "object") return null;
  const descriptor = Object.getOwnPropertyDescriptor(providerValidators, providerType);
  return descriptor && "value" in descriptor ? serializedStateValidator(descriptor.value) : null;
}

function isStructurallyValidLiveState(value) {
  if (!isPlainObject(value) || !hasOnlyFields(value, LIVE_FIELDS)) return false;
  if (!isNonEmptyString(value.providerType) || typeof value.serializedState !== "string") return false;
  return true;
}

function isValidLiveProvider(value, providerValidators) {
  const validate = providerValidator(providerValidators, value.providerType);
  if (typeof validate !== "function") return false;
  try {
    return validate(value.serializedState) === true;
  } catch {
    return false;
  }
}

function parseSerializedLiveData(value) {
  if (typeof value !== "string") return null;
  let parsed;
  try {
    parsed = JSON.parse(value);
  } catch {
    return null;
  }
  if (!isSafeData(parsed) || !isPlainObject(parsed) || !hasOnlyFields(parsed, SERIALIZED_LIVE_FIELDS)) {
    return null;
  }
  if (!isPlainObject(parsed.state)) return null;
  return parsed;
}

function hasRequiredFields(value, required) {
  return required.every(field => Object.hasOwn(value, field));
}

function isUniqueStringArray(value) {
  return Array.isArray(value) && new Set(value).size === value.length
    && value.every(isNonEmptyString);
}

function isValidHttpUrl(value) {
  if (!isNonEmptyString(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function hasValidCommonLiveState(state, allowedFields, allowedErrors) {
  if (!hasOnlyFields(state, allowedFields)
    || !hasRequiredFields(state, ["interval", "lastFetched", "options"])
    || !Number.isSafeInteger(state.interval) || state.interval <= 0
    || !Number.isSafeInteger(state.lastFetched) || state.lastFetched < 0
    || !isPlainObject(state.options)) return false;
  return !Object.hasOwn(state, "lastErrorId")
    || state.lastErrorId === null
    || allowedErrors.includes(state.lastErrorId);
}

function validateRssLiveData(serializedState) {
  const data = parseSerializedLiveData(serializedState);
  if (!data || !hasValidCommonLiveState(
    data.state,
    RSS_LIVE_STATE_FIELDS,
    ["zen-live-folder-failed-fetch"],
  )) return null;
  const { state } = data;
  if (!hasRequiredFields(state, ["url", "maxItems", "timeRange"])
    || !isValidHttpUrl(state.url)
    || !RSS_ITEM_LIMITS.has(state.maxItems)
    || !RSS_TIME_RANGES.has(state.timeRange)
    || Object.keys(state.options).length !== 0) return null;
  return data;
}

function validateGithubLiveData(serializedState) {
  const data = parseSerializedLiveData(serializedState);
  if (!data || !hasValidCommonLiveState(
    data.state,
    GITHUB_LIVE_STATE_FIELDS,
    [
      "zen-live-folder-failed-fetch",
      "zen-live-folder-github-no-filter",
      "zen-live-folder-github-no-auth",
    ],
  )) return null;
  const { state } = data;
  if (!hasRequiredFields(state, ["type", "url", "repos"])
    || (state.type !== "issues" && state.type !== "pull-requests")
    || state.url !== (state.type === "pull-requests"
      ? "https://github.com/pulls"
      : "https://github.com/issues/assigned")
    || !isUniqueStringArray(state.repos)
    || (Object.hasOwn(state, "isJsonApi") && typeof state.isJsonApi !== "boolean")
    || !hasOnlyFields(state.options, GITHUB_OPTION_FIELDS)
    || !hasRequiredFields(state.options, ["repoExcludes"])
    || !isUniqueStringArray(state.options.repoExcludes)) return null;
  return GITHUB_OPTION_FIELDS.filter(field => field !== "repoExcludes")
    .every(field => !Object.hasOwn(state.options, field) || typeof state.options[field] === "boolean")
    ? data
    : null;
}

function trustedBrowserLiveData(providerType, serializedState) {
  switch (providerType) {
    case "rss": return validateRssLiveData(serializedState);
    case "github": return validateGithubLiveData(serializedState);
    default: return null;
  }
}

function trustedBrowserProviderValidator(providerType) {
  if (providerType !== "rss" && providerType !== "github") return null;
  return serializedState => trustedBrowserLiveData(providerType, serializedState) !== null;
}

function isValidDismissedState(value, folderId) {
  if (typeof value === "boolean") return true;
  if (!Array.isArray(value) || new Set(value).size !== value.length) return false;
  const prefix = `${folderId}:`;
  return value.every(itemId => isNonEmptyString(itemId) && itemId.startsWith(prefix)
    && itemId.length > prefix.length);
}

function isValidPlacement(value) {
  return isPlainObject(value)
    && hasOnlyFields(value, PLACEMENT_FIELDS)
    && isNonEmptyString(value.folderId)
    && isSlot(value.slot)
    && isNullableId(value.previousId)
    && isNullableId(value.nextId);
}

function isValidPresentation(value) {
  return isPlainObject(value)
    && hasOnlyFields(value, PRESENTATION_FIELDS)
    && typeof value.label === "string"
    && (value.iconUrl === null || typeof value.iconUrl === "string")
    && typeof value.muted === "boolean";
}

function isValidLiveTabState(value, folderId) {
  const prefix = `${folderId}:`;
  return isPlainObject(value)
    && hasOnlyFields(value, LIVE_TAB_FIELDS)
    && isNonEmptyString(value.itemId)
    && value.itemId.startsWith(prefix)
    && value.itemId.length > prefix.length
    && (value.label === null || typeof value.label === "string");
}

function isValidSplit(value) {
  return isPlainObject(value)
    && hasOnlyFields(value, SPLIT_FIELDS)
    && isNonEmptyString(value.id)
    && isSlot(value.itemSlot);
}

export function isValidUrlPinRecovery(value) {
  if (!isPlainObject(value) || !hasOnlyFields(value, ["explicit", "baseline"])
      || typeof value.explicit !== "boolean") return false;
  if (!value.explicit) return value.baseline === null;
  const baseline = value.baseline;
  return isPlainObject(baseline) && hasOnlyFields(baseline, ["entry", "image"])
    && isPlainObject(baseline.entry) && hasOnlyFields(baseline.entry, ["url", "title"])
    && isNonEmptyString(baseline.entry.url)
    && (baseline.entry.title === undefined || typeof baseline.entry.title === "string")
    && (baseline.image === undefined || baseline.image === null || typeof baseline.image === "string");
}

function applyRestoredUrlPin(state, adapters) {
  if (state.record?.urlPin) {
    if (typeof adapters.applyUrlPinRecovery !== "function") throw new Error("URL pin recovery adapter unavailable");
    state.urlPinRollback = adapters.applyUrlPinRecovery(state.tab, state.record.urlPin);
    if (typeof state.urlPinRollback !== "function") throw new Error("URL pin recovery rollback unavailable");
  }
  if (typeof state.record?.sticky === 'boolean') {
    if (typeof adapters.applyStickyRecovery !== 'function') throw new Error('Sticky recovery adapter unavailable');
    state.stickyRollback = adapters.applyStickyRecovery(state.tab,state.record.sticky);
    if (typeof state.stickyRollback !== 'function') throw new Error('Sticky recovery rollback unavailable');
  }
}

function isStructurallyValidFolderSnapshot(value) {
  if (!isPlainObject(value) || !hasOnlyFields(value, FOLDER_FIELDS)) return false;
  if (!isNonEmptyString(value.id) || !isNullableId(value.parentId) || !isSlot(value.slot)) return false;
  if (!isNullableId(value.previousId) || !isNullableId(value.nextId)) return false;
  if (!isNonEmptyString(value.workspaceId) || typeof value.name !== "string") return false;
  if (value.iconUrl !== null && typeof value.iconUrl !== "string") return false;
  if ("color" in value && normalizeFolderColor(value.color) !== value.color) return false;
  if ("sticky" in value && typeof value.sticky !== "boolean") return false;
  if (typeof value.collapsed !== "boolean" || typeof value.saved !== "boolean") return false;
  if (value.type !== "regular" && value.type !== "live") return false;
  if (value.type === "regular") return !("live" in value) && !("dismissed" in value);
  if ("dismissed" in value && !isValidDismissedState(value.dismissed, value.id)) return false;
  return "live" in value && isStructurallyValidLiveState(value.live);
}

function parseRestoreRecord(raw) {
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return raw;
}

/**
 * Validates only the versioned data owned by this mod and returns no mutable
 * reference to the supplied value. Provider validators are registered by the
 * caller, so unrecognised live-folder state never reaches restore code.
 */
function structurallyValidRestoreRecord(raw, maxDepth) {
  if (!isSlot(maxDepth) || maxDepth === 0) return null;
  const value = parseRestoreRecord(raw);
  if (!isSafeData(value) || !isPlainObject(value) || !hasOnlyFields(value, RECORD_FIELDS)) return null;
  if (value.version !== RECORD_VERSION || !isValidPlacement(value.placement)) return null;
  if (!Array.isArray(value.folders) || value.folders.length < 1 || value.folders.length > maxDepth) return null;
  if ("presentation" in value && !isValidPresentation(value.presentation)) return null;
  if ("split" in value && !isValidSplit(value.split)) return null;
  if ("urlPin" in value && !isValidUrlPinRecovery(value.urlPin)) return null;
  if ("sticky" in value && typeof value.sticky !== 'boolean') return null;
  if (!value.folders.every(isStructurallyValidFolderSnapshot)) return null;
  if (value.placement.folderId !== value.folders.at(-1).id) return null;
  if (!value.folders.every((folder, index) =>
    folder.parentId === (index === 0 ? null : value.folders[index - 1].id)
  )) return null;
  if (new Set(value.folders.map(folder => folder.id)).size !== value.folders.length) return null;
  const leaf = value.folders.at(-1);
  if (leaf.type === "live") {
    if (!("presentation" in value) || !isValidLiveTabState(value.liveTab, leaf.id)) return null;
  } else if ("presentation" in value || "liveTab" in value) {
    return null;
  }
  return value;
}

export function validateRestoreRecord(raw, {
  maxDepth = DEFAULT_MAX_FOLDER_DEPTH,
  providerValidators = {},
  deferProviderValidation = false,
} = {}) {
  const value = structurallyValidRestoreRecord(raw, maxDepth);
  if (!value) return null;
  if (!deferProviderValidation && !value.folders.filter(folder => folder.type === "live").every(folder =>
    isValidLiveProvider(folder.live, providerValidators)
  )) return null;
  return deepFreezeClone(value);
}

function isEmptyDirectItem(item) {
  return item?.zenEmptyTab === true
    || item?.hasAttribute?.("zen-empty-tab") === true
    || item?.getAttribute?.("zen-empty-tab") === "true";
}

/**
 * Chooses a direct visual insertion point. The ordinal is authoritative;
 * neighbour IDs are persisted for later diagnostics only.
 */
export function resolveDirectInsertion(items, placement) {
  if (!Array.isArray(items) || !isSlot(placement?.slot)) return null;
  const visible = items.filter(item => !isEmptyDirectItem(item));
  return visible[Math.min(placement.slot, visible.length)] ?? null;
}

function visibleDirectItems(items, adapters) {
  return items.filter(item => !(adapters.isEmptyTab?.(item) ?? isEmptyDirectItem(item)));
}

function directPlacement(item, container, adapters, folderOrders = null) {
  const directItem = adapters.getDirectItem?.(item) ?? item;
  let order = folderOrders?.get(container);
  if (!order) {
    const visible = visibleDirectItems(adapters.getDirectItems(container, directItem) ?? [], adapters);
    order = { visible };
    if (folderOrders) {
      order.slots = new Map(visible.map((child, slot) => [child, slot]));
      folderOrders.set(container, order);
    }
  }
  const { visible, slots } = order;
  const slot = slots ? slots.get(directItem) ?? -1 : visible.indexOf(directItem);
  if (slot < 0) throw new TypeError("restore item is not a direct visible item");
  return {
    slot,
    previousId: slot === 0 ? null : adapters.getStableId(visible[slot - 1]),
    nextId: slot === visible.length - 1 ? null : adapters.getStableId(visible[slot + 1]),
  };
}

function isRestorableFolderTab(tab, adapters) {
  if (adapters.isSupportedTab?.(tab) !== true) return false;
  if (adapters.isEssential?.(tab) === true || adapters.isEmptyTab?.(tab) === true) return false;
  const folder = adapters.getTabFolder?.(tab);
  if (!folder || adapters.isSupportedFolder?.(folder) !== true) return false;
  const directItem = adapters.getDirectItem?.(tab) ?? tab;
  return directItem === tab || adapters.isSupportedSplitWrapper?.(directItem) === true;
}

function alwaysCloseFolderTabs(adapters) {
  return adapters.preferences?.get?.("folderTabClose") === "close";
}

function isClosableFolderTab(tab, adapters) {
  if (adapters.isSupportedTab?.(tab) !== true) return false;
  if (adapters.isEssential?.(tab) === true || adapters.isEmptyTab?.(tab) === true) return false;
  return adapters.getTabFolder?.(tab)?.isZenFolder === true;
}

const OWNED_BUTTON_SELECTOR = '[data-better-zen-folders-owned="true"]';
const FOLDER_HEADER_CONTROL_SELECTORS = [
  OWNED_BUTTON_SELECTOR,
  ".tab-reset-button",
  ".tab-group-overflow-count-container",
];

function folderHeaderTargetIsControl(event) {
  const path = event.composedPath?.();
  const targets = Array.isArray(path) && path.length > 0 ? path : [event.target];
  return targets.some(target => FOLDER_HEADER_CONTROL_SELECTORS.some(selector =>
    target?.matches?.(selector)
  ));
}

function folderFromDirectHeaderTarget(event) {
  if (folderHeaderTargetIsControl(event)) return null;
  const row = event.target?.closest?.(".tab-group-label-container") ?? null;
  const folder = row?.parentElement ?? null;
  return folder?.isZenFolder === true && folder.labelElement?.parentElement === row
    ? folder
    : null;
}

function buildFolderSnapshot(folder, parent, adapters) {
  const data = adapters.getFolderData(folder);
  const placement = directPlacement(folder, parent, adapters);
  const color = adapters.getFolderColor?.(folder) ?? null;
  const snapshot = {
    id: data.id,
    parentId: parent ? adapters.getFolderData(parent).id : null,
    ...placement,
    workspaceId: data.workspaceId,
    name: data.name,
    iconUrl: data.iconUrl,
    collapsed: data.collapsed,
    saved: data.saved,
    type: data.type,
  };
  if (color !== null) snapshot.color = color;
  if (adapters.getFolderSticky?.(folder) === true) snapshot.sticky = true;
  if (data.type === "live") {
    const dismissed = adapters.getDismissed?.(folder);
    if (dismissed !== undefined) snapshot.dismissed = dismissed;
    snapshot.live = adapters.getLiveFolderState?.(folder);
  }
  return snapshot;
}

/**
 * Captures only serialisable restoration evidence. It has no browser-global
 * dependency; callers supply folder and provider adapters for their window.
 */
export function buildRestoreRecord(tab, adapters, {
  deferProviderValidation = false,
  folderSnapshots = null,
  folderOrders = null,
} = {}) {
  const leaf = adapters.getTabFolder?.(tab);
  if (!leaf) throw new TypeError("tab has no folder for restoration");
  const ancestors = adapters.getFolderAncestors?.(leaf) ?? [];
  const folders = [...ancestors].reverse().concat(leaf);
  const snapshots = folders.map((folder, index) => {
    const cached = folderSnapshots?.get(folder);
    if (cached) return cached;
    const snapshot = buildFolderSnapshot(folder, index === 0 ? null : folders[index - 1], adapters);
    folderSnapshots?.set(folder, snapshot);
    return snapshot;
  });
  const placement = {
    folderId: snapshots.at(-1).id,
    ...directPlacement(tab, leaf, adapters, folderOrders),
  };
  const record = { version: RECORD_VERSION, placement, folders: snapshots };
  const sticky = adapters.getTabSticky?.(tab);
  if (typeof sticky === 'boolean') record.sticky = sticky;
  const urlPin = adapters.getUrlPinRecovery?.(tab);
  if (urlPin !== undefined && urlPin !== null) record.urlPin = urlPin;
  if (snapshots.at(-1).type === "live") {
    const presentation = adapters.getTabPresentation?.(tab);
    if (presentation !== undefined && presentation !== null) record.presentation = presentation;
    const liveTab = adapters.getLiveTabState?.(tab);
    if (liveTab !== undefined && liveTab !== null) record.liveTab = liveTab;
  }
  const split = adapters.getSplit?.(tab);
  if (split !== undefined && split !== null) record.split = split;
  const validationOptions = {
    maxDepth: adapters.getMaxFolderDepth?.()
      ?? adapters.maxFolderDepth
      ?? DEFAULT_MAX_FOLDER_DEPTH,
    deferProviderValidation,
  };
  if (!deferProviderValidation) validationOptions.providerValidators = adapters.providerValidators;
  const validated = validateRestoreRecord(record, validationOptions);
  if (!validated) throw new TypeError("invalid restore record from adapters");
  return validated;
}

function nextAvailableFolderId(adapters) {
  const attempted = new Set();
  while (true) {
    const id = adapters.newFolderId();
    if (!isNonEmptyString(id) || attempted.has(id)) {
      throw new Error("unable to allocate a collision-safe Zen folder ID");
    }
    attempted.add(id);
    if (adapters.isIdFree(id) === true) return id;
  }
}

function createdFolderHasUserContent(folder, adapters) {
  const items = adapters.getDirectItems?.(folder, folder) ?? folder?.allItems ?? [];
  return Array.from(items).some(item =>
    !(adapters.isEmptyTab?.(item) ?? isEmptyDirectItem(item))
  );
}

async function rollbackCreatedFolders(created, adapters) {
  const failures = [];
  for (const folder of [...created].reverse()) {
    if (createdFolderHasUserContent(folder, adapters)) continue;
    try {
      if (typeof adapters.rollbackCreatedFolder === "function") {
        await adapters.rollbackCreatedFolder(folder);
      } else {
        await folder.delete();
      }
    } catch (cause) {
      failures.push(new Error(`failed to roll back created folder ${folder.id}`, { cause }));
    }
  }
  if (failures.length) {
    throw new AggregateError(
      failures,
      `failed to roll back ${failures.length} transaction-created folder(s)`,
    );
  }
}

function combineRestoreAndRollbackError(restoreError, rollbackError) {
  return new AggregateError(
    [restoreError, rollbackError],
    "Better Zen Folders restore failed and rollback was incomplete",
  );
}

const RESTORE_TAB_CANCELLED = Symbol("Better Zen Folders tab restore cancelled");

function throwIfRestoreTabCancelled(isCancelled) {
  if (isCancelled()) throw RESTORE_TAB_CANCELLED;
}

async function rollbackRestoredTabMutations(journal, adapters) {
  const failures = [];
  const tabStates = journal.tabStates ?? [journal];
  const attempt = async (label, callback) => {
    try {
      await callback();
    } catch (cause) {
      failures.push(new Error(`failed to roll back restored tab ${label}`, { cause }));
    }
  };

  for (const state of [...tabStates].reverse()) {
    if (!state.restoreValueWritten) continue;
    await attempt("metadata", () => adapters.sessionStore.setCustomTabValue(
      state.tab,
      RESTORE_KEY,
      state.originalRestoreValue,
    ));
  }
  if (journal.selectionChanged) {
    await attempt("selection", () => {
      if (typeof adapters.restoreSelectedTab !== "function") {
        throw new Error("selected-tab rollback adapter is unavailable");
      }
      adapters.restoreSelectedTab(journal.originalSelectedTab);
    });
  }
  for (const state of [...tabStates].reverse()) {
    if (!state.liveTabStateChanged) continue;
    await attempt("live identity before placement", () => {
      if (typeof adapters.restoreLiveTabState !== "function") {
        throw new Error("live-tab identity rollback adapter is unavailable");
      }
      adapters.restoreLiveTabState(state.tab, null);
    });
  }
  if (journal.directItemMoved) {
    await attempt("placement", () => {
      if (typeof adapters.restoreDirectItemPlacement !== "function") {
        throw new Error("direct-item placement rollback adapter is unavailable");
      }
      adapters.restoreDirectItemPlacement(journal.directItem, journal.originalPlacement);
      adapters.invalidateTabCaches();
    });
  }
  for (const state of [...tabStates].reverse()) {
    if (!state.liveTabStateChanged) continue;
    await attempt("live identity", () => {
      if (typeof adapters.restoreLiveTabState !== "function") {
        throw new Error("live-tab identity rollback adapter is unavailable");
      }
      adapters.restoreLiveTabState(state.tab, state.originalLiveTabState);
    });
  }
  for (const state of [...tabStates].reverse()) {
    if (!state.presentationChanged) continue;
    await attempt("presentation", () => {
      if (typeof adapters.restoreTabPresentation !== "function") {
        throw new Error("tab-presentation rollback adapter is unavailable");
      }
      adapters.restoreTabPresentation(state.tab, state.originalPresentation);
    });
  }
  for (const state of [...tabStates].reverse()) {
    if (!state.pinnedByTransaction) continue;
    await attempt("pin state", () => {
      if (typeof adapters.unpinTab !== "function") {
        throw new Error("tab-unpin rollback adapter is unavailable");
      }
      adapters.unpinTab(state.tab);
    });
  }
  for (const state of [...tabStates].reverse()) {
    if (state.stickyRollback) await attempt("Sticky state", state.stickyRollback);
    if (state.urlPinRollback) await attempt("URL pin intent and baseline", state.urlPinRollback);
  }

  if (failures.length) {
    throw new AggregateError(failures, "restored-tab rollback was incomplete");
  }
}

const FOLDER_PATH_CANCELLED = Symbol("Better Zen Folders path reconstruction cancelled");

function throwIfFolderPathCancelled(isCancelled) {
  if (isCancelled()) throw FOLDER_PATH_CANCELLED;
}

function releasePopulationHolds(releases) {
  for (const release of releases.splice(0)) release();
}

function requirePersistedZenFolderIds(ensuredPaths, adapters) {
  const storedFolders = adapters.collectPersistedZenFolders();
  if (!Array.isArray(storedFolders)) {
    throw new Error("Zen folder session-store collector returned malformed data");
  }
  const storedIds = new Set();
  for (const folder of storedFolders) {
    if (!isPlainObject(folder) || !isNonEmptyString(folder.id)) {
      throw new Error("Zen folder session-store collector returned malformed data");
    }
    storedIds.add(folder.id);
  }
  for (const ensured of ensuredPaths.values()) {
    for (const resolvedId of ensured.idMap.values()) {
      if (!storedIds.has(resolvedId)) {
        throw new Error(`Zen folder session-store collector omitted restored folder: ${resolvedId}`);
      }
    }
  }
}

function snapshotRestoreCollapseStates(record, ensured) {
  const folders = ensured?.folders;
  if (!Array.isArray(folders) || folders.length !== record.folders.length) {
    throw new Error("resolved Zen folder path is incomplete");
  }
  const created = new Set(ensured.created);
  return folders.map((folder, index) => ({
    folder,
    collapsed: created.has(folder)
      ? record.folders[index].collapsed
      : folder.collapsed === true,
  }));
}

function restoreCollapseStates(snapshots, adapters) {
  for (const { folder, collapsed } of snapshots) {
    if (adapters?.setFolderCollapsed) adapters.setFolderCollapsed(folder,collapsed);
    else folder.collapsed = collapsed;
  }
}

function captureOriginalLiveTabState(record, tab, adapters) {
  if (!record.liveTab) return null;
  const state = adapters.getLiveTabState?.(tab) ?? null;
  const separator = isNonEmptyString(state?.itemId) ? state.itemId.indexOf(":") : -1;
  if (separator <= 0) return null;
  const folderId = state.itemId.slice(0, separator);
  if (!isValidLiveTabState(state, folderId)) return null;
  return { itemId: state.itemId, label: state.label };
}

function clearLiveTabStateForNativeMovement(state, adapters) {
  if (!state.restoredLiveTabState) return;
  state.liveTabStateChanged = true;
  if (typeof adapters.restoreLiveTabState !== "function") {
    throw new Error("Zen live-tab identity restore adapter is unavailable");
  }
  adapters.restoreLiveTabState(state.tab, null);
}

function applyRestoredLiveTabState(state, adapters) {
  if (!state.restoredLiveTabState) return;
  state.liveTabStateChanged = true;
  if (typeof adapters.restoreLiveTabState !== "function") {
    throw new Error("Zen live-tab identity restore adapter is unavailable");
  }
  adapters.restoreLiveTabState(state.tab, state.restoredLiveTabState);
}

function resolvedLiveTabState(record, ensured) {
  if (!record.liveTab) return null;
  const recordedFolderId = record.folders.at(-1).id;
  const resolvedFolderId = ensured.idMap.get(recordedFolderId);
  if (!isNonEmptyString(resolvedFolderId)) {
    throw new Error(`resolved live-folder ID is unavailable: ${recordedFolderId}`);
  }
  const prefix = `${recordedFolderId}:`;
  if (!record.liveTab.itemId.startsWith(prefix)) {
    throw new Error("recorded live tab identity has an incompatible folder prefix");
  }
  return {
    itemId: `${resolvedFolderId}:${record.liveTab.itemId.slice(prefix.length)}`,
    label: record.liveTab.label,
  };
}

async function startRestoredLiveProviders(
  liveProviders,
  liveTabs,
  adapters,
  runOperation = operation => operation(),
) {
  const started = new Set();
  for (const entry of liveProviders) {
    if (started.has(entry.provider)) continue;
    started.add(entry.provider);
    if (typeof adapters.startRestoredLiveProvider !== "function") {
      throw new Error("Zen live-folder provider start adapter is unavailable");
    }
    const tabsState = liveTabs
      .filter(state => state.folder === entry.folder)
      .map(state => state.liveTab);
    await runOperation(() =>
      adapters.startRestoredLiveProvider(
        entry.folder,
        entry.provider,
        tabsState,
      )
    );
  }
}

/**
 * Resolves a recorded root-to-leaf path, recreating only missing Zen folders.
 * Existing folders are identity matches and are deliberately left untouched.
 */
export async function ensureFolderPath(record, adapters, {
  isCancelled = () => false,
  holdPopulation = null,
  resolvedFolders = new Map(),
} = {}) {
  const idMap = new Map();
  const created = [];
  const folders = [];
  const liveProviders = [];
  const populationReleases = [];
  let parent = null;
  let warnedWorkspaceFallback = false;

  if (isCancelled()) return { leaf: null, idMap, created, folders, liveProviders, populationReleases, cancelled: true };
  if (typeof adapters.findZenFolder !== "function") {
    const folders = adapters.resolveFolderPath?.(record.folders);
    if (isCancelled()) return { leaf: null, idMap, created, folders: [], liveProviders, populationReleases, cancelled: true };
    if (!folders?.length) return { leaf: null, idMap, created, folders: [], liveProviders, populationReleases };
    for (let index = 0; index < record.folders.length; index++) {
      idMap.set(record.folders[index].id, folders[index].id);
    }
    return { leaf: folders.at(-1), idMap, created, folders, liveProviders, populationReleases };
  }

  try {
    const path = record.folders.map(snapshot => {
      const existing = resolvedFolders.get(snapshot.id) ?? adapters.findZenFolder(snapshot.id);
      // Reuse a folder found by id only if it is the same kind: regular tabs
      // must never land in a live (RSS, GitHub) folder, which replaces its tabs.
      const sameKind = existing && (existing.isLiveFolder === true) === (snapshot.type === "live");
      return { snapshot, folder: sameKind ? existing : null };
    });
    for (const { snapshot, folder } of path) {
      if (folder || snapshot.type !== "live") continue;
      const valid = typeof adapters.validateMissingLiveFolder === "function"
        ? adapters.validateMissingLiveFolder(snapshot)
        : isValidLiveProvider(snapshot.live, adapters.providerValidators);
      if (valid !== true) {
        throw new Error(
          `registered Zen live-folder provider is unavailable or incompatible: ${snapshot.live.providerType}`,
        );
      }
    }

    for (const entry of path) {
      const { snapshot } = entry;
      let { folder } = entry;
      if (!folder) {
        const id = adapters.isIdFree(snapshot.id) === true
          ? snapshot.id
          : nextAvailableFolderId(adapters);
        const workspaceId = adapters.resolveWorkspace(snapshot.workspaceId);
        if (!isNonEmptyString(workspaceId)) {
          throw new Error(`unable to resolve workspace ${snapshot.workspaceId}`);
        }
        if (workspaceId !== snapshot.workspaceId && !warnedWorkspaceFallback) {
          throwIfFolderPathCancelled(isCancelled);
          warnedWorkspaceFallback = true;
          adapters.reportWarning?.(
            `Better Zen Folders: recorded workspace ${snapshot.workspaceId} is unavailable; using active workspace ${workspaceId}`,
          );
        }

        throwIfFolderPathCancelled(isCancelled);
        folder = adapters.createFolder([], {
          id,
          label: snapshot.name,
          collapsed: snapshot.collapsed,
          saveOnWindowClose: snapshot.saved,
          workspaceId,
          isLiveFolder: snapshot.type === "live",
        });
        if (!folder?.isZenFolder || !isNonEmptyString(folder.id)) {
          throw new Error("Zen folder creation returned an incompatible node");
        }
        created.push(folder);
        const releasePopulation = holdPopulation?.(folder);
        if (typeof releasePopulation === "function") populationReleases.push(releasePopulation);
        throwIfFolderPathCancelled(isCancelled);
        adapters.setFolderIcon(folder, snapshot.iconUrl);
        if (snapshot.sticky === true) {
          if (typeof adapters.setFolderSticky !== "function") {
            throw new Error("Better Zen Folders Sticky restore adapter is unavailable");
          }
          adapters.setFolderSticky(folder, true);
        }
        if (Object.hasOwn(snapshot, "color")) {
          if (typeof adapters.setFolderColor !== "function") {
            throw new Error("Better Zen Folders colour restore adapter is unavailable");
          }
          throwIfFolderPathCancelled(isCancelled);
          adapters.setFolderColor(folder, snapshot.color, snapshot.id);
        }
        throwIfFolderPathCancelled(isCancelled);
        adapters.placeFolder(folder, parent, snapshot);
        if (snapshot.type === "live") {
          throwIfFolderPathCancelled(isCancelled);
          const provider = await adapters.restoreLiveProvider(folder, snapshot);
          liveProviders.push({ folder, provider });
          throwIfFolderPathCancelled(isCancelled);
        }
      }
      throwIfFolderPathCancelled(isCancelled);
      idMap.set(snapshot.id, folder.id);
      folders.push(folder);
      parent = folder;
    }
    // Share identity across sibling paths only after this path succeeds. A
    // collided original ID must continue to resolve to its one replacement.
    record.folders.forEach((snapshot, index) => resolvedFolders.set(snapshot.id, folders[index]));
    return { leaf: parent, idMap, created, folders, liveProviders, populationReleases };
  } catch (error) {
    try {
      await rollbackCreatedFolders(created, adapters);
    } catch (rollbackError) {
      for (const release of populationReleases) release();
      if (error === FOLDER_PATH_CANCELLED) throw rollbackError;
      throw combineRestoreAndRollbackError(error, rollbackError);
    }
    for (const release of populationReleases) release();
    if (error === FOLDER_PATH_CANCELLED) {
      return {
        leaf: null,
        idMap,
        created: [],
        folders: [],
        liveProviders: [],
        populationReleases: [],
        cancelled: true,
      };
    }
    throw error;
  }
}

const RESTORE_METADATA_EVENTS = [
  "BetterZenFolderStickyChanged",
  "TabGrouped",
  "TabUngrouped",
  "TabMove",
  "FolderGrouped",
  "FolderUngrouped",
  "TabGroupUpdate",
  "TabGroupCollapse",
  "TabGroupExpand",
  "ZenFolderChangedWorkspace",
  "SSTabRestored",
  "command",
];
const RESTORE_METADATA_ATTRIBUTES = [
  "collapsed",
  "href",
  "id",
  "image",
  "label",
  "muted",
  "zen-live-folder-item-id",
  "zen-show-sublabel",
  "zen-workspace-id",
];
// Attributes whose change can alter only the changed tab's own record (its
// live-folder presentation). Every other observed change can move placement,
// identity or folder snapshots for other tabs and keeps the full pass.
const RESTORE_TAB_LOCAL_ATTRIBUTES = new Set(["label", "image", "muted", "zen-show-sublabel"]);
// A URL-pin intent write changes only that tab's recovery record. Its owned
// badge insertion no longer reaches the observer, so listen for the intent
// store's own notification (dispatched on the tab after every write).
const RESTORE_TAB_LOCAL_EVENTS = ["BetterZenFoldersUrlPinChanged"];
const RSS_PROMPT_CLOSE_EVENT = "DOMModalDialogClosed";

function isLiveFolderOptionCommand(event) {
  return event?.type === "command"
    && isNonEmptyString(event.target?.getAttribute?.("option-folder"));
}

function isRssFeedUrlOptionCommand(event) {
  return isLiveFolderOptionCommand(event)
    && event.target.getAttribute("option-key") === "feedURL";
}

export class RestoreMetadataSynchronizer {
  constructor(adapters, { isRestoreActive = () => false, isBeingDeleted = () => false } = {}) {
    this.adapters = adapters;
    this.isRestoreActive = isRestoreActive;
    this.isBeingDeleted = isBeingDeleted;
    this.observer = null;
    this.started = false;
    this.destroyed = false;
    this.scheduled = false;
    this.fullSyncPending = false;
    this.pendingTabs = new Set();
    this.cancelLiveOptionTask = null;
    this.rssPromptCloseArmed = false;
    this.deferredByRestore = false;
    this.generation = 0;
    this.boundMutations = records => this.scheduleFromMutations(records);
    this.boundTabLocalEvent = event => this.scheduleTabs([event?.target]);
    this.boundSchedule = event => {
      this.schedule();
      if (!isLiveFolderOptionCommand(event)) return;
      this.scheduleLiveOptionTask();
      if (isRssFeedUrlOptionCommand(event)) this.rssPromptCloseArmed = true;
    };
    this.boundRssPromptClose = () => {
      if (this.destroyed || !this.rssPromptCloseArmed) return;
      this.rssPromptCloseArmed = false;
      this.scheduleLiveOptionTask();
    };
  }

  start(signal) {
    if (this.started || this.destroyed || signal?.aborted) return;
    this.started = true;
    const eventTarget = this.adapters.eventTarget?.();
    for (const type of RESTORE_METADATA_EVENTS) {
      eventTarget?.addEventListener(type, this.boundSchedule, { capture: true, signal });
    }
    for (const type of RESTORE_TAB_LOCAL_EVENTS) {
      eventTarget?.addEventListener(type, this.boundTabLocalEvent, { capture: true, signal });
    }
    eventTarget?.addEventListener(RSS_PROMPT_CLOSE_EVENT, this.boundRssPromptClose, {
      capture: true,
      signal,
    });
    const tabContainer = this.adapters.tabContainer?.();
    if (tabContainer) {
      this.observer = this.adapters.createMutationObserver?.(this.boundMutations) ?? null;
      this.observer?.observe?.(tabContainer, {
        attributes: true,
        childList: true,
        subtree: true,
        attributeFilter: RESTORE_METADATA_ATTRIBUTES,
      });
    }
    signal?.addEventListener?.("abort", () => this.destroy(), { once: true });
    this.schedule();
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.started = false;
    this.generation++;
    this.scheduled = false;
    this.fullSyncPending = false;
    this.pendingTabs.clear();
    this.cancelLiveOptionTask?.();
    this.cancelLiveOptionTask = null;
    this.rssPromptCloseArmed = false;
    this.deferredByRestore = false;
    this.observer?.disconnect?.();
    this.observer = null;
  }

  schedule() {
    if (this.destroyed) return;
    this.fullSyncPending = true;
    this.queueSynchronization();
  }

  /** Title, favicon and mute changes arrive for every loading tab. They cannot
   * alter another tab's record, so only the changed tabs are re-serialised.
   * Text-only and owned-decoration childList records cannot alter any record. */
  scheduleFromMutations(records) {
    if (this.destroyed) return;
    if (!records || typeof records.length !== "number" || records.length === 0) {
      this.schedule();
      return;
    }
    const tabs = [];
    for (const record of Array.from(records)) {
      if (record?.type === "attributes" && RESTORE_TAB_LOCAL_ATTRIBUTES.has(record.attributeName)
        && record.target?.localName === "tab") {
        tabs.push(record.target);
        continue;
      }
      if (record?.type === "childList" && !isRelevantTabStripMutation([record])) continue;
      this.schedule();
      return;
    }
    this.scheduleTabs(tabs);
  }

  /** Re-serialise only these tabs; anything that is not a tab keeps the full pass. */
  scheduleTabs(tabs) {
    if (this.destroyed || !tabs.length) return;
    if (tabs.some(tab => tab?.localName !== "tab")) {
      this.schedule();
      return;
    }
    for (const tab of tabs) this.pendingTabs.add(tab);
    this.queueSynchronization();
  }

  queueSynchronization() {
    if (this.destroyed || this.scheduled) return;
    this.scheduled = true;
    const generation = this.generation;
    Promise.resolve().then(() => {
      this.scheduled = false;
      const full = this.fullSyncPending;
      const tabs = [...this.pendingTabs];
      this.fullSyncPending = false;
      this.pendingTabs.clear();
      if (this.destroyed || generation !== this.generation) return;
      if (this.isRestoreActive()) {
        this.deferredByRestore = true;
        return;
      }
      if (full) this.synchronize();
      else this.synchronizeTabs(tabs);
    });
  }

  scheduleLiveOptionTask() {
    if (this.destroyed || this.cancelLiveOptionTask !== null) return;
    const generation = this.generation;
    const cancel = this.adapters.deferMetadataSynchronization?.(() => {
      this.cancelLiveOptionTask = null;
      if (this.destroyed || generation !== this.generation) return;
      if (this.isRestoreActive()) {
        this.deferredByRestore = true;
        return;
      }
      this.synchronize();
    });
    this.cancelLiveOptionTask = typeof cancel === "function" ? cancel : null;
  }

  resumeAfterRestore() {
    if (!this.deferredByRestore) return;
    this.deferredByRestore = false;
    this.schedule();
  }

  synchronize() {
    let tabs;
    try {
      tabs = this.adapters.listTabs?.() ?? [];
    } catch (error) {
      this.reportError(error);
      return;
    }
    // Read each folder's tab order once per synchronous pass. The next
    // edit or close must see the new order, including split wrappers.
    const pass = { folderSnapshots: new Map(), folderOrders: new Map() };
    for (const tab of tabs) this.synchronizeTab(tab, pass);
  }

  synchronizeTabs(changed) {
    let tabs;
    try {
      tabs = new Set(this.adapters.listTabs?.() ?? []);
    } catch (error) {
      this.reportError(error);
      return;
    }
    // Same membership rule as the full pass: closed/foreign tabs are skipped.
    const pass = { folderSnapshots: new Map(), folderOrders: new Map() };
    for (const tab of changed) if (tabs.has(tab)) this.synchronizeTab(tab, pass);
  }

  synchronizeTab(tab, pass) {
    if (this.isBeingDeleted(tab)) return;
    let current;
    try {
      current = this.adapters.sessionStore.getCustomTabValue(tab, RESTORE_KEY);
      if (!isRestorableFolderTab(tab, this.adapters)) {
        if (this.adapters.isSessionRestoreCandidate?.(tab) === true) return;
        // Nothing stored: a delete would be a no-op, and its fallback empty
        // write would make SessionStore re-serialise the whole session.
        if (current !== "" && current !== undefined && current !== null) this.adapters.clearRestoreValue(tab);
        return;
      }
      const serialized = JSON.stringify(buildRestoreRecord(tab, this.adapters, pass));
      if (serialized !== current) {
        this.adapters.sessionStore.setCustomTabValue(tab, RESTORE_KEY, serialized);
      }
    } catch (error) {
      try {
        if (current !== "" && current !== undefined) this.adapters.clearRestoreValue(tab);
      } catch (clearError) {
        this.reportError(combineRestoreAndRollbackError(error, clearError));
        return;
      }
      this.reportError(error);
    }
  }

  reportError(error) {
    try { this.adapters.reportError?.(error); } catch {}
  }
}

function isFolderSplit(item) {
  return item?.localName === "tab-split-view-wrapper" || Boolean(item?.splitview)
    || item?.hasAttribute?.("split-view-group") === true;
}

// `isSaveable(tab)` says whether Firefox keeps the tab when its group closes.
// SessionStore drops tabs that only ever showed a blank or new-tab page, and a
// closed group with no kept tabs cannot be reopened.
// `nestedUndo(folder)` says whether undo will bring the subfolders back
// (see nestedUndoWouldRestore).
export function folderDeletionQuestion(folder, {
  mac = false, isSaveable = null, nestedUndo = null, otherWindows = 0, undoEnabled = true,
} = {}) {
  const items = Array.isArray(folder?.allItemsRecursive) ? folder.allItemsRecursive : [];
  const subfolderList = items.filter(item => item?.isZenFolder === true);
  const subfolders = subfolderList.length;
  // A folder's tabs include those in its subfolders and split views.
  let tabList;
  try { tabList = Array.from(folder?.tabs ?? []); } catch { tabList = []; }
  if (tabList.length === 0) tabList = items.filter(item => item?.localName === "tab");
  const realTabs = tabList.filter(tab => tab?.hasAttribute?.("zen-empty-tab") !== true);
  const tabs = realTabs.length;
  const keeps = tab => {
    if (typeof isSaveable !== "function") return true;
    try { return isSaveable(tab) !== false; } catch { return true; }
  };
  const saveable = realTabs.filter(keeps).length;
  const name = typeof folder?.label === "string" && folder.label.trim() ? folder.label.trim() : "this folder";
  const what = tabs === 1 ? "its tab" : tabs > 1 ? `its ${tabs} tabs` : "";
  const reopen = `Reopen Closed Tab (${mac ? "Cmd+Shift+T" : "Ctrl+Shift+T"})`;
  let text = `Delete \u201c${name}\u201d${what ? ` and ${what}` : ""}? `;
  if (!undoEnabled) {
    text += "Closed-tab history is turned off. You can’t undo this deletion.";
  } else if (tabs === 0) {
    text += `It\u2019s empty, so ${reopen} can\u2019t bring it back.`;
  } else if (saveable === 0) {
    text += `${tabs === 1 ? "Its tab has" : "Its tabs have"} no page to keep, so ${reopen} can\u2019t bring it back.`;
  } else if (items.some(isFolderSplit) || realTabs.some(tab => isFolderSplit(tab) || isFolderSplit(tab.group))) {
    text += `This folder contains a split view. ${reopen} may open tabs outside the folder or restore nothing. `
      + "Separate the split before deleting if you want to reopen this folder.";
  } else if (subfolders > 0 && realTabs.filter(keeps).every(tab => subfolderList.includes(tab?.group))) {
    // Firefox files each tab under its direct folder. With none kept directly
    // in this one it has no folder to reopen and lists the tabs one by one.
    text += `${saveable < tabs ? "All the tabs Zen keeps" : "All its tabs"} are in subfolders, so ${reopen} can\u2019t bring it back. `
      + `Its tabs stay listed under History \u203a Recently Closed Tabs.`;
  } else if (subfolders > 0 && wouldRestoreSubfolders(folder, nestedUndo)) {
    // A subfolder comes back only if a kept tab's note names it.
    const kept = sub => {
      let subTabs;
      try { subTabs = Array.from(sub?.tabs ?? []); } catch { subTabs = []; }
      return subTabs.some(tab => tab?.hasAttribute?.("zen-empty-tab") !== true && keeps(tab));
    };
    const empty = subfolderList.filter(sub => !kept(sub)).length;
    const without = [];
    if (empty > 0 && empty < subfolders) without.push(empty === 1 ? "its empty subfolder" : "its empty subfolders");
    if (saveable < tabs) without.push("the new tabs that have no page yet");
    // Ctrl+Shift+T reopens the group of the last tab Firefox kept. If that
    // tab sat in a subfolder, Firefox finds no such group and reopens nothing,
    // but the folder's Recently Closed entry brings the whole tree back.
    // With other synced windows open, Zen's sync clears that group and leaves
    // empty copies in Recently Closed: Ctrl+Shift+T may reopen one tab or a
    // blank one, and the folder's first entry may reopen nothing (the same
    // without the mod), so the question promises no step there.
    const lastKept = realTabs.filter(keeps).at(-1);
    const shortcut = empty === subfolders || lastKept?.group === folder;
    const route = shortcut
      ? `${reopen} in this window`
      : `its entry under History \u203a Recently Closed Tabs`;
    if (otherWindows > 0) {
      text += `With other Zen windows open, ${reopen} and its entry under History \u203a Recently Closed Tabs `
        + `may bring back only part of it, or nothing. Its tabs stay listed there.`;
    } else {
      text += empty === subfolders
        ? `${reopen} brings it back, but not its subfolders: their tabs have no page to keep.`
        : `Right after deleting, ${route} brings it back with its subfolders`
          + (without.length ? `, without ${without.join(" or ")}.` : ".");
    }
  } else if (subfolders > 0) {
    text += `It has ${subfolders === 1 ? "a subfolder" : `${subfolders} subfolders`}, so ${reopen} can\u2019t bring it back as it was.`;
  } else {
    text += `${reopen} brings it back`
      + (saveable < tabs ? `, without the new tabs that have no page yet.` : ".");
  }
  return { title: "Delete Folder?", text, subfolders, tabs, saveable };
}

function wouldRestoreSubfolders(folder, nestedUndo) {
  if (typeof nestedUndo !== "function") return false;
  try { return nestedUndo(folder) === true; } catch { return false; }
}

function sessionStoreKeepsTab(host, tab) {
  const store = host.SessionStore;
  if (typeof store?.shouldSaveTabsToGroup !== "function") return true;
  return store.shouldSaveTabsToGroup([tab]) !== false;
}

// Finds this question in Zen's window-modal dialog box (open or queued) and
// closes it, so an unloaded mod leaves no question behind.
function dismissFolderDeletionQuestion(host, question) {
  const isThisQuestion = args => {
    try {
      return args?.getProperty?.("title") === question.title
        && args.getProperty("text") === question.text;
    } catch {
      return false;
    }
  };
  const box = host.gDialogBox;
  if (!box) return;
  try {
    const queued = Array.isArray(box._queued) ? box._queued : [];
    const index = queued.findIndex(entry => isThisQuestion(entry?.args));
    if (index >= 0) {
      const [entry] = queued.splice(index, 1);
      entry.resolve?.(entry.args);
    }
  } catch {}
  try {
    const dialog = box.dialog;
    const frameWindow = dialog?._frame?.contentWindow;
    if (dialog && isThisQuestion(frameWindow?.arguments?.[0])) dialog.close();
  } catch {}
}

// The page a session-store tab state shows (its current history entry).
function sessionStateUrl(state) {
  const entries = Array.isArray(state?.entries) ? state.entries : [];
  const index = Number.isInteger(state?.index) ? state.index : entries.length;
  const url = entries[index - 1]?.url;
  return typeof url === "string" ? url : null;
}

// What Firefox recorded for closed groups with this `id`, as copies: per
// record, each tab's direct group, page and the mod's two values. Synced
// windows each record their own copy of a deleted folder under the same id,
// so there can be several. SessionStore clones open and closed windows' data
// before returning it, so this reads without writing.
function browserClosedGroupRecords(host, id) {
  const store = host.SessionStore;
  if (!isNonEmptyString(id) || typeof store?.getClosedTabGroups !== "function") return null;
  return (store.getClosedTabGroups({ sourceWindow: host, closedTabsFromClosedWindows: true }) ?? [])
    .filter(closed => closed?.id === id && Array.isArray(closed.tabs) && closed.tabs.length > 0)
    .map(closed => closed.tabs.map(tab => ({
      groupId: tab?.state?.groupId ?? null,
      url: sessionStateUrl(tab?.state),
      note: tab?.state?.extData?.[RESTORE_KEY] ?? null,
      token: tab?.state?.extData?.[DELETION_KEY] ?? null,
    })));
}

// Other native (not folder) tab groups with this group's id, in any open
// window: another undo of the same folder under way.
export function browserOtherNativeGroupCount(host, group) {
  const id = group?.id;
  if (!isNonEmptyString(id)) return 1;
  let count = 0;
  for (const win of host.Services?.wm?.getEnumerator?.("navigator:browser") ?? [host]) {
    if (win?.closed === true) continue;
    for (const other of win?.gBrowser?.tabGroups ?? []) {
      if (other !== group && other?.id === id && other?.isZenFolder !== true) count++;
    }
  }
  return count;
}

// One Map shared by every window's copy of the mod: original folder id -> the
// native group undos of that id still under way. Each window holds it under
// the same key, and a window finds it through any open window.
const UNDO_REGISTRY_KEY = Symbol.for("better-zen-folders.native-undo-registry.v1");
export function browserUndoRegistry(host) {
  let shared = null;
  for (const win of host.Services?.wm?.getEnumerator?.("navigator:browser") ?? []) {
    const candidate = win?.[UNDO_REGISTRY_KEY];
    if (typeof candidate?.get === "function") { shared = candidate; break; }
  }
  shared ??= typeof host[UNDO_REGISTRY_KEY]?.get === "function" ? host[UNDO_REGISTRY_KEY] : new Map();
  host[UNDO_REGISTRY_KEY] = shared;
  return shared;
}

// The page SessionStore holds for a reopened (still unloaded) tab.
function browserRestoredTabUrl(host, tab) {
  const raw = host.SessionStore?.getTabState?.(tab);
  return sessionStateUrl(typeof raw === "string" ? JSON.parse(raw) : raw);
}

// Other open windows that mirror this one's folders. Counted on its own rather
// than with browserSynchronizedWindows, which falls back to this window alone:
// here unknown counts as "other windows", since that wording holds either way.
// A private window is never synced, so its own Ctrl+Shift+T works.
export function browserOtherSynchronizedWindowCount(host) {
  try {
    if (host.PrivateBrowsingUtils?.isWindowPrivate?.(host) === true) return 0;
    if (host.Services?.prefs?.getBoolPref?.("zen.window-sync.enabled", true) === false) return 0;
    const owner = host.gZenWindowSync;
    if (!owner) return 0;
    let count = 0;
    for (const win of host.Services?.wm?.getEnumerator?.("navigator:browser") ?? []) {
      if (win !== host && win.closed !== true && win.gZenWindowSync === owner
        && win.gZenWorkspaces?.privateWindowOrDisabled !== true) count++;
    }
    return count;
  } catch {
    return 1;
  }
}

function folderDeletionContents(folder) {
  const items = new Set();
  for (const tab of folder.tabs ?? []) {
    if (!tab.hasAttribute?.("zen-empty-tab")) items.add(tab);
  }
  for (const item of folder.allItemsRecursive ?? []) {
    if (item.isZenFolder || (item.localName === "tab" && !item.hasAttribute?.("zen-empty-tab"))) items.add(item);
  }
  return items;
}

function browserFolderDeletionQuestion(host, folder) {
  let undoEnabled = true;
  try { undoEnabled = (host.Services?.prefs?.getIntPref?.("browser.sessionstore.max_tabs_undo", 25) ?? 25) > 0; }
  catch {}
  return folderDeletionQuestion(folder, {
    mac: host.AppConstants?.platform === "macosx",
    undoEnabled,
    isSaveable: tab => sessionStoreKeepsTab(host, tab),
    nestedUndo: target => nestedUndoWouldRestore(target, {
      isSplitViewWrapper: item => host.gBrowser?.isSplitViewWrapper?.(item) === true,
      isSavedGroup: id => Boolean(host.SessionStore?.getSavedTabGroup?.(id)),
      undoEnabled: () => undoEnabled,
    }),
    otherWindows: browserOtherSynchronizedWindowCount(host),
  });
}

export async function confirmFolderDeletion(host, folder, { signal = null } = {}) {
  const prompt = host.Services?.prompt;
  if (typeof prompt?.asyncConfirmEx !== "function" || signal?.aborted) return false;
  const question = browserFolderDeletionQuestion(host, folder);
  // Cancel is the default button, so Enter keeps the folder.
  const flags = prompt.BUTTON_POS_0 * prompt.BUTTON_TITLE_IS_STRING
    + prompt.BUTTON_POS_1 * prompt.BUTTON_TITLE_CANCEL
    + prompt.BUTTON_POS_1_DEFAULT;
  // Zen's own in-window dialog box, which the mod can close again on unload.
  const modalType = host.gDialogBox && Number.isInteger(prompt.MODAL_TYPE_INTERNAL_WINDOW)
    ? prompt.MODAL_TYPE_INTERNAL_WINDOW
    : prompt.MODAL_TYPE_WINDOW;
  const dismiss = () => dismissFolderDeletionQuestion(host, question);
  signal?.addEventListener?.("abort", dismiss, { once: true });
  let result;
  try {
    result = await prompt.asyncConfirmEx(
      host.browsingContext,
      modalType,
      question.title,
      question.text,
      flags,
      "Delete Folder",
      null,
      null,
      null,
      false,
    );
  } finally {
    signal?.removeEventListener?.("abort", dismiss);
  }
  if (signal?.aborted || result?.getProperty?.("buttonNumClicked") !== 0) return false;
  // A move within the folder can change which undo route works without
  // adding or removing anything. Require the advice the user actually saw.
  return question.text === browserFolderDeletionQuestion(host, folder).text;
}

// Nested-folder undo (0.3.36). Firefox records a deleted folder's whole subtree
// as one closed group, but files each tab under its *direct* folder, so on undo
// it rebuilds only the outer group and reopens the subfolder tabs loose and
// unloaded. The mod never writes to that record. At delete time it gives each
// tab a deletion token next to its folder note; when it rebuilds the restored
// group into a folder, it reads a copy of Firefox's record and also takes the
// recorded subfolder tabs, only if they match it exactly, and recreates their
// subfolders from the notes (nestedRestoreEntries).

function nestedUndoNo(reason) { return { ok: false, reason }; }

function nestedUndoFolderChain(folder) {
  const chain = [];
  for (let current = folder; current?.isZenFolder === true; current = current.group) {
    if (chain.includes(current) || chain.length > 64) return null;
    chain.unshift(current);
  }
  return chain;
}

/** Structural part of the check, shared with the delete question. Pure: `env`
 * supplies isSplitViewWrapper(item) and isSavedGroup(id). */
export function nestedUndoEligibility(folder, env = {}) {
  try {
    if (folder?.isZenFolder !== true || folder.isConnected === false) return nestedUndoNo("not a folder");
    if (folder.isLiveFolder) return nestedUndoNo("live folder");
    if (typeof folder.id !== "string" || !folder.id) return nestedUndoNo("no folder id");
    if (env.isSavedGroup?.(folder.id) === true) return nestedUndoNo("saved group");
    const items = Array.from(folder.allItemsRecursive ?? []);
    const subfolders = items.filter(item => item?.isZenFolder === true);
    if (subfolders.length === 0) return nestedUndoNo("no subfolders");
    if (subfolders.some(item => item.isLiveFolder)) return nestedUndoNo("live subfolder");
    // Firefox's split wrapper, or Zen 1.25's split: a tab group inside the folder.
    const isSplit = item => env.isSplitViewWrapper?.(item) === true || isFolderSplit(item);
    if (items.some(isSplit)) return nestedUndoNo("split view");
    const tabs = Array.from(folder.tabs ?? []).filter(tab => tab?.hasAttribute?.("zen-empty-tab") !== true);
    if (tabs.length === 0) return nestedUndoNo("no tabs");
    const nested = [];
    for (const tab of tabs) {
      if (isSplit(tab) || isSplit(tab.group)) return nestedUndoNo("split view");
      if (tab.pinned !== true || tab.closing || tab.hasAttribute?.("zen-essential")
          || tab.hasAttribute?.("zen-glance-tab")) return nestedUndoNo("tab kind");
      const chain = nestedUndoFolderChain(tab.group);
      if (!chain || !chain.includes(folder)) return nestedUndoNo("tab outside the folder");
      if (tab.group !== folder) nested.push({ tab, chain });
    }
    if (nested.length === 0) return nestedUndoNo("no tabs in subfolders");
    // Firefox rebuilds the outer folder only from tabs filed directly in it.
    if (nested.length === tabs.length) return nestedUndoNo("no tabs directly in the folder");
    return { ok: true, tabs, nested, subfolders };
  } catch {
    return nestedUndoNo("unreadable");
  }
}

/** True when undo should bring this folder back with its subfolders: the
 * structure check plus Firefox's undo list being on. `env` adds
 * undoEnabled() to nestedUndoEligibility's env. */
export function nestedUndoWouldRestore(folder, env = {}) {
  try {
    if (env.undoEnabled?.() === false) return false;
    return nestedUndoEligibility(folder, env).ok === true;
  } catch {
    return false;
  }
}

export class FolderRestoreManager {
  constructor(adapters) {
    this.adapters = adapters;
    this.queue = Promise.resolve();
    this.started = false;
    this.destroyed = false;
    this.pendingFolderDeleteConfirm = null;
    this.pendingFolderDeleteAbort = null;
    this.generation = 0;
    this.handledEarlyRestores = new WeakSet();
    this.pendingNativeGroupRestores = new WeakMap();
    this.pendingNativeTabRestores = new WeakMap();
    this.pendingNativeGroupStates = new Set();
    this.activeRestoreTransactions = 0;
    this.metadataSynchronizer = typeof adapters.listTabs === "function"
      ? new RestoreMetadataSynchronizer(adapters, {
        isRestoreActive: () => this.activeRestoreTransactions > 0,
        isBeingDeleted: tab => this.groupDeletionTabs.has(tab),
      })
      : null;
    this.boundCaptureClose = this.captureClose.bind(this);
    this.boundCaptureGroupClose = this.captureGroupClose.bind(this);
    // Tabs opened in the current task (one synchronous Firefox step), so a
    // restored group can find the loose tabs Firefox reopened with it.
    this.openedTabs = null;
    this.boundNoteOpenedTab = this.noteOpenedTab.bind(this);
    // Tabs of a folder being deleted: they keep the record and deletion token
    // written before the first of them closed.
    this.groupDeletionTabs = new WeakSet();
    this.boundCaptureNativeGroupCreate = this.captureNativeGroupCreate.bind(this);
    this.boundCaptureMiddleClick = this.captureMiddleClick.bind(this);
    this.boundCaptureCloseCommand = this.captureCloseCommand.bind(this);
    this.closeCommandTarget = null;
    this.boundRestoreTab = event => { void this.restoreTab(event); };
  }

  start(signal) {
    if (this.started || this.destroyed || signal?.aborted) return;
    this.started = true;
    const eventTarget = this.adapters.eventTarget?.();
    eventTarget?.addEventListener("TabClose", this.boundCaptureClose, {
      capture: true,
      signal,
    });
    eventTarget?.addEventListener(
      "TabGroupRemoveRequested",
      this.boundCaptureGroupClose,
      { capture: true, signal },
    );
    eventTarget?.addEventListener("TabGroupCreate", this.boundCaptureNativeGroupCreate, {
      capture: true,
      signal,
    });
    eventTarget?.addEventListener("click", this.boundCaptureMiddleClick, {
      capture: true,
      signal,
    });
    this.closeCommandTarget = eventTarget;
    const root = eventTarget?.document?.documentElement;
    if (root) {
      const reflectClose = () => {
        if (alwaysCloseFolderTabs(this.adapters)) root.setAttribute("data-bzf-always-close", "");
        else root.removeAttribute("data-bzf-always-close");
      };
      reflectClose();
      this.unsubscribeClose = this.adapters.preferences?.subscribe?.("folderTabClose", reflectClose);
    }
    eventTarget?.addEventListener("command", this.boundCaptureCloseCommand, {
      capture: true,
      signal,
    });
    eventTarget?.addEventListener("SSTabRestoring", this.boundRestoreTab, {
      capture: true,
      signal,
    });
    eventTarget?.addEventListener("TabOpen", this.boundNoteOpenedTab, {
      capture: true,
      signal,
    });
    this.metadataSynchronizer?.start(signal);
    signal?.addEventListener?.("abort", () => this.destroy(), { once: true });
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.started = false;
    this.generation++;
    // Close a deletion question this instance still has open.
    try { this.pendingFolderDeleteAbort?.abort(); } catch (error) { this.reportError(error); }
    this.pendingFolderDeleteAbort = null;
    this.unsubscribeClose?.();
    this.closeCommandTarget?.document?.documentElement?.removeAttribute("data-bzf-always-close");
    this.closeCommandTarget?.removeEventListener?.("command", this.boundCaptureCloseCommand, true);
    this.closeCommandTarget = null;
    for (const state of [...this.pendingNativeGroupStates]) {
      if (state.transactionStarted) {
        state.requestCancellation();
        continue;
      }
      try {
        state.cancel?.();
      } catch (error) {
        this.reportError(error);
      }
      state.cancel = null;
      this.settlePendingNativeGroup(state, false);
    }
    this.clearDestroyedNativeGroupOwnership();
    this.metadataSynchronizer?.destroy();
    this.openedTabs = null;
  }

  async runRestoreTransaction(callback) {
    this.activeRestoreTransactions++;
    try {
      return await callback();
    } finally {
      this.activeRestoreTransactions--;
      if (this.activeRestoreTransactions === 0) {
        this.metadataSynchronizer?.resumeAfterRestore();
      }
    }
  }

  reportError(error) {
    try {
      this.adapters.reportError?.(error);
    } catch {
      // Error reporting must never interfere with Firefox's tab lifecycle.
    }
  }

  captureTabRecord(tab) {
    this.clearDeletionToken(tab);
    try {
      this.adapters.clearRestoreValue(tab);
      if (!isRestorableFolderTab(tab, this.adapters)) return false;
      const record = buildRestoreRecord(tab, this.adapters);
      this.adapters.sessionStore.setCustomTabValue(tab, RESTORE_KEY, JSON.stringify(record));
      return true;
    } catch (error) {
      this.reportError(error);
      return false;
    }
  }

  captureClose(event) {
    if (this.destroyed || event.detail?.adoptedBy || event.detail?.skipSessionStore) return false;
    // A deleted folder's tabs close one by one. Keep the places recorded for
    // all of them before the first closed.
    if (this.groupDeletionTabs.delete(event.target)) return true;
    return this.captureTabRecord(event.target);
  }

  clearDeletionToken(tab) {
    try {
      const current = this.adapters.sessionStore.getCustomTabValue(tab, DELETION_KEY);
      // Nothing stored: a delete would only make SessionStore re-serialise.
      if (current === "" || current === undefined || current === null) return;
      if (typeof this.adapters.sessionStore.deleteCustomTabValue === "function") {
        this.adapters.sessionStore.deleteCustomTabValue(tab, DELETION_KEY);
      } else {
        this.adapters.sessionStore.setCustomTabValue(tab, DELETION_KEY, "");
      }
    } catch (error) {
      this.reportError(error);
    }
  }

  newDeletionNonce() {
    try {
      const nonce = this.adapters.newDeletionNonce?.();
      return typeof nonce === "string" && DELETION_TOKEN.test(`${nonce}:0`) ? nonce : null;
    } catch (error) {
      this.reportError(error);
      return null;
    }
  }

  captureGroupClose(event) {
    if (
      this.destroyed
      || event.detail?.skipSessionStore
      || event.target?.isZenFolder !== true
    ) return false;
    let captured = 0;
    // One token per deletion, with each tab's index, so that undo can tell this
    // deletion's tabs from any other tab restored in the same step.
    const nonce = this.newDeletionNonce();
    const tabs = Array.from(this.adapters.getGroupTabsForClose?.(event.target) ?? []);
    tabs.forEach((tab, index) => {
      if (!this.captureTabRecord(tab)) return;
      captured++;
      if (!nonce) return;
      try {
        this.adapters.sessionStore.setCustomTabValue(tab, DELETION_KEY, `${nonce}:${index}`);
        this.groupDeletionTabs.add(tab);
      } catch (error) {
        this.reportError(error);
      }
    });
    return captured > 0;
  }

  nativeGroupRestoreBoundaryError() {
    for (const name of [
      "deferNativeGroupRestore",
      "isNativeRestoredGroup",
      "isSessionRestoreCandidate",
      "getNativeGroupTabs",
      "collectPersistedZenFolders",
      "releaseNativeGroupId",
      "armNativeGroupRemoval",
    ]) {
      if (typeof this.adapters[name] !== "function") {
        return new Error(`native group restore adapter is unavailable: ${name}`);
      }
    }
    return this.adapters.nativeGroupRestoreAvailabilityError?.() ?? null;
  }

  createNativeGroupRestoreGuard(group) {
    let resolve;
    let resolveCancellation;
    const cancellationPromise = new Promise(currentResolve => {
      resolveCancellation = currentResolve;
    });
    const state = {
      group,
      cancel: null,
      transactionStarted: false,
      cancellationRequested: false,
      cancellationPromise,
      requestCancellation: () => {
        if (state.cancellationRequested) return;
        state.cancellationRequested = true;
        resolveCancellation();
      },
      settled: false,
      result: null,
      associatedTabs: new Set(),
      promise: new Promise(currentResolve => { resolve = currentResolve; }),
      resolve: result => resolve(result),
    };
    this.pendingNativeGroupRestores.set(group, state);
    this.pendingNativeGroupStates.add(state);
    // Before the transaction changes the group's id (see registerNativeUndo).
    try { this.registerNativeUndo(state, group?.id); } catch (error) { this.reportError(error); }
    return state;
  }

  beginNativeGroupRestore(group, state) {
    if (state.settled || state.transactionStarted) return;
    state.transactionStarted = true;
    this.enqueueNativeGroupRestore(group, state).then(
      result => this.settlePendingNativeGroup(state, result),
      error => {
        this.reportError(error);
        this.settlePendingNativeGroup(state, false);
      },
    );
  }

  async runInterruptibleNativeGroupOperation(state, operation) {
    if (!state) return operation();
    if (state.cancellationRequested) throw RESTORE_TAB_CANCELLED;

    const pending = Promise.resolve(operation());
    const observed = pending.then(
      value => ({ status: "fulfilled", value }),
      error => ({ status: "rejected", error }),
    );
    const outcome = await Promise.race([
      observed,
      state.cancellationPromise.then(() => ({ status: "cancelled" })),
    ]);
    if (outcome.status === "cancelled") throw RESTORE_TAB_CANCELLED;
    if (outcome.status === "rejected") throw outcome.error;
    return outcome.value;
  }

  associateNativeGroupTabs(state, tabs) {
    if (!state || state.settled) return;
    for (const tab of tabs) {
      this.pendingNativeTabRestores.set(tab, state);
      state.associatedTabs.add(tab);
    }
  }

  // Nested-folder undo: the loose tabs Firefox reopened from the same closed
  // group as `group`, which it reopens loose because it files each tab under
  // its direct folder and rebuilds only the outer one. Firefox's closed record
  // (state.closedRecords, read before Firefox forgets it) says exactly which tabs
  // this undo brings back; each carries this deletion's token. All or none:
  // any doubt returns [], which leaves every subfolder tab loose as before.
  nestedRestoreEntries(state, group, entries, validationOptions) {
    const records = state?.closedRecords;
    // Another undo of the same folder, in any window, around this step: fall
    // back. It was registered, or its group open, when this one appeared ...
    if (!Array.isArray(records) || state.peerGroupsAtCreate !== 0 || this.undoContested(state)) return [];
    // Each synced window records its own copy under the same id, each copy with
    // its own deletion's tokens: exactly one record must match.
    let found = null;
    for (const record of records) {
      const match = this.nestedRestoreMatch(state, group, entries, record, validationOptions);
      if (!match) continue;
      if (found) return [];
      found = { ...match, record };
    }
    if (!found) return [];
    // ... or it started since, or it took another record seen then (counted:
    // two synced windows' copies can be identical).
    if (this.adapters.countOtherNativeGroups(group) !== 0 || this.undoContested(state)) return [];
    const now = this.adapters.readClosedGroupRecords(group);
    if (!Array.isArray(now)) return [];
    const left = new Map();
    for (const record of now) {
      const key = JSON.stringify(record);
      left.set(key, (left.get(key) ?? 0) + 1);
    }
    for (const record of records) {
      if (record === found.record) continue;
      const key = JSON.stringify(record);
      const count = left.get(key) ?? 0;
      if (count === 0) return [];
      left.set(key, count - 1);
    }
    state.deletionTokenTabs = found.tabs;
    state.deletionNonce = found.nonce;
    return found.nested;
  }

  // One closed record against the tabs opened in this step: its subfolder
  // entries, nonce and tabs if everything matches, else null.
  nestedRestoreMatch(state, group, entries, expected, validationOptions) {
    const opened = state?.openedWith;
    const urlOf = this.adapters.getRestoredTabUrl;
    if (!(opened instanceof Set) || !Array.isArray(expected) || expected.length === 0
      || entries.length === 0 || typeof urlOf !== "function"
      || typeof this.adapters.listTabs !== "function") return null;
    const id = group?.id;
    if (!isNonEmptyString(id)) return null;
    const nonce = DELETION_TOKEN.exec(expected[0]?.token ?? "")?.[1];
    if (!nonce) return null;
    // Every tab in Firefox's record: this deletion's token, once each, a note
    // and a page.
    const expectedByToken = new Map();
    for (const item of expected) {
      if (DELETION_TOKEN.exec(item?.token ?? "")?.[1] !== nonce || expectedByToken.has(item.token)
        || typeof item.note !== "string" || !isNonEmptyString(item.url)) return null;
      expectedByToken.set(item.token, item);
    }
    // Each record entry pairs with exactly one tab opened in this step: the
    // same token, note and page.
    const store = this.adapters.sessionStore;
    const matched = new Map();
    for (const tab of opened) {
      const token = store.getCustomTabValue(tab, DELETION_KEY);
      if (typeof token !== "string" || !token.startsWith(`${nonce}:`)) continue;
      const item = expectedByToken.get(token);
      if (!item || matched.has(token)) return null;
      if (store.getCustomTabValue(tab, RESTORE_KEY) !== item.note || urlOf(tab) !== item.url) return null;
      matched.set(token, tab);
    }
    if (matched.size !== expectedByToken.size) return null;
    const tabs = new Set(matched.values());
    // No other tab in this window carries a recorded token. (A tab of this
    // deletion reopened on its own earlier keeps its token, but Firefox took it
    // out of the record then.)
    for (const tab of this.adapters.listTabs()) {
      if (tabs.has(tab)) continue;
      if (expectedByToken.has(store.getCustomTabValue(tab, DELETION_KEY))) return null;
    }
    // No other tab opened in this step has a note naming this folder or the page
    // of one of the record's tabs: it could be a recorded tab that lost its
    // values while a copy took them, or another undo of the same folder.
    const quotedId = JSON.stringify(id);
    const recordedPages = new Set(expected.map(item => item.url));
    for (const tab of opened) {
      if (tabs.has(tab)) continue;
      const raw = store.getCustomTabValue(tab, RESTORE_KEY);
      if ((typeof raw === "string" && raw.includes(quotedId)) || recordedPages.has(urlOf(tab))) return null;
    }
    const pathTo = record => {
      const index = record.folders.findIndex(folder => folder.id === id);
      return index < 0 ? null : JSON.stringify(record.folders.slice(0, index + 1).map(folder => folder.id));
    };
    // The group's own tabs sit directly in it and agree on where it lives.
    const prefix = pathTo(entries[0].record);
    if (!prefix || entries.some(({ record }) =>
      record.folders.at(-1)?.id !== id || pathTo(record) !== prefix)) return null;
    const own = new Set(entries.map(entry => entry.tab));
    let direct = 0;
    const nested = [];
    for (const [token, tab] of matched) {
      const item = expectedByToken.get(token);
      if ((item.groupId === id) !== own.has(tab)) return null;
      if (own.has(tab)) { direct++; continue; }
      const record = validateRestoreRecord(item.note, validationOptions);
      if (!record || pathTo(record) !== prefix || record.folders.at(-1).id === id
        || record.folders.at(-1).id !== item.groupId) return null;
      if (record.folders.some(folder => folder.type === "live")) return null;
      if (
        tab?.isConnected === false || tab?.closing === true
        || (this.adapters.getTabFolder?.(tab) ?? tab?.group ?? null)
        || tab?.splitview || this.adapters.getSplit?.(tab)
        || this.adapters.isDuplicateTab?.(tab) === true
        || this.adapters.isSessionRestoreCandidate(tab) !== true
        || this.pendingNativeTabRestores.has(tab)
      ) return null;
      nested.push({ tab, raw: item.note, record, nested: true });
    }
    if (direct !== own.size) return null;
    return { nested, nonce, tabs: [...tabs] };
  }

  // Once Firefox has forgotten the closed group, its deletion tokens mean
  // nothing: remove them from the tabs of the record this step matched. Tokens
  // of a refused step stay; no record carries them any more.
  clearDeletionTokens(state) {
    const nonce = state.deletionNonce;
    if (!nonce || !Array.isArray(state.deletionTokenTabs)) return;
    for (const tab of state.deletionTokenTabs) {
      try {
        const token = this.adapters.sessionStore.getCustomTabValue(tab, DELETION_KEY);
        if (typeof token === "string" && token.startsWith(`${nonce}:`)) this.clearDeletionToken(tab);
      } catch (error) {
        this.reportError(error);
      }
    }
  }

  clearNativeGroupTabAssociations(state) {
    for (const tab of state.associatedTabs) {
      if (this.pendingNativeTabRestores.get(tab) === state) {
        this.pendingNativeTabRestores.delete(tab);
      }
    }
    state.associatedTabs.clear();
  }

  clearDestroyedNativeGroupOwnership() {
    if (!this.destroyed || this.pendingNativeGroupStates.size !== 0) return;
    this.pendingNativeGroupRestores = new WeakMap();
    this.pendingNativeTabRestores = new WeakMap();
  }

  // Every native group undo registers its original folder id, in the map all
  // windows share, from the moment the group appears until it settles (also
  // after a rollback). A second undo of the same id marks both contested, and a
  // contested undo builds no subfolders.
  registerNativeUndo(state, id) {
    state.undoEntry = null;
    const registry = this.adapters.undoRegistry?.();
    if (typeof registry?.get !== "function" || typeof registry?.set !== "function" || !isNonEmptyString(id)) return;
    const entries = registry.get(id) ?? new Set();
    const entry = { contested: entries.size > 0 };
    for (const other of entries) other.contested = true;
    entries.add(entry);
    registry.set(id, entries);
    state.undoEntry = { registry, id, entry };
  }

  undoContested(state) {
    return !state?.undoEntry || state.undoEntry.entry.contested !== false;
  }

  releaseNativeUndo(state) {
    const held = state.undoEntry;
    if (!held) return;
    state.undoEntry = null;
    try {
      const entries = held.registry.get(held.id);
      entries?.delete(held.entry);
      if (entries && entries.size === 0) held.registry.delete(held.id);
    } catch (error) {
      this.reportError(error);
    }
  }

  settlePendingNativeGroup(state, result) {
    if (state.settled) return;
    state.settled = true;
    state.result = result;
    this.releaseNativeUndo(state);
    this.clearDeletionTokens(state);
    state.openedWith = null;
    state.closedRecords = null;
    state.deletionTokenTabs = null;
    this.pendingNativeGroupStates.delete(state);
    this.clearNativeGroupTabAssociations(state);
    if (
      (this.destroyed || state.group?.isConnected !== true)
      && this.pendingNativeGroupRestores.get(state.group) === state
    ) {
      this.pendingNativeGroupRestores.delete(state.group);
    }
    this.clearDestroyedNativeGroupOwnership();
    state.resolve(result);
  }

  noteOpenedTab(event) {
    if (this.destroyed || typeof this.adapters.queueMicrotask !== "function") return;
    if (!this.openedTabs) {
      const batch = new Set();
      this.openedTabs = batch;
      try {
        this.adapters.queueMicrotask(() => {
          if (this.openedTabs === batch) this.openedTabs = null;
        });
      } catch (error) {
        this.openedTabs = null;
        this.reportError(error);
        return;
      }
    }
    this.openedTabs.add(event.target);
  }

  captureNativeGroupCreate(event) {
    const group = event.target;
    if (
      this.destroyed
      || group?.isZenFolder === true
      || this.adapters.isExcludedNativeGroup?.(group) === true
    ) return false;
    const existing = this.pendingNativeGroupRestores.get(group);
    if (existing && group?.isConnected === true) {
      return existing.settled ? existing.result : true;
    }
    if (existing) this.pendingNativeGroupRestores.delete(group);

    const state = this.createNativeGroupRestoreGuard(group);
    // The same Set keeps filling for the rest of this task: Firefox announces
    // unpinned restored tabs only after it has built their groups.
    state.openedWith = this.openedTabs;
    // Firefox forgets the closed group only after this step, so its record of
    // which tabs it is reopening can still be read (a copy; nothing is written).
    // Other native groups with this id, in any window, mean another undo of the
    // same folder is under way.
    state.closedRecords = null;
    state.peerGroupsAtCreate = null;
    if (
      state.openedWith
      && typeof this.adapters.readClosedGroupRecords === "function"
      && typeof this.adapters.countOtherNativeGroups === "function"
    ) {
      try {
        state.closedRecords = this.adapters.readClosedGroupRecords(group);
        state.peerGroupsAtCreate = this.adapters.countOtherNativeGroups(group);
      } catch (error) {
        state.closedRecords = null;
        this.reportError(error);
      }
    }
    const boundaryError = this.nativeGroupRestoreBoundaryError();
    if (boundaryError) {
      this.settlePendingNativeGroup(state, false);
      this.reportError(boundaryError);
      return false;
    }
    try {
      state.cancel = this.adapters.deferNativeGroupRestore(() => {
        state.cancel = null;
        if (state.settled) return;
        this.beginNativeGroupRestore(group, state);
      });
    } catch (error) {
      this.settlePendingNativeGroup(state, false);
      this.reportError(error);
      return false;
    }
    return true;
  }

  captureCloseCommand(event) {
    if (
      this.destroyed || event.defaultPrevented
      || !alwaysCloseFolderTabs(this.adapters)
      || this.adapters.isCloseTabCommand?.(event) !== true
      || typeof this.adapters.closeFolderTabs !== "function"
    ) return false;
    let tabs;
    try {
      tabs = [...new Set(this.adapters.getCloseCommandTabs?.() ?? [])];
      // Keep mixed selections entirely native: do not change the user's close
      // policy for ordinary pins or Essentials, or redirect after partial close.
      if (!tabs.length || tabs.some(tab => !tab || tab.closing || tab.isConnected === false
        || !isClosableFolderTab(tab, this.adapters))) return false;
    } catch (error) {
      this.reportError(error);
      return false;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    try {
      Promise.resolve(this.adapters.closeFolderTabs(tabs, event))
        .catch(error => this.reportError(error));
    } catch (error) {
      this.reportError(error);
    }
    return true;
  }

  captureMiddleClick(event) {
    if (this.destroyed || event.button !== 1) return false;
    const tab = event.target?.closest?.("tab") ?? null;
    if (tab) {
      if (
        !alwaysCloseFolderTabs(this.adapters) || !isClosableFolderTab(tab, this.adapters)
        || typeof this.adapters.closeFolderTab !== "function"
      ) return false;
      try {
        this.adapters.closeFolderTab(tab, event);
      } catch (error) {
        this.reportError(error);
        return false;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      return true;
    }

    if (this.adapters.preferences?.get?.("middleClickDelete") === false) return false;
    const folder = folderFromDirectHeaderTarget(event);
    if (!folder || typeof this.adapters.deleteFolderFromHeader !== "function") return false;
    if (
      this.adapters.preferences?.get?.("middleClickDeleteConfirm") !== false
      && typeof this.adapters.confirmFolderDelete === "function"
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      // One question at a time: further middle-clicks while it is open do nothing.
      if (this.pendingFolderDeleteConfirm) return true;
      const generation = this.generation;
      const abort = typeof AbortController === "function" ? new AbortController() : null;
      this.pendingFolderDeleteAbort = abort;
      // Checked before asking and again after the answer: the mod may have
      // unloaded, the folder may be gone, or middle-click deletion turned off.
      const stillWanted = () => !this.destroyed && generation === this.generation
        && folder.isConnected !== false
        && this.adapters.preferences?.get?.("middleClickDelete") !== false;
      let original;
      const confirmation = this.pendingFolderDeleteConfirm = Promise.resolve()
        .then(() => {
          if (!stillWanted()) return false;
          original = folderDeletionContents(folder);
          return this.adapters.confirmFolderDelete(folder, { signal: abort?.signal ?? null });
        })
        .then(accepted => {
          if (accepted !== true || !stillWanted()) return false;
          // Sync can replace a tab without changing the count while the dialog is open.
          const current = folderDeletionContents(folder);
          if (current.size !== original.size || [...current].some(item => !original.has(item))) return false;
          return Promise.resolve(this.adapters.deleteFolderFromHeader(folder)).then(() => true);
        })
        .catch(error => {
          this.reportError(error);
          return false;
        })
        .finally(() => {
          if (this.pendingFolderDeleteConfirm === confirmation) this.pendingFolderDeleteConfirm = null;
          if (this.pendingFolderDeleteAbort === abort) this.pendingFolderDeleteAbort = null;
        });
      return true;
    }
    try {
      const deletion = this.adapters.deleteFolderFromHeader(folder);
      event.preventDefault();
      event.stopImmediatePropagation();
      Promise.resolve(deletion).catch(error => this.reportError(error));
      return true;
    } catch (error) {
      this.reportError(error);
      return false;
    }
  }

  restoreTab(event) {
    const tab = event.target;
    if (this.adapters.isDuplicateTab?.(tab) === true) return Promise.resolve(false);
    const associatedNativeGroupGuard = this.pendingNativeTabRestores.get(tab);
    if (associatedNativeGroupGuard) return associatedNativeGroupGuard.promise;
    if (this.handledEarlyRestores.has(tab)) {
      this.handledEarlyRestores.delete(tab);
      return Promise.resolve(true);
    }
    if (this.destroyed) return Promise.resolve(false);
    const nativeGroup = this.adapters.getTabFolder?.(tab) ?? tab?.group ?? null;
    const nativeGroupGuard = this.pendingNativeGroupRestores.get(nativeGroup);
    if (nativeGroupGuard) {
      if (nativeGroup?.isConnected === true) return nativeGroupGuard.promise;
      this.pendingNativeGroupRestores.delete(nativeGroup);
    }
    let raw;
    let record;
    try {
      raw = this.adapters.sessionStore.getCustomTabValue(tab, RESTORE_KEY);
      const validationOptions = {
        maxDepth: this.adapters.getMaxFolderDepth?.() ?? DEFAULT_MAX_FOLDER_DEPTH,
        deferProviderValidation: true,
      };
      record = validateRestoreRecord(raw, validationOptions);
    } catch (error) {
      this.reportError(error);
      return Promise.resolve(false);
    }
    if (!record) return Promise.resolve(false);

    const generation = this.generation;
    const requestedSelection = this.adapters.isSelected?.(tab) === true;
    const transaction = this.queue.then(() => {
      if (this.destroyed || generation !== this.generation) return false;
      const isCancelled = () => this.destroyed || generation !== this.generation;
      return this.runRestoreTransaction(() =>
        this.restoreTransaction(tab, record, requestedSelection, isCancelled, raw)
      );
    }).catch(error => {
      this.reportError(error);
      return false;
    });
    this.queue = transaction.then(() => undefined);
    return transaction;
  }

  restoreNativeGroup(group, { retrySettledFailure = false } = {}) {
    if (this.destroyed) return Promise.resolve(false);
    const existing = this.pendingNativeGroupRestores.get(group);
    if (existing && group?.isConnected === true) {
      if (!existing.settled || existing.result !== false || !retrySettledFailure) {
        return existing.promise;
      }
    }
    if (existing) this.pendingNativeGroupRestores.delete(group);

    const state = this.createNativeGroupRestoreGuard(group);
    this.beginNativeGroupRestore(group, state);
    return state.promise;
  }

  enqueueNativeGroupRestore(group, state) {
    const generation = this.generation;
    const transaction = this.queue.then(() => {
      if (this.destroyed || generation !== this.generation) return false;
      const isCancelled = () => this.destroyed || generation !== this.generation;
      return this.runRestoreTransaction(() =>
        this.restoreNativeGroupTransaction(group, isCancelled, state)
      );
    }).catch(error => {
      this.reportError(error);
      return false;
    });
    this.queue = transaction.then(() => undefined);
    return transaction;
  }

  async restoreNativeGroupTransaction(
    group,
    isCancelled = () => this.destroyed,
    nativeGroupGuard = null,
  ) {
    let idTransaction = null;
    const created = [];
    const populationReleases = [];
    const handledTabs = [];
    const mutatedJournals = [];
    const collapseSnapshots = [];
    let nativeRemoval = null;
    let finalJournal = null;
    try {
      const boundaryError = this.nativeGroupRestoreBoundaryError();
      if (boundaryError) throw boundaryError;
      throwIfRestoreTabCancelled(isCancelled);
      if (
        group?.isZenFolder === true
        || this.adapters.isExcludedNativeGroup?.(group) === true
        || this.adapters.isNativeRestoredGroup(group) !== true
      ) return false;

      const tabs = this.adapters.getNativeGroupTabs(group);
      if (tabs.length === 0) return false;
      const validationOptions = {
        maxDepth: this.adapters.getMaxFolderDepth?.() ?? DEFAULT_MAX_FOLDER_DEPTH,
        deferProviderValidation: true,
      };
      const entries = [];
      for (const tab of tabs) {
        if (this.adapters.isSessionRestoreCandidate(tab) !== true) return false;
        const raw = this.adapters.sessionStore.getCustomTabValue(tab, RESTORE_KEY);
        const record = validateRestoreRecord(raw, validationOptions);
        if (!record) return false;
        entries.push({ tab, raw, record });
      }

      const originalGroupId = group.id;
      if (
        !isNonEmptyString(originalGroupId)
        || !entries.every(({ record }) =>
          record.folders.some(folder => folder.id === originalGroupId)
        )
      ) return false;

      let nested = [];
      try {
        nested = this.nestedRestoreEntries(nativeGroupGuard, group, entries, validationOptions);
      } catch (error) {
        this.reportError(error);
      }
      if (nested.length) {
        try {
          canonicalizeFolderSnapshotsById([...entries, ...nested]);
          entries.push(...nested);
        } catch {
          // The subfolder tabs' notes disagree with the group's: leave them
          // loose, exactly as before.
          nested = [];
        }
      }
      if (!nested.length) canonicalizeFolderSnapshotsById(entries);

      this.associateNativeGroupTabs(nativeGroupGuard, entries.map(entry => entry.tab));

      throwIfRestoreTabCancelled(isCancelled);
      idTransaction = this.adapters.releaseNativeGroupId(group);
      if (
        typeof idTransaction?.commit !== "function"
        || typeof idTransaction?.rollback !== "function"
      ) throw new Error("native group ID release did not return a transaction");

      const paths = new Map();
      for (const entry of entries) {
        const pathKey = JSON.stringify(entry.record.folders.map(folder => folder.id));
        if (!paths.has(pathKey)) paths.set(pathKey, entry.record);
        entry.pathKey = pathKey;
      }
      const ensuredPaths = new Map();
      const resolvedFolders = new Map();
      for (const [pathKey, record] of paths) {
        throwIfRestoreTabCancelled(isCancelled);
        const ensured = await ensureFolderPath(record, this.adapters, {
          isCancelled,
          resolvedFolders,
          holdPopulation: folder => this.adapters.populationRegistry?.hold(folder),
        });
        // Register what this path created before any cancellation check, so
        // the rollback below removes it (an unload here must not leave empty
        // folders behind).
        created.push(...ensured.created);
        populationReleases.push(...ensured.populationReleases);
        if (ensured.cancelled || isCancelled()) throw RESTORE_TAB_CANCELLED;
        if (!ensured.leaf) throw new Error("unable to reconstruct native group folder path");
        collapseSnapshots.push(...snapshotRestoreCollapseStates(record, ensured));
        ensuredPaths.set(pathKey, ensured);
      }

      const journalByItem = new Map();
      for (const entry of entries) {
        throwIfRestoreTabCancelled(isCancelled);
        const directItem = this.adapters.getDirectItem?.(entry.tab, entry.record) ?? entry.tab;
        let journal = journalByItem.get(directItem);
        if (!journal) {
          journal = {
            directItem,
            nested: entry.nested === true,
            leaf: ensuredPaths.get(entry.pathKey).leaf,
            pathKey: entry.pathKey,
            slot: entry.record.placement.slot,
            originalPlacement: this.adapters.captureDirectItemPlacement?.(directItem) ?? null,
            originalSelectedTab: null,
            directItemMoved: false,
            selectionChanged: false,
            tabStates: [],
          };
          journalByItem.set(directItem, journal);
        } else if (journal.pathKey !== entry.pathKey) {
          throw new Error("one restored direct item targets multiple folder paths");
        } else {
          journal.slot = Math.min(journal.slot, entry.record.placement.slot);
        }
        const requestedSelection = this.adapters.isSelected?.(entry.tab) === true;
        if (requestedSelection && journal.originalSelectedTab === null) {
          journal.originalSelectedTab = this.adapters.getSelectedTab?.() ?? null;
        }
        journal.tabStates.push({
          tab: entry.tab,
          record: entry.record,
          originalRestoreValue: entry.raw,
          originalPresentation: entry.record.presentation
            ? this.adapters.getTabPresentation?.(entry.tab)
            : null,
          originalLiveTabState: captureOriginalLiveTabState(
            entry.record,
            entry.tab,
            this.adapters,
          ),
          restoredLiveTabState: resolvedLiveTabState(
            entry.record,
            ensuredPaths.get(entry.pathKey),
          ),
          requestedSelection,
          pinnedByTransaction: false,
          presentationChanged: false,
          liveTabStateChanged: false,
          restoreValueWritten: false,
        });
      }

      const journals = [...journalByItem.values()].sort((left, right) => left.slot - right.slot);
      // The last move must empty the native group (it waits for its removal),
      // so it is one of the group's own tabs, never a loose subfolder tab.
      finalJournal = journals.filter(journal => !journal.nested).at(-1);
      nativeRemoval = this.adapters.armNativeGroupRemoval(group);
      if (
        typeof nativeRemoval?.cancel !== "function"
        || !nativeRemoval.promise
        || typeof nativeRemoval.promise.then !== "function"
      ) throw new Error("native group removal listener is unavailable");

      for (const journal of journals) {
        throwIfRestoreTabCancelled(isCancelled);
        mutatedJournals.push(journal);
        for (const state of journal.tabStates) {
          if (this.adapters.isPinned?.(state.tab) === true) continue;
          state.pinnedByTransaction = true;
          this.adapters.pinTab(state.tab);
          throwIfRestoreTabCancelled(isCancelled);
        }
        for (const state of journal.tabStates) {
          clearLiveTabStateForNativeMovement(state, this.adapters);
          throwIfRestoreTabCancelled(isCancelled);
        }
        if (journal === finalJournal) continue;
        journal.directItemMoved = true;
        journal.leaf.addTabs([journal.directItem]);
        throwIfRestoreTabCancelled(isCancelled);
        const directItems = (this.adapters.getDirectItems(journal.leaf, journal.directItem) ?? [])
          .filter(item => item !== journal.directItem);
        const placement = journal.tabStates.reduce(
          (best, state) => state.record.placement.slot < best.slot
            ? state.record.placement
            : best,
          journal.tabStates[0].record.placement,
        );
        const target = resolveDirectInsertion(directItems, placement);
        this.adapters.insertDirectItem(journal.leaf, journal.directItem, target);
        throwIfRestoreTabCancelled(isCancelled);
        this.adapters.invalidateTabCaches();
      }
      releasePopulationHolds(populationReleases);
      restoreCollapseStates(collapseSnapshots,this.adapters);

      const restoredLiveTabs = [];
      for (const journal of journals) {
        for (const state of journal.tabStates) {
          if (!state.restoredLiveTabState) continue;
          applyRestoredLiveTabState(state, this.adapters);
          restoredLiveTabs.push({
            folder: journal.leaf,
            liveTab: state.restoredLiveTabState,
          });
          throwIfRestoreTabCancelled(isCancelled);
        }
      }
      const liveProviders = [...ensuredPaths.values()]
        .flatMap(ensured => ensured.liveProviders);
      await startRestoredLiveProviders(
        liveProviders,
        restoredLiveTabs,
        this.adapters,
        operation => this.runInterruptibleNativeGroupOperation(nativeGroupGuard, operation),
      );
      throwIfRestoreTabCancelled(isCancelled);

      for (const journal of journals) {
        if (journal === finalJournal) continue;
        for (const state of journal.tabStates) {
          throwIfRestoreTabCancelled(isCancelled);
          if (state.record.presentation) {
            state.presentationChanged = true;
            this.adapters.restoreTabPresentation?.(state.tab, state.record.presentation);
          }
          applyRestoredUrlPin(state, this.adapters);
          if (state.requestedSelection) {
            journal.selectionChanged = true;
            this.adapters.selectTab(state.tab);
          }
          const refreshed = buildRestoreRecord(state.tab, this.adapters, {
            deferProviderValidation: true,
          });
          state.restoreValueWritten = true;
          this.adapters.sessionStore.setCustomTabValue(
            state.tab,
            RESTORE_KEY,
            JSON.stringify(refreshed),
          );
          handledTabs.push(state.tab);
        }
      }

      throwIfRestoreTabCancelled(isCancelled);
      for (const state of finalJournal.tabStates) {
        clearLiveTabStateForNativeMovement(state, this.adapters);
      }
      finalJournal.directItemMoved = true;
      finalJournal.leaf.addTabs([finalJournal.directItem]);
      const finalDirectItems = (
        this.adapters.getDirectItems(finalJournal.leaf, finalJournal.directItem) ?? []
      ).filter(item => item !== finalJournal.directItem);
      const finalPlacement = finalJournal.tabStates.reduce(
        (best, state) => state.record.placement.slot < best.slot
          ? state.record.placement
          : best,
        finalJournal.tabStates[0].record.placement,
      );
      this.adapters.insertDirectItem(
        finalJournal.leaf,
        finalJournal.directItem,
        resolveDirectInsertion(finalDirectItems, finalPlacement),
      );
      this.adapters.invalidateTabCaches();
      restoreCollapseStates(collapseSnapshots,this.adapters);
      for (const state of finalJournal.tabStates) {
        applyRestoredLiveTabState(state, this.adapters);
        if (state.record.presentation) {
          state.presentationChanged = true;
          this.adapters.restoreTabPresentation?.(state.tab, state.record.presentation);
        }
        applyRestoredUrlPin(state, this.adapters);
        if (state.requestedSelection) {
          finalJournal.selectionChanged = true;
          this.adapters.selectTab(state.tab);
        }
        const refreshed = buildRestoreRecord(state.tab, this.adapters, {
          deferProviderValidation: true,
        });
        state.restoreValueWritten = true;
        this.adapters.sessionStore.setCustomTabValue(
          state.tab,
          RESTORE_KEY,
          JSON.stringify(refreshed),
        );
        handledTabs.push(state.tab);
      }

      requirePersistedZenFolderIds(ensuredPaths, this.adapters);

      await this.runInterruptibleNativeGroupOperation(
        nativeGroupGuard,
        () => nativeRemoval.promise,
      );
      idTransaction.commit();
      for (const tab of handledTabs) this.handledEarlyRestores.add(tab);
      return true;
    } catch (error) {
      const rollbackFailures = [];
      if (finalJournal?.directItemMoved && group?.tabs?.length === 0) {
        try {
          this.adapters.restoreDirectItemPlacement(finalJournal.directItem, finalJournal.originalPlacement);
          this.adapters.invalidateTabCaches();
          finalJournal.directItemMoved = false;
        } catch (rollbackError) {
          rollbackFailures.push(rollbackError);
        }
      }
      nativeRemoval?.cancel();
      for (const journal of [...mutatedJournals].reverse()) {
        try {
          await rollbackRestoredTabMutations(journal, this.adapters);
        } catch (rollbackError) {
          rollbackFailures.push(rollbackError);
        }
      }
      try {
        restoreCollapseStates(collapseSnapshots,this.adapters);
      } catch (rollbackError) {
        rollbackFailures.push(rollbackError);
      }
      try {
        await rollbackCreatedFolders(created, this.adapters);
      } catch (rollbackError) {
        rollbackFailures.push(rollbackError);
      }
      if (idTransaction) {
        try {
          idTransaction.rollback();
        } catch (rollbackError) {
          rollbackFailures.push(rollbackError);
        }
      }
      for (const tab of handledTabs) this.handledEarlyRestores.delete(tab);

      const rollbackError = rollbackFailures.length > 1
        ? new AggregateError(rollbackFailures, "Better Zen Folders batch rollback failures")
        : rollbackFailures[0];
      if (error === RESTORE_TAB_CANCELLED) {
        if (rollbackError) throw rollbackError;
        return false;
      }
      if (rollbackError) throw combineRestoreAndRollbackError(error, rollbackError);
      throw error;
    } finally {
      nativeRemoval?.cancel();
      releasePopulationHolds(populationReleases);
    }
  }

  async restoreTransaction(
    tab,
    record,
    requestedSelection,
    isCancelled = () => this.destroyed,
    originalRestoreValue = "",
  ) {
    let ensured = null;
    let journal = null;
    let collapseSnapshots = [];
    const populationReleases = [];
    try {
      ensured = await ensureFolderPath(record, this.adapters, {
        isCancelled,
        holdPopulation: folder => this.adapters.populationRegistry?.hold(folder),
      });
      populationReleases.push(...ensured.populationReleases);
      if (ensured.cancelled || isCancelled()) {
        const created = ensured.created;
        ensured = null;
        await rollbackCreatedFolders(created, this.adapters);
        return false;
      }
      const leaf = ensured.leaf;
      if (!leaf) return false;
      collapseSnapshots = snapshotRestoreCollapseStates(record, ensured);
      const directItem = this.adapters.getDirectItem?.(tab, record) ?? tab;
      throwIfRestoreTabCancelled(isCancelled);
      const wasPinned = this.adapters.isPinned?.(tab) === true;
      throwIfRestoreTabCancelled(isCancelled);
      const originalPlacement = this.adapters.captureDirectItemPlacement?.(directItem) ?? null;
      throwIfRestoreTabCancelled(isCancelled);
      const originalPresentation = record.presentation
        ? this.adapters.getTabPresentation?.(tab)
        : null;
      throwIfRestoreTabCancelled(isCancelled);
      const originalLiveTabState = captureOriginalLiveTabState(record, tab, this.adapters);
      throwIfRestoreTabCancelled(isCancelled);
      const originalSelectedTab = requestedSelection
        ? this.adapters.getSelectedTab?.()
        : null;
      throwIfRestoreTabCancelled(isCancelled);
      journal = {
        tab,
        record,
        directItem,
        originalRestoreValue,
        originalPlacement,
        originalPresentation,
        originalLiveTabState,
        restoredLiveTabState: resolvedLiveTabState(record, ensured),
        originalSelectedTab,
        pinnedByTransaction: false,
        directItemMoved: false,
        presentationChanged: false,
        liveTabStateChanged: false,
        selectionChanged: false,
        restoreValueWritten: false,
      };

      if (!wasPinned) {
        journal.pinnedByTransaction = true;
        this.adapters.pinTab(tab);
        throwIfRestoreTabCancelled(isCancelled);
      }
      clearLiveTabStateForNativeMovement(journal, this.adapters);
      throwIfRestoreTabCancelled(isCancelled);
      journal.directItemMoved = true;
      leaf.addTabs([directItem]);
      releasePopulationHolds(populationReleases);
      throwIfRestoreTabCancelled(isCancelled);
      const directItems = (this.adapters.getDirectItems(leaf, directItem) ?? [])
        .filter(item => item !== directItem);
      throwIfRestoreTabCancelled(isCancelled);
      const target = resolveDirectInsertion(directItems, record.placement);
      this.adapters.insertDirectItem(leaf, directItem, target);
      throwIfRestoreTabCancelled(isCancelled);
      restoreCollapseStates(collapseSnapshots,this.adapters);
      if (journal.restoredLiveTabState) {
        applyRestoredLiveTabState(journal, this.adapters);
        throwIfRestoreTabCancelled(isCancelled);
      }
      await startRestoredLiveProviders(
        ensured.liveProviders,
        journal.restoredLiveTabState
          ? [{ folder: leaf, liveTab: journal.restoredLiveTabState }]
          : [],
        this.adapters,
      );
      throwIfRestoreTabCancelled(isCancelled);
      if (record.presentation) {
        journal.presentationChanged = true;
        this.adapters.restoreTabPresentation?.(tab, record.presentation);
        throwIfRestoreTabCancelled(isCancelled);
      }
      applyRestoredUrlPin(journal, this.adapters);
      this.adapters.invalidateTabCaches();
      throwIfRestoreTabCancelled(isCancelled);
      if (requestedSelection) {
        journal.selectionChanged = true;
        this.adapters.selectTab(tab);
        throwIfRestoreTabCancelled(isCancelled);
      }

      const refreshed = buildRestoreRecord(tab, this.adapters, { deferProviderValidation: true });
      throwIfRestoreTabCancelled(isCancelled);
      journal.restoreValueWritten = true;
      this.adapters.sessionStore.setCustomTabValue(tab, RESTORE_KEY, JSON.stringify(refreshed));
      throwIfRestoreTabCancelled(isCancelled);
      return true;
    } catch (error) {
      const rollbackFailures = [];
      if (journal) {
        try {
          await rollbackRestoredTabMutations(journal, this.adapters);
        } catch (rollbackError) {
          rollbackFailures.push(rollbackError);
        }
      }
      try {
        restoreCollapseStates(collapseSnapshots,this.adapters);
      } catch (rollbackError) {
        rollbackFailures.push(rollbackError);
      }
      if (ensured) {
        try {
          await rollbackCreatedFolders(ensured.created, this.adapters);
        } catch (rollbackError) {
          rollbackFailures.push(rollbackError);
        }
      }
      const rollbackError = rollbackFailures.length > 1
        ? new AggregateError(rollbackFailures, "Better Zen Folders rollback failures")
        : rollbackFailures[0];
      if (error === RESTORE_TAB_CANCELLED) {
        if (rollbackError) throw rollbackError;
        return false;
      }
      if (rollbackError) throw combineRestoreAndRollbackError(error, rollbackError);
      throw error;
    } finally {
      releasePopulationHolds(populationReleases);
    }
  }
}

export class NativeRestoreArtifactReconciler {
  constructor(restoreManager, adapters) {
    this.restoreManager = restoreManager;
    this.adapters = adapters;
    this.started = false;
    this.destroyed = false;
    this.generation = 0;
    this.promise = null;
    this.activeRemoval = null;
  }

  start(signal) {
    if (this.started || this.destroyed || signal?.aborted) return;
    this.started = true;
    const generation = this.generation;
    this.promise = this.reconcile(generation).catch(error => {
      try { this.adapters.reportError?.(error); } catch {}
      return false;
    });
    signal?.addEventListener?.("abort", () => this.destroy(), { once: true });
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.started = false;
    this.generation++;
    const activeRemoval = this.activeRemoval;
    this.activeRemoval = null;
    activeRemoval?.cancel();
  }

  async reconcile(generation) {
    await Promise.all([
      this.adapters.sessionRestoreReady?.() ?? Promise.resolve(),
      this.adapters.workspacesReady?.() ?? Promise.resolve(),
    ]);
    if (
      this.destroyed
      || generation !== this.generation
      || this.restoreManager?.destroyed
    ) return false;

    for (const group of this.adapters.listNativeGroups?.() ?? []) {
      if (
        this.destroyed
        || generation !== this.generation
        || this.restoreManager?.destroyed
      ) return false;
      if (
        group?.isConnected !== true
        || this.adapters.isNativeRestoredGroup?.(group) !== true
        || this.adapters.isExcludedNativeGroup?.(group) === true
      ) continue;

      try {
        const tabs = this.adapters.getNativeGroupTabs?.(group) ?? [];
        if (tabs.length !== 0) {
          await this.restoreManager.restoreNativeGroup(group, {
            retrySettledFailure: true,
          });
          continue;
        }
        const removal = this.adapters.armNativeGroupRemoval?.(group);
        if (
          typeof removal?.cancel !== "function"
          || !removal.promise
          || typeof removal.promise.then !== "function"
        ) throw new Error("native group removal listener is unavailable");
        this.activeRemoval = removal;
        try {
          this.adapters.requestNativeGroupEmptyReconciliation?.(group);
          await removal.promise;
          if (
            this.destroyed
            || generation !== this.generation
            || this.restoreManager?.destroyed
          ) return false;
        } finally {
          if (this.activeRemoval === removal) this.activeRemoval = null;
          removal.cancel();
        }
      } catch (error) {
        try { this.adapters.reportError?.(error); } catch {}
      }
    }
    return true;
  }
}

function snapshotCollapsedPath(folder, ancestors) {
  return [folder, ...ancestors].map(current => ({ current, collapsed: current.collapsed }));
}

function restoreCollapsedPath(snapshot) {
  for (const { current, collapsed } of snapshot) current.collapsed = collapsed;
}

export class NewTabInFolderTransaction {
  constructor(adapters) {
    this.adapters = adapters;
    this.activating = false;
    this.destroyed = false;
    this.handoff = null;
  }

  destroy() {
    this.destroyed = true;
    this.handoff?.cancel();
    this.handoff = null;
  }

  canActivate(folder) {
    return Boolean(
      isRegularFolder(folder)
      && folder.isConnected
      && this.adapters.isFolderInCurrentWindow(folder)
      && this.adapters.isFolderInActiveWorkspace(folder),
    );
  }

  async activate(folder) {
    // A quick tap can arrive after blur but before Zen's queued close.
    // Only retry a dismissed prompt. Never replace a choice or a newer prompt.
    if (this.activating && !(await this.handoff?.waitForDismissal?.())) return false;
    if (this.destroyed || this.activating || !this.canActivate(folder)) return false;

    const newTabPosition = this.adapters.preferences?.get?.("newTabPosition") ?? "bottom";
    this.activating = true;
    const releasePopulation = this.adapters.populationRegistry?.hold(folder) ?? (() => {});
    let collapseSnapshot = [];
    let tab = null;
    try {
      collapseSnapshot = snapshotCollapsedPath(folder, this.adapters.getFolderAncestors(folder));
      this.handoff = this.adapters.armNextTabOpen(folder, tab => {
        if (this.destroyed || !this.canActivate(folder)) return;
        if (newTabPosition === "top") {
          const items = (this.adapters.getDirectItems?.(folder, tab) ?? []).filter(item => item !== tab);
          this.adapters.insertDirectItem(folder, tab, visibleDirectItems(items, this.adapters)[0] ?? null);
        } else this.adapters.insertDirectItem?.(folder, tab, null);
        restoreCollapsedPath(collapseSnapshot);
      });
      if (!this.adapters.handleNewTab(false, false, "tab", true, this.handoff.closeToken)) return false;
      this.handoff.afterOpen?.();

      tab = await this.handoff.promise;
      if (!tab) return false;
      if (this.destroyed) return false;
      if (this.handoff.preparationError) throw this.handoff.preparationError;
      if (!this.canActivate(folder)) throw new Error("folder context changed before tab grouping");

      const preplaced = this.handoff.isPreplaced?.(tab);
      if (!preplaced) {
        const alreadyInFolder = tab.group === folder;
        const place = () => { this.adapters.pinTab(tab); folder.addTabs([tab]); };
        if (this.adapters.placeCreatedTab) this.adapters.placeCreatedTab(tab, this.handoff.origin ?? "move", place);
        else place();
        if (newTabPosition === "top") {
          const directItems = (this.adapters.getDirectItems?.(folder, tab) ?? []).filter(item => item !== tab);
          this.adapters.insertDirectItem(folder, tab, visibleDirectItems(directItems, this.adapters)[0] ?? null);
        } else if (alreadyInFolder) {
          // Zen's addTabs leaves an existing member in its old slot.
          this.adapters.insertDirectItem?.(folder, tab, null);
        }
      }
      this.adapters.selectTab(tab);
      // A reused empty tab is already selected. Zen emits no TabSelect to
      // reveal its new position after the move into a long folder.
      if (!preplaced) this.adapters.revealTab?.(tab);
      return true;
    } catch (error) {
      if (!tab) return false;
      if (this.adapters.isBlankNewTab(tab)) this.adapters.removeTab(tab);
      this.adapters.reportError(error);
      return false;
    } finally {
      if (tab) restoreCollapsedPath(collapseSnapshot);
      this.handoff?.cancel();
      this.handoff = null;
      this.activating = false;
      releasePopulation();
    }
  }
}

/** Both native folder unload controls call unloadAllTabs. Own that instance
 * method, not the prototype or global pin policy: native's implementation also
 * resets according to pin preferences and collapses the folder afterward. */
export class FolderUnloadManager {
  constructor(host) {
    this.host = host;
    this.owned = new Map();
    this.pending = new Map();
    this.pendingTabs = new Map();
    this.started = false;
    this.reconcile = this.reconcile.bind(this);
    this.onMutations = records => { if (isRelevantTabStripMutation(records)) this.reconcile(); };
    this.destroy = this.destroy.bind(this);
  }

  start(signal) {
    if (this.started || signal?.aborted
        || typeof this.host.gBrowser?.explicitUnloadTabs !== "function") return;
    this.started = true;
    this.signal = signal;
    this.reconcile();
    const root = this.host.gBrowser.tabContainer;
    if (root && this.host.MutationObserver) {
      this.observer = new this.host.MutationObserver(this.onMutations);
      this.observer.observe(root, {childList: true, subtree: true});
    }
    root?.addEventListener?.("TabGroupUpdate", this.reconcile);
    signal?.addEventListener?.("abort", this.destroy, {once: true});
  }

  release(folder, entry) {
    if (folder.unloadAllTabs === entry.wrapper) {
      if (entry.descriptor) Object.defineProperty(folder, "unloadAllTabs", entry.descriptor);
      else delete folder.unloadAllTabs;
    }
    this.owned.delete(folder);
  }

  reconcile() {
    if (!this.started) return;
    const folders = new Set(this.host.document?.querySelectorAll?.("zen-folder") ?? []);
    for (const [folder, entry] of this.owned) {
      if (!folders.has(folder) || !isRegularFolder(folder) || folder.isConnected === false) {
        this.release(folder, entry);
      }
    }
    for (const folder of folders) {
      if (this.owned.has(folder) || !isRegularFolder(folder) || folder.isConnected === false
          || typeof folder.unloadAllTabs !== "function") continue;
      const descriptor = Object.getOwnPropertyDescriptor(folder, "unloadAllTabs");
      if (descriptor && !descriptor.configurable) continue;
      const original = folder.unloadAllTabs;
      const manager = this;
      const wrapper = function (...args) {
        if (!manager.started || !isRegularFolder(this) || this !== folder) {
          return Reflect.apply(original, this, args);
        }
        return manager.unload(folder);
      };
      Object.defineProperty(folder, "unloadAllTabs", {value: wrapper, configurable: true, writable: true});
      this.owned.set(folder, {descriptor, wrapper});
    }
  }

  unload(folder) {
    if (this.pending.has(folder)) return this.pending.get(folder);
    // The native recursive tab collection already expands nested/split members.
    // Keep native before-unload prompts and selection transfer. Never rewrite
    // activeTabs, collapse, metadata, history or a pinned reset baseline here.
    const tabs = [...new Set(Array.from(folder.tabs ?? []))].filter(tab =>
      this.host.gBrowser.isTab(tab) && tab.isConnected !== false && !tab.closing
      && !isEmptyDirectItem(tab) && !tab.hasAttribute?.("zen-essential"));
    if (folder.isConnected === false || tabs.length === 0) return Promise.resolve(false);
    // Parent/child requests overlap. Share in-flight results (including refusal)
    // rather than invoking native before-unload handling twice for those tabs.
    const shared = [...new Set(tabs.map(tab => this.pendingTabs.get(tab)).filter(Boolean))];
    const claimed = tabs.filter(tab => !this.pendingTabs.has(tab));
    const operation = Promise.resolve().then(() => {
      if (!this.started || folder.isConnected === false || !isRegularFolder(folder)) return false;
      const current = new Set(Array.from(folder.tabs ?? []));
      const remaining = claimed.filter(tab => current.has(tab) && tab.isConnected !== false
        && !tab.closing && !tab.hasAttribute?.("zen-essential"));
      const own = remaining.length ? this.host.gBrowser.explicitUnloadTabs(remaining) : false;
      if (!shared.length) return own;
      const results = remaining.length ? [...shared, own] : shared;
      return Promise.all(results).then(values => values.every(value => value === true));
    }).catch(error => {
      this.host.console?.error?.("Better Zen Folders: unable to unload folder tabs", error);
      return false;
    }).finally(() => {
      if (this.pending.get(folder) === operation) this.pending.delete(folder);
      for (const tab of claimed) {
        if (this.pendingTabs.get(tab) === operation) this.pendingTabs.delete(tab);
      }
    });
    this.pending.set(folder, operation);
    for (const tab of claimed) this.pendingTabs.set(tab, operation);
    return operation;
  }

  destroy() {
    if (!this.started) return;
    this.started = false;
    this.observer?.disconnect();
    this.observer = null;
    this.host.gBrowser?.tabContainer?.removeEventListener?.("TabGroupUpdate", this.reconcile);
    this.signal?.removeEventListener?.("abort", this.destroy);
    this.signal = null;
    for (const [folder, entry] of this.owned) this.release(folder, entry);
    this.pending.clear();
    this.pendingTabs.clear();
  }
}

export class FolderButtonManager {
  constructor(adapters) {
    this.adapters = adapters;
    this.newTabTransaction = adapters.newTabTransaction ?? null;
    this.menu = null;
    this.menuItem = null;
    this.menuFolder = null;
    this.onMenuShowing = event => this.showMenu(event);
    this.observer = null;
    this.stopObservingEligibilityChanges = null;
    this.stopObservingVisibility = null;
    this.visibility = "hover";
    this.showUnload = false;
    this.unloadRows = new Set();
    this.stopObservingUnload = null;
    this.visibilityRoot = null;
    this.projectedVisibility = null;
    this.started = false;
  }

  start(signal) {
    if (this.started) return;
    this.started = true;
    this.visibility = this.adapters.preferences?.get?.("newTabButtonVisibility") ?? "hover";
    this.showUnload = this.adapters.preferences?.get?.("showFolderUnloadButton") ?? false;
    this.stopObservingUnload = this.adapters.preferences?.subscribe?.(
      "showFolderUnloadButton", value => {
        this.showUnload = value === true;
        this.reconcileAll();
      },
    ) ?? null;
    this.projectVisibility();
    this.stopObservingVisibility = this.adapters.preferences?.subscribe?.(
      "newTabButtonVisibility",
      visibility => {
        this.visibility = visibility;
        this.projectVisibility();
        this.reconcileAll();
      },
    ) ?? null;
    this.reconcileAll();
    this.stopObservingEligibilityChanges = this.adapters.observeEligibilityChanges?.(
      folder => this.reconcile(folder),
    ) ?? null;

    this.menu = this.adapters.folderMenu?.() ?? null;
    this.menu?.addEventListener("popupshowing", this.onMenuShowing);
    this.stopObservingCommandIcons = this.adapters.preferences?.subscribe?.(
      "commandIconMode", mode => setBzfCommandIcon(this.menuItem,
        "chrome://global/skin/icons/plus.svg", mode),
    ) ?? null;

    const tabContainer = this.adapters.tabContainer();
    if (!tabContainer) return;
    this.observer = this.adapters.createMutationObserver(records => {
      if (isRelevantTabStripMutation(records)) this.reconcileAll();
    });
    this.observer.observe(tabContainer, { childList: true, subtree: true });
    signal?.addEventListener?.("abort", () => this.destroy(), { once: true });
  }

  destroy() {
    if (!this.started) return;
    this.started = false;
    this.observer?.disconnect();
    this.observer = null;
    this.stopObservingEligibilityChanges?.();
    this.stopObservingEligibilityChanges = null;
    this.stopObservingVisibility?.();
    this.stopObservingVisibility = null;
    this.stopObservingUnload?.();
    this.stopObservingUnload = null;
    for (const row of this.unloadRows) row.removeAttribute?.("better-zen-folders-hide-unload");
    this.unloadRows.clear();
    this.menu?.removeEventListener("popupshowing", this.onMenuShowing);
    this.stopObservingCommandIcons?.();
    this.stopObservingCommandIcons = null;
    setBzfCommandIcon(this.menuItem, null, "off");
    this.menuItem?.remove();
    this.menu = this.menuItem = this.menuFolder = null;
    this.newTabTransaction?.destroy?.();
    for (const folder of this.adapters.listFolders()) {
      this.removeOwnedButtons(this.adapters.getFolderRow(folder));
    }
    if (
      this.visibilityRoot?.getAttribute?.("better-zen-folders-new-tab-visibility")
        === this.projectedVisibility
    ) {
      this.visibilityRoot.removeAttribute?.("better-zen-folders-new-tab-visibility");
    }
    this.visibilityRoot = null;
    this.projectedVisibility = null;
  }

  reconcileAll() {
    const folders = [...this.adapters.listFolders()];
    const currentRows = new Set(folders.map(folder => this.adapters.getFolderRow(folder)));
    for (const row of this.unloadRows) {
      if (currentRows.has(row)) continue;
      row.removeAttribute("better-zen-folders-hide-unload");
      this.unloadRows.delete(row);
    }
    for (const folder of folders) this.reconcile(folder);
  }

  showMenu(event) {
    if (event.target !== this.menu) return;
    this.menuFolder = this.adapters.getContextFolder?.(event) ?? null;
    const eligible = isRegularFolder(this.menuFolder) && this.menuFolder.isConnected !== false;
    if (!this.menuItem) {
      const item = this.adapters.createMenuItem();
      item.id = "better-zen-folders-new-tab-menu";
      item.setAttribute("label", "New Tab in Folder");
      item.addEventListener("command", command => {
        command.preventDefault();
        command.stopPropagation();
        const folder = this.menuFolder;
        if (!item.hidden && isRegularFolder(folder) && folder.isConnected !== false) {
          void this.newTabTransaction?.activate(folder);
        }
      });
      this.menu.insertBefore(item, this.adapters.menuInsertionPoint?.(this.menu) ?? null);
      this.menuItem = item;
    }
    this.menuItem.hidden = !eligible;
    setBzfCommandIcon(this.menuItem, "chrome://global/skin/icons/plus.svg",
      this.adapters.preferences?.get?.("commandIconMode") ?? "mod");
  }

  reconcile(folder) {
    const row = this.adapters.getFolderRow(folder);
    if (!row) return;

    // Presentation only: preserve the native command, plus anchor and live actions.
    if (!this.showUnload && isRegularFolder(folder)) {
      if (row.getAttribute("better-zen-folders-hide-unload") !== "true") {
        row.setAttribute("better-zen-folders-hide-unload", "true");
      }
      this.unloadRows.add(row);
    } else {
      row.removeAttribute("better-zen-folders-hide-unload");
      this.unloadRows.delete(row);
    }

    const ownedButtons = this.ownedButtons(row);
    if (this.visibility === "hidden" || !isRegularFolder(folder)) {
      for (const button of ownedButtons) button.remove();
      return;
    }

    const resetButton = row.querySelector(".tab-reset-button");
    if (!resetButton) {
      for (const button of ownedButtons) button.remove();
      return;
    }

    const [button, ...duplicates] = ownedButtons;
    for (const duplicate of duplicates) duplicate.remove();
    if (button) return;

    const newButton = this.adapters.createToolbarButton();
    newButton.setAttribute("class", "better-zen-folders-new-tab-button");
    newButton.setAttribute("data-better-zen-folders-owned", "true");
    newButton.setAttribute("tooltiptext", "New Tab in Folder");
    newButton.setAttribute("aria-label", "New Tab in Folder");
    newButton.addEventListener("pointerdown", event => event.stopPropagation());
    newButton.addEventListener("click", event => event.stopPropagation());
    newButton.addEventListener("command", event => {
      event.preventDefault();
      event.stopPropagation();
      void this.newTabTransaction?.activate(folder);
    });
    row.insertBefore(newButton, resetButton);
  }

  ownedButtons(row) {
    // Other BZF controls share the ownership marker. A Sticky gutter button is
    // not a new-tab button and must survive new-tab reconciliation/cleanup.
    return row ? Array.from(row.querySelectorAll(OWNED_BUTTON_SELECTOR)).filter(
      button => button.classList?.contains("better-zen-folders-new-tab-button"),
    ) : [];
  }

  removeOwnedButtons(row) {
    for (const button of this.ownedButtons(row)) button.remove();
  }

  projectVisibility() {
    const root = this.adapters.root?.();
    if (!root) return;
    root.setAttribute("better-zen-folders-new-tab-visibility", this.visibility);
    this.visibilityRoot = root;
    this.projectedVisibility = this.visibility;
  }
}

export class FolderSpaceColourPreferenceProjection {
  constructor(adapters) { this.adapters=adapters;this.started=false; }
  start(signal) {
    if (this.started || signal?.aborted) return;
    this.root=this.adapters.root?.();
    if (!this.root) return;
    this.started=true;
    this.attribute='better-zen-folders-space-colour';
    this.original=this.root.getAttribute(this.attribute);
    const project=value=>{
      this.projected=String(value !== false);
      this.root.setAttribute(this.attribute,this.projected);
    };
    project(this.adapters.preferences?.get?.('useSpaceColour'));
    this.unsubscribe=this.adapters.preferences?.subscribe?.('useSpaceColour',project);
    signal?.addEventListener?.('abort',()=>this.destroy(),{once:true});
  }
  destroy() {
    if (!this.started) return;
    this.started=false;this.unsubscribe?.();
    if (this.root.getAttribute(this.attribute)===this.projected) {
      if (this.original===null) this.root.removeAttribute(this.attribute);
      else this.root.setAttribute(this.attribute,this.original);
    }
    this.root=null;
  }
}

export class HierarchyGuidePreferenceProjection {
  constructor(adapters) {
    this.adapters = adapters;
    this.started = false;
    this.root = null;
    this.projectedValue = null;
    this.unsubscribe = null;
  }

  start(signal) {
    if (this.started) return;
    this.started = true;
    this.project(this.adapters.preferences?.get?.("showHierarchyGuides") ?? true);
    this.unsubscribe = this.adapters.preferences?.subscribe?.(
      "showHierarchyGuides",
      value => this.project(value),
    ) ?? null;
    signal?.addEventListener?.("abort", () => this.destroy(), { once: true });
  }

  destroy() {
    if (!this.started) return;
    this.started = false;
    this.unsubscribe?.();
    this.unsubscribe = null;
    if (
      this.root?.getAttribute?.("better-zen-folders-show-guides")
        === this.projectedValue
    ) {
      this.root.removeAttribute?.("better-zen-folders-show-guides");
    }
    this.root = null;
    this.projectedValue = null;
  }

  project(value) {
    const root = this.adapters.root?.();
    if (!root) return;
    const projectedValue = value === false ? "false" : "true";
    root.setAttribute("better-zen-folders-show-guides", projectedValue);
    this.root = root;
    this.projectedValue = projectedValue;
  }
}

export class FolderNameSizePreferenceProjection {
  constructor(adapters) {
    this.adapters = adapters;
    this.started = false;
    this.root = null;
    this.projectedValue = null;
    this.unsubscribe = null;
    this.originalSize = null;
    this.sizeProperty = "--better-zen-folders-folder-font-size";
  }

  start(signal) {
    if (this.started) return;
    this.started = true;
    this.project(this.adapters.preferences?.get?.("folderNameSize") ?? "14");
    this.unsubscribe = this.adapters.preferences?.subscribe?.(
      "folderNameSize",
      value => this.project(value),
    ) ?? null;
    signal?.addEventListener?.("abort", () => this.destroy(), { once: true });
  }

  destroy() {
    if (!this.started) return;
    this.started = false;
    this.unsubscribe?.();
    this.unsubscribe = null;
    if (this.root?.style?.getPropertyValue?.(this.sizeProperty) === `${this.projectedValue}px`) {
      if (this.originalSize?.value) this.root.style.setProperty(this.sizeProperty, this.originalSize.value, this.originalSize.priority);
      else this.root.style.removeProperty(this.sizeProperty);
    }
    if (
      this.root?.getAttribute?.("better-zen-folders-folder-name-size")
        === this.projectedValue
    ) {
      this.root.removeAttribute?.("better-zen-folders-folder-name-size");
    }
    this.root = null;
    this.projectedValue = null;
  }

  project(value) {
    const root = this.adapters.root?.();
    if (!root) return;
    value = String(parseNumericSetting("folderNameSize", value) ?? 14);
    if (!this.root) this.originalSize = {
      value: root.style?.getPropertyValue?.(this.sizeProperty) ?? "",
      priority: root.style?.getPropertyPriority?.(this.sizeProperty) ?? "",
    };
    root.style?.setProperty?.(this.sizeProperty, `${value}px`);
    root.setAttribute("better-zen-folders-folder-name-size", value);
    this.root = root;
    this.projectedValue = value;
  }
}

export class EmptyRegularFolderManager {
  constructor(adapters, populationRegistry) {
    this.adapters = adapters;
    this.populationRegistry = populationRegistry;
    this.candidates = new Set();
    this.deleting = new WeakSet();
    this.reportedDeleteFailures = new WeakSet();
    this.observer = null;
    this.unsubscribeReleased = null;
    this.unsubscribeCleanupPreference = null;
    this.cleanupEnabled = true;
    this.started = false;
    this.destroyed = false;
    this.generation = 0;
    this.reconciliationScheduled = false;
    this.reconciling = false;
    this.reconcileAgain = false;
    this.boundCaptureClose = this.captureClose.bind(this);
    this.boundHandleUngroup = this.handleUngroup.bind(this);
    this.boundHandleFolderUngroup = this.handleFolderUngroup.bind(this);
  }

  start(signal) {
    if (this.started || this.destroyed || signal?.aborted) return;
    this.started = true;
    this.cleanupEnabled = this.adapters.preferences?.get?.("deleteEmptyRegularFolders") ?? true;
    this.unsubscribeCleanupPreference = this.adapters.preferences?.subscribe?.(
      "deleteEmptyRegularFolders",
      enabled => this.setCleanupEnabled(enabled),
    ) ?? null;
    const eventTarget = this.adapters.eventTarget?.();
    eventTarget?.addEventListener("TabClose", this.boundCaptureClose, {
      capture: true,
      signal,
    });
    eventTarget?.addEventListener("TabUngrouped", this.boundHandleUngroup, {
      capture: false,
      signal,
    });
    eventTarget?.addEventListener("FolderUngrouped", this.boundHandleFolderUngroup, {
      capture: false,
      signal,
    });
    const tabContainer = this.adapters.tabContainer?.();
    if (tabContainer) {
      this.observer = this.adapters.createMutationObserver(records => {
        if (this.candidates.size > 0 && isRelevantTabStripMutation(records)) this.scheduleReconciliation();
      });
      this.observer.observe(tabContainer, { childList: true, subtree: true });
    }
    this.unsubscribeReleased = this.populationRegistry.subscribeReleased(folder => {
      if (this.cleanupEnabled && this.candidates.has(folder)) this.scheduleReconciliation();
    });
    signal?.addEventListener?.("abort", () => this.destroy(), { once: true });
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.started = false;
    this.generation++;
    this.reconciliationScheduled = false;
    this.reconcileAgain = false;
    this.candidates.clear();
    this.observer?.disconnect();
    this.observer = null;
    this.unsubscribeReleased?.();
    this.unsubscribeReleased = null;
    this.unsubscribeCleanupPreference?.();
    this.unsubscribeCleanupPreference = null;
  }

  setCleanupEnabled(enabled) {
    this.cleanupEnabled = enabled !== false;
    if (this.cleanupEnabled) return;
    this.candidates.clear();
    this.reconciliationScheduled = false;
    this.reconcileAgain = false;
  }

  captureClose(event) {
    if (
      this.destroyed
      || !this.cleanupEnabled
      || this.adapters.isRealCloseDeparture?.(event) === false
    ) return;
    this.promoteCandidatePath(this.adapters.closeDepartureFolder?.(event));
  }

  handleUngroup(event) {
    if (
      this.destroyed
      || !this.cleanupEnabled
      || this.adapters.isRealUngroupDeparture?.(event) === false
    ) return;
    this.promoteCandidatePath(this.adapters.ungroupDepartureFolder?.(event));
  }

  handleFolderUngroup(event) {
    if (this.destroyed || !this.cleanupEnabled) return;
    this.promoteCandidatePath(
      this.adapters.folderUngroupDepartureFolder?.(event) ?? event.target,
    );
  }

  promoteCandidatePath(folder) {
    if (!this.cleanupEnabled || !isRegularFolder(folder)) return;
    this.candidates.add(folder);
    for (const ancestor of this.adapters.getFolderAncestors?.(folder) ?? []) {
      if (isRegularFolder(ancestor)) this.candidates.add(ancestor);
    }
  }

  scheduleReconciliation() {
    if (this.destroyed || !this.cleanupEnabled || this.reconciliationScheduled) return;
    if (this.reconciling) {
      this.reconcileAgain = true;
      return;
    }
    this.reconciliationScheduled = true;
    const generation = this.generation;
    Promise.resolve().then(() => {
      this.reconciliationScheduled = false;
      if (this.destroyed || !this.cleanupEnabled || generation !== this.generation) return;
      void this.reconcile(generation);
    });
  }

  async reconcile(generation = this.generation) {
    if (this.destroyed || !this.cleanupEnabled || generation !== this.generation) return;
    if (this.reconciling) {
      this.reconcileAgain = true;
      return;
    }
    this.reconciling = true;
    try {
      do {
        this.reconcileAgain = false;
        await this.reconcileOnce(generation);
      } while (
        this.reconcileAgain
        && !this.destroyed
        && this.cleanupEnabled
        && generation === this.generation
      );
    } finally {
      this.reconciling = false;
    }
  }

  async reconcileOnce(generation) {
    if (this.destroyed || !this.cleanupEnabled || generation !== this.generation) return;
    const connected = [];
    for (const folder of this.candidates) {
      if (folder?.isConnected === false) {
        this.candidates.delete(folder);
      } else {
        connected.push(folder);
      }
    }
    connected.sort((left, right) =>
      (this.adapters.getFolderAncestors?.(right)?.length ?? 0)
      - (this.adapters.getFolderAncestors?.(left)?.length ?? 0)
    );
    const blockedAncestors = new Set();
    for (const folder of connected) {
      if (this.destroyed || !this.cleanupEnabled || generation !== this.generation) return;
      if (blockedAncestors.has(folder)) continue;
      if (!isRegularFolder(folder)) {
        this.candidates.delete(folder);
        continue;
      }
      if (
        this.populationRegistry.isHeld(folder)
        || this.deleting.has(folder)
        || (this.adapters.realChildren?.(folder)?.length ?? 0) !== 0
      ) continue;

      this.deleting.add(folder);
      for (const ancestor of this.adapters.getFolderAncestors?.(folder) ?? []) {
        blockedAncestors.add(ancestor);
      }
      try {
        await this.adapters.deleteFolder(folder);
      } catch (error) {
        this.deleting.delete(folder);
        this.candidates.delete(folder);
        if (!this.reportedDeleteFailures.has(folder)) {
          this.reportedDeleteFailures.add(folder);
          try { this.adapters.reportError?.(error); } catch {}
        }
      }
    }
  }
}

const COLLAPSED_FOLDER_DRAG_EVENTS = [
  "dragenter",
  "dragover",
  "dragleave",
  "drop",
  "dragend",
  "TabGroupExpand",
  "TabGroupCollapse",
  "pointerdown",
  "keydown",
  "blur",
];

export class CollapsedFolderDragGuard {
  constructor(adapters) {
    this.adapters = adapters;
    this.started = false;
    this.eventTarget = null;
    this.dragStartTarget = null;
    this.activeDrag = false;
    this.suspended = false;
    this.nativeSession = null;
    this.destinationHover = false;
    this.hoveredFolder = null;
    this.hoverTimer = null;
    this.activeHoverDelayMs = null;
    this.activeRecollapseDelayMs = null;
    this.recollapseTimers = new Map();
    this.draggedItems = [];
    this.pendingDrop = null;
    this.expandingFolder = null;
    this.deferredCleanup = null;
    this.firstHoverCollapsed = new WeakMap();
    this.firstNativeCollapsed = new WeakMap();
    this.guardedFolders = new WeakSet();
    this.intentionalExpansions = new Set();
    this.recollapsing = false;
    this.boundHandleEvent = this.handleEvent.bind(this);
  }

  start(signal) {
    if (this.started) return;
    const eventTarget = this.adapters.eventTarget();
    const dragStartTarget = this.adapters.dragStartTarget();
    if (!eventTarget || !dragStartTarget) return;
    this.started = true;
    this.eventTarget = eventTarget;
    this.dragStartTarget = dragStartTarget;
    dragStartTarget.addEventListener("dragstart", this.boundHandleEvent);
    for (const type of COLLAPSED_FOLDER_DRAG_EVENTS) {
      eventTarget.addEventListener(type, this.boundHandleEvent, true);
    }
    signal?.addEventListener?.("abort", () => this.destroy(), { once: true });
  }

  handleEvent(event) {
    switch (event.type) {
      case "dragstart":
        this.beginDrag(event);
        break;
      case "dragenter":
      case "dragover":
        if (this.activeDrag) {
          if (this.adapters.isDragSessionCurrent?.(this.nativeSession) === false) {
            this.cleanupDrag();
            break;
          }
          if (this.adapters.acceptsDragEvent?.(event, this.nativeSession) === false) {
            this.suspendDrag();
            break;
          }
          this.suspended = false;
          this.trackHoveredFolder(event);
        }
        break;
      case "dragleave":
        if (this.activeDrag) {
          const destination = this.adapters.getDestinationHoverFolder?.({ ...event,
            target: event.relatedTarget, clientX: event.clientX, clientY: event.clientY });
          this.trackFolder(destination ?? this.adapters.getRelatedTargetFolder(event), destination === undefined);
        }
        break;
      case "drop":
        if (this.activeDrag) this.prepareDrop(event);
        break;
      case "TabGroupExpand":
        this.interceptExpansion(event);
        break;
      case "TabGroupCollapse":
        if (this.activeDrag && !this.recollapsing) {
          this.releaseFolder(this.adapters.getTargetFolder(event));
        }
        break;
      case "pointerdown":
        if (this.activeDrag) {
          this.releaseFolder(this.adapters.getTargetFolder(event));
          this.cleanupDrag();
        }
        break;
      case "keydown":
        if (event.key === "Escape") this.cleanupDrag();
        else if (this.activeDrag && ["Enter", " "].includes(event.key)) {
          this.releaseFolder(this.adapters.getTargetFolder(event));
        }
        break;
      case "dragend":
        // A native drop may finish dispatching before our deferred membership check.
        if (this.pendingDrop) break;
        this.cleanupDrag();
        break;
      case "blur":
        if (event.target === this.eventTarget) this.suspendDrag();
        break;
    }
  }

  beginDrag(event) {
    this.cleanupDrag();
    if (!this.adapters.isNativeTabDrag(event)) return;
    this.activeDrag = true;
    this.activeHoverDelayMs = this.validatedHoverDelayMs();
    this.activeRecollapseDelayMs = parseNumericSetting(
      "dragHoverDelayMs", this.adapters.getRecollapseDelayMs?.(),
    ) ?? 500;
    this.draggedItems = Array.from(this.adapters.getDraggedItems?.(event) ?? []);
    this.nativeSession = this.adapters.getDragSession?.(event) ?? null;
    this.firstHoverCollapsed = new WeakMap();
    this.firstNativeCollapsed = new WeakMap();
    this.guardedFolders = new WeakSet();
    this.intentionalExpansions = new Set();
  }

  trackHoveredFolder(event) {
    const destination = event.type === "drop" ? undefined : this.adapters.getDestinationHoverFolder?.(event);
    this.trackFolder(destination ?? this.adapters.getTargetFolder(event), destination === undefined);
  }

  suspendDrag() {
    this.cancelHoverTimer();
    for (const folder of this.recollapseTimers.keys()) this.cancelRecollapseTimer(folder);
    for (const folder of this.intentionalExpansions) this.restoreFolder(folder);
    this.hoveredFolder = null;
    this.suspended = true;
  }

  trackFolder(candidate, allowExpansion = true) {
    const folder = this.adapters.isZenFolder(candidate) ? candidate : null;
    const wasDestinationHover = this.destinationHover;
    this.destinationHover = !allowExpansion;
    for (const opened of this.intentionalExpansions) {
      if (this.isWithinFolder(folder, opened)) this.cancelRecollapseTimer(opened);
      else this.scheduleRecollapse(opened);
    }
    if (!allowExpansion) {
      this.cancelHoverTimer();
      this.hoveredFolder = folder;
      if (folder && !this.firstHoverCollapsed.has(folder)) {
        const nativeCollapsed = this.adapters.isFolderCollapsed(folder);
        const initiallyCollapsed = nativeCollapsed || this.adapters.isPathOnlyFolder?.(folder) === true;
        this.firstNativeCollapsed.set(folder, nativeCollapsed);
        this.firstHoverCollapsed.set(folder, initiallyCollapsed);
        if (initiallyCollapsed) this.guardedFolders.add(folder);
      }
      if (folder && this.shouldGuard(folder)) this.keepCollapsed(folder);
      return;
    }
    if (folder === this.hoveredFolder && !wasDestinationHover) {
      if (folder && this.shouldGuard(folder)) this.keepCollapsed(folder);
      return;
    }

    const previous = this.hoveredFolder;
    this.cancelHoverTimer();
    this.hoveredFolder = folder;
    if (previous && this.shouldGuard(previous)) this.keepCollapsed(previous);
    if (!folder) return;

    if (!this.firstHoverCollapsed.has(folder)) {
      const nativeCollapsed = this.adapters.isFolderCollapsed(folder);
      const initiallyCollapsed = nativeCollapsed || this.adapters.isPathOnlyFolder?.(folder) === true;
      this.firstNativeCollapsed.set(folder, nativeCollapsed);
      this.firstHoverCollapsed.set(folder, initiallyCollapsed);
      if (initiallyCollapsed) this.guardedFolders.add(folder);
    }
    if (!this.shouldGuard(folder)) return;

    this.keepCollapsed(folder);
    const timerFolder = folder;
    this.hoverTimer = this.adapters.setTimer(() => {
      this.hoverTimer = null;
      if (
        !this.activeDrag
        || this.suspended
        || this.adapters.isDragSessionCurrent?.(this.nativeSession) === false
        || this.hoveredFolder !== timerFolder
        || !this.shouldGuard(timerFolder)
      ) return;
      this.intentionalExpansions.add(timerFolder);
      this.expandingFolder = timerFolder;
      try {
        if (!this.adapters.beginDragExpansion?.(timerFolder)) {
          this.adapters.setFolderCollapsed(timerFolder, false);
        }
      } catch {
        this.intentionalExpansions.delete(timerFolder);
      } finally {
        this.expandingFolder = null;
      }
    }, this.activeHoverDelayMs);
  }

  validatedHoverDelayMs() {
    const delay = this.adapters.getHoverDelayMs?.();
    return parseNumericSetting("dragHoverDelayMs", delay) ?? DRAG_HOVER_DELAY_MS;
  }

  isWithinFolder(candidate, folder) {
    const seen = new Set();
    for (let current = candidate; current && !seen.has(current);
      current = this.adapters.getParentFolder?.(current)) {
      if (current === folder) return true;
      seen.add(current);
    }
    return false;
  }

  cancelRecollapseTimer(folder) {
    if (!this.recollapseTimers.has(folder)) return;
    this.adapters.clearTimer(this.recollapseTimers.get(folder));
    this.recollapseTimers.delete(folder);
  }

  scheduleRecollapse(folder) {
    if (this.recollapseTimers.has(folder)) return;
    this.recollapseTimers.set(folder, this.adapters.setTimer(() => {
      this.recollapseTimers.delete(folder);
      if (!this.activeDrag || this.isWithinFolder(this.hoveredFolder, folder)) return;
      this.restoreFolder(folder);
    }, this.activeRecollapseDelayMs));
  }

  restoreFolder(folder) {
    this.cancelRecollapseTimer(folder);
    if (!this.intentionalExpansions.delete(folder)) return;
    this.recollapsing = true;
    try {
      if (!this.adapters.cancelDragExpansion?.(folder)) {
        this.adapters.setFolderCollapsed(folder, this.firstNativeCollapsed.get(folder) ?? true);
      }
    } finally { this.recollapsing = false; }
  }

  releaseFolder(folder) {
    if (!folder) return;
    this.adapters.releaseDragExpansion?.(folder);
    this.cancelRecollapseTimer(folder);
    this.intentionalExpansions.delete(folder);
    this.guardedFolders.delete(folder);
    this.firstHoverCollapsed.set(folder, false);
    if (this.hoveredFolder === folder) this.cancelHoverTimer();
  }

  shouldGuard(folder) {
    return this.guardedFolders.has(folder)
      && !this.intentionalExpansions.has(folder);
  }

  keepCollapsed(folder) {
    const expected = this.firstNativeCollapsed.get(folder) ?? true;
    if (this.adapters.isFolderCollapsed(folder) === expected || this.recollapsing) return;
    this.recollapsing = true;
    try {
      this.adapters.setFolderCollapsed(folder, expected);
    } finally {
      this.recollapsing = false;
    }
  }

  interceptExpansion(event) {
    if (!this.activeDrag || this.suspended || this.recollapsing) return;
    const folder = this.adapters.isZenFolder(event.target)
      ? event.target
      : this.adapters.getTargetFolder(event);
    if (!folder || this.expandingFolder === folder) return;
    if (this.intentionalExpansions.has(folder)) {
      // A subsequent external state change takes ownership away from the drag.
      this.releaseFolder(folder);
      return;
    }
    if (!this.shouldGuard(folder)) return;
    event.stopImmediatePropagation?.();
    this.keepCollapsed(folder);
  }

  prepareDrop(event) {
    this.trackHoveredFolder(event);
    this.cancelHoverTimer();
    if (this.hoveredFolder && this.shouldGuard(this.hoveredFolder)) {
      this.keepCollapsed(this.hoveredFolder);
    }
    this.cancelDeferredCleanup();
    for (const folder of this.recollapseTimers.keys()) this.cancelRecollapseTimer(folder);
    const folder = this.hoveredFolder;
    const effect = event.dataTransfer?.dropEffect;
    this.pendingDrop = {
      folder,
      // Copies/adoptions create a different native object. Do not infer success
      // from an arbitrary new child or from the drop event itself.
      candidates: folder && effect === "move"
        ? this.draggedItems.filter(item => !this.adapters.isItemInFolder?.(item, folder))
        : [],
    };
    this.deferredCleanup = this.adapters.defer(() => {
      this.deferredCleanup = null;
      try {
        this.commitDrop();
      } finally {
        this.cleanupDrag();
      }
    });
  }

  commitDrop() {
    const drop = this.pendingDrop;
    if (!drop?.folder || this.adapters.isFolderCollapsed(drop.folder)) return;
    if (!drop.candidates.some(item => this.adapters.isItemInFolder?.(item, drop.folder))) return;
    const committed = [...this.intentionalExpansions]
      .filter(folder => this.isWithinFolder(drop.folder, folder));
    if (!committed.length) return;
    for (const folder of committed) this.releaseFolder(folder);
    this.adapters.commitDragExpansion?.(drop.folder);
  }

  cancelHoverTimer() {
    if (this.hoverTimer === null) return;
    this.adapters.clearTimer(this.hoverTimer);
    this.hoverTimer = null;
  }

  cancelDeferredCleanup() {
    const cancel = this.deferredCleanup;
    this.deferredCleanup = null;
    cancel?.();
  }

  cleanupDrag() {
    this.cancelHoverTimer();
    this.cancelDeferredCleanup();
    for (const folder of this.recollapseTimers.keys()) this.cancelRecollapseTimer(folder);
    for (const folder of this.intentionalExpansions) this.restoreFolder(folder);
    this.activeDrag = false;
    this.suspended = false;
    this.nativeSession = null;
    this.destinationHover = false;
    this.activeHoverDelayMs = null;
    this.activeRecollapseDelayMs = null;
    this.draggedItems = [];
    this.pendingDrop = null;
    this.hoveredFolder = null;
    this.firstHoverCollapsed = new WeakMap();
    this.firstNativeCollapsed = new WeakMap();
    this.guardedFolders = new WeakSet();
    this.intentionalExpansions = new Set();
    this.recollapsing = false;
  }

  destroy() {
    this.cleanupDrag();
    if (!this.started) return;
    this.started = false;
    this.dragStartTarget.removeEventListener("dragstart", this.boundHandleEvent);
    for (const type of COLLAPSED_FOLDER_DRAG_EVENTS) {
      this.eventTarget.removeEventListener(type, this.boundHandleEvent, true);
    }
    this.dragStartTarget = null;
    this.eventTarget = null;
  }
}

export class BetterZenFoldersController {
  constructor(adapters) {
    this.adapters = adapters;
    this.abortController = null;
    this.started = false;
    this.boundDestroy = this.destroy.bind(this);
  }

  start() {
    if (this.started) return;
    this.started = true;
    this.abortController = this.adapters.createAbortController();
    for (const manager of this.adapters.managers) {
      manager.start(this.abortController.signal);
    }
  }

  destroy() {
    if (!this.started) return;
    this.started = false;
    for (const manager of [...this.adapters.managers].reverse()) {
      manager.destroy();
    }
    this.abortController.abort();
  }
}

function browserFolderAncestors(folder) {
  const ancestors = [];
  const visited = new Set([folder]);
  let current = folder.parentFolder ?? folder.parentNode?.closest?.("zen-folder") ?? null;
  while (current && !visited.has(current)) {
    ancestors.push(current);
    visited.add(current);
    current = current.parentFolder ?? current.parentNode?.closest?.("zen-folder") ?? null;
  }
  return ancestors;
}

function browserContextFolder(host, event) {
  for (const target of [event?.target?.triggerNode, event?.explicitOriginalTarget,
    event?.originalTarget, host.document?.popupNode]) {
    const folder = target?.isZenFolder ? target
      : target?.closest?.('zen-folder') ?? target?.group
      ?? target?.parentElement?.group;
    if (folder?.isZenFolder) return folder;
    const row = target?.classList?.contains?.('tab-group-label-container')
      ? target : target?.closest?.('.tab-group-label-container');
    if (row?.parentElement?.isZenFolder) return row.parentElement;
  }
  return null;
}

function browserWorkspaceId(folder) {
  return folder.workspaceId
    ?? folder.workspace?.id
    ?? folder.getAttribute?.("zen-workspace-id")
    ?? null;
}

function browserSplitWrapper(host, tab) {
  const candidate = tab?.splitview
    ?? (host.gBrowser?.isSplitViewWrapper?.(tab?.group) ? tab.group : null);
  return host.gBrowser?.isSplitViewWrapper?.(candidate) ? candidate : null;
}

function browserDirectItems(host, folder, directItem) {
  const children = folder?.allItems
    ?? Array.from(directItem?.parentElement?.children ?? []);
  return Array.from(children).filter(item =>
    item?.isZenFolder
    || host.gBrowser?.isTab?.(item)
    || host.gBrowser?.isSplitViewWrapper?.(item)
    // Zen draws an intact split as one group row inside its folder.
    || (folder && host.gBrowser?.isTabGroup?.(item) && item.hasAttribute?.("split-view-group"))
  );
}

function browserGroupTabsForClose(host, folder) {
  const tabs = [];
  const seenItems = new Set();
  const visit = item => {
    if (!item || seenItems.has(item)) return;
    seenItems.add(item);
    if (host.gBrowser?.isTab?.(item) === true) {
      tabs.push(item);
      return;
    }
    if (host.gBrowser?.isSplitViewWrapper?.(item) === true) {
      for (const tab of item.tabs ?? []) visit(tab);
      return;
    }
    if (item.isZenFolder === true) {
      for (const child of item.allItems ?? []) visit(child);
    }
  };
  for (const item of folder?.allItems ?? folder?.tabs ?? []) visit(item);
  return tabs;
}

function browserLiveManager(host) {
  try {
    const importer = host.ChromeUtils ?? globalThis.ChromeUtils;
    return importer?.importESModule?.(
      "resource:///modules/zen/ZenLiveFoldersManager.sys.mjs",
    )?.ZenLiveFoldersManager ?? null;
  } catch {
    return null;
  }
}

// This window first, then the other windows Zen keeps in sync with it, chosen as
// Zen 1.25's own ZenWindowSync chooses the windows it writes (#browserWindows and
// #runOnAllWindows): BrowserWindowTracker's windows that SessionStore tracks, not
// closed or closing, not private or unsynced, with the same gZenWindowSync. Zen writes
// them whatever zen.window-sync.enabled says, so the pref plays no part. (Until 0.3.38
// this required __SSi, which Zen 1.25 windows no longer have, so it only ever returned
// this window.) This window must pass the same checks first. Anything missing or
// throwing: this window alone, as 0.3.38 behaved.
function browserSynchronizedWindows(host) {
  try {
    const owner = host.gZenWindowSync, session = host.SessionStore;
    const synced = win => Boolean(win) && win.closed !== true && !win._zenClosingWindow
      && win.gZenWindowSync === owner && win.gZenWorkspaces?.privateWindowOrDisabled === false
      && Boolean(session.getWindowId(win));
    if (!owner || !synced(host)) return [host];
    const tracker = host.BrowserWindowTracker ?? (host.ChromeUtils ?? globalThis.ChromeUtils)
      ?.importESModule?.("resource:///modules/BrowserWindowTracker.sys.mjs")?.BrowserWindowTracker;
    return [host, ...[...(tracker?.orderedWindows ?? [])].filter(win => win !== host && synced(win))];
  } catch {
    return [host];
  }
}

function browserFolderIdOccupied(host, manager, id) {
  for (const browserWindow of browserSynchronizedWindows(host)) {
    if (browserWindow.document?.getElementById?.(id)) return true;
  }
  if (manager?.liveFolders?.has?.(id)) return true;
  if (manager?.dismissedItems) {
    for (const itemId of manager.dismissedItems) {
      if (itemId.startsWith(`${id}:`)) return true;
    }
  }
  return false;
}

function browserProviderValidators(manager) {
  if (typeof manager?.registry?.keys !== "function") return new Map();
  const validators = new Map();
  for (const type of manager.registry.keys()) {
    const validator = trustedBrowserProviderValidator(type);
    if (validator) validators.set(type, validator);
  }
  return validators;
}

function browserLiveState(manager, folder) {
  const provider = manager?.getFolder?.(folder?.id);
  const providerType = provider?.constructor?.type;
  if (!provider || !isNonEmptyString(providerType)) {
    return null;
  }
  const serializedState = JSON.stringify(provider.serialize());
  return trustedBrowserLiveData(providerType, serializedState)
    ? { providerType, serializedState }
    : null;
}

function remapDismissedItems(snapshot, folderId) {
  if (!Array.isArray(snapshot.dismissed)) return [];
  const prefix = `${snapshot.id}:`;
  return snapshot.dismissed.map(itemId => `${folderId}:${itemId.slice(prefix.length)}`);
}

function browserLiveProviderPreflight(manager, snapshot) {
  if (!manager) throw new Error("Zen live-folder manager is unavailable");
  const ProviderClass = manager.registry?.get(snapshot.live.providerType);
  if (typeof ProviderClass !== "function") {
    throw new Error(`registered Zen live-folder provider is unavailable: ${snapshot.live.providerType}`);
  }
  const validator = trustedBrowserProviderValidator(snapshot.live.providerType);
  if (!validator) {
    throw new Error(`registered Zen live-folder provider has no trusted schema: ${snapshot.live.providerType}`);
  }
  const data = trustedBrowserLiveData(
    snapshot.live.providerType,
    snapshot.live.serializedState,
  );
  if (!data) {
    throw new Error(`validated Zen live-folder settings are incompatible: ${snapshot.live.providerType}`);
  }
  return { ProviderClass, data };
}

function restoreBrowserLiveProvider(manager, folder, snapshot, ownedLiveStates) {
  const { ProviderClass, data } = browserLiveProviderPreflight(manager, snapshot);

  if (manager.liveFolders.has(folder.id)) {
    throw new Error(`Zen live-folder ID is already manager-owned: ${folder.id}`);
  }
  const provider = new ProviderClass({ id: folder.id, state: data.state, manager });
  const dismissedItems = remapDismissedItems(snapshot, folder.id)
    .filter(itemId => !manager.dismissedItems.has(itemId));
  manager.liveFolders.set(folder.id, provider);
  ownedLiveStates.set(folder, { provider, dismissedItems });
  for (const itemId of dismissedItems) manager.dismissedItems.add(itemId);
  return provider;
}

function startBrowserRestoredLiveProvider(manager, folder, provider, tabsState, ownedLiveStates) {
  if (
    manager?.liveFolders?.get(folder.id) !== provider
    || ownedLiveStates.get(folder)?.provider !== provider
  ) {
    throw new Error(`Zen live-folder provider ownership changed before start: ${folder.id}`);
  }
  provider.tabsState = tabsState.map(state => ({ ...state }));
  try {
    provider.start();
    manager.saveState();
    return provider;
  } catch (error) {
    try { provider.stop?.(); } catch {}
    throw error;
  }
}

async function rollbackBrowserCreatedFolder(
  host,
  manager,
  folder,
  ownedFolders,
  ownedLiveStates,
  colorManager,
  ownedColorStates,
) {
  if (!ownedFolders.has(folder)) return false;
  const failures = [];
  const liveOwnership = ownedLiveStates.get(folder);
  let managerChanged = false;
  if (liveOwnership) {
    try { liveOwnership.provider.stop?.(); } catch {}
    if (manager?.liveFolders?.get(folder.id) === liveOwnership.provider) {
      manager.liveFolders.delete(folder.id);
      managerChanged = true;
    }
    for (const itemId of liveOwnership.dismissedItems) {
      if (manager.dismissedItems.delete(itemId)) managerChanged = true;
    }
  }
  if (managerChanged) {
    try { manager.saveState?.(); } catch {}
  }
  const colorState = ownedColorStates.get(folder);
  if (colorState) {
    try {
      if (colorManager?.restoreLedgerState?.(folder, colorState) !== true) {
        throw new Error(`folder colour rollback was rejected: ${folder.id}`);
      }
    } catch (cause) {
      failures.push(new Error(`failed to roll back folder colour ${folder.id}`, { cause }));
    }
  }
  try {
    if (host.document?.getElementById?.(folder.id) === folder) await folder.delete();
  } catch (cause) {
    failures.push(new Error(`failed to delete transaction-created folder ${folder.id}`, { cause }));
  }
  ownedLiveStates.delete(folder);
  ownedColorStates.delete(folder);
  ownedFolders.delete(folder);
  if (failures.length) {
    throw new AggregateError(failures, `failed to roll back created folder ${folder.id}`);
  }
  return true;
}

export function createBrowserFolderColorAdapters(host) {
  const prefs = host.Services?.prefs;
  const observers = new Map();
  return {
    readLedger: () => prefs?.getStringPref?.(FOLDER_COLOR_LEDGER_PREF, "") ?? "",
    readBindings: () => prefs?.getStringPref?.(FOLDER_COLOR_BINDINGS_PREF, "") ?? "",
    writeBindings: value => {
      if (typeof prefs?.setStringPref !== 'function') throw Error('Firefox string preference storage is unavailable');
      prefs.setStringPref(FOLDER_COLOR_BINDINGS_PREF, value);
    },
    writeLedger: value => {
      if (typeof prefs?.setStringPref !== "function") {
        throw new Error("Firefox string preference storage is unavailable");
      }
      prefs.setStringPref(FOLDER_COLOR_LEDGER_PREF, value);
    },
    addLedgerObserver: callback => {
      if (typeof prefs?.addObserver !== "function") return;
      const observer = {
        observe: (_subject, topic, property) => {
          if (
            topic === "nsPref:changed"
            && [FOLDER_COLOR_LEDGER_PREF, FOLDER_COLOR_BINDINGS_PREF, "folder-colors.v1", "folder-color-presets.v1"].includes(property)
          ) callback();
        },
      };
      observers.set(callback, observer);
      prefs.addObserver(FOLDER_COLOR_LEDGER_PREF, observer);
      prefs.addObserver(FOLDER_COLOR_BINDINGS_PREF, observer);
    },
    removeLedgerObserver: callback => {
      const observer = observers.get(callback);
      if (!observer) return;
      observers.delete(callback);
      prefs?.removeObserver?.(FOLDER_COLOR_LEDGER_PREF, observer);
      prefs?.removeObserver?.(FOLDER_COLOR_BINDINGS_PREF, observer);
    },
    now: () => Date.now(),
    listFolders: () => Array.from(host.document?.querySelectorAll?.("zen-folder") ?? []),
    tabContainer: () => host.gBrowser?.tabContainer ?? null,
    createMutationObserver: callback => typeof host.MutationObserver === "function"
      ? new host.MutationObserver(callback)
      : null,
    getFolderId: folder => {
      const id = folder?.id;
      return id === null || id === undefined || id === "" ? null : String(id);
    },
    isFolder: folder => folder?.isZenFolder === true,
    projectColor: (folder, color) => {
      // Reconciliation reprojects every folder on each structural change; an
      // unchanged colour must not dirty the folder's style or attributes.
      if (folder.getAttribute?.("data-better-zen-folders-color") !== color) {
        folder.setAttribute?.("data-better-zen-folders-color", color);
      }
      setStylePropertyIfChanged(folder.style, "--better-zen-folders-custom-color", color);
      setStylePropertyIfChanged(folder.style, "--better-zen-folders-folder-color", color);
    },
    clearProjectedColor: folder => {
      folder.removeAttribute?.("data-better-zen-folders-color");
      folder.style?.removeProperty?.("--better-zen-folders-custom-color");
      folder.style?.removeProperty?.("--better-zen-folders-folder-color");
    },
    dispatchColorChanged: (folder, color) => {
      if (typeof host.CustomEvent !== "function") return;
      folder.dispatchEvent?.(new host.CustomEvent("BetterZenFolderColorChanged", {
        bubbles: true,
        detail: { color },
      }));
    },
    warn: message => host.console?.warn?.(message),
  };
}

const FOLDER_COLOR_MENU_ITEM_ID = "better-zen-folders-folder-colour";
const FOLDER_COLOR_PANEL_ID = "better-zen-folders-colour-panel";
const OWNED_COLOR_UI_ATTRIBUTE = "data-better-zen-folders-colour-owned";
// Only commands created by BZF are eligible. Native New Subfolder is intercepted,
// not owned; Sticky is a functional checkbox and never enters this icon channel.
const BZF_ICON_COMMANDS = new Set(["better-zen-folders-folder-colour", "better-zen-folders-new-tab-menu", "better-zen-folders-copy-drag-diagnostics", "better-zen-folders-move-folder",
  ...['pin-url','reset-url','edit-url','update-url','url-pin-menu'].map(name => `better-zen-folders-${name}`),
  'context_unpinTab','context_unpinSelectedTabs']);
const BZF_COMMAND_ICON_STATE = new WeakMap();
const BZF_COMMAND_ICON_MODE = "data-better-zen-folders-command-icon-mode";
const BZF_COMMAND_IMAGE = "--better-zen-folders-command-image";

// The Sticky command shows the sidebar's own Sticky sign as its state: a
// faint dotted line under the icon when off, a solid line in the folder's
// colour when on (or the folded corner, outlined or filled). There is no tick,
// so its words line up with the other commands. The item stays a checkbox
// with a real checked state, which is what screen readers announce. With
// icons off it keeps the plain native tick instead.
const STICKY_MENU_ITEM_IDS = ['better-zen-folders-sticky-tab', 'better-zen-folders-sticky-folder'];
const STICKY_MENU_COLOR = '--better-zen-folders-sticky-menu-color';

export function setStickyMenuDecoration(item, mode, host = item?.ownerDocument?.defaultView, marker = 'underline') {
  if (!item || !STICKY_MENU_ITEM_IDS.includes(item.id)) return;
  const selector = ':scope > .better-zen-folders-sticky-menu-mark';
  if (!['mod', 'compatibility'].includes(mode)) {
    item.querySelector?.(selector)?.remove();
    item.removeAttribute?.('data-bzf-sticky-state');
    return;
  }
  const state = item.hasAttribute?.('checked') ? 'on' : 'off';
  if (item.getAttribute?.('data-bzf-sticky-state') !== state) item.setAttribute('data-bzf-sticky-state', state);
  // Gecko builds these children lazily and clears its initial child content.
  // Render first, then put the decoration between the check slot and labels.
  // The labels flex to fill the row; anything after them lands at the far edge.
  item.render?.();
  const label = item.querySelector?.(':scope > .menu-text, :scope > .menu-highlightable-text');
  if (!label || !host?.document?.createElementNS) return;
  const svgNamespace = 'http://www.w3.org/2000/svg';
  let mark = item.querySelector(selector);
  if (!mark) {
    mark = host.document.createElementNS(svgNamespace, 'svg');
    mark.setAttribute('class', 'better-zen-folders-sticky-menu-mark');
    mark.setAttribute('viewBox', '0 0 16 16');
    mark.setAttribute('width', '16');
    mark.setAttribute('height', '16');
    mark.setAttribute('aria-hidden', 'true');
    mark.setAttribute('focusable', 'false');
    mark.setAttribute('pointer-events', 'none');
  }
  const style = marker === 'corner' ? 'corner' : 'underline';
  if (mark.getAttribute('data-bzf-sticky-marker') !== style) {
    mark.replaceChildren();
    mark.setAttribute('data-bzf-sticky-marker', style);
    const path = (className, d) => {
      const node = host.document.createElementNS(svgNamespace, 'path');
      node.setAttribute('class', className);
      node.setAttribute('d', d);
      mark.appendChild(node);
    };
    if (style === 'corner') {
      path('better-zen-folders-sticky-menu-sign', 'M4.4 2H11.1Q14 2 12 4L4 12Q2 14 2 11.1V4.4Q2 2 4.4 2Z');
    } else {
      path('better-zen-folders-sticky-menu-glyph', item.id.endsWith('-folder')
        ? 'M2.5 9.5V3.6Q2.5 2.5 3.6 2.5H6.2L7.7 4.2H12.4Q13.5 4.2 13.5 5.3V9.5Q13.5 10.6 12.4 10.6H3.6Q2.5 10.6 2.5 9.5Z'
        : 'M3.6 2.5H12.4Q13.5 2.5 13.5 3.6V9.5Q13.5 10.6 12.4 10.6H3.6Q2.5 10.6 2.5 9.5V3.6Q2.5 2.5 3.6 2.5Z');
      path('better-zen-folders-sticky-menu-sign', 'M2.5 14H13.5');
    }
  }
  if (mark.nextElementSibling !== label) item.insertBefore(mark, label);
}

// The folder colour the sidebar's Sticky sign uses for this item, or null
// for the text colour. Read once each time the menu opens.
export function stickyMenuColor(target, host = target?.ownerDocument?.defaultView) {
  const element = target?.isZenFolder ? target : target?.localName === 'tab' ? target
    : target?.querySelector?.('tab') ?? target;
  try {
    const value = host?.getComputedStyle?.(element)?.getPropertyValue?.('--better-zen-folders-folder-color')?.trim();
    return value ? value : null;
  } catch {
    return null;
  }
}

export function setBzfCommandIcon(item, image, mode, host = item?.ownerDocument?.defaultView) {
  if (!item || !BZF_ICON_COMMANDS.has(item.id || item.getAttribute?.("id"))
    || ["checkbox", "radio"].includes(item.getAttribute?.("type"))) return;
  const state = BZF_COMMAND_ICON_STATE.get(item);
  const slot = item.querySelector?.(":scope > .menu-icon");
  // A submenu (<menu>) shows its icon slot only with menu-iconic; menuitem-iconic
  // leaves it hidden (toolkit menu.css). Its ::after is the native submenu arrow.
  const submenu = item.localName === "menu";
  const iconicClass = submenu ? "menu-iconic" : "menuitem-iconic";
  if (state) {
    const currentImage = item.getAttribute("image");
    const source = slot?.getAttribute?.("srcset") ?? null;
    if (state.mode === "mod" && currentImage === state.image) {
      if (state.previousImage === null) item.removeAttribute("image");
      else item.setAttribute("image", state.previousImage);
      // Attribute inheritance must not erase a later direct-slot writer.
      if (source && source !== state.image) slot.setAttribute("srcset", source);
    }
    if (state.addedClass && (!currentImage || currentImage === state.image)
      && !slot?.getAttribute?.("src")
      && (!source || source === state.image)) item.classList?.remove?.(iconicClass);
    if (item.getAttribute(BZF_COMMAND_ICON_MODE) === state.mode) item.removeAttribute(BZF_COMMAND_ICON_MODE);
    if (state.mode === "compatibility" && item.style?.getPropertyValue?.(BZF_COMMAND_IMAGE) === state.cssImage) {
      if (state.previousCss) item.style.setProperty(BZF_COMMAND_IMAGE, state.previousCss, state.previousPriority);
      else item.style.removeProperty(BZF_COMMAND_IMAGE);
    }
    BZF_COMMAND_ICON_STATE.delete(item);
  }
  if (!["mod", "compatibility"].includes(mode)) return;
  // Preserve existing native images, including direct native-slot writers.
  if (item.getAttribute("image") || slot?.getAttribute?.("src") || slot?.getAttribute?.("srcset")) return;
  // Yield to external slot/pseudo painting. CMI's background is handled by the
  // compatibility CSS cascade, without guessing a pack or copying its spacing.
  if (host?.getComputedStyle) {
    const painted = value => value && !["none", "normal", "auto", "initial", "unset", '""'].includes(value.trim());
    try {
      for (const node of [item, slot].filter(Boolean)) {
        const style = host.getComputedStyle(node);
        const properties = ["list-style-image", "mask-image", "content", "--menuitem-icon"];
        if (node === slot || mode === "mod") properties.push("background-image");
        if (properties.some(key => painted(style.getPropertyValue(key)))) return;
      }
      for (const pseudo of submenu ? ["::before"] : ["::before", "::after"]) {
        const style = host.getComputedStyle(item, pseudo);
        // A hidden pseudo paints nothing: macOS gives every row of a popup with a
        // checkbox gutter an invisible checkmark ::before, which is not an icon.
        if (style.getPropertyValue("display").trim() === "none"
          || ["hidden", "collapse"].includes(style.getPropertyValue("visibility").trim())) continue;
        if (["content", "background-image", "mask-image"].some(key => painted(style.getPropertyValue(key)))) return;
      }
    } catch { return; }
  }
  const next = {mode, image, previousImage:item.getAttribute("image"),
    addedClass:mode === "mod" && !item.classList?.contains?.(iconicClass),
    cssImage:`url("${image}")`, previousCss:item.style?.getPropertyValue?.(BZF_COMMAND_IMAGE) ?? "",
    previousPriority:item.style?.getPropertyPriority?.(BZF_COMMAND_IMAGE) ?? ""};
  BZF_COMMAND_ICON_STATE.set(item, next);
  item.setAttribute(BZF_COMMAND_ICON_MODE, mode);
  if (mode === "mod") {
    item.classList?.add?.(iconicClass);
    item.setAttribute("image", image);
  } else {
    item.style?.setProperty?.(BZF_COMMAND_IMAGE, next.cssImage);
  }
}

export function createBrowserFolderColorMenuAdapters(host, preferences = null) {
  const document = host.document;
  const xhtmlNamespace = "http://www.w3.org/1999/xhtml";
  let commandIconMode = preferences?.get?.("commandIconMode") ?? "mod";
  let panel = null;
  let input = null;
  let customButton = null;
  let resetButton = null;
  let copyDiagnosticButton = null;
  let copyDiagnosticStatus = null;
  let colourPanelContent = null;
  let diagnosticCopyGeneration = 0;
  let swatchButtons = [];
  const paletteSubscriptions = [];
  let activePicker = null;
  let customPickerGeneration = 0;
  let colourDiagnosticSequence = (Array.isArray(host.__betterZenFoldersColourDiagnostics)
    ? host.__betterZenFoldersColourDiagnostics : []).reduce((last, record) =>
    Number.isSafeInteger(record?.diagnosticId) ? Math.max(last, record.diagnosticId) : last, 0);
  let colourDiagnosticLifetime = 0;
  let latestColourDiagnostic = null;
  const colourDiagnosticFrames = new Set();
  const maxColourDiagnosticRecords = 200;
  const diagnosticRecords = () => Array.isArray(host.__betterZenFoldersColourDiagnostics)
    ? host.__betterZenFoldersColourDiagnostics : [];
  const updateSwatches = () => {
    if (!activePicker) return;
    const palette = folderColorSwatches(preferences);
    const color = normalizeFolderColor(typeof activePicker.actions.read === 'function'
      ? activePicker.actions.read() : activePicker.initialColor);
    const preset = activePicker.actions.readPreset?.();
    for (const [index, swatch] of swatchButtons.entries()) {
      const [name, value] = palette[index];
      swatch.setAttribute('aria-label', `${name} folder colour`);
      swatch.setAttribute('title', name);swatch.setAttribute('tooltiptext', name);
      swatch.setAttribute('data-better-zen-folders-colour-swatch', value);
      swatch.style?.setProperty?.('--better-zen-folders-swatch-color', value);
      const selected = typeof activePicker.actions.readPreset === 'function' ? preset === index + 1 : color === value;
      swatch.setAttribute('aria-pressed', String(selected));
      swatch.toggleAttribute('data-better-zen-folders-colour-selected', selected);
    }
    input.value = color ?? '#808080';
    panel?.style?.setProperty?.('--better-zen-folders-picker-color',input.value);
    resetButton.disabled = color === null;
    resetButton.setAttribute('aria-disabled', String(color === null));
  };
  const releaseActivePicker = () => {
    activePicker?.folder?.removeEventListener?.('BetterZenFolderColorChanged', updateSwatches);
    activePicker = null;
  };
  const diagnosticComputed = (node, pseudo = null) => {
    try { return node ? host.getComputedStyle?.(node, pseudo) ?? null : null; }
    catch { return null; }
  };
  const diagnosticFocus = () => {
    try { return typeof document.hasFocus === "function" ? document.hasFocus() : null; }
    catch { return null; }
  };
  const captureColourDiagnostic = picker => {
    const folder = picker.folder;
    const svg = folder?.querySelector?.(DIRECT_FOLDER_ICON_SVG_SELECTOR);
    const resources = new Map();
    const tokens = picker.diagnosticResources;
    const safePaint = value => String(value ?? "").replace(
      /url\(\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|([^)]*))\s*\)/gi,
      (_match, quoted, single, bare) => {
        const address = (quoted ?? single ?? bare).trim();
        if (!tokens.has(address)) tokens.set(address, `resource-${tokens.size + 1}`);
        const token = tokens.get(address);
        resources.set(token, address);
        return `url(${token})`;
      });
    const styleValues = (node, fields, pseudo = null) => {
      const style = diagnosticComputed(node, pseudo);
      return Object.fromEntries(fields.map(([key, property]) =>
        [key, safePaint(style?.getPropertyValue?.(property))]));
    };
    const effects = [["filter", "filter"], ["opacity", "opacity"], ["transform", "transform"],
      ["backdropFilter", "backdrop-filter"], ["mixBlendMode", "mix-blend-mode"],
      ["backgroundColor", "background-color"], ["backgroundImage", "background-image"]];
    const element = node => /^(?:svg|rect|path|g|image|ellipse|div|hbox|vbox|box|window|html|body|zen-folder|tab-group|zen-workspace|arrowscrollbox|scrollbox|toolbar|toolbox)$/.test(node?.localName)
      ? node.localName : "other";
    const ancestorPaint = [];
    for (let node = svg?.parentElement ?? folder; node; node = node.parentElement) {
      ancestorPaint.push({element: element(node), ...styleValues(node, effects),
        before: styleValues(node, effects, "::before")});
    }
    let rect = null;
    try {
      const bounds = svg?.getBoundingClientRect?.();
      if (bounds) rect = Object.fromEntries(["x", "y", "width", "height"].map(key =>
        [key, Number.isFinite(bounds[key]) ? bounds[key] : null]));
    } catch { /* Detached layout is unknown, not zero geometry. */ }
    const descendantPaint = Array.from(svg?.querySelectorAll?.(
      ".front, .back, .icon, .icon image, .dots, .dots > *") ?? []).map(node => ({
      element: element(node), part: String(node.getAttribute?.("class") ?? "").split(/\s+/)
        .filter(part => /^(?:front|back|icon|dots)$/.test(part)).join(" "),
      ...styleValues(node, [["fill", "fill"], ["fillOpacity", "fill-opacity"],
        ["stroke", "stroke"], ["strokeOpacity", "stroke-opacity"], ["filter", "filter"],
        ["opacity", "opacity"], ["transform", "transform"], ["display", "display"], ["visibility", "visibility"]]),
    }));
    const svgPaint = styleValues(svg, [["iconFilter", "filter"], ["iconOpacity", "opacity"], ["transform", "transform"]]);
    const gradientResources = [];
    for (const [resource, address] of resources) {
      const entry = {resource, resolvedNode: null, resolution: "external-or-unresolved"};
      try {
        const base = new URL(document.documentURI);
        const reference = new URL(address, base);
        const id = decodeURIComponent(reference.hash.slice(1));
        base.hash = ""; reference.hash = "";
        if (id && base.href === reference.href) {
          const target = document.getElementById(id);
          entry.resolution = target ? "local-non-gradient" : "missing";
          if (["linearGradient", "radialGradient"].includes(target?.localName)) {
            if (!picker.diagnosticNodes.has(target)) {
              picker.diagnosticNodes.set(target, `node-${++picker.diagnosticNodeSequence}`);
            }
            Object.assign(entry, {resolution: "local-gradient", type: target.localName,
              resolvedNode: picker.diagnosticNodes.get(target),
              insideSvg: svg?.contains?.(target) === true,
              matches: Array.from(document.querySelectorAll?.("linearGradient[id], radialGradient[id]") ?? [])
                .filter(node => node.id === id).length});
            for (const key of ["x1", "x2", "y1", "y2", "cx", "cy", "r", "fx", "fy"]) {
              const value = target.getAttribute?.(key);
              entry[key] = typeof value === "string" && /^[\d.eE+%\s,-]+$/.test(value) ? value : null;
            }
            entry.gradientUnits = ["userSpaceOnUse", "objectBoundingBox"].includes(target.getAttribute?.("gradientUnits"))
              ? target.getAttribute("gradientUnits") : null;
            const transform = target.getAttribute?.("gradientTransform") ?? "";
            entry.gradientTransform = /^(?:(?:matrix|translate|scale|rotate|skewX|skewY)\([\d.eE+\s,()-]+\)\s*)*$/.test(transform) ? transform : null;
            entry.stops = Array.from(target.querySelectorAll?.("stop") ?? []).map(stop => {
              const offset = stop.getAttribute?.("offset");
              return {offset: typeof offset === "string" && /^[\d.eE+%-]+$/.test(offset) ? offset : null,
                ...styleValues(stop, [["color", "stop-color"], ["opacity", "stop-opacity"]])};
            });
          }
        }
      } catch { /* No resource is fetched or its URL exported. */ }
      gradientResources.push(entry);
    }
    let persistenceReadStatus = "unavailable", persistedColor = null;
    if (typeof host.Services?.prefs?.getStringPref === "function" && folder?.id) {
      try {
        const raw = host.Services.prefs.getStringPref(FOLDER_COLOR_LEDGER_PREF, "");
        const ledger = raw === "" ? {version: FOLDER_COLOR_RECORD_VERSION, entries: []} : JSON.parse(raw);
        if (ledger?.version !== FOLDER_COLOR_RECORD_VERSION || !Array.isArray(ledger.entries)) {
          persistenceReadStatus = "invalid";
        } else {
          const entries = ledger.entries.filter(entry => entry?.id === String(folder.id));
          persistedColor = entries.length ? normalizeFolderColor(entries[0].color) : null;
          persistenceReadStatus = entries.length > 1 || (entries.length && !persistedColor) ? "invalid" : "read";
          if (persistenceReadStatus === "invalid") persistedColor = null;
        }
      } catch { persistenceReadStatus = "error"; }
    }
    const build = String(host.Services?.appinfo?.appBuildID ?? "");
    return {
      time: Date.now(), diagnosticBuild: "0.3.57 / preset-links", browserBuild: /^\d{14}$/.test(build) ? build : null,
      storedColor: picker.actions.read?.() ?? null, persistenceReadStatus, persistedColor,
      linkedPreset: picker.actions.readPreset?.() ?? null,
      projectedColor: normalizeFolderColor(folder?.style?.getPropertyValue?.("--better-zen-folders-custom-color")),
      ...styleValues(folder, [["guideColor", "--better-zen-folders-folder-color"],
        ["frontColor", "--zen-folder-front-bgcolor"], ["backColor", "--zen-folder-behind-bgcolor"], ["strokeColor", "--zen-folder-stroke"]]),
      iconFilter: svgPaint.iconFilter, iconOpacity: svgPaint.iconOpacity, descendantPaint, ancestorPaint, gradientResources,
      outerSvg: {rect, transform: svgPaint.transform,
        state: ["open", "close", "closed"].includes(svg?.getAttribute?.("state")) ? svg.getAttribute("state") : null,
        active: svg?.getAttribute?.("active") === "true"},
      targetConnected: folder?.isConnected !== false, svgReplaced: svg !== picker.diagnosticSvg,
      focused: diagnosticFocus(), frameSampling: typeof host.requestAnimationFrame === "function" ? "available" : "unavailable",
    };
  };
  const diagnosticJson = () => {
    const fields = ["phase", "time", "initial", "returnedColorRaw", "returnedColor",
      "storedColor", "persistenceReadStatus", "persistedColor", "projectedColor", "linkedPreset",
      "guideColor", "frontColor", "backColor", "strokeColor", "iconFilter", "iconOpacity",
      "frameSampling", "frameTime", "applyResult", "diagnosticId", "diagnosticBuild", "browserBuild",
      "targetConnected", "svgReplaced", "focused", "settleStatus"];
    const paintFields = ["element", "part", "fill", "fillOpacity", "stroke", "strokeOpacity",
      "filter", "opacity", "transform", "display", "visibility"];
    const select = (record, keys) => Object.fromEntries(keys.filter(key =>
      Object.hasOwn(record, key)).map(key => {
      const value = record[key];
      if (key === "resolvedNode") return [key, typeof value === "string" && /^node-\d+$/.test(value) ? value : null];
      if (key === "part") return [key, String(value ?? "").split(/\s+/)
        .filter(part => /^(?:front|back|icon|dots)$/.test(part)).join(" ")];
      if (typeof value === "string") {
        if (key === "returnedColorRaw" && !/^\s*(?:#[a-f0-9]{3,8})?\s*$/i.test(value)) {
          return [key, "[non-colour value]"];
        }
        // Computed SVG fill/filter can contain a document URL plus a gradient ID.
        return [key, value.replace(/url\(\s*(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^)]*)\s*\)/gi,
          match => /^url\(resource-\d+\)$/.test(match) ? match : "url([redacted])")
          .replace(/\b[a-z][a-z0-9+.-]*:(?:\/\/)?[^\s)]+/gi, "[redacted]")];
      }
      return [key, typeof value === "number" || typeof value === "boolean" ? value : null];
    }));
    return JSON.stringify(diagnosticRecords().slice(-maxColourDiagnosticRecords).map(record => ({
      ...select(record, fields),
      descendantPaint: Array.isArray(record.descendantPaint)
        ? record.descendantPaint.map(paint => select(paint, paintFields)) : [],
      ancestorPaint: Array.isArray(record.ancestorPaint) ? record.ancestorPaint.map(paint => ({
        ...select(paint, ["element", "filter", "opacity", "transform", "backdropFilter", "mixBlendMode", "backgroundColor", "backgroundImage"]),
        before: select(paint.before ?? {}, ["filter", "opacity", "transform", "backdropFilter", "mixBlendMode", "backgroundColor", "backgroundImage"]),
      })) : [],
      outerSvg: record.outerSvg ? {...select(record.outerSvg, ["state", "active", "transform"]),
        rect: record.outerSvg.rect ? select(record.outerSvg.rect, ["x", "y", "width", "height"]) : null} : null,
      gradientResources: Array.isArray(record.gradientResources) ? record.gradientResources.map(resource => ({
        ...select(resource, ["resource", "resolvedNode", "resolution", "type", "insideSvg", "matches", "gradientUnits", "gradientTransform",
          "x1", "x2", "y1", "y2", "cx", "cy", "r", "fx", "fy"]),
        stops: Array.isArray(resource.stops) ? resource.stops.map(stop => select(stop, ["offset", "color", "opacity"])) : [],
      })) : [],
    })), null, 2);
  };
  const refreshDiagnosticCopy = () => {
    diagnosticCopyGeneration++;
    const hasRecords = diagnosticRecords().length > 0;
    if (hasRecords && !copyDiagnosticButton && colourPanelContent) {
      copyDiagnosticButton = makeCommandButton("Copy Colour Diagnostic", "copy-diagnostic", copyDiagnostic);
      copyDiagnosticStatus = document.createElementNS(xhtmlNamespace, "div");
      copyDiagnosticStatus.setAttribute("data-better-zen-folders-colour-copy-status", "true");
      copyDiagnosticStatus.setAttribute("role", "status");
      copyDiagnosticStatus.setAttribute("aria-live", "polite");
      colourPanelContent.appendChild(copyDiagnosticButton);
      colourPanelContent.appendChild(copyDiagnosticStatus);
    }
    if (!copyDiagnosticButton) return;
    copyDiagnosticButton.hidden = !hasRecords;
    copyDiagnosticButton.disabled = !hasRecords;
    copyDiagnosticButton.setAttribute("aria-disabled", String(!hasRecords));
    // The shared command style has display:flex, which can override HTML hidden.
    if (hasRecords) copyDiagnosticButton.style.removeProperty("display");
    else copyDiagnosticButton.style.setProperty("display", "none", "important");
    if (copyDiagnosticStatus) {
      copyDiagnosticStatus.hidden = true;
      copyDiagnosticStatus.textContent = "";
    }
  };
  const copyDiagnostic = async () => {
    if (!activePicker || !copyDiagnosticButton || !copyDiagnosticStatus || copyDiagnosticButton.hidden
      || copyDiagnosticButton.disabled || host.closed || !diagnosticRecords().length) return;
    const generation = ++diagnosticCopyGeneration;
    const lifetime = colourDiagnosticLifetime;
    const button = copyDiagnosticButton;
    const status = copyDiagnosticStatus;
    button.disabled = true;
    button.setAttribute("aria-disabled", "true");
    status.hidden = false;
    status.textContent = "Copying colour diagnostic…";
    let copied = false;
    try {
      latestColourDiagnostic?.trace("copy");
      const text = diagnosticJson();
      const classes = host.Cc ?? host.Components?.classes;
      const interfaces = host.Ci ?? host.Components?.interfaces;
      const factory = classes?.["@mozilla.org/widget/clipboardhelper;1"];
      let result;
      if (factory && interfaces?.nsIClipboardHelper) {
        // Native nsIClipboardHelper.copyString is void; XPCOM failure throws.
        result = await factory.getService(interfaces.nsIClipboardHelper).copyString(text);
      } else if (typeof host.navigator?.clipboard?.writeText === "function") {
        result = await host.navigator.clipboard.writeText(text);
      } else throw new Error("Clipboard unavailable");
      copied = result !== false;
    } catch { /* Report rejection; never retry through a second clipboard writer. */ }
    if (generation !== diagnosticCopyGeneration || lifetime !== colourDiagnosticLifetime
      || button !== copyDiagnosticButton || !panel?.parentElement || host.closed) return;
    button.disabled = false;
    button.setAttribute("aria-disabled", "false");
    status.textContent = copied ? "Colour diagnostic copied." : "Could not copy. Try again.";
  };

  const hidePanel = () => panel?.hidePopup?.();
  const makeCommandButton = (label, action, onCommand, { customPreview = false } = {}) => {
    const button = document.createElementNS(xhtmlNamespace, "button");
    button.setAttribute("type", "button");
    button.setAttribute(
      "class",
      `better-zen-folders-colour-command better-zen-folders-colour-command-${action}`,
    );
    button.setAttribute("data-better-zen-folders-colour-action", action);
    button.textContent = label;
    if (customPreview) {
      const preview = document.createElementNS(xhtmlNamespace, "span");
      preview.setAttribute("class", "better-zen-folders-colour-custom-preview");
      preview.setAttribute("aria-hidden", "true");
      button.appendChild(preview);
    }
    button.addEventListener("click", onCommand);
    return button;
  };
  const ensurePanel = () => {
    if (panel?.parentElement) return panel;
    const existing = document.getElementById?.(FOLDER_COLOR_PANEL_ID);
    if (existing) {
      if (existing.getAttribute?.(OWNED_COLOR_UI_ATTRIBUTE) !== "true") return null;
      panel = existing;
      input = panel.querySelector?.('input[type="color"]') ?? null;
      customButton = panel.querySelector?.(
        '[data-better-zen-folders-colour-action="custom"]',
      ) ?? null;
      resetButton = panel.querySelector?.('[data-better-zen-folders-colour-action="reset"]') ?? null;
      copyDiagnosticButton = panel.querySelector?.('[data-better-zen-folders-colour-action="copy-diagnostic"]') ?? null;
      copyDiagnosticStatus = panel.querySelector?.('[data-better-zen-folders-colour-copy-status="true"]') ?? null;
      colourPanelContent = panel.querySelector?.(".better-zen-folders-colour-panel-content") ?? null;
      swatchButtons = Array.from(panel.querySelectorAll?.(
        "[data-better-zen-folders-colour-swatch]",
      ) ?? []);
      return input && customButton && resetButton && swatchButtons.length ? panel : null;
    }

    panel = document.createXULElement("panel");
    panel.setAttribute("id", FOLDER_COLOR_PANEL_ID);
    panel.setAttribute("class", "better-zen-folders-colour-panel");
    panel.setAttribute(OWNED_COLOR_UI_ATTRIBUTE, "true");
    panel.setAttribute("type", "arrow");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("orient", "vertical");
    panel.setAttribute("aria-label", "Folder Colour");

    const content = document.createXULElement("vbox");
    content.setAttribute("class", "better-zen-folders-colour-panel-content");
    colourPanelContent = content;
    const label = document.createXULElement("label");
    label.setAttribute("class", "better-zen-folders-colour-panel-title");
    label.setAttribute("value", "Folder Colour");
    content.appendChild(label);

    const swatches = document.createXULElement("hbox");
    swatches.setAttribute("class", "better-zen-folders-colour-swatches");
    swatches.setAttribute("role", "group");
    swatches.setAttribute("aria-label", "Folder colour presets");
    swatchButtons = [];
    for (const [index, [name, color]] of DEFAULT_FOLDER_COLOR_SWATCHES.entries()) {
      const swatch = document.createElementNS(
        xhtmlNamespace,
        "button",
      );
      swatch.setAttribute("type", "button");
      swatch.setAttribute("closemenu", "none");
      swatch.addEventListener("click", () => {
        if (!activePicker) return;
        if (typeof activePicker.actions.applyPreset === 'function') activePicker.actions.applyPreset(index + 1);
        else activePicker.actions.apply(swatch.getAttribute("data-better-zen-folders-colour-swatch"));
        hidePanel();
      });
      swatch.setAttribute("class", "better-zen-folders-colour-swatch");
      swatch.setAttribute("aria-label", `${name} folder colour`);
      swatch.setAttribute("aria-pressed", "false");
      swatch.setAttribute("title", name);
      swatch.setAttribute("tooltiptext", name);
      swatch.setAttribute("data-better-zen-folders-colour-swatch", color);
      swatch.style?.setProperty?.("--better-zen-folders-swatch-color", color);
      swatches.appendChild(swatch);
      swatchButtons.push(swatch);
    }
    content.appendChild(swatches);

    input = document.createElementNS(xhtmlNamespace, "input");
    input.setAttribute("type", "color");
    input.setAttribute("aria-label", "Choose folder colour");
    input.setAttribute("class", "better-zen-folders-colour-input");
    input.setAttribute("tabindex", "-1");
    input.setAttribute("aria-hidden", "true");
    input.setAttribute("id", "better-zen-folders-colour-input");
    customButton = makeCommandButton(
      "Custom Colour…",
      "custom",
      () => {
        if (!activePicker) return;
        const picker = activePicker;
        const initial = normalizeFolderColor(input?.value) ?? "#808080";
        // Temporary local evidence for the still-unreproduced native Cancel report.
        // No names, tab data, folder identities, network, or persistent file writes.
        const diagnosticId = ++colourDiagnosticSequence;
        const lifetime = colourDiagnosticLifetime;
        let delayed = null, deadline = null, frame = null;
        const current = () => latestColourDiagnostic?.id === diagnosticId
          && lifetime === colourDiagnosticLifetime && !host.closed;
        const clearDelayed = () => {
          for (const timer of [delayed, deadline]) {
            if (timer) { try { host.clearTimeout?.(timer.id); } catch { /* Cleanup continues. */ } }
          }
          delayed = deadline = null;
          host.removeEventListener?.("focus", onFocus);
        };
        const cancel = () => {
          clearDelayed();
          if (frame !== null) {
            try { host.cancelAnimationFrame?.(frame); } catch { /* Lifetime guard remains. */ }
            colourDiagnosticFrames.delete(frame);
            frame = null;
          }
        };
        const trace = (phase, returnedColor = null, outcome = {}, snapshot = null) => {
          if (!current()) return;
          try {
            const record = {
              ...(snapshot ?? captureColourDiagnostic(picker)), phase, diagnosticId, initial,
              returnedColorRaw: typeof returnedColor === "string" ? returnedColor : null,
              returnedColor: normalizeFolderColor(returnedColor),
              ...outcome,
            };
            const records = (host.__betterZenFoldersColourDiagnostics ??= []);
            records.push(record);
            if (records.length > maxColourDiagnosticRecords) {
              records.splice(0, records.length - maxColourDiagnosticRecords);
            }
            host.console?.debug?.("Better Zen Folders colour diagnostic", JSON.stringify(record));
          } catch { /* Diagnostics must never affect colour acceptance. */ }
        };
        const onFocus = () => {
          if (!deadline || !current() || diagnosticFocus() === false) return;
          if (delayed) host.clearTimeout?.(delayed.id);
          const ticket = {};
          delayed = ticket;
          ticket.id = host.setTimeout(() => {
            if (delayed !== ticket || !current()) return;
            delayed = null;
            const focus = diagnosticFocus();
            if (focus === false) return; // Deadline bounds waiting for another focus event.
            let settleStatus = focus === null ? "focus-unavailable" : "sampled";
            try {
              const svg = picker.folder?.querySelector?.(DIRECT_FOLDER_ICON_SVG_SELECTOR);
              if (focus === true && svg?.getAnimations?.({subtree: true})?.some(animation =>
                animation.playState === "running" || animation.pending === true)) settleStatus = "animations-running";
            } catch { settleStatus = "animations-unavailable"; }
            clearDelayed();
            // A delayed computed-style sample is not proof of compositor pixels.
            trace("settled", null, {settleStatus});
          }, 400);
        };
        const sampleSettled = () => {
          if (typeof host.setTimeout !== "function" || typeof host.clearTimeout !== "function") return;
          try {
            clearDelayed();
            host.addEventListener?.("focus", onFocus);
            const ticket = {};
            deadline = ticket;
            ticket.id = host.setTimeout(() => {
              if (deadline !== ticket) return;
              clearDelayed();
              trace("settled", null, {settleStatus: diagnosticFocus() === false ? "focus-not-returned" : "timeout"});
            }, 2000);
            onFocus();
          } catch { clearDelayed(); }
        };
        latestColourDiagnostic?.cancel();
        latestColourDiagnostic = {id: diagnosticId, trace, cancel};
        const sampleNextFrame = () => {
          sampleSettled();
          if (typeof host.requestAnimationFrame !== "function") return;
          try {
            const id = host.requestAnimationFrame(frameTime => {
              if (frame !== id || !current()) return;
              colourDiagnosticFrames.delete(id);
              frame = null;
              // rAF samples computed style before this frame's paint, not pixels
              // or the settled end of a CSS transition.
              trace("animation-frame", null, { frameTime });
            });
            frame = id;
            colourDiagnosticFrames.add(id);
          } catch { trace("animation-frame-unavailable", null, { frameSampling: "unavailable" }); }
        };
        const applyWithTrace = color => {
          try {
            const result = picker.actions.apply(color);
            trace(result === true ? "applied" : result === false ? "apply-rejected" : "apply-unconfirmed",
              null, { applyResult: typeof result === "boolean" ? result : null });
          } catch (error) {
            trace("apply-threw", null, { applyResult: null });
            throw error;
          }
        };
        if (picker.diagnosticBaseline) trace("pre-panel", null, {}, picker.diagnosticBaseline);
        trace("open");
        const classes = host.Cc ?? host.Components?.classes;
        const interfaces = host.Ci ?? host.Components?.interfaces;
        const factory = classes?.["@mozilla.org/colorpicker;1"];
        const browsingContext = host.browsingContext ?? host.docShell?.browsingContext;
        if (factory && interfaces?.nsIColorPicker && browsingContext) {
          const generation = ++customPickerGeneration;
          try {
            const native = factory.createInstance(interfaces.nsIColorPicker);
            native.init(browsingContext, "Folder Colour", initial, []);
            const callback = {
              // Native Windows previews are sampled from the dialog's colour box.
              // They are not accepted choices; never write them into the ledger.
              update(value) { trace("preview", value); },
              done(value) {
                if (generation !== customPickerGeneration) return;
                customPickerGeneration++;
                trace("completion", value);
                const color = normalizeFolderColor(value);
                if (color !== null && color !== initial && picker.folder?.isConnected !== false) {
                  applyWithTrace(color);
                } else trace("unchanged");
                sampleNextFrame();
              },
            };
            if (host.ChromeUtils?.generateQI) {
              callback.QueryInterface = host.ChromeUtils.generateQI(["nsIColorPickerShownCallback"]);
            }
            hidePanel();
            native.open(callback);
            return;
          } catch (error) {
            customPickerGeneration++;
            host.console?.error?.("Better Zen Folders: unable to open custom colour picker", error);
          }
        }
        // HTML colour inputs can emit change for a sampled Windows preview even
        // on Cancel. Never infer acceptance from that event. A missing native
        // component uses an explicit OK/Cancel hex prompt, not the unsafe path.
        const value = { value: initial };
        const generation = ++customPickerGeneration;
        hidePanel();
        const accepted = host.Services?.prompt?.prompt?.(
          host, "Folder Colour", "Custom Colour (#RRGGBB)", value, null, {value:false},
        );
        trace(accepted === true ? "prompt-accepted" : "prompt-cancelled", value.value);
        const color = normalizeFolderColor(value.value);
        if (accepted === true && color && generation === customPickerGeneration
          && picker.folder?.isConnected !== false) applyWithTrace(color);
        sampleNextFrame();
      },
      { customPreview: true },
    );
    resetButton = makeCommandButton("Reset to Default", "reset", () => {
      activePicker?.actions.reset();
      hidePanel();
    });
    content.appendChild(customButton);
    content.appendChild(resetButton);
    content.appendChild(input);
    panel.appendChild(content);
    panel.addEventListener("popupshown", () => {
      const selected = swatchButtons.find(
        swatch => swatch.getAttribute?.("aria-pressed") === "true",
      );
      (selected ?? swatchButtons[0] ?? customButton)?.focus?.();
    });
    panel.addEventListener("popuphidden", () => {
      releaseActivePicker();
      diagnosticCopyGeneration++;
    });

    const popupSet = document.getElementById?.("mainPopupSet") ?? document.documentElement;
    popupSet?.appendChild?.(panel);
    for (const name of Array.from({length:8},(_,i)=>`palette${i+1}`)) {
      const unsubscribe = preferences?.subscribe?.(name, updateSwatches);
      if (unsubscribe) paletteSubscriptions.push(unsubscribe);
    }
    return panel.parentElement ? panel : null;
  };

  return {
    preferences,
    menuTarget: () => document.getElementById?.("zenFolderActions") ?? null,
    ensureMenuItem: () => {
      const existing = document.getElementById?.(FOLDER_COLOR_MENU_ITEM_ID);
      if (existing) {
        return existing.getAttribute?.(OWNED_COLOR_UI_ATTRIBUTE) === "true" ? existing : null;
      }
      const menu = document.getElementById?.("zenFolderActions");
      if (!menu) return null;
      const item = document.createXULElement("menuitem");
      item.setAttribute("id", FOLDER_COLOR_MENU_ITEM_ID);
      item.setAttribute("label", "Folder Colour…");
      item.setAttribute("aria-label", "Choose a custom folder colour");
      item.setAttribute(OWNED_COLOR_UI_ATTRIBUTE, "true");
      item.setAttribute("class", "better-zen-folders-folder-colour-menuitem");
      setBzfCommandIcon(item, "chrome://browser/skin/zen-icons/selectable/palette.svg", commandIconMode, host);
      item.setAttribute("data-better-zen-folders-colour-marker", "default");
      const anchor = document.getElementById?.("context_zenFolderChangeIcon");
      if (anchor?.parentElement === menu && typeof anchor.after === "function") anchor.after(item);
      else menu.appendChild?.(item);
      return item;
    },
    setMenuItemIconMode: (item, mode) => {
      commandIconMode = mode;
      setBzfCommandIcon(item, "chrome://browser/skin/zen-icons/selectable/palette.svg", mode, host);
    },
    getContextFolder: event => browserContextFolder(host, event),
    setMenuItemState: (item, { folder, color }) => {
      if (!item) return;
      setBzfCommandIcon(item, "chrome://browser/skin/zen-icons/selectable/palette.svg", commandIconMode, host);
      item.hidden = !folder;
      item.disabled = !folder;
      item.setAttribute(
        "data-better-zen-folders-colour-marker",
        color ? "custom" : "default",
      );
      if (color) {
        item.setAttribute("data-better-zen-folders-color", color);
        item.style?.setProperty?.("--better-zen-folders-menu-folder-color", color);
      } else {
        item.removeAttribute?.("data-better-zen-folders-color");
        item.style?.removeProperty?.("--better-zen-folders-menu-folder-color");
      }
    },
    openPicker: (folder, color, actions) => {
      const currentPanel = ensurePanel();
      if (!currentPanel || !input || !resetButton) return false;
      releaseActivePicker();
      activePicker = { folder, actions, initialColor:normalizeFolderColor(color), diagnosticResources: new Map(), diagnosticBaseline: null,
        diagnosticNodes: new WeakMap(), diagnosticNodeSequence: 0 };
      folder?.addEventListener?.('BetterZenFolderColorChanged', updateSwatches);
      refreshDiagnosticCopy();
      const normalizedColor = normalizeFolderColor(color);
      input.value = normalizedColor ?? "#808080";
      resetButton.disabled = normalizedColor === null;
      resetButton.setAttribute("aria-disabled", String(normalizedColor === null));
      updateSwatches();
      currentPanel.style?.setProperty?.(
        "--better-zen-folders-picker-color",
        normalizedColor ?? input.value,
      );
      currentPanel.setAttribute(
        "aria-label",
        `Folder Colour: ${String(folder?.name ?? folder?.label ?? "folder")}`,
      );
      const anchor = folder?.icon ?? folder?.labelElement ?? folder;
      try {
        activePicker.diagnosticSvg = folder?.querySelector?.(DIRECT_FOLDER_ICON_SVG_SELECTOR);
        activePicker.diagnosticBaseline = captureColourDiagnostic(activePicker);
      } catch { /* A missing baseline must not block the normal picker. */ }
      // Leave room for the native panel shadow so it does not shade the anchor's colour.
      currentPanel.openPopup?.(anchor, "after_start", 0, 16, false, false);
      return true;
    },
    removeOwnedUi: item => {
      for (const unsubscribe of paletteSubscriptions.splice(0)) unsubscribe();
      setBzfCommandIcon(item, null, "off", host);
      customPickerGeneration++;
      colourDiagnosticLifetime++;
      latestColourDiagnostic?.cancel();
      latestColourDiagnostic = null;
      for (const id of colourDiagnosticFrames) {
        try { host.cancelAnimationFrame?.(id); } catch { /* Best-effort diagnostic cleanup. */ }
      }
      colourDiagnosticFrames.clear();
      if (item?.getAttribute?.(OWNED_COLOR_UI_ATTRIBUTE) === "true") item.remove?.();
      const currentPanel = panel ?? document.getElementById?.(FOLDER_COLOR_PANEL_ID);
      if (currentPanel?.getAttribute?.(OWNED_COLOR_UI_ATTRIBUTE) === "true") {
        currentPanel.remove?.();
      }
      releaseActivePicker();
      panel = null;
      input = null;
      customButton = null;
      resetButton = null;
      copyDiagnosticButton = null;
      copyDiagnosticStatus = null;
      colourPanelContent = null;
      diagnosticCopyGeneration++;
      swatchButtons = [];
    },
  };
}

const MOVE_TO_FOLDER_ITEM_CLASS = "context-zen-move-to-folder-item";
// Zen indents a nested folder's label with these spaces, two for each level.
const MOVE_TO_FOLDER_INDENT = /^(?:\u2003\u2002)+/;
const MOVE_TO_FOLDER_FALLBACK_ICON = "chrome://browser/skin/zen-icons/folder.svg";
const MOVE_TO_FOLDER_OWNED_CLASS = "better-zen-folders-decorated-folder-item";
const MOVE_TO_FOLDER_LIVE_ICON_CLASS = "better-zen-folders-has-live-folder-icon";
const MOVE_TO_FOLDER_LIVE_SVG_CLASS = "better-zen-folders-menu-live-folder-icon";
const MOVE_TO_FOLDER_COLOR_ATTRIBUTE = "data-better-zen-folders-menu-color";
const MOVE_TO_FOLDER_COLOR_PROPERTY = "--better-zen-folders-menu-folder-color";
const DIRECT_FOLDER_ICON_SVG_SELECTOR =
  ":scope > .tab-group-label-container > .tab-group-folder-icon > svg";
const SNAPSHOT_SVG_PROPERTIES = Object.freeze([
  "display",
  "visibility",
  "opacity",
  "fill",
  "fill-opacity",
  "stroke",
  "stroke-opacity",
  "stroke-width",
  "stop-color",
  "stop-opacity",
  "transform",
  "transform-box",
  "transform-origin",
  "-moz-context-properties",
]);

function resolveFolderMenuIconSource(folder) {
  const hasScopedQueries = typeof folder?.querySelector === "function";
  const directSvg = folder?.querySelector?.(DIRECT_FOLDER_ICON_SVG_SELECTOR);
  // Only use the legacy adapter shape if scoped DOM queries are unavailable.
  // Zen's unscoped icon getter can otherwise return a nested folder's icon.
  const legacyImage = !hasScopedQueries
    ? folder?.icon?.querySelector?.("svg .icon image")
    : null;
  // Zen 1.22's iconURL getter delegates to that same unscoped icon getter.
  // A compatibility writer's own data property remains safe without an SVG.
  const nativeSource = hasScopedQueries && !directSvg
    ? Object.getOwnPropertyDescriptor(folder, "iconURL")?.value
    : folder?.iconURL;
  const sources = [
    directSvg?.querySelector?.(".icon image")?.getAttribute?.("href"),
    folder?.getAttribute?.("data-zen-icons-icon-source"),
    legacyImage?.getAttribute?.("href"),
    nativeSource,
  ];
  for (const source of sources) {
    if (typeof source === "string" && source.trim()) return source.trim();
  }
  return MOVE_TO_FOLDER_FALLBACK_ICON;
}

function snapshotLiveFolderMenuIcon(host, item, folder, sizePercent = "120") {
  const sourceSvg = folder?.querySelector?.(DIRECT_FOLDER_ICON_SVG_SELECTOR) ?? null;
  const nativeImage = item?.querySelector?.(":scope > .menu-icon") ?? null;
  const iconSlot = item?.querySelector?.(":scope > .menu-iconic-left")
    ?? item?.querySelector?.(".menu-iconic-left")
    ?? null;
  if (!sourceSvg || (!nativeImage && !iconSlot) || typeof sourceSvg.cloneNode !== "function") return null;

  const clone = sourceSvg.cloneNode(true);
  clone.classList?.add?.(MOVE_TO_FOLDER_LIVE_SVG_CLASS);
  clone.setAttribute?.("aria-hidden", "true");
  clone.setAttribute?.("focusable", "false");
  const sourceNodes = [sourceSvg, ...Array.from(sourceSvg.querySelectorAll?.("*") ?? [])];
  const cloneNodes = [clone, ...Array.from(clone.querySelectorAll?.("*") ?? [])];
  for (let index = 0; index < Math.min(sourceNodes.length, cloneNodes.length); index++) {
    const computed = host.getComputedStyle?.(sourceNodes[index]);
    if (!computed) continue;
    const transitionTargets = new Map();
    try {
      // A permanent menu snapshot must not freeze a halfway-through fade or
      // skew. Read the native CSS transition's target without finishing,
      // cancelling or otherwise changing any live sidebar animation.
      for (const animation of sourceNodes[index].getAnimations?.() ?? []) {
        const property = animation.transitionProperty;
        if (!SNAPSHOT_SVG_PROPERTIES.includes(property)
          || animation.effect?.target !== sourceNodes[index]) continue;
        const frame = animation.effect.getKeyframes?.().at(-1);
        const value = frame?.[property.replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase())];
        if (typeof value === 'string' || typeof value === 'number') transitionTargets.set(property,String(value));
      }
    } catch { /* Older animation APIs retain the computed-paint fallback. */ }
    for (const property of SNAPSHOT_SVG_PROPERTIES) {
      const value = transitionTargets.get(property) ?? computed.getPropertyValue?.(property)?.trim?.();
      if (!value) continue;
      const priority = computed.getPropertyPriority?.(property) ?? "";
      cloneNodes[index].style?.setProperty?.(property, value, priority);
    }
  }
  // Native folder SVGs reuse gradient IDs. A menu lives earlier in the document
  // and may be hidden: publishing those IDs can redirect the sidebar's paint
  // into the hidden clone. Isolate only this snapshot, after computed URL values
  // have been copied and before any cloned resource enters the document.
  const resourceIds = new Map();
  let resourceSequence = 0;
  for (const node of cloneNodes) {
    const originalId = node.getAttribute?.("id");
    if (!originalId) continue;
    let id;
    do { id = `better-zen-folders-menu-resource-${++resourceSequence}`; }
    while (host.document?.getElementById?.(id));
    if (!resourceIds.has(originalId)) resourceIds.set(originalId, id);
    node.setAttribute("id", id);
  }
  const localReference = address => {
    const value = address.trim();
    try {
      let fragment;
      if (value.startsWith("#")) fragment = value.slice(1);
      else {
        const documentUrl = new URL(sourceSvg.ownerDocument?.documentURI ?? host.document?.documentURI);
        const reference = new URL(value, sourceSvg.baseURI ?? documentUrl.href);
        fragment = reference.hash.slice(1);
        documentUrl.hash = ""; reference.hash = "";
        if (reference.href !== documentUrl.href) return null;
      }
      const id = resourceIds.get(decodeURIComponent(fragment));
      return id ? `#${id}` : null;
    } catch { return null; }
  };
  for (const node of cloneNodes) {
    for (const attribute of Array.from(node.attributes ?? [])) {
      if (attribute.name === "id") continue;
      const value = attribute.localName === "href"
        ? localReference(attribute.value) ?? attribute.value
        : attribute.value.replace(
          /url\(\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|([^)]*))\s*\)/gi,
          (match, quoted, single, bare) => {
            const reference = localReference(quoted ?? single ?? bare);
            return reference ? `url("${reference}")` : match;
          });
      if (value !== attribute.value) node.setAttributeNS(attribute.namespaceURI, attribute.name, value);
    }
  }
  // Zen Icons exposes this only for a resolved glyph whose outline is hidden.
  // Individual scale composes with its frozen transform without changing layout.
  if (folder.hasAttribute?.("zen-icons-enlarge-inner-icon")
    && !folder.hasAttribute?.("zen-icons-custom-unavailable")) {
    const glyph = clone.querySelector?.(".icon");
    const scale = (parseNumericSetting("menuIconSizePercent", sizePercent) ?? 120) / 100;
    glyph?.style?.setProperty?.("scale", String(scale));
  }
  if (nativeImage) item.insertBefore(clone, nativeImage);
  else iconSlot.appendChild(clone);
  // Centre the menu snapshot's visible artwork, not the sidebar's root nudge.
  // The opened folder is skewed within its native viewBox. Keep the individual
  // shapes and requested glyph size, and move only their combined menu artwork.
  // The known bare glyph is already centred at (8,8) within 27 units. Its
  // centre-preserving scales need no second, cross-viewport measurement pass.
  if (sourceSvg.getAttribute?.("viewBox") === "0 0 27 27"
    && !(folder.hasAttribute?.("zen-icons-enlarge-inner-icon")
      && !folder.hasAttribute?.("zen-icons-custom-unavailable")
      && clone.querySelector?.('.icon > image[width="11"][height="11"]'))
    && clone.querySelector?.(":scope > .front") && typeof clone.getBBox === "function") {
    const hidden = [];
    const parent = clone.parentNode, next = clone.nextSibling;
    const measuringSvg = host.document.createElementNS("http://www.w3.org/2000/svg", "svg");
    try {
      // A popup may still be display:none. Measure in a non-painting viewport
      // with layout, rather than accepting the hidden subtree's empty bbox.
      measuringSvg.style.cssText = "position:fixed;opacity:0;pointer-events:none";
      measuringSvg.setAttribute("width", sourceSvg.getAttribute("width"));
      measuringSvg.setAttribute("height", sourceSvg.getAttribute("height"));
      measuringSvg.setAttribute("aria-hidden", "true");
      measuringSvg.setAttribute("focusable", "false");
      host.document.documentElement.appendChild(measuringSvg);
      measuringSvg.appendChild(clone);
      // Invisible branches still contribute to getBBox unless excluded.
      for (const node of cloneNodes.slice(1)) {
        if (node.style?.getPropertyValue("opacity") === "0"
          || node.style?.getPropertyValue("visibility") === "hidden") {
          hidden.push([node, node.style.getPropertyValue("display"), node.style.getPropertyPriority("display")]);
          node.style.setProperty("display", "none", "important");
        }
      }
      const bounds = clone.getBBox({fill:true, stroke:true, markers:true});
      const box = sourceSvg.viewBox.baseVal;
      if (bounds.width > 0 && bounds.height > 0) {
        const art = host.document.createElementNS("http://www.w3.org/2000/svg", "g");
        art.setAttribute("transform", `translate(${box.x + box.width / 2 - bounds.x - bounds.width / 2} ${box.y + box.height / 2 - bounds.y - bounds.height / 2})`);
        for (const node of Array.from(clone.children)) {
          if (node.localName !== "defs") art.appendChild(node);
        }
        clone.appendChild(art);
        clone.style.setProperty("transform", "none", "important");
      }
    } catch { /* Preserve the existing snapshot if geometry is unavailable. */ }
    finally {
      for (const [node, display, priority] of hidden) {
        if (display) node.style.setProperty("display", display, priority);
        else node.style.removeProperty("display");
      }
      parent.insertBefore(clone, next);
      measuringSvg.remove();
    }
  }
  // A nested external SVG cannot reliably retain Gecko context paint when moved
  // into a native menu. Freeze paint only for the known local monochrome packs;
  // do not fetch arbitrary URLs, inline active SVG into chrome, or alter originals.
  for (const image of clone.querySelectorAll?.("image") ?? []) {
    const source = image.getAttribute?.("href") ?? "";
    // Zen Icons serves Lucide and (since 0.4.2) Ionicons glyphs from its own folder.
    const packagedIcon = /^chrome:\/\/(?:browser\/skin\/zen-icons\/|sine\/content\/zen-icons-local\/(?:lucide|ionicons)\/)[\w/-]+\.svg$/.test(source);
    const localPackIcon = /^file:\/\/\/[^?#]+\/chrome\/sine-mods\/zen-icons-local\/(?:lucide|ionicons)\/[\w-]+\.svg$/i.test(source);
    if (!packagedIcon && !localPackIcon) continue;
    if (typeof host.fetch !== "function") continue;
    const replacements = {
      "context-fill-opacity": image.style.getPropertyValue("fill-opacity") || "1",
      "context-stroke-opacity": image.style.getPropertyValue("stroke-opacity") || "1",
      "context-fill": image.style.getPropertyValue("fill") || "black",
      "context-stroke": image.style.getPropertyValue("stroke") || "black",
    };
    void host.fetch(source).then(async response => {
      if (!response.ok) return;
      const svg = await response.text();
      if (svg.length > 131072 || !/<svg\b/.test(svg)) return;
      const painted = svg.replace(/context-(?:fill-opacity|stroke-opacity|fill|stroke)\b/g,
        token => replacements[token]);
      if (image.isConnected === false || clone.parentElement === null) return;
      image.setAttribute("href", `data:image/svg+xml,${encodeURIComponent(painted)}`);
    }).catch(error => host.console?.warn?.("Better Zen Folders: menu icon paint unavailable", error));
  }
  return clone;
}

export function createBrowserMoveToFolderMenuAdapters(host, preferences = null) {
  const ownership = new WeakMap();
  const nativeFolders = new WeakMap();
  const menuTarget = () => host.document?.getElementById?.("moveTabOptionsMenu") ?? null;
  // Zen's Move Tab menu (1.27) keeps each row's folder private. Rebuild its
  // order (Spaces grouped by profile, then that Space's folders) and use a row
  // only when every label in its menu agrees.
  const listNativeItems = () => {
    const byProfile = new Map();
    for (const space of host.gZenWorkspaces?.getWorkspaces?.() ?? []) {
      const profile = space.containerTabId || 0;
      byProfile.set(profile, [...(byProfile.get(profile) ?? []), space]);
    }
    const spaces = [...byProfile.values()].flat();
    const menus = Array.from(menuTarget()?.children ?? []).filter(item => item.localName === "menu" && !item.id);
    if (menus.length !== spaces.length) return [];
    const folders = (host.gBrowser?.tabGroups ?? []).filter(group => group.isZenFolder && !group.isLiveFolder);
    return menus.flatMap((menu, index) => {
      if (!menu.getAttribute("label")?.endsWith(spaces[index].name)) return [];
      const rows = Array.from(menu.querySelectorAll("menuitem")).filter(item => !item.hasAttribute("data-l10n-id"));
      const own = folders.filter(folder => browserWorkspaceId(folder) === spaces[index].uuid);
      if (rows.length !== own.length
        || !rows.every((row, i) => (ownership.get(row)?.originalLabel ?? row.getAttribute("label"))
          .replace(MOVE_TO_FOLDER_INDENT, "") === own[i].label)) return [];
      rows.forEach((row, i) => nativeFolders.set(row, own[i]));
      return rows;
    });
  };
  const clearItem = item => {
    const state = ownership.get(item);
    if (!state) return;
    if (state.plainOnly) {
      if (!state.hadPlainClass) item.classList?.remove?.("better-zen-folders-plain-folder-item");
      ownership.delete(item);
      return;
    }
    state.liveFolderIcon?.remove?.();
    if (state.originalLabel) {
      item.setAttribute("label", state.originalLabel);
      item.style.removeProperty("--better-zen-folders-menu-depth");
    }
    if (!state.hadItemClass) item.classList?.remove?.(MOVE_TO_FOLDER_ITEM_CLASS);
    if (
      !state.hadLiveIconClass
      && state.liveFolderIcon
    ) item.classList?.remove?.(MOVE_TO_FOLDER_LIVE_ICON_CLASS);
    if (state.addedIconic) item.classList?.remove?.("menuitem-iconic");
    if (!state.hadOwnedClass) item.classList?.remove?.(MOVE_TO_FOLDER_OWNED_CLASS);
    if (item.getAttribute?.("image") === state.projectedImage) {
      if (state.hadImage) {
        item.setAttribute?.("image", state.originalImage);
      } else {
        item.removeAttribute?.("image");
      }
    }
    if (state.hadColorAttribute) {
      item.setAttribute?.(MOVE_TO_FOLDER_COLOR_ATTRIBUTE, state.colorAttribute);
    } else {
      item.removeAttribute?.(MOVE_TO_FOLDER_COLOR_ATTRIBUTE);
    }
    if (state.colorProperty) {
      item.style?.setProperty?.(
        MOVE_TO_FOLDER_COLOR_PROPERTY,
        state.colorProperty,
        state.colorPropertyPriority,
      );
    } else {
      item.style?.removeProperty?.(MOVE_TO_FOLDER_COLOR_PROPERTY);
    }
    ownership.delete(item);
  };

  return {
    preferences,
    menuTarget,
    listNativeItems,
    getItemFolder: item => nativeFolders.get(item) ?? null,
    showPlainItem: item => {
      clearItem(item);
      ownership.set(item, {plainOnly:true, hadPlainClass:item.classList?.contains?.("better-zen-folders-plain-folder-item") === true});
      item.classList?.add?.("better-zen-folders-plain-folder-item");
    },
    getFolderDisplayColor: (folder, customColor) => {
      if (normalizeFolderColor(customColor) !== null) return customColor;
      const computed = host.getComputedStyle?.(folder);
      const value = computed?.getPropertyValue?.("--better-zen-folders-folder-color")?.trim?.()
        || computed?.getPropertyValue?.("--zen-folder-stroke")?.trim?.()
        || null;
      return value;
    },
    decorateItem: (item, folder, color) => {
      clearItem(item);
      const hadIconic = item.classList?.contains?.("menuitem-iconic") === true;
      const hadOwnedClass = item.classList?.contains?.(MOVE_TO_FOLDER_OWNED_CLASS) === true;
      const hadLiveIconClass = item.classList?.contains?.(MOVE_TO_FOLDER_LIVE_ICON_CLASS) === true;
      const hadImage = item.hasAttribute?.("image") === true;
      const projectedImage = resolveFolderMenuIconSource(folder);
      const liveFolderIcon = snapshotLiveFolderMenuIcon(host, item, folder,
        preferences?.get?.("menuIconSizePercent") ?? "120");
      const hadColorAttribute = item.hasAttribute?.(MOVE_TO_FOLDER_COLOR_ATTRIBUTE) === true;
      const label = item.getAttribute?.("label") ?? "";
      // Our indent is drawn on the live icon, so without one keep Zen's.
      const indent = liveFolderIcon ? label.match(MOVE_TO_FOLDER_INDENT)?.[0] ?? "" : "";
      const state = {
        originalLabel: indent ? label : null,
        hadItemClass: item.classList?.contains?.(MOVE_TO_FOLDER_ITEM_CLASS) === true,
        addedIconic: !hadIconic,
        hadOwnedClass,
        hadLiveIconClass,
        liveFolderIcon,
        hadImage,
        originalImage: item.getAttribute?.("image") ?? "",
        projectedImage,
        hadColorAttribute,
        colorAttribute: item.getAttribute?.(MOVE_TO_FOLDER_COLOR_ATTRIBUTE) ?? "",
        colorProperty: item.style?.getPropertyValue?.(MOVE_TO_FOLDER_COLOR_PROPERTY) ?? "",
        colorPropertyPriority:
          item.style?.getPropertyPriority?.(MOVE_TO_FOLDER_COLOR_PROPERTY) ?? "",
      };
      ownership.set(item, state);
      item.classList?.add?.("menuitem-iconic", MOVE_TO_FOLDER_OWNED_CLASS, MOVE_TO_FOLDER_ITEM_CLASS);
      if (indent) {
        // Indent the coloured icon together with the name.
        item.setAttribute("label", label.slice(indent.length));
        item.style.setProperty("--better-zen-folders-menu-depth", String(indent.length / 2));
      }
      if (liveFolderIcon) item.classList?.add?.(MOVE_TO_FOLDER_LIVE_ICON_CLASS);
      item.setAttribute?.("image", projectedImage);
      if (typeof color === "string" && color.trim() !== "") {
        const value = color.trim();
        item.setAttribute?.(MOVE_TO_FOLDER_COLOR_ATTRIBUTE, value);
        item.style?.setProperty?.(MOVE_TO_FOLDER_COLOR_PROPERTY, value);
      }
    },
    clearItem,
    reportError: error => host.console?.error?.(
      "Better Zen Folders: unable to decorate Move to Folder menu",
      error,
    ),
  };
}

export function createBrowserFolderIconIntegrityAdapters(host) {
  const directIconContainer = folder => folder?.querySelector?.(
    ":scope > .tab-group-label-container > .tab-group-folder-icon",
  ) ?? null;
  const iconState = folder => {
    const owned = directIconContainer(folder);
    const container = owned ?? folder?.icon ?? folder?.querySelector?.(".tab-group-folder-icon") ?? null;
    const svg = owned
      ? owned.querySelector?.(":scope > svg") ?? null
      : container?.querySelector?.("svg") ?? null;
    return { container, svg };
  };
  return {
    listFolders: () => Array.from(host.document?.querySelectorAll?.("zen-folder") ?? []),
    eventTarget: () => host.gBrowser?.tabContainer ?? host,
    tabContainer: () => host.gBrowser?.tabContainer ?? null,
    createMutationObserver: callback => typeof host.MutationObserver === "function"
      ? new host.MutationObserver(callback)
      : null,
    scheduleAfterFolderCreate: callback => {
      if (typeof host.queueMicrotask === "function") host.queueMicrotask(callback);
      else Promise.resolve().then(callback);
    },
    isFolder: folder => folder?.isZenFolder === true,
    hasNativeIcon: folder => Boolean(iconState(folder).svg),
    repairNativeIcon: folder => {
      const { container, svg } = iconState(folder);
      if (!container || svg) return false;
      const template = folder?.constructor?.rawIcon;
      if (typeof template?.cloneNode !== "function") {
        throw new Error(`Zen's native folder icon template is unavailable: ${folder?.id ?? "unknown"}`);
      }
      container.appendChild?.(template.cloneNode(true));
      host.gZenFolders?.updateFolderIcon?.(folder, "auto");
      if (typeof host.CustomEvent === "function") {
        folder.dispatchEvent?.(new host.CustomEvent("TabGroupUpdate", { bubbles: true }));
      }
      return Boolean(iconState(folder).svg);
    },
    reportError: error => host.console?.error?.(
      "Better Zen Folders: unable to restore a folder's native icon",
      error,
    ),
  };
}

export function spaceThemeMarker(workspace, css) {
  const entries = workspace?.theme?.gradientColors;
  if (!Array.isArray(entries)) return null;
  const colors = entries.map(entry => {
    const value = entry?.c;
    if (Array.isArray(value) && value.length === 3
      && value.every(n => Number.isFinite(n) && n >= 0 && n <= 255)) return `rgb(${value.join(', ')})`;
    if (typeof value === 'string' && css?.supports?.('color', value)) return value;
    return null;
  });
  if (!colors.length || colors.some(c => !c)) return null;
  return colors.length === 1 ? colors[0] : `linear-gradient(180deg, ${colors.join(', ')})`;
}

export class MovedTabsMenuManager {
  constructor(host, preferences) {
    Object.assign(this, {host, preferences});
    this.batch = null;
    this.capture = event => {
      this.batch = null;
      // Only folder rows show a name of their own; Zen translates every other row.
      if (event.target.hasAttribute?.('data-l10n-id')) return;
      // One menu command moves its tabs one at a time. Keep them in order.
      const context = this.host.TabContextMenu?.contextTab;
      // Zen moves a split once, through its first selected tab.
      const tabs = new Map();
      for (const tab of context?.multiselected ? this.host.gBrowser.selectedTabs : [context]) {
        const item = this.directItem(tab) ?? tab;
        if (!tabs.has(item)) tabs.set(item, tab);
      }
      this.batch = {tabs:new Set(tabs.values()), items:new Set()};
    };
    this.abort = () => this.destroy();
  }

  start(signal) {
    const owner = this.host.gZenFolders, original = owner?.pinTabToFolder;
    if (this.started || signal?.aborted || typeof original !== 'function') return;
    const manager = this;
    async function wrapped(tab, folder) {
      let move = null;
      try { move = manager.snapshot(tab, folder); }
      catch { manager.host.console?.warn?.('Better Zen Folders: moved-tab placement snapshot unavailable'); }
      const result = await Reflect.apply(original, this, arguments);
      if (manager.started && move) {
        try { manager.place(move); }
        catch { manager.host.console?.warn?.('Better Zen Folders: moved-tab placement unavailable'); }
      }
      return result;
    }
    owner.pinTabToFolder = wrapped;
    this.restore = () => { if (owner.pinTabToFolder === wrapped) owner.pinTabToFolder = original; };
    this.menu = this.host.document?.getElementById?.('moveTabOptionsMenu');
    this.menu?.addEventListener('command', this.capture, true);
    this.started = true;
    this.signal = signal;
    signal?.addEventListener('abort', this.abort, {once:true});
  }

  eligible(folder) {
    return folder?.isZenFolder === true && !folder.isLiveFolder && folder.isConnected
      && folder.ownerDocument === this.host.document && Boolean(folder.groupContainer);
  }

  split(item) {
    return this.host.gBrowser?.isSplitViewWrapper?.(item)
      || (this.host.gBrowser?.isTabGroup?.(item) && item.hasAttribute?.('split-view-group'));
  }

  directItem(tab) {
    if (this.split(tab)) return tab;
    if (!this.host.gBrowser?.isTab?.(tab)) return null;
    return tab.splitview ?? (this.split(tab.group) ? tab.group : tab);
  }

  children(folder) {
    return Array.from(folder.groupContainer.children).filter(item =>
      !item.classList?.contains('zen-tab-group-start')
      && !item.classList?.contains('pinned-tabs-container-separator')
      && !item.hasAttribute?.('zen-empty-tab'));
  }

  snapshot(source, folder) {
    if (!this.started || !this.eligible(folder)) return null;
    const tab = this.host.gZenGlanceManager?.getTabOrGlanceParent?.(source) ?? source;
    const item = this.directItem(tab);
    const batch = this.batch?.tabs.delete(source) ? this.batch : {items:new Set()};
    if (this.batch?.tabs.size === 0) this.batch = null;
    if (!item || item.hasAttribute?.('zen-empty-tab') || this.children(folder).includes(item)) return null;
    batch.items.add(item);
    return {folder, items:[...batch.items], top:this.preferences?.get?.('movedTabPosition') === 'top'};
  }

  place({folder, items, top}) {
    if (!this.eligible(folder)) return;
    const container = folder.groupContainer, browser = this.host.gBrowser;
    const moved = items.filter(item => item.isConnected && item.parentElement === container);
    if (!moved.length) return;
    const children = this.children(folder);
    if (!children.every(item => item.isZenFolder || browser.isTab?.(item) || this.split(item))) return;
    const movedSet = new Set(moved), remaining = children.filter(item => !movedSet.has(item));
    const desired = top ? [...moved, ...remaining] : [...remaining, ...moved];
    if (children.every((item, index) => item === desired[index])) return;
    const boundary = top ? remaining[0] : remaining.at(-1);
    // With only the newly moved block, native addTabs has already placed it.
    // Never use after(empty-tab): Zen interprets that as after the whole folder.
    if (!boundary) return;
    for (const item of top ? moved : [...moved].reverse()) {
      if (!this.started || !this.eligible(folder) || item.parentElement !== container
        || boundary.parentElement !== container) return;
      const current = this.children(folder), at = current.indexOf(item), edge = current.indexOf(boundary);
      if (at === edge + (top ? -1 : 1)) continue;
      if (this.split(item)) {
        // Native moveTabTo promotes a member to its whole split AFTER checking
        // the member's pinned state. Before/after on the wrapper itself can
        // route it out of a pinned folder because wrappers report pinned=false.
        const members = Array.from(item.tabs ?? []);
        const forwards = at < edge;
        // moveTabTo inserts after its index when moving forwards, and before
        // it when moving backwards. Pick the adjacent direct item accordingly.
        const reference = top === forwards ? current[edge + (top ? -1 : 1)] : boundary;
        const anchors = browser.isTab?.(reference) ? [reference] : Array.from(reference?.tabs ?? []);
        const forceUngrouped = reference?.isZenFolder === true;
        // A folder's own first tab (normally its sentinel) plus forceUngrouped
        // makes native movement target that folder, not a nested descendant.
        const anchor = forceUngrouped ? anchors.find(tab => tab.group === reference)
          : forwards ? anchors.at(-1) : anchors[0];
        const member = members[0];
        if (!member?.pinned || member.hasAttribute?.('zen-essential')
          || !anchor?.pinned || typeof browser.moveTabTo !== 'function'
          || !Number.isInteger(member.index) || !Number.isInteger(anchor.index)) return;
        // Legacy split groups are promoted inside the native DOM callback;
        // only splitview wrappers participate in its multi-tab index adjustment.
        const nativeWidth = member.splitview === item ? members.length : 1;
        const tabIndex = anchor.index + (forwards ? 1 - nativeWidth : 0);
        browser.moveTabTo(member, {tabIndex, forceUngrouped});
      } else {
        // Native receivers promote split anchors after checking pinned state.
        const anchor = this.split(boundary) && !boundary.pinned
          ? Array.from(boundary.tabs ?? []).find(tab => tab.pinned) : boundary;
        const method = top ? 'moveTabBefore' : 'moveTabAfter';
        if (!item.pinned || item.hasAttribute?.('zen-essential') || !anchor?.pinned
          || typeof browser[method] !== 'function') return;
        browser[method](item, anchor);
      }
      if (item.parentElement !== container) return;
    }
  }

  destroy() {
    this.started = false;
    this.restore?.();
    this.menu?.removeEventListener('command', this.capture, true);
    this.signal?.removeEventListener('abort', this.abort);
    this.restore = this.menu = this.signal = this.batch = null;
  }
}

// Let Zen own drop membership and pinning; apply ordering only to items that
// arrived through a folder-header drop, using the menu's direct-item placement.
export class FolderHeaderDropPlacementManager extends MovedTabsMenuManager {
  start(signal) {
    if (this.started || signal?.aborted) return;
    const native = this.host.gBrowser?.tabContainer?.tabDragAndDrop;
    if (typeof native?.handle_drop !== 'function') return;
    const original = native.handle_drop, manager = this;
    function wrapped(event, ...args) {
      let snapshot = null;
      if (manager.started) {
        try { snapshot = manager.headerSnapshot(event); }
        catch { manager.host.console?.warn?.('Better Zen Folders: header-drop snapshot unavailable'); }
      }
      const result = Reflect.apply(original, this, [event, ...args]);
      // Installed same-window drops are synchronous. Do not relocate later if
      // a future native receiver becomes asynchronous.
      if (manager.started && snapshot && !result?.then) {
        try { manager.place(snapshot); }
        catch { manager.host.console?.warn?.('Better Zen Folders: header-drop placement unavailable'); }
      }
      return result;
    }
    Object.assign(this, {native, original, wrapped, signal, started:true});
    native.handle_drop = wrapped;
    signal?.addEventListener('abort', this.abort, {once:true});
  }

  headerSnapshot(event) {
    const dt = event?.dataTransfer, browser = this.host.gBrowser;
    if (event?.defaultPrevented || dt?.dropEffect !== 'move'
      || !Array.from(dt.types ?? []).includes('application/x-moz-tabbrowser-tab')) return null;
    const source = dt.mozGetDataAt?.('application/x-moz-tabbrowser-tab', 0);
    if (!source?.isConnected || source.documentGlobal !== this.host
      || !(browser.isTab?.(source) || browser.isTabGroupLabel?.(source))) return null;
    const data = source._dragData;
    if (!data || data.fromTabList || data.shouldCreateGroupOnDrop) return null;
    const folder = event.target?.closest?.('zen-folder');
    if (!this.eligible(folder) || !folder.labelContainerElement?.contains(event.target)
      || browserWorkspaceId(folder) !== this.host.gZenWorkspaces?.activeWorkspace) return null;
    const anchor = data.dropElement;
    // Zen translates a label destination to its first (sentinel) tab. An
    // anchor on the folder itself means an explicit outside boundary instead.
    const intoHeader = anchor === folder.labelElement
      || (anchor?.hasAttribute?.('zen-empty-tab') && anchor.group === folder);
    if (!intoHeader) return null;
    const folderMove = browser.isTabGroupLabel?.(source) === true;
    const raw = folderMove ? [source.group] : Array.from(data.movingTabs ?? [source]);
    // Native reverses the drag-time RTL array on release. Mirror that on our
    // copy, never mutate its still-live drag data or reverse the final order.
    if (!folderMove && this.native?._rtlMode) raw.reverse();
    if (raw.some(item => item?.documentGlobal !== this.host || !item.isConnected
      || item.isLiveFolder || item.hasAttribute?.('zen-essential'))) return null;
    const existing = new Set(this.children(folder));
    const items = [...new Set(raw.map(item => folderMove ? item : this.directItem(item)))]
      .filter(item => !existing.has(item));
    if (!items.length || items.some(item => !item
      || item === folder || item.contains?.(folder) || item.hasAttribute?.('zen-empty-tab')
      || (folderMove && !this.eligible(item)))) return null;
    return {folder, items, top:this.preferences?.get?.(
      folderMove ? 'movedFolderPosition' : 'movedTabPosition') === 'top'};
  }

  destroy() {
    this.started = false;
    if (this.native && this.native.handle_drop === this.wrapped) this.native.handle_drop = this.original;
    this.signal?.removeEventListener('abort', this.abort);
    this.native = this.original = this.wrapped = this.signal = null;
  }
}

export class SpaceMoveMenuManager {
  constructor(host, preferences) {
    Object.assign(this, {host, preferences});
    this.decorations = new Map(); this.labels = new Map();
    this.show = event => {
      if (event.target === this.folderMenu || event.target === this.folderPopup) this.decorate();
    };
    this.abort = () => this.destroy();
  }

  start(signal) {
    if (this.started || signal?.aborted) return;
    const doc = this.host.document;
    this.folderMenu = doc?.getElementById?.('zenFolderActions');
    this.folderCommand = doc?.getElementById?.('context_zenChangeFolderSpace');
    this.folderPopup = this.folderCommand?.querySelector('menupopup');
    if (!this.folderMenu || !this.folderPopup) return;
    this.started = true;
    this.folderMenu.addEventListener('popupshowing', this.show);
    this.stop = this.preferences?.subscribe?.('decorateMoveToFolderMenu', () => this.decorate());
    this.signal = signal; signal?.addEventListener('abort', this.abort, {once:true});
  }

  rename(node, label) {
    if (!node) return;
    if (!this.labels.has(node)) this.labels.set(node,
      ['label', 'data-l10n-id', 'data-l10n-args'].map(name => [name, node.getAttribute(name)]));
    node.removeAttribute('data-l10n-id'); node.removeAttribute('data-l10n-args');
    node.setAttribute('label', label);
  }

  restoreLabels() {
    for (const [node, attributes] of this.labels) for (const [name, value] of attributes) {
      if (value === null) node.removeAttribute(name); else node.setAttribute(name, value);
    }
    this.labels.clear();
  }

  clearDecoration() {
    for (const [item, state] of this.decorations) {
      for (const node of state.nodes) node.remove();
      item.classList.remove('better-zen-folders-space-destination', 'better-zen-folders-space-plain');
      if (item.getAttribute('label') === state.projected) item.setAttribute('label', state.label);
      if (state.radio && !item.hasAttribute('image') && state.image !== null) item.setAttribute('image', state.image);
    }
    this.decorations.clear();
  }

  decorate() {
    this.clearDecoration();
    this.rename(this.folderCommand, 'Move to Space');
    const doc = this.host.document;
    const enabled = this.preferences?.get?.('decorateMoveToFolderMenu') !== false;
    const items = [...this.folderPopup.querySelectorAll('menuitem[zen-workspace-id]')];
    for (const item of items) {
      const workspace = this.host.gZenWorkspaces?.getWorkspaceFromId?.(item.getAttribute('zen-workspace-id'));
      if (!workspace) continue;
      const state = {label:item.getAttribute('label'), projected:workspace.name, nodes:[],
        radio:item.getAttribute('type') === 'radio' || item.hasAttribute('checked'), image:item.getAttribute('image')};
      this.decorations.set(item, state); item.setAttribute('label', workspace.name);
      // Windows paints native radio checks through .menu-icon. Keep that slot
      // and remove only its competing artwork while our separate glyph is shown.
      if (state.radio) item.removeAttribute('image');
      item.classList.add(enabled ? 'better-zen-folders-space-destination' : 'better-zen-folders-space-plain');
      if (!enabled) continue;
      const element = (name, cls) => {
        const n = doc.createElementNS('http://www.w3.org/1999/xhtml', name);
        n.className = cls; n.setAttribute('aria-hidden', 'true');
        state.nodes.push(n); return n;
      };
      const defaultIcon = () => {
        const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('class', 'better-zen-folders-space-default-icon');
        svg.setAttribute('viewBox', '0 0 16 16');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');
        const circle = doc.createElementNS('http://www.w3.org/2000/svg', 'circle');
        circle.setAttribute('cx', '8'); circle.setAttribute('cy', '8');
        circle.setAttribute('r', '8'); circle.setAttribute('fill', 'gray');
        svg.appendChild(circle); state.nodes.push(svg);
        return svg;
      };
      const glyph = element('span', 'better-zen-folders-space-icon');
      const icon = workspace.icon ?? '';
      if (/^(?:chrome:|resource:|file:|data:image\/|https?:)/i.test(icon)) {
        const image = doc.createElementNS('http://www.w3.org/1999/xhtml', 'img');
        image.alt = ''; image.src = icon;
        image.addEventListener('error', () => {
          image.remove(); glyph.appendChild(defaultIcon());
        }, {once:true});
        glyph.appendChild(image);
      } else if (icon) glyph.textContent = icon;
      else glyph.appendChild(defaultIcon());
      item.insertBefore(glyph, item.firstChild);
      // Preview saved theme colours, not a contrast-adjusted accent. Do not call
      // the native renderer: its exception path can leave private picker state
      // modified. This tiny strip represents the palette, not window texture.
      const background = spaceThemeMarker(workspace, this.host.CSS);
      if (background) {
        const marker = element('span', 'better-zen-folders-space-colour');
        marker.style.background = background; item.insertBefore(marker, item.firstChild);
      }
    }
  }

  destroy() {
    if (!this.started) return;
    this.started = false;
    this.clearDecoration(); this.restoreLabels();
    this.stop?.();
    this.folderMenu.removeEventListener('popupshowing', this.show);
    this.signal?.removeEventListener('abort', this.abort);
  }
}

export class FolderMoveMenuManager {
  constructor(host, preferences, colorManager, populationRegistry) {
    Object.assign(this, {host, preferences, colorManager});
    this.moves = createBrowserFolderMoveAdapters(host, preferences, populationRegistry);
    this.decoration = createBrowserMoveToFolderMenuAdapters(host, preferences);
    this.items = new Map();
    this.stops = [];
    this.source = null;
    this.show = event => {
      if (event.target === this.menu) {
        this.source = browserContextFolder(host, event);
        this.command.hidden = !this.moves.eligible(this.source);
        this.command.disabled = this.command.hidden || !this.moves.listDestinations(this.source).length;
      } else if (event.target === this.popup) this.populate();
    };
    this.hide = event => {
      if (event.target === this.popup || event.target === this.menu) this.clear();
      if (event.target === this.menu) this.source = null;
    };
    this.activate = event => {
      const destination = this.items.get(event.target);
      if (!destination) return;
      event.preventDefault?.(); event.stopPropagation?.();
      try { this.moves.move(this.source, destination); }
      catch (error) { host.console?.error?.("Better Zen Folders: unable to move folder", error); }
    };
    this.onAbort = () => this.destroy();
  }

  start(signal) {
    if (this.menu || signal?.aborted) return;
    this.menu = this.host.document.getElementById?.("zenFolderActions") ?? null;
    if (!this.menu) return;
    const command = this.host.document.createXULElement("menu");
    command.id = "better-zen-folders-move-folder";
    command.setAttribute("label", "Move to Folder");
    command.hidden = true;
    this.popup = this.host.document.createXULElement("menupopup");
    command.appendChild(this.popup);
    this.command = command;
    this.menu.insertBefore(command, Array.from(this.menu.children).find(item => item.id === "context_zenChangeFolderSpace") ?? null);
    const updateIcon = () => setBzfCommandIcon(command, MOVE_TO_FOLDER_FALLBACK_ICON,
      this.preferences?.get?.("commandIconMode") ?? "mod", this.host);
    updateIcon();
    this.stops = [
      this.preferences?.subscribe?.("commandIconMode", updateIcon),
      this.preferences?.subscribe?.("decorateMoveToFolderMenu", () => this.populate()),
      this.preferences?.subscribe?.("menuIconSizePercent", () => this.populate()),
    ];
    this.menu.addEventListener("popupshowing", this.show);
    this.menu.addEventListener("popuphidden", this.hide);
    this.menu.addEventListener("command", this.activate);
    this.signal = signal;
    signal?.addEventListener("abort", this.onAbort, {once:true});
  }

  clear() {
    for (const item of this.items.keys()) {
      this.decoration.clearItem(item);
      item.remove();
    }
    this.items.clear();
  }

  populate() {
    this.clear();
    if (!this.popup) return;
    for (const folder of this.moves.listDestinations(this.source)) {
      const item = this.host.document.createXULElement("menuitem");
      item.setAttribute("class", "context-zen-move-to-folder-item");
      // These destinations change with the current folder. Let Context Menu
      // Editor leave their labels, order and live folder artwork alone.
      item.setAttribute("data-cme-transient", "true");
      // Full paths distinguish identical folder names without relying on colour.
      item.setAttribute("label", this.moves.destinationLabel(folder));
      this.popup.appendChild(item);
      item.render?.();
      this.items.set(item, folder);
      if (this.preferences?.get?.("decorateMoveToFolderMenu") === false) this.decoration.showPlainItem(item);
      else {
        const color = this.decoration.getFolderDisplayColor(folder, this.colorManager?.getColor?.(folder));
        try { this.decoration.decorateItem(item, folder, color); }
        catch (error) { this.decoration.reportError(error); }
      }
    }
    this.command.disabled = this.items.size === 0;
  }

  destroy() {
    this.clear();
    for (const stop of this.stops) stop?.();
    this.stops = [];
    this.menu?.removeEventListener("popupshowing", this.show);
    this.menu?.removeEventListener("popuphidden", this.hide);
    this.menu?.removeEventListener("command", this.activate);
    this.signal?.removeEventListener("abort", this.onAbort);
    setBzfCommandIcon(this.command, null, "off", this.host);
    this.command?.remove();
    this.menu = this.popup = this.command = this.source = null;
  }
}

export function createBrowserFolderMoveAdapters(host, preferences, populationRegistry) {
  const browser = host.gBrowser;
  const direct = folder => Array.from(folder?.groupContainer?.children ?? []).filter(item =>
    !item.classList?.contains("zen-tab-group-start")
    && !item.classList?.contains("pinned-tabs-container-separator"));
  const supported = item => item?.isZenFolder || browser?.isTab?.(item)
    || browser?.isSplitViewWrapper?.(item)
    || (browser?.isTabGroup?.(item) && item.hasAttribute?.("split-view-group"));
  const ancestry = folder => {
    const chain = [], seen = new Set();
    for (let node = folder; node?.isZenFolder; node = node.group) {
      if (seen.has(node)) return null;
      seen.add(node); chain.push(node);
    }
    return chain;
  };
  const tree = folder => {
    const entries = [], seen = new Set();
    const visit = (node, depth) => {
      if (seen.has(node)) return false;
      seen.add(node); entries.push({node, depth});
      const children = direct(node);
      return children.every(supported)
        && children.filter(item => item.isZenFolder).every(child => visit(child, depth + 1));
    };
    return visit(folder, 0) ? entries : null;
  };
  const eligible = folder => {
    const chain = ancestry(folder);
    const workspace = host.gZenWorkspaces?.activeWorkspace;
    return Boolean(isRegularFolder(folder) && folder.isConnected && workspace
      && chain?.every(node => isRegularFolder(node) && node.ownerDocument === host.document
        && !node.hasAttribute?.("split-view-group") && browserWorkspaceId(node) === workspace));
  };
  const anchorFor = (source, destination) => {
    const children = direct(destination).filter(item => item !== source);
    if (!children.every(supported)) return {};
    const real = children.filter(item => !item.hasAttribute?.("zen-empty-tab"));
    const top = preferences?.get?.("movedFolderPosition") === "top";
    // Native before(empty-tab) deliberately inserts AFTER that sentinel. Native
    // after(empty-tab) instead targets its parent, so never use it for empties.
    const boundary = real.length ? (top ? real[0] : real.at(-1))
      : children.find(item => item.hasAttribute?.("zen-empty-tab"));
    // Ordinary split tab-groups lack a pinned getter. The native receiver first
    // checks pinned state, then promotes a member tab to its whole split group.
    const item = boundary?.hasAttribute?.("split-view-group") && !boundary.pinned
      ? Array.from(boundary.tabs ?? []).find(tab => tab.group === boundary && tab.pinned)
      : boundary;
    return {item, boundary, before: real.length ? top : true};
  };
  const canMove = (source, destination) => {
    if (!eligible(source) || !eligible(destination) || source === destination
      || source.contains?.(destination)
      || typeof browser?.moveTabBefore !== "function" || typeof browser?.moveTabAfter !== "function") return false;
    const subtree = tree(source), ancestors = ancestry(destination);
    if (!subtree || !ancestors || ancestors.includes(source)) return false;
    const max = host.Services?.prefs?.getIntPref?.("zen.folders.max-subfolders", 5) ?? 5;
    if (!Number.isInteger(max) || max < 1
      || ancestors.length + Math.max(...subtree.map(entry => entry.depth)) >= max) return false;
    const {item, boundary} = anchorFor(source, destination);
    return Boolean(boundary?.parentElement === destination.groupContainer && item?.pinned
      && host.gZenFolders?.canDropElement?.(source, item) === true);
  };
  return {
    eligible, canMove,
    listDestinations: source => Array.from(browser?.tabGroups ?? []).filter(folder => canMove(source, folder)),
    destinationLabel: folder => (ancestry(folder) ?? []).reverse().map(node => node.label || "Folder").join(" / "),
    move: (source, destination) => {
      if (!canMove(source, destination)) return false;
      const {item, before} = anchorFor(source, destination);
      const folders = new Set([...ancestry(source), ...ancestry(destination), ...tree(source).map(entry => entry.node)]);
      const states = new Map([...folders].map(folder => [folder, folder.collapsed]));
      const release = [...folders].map(folder => populationRegistry?.hold?.(folder));
      try {
        // The native receiver supports a group object, unlike addTabs(). It
        // retains all children, emits native movement events and updates caches.
        if (before) browser.moveTabBefore(source, item);
        else browser.moveTabAfter(source, item);
        if (source.group !== destination) throw new Error("native folder move did not reach the selected destination");
        const placed = direct(destination).filter(child => !child.hasAttribute?.("zen-empty-tab"));
        if ((preferences?.get?.("movedFolderPosition") === "top" ? placed[0] : placed.at(-1)) !== source) {
          throw new Error("native folder move did not reach the selected position");
        }
        return true;
      } finally {
        for (const [folder, collapsed] of states) {
          if (folder.isConnected && typeof collapsed === "boolean" && folder.collapsed !== collapsed) folder.collapsed = collapsed;
        }
        for (const done of release.reverse()) done?.();
      }
    },
  };
}

export function createBrowserSubfolderCreationAdapters(
  host,
  preferences = null,
  iconIntegrityManager = null,
) {
  const menu = () => host.document?.getElementById?.("zenFolderActions") ?? null;
  const commandItem = () => host.document?.getElementById?.(
    "context_zenFolderNewSubfolder",
  ) ?? null;
  return {
    preferences,
    menuTarget: menu,
    getContextFolder: event => {
      const target = event?.explicitOriginalTarget ?? null;
      let folder = null;
      if (host.gBrowser?.isTabGroupLabel?.(target)) folder = target.group;
      else if (host.gBrowser?.isTabGroupLabel?.(target?.parentElement)) {
        folder = target.parentElement.group;
      } else {
        const row = target?.classList?.contains?.("tab-group-label-container")
          ? target
          : target?.closest?.(".tab-group-label-container") ?? null;
        folder = row?.parentElement ?? null;
      }
      return folder?.isZenFolder === true ? folder : null;
    },
    isCreateCommand: event => event?.target === commandItem()
      || event?.target?.id === "context_zenFolderNewSubfolder",
    createSubfolder: (parent, position) => {
      if (parent?.isZenFolder !== true) throw new TypeError("subfolder parent is unavailable");
      if (typeof host.gZenFolders?.createFolder !== "function") {
        throw new Error("gZenFolders.createFolder is unavailable");
      }
      let ancestor = parent;
      do {
        ancestor.collapsed = false;
        ancestor = ancestor.group;
      } while (ancestor?.isZenFolder === true);

      const container = parent.groupContainer;
      const start = parent.groupStartElement
        ?? container?.querySelector?.(":scope > .zen-tab-group-start")
        ?? null;
      const insertAfter = position === "top"
        ? start
        : container?.lastElementChild ?? start;
      if (!insertAfter || typeof insertAfter.after !== "function") {
        throw new Error("native subfolder insertion anchor is unavailable");
      }
      const options = {
        renameFolder: !host.gZenUIManager?.testingEnabled,
        label: "Subfolder",
        insertAfter,
      };
      const workspaceId = parent.getAttribute?.("zen-workspace-id") ?? null;
      if (workspaceId) options.workspaceId = workspaceId;
      const folder = host.gZenFolders.createFolder([], options);
      iconIntegrityManager?.reconcileFolder?.(folder);
      return folder;
    },
    reportError: error => host.console?.error?.(
      "Better Zen Folders: unable to create a subfolder",
      error,
    ),
  };
}

export function createBrowserFolderDoubleClickRenameAdapters(host, preferences = null, visibility = null) {
  let renameStates = new WeakMap();
  const renameState = input => {
    if (!renameStates.has(input)) renameStates.set(input, {});
    return renameStates.get(input);
  };
  const activeRenameInput = () => {
    const input = host.document?.getElementById?.("tab-label-input");
    if (input?.localName !== "input" || !input.isConnected
      || !host.document.documentElement?.hasAttribute?.("zen-renaming-tab")
      || !host.gBrowser?.tabContainer?.contains?.(input)) return null;
    // The shared native editor also renames workspaces. Own only a tab editor
    // or the input immediately following the direct label of a Zen folder.
    const tab = input.closest?.(".tabbrowser-tab");
    if (tab && input.parentElement?.classList.contains("tab-editor-container")
      && tab.querySelector?.(".tab-label-container-editing")) return input;
    const label = input.previousElementSibling;
    const folder = label?.parentElement?.parentElement;
    return folder?.isZenFolder === true && folder.labelElement === label
      && label.classList?.contains("tab-label-container-editing") ? input : null;
  };
  const commitRename = input => {
    const state = renameState(input);
    if (state.exiting || state.composing || typeof host.KeyboardEvent !== "function") return false;
    state.exiting = true;
    // Let the native editor normalize, persist, notify, and clean up its target.
    // This event stays on the validated input; it is not a global Enter action.
    input.dispatchEvent(new host.KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: false,
      cancelable: true,
    }));
    return true;
  };
  const resolveLabelFromCandidate = candidate => {
    if (!candidate) return null;
    if (candidate.matches?.(".tab-group-label")) return candidate;
    return candidate.closest?.(".tab-group-label")
      ?? candidate.parentElement?.closest?.(".tab-group-label")
      ?? candidate.parentNode?.closest?.(".tab-group-label")
      ?? null;
  };
  const eventLabel = event => {
    const candidates = [event?.explicitOriginalTarget, event?.originalTarget, event?.target];
    try {
      candidates.push(...(event?.composedPath?.() ?? []));
    } catch {}
    for (const candidate of candidates) {
      const label = resolveLabelFromCandidate(candidate);
      if (label) return label;
    }
    return null;
  };
  const labelTextHit = (event, label) => {
    const x = Number(event?.clientX);
    const y = Number(event?.clientY);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return true;
    const rect = label?.getBoundingClientRect?.();
    if (!rect || y < rect.top || y > rect.bottom) return false;
    // XUL text is not guaranteed to be centred in the label's full-height box.
    // Prefer the actual laid-out text (including bidi/zoom) over canvas estimates.
    if (label?.textContent?.trim() && host.document?.createRange) {
      const range = host.document.createRange();
      try {
        range.selectNodeContents(label);
        const rects = Array.from(range.getClientRects()).filter(r => r.width !== 0 && r.height !== 0);
        if (rects.length) return rects.some(r => x >= Math.max(r.left, rect.left)
          && x <= Math.min(r.right, rect.right) && y >= r.top && y <= r.bottom);
      } catch {} finally { range.detach?.(); }
    }
    const rawText = [
      label?.value,
      label?.getAttribute?.("value"),
      label?.textContent,
    ].find(value => value !== null && value !== undefined && String(value).trim());
    const text = String(rawText ?? "");
    if (!text) return false;
    const style = host.getComputedStyle?.(label) ?? {};
    const canvas = host.document?.createElementNS?.(
      "http://www.w3.org/1999/xhtml",
      "canvas",
    );
    const context = canvas?.getContext?.("2d") ?? null;
    if (!context) return x >= rect.left && x <= rect.right;
    context.font = style.font || `${style.fontWeight || "normal"} ${style.fontSize || "16px"} ${style.fontFamily || "sans-serif"}`;
    const metrics = context.measureText(text);
    const startPadding = Number.parseFloat(style.paddingInlineStart) || 0;
    const endPadding = Number.parseFloat(style.paddingInlineEnd) || 0;
    const availableWidth = Math.max(0, rect.right - rect.left - startPadding - endPadding);
    const spacing = (Number.parseFloat(style.letterSpacing) || 0) * Math.max(0, Array.from(text).length - 1);
    const width = Math.min(metrics.width + spacing, availableWidth);
    const glyphHeight = (metrics.actualBoundingBoxAscent ?? 0) + (metrics.actualBoundingBoxDescent ?? 0)
      || Number.parseFloat(style.fontSize) || 16;
    const centerY = (rect.top + rect.bottom) / 2;
    if (Math.abs(y - centerY) > glyphHeight / 2 + 2) return false;
    const left = style.direction === "rtl"
      ? rect.right - endPadding - width
      : rect.left + startPadding;
    return x >= left && x <= left + width;
  };
  return {
    preferences,
    eventTarget: () => host.gBrowser?.tabContainer ?? host,
    renameEventTarget: () => host.document ?? host,
    clearRenameState: () => { renameStates = new WeakMap(); },
    handleRenameExit: event => {
      const input = event.target;
      // Native Enter removes the input before completing an asynchronous folder
      // rename. A reentrant blur must not invoke the native cancel handler.
      if (renameStates.get(input)?.exiting) {
        if (event.type === "blur") event.stopImmediatePropagation();
        return;
      }
      if (input !== activeRenameInput()) return;
      const state = renameState(input);
      if (event.type === "compositionstart") {
        state.composing = true;
      } else if (event.type === "compositionend") {
        state.composing = false;
        if (state.pendingBlur && host.document.activeElement !== input) commitRename(input);
        state.pendingBlur = false;
      } else if (event.type === "blur") {
        if (state.cancelled) return;
        event.stopImmediatePropagation();
        if (state.composing) state.pendingBlur = true;
        else commitRename(input);
      } else if (event.type === "keydown" && (event.key === "Enter" || event.key === "Escape")) {
        if (state.composing || event.isComposing || event.keyCode === 229) {
          // Preserve the IME default action while keeping native rename from
          // treating composition confirmation/cancellation as an editor exit.
          event.stopImmediatePropagation();
        } else if (event.key === "Enter") {
          state.exiting = true;
        } else if (preferences?.get?.("renameEscapeAction") === "cancel") {
          state.cancelled = true;
        } else {
          event.preventDefault();
          event.stopImmediatePropagation();
          commitRename(input);
        }
      }
    },
    getLabelFolder: event => {
      const label = eventLabel(event);
      const folder = label?.parentElement?.parentElement ?? null;
      return folder?.isZenFolder === true
        && folder.labelElement === label
        && labelTextHit(event, label)
        ? folder
        : null;
    },
    setTimeout: (callback, delay) => host.setTimeout(callback, delay),
    clearTimeout: timer => host.clearTimeout(timer),
    toggleFolder: folder => {
      if (visibility?.started) visibility.toggleFolder(folder);
      else folder.collapsed = !folder.collapsed;
    },
    renameFolder: folder => {
      if (typeof folder?.rename !== "function") {
        throw new Error("native Zen folder rename is unavailable");
      }
      folder.rename();
    },
    commitActiveRenameOnOutsidePointer: event => {
      const input = activeRenameInput();
      if (!input || input.contains(event?.target) || event?.composedPath?.().includes(input)) return false;
      return commitRename(input);
    },
    reportError: error => host.console?.error?.(
      "Better Zen Folders: unable to rename folder from double-click",
      error,
    ),
  };
}

export function createBrowserRestoreAdapters(
  host,
  populationRegistry = null,
  preferences = null,
  colorManager = null,
  iconIntegrityManager = null,
  visibility = null,
) {
  const liveManager = browserLiveManager(host);
  // Window capture runs before the document's URL pin hooks. Protect the
  // same tabs here, preserving each gesture's native removal and undo path.
  const canClose = tabs => host.__betterZenFoldersFolderPins?.hooks?.canClose(tabs) !== false;
  // Lazy: ordinary installations without URL-intent records do not acquire
  // policy hooks or require the new pin capability to restore old records.
  let urlPinRecovery;
  const getUrlPinRecoveryManager = () => {
    if (!urlPinRecovery) {
      const adapters = createBrowserFolderPinAdapters(host);
      urlPinRecovery = new FolderPinRecovery(adapters, new FolderPinIntentStore(adapters));
    }
    return urlPinRecovery;
  };
  const ownedFolders = new WeakSet();
  const ownedLiveStates = new WeakMap();
  const ownedColorStates = new WeakMap();
  const ownedStickyStates = new WeakMap();
  const allocateFolderId = () => {
    const generated = host.Services?.uuid?.generateUUID?.().toString?.()
      ?? host.crypto?.randomUUID?.()
      ?? null;
    if (!isNonEmptyString(generated)) {
      throw new Error("Zen-compatible UUID generation is unavailable");
    }
    return generated.replace(/^\{|\}$/g, "");
  };
  const liveState = folder => browserLiveState(liveManager, folder);
  const directItems = (folder, directItem) => browserDirectItems(host, folder, directItem);

  return {
    populationRegistry,
    preferences,
    setFolderCollapsed: (folder, collapsed) => {
      folder.collapsed = collapsed;
      host.gZenFolders?.updateFolderIcon?.(folder);
    },
    getUrlPinRecovery: tab => {
      const raw = host.SessionStore?.getCustomTabValue?.(tab, FOLDER_PIN_INTENT_KEY);
      return raw ? getUrlPinRecoveryManager().capture(tab) : null;
    },
    applyUrlPinRecovery: (tab, value) => getUrlPinRecoveryManager().apply(tab, value),
    getTabSticky: tab => visibility ? visibility.isSticky(tab) : null,
    applyStickyRecovery: (tab, sticky) => {
      if (!visibility?.store) throw new Error('Sticky recovery is not ready');
      const before = host.SessionStore.getCustomTabValue(tab,STICKY_TAB_KEY) ?? '';
      visibility.store.set(tab,sticky);
      const written = host.SessionStore.getCustomTabValue(tab,STICKY_TAB_KEY) ?? '';
      visibility.schedule();
      return () => {
        if ((host.SessionStore.getCustomTabValue(tab,STICKY_TAB_KEY) ?? '') !== written) throw new Error('Sticky recovery rollback no longer owns the value');
        host.SessionStore.setCustomTabValue(tab,STICKY_TAB_KEY,before);
        visibility.schedule();
      };
    },
    isDuplicateTab: tab => folderPinDuplicates.has(tab),
    eventTarget: () => host,
    queueMicrotask: callback => host.queueMicrotask(callback),
    newDeletionNonce: () => host.crypto.randomUUID(),
    readClosedGroupRecords: group => browserClosedGroupRecords(host, group?.id),
    countOtherNativeGroups: group => browserOtherNativeGroupCount(host, group),
    undoRegistry: () => browserUndoRegistry(host),
    getRestoredTabUrl: tab => browserRestoredTabUrl(host, tab),
    tabContainer: () => host.gBrowser?.tabContainer ?? null,
    listTabs: () => Array.from(host.gBrowser?.tabs ?? []),
    createMutationObserver: callback => typeof host.MutationObserver === "function"
      ? new host.MutationObserver(callback)
      : null,
    deferMetadataSynchronization: callback => {
      const timer = host.setTimeout(callback, 0);
      return () => host.clearTimeout(timer);
    },
    sessionStore: host.SessionStore,
    nativeGroupRestoreAvailabilityError: () => {
      if (typeof host.gBrowser?.isTabGroup !== "function") {
        return new Error("gBrowser.isTabGroup is unavailable");
      }
      if (typeof host.SessionStore?.isTabRestoring !== "function") {
        return new Error("SessionStore.isTabRestoring is unavailable");
      }
      if (
        typeof host.Services?.uuid?.generateUUID !== "function"
        && typeof host.crypto?.randomUUID !== "function"
      ) return new Error("Zen-compatible UUID generation is unavailable");
      if (typeof host.setTimeout !== "function" || typeof host.clearTimeout !== "function") {
        return new Error("native group restore deferral timers are unavailable");
      }
      return null;
    },
    deferNativeGroupRestore: callback => {
      const timer = host.setTimeout(callback, 0);
      return () => host.clearTimeout(timer);
    },
    isNativeRestoredGroup: group =>
      host.gBrowser?.isTabGroup?.(group) === true && group?.isZenFolder !== true,
    sessionRestoreReady: () => host.SessionStore?.promiseAllWindowsRestored ?? Promise.resolve(),
    workspacesReady: () => host.gZenWorkspaces?.promiseInitialized ?? Promise.resolve(),
    listNativeGroups: () => Array.from(host.gBrowser?.tabGroups ?? []),
    isExcludedNativeGroup: group =>
      group?.id === "zen-workspace-collapsible-pins"
      || group?.isZenFolder === true
      || group?.isSplitView === true
      || host.gBrowser?.isSplitViewWrapper?.(group) === true,
    isSessionRestoreCandidate: tab =>
      host.SessionStore?.isTabRestoring?.(tab) === true
      || tab?.hasAttribute?.("pending") === true,
    getNativeGroupTabs: group => Array.from(group?.tabs ?? []),
    collectPersistedZenFolders: () => {
      if (typeof host.gZenFolders?.storeDataForSessionStore !== "function") {
        throw new Error("Zen folder session-store collector is unavailable");
      }
      return host.gZenFolders.storeDataForSessionStore();
    },
    armNativeGroupRemoval: group => {
      let settled = false;
      let resolve;
      const promise = new Promise(currentResolve => { resolve = currentResolve; });
      const finish = () => {
        if (settled) return;
        settled = true;
        group?.removeEventListener?.("TabGroupRemoved", onRemoved);
        resolve();
      };
      const onRemoved = event => {
        if (event.target === group) finish();
      };
      group?.addEventListener?.("TabGroupRemoved", onRemoved, { once: true });
      return { promise, cancel: finish };
    },
    requestNativeGroupEmptyReconciliation: group => {
      const container = group?.groupContainer;
      const document = container?.ownerDocument ?? host.document;
      if (
        typeof container?.appendChild !== "function"
        || typeof container?.removeChild !== "function"
        || typeof document?.createComment !== "function"
      ) throw new Error("native group empty-state observer container is unavailable");
      const marker = document.createComment("");
      container.appendChild(marker);
      container.removeChild(marker);
    },
    releaseNativeGroupId: group => {
      const original = group.id;
      let finished = false;
      group.id = `better-zen-folders-native-${allocateFolderId()}`;
      return {
        commit: () => { finished = true; },
        rollback: () => {
          if (finished) return;
          finished = true;
          if (group.isConnected) group.id = original;
        },
      };
    },
    clearRestoreValue: tab => {
      if (typeof host.SessionStore.deleteCustomTabValue === "function") {
        try {
          host.SessionStore.deleteCustomTabValue(tab, RESTORE_KEY);
          return;
        } catch {
          // The invalid empty value prevents stale metadata if deletion fails.
        }
      }
      host.SessionStore.setCustomTabValue(tab, RESTORE_KEY, "");
    },
    get providerValidators() { return browserProviderValidators(liveManager); },
    getMaxFolderDepth: () => {
      try {
        return host.Services?.prefs?.getIntPref(
          "zen.folders.max-subfolders",
          DEFAULT_MAX_FOLDER_DEPTH,
        ) ?? DEFAULT_MAX_FOLDER_DEPTH;
      } catch {
        return DEFAULT_MAX_FOLDER_DEPTH;
      }
    },
    isSupportedTab: tab => host.gBrowser?.isTab?.(tab) === true,
    isEssential: tab => tab?.hasAttribute?.("zen-essential") === true,
    isEmptyTab: tab => isEmptyDirectItem(tab),
    isSupportedFolder: folder => Boolean(
      folder?.isZenFolder
      && (!folder.isLiveFolder || liveState(folder) !== null)
    ),
    isSupportedSplitWrapper: item => host.gBrowser?.isSplitViewWrapper?.(item) === true,
    getTabFolder: tab => browserSplitWrapper(host, tab)?.group ?? tab?.group ?? null,
    getDirectItem: tab => browserSplitWrapper(host, tab) ?? tab,
    getDirectItems: directItems,
    getGroupTabsForClose: folder => browserGroupTabsForClose(host, folder),
    getStableId: item => {
      const id = item?.id ?? item?.splitViewId;
      return id === null || id === undefined || id === "" ? null : String(id);
    },
    getFolderAncestors: browserFolderAncestors,
    findZenFolder: id => {
      const folder = host.document.getElementById(id);
      return folder?.isZenFolder === true ? folder : null;
    },
    isIdFree: id => !browserFolderIdOccupied(host, liveManager, id),
    newFolderId: allocateFolderId,
    createFolder: (tabs, options) => {
      if (typeof host.gZenFolders?.createFolder !== "function") {
        throw new Error("gZenFolders.createFolder is unavailable");
      }
      const folder = host.gZenFolders.createFolder(tabs, options);
      if (folder && typeof folder === "object") {
        ownedFolders.add(folder);
        iconIntegrityManager?.reconcileFolder?.(folder);
      }
      return folder;
    },
    setFolderIcon: (folder, iconUrl) => {
      if (typeof host.gZenFolders?.setFolderUserIcon !== "function") {
        throw new Error("gZenFolders.setFolderUserIcon is unavailable");
      }
      iconIntegrityManager?.reconcileFolder?.(folder);
      host.gZenFolders.setFolderUserIcon(folder, iconUrl);
    },
    setFolderSticky: (folder, sticky) => {
      if (!ownedFolders.has(folder) || !visibility?.started) {
        throw new Error("Sticky restoration requires a transaction-created folder and active manager");
      }
      if (!ownedStickyStates.has(folder)) ownedStickyStates.set(folder, visibility.isSticky(folder));
      visibility.setSticky(folder, sticky);
    },
    setFolderColor: (folder, color, originalId = folder.id) => {
      if (!ownedFolders.has(folder)) {
        throw new Error("folder colour may only be restored onto a transaction-created folder");
      }
      if (
        typeof colorManager?.captureLedgerState !== "function"
        || typeof colorManager?.setColor !== "function"
        || typeof colorManager?.getColor !== "function"
      ) throw new Error("Better Zen Folders colour manager is unavailable");
      if (!ownedColorStates.has(folder)) {
        ownedColorStates.set(folder, colorManager.captureLedgerState(folder));
      }
      // The record keeps its backward-compatible hex snapshot. Its original
      // identity can also carry a known, still-valid preset association, even
      // when collision handling allocates a new restored folder ID.
      const preset = colorManager.getPresetIndex?.(originalId) ?? null;
      const changed = preset === null ? colorManager.setColor(folder, color)
        : colorManager.setPresetColor(folder, preset);
      const matches = preset === null ? colorManager.getColor(folder) === color
        : colorManager.getPresetIndex(folder) === preset;
      if (changed !== true && !matches) {
        throw new Error(`unable to restore folder colour: ${folder.id}`);
      }
    },
    placeFolder: (folder, parent, placement) => {
      const container = parent?.groupContainer ?? folder.parentElement;
      if (typeof container?.insertBefore !== "function") {
        throw new Error("Zen folder placement container is unavailable");
      }
      const currentCollapse = parent?.collapsed;
      const items = directItems(parent, folder).filter(item => item !== folder);
      const target = resolveDirectInsertion(items, placement);
      container.insertBefore(folder, target);
      if (parent && typeof currentCollapse === "boolean") parent.collapsed = currentCollapse;
    },
    resolveWorkspace: workspaceId => {
      const workspaces = host.gZenWorkspaces;
      if (workspaces?.getWorkspaceFromId?.(workspaceId)) return workspaceId;
      return typeof workspaces?.activeWorkspace === "string"
        ? workspaces.activeWorkspace
        : workspaces?.getActiveWorkspace?.()?.uuid ?? null;
    },
    reportWarning: warning => host.console.warn(warning),
    validateMissingLiveFolder: snapshot => {
      browserLiveProviderPreflight(liveManager, snapshot);
      return true;
    },
    restoreLiveProvider: (folder, snapshot) =>
      restoreBrowserLiveProvider(liveManager, folder, snapshot, ownedLiveStates),
    startRestoredLiveProvider: (folder, provider, tabsState) =>
      startBrowserRestoredLiveProvider(
        liveManager,
        folder,
        provider,
        tabsState,
        ownedLiveStates,
      ),
    rollbackCreatedFolder: folder => {
      if (ownedStickyStates.has(folder)) {
        visibility.setSticky(folder, ownedStickyStates.get(folder));
        ownedStickyStates.delete(folder);
      }
      return rollbackBrowserCreatedFolder(
      host,
      liveManager,
      folder,
      ownedFolders,
      ownedLiveStates,
      colorManager,
      ownedColorStates,
      );
    },
    getFolderSticky: folder => visibility?.isSticky(folder) === true,
    getFolderColor: folder => normalizeFolderColor(colorManager?.getColor?.(folder)),
    getFolderData: folder => {
      const icon = folder.iconURL
        ?? folder.icon?.querySelector?.("svg .icon image")?.getAttribute?.("href")
        ?? null;
      return {
        id: folder.id ?? null,
        workspaceId: browserWorkspaceId(folder),
        name: String(folder.name ?? folder.label ?? ""),
        iconUrl: icon || null,
        collapsed: folder.collapsed === true,
        saved: folder.saveOnWindowClose === true,
        type: folder.isLiveFolder ? "live" : "regular",
      };
    },
    getLiveFolderState: liveState,
    getDismissed: folder => liveManager
      ? [...liveManager.dismissedItems].filter(itemId => itemId.startsWith(`${folder.id}:`))
      : undefined,
    getTabPresentation: tab => ({
      label: String(tab.zenStaticLabel ?? tab.label ?? ""),
      iconUrl: tab.image ?? null,
      muted: tab.muted === true,
    }),
    getLiveTabState: tab => {
      const itemId = tab.getAttribute?.("zen-live-folder-item-id");
      if (!isNonEmptyString(itemId)) return null;
      return {
        itemId,
        label: tab.getAttribute?.("zen-show-sublabel") ?? null,
      };
    },
    getSplit: tab => {
      const wrapper = browserSplitWrapper(host, tab);
      if (!wrapper) return null;
      const id = wrapper.splitViewId ?? wrapper.id;
      const itemSlot = wrapper.tabs.indexOf(tab);
      return id === null || id === undefined || itemSlot < 0
        ? null
        : { id: String(id), itemSlot };
    },
    resolveFolderPath: snapshots => {
      const folders = snapshots.map(snapshot => host.document.getElementById(snapshot.id));
      return folders.every(folder => folder?.isZenFolder === true) ? folders : null;
    },
    isPinned: tab => tab?.pinned === true,
    pinTab: tab => host.gBrowser.pinTab(tab),
    closeFolderTab: (tab, event) => canClose([tab]) && host.gBrowser.removeTab(tab, {
      animate: true,
      triggeringEvent: event,
    }),
    isCloseTabCommand: event => {
      const command = host.document?.getElementById?.("cmd_close");
      return Boolean(command) && event.target === command;
    },
    getCloseCommandTabs: () => host.gBrowser.multiSelectedTabsCount
      ? Array.from(host.gBrowser.selectedTabs)
      : [host.gBrowser.selectedTab],
    closeFolderTabs: (tabs, event) => canClose(tabs) && host.gBrowser.removeTabs(tabs, {
      animate: true,
      triggeringEvent: event,
    }),
    deleteFolderFromHeader: folder => folder.delete(),
    confirmFolderDelete: (folder, options) => confirmFolderDeletion(host, folder, options),
    unpinTab: tab => host.gBrowser.unpinTab(tab),
    captureDirectItemPlacement: item => ({
      parent: item?.parentNode ?? null,
      nextSibling: item?.nextSibling ?? null,
    }),
    restoreDirectItemPlacement: (item, placement) => {
      const parent = placement?.parent;
      if (typeof parent?.insertBefore !== "function") {
        throw new Error("original direct-item placement container is unavailable");
      }
      const target = placement.nextSibling?.parentNode === parent
        ? placement.nextSibling
        : null;
      parent.insertBefore(item, target);
    },
    insertDirectItem: (folder, item, target) => {
      const parent = folder.groupContainer;
      // SSTabRestoring can run between trusted mousedown and dragstart. Even an
      // already-adjacent insertBefore detaches Gecko's pressed drag source.
      if (item.parentNode === parent && (item === target || item.nextSibling === target)) return;
      parent.insertBefore(item, target);
    },
    restoreTabPresentation: (tab, presentation) => {
      tab.zenStaticLabel = presentation.label;
      tab.label = presentation.label;
      host.gBrowser.setIcon?.(tab, presentation.iconUrl);
      if (tab.muted === presentation.muted) return;
      if (typeof tab.toggleMuteAudio !== "function") {
        throw new Error("restored tab mute presentation is incompatible");
      }
      tab.toggleMuteAudio();
    },
    restoreLiveTabState: (tab, state) => {
      const sublabel = tab.querySelector?.(".zen-tab-sublabel") ?? null;
      if (state === null) {
        tab.removeAttribute?.("zen-live-folder-item-id");
        tab.removeAttribute?.("zen-show-sublabel");
        if (sublabel) {
          host.document?.l10n?.setArgs?.(sublabel, {
            tabSubtitle: "zen-default-pinned",
          });
        }
        return;
      }
      tab.setAttribute?.("zen-live-folder-item-id", state.itemId);
      if (state.label === null) {
        tab.removeAttribute?.("zen-show-sublabel");
        if (sublabel) {
          host.document?.l10n?.setArgs?.(sublabel, {
            tabSubtitle: "zen-default-pinned",
          });
        }
        return;
      }
      tab.setAttribute?.("zen-show-sublabel", state.label);
      if (sublabel) {
        host.document?.l10n?.setArgs?.(sublabel, { tabSubtitle: state.label });
      }
    },
    invalidateTabCaches: () => host.gBrowser.tabContainer._invalidateCachedTabs(),
    isSelected: tab => host.gBrowser.selectedTab === tab || tab?.selected === true,
    getSelectedTab: () => host.gBrowser.selectedTab,
    selectTab: tab => { host.gBrowser.selectedTab = tab; },
    restoreSelectedTab: tab => {
      if (tab) host.gBrowser.selectedTab = tab;
    },
    reportError: error => host.console.error("Better Zen Folders: unable to restore tab folder", error),
  };
}

export function createBrowserNewTabTransactionAdapters(
  host,
  tabContainer,
  populationRegistry = null,
  preferences = null,
) {
  let activeHandoff = null;

  const adapters = {
    populationRegistry,
    preferences,
    isFolderInCurrentWindow: folder =>
      folder.ownerGlobal === host || folder.ownerDocument?.defaultView === host,
    isFolderInActiveWorkspace: folder => {
      const workspaces = host.gZenWorkspaces;
      const activeWorkspaceId = typeof workspaces?.activeWorkspace === "string"
        ? workspaces.activeWorkspace
        : workspaces?.getActiveWorkspace?.()?.uuid ?? null;
      return activeWorkspaceId !== null && browserWorkspaceId(folder) === activeWorkspaceId;
    },
    getFolderAncestors: browserFolderAncestors,
    getDirectItems: (folder, directItem) => browserDirectItems(host, folder, directItem),
    isEmptyTab: tab => isEmptyDirectItem(tab),
    armNextTabOpen: (folder, prepareCreatedTab) => {
      activeHandoff?.cancel();
      const initialTab = host.gBrowser.selectedTab;
      const initialTabWasEmpty = initialTab?.isEmpty === true;
      const initialTabURI = initialTab?.linkedBrowser?.currentURI?.spec ?? initialTab?.url ?? null;
      const openedTabs = new Set();
      const preplacedTabs = new WeakSet();let releaseCreation = () => {};
      const closeToken = {};
      let settled = false;
      let sessionObserver = null;
      let retirementTimer = null;
      let resolvePromise;
      const promise = new Promise(resolve => { resolvePromise = resolve; });
      const isCurrentSession = () => typeof closeToken.id === "number"
        && host.gZenUIManager._isOwner?.(closeToken.id) === true;
      const finish = (tab, origin = "move") => {
        if (settled) return;
        settled = true;
        releaseCreation();
        handoff.origin = origin;
        tabContainer.removeEventListener("TabOpen", onTabOpen);
        host.removeEventListener("ZenURLBarClosed", onZenURLBarClosed);
        sessionObserver?.disconnect();
        sessionObserver = null;
        if (retirementTimer !== null) host.clearTimeout(retirementTimer);
        retirementTimer = null;
        openedTabs.clear();
        if (activeHandoff === handoff) activeHandoff = null;
        resolvePromise(tab);
      };
      const checkSession = () => {
        if (settled || retirementTimer !== null) return;
        if (isCurrentSession() && host.gURLBar?.hasAttribute("zen-newtab")) return;
        // Native Zen can dismiss an unfocused dialogue without a close event.
        // It removes zen-newtab in one task, then dispatches a focused close in
        // another. Mutation delivery occurs after that second task is queued;
        // defer once so a valid confirmation wins, with no polling/time limit.
        retirementTimer = host.setTimeout(() => {
          retirementTimer = null;
          if (!isCurrentSession() || !host.gURLBar?.hasAttribute("zen-newtab")) finish(null);
        }, 0);
      };
      const onTabOpen = event => {
        const tab = event.target;
        const tabWindow = tab?.documentGlobal ?? tab?.ownerDocument?.defaultView;
        if (
          activeHandoff !== handoff
          || !isCurrentSession()
          || tabWindow !== host
          || host.gURLBar?.hasAttribute("zen-newtab") !== true
        ) return;
        openedTabs.add(tab);
      };
      const onZenURLBarClosed = event => {
        if (host.gZenUIManager.matchesCloseToken?.(closeToken, event) !== true) return;
        if (!isCurrentSession()) return finish(null);
        if (event.detail?.onElementPicked !== true) return finish(null);
        const selectedTab = host.gBrowser.selectedTab;
        if (!selectedTab || selectedTab.closing || selectedTab.isConnected === false) return finish(null);
        // Zen dispatches confirmation after its choice has selected/navigated
        // the tab. Unrelated background TabOpen events are not that choice.
        if (openedTabs.has(selectedTab)) return finish(selectedTab, "new");
        const selectedTabURI = selectedTab?.linkedBrowser?.currentURI?.spec ?? selectedTab?.url ?? null;
        const reusedInitialTab = selectedTab === initialTab
          && initialTabWasEmpty
          && (selectedTab?.isEmpty !== true || selectedTabURI !== initialTabURI);
        finish(reusedInitialTab ? initialTab : null);
      };
      const handoff = { promise, closeToken, afterOpen: checkSession, cancel: () => finish(null),
        async waitForDismissal() {
          if ((retirementTimer === null && !isCurrentSession()) || host.gURLBar.focused || host.gURLBar._zenHandleUrlbarClose !== null) return false;
          return !(await promise) && !host.closed && host.gBrowser.selectedTab === initialTab
            && !host.gURLBar.focused && !host.gURLBar.hasAttribute("zen-newtab");
        },
        isPreplaced: tab => preplacedTabs.has(tab) && tab.group === folder };
      activeHandoff = handoff;
      const validFolder = () => isRegularFolder(folder) && folder.isConnected
        && adapters.isFolderInCurrentWindow(folder) && adapters.isFolderInActiveWorkspace(folder);
      const placement = host.__betterZenFoldersController?.adapters?.managers
        ?.find(manager => manager instanceof RelatedFolderTabsManager);
      releaseCreation = placement?.armFolderCreation({folder,
        isCurrent: () => activeHandoff === handoff && !settled && isCurrentSession()
          && host.gURLBar?.hasAttribute('zen-newtab') === true && validFolder(),
        onCreated: tab => {
          if (activeHandoff !== handoff || settled || !isCurrentSession()
              || !validFolder() || tab.group !== folder) return;
          // Native addTab callbacks can retire this request. A preparation
          // failure belongs to the transaction, not its successful native load.
          try { prepareCreatedTab?.(tab);preplacedTabs.add(tab); }
          catch (error) { handoff.preparationError = error; }
        },
      }) ?? (() => {});
      tabContainer.addEventListener("TabOpen", onTabOpen);
      host.addEventListener("ZenURLBarClosed", onZenURLBarClosed);
      sessionObserver = new host.MutationObserver(checkSession);
      sessionObserver.observe(host.gURLBar, { attributes: true, attributeFilter: ["zen-newtab"] });
      return handoff;
    },
    handleNewTab: (...args) => {
      // The folder's hover list focuses its own search box when it finishes
      // opening, which would take the address bar's focus. Close it first.
      host.document?.getElementById?.("zen-folder-tabs-popup")?.hidePopup?.();
      return host.gZenUIManager.handleNewTab(...args);
    },
    placeCreatedTab: (tab, origin, operation) => {
      const hooks = host.__betterZenFoldersFolderPins?.origins;
      return hooks?.active ? hooks.placeCreatedTab(tab, origin, operation) : operation();
    },
    pinTab: tab => host.gBrowser.pinTab(tab),
    insertDirectItem: (folder, item, target) => {
      const parent = folder.groupContainer;
      if (item.parentNode === parent && (item === target || item.nextSibling === target)) return;
      const move = () => parent.insertBefore(item, target);
      // Reusing a blank tab doesn't fire TabOpen. Update Zen's cached order
      // and session indexes as well as the visible order.
      if (typeof host.gBrowser.zenHandleTabMove === "function") host.gBrowser.zenHandleTabMove(item, move);
      else move();
    },
    selectTab: tab => { host.gBrowser.selectedTab = tab; },
    revealTab: tab => {
      try { tab.scrollIntoView?.({ block: "nearest", inline: "nearest", behavior: "instant" }); } catch {}
    },
    isBlankNewTab: tab => {
      const spec = tab.linkedBrowser?.currentURI?.spec ?? tab.url ?? null;
      return spec === "about:newtab" || spec === "about:blank" || spec === "about:home";
    },
    removeTab: tab => host.gBrowser.removeTab(tab),
    reportError: error => host.console.error("Better Zen Folders: unable to place new tab in folder", error),
  };
  return adapters;
}

export function createBrowserCollapsedFolderDragGuardAdapters(host, preferences = null, visibility = null) {
  return {
    preferences,
    eventTarget: () => host,
    dragStartTarget: () => host.gBrowser?.tabContainer ?? null,
    isNativeTabDrag: event =>
      Array.from(event.dataTransfer?.types ?? [])
        .includes("application/x-moz-tabbrowser-tab"),
    getDragSession(event) {
      try {
        const source = event.dataTransfer?.mozGetDataAt?.("application/x-moz-tabbrowser-tab", 0)
          ?? event.target?.closest?.("tab, .tab-group-label") ?? event.target;
        if (!(host.gBrowser?.isTab?.(source) || host.gBrowser?.isTabGroupLabel?.(source))
          || source.documentGlobal !== host) return null;
        // Native owns _dragData on the initiating tab or group label, not every moving member.
        return { source, data: source._dragData };
      } catch { return null; }
    },
    isDragSessionCurrent: session => !!(session?.data
      && session.source._dragData === session.data && session.source.isConnected
      && session.source.documentGlobal === host),
    acceptsDragEvent: (event, session) => {
      if (!Array.from(event.dataTransfer?.types ?? []).includes("application/x-moz-tabbrowser-tab")) return false;
      try {
        const source = event.dataTransfer?.mozGetDataAt?.("application/x-moz-tabbrowser-tab", 0);
        return (!source || source === session?.source) && event.dataTransfer?.dropEffect !== "copy";
      } catch { return false; }
    },
    getTargetFolder: event => event.target?.closest?.("zen-folder")
      ?? (event.target?.isZenFolder ? event.target : null),
    getRelatedTargetFolder: event => event.relatedTarget?.closest?.("zen-folder")
      ?? (event.relatedTarget?.isZenFolder ? event.relatedTarget : null),
    isZenFolder: folder => folder?.isZenFolder === true,
    isFolderCollapsed: folder => folder?.collapsed === true,
    isPathOnlyFolder: folder => visibility?.projection?.get(folder)?.pathOnly === true,
    beginDragExpansion: folder => {
      if (!visibility?.started) return false;
      visibility.beginDragExpansion(folder);return true;
    },
    cancelDragExpansion: folder => visibility?.cancelDragExpansion?.(folder) === true,
    releaseDragExpansion: folder => visibility?.releaseDragExpansion?.(folder),
    setFolderCollapsed: (folder, collapsed) => {
      folder.collapsed = collapsed;
      host.gZenFolders?.updateFolderIcon?.(folder);
    },
    getHoverDelayMs: () => preferences?.get?.("dragHoverDelayMs") ?? DRAG_HOVER_DELAY_MS,
    getRecollapseDelayMs: () => preferences?.get?.("dragRecollapseDelayMs") ?? 500,
    getParentFolder: folder => folder?.group ?? folder?.parentFolder
      ?? folder?.parentNode?.closest?.("zen-folder") ?? null,
    getDraggedItems(event) {
      const tab = event.target?.closest?.("tab") ?? event.target;
      if (!host.gBrowser?.isTab?.(tab) || tab.documentGlobal !== host) return [];
      return Array.from(tab._dragData?.movingTabs ?? [tab]).filter(item =>
        host.gBrowser.isTab(item) && item.documentGlobal === host
      );
    },
    isItemInFolder: (item, folder) => item?.documentGlobal === host
      && host.gBrowser?.isTab?.(item) === true && folder?.contains?.(item) === true,
    commitDragExpansion: folder => visibility?.commitDragExpansion?.(folder),
    setTimer: (callback, delay) => host.setTimeout(callback, delay),
    clearTimer: timer => host.clearTimeout(timer),
    defer(callback) {
      const timer = host.setTimeout(callback, 0);
      return () => host.clearTimeout(timer);
    },
  };
}

export function createBrowserFolderEndDropAdapters(host, visibility = null, preferences = null) {
  const tabs = host.gBrowser?.tabContainer;
  const diagnostics = new DragDiagnosticRecorder({preferences, now: () => host.performance?.now?.() ?? globalThis.performance?.now?.() ?? 0});
  const native = () => tabs?.tabDragAndDrop;
  const pins = () => host.gZenWorkspaces?.pinnedTabsContainer ?? host.gBrowser?.pinnedTabsContainer;
  const isTab = item => host.gBrowser?.isTab?.(item) === true;
  const unsupported = item => !item || item.isLiveFolder || item.splitview
    || host.gBrowser?.isSplitViewWrapper?.(item)
    || (host.gBrowser?.isTabGroup?.(item) && !item.isZenFolder)
    || ["zen-essential", "zen-live-folder-item-id", "split-view-group", "zen-glance-tab"]
      .some(name => item.hasAttribute?.(name));
  const safeAncestors = item => {
    for (let node = item; node && node !== tabs; node = node.parentElement) {
      if (unsupported(node)) return false;
    }
    return true;
  };
  const validSource = source => isTab(source) && source.isConnected
    && source.documentGlobal === host
    && tabs?.contains(source) && safeAncestors(source)
    && !source.hasAttribute("zen-empty-tab") && !source.multiselected
    && !source._dragData?.fromTabList
    && source._dragData?.movingTabs?.length === 1
    && source._dragData.movingTabs[0] === source
    && source.getAttribute("zen-workspace-id") === host.gZenWorkspaces?.activeWorkspace;
  const items = container => Array.from(container?.children ?? []).filter(item =>
    item.isZenFolder || isTab(item) || host.gBrowser?.isTabGroup?.(item)
    || host.gBrowser?.isSplitViewWrapper?.(item));
  const rowFor = item => item.isZenFolder ? item.labelContainerElement : item;
  const rendered = item => {
    if (visibility?.projection?.get(item)?.visible === false || item.hidden) return false;
    const row = rowFor(item);
    if (!row?.isConnected || !row.getClientRects().length) return false;
    const style = host.getComputedStyle(row);
    const rect = row.getBoundingClientRect();
    return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
  };
  const folderName = folder => String(folder.label || folder.labelElement?.textContent || "Folder");
  const getLayout = (source, root = null, includeLabels = true) => {
    const section = pins();
    if (!validSource(source) || !section?.isConnected || !host.gZenPinnedTabManager
      || typeof native()?.getDropEffectForTabDrag !== "function") return null;
    const chain = [];
    if (root) {
      if (!isRegularFolder(root) || !section.contains(root) || !rendered(root)) return null;
      // A local branch can end before later siblings in an outer folder. Keep
      // that boundary's identity, but offer every receiving ancestor as well.
      for (let node = root.parentElement; node && node !== section; node = node.parentElement) {
        if (node.isZenFolder) {
          if (!isRegularFolder(node) || !rendered(node)) return null;
          chain.unshift(node);
        }
      }
    }
    let tail = root ?? items(section).filter(item => item !== source && rendered(item)).at(-1);
    while (tail?.isZenFolder) {
      if (!isRegularFolder(tail) || !safeAncestors(tail)) return null;
      chain.push(tail);
      tail = items(tail.groupContainer).filter(item => item !== source && rendered(item)
        && !item.hasAttribute("zen-empty-tab")).at(-1);
    }
    if (!chain.length || (tail && unsupported(tail))) return null;
    const inner = chain.at(-1);
    const direct = items(inner.groupContainer).filter(item => item !== source);
    const anchor = direct.filter(item => !item.hasAttribute("zen-empty-tab")).at(-1)
      ?? direct.find(item => item.hasAttribute("zen-empty-tab"));
    if (!anchor || unsupported(anchor)) return null;
    // Geometry comes from rendered rows, never the full collapsed folder bounds.
    const sectionRect = section.getBoundingClientRect();
    const rtl = host.getComputedStyle(section).direction === "rtl";
    const indent = item => {
      const rect = rowFor(item).getBoundingClientRect();
      return Math.max(0, rtl ? sectionRect.right - rect.right : rect.left - sectionRect.left);
    };
    const intents = [{ anchor, before: anchor.hasAttribute("zen-empty-tab"), folder: inner,
      label: includeLabels ? `End of ${folderName(inner)}` : "", indent: tail ? indent(tail) : indent(inner) + 14 }];
    for (let i = chain.length - 1; i >= 0; i--) {
      const folder = chain[i];
      intents.push({ anchor: folder, before: false, folder: chain[i - 1] ?? null,
        label: includeLabels ? `After ${folderName(folder)} in ${i ? folderName(chain[i - 1]) : "Pinned Tabs"}` : "",
        indent: indent(folder) });
    }
    return { pins: section, root: root ?? chain[0], chain, intents, endRow: rowFor(tail ?? inner) };
  };
  const updateFooter = (footer, layout) => {
    footer.layout = layout;
    const colours = preferences?.get?.("colourCodeDragDestinations") !== false;
    if (footer.element.getAttribute("data-bzf-drop-colours") !== String(colours)) {
      footer.element.setAttribute("data-bzf-drop-colours", String(colours));
    }
    footer.rows.forEach((row, i) => {
      row.intent = layout.intents[i];
      if (row.label.textContent !== row.intent.label) row.label.textContent = row.intent.label;
      const indent = `${row.intent.indent}px`;
      if (row.element.style.getPropertyValue("--bzf-drop-indent") !== indent) {
        row.element.style.setProperty("--bzf-drop-indent", indent);
      }
      const folder = row.intent.folder;
      const colour = folder ? host.getComputedStyle(folder).getPropertyValue("--better-zen-folders-folder-color").trim() : "";
      if (row.element.style.getPropertyValue("--bzf-drop-colour") !== colour) {
        if (colour) row.element.style.setProperty("--bzf-drop-colour", colour);
        else row.element.style.removeProperty("--bzf-drop-colour");
      }
      const svg = folder?.querySelector?.(DIRECT_FOLDER_ICON_SVG_SELECTOR);
      const iconKey = svg?.outerHTML ?? (folder ? resolveFolderMenuIconSource(folder) : "");
      // Updating only changed snapshots avoids triggering our childList watcher
      // on every dragover. Isolated SVG IDs use the existing menu renderer.
      if (row.folder !== folder || row.iconKey !== iconKey || row.colour !== colour) {
        for (const child of Array.from(row.icon.children)) child.remove();
        row.folder = folder; row.iconKey = iconKey; row.colour = colour;
        if (!folder) row.icon.setAttribute("data-bzf-drop-area-icon", "true");
        else {
          row.icon.removeAttribute("data-bzf-drop-area-icon");
          if (!snapshotLiveFolderMenuIcon(host, row.element, folder, "100")) {
            const image = host.document.createElementNS("http://www.w3.org/1999/xhtml", "img");
            image.setAttribute("src", resolveFolderMenuIconSource(folder)); image.setAttribute("alt", "");
            row.icon.appendChild(image);
          }
        }
      }
    });
    if (layout.root === layout.chain[0] || !footer.element.isConnected) return;
    // Internal boundaries may have later siblings. Keep the footer in the
    // native pinned receiver, but overlay it beside this local boundary rather
    // than inserting it into a folder's animated/clipped group container.
    footer.element.setAttribute("data-bzf-drop-floating", "true");
    const viewport = layout.pins.scrollbox?.scrollbox ?? layout.pins.scrollbox ?? layout.pins;
    const clip = viewport.getBoundingClientRect(), section = layout.pins.getBoundingClientRect();
    const top = Math.max(0, clip.top) + 4;
    const bottom = Math.min(host.innerHeight ?? clip.bottom, clip.bottom) - 4;
    const left = Math.max(0, clip.left, section.left);
    const width = Math.max(0, Math.min(host.innerWidth ?? clip.right, clip.right, section.right) - left);
    const initial = footer.element.getBoundingClientRect();
    const local = host.getComputedStyle(footer.element);
    const scaleX = initial.width / parseFloat(local.width) || 1;
    const scaleY = initial.height / parseFloat(local.height) || 1;
    footer.element.style.setProperty("width", `${width / scaleX}px`);
    footer.element.style.setProperty("max-height", `${Math.max(0, bottom - top) / scaleY}px`);
    footer.element.style.setProperty("left", "0px");
    footer.element.style.setProperty("top", "0px");
    const bounds = footer.element.getBoundingClientRect();
    const desiredTop = Math.max(top, Math.min(layout.endRow.getBoundingClientRect().bottom, bottom - bounds.height));
    // A transformed sidebar can establish a scaled fixed containing block.
    // Convert measured viewport offsets and dimensions back to local CSS pixels.
    footer.element.style.setProperty("left", `${(left - bounds.left) / scaleX}px`);
    footer.element.style.setProperty("top", `${(desiredTop - bounds.top) / scaleY}px`);
  };
  const inside = (rect, x, y) => x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom;
  const onTriggerSurface = (layout, target) => {
    if (!layout || !target) return false;
    if (target === layout.pins || layout.root.contains(target) || target.contains?.(layout.root)) return true;
    // The blank divider is part of the boundary, but its Clear button (and
    // any other actionable descendants) retains its native receiver.
    const separator = layout.pins.separatorElement;
    if (!separator?.contains(target)) return false;
    const element = target.nodeType === 3 ? target.parentElement : target;
    for (let node = element; node && node !== separator.parentElement; node = node.parentElement) {
      if (node.matches?.('button, toolbarbutton, moz-button, input, select, textarea, a, [role="button"], [oncommand], [onclick], [tabindex]')) return false;
    }
    return true;
  };
  const inTrigger = (layout, pointer) => {
    if (!layout || !pointer || layout.pins !== pins() || !layout.root.isConnected
      || !layout.pins.contains(pointer.target)) return false;
    // Use one continuous strip across folder rows, gutter and blank divider.
    // Other rows/roots and actual controls remain independent receivers.
    if (!onTriggerSurface(layout, pointer.target)) return false;
    const viewport = layout.pins.scrollbox?.scrollbox ?? layout.pins.scrollbox ?? layout.pins;
    if (!inside(viewport.getBoundingClientRect(), pointer.clientX, pointer.clientY)) return false;
    const section = layout.pins.getBoundingClientRect(), end = layout.endRow.getBoundingClientRect();
    return pointer.clientX >= section.left && pointer.clientX < section.right
      && pointer.clientY >= end.bottom - Math.min(16, end.height)
      && pointer.clientY < end.bottom + 8;
  };
  // Restore only values that are still ours; never resurrect native's removed
  // indicator or overwrite a replacement/another native update.
  const ownStyle = (element, values) => {
    const saved = Object.keys(values).map(name => [name, element.style.getPropertyValue(name), element.style.getPropertyPriority(name)]);
    for (const [name, value] of Object.entries(values)) {
      if (value === "") element.style.removeProperty(name);
      else element.style.setProperty(name, value);
    }
    return () => {
      for (const [name, value, priority] of saved) {
        if (element.style.getPropertyValue(name) !== values[name]) continue;
        if (value) element.style.setProperty(name, value, priority);
        else element.style.removeProperty(name);
      }
    };
  };
  return {
    diagnostics,
    diagnosticState(source, pointer, layout, footer) {
      // Inspect only the active candidate or the target's root, never every folder.
      // Do not touch DataTransfer: acceptance observations are captured below from
      // reads already required by production, with absent fields meaning unobserved.
      const reasons = [], section = pins(), target = pointer?.target;
      const state = {reasons, inTabs: !!tabs?.contains(target), inPins: !!section?.contains(target)};
      if (!source) reasons.push("source_missing");
      else {
        if (!isTab(source)) reasons.push("source_not_tab");
        if (!source.isConnected) reasons.push("source_disconnected");
        if (source.documentGlobal !== host) reasons.push("source_foreign");
        if (!tabs?.contains(source)) reasons.push("source_outside_tabs");
        if (!safeAncestors(source)) reasons.push("source_unsupported");
        if (source.hasAttribute?.("zen-empty-tab")) reasons.push("source_placeholder");
        if (source.multiselected) reasons.push("source_multiselected");
        if (source._dragData?.fromTabList) reasons.push("source_tab_list");
        if (!source._dragData) reasons.push("session_missing");
        if (source._dragData?.movingTabs?.length !== 1 || source._dragData?.movingTabs?.[0] !== source) reasons.push("moving_items");
        if (source.getAttribute?.("zen-workspace-id") !== host.gZenWorkspaces?.activeWorkspace) reasons.push("source_workspace");
      }
      let candidate = layout;
      if (!candidate && target) {
        let root = target;
        while (root?.parentElement && root.parentElement !== section) root = root.parentElement;
        if (isRegularFolder(root)) candidate = getLayout(source, root, false);
      }
      state.targetKind = !target ? "none" : footer?.element.contains(target) ? "footer"
        : target === source ? "source" : target === section ? "section" : target === tabs ? "tabs"
        : target === section?.separatorElement ? "separator" : target.closest?.("zen-folder") ? "folder" : "other";
      if (!state.inPins) reasons.push("target_outside_pins");
      if (!candidate) reasons.push("layout_missing");
      else {
        state.candidate = diagnostics.token(candidate.root);
        state.inRoot = onTriggerSurface(candidate, target);
        if (!state.inRoot) reasons.push("target_outside_root");
        const rect = candidate.endRow.getBoundingClientRect();
        state.endTop = rect.top; state.endBottom = rect.bottom;
        state.triggerTop = rect.bottom - Math.min(16, rect.height); state.triggerBottom = rect.bottom + 8;
        const sectionRect = section.getBoundingClientRect();
        state.sectionLeft = sectionRect.left; state.sectionRight = sectionRect.right;
        state.inTrigger = !!pointer && pointer.clientX >= sectionRect.left && pointer.clientX < sectionRect.right
          && pointer.clientY >= state.triggerTop && pointer.clientY < state.triggerBottom;
        if (!state.inTrigger) reasons.push("outside_trigger");
      }
      const viewport = section?.scrollbox?.scrollbox ?? section?.scrollbox ?? section;
      if (viewport && pointer) {
        const rect = viewport.getBoundingClientRect(); state.viewportTop = rect.top; state.viewportBottom = rect.bottom;
        state.inViewport = inside(rect, pointer.clientX, pointer.clientY);
        if (!state.inViewport) reasons.push("outside_viewport");
      } else reasons.push("pointer_missing");
      if (footer) {
        const rect = footer.element.getBoundingClientRect(); state.footerTop = rect.top; state.footerBottom = rect.bottom;
      }
      return state;
    },
    eventTarget: () => host,
    dragStartTarget: () => tabs,
    getSource: event => {
      // Like native _getDragTarget, climb from Nodes, not only Elements.
      // Label Text nodes have no closest(); selection is not a safe fallback.
      for (let node = event?.target; node; node = node.parentNode) {
        if (isTab(node)) return node;
      }
      return null;
    },
    isSessionCurrent: (source, data) => Boolean(data && source?._dragData === data
      && source.isConnected && source.documentGlobal === host && tabs?.contains(source)),
    getDestinationDelayMs: () => preferences?.get?.("dragDestinationDelayMs") ?? 300,
    setDestinationTimer: (callback, delay) => {
      const timer = host.setTimeout(callback, delay);
      return () => host.clearTimeout(timer);
    },
    accepts: (source, event, dropping = false, starting = false) => {
      const observation = {nativeChecked: false};
      const result = (accepted, reason = null) => {
        try {
          if (diagnostics.enabled) diagnostics.record("acceptance", {event: diagnostics.token(event),
            source: diagnostics.token(source), accepted, ...observation, reasons: reason ? [reason] : []});
        } catch {}
        return accepted;
      };
      observation.sourceValid = validSource(source);
      if (!observation.sourceValid) return result(false, "source_ineligible");
      if (dropping && event.dataTransfer?.dropEffect !== "move") return result(false, "release_not_move");
      const dt = event.dataTransfer;
      observation.mimePresent = Array.from(dt?.types ?? []).includes("application/x-moz-tabbrowser-tab");
      if (!observation.mimePresent) return result(false, "mime_missing");
      observation.itemCount = dt.mozItemCount;
      if (observation.itemCount > 1) return result(false, "multiple_transfer_items");
      try {
        if (dt.mozGetDataAt) {
          observation.payloadMatches = dt.mozGetDataAt("application/x-moz-tabbrowser-tab", 0) === source;
          if (!observation.payloadMatches) return result(false, "payload_mismatch");
        }
        const effect = native()?.getDropEffectForTabDrag(event);
        observation.nativeChecked = true;
        observation.nativeEffect = ["move", "copy", "none", "link"].includes(effect) ? effect : "other";
        return result(effect === "move" || (starting && effect === "copy"),
          effect === "copy" ? "copy_effect" : effect !== "move" ? "native_rejected" : null);
      } catch { return result(false, "acceptance_exception"); }
    },
    getLayout,
    inTrigger,
    findLayout: (source, pointer) => {
      const visit = container => {
        for (const root of items(container)) {
          if (!isRegularFolder(root) || !rendered(root)) continue;
          const layout = getLayout(source, root);
          if (inTrigger(layout, pointer)) return layout;
          const nested = visit(root.groupContainer);
          if (nested) return nested;
        }
        return null;
      };
      return visit(pins());
    },
    createFooter: layout => {
      const element = host.document.createElementNS("http://www.w3.org/1999/xhtml", "div");
      element.setAttribute("class", "better-zen-folders-drop-footer");
      element.setAttribute("role", "group");
      element.setAttribute("aria-label", "Folder drop destinations");
      const rows = layout.intents.map((intent, index) => {
        const row = host.document.createElementNS("http://www.w3.org/1999/xhtml", "div");
        row.setAttribute("class", "better-zen-folders-drop-row");
        row.setAttribute("data-bzf-folder-end-row", String(index));
        const icon = host.document.createElementNS("http://www.w3.org/1999/xhtml", "span");
        icon.setAttribute("class", "menu-iconic-left"); icon.setAttribute("aria-hidden", "true");
        const label = host.document.createElementNS("http://www.w3.org/1999/xhtml", "span");
        label.setAttribute("class", "better-zen-folders-drop-label");
        row.appendChild(icon); row.appendChild(label);
        element.appendChild(row);
        return { element: row, intent, icon, label };
      });
      const footer = { element, rows, layout };
      const siblings = Array.from(layout.pins.children);
      layout.pins.insertBefore(element, siblings[siblings.indexOf(layout.chain[0]) + 1] ?? null);
      // Connect before snapshots allocate document-unique SVG resource IDs.
      updateFooter(footer, layout);
      return footer;
    },
    updateFooter,
    hitTest: (footer, event) => {
      if (!footer?.element.isConnected || footer.layout.pins !== pins()
        || !footer.element.contains(event.target)) return null;
      const viewport = pins().scrollbox?.scrollbox ?? pins().scrollbox ?? pins();
      if (!inside(viewport.getBoundingClientRect(), event.clientX, event.clientY)) return null;
      const bounds = footer.element.getBoundingClientRect();
      if (!inside(bounds, event.clientX, event.clientY)) return null;
      // The footer owns its indentation gutter and row gaps. Give each labeled
      // destination the full footer width and half of each adjacent gap, while
      // leaving outer margins, native rows and scroll-edge targets untouched.
      const rows = footer.rows.map(row => ({ row, rect: row.element.getBoundingClientRect() }))
        .filter(({ row, rect }) => row.element.isConnected && rect.width > 0 && rect.height > 0);
      return rows.find(({ rect }, index) => {
        const top = index ? (rows[index - 1].rect.bottom + rect.top) / 2 : bounds.top;
        const bottom = index + 1 < rows.length ? (rect.bottom + rows[index + 1].rect.top) / 2 : bounds.bottom;
        return event.clientY >= top && event.clientY < bottom;
      })?.row ?? null;
    },
    showPreview: hit => {
      native()?._clearDragOverSplit?.();
      const manager = host.gZenPinnedTabManager;
      const existing = manager._dragIndicator;
      const indicator = manager.dragIndicator;
      const rect = hit.element.getBoundingClientRect();
      // Zen translates the line by --indicator-top. Clear that offset while
      // positioning it from the row, or the last native offset is added to ours.
      const values = { top: `${Math.round(rect.bottom)}px`, left: "", "--indicator-top": "0px",
        "--indicator-left": `${rect.left}px`, "--indicator-width": `${rect.width}px` };
      const restore = ownStyle(indicator, values);
      const orientation = indicator.getAttribute("orientation");
      indicator.setAttribute("orientation", "horizontal");
      const background = host.document.getElementById("zen-dragover-background");
      const restoreBackground = background ? ownStyle(background, { visibility: "hidden" }) : null;
      hit.element.setAttribute("data-bzf-drop-active", "true");
      return () => {
        hit.element.removeAttribute("data-bzf-drop-active");
        restoreBackground?.();
        if (manager._dragIndicator !== indicator || !indicator.isConnected) return;
        const stillOwned = indicator.getAttribute("orientation") === "horizontal"
          && Object.entries(values).every(([name, value]) => indicator.style.getPropertyValue(name) === value);
        restore();
        if (indicator.getAttribute("orientation") === "horizontal") {
          if (orientation === null) indicator.removeAttribute("orientation");
          else indicator.setAttribute("orientation", orientation);
        }
        if (!existing && stillOwned) { indicator.remove(); manager._dragIndicator = null; }
      };
    },
    prepareNativeDrop: (source, intent) => {
      const data = source._dragData;
      const values = { dropElement: intent.anchor, dropBefore: intent.before,
        shouldCreateGroupOnDrop: undefined, shouldDropIntoCollapsedTabGroup: undefined };
      const saved = Object.keys(values).map(key => [key, Object.getOwnPropertyDescriptor(data, key)]);
      native()?._clearDragOverSplit?.();
      for (const [key, value] of Object.entries(values)) {
        if (value === undefined) delete data[key];
        else data[key] = value;
      }
      return () => {
        if (source._dragData !== data) return; // Native consumed it successfully.
        for (const [key, descriptor] of saved) {
          if (data[key] !== values[key]) continue;
          if (descriptor) Object.defineProperty(data, key, descriptor);
          else delete data[key];
        }
      };
    },
    defer: callback => {
      const timer = host.setTimeout(callback, 0);
      return () => host.clearTimeout(timer);
    },
    watch: callback => {
      // Drag-only. Title text does not move destinations; the chooser's own
      // footer insertion still counts so its first layout is rechecked.
      const observer = new host.MutationObserver(records => {
        if (isRelevantTabStripMutation(records, {ignoreOwnedAdditions: false})) callback();
      });
      observer.observe(tabs, { childList: true, subtree: true, attributes: true,
        attributeFilter: ["data-bzf-visibility", "hidden", "collapsed", "zen-workspace-id", "zen-live-folder", "split-view-group"] });
      // The callback only arms one deferred refresh; it never cancels scrolling.
      host.addEventListener("scroll", callback, {capture: true, passive: true});
      host.addEventListener("resize", callback, {capture: true, passive: true});
      host.addEventListener("ZenWorkspacesUIUpdate", callback, true);
      const unsubscribe = preferences?.subscribe?.("colourCodeDragDestinations", callback);
      return () => {
        unsubscribe?.();
        observer.disconnect();
        host.removeEventListener("scroll", callback, true);
        host.removeEventListener("resize", callback, true);
        host.removeEventListener("ZenWorkspacesUIUpdate", callback, true);
      };
    },
  };
}

export function createBrowserEmptyFolderAdapters(host, populationRegistry, preferences = null) {
  // Unknown content is not empty. In particular a native split tab-group is
  // distinct from both a Zen folder and a tab-split-view-wrapper.
  const realChild = item => !isEmptyDirectItem(item)
    && !item.classList?.contains("zen-tab-group-start")
    && !item.classList?.contains("pinned-tabs-container-separator");
  return {
    preferences,
    eventTarget: () => host,
    tabContainer: () => host.gBrowser?.tabContainer ?? null,
    createMutationObserver: callback => new host.MutationObserver(callback),
    isRealCloseDeparture: event =>
      host.gBrowser?.isTab?.(event.target) === true && !isEmptyDirectItem(event.target),
    closeDepartureFolder: event =>
      browserSplitWrapper(host, event.target)?.group ?? event.target?.group ?? null,
    ungroupDepartureFolder: event => event.target,
    folderUngroupDepartureFolder: event => event.target,
    getFolderAncestors: browserFolderAncestors,
    realChildren: folder => Array.from(
      folder?.allItems ?? folder?.groupContainer?.children ?? [],
    ).filter(realChild),
    deleteFolder: folder => {
      if (!isRegularFolder(folder) || folder.isConnected === false) return;
      const items = Array.from(folder.allItems ?? folder.groupContainer?.children ?? []);
      if (items.some(realChild)) return;
      // This is cleanup of an already-closed/moved last child, not another user
      // close. folder.delete() records an empty group, shadowing the real undo.
      for (const item of items) {
        if (isEmptyDirectItem(item) && host.gBrowser?.isTab?.(item) === true) {
          host.gBrowser.removeTab(item, {skipSessionStore:true, animate:false});
        }
      }
      return host.gBrowser.removeTabGroup(folder, {
        skipSessionStore: true,
        // No real tabs remain, and avoiding an await prevents repopulation races.
        skipPermitUnload: true,
      });
    },
    reportError: error => host.console.error(
      "Better Zen Folders: unable to remove empty regular folder",
      error,
    ),
    populationRegistry,
  };
}

function browserFolderButtonAdapters(host, populationRegistry, preferences = null) {
  const tabContainer = host.gBrowser?.tabContainer ?? null;
  const newTabTransaction = tabContainer && host.gZenUIManager
    ? new NewTabInFolderTransaction(createBrowserNewTabTransactionAdapters(
      host,
      tabContainer,
      populationRegistry,
      preferences,
    ))
    : null;

  return {
    preferences,
    folderMenu: () => host.document?.getElementById?.("zenFolderActions") ?? null,
    getContextFolder: event => browserContextFolder(host, event),
    createMenuItem: () => host.document.createXULElement("menuitem"),
    menuInsertionPoint: menu => Array.from(menu.children).find(
      item => item.id === "context_zenFolderNewSubfolder",
    ) ?? null,
    root: () => host.document?.documentElement ?? null,
    listFolders: () => Array.from(host.document.querySelectorAll("zen-folder")),
    getFolderRow: folder =>
      Array.from(folder.children).find(child =>
        child.classList?.contains("tab-group-label-container")
      ) ?? null,
    createToolbarButton: () => host.document.createXULElement("toolbarbutton"),
    newTabTransaction,
    tabContainer: () => tabContainer,
    createMutationObserver: callback => new host.MutationObserver(callback),
    observeEligibilityChanges: callback => {
      if (!tabContainer) return () => {};
      const onTabGroupUpdate = event => {
        if (event.target?.isZenFolder) callback(event.target);
      };
      tabContainer.addEventListener("TabGroupUpdate", onTabGroupUpdate);
      return () => tabContainer.removeEventListener("TabGroupUpdate", onTabGroupUpdate);
    },
  };
}

export function bootstrapBrowserWindow(host) {
  if (host.location?.href !== "chrome://browser/content/browser.xhtml") return;

  host.__betterZenFoldersController?.destroy();
  try { migrateLegacySettings(host.Services?.prefs); }
  catch (error) { host.console?.warn?.("Better Zen Folders: settings migration failed", error); }
  const populationRegistry = new FolderPopulationRegistry();
  const preferences = new BetterZenFoldersPreferences(createBrowserPreferenceAdapters(host));
  const colorManager = new FolderColorManager(createBrowserFolderColorAdapters(host), preferences);
  const iconIntegrityManager = new FolderIconIntegrityManager(
    createBrowserFolderIconIntegrityAdapters(host),
  );
  const pins = new FolderPinRuntime(host,preferences);
  const managers = [preferences, colorManager, iconIntegrityManager, pins];
  const visibility = new StickyFolderVisibilityManager(host, preferences);
  managers.push(new RelatedFolderTabsManager(host, visibility));
  managers.push(visibility);
  managers.push(new FolderNavigationManager(host));
  managers.push(new FolderPreviewAnchorManager(host));
  managers.push(new FolderPreviewHierarchyManager(host, preferences, {
    isSticky: item => visibility.stickyEnabled(item) && visibility.isSticky(item),
    isUrlPinned: tab => pins.policy?.active === true && pins.store?.read(tab)?.explicit === true,
  }));
  managers.push(new FolderColorMenuManager(
    createBrowserFolderColorMenuAdapters(host, preferences),
    colorManager,
  ));
  managers.push(new MoveToFolderMenuDecorator(
    createBrowserMoveToFolderMenuAdapters(host, preferences),
    colorManager,
  ));
  managers.push(new FolderMoveMenuManager(host, preferences, colorManager, populationRegistry));
  managers.push(new SpaceMoveMenuManager(host, preferences));
  managers.push(new MovedTabsMenuManager(host, preferences));
  managers.push(new FolderHeaderDropPlacementManager(host, preferences));
  managers.push(new SubfolderCreationManager(
    createBrowserSubfolderCreationAdapters(host, preferences, iconIntegrityManager),
  ));
  managers.push(new FolderDoubleClickRenameManager(
    createBrowserFolderDoubleClickRenameAdapters(host, preferences, visibility),
  ));
  managers.push(new HierarchyGuidePreferenceProjection({
    preferences,
    root: () => host.document?.documentElement ?? null,
  }));
  managers.push(new FolderSpaceColourPreferenceProjection({
    preferences,
    root: () => host.document?.documentElement ?? null,
  }));
  managers.push(new FolderNameSizePreferenceProjection({
    preferences,
    root: () => host.document?.documentElement ?? null,
  }));
  if (
    typeof host.SessionStore?.getCustomTabValue === "function"
    && typeof host.SessionStore?.setCustomTabValue === "function"
  ) {
    const restoreAdapters = createBrowserRestoreAdapters(
      host,
      populationRegistry,
      preferences,
      colorManager,
      iconIntegrityManager,
      visibility,
    );
    const restoreManager = new FolderRestoreManager(restoreAdapters);
    managers.push(restoreManager);
    managers.push(new NativeRestoreArtifactReconciler(restoreManager, restoreAdapters));
  }
  managers.push(new FolderButtonManager(
    browserFolderButtonAdapters(host, populationRegistry, preferences),
  ));
  managers.push(new FolderUnloadManager(host));
  managers.push(new EmptyRegularFolderManager(
    createBrowserEmptyFolderAdapters(host, populationRegistry, preferences),
    populationRegistry,
  ));
  const folderEndDrops = new FolderEndDropManager(createBrowserFolderEndDropAdapters(host, visibility, preferences));
  managers.push(folderEndDrops);
  managers.push(new DragDiagnosticsMenuManager(host, preferences, folderEndDrops.adapters.diagnostics));
  managers.push(new CollapsedFolderDragGuard(folderEndDrops.composeHoverAdapters(
    createBrowserCollapsedFolderDragGuardAdapters(host, preferences, visibility),
  )));
  const controller = new BetterZenFoldersController({
    createAbortController: () => new host.AbortController(),
    managers,
  });
  host.__betterZenFoldersController = controller;
  controller.start();
  host.addUnloadListener(controller.boundDestroy);
}

export function bootstrapSettingsWindow(host) {
  if (!/^about:(?:preferences|settings)(?:[?#]|$)/.test(host.location?.href ?? "")) return;
  host.__betterZenFoldersSettingsCleanup?.();
  try { migrateLegacySettings(host.Services?.prefs); }
  catch (error) { host.console?.warn?.("Better Zen Folders: settings migration failed", error); }
  // Each part's release is kept as soon as it is installed, so the cleanup removes
  // every observer and listener even if a later part fails, and runs only once (a
  // second copy of this script calls it, and so does the window's unload).
  const releases = [];
  const cleanup = () => {
    for (const release of releases.splice(0).reverse()) {
      try { release(); } catch (error) { host.console?.warn?.("Better Zen Folders: settings cleanup failed", error); }
    }
  };
  host.__betterZenFoldersSettingsCleanup = cleanup;
  host.addUnloadListener?.(cleanup);
  const preferences = new BetterZenFoldersPreferences(createBrowserPreferenceAdapters(host));
  preferences.start();
  releases.push(() => preferences.destroy());
  for (const install of [installNumericSettingsUi, installSettingsRowsUi, installPresetColoursUi, installDrawnChoicesUi]) {
    try { releases.push(install(host, preferences)); }
    catch (error) { host.console?.warn?.("Better Zen Folders: settings page change failed", error); }
  }
}

if (typeof window !== "undefined") {
  bootstrapBrowserWindow(window);
  bootstrapSettingsWindow(window);
}

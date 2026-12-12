import { ZEN_BUILT_IN_ICONS } from "./modules/src/zen/common/emojis/ZenBuiltInIcons.mjs";
import { IONICON_ICONS } from "./modules/src/zen/common/emojis/ZenIoniconsIcons.mjs";
import { createIconRecord } from "./modules/src/zen/common/emojis/ZenIconRegistry.mjs";
import { LUCIDE_ICONS } from "./modules/src/zen/common/emojis/ZenLucideIcons.mjs";
import { scanCustomIconPacks } from "./modules/src/zen/common/emojis/ZenCustomIconPacks.mjs";
import {
  readFolderShapeState,
  setFolderShapeState,
} from "./modules/src/zen-icons-sine/folder-shape-state.mjs";
import { reconcileNativeIcons } from "./modules/src/zen-icons-sine/native-reconciler.mjs";
import { createPickerModel } from "./modules/src/zen-icons-sine/picker-model.mjs";
import { createSelectionBridge } from "./modules/src/zen-icons-sine/selection-bridge.mjs";
import { BLANK_TAB_ICON, createTabIconController } from "./modules/src/zen-icons-sine/tab-default.mjs";
import { readPickerDefaults, writePickerDefaults } from "./modules/src/zen-icons-sine/picker-defaults.mjs";
import { categoryDisplayName } from "./modules/src/zen/common/emojis/ZenIconCategories.mjs";
import {connectIconSettings} from './modules/src/zen-icons-sine/settings.mjs';
import {connectIconGestures} from './modules/src/zen-icons-sine/icon-gestures.mjs';
import { GRID_KEYS, gridKeyAction, startsTyping } from "./modules/src/zen-icons-sine/grid-keyboard.mjs";
import { folderLucideSourceForStoredValue, folderSelectionValueForRecord } from "./modules/src/zen-icons-sine/folder-icon-source.mjs";
import { findFolderForAnchor } from "./modules/src/zen-icons-sine/folder-anchor.mjs";
import { writeFolderIcon } from "./modules/src/zen-icons-sine/folder-icon-writer.mjs";
import {customStoragePaths,ensureCustomStorage,CUSTOM_CONTENT_PREFIX,LEGACY_CUSTOM_CONTENT_PREFIX,canonicalCustomSource,customSourceParts} from './modules/src/zen-icons-sine/custom-storage.mjs';
import {
  BZF_FOLDER_COLOR_ATTRIBUTE,
  applyFolderIconPresentation,
  connectFolderColorBridge,
  selectDefaultFolderIcon,
} from "./modules/src/zen-icons-sine/folder-presentation.mjs";
import {
  DEFAULT_ICON_FALLBACK,
  customIconSourceAvailability,
  resolveCustomImageDisplaySource,
} from "./modules/src/zen-icons-sine/custom-image-fallback.mjs";
import {
  ADDED_PICTURES_PACK,
  MAX_CLIPBOARD_BYTES,
  MAX_PICTURE_BYTES,
  PictureError,
  createAddressCheck,
  downloadPicture,
  nameFromAddress,
  ownsPicture,
  pasteWantsPicture,
  pastedPictureName,
  pictureErrorMessage,
  preparePicture,
  randomToken,
  readLedger,
  removePicture,
  savePicture,
  sha256Hex,
  withoutExtension,
} from "./modules/src/zen-icons-sine/picture-import.mjs";
import { channelTransport, resolveHost } from "./modules/src/zen-icons-sine/picture-network.mjs";

const PREFIX = "[Zen Icons]";
const PANEL_ID = "PanelUI-zen-emojis-picker";
const ROOT_ID = "zen-icons-sine-root";
const FILTER_PANEL_ID = "zen-icons-sine-filter-panel";
const ADD_SECTION_ID = "zen-icons-sine-add-picture";
const ADD_PICTURE_HINT = "Right-click a picture you added to remove it.";
// Only icon sets and categories wait for Save; Show Folder Outline saves at once.
const FILTER_UNSAVED = "Icon sets and categories you change here last until the picker closes. Save them to keep them.";
const XHTML = "http://www.w3.org/1999/xhtml";
const FOLDER_SHAPE_PREF = "zen.icons.folder-shapes";
const INITIAL_RECORD_BATCH = 30;
const SEARCH_DEBOUNCE_MS = 100;
const PICKER_SELECTOR = `#${ROOT_ID}, #${FILTER_PANEL_ID}`;
const FOLDER_ICON_IMAGE_SELECTOR =
  ":scope > .tab-group-label-container > .tab-group-folder-icon svg .icon image";

const PROVIDER_LABELS = Object.freeze({
  emoji: "Emojis",
  zen: "Zen Icons",
  lucide: "Lucide",
  custom: "Custom Icons",
});

function loadEmojiRecords() {
  const scope = {};
  Services.scriptloader.loadSubScript(
    "chrome://sine/content/zen-icons-local/ZenEmojisData.min.mjs",
    scope,
  );
  return scope.ZenEmojisData.map((emoji) =>
    createIconRecord({
      id: `u-${[...emoji.emoji]
        .map((character) => character.codePointAt(0).toString(16))
        .join("-")}`,
      provider: "emoji",
      name: emoji.name || emoji.tags.at(-1) || emoji.emoji,
      aliases: emoji.tags,
      tags: emoji.tags,
      categories: [emoji.category || "Other"],
      source: emoji.emoji,
      kind: "emoji",
      order: emoji.order,
    }),
  );
}

// runtime.sys.mjs is evaluated once per process, so every window shares one
// immutable base catalogue instead of re-reading and re-indexing the emoji data.
let sharedBaseRecords = null;
function baseCatalogRecords() {
  sharedBaseRecords ??= Object.freeze([
    ...loadEmojiRecords(),
    ...ZEN_BUILT_IN_ICONS,
    ...IONICON_ICONS,
    ...LUCIDE_ICONS,
  ]);
  return sharedBaseRecords;
}

// Cheap superset of customSourceParts(): rejects favicon data:/http(s) values
// without scanning them. customSourceParts() still decides.
function mayBeCustomSource(value) {
  return (
    typeof value === "string" &&
    (value.startsWith(CUSTOM_CONTENT_PREFIX) ||
      value.startsWith(LEGACY_CUSTOM_CONTENT_PREFIX) ||
      value.startsWith("file:"))
  );
}

function html(document, tag, className = "") {
  const element = document.createElementNS(XHTML, tag);
  if (className) {
    element.className = className;
  }
  if (tag === "button" || tag === "input") {
    element.setAttribute("closemenu", "none");
  }
  return element;
}

function categoryArtwork(document, icon, sources = []) {
  const container=html(document,'span','zen-icons-category-icon');
  container.setAttribute('aria-hidden','true');
  let index=0;
  const next=()=>{
    container.replaceChildren();
    if(index>=sources.length){container.textContent=icon;return;}
    const image=html(document,'img','zen-icons-category-artwork');
    image.alt='';
    image.addEventListener('error',next,{once:true});
    image.src=sources[index++];
    container.append(image);
  };
  next();
  return container;
}

function customRootPath() {
  return customStoragePaths(PathUtils.profileDir,PathUtils.join).root;
}

// The picker is as wide as the sidebar, but never narrower than this: a
// collapsed sidebar (icons only) is about 60 px, too narrow for a search box.
const MIN_PICKER_WIDTH = 240;

function updatePickerWidth(document, panel, anchor) {
  const sidebar =
    anchor?.closest?.("#navigator-toolbox") ??
    document.getElementById("navigator-toolbox");
  // A hidden or missing sidebar measures 0 px: the picker then gets the
  // minimum width, so a width from an earlier, wider opening is not kept.
  const sidebarWidth = Math.round(sidebar?.getBoundingClientRect().width ?? 0);
  const windowWidth = document.defaultView?.innerWidth || Infinity;
  const width = Math.min(Math.max(sidebarWidth, MIN_PICKER_WIDTH), windowWidth - 16);
  if (width > 0) {
    panel.style.setProperty("--zen-icons-picker-width", `${width}px`);
    panel.setAttribute("width", String(width));
  }
}

function customSourceFor(filePath) {
  const relative = filePath
    .slice(customRootPath().length + 1)
    .replaceAll("\\", "/")
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  // Zen currently identifies image-backed Space icons by an `.svg` suffix.
  // The fragment is not sent to the file request, so the original raster
  // image is loaded while the stored value remains compatible with Zen.
  return `${CUSTOM_CONTENT_PREFIX}${relative}#zen-icon.svg`;
}

let storageReady=null;
async function loadCustomCatalog() {
  storageReady??=ensureCustomStorage({profileDir:PathUtils.profileDir,pathUtils:PathUtils,ioUtils:IOUtils,isSymlinkFor:path=>{
    const file=Cc['@mozilla.org/file/local;1'].createInstance(Ci.nsIFile);file.initWithPath(path);return file.exists()&&file.isSymlink();
  }}).catch(error=>{storageReady=null;throw error;});
  await storageReady;
  const ledger = await readLedger({ profileDir: PathUtils.profileDir, pathUtils: PathUtils, ioUtils: IOUtils });
  const result = await scanCustomIconPacks({
    rootDirectory: customRootPath(),
    sourceFor: customSourceFor,
    addedPictureLabels: new Map(Object.entries(ledger.pictures).map(([file, entry]) => [file, entry.label])),
  });
  for (const warning of result.warnings) {
    console.warn(`${PREFIX} ${warning}`);
  }
  return {
    records: result.records,
    categoryMetadata: result.categoryMetadata,
    storagePrepared:true,
    ledger,
  };
}

function openCustomFolder() {
  const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
  file.initWithPath(customRootPath());
  file.launch();
}

function folderId(folder) {
  return folder?.id || folder?.getAttribute("id") || null;
}

function hasNativeFolderShape(folder) {
  return Boolean(folder && "showFolderShape" in folder);
}

function readFolderShape(folder) {
  if (hasNativeFolderShape(folder)) {
    return folder.showFolderShape;
  }
  const id = folderId(folder);
  return id
    ? readFolderShapeState(
        Services.prefs.getStringPref(FOLDER_SHAPE_PREF, ""),
        id,
      )
    : true;
}

function applyFolderShape(folder, availableCustomSources = null) {
  if (!folder?.matches?.("zen-folder, tab-group")) {
    return;
  }
  const image = folder.querySelector(
    ":scope > .tab-group-label-container > .tab-group-folder-icon svg .icon image",
  );
  const source = image?.getAttribute("href") || "";
  const customAvailability = customIconSourceAvailability(
    source,
    availableCustomSources,
  );
  const unavailable = customAvailability === false;
  folder.toggleAttribute("zen-icons-custom-unavailable", unavailable);
  folder.toggleAttribute(
    "zen-icons-hide-folder-shape",
    !hasNativeFolderShape(folder) && !readFolderShape(folder) && !unavailable,
  );
  applyFolderIconPresentation({
    folder,
    showFolderShape: readFolderShape(folder),
    source,
    unavailable,
  });
}

function writeFolderShape(folder, showFolderShape) {
  if (hasNativeFolderShape(folder)) {
    folder.showFolderShape = showFolderShape;
    return;
  }
  const id = folderId(folder);
  if (!id) {
    return;
  }
  Services.prefs.setStringPref(
    FOLDER_SHAPE_PREF,
    setFolderShapeState(
      Services.prefs.getStringPref(FOLDER_SHAPE_PREF, ""),
      id,
      showFolderShape,
    ),
  );
  applyFolderShape(folder);
}

function updateFolderIcon(document, folder, value) {
  const result = writeFolderIcon({ document, folder, value });
  folder?.dispatchEvent?.(
    new document.defaultView.CustomEvent("TabGroupUpdate", { bubbles: true }),
  );
  return result;
}

function fileURLForPath(filePath) {
  const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
  file.initWithPath(filePath);
  return Services.io.newFileURI(file).spec;
}

function selectionValueForRecord(document, record, options) {
  // Tab/space images do not forward the picker's context-stroke. These
  // generated variants paint independently while folder assets stay maskable.
  if (record.provider === "lucide") {
    return record.source.replace("/lucide/", "/display-lucide/");
  }
  if (record.kind !== "emoji" || !options?.emojiAsSVG) {
    return record.source;
  }
  const text = record.source.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><text y="27" font-size="27" x="16" text-anchor="middle" font-family="Segoe UI Emoji, Apple Color Emoji, Noto Color Emoji, sans-serif">${text}</text></svg>`;
  const bytes = new TextEncoder().encode(svg);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return `data:image/svg+xml;base64,${document.defaultView.btoa(binary)}`;
}

function createRecordButton(document, record, onSelect) {
  const button = html(document, "button", "zen-icons-result");
  button.type = "button";
  button.title = `${record.name} — ${PROVIDER_LABELS[record.provider]}`;
  button.dataset.iconId = record.id;
  button.dataset.provider = record.provider;
  button.setAttribute("aria-label", button.title);
  if (record.kind === "emoji") {
    button.textContent = record.source;
    button.classList.add("zen-icons-result-emoji");
  } else {
    const image =
      record.provider === "lucide"
        ? document.createXULElement("image")
        : html(document, "img");
    image.classList.add("zen-icons-result-image");
    if (record.provider === "lucide") {
      image.style.listStyleImage = `url("${record.source}")`;
      image.dataset.source = record.source;
    } else {
      image.setAttribute("src", record.source);
    }
    image.setAttribute("alt", "");
    button.append(image);
  }
  button.addEventListener("click", () => onSelect(record));
  return button;
}

// Shown instead of an empty list, so a search with no matches (or a Filter
// that hides everything) does not look like a broken picker.
function emptyMessage(document, state, unreadable = false) {
  const box = html(document, "div", "zen-icons-empty");
  box.setAttribute("role", "status");
  const title = html(document, "p", "zen-icons-empty-title");
  const hint = html(document, "p", "zen-icons-empty-hint");
  const filtered =
    state.enabledProviders.length < state.availableProviders.length ||
    state.disabledCategories.length > 0;
  if (unreadable) {
    title.textContent = "Couldn’t load the pictures";
    hint.textContent = "Check that the files still open, then reopen the picker.";
  } else if (state.query) {
    title.textContent = "No icons found";
    hint.textContent = "Built-in icons have English names. Try another word"
      + (filtered ? ", or show more in Filter." : ".");
  } else {
    title.textContent = "No icons to show";
    hint.textContent = "Turn on an icon set or category in Filter.";
  }
  box.append(title, hint);
  return box;
}

function createPickerView({
  document,
  panel,
  model,
  bridge,
  getOptions,
  getFolder,
  getTab = () => null,
  tabIcons = null,
  saveDefaults = null,
  refreshFolder = applyFolderShape,
  pictures = null,
}) {
  let destroyed = false;
  const root = document.createXULElement("vbox");
  root.id = ROOT_ID;
  root.addEventListener("command", (event) => event.stopPropagation());
  const toolbar = html(document, "div", "zen-icons-toolbar");
  const search = html(document, "input", "zen-icons-search");
  search.type = "search";
  // Hebrew or Arabic text then starts at the right, as in Zen's other fields.
  search.dir = "auto";
  // Short enough to fit a narrow sidebar; the label keeps the full wording.
  search.placeholder = "Search icons";
  search.setAttribute("aria-label", "Search icons and tags");
  const filterButton = html(document, "button", "zen-icons-filter-button");
  filterButton.type = "button";
  filterButton.setAttribute("aria-label", "Filter Icons");
  filterButton.setAttribute("tooltiptext", "Filter Icons");
  filterButton.title = "Filter Icons";
  filterButton.setAttribute("closemenu", "none");
  filterButton.setAttribute("aria-expanded", "false");
  filterButton.setAttribute("aria-controls", FILTER_PANEL_ID);
  const filterIcon = document.createXULElement("image");
  filterIcon.classList.add("zen-icons-filter-icon");
  filterIcon.style.listStyleImage =
    'url("chrome://sine/content/zen-icons-local/lucide/list-filter.svg")';
  filterButton.append(filterIcon);
  toolbar.append(search);

  // Add Your Own Picture: a toolbar button opens a small section under the
  // search box with the three ways to add a picture. A removal is confirmed in
  // a bar in the same place.
  const pictureControls = [];
  const pictureButton = (label, icon) => {
    const button = html(document, "button", "zen-icons-add-action");
    button.type = "button";
    const symbol = document.createXULElement("image");
    symbol.classList.add("zen-icons-add-symbol");
    symbol.setAttribute("aria-hidden", "true");
    symbol.style.listStyleImage = `url("chrome://sine/content/zen-icons-local/lucide/${icon}.svg")`;
    const text = html(document, "span");
    text.textContent = label;
    button.append(symbol, text);
    pictureControls.push(button);
    return button;
  };
  let addButton = null;
  let addSection = null;
  let addStatus = null;
  let addressInput = null;
  let removeBar = null;
  if (pictures) {
    addButton = html(document, "button", "zen-icons-add-button");
    addButton.type = "button";
    addButton.title = "Add Your Own Picture";
    addButton.setAttribute("aria-label", "Add Your Own Picture");
    addButton.setAttribute("aria-expanded", "false");
    addButton.setAttribute("aria-controls", ADD_SECTION_ID);
    const addIcon = document.createXULElement("image");
    addIcon.classList.add("zen-icons-filter-icon");
    addIcon.style.listStyleImage =
      'url("chrome://sine/content/zen-icons-local/lucide/image-plus.svg")';
    addButton.append(addIcon);
    toolbar.append(addButton);

    addSection = html(document, "section", "zen-icons-add-section");
    addSection.id = ADD_SECTION_ID;
    addSection.hidden = true;
    addSection.setAttribute("aria-label", "Add Your Own Picture");
    const actions = html(document, "div", "zen-icons-add-row");
    const fileButton = pictureButton("From a File…", "folder-open");
    const pasteButton = pictureButton("Paste Picture", "clipboard-paste");
    actions.append(fileButton, pasteButton);
    const addressRow = html(document, "div", "zen-icons-add-row zen-icons-add-address");
    addressInput = html(document, "input", "zen-icons-add-address-input");
    addressInput.type = "url";
    addressInput.dir = "auto";
    addressInput.placeholder = "Web address";
    addressInput.setAttribute("aria-label", "Web address of a picture");
    addressInput.spellcheck = false;
    pictureControls.push(addressInput);
    const downloadButton = pictureButton("Download", "download");
    addressRow.append(addressInput, downloadButton);
    const note = html(document, "p", "zen-icons-add-note");
    note.textContent =
      "PNG, JPG, WebP, AVIF or ICO, up to 5 MB. Web pictures are saved locally.";
    addStatus = html(document, "p", "zen-icons-add-status");
    addStatus.dir = "auto";
    addStatus.setAttribute("role", "status");
    addStatus.textContent = ADD_PICTURE_HINT;
    addSection.append(actions, addressRow, note, addStatus);

    removeBar = html(document, "div", "zen-icons-remove-bar");
    removeBar.hidden = true;
    removeBar.setAttribute("role", "group");

    fileButton.addEventListener("click", () =>
      runPictureTask(() => pictures.fromFile(), "Choose a picture…"));
    pasteButton.addEventListener("click", () =>
      runPictureTask(() => pictures.fromClipboard(), "Adding the picture…"));
    const download = () => {
      if (!addressInput.value.trim()) {
        setPictureStatus(pictureErrorMessage(new PictureError("bad-address")), "error");
        addressInput.focus();
        return;
      }
      runPictureTask(
        () => pictures.fromAddress(addressInput.value),
        "Downloading…",
        () => { addressInput.value = ""; },
      );
    };
    downloadButton.addEventListener("click", download);
    addressInput.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.isComposing || event.altKey ||
          event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      event.stopPropagation();
      download();
    });
    addButton.addEventListener("click", () => showAddSection(addSection.hidden));
  }
  toolbar.append(filterButton);

  const filterMenu = html(document, "div", "zen-icons-filter-menu");
  const filterPanel = document.createXULElement("panel");
  filterPanel.id = FILTER_PANEL_ID;
  filterPanel.setAttribute("type", "arrow");
  filterPanel.setAttribute("orient", "vertical");
  filterPanel.setAttribute("position", "end_before");
  filterPanel.setAttribute("level", "top");
  filterPanel.setAttribute("noautofocus", "true");
  filterPanel.setAttribute("role", "dialog");
  filterPanel.setAttribute("aria-label", "Filter Icons");
  filterPanel.addEventListener("command", (event) => event.stopPropagation());
  const providerSection = html(document, "div", "zen-icons-filter-section");
  const providerTitle = html(document, "strong");
  providerTitle.textContent = "Icon Sets";
  providerSection.append(providerTitle);
  const categorySection = html(document, "div", "zen-icons-filter-section");
  const categoryTitle = html(document, "strong");
  categoryTitle.textContent = "Categories";
  const categoryHint = html(document, "p", "zen-icons-filter-hint");
  categoryHint.textContent = "Untick a category to hide it. Click its name to jump to it.";
  categorySection.append(categoryTitle, categoryHint);
  const folder = getFolder();
  const openingOptions = getOptions();
  const isFolderPicker =
    (openingOptions?.showFolderShape !== null &&
      openingOptions?.showFolderShape !== undefined) ||
    Boolean(folder);
  let shapeCheckbox = null;
  const setShowFolderShape = (showFolderShape) => {
    if (shapeCheckbox) {
      shapeCheckbox.checked = showFolderShape;
    }
    if (typeof openingOptions?.onFolderShapeChange === "function") {
      openingOptions.onFolderShapeChange(showFolderShape);
    } else {
      writeFolderShape(folder, showFolderShape);
    }
    refreshFolder(folder);
  };
  filterMenu.append(providerSection);
  if (isFolderPicker) {
    const shapeLabel = html(document, "label", "zen-icons-folder-shape");
    shapeCheckbox = html(document, "input");
    shapeCheckbox.type = "checkbox";
    shapeCheckbox.checked =
      openingOptions?.showFolderShape ?? readFolderShape(folder);
    shapeCheckbox.addEventListener("change", () => {
      setShowFolderShape(shapeCheckbox.checked);
    });
    shapeLabel.append(
      shapeCheckbox,
      document.createTextNode("Show Folder Outline"),
    );
    filterMenu.append(shapeLabel);
  }
  filterMenu.append(categorySection);
  filterPanel.append(filterMenu);
  (document.getElementById("mainPopupSet") ?? document.documentElement).append(
    filterPanel,
  );

  const customFolderButton = html(
    document,
    "button",
    "zen-icons-open-custom-folder",
  );
  customFolderButton.type = "button";
  customFolderButton.textContent = "Open Custom Icons Folder";
  customFolderButton.addEventListener("click", openCustomFolder);
  filterMenu.append(customFolderButton);
  const defaultsNote = html(document, "p", "zen-icons-defaults-note");
  const pickerName = {tab: "tab", folder: "folder", space: "Space"}[model.snapshot().defaultChoice.kind];
  defaultsNote.textContent = FILTER_UNSAVED;
  const saveDefaultsButton = html(document, "button", "zen-icons-save-defaults");
  saveDefaultsButton.type = "button";
  const contextName = {tab: "Tabs", folder: "Folders", space: "Spaces"}[model.snapshot().defaultChoice.kind];
  saveDefaultsButton.textContent = `Save as Defaults for ${contextName}`;
  saveDefaultsButton.addEventListener("click", () => {
    saveDefaults?.(model.snapshot());
    defaultsNote.textContent = `Saved. The ${pickerName} picker now opens like this; the others keep their own.`;
  });
  defaultsNote.setAttribute("role", "status");
  if (saveDefaults) filterMenu.append(defaultsNote, saveDefaultsButton);

  const defaultSection = html(document, "section", "zen-icons-default-section");
  const defaultHeading = html(document, "div", "zen-icons-default-heading");
  defaultHeading.textContent = "Default";
  const defaultContainer = html(document, "div", "zen-icons-default-container");
  const defaultButton = html(
    document,
    "button",
    "zen-icons-result zen-icons-default-choice",
  );
  defaultButton.type = "button";
  defaultContainer.append(defaultButton);
  const isTabPicker = model.snapshot().defaultChoice.kind === "tab";
  const resetButton = html(document, "button", "zen-icons-reset-tab-icon");
  resetButton.type = "button";
  resetButton.setAttribute("aria-label", "Reset Icon");
  const resetSymbol = document.createXULElement("image");
  resetSymbol.classList.add("zen-icons-reset-symbol");
  resetSymbol.setAttribute("aria-hidden", "true");
  resetSymbol.style.listStyleImage = 'url("chrome://sine/content/zen-icons-local/lucide/rotate-ccw.svg")';
  const resetLabel = html(document, "span", "zen-icons-reset-label");
  resetLabel.textContent = "Reset Icon";
  resetButton.append(resetSymbol, resetLabel);
  resetButton.title = "Remove the custom icon and restore this tab's website icon";
  defaultSection.append(defaultHeading, defaultContainer);
  const groupsContainer = html(document, "div", "zen-icons-groups");
  root.append(toolbar);
  const body = html(document, "div", "zen-icons-body");
  if (removeBar) body.append(removeBar);
  if (addSection) body.append(addSection);
  if (isTabPicker) body.append(resetButton);
  body.append(defaultSection, groupsContainer);
  root.append(body);
  panel.append(root);
  const collapsed = new Set();
  // Keyboard state. Category grids are all as wide as the results list, so
  // their column count is read when that list changes size (for example when
  // a scrollbar appears or goes), not on every key press. The Default row is
  // laid out differently (no gap, one more column), so it is never measured.
  let gridColumns = 0;
  let pendingFocusIconId = null;
  const focusIcon = (button) => {
    button.focus({ preventScroll: true });
    button.scrollIntoView({ block: "nearest" });
  };
  const measureColumns = () => {
    if (destroyed) return;
    const grid = groupsContainer.querySelector(".zen-icons-grid:not([hidden])");
    const tracks = grid
      ? String(document.defaultView.getComputedStyle(grid).gridTemplateColumns ?? "")
          .split(/\s+/)
          .filter(Boolean).length
      : 0;
    gridColumns = tracks;
  };
  const ResizeObserverClass = document.defaultView.ResizeObserver;
  const resizeObserver = ResizeObserverClass
    ? new ResizeObserverClass(() => measureColumns())
    : null;
  resizeObserver?.observe(groupsContainer);
  // While the search box has focus, the arrow keys move a highlight (the
  // "active" icon) rather than focus, so typing always lands in the box and
  // accents (dead keys) and input methods compose there as usual. The
  // highlight follows its icon through refreshes, by record id.
  const ACTIVE_RESULT_ID = "zen-icons-active-result";
  const DEFAULT_ACTIVE_KEY = "default";
  let activeButton = null;
  let pendingActiveKey = null;
  const activeKeyOf = (button) =>
    button === defaultButton ? DEFAULT_ACTIVE_KEY : (button?.dataset?.iconId ?? null);
  const setActive = (button) => {
    if (activeButton && activeButton !== button) {
      activeButton.removeAttribute("zen-icons-active");
      if (activeButton.id === ACTIVE_RESULT_ID) activeButton.removeAttribute("id");
    }
    activeButton = button ?? null;
    if (!activeButton) {
      search.removeAttribute("aria-activedescendant");
      return;
    }
    activeButton.setAttribute("zen-icons-active", "true");
    activeButton.id = ACTIVE_RESULT_ID;
    search.setAttribute("aria-activedescendant", ACTIVE_RESULT_ID);
    activeButton.scrollIntoView({ block: "nearest" });
  };
  const findResult = (container, id) =>
    [...container.querySelectorAll(".zen-icons-result")].find(
      (candidate) => candidate.dataset?.iconId === id,
    );
  // Focus moving onto an icon (Tab or a click) ends the highlight.
  root.addEventListener("focusin", (event) => {
    if (event.target === search) return;
    if (pictureBusy) followPicture = false;
    pendingActiveKey = null;
    setActive(null);
  });
  let deferredRenderingStarted = false;
  let renderGeneration = 0;
  let pendingRenderFrame = null;
  let queuedDeferredRender = null;

  function cancelDeferredRendering() {
    renderGeneration += 1;
    queuedDeferredRender = null;
    if (pendingRenderFrame !== null) {
      document.defaultView.cancelAnimationFrame(pendingRenderFrame);
      pendingRenderFrame = null;
    }
  }

  const selectValue = (value) => {
    keepCurrentChoice();
    const tab = getTab();
    if (tab) tabIcons?.changed(tab);
    const openingOptions = getOptions();
    const folder = getFolder();
    const callerOnSelect =
      typeof openingOptions?.onSelect === "function"
        ? openingOptions.onSelect
        : null;
    bridge.selectCustom(value, {
      onSelect: callerOnSelect,
      afterSelect: folder
        ? (selectedValue) => {
            updateFolderIcon(document, folder, selectedValue);
            refreshFolder(folder);
          }
        : null,
    });
  };

  const selectRecord = (record) => {
    const openingOptions = getOptions();
    const folder = getFolder();
    const value = folder && record.kind !== "emoji"
      ? folderSelectionValueForRecord(record, {
          profileDir: PathUtils.profileDir,
          joinPath: PathUtils.join,
          toFileURL: fileURLForPath,
        })
      : selectionValueForRecord(document, record, folder ? { emojiAsSVG: true } : openingOptions);
    // Never depend on clicks on Zen's hidden native page. It can contain stale
    // buttons or suppress commands; the bridge owns callback/promise delivery.
    selectValue(value);
  };

  resetButton.addEventListener("click", () => {
    const tab = getTab();
    if (tab && tabIcons) {
      // Capture the cancellation generation after selectValue has invalidated
      // any prior lookup. The native callback clears its persisted override.
      selectValue(null);
      void tabIcons.restore(tab, () => {}).catch(error => console.error(`${PREFIX} favicon reset failed`, error));
    }
  });
  defaultButton.addEventListener("click", () => {
    if (isTabPicker) {
      selectValue(BLANK_TAB_ICON);
      return;
    }
    selectDefaultFolderIcon({
      isFolderPicker,
      setShowFolderShape,
      selectValue,
    });
  });

  function showAddSection(show) {
    if (!addSection) return;
    if (addStatus.parentNode !== addSection) {
      addSection.append(addStatus);
      setPictureStatus(ADD_PICTURE_HINT);
    }
    if (show) body.scrollTop = 0;
    addSection.hidden = !show;
    addButton.setAttribute("aria-expanded", String(show));
    addButton.toggleAttribute("zen-icons-pressed", show);
  }
  function setPictureStatus(text, state = "") {
    if (!addStatus) return;
    addStatus.textContent = text;
    if (state) addStatus.dataset.state = state;
    else delete addStatus.dataset.state;
  }
  // The picture service runs one task at a time for the whole window and keeps
  // it when this picker closes; a picker opened meanwhile shows it as busy and
  // then shows its outcome (see initializeZenIcons).
  let pictureBusy = false;
  // A download can finish after the user starts a new search, chooses
  // another icon or opens a different folder's picker. In that case the
  // picture is still saved, but must not become the target of Enter.
  let followPicture = true;
  function keepCurrentChoice() {
    if (pictureBusy) followPicture = false;
    if (addStatus?.dataset.state !== "done") return;
    if (addStatus.parentNode !== addSection) showAddSection(false);
    else setPictureStatus(ADD_PICTURE_HINT);
  }
  function setPictureBusy(busy, text = null, sameTarget = true) {
    pictureBusy = busy;
    for (const control of pictureControls) control.disabled = busy;
    if (busy) {
      followPicture = sameTarget;
      if (sameTarget) showAddSection(true);
      setPictureStatus(text, "busy");
    }
  }
  function applyPictureOutcome({ result = null, error = null }, onDone = null) {
    if (destroyed || !pictures) return;
    setPictureBusy(false);
    if (error) {
      if (!(error instanceof PictureError))
        console.error(`${PREFIX} unable to add or remove a picture`, error);
      setPictureStatus(pictureErrorMessage(error), "error");
    } else if (!result) {
      setPictureStatus(ADD_PICTURE_HINT);
    } else {
      onDone?.();
      const hint = followPicture && result.instruction ? " " + result.instruction : "";
      setPictureStatus(result.message + hint, "done");
      if (!followPicture) return;
      // Zen can fit the popup only above or below its anchor. In a short
      // popup leave room for both the outcome and the new picture.
      if (body.scrollHeight > body.clientHeight + 1) {
        showAddSection(false);
        root.insertBefore(addStatus, body);
      }
      if (result.id) revealRecord(result.id);
    }
  }
  async function runPictureTask(task, busyText, onDone = null) {
    if (pictureBusy || destroyed || !pictures) return;
    setPictureBusy(true, busyText);
    let outcome;
    try {
      outcome = { result: await task() };
    } catch (error) {
      outcome = { error };
    }
    // Closed meanwhile, or reopened after the file chooser: the picker that
    // shows now gets the outcome instead.
    if (destroyed || outcome.result?.reopened) return;
    applyPictureOutcome(outcome, onDone);
  }
  // Shows a picture just added: Custom Icons and its category are shown, the
  // search is cleared and the picture is highlighted, so Enter chooses it.
  function revealRecord(id) {
    if (destroyed) return;
    cancelPendingSearch();
    search.value = "";
    const state = model.snapshot();
    if (!state.enabledProviders.includes("custom") || state.disabledCategories.includes(ADDED_PICTURES_PACK))
      defaultsNote.textContent = FILTER_UNSAVED;
    model.setProviderEnabled("custom", true);
    model.navigateCategory(ADDED_PICTURES_PACK);
    collapsed.delete(ADDED_PICTURES_PACK);
    pendingFocusIconId = null;
    setActive(null);
    pendingActiveKey = id;
    search.focus({ preventScroll: true });
    render();
    model.clearNavigationTarget();
  }
  // While the removal question shows, the add section steps aside so the
  // list keeps its room; it comes back afterwards if it was open.
  let addSectionWasOpen = false;
  function hideRemoveBar() {
    if (!removeBar || removeBar.hidden) return;
    removeBar.hidden = true;
    removeBar.replaceChildren();
    if (addSectionWasOpen) showAddSection(true);
  }
  function askToRemove(button) {
    const record = removableRecords.get(button);
    if (!record || !removeBar || destroyed || pictureBusy) return;
    const question = html(document, "p", "zen-icons-remove-question");
    const preview = html(document, "img", "zen-icons-remove-preview");
    preview.setAttribute("src", record.source);
    preview.setAttribute("alt", "");
    const words = html(document, "span");
    words.dir = "auto";
    words.textContent = `Remove “${record.name}” from Added Pictures? ` +
      "Tabs, folders or Spaces using it lose this icon.";
    question.append(preview, words);
    const cancel = html(document, "button", "zen-icons-remove-cancel");
    cancel.type = "button";
    cancel.textContent = "Cancel";
    const confirm = html(document, "button", "zen-icons-remove-confirm");
    confirm.type = "button";
    confirm.textContent = "Remove";
    const buttons = html(document, "div", "zen-icons-remove-buttons");
    buttons.append(cancel, confirm);
    removeBar.replaceChildren(question, buttons);
    removeBar.setAttribute("aria-label", "Remove Picture");
    if (removeBar.hidden) addSectionWasOpen = !addSection.hidden;
    showAddSection(false);
    removeBar.hidden = false;
    body.scrollTop = 0;
    cancel.addEventListener("click", () => {
      hideRemoveBar();
      const again = findResult(groupsContainer, record.id);
      if (again) focusIcon(again);
      else search.focus({ preventScroll: true });
    });
    confirm.addEventListener("click", () => {
      addSectionWasOpen = false;
      hideRemoveBar();
      search.focus({ preventScroll: true });
      runPictureTask(() => pictures.remove(record), "Removing…");
    });
    cancel.focus({ preventScroll: true });
  }
  const removableRecords = new WeakMap();

  function populateGrid(
    grid,
    records,
    { append = false, complete = true } = {},
  ) {
    if (grid.dataset.populated === "true" || grid.hidden) {
      return;
    }
    if (!append) {
      grid.replaceChildren();
    }
    const fragment = document.createDocumentFragment();
    for (const record of records) {
      const button = createRecordButton(document, record, selectRecord);
      if (pictures?.owns?.(record)) {
        removableRecords.set(button, record);
        button.dataset.removable = "true";
        button.title = `${button.title}. Right-click to remove.`;
        button.setAttribute("aria-label", button.title);
      }
      fragment.append(button);
    }
    grid.append(fragment);
    if (complete) {
      grid.dataset.populated = "true";
      grid.style.removeProperty("grid-template-rows");
      grid.removeAttribute("aria-busy");
    }
    // A refresh moved focus to the search box because the focused icon was not
    // drawn yet; give it back once it is, unless the user has moved on.
    if (pendingFocusIconId && document.activeElement === search) {
      const button = findResult(grid, pendingFocusIconId);
      if (button) {
        pendingFocusIconId = null;
        focusIcon(button);
      }
    }
    if (pendingActiveKey && !activeButton) {
      const button = findResult(grid, pendingActiveKey);
      if (button) {
        pendingActiveKey = null;
        setActive(button);
      }
    }
  }

  function deferGridRendering(entries, generation) {
    if (!deferredRenderingStarted) {
      queuedDeferredRender = { entries, generation };
      return;
    }
    const queue = [...entries];
    const renderNext = () => {
      pendingRenderFrame = null;
      if (generation !== renderGeneration) {
        return;
      }
      if (!queue.length) {
        pendingFocusIconId = null;
        pendingActiveKey = null;
        return;
      }
      const { grid, records, append = false } = queue.shift();
      populateGrid(grid, records.slice(0, INITIAL_RECORD_BATCH), {
        append,
        complete: records.length <= INITIAL_RECORD_BATCH,
      });
      if (records.length > INITIAL_RECORD_BATCH && !grid.hidden)
        queue.unshift({
          grid,
          records: records.slice(INITIAL_RECORD_BATCH),
          append: true,
        });
      if (queue.length) {
        pendingRenderFrame =
          document.defaultView.requestAnimationFrame(renderNext);
      } else {
        pendingFocusIconId = null;
        pendingActiveKey = null;
      }
    };
    if (queue.length) {
      pendingRenderFrame =
        document.defaultView.requestAnimationFrame(renderNext);
    }
  }

  function render() {
    if (destroyed) return;
    // Icons also carry data-provider, so only Filter controls restore Filter
    // focus. A focused icon is found again by its record id after the rebuild.
    const active = document.activeElement;
    const inFilter = Boolean(active) && filterPanel.contains(active);
    const focusedProvider = inFilter ? active.dataset?.provider : undefined;
    const focusedCategory = inFilter ? active.dataset?.categoryToggle : undefined;
    const focusedIconId =
      active && active !== defaultButton && groupsContainer.contains(active)
        ? active.dataset?.iconId
        : undefined;
    const keptActiveKey = activeKeyOf(activeButton);
    cancelDeferredRendering();
    const generation = renderGeneration;
    const state = model.snapshot();
    defaultButton.title = state.defaultChoice.label;
    defaultButton.setAttribute("aria-label", state.defaultChoice.label);
    defaultButton.dataset.defaultKind = state.defaultChoice.kind;
    defaultButton.replaceChildren();
    const folder = getFolder();
    const liveFolderSvg =
      folder?.querySelector?.(
        ":scope > .tab-group-label-container > .tab-group-folder-icon svg",
      ) ?? folder?.icon?.querySelector?.("svg");
    const folderSvg =
      state.defaultChoice.kind === "folder"
        ? liveFolderSvg?.cloneNode(true)
        : null;
    if (folderSvg) {
      folderSvg.classList.add("zen-icons-default-folder-preview");
      folderSvg.setAttribute("state", "close");
      folderSvg.removeAttribute("active");
      const selectedImage = folderSvg.querySelector(".icon image");
      selectedImage?.setAttribute("href", "");
      selectedImage?.style?.setProperty("opacity", "0");
      for (const dots of folderSvg.querySelectorAll(".dots")) {
        dots.style.setProperty("opacity", "0");
      }
      const folderStyle = document.defaultView.getComputedStyle(folder);
      for (const property of [
        "--zen-folder-behind-bgcolor",
        "--zen-folder-front-bgcolor",
        "--zen-folder-stroke",
      ]) {
        const value = folderStyle.getPropertyValue(property);
        if (value) {
          folderSvg.style.setProperty(property, value);
        }
      }
      defaultButton.append(folderSvg);
    } else if (state.defaultChoice.kind === "tab") {
      const preview = html(document, "span", "zen-icons-native-tab-placeholder");
      preview.setAttribute("aria-hidden", "true");
      defaultButton.setAttribute("aria-description", "Use the theme-coloured square shown on tabs with no website icon.");
      defaultButton.append(preview);
    } else if (state.defaultChoice.kind !== "folder") {
      const preview = html(document, "span", "zen-icons-default-placeholder no-squircles");
      preview.dataset.defaultShape = "circle";
      preview.setAttribute("aria-hidden", "true");
      defaultButton.append(preview);
    } else {
      const defaultImage = document.createXULElement("image");
      defaultImage.classList.add("zen-icons-result-image");
      defaultImage.style.listStyleImage = 'url("chrome://browser/skin/zen-icons/selectable/folder.svg")';
      defaultButton.append(defaultImage);
    }
    providerSection
      .querySelectorAll("label")
      .forEach((element) => element.remove());
    for (const provider of state.availableProviders) {
      if (state.onlyIcons && provider === "emoji") {
        continue;
      }
      const label = html(document, "label", "zen-icons-provider-option");
      const checkbox = html(document, "input");
      checkbox.type = "checkbox";
      checkbox.dataset.provider = provider;
      checkbox.checked = state.enabledProviders.includes(provider);
      checkbox.addEventListener("change", () => {
        keepCurrentChoice();
        model.setProviderEnabled(provider, checkbox.checked);
        defaultsNote.textContent = FILTER_UNSAVED;
        render();
      });
      label.append(
        checkbox,
        document.createTextNode(PROVIDER_LABELS[provider]),
      );
      providerSection.append(label);
    }

    categorySection.replaceChildren(categoryTitle, categoryHint);
    for (const category of state.availableCategories) {
      const categoryRow = html(document, "div", "zen-icons-category-option");
      const categoryToggle = html(document, "input", "zen-icons-category-toggle");
      categoryToggle.type = "checkbox";
      categoryToggle.dataset.categoryToggle = category;
      categoryToggle.setAttribute("aria-label", `Show ${categoryDisplayName(category,state.availableCategories)}`);
      categoryToggle.checked = !state.disabledCategories.includes(category);
      categoryToggle.addEventListener("change", () => {
        keepCurrentChoice();
        model.setCategoryEnabled(category, categoryToggle.checked);
        defaultsNote.textContent = FILTER_UNSAVED;
        render();
      });
      const categoryButton = html(
        document,
        "button",
        "zen-icons-category-link",
      );
      categoryButton.type = "button";
      categoryButton.dataset.category = category;
      categoryButton.disabled = !state.jumpCategories.includes(category);
      if (categoryButton.disabled)
        categoryButton.title = "Turn on an icon set with pictures in this category.";
      const presentation = state.categoryPresentations[category];
      const categoryIcon = categoryArtwork(document, presentation.icon, presentation.imageSources);
      // The name gets its own box so a long name wraps beside the icon
      // instead of dropping below it.
      const categoryName = html(document, "span", "zen-icons-category-name");
      categoryName.textContent = categoryDisplayName(category,state.availableCategories);
      categoryButton.append(categoryIcon, categoryName);
      categoryButton.addEventListener("click", () => {
        keepCurrentChoice();
        cancelPendingSearch();
        if (!categoryToggle.checked) defaultsNote.textContent = FILTER_UNSAVED;
        model.navigateCategory(category);
        search.value = "";
        collapsed.delete(category);
        filterPanel.hidePopup();
        render();
        model.clearNavigationTarget();
      });
      categoryRow.append(categoryToggle, categoryButton);
      categorySection.append(categoryRow);
    }

    groupsContainer.replaceChildren();
    const deferredGrids = [];
    let jumpTo = null;
    for (const [index, group] of state.groups.entries()) {
      const groupElement = html(document, "section", "zen-icons-group");
      groupElement.dataset.category = group.category;
      const header = html(document, "button", "zen-icons-group-header");
      header.type = "button";
      const categoryIcon = categoryArtwork(document, group.categoryIcon, group.categoryImages);
      let available = group.records.length;
      const count = () => `${group.categoryName} (${available})`;
      const heading = document.createTextNode(count());
      header.append(categoryIcon, heading);
      const isExpanded = Boolean(state.query) || !collapsed.has(group.category);
      header.setAttribute("aria-expanded", String(isExpanded));
      const grid = html(document, "div", "zen-icons-grid");
      grid.hidden = !isExpanded;
      // A file in a custom pack can exist but fail to decode. Keep the
      // number in the heading accurate and explain an otherwise empty list.
      grid.addEventListener("error", event => {
        const button = event.target.closest(".zen-icons-result");
        if (!button || !groupsContainer.contains(button)) return;
        if (button === activeButton) setActive(null);
        button.remove();
        available--;
        heading.textContent = count();
        if (!available) {
          groupElement.remove();
          if (!groupsContainer.children.length)
            groupsContainer.append(emptyMessage(document, state, true));
        }
      }, true);
      if (group.category === state.navigationTarget) jumpTo = groupElement;
      if (isExpanded) {
        if (index === 0 || jumpTo === groupElement) {
          const firstBatch = group.records.slice(0, INITIAL_RECORD_BATCH);
          populateGrid(grid, firstBatch);
          if (firstBatch.length < group.records.length) {
            delete grid.dataset.populated;
            grid.setAttribute("aria-busy", "true");
            const rest = {
              grid,
              records: group.records.slice(INITIAL_RECORD_BATCH),
              append: true,
            };
            if (jumpTo === groupElement) deferredGrids.unshift(rest);
            else deferredGrids.push(rest);
          }
        } else {
          grid.setAttribute("aria-busy", "true");
          deferredGrids.push({ grid, records: group.records });
        }
      }
      header.addEventListener("click", () => {
        if (!grid.hidden) {
          collapsed.add(group.category);
          grid.hidden = true;
          grid.replaceChildren();
          grid.style.removeProperty("grid-template-rows");
          delete grid.dataset.populated;
          grid.removeAttribute("aria-busy");
          header.setAttribute("aria-expanded", "false");
        } else {
          collapsed.delete(group.category);
          grid.hidden = false;
          available = group.records.length;
          heading.textContent = count();
          populateGrid(grid, group.records);
          header.setAttribute("aria-expanded", "true");
        }
      });
      groupElement.append(header, grid);
      groupsContainer.append(groupElement);
    }
    if (!state.groups.length) {
      groupsContainer.append(emptyMessage(document, state));
    }
    if (jumpTo) {
      // Reserve the rows above the destination while icons are drawn in
      // batches. All grids share the same columns and square buttons.
      const first = groupsContainer.querySelector(".zen-icons-grid:not([hidden])");
      const tracks = document.defaultView.getComputedStyle(first).gridTemplateColumns?.split(/\s+/);
      if (tracks?.length && parseFloat(tracks[0]) > 0) {
        for (const { grid, records } of deferredGrids) {
          const rows = Math.ceil((grid.children.length + records.length) / tracks.length);
          grid.style.setProperty("grid-template-rows", `repeat(${rows}, ${tracks[0]})`);
        }
      }
      jumpTo.scrollIntoView({ block: "start" });
      if (jumpTo.contains(activeButton)) activeButton.scrollIntoView({ block: "nearest" });
    }
    deferGridRendering(deferredGrids, generation);
    if (focusedProvider) {
      for (const input of providerSection.querySelectorAll("input")) {
        if (input.dataset.provider === focusedProvider)
          input.focus({ preventScroll: true });
      }
    }
    if (focusedCategory) {
      for (const input of categorySection.querySelectorAll("input")) {
        if (input.dataset.categoryToggle === focusedCategory) input.focus({ preventScroll: true });
      }
    }
    if (keptActiveKey) {
      const button =
        keptActiveKey === DEFAULT_ACTIVE_KEY
          ? defaultButton
          : findResult(groupsContainer, keptActiveKey);
      setActive(button ?? null);
      // Not drawn yet (later batches): highlight it once it is.
      if (!button) pendingActiveKey = keptActiveKey;
    }
    if (focusedIconId) {
      const button = findResult(groupsContainer, focusedIconId);
      if (button) {
        focusIcon(button);
      } else {
        // Gone, or in a part of the list drawn later: wait in the search box.
        pendingFocusIconId = focusedIconId;
        search.focus({ preventScroll: true });
      }
    }
  }

  // Leading-edge search: the first keystroke renders at once; further input
  // inside the window is coalesced into one trailing render of the latest value.
  let searchTimer = null;
  let lastSearchRender = -Infinity;
  const cancelPendingSearch = () => {
    if (searchTimer !== null) {
      document.defaultView.clearTimeout(searchTimer);
      searchTimer = null;
    }
  };
  const applySearch = () => {
    searchTimer = null;
    if (destroyed) return;
    lastSearchRender = Date.now();
    model.setQuery(search.value);
    render();
  };
  search.addEventListener("input", () => {
    keepCurrentChoice();
    // Typing starts a new search: the highlight goes.
    pendingFocusIconId = null;
    pendingActiveKey = null;
    setActive(null);
    if (destroyed || searchTimer !== null) return;
    const wait = lastSearchRender + SEARCH_DEBOUNCE_MS - Date.now();
    if (wait <= 0) applySearch();
    // Clamped so a backwards clock change cannot postpone the render.
    else searchTimer = document.defaultView.setTimeout(applySearch, Math.min(wait, SEARCH_DEBOUNCE_MS));
  });
  // Arrow keys move through the icons and Enter chooses one. From the search
  // box they move the highlight (focus stays in the box); on an icon reached
  // with Tab or a click they move focus. Only plain keys aimed at the search
  // box or an icon are handled; everything else (Tab, Esc, typing, shortcuts
  // with modifier keys) keeps its usual meaning.
  root.addEventListener("keydown", (event) => {
    if (
      destroyed ||
      event.defaultPrevented ||
      event.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return;
    // Clear the Enter prompt on Tab. On pointer input, wait for the click
    // so collapsing the message doesn't move the button under the pointer.
    if (event.key === "Tab") keepCurrentChoice();
    const target = event.target;
    const onIcon =
      target !== search && target?.classList?.contains("zen-icons-result");
    if (target !== search && !onIcon) return;
    // Enter before a later batch arrives must neither choose a different
    // icon nor cancel the pending highlight.
    if (target === search && event.key === "Enter" && pendingActiveKey) return;
    pendingFocusIconId = null;
    pendingActiveKey = null;
    // Typing while an icon has focus goes on with the search: any printable
    // character (capitals with Shift included), and the first key of an
    // accent (dead key) or input-method sequence, so it composes in the box.
    if (onIcon && event.key === "Delete" && !event.shiftKey && target.dataset.removable) {
      event.preventDefault();
      event.stopPropagation();
      askToRemove(target);
      return;
    }
    if (onIcon && startsTyping(event.key)) {
      search.focus({ preventScroll: true });
      return;
    }
    if (event.shiftKey || !GRID_KEYS.has(event.key)) return;
    // Moving into the icons uses the latest search, not a list that a pending
    // (debounced) update is about to replace.
    if (target === search && searchTimer !== null) {
      cancelPendingSearch();
      applySearch();
    }
    const sections = [
      [defaultButton],
      ...[...groupsContainer.querySelectorAll(".zen-icons-grid:not([hidden])")].map(
        (grid) => [...grid.children],
      ),
    ];
    if (activeButton && !root.contains(activeButton)) setActive(null);
    // From the search box, keys act on the highlighted icon, if there is one.
    const current = onIcon ? target : activeButton;
    let position = "search";
    if (current) {
      const section = sections.findIndex((items) => items.includes(current));
      if (section < 0) return;
      position = { section, index: sections[section].indexOf(current) };
      // Normally measured by the resize observer; measure once here only if
      // no category grid existed when it last ran.
      if (!gridColumns) measureColumns();
    }
    const action = gridKeyAction({
      key: event.key,
      position,
      sizes: sections.map((items) => items.length),
      columns: gridColumns,
      rtl: root.matches(":dir(rtl)"),
    });
    if (!action) return;
    keepCurrentChoice();
    event.preventDefault();
    event.stopPropagation();
    if (action.type === "choose") {
      current.click();
    } else if (action.type === "search") {
      setActive(null);
      search.focus({ preventScroll: true });
    } else if (action.type === "focus") {
      const next = sections[action.section][action.index];
      if (onIcon) focusIcon(next);
      else setActive(next);
    }
  });
  if (pictures) {
    // Focus can leave the highlighted picture on mousedown. Wait for the
    // click before removing the hint, so the control stays under the pointer.
    root.addEventListener("click", () => {
      if (!pictureBusy && !activeButton && !pendingActiveKey) keepCurrentChoice();
    });
    // Right-click (or the menu key) on a picture added here asks to remove it.
    root.addEventListener("contextmenu", (event) => {
      const button = event.target?.closest?.(".zen-icons-result");
      if (!button?.dataset?.removable || destroyed) return;
      event.preventDefault();
      event.stopPropagation();
      askToRemove(button);
    });
    // Ctrl+V with only a picture on the clipboard (Copy Image) fires no paste
    // event in a text box, because there is no text to paste: handle the key.
    root.addEventListener("keydown", (event) => {
      if (
        destroyed || pictureBusy || event.defaultPrevented || event.isComposing ||
        event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey) ||
        !(event.code === "KeyV" || event.key === "v" || event.key === "V") ||
        !pictures.clipboardHasOnlyPicture?.()
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      runPictureTask(() => pictures.fromClipboard(), "Adding the picture…");
    }, true);
    // A picture with text (for example an address) comes as a paste event.
    // In a text field (the search box, the address field) the text is pasted
    // as usual; Paste Picture adds the picture.
    root.addEventListener("paste", (event) => {
      if (destroyed || pictureBusy) return;
      const data = event.clipboardData;
      const file = [...(data?.files ?? [])].find((item) => /^image\//.test(item.type));
      const text = data?.getData("text/plain") ?? "";
      const target = event.target;
      const inTextField = target === search || target === addressInput ||
        target?.localName === "input" || target?.localName === "textarea" ||
        Boolean(target?.isContentEditable);
      if (!pasteWantsPicture({ hasPicture: Boolean(file), text, inTextField })) return;
      event.preventDefault();
      event.stopPropagation();
      runPictureTask(() => pictures.fromPaste(file), "Adding the picture…");
    });
  }
  filterButton.addEventListener("click", () => {
    if (filterPanel.state === "open" || filterPanel.state === "showing") {
      filterPanel.hidePopup();
    } else {
      filterPanel.openPopup(filterButton, "end_before", 0, 0, false, false);
    }
  });
  filterPanel.addEventListener("popupshown", () => {
    filterButton.setAttribute("aria-expanded", "true");
    // This top-level XUL panel deliberately has no automatic focus. Hand it
    // focus explicitly so Tab cannot continue through the covered picker.
    filterPanel.querySelector("input, button")?.focus({ preventScroll: true });
  });
  filterPanel.addEventListener("popuphidden", () => {
    filterButton.setAttribute("aria-expanded", "false");
    if (!destroyed && panel.state === "open") {
      filterButton.focus({ preventScroll: true });
    }
  });
  render();

  return {
    // The outcome of a picture task this picker didn't start: one started
    // before the picker was closed and opened again, or a file added while the
    // file chooser had closed it.
    showPictureOutcome(outcome) {
      if (!pictures || destroyed) return;
      if (!pictureBusy) showAddSection(true);
      applyPictureOutcome(outcome);
    },
    // A picture task of this window is still running.
    showPictureBusy(text, sameTarget) {
      if (!pictures || destroyed) return;
      setPictureBusy(true, text, sameTarget);
    },
    updateCatalog(nextRecords, categoryMetadata) {
      model.updateRecords(nextRecords, categoryMetadata);
      render();
    },
    startDeferredRendering() {
      deferredRenderingStarted = true;
      if (queuedDeferredRender) {
        const { entries, generation } = queuedDeferredRender;
        queuedDeferredRender = null;
        deferGridRendering(entries, generation);
      }
    },
    // Every picker, folders included, opens with the search box focused, so
    // typing searches at once and Down reaches the icons. (Zen's own folder
    // picker, which asks for icons only, has no search box to focus.)
    focus() {
      search.focus({ preventScroll: true });
    },
    destroy() {
      destroyed = true;
      resizeObserver?.disconnect();
      cancelPendingSearch();
      cancelDeferredRendering();
      filterPanel.hidePopup();
      filterPanel.remove();
      root.remove();
    },
  };
}

// Sine can load the script twice in one window (CosmoCreeper/Sine#790). The
// newest copy takes over: it first disposes the copy already running, so the
// picker never gets two sets of controls.
const WINDOW_INSTANCE = Symbol.for("zen-icons-local.instance");

export function initializeZenIcons(browserWindow) {
  try {
    browserWindow[WINDOW_INSTANCE]?.();
  } catch (error) {
    console.error(`${PREFIX} cleanup of an earlier copy failed`, error);
  }
  let stopped = false;
  // Zen 1.26 moved the tab cache. Look it up only on the first icon
  // change and keep the older location for earlier releases.
  let tabStateCache;
  function persistImage(tab, image) {
    if (tabStateCache === undefined) {
      tabStateCache = null;
      for (const uri of [
        "moz-src:///browser/components/sessionstore/TabStateCache.sys.mjs",
        "resource:///modules/sessionstore/TabStateCache.sys.mjs",
      ]) {
        try {
          tabStateCache = ChromeUtils.importESModule(uri).TabStateCache;
          if (tabStateCache?.update) break;
        } catch {}
      }
    }
    tabStateCache?.update?.(tab.permanentKey, { image });
  }
  const tabIcons = createTabIconController({
    isActive: () => !stopped,
    lookupFavicon: async uri => {
      const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
      const favicon = await PlacesUtils.favicons.getFaviconForPage(uri);
      return favicon?.dataURI?.spec || null;
    },
    setIcon: (tab, image) => browserWindow.gBrowser.setIcon(tab, image),
    persistImage,
  });
  let interval = null;
  let panel = null;
  let view = null;
  let picker = null;
  let originalOpen = null;
  let wrappedOpen = null;
  let currentOptions = null;
  let currentAnchor = null;
  let bridge = null;
  let records = null;

  let baseRecords = null;
  let customCacheReady = false;
  let customStoragePrepared = false;
  let customRecordsCache = [];
  let customCategoryMetadataCache = {};
  let customScanPromise = null;
  let customSources = new Set();
  let folderObserver = null;
  let disconnectFolderColorBridge = null;
  let disconnectSettings = null;
  let disconnectGestures = null;
  let openGeneration = 0;
  // What adding a file did while the file chooser had closed the picker; the
  // reopened picker shows it.
  let pendingPictureOutcome = null;
  // The picture task running in this window, and the ledger of pictures added
  // here (read with every scan of the custom icons).
  let pictureTask = null;
  let pictureLedger = { pictures: {}, removed: [] };
  let widthBefore = null;
  let widthApplied = null;
  const imageStates = new Map();
  const folderStates = new Map();
  const canonicalSource = source => canonicalCustomSource(source,{
    profileDir:PathUtils.profileDir,joinPath:PathUtils.join,toFileURL:fileURLForPath,
  });
  // Legacy custom-artwork values are rewritten to the persistent location.
  // The full tab+Space sweep runs once per window after storage is prepared;
  // later arrivals (restored/adopted tabs, synced Spaces) are migrated when
  // they are inserted or displayed, and Spaces are re-checked on full passes.
  let initialMigrationDone = false;
  const migrateTab = (tab) => {
    if (!customStoragePrepared || stopped || !tab) return;
    const previous = tab.zenStaticIcon;
    if (!mayBeCustomSource(previous)) return;
    const next = canonicalSource(previous);
    if (!next || next === previous) return;
    tab.zenStaticIcon = next;
    browserWindow.gBrowser.setIcon(tab, next);
    persistImage(tab, next);
  };
  const migrateWorkspaces = () => {
    if (!customStoragePrepared || stopped) return;
    const spaces=browserWindow.gZenWorkspaces;
    for(const workspace of spaces?.getWorkspaces?.() || []){
      const previous=workspace.icon,next=canonicalSource(previous);
      if(!next || next===previous)continue;
      workspace.icon=next;
      Promise.resolve(spaces.saveWorkspace(workspace)).catch(error=>console.error(`${PREFIX} unable to save migrated Space artwork`,error));
    }
  };
  let workspaceMigrationTimer = null;
  const onWorkspaceDataChanged = () => {
    if (stopped || workspaceMigrationTimer !== null) return;
    workspaceMigrationTimer = browserWindow.setTimeout(() => {
      workspaceMigrationTimer = null;
      migrateWorkspaces();
    }, 0);
  };
  const migrateNativeCustomChoices = () => {
    if(!customStoragePrepared || stopped)return;
    if (!initialMigrationDone) {
      initialMigrationDone = true;
      for (const tab of browserWindow.gBrowser?.tabs || []) migrateTab(tab);
    }
    migrateWorkspaces();
  };
  // Folder href canonicalisation is skipped while a folder's href is unchanged
  // since it was last checked; applied hrefs identify the observer's own writes.
  const checkedFolderHrefs = new WeakMap();
  const appliedFolderHrefs = new WeakMap();
  const folderIconHref = (folder) =>
    folder?.querySelector?.(FOLDER_ICON_IMAGE_SELECTOR)?.getAttribute("href") ?? null;
  const paintProperties = [
    "--zen-icons-inner-icon-color",
    "--zen-folder-behind-bgcolor",
    "--zen-folder-front-bgcolor",
    "--zen-folder-stroke",
  ];
  const paintAttributes = [
    "zen-icons-custom-unavailable",
    "zen-icons-hide-folder-shape",
    "zen-icons-has-inner-icon",
    "zen-icons-enlarge-inner-icon",
    "zen-icons-emoji-inner-icon",
    "zen-icons-recolor-inner-icon",
  ];
  const readPaint = (folder) => ({
    properties: paintProperties.map((key) => [
      key,
      folder.style.getPropertyValue(key),
      folder.style.getPropertyPriority?.(key) || "",
    ]),
    attributes: paintAttributes.map((key) => [key, folder.getAttribute(key)]),
  });
  const refreshFolder = (folder) => {
    if (stopped || !folder) return;
    const source=folderIconHref(folder);
    if (!checkedFolderHrefs.has(folder) || checkedFolderHrefs.get(folder) !== source) {
      // Lucide choices saved as file:// URLs (before 0.3.0-rc.8) painted
      // nothing; point them at the packaged chrome:// asset. updateFolderIcon
      // fires TabGroupUpdate, so Zen saves the new href.
      const next=folderLucideSourceForStoredValue(source)
        ?? (customStoragePrepared ? canonicalSource(source) : null);
      if(next && next!==source)updateFolderIcon(browserWindow.document,folder,next);
      // Custom sources are re-checked until custom storage is ready.
      if(customStoragePrepared)checkedFolderHrefs.set(folder, folderIconHref(folder));
    }
    if (!folderStates.has(folder))
      folderStates.set(folder, { before: readPaint(folder) });
    applyFolderShape(folder, customSources);
    folderStates.get(folder).after = readPaint(folder);
    appliedFolderHrefs.set(folder, folderIconHref(folder));
  };
  const releaseFolder = (folder, { before, after }) => {
    for (const [index, [key, value, priority]] of before.properties.entries()) {
      if (folder.style.getPropertyValue(key) !== after?.properties[index][1])
        continue;
      if (value) folder.style.setProperty(key, value, priority);
      else folder.style.removeProperty(key);
    }
    for (const [index, [key, value]] of before.attributes.entries()) {
      if (folder.getAttribute(key) !== after?.attributes[index][1]) continue;
      if (value === null) folder.removeAttribute(key);
      else folder.setAttribute(key, value);
    }
    folderStates.delete(folder);
  };
  const releaseImage = (image, state) => {
    image.removeEventListener("error", state.onError);
    imageStates.delete(image);
  };

  const refreshImage = (image, retry = false) => {
    if (stopped || image.closest?.(PICKER_SELECTOR)) return;
    const current = image.getAttribute("src") || "";
    let state = imageStates.get(image);
    if (state && current !== state.displayed) {
      releaseImage(image, state);
      state = null;
    }
    if (!state) {
      if (!customSourceParts(current)) return;
      state = { source: current, displayed: current, failed: false };
      state.onError = () => {
        if (
          stopped ||
          image.getAttribute("src") !== state.displayed ||
          state.failed
        )
          return;
        state.failed = true;
        state.displayed = DEFAULT_ICON_FALLBACK;
        image.src = state.displayed;
      };
      imageStates.set(image, state);
      image.addEventListener("error", state.onError);
    }
    if (retry) state.failed = false;
    const desired = state.failed
      ? DEFAULT_ICON_FALLBACK
      : resolveCustomImageDisplaySource(state.source, customSources);
    state.displayed = desired;
    if (image.getAttribute("src") !== desired) {
      image.src = desired;
    }
  };
  const releaseDetachedImages = () => {
    for (const [image, state] of imageStates) {
      if (!browserWindow.document.documentElement.contains(image))
        releaseImage(image, state);
    }
  };
  const releaseDetachedFolders = () => {
    for (const [folder, state] of folderStates) {
      if (!browserWindow.document.documentElement.contains(folder))
        releaseFolder(folder, state);
    }
  };

  const refreshCustomImages = ({ retry = false } = {}) => {
    if (stopped) return;
    migrateNativeCustomChoices();
    releaseDetachedImages();
    for (const image of browserWindow.document.querySelectorAll("img")) {
      refreshImage(image, retry);
    }
  };

  // Incremental observer work. Images are handled synchronously in the
  // observer callback (so fallback error listeners attach before a load can
  // fail); folder paint and detached-state pruning are coalesced into at most
  // one batch per animation frame, before the next paint.
  const pendingFolders = new Set();
  let pendingPrune = false;
  let pendingFrame = null;

  // Full pass: every folder and image. Runs only on explicit refreshes and when
  // the custom catalogue (and therefore source availability) changes.
  const refreshFolderShapes = () => {
    if (stopped) return;
    pendingFolders.clear();
    pendingPrune = false;
    releaseDetachedFolders();
    for (const folder of browserWindow.document.querySelectorAll(
      "zen-folder",
    )) {
      refreshFolder(folder);
    }
    refreshCustomImages();
  };

  const flushPendingWork = () => {
    pendingFrame = null;
    if (stopped) return;
    if (pendingPrune) {
      pendingPrune = false;
      releaseDetachedImages();
      releaseDetachedFolders();
    }
    const folders = [...pendingFolders];
    pendingFolders.clear();
    const root = browserWindow.document.documentElement;
    for (const folder of folders) {
      if (root.contains(folder)) refreshFolder(folder);
    }
  };
  const schedulePendingWork = () => {
    if (pendingFrame !== null || stopped) return;
    if (!pendingPrune && !pendingFolders.size) return;
    pendingFrame = browserWindow.requestAnimationFrame(flushPendingWork);
  };
  const queueFolder = (folder) => {
    if (folder?.matches?.("zen-folder")) pendingFolders.add(folder);
  };
  const noteLegacyValue = (element, value) => {
    // A displayed non-canonical custom value means a legacy choice arrived
    // after the initial migration. Migrate only its owner.
    if (!customStoragePrepared || !mayBeCustomSource(value) || !customSourceParts(value)) return;
    const next = canonicalSource(value);
    if (!next || next === value) return;
    const tab = element.closest?.("tab");
    if (tab) migrateTab(tab);
    else migrateWorkspaces();
  };
  const onSourceChanged = (target) => {
    const value = target.getAttribute?.("src") ?? "";
    if (target.matches?.("img")) {
      const state = imageStates.get(target);
      // Our own fallback/display write, or an unchanged value.
      if (state && value === state.displayed) return;
      if (!state && !mayBeCustomSource(value)) return;
      refreshImage(target);
      noteLegacyValue(target, value);
      return;
    }
    // Tab favicons (XUL .tab-icon-image) only matter for legacy tab choices.
    if (mayBeCustomSource(value) && !target.closest?.(PICKER_SELECTOR))
      noteLegacyValue(target, value);
  };
  const onFolderHrefChanged = (target) => {
    if (target.closest?.(PICKER_SELECTOR)) return;
    const folder = target.closest?.("zen-folder");
    if (!folder) return;
    // Already painted for this exact icon (e.g. our own canonicalising write).
    if (folderStates.has(folder) && appliedFolderHrefs.get(folder) === folderIconHref(folder))
      return;
    queueFolder(folder);
  };
  const onAddedImage = (image) => {
    refreshImage(image);
    noteLegacyValue(image, image.getAttribute("src") || "");
  };
  const onNodeAdded = (node) => {
    if (node.id === ROOT_ID || node.id === FILTER_PANEL_ID) return;
    if (node.matches?.("zen-folder")) queueFolder(node);
    else if (node.matches?.("img")) onAddedImage(node);
    else if (node.matches?.("tab")) migrateTab(node);
    for (const element of node.querySelectorAll?.("zen-folder, img") ?? []) {
      if (element.matches("zen-folder")) queueFolder(element);
      else onAddedImage(element);
    }
  };
  const mayHoldTrackedState = (node) =>
    Boolean(node.matches?.("zen-folder, img") || node.querySelector?.("zen-folder, img"));
  const onMutations = (mutations) => {
    if (stopped) return;
    if (!mutations?.length) {
      // Explicit refresh request (no records): run the full pass now.
      refreshFolderShapes();
      return;
    }
    for (const mutation of mutations) {
      const target = mutation.target;
      if (mutation.type === "attributes") {
        if (mutation.attributeName === "src") onSourceChanged(target);
        else if (mutation.attributeName === "href") onFolderHrefChanged(target);
        else if (
          mutation.attributeName === BZF_FOLDER_COLOR_ATTRIBUTE &&
          !target.closest?.(PICKER_SELECTOR)
        )
          queueFolder(target);
        continue;
      }
      if (mutation.type !== "childList" || target?.closest?.(PICKER_SELECTOR))
        continue;
      let elementChanged = false;
      for (const node of mutation.addedNodes ?? []) {
        if (node?.nodeType !== 1) continue;
        elementChanged = true;
        onNodeAdded(node);
      }
      for (const node of mutation.removedNodes ?? []) {
        if (node?.nodeType !== 1) continue;
        elementChanged = true;
        if (
          !pendingPrune &&
          (imageStates.size || folderStates.size) &&
          mayHoldTrackedState(node)
        )
          pendingPrune = true;
      }
      // Element changes inside a folder can replace its icon; text-only
      // changes (tab titles) cannot.
      if (elementChanged) queueFolder(target?.closest?.("zen-folder"));
    }
    schedulePendingWork();
  };

  const refreshCustomCatalog = () => {
    if (customScanPromise) {
      return customScanPromise;
    }
    customScanPromise = loadCustomCatalog()
      .catch((error) => {
        console.error(`${PREFIX} unable to scan custom icons`, error);
        return {
          records: customRecordsCache,
          categoryMetadata: customCategoryMetadataCache,
        };
      })
      .then((catalog) => {
        if (stopped) return catalog;
        customCacheReady = true;
        customStoragePrepared = Boolean(catalog.storagePrepared);
        customRecordsCache = catalog.records;
        customCategoryMetadataCache = catalog.categoryMetadata;
        if (catalog.ledger) pictureLedger = catalog.ledger;
        customSources = new Set();
        for (const record of customRecordsCache) {
          customSources.add(record.source);
          customSources.add(
            folderSelectionValueForRecord(record, {
              profileDir: PathUtils.profileDir,
              joinPath: PathUtils.join,
              toFileURL: fileURLForPath,
            }),
          );
        }
        for (const state of imageStates.values()) state.failed = false;
        refreshFolderShapes();
        return catalog;
      })
      .finally(() => {
        customScanPromise = null;
      });
    return customScanPromise;
  };

  // The three ways to add a picture, and removal. Each picture is checked,
  // decoded and redrawn as a small PNG, saved in zen-icon-packs/Added
  // Pictures/, recorded in the ledger, and the catalogue is scanned again so
  // the open picker shows it.
  const isSymlinkFor = (path) => {
    const file = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
    file.initWithPath(path);
    return file.exists() && file.isSymlink();
  };
  const pictureFiles = () => ({
    profileDir: PathUtils.profileDir,
    pathUtils: PathUtils,
    ioUtils: IOUtils,
    isSymlinkFor,
    digest: (data) => sha256Hex(data, browserWindow.crypto),
    token: () => randomToken(browserWindow.crypto),
  });
  const currentRecords = () => {
    const liveNativeValues = [
      ...(browserWindow.document.getElementById(
        "PanelUI-zen-emojis-picker-svgs",
      )?.children ?? []),
    ].map((button) => picker.getSVGURL(button.getAttribute("icon")));
    return reconcileNativeIcons(
      [...baseRecords, ...customRecordsCache],
      liveNativeValues,
    ).records;
  };
  const rescanCustomCatalog = async () => {
    // A scan that started before the file changed may miss it: wait, then scan.
    if (customScanPromise) await customScanPromise.catch(() => {});
    await refreshCustomCatalog();
    if (stopped || !view || !panel || !["open", "showing"].includes(panel.state)) return;
    view.updateCatalog(currentRecords(), customCategoryMetadataCache);
    if (panel.state === "open") view.startDeferredRendering();
  };
  // One picture task at a time in this window, kept here and not in the
  // picker: closing and reopening the picker can't start a second one, and a
  // picker opened meanwhile shows it as busy, then its outcome. Unloading the
  // mod (or a second copy taking over, Sine #790) stops the task: a download
  // is cancelled, and nothing is saved and no picker is reopened after that.
  const runExclusive = (busyText, work) => {
    if (stopped) return Promise.reject(new PictureError("cancelled"));
    if (pictureTask) return Promise.reject(new PictureError("busy"));
    const controller = new browserWindow.AbortController();
    const task = { controller, busyText, view, anchor: currentAnchor };
    task.release = () => {
      if (pictureTask === task) pictureTask = null;
    };
    pictureTask = task;
    const settle = (outcome) => {
      task.release();
      if (
        !stopped && !controller.signal.aborted && view && view !== task.view &&
        !outcome.result?.reopened
      )
        view.showPictureOutcome(outcome);
    };
    return work(controller.signal, task).then(
      (result) => {
        settle({ result });
        return result;
      },
      (error) => {
        settle({ error });
        throw error;
      },
    );
  };
  const ensureLive = (signal) => {
    if (stopped || signal.aborted) throw new PictureError("cancelled");
  };
  const addPictureBytes = async (bytes, { name, maxBytes = MAX_PICTURE_BYTES, signal }) => {
    ensureLive(signal);
    const prepared = await preparePicture(browserWindow, bytes, { maxBytes });
    ensureLive(signal);
    const saved = await savePicture({
      bytes: prepared.bytes,
      name,
      ...pictureFiles(),
      signal,
    });
    await rescanCustomCatalog();
    let message = `Added “${saved.name}”.`;
    if (prepared.small)
      message += ` It is only ${prepared.originalWidth} × ${prepared.originalHeight} pixels, so it may look blurry.`;
    return { id: saved.id, message, instruction: "Press Enter or click it to use it." };
  };
  const addChosenFile = async (file, signal) => {
    let stat;
    try {
      stat = await IOUtils.stat(file.path);
    } catch {
      throw new PictureError("broken");
    }
    if (stat.type !== "regular") throw new PictureError("not-image");
    if (stat.size > MAX_PICTURE_BYTES) throw new PictureError("too-big", MAX_PICTURE_BYTES);
    // Read at most one byte past the limit: the file may have grown since.
    let bytes;
    try {
      bytes = await IOUtils.read(file.path, { maxBytes: MAX_PICTURE_BYTES + 1 });
    } catch {
      throw new PictureError("broken");
    }
    if (bytes.length > MAX_PICTURE_BYTES) throw new PictureError("too-big", MAX_PICTURE_BYTES);
    return addPictureBytes(bytes, { name: withoutExtension(file.leafName), signal });
  };
  // A copied picture: its size is known before it is read.
  const addPastedBlob = async (blob, signal) => {
    if (!blob || !(blob.size > 0)) throw new PictureError("no-clipboard-picture");
    if (blob.size > MAX_CLIPBOARD_BYTES) throw new PictureError("too-big", MAX_CLIPBOARD_BYTES);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return addPictureBytes(bytes, { name: pastedPictureName(), maxBytes: MAX_CLIPBOARD_BYTES, signal });
  };
  // For the native tests only: an environment variable (never a setting) lets
  // one exact origin on this computer be downloaded from.
  const testDownloadOrigin = () => {
    try {
      const value = Services.env.get("ZEN_ICONS_TEST_DOWNLOAD_ORIGIN");
      return value ? new URL(value).origin : null;
    } catch {
      return null;
    }
  };
  const pictures = {
    owns: (record) => ownsPicture(pictureLedger, record),
    // The system's file chooser is a separate window. Opening it takes focus
    // from Zen, which closes the picker (checked on Linux; popups close the
    // same way when the window loses focus on Windows). The picker is then
    // opened again on the same tab, folder or Space, with the outcome shown:
    // Zen's callers receive the choice through onSelect, which still works.
    fromFile() {
      return runExclusive("Choose a picture…", async (signal, task) => {
        const opening = currentAnchor ? { anchor: currentAnchor, options: currentOptions } : null;
        const chooser = Cc["@mozilla.org/filepicker;1"].createInstance(Ci.nsIFilePicker);
        chooser.init(browserWindow.browsingContext, "Add a Picture", Ci.nsIFilePicker.modeOpen);
        chooser.appendFilter(
          "Pictures (PNG, JPG, WebP, AVIF, ICO)",
          "*.png; *.jpg; *.jpeg; *.webp; *.avif; *.ico",
        );
        chooser.appendFilters(Ci.nsIFilePicker.filterAll);
        const choice = await new Promise((resolve) => chooser.open(resolve));
        ensureLive(signal);
        let outcome;
        try {
          outcome = {
            result: choice === Ci.nsIFilePicker.returnOK && chooser.file
              ? await addChosenFile(chooser.file, signal)
              : null,
          };
        } catch (error) {
          outcome = { error };
        }
        ensureLive(signal);
        if (opening?.anchor?.isConnected && !["open", "showing"].includes(panel.state)) {
          task.release();
          pendingPictureOutcome = outcome;
          try {
            if (picker.open(opening.anchor, opening.options) === null) pendingPictureOutcome = null;
          } catch (error) {
            pendingPictureOutcome = null;
            console.error(`${PREFIX} unable to reopen the picker`, error);
          }
          return { reopened: true };
        }
        if (outcome.error) throw outcome.error;
        return outcome.result;
      });
    },
    fromAddress(text) {
      return runExclusive("Downloading…", async (signal) => {
        const allowOrigin = testDownloadOrigin();
        const { bytes, url } = await downloadPicture(text, {
          transport: channelTransport({ allowOrigin }),
          checkAddress: createAddressCheck({ resolve: resolveHost, allowOrigin }),
          signal,
          AbortControllerImpl: browserWindow.AbortController,
          setTimeoutImpl: (...args) => browserWindow.setTimeout(...args),
          clearTimeoutImpl: (id) => browserWindow.clearTimeout(id),
        });
        return addPictureBytes(bytes, { name: nameFromAddress(url), signal });
      });
    },
    fromClipboard() {
      return runExclusive("Adding the picture…", async (signal) => {
        let blob = null;
        try {
          for (const item of await browserWindow.navigator.clipboard.read()) {
            const type = item.types.find((value) => /^image\//.test(value));
            if (!type) continue;
            blob = await item.getType(type);
            break;
          }
        } catch (error) {
          console.warn(`${PREFIX} unable to read the clipboard`, error);
          throw new PictureError("clipboard");
        }
        if (!blob) throw new PictureError("no-clipboard-picture");
        return addPastedBlob(blob, signal);
      });
    },
    // Cheap and synchronous: only flavour names are read, not the data.
    clipboardHasOnlyPicture() {
      try {
        const clipboard = Services.clipboard;
        const has = (flavor) => clipboard.hasDataMatchingFlavors([flavor], clipboard.kGlobalClipboard);
        return !has("text/plain") &&
          ["image/png", "image/jpeg", "image/gif", "image/webp", "application/x-moz-nativeimage"].some(has);
      } catch {
        return false;
      }
    },
    fromPaste(file) {
      return runExclusive("Adding the picture…", (signal) => addPastedBlob(file, signal));
    },
    remove(record) {
      return runExclusive("Removing…", async () => {
        const { label } = await removePicture({ record, ...pictureFiles() });
        await rescanCustomCatalog();
        return { message: `Removed “${label}”.` };
      });
    },
  };

  const buildPickerView = (
    openingOptions,
    openingAnchor,
    customRecords,
    categoryMetadata,
  ) => {
    const openingFolder = findFolderForAnchor(
      browserWindow.document,
      openingAnchor,
    );
    const liveNativeValues = [
      ...(browserWindow.document.getElementById(
        "PanelUI-zen-emojis-picker-svgs",
      )?.children ?? []),
    ].map((button) => picker.getSVGURL(button.getAttribute("icon")));
    records = reconcileNativeIcons(
      [...baseRecords, ...customRecords],
      liveNativeValues,
    ).records;
    refreshFolder(openingFolder);
    const openingTab = openingFolder ? null : openingAnchor?.closest?.("tab, .tabbrowser-tab");
    const defaultKind = openingFolder ? "folder" : openingTab ? "tab" : "space";
    tabIcons.remember(openingTab);
    view?.destroy();
    const model = createPickerModel(records, {
      // Known folder callers can accept emojis after we convert them to an
      // image. Honour image-only filtering for unknown/native callers.
      onlyIcons: !openingFolder && Boolean(
        openingOptions?.onlyIcons || openingOptions?.onlySvgIcons,
      ),
      categoryMetadata,
      defaultKind,
      ...readPickerDefaults(Services.prefs, defaultKind),
    });
    view = createPickerView({
      document: browserWindow.document,
      panel,
      model,
      bridge,
      getOptions: () => openingOptions,
      getFolder: () => openingFolder,
      getTab: () => openingTab,
      tabIcons,
      saveDefaults: state => writePickerDefaults(Services.prefs, defaultKind, state),
      refreshFolder,
      pictures,
    });
    if (pendingPictureOutcome) {
      view.showPictureOutcome(pendingPictureOutcome);
      pendingPictureOutcome = null;
    } else if (pictureTask) {
      view.showPictureBusy(pictureTask.busyText, pictureTask.anchor === openingAnchor);
    }
  };

  const onPopupShowing = (event) => {
    if (stopped || event.target !== panel) {
      return;
    }
    const openingOptions = currentOptions;
    const openingAnchor = currentAnchor;
    const generation = ++openGeneration;
    updatePickerWidth(browserWindow.document, panel, openingAnchor);
    widthApplied = {
      attribute: panel.getAttribute("width"),
      property: panel.style.getPropertyValue("--zen-icons-picker-width"),
    };
    buildPickerView(
      openingOptions,
      openingAnchor,
      customRecordsCache,
      customCategoryMetadataCache,
    );
    const openingView = view;
    refreshCustomCatalog()
      .then(() => {
        if (
          stopped ||
          generation !== openGeneration ||
          view !== openingView ||
          !["open", "showing"].includes(panel.state)
        )
          return;
        const liveNativeValues = [
          ...(browserWindow.document.getElementById(
            "PanelUI-zen-emojis-picker-svgs",
          )?.children ?? []),
        ].map((button) => picker.getSVGURL(button.getAttribute("icon")));
        view.updateCatalog(
          reconcileNativeIcons(
            [...baseRecords, ...customRecordsCache],
            liveNativeValues,
          ).records,
          customCategoryMetadataCache,
        );
        if (panel.state === "open") view.startDeferredRendering();
      })
      .catch((error) =>
        console.error(`${PREFIX} unable to refresh picker`, error),
      );
  };
  const onPopupShown = (event) => {
    if (event.target === panel) {
      view?.startDeferredRendering();
      view?.focus();
    }
  };
  const onPopupHidden = (event) => {
    if (event.target === panel) {
      openGeneration += 1;
      view?.destroy();
      view = null;
      currentOptions = null;
      currentAnchor = null;
    }
  };

  const initialize = () => {
    if (stopped) {
      return true;
    }
    panel = browserWindow.document.getElementById(PANEL_ID);
    picker = browserWindow.gZenEmojiPicker;
    if (!panel || !picker) {
      return false;
    }
    baseRecords = baseCatalogRecords();
    records = baseRecords;
    originalOpen = picker.open;
    widthBefore = {
      attribute: panel.getAttribute("width"),
      property: panel.style.getPropertyValue("--zen-icons-picker-width"),
    };
    bridge = createSelectionBridge(originalOpen.bind(picker), panel);
    wrappedOpen = (anchor, options = {}) => {
      if (stopped) return originalOpen.call(picker, anchor, options);
      currentOptions = options;
      currentAnchor = anchor;
      // Keep Zen's hidden native picker on its smaller icon page. The enhanced
      // view supplies both emojis and icons, so building Zen's large emoji page
      // underneath it only delays the popup without adding visible content.
      const result = bridge.open(anchor, {
        ...options,
        onlyIcons: true,
        onlySvgIcons: true,
      });
      if (result === null) {
        currentOptions = null;
        currentAnchor = null;
      }
      return result;
    };
    picker.open = wrappedOpen;
    disconnectSettings = connectIconSettings(browserWindow, Services.prefs);
    disconnectGestures = connectIconGestures({
      host:browserWindow,
      isEnabled:()=>!stopped && browserWindow.document.documentElement.hasAttribute('zen-icons-double-click-enabled'),
      resetTab:tab=>browserWindow.gZenPinnedTabManager?.resetPinnedTab(tab),
      openPicker:target=>{
        if (target.kind==='folder') {
          browserWindow.gZenFolders.changeFolderUserIcon(target.item);
        } else if (target.kind==='space') {
          const manager=browserWindow.gZenWorkspaces;
          const id=target.item;
          picker.open(target.anchor,{closeOnSelect:false,allowNone:true,onSelect:async icon=>{
            const workspace=manager.getWorkspaceFromId(id);
            if(workspace) {workspace.icon=icon;await manager.saveWorkspace(workspace);}
          }});
        } else {
          const tab=target.item;
          picker.open(target.anchor,{emojiAsSVG:true,closeOnSelect:false,allowNone:Boolean(tab.zenStaticIcon),onSelect:icon=>{
            if(tab.closing || tab.isConnected===false) return;
            if(icon) tab.zenStaticIcon=icon;else delete tab.zenStaticIcon;
            browserWindow.gBrowser.setIcon(tab,icon);
            persistImage(tab, icon || null);
          }});
        }
      },
    });
    panel.addEventListener("popupshowing", onPopupShowing);
    panel.addEventListener("popupshown", onPopupShown);
    panel.addEventListener("popuphidden", onPopupHidden);
    panel.setAttribute("zen-icons-enhanced", "true");
    // The observation root stays the document: Zen creates custom-artwork
    // <img> elements outside the tab containers (Space switcher and indicator,
    // folder tab-search popup). Records are filtered per node instead, so tab
    // favicon churn and unrelated chrome DOM changes cost a few string checks.
    folderObserver = new browserWindow.MutationObserver(onMutations);
    folderObserver.observe(browserWindow.document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["src", "href", BZF_FOLDER_COLOR_ATTRIBUTE],
    });
    // A Space saved with a legacy artwork value (synced, restored or written
    // by another script) is not reliably visible as a DOM mutation, so migrate
    // on Zen's own data event. Deferred out of saveWorkspace's dispatch; a
    // migrated value is canonical, so the follow-up event saves nothing.
    browserWindow.addEventListener("ZenWorkspaceDataChanged", onWorkspaceDataChanged);
    disconnectFolderColorBridge = connectFolderColorBridge({
      browserWindow,
      refreshFolder,
    });
    refreshCustomCatalog();
    console.info(`${PREFIX} ready with ${records.length} catalog records`);
    return true;
  };

  const dispose = () => {
    // Runs once: a later call (Sine's own unload after a takeover) must not
    // undo what a newer copy has set up.
    if (stopped) return;
    stopped = true;
    if (browserWindow[WINDOW_INSTANCE] === dispose) delete browserWindow[WINDOW_INSTANCE];
    // A picture being added stops here: a download is cancelled, and nothing
    // is saved after this.
    pictureTask?.controller.abort();
    pictureTask = null;
    openGeneration += 1;
    if (interval) {
      browserWindow.clearInterval(interval);
    }
    // A picker this copy is showing is closed, so Zen settles its open call.
    // Otherwise a newer copy (Sine #790) would take over an open popup whose
    // content was just removed, and it would stay blank until reopened.
    if (view && panel && ["open", "showing"].includes(panel.state)) {
      try {
        panel.hidePopup();
      } catch (error) {
        console.error(`${PREFIX} unable to close the picker`, error);
      }
    }
    view?.destroy();
    folderObserver?.disconnect();
    browserWindow.removeEventListener("ZenWorkspaceDataChanged", onWorkspaceDataChanged);
    if (workspaceMigrationTimer !== null) {
      browserWindow.clearTimeout(workspaceMigrationTimer);
      workspaceMigrationTimer = null;
    }
    if (pendingFrame !== null) {
      browserWindow.cancelAnimationFrame?.(pendingFrame);
      pendingFrame = null;
    }
    pendingFolders.clear();
    disconnectFolderColorBridge?.();
    disconnectSettings?.();
    disconnectGestures?.();
    for (const [image, state] of imageStates) {
      releaseImage(image, state);
      if (image.getAttribute("src") === state.displayed)
        image.src = state.source;
    }
    for (const [folder, state] of folderStates) releaseFolder(folder, state);
    folderStates.clear();
    if (panel) {
      panel.removeEventListener("popupshowing", onPopupShowing);
      panel.removeEventListener("popupshown", onPopupShown);
      panel.removeEventListener("popuphidden", onPopupHidden);
      panel.removeAttribute("zen-icons-enhanced");
      if (
        widthApplied &&
        panel.getAttribute("width") === widthApplied.attribute
      ) {
        if (widthBefore.attribute === null) panel.removeAttribute("width");
        else panel.setAttribute("width", widthBefore.attribute);
      }
      if (
        widthApplied &&
        panel.style.getPropertyValue("--zen-icons-picker-width") ===
          widthApplied.property
      ) {
        if (widthBefore.property)
          panel.style.setProperty(
            "--zen-icons-picker-width",
            widthBefore.property,
          );
        else panel.style.removeProperty("--zen-icons-picker-width");
      }
    }
    if (picker && picker.open === wrappedOpen) {
      picker.open = originalOpen;
    }
  };
  const safeInitialize = () => {
    try {
      return initialize();
    } catch (error) {
      dispose();
      throw error;
    }
  };
  browserWindow[WINDOW_INSTANCE] = dispose;
  if (!safeInitialize()) {
    let attempts = 0;
    interval = browserWindow.setInterval(() => {
      if (safeInitialize() || attempts++ >= 40) {
        browserWindow.clearInterval(interval);
        interval = null;
        if (!panel && !stopped) {
          console.error(
            `${PREFIX} native picker was not found; Zen remains unchanged`,
          );
        }
      }
    }, 250);
  }

  return dispose;
}

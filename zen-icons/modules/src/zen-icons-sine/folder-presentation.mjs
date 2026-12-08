export const BZF_FOLDER_COLOR_ATTRIBUTE =
  "data-better-zen-folders-color";
export const BZF_FOLDER_COLOR_EVENT = "BetterZenFolderColorChanged";

const BZF_FOLDER_COLOR_PROPERTY = "--better-zen-folders-custom-color";
const INNER_ICON_COLOR_PROPERTY = "--zen-icons-inner-icon-color";
const FOLDER_SHAPE_FILL_PROPERTIES = Object.freeze([
  "--zen-folder-behind-bgcolor",
  "--zen-folder-front-bgcolor",
]);
const FOLDER_SHAPE_STROKE_PROPERTY = "--zen-folder-stroke";
// A coloured folder keeps a black outline in light mode. In dark mode it uses
// Zen's own dark folder stroke (zen-folders.css, Zen 1.25.1b), so the outline,
// and a near-black folder, stay visible on the dark sidebar. Better Zen
// Folders uses the same value for folders it colours by itself.
export const COLOURED_FOLDER_STROKE =
  "light-dark(#000000, color-mix(in srgb, var(--zen-colors-primary) 15%, #ebebeb))";
const SIX_DIGIT_HEX = /^#[0-9a-f]{6}$/;

export function normalizeProjectedFolderColor(value) {
  const normalized = String(value ?? "").trim().toLowerCase();
  return SIX_DIGIT_HEX.test(normalized) ? normalized : null;
}

export function isRecolorableFolderIconSource(source) {
  const value = String(source ?? "").toLowerCase();
  return (
    value.startsWith("chrome://browser/skin/zen-icons/") ||
    value.startsWith("chrome://sine/content/zen-icons-local/lucide/") ||
    value.startsWith("chrome://sine/content/zen-icons-local/ionicons/") ||
    /\/chrome\/sine-mods\/zen-icons-local\/lucide\/[^/]+\.svg(?:[?#].*)?$/.test(
      value,
    )
  );
}

const SVG_DATA_URL = /^data:image\/svg\+xml((?:;[^,;]*)*),/i;

// Folder emoji are stored as small SVGs that draw the emoji as text (both
// this mod's and Zen's own picker make them). The glyph fills less of its
// box than an image or icon does, so outline-free folders enlarge it more.
export function isEmojiFolderIconSource(source) {
  const value = String(source ?? "");
  const match = SVG_DATA_URL.exec(value);
  if (!match) {
    return false;
  }
  const payload = value.slice(match[0].length);
  try {
    const markup = /;base64$/i.test(match[1])
      ? globalThis.atob(payload)
      : decodeURIComponent(payload);
    return /<text[\s>]/.test(markup);
  } catch {
    return false;
  }
}

// The small icon inside a coloured folder with its outline is black. On a dark
// colour (near-black, navy, dark red...) black would barely show, so the icon
// is white there. The folder keeps exactly the colour chosen. Black is kept
// whenever it reaches 3:1 contrast (the minimum for icons), so the Better Zen
// Folders presets and other mid colours look as before.
export function innerIconColorOnFolder(color) {
  const hex = normalizeProjectedFolderColor(color);
  if (!hex) return "#000000";
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const againstBlack = (luminance + 0.05) / 0.05;
  const againstWhite = 1.05 / (luminance + 0.05);
  return againstBlack < 3 && againstWhite > againstBlack ? "#ffffff" : "#000000";
}

export function createFolderIconPresentation({
  showFolderShape,
  source,
  projectedColor,
}) {
  const color = normalizeProjectedFolderColor(projectedColor);
  const recolorable = isRecolorableFolderIconSource(source);
  return {
    folderShapeColor: color,
    hasInnerIcon: Boolean(source),
    enlargeInnerIcon: !Boolean(showFolderShape) && Boolean(source),
    innerIconColor:
      color && recolorable
        ? showFolderShape
          ? innerIconColorOnFolder(color)
          : color
        : null,
  };
}

export function selectDefaultFolderIcon({
  isFolderPicker,
  setShowFolderShape,
  selectValue,
}) {
  if (isFolderPicker) {
    setShowFolderShape(true);
  }
  return selectValue(null);
}

export function folderFromColorEvent(event) {
  const target = event?.target;
  if (target?.matches?.("zen-folder")) {
    return target;
  }
  return target?.closest?.("zen-folder") ?? null;
}

export function connectFolderColorBridge({ browserWindow, refreshFolder }) {
  const listener = event => {
    const folder = folderFromColorEvent(event);
    if (folder) {
      refreshFolder(folder);
    }
  };
  browserWindow.addEventListener(BZF_FOLDER_COLOR_EVENT, listener);
  return () =>
    browserWindow.removeEventListener(BZF_FOLDER_COLOR_EVENT, listener);
}

export function applyFolderIconPresentation({
  folder,
  showFolderShape,
  source,
  unavailable,
}) {
  const projectedVariable = normalizeProjectedFolderColor(
    folder.style?.getPropertyValue?.(BZF_FOLDER_COLOR_PROPERTY),
  );
  const presentation = createFolderIconPresentation({
    showFolderShape,
    source,
    projectedColor:
      projectedVariable ?? folder.getAttribute(BZF_FOLDER_COLOR_ATTRIBUTE),
  });
  const folderShapeColor = presentation.folderShapeColor;
  const hasInnerIcon = presentation.hasInnerIcon && !unavailable;
  const enlargeInnerIcon = presentation.enlargeInnerIcon && !unavailable;
  const innerIconColor = unavailable ? null : presentation.innerIconColor;
  const emojiInnerIcon = hasInnerIcon && isEmojiFolderIconSource(source);
  folder.toggleAttribute("zen-icons-has-inner-icon", hasInnerIcon);
  folder.toggleAttribute("zen-icons-enlarge-inner-icon", enlargeInnerIcon);
  folder.toggleAttribute("zen-icons-emoji-inner-icon", emojiInnerIcon);
  folder.toggleAttribute(
    "zen-icons-recolor-inner-icon",
    Boolean(innerIconColor),
  );
  if (innerIconColor) {
    folder.style.setProperty(INNER_ICON_COLOR_PROPERTY, innerIconColor);
  } else {
    folder.style.removeProperty(INNER_ICON_COLOR_PROPERTY);
  }
  for (const property of FOLDER_SHAPE_FILL_PROPERTIES) {
    if (folderShapeColor) {
      folder.style.setProperty(property, folderShapeColor);
    } else {
      folder.style.removeProperty(property);
    }
  }
  if (folderShapeColor) {
    folder.style.setProperty(
      FOLDER_SHAPE_STROKE_PROPERTY,
      COLOURED_FOLDER_STROKE,
    );
  } else {
    folder.style.removeProperty(FOLDER_SHAPE_STROKE_PROPERTY);
  }
  return {
    folderShapeColor,
    hasInnerIcon,
    enlargeInnerIcon,
    emojiInnerIcon,
    innerIconColor,
  };
}

import {customSourceParts} from './custom-storage.mjs';
import {CUSTOM_ICON_DIRECTORY_NAME} from '../zen/common/emojis/ZenCustomIconPacks.mjs';
const SINE_LUCIDE_PREFIX = "chrome://sine/content/zen-icons-local/lucide/";
// Before 0.3.0-rc.8 folder Lucide choices were stored as file:// URLs of the
// same packaged asset. Gecko gives context-stroke only to chrome:// and
// resource:// images, so those painted nothing.
const LEGACY_LUCIDE_FILE_URL =
  /^file:\/\/\/.*\/chrome\/sine-mods\/zen-icons-local\/lucide\/([a-z0-9][a-z0-9_-]*\.svg)$/i;

export function folderSelectionValueForRecord(
  record,
  {
    profileDir,
    joinPath,
    toFileURL,
    supportsCustomIconIds = false,
  },
) {
  if (record?.provider === "custom" && supportsCustomIconIds) {
    return record.id;
  }
  const customParts=customSourceParts(record?.source);
  if(customParts){
    return toFileURL(joinPath(profileDir,CUSTOM_ICON_DIRECTORY_NAME,...customParts));
  }
  // Packaged Lucide icons keep their chrome:// URL: the folder's nested SVG
  // image can then use the theme (and Better Zen Folders) colour.
  return record?.source ?? null;
}

// The chrome:// URL for a folder icon saved as a legacy Lucide file:// URL,
// or null when the stored value needs no change.
export function folderLucideSourceForStoredValue(source) {
  const match = LEGACY_LUCIDE_FILE_URL.exec(String(source ?? ""));
  return match ? `${SINE_LUCIDE_PREFIX}${match[1].toLowerCase()}` : null;
}

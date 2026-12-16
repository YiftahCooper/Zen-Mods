import data from '../assets/catalog.json' with {type:'json'};

export const DEFAULT_ICON_BASE = 'chrome://sine/content/context-menu-editor/';

// Names in the icon window come from file names; tidy the few that read badly.
const NAME_FIXES = [[/\bAi\b/u,'AI'],[/\bXr\b/u,'XR'],[/\bMidi\b/u,'MIDI'],[/^Ext link$/u,'External link'],[/^Unloadtab$/u,'Unload tab'],[/^Geo\b/u,'Location']];
export const displayName = label => NAME_FIXES.reduce((text,[pattern,value])=>text.replace(pattern,value),String(label));

/** Catalog entries are immutable presentation data; the imported JSON owns IDs. */
export function createIconCatalog(baseURL = DEFAULT_ICON_BASE) {
  const base = String(baseURL).replace(/\/?$/u, '/');
  const localFluent = new Map(data.packs.find(pack=>pack.id==='fluent').icons.map(icon=>[icon.id,base+icon.path]));
  const entries = Object.freeze(data.packs.flatMap(pack => pack.icons.map(icon => {
    // Browser artwork only: skin icons, plus the share panel's QR glyph, which
    // Firefox ships under content/sharing rather than skin.
    if(icon.browserPath && !/^chrome:\/\/browser\/(?:skin|content\/sharing)\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.svg$/u.test(icon.browserPath))throw new Error('Invalid built-in browser icon reference.');
    return Object.freeze({
      pack:pack.id, id:icon.id, label:displayName(icon.label), src:icon.browserPath || base + icon.path,
      ...(icon.browserPath && localFluent.has(icon.id) ? {fallbackSrc:localFluent.get(icon.id)} : {}),
      tags:Object.freeze([...icon.tags]),
    });
  })));
  const byChoice = new Map(entries.map(entry => [`${entry.pack}:${entry.id}`, entry]));
  return Object.freeze({
    entries,
    find(pack, id) { return byChoice.get(`${pack}:${id}`) || null; },
    /** Exact choices: by row ID, then localization ID, then (for an ID-less row
     * of one of the collection's mods) by that mod's ID and the row's label. */
    mapped(pack, nativeId, l10nId, modId, label) {
      const mapping = data.mappings[pack];
      if (!mapping) return null;
      const rows = typeof modId === 'string' && mapping.byModLabel && Object.hasOwn(mapping.byModLabel, modId) ? mapping.byModLabel[modId] : null;
      const id = typeof nativeId === 'string' && Object.hasOwn(mapping.byId, nativeId)
        ? mapping.byId[nativeId]
        : typeof l10nId === 'string' && Object.hasOwn(mapping.byL10n, l10nId)
          ? mapping.byL10n[l10nId]
          : !nativeId && rows && typeof label === 'string' && Object.hasOwn(rows, label) ? rows[label] : null;
      return id ? byChoice.get(`${pack}:${id}`) || null : null;
    },
  });
}

// These Zen 1.26b files have different names but byte-identical SVGs.
// Keep their IDs separate in the catalogue so old saves and menu mappings
// continue to resolve to the exact resource they requested.
const SAME_ZEN_ART = new Map([
  ['persistent-storage-blocked','extension-blocked'],
  ['tab-audio-muted-small','media-mute'],
  ['privateBrowsing','private-window'],
  ['zoom-out','unpin'],
]);
const SHARED_NAMES = new Map([
  ['AI-chat','Sparkles'], ['unpin','Minus'], ['extension-blocked','Blocked'],
]);

/** One picker tile per picture, searchable by every name it had. */
export function iconGallery(entries) {
  const groups = new Map(), tileKeys = new Map();
  for (const icon of entries) {
    const id = icon.pack === 'zen' && SAME_ZEN_ART.get(icon.id);
    const src = id ? entries.find(item=>item.pack==='zen' && item.id===id)?.src : null;
    const key = `${icon.pack}:${src || icon.src}`;
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(icon);
  }
  const choices = [];
  for (const group of groups.values()) {
    // Prefer the name of the artwork itself, e.g. Close instead of Remove tab.
    const primary = group.find(icon=>icon.src.endsWith(`/${icon.id}.svg`)) || group[0];
    const key = `${primary.pack}:${primary.id}`;
    for (const icon of group) tileKeys.set(`${icon.pack}:${icon.id}`,key);
    if (group.length === 1) choices.push(primary);
    else choices.push({...primary,label:SHARED_NAMES.get(primary.id) || primary.label,
      tags:group.flatMap(icon=>[icon.label,...icon.tags])});
  }
  return {choices,tileKeys};
}

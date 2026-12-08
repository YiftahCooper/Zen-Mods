import {categoryKey} from '../zen/common/emojis/ZenIconCategories.mjs';
const PROVIDERS = { emoji: 'Emojis', zen: 'Zen Icons', lucide: 'Lucide', custom: 'Custom Icons' };
const CONTEXTS = { tab: 'Tabs', folder: 'Folders', space: 'Spaces' };
function prefix(kind) {
  if (!Object.hasOwn(CONTEXTS, kind)) throw new Error('Unknown icon picker context');
  return `zen-icons.${kind}.`;
}
function categories(value) {
  let names = value;
  if (typeof value === 'string' && value.trim().startsWith('[')) {
    try { names=JSON.parse(value); } catch { names=value; }
  }
  if (!Array.isArray(names)) names=String(names || '').split(/[,\n]/);
  return [...new Set(names.filter(s=>typeof s==='string').map(categoryKey).filter(Boolean))];
}
export function readPickerDefaults(prefs, kind) {
  const root=prefix(kind);
  const disabledProviders=Object.keys(PROVIDERS).filter(provider=>{
    try { return prefs.getBoolPref(root+'show-'+provider,true) === false; } catch { return false; }
  });
  let hidden='';
  try { hidden=prefs.getStringPref(root+'hidden-categories',''); } catch { /* Invalid pref type. */ }
  return {disabledProviders,disabledCategories:categories(hidden)};
}
export function writePickerDefaults(prefs,kind,state) {
  const root=prefix(kind);
  for(const provider of state.availableProviders) {
    if (state.onlyIcons && provider === 'emoji') continue;
    if (Object.hasOwn(PROVIDERS,provider)) prefs.setBoolPref(root+'show-'+provider,state.enabledProviders.includes(provider));
  }
  const names=categories(state.hiddenCategoryNames);
  prefs.setStringPref(root+'hidden-categories',names.some(n=>/[,\n]/.test(n) || n.startsWith('[')) ? JSON.stringify(names) : names.join(', '));
}
// Sine's settings window. A "\n" in a label starts its description line.
// Setting names are in Title Case, descriptions in sentence case. The pref
// names never change, so users' choices carry over.
const PICKERS = { tab: 'Tab Picker', folder: 'Folder Picker', space: 'Space Picker' };
const PROVIDER_SETTINGS = {
  emoji: 'Show Emojis', zen: 'Show Zen Icons', lucide: 'Show Lucide Icons',
  custom: 'Show Custom Icons\nYour own pictures, added in the picker or from packs.',
};
export function createSinePreferences() {
  return [
    {type:'separator',id:'zen-icons-behaviour-heading',label:'General',size:'18px'},
    {type:'checkbox',property:'zen-icons.double-click-icons',label:'Double-Click an Icon to Change It\nDouble-click a tab\'s, folder\'s or Space\'s icon to open the picker.',defaultValue:false},
    {type:'checkbox',property:'zen-icons.tab.use-space-colour',label:'Tint Blank Tab Icons in the Space\'s Colour\nTabs without a website icon show Zen\'s faint square in the Space\'s colour. Off: a clearer grey square.',defaultValue:true},
    {type:'separator',id:'zen-icons-defaults-heading',label:'Picker Defaults',size:'18px'},
    {type:'text',id:'zen-icons-defaults-note',label:'What each picker shows when it opens. Easiest: set it in the picker\'s Filter, then Save as Defaults.',size:'13px'},
    ...Object.entries(PICKERS).flatMap(([kind,label])=>[
    {type:'separator',id:`zen-icons-${kind}-heading`,label,size:'15px'},
    ...Object.keys(PROVIDERS).map(provider=>({type:'checkbox',property:prefix(kind)+'show-'+provider,label:PROVIDER_SETTINGS[provider],defaultValue:true})),
    {type:'string',property:prefix(kind)+'hidden-categories',label:'Hidden Categories\nSeparated by commas. Also left out of search.',defaultValue:'',placeholder:'Animals, Flags'},
  ])];
}

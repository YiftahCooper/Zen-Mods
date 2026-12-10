import test from 'node:test';
import assert from 'node:assert/strict';
const module=await import('../../src/zen-icons-sine/picker-defaults.mjs').catch(()=>({}));
function fixture(){
  assert.equal(typeof module.readPickerDefaults,'function','persistent defaults adapter exists');
  const values=new Map();
  const prefs={getBoolPref:(k,d)=>values.has(k)?values.get(k):d,getStringPref:(k,d)=>values.has(k)?values.get(k):d,setBoolPref:(k,v)=>values.set(k,v),setStringPref:(k,v)=>values.set(k,v)};
  return {values,prefs};
}
test('saved provider and category defaults stay independent for folders, tabs and spaces',()=>{
  const {prefs}=fixture();
  module.writePickerDefaults(prefs,'folder',{availableProviders:['emoji','zen','lucide','custom'],enabledProviders:['zen','lucide','custom'],hiddenCategoryNames:['animals','private']});
  assert.deepEqual(module.readPickerDefaults(prefs,'folder'),{disabledProviders:['emoji'],disabledCategories:['animals','private']});
  for(const kind of ['tab','space'])assert.deepEqual(module.readPickerDefaults(prefs,kind),{disabledProviders:[],disabledCategories:[]});
});
test('Sine text settings normalize category lists; malformed prefs fall back safely',()=>{
  const {prefs,values}=fixture();values.set('zen-icons.tab.hidden-categories',' Animals, Work\n ANIMALS, ');
  assert.deepEqual(module.readPickerDefaults(prefs,'tab').disabledCategories,['animals','work']);
  assert.deepEqual(module.readPickerDefaults({getBoolPref(){throw Error('type');},getStringPref(){throw Error('type');}},'space'),{disabledProviders:[],disabledCategories:[]});
});
test('saving an open picker does not reset an unavailable custom provider preference',()=>{
  const {prefs,values}=fixture();values.set('zen-icons.tab.show-custom',false);
  module.writePickerDefaults(prefs,'tab',{availableProviders:['emoji'],enabledProviders:['emoji'],hiddenCategoryNames:[]});
  assert.deepEqual(module.readPickerDefaults(prefs,'tab').disabledProviders,['custom']);
});
test('saving an image-only caller does not persist its forced emoji exclusion',()=>{
  const {prefs}=fixture();
  module.writePickerDefaults(prefs,'space',{onlyIcons:true,availableProviders:['emoji','zen'],enabledProviders:['zen'],hiddenCategoryNames:[]});
  assert.deepEqual(module.readPickerDefaults(prefs,'space').disabledProviders,[]);
});
test('saved custom category names containing commas survive a preferences round trip',()=>{
  const {prefs}=fixture();
  module.writePickerDefaults(prefs,'folder',{availableProviders:[],enabledProviders:[],hiddenCategoryNames:['work, personal']});
  assert.deepEqual(module.readPickerDefaults(prefs,'folder').disabledCategories,['work, personal']);
});
test('a JSON-looking category name is not mistaken for serialized preferences',()=>{
  const {prefs}=fixture();
  module.writePickerDefaults(prefs,'tab',{availableProviders:[],enabledProviders:[],hiddenCategoryNames:['["foo"]']});
  assert.deepEqual(module.readPickerDefaults(prefs,'tab').disabledCategories,['["foo"]']);
});

test('saved whitespace variants address the same category after reopening',()=>{
  const {prefs}=fixture();
  module.writePickerDefaults(prefs,'tab',{availableProviders:[],enabledProviders:[],hiddenCategoryNames:[' Research  Lab ','research lab']});
  assert.deepEqual(module.readPickerDefaults(prefs,'tab').disabledCategories,['research lab']);
});
test('settings window: General settings, then only the Picker Defaults heading and its note (0.4.5)',()=>{
  const prefs=module.createSinePreferences();
  // One control per feature: the picker's Filter panel is the only place to
  // choose icon sets and hidden categories, so their rows left the window.
  assert.deepEqual(prefs.filter(p=>p.property).map(p=>p.property),['zen-icons.double-click-icons','zen-icons.tab.use-space-colour']);
  assert.equal(prefs.some(p=>/\.(show-|hidden-categories)/.test(p.property||'')),false,'no picker-default rows');
  assert.deepEqual(prefs.map(p=>p.id??p.property),['zen-icons-behaviour-heading','zen-icons.double-click-icons','zen-icons.tab.use-space-colour','zen-icons-defaults-heading','zen-icons-defaults-note']);
  const small=new Set(['a','an','the','in','of','to','for','and','or','it']);
  for(const pref of prefs.filter(p=>p.type!=='text')){
    const [name]=pref.label.split('\n');
    for(const [index,word] of name.split(/[\s-]+/).entries())
      if(/^[a-z]/.test(word))assert.ok(index>0&&small.has(word),`"${name}" is in Title Case`);
  }
  for(const pref of prefs.filter(p=>p.type==='checkbox'))
    assert.match(pref.label,/\n[A-Z].+\.$/,`${pref.property} has a sentence-case description`);
  const note=prefs.find(p=>p.id==='zen-icons-defaults-note').label;
  // The note names the controls as the Filter panel labels them.
  assert.match(note,/^[A-Z][^\n]+\.$/);
  for(const words of ['icon sets','categories','Filter','Save as Defaults'])assert.ok(note.includes(words),`note mentions ${words}`);
});
test('a value saved before 0.4.5 (when the settings had rows for it) still reads back',()=>{
  const {prefs,values}=fixture();
  values.set('zen-icons.folder.show-lucide',false);values.set('zen-icons.folder.hidden-categories','animals, flags');
  values.set('zen-icons.space.show-emoji',false);
  assert.deepEqual(module.readPickerDefaults(prefs,'folder'),{disabledProviders:['lucide'],disabledCategories:['animals','flags']});
  assert.deepEqual(module.readPickerDefaults(prefs,'space'),{disabledProviders:['emoji'],disabledCategories:[]});
  assert.deepEqual(module.readPickerDefaults(prefs,'tab'),{disabledProviders:[],disabledCategories:[]});
});

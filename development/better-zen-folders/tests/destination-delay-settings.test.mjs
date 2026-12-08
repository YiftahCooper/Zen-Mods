// Settings-window rows (0.3.35): conditional rows follow their condition from the
// first opening (Sine checks it before the row is on the page), a saved value no
// choice matches gets its own choice that stays after a preset is tried, unload
// undoes only this mod's own changes, and the number boxes leave dropdowns alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const modulePath=process.env.BZF_PLAYWRIGHT_MODULE;
const skip=modulePath ? false : 'requires isolated Chromium';
const source=await readFile(new URL('../scripts/better-zen-folders.uc.mjs',import.meta.url),'utf8');
const rows=JSON.parse(await readFile(new URL('../preferences.json',import.meta.url),'utf8'));

// Build rows the way Sine does (an hbox per setting; a menulist of menuitems for a
// dropdown), but appended after the script starts, as on a real first opening.
async function settingsPage(run, stored) {
 const browser=await createRequire(import.meta.url)(modulePath).chromium.launch({headless:true});
 try {
  const page=await browser.newPage();
  await page.evaluate(async ({source,rows,stored})=>{
   const api=await import(URL.createObjectURL(new Blob([source],{type:'text/javascript'})));
   document.createXULElement=name=>document.createElement(name);
   const values=new Map(Object.entries(stored));
   const adapters={prefTypes:{invalid:0,string:32,number:64,boolean:128},
    getPrefType:key=>!values.has(key)?0:typeof values.get(key)==='boolean'?128:typeof values.get(key)==='number'?64:32,
    read:(_,key)=>values.get(key),hasUserValue:key=>values.has(key),write:(_,key,value)=>values.set(key,value),
    clearUserPref:key=>values.delete(key),addObserver(){},removeObserver(){},warn(){}};
   const prefs=new api.BetterZenFoldersPreferences(adapters);prefs.start();
   window.set=(key,value)=>{values.set(key,value);prefs.observe(null,'nsPref:changed',key);};
   window.values=values;
   // The settings page's own window: the remembered custom numbers live in a pref.
   window.Services={prefs:{PREF_INT:64,getPrefType:adapters.getPrefType,prefHasUserValue:key=>values.has(key),
    getIntPref:key=>values.get(key),getStringPref:(key,fallback)=>values.has(key)?values.get(key):fallback,
    setStringPref:(key,value)=>{if(window.refuseWrites)throw new Error('locked');values.set(key,value);}}};
   // What Sine does when a dropdown choice is picked: save the item's value.
   window.pick=(id,label)=>{const l=document.querySelector('#better-zen-folders-'+id+' menulist');
    const item=[...l.querySelectorAll('menuitem')].find(i=>i.getAttribute('label')===label);
    if(!item)throw new Error('no choice '+label);
    l.setAttribute('value',item.getAttribute('value'));set('better-zen-folders.'+id,item.getAttribute('value'));};
   window.sineRebuilds=async()=>{content.replaceChildren();buildRows();await new Promise(r=>setTimeout(r,0));};
   const content=document.createElement('div');content.className='sineItemPreferenceDialogContent';document.body.append(content);
   window.stopRows=api.installSettingsRowsUi(window,prefs);
   window.stopNumbers=api.installNumericSettingsUi(window,prefs);
   const buildRows=()=>{for(const row of rows){
    if(!row.property)continue;
    const box=document.createElement('hbox');box.id=row.property.replaceAll('.','-');
    const label=document.createElement('label');label.className='sineItemPreferenceLabel';label.textContent=row.label;box.append(label);
    if(row.type==='dropdown'){
     const list=document.createElement('menulist'),popup=document.createElement('menupopup');
     for(const option of row.options){const item=document.createElement('menuitem');item.setAttribute('value',option.value);item.setAttribute('label',option.label);popup.append(item);}
     list.append(popup);box.append(list);
     // Sine: a stored value is shown as is; a missing one becomes the default.
     const value=values.has(row.property)?String(values.get(row.property)):row.defaultValue;
     list.setAttribute('value',value);list.setAttribute('label',row.options.find(o=>o.value===value)?.label??'None');
    } else if(row.type==='string') box.append(Object.assign(document.createElement('input'),{type:'text',value:String(values.get(row.property)??row.defaultValue)}));
    else box.append(Object.assign(document.createElement('input'),{type:'checkbox'}));
    // Sine shows every row at first: its condition check ran before the row existed.
    content.append(box);
   }};
   buildRows();
   await new Promise(r=>setTimeout(r,0));
   window.shown=id=>document.getElementById('better-zen-folders-'+id).style.display!=='none';
   window.menu=id=>{const l=document.querySelector('#better-zen-folders-'+id+' menulist');
    return {value:l.getAttribute('value'),label:l.getAttribute('label'),items:[...l.querySelectorAll('menuitem')].map(i=>i.getAttribute('label'))};};
  },{source,rows,stored});
  return await run(page);
 } finally {await browser.close();}
}

test('rows that only matter while another setting is on are hidden from the first opening',{skip},async()=>{
 const result=await settingsPage(page=>page.evaluate(()=>{
  const first={marker:shown('sticky-marker'),undo:shown('sticky-removal-delay-seconds'),unpin:shown('url-unpin-grace-seconds'),
   size:shown('menu-icon-size-percent'),other:shown('subfolder-collapse-policy')};
  set('better-zen-folders.sticky','tabs');set('better-zen-folders.folder-url-pins','chosen');
  const after={marker:shown('sticky-marker'),undo:shown('sticky-removal-delay-seconds'),unpin:shown('url-unpin-grace-seconds')};
  return {first,after};
 }),{'better-zen-folders.sticky':'off','better-zen-folders.folder-url-pins':'off','better-zen-folders.decorate-move-to-folder-menu':false});
 assert.deepEqual(result.first,{marker:false,undo:false,unpin:false,size:false,other:true});
 assert.deepEqual(result.after,{marker:true,undo:true,unpin:true});
});

test('a saved value none of the choices matches is shown as its own choice, and stays after another choice',{skip},async()=>{
 const result=await settingsPage(page=>page.evaluate(()=>{
  const first={undo:menu('sticky-removal-delay-seconds'),rename:menu('rename-on-double-click'),drag:menu('drag-timing'),
   unpin:menu('url-unpin-grace-seconds')};
  pick('sticky-removal-delay-seconds','1 Second');
  return {first,later:menu('sticky-removal-delay-seconds')};
 }),{'better-zen-folders.sticky-removal-delay-seconds':'0.75','better-zen-folders.rename-on-double-click':'450',
   'better-zen-folders.drag-timing':'custom','better-zen-folders.url-unpin-grace-seconds':'1'});
 assert.deepEqual(result.first.undo,{value:'0.75',label:'0.75 Seconds (Custom)',
  items:['No Wait','Half a Second','1 Second','2 Seconds','0.75 Seconds (Custom)']});
 assert.deepEqual(result.first.rename,{value:'450',label:'On, 0.45 s Wait (Custom)',
  items:['Off','On, Short Wait (0.2 s)','On (0.3 s)','On, Long Wait (0.5 s)','On, 0.45 s Wait (Custom)']});
 assert.equal(result.first.drag.label,'Custom (Set in about:config)');
 assert.deepEqual(result.first.unpin,{value:'1',label:'1 Second',items:['No Wait','Half a Second','1 Second','2 Seconds']});
 assert.deepEqual(result.later,{value:'1',label:'1 Second',
  items:['No Wait','Half a Second','1 Second','2 Seconds','0.75 Seconds (Custom)']});
});

test('trying a preset keeps the custom number: picking Custom again brings it back, also after a restart',{skip},async()=>{
 const stored={'better-zen-folders.rename-on-double-click':'450','better-zen-folders.url-unpin-grace-seconds':'3',
  'better-zen-folders.drag-timing':'custom','better-zen-folders.drag-hover-delay-ms':800};
 const first=await settingsPage(page=>page.evaluate(()=>{
  pick('rename-on-double-click','On, Long Wait (0.5 s)');pick('url-unpin-grace-seconds','No Wait');pick('drag-timing','Short (0.25 s)');
  const preset={rename:menu('rename-on-double-click'),unpin:menu('url-unpin-grace-seconds'),drag:menu('drag-timing')};
  pick('rename-on-double-click','On, 0.45 s Wait (Custom)');pick('drag-timing','Custom (Set in about:config)');
  return {preset,rename:menu('rename-on-double-click'),drag:menu('drag-timing'),
   saved:{rename:values.get('better-zen-folders.rename-on-double-click'),unpin:values.get('better-zen-folders.url-unpin-grace-seconds'),
    drag:values.get('better-zen-folders.drag-timing')},remembered:JSON.parse(values.get('better-zen-folders.custom-choices'))};
 }),stored);
 assert.equal(first.preset.rename.value,'500');
 assert.ok(first.preset.rename.items.includes('On, 0.45 s Wait (Custom)'));
 assert.ok(first.preset.unpin.items.includes('3 Seconds (Custom)'));
 assert.ok(first.preset.drag.items.includes('Custom (Set in about:config)'));
 assert.deepEqual({value:first.rename.value,label:first.rename.label},{value:'450',label:'On, 0.45 s Wait (Custom)'});
 assert.equal(first.drag.label,'Custom (Set in about:config)');
 assert.deepEqual(first.saved,{rename:'450',unpin:'0',drag:'custom'});
 assert.deepEqual(first.remembered,{renameOnDoubleClick:'450',urlUnpinGraceSeconds:'3'});
 // Next opening, with a preset saved: the remembered number is still offered.
 const later=await settingsPage(page=>page.evaluate(()=>menu('url-unpin-grace-seconds')),
  {'better-zen-folders.url-unpin-grace-seconds':'0','better-zen-folders.custom-choices':JSON.stringify(first.remembered)});
 assert.deepEqual(later,{value:'0',label:'No Wait',items:['No Wait','Half a Second','1 Second','2 Seconds','3 Seconds (Custom)']});
});

test('unload undoes only its own hiding, and a rebuilt page gets its custom choice once',{skip},async()=>{
 const result=await settingsPage(async page=>page.evaluate(async()=>{
  const marker=document.getElementById('better-zen-folders-sticky-marker');
  const unpin=document.getElementById('better-zen-folders-url-unpin-grace-seconds');
  const hidden={marker:marker.style.display,unpin:unpin.style.display};
  // Something else changes one row after this mod hid it: that change is kept.
  unpin.style.display='block';
  await sineRebuilds();
  const rebuilt=menu('rename-on-double-click').items.filter(l=>l.endsWith('(Custom)')).length;
  const marker2=document.getElementById('better-zen-folders-sticky-marker');
  const unpin2=document.getElementById('better-zen-folders-url-unpin-grace-seconds');
  unpin2.style.display='block';
  stopRows();
  return {hidden,rebuilt,marker:marker2.style.display,unpin:unpin2.style.display,
   custom:document.querySelectorAll('menuitem').length};
 }),{'better-zen-folders.sticky':'off','better-zen-folders.folder-url-pins':'off','better-zen-folders.rename-on-double-click':'450'});
 assert.deepEqual(result.hidden,{marker:'none',unpin:'none'});
 assert.equal(result.rebuilt,1);
 assert.equal(result.marker,'');
 assert.equal(result.unpin,'block');
 const choices=rows.filter(r=>r.type==='dropdown').reduce((n,r)=>n+r.options.length,0);
 assert.equal(result.custom,choices);
});

test('a merged dropdown shows the migrated value even if Sine drew the page with its default first',{skip},async()=>{
 const result=await settingsPage(async page=>{
  const before=await page.evaluate(()=>menu('sticky').label);
  // The migration writes the value from the old settings after the row exists.
  return {before,after:await page.evaluate(()=>{set('better-zen-folders.sticky','folders');return menu('sticky');})};
 },{});
 assert.equal(result.before,'Tabs and Folders');
 assert.deepEqual({value:result.after.value,label:result.after.label},{value:'folders',label:'Folders Only'});
});

test('number boxes validate the two size fields and leave the dropdown rows alone',{skip},async()=>{
 const result=await settingsPage(page=>page.evaluate(()=>{
  const input=document.querySelector('#better-zen-folders-folder-name-size input');
  const writes=[];input.addEventListener('change',()=>writes.push(input.value));
  const initial={type:input.type,step:input.step,value:input.value,min:input.min,max:input.max};
  for(const value of ['14.5','0','-1','14px','16','30']){input.value=value;input.dispatchEvent(new Event('change',{bubbles:true,cancelable:true}));}
  const dropdownInputs=document.querySelectorAll('menulist input').length;
  stopNumbers();stopRows();
  return {initial,writes,type:input.type,dropdownInputs,custom:document.querySelectorAll('menuitem').length};
 }),{'better-zen-folders.rename-on-double-click':'450'});
 assert.deepEqual(result.initial,{type:'number',step:'any',value:'14',min:'10',max:'24'});
 // 0.3.37: numbers outside 10 to 24 are brought inside; text is still refused.
 assert.deepEqual(result.writes,['14.5','10','10','16','24']);
 assert.equal(result.type,'text');assert.equal(result.dropdownInputs,0);
 // Cleanup removes the added custom choice.
 const choices=rows.filter(r=>r.type==='dropdown').reduce((n,r)=>n+r.options.length,0);
 assert.equal(result.custom,choices);
});

test('a size saved outside the limits is shown as it is, with a note, until it is changed',{skip},async()=>{
 const result=await settingsPage(page=>page.evaluate(()=>{
  const box=id=>document.querySelector('#better-zen-folders-'+id+' input');
  const note=id=>{const m=document.getElementById('better-zen-folders-'+id+'-validation');return m.hidden?'':m.textContent;};
  const name=box('folder-name-size'),icon=box('menu-icon-size-percent');
  const first={name:name.value,icon:icon.value,nameNote:note('folder-name-size'),iconNote:note('menu-icon-size-percent'),
   invalid:name.getAttribute('aria-invalid'),role:document.getElementById('better-zen-folders-folder-name-size-validation').getAttribute('role')};
  const writes=[];name.addEventListener('change',()=>writes.push(name.value));
  // Escape after typing brings the saved size back, with its note.
  name.value='12';name.dispatchEvent(new Event('input',{bubbles:true}));
  name.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
  const escaped={value:name.value,note:note('folder-name-size')};
  // A new edit outside the limits is brought inside them, and the note goes.
  name.value='28';name.dispatchEvent(new Event('change',{bubbles:true,cancelable:true}));
  const edited={writes,note:note('folder-name-size'),stored:values.get('better-zen-folders.folder-name-size')};
  stopNumbers();stopRows();
  return {first,escaped,edited,left:document.querySelectorAll('[id$="-validation"]').length};
 }),{'better-zen-folders.folder-name-size':'30','better-zen-folders.menu-icon-size-percent':'120'});
 assert.deepEqual(result.first,{name:'30',icon:'120',
  nameNote:'Your saved size, 30 px, is outside 10 to 24 px. It keeps working until you change it.',iconNote:'',invalid:null,role:'status'});
 assert.deepEqual(result.escaped,{value:'30',note:result.first.nameNote});
 // The test page has no Sine handler, so the stored value is only what Sine would save: the box's value.
 assert.deepEqual(result.edited,{writes:['24'],note:'',stored:'30'});
 assert.equal(result.left,0);
});

test('Drag Wait Times offers Custom only while the about:config waits match no preset',{skip},async()=>{
 const plain=await settingsPage(page=>page.evaluate(()=>menu('drag-timing').items),{});
 assert.deepEqual(plain,['Short (0.25 s)','Normal (0.5 s)','Long (1 s)']);
 const tuned=await settingsPage(page=>page.evaluate(()=>{
  const before=menu('drag-timing').items;
  // Set back to the Long numbers in about:config: Custom is the same as Long, so it goes.
  set('better-zen-folders.drag-hover-delay-ms',1000);set('better-zen-folders.drag-destination-delay-ms',600);
  set('better-zen-folders.drag-recollapse-delay-ms',1000);
  return {before,after:menu('drag-timing').items};
 }),{'better-zen-folders.drag-hover-delay-ms':800});
 assert.deepEqual(tuned.before,['Short (0.25 s)','Normal (0.5 s)','Long (1 s)','Custom (Set in about:config)']);
 assert.deepEqual(tuned.after,['Short (0.25 s)','Normal (0.5 s)','Long (1 s)']);
});

test('a rename wait saved in 0.3.33 is offered even if renaming was off there',{skip},async()=>{
 const result=await settingsPage(page=>page.evaluate(()=>menu('rename-on-double-click')),
  {'better-zen-folders.rename-on-double-click':'off','better-zen-folders.folder-title-click-delay-ms':450});
 assert.deepEqual(result,{value:'off',label:'Off',
  items:['Off','On, Short Wait (0.2 s)','On (0.3 s)','On, Long Wait (0.5 s)','On, 0.45 s Wait (Custom)']});
});

test('the custom number in use is shown even when it cannot be remembered',{skip},async()=>{
 const result=await settingsPage(async page=>{
  await page.evaluate(()=>{window.refuseWrites=true;set('better-zen-folders.sticky-removal-delay-seconds','0.75');});
  return page.evaluate(()=>({menu:menu('sticky-removal-delay-seconds'),remembered:values.has('better-zen-folders.custom-choices')}));
 },{});
 assert.equal(result.remembered,false);
 assert.deepEqual({value:result.menu.value,label:result.menu.label},{value:'0.75',label:'0.75 Seconds (Custom)'});
});

test('unload leaves a row alone that another script changed after a refresh',{skip},async()=>{
 const result=await settingsPage(page=>page.evaluate(()=>{
  const row=document.getElementById('better-zen-folders-sticky-marker');
  row.style.display='block';
  // A refresh puts this mod's hiding back; unload then returns the row to 'block'.
  set('better-zen-folders.folder-url-pins','off');
  const refreshed=row.style.display;
  stopRows();
  return {refreshed,after:row.style.display};
 }),{'better-zen-folders.sticky':'off'});
 assert.deepEqual(result,{refreshed:'none',after:'block'});
});

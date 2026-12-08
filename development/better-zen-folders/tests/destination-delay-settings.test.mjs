// Settings-window rows (0.3.35): conditional rows follow their condition from the
// first opening (Sine checks it before the row is on the page), a saved value no
// choice matches gets its own choice, and the number boxes leave dropdowns alone.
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
   const content=document.createElement('div');content.className='sineItemPreferenceDialogContent';document.body.append(content);
   window.stopRows=api.installSettingsRowsUi(window,prefs);
   window.stopNumbers=api.installNumericSettingsUi(window,prefs);
   for(const row of rows){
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
   }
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

test('a saved value none of the choices matches is shown as its own choice, and goes when no longer used',{skip},async()=>{
 const result=await settingsPage(page=>page.evaluate(()=>{
  const first={undo:menu('sticky-removal-delay-seconds'),rename:menu('rename-on-double-click'),drag:menu('drag-timing'),
   unpin:menu('url-unpin-grace-seconds')};
  set('better-zen-folders.sticky-removal-delay-seconds','1');
  return {first,later:menu('sticky-removal-delay-seconds')};
 }),{'better-zen-folders.sticky-removal-delay-seconds':'0.75','better-zen-folders.rename-on-double-click':'450',
   'better-zen-folders.drag-timing':'custom','better-zen-folders.url-unpin-grace-seconds':'1'});
 assert.deepEqual(result.first.undo,{value:'0.75',label:'0.75 Seconds (Custom)',
  items:['No Wait','Half a Second','1 Second','2 Seconds','0.75 Seconds (Custom)']});
 assert.deepEqual(result.first.rename,{value:'450',label:'On, 0.45 s Wait (Custom)',
  items:['Off','On, Short Wait (0.2 s)','On (0.3 s)','On, Long Wait (0.5 s)','On, 0.45 s Wait (Custom)']});
 assert.equal(result.first.drag.label,'Custom (Set in about:config)');
 assert.deepEqual(result.first.unpin,{value:'1',label:'1 Second',items:['No Wait','Half a Second','1 Second','2 Seconds']});
 assert.deepEqual(result.later,{value:'1',label:'1 Second',items:['No Wait','Half a Second','1 Second','2 Seconds']});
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
  const initial={type:input.type,step:input.step,value:input.value};
  for(const value of ['14.5','0','-1','14px','16']){input.value=value;input.dispatchEvent(new Event('change',{bubbles:true,cancelable:true}));}
  const dropdownInputs=document.querySelectorAll('menulist input').length;
  stopNumbers();stopRows();
  return {initial,writes,type:input.type,dropdownInputs,custom:document.querySelectorAll('menuitem').length};
 }),{'better-zen-folders.rename-on-double-click':'450'});
 assert.deepEqual(result.initial,{type:'number',step:'any',value:'14'});
 assert.deepEqual(result.writes,['14.5','16']);
 assert.equal(result.type,'text');assert.equal(result.dropdownInputs,0);
 // Cleanup removes the added custom choice.
 const choices=rows.filter(r=>r.type==='dropdown').reduce((n,r)=>n+r.options.length,0);
 assert.equal(result.custom,choices);
});

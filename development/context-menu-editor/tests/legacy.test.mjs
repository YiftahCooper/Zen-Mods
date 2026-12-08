import test from 'node:test';
import assert from 'node:assert/strict';
import {createState,parseState,serializeState,mergeInventory,updateItem,resetRoot,validateState} from '../src/model.mjs';
import {createMenuController} from '../src/controller.mjs';
import {makeDOM} from './dom.mjs';

let api;
try{api=await import('../src/legacy.mjs');}catch{}
const OWN='extension.context-menu-editor.settings';
function preferences(values={}){
 const data=new Map(Object.entries(values)),writes=[];
 const typed=(key,fallback,type)=>{if(!data.has(key))return fallback;const value=data.get(key);if(typeof value!==type)throw Error('Wrong preference type');return value;};
 return {data,writes,prefHasUserValue:key=>data.has(key),getStringPref:(key,fallback='')=>typed(key,fallback,'string'),getBoolPref:(key,fallback=false)=>typed(key,fallback,'boolean'),getIntPref:(key,fallback=0)=>typed(key,fallback,'number'),setStringPref(key,value){writes.push(key);data.set(key,value);}};
}
function initialize(p){assert.equal(typeof api?.initializeLegacySettings,'function','The one-time legacy importer must exist.');return api.initializeLegacySettings(p);}
const item=(key,kind='command')=>({key,kind,label:key,parentKey:null,available:true});
const wait=()=>new Promise(resolve=>setTimeout(resolve,0));

test('profiles without explicit legacy settings retain normal defaults without a preference write',()=>{
 const p=preferences();initialize(p);assert.equal(p.data.has(OWN),false);assert.deepEqual(p.writes,[]);assert.equal(createState().options.iconPack,'fluent');assert.equal(createState().options.hideUnavailable,false);assert.equal(createState().options.showSeparators,true);assert.equal(createState().options.preferCleanLinks,false);
});

test('import writes only the editor preference and translates supported per-profile choices',()=>{
 const source={'cmi-Switch-Icon-Package':2,'cmi-menuseparator-opacity':'0.6','cmi-Grayscale-Extensions-Icons':true,'cmi-Hide-Inactive-Items-ContentAreaContextMenu':true,'cmi-Hide-Inactive-Items-TabContextMenu':false,'uc.hidecontext.separators':true,'uc.hidecontext.copylink':true,'uc.hidecontext.reloadtab':true,'uc.hidecontext.mutetab':false,'cmi-zenui-text-leftmargin':'12px','unrelated.private.setting':'private'};
 const p=preferences(source);initialize(p);const state=parseState(p.data.get(OWN));
 assert.equal(state.options.iconPack,'zen');assert.equal(state.options.showIcons,true);assert.equal(state.options.separatorOpacity,0.6);assert.equal(state.options.monochromeExtensions,true);assert.equal(state.options.showSeparators,false);assert.equal(state.options.preferCleanLinks,true);
 assert.equal(state.options.iconGap,8,'Legacy offsets must not be guessed as the new icon gap');assert.equal(state.options.hideUnavailable,false,'Keep the public global default');assert.equal(state.roots.contentAreaContextMenu.hideUnavailable,true);assert.equal(state.roots.tabContextMenu.hideUnavailable,false);assert.equal(state.roots.placesContext,undefined);
 assert.ok(state.roots.tabContextMenu.legacyHiddenIds.includes('context_reloadTab'));assert.equal(state.roots.tabContextMenu.legacyHiddenIds.includes('context_toggleMuteTab'),false);
 assert.deepEqual(p.writes,[OWN]);for(const [key,value]of Object.entries(source))assert.equal(p.data.get(key),value);assert.doesNotMatch(p.data.get(OWN),/private|cmi-zenui-text-leftmargin/);
});

test('existing editor data, including empty normalized settings and corrupt data, is never replaced',()=>{
 for(const saved of [serializeState(createState()),'{broken','user data']){
  const p=preferences({[OWN]:saved,'uc.hidecontext.reloadtab':true});initialize(p);assert.equal(p.data.get(OWN),saved);assert.deepEqual(p.writes,[]);
 }
 const p=preferences({[OWN]:42,'uc.hidecontext.reloadtab':true});initialize(p);assert.equal(p.data.get(OWN),42);assert.deepEqual(p.writes,[]);
});

test('later editor choices survive reinitialization after legacy preferences change or disappear',()=>{
 const p=preferences({'cmi-Switch-Icon-Package':2,'uc.hidecontext.reloadtab':true});initialize(p);
 let state=mergeInventory(parseState(p.data.get(OWN)),'tabContextMenu',[item('context_reloadTab')]);state=updateItem(state,'tabContextMenu','context_reloadTab',{hidden:false,name:'My reload'});state.options.iconPack='fluent';p.setStringPref(OWN,serializeState(state));
 const saved=p.data.get(OWN),writes=p.writes.length;p.data.set('cmi-Switch-Icon-Package',0);p.data.delete('uc.hidecontext.reloadtab');initialize(p);assert.equal(p.data.get(OWN),saved);assert.equal(p.writes.length,writes);
});

test('an editor save made while legacy values are being read wins the import race',()=>{
 const p=preferences({'uc.hidecontext.reloadtab':true}),get=p.getBoolPref;const chosen=createState();chosen.options.iconSize=24;const raw=serializeState(chosen);
 p.getBoolPref=(...args)=>{p.data.set(OWN,raw);return get(...args);};initialize(p);assert.equal(p.data.get(OWN),raw);assert.deepEqual(p.writes,[]);
});

test('late imported commands receive their real native kind once and explicit reenable stays enabled',()=>{
 const p=preferences({'uc.hidecontext.newcontainer':true});initialize(p);const initial=parseState(p.data.get(OWN));
 let state=mergeInventory(initial,'contentAreaContextMenu',[item('ordinary')]);assert.ok(state.roots.contentAreaContextMenu.legacyHiddenIds.includes('context-openlinkinusercontext-menu'));
 state=mergeInventory(state,'contentAreaContextMenu',[item('ordinary'),item('context-openlinkinusercontext-menu','native-menu')]);const root=state.roots.contentAreaContextMenu;
 assert.equal(root.records['context-openlinkinusercontext-menu'].hidden,true);assert.equal(root.records['context-openlinkinusercontext-menu'].kind,'native-menu');assert.equal(root.legacyHiddenIds?.includes('context-openlinkinusercontext-menu')??false,false);
 state=updateItem(state,'contentAreaContextMenu','context-openlinkinusercontext-menu',{hidden:false});state=mergeInventory(parseState(serializeState(state)),'contentAreaContextMenu',[item('ordinary'),item('context-openlinkinusercontext-menu','native-menu')]);assert.equal(state.roots.contentAreaContextMenu.records['context-openlinkinusercontext-menu'].hidden,false);
});

test('resetting an imported menu drops its pending legacy choices',()=>{
 const p=preferences({'uc.hidecontext.reloadtab':true});initialize(p);let state=resetRoot(parseState(p.data.get(OWN)),'tabContextMenu');state=mergeInventory(state,'tabContextMenu',[item('context_reloadTab')]);assert.equal(state.roots.tabContextMenu.records.context_reloadTab.hidden,false);
});

test('navigation hiding imports individual flattened buttons and keeps unrelated commands visible',()=>{
 const p=preferences({'uc.hidecontext.navigation':true});initialize(p);const state=mergeInventory(parseState(p.data.get(OWN)),'contentAreaContextMenu',['context-back','context-forward','context-reload','context-stop','context-bookmarkpage','context-copylink'].map(key=>item(key)));
 for(const id of ['context-back','context-forward','context-reload','context-stop','context-bookmarkpage'])assert.equal(state.roots.contentAreaContextMenu.records[id].hidden,true,id);assert.equal(state.roots.contentAreaContextMenu.records['context-copylink'].hidden,false);
});

test('invalid old values cannot create invalid appearance or import arbitrary folded selectors',()=>{
 const p=preferences({'cmi-Switch-Icon-Package':9,'cmi-menuseparator-opacity':'0.5;display:none','uc.hidecontext.inspect':'true','cmi-fold_menu_item-enable':true,'cmi-fold-item-IDs':'#context-copy, body { display:none }, context-paste'});initialize(p);const state=parseState(p.data.get(OWN)||'');assert.equal(state.options.iconPack,'fluent');assert.equal(state.options.separatorOpacity,0.5);assert.equal(state.roots.contentAreaContextMenu?.legacyHiddenIds?.includes('context-inspect')??false,false);assert.doesNotMatch(JSON.stringify(state),/body|display:none|#context-copy/);
});

test('icon disable choices and full separator strength import without being lost as falsy values',()=>{
 for(const source of [{'cmi-Switch-Icon-Package':0,'cmi-menuseparator-opacity':'0'},{'cmi-Switch-Icon-Package':2,'uc.hidecontext.icons':true,'cmi-menuseparator-opacity':'1'}]){
  const p=preferences(source);initialize(p);const state=parseState(p.data.get(OWN));assert.equal(state.options.showIcons,false);assert.equal(state.options.separatorOpacity,Number(source['cmi-menuseparator-opacity']));
 }
});

test('legacy pending IDs and per-menu availability values are validated before saving',()=>{
 for(const patch of [{legacyHiddenIds:['context-copy','context-copy']},{legacyHiddenIds:['__proto__']},{legacyHiddenIds:['#context-copy']},{legacyHiddenIds:'context-copy'},{hideUnavailable:'true'}]){
  const state=createState();state.roots.contentAreaContextMenu={children:[],records:{},...patch};assert.throws(()=>validateState(state),/legacy|menu|preference|unavailable/i);
 }
});

test('clean-link preference selects the usable action and restores native nodes on close',async()=>{
 const dom=makeDOM('<menupopup id="contentAreaContextMenu"><menuitem id="context-copylink" label="Copy link"></menuitem><menuitem id="context-stripOnShareLink" label="Copy clean link" disabled="false"></menuitem></menupopup>'),w=dom.window,root=w.document.getElementById('contentAreaContextMenu');
 const state=createState();state.options.preferCleanLinks=true;const ctl=createMenuController(w,{getState:()=>state}),copy=w.document.getElementById('context-copylink'),clean=w.document.getElementById('context-stripOnShareLink');
 const open=async()=>{root.dispatchEvent(new w.Event('popupshowing',{bubbles:true}));await wait();};const close=()=>root.dispatchEvent(new w.Event('popuphiding',{bubbles:true}));
 try{
  await open();assert.equal(copy.getAttribute('hidden'),'true');assert.notEqual(clean.getAttribute('hidden'),'true');close();assert.equal(copy.hasAttribute('hidden'),false);
  clean.setAttribute('disabled','true');await open();assert.notEqual(copy.getAttribute('hidden'),'true');assert.equal(clean.getAttribute('hidden'),'true');close();
  clean.setAttribute('disabled','false');clean.setAttribute('hidden','true');await open();assert.notEqual(copy.getAttribute('hidden'),'true');close();
 }finally{ctl.destroy();dom.window.close();}
});

test('an older save with lines on at 0% removes the lines, not only their colour (Codex review)',async()=>{
 // The slider's rule (separatorPercent): anything that rounds to 0% is hidden.
 for(const [showSeparators,separatorOpacity,expected] of [[true,0,'off'],[true,0.004,'off'],[true,0.005,'on'],[true,0.33,'on'],[false,0.5,'off']]){
  const dom=makeDOM('<menupopup id="tabContextMenu"><menuitem id="context_reloadTab" label="Reload"></menuitem><menuseparator id="sep"></menuseparator></menupopup>'),w=dom.window,root=w.document.getElementById('tabContextMenu');
  const state=createState();Object.assign(state.options,{showSeparators,separatorOpacity});const ctl=createMenuController(w,{getState:()=>state});
  try{root.dispatchEvent(new w.Event('popupshowing',{bubbles:true}));await wait();assert.equal(root.getAttribute('data-cme-separators'),expected,`${showSeparators} ${separatorOpacity}`);
   if(expected==='on')assert.equal(root.style.getPropertyValue('--cme-separator-opacity'),String(separatorOpacity));}
  finally{ctl.destroy();dom.window.close();}
 }
});

test('with Show Icons off, a row whose icon belongs to its mod keeps it; other rows lose theirs (Codex re-check)',async()=>{
 const dom=makeDOM('<menupopup id="tabContextMenu"><menuitem id="context_reloadTab" label="Reload" image="data:image/png;base64,AA=="></menuitem><menuitem id="context_closeTab" label="Close"></menuitem></menupopup>'),w=dom.window,root=w.document.getElementById('tabContextMenu');
 const state=createState();state.options.showIcons=false;state.roots.tabContextMenu={children:[],records:{context_reloadTab:{iconOwner:true}}};
 const ctl=createMenuController(w,{getState:()=>state});
 try{root.dispatchEvent(new w.Event('popupshowing',{bubbles:true}));await wait();
  const reload=w.document.getElementById('context_reloadTab'),close=w.document.getElementById('context_closeTab');
  assert.equal(reload.getAttribute('data-cme-icons'),'owner');assert.equal(reload.getAttribute('image'),'data:image/png;base64,AA==','the mod\'s icon stays');
  assert.equal(close.getAttribute('data-cme-icons'),'off');assert.equal(close.querySelector('.cme-decoration'),null);}
 finally{ctl.destroy();dom.window.close();}
});

test('controller honors late legacy records, per-menu disabled rows and reversible separator presentation',async()=>{
 const dom=makeDOM('<menupopup id="tabContextMenu"><menuitem id="context_reloadTab" label="Reload"></menuitem><menuseparator id="sep"></menuseparator><menuitem id="ordinary" label="Disabled" disabled="true"></menuitem></menupopup>'),w=dom.window,root=w.document.getElementById('tabContextMenu');
 const state=createState();state.options.showSeparators=false;state.roots.tabContextMenu={children:[],records:{},legacyHiddenIds:['context_reloadTab'],hideUnavailable:true};const ctl=createMenuController(w,{getState:()=>state});
 try{root.dispatchEvent(new w.Event('popupshowing',{bubbles:true}));await wait();assert.equal(w.document.getElementById('context_reloadTab').getAttribute('hidden'),'true');assert.equal(w.document.getElementById('ordinary').getAttribute('hidden'),'true');assert.equal(root.getAttribute('data-cme-separators'),'off');root.dispatchEvent(new w.Event('popuphiding',{bubbles:true}));assert.equal(root.hasAttribute('data-cme-separators'),false);assert.equal(w.document.getElementById('ordinary').hasAttribute('hidden'),false);assert.ok(state.roots.tabContextMenu.legacyHiddenIds.includes('context_reloadTab'),'Native presentation must not silently write durable state');}
 finally{ctl.destroy();dom.window.close();}
});

test('clean-link preference keeps ordinary copy accessible when a saved ancestor is hidden or removed',async()=>{
 for(const flags of [{hidden:true},{removed:true},{}]){
  const dom=makeDOM('<menupopup id="contentAreaContextMenu"><menuitem id="context-copylink" label="Copy link"></menuitem><menuitem id="context-stripOnShareLink" label="Copy clean link"></menuitem></menupopup>'),w=dom.window,root=w.document.getElementById('contentAreaContextMenu');
  const state=createState();state.options.preferCleanLinks=true;
  state.roots.contentAreaContextMenu={children:['context-copylink','custom-outer'],records:{'context-copylink':{kind:'command'},'context-stripOnShareLink':{kind:'command'},'custom-outer':{kind:'submenu',name:'Outer',children:['custom-inner'],...flags},'custom-inner':{kind:'submenu',name:'Inner',children:['context-stripOnShareLink']}}};
  for(const record of Object.values(state.roots.contentAreaContextMenu.records))Object.assign(record,{hidden:false,removed:false,showIcon:true,...record});
  validateState(state);const ctl=createMenuController(w,{getState:()=>state});
  try{root.dispatchEvent(new w.Event('popupshowing',{bubbles:true}));await wait();assert.equal(w.document.getElementById('context-copylink').getAttribute('hidden')==='true',!flags.hidden&&!flags.removed,JSON.stringify(flags));}
  finally{ctl.destroy();dom.window.close();}
 }
});

// 0.2.14 removed Icon Alignment. A saved value is cleared once from the saved
// settings; nothing else in them changes.
function clear(p){assert.equal(typeof api?.clearRetiredOptions,'function','The one-time cleaner must exist.');return api.clearRetiredOptions(p);}
test('a saved Icon Alignment is cleared once and every other saved byte stays as it was',()=>{
 for(const alignment of ['left','right','center']){
  const state=createState();state.options.iconSize=20;state.options.hoverShade=false;
  const withRow=mergeInventory(state,'contentAreaContextMenu',[item('copy')]);
  const clean=JSON.stringify(withRow);
  const value=JSON.parse(clean);value.options.iconAlignment=alignment;
  // The key sits where older versions wrote it, between iconSize and iconGap.
  const options={};for(const [key,v]of Object.entries(value.options)){if(key==='iconAlignment')continue;options[key]=v;if(key==='iconSize')options.iconAlignment=alignment;}
  value.options=options;const saved=JSON.stringify(value);
  assert.match(saved,new RegExp(`"iconAlignment":"${alignment}"`));
  const p=preferences({[OWN]:saved});
  assert.deepEqual(clear(p),{cleared:true,keys:['iconAlignment']});
  assert.equal(p.data.get(OWN),clean,'Only the retired key is removed');
  assert.deepEqual(p.writes,[OWN]);
  assert.deepEqual(clear(p),{cleared:false,reason:'none'},'A second start writes nothing');
  assert.deepEqual(p.writes,[OWN]);
  const parsed=parseState(p.data.get(OWN));assert.equal(parsed.options.iconSize,20);assert.equal(parsed.options.hoverShade,false);
 }
});
test('the cleaner leaves empty, current, corrupt and otherwise invalid settings untouched',()=>{
 const invalid=createState();invalid.options.iconAlignment='left';invalid.options.iconSize=99;
 for(const saved of [undefined,serializeState(createState()),'{broken','user data','{"version":1,"options":[],"roots":{}}',JSON.stringify(invalid)]){
  const p=preferences(saved===undefined?{}:{[OWN]:saved});const result=clear(p);
  assert.equal(result.cleared,false,String(saved));assert.equal(p.data.get(OWN),saved);assert.deepEqual(p.writes,[]);
 }
 const p=preferences({[OWN]:42});assert.equal(clear(p).cleared,false);assert.equal(p.data.get(OWN),42);assert.deepEqual(p.writes,[]);
});
test('the cleaner does not overwrite settings that changed while it ran',()=>{
 const state=createState();state.options.iconAlignment='right';const saved=JSON.stringify(state);
 const p=preferences({[OWN]:saved});let reads=0;const get=p.getStringPref;
 p.getStringPref=(key,fallback)=>{const value=get(key,fallback);if(key===OWN&&++reads===2){p.data.set(OWN,'{"other":"window"}');return '{"other":"window"}';}return value;};
 assert.deepEqual(clear(p),{cleared:false,reason:'changed'});assert.equal(p.data.get(OWN),'{"other":"window"}');assert.deepEqual(p.writes,[]);
});

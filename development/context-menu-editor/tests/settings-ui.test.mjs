import test from 'node:test';
import assert from 'node:assert/strict';
import {makeDOM} from './dom.mjs';
import {createState, mergeInventory, serializeState, addSubmenu, moveItem} from '../src/model.mjs';
import {createSettingsUI} from '../src/settings-ui.mjs';
import {createIconService} from '../src/icons.mjs';
import {createMenuController} from '../src/controller.mjs';

const items = [
  {key:'copy',nativeId:'context-copy',kind:'command',label:'Copy',parentKey:null,available:true},
  {key:'paste',kind:'command',label:'Paste',parentKey:null,available:true},
  {key:'owner',kind:'native-menu',label:'Owner menu',parentKey:null,available:true},
  {key:'child',kind:'command',label:'Copy selection',parentKey:'owner',boundary:'owner',available:true},
];
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAJklEQVRYR+3OMQEAAAgDINc/9K3hHFQgE1nSgwYNGjRo0KBBgwYNGjToHwuIEwE/kMkAAAAASUVORK5CYII=';
function fixture({initial, imports={}, realIcons=false}={}) {
  const dom=makeDOM(); let state=initial || createState(), raw=serializeState(state), saves=0;
  const listeners=new Set(), inventoryListeners=new Set();
  const store={
    read:()=>({state,raw,error:null}),
    save(next,expected){if(expected!==raw)throw Error('Settings changed in another window.'); state=next;raw=serializeState(next);saves++;for(const fn of listeners)fn();},
    subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);}, undo(){}, resetInvalid(){},
  };
  let liveInventory=[{id:'content',label:'Page menu',items}];
  const registry={getInventory:()=>liveInventory,subscribe(fn){inventoryListeners.add(fn);return()=>inventoryListeners.delete(fn);}};
  const icons={...(realIcons?createIconService(dom.window):{catalog:()=>[{pack:'fluent',id:'copy',label:'Copy artwork',src:PNG,tags:['copy']}],resolve:()=>({type:'text',text:'◇'}),importURL:async()=>({kind:'image',data:PNG}),importFile:async()=>({kind:'image',data:PNG}),importPaste:async()=>({kind:'text',text:'★'})}),...imports};
  const ui=createSettingsUI(dom.window,{store,registry,icons});dom.window.document.body.append(ui.element);
  const el=ui.element;
  return {dom,ui,el,store,icons,get state(){return state;},get saves(){return saves;},listeners,inventoryListeners,
    notifyInventory(next=liveInventory){liveInventory=next;for(const fn of inventoryListeners)fn(next);},
    external(next,notify=true){state=next;raw=serializeState(next);if(notify)for(const fn of listeners)fn();}};
}
// An empty preview: no picture and no glyph, only the words "No icon".
function noIcon(box){return !box.querySelector('img,.cme-symbol')&&box.textContent==='No icon'&&box.hasAttribute('data-icon-hidden');}
function row(f,key){return f.el.querySelector(`[data-cme-key="${key}"]`);}
function action(f,key,name){
  let control=row(f,key).querySelector(`[data-action="${name}"]`);if(control)return control;
  if(name==='name'){row(f,key).querySelector('[data-action="label"]').click();return row(f,key).querySelector('[data-action="name"]');}
  let popup=f.el.querySelector(`[data-cme-popover="actions"]`);
  if(popup?.dataset.popoverKey!==key||!popup?.querySelector(`[data-action="${name}"]`)){row(f,key).querySelector('[data-action="more"]').click();popup=f.el.querySelector('[data-cme-popover="actions"]');}
  if(['move-to','move-parent'].includes(name)){popup.querySelector('[data-action="move"]').click();popup=f.el.querySelector('[data-cme-popover="move"]');}
  return popup.querySelector(`[data-action="${name}"]`);
}
function addButton(f,kind){if(!f.el.querySelector('[data-cme-popover="add"]'))f.el.querySelector('[data-cme-toolbar="add"]').click();return f.el.querySelector(`[data-cme-add="${kind}"]`);}
function menuOption(f,name){if(!f.el.querySelector('[data-cme-popover="options"]'))f.el.querySelector('[data-cme-toolbar="options"]').click();return [...f.el.querySelectorAll('button')].find(b=>b.textContent===name);}
function fire(f,el,type='change'){el.dispatchEvent(new f.dom.window.Event(type,{bubbles:true,cancelable:true}));}
function key(f,el,value){el.dispatchEvent(new f.dom.window.KeyboardEvent('keydown',{key:value,bubbles:true}));}
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
function transfer(){const data=new Map();return {setData:(k,v)=>data.set(k,v),getData:k=>data.get(k)||'',effectAllowed:'',dropEffect:''};}
function drag(f,target,type,data,extra={}){const e=new f.dom.window.Event(type,{bubbles:true,cancelable:true});Object.defineProperty(e,'dataTransfer',{value:data});Object.assign(e,extra);target.dispatchEvent(e);return e;}

test('opening shows a compact menu without permanent name fields or action panels and does not save',()=>{
  const f=fixture();assert.equal(f.saves,0);assert.equal(f.state.roots.content,undefined);
  assert.equal(f.el.querySelectorAll('[data-cme-tree]').length,1);assert.ok(row(f,'copy'));
  assert.equal(row(f,'copy').querySelector('input[type="text"]'),null);
  assert.equal(row(f,'copy').querySelector('[data-action="remove"]'),null);
  assert.equal(f.el.querySelector('[data-cme-popover]'),null);
  row(f,'copy').querySelector('[data-action="label"]').click();
  const name=row(f,'copy').querySelector('[data-action="name"]');name.value='My copy';key(f,name,'Enter');
  assert.equal(f.state.roots.content.records.copy.name,'My copy');
  assert.equal(row(f,'copy').querySelector('input[type="text"]'),null);
  f.ui.destroy();assert.equal(f.listeners.size,0);assert.equal(f.inventoryListeners.size,0);
});

test('ticking a row keeps the list where it was and does not scroll the row to the middle',()=>{
  const f=fixture(),w=f.dom.window,focused=[];
  // jsdom has no layout: give the list a scroll position and record focus options.
  Object.defineProperty(w.HTMLElement.prototype,'scrollTop',{configurable:true,get(){return this._scrollTop||0;},set(value){this._scrollTop=value;}});
  const focus=w.HTMLElement.prototype.focus;w.HTMLElement.prototype.focus=function(options){focused.push({focus:this.dataset.focus,options});return focus.call(this,options);};
  f.el.querySelector('[data-cme-tree]').scrollTop=137;
  const box=row(f,'paste').querySelector('[data-action="enabled"]');box.focus();box.click();
  assert.equal(f.state.roots.content.records.paste.hidden,true);
  assert.equal(f.el.querySelector('[data-cme-tree]').scrollTop,137,'the redrawn list keeps its scroll position');
  assert.deepEqual(focused.at(-1),{focus:'paste:enabled',options:{preventScroll:true}});
  f.el.querySelector('[data-cme-menu]').dispatchEvent(new w.Event('change'));
  assert.equal(f.el.querySelector('[data-cme-tree]').scrollTop,137,'same menu chosen again keeps it too');
  f.ui.destroy();f.dom.window.close();
});
test('a redraw restores the scroll position only after collapsed submenu rows are hidden',()=>{
  // Rows inside collapsed submenus are drawn, then hidden. 0.2.5 restored the
  // position while they still took up room above, and the list slid when
  // they were hidden: rows below a collapsed submenu jumped (0.2.6).
  const f=fixture(),w=f.dom.window,writes=[];
  Object.defineProperty(w.HTMLElement.prototype,'scrollTop',{configurable:true,get(){return this._scrollTop||0;},
    set(value){this._scrollTop=value;if(this.matches('[data-cme-tree]'))writes.push({value,childHidden:row(f,'child')?.hidden});}});
  f.el.querySelector('[data-cme-tree]').scrollTop=137;writes.length=0;
  assert.equal(row(f,'child').hidden,true,'the owner submenu starts collapsed');
  row(f,'paste').querySelector('[data-action="enabled"]').click();
  assert.ok(writes.length);assert.deepEqual(writes.at(-1),{value:137,childHidden:true});
  assert.ok(writes.every(write=>write.childHidden),'no write while collapsed rows still take up room');
  f.ui.destroy();f.dom.window.close();
});
test('dragging over an insertion line near the list edge keeps autoscrolling',async()=>{
 const f=fixture(),tree=f.el.querySelector('[data-cme-tree]'),data=transfer();
 tree.getBoundingClientRect=()=>({top:100,bottom:500});tree.scrollTop=200;
 try{
  drag(f,row(f,'copy').querySelector('[data-action="drag"]'),'dragstart',data);
  drag(f,row(f,'paste').querySelector('[data-drop="before"]'),'dragover',data,{clientY:110});
  await new Promise(resolve=>setTimeout(resolve,140));
  assert.ok(tree.scrollTop<200,'the insertion target must not prevent sustained list scrolling');
  drag(f,row(f,'copy').querySelector('[data-action="drag"]'),'dragend',data);
  const stopped=tree.scrollTop;await new Promise(resolve=>setTimeout(resolve,80));assert.equal(tree.scrollTop,stopped,'scrolling stops when the drag ends');
 }finally{f.ui.destroy();f.dom.window.close();}
});

test('continuous drag movement at the list edge does not postpone scrolling',async()=>{
 const f=fixture(),tree=f.el.querySelector('[data-cme-tree]'),data=transfer();tree.getBoundingClientRect=()=>({top:100,bottom:500});tree.scrollTop=200;
 try{
  drag(f,row(f,'copy').querySelector('[data-action="drag"]'),'dragstart',data);
  for(let index=0;index<20;index++){
   drag(f,row(f,'paste').querySelector('[data-drop="before"]'),'dragover',data,{clientY:110+index%2});
   await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.ok(tree.scrollTop<200,'scrolling must advance while dragover events are still arriving');
 }finally{f.ui.destroy();f.dom.window.close();}
});
test('row actions open on demand, Escape returns focus, and outside clicks cancel an icon draft',()=>{
  const f=fixture(),trigger=row(f,'copy').querySelector('[data-action="more"]');trigger.click();
  let popup=f.el.querySelector('[data-cme-popover]');assert.ok(popup);assert.equal(trigger.getAttribute('aria-expanded'),'true');
  key(f,popup,'Escape');assert.equal(f.el.querySelector('[data-cme-popover]'),null);assert.equal(f.dom.window.document.activeElement,trigger);
  action(f,'copy','icon').click();popup=f.el.querySelector('[data-cme-popover]');assert.ok(popup.querySelector('[data-icon-editor]')||popup.matches('[data-icon-editor]'));
  f.dom.window.document.body.dispatchEvent(new f.dom.window.Event('pointerdown',{bubbles:true}));
  assert.equal(f.el.querySelector('[data-icon-editor]'),null);assert.equal(f.saves,0);f.ui.destroy();
});
test('appearance edits remain open for further changes and every global option is reachable',()=>{
  const f=fixture();f.el.querySelector('[data-cme-toolbar="appearance"]').click();
  for(const option of ['showIcons','iconSize','iconGap','rowSpacing','rounded','separatorOpacity','monochromeExtensions'])assert.ok(f.el.querySelector(`[data-option="${option}"]`),option);
  for(const pack of ['fluent','zen'])assert.ok(f.el.querySelector(`[data-option-choice="${pack}"]`),pack);
  assert.equal(f.el.querySelector('[data-option="iconAlignment"]'),null,'Icon Alignment was removed in 0.2.14');
  assert.doesNotMatch(f.el.querySelector('[data-cme-popover="appearance"]').textContent,/Alignment/);
  assert.equal(f.el.querySelector('[data-option="hoverShade"]'),null,'Hover Shading was removed in 0.2.15');
  assert.doesNotMatch(f.el.querySelector('[data-cme-popover="appearance"]').textContent,/Shading|shade/i);
  let control=f.el.querySelector('[data-option="iconSize"]');control.value='20';fire(f,control);
  assert.equal(f.state.options.iconSize,20);assert.ok(f.el.querySelector('[data-cme-popover="appearance"]'));
  control=f.el.querySelector('[data-option="iconGap"]');control.value='12';fire(f,control);assert.equal(f.state.options.iconGap,12);
  assert.match(f.el.querySelector('.cme-appearance-more').textContent,/For the menus you can edit\. Menus that only get icons/,'Rows and Lines says where it applies');
  f.el.querySelector('.cme-appearance-more').open=true;control=f.el.querySelector('[data-option="rowSpacing"]');control.value='4';fire(f,control);assert.equal(f.el.querySelector('.cme-appearance-more').open,true);
  f.el.querySelector('[data-cme-toolbar="options"]').click();
  assert.equal(f.el.querySelector('[data-cme-toolbar="options"]').textContent,'Menu Options');
  for(const option of ['enabled','hideUnavailable','shiftBypass','preferCleanLinks'])assert.ok(f.el.querySelector(`[data-option="${option}"]`),option);
  assert.ok(f.el.querySelector('[data-cme-undo]'));f.ui.destroy();
});
test('Icon Style draws each pack\'s real icons at the chosen size and saves the pack (round 4)',()=>{
  const f=fixture({realIcons:true});f.el.querySelector('[data-cme-toolbar="appearance"]').click();
  const zen=f.el.querySelector('[data-option-choice="zen"]'),fluent=f.el.querySelector('[data-option-choice="fluent"]');
  assert.equal(fluent.querySelector('input[type="radio"]').checked,true);assert.equal(zen.querySelector('input[type="radio"]').checked,false);
  for(const choice of [zen,fluent]){
    const images=[...choice.querySelectorAll('.cme-style-icons img')];
    assert.equal(images.length,5,'five sample icons');
    assert.ok(images.every(image=>image.getAttribute('src')),'each sample is a real catalogue image');
  }
  assert.notDeepEqual([...zen.querySelectorAll('img')].map(i=>i.getAttribute('src')),[...fluent.querySelectorAll('img')].map(i=>i.getAttribute('src')),'the two packs draw different pictures');
  assert.equal(f.el.querySelector('.cme-style-icons').style.getPropertyValue('--cme-sample-size'),'16px');
  const size=f.el.querySelector('[data-option="iconSize"]');size.value='22';size.dispatchEvent(new f.dom.window.Event('input',{bubbles:true}));
  assert.equal(f.el.querySelector('.cme-style-icons').style.getPropertyValue('--cme-sample-size'),'22px','samples follow the slider while it moves');
  assert.equal(f.el.querySelector('[data-option="iconSize"]').nextElementSibling.textContent,'22 px');
  assert.equal(f.state.options.iconSize,16,'nothing saves until the slider is released');
  f.el.querySelector('[data-option-choice="zen"]').click();
  assert.equal(f.state.options.iconPack,'zen');assert.equal(f.el.querySelector('[data-option-radio="zen"]').checked,true);
  f.ui.destroy();
});
test('Icon Style is a native radio group: one name, one Tab stop, arrow keys move the choice (Codex review)',()=>{
  const f=fixture({realIcons:true});f.el.querySelector('[data-cme-toolbar="appearance"]').click();
  const radios=[...f.el.querySelectorAll('.cme-style-choices input')];
  assert.deepEqual(radios.map(r=>[r.type,r.value]),[['radio','fluent'],['radio','zen']]);
  assert.equal(new Set(radios.map(r=>r.name)).size,1,'one group, so the browser gives it one Tab stop and arrow keys');
  assert.ok(radios.every(r=>r.closest('label[data-option-choice]')===r.parentElement),'each radio sits in its card, so clicking the card picks it');
  assert.ok(radios.every(r=>!r.hasAttribute('tabindex')&&!r.closest('label').hasAttribute('tabindex')),'no extra Tab stops');
  // What an arrow key does in a browser: the next radio becomes checked and fires change.
  radios[1].focus();radios[1].checked=true;radios[1].dispatchEvent(new f.dom.window.Event('change',{bubbles:true}));
  assert.equal(f.state.options.iconPack,'zen');assert.equal(f.saves,1);
  const focused=f.dom.window.document.activeElement;assert.equal(focused?.dataset.optionRadio,'zen','focus stays on the chosen radio after the redraw');
  f.ui.destroy();
});
test('Separator Lines is one control: all the way left hides them, otherwise it sets their strength (round 4)',()=>{
  const f=fixture();f.el.querySelector('[data-cme-toolbar="appearance"]').click();
  let slider=f.el.querySelector('[data-option="separatorOpacity"]');
  assert.equal(slider.value,'50');assert.equal(slider.nextElementSibling.textContent,'50%');
  slider.value='0';fire(f,slider);
  assert.equal(f.state.options.showSeparators,false);assert.equal(f.state.options.separatorOpacity,0.5,'the strength is kept for later');
  slider=f.el.querySelector('[data-option="separatorOpacity"]');assert.equal(slider.value,'0');assert.equal(slider.nextElementSibling.textContent,'Hidden');
  slider.value='35';fire(f,slider);
  assert.equal(f.state.options.showSeparators,true);assert.equal(f.state.options.separatorOpacity,0.35);
  assert.equal(f.el.querySelector('[data-option="separatorOpacity"]').step,'1','every whole percent is a position, so older values such as 33% are not rounded');
  f.ui.destroy();
  // Saved settings from 0.2.12 with separators switched off show as Hidden.
  const g=fixture({initial:{...createState(),options:{...createState().options,showSeparators:false,separatorOpacity:0.8}}});
  g.el.querySelector('[data-cme-toolbar="appearance"]').click();
  assert.equal(g.el.querySelector('[data-option="separatorOpacity"]').value,'0');g.ui.destroy();
  // Older saves: lines on at 0% read as Hidden; lines at 33% keep 33%.
  for(const [opacity,value,text] of [[0,'0','Hidden'],[0.004,'0','Hidden'],[0.005,'1','1%'],[0.33,'33','33%']]){
    const h=fixture({initial:{...createState(),options:{...createState().options,showSeparators:true,separatorOpacity:opacity}}});
    h.el.querySelector('[data-cme-toolbar="appearance"]').click();const legacy=h.el.querySelector('[data-option="separatorOpacity"]');
    assert.equal(legacy.value,value);assert.equal(legacy.nextElementSibling.textContent,text);assert.equal(h.saves,0,'opening does not rewrite the save');h.ui.destroy();
  }
});
test('an explicit global icon change reclaims previously yielded icons',()=>{
 let state=mergeInventory(createState(),'content',items);state.roots.content.records.copy.iconOwner=true;const f=fixture({initial:state});
 f.el.querySelector('[data-cme-toolbar="appearance"]').click();const input=f.el.querySelector('[data-option="showIcons"]');input.checked=false;fire(f,input);
 assert.equal(f.state.options.showIcons,false);assert.equal(f.state.roots.content.records.copy.iconOwner,undefined);f.ui.destroy();
});
test('item details receives focus and moving to a collapsed submenu reveals the moved row',()=>{
 let s=mergeInventory(createState(),'content',items);s=addSubmenu(s,'content','Tools',null,1,'custom-tools');const f=fixture({initial:s});
 action(f,'copy','details').click();assert.equal(f.dom.window.document.activeElement,f.el.querySelector('[data-cme-popover="details"] .cme-close'));
 key(f,f.dom.window.document.activeElement,'Escape');const destination=action(f,'copy','move-to');destination.value='custom-tools';fire(f,destination);
 assert.equal(row(f,'copy').hidden,false);assert.equal(f.dom.window.document.activeElement,row(f,'copy').querySelector('[data-action="label"]'));f.ui.destroy();
});
test('deferred discovery cannot close a replacement panel or a newly started rename',async()=>{
 const f=fixture();action(f,'copy','icon').click();f.notifyInventory([{id:'content',label:'Page menu',items:[...items,{key:'fresh',kind:'command',label:'Fresh',parentKey:null}]}]);
 f.el.querySelector('[data-cme-toolbar="appearance"]').click();await tick();assert.ok(f.el.querySelector('[data-cme-popover="appearance"]'));
 f.el.querySelector('[data-cme-popover] .cme-close').click();await tick();assert.ok(row(f,'fresh'));
 action(f,'copy','icon').click();f.notifyInventory([{id:'content',label:'Page menu',items:[...items,{key:'later',kind:'command',label:'Later',parentKey:null}]}]);
 row(f,'copy').querySelector('[data-action="label"]').click();const input=row(f,'copy').querySelector('[data-action="name"]');await tick();assert.equal(row(f,'copy').querySelector('[data-action="name"]'),input);
 input.value='Edited';key(f,input,'Enter');assert.equal(f.state.roots.content.records.copy.name,'Edited');assert.ok(row(f,'later'));f.ui.destroy();
});
test('icon tabs reveal one method at a time and resetting artwork does not change a renamed item',()=>{
  const f=fixture();let name=action(f,'copy','name');name.value='My copy';key(f,name,'Enter');action(f,'copy','icon').click();
  const panel=id=>f.el.querySelector(`[data-icon-panel="${id}"]`);
  assert.equal(panel('built-in').hidden,false);assert.equal(panel('image').hidden,true);assert.equal(panel('symbol').hidden,true);
  f.el.querySelector('[data-icon-tab="symbol"]').click();assert.equal(panel('symbol').hidden,false);assert.equal(panel('built-in').hidden,true);
  const text=f.el.querySelector('[data-icon-text]');text.value='★';fire(f,text,'input');f.el.querySelector('[data-icon-action="save"]').click();
  action(f,'copy','icon').click();f.el.querySelector('[data-icon-action="automatic"]').click();f.el.querySelector('[data-icon-action="save"]').click();
  assert.equal(f.state.roots.content.records.copy.name,'My copy');assert.equal(f.state.roots.content.records.copy.icon,undefined);f.ui.destroy();
});
test('0.2.11: one Automatic button picks the suggested icon and shows it; the gallery marks the chosen icon',()=>{
  const f=fixture({realIcons:true});action(f,'copy','icon').click();
  assert.equal(f.el.querySelector('[data-icon-action="reset"]'),null,'Reset icon merged into Automatic');
  const chosen=()=>[...f.el.querySelectorAll('[data-icon-asset][aria-pressed="true"]')].map(tile=>`${tile.dataset.iconPack}:${tile.dataset.iconAsset}`);
  assert.equal(chosen().length,1,'the suggested icon is marked while Automatic is selected');
  const tiles=[...f.el.querySelectorAll('[data-icon-asset]')],other=tiles.find(tile=>!tile.classList.contains('cme-chosen'));
  other.click();assert.deepEqual(chosen(),[`${other.dataset.iconPack}:${other.dataset.iconAsset}`]);assert.ok(other.classList.contains('cme-chosen'));
  f.el.querySelector('[data-icon-show]').checked=false;fire(f,f.el.querySelector('[data-icon-show]'),'change');
  f.el.querySelector('[data-icon-action="save"]').click();assert.equal(f.state.roots.content.records.copy.showIcon,false);
  action(f,'copy','icon').click();assert.deepEqual(chosen(),[`${other.dataset.iconPack}:${other.dataset.iconAsset}`],'a saved icon is marked when the editor opens again');
  f.el.querySelector('[data-icon-action="automatic"]').click();assert.equal(f.el.querySelector('[data-icon-show]').checked,true);
  f.el.querySelector('[data-icon-action="save"]').click();
  assert.equal(f.state.roots.content?.records.copy.icon,undefined);assert.notEqual(f.state.roots.content?.records.copy.showIcon,false);f.ui.destroy();
});
test('the icon preview is the row as the menu draws it: Icon Size, and empty when hidden (Codex review)',()=>{
  const initial=createState();initial.options.iconSize=22;
  const f=fixture({initial,realIcons:true});action(f,'copy','icon').click();
  const preview=()=>f.el.querySelector('.cme-icon-preview');
  assert.equal(preview().style.getPropertyValue('--cme-icon-size'),'22px','the picture is drawn at the chosen Icon Size, not a fixed 28 px');
  assert.ok(preview().querySelector('img'),'the suggested icon shows');
  const show=f.el.querySelector('[data-icon-show]');show.checked=false;fire(f,show,'change');
  assert.ok(noIcon(preview()),'unticking Show This Icon empties the preview at once');assert.ok(preview().hasAttribute('data-icon-hidden'));
  assert.equal(f.saves,0,'nothing saves until Save Icon');
  show.checked=true;fire(f,show,'change');assert.ok(preview().querySelector('img'),'ticking it again brings the icon back');
  const text=f.el.querySelector('[data-icon-text]');text.value='★';fire(f,text,'input');
  assert.equal(preview().querySelector('.cme-symbol')?.dataset.cmeSymbolSize,'22','a symbol is drawn at the Icon Size too');
  f.ui.destroy();
  const off=createState();off.options.showIcons=false;
  const g=fixture({initial:off,realIcons:true});action(g,'copy','icon').click();
  assert.ok(noIcon(g.el.querySelector('.cme-icon-preview')),'with Show Icons off the menu has no icon, and neither does the preview');
  assert.match(g.el.querySelector('[data-icon-editor]').textContent,/Icons are off in Appearance/);g.ui.destroy();
});
test('with Show Icons off, the preview still shows an icon its mod controls, as the menu does (Codex re-check)',()=>{
  const rows=[{key:'owned',kind:'command',label:'Reload Tab',nativeId:'context_reloadTab',iconURL:PNG,parentKey:null,available:true},
    {key:'plain',kind:'command',label:'Close Tab',nativeId:'context_closeTab',parentKey:null,available:true}];
  const initial=mergeInventory(createState(),'content',rows);initial.options.showIcons=false;initial.roots.content.records.owned.iconOwner=true;
  const f=fixture({initial,realIcons:true});f.notifyInventory([{id:'content',label:'Page menu',items:rows}]);
  const preview=()=>f.el.querySelector('.cme-icon-preview');
  action(f,'owned','icon').click();
  assert.equal(preview().querySelector('img')?.getAttribute('src'),PNG,'the mod\'s own icon, which the menu keeps');
  assert.equal(preview().hasAttribute('data-icon-hidden'),false);
  const show=f.el.querySelector('[data-icon-show]');show.checked=false;fire(f,show,'change');
  assert.ok(noIcon(preview()),'unticking Show This Icon ends the mod\'s control, and Show Icons is off');
  show.checked=true;fire(f,show,'change');assert.ok(preview().querySelector('img'));
  f.el.querySelector('[data-icon-tab="symbol"]').click();const text=f.el.querySelector('[data-icon-text]');text.value='★';fire(f,text,'input');
  assert.ok(noIcon(preview()),'a choice of your own follows Show Icons, which is off');
  f.el.querySelector('[data-icon-action="cancel"]').click();
  action(f,'plain','icon').click();assert.ok(noIcon(preview()),'a row the mod does not own has no icon while Show Icons is off');
  f.ui.destroy();
});
test('0.2.11: the gallery mark and the preview agree, for shared artwork and for a mod-owned icon',()=>{
  const rows=[{key:'context_closeTab',kind:'command',label:'Close Tab',nativeId:'context_closeTab',parentKey:null,available:true},
    {key:'owned',kind:'command',label:'Reload Tab',nativeId:'context_reloadTab',iconURL:PNG,parentKey:null,available:true}];
  let initial=mergeInventory(createState(),'content',rows);initial.options.iconPack='zen';initial.roots.content.records.owned.iconOwner=true;
  const f=fixture({initial,realIcons:true});f.notifyInventory([{id:'content',label:'Page menu',items:rows}]);
  const chosen=()=>[...f.el.querySelectorAll('[data-icon-asset][aria-pressed="true"]')].map(tile=>`${tile.dataset.iconPack}:${tile.dataset.iconAsset}`);
  const previewSrc=()=>f.el.querySelector('.cme-icon-preview img')?.getAttribute('src');
  action(f,'context_closeTab','icon').click();
  assert.deepEqual(chosen(),['zen:close'],'ZenUI Close Tab is "close", not another entry with the same artwork');
  f.el.querySelector('[data-icon-action="cancel"]').click();
  action(f,'owned','icon').click();
  assert.deepEqual(chosen(),[],'a mod-owned icon is not a gallery icon');assert.equal(previewSrc(),PNG,'the preview shows the mod\'s artwork');
  f.el.querySelector('[data-icon-action="automatic"]').click();
  const [mark]=chosen();assert.equal(mark,'zen:reload','Automatic marks the suggested icon');
  const tile=f.el.querySelector(`[data-icon-pack="${mark.split(':')[0]}"][data-icon-asset="${mark.split(':')[1]}"] img`);
  assert.equal(previewSrc(),tile.getAttribute('src'),'the preview shows the marked icon');
  f.ui.destroy();
});
test('b22: a save does not rewrite a menu saved by 0.2.10 that the action did not touch',()=>{
  const initial=mergeInventory(createState(),'content',items.filter(item=>item.key!=='paste'));const before=JSON.stringify(initial.roots.content);
  const f=fixture({initial});
  f.el.querySelector('[data-cme-toolbar="appearance"]').click();const input=f.el.querySelector('[data-option="showIcons"]');input.checked=false;fire(f,input);
  assert.equal(f.state.options.showIcons,false);assert.equal(JSON.stringify(f.state.roots.content),before,'the newly seen Paste row is not appended to the saved order');
  f.ui.destroy();
});
test('b22: a save keeps only the menus the user changed; an unedited menu follows the browser',()=>{
  const f=fixture();
  f.notifyInventory([{id:'content',label:'Page menu',items},{id:'tabs',label:'Tab menu',items:[{key:'reload',kind:'command',label:'Reload',parentKey:null,available:true},{key:'close',kind:'command',label:'Close',parentKey:null,available:true}]}]);
  action(f,'copy','remove').click();
  assert.equal(f.state.roots.content.records.copy.removed,true);assert.equal(f.state.roots.tabs,undefined,'the untouched tab menu is not saved');
  f.el.querySelector('[data-cme-toolbar="appearance"]').click();const input=f.el.querySelector('[data-option="showIcons"]');input.checked=false;fire(f,input);
  assert.equal(f.state.options.showIcons,false);assert.equal(f.state.roots.content.records.copy.removed,true,'an option change keeps the edited menu');assert.equal(f.state.roots.tabs,undefined);
  f.ui.destroy();
});
test('commands and foreign submenus show source names and find can match a source without hiding rows',()=>{
 const f=fixture();
 const source={kind:'mod',id:'unfamiliar',name:'Unfamiliar Tools',via:'handler'};
 f.notifyInventory([{id:'content',label:'Page menu',items:items.map(item=>({...item,source:item.key==='owner'||item.key==='child'?source:{kind:'unknown',name:'Source unknown'}}))}]);
 assert.equal(row(f,'owner').querySelector('[data-cme-source]').textContent,'Unfamiliar Tools');
 assert.equal(row(f,'child').querySelector('[data-cme-source]').textContent,'Unfamiliar Tools');
 assert.equal(row(f,'copy').querySelector('[data-cme-source]').textContent,'Source unknown');
 const search=f.el.querySelector('[data-cme-find]');search.value='Unfamiliar Tools';fire(f,search,'input');
 assert.equal(row(f,'owner').classList.contains('cme-match'),true);assert.equal(row(f,'child').classList.contains('cme-match'),true);
 assert.equal(f.el.querySelectorAll('[data-cme-key]').length,4);assert.equal(f.saves,0);f.ui.destroy();
});
test('checkbox retains ordering, name Enter saves, Escape cancels, reset uses live default',()=>{
  const f=fixture();const enable=action(f,'copy','enabled');enable.checked=false;fire(f,enable);
  assert.equal(f.state.roots.content.records.copy.hidden,true);assert.deepEqual(f.state.roots.content.children,['copy','paste','owner']);
  let name=action(f,'copy','name');name.value='Copy nicely';key(f,name,'Enter');assert.equal(f.state.roots.content.records.copy.name,'Copy nicely');
  name=action(f,'copy','name');name.value='Discard me';key(f,name,'Escape');assert.equal(name.value,'Copy nicely');
  action(f,'copy','reset-name').click();assert.equal(f.state.roots.content.records.copy.name,undefined);assert.equal(action(f,'copy','name').value,'Copy');
  f.ui.destroy();
});
test('remove leaves a tombstone, focuses a remaining row, and restore returns the command',()=>{
  const f=fixture();action(f,'copy','remove').click();assert.equal(row(f,'copy'),null);
  assert.equal(f.state.roots.content.records.copy.removed,true);assert.ok(f.el.contains(f.dom.window.document.activeElement));
  menuOption(f,'Restore Removed Rows…').click();f.el.querySelector('[data-restore="copy"]').click();assert.ok(row(f,'copy'));assert.equal(f.state.roots.content.records.copy.removed,false);f.ui.destroy();
});
test('Enter on an unchanged name leaves a dynamic command free to update',()=>{
  const f=fixture();
  const mute=label=>f.notifyInventory([{id:'content',label:'Tabs',items:[{...items[0],key:'mute',label}]}]);
  mute('Mute Tab');key(f,action(f,'mute','name'),'Enter');
  assert.equal(f.saves,0);
  assert.equal(f.dom.window.document.activeElement,action(f,'mute','label'));
  mute('Unmute Tab');
  assert.equal(action(f,'mute','label').textContent,'Unmute Tab');
  f.ui.destroy();
});
test('Remove keeps focus on the next visible row, or the previous one at the end',()=>{
  const f=fixture();
  const commands=Array.from({length:30},(_,i)=>({...items[0],key:'item'+i,label:'Item '+i}));
  f.notifyInventory([{id:'content',label:'Page menu',items:commands}]);
  action(f,'item28','remove').click();
  assert.equal(f.dom.window.document.activeElement,action(f,'item29','label'));
  action(f,'item29','remove').click();
  assert.equal(f.dom.window.document.activeElement,action(f,'item27','label'));
  f.ui.destroy();
});
test('removing the final row focuses Menu Options so it can be restored',()=>{
  const f=fixture();
  for(const id of ['copy','owner','paste'])action(f,id,'remove').click();
  const options=f.dom.window.document.activeElement;
  assert.equal(options.dataset.cmeToolbar,'options');
  options.click();
  f.el.querySelector('[data-cme-restore-removed]').click();
  f.el.querySelector('[data-restore="paste"]').click();
  assert.ok(row(f,'paste'));
  f.ui.destroy();
});
test('removing a submenu last lets Add create a new top-level item',()=>{
  const f=fixture();
  for(const id of ['copy','paste','owner'])action(f,id,'remove').click();
  addButton(f,'submenu').click();
  const created=Object.keys(f.state.roots.content.records).find(key=>key.startsWith('custom-submenu-'));
  assert.ok(created && !row(f,created).hidden);
  f.ui.destroy();
});
test('Move Up and Down skip removed rows and stop at the visible edges',()=>{
  for(const [moving,direction] of [['copy','down'],['owner','up']]){
    const f=fixture();
    action(f,'paste','remove').click();
    action(f,moving,direction).click();
    const root=f.state.roots.content;
    assert.deepEqual(root.children.filter(k=>!root.records[k].removed),['owner','copy']);
    assert.ok(root.children.includes('paste')&&root.records.paste.removed);
    f.ui.destroy();
  }
  const f=fixture();
  action(f,'copy','remove').click();action(f,'owner','remove').click();
  assert.equal(action(f,'paste','up').disabled,true);
  assert.equal(action(f,'paste','down').disabled,true);
  f.ui.destroy();
});
test('icon tabs follow the arrow direction in both LTR and RTL',()=>{
  const f=fixture();action(f,'copy','icon').click();
  const tabs=f.el.querySelector('.cme-icon-tabs'),[builtin,image,symbol]=tabs.children;
  for(const direction of ['ltr','rtl']){
    f.el.dir=direction;
    const forward=direction==='rtl'?'ArrowLeft':'ArrowRight';
    const back=direction==='rtl'?'ArrowRight':'ArrowLeft';
    key(f,builtin,forward);assert.equal(f.dom.window.document.activeElement,image);
    key(f,image,back);assert.equal(f.dom.window.document.activeElement,builtin);
    key(f,builtin,back);assert.equal(f.dom.window.document.activeElement,symbol);
    key(f,symbol,'Home');assert.equal(f.dom.window.document.activeElement,builtin);
  }
  f.ui.destroy();
});
test('nested keyboard move preserves the subtree and parent action ungroups one command',()=>{
  let s=mergeInventory(createState(),'content',items);s=addSubmenu(s,'content','Tools',null,1,'custom-tools');
  const f=fixture({initial:s});const select=action(f,'copy','move-to');select.value='custom-tools';fire(f,select);
  assert.deepEqual(f.state.roots.content.records['custom-tools'].children,['copy']);
  assert.equal(row(f,'copy').dataset.parent,'custom-tools');action(f,'copy','move-parent').click();
  assert.ok(f.state.roots.content.children.includes('copy'));assert.deepEqual(f.state.roots.content.records['custom-tools'].children,[]);f.ui.destroy();
});
test('find expands ancestors and highlights matching names while retaining all rows and drag handles',()=>{
  const f=fixture();const find=f.el.querySelector('[data-cme-find]');find.value='copy';fire(f,find,'input');
  assert.ok(row(f,'copy').classList.contains('cme-match'));assert.ok(row(f,'child').classList.contains('cme-match'));
  assert.equal(row(f,'child').hidden,false);assert.ok(row(f,'paste'));assert.equal(action(f,'paste','drag').draggable,true);assert.equal(f.saves,0);f.ui.destroy();
});
test('drag moves after or inside a submenu and rejects a token from another editor or old revision',()=>{
  let s=mergeInventory(createState(),'content',items);s=addSubmenu(s,'content','Tools',null,2,'custom-tools');
  const f=fixture({initial:s});let dt=transfer();drag(f,action(f,'copy','drag'),'dragstart',dt);
  drag(f,row(f,'paste').querySelector('[data-drop="after"]'),'drop',dt);assert.deepEqual(f.state.roots.content.children,['paste','copy','custom-tools','owner']);
  dt=transfer();drag(f,action(f,'copy','drag'),'dragstart',dt);drag(f,row(f,'custom-tools').querySelector('[data-drop="inside"]'),'drop',dt);
  assert.deepEqual(f.state.roots.content.records['custom-tools'].children,['copy']);
  const stale=transfer();drag(f,action(f,'paste','drag'),'dragstart',stale);f.el.querySelector('[data-cme-toolbar="appearance"]').click();const input=f.el.querySelector('[data-option="showIcons"]');input.checked=false;fire(f,input);
  const before=serializeState(f.state);drag(f,row(f,'owner').querySelector('[data-drop="before"]'),'drop',stale);assert.equal(serializeState(f.state),before);
  const other=fixture({initial:f.state});dt=transfer();drag(f,action(f,'paste','drag'),'dragstart',dt);drag(other,row(other,'owner').querySelector('[data-drop="before"]'),'drop',dt);assert.equal(other.saves,0);
  f.ui.destroy();other.ui.destroy();
});
test('icon image draft loads without writing, Save commits and canceled/failing imports retain prior image',async()=>{
  const f=fixture();action(f,'copy','icon').click();const link=f.el.querySelector('[data-icon-url]');link.value='https://example.invalid/icon.png';f.el.querySelector('[data-icon-action="load"]').click();await tick();
  assert.equal(f.saves,0);f.el.querySelector('[data-icon-action="save"]').click();assert.equal(f.state.roots.content.records.copy.icon.kind,'image');
  action(f,'copy','icon').click();f.el.querySelector('[data-icon-action="automatic"]').click();f.el.querySelector('[data-icon-action="cancel"]').click();assert.equal(f.state.roots.content.records.copy.icon.kind,'image');f.ui.destroy();
  const failed=fixture({imports:{importURL:async()=>{throw Error('Could not load image.');}}});action(failed,'copy','icon').click();failed.el.querySelector('[data-icon-url]').value='https://example.invalid/fail.png';failed.el.querySelector('[data-icon-action="load"]').click();await tick();assert.equal(failed.saves,0);assert.match(failed.el.querySelector('[data-cme-status]').textContent,/Could not load/);failed.ui.destroy();
});
test('late image completion after external save or closing cannot overwrite newer settings',async()=>{
  let finish;const f=fixture({imports:{importURL:()=>new Promise(resolve=>{finish=resolve;})}});
  action(f,'copy','icon').click();f.el.querySelector('[data-icon-url]').value='https://example.invalid/image';f.el.querySelector('[data-icon-action="load"]').click();
  const changed=mergeInventory(createState(),'content',items);changed.options.iconSize=24;f.external(changed);finish({kind:'image',data:PNG});await tick();
  assert.equal(f.saves,0);assert.equal(f.state.options.iconSize,24);assert.equal(f.el.querySelector('[data-icon-editor]'),null);f.ui.destroy();
});
test('lifecycle reset cancels drafts and search without saving or resetting customization',async()=>{
  const f=fixture();const name=action(f,'copy','name');name.value='My copy';key(f,name,'Enter');
  const find=f.el.querySelector('[data-cme-find]');find.value='copy';fire(f,find,'input');action(f,'copy','icon').click();
  const before=f.saves;f.ui.reset();assert.equal(f.saves,before);assert.equal(f.state.roots.content.records.copy.name,'My copy');
  assert.equal(f.el.querySelector('[data-cme-find]').value,'');assert.equal(f.el.querySelector('[data-icon-editor]'),null);f.ui.destroy();
});
test('cancelled edits and a reopened editor do not keep instructions for controls that are gone',()=>{
  const f=fixture(),status=()=>f.el.querySelector('[data-cme-status]').textContent;
  try {
    const name=action(f,'copy','name');assert.match(status(),/Enter to save/);
    key(f,name,'Escape');assert.equal(status(),'');
    action(f,'copy','name').blur();assert.equal(status(),'');
    action(f,'copy','icon').click();
    const text=f.el.querySelector('[data-icon-text]');text.value='AB';fire(f,text,'input');
    assert.match(status(),/Choose Save Icon/);key(f,text,'Escape');assert.equal(status(),'');
    assert.equal(f.saves,0);
    const next=action(f,'paste','name');next.value='Insert';key(f,next,'Enter');
    assert.equal(status(),'Name saved.');f.ui.reset();assert.equal(status(),'');
  } finally { f.ui.destroy();f.dom.window.close(); }
});
test('a delayed clipboard result cannot replace a newer symbol or report an error in another row',async()=>{
  const f=fixture();let finish,fail;
  Object.defineProperty(f.dom.window.navigator,'clipboard',{value:{readText:()=>new Promise((resolve,reject)=>{finish=resolve;fail=reject;})}});
  try {
    action(f,'copy','icon').click();f.el.querySelector('[data-icon-action="paste"]').click();
    const text=f.el.querySelector('[data-icon-text]');text.value='AB';fire(f,text,'input');
    finish('★');await tick();f.el.querySelector('[data-icon-action="save"]').click();
    assert.equal(f.state.roots.content.records.copy.icon.text,'AB');
    action(f,'copy','icon').click();f.el.querySelector('[data-icon-action="paste"]').click();
    action(f,'paste','icon').click();fail(Error('Outdated request'));await tick();
    assert.equal(f.el.querySelector('[data-cme-feedback]').textContent,'');
    assert.equal(f.saves,1);
  } finally { f.ui.destroy();f.dom.window.close(); }
});
test('icon names in the gallery break only between words and keep the full name as a tooltip',async()=>{
  // 0.2.7 let names break anywhere in 68 px cells ("Essentia / l add"). In Zen 1.25b on
  // Linux the widest name word, "Accessibility", is 77 px; an 86 px cell with 3 px
  // padding fits it, and a still wider word ends in an ellipsis instead of breaking.
  const {readFile}=await import('node:fs/promises');
  const f=fixture({realIcons:true}),style=f.dom.window.document.createElement('style');
  style.textContent=await readFile(new URL('../style.css',import.meta.url),'utf8');f.dom.window.document.head.append(style);
  action(f,'copy','icon').click();
  const pick=f.el.querySelector('[data-icon-asset="essential-add"]'),name=pick.querySelector('span'),css=element=>f.dom.window.getComputedStyle(element);
  assert.equal(pick.title,'Essential add');assert.equal(name.textContent,'Essential add');
  assert.equal(css(pick).overflowWrap,'normal');assert.notEqual(css(pick).wordBreak,'break-all');
  assert.equal(css(name).textOverflow,'ellipsis');assert.equal(css(name).overflow,'hidden');
  assert.match(css(f.el.querySelector('.cme-gallery-items')).gridTemplateColumns,/minmax\(86px, 1fr\)/);
  f.ui.destroy();
});
test('gallery, Unicode and pasted image draft use explicit Save and per-item Show icon',async()=>{
  const f=fixture();action(f,'copy','icon').click();f.el.querySelector('[data-icon-asset="copy"]').click();f.el.querySelector('[data-icon-action="save"]').click();assert.equal(f.state.roots.content.records.copy.icon.kind,'asset');
  action(f,'copy','icon').click();const unicode=f.el.querySelector('[data-icon-text]');unicode.value='★';fire(f,unicode,'input');const show=f.el.querySelector('[data-icon-show]');show.checked=false;fire(f,show);f.el.querySelector('[data-icon-action="save"]').click();assert.equal(f.state.roots.content.records.copy.icon.text,'★');assert.equal(f.state.roots.content.records.copy.showIcon,false);
  action(f,'copy','icon').click();const e=new f.dom.window.Event('paste',{bubbles:true,cancelable:true});Object.defineProperty(e,'clipboardData',{value:{items:[],getData:()=> '★'}});f.el.querySelector('[data-icon-editor]').dispatchEvent(e);await tick();assert.equal(f.saves,2);
  // The paste brings back the same ★ and Show This Icon is unchanged: Save Icon saves nothing.
  f.el.querySelector('[data-icon-action="save"]').click();assert.equal(f.saves,2,'nothing changed, so nothing is saved');assert.equal(f.el.querySelector('[data-icon-editor]'),null,'the editor closes');
  action(f,'copy','icon').click();f.el.querySelector('[data-icon-show]').checked=true;fire(f,f.el.querySelector('[data-icon-show]'));f.el.querySelector('[data-icon-action="save"]').click();assert.equal(f.saves,3);assert.notEqual(f.state.roots.content.records.copy.showIcon,false);f.ui.destroy();
});

test('pasting into icon text fields preserves native editing and waits for an explicit image load',async()=>{
 const f=fixture();action(f,'copy','icon').click();
 try{
  for(const selector of ['[data-icon-url]','[data-icon-text]','.cme-gallery input']){
   const input=f.el.querySelector(selector),event=new f.dom.window.Event('paste',{bubbles:true,cancelable:true});
   Object.defineProperty(event,'clipboardData',{value:{items:[],getData:()=> 'https://example.invalid/icon.png'}});
   input.dispatchEvent(event);await tick();
   assert.equal(event.defaultPrevented,false,'ordinary input paste must remain native');
   assert.doesNotMatch(f.el.querySelector('[data-cme-status]').textContent,/Loading icon|Icon ready/,'pasting a link into a field must not import it');
  }
  assert.equal(f.saves,0);
 }finally{f.ui.destroy();f.dom.window.close();}
});

test('a valid symbol or icon choice clears prior draft validation feedback without saving',()=>{
 const f=fixture();action(f,'copy','icon').click();const input=f.el.querySelector('[data-icon-text]');
 try{
  const invalid=()=>{input.value='123456789';fire(f,input,'input');assert.match(f.el.querySelector('[data-cme-status]').textContent,/1.8/);};
  invalid();input.value='🌟';fire(f,input,'input');assert.doesNotMatch(f.el.querySelector('[data-cme-status]').textContent,/1.8/);
  for(const selector of ['[data-icon-action="automatic"]','[data-icon-asset="copy"]']){invalid();f.el.querySelector(selector).click();assert.doesNotMatch(f.el.querySelector('[data-cme-status]').textContent,/1.8/);}
  assert.equal(f.saves,0,'correcting a draft still requires Save icon');
 }finally{f.ui.destroy();f.dom.window.close();}
});
test('add submenu and separator use the same tree; custom name reset keeps the submenu valid',()=>{
  const f=fixture();addButton(f,'submenu').click();
  const created=Object.keys(f.state.roots.content.records).find(key=>key.startsWith('custom-submenu-'));
  assert.ok(created);assert.equal(f.dom.window.document.activeElement,action(f,created,'name'));
  let name=action(f,created,'name');name.value='Tools';key(f,name,'Enter');assert.equal(f.state.roots.content.records[created].name,'Tools');
  action(f,created,'reset-name').click();assert.equal(f.state.roots.content.records[created].name,'New submenu');
  name=action(f,created,'name');name.focus();addButton(f,'separator').click();
  assert.equal(f.state.roots.content.records[created].children.length,1);assert.equal(f.el.querySelectorAll('[data-cme-tree]').length,1);f.ui.destroy();
});
test('moving to the current parent places the command at the end instead of rejecting the action',()=>{
  const f=fixture();const select=action(f,'copy','move-to');select.value='@root';fire(f,select);
  assert.deepEqual(f.state.roots.content.children,['paste','owner','copy']);assert.match(f.el.querySelector('[data-cme-status]').textContent,/moved/);f.ui.destroy();
});
test('locked commands retain personal edits while all movement controls are disabled',()=>{
  const original=items[0];items[0]={...original,locked:true,restriction:'Keep this command in its owner group.'};
  try{const f=fixture();for(const name of ['drag','up','down','move'])assert.equal(action(f,'copy',name).disabled,true,name);
    action(f,'copy','enabled').checked=false;fire(f,action(f,'copy','enabled'));assert.equal(f.state.roots.content.records.copy.hidden,true);f.ui.destroy();
  }finally{items[0]=original;}
});
test('stale save cannot overwrite a newer window even without a notification',()=>{
  const f=fixture();const fresh=createState();fresh.options.iconSize=24;f.external(fresh,false);
  const enable=action(f,'copy','enabled');enable.checked=false;fire(f,enable);
  assert.equal(f.saves,0);assert.equal(f.state.options.iconSize,24);assert.match(f.el.querySelector('[data-cme-status]').textContent,/another window/);f.ui.destroy();
});
test('cancel aborts a pending import and late completion cannot change saved artwork',async()=>{
  let complete,signal;const f=fixture({imports:{importURL:(value,abortSignal)=>{signal=abortSignal;return new Promise(resolve=>{complete=resolve;});}}});
  action(f,'copy','icon').click();f.el.querySelector('[data-icon-url]').value='https://example.invalid/image';f.el.querySelector('[data-icon-action="load"]').click();
  f.el.querySelector('[data-icon-action="cancel"]').click();assert.equal(signal.aborted,true);complete({kind:'image',data:PNG});await tick();
  assert.equal(f.saves,0);assert.equal(f.el.querySelector('[data-icon-editor]'),null);f.ui.destroy();
});
test('file selection and a direct clipboard button stage normalized icons without writing',async()=>{
  const seen=[];const f=fixture({imports:{importFile:async value=>{seen.push(value.name);return{kind:'image',data:PNG};},importPaste:async value=>{seen.push(value);return{kind:'text',text:value};}}});
  Object.defineProperty(f.dom.window.navigator,'clipboard',{value:{readText:async()=> '★'}});
  action(f,'copy','icon').click();const input=f.el.querySelector('[data-icon-file]');Object.defineProperty(input,'files',{value:[new f.dom.window.File(['art'],'art.png',{type:'image/png'})]});fire(f,input);await tick();assert.equal(f.saves,0);
  f.el.querySelector('[data-icon-action="save"]').click();assert.equal(f.state.roots.content.records.copy.icon.kind,'image');
  action(f,'copy','icon').click();
  const symbol=f.el.querySelector('[data-icon-text]');
  symbol.value='AB';fire(f,symbol,'input');
  f.el.querySelector('[data-icon-action="paste"]').click();await tick();assert.equal(f.saves,1);
  f.el.querySelector('[data-icon-tab="symbol"]').click();
  assert.equal(symbol.value,'★','the field, preview and saved symbol agree');
  f.el.querySelector('[data-icon-action="save"]').click();assert.deepEqual(seen,['art.png','★']);assert.equal(f.state.roots.content.records.copy.icon.text,'★');f.ui.destroy();
});
test('image clipboard flavors take precedence over accompanying text and remain drafts until Save',async()=>{
  for(const route of ['button','event']){
    const seen=[],f=fixture({imports:{importPaste:async value=>{seen.push(value);return{kind:'image',data:PNG};}}});
    const image=new f.dom.window.File([Buffer.from(PNG.split(',')[1],'base64')],'clipboard.png',{type:'image/png'});
    try{
      action(f,'copy','icon').click();
      if(route==='button'){
        Object.defineProperty(f.dom.window.navigator,'clipboard',{value:{read:async()=>[
          {types:['text/plain'],getType:()=>{throw Error('Accompanying text must not replace the image.');}},
          {types:['image/png'],getType:async type=>{assert.equal(type,'image/png');return image;}},
        ]}});
        f.el.querySelector('[data-icon-action="paste"]').click();
      }else{
        const event=new f.dom.window.Event('paste',{bubbles:true,cancelable:true});
        Object.defineProperty(event,'clipboardData',{value:{items:[{kind:'string',type:'text/plain'},{kind:'file',type:'image/png',getAsFile:()=>image}],getData:()=>{throw Error('Accompanying text must not replace the image.');}}});
        f.el.querySelector('[data-icon-paste-target]').dispatchEvent(event);assert.equal(event.defaultPrevented,true);
      }
      await tick();assert.deepEqual(seen,[image],route);assert.equal(f.saves,0,route);
      assert.match(f.el.querySelector('[data-cme-status]').textContent,/Icon ready/);
      f.el.querySelector('[data-icon-action="save"]').click();assert.equal(f.saves,1,route);
      assert.deepEqual(f.state.roots.content.records.copy.icon,{kind:'image',data:PNG},route);
    }finally{f.ui.destroy();f.dom.window.close();}
  }
});

test('unavailable-command controls read imported menu scope and preserve another menus choices',()=>{
 const initial=mergeInventory(createState(),'content',items);initial.roots.content.hideUnavailable=true;initial.roots.tabs={children:[],records:{},hideUnavailable:true};
 const f=fixture({initial});try{menuOption(f,'Hide Unavailable Commands');const control=f.el.querySelector('[data-option="hideUnavailable"]');assert.equal(control.checked,true);control.checked=false;fire(f,control);assert.equal(f.state.roots.content.hideUnavailable,false);assert.equal(f.state.roots.tabs.hideUnavailable,true);assert.equal(f.state.options.hideUnavailable,false);}finally{f.ui.destroy();f.dom.window.close();}
});

test('an older global unavailable-command setting remains the fallback until this menu is edited',()=>{
 const initial=createState();initial.options.hideUnavailable=true;const f=fixture({initial});try{menuOption(f,'Hide Unavailable Commands');const control=f.el.querySelector('[data-option="hideUnavailable"]');assert.equal(control.checked,true);control.checked=false;fire(f,control);assert.equal(f.state.roots.content.hideUnavailable,false);assert.equal(f.state.options.hideUnavailable,true);}finally{f.ui.destroy();f.dom.window.close();}
});

test('Reset this menu explicitly clears customization while original order retains it',()=>{
  const f=fixture();const name=action(f,'copy','name');name.value='My copy';key(f,name,'Enter');action(f,'copy','down').click();
  menuOption(f,'Restore Original Order').click();assert.deepEqual(f.state.roots.content.children,['copy','paste','owner']);assert.equal(f.state.roots.content.records.copy.name,'My copy');
  menuOption(f,'Reset This Menu').click();assert.equal(f.state.roots.content,undefined);assert.equal(action(f,'copy','name').value,'Copy');f.ui.destroy();
});
test('a submenu created inside a native owner accepts that owner child without crossing its boundary',()=>{
  const f=fixture();action(f,'owner','name').focus();addButton(f,'submenu').click();
  const created=Object.keys(f.state.roots.content.records).find(key=>key.startsWith('custom-submenu-'));
  assert.ok(f.state.roots.content.records.owner.children.includes(created));
  const destination=action(f,'child','move-to');destination.value=created;fire(f,destination);
  assert.deepEqual(f.state.roots.content.records[created].children,['child']);assert.equal(row(f,'child').dataset.parent,created);f.ui.destroy();
});
test('adding inside a locked native group is disabled with a clear restriction',()=>{
  const original=items[2];items[2]={...original,locked:true,restriction:'This group keeps its native children.'};
  try{const f=fixture();action(f,'owner','name').focus();for(const label of ['Add Submenu','Add Separator'])assert.equal(addButton(f,label==='Add Submenu'?'submenu':'separator').disabled,true);assert.match(f.el.textContent,/keeps its native children/);assert.equal(f.saves,0);f.ui.destroy();}
  finally{items[2]=original;}
});
test('adding a submenu or separator between a protected native pair preserves the prior state',()=>{
  items.push({key:'ai-head',kind:'command',label:'AI tools',parentKey:null,available:true,locked:true,dependencyGroup:'ai-head'},
    {key:'ai-divider',kind:'separator',label:'AI divider',parentKey:null,available:true,locked:true,dependencyGroup:'ai-head'});
  try{for(const label of ['Add Submenu','Add Separator']){const f=fixture();const before=serializeState(f.state);action(f,'ai-head','name').focus();addButton(f,label==='Add Submenu'?'submenu':'separator').click();
    assert.equal(serializeState(f.state),before);assert.equal(f.saves,0);assert.match(f.el.querySelector('[data-cme-status]').textContent,/group together/);f.ui.destroy();}}
  finally{items.splice(-2);}
});
test('dragging a command between a protected native pair announces the restriction without saving',()=>{
  items.push({key:'ai-head',kind:'command',label:'AI tools',parentKey:null,available:true,locked:true,dependencyGroup:'ai-head'},
    {key:'ai-divider',kind:'separator',label:'AI divider',parentKey:null,available:true,locked:true,dependencyGroup:'ai-head'});
  try{const f=fixture();const before=serializeState(f.state),dt=transfer();drag(f,action(f,'copy','drag'),'dragstart',dt);drag(f,row(f,'ai-divider').querySelector('[data-drop="before"]'),'drop',dt);
    assert.equal(serializeState(f.state),before);assert.equal(f.saves,0);assert.match(f.el.querySelector('[data-cme-status]').textContent,/group together/);f.ui.destroy();}
  finally{items.splice(-2);}
});
test('direct Unicode uses the real icon service limits and preserves a prior choice on invalid Save',()=>{
  const f=fixture({realIcons:true});action(f,'copy','icon').click();let text=f.el.querySelector('[data-icon-text]');text.value='★';fire(f,text,'input');f.el.querySelector('[data-icon-action="save"]').click();
  assert.equal(f.icons.resolve(items[0],f.state.roots.content.records.copy,f.state.options).source,'custom');
  action(f,'copy','icon').click();text=f.el.querySelector('[data-icon-text]');text.value='123456789';fire(f,text,'input');f.el.querySelector('[data-icon-action="save"]').click();
  assert.equal(f.saves,1);assert.equal(f.state.roots.content.records.copy.icon.text,'★');assert.match(f.el.querySelector('[data-cme-status]').textContent,/Unicode|symbols/);
  assert.equal(text.maxLength,64);text.value='👨‍👩‍👧‍👦'.repeat(3);fire(f,text,'input');f.el.querySelector('[data-icon-action="save"]').click();
  assert.equal(f.state.roots.content.records.copy.icon.text,'👨‍👩‍👧‍👦'.repeat(3));assert.equal(f.icons.resolve(items[0],f.state.roots.content.records.copy,f.state.options).source,'custom');f.ui.destroy();
});
test('unchanged inventory notifications keep the icon paste target and an unfinished name intact',()=>{
  const f=fixture();action(f,'copy','icon').click();const link=f.el.querySelector('[data-icon-url]');link.value='https://example.invalid/art.png';link.focus();f.notifyInventory();
  assert.equal(f.el.querySelector('[data-icon-url]'),link);assert.equal(link.value,'https://example.invalid/art.png');assert.equal(f.dom.window.document.activeElement,link);
  f.el.querySelector('[data-icon-action="cancel"]').click();const name=action(f,'copy','name');name.focus();name.value='Work in progress';f.notifyInventory();
  assert.equal(action(f,'copy','name'),name);assert.equal(name.value,'Work in progress');assert.equal(f.saves,0);f.ui.destroy();
});
test('changed availability and discovery preserve a loading draft, whose Save merges latest inventory',async()=>{
  let finish;const f=fixture({imports:{importURL:()=>new Promise(resolve=>{finish=resolve;})}});action(f,'copy','icon').click();const link=f.el.querySelector('[data-icon-url]');link.value='https://example.invalid/art.png';f.el.querySelector('[data-icon-action="load"]').click();
  const newItems=[{...items[0],available:false},...items.slice(1),{key:'fresh',kind:'command',label:'Fresh command',parentKey:null,available:true}];
  f.notifyInventory([{id:'content',label:'Page menu',items:newItems}]);assert.equal(f.el.querySelector('[data-icon-url]'),link);assert.equal(row(f,'fresh'),null);
  finish({kind:'image',data:PNG});await tick();f.el.querySelector('[data-icon-action="save"]').click();assert.equal(f.saves,1);assert.ok(f.state.roots.content.records.fresh);assert.equal(f.state.roots.content.records.copy.icon.kind,'image');assert.ok(row(f,'fresh'));assert.match(row(f,'copy').textContent,/Unavailable here/);f.ui.destroy();
});
test('dirty name survives changed inventory and Enter saves it with newly discovered items',()=>{
  const f=fixture();const name=action(f,'copy','name');name.focus();name.value='My unfinished name';
  const newItems=[{...items[0],label:'Copy current content',available:false},...items.slice(1),{key:'fresh',kind:'command',label:'Fresh command',parentKey:null,available:true}];f.notifyInventory([{id:'content',label:'Page menu',items:newItems}]);
  assert.equal(action(f,'copy','name'),name);assert.equal(name.value,'My unfinished name');key(f,name,'Enter');assert.equal(f.state.roots.content.records.copy.name,'My unfinished name');assert.ok(f.state.roots.content.records.fresh);f.ui.destroy();
});
test('deferred inventory still enforces changed owner boundaries before a name Save',()=>{
  const f=fixture();const name=action(f,'copy','name');name.focus();name.value='My unfinished name';
  const newItems=[{...items[0],parentKey:'owner',boundary:'owner'},...items.slice(1)];f.notifyInventory([{id:'content',label:'Page menu',items:newItems}]);assert.equal(action(f,'copy','name'),name);
  key(f,name,'Enter');assert.equal(f.saves,0);assert.equal(f.state.roots.content,undefined);assert.match(f.el.querySelector('[data-cme-status]').textContent,/owner submenu/);f.ui.destroy();
});
test('cancel or blur releases deferred discovery without saving',async()=>{
  const f=fixture();action(f,'copy','icon').click();const newItems=[...items,{key:'fresh',kind:'command',label:'Fresh command',parentKey:null,available:true}];
  f.notifyInventory([{id:'content',label:'Page menu',items:newItems}]);f.el.querySelector('[data-icon-action="cancel"]').click();await tick();assert.ok(row(f,'fresh'));assert.equal(f.saves,0);
  const name=action(f,'copy','name');name.focus();name.value='Discard me';f.notifyInventory([{id:'content',label:'Page menu',items:[...newItems,{key:'later',kind:'command',label:'Later command',parentKey:null,available:true}]}]);name.blur();await tick();assert.ok(row(f,'later'));assert.equal(action(f,'copy','name').value,'Copy');assert.equal(f.saves,0);f.ui.destroy();
});
test('changing the selected menu redraws its tree even though registry data is unchanged',()=>{
  const f=fixture();f.notifyInventory([{id:'content',label:'Page menu',items},{id:'tabs',label:'Tab menu',items:[{key:'tab-copy',kind:'command',label:'Copy tab',parentKey:null,available:true}]}]);
  const select=f.el.querySelector('[data-cme-menu]');select.value='tabs';fire(f,select);assert.ok(row(f,'tab-copy'));assert.equal(row(f,'copy'),null);assert.equal(f.saves,0);f.ui.destroy();
});
test('a new container inside a collapsed native submenu becomes visible for immediate naming',()=>{
  const f=fixture();action(f,'owner','name').focus();addButton(f,'submenu').click();
  const created=Object.keys(f.state.roots.content.records).find(key=>key.startsWith('custom-submenu-'));assert.equal(row(f,created).hidden,false);assert.equal(f.dom.window.document.activeElement,action(f,created,'name'));f.ui.destroy();
});
test('actual controller popup notifications preserve a settings paste target and a dirty name',async()=>{
  const dom=makeDOM('<!doctype html><body><menupopup id="contentAreaContextMenu"><menuitem id="context-copy" label="Copy"></menuitem></menupopup></body>');
  let state=createState(),raw=serializeState(state),saves=0;const listeners=new Set();
  const store={read:()=>({state,raw,error:null}),save(next,expected){assert.equal(expected,raw);state=next;raw=serializeState(next);saves++;for(const fn of listeners)fn();},subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);},undo(){},resetInvalid(){}};
  const controller=createMenuController(dom.window,{getState:()=>state}),icons=createIconService(dom.window);
  const ui=createSettingsUI(dom.window,{store,registry:controller,icons});dom.window.document.body.append(ui.element);const f={dom,ui,el:ui.element};
  action(f,'context-copy','icon').click();const link=f.el.querySelector('[data-icon-url]');link.value='https://example.invalid/art.png';link.focus();
  const popup=dom.window.document.getElementById('contentAreaContextMenu');popup.dispatchEvent(new dom.window.Event('popupshowing',{bubbles:true,cancelable:true}));await tick();
  assert.equal(f.el.querySelector('[data-icon-url]'),link);assert.equal(link.value,'https://example.invalid/art.png');assert.equal(saves,0);
  f.el.querySelector('[data-icon-action="cancel"]').click();const name=action(f,'context-copy','name');name.focus();name.value='My copy';
  popup.dispatchEvent(new dom.window.Event('popuphiding',{bubbles:true}));popup.dispatchEvent(new dom.window.Event('popupshowing',{bubbles:true,cancelable:true}));await tick();
  assert.equal(action(f,'context-copy','name'),name);assert.equal(name.value,'My copy');key(f,name,'Enter');assert.equal(state.roots.contentAreaContextMenu.records['context-copy'].name,'My copy');
  ui.destroy();controller.destroy();dom.window.close();
});
test('inventory loss of the edited native command aborts its draft rather than preserving a stale target',()=>{
  let signal;const f=fixture({imports:{importURL:(_value,currentSignal)=>{signal=currentSignal;return new Promise(()=>{});}}});action(f,'copy','icon').click();f.el.querySelector('[data-icon-url]').value='https://example.invalid/art.png';f.el.querySelector('[data-icon-action="load"]').click();
  f.notifyInventory([{id:'content',label:'Page menu',items:items.slice(1)}]);assert.equal(f.el.querySelector('[data-icon-editor]'),null);assert.equal(signal.aborted,true);assert.equal(f.saves,0);f.ui.destroy();
});
test('an unannounced raw-state change cancels an image draft when its result arrives',async()=>{
  let finish;const f=fixture({imports:{importURL:()=>new Promise(resolve=>{finish=resolve;})}});action(f,'copy','icon').click();f.el.querySelector('[data-icon-url]').value='https://example.invalid/art.png';f.el.querySelector('[data-icon-action="load"]').click();
  const changed=createState();changed.options.iconSize=24;f.external(changed,false);finish({kind:'image',data:PNG});await tick();assert.equal(f.saves,0);assert.equal(f.state.options.iconSize,24);assert.equal(f.el.querySelector('[data-icon-editor]'),null);f.ui.destroy();
});
test('unreadable saved settings: everything waits, but Reset Saved Settings works (Codex re-check, Linux native run)',()=>{
  const dom=makeDOM();let raw='{broken',error='Saved settings are not valid JSON.',resets=0;const listeners=new Set();
  const store={read:()=>({state:error?null:createState(),raw,error}),save(){throw Error('reset first');},subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);},undo(){},
    resetInvalid(expected){assert.equal(expected,'{broken');resets++;raw=serializeState(createState());error=null;}};
  const registry={getInventory:()=>[{id:'content',label:'Page menu',items}],subscribe(){return()=>{};}};
  const icons={catalog:()=>[],resolve:()=>null};
  const ui=createSettingsUI(dom.window,{store,registry,icons});dom.window.document.body.append(ui.element);
  const reset=[...ui.element.querySelectorAll('button')].find(b=>b.textContent==='Reset Saved Settings');
  assert.ok(reset,'the reset button is shown');assert.equal(reset.disabled,false,'and it can be pressed');
  assert.ok([...ui.element.querySelectorAll('input,select,button')].every(el=>el===reset||el.disabled),'every other control waits');
  reset.click();assert.equal(resets,1,'pressing it resets the saved settings');
  assert.equal(ui.element.querySelector('[data-cme-reset-invalid]'),null,'and the editor comes back');
  ui.destroy();
});

// The row-icon matrix (Codex re-check of 8fb742b): owned by its mod or not x
// the mod's artwork or none x Show This Icon on or off x Show Icons on or off.
// The real menu (controller) and the icon editor's preview must agree in every
// cell, Save Icon with nothing changed must change nothing, and a changed draft
// must preview what the menu then shows.
// The rows the matrix runs on (Codex re-check of c1e8606): Reload Tab, which
// has its own icon, as a command and as a checkbox; and a row with no icon of
// its own as a command, checkbox or radio.
const ROW_KINDS=[
  {id:'context_reloadTab',label:'Reload Tab',type:null},
  {id:'context_reloadTab',label:'Reload Tab',type:'checkbox'},
  {id:'cme_qzx_row',label:'Qzx Wibble',type:null},
  {id:'cme_qzx_row',label:'Qzx Wibble',type:'checkbox'},
  {id:'cme_qzx_row',label:'Qzx Wibble',type:'radio'},
];
async function menuShows(record,options,art,kind=ROW_KINDS[0]){
  const dom=makeDOM(`<menupopup id="tabContextMenu"><menuitem id="${kind.id}" label="${kind.label}"${kind.type?` type="${kind.type}"`:''}${art?` image="${PNG}"`:''}></menuitem></menupopup>`),w=dom.window,root=w.document.getElementById('tabContextMenu');
  const service=createIconService(w),state=createState();state.options={...state.options,...options};state.roots.tabContextMenu={children:[],records:{[kind.id]:{...record}}};
  const ctl=createMenuController(w,{getState:()=>state,resolveIcon:service.resolve});
  try{
    root.dispatchEvent(new w.Event('popupshowing',{bubbles:true}));await tick();
    const row=w.document.getElementById(kind.id),img=row.querySelector('.cme-decoration img'),glyph=row.querySelector('.cme-decoration .cme-symbol-glyph');
    if(img)return img.getAttribute('src');if(glyph)return 'text:'+glyph.textContent;
    // A row left to its mod (data-cme-icons="owner") keeps the mod's own image; no rule hides it.
    if(row.getAttribute('data-cme-icons')==='owner'&&row.getAttribute('image'))return row.getAttribute('image');
    return null;
  }finally{ctl.destroy();dom.window.close();}
}
function previewShows(box){
  const img=box.querySelector('img'),glyph=box.querySelector('.cme-symbol-glyph');
  if(img)return img.getAttribute('src');if(glyph)return 'text:'+glyph.textContent;
  assert.ok(noIcon(box),'an empty preview says "No icon" and draws no glyph');return null;
}
// The Built-in gallery marks the icon the row shows once saved, with Show This
// Icon and Show Icons set aside (b19); a mod's own artwork is no gallery icon.
function galleryShows(f){
  const marked=[...f.el.querySelectorAll('[data-icon-asset].cme-chosen')];assert.ok(marked.length<=1,'at most one tile is marked');
  return marked[0]?.querySelector('img')?.getAttribute('src')??null;
}
async function galleryShould(record,options,art,kind){const shown=await menuShows({...record,showIcon:true},{...options,showIcons:true},art,kind);return shown===PNG?null:shown;}
// The row's own icon button in the list: it draws the gallery's icon (or the
// mod's artwork), and is muted exactly when the menu shows no icon.
function rowButtonShows(f,key){
  const button=action(f,key,'icon'),img=button.querySelector('img'),glyph=button.querySelector('.cme-symbol-glyph');
  return {src:img?img.getAttribute('src'):glyph?'text:'+glyph.textContent:null,muted:button.classList.contains('cme-icon-muted')};
}
const MATRIX=[];for(const kind of ROW_KINDS)for(const owned of [true,false])for(const art of [true,false])for(const show of [true,false])for(const global of [true,false])MATRIX.push({kind,owned,art,show,global});
function matrixFixture({kind,owned,art,show,global}){
  const rows=[{key:kind.id,kind:'command',label:kind.label,nativeId:kind.id,iconURL:art?PNG:null,parentKey:null,available:true,...kind.type?{status:true}:{}}];
  const initial=mergeInventory(createState(),'content',rows);initial.options.showIcons=global;
  const record=initial.roots.content.records[kind.id];if(owned)record.iconOwner=true;if(!show)record.showIcon=false;
  const f=fixture({initial,realIcons:true});f.notifyInventory([{id:'content',label:'Page menu',items:rows}]);return f;
}
// matrixFixture with a saved icon choice already on the record.
function savedChoiceFixture(cell,icon){
  const rows=[{key:cell.kind.id,kind:'command',label:cell.kind.label,nativeId:cell.kind.id,iconURL:cell.art?PNG:null,parentKey:null,available:true}];
  const initial=mergeInventory(createState(),'content',rows);initial.options.showIcons=cell.global;
  const record=initial.roots.content.records[cell.kind.id];if(cell.owned)record.iconOwner=true;record.icon=icon;
  const f=fixture({initial,realIcons:true});f.notifyInventory([{id:'content',label:'Page menu',items:rows}]);return f;
}
const cellName=cell=>JSON.stringify({...cell,kind:`${cell.kind.label}${cell.kind.type?` (${cell.kind.type})`:''}`});
test('row-icon matrix: the preview, the gallery and the row button agree with the menu, in all 80 cells',async()=>{
  let reloadIcon;
  for(const cell of MATRIX){
    const name=cellName(cell),key=cell.kind.id;
    const f=matrixFixture(cell);const saved={...f.state.roots.content.records[key]};
    const menu=await menuShows(saved,f.state.options,cell.art,cell.kind);
    const button=rowButtonShows(f,key);assert.equal(button.muted,menu===null,'row button muted: '+name);
    if(menu!==null)assert.equal(button.src,menu,'row button: '+name);
    action(f,key,'icon').click();const preview=previewShows(f.el.querySelector('.cme-icon-preview'));
    assert.equal(preview,menu,name);
    const gallery=galleryShows(f);assert.equal(gallery,await galleryShould(saved,f.state.options,cell.art,cell.kind),'gallery: '+name);
    if(preview!==null&&preview!==PNG)assert.equal(gallery,preview,'the gallery marks the icon the preview shows: '+name);
    const unmapped=cell.kind.id==='cme_qzx_row';
    if(cell.owned)assert.equal(menu,cell.art?PNG:null,name);
    else if(!cell.show||!cell.global)assert.equal(menu,null,name);
    else if(unmapped)assert.equal(menu,cell.art?PNG:null,name);
    else {
      assert.ok(menu&&menu!==PNG,name);
      reloadIcon??=menu;
      assert.equal(menu,reloadIcon,name);
    }
    if(unmapped)assert.equal(gallery,null,'no guessed icon is marked: '+name);
    f.ui.destroy();
  }
  assert.ok(reloadIcon,'Reload has an exact icon');
});
test('row-icon matrix: Save Icon with nothing changed saves nothing and keeps a mod\'s ownership',()=>{
  for(const cell of MATRIX){
    const f=matrixFixture(cell);const before=serializeState(f.state);
    action(f,cell.kind.id,'icon').click();f.el.querySelector('[data-icon-action="save"]').click();
    assert.equal(f.saves,0,cellName(cell));assert.equal(serializeState(f.state),before,cellName(cell));
    assert.equal(f.el.querySelector('[data-icon-editor]'),null,'the editor closes');
    f.ui.destroy();
  }
});
test('row-icon matrix: after changing Show This Icon, the preview is what the menu shows once saved',async()=>{
  for(const cell of MATRIX){
    const name=cellName(cell),key=cell.kind.id;
    const f=matrixFixture(cell);action(f,key,'icon').click();
    const box=f.el.querySelector('.cme-icon-preview'),toggle=f.el.querySelector('[data-icon-show]');
    toggle.checked=!toggle.checked;fire(f,toggle,'change');const preview=previewShows(box),gallery=galleryShows(f),button=rowButtonShows(f,key);
    if(preview!==null&&preview!==PNG)assert.equal(gallery,preview,'the gallery marks the icon the preview shows: '+name);
    assert.equal(button.muted,preview===null,'the row button follows the draft: '+name);if(preview!==null)assert.equal(button.src,preview,'row button: '+name);
    assert.ok(!f.el.querySelector('[data-icon-editor] .cme-help').textContent.includes('from its mod'),'the help no longer credits the mod: '+name);
    f.el.querySelector('[data-icon-action="save"]').click();assert.equal(f.saves,1,name);
    const saved=f.state.roots.content.records[key];assert.equal(saved.iconOwner,undefined,'a real change ends the mod\'s ownership');
    assert.equal(await menuShows(saved,f.state.options,cell.art,cell.kind),preview,name);
    assert.equal(gallery,await galleryShould(saved,f.state.options,cell.art,cell.kind),'gallery after the change: '+name);
    const after=rowButtonShows(f,key);assert.equal(after.muted,preview===null,'the saved row button: '+name);if(preview!==null)assert.equal(after.src,preview,name);
    f.ui.destroy();
  }
});
test('the row button and the editor help follow the draft, and go back on Cancel (Codex re-check of c1e8606)',()=>{
  const kind=ROW_KINDS[0],f=matrixFixture({kind,owned:true,art:true,show:true,global:true}),key=kind.id;
  const help=()=>f.el.querySelector('[data-icon-editor] .cme-help')?.textContent||'';
  assert.deepEqual(rowButtonShows(f,key),{src:PNG,muted:false},'the mod\'s artwork, shown');
  action(f,key,'icon').click();assert.match(help(),/from its mod/);
  const tile=[...f.el.querySelectorAll('[data-icon-asset]')].find(t=>t.querySelector('img'));tile.click();
  const picked=tile.querySelector('img').getAttribute('src');
  assert.deepEqual(rowButtonShows(f,key),{src:picked,muted:false},'the row button shows the chosen icon');
  assert.doesNotMatch(help(),/from its mod/,'the help no longer says the icon comes from the mod');
  const toggle=f.el.querySelector('[data-icon-show]');toggle.checked=false;fire(f,toggle,'change');
  assert.deepEqual(rowButtonShows(f,key),{src:picked,muted:true},'hidden: drawn muted');
  f.el.querySelector('[data-icon-action="cancel"]').click();
  assert.equal(f.el.querySelector('[data-icon-editor]'),null,'the editor closes');
  assert.deepEqual(rowButtonShows(f,key),{src:PNG,muted:false},'Cancel puts back the saved row');
  assert.equal(f.saves,0);f.ui.destroy();
});
test('the gallery marks the resolved icon for a saved choice, not the raw choice (Codex re-check of 3c673b1)',async()=>{
  const kind=ROW_KINDS[0],key=kind.id;
  // A saved Built-in icon missing from the catalogue: the menu falls back, and the gallery marks that fallback.
  {const f=savedChoiceFixture({kind,owned:false,art:false,global:true},{kind:'asset',pack:'zen',id:'cme-no-such-icon'});
   const saved={...f.state.roots.content.records[key]},menu=await menuShows(saved,f.state.options,false,kind);
   action(f,key,'icon').click();assert.equal(previewShows(f.el.querySelector('.cme-icon-preview')),menu,'the preview shows the fallback');
   assert.equal(galleryShows(f),await galleryShould(saved,f.state.options,false,kind),'the gallery marks what the menu shows');
   if(menu!==null)assert.equal(galleryShows(f),menu);f.ui.destroy();}
  // A mod still owns the row over a saved Copy choice: the menu shows the mod's artwork, so the gallery marks nothing.
  {const f=savedChoiceFixture({kind,owned:true,art:true,global:true},{kind:'asset',pack:'zen',id:'edit-copy'});
   const saved={...f.state.roots.content.records[key]};assert.equal(await menuShows(saved,f.state.options,true,kind),PNG,'the menu keeps the mod\'s artwork');
   action(f,key,'icon').click();assert.equal(galleryShows(f),null,'no tile is marked while the mod keeps the row');
   // Clicking the saved tile is a real choice: it is marked, and Save ends the mod's ownership (Codex re-check of ba8ddfb).
   const tile=f.el.querySelector('[data-icon-pack="zen"][data-icon-asset="edit-copy"]');assert.ok(tile,'the saved icon has a tile');tile.click();
   assert.equal(galleryShows(f),tile.querySelector('img').getAttribute('src'),'the clicked tile is marked');
   f.el.querySelector('[data-icon-action="save"]').click();assert.equal(f.saves,1,'Save writes the choice');
   assert.equal(f.state.roots.content.records[key].iconOwner,undefined,'the mod no longer owns the row');f.ui.destroy();}
});

test('Automatic never invents an icon for a saved extension command after its popup closes',t=>{
  const key='sample_tools-menuitem-_copy_new';
  const initial=mergeInventory(createState(),'content',[{key,kind:'command',parentKey:null}]);
  initial.roots.content.records[key].name='Add login';
  const f=fixture({initial,realIcons:true});
  t.after(()=>{f.ui.destroy();f.dom.window.close();});
  assert.equal(action(f,key,'icon').querySelector('img'),null);
  action(f,key,'icon').click();
  f.el.querySelector('[data-icon-action="automatic"]').click();
  assert.ok(noIcon(f.el.querySelector('.cme-icon-preview')));
  assert.equal(f.saves,0);
});

test('identical Zen artwork shares one tile, search terms and selection without rewriting saved choices',t=>{
  const initial=mergeInventory(createState(),'content',items);
  initial.roots.content.records.copy.icon={kind:'asset',pack:'zen',id:'remove-tab'};
  const f=fixture({initial,realIcons:true});
  t.after(()=>{f.ui.destroy();f.dom.window.close();});
  const tiles=()=>[...f.el.querySelectorAll('[data-icon-asset]')];
  const search=value=>{const field=f.el.querySelector('.cme-gallery input');field.value=value;fire(f,field,'input');};
  action(f,'copy','icon').click();
  assert.equal(tiles().length,284);
  assert.equal(tiles().filter(t=>t.dataset.iconPack==='fluent').length,153);
  assert.equal(tiles().filter(t=>t.matches('[aria-pressed=true]')).length,1);
  const select=f.el.querySelector('.cme-gallery select');
  select.value='zen';fire(f,select,'change');
  assert.equal(tiles().length,131);
  for(const query of ['close all','remove tab']){
    search(query);
    assert.deepEqual(tiles().map(tile=>tile.dataset.iconAsset),['close']);
    assert.equal(tiles()[0].getAttribute('aria-pressed'),'true');
  }
  f.el.querySelector('[data-icon-action="save"]').click();
  assert.equal(f.saves,0);
  assert.equal(f.state.roots.content.records.copy.icon.id,'remove-tab');
  action(f,'copy','icon').click();
  const pack=f.el.querySelector('.cme-gallery select');
  pack.value='zen';fire(f,pack,'change');
  search('zoom out');
  assert.equal(tiles().length,1);
  tiles()[0].click();
  search('unpin');
  assert.equal(tiles().length,1);
  assert.equal(tiles()[0].getAttribute('aria-pressed'),'true');
  f.el.querySelector('[data-icon-action="save"]').click();
  assert.equal(f.state.roots.content.records.copy.icon.id,'unpin');
});

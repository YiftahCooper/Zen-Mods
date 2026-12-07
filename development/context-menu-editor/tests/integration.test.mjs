import test from 'node:test';
import assert from 'node:assert/strict';
import {makeDOM} from './dom.mjs';
import {createStore} from '../src/store.mjs';
let bridgeAPI,entryAPI;
try{bridgeAPI=await import('../src/sine-settings.mjs');}catch{}
try{entryAPI=await import('../src/entry.mjs');}catch{}
function preferences() {
 const data=new Map(),observers=new Set();
 return {getStringPref:(key,fallback='')=>data.get(key)??fallback,setStringPref(key,value){data.set(key,value);for(const observer of observers)observer.observe(null,'nsPref:changed',key);},addObserver(_key,observer){observers.add(observer);},removeObserver(_key,observer){observers.delete(observer);}};
}
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
test('Sine dialog rebuild remounts once and closing cancels drafts without saving',async()=>{
 assert.ok(bridgeAPI,'The Sine settings bridge must exist.');
 const dom=makeDOM('<div mod-id="context-menu-editor"><button class="sineItemConfigureButton"></button><dialog><div class="sineItemPreferenceDialogContent"></div></dialog></div>');
 let mounts=0,destroys=0,resets=0;
 const options={store:{},registry:{},icons:{},createUI(window){mounts++;const element=window.document.createElement('section');return {element,destroy(){destroys++;element.remove();},reset(){resets++;},refresh(){}};}};
 const bridge=bridgeAPI.createSineSettingsBridge(dom.window,options);
 assert.equal(mounts,1);
 const dialog=dom.window.document.querySelector('dialog');dialog.dispatchEvent(new dom.window.Event('close'));assert.equal(resets,1);
 const old=dom.window.document.querySelector('.sineItemPreferenceDialogContent'),next=old.cloneNode(false);old.replaceWith(next);await tick();
 assert.equal(mounts,2);assert.equal(destroys,1);assert.equal(next.children.length,1);
 bridge.destroy();await tick();assert.equal(destroys,2);assert.equal(next.children.length,0);dom.window.close();
});
test('browser entry reload leaves one original-node controller and releases observers on unload',async()=>{
 assert.ok(entryAPI,'The packaged browser entry must exist.');
 const dom=makeDOM('<menupopup id="contentAreaContextMenu"><menuitem id="context-copy" label="Copy"></menuitem></menupopup>');
 dom.reconfigure({url:'chrome://browser/content/browser.xhtml'});
 const prefs=preferences(),services={prefs};
 const first=entryAPI.startContextMenuEditor(dom.window,{Services:services});
 const second=entryAPI.startContextMenuEditor(dom.window,{Services:services});
 assert.equal(first.disposed,true);assert.equal(dom.window.__contextMenuEditor,second);
 const popup=dom.window.document.getElementById('contentAreaContextMenu');
 popup.dispatchEvent(new dom.window.Event('popupshowing',{bubbles:true,cancelable:true}));await tick();
 assert.equal(popup.querySelectorAll('#context-copy').length,1);assert.ok(second.controller.getInventory()[0].items.some(item=>item.key==='context-copy'));
 second.unload();await tick();assert.equal(dom.window.__contextMenuEditor,undefined);assert.equal(popup.querySelectorAll('[data-cme-owned]').length,0);
 dom.window.close();
});
test('b22 migration: a browser window backs up the old settings, then drops only the unedited menus',async()=>{
 const {createState,mergeInventory,updateItem,serializeState}=await import('../src/model.mjs');
 const dom=makeDOM('<menupopup id="contentAreaContextMenu"><menuitem id="context-copy" label="Copy"></menuitem><menuitem id="context-paste" label="Paste"></menuitem></menupopup><menupopup id="tabContextMenu"><menuitem id="context_reloadTab" label="Reload"></menuitem><menuitem id="context_closeTab" label="Close"></menuitem></menupopup>');
 dom.reconfigure({url:'chrome://browser/content/browser.xhtml'});
 const row=(key)=>({key,kind:'command',label:key,parentKey:null,available:true});
 // As 0.2.10 saved it: both menus, only the tab menu edited.
 let old=mergeInventory(createState(),'contentAreaContextMenu',[row('context-copy'),row('context-paste')]);
 old=mergeInventory(old,'tabContextMenu',[row('context_reloadTab'),row('context_closeTab')]);
 old=updateItem(old,'tabContextMenu','context_closeTab',{name:'Close it'});
 const prefs=preferences(),oldRaw=serializeState(old);prefs.setStringPref('extension.context-menu-editor.settings',oldRaw);
 const files=new Map(),saved=globalThis.PathUtils,io=globalThis.IOUtils;
 globalThis.PathUtils={profileDir:'/profile',join:(...parts)=>parts.join('/')};
 globalThis.IOUtils={exists:async path=>files.has(path),writeUTF8:async(path,text,{mode}={})=>{if(mode==='create'&&files.has(path))throw Error('exists');files.set(path,text);}};
 try{
  const owner=entryAPI.startContextMenuEditor(dom.window,{Services:{prefs}});
  for(const id of ['contentAreaContextMenu','tabContextMenu'])dom.window.document.getElementById(id).dispatchEvent(new dom.window.Event('popupshowing',{bubbles:true,cancelable:true}));
  await new Promise(resolve=>setTimeout(resolve,3300));
  const now=JSON.parse(prefs.getStringPref('extension.context-menu-editor.settings'));
  assert.equal(files.get('/profile/context-menu-editor-settings-backup.json'),oldRaw,'the old value is backed up first');
  assert.deepEqual(Object.keys(now.roots),['tabContextMenu'],'the unedited page menu is no longer saved');
  assert.deepEqual(now.roots.tabContextMenu,JSON.parse(oldRaw).roots.tabContextMenu,'the edited tab menu is unchanged');
  assert.equal(owner.store.canUndo(),false,'the clean-up is not an undo step');
  owner.unload();
 }finally{globalThis.PathUtils=saved;globalThis.IOUtils=io;dom.window.close();}
});
test('b22 migration: without a backup nothing is changed',async()=>{
 const {createState,mergeInventory,serializeState}=await import('../src/model.mjs');
 const dom=makeDOM('<menupopup id="contentAreaContextMenu"><menuitem id="context-copy" label="Copy"></menuitem></menupopup>');
 dom.reconfigure({url:'chrome://browser/content/browser.xhtml'});
 const prefs=preferences(),oldRaw=serializeState(mergeInventory(createState(),'contentAreaContextMenu',[{key:'context-copy',kind:'command',label:'Copy',parentKey:null,available:true}]));
 prefs.setStringPref('extension.context-menu-editor.settings',oldRaw);
 const saved=globalThis.PathUtils,io=globalThis.IOUtils,warn=dom.window.console.warn;dom.window.console.warn=()=>{};
 globalThis.PathUtils={profileDir:'/profile',join:(...parts)=>parts.join('/')};
 globalThis.IOUtils={exists:async()=>false,writeUTF8:async()=>{throw Error('disk full');}};
 try{
  const owner=entryAPI.startContextMenuEditor(dom.window,{Services:{prefs}});
  dom.window.document.getElementById('contentAreaContextMenu').dispatchEvent(new dom.window.Event('popupshowing',{bubbles:true,cancelable:true}));
  await new Promise(resolve=>setTimeout(resolve,3300));
  assert.equal(prefs.getStringPref('extension.context-menu-editor.settings'),oldRaw);
  owner.unload();
 }finally{globalThis.PathUtils=saved;globalThis.IOUtils=io;dom.window.console.warn=warn;dom.window.close();}
});

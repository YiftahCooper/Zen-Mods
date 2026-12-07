import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('removing a shared key in window B cancels window A and rejects its late response',async t=>{
  const source=await readFile(new URL('../define-word.uc.js',import.meta.url),'utf8');
  const topics=new Map(),requests=[];let logins=[{origin:'https://define-word.invalid',httpRealm:'define-word:mw-collegiate',password:'fixture-only-key'}];
  const obs={addObserver(o,topic){if(!topics.has(topic))topics.set(topic,new Set());topics.get(topic).add(o);},removeObserver(o,topic){topics.get(topic)?.delete(o);},notifyObservers(subject,topic,data){for(const o of topics.get(topic)||[])o.observe(subject,topic,data);}};
  const prefs={getStringPref:(k,d)=>k.endsWith('.english')?'mw-collegiate':d,addObserver(){},removeObserver(){}};
  const services={prefs,obs,logins:{isLoggedIn:true,searchLoginsAsync:async criteria=>logins.filter(login=>login.origin===criteria.origin&&login.httpRealm===criteria.httpRealm),removeLoginAsync:async login=>{logins=logins.filter(entry=>entry!==login);}}};
  function makeWindow(settings=false){
    const markup=settings?'<section mod-id="define-word"><button class="sineItemConfigureButton">Configure</button><dialog class="sineItemPreferenceDialog"><div class="sineItemPreferenceDialogContent"></div></dialog></section>':'<div id="mainPopupSet"></div><div id="contentAreaContextMenu"></div><div id="browser"></div>';
    const dom=new JSDOM(markup,{runScripts:'outside-only',url:settings?'about:preferences#sineMods':'https://example.invalid'}),w=dom.window;
    t.after(()=>{w.__defineWord?.unload();dom.window.close();});
    Object.defineProperty(w.document,'readyState',{value:'complete'});
    w.document.createXULElement=tag=>{const n=w.document.createElement(tag);n.openPopup=()=>{};n.hidePopup=()=>n.dispatchEvent(new w.Event('popuphidden'));return n;};
    w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
    w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
    w.Services=services;w.TextDecoder=TextDecoder;w.browsingContext={topChromeWindow:w};
    w.ChromeUtils={importESModule:()=>({acquireSelectionService:()=>({capture:async()=>({rawText:'word',contextId:1,innerWindowId:1}),isCurrent:()=>true,release(){}})})};
    const progress=new Set();w.gBrowser={selectedBrowser:w.document.getElementById('browser'),tabContainer:new w.EventTarget(),addTabsProgressListener:l=>progress.add(l),removeTabsProgressListener:l=>progress.delete(l)};
    w.gContextMenu={selectionInfo:{text:'word'},frameBrowsingContext:{}};
    w.fetch=(url,options)=>new Promise(resolve=>requests.push({url,options,resolve}));
    if(settings)delete w.gBrowser;
    w.eval(source);return w;
  }
  const a=makeWindow(),b=makeWindow(true);
  a.document.getElementById('define-word-menu').dispatchEvent(new a.Event('command'));await tick();
  assert.equal(requests.length,1,'one keyed request supplies the definition and spelling suggestions');
  b.eval(source);assert.equal(b.document.querySelectorAll('[data-define-word-settings]').length,1);await tick();
  const input=b.document.querySelector('input[type=password]');assert.equal(input.value,'fixture-only-key');assert.equal(input.disabled,false);input.value='';input.dispatchEvent(new b.Event('input'));input.dispatchEvent(new b.Event('change'));input.dispatchEvent(new b.Event('blur'));await tick();
  assert.equal(logins.length,0);assert(requests.every(request=>request.options.signal.aborted),'other window must cancel both operations after the shared key is removed');
  for(const request of requests)request.resolve(new Response(JSON.stringify([{hwi:{hw:'word'},fl:'noun',shortdef:['STALE DEFINITION']}])));await tick();await tick();
  assert(!a.document.getElementById('define-word-panel').textContent.includes('STALE DEFINITION'));
  a.__defineWord.unload();b.__defineWord.unload();assert.equal([...topics.values()].reduce((n,set)=>n+set.size,0),0);
});

test('0.3.9: a saved Lexicala key is deleted after startup or, when the passwords are locked, once they are unlocked; never with a prompt',async t=>{
  const source=await readFile(new URL('../define-word.uc.js',import.meta.url),'utf8');
  const topics=new Map(),lexicala={origin:'https://define-word.invalid',httpRealm:'define-word:lexicala-he',password:'fixture-lexicala-key'},mw={origin:'https://define-word.invalid',httpRealm:'define-word:mw-collegiate',password:'fixture-mw-key'};
  let logins=[lexicala,mw],searches=0;
  const obs={addObserver(o,topic){if(!topics.has(topic))topics.set(topic,new Set());topics.get(topic).add(o);},removeObserver(o,topic){topics.get(topic)?.delete(o);},notifyObservers(subject,topic,data){for(const o of [...(topics.get(topic)||[])])o.observe(subject,topic,data);}};
  const prefs={getStringPref:(k,d)=>d,clearUserPref(){},addObserver(){},removeObserver(){}};
  const logins$={isLoggedIn:false,searchLoginsAsync:async criteria=>{searches++;return logins.filter(login=>login.origin===criteria.origin&&login.httpRealm===criteria.httpRealm);},removeLoginAsync:async login=>{logins=logins.filter(entry=>entry!==login);}};
  const unlockObservers=()=>topics.get('passwordmgr-crypto-login')?.size||0;
  function makeWindow(){
    const dom=new JSDOM('<div id="mainPopupSet"></div><div id="contentAreaContextMenu"></div><div id="browser"></div>',{runScripts:'outside-only',url:'https://example.invalid'}),w=dom.window;
    t.after(()=>{w.__defineWord?.unload();dom.window.close();});
    Object.defineProperty(w.document,'readyState',{value:'complete'});
    w.document.createXULElement=tag=>{const n=w.document.createElement(tag);n.openPopup=()=>{};n.hidePopup=()=>{};return n;};
    w.Services={prefs,obs,logins:logins$};w.TextDecoder=TextDecoder;w.browsingContext={topChromeWindow:w};
    const idle=[];w.requestIdleCallback=callback=>idle.push(callback);w.cancelIdleCallback=()=>{};w.runIdle=()=>{for(const callback of idle.splice(0))callback();};
    w.ChromeUtils={importESModule:()=>({acquireSelectionService:()=>({capture:async()=>null,isCurrent:()=>true,release(){}})})};
    w.gBrowser={selectedBrowser:w.document.getElementById('browser'),tabContainer:new w.EventTarget(),addTabsProgressListener(){},removeTabsProgressListener(){}};
    w.fetch=()=>new Promise(()=>{});
    w.eval(source);return w;
  }
  const a=makeWindow();
  assert.equal(searches,0,'nothing runs before the browser is idle');
  a.runIdle();await tick();
  assert.deepEqual(logins,[lexicala,mw],'locked passwords: nothing is read or removed');assert.equal(searches,0);
  assert.equal(unlockObservers(),1,'the window waits for Firefox to unlock its passwords');
  logins$.isLoggedIn=true;obs.notifyObservers(null,'passwordmgr-crypto-login');await tick();await tick();
  assert.deepEqual(logins,[mw],'unlocking deletes the Lexicala key and keeps the Merriam-Webster key');
  assert.equal(unlockObservers(),0,'the window stops waiting once it has looked');
  const b=makeWindow();b.runIdle();await tick();await tick();
  assert.deepEqual(logins,[mw]);assert.equal(unlockObservers(),0,'an unlocked store is checked once at startup');
  logins$.isLoggedIn=false;const c=makeWindow();assert.equal(unlockObservers(),1);c.__defineWord.unload();
  assert.equal(unlockObservers(),0,'unloading a window removes its unlock observer');
  a.__defineWord.unload();b.__defineWord.unload();assert.equal([...topics.values()].reduce((n,set)=>n+set.size,0),0);
});

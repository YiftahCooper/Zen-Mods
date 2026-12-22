import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {spaceThemeMarker} from '../scripts/better-zen-folders.uc.mjs';
const source=await readFile(new URL('../scripts/better-zen-folders.uc.mjs',import.meta.url),'utf8');
const cssSource=await readFile(new URL('../chrome.css',import.meta.url),'utf8');
const modulePath=process.env.BZF_PLAYWRIGHT_MODULE;

for (const workspace of [
  {uuid:'empty',name:'',icon:''},
  {uuid:'named',name:'Alpha',icon:''},
  {uuid:'missing',name:'Beta'},
  {uuid:'failed',name:'Gamma',icon:'data:image/png;base64,invalid'},
]) test(`Space decoration uses an empty default glyph without changing saved state: ${workspace.uuid}`,{skip:!modulePath},async()=>{
  const {chromium}=createRequire(import.meta.url)(modulePath),browser=await chromium.launch({headless:true});
  try {
    const page=await browser.newPage();await page.route('**/*',route=>route.abort());
    const result=await page.evaluate(async({source,workspace})=>{
      const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
      const {SpaceMoveMenuManager}=await import(url);URL.revokeObjectURL(url);
      Object.freeze(workspace);
      document.body.innerHTML='<menupopup><menuitem label="native label" command="native-move"></menuitem></menupopup>';
      const popup=document.querySelector('menupopup'),item=popup.firstElementChild;
      item.setAttribute('zen-workspace-id',workspace.uuid);
      let enabled=true;
      const manager=new SpaceMoveMenuManager({document,gZenWorkspaces:{getWorkspaceFromId:()=>workspace}},
        {get:()=>enabled});
      manager.folderPopup=popup;manager.decorate();
      const image=item.querySelector('img');
      if(image)await new Promise(resolve=>{
        if(image.complete)resolve();else image.addEventListener('error',resolve,{once:true});
      });
      const glyph=item.querySelector('.better-zen-folders-space-icon');
      const fallback=glyph.querySelector('.better-zen-folders-space-default-icon');
      const decorated={count:glyph.children.length,tag:fallback?.localName,text:glyph.textContent,
        hidden:fallback?.getAttribute('aria-hidden'),images:glyph.querySelectorAll('img').length,
        label:item.getAttribute('label'),command:item.getAttribute('command')};
      manager.decorate(); // Reopening must not accumulate default glyphs.
      const nextImage=item.querySelector('img');
      if(nextImage)nextImage.dispatchEvent(new Event('error'));
      const repeated=item.querySelectorAll('.better-zen-folders-space-default-icon').length;
      enabled=false;manager.decorate();
      const off={children:item.children.length,nodes:manager.decorations.get(item).nodes.length};
      manager.clearDecoration();
      return {decorated,repeated,off,restored:item.getAttribute('label'),workspace};
    },{source,workspace});
    assert.deepEqual(result.decorated,{count:1,tag:'svg',text:'',hidden:'true',images:0,
      label:workspace.name,command:'native-move'});
    assert.equal(result.repeated,1);
    assert.deepEqual(result.off,{children:0,nodes:0},'decoration-off mode owns no glyph nodes');
    assert.equal(result.restored,'native label');
    assert.deepEqual(result.workspace,workspace,'decoration must not persist a fallback icon');
  }finally{await browser.close();}
});

for (const [name, entries, expected] of [
  ['solid RGB', [{c:[12,34,56]}], 'rgb(12, 34, 56)'],
  ['custom', [{c:'#ab1234',isCustom:true}], '#ab1234'],
  ['mixed gradient', [{c:'#ab1234'}, {c:[12,34,56]}], 'linear-gradient(180deg, #ab1234, rgb(12, 34, 56))'],
  ['empty', [], null], ['absent', undefined, null], ['malformed', [{c:[12,34]}], null],
  ['out of range', [{c:[12,34,999]}], null], ['unsafe CSS', [{c:'url(secret)'}], null],
]) test(`Space palette preview: ${name}`,()=>{
  const css={supports:(property,value)=>property==='color'&&/^#[a-f0-9]{6}$/i.test(value)};
  const theme={gradientColors:entries};const before=JSON.stringify(theme);
  assert.equal(spaceThemeMarker({theme},css),expected);assert.equal(JSON.stringify(theme),before);
});

test("a folder's native Move to Space rows are decorated and restored without replacing commands",{skip:!modulePath},async()=>{
  const {chromium}=createRequire(import.meta.url)(modulePath),browser=await chromium.launch({headless:true});
  try {
    const page=await browser.newPage(); await page.route('**/*',r=>r.abort());
    const result=await page.evaluate(async ({source,cssSource})=>{
      const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'})),api=await import(url);URL.revokeObjectURL(url);
      document.body.innerHTML=`<menupopup id="tabContextMenu"><menu id="context_moveTabOptions" label="Move Tab"><menupopup id="moveTabOptionsMenu"><menu label="Alpha"></menu></menupopup></menu></menupopup><menupopup id="zenFolderActions"><menu id="context_zenChangeFolderSpace" label="Change Space" data-l10n-id="folder-native"><menupopup></menupopup></menu></menupopup>`;
      const style=document.createElement('style');style.textContent='menuitem{display:flex;align-items:center}.menu-icon{display:block;width:16px;height:16px}'+cssSource;document.head.appendChild(style);
      const tab=document.getElementById('tabContextMenu'),before=tab.innerHTML;
      const command=document.getElementById('context_zenChangeFolderSpace'),folder=command.firstElementChild;
      const spaces=[{uuid:'a',name:'Alpha',icon:'🌿',theme:{gradientColors:[{c:'red',isCustom:true},{c:'blue',isCustom:true}]}}];
      let calls=0;const vals={decorateMoveToFolderMenu:true},subs=new Map();
      const preferences={get:n=>vals[n],subscribe:(n,fn)=>{subs.set(n,fn);return()=>subs.delete(n);}};
      const f=document.createElement('menuitem');f.setAttribute('zen-workspace-id','a');f.setAttribute('label','🌿  Alpha');f.setAttribute('image','original.svg');f.setAttribute('type','radio');f.setAttribute('checked','true');f.innerHTML='<img class="menu-icon"><label class="menu-text"></label>';f.addEventListener('command',()=>calls++);folder.appendChild(f);
      const manager=new api.SpaceMoveMenuManager({document,gZenWorkspaces:{getWorkspaceFromId:id=>spaces.find(w=>w.uuid===id)},CSS,console},preferences);manager.start();
      const show=n=>n.dispatchEvent(new Event('popupshowing',{bubbles:true}));show(tab);show(folder);
      f.dispatchEvent(new Event('command',{bubbles:true}));
      const strip=()=>f.querySelector('.better-zen-folders-space-colour')?.style.background??null;
      const on={label:f.getAttribute('label'),strip:strip(),check:f.getAttribute('checked'),image:f.getAttribute('image'),
        slot:getComputedStyle(f.querySelector('.menu-icon')).display,pointer:getComputedStyle(f.querySelector('.better-zen-folders-space-icon')).pointerEvents,name:command.getAttribute('label')};
      vals.decorateMoveToFolderMenu=false;subs.get('decorateMoveToFolderMenu')();const plain=strip();
      manager.destroy();manager.destroy();
      return {on,plain,calls,tabUntouched:tab.innerHTML===before,after:[f.getAttribute('label'),f.getAttribute('image'),command.getAttribute('label'),command.getAttribute('data-l10n-id')],subs:subs.size};
    },{source,cssSource});
    assert.match(result.on.strip,/linear-gradient/);delete result.on.strip;
    assert.notEqual(result.on.slot,'none','native check slot is not hidden by decoration');delete result.on.slot;
    assert.deepEqual(result.on,{label:'Alpha',check:'true',image:null,pointer:'none',name:'Move to Space'});
    assert.equal(result.plain,null);assert.equal(result.calls,1);assert.equal(result.tabUntouched,true);
    assert.deepEqual(result.after,['🌿  Alpha','original.svg','Change Space','folder-native']);assert.equal(result.subs,0);
  }finally{await browser.close();}
});

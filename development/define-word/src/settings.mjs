import {providers} from './providers/registry.mjs';
import {DEFAULT_BINDING,validateBinding,bindingLabel,findConflict} from './shortcut.mjs';
export const PREF='extension.define-word.';
export function validTextSize(value){const size=Number(value);return Number.isFinite(size)&&size>=10&&size<=32;}
export function normalizeTextSize(value){return validTextSize(value)?Number(value):14;}
export function readSettings(prefs){
  const english=prefs.getStringPref(`${PREF}english`,'wiktionary-en'),hebrew=prefs.getStringPref(`${PREF}hebrew`,'academy-he');
  let shortcut;try{const raw=prefs.getStringPref(`${PREF}shortcut`,JSON.stringify(DEFAULT_BINDING));shortcut=raw.trim()?validateBinding(JSON.parse(raw)):null;}catch{shortcut=null;}
  const textSize=normalizeTextSize(prefs.getStringPref(`${PREF}text-size`,'14'));
  return {englishProvider:providers.get(english)?.language==='en'?english:'wiktionary-en',hebrewProvider:providers.get(hebrew)?.language==='he'?hebrew:'academy-he',shortcut,showIcon:prefs.getBoolPref?.(`${PREF}show-icon`,true)??true,textSize};
}
// Runs once per window at startup. A dictionary default the settings window can't
// show goes back to the default: Lexicala (removed in 0.3.9), and the blank
// "None" entry that Sine's lists offered before 0.4.0 (it already meant the default).
export function migrateSettings(prefs){
  for(const [name,language] of [['english','en'],['hebrew','he']]){
    try{const value=prefs.getStringPref(`${PREF}${name}`,'');if(prefs.prefHasUserValue?.(`${PREF}${name}`)&&providers.get(value)?.language!==language)prefs.clearUserPref(`${PREF}${name}`);}catch{}
  }
}
export function saveSettings(prefs,settings){
  if(providers.get(settings.englishProvider)?.language!=='en'||providers.get(settings.hebrewProvider)?.language!=='he')throw new Error('Choose a dictionary for the selected language.');
  const binding=validateBinding(settings.shortcut);
  prefs.setStringPref(`${PREF}english`,settings.englishProvider);prefs.setStringPref(`${PREF}hebrew`,settings.hebrewProvider);prefs.setStringPref(`${PREF}shortcut`,JSON.stringify(binding));
}
export function createSettingsControls(window,{prefs,credentials,onCredentialsChanged,browserWindow=()=>window}){
  const {document}=window;
  const el=(tag,value)=>{const n=document.createElementNS('http://www.w3.org/1999/xhtml',tag);if(value!==undefined)n.textContent=value;return n;};
  const root=el('div');root.dataset.defineWordSettings='';root.className='dw-settings';
  let binding=readSettings(prefs).shortcut,recording=false,disposed=false;
  // 0.4.0: a slider with a live sample drawn the way the popup draws its text
  // (Zen's menu font, the heading 1.35 times larger), in place of a number box.
  // It keeps the existing string preference. Half-pixel steps, so a half size
  // saved by an older version (such as 15.5) can be chosen again after a move.
  const sizeRow=el('div');sizeRow.className='dw-setting-row dw-size-row';
  const sizeLabel=el('label','Popup Text Size'),sizeInput=el('input'),sizeValue=el('output');sizeInput.id='dw-text-size';sizeLabel.htmlFor=sizeInput.id;sizeInput.type='range';sizeInput.min='10';sizeInput.max='32';sizeInput.step='0.5';
  sizeValue.id='dw-text-size-value';sizeValue.htmlFor=sizeInput.id;
  const sizeHelp=el('p','The sample below shows the popup\'s text at the chosen size. Headings and buttons grow with it. Saved when you let go of the slider.');sizeHelp.id='dw-text-size-help';
  const sizeStatus=el('p');sizeStatus.id='dw-text-size-status';sizeStatus.dataset.textSizeStatus='';sizeStatus.setAttribute('role','status');sizeStatus.setAttribute('aria-live','polite');sizeInput.setAttribute('aria-describedby',`${sizeHelp.id} ${sizeStatus.id}`);
  const sample=el('div');sample.className='dw-size-sample';sample.setAttribute('aria-hidden','true');sample.append(el('div','Resilient'),el('div','1. Able to recover quickly from difficulties.'));sample.firstChild.className='dw-size-sample-head';
  const sliderLine=el('div');sliderLine.className='dw-size-slider';sliderLine.append(sizeInput,sizeValue);
  sizeLabel.append(sliderLine);sizeRow.append(sizeLabel);root.append(sizeRow,sizeHelp,sample,sizeStatus);
  function showTextSize(value){const size=normalizeTextSize(value);sample.style.fontSize=`${size}px`;sizeValue.textContent=`${size} px${size===14?' (default)':''}`;}
  // The sample takes the popup's own colours (Zen's panel colours), copied from the
  // popup in the browser window; without it, the stylesheet's panel-colour fallback.
  function paintSample(){
    try{const bw=browserWindow(),shell=bw?.document?.querySelector('#define-word-panel .dw-shell');if(!shell)return;const cs=bw.getComputedStyle(shell);sample.style.color=cs.color;sample.style.backgroundColor=cs.backgroundColor;}catch{}
  }
  const scheme=window.matchMedia?.('(prefers-color-scheme: dark)');scheme?.addEventListener?.('change',paintSample);
  function commitTextSize(){
    if(disposed)return;
    showTextSize(sizeInput.value);
    if(!validTextSize(sizeInput.value)){sizeInput.setAttribute('aria-invalid','true');sizeStatus.textContent='Choose a size from 10 to 32 px. The saved text size has not changed.';return;}
    try{prefs.setStringPref(`${PREF}text-size`,String(Number(sizeInput.value)));sizeInput.setAttribute('aria-invalid','false');sizeStatus.textContent='';}
    catch{sizeInput.setAttribute('aria-invalid','true');sizeStatus.textContent='Could not save the text size. Move the slider to try again.';}
  }
  sizeInput.addEventListener('input',()=>showTextSize(sizeInput.value));sizeInput.addEventListener('change',commitTextSize);
  const error=el('p');error.setAttribute('role','status');error.setAttribute('aria-live','polite');
  root.append(el('h3','Keyboard Shortcut'),el('p','Select a word on a page and press these keys to look it up. A new shortcut is saved as soon as you press it.'));
  const shortcutRow=el('div');shortcutRow.className='dw-setting-row';root.append(shortcutRow);
  const label=el('label','Current Shortcut'),field=el('input');field.readOnly=true;field.value=bindingLabel(binding);label.append(field);shortcutRow.append(label);
  const actions=el('div');actions.className='dw-actions';
  const record=el('button','Record new shortcut'),disable=el('button','Turn off'),restore=el('button',`Reset to ${bindingLabel(DEFAULT_BINDING)}`);
  for(const button of [record,disable,restore])button.type='button';actions.append(record,disable,restore);shortcutRow.append(actions);
  // Shortcut messages appear right under the shortcut buttons, not at the end of the dialog.
  error.dataset.shortcutStatus='';root.append(error);
  // 0.4.0: every change saves at once; there is no separate Save step.
  function commitShortcut(next,message){
    const problem=findConflict(browserWindow(),next);if(problem)throw new Error(problem);
    prefs.setStringPref(`${PREF}shortcut`,JSON.stringify(validateBinding(next)));binding=next;field.value=bindingLabel(binding);error.textContent=message;
  }
  function stopRecording(){if(!recording)return;recording=false;field.value=bindingLabel(binding);}
  // Any refused key ends recording: the box shows the saved shortcut again and the
  // message says why.
  function refuse(problem){stopRecording();field.value=bindingLabel(binding);error.textContent=problem.message;}
  record.addEventListener('click',()=>{recording=true;error.textContent='';field.value='Press the new keys… (Esc cancels)';field.focus();});
  field.addEventListener('blur',stopRecording);
  field.addEventListener('keydown',event=>{
    if(!recording)return;
    // Tab (and Shift+Tab) moves on as usual and cancels recording.
    if(event.key==='Tab'&&!event.ctrlKey&&!event.altKey&&!event.metaKey){stopRecording();return;}
    event.preventDefault();event.stopPropagation();
    if(event.key==='Escape'){stopRecording();return;}
    if(event.isComposing||event.getModifierState?.('AltGraph'))return;
    if(['Control','Alt','Shift','Meta','OS'].includes(event.key))return;
    try{const next=validateBinding({code:event.code,ctrl:event.ctrlKey,alt:event.altKey,shift:event.shiftKey,meta:event.metaKey});stopRecording();commitShortcut(next,`Shortcut saved: ${bindingLabel(next)}.`);}
    catch(problem){refuse(problem);}
  });
  disable.addEventListener('click',()=>{recording=false;try{commitShortcut(null,'Shortcut turned off. Right-click a selected word to use Define.');}catch(problem){error.textContent=problem.message;}});
  restore.addEventListener('click',()=>{recording=false;try{commitShortcut({...DEFAULT_BINDING},`Shortcut saved: ${bindingLabel(DEFAULT_BINDING)}.`);}catch(problem){field.value=bindingLabel(binding);error.textContent=problem.message;}});
  root.append(el('h3','Merriam-Webster API Keys'),el('p','Only the two Merriam-Webster dictionaries need a key, a separate one for each; every other dictionary works without one. A key is saved when you leave its box, in Zen\'s saved passwords. Clear the box to remove it.'));
  const keyControls=[];
  for(const id of ['mw-collegiate','mw-learners']){
    const group=el('div');group.className='dw-setting-row';root.append(group);
    const providerLabel=providers.get(id).label,row=el('label',providerLabel+' API Key'),input=el('input');input.id=`dw-key-${id}`;row.htmlFor=input.id;input.type='password';input.autocomplete='off';input.maxLength=512;input.placeholder='Paste a key; clear to remove';
    const keyField=el('div');keyField.className='dw-key-field';row.append(keyField);keyField.append(input);group.append(row);
    const reveal=el('button');reveal.type='button';reveal.className='dw-key-reveal';
    const eye=document.createElementNS('http://www.w3.org/2000/svg','svg');eye.setAttribute('viewBox','0 0 24 24');eye.setAttribute('aria-hidden','true');
    for(const data of ['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z','M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0']){const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',data);eye.append(path);}reveal.append(eye);keyField.append(reveal);
    const status=el('p');status.dataset.keyStatus=id;status.id=`dw-key-status-${id}`;status.setAttribute('role','status');status.setAttribute('aria-live','polite');input.setAttribute('aria-describedby',status.id);row.append(status);
    function conceal(){input.type='password';reveal.setAttribute('aria-label',`Show ${providerLabel} API key`);reveal.setAttribute('aria-pressed','false');}
    conceal();reveal.addEventListener('click',()=>{const show=input.type==='password';input.type=show?'text':'password';reveal.setAttribute('aria-label',`${show?'Hide':'Show'} ${providerLabel} API key`);reveal.setAttribute('aria-pressed',String(show));});
    let queue=Promise.resolve(),saved='',pending,version=0,requests=0,loaded=false,edited=false;
    input.addEventListener('input',()=>{version++;edited=true;status.textContent='Saved when you leave this box.';});
    function commit(){
      if(disposed||input.disabled||(!loaded&&!edited))return;
      const key=input.value.trim();if(key===pending||(pending===undefined&&loaded&&key===saved))return;
      version++;const request=++requests;pending=key;status.textContent='Saving…';
      const stillCurrent=()=>!disposed&&!input.disabled&&request===requests&&input.value.trim()===key;
      queue=queue.then(async()=>{
        try{if(key)await credentials.set(id,key);else await credentials.remove(id);saved=key;loaded=true;onCredentialsChanged?.(id);if(stillCurrent()){input.value=key;edited=false;status.textContent=key?'Key saved.':'Key removed.';}}
        catch{if(stillCurrent())status.textContent='Could not save the key. If Zen asks for your Primary Password, unlock it, then leave the box to try again.';}
        finally{if(request===requests)pending=undefined;}
      });
    }
    input.addEventListener('change',commit);input.addEventListener('blur',commit);
    async function refresh(){
      conceal();const current=++version;input.disabled=true;status.textContent='Loading saved key…';
      try{await queue;const key=await credentials.get(id);if(disposed||current!==version)return;saved=key||'';input.value=saved;loaded=true;edited=false;pending=undefined;status.textContent='';}
      catch{if(!disposed&&current===version){loaded=false;status.textContent='Could not load the saved key. If you use a Primary Password, unlock it and reopen these settings, or enter the key again.';}}
      finally{if(!disposed&&current===version)input.disabled=false;}
    }
    keyControls.push({input,refresh,conceal});
  }
  const info=el('button','Get a Merriam-Webster API key');info.type='button';info.className='dw-key-help';info.addEventListener('click',()=>browserWindow().openTrustedLinkIn('https://dictionaryapi.com/register/index','tab'));
  const keyLinks=el('div');keyLinks.className='dw-actions';keyLinks.append(info);root.append(keyLinks);
  // Lexicala was removed in 0.3.9. A key saved for it is deleted here, where
  // keys are loaded anyway; this never asks for the Primary Password.
  function reset(){paintSample();void credentials.forgetRetired?.();for(const control of keyControls)void control.refresh();recording=false;const settings=readSettings(prefs);binding=settings.shortcut;sizeInput.value=String(settings.textSize);showTextSize(settings.textSize);sizeInput.setAttribute('aria-invalid','false');sizeStatus.textContent='';field.value=bindingLabel(binding);const conflict=findConflict(browserWindow(),binding);error.textContent=conflict?`This shortcut does nothing right now. ${conflict}`:'';}
  reset();
  return {element:root,reset,destroy(){disposed=true;scheme?.removeEventListener?.('change',paintSample);for(const control of keyControls){control.conceal();control.input.value='';}recording=false;root.remove();}};
}

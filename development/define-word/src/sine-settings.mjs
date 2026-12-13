import {createSettingsControls,readSettings} from './settings.mjs';
import {VERSION} from './version.mjs';

// Sine's built-in preference types cannot securely store API keys or record keys.
// Keep those controls inside this mod's existing Configure dialog.
export function createSineSettingsBridge(window,options){
  const {document}=window;
  let controls,container,dialog,disposed=false;
  const style=document.createElementNS('http://www.w3.org/1999/xhtml','link');
  style.rel='stylesheet';style.href=`chrome://sine/content/define-word/style.css?v=${VERSION}`;
  document.documentElement.append(style);
  const reset=()=>controls?.reset();
  // Sine builds these menus once. The popup may have changed either default
  // since then. XUL updates the label and value without firing a command.
  function syncDictionaries(){
    const {englishProvider,hebrewProvider}=readSettings(options.prefs);
    for(const [language,value] of [['english',englishProvider],['hebrew',hebrewProvider]]){
      const list=container.querySelector(`#extension-define-word-${language} menulist`);
      const item=list?.querySelector(`menuitem[value="${value}"]`);
      if(item)list.selectedItem=item;
    }
  }
  function openRequestedDialog(){
    if(new URL(window.location.href).searchParams.get('defineWordSettings')!=='1'||document.documentElement.hasAttribute('data-define-word-settings-shown'))return;
    const button=container?.closest('[mod-id]')?.querySelector('.sineItemConfigureButton');
    if(!button)return;
    document.documentElement.setAttribute('data-define-word-settings-shown','');button.click();
  }
  function unmount(){dialog?.removeEventListener('close',reset);controls?.destroy();controls=container=dialog=null;}
  function mount(){
    if(disposed)return;
    const next=document.querySelector('[mod-id="define-word"] .sineItemPreferenceDialogContent');
    if(next===container&&controls?.element.isConnected){if(container.lastElementChild!==controls.element)container.append(controls.element);openRequestedDialog();return;}
    unmount();if(!next)return;
    container=next;controls=createSettingsControls(window,options);container.append(controls.element);
    dialog=container.closest('dialog');dialog?.addEventListener('close',reset);
    if(dialog?.open)syncDictionaries();
    openRequestedDialog();
  }
  const observer=new window.MutationObserver(records=>{mount();if(records.some(record=>record.type==='attributes'&&record.target===dialog)&&dialog?.open){syncDictionaries();reset();}});observer.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['open']});mount();
  return {destroy(){if(disposed)return;disposed=true;observer.disconnect();unmount();style.remove();}};
}

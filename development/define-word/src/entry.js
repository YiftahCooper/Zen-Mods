import {providers} from './providers/registry.mjs';
import {createLookupService} from './lookup.mjs';
import {createController} from './controller.mjs';
import {readSettings,PREF} from './settings.mjs';
import {createSineSettingsBridge} from './sine-settings.mjs';
import {createCredentials} from './credentials.sys.mjs';
import {createShortcut} from './shortcut.mjs';
import {VERSION} from './version.mjs';

window.__defineWord?.unload();
const CREDENTIAL_TOPIC='define-word-credentials-changed';
// Only these prefs change live window state. Dictionary choices and the popup
// size are read when used, so their writes need no window-wide refresh.
const SHORTCUT_PREF=`${PREF}shortcut`,OBSERVED_PREFS=[SHORTCUT_PREF,`${PREF}show-icon`,`${PREF}text-size`];
// Firefox announces this topic when its saved passwords are unlocked.
const UNLOCK_TOPIC='passwordmgr-crypto-login';
let controller,shortcut,settingsBridge,observer,credentialObserver,retiredObserver,retiredIdle,disposed=false;
// selection.sys.mjs reads version to tell whether older code still runs here.
const owner={version:VERSION,unload(){
  if(disposed)return;disposed=true;
  window.removeEventListener('load',start);window.removeEventListener('unload',owner.unload);
  if(observer)for(const name of OBSERVED_PREFS)Services.prefs.removeObserver(name,observer);
  if(credentialObserver)Services.obs.removeObserver(credentialObserver,CREDENTIAL_TOPIC);
  stopRetiredCleanup();
  shortcut?.destroy();controller?.destroy();settingsBridge?.destroy();
  if(window.__defineWord===owner)delete window.__defineWord;
}};
window.__defineWord=owner;
window.addEventListener('unload',owner.unload,{once:true});
window.addUnloadListener?.(owner.unload);
function stopRetiredCleanup(){
  if(retiredIdle!==undefined)window.cancelIdleCallback?.(retiredIdle);retiredIdle=undefined;
  if(retiredObserver)Services.obs.removeObserver(retiredObserver,UNLOCK_TOPIC);retiredObserver=null;
}
// Deletes a saved Lexicala key (0.3.9): once the browser is idle after
// startup, and again whenever the saved passwords are unlocked, until it has
// looked once. It never asks for the primary password itself.
function cleanRetiredKeys(credentials){
  retiredObserver={observe(){void credentials.forgetRetired().then(removed=>{if(removed!==null&&!disposed)stopRetiredCleanup();});}};
  Services.obs.addObserver(retiredObserver,UNLOCK_TOPIC);
  const run=()=>{retiredIdle=undefined;retiredObserver?.observe();};
  retiredIdle=window.requestIdleCallback?window.requestIdleCallback(run,{timeout:10000}):(run(),undefined);
}
function start(){
  if(disposed||controller||settingsBridge)return;
  let selection;
  // Lexicala was removed in 0.3.9: a Hebrew default set to it goes back to the default (the Academy).
  try{if(Services.prefs.getStringPref(`${PREF}hebrew`,'')==='lexicala-he')Services.prefs.clearUserPref(`${PREF}hebrew`);}catch{}
  try {
    const credentials=createCredentials(Services.logins,fields=>{
      const login=Cc['@mozilla.org/login-manager/loginInfo;1'].createInstance(Ci.nsILoginInfo);
      login.init(fields.origin,fields.formActionOrigin,fields.httpRealm,fields.username,fields.password,fields.usernameField,fields.passwordField);return login;
    },async()=>{
      // Gecko's own unlock: logging in to the internal key token shows the
      // standard primary-password prompt and throws on cancel (0.3.6).
      await Cc['@mozilla.org/security/internalkeytoken;1'].createInstance(Ci.nsIPKCS11Token).login();
      retiredObserver?.observe();
    });
    cleanRetiredKeys(credentials);
    if(/^about:(preferences|settings)(?:[?#]|$)/.test(window.location.href)){
      settingsBridge=createSineSettingsBridge(window,{prefs:Services.prefs,credentials,
        browserWindow:()=>window.browsingContext?.topChromeWindow||Services.wm.getMostRecentWindow('navigator:browser'),
        onCredentialsChanged:id=>Services.obs.notifyObservers(null,CREDENTIAL_TOPIC,id)});
      return;
    }
    const {acquireSelectionService}=ChromeUtils.importESModule(`chrome://sine/content/define-word/src/selection.sys.mjs?v=${VERSION}`);
    selection=acquireSelectionService();
    const lookup=createLookupService({providers,credentials,fetch:window.fetch.bind(window),timers:window,log:window.console,
      parseDocument:html=>new window.DOMParser().parseFromString('<meta http-equiv="Content-Security-Policy" content="default-src \'none\'">'+html,'text/html')});
    controller=createController(window,{providers,selection,lookup,settings:()=>readSettings(Services.prefs),
      saveProvider(language,id){Services.prefs.setStringPref(`${PREF}${language==='he'?'hebrew':'english'}`,id);},
      loadPopupSize(){try{return JSON.parse(Services.prefs.getStringPref(`${PREF}popup-size`,''));}catch{return null;}},
      savePopupSize(size){Services.prefs.setStringPref(`${PREF}popup-size`,size?JSON.stringify(size):'');},
    });
    // A conflicting shortcut is inactive. Say so once per message in this
    // window's Browser Console; Configure shows the same conflict (0.3.6).
    let reportedConflict='';
    shortcut=createShortcut(window,{binding:readSettings(Services.prefs).shortcut,onInvoke:()=>{void controller.define();},onConflict:message=>{if(!message||message===reportedConflict)return;reportedConflict=message;console.warn(`[Define Word] Keyboard shortcut inactive. ${message} (Sine → Define Word → Configure)`);}});
    observer={observe(_subject,_topic,name){const settings=readSettings(Services.prefs);if(name===SHORTCUT_PREF)shortcut.update(settings.shortcut);else controller.updateAppearance(settings);}};
    for(const name of OBSERVED_PREFS)Services.prefs.addObserver(name,observer);
    credentialObserver={observe(_subject,_topic,id){controller.credentialsChanged(id);}};
    Services.obs.addObserver(credentialObserver,CREDENTIAL_TOPIC);
  }catch(error){
    if(!controller)selection?.release();owner.unload();console.error('[Define Word] Could not initialize browser integration.',error);// Include the cause (0.3.6).
  }
}
if(document.readyState==='complete')start();else window.addEventListener('load',start,{once:true});

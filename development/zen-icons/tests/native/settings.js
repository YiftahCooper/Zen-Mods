// Zen Icons' settings in Sine's real settings page (0.4.5: picker defaults only in Filter).
const done=arguments[arguments.length-1];
(async()=>{
  const w=Services.wm.getMostRecentWindow('navigator:browser');
  const pause=ms=>new Promise(r=>w.setTimeout(r,ms));
  const wait=async(fn,label)=>{for(let i=0;i<200;i++){if(fn())return;await pause(100);}throw Error('Timeout '+label);};
  // Every error logged while the settings page is open and used.
  const errors=[];
  const listener={observe(message){
    try{
      const e=message.QueryInterface(Ci.nsIScriptError);
      if(!(e.flags&Ci.nsIScriptError.warningFlag))errors.push(e.errorMessage+' @ '+e.sourceName);
    }catch{ errors.push(String(message.message??message)); }
  }};
  Services.console.registerListener(listener);
  // console.error()/warn() calls (Sine logs this way) go to the Console API, not the listener above.
  const consoleApi=Cc['@mozilla.org/consoleAPI-storage;1'].getService(Ci.nsIConsoleAPIStorage);
  const onConsole=event=>{
    const m=event.wrappedJSObject??event;
    if(m.level==='error')errors.push('console.error: '+(m.arguments??[]).map(a=>String(a)).join(' ')+' @ '+m.filename);
  };
  consoleApi.addLogEventListener(onConsole,Services.scriptSecurityManager.getSystemPrincipal());
  try{
  await wait(()=>w.document.getElementById('PanelUI-zen-emojis-picker')?.hasAttribute('zen-icons-enhanced'),'Icons');
  const tab=w.gBrowser.addTrustedTab('about:preferences#sineMods');w.gBrowser.selectedTab=tab;
  await wait(()=>tab.linkedBrowser.contentDocument?.getElementById('sineModsList'),'Sine settings document');
  const doc=tab.linkedBrowser.contentDocument;
  await wait(()=>doc.getElementById('sineModsList')?.textContent.includes('Zen Icons'),'Icons settings row');
  const mod=doc.getElementById('zen-icons-local') || [...doc.querySelectorAll('#sineModsList > *')].find(n=>n.textContent.includes('Zen Icons'));
  if(!mod)throw Error('Missing Icons settings entry');
  const checks=[],check=(name,ok,detail)=>{checks.push({name,passed:Boolean(ok),detail});if(!ok)throw Error(name+': '+JSON.stringify(detail));};
  mod.querySelector('.sineItemConfigureButton').click();
  await wait(()=>doc.getElementById('zen-icons-defaults-heading'),'settings dialog');
  await pause(300);
  const dialog=doc.getElementById('zen-icons-defaults-heading').closest('dialog') ?? mod;
  for(const id of ['behaviour','defaults']){
    const heading=doc.getElementById(`zen-icons-${id}-heading`).querySelector('.separator-label');
    const style=doc.defaultView.getComputedStyle(heading);
    check(`${id} heading is larger and bold`,style.fontSize==='18px' && Number(style.fontWeight)>=600,{size:style.fontSize,weight:style.fontWeight});
  }
  // The rows are gone: no element for any picker-default pref, no picker headings, no labels.
  const gone=[];
  for(const kind of ['tab','folder','space']){
    for(const id of [`zen-icons-${kind}-heading`,`zen-icons-${kind}-hidden-categories`,...['emoji','zen','lucide','custom'].map(p=>`zen-icons-${kind}-show-${p}`)])
      if(doc.getElementById(id))gone.push(id);
  }
  check('no Show, Hidden Categories or picker-heading rows',gone.length===0,gone);
  const text=dialog.textContent;
  check('no removed labels in the window',!/Show Emojis|Show Zen Icons|Show Lucide Icons|Show Custom Icons|Hidden Categories|Tab Picker|Folder Picker|Space Picker/.test(text),text.slice(0,400));
  const rows=[...dialog.querySelectorAll('[id^="zen-icons"]')].map(n=>n.id);
  check('window rows are General, its two settings, Picker Defaults and its note',
    JSON.stringify(rows)===JSON.stringify(['zen-icons-behaviour-heading','zen-icons-double-click-icons','zen-icons-tab-use-space-colour','zen-icons-defaults-heading','zen-icons-defaults-note']),rows);
  const note=doc.getElementById('zen-icons-defaults-note');
  // Headless: nothing in the dialog has a layout box, so visibility is checked by screenshot (settings_shot.py).
  check('the note says where the defaults are chosen',note && /Filter/.test(note.textContent) && /Save as Defaults/.test(note.textContent) && note.style.display!=='none',note?.textContent);
  // Save as Defaults in the tab picker still writes the tab default only.
  w.gZenEmojiPicker.open(tab.iconImage,{emojiAsSVG:true,closeOnSelect:false,onSelect(){}});
  await wait(()=>w.document.getElementById('zen-icons-sine-root'),'picker for defaults');
  const emoji=w.document.querySelector('[data-provider="emoji"]');emoji.checked=false;emoji.dispatchEvent(new w.Event('change',{bubbles:true}));
  check('an unsaved Filter change writes nothing',!Services.prefs.prefHasUserValue('zen-icons.tab.show-emoji'));
  w.document.querySelector('.zen-icons-save-defaults').click();await pause(80);
  check('Save as Defaults writes the tab default',Services.prefs.getBoolPref('zen-icons.tab.show-emoji')===false);
  check('other picker defaults stay independent',Services.prefs.getBoolPref('zen-icons.folder.show-emoji',true) && Services.prefs.getBoolPref('zen-icons.space.show-emoji',true));
  w.document.getElementById('PanelUI-zen-emojis-picker').hidePopup();await pause(100);
  const colour=doc.getElementById('zen-icons-tab-use-space-colour');colour.click();await pause(60);
  check('native settings can enable neutral default icons',w.document.documentElement.hasAttribute('zen-icons-neutral-tab-default'));
  const gestures=doc.getElementById('zen-icons-double-click-icons');gestures.click();await pause(60);
  check('native settings enable double-click gestures',w.document.documentElement.hasAttribute('zen-icons-double-click-enabled'));
  const toggle=mod.querySelector('.sineItemPreferenceToggle');
  toggle.click();
  await wait(()=>!w.document.getElementById('PanelUI-zen-emojis-picker').hasAttribute('zen-icons-enhanced'),'Icons disable cleanup');
  check('Sine disable removes runtime and gesture markers',!w.document.documentElement.hasAttribute('zen-icons-double-click-enabled'));
  check('Sine disable retains saved picker defaults',Services.prefs.getBoolPref('zen-icons.tab.show-emoji')===false);
  const row=[...doc.querySelectorAll('#sineModsList > *')].find(n=>n.getAttribute('mod-id')==='zen-icons-local');
  row.querySelector('.sineItemPreferenceToggle').click();
  await wait(()=>w.document.getElementById('PanelUI-zen-emojis-picker').hasAttribute('zen-icons-enhanced'),'Icons reenable');
  check('Sine reenable restores runtime and saved gestures',w.document.documentElement.hasAttribute('zen-icons-double-click-enabled'));
  check('Sine reenable retains saved picker defaults',Services.prefs.getBoolPref('zen-icons.tab.show-emoji')===false);
  await pause(300);
  // Sine's own "Unknown pref type 'text'" (it has no text type; the note still shows) is
  // known and harmless (see development/zen-icons/README.md, 0.4.1). Anything else from
  // Zen Icons or Sine's settings code fails.
  const known=/Unknown pref type 'text'/;
  const ours=errors.filter(e=>/zen-icons|Sine|sine/i.test(e)&&!known.test(e));
  check('no Zen Icons or Sine settings errors',ours.length===0,ours);
  return {passed:true,checks,errors};
  }finally{Services.console.unregisterListener(listener);consoleApi.removeLogEventListener(onConsole);}
})().then(done,error=>done({passed:false,error:String(error),stack:error.stack}));

const ORIGIN='https://define-word.invalid';
const allowed=new Set(['mw-collegiate','mw-learners']);
// Dictionaries the mod no longer offers. Their saved keys are only ever deleted (0.3.9).
const retired=new Set(['lexicala-he']);
export function createCredentials(manager,createLogin,unlock){
  async function check(provider,onUnlockPrompt){if(!allowed.has(provider))throw new Error('Unsupported credential provider');await manager.initializationPromise;
    // A lookup the user started may show the standard primary-password prompt
    // once, unless one is already open or the lookup was abandoned (the hook
    // returns false). Cancel keeps the locked message (0.3.6).
    if(!manager.isLoggedIn&&onUnlockPrompt&&typeof unlock==='function'&&!manager.uiBusy&&onUnlockPrompt()!==false){try{await unlock();}catch{}}
    if(!manager.isLoggedIn)throw new Error('credential-unavailable');}
  const search=provider=>
    // The legacy method can still exist as a throwing stub in newer Firefox.
    typeof manager.searchLoginsAsync==='function'
      ? manager.searchLoginsAsync({origin:ORIGIN,httpRealm:`define-word:${provider}`})
      : manager.findLogins(ORIGIN,null,`define-word:${provider}`);
  async function find(provider,onUnlockPrompt){await check(provider,onUnlockPrompt);return search(provider);}
  const removeLogin=login=>(manager.removeLoginAsync??manager.removeLogin).call(manager,login);
  return {
    async get(provider,{onUnlockPrompt}={}){try{return (await find(provider,onUnlockPrompt))[0]?.password||null;}catch{throw new Error('credential-unavailable');}},
    async set(provider,key){
      if(typeof key!=='string'||!key.trim()||key.length>512)throw new Error('Enter a valid API key.');
      try {const existing=await find(provider);const login=createLogin({origin:ORIGIN,formActionOrigin:null,httpRealm:`define-word:${provider}`,username:'api-key',password:key.trim(),usernameField:'',passwordField:''});if(existing.length)await (manager.modifyLoginAsync??manager.modifyLogin).call(manager,existing[0],login);else await manager.addLoginAsync(login);}
      catch{throw new Error('credential-unavailable');}
    },
    async remove(provider){try{for(const login of await find(provider))await removeLogin(login);}catch{throw new Error('credential-unavailable');}},
    // Deletes keys saved for retired dictionaries (Lexicala, removed in 0.3.9).
    // Only while storage is already unlocked: it never shows a password prompt.
    // Returns how many keys it deleted, or null when it could not look (the
    // saved passwords are locked or the store failed), so callers try again.
    async forgetRetired(){
      try{await manager.initializationPromise;if(!manager.isLoggedIn)return null;
        let removed=0;for(const provider of retired)for(const login of await search(provider)){await removeLogin(login);removed++;}return removed;}
      catch{return null;}
    },
  };
}

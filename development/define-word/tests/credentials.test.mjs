import test from 'node:test';import assert from 'node:assert/strict';
import {createCredentials} from '../src/credentials.sys.mjs';
test('modern Login Manager reads existing realms and awaits asynchronous update and removal',async()=>{
  const entries=[{origin:'https://define-word.invalid',formActionOrigin:null,httpRealm:'define-word:mw-collegiate',username:'api-key',password:'fixture-existing'}];
  let ready=false;
  const manager={initializationPromise:Promise.resolve().then(()=>{ready=true;}),get isLoggedIn(){return ready;},findLogins(){throw Error('removed');},
    async searchLoginsAsync(criteria){assert.deepEqual(criteria,{origin:'https://define-word.invalid',httpRealm:'define-word:mw-collegiate'});return entries.filter(e=>e.origin===criteria.origin&&e.httpRealm===criteria.httpRealm);},
    async modifyLoginAsync(old,next){await new Promise(r=>setImmediate(r));entries.splice(entries.indexOf(old),1,next);},
    async removeLoginAsync(login){await new Promise(r=>setImmediate(r));entries.splice(entries.indexOf(login),1);},async addLoginAsync(login){entries.push(login);}};
  const credentials=createCredentials(manager,fields=>fields);
  assert.equal(await credentials.get('mw-collegiate'),'fixture-existing');await credentials.set('mw-collegiate','fixture-updated');assert.equal(entries[0].password,'fixture-updated');
  await credentials.remove('mw-collegiate');assert.equal(entries.length,0);await credentials.set('mw-collegiate','fixture-new');assert.equal(await credentials.get('mw-collegiate'),'fixture-new');
});
test('modern search failures remain errors instead of falling back or overwriting stored entries',async()=>{
  const manager={isLoggedIn:true,searchLoginsAsync:async()=>{throw Error('fixture-sensitive-value');},findLogins(){assert.fail('must not retry old API');},addLoginAsync(){assert.fail('must not overwrite');}};
  const credentials=createCredentials(manager,fields=>fields);
  for(const operation of [()=>credentials.get('mw-collegiate'),()=>credentials.set('mw-collegiate','fixture'),()=>credentials.remove('mw-collegiate')])await assert.rejects(operation(),{message:'credential-unavailable'});
});
test('credentials use provider-scoped login entries and update/remove only their own entries',async()=>{
  const entries=[{origin:'https://unrelated.invalid',password:'unrelated'}];
  const manager={isLoggedIn:true,findLogins(origin,form,realm){return entries.filter(x=>x.origin===origin&&x.httpRealm===realm);},addLoginAsync:async login=>entries.push(login),modifyLogin(old,next){entries.splice(entries.indexOf(old),1,next);},removeLogin(login){entries.splice(entries.indexOf(login),1);}};
  const credentials=createCredentials(manager,fields=>fields);await credentials.set('mw-collegiate','abc');await credentials.set('mw-learners','xyz');assert.equal(await credentials.get('mw-collegiate'),'abc');await credentials.set('mw-collegiate','new');assert.equal(await credentials.get('mw-collegiate'),'new');await credentials.remove('mw-collegiate');assert.equal(await credentials.get('mw-collegiate'),null);assert.equal(await credentials.get('mw-learners'),'xyz');assert.equal(entries[0].password,'unrelated');
});
test('locked credentials never downgrade storage or expose a key',async()=>{
  const credentials=createCredentials({isLoggedIn:false},()=>{throw Error('should not create');});await assert.rejects(credentials.set('mw-collegiate','secret'),/credential-unavailable/);await assert.rejects(credentials.get('mw-collegiate'),/credential-unavailable/);await assert.rejects(credentials.set('other','secret'));
});

test('0.3.9: a key saved for the removed Lexicala dictionary is deleted without a prompt, and only while storage is unlocked',async()=>{
  const entries=[{origin:'https://define-word.invalid',httpRealm:'define-word:lexicala-he',username:'api-key',password:'fixture-lexicala-key'},{origin:'https://define-word.invalid',httpRealm:'define-word:mw-collegiate',username:'api-key',password:'fixture-mw-key'}];
  let loggedIn=false,prompts=0;
  const manager={get isLoggedIn(){return loggedIn;},findLogins:(origin,form,realm)=>entries.filter(e=>e.origin===origin&&e.httpRealm===realm),addLoginAsync:async e=>entries.push(e),removeLogin:e=>entries.splice(entries.indexOf(e),1)};
  const credentials=createCredentials(manager,fields=>fields,async()=>{prompts++;});
  assert.equal(await credentials.forgetRetired(),null,'locked storage: try again later');assert.equal(entries.length,2,'locked storage: nothing is removed');assert.equal(prompts,0);
  loggedIn=true;
  await assert.rejects(credentials.get('lexicala-he'),/credential-unavailable/);await assert.rejects(credentials.set('lexicala-he','fixture'),/credential-unavailable/);
  assert.equal(await credentials.forgetRetired(),1);assert.deepEqual(entries.map(e=>e.httpRealm),['define-word:mw-collegiate']);
  assert.equal(await credentials.get('mw-collegiate'),'fixture-mw-key');assert.equal(await credentials.forgetRetired(),0);assert.equal(prompts,0);
});

test('recreating the mod credential service reads existing version-independent Merriam-Webster keys without rewriting them',async()=>{
  const entries=['mw-collegiate','mw-learners'].map(id=>({origin:'https://define-word.invalid',httpRealm:`define-word:${id}`,username:'api-key',password:`fixture-${id}`}));
  const manager={isLoggedIn:true,findLogins:(origin,form,realm)=>entries.filter(e=>e.origin===origin&&e.httpRealm===realm),addLoginAsync(){throw Error('update must not write');},modifyLogin(){throw Error('update must not rewrite');},removeLogin(){throw Error('update must not remove');}};
  for(let version=0;version<2;version++){
    const credentials=createCredentials(manager,()=>{throw Error('update must not recreate login');});
    for(const id of ['mw-collegiate','mw-learners'])assert.equal(await credentials.get(id),`fixture-${id}`);
  }
});

test('locked storage prompts to unlock only for an explicit lookup, at most once, and not over an open prompt (0.3.6)',async()=>{
  let loggedIn=false,unlocks=0,prompts=0,result='cancel';
  const manager={get isLoggedIn(){return loggedIn;},uiBusy:false,searchLoginsAsync:async()=>[{password:'fixture-only-key'}],addLoginAsync(){assert.fail('no writes');}};
  const credentials=createCredentials(manager,fields=>fields,async()=>{unlocks++;if(result==='cancel')throw new Error('user cancelled');loggedIn=result==='unlock';});
  const onUnlockPrompt=()=>prompts++;
  await assert.rejects(credentials.get('mw-collegiate'),{message:'credential-unavailable'});await assert.rejects(credentials.set('mw-collegiate','fixture'),{message:'credential-unavailable'});await assert.rejects(credentials.remove('mw-collegiate'),{message:'credential-unavailable'});
  assert.equal(unlocks,0,'reads without an explicit lookup and settings writes never prompt');
  await assert.rejects(credentials.get('mw-collegiate',{onUnlockPrompt}),{message:'credential-unavailable'});assert.equal(unlocks,1);assert.equal(prompts,1);
  result='still-locked';await assert.rejects(credentials.get('mw-collegiate',{onUnlockPrompt}),{message:'credential-unavailable'});assert.equal(unlocks,2,'one prompt per call');
  manager.uiBusy=true;result='unlock';await assert.rejects(credentials.get('mw-collegiate',{onUnlockPrompt}),{message:'credential-unavailable'});assert.equal(unlocks,2,'never stacks a second prompt');
  manager.uiBusy=false;assert.equal(await credentials.get('mw-collegiate',{onUnlockPrompt}),'fixture-only-key');assert.equal(unlocks,3);
  assert.equal(await credentials.get('mw-collegiate',{onUnlockPrompt}),'fixture-only-key');assert.equal(unlocks,3,'an unlocked store does not prompt');
  await assert.rejects(credentials.get('other',{onUnlockPrompt}));assert.equal(unlocks,3,'unknown providers never prompt');
  loggedIn=false;await assert.rejects(credentials.get('mw-collegiate',{onUnlockPrompt:()=>false}),{message:'credential-unavailable'});assert.equal(unlocks,3,'an abandoned lookup does not prompt');
});

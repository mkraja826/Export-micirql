import test from 'node:test';
import assert from 'node:assert/strict';
import {InfrastructureGuard,GUARD_LIMITS,registryCall} from '../src/browser-infrastructure-guard.js';
import {BrowserJobStore} from '../src/browser-job-store.js';
import {BrowserAccountStorage} from '../src/browser-account-storage.js';
import {routeBrowserAccount} from '../src/browser-account-router.js';
function memory(){
 let data=new Map(),tail=Promise.resolve();
 return {get:async k=>data.get(k),transaction(fn){const run=tail.then(async()=>{const copy=structuredClone(data);const result=await fn({get:async k=>copy.get(k),put:async(k,v)=>copy.set(k,v),delete:async k=>copy.delete(k),list:async({prefix,limit})=>new Map([...copy].filter(([k])=>k.startsWith(prefix)).slice(0,limit))});data=copy;return result;});tail=run.catch(()=>{});return run;}};
}
test('fixed minute budgets are transactional and bounded in storage',async()=>{
 const g=new InfrastructureGuard(memory(),{limits:{...GUARD_LIMITS,account:2}});
 const r=await Promise.allSettled(Array.from({length:3},()=>g.consume('account',61000)));
 assert.equal(r.filter(x=>x.status==='fulfilled').length,2);
 assert.equal(r.find(x=>x.status==='rejected').reason.retryAfter,59);
 assert.equal((await g.consume('account',120000)).allowed,true);
 await assert.rejects(g.consume('account',61000));
 await assert.rejects(g.consume('arbitrary-key',120000));
});
test('verified owner registry has bounded idempotent enrollment',async()=>{
 const g=new InfrastructureGuard(memory(),{maxAccounts:1});
 assert.equal(await g.known('unknown'),false);
 await g.register('a');await g.register('a');assert.equal(await g.known('a'),true);
 await assert.rejects(g.register('b'));assert.equal(await g.known('b'),false);
});
test('unverified unknown owner cannot select or allocate an account object',async()=>{
 const objects=new Map(),env={BROWSER_ACCOUNTS_ENABLED:'true',BROWSER_INFRASTRUCTURE_GUARD_ENABLED:'true',BROWSER_SESSION_SECRET:'a1'.repeat(32)};
 env.BROWSER_ACCOUNTS={idFromName:n=>n,get(n){if(!objects.has(n))objects.set(n,new BrowserAccountStorage({storage:memory()},env));return objects.get(n);}};
 const request=owner=>new Request('https://tools.micirql.com/api/browser/device/status',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+'a'.repeat(64),'X-Micirql-Account':owner,'X-Micirql-Device':'device'},body:'{}'});
 assert.equal((await routeBrowserAccount(request('unknown'),env)).status,400);
 assert.equal(objects.has('unknown'),false);
 await registryCall(env,'register',{owner:'known'});
 const response=await routeBrowserAccount(request('known'),env);
 assert.equal(response.status,403);assert.equal(objects.has('known'),true);
});
test('expired records release capacity without removing recent jobs or touching usage',async()=>{
 const storage=memory(),jobs=new BrowserJobStore(storage,{maxJobs:1,retentionMs:1000,maintenanceEnabled:true});
 const input={owner:'a',id:'old',request:{tool:'seo',url:'https://example.com/'},now:1000,ttl:1000};
 await jobs.create(input);
 await assert.rejects(jobs.create({...input,id:'new',now:2000}));
 assert.equal((await jobs.maintain('a',2000)).remaining,1);
 assert.equal((await jobs.get('a','old')).state,'expired');
 await storage.transaction(tx=>tx.put('usage:a',{period:'1970-01',requested:1,completed:1}));
 await jobs.create({...input,id:'new',now:3000});
 assert.equal(await jobs.get('a','old'),undefined);
 assert.equal((await jobs.get('a','new')).state,'queued');
 assert.equal((await storage.get('usage:a')).completed,1);
 assert.equal((await jobs.maintain('a',5000)).remaining,0);
});

test('persisted malformed rate and enrollment counters fail closed even on rollover',async()=>{
 for(const bad of [null,{window:-1,count:1},{window:'1',count:1},{window:1,count:0},{window:1,count:NaN},{window:1,count:1.5}]){
  const storage=memory(),g=new InfrastructureGuard(storage);
  await storage.transaction(tx=>tx.put('guard-rate:mcp',bad));
  await assert.rejects(g.consume('mcp',120000),/Invalid rate record/);
  assert.deepEqual(await storage.get('guard-rate:mcp'),bad);
 }
 for(const count of [null,-1,NaN,1.5,10001]){
  const storage=memory(),g=new InfrastructureGuard(storage);
  await storage.transaction(async tx=>{await tx.put('known-owner-count',count);await tx.put('known-owner:a',true);});
  await assert.rejects(g.register('b'),/Invalid enrollment/);
  await assert.rejects(g.known('a'),/Invalid enrollment/);
  assert.equal(await storage.get('known-owner:b'),undefined);
 }
 const storage=memory(),g=new InfrastructureGuard(storage);
 await storage.transaction(tx=>tx.put('known-owner:a',true));
 await assert.rejects(g.register('a'),/Invalid enrollment/);
 await assert.rejects(g.known('a'),/Invalid enrollment/);
});

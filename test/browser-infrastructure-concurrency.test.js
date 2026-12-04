import test from 'node:test';
import assert from 'node:assert/strict';
import {InfrastructureGuard,GUARD_LIMITS} from '../src/browser-infrastructure-guard.js';
// Serialized in-memory transactions with copy-on-write rollback. This exercises
// the actual guard logic, not Cloudflare latency, billing or edge capacity.
function memory(){
 const data=new Map();let tail=Promise.resolve();
 return {size:()=>data.size,transaction(fn){
  const run=tail.then(async()=>{
   const pending=new Map();
   const result=await fn({get:async k=>structuredClone(pending.has(k)?pending.get(k):data.get(k)),put:async(k,v)=>pending.set(k,structuredClone(v))});
   for(const [k,v] of pending)data.set(k,v);
   return result;
  });tail=run.catch(()=>{});return run;
 }};
}
test('1000 synthetic owner enrollments retain exact capacity under concurrent retries',async()=>{
 const storage=memory(),g=new InfrastructureGuard(storage,{maxAccounts:1000});
 const owners=Array.from({length:1000},(_,i)=>'fixture_'+i);
 const result=await Promise.allSettled([...owners,...owners.slice(0,100)].map(owner=>g.register(owner)));
 assert.equal(result.filter(r=>r.status==='fulfilled').length,1100);
 assert.equal(storage.size(),1001);
 await assert.rejects(g.register('over_capacity'),/Account capacity/);
 const known=await Promise.all(owners.map(owner=>g.known(owner)));
 assert.ok(known.every(Boolean));assert.equal(await g.known('over_capacity'),false);
});
test('1000 simultaneous MCP guard attempts admit only the configured fixed-window budget',async()=>{
 const storage=memory(),g=new InfrastructureGuard(storage),now=61000;
 const result=await Promise.allSettled(Array.from({length:1000},()=>g.consume('mcp',now)));
 assert.equal(result.filter(r=>r.status==='fulfilled').length,GUARD_LIMITS.mcp);
 assert.equal(result.filter(r=>r.status==='rejected').length,1000-GUARD_LIMITS.mcp);
 assert.ok(result.filter(r=>r.status==='rejected').every(r=>r.reason.name==='InfrastructureLimitError'&&r.reason.retryAfter===59));
 assert.equal(storage.size(),1);
 assert.equal((await g.consume('mcp',120000)).allowed,true);
 assert.equal(storage.size(),1);
});
test('account-scoped rate budget does not leak into another account storage',async()=>{
 const a=new InfrastructureGuard(memory()),b=new InfrastructureGuard(memory());
 const result=await Promise.allSettled(Array.from({length:200},()=>a.consume('authenticated',61000)));
 assert.equal(result.filter(r=>r.status==='fulfilled').length,GUARD_LIMITS.authenticated);
 assert.equal(result.filter(r=>r.status==='rejected').length,80);
 assert.equal((await b.consume('authenticated',61000)).allowed,true);
});

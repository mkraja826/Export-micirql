import test from 'node:test';
import assert from 'node:assert/strict';
import {BrowserJobStore} from '../src/browser-job-store.js';
function memory(){
 let data=new Map(),tail=Promise.resolve();
 return {transaction(fn){
  const run=tail.then(async()=>{const copy=structuredClone(data);const result=await fn({
   get:async k=>copy.get(k),put:async(k,v)=>copy.set(k,v),delete:async k=>copy.delete(k),
   list:async({prefix,limit})=>new Map([...copy].filter(([k])=>k.startsWith(prefix)).slice(0,limit))
  });data=copy;return structuredClone(result);});tail=run.catch(()=>{});return run;
 }};
}
const input={id:'j1',owner:'a',request:{tool:'seo',url:'https://example.com/'},now:1000,ttl:1000};
test('duplicate submissions and quotas are atomic',async()=>{
 const s=new BrowserJobStore(memory(),{maxJobs:1});
 const [a,b]=await Promise.all([s.create(input),s.create(input)]);assert.deepEqual(a,b);
 await assert.rejects(s.create({...input,request:{...input.request,tool:'qa'}}));
 await assert.rejects(s.create({...input,id:'j2'}));
 assert.equal(await s.get('b','j1'),undefined);
 await s.create({...input,owner:'b'});
});
test('concurrent revision updates permit only one winner',async()=>{
 const s=new BrowserJobStore(memory());await s.create(input);
 const event={action:'start',revision:0,now:1001};
 const results=await Promise.allSettled([s.update('a','j1',event),s.update('a','j1',event)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
});
test('expiry and retention sweep isolate tenants',async()=>{
 const s=new BrowserJobStore(memory(),{retentionMs:1000});await s.create(input);await s.create({...input,owner:'b'});
 assert.deepEqual(await s.sweep('a',2000),{removed:0,expired:1});
 assert.equal((await s.get('a','j1')).state,'expired');
 assert.deepEqual(await s.sweep('a',3000),{removed:1,expired:0});
 assert.equal(await s.get('a','j1'),undefined);assert.equal((await s.get('b','j1')).state,'queued');
});

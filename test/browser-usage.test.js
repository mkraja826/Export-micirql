import test from 'node:test';
import assert from 'node:assert/strict';
import {BrowserUsage,usagePeriod} from '../src/browser-usage.js';
import {BrowserJobStore} from '../src/browser-job-store.js';
function memory(){
 let data=new Map(),tail=Promise.resolve();
 return {transaction(fn){const run=tail.then(async()=>{const copy=structuredClone(data);const result=await fn({get:async k=>copy.get(k),put:async(k,v)=>copy.set(k,v),delete:async k=>copy.delete(k),list:async({prefix,limit})=>new Map([...copy].filter(([k])=>k.startsWith(prefix)).slice(0,limit))});data=copy;return result;});tail=run.catch(()=>{});return run;}};
}
const owner='a',url='https://example.com/',connectionId='a'.repeat(32),now=Date.UTC(2026,11,3);
const evidence={headings:4,h1:1,images:5,imagesMissingAlt:0,links:10,hasTitle:true,hasDescription:true,hasViewport:true,horizontalOverflow:false,viewportWidth:1440};
test('retry and cancellation never double-charge completed report units',async()=>{
 const storage=memory(),jobs=new BrowserJobStore(storage,{usageEnabled:true}),usage=new BrowserUsage(storage);
 const input={owner,id:'one',url,connectionId,now};
 await jobs.createCurrentTab(input);await jobs.createCurrentTab(input);
 assert.equal((await usage.get(owner,now)).requested,1);
 await jobs.update(owner,'one',{revision:0,action:'cancel',now:now+1});
 assert.equal((await usage.get(owner,now+1)).completed,0);
 await jobs.createCurrentTab({...input,id:'two'});
 const submit={revision:0,url,evidence,shareApproved:true};
 const results=await Promise.allSettled([jobs.completeCurrentTab(owner,'two',submit,now+2),jobs.completeCurrentTab(owner,'two',submit,now+2)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal((await usage.get(owner,now+2)).completed,1);
 assert.equal((await usage.get('other',now+2)).completed,0);
});
test('concurrent completions enforce the free cap atomically',async()=>{
 const storage=memory(),jobs=new BrowserJobStore(storage,{usageEnabled:true}),usage=new BrowserUsage(storage);
 const ids=Array.from({length:6},(_,i)=>'j'+i);
 for(const id of ids)await jobs.createCurrentTab({owner,id,url,connectionId,now});
 const results=await Promise.allSettled(ids.map(id=>jobs.completeCurrentTab(owner,id,{revision:0,url,evidence,shareApproved:true},now+1)));
 assert.equal(results.filter(r=>r.status==='fulfilled').length,5);
 assert.equal(results.find(r=>r.status==='rejected').reason.code,'INSPECTION_QUOTA_EXCEEDED');
 assert.equal((await usage.get(owner,now+1)).remaining,0);
 await assert.rejects(jobs.createCurrentTab({owner,id:'new',url,connectionId,now:now+2}),{code:'INSPECTION_QUOTA_EXCEEDED'});
 assert.equal((await usage.get(owner,Date.UTC(2027,0,1))).completed,0);
});
test('request cap limits abandoned jobs and paid limits require trusted active entitlement',async()=>{
 const storage=memory(),usage=new BrowserUsage(storage);
 for(let i=0;i<20;i++)await storage.transaction(tx=>usage.consume(tx,owner,'request',now));
 await assert.rejects(storage.transaction(tx=>usage.consume(tx,owner,'request',now)),{code:'REQUEST_QUOTA_EXCEEDED'});
 await storage.transaction(tx=>tx.put('entitlement:'+owner,{owner,plan:'pro',status:'active',expiresAt:now+1000}));
 assert.equal((await usage.get(owner,now)).limit,300);
 assert.equal((await usage.get(owner,now+1000)).limit,5);
 assert.equal(usagePeriod(now).resetsAt,Date.UTC(2027,0,1));
});

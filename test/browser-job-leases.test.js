import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {BrowserJobLeases} from '../src/browser-job-leases.js';
import {createJob} from '../src/browser-job-lifecycle.js';
if(!globalThis.crypto)Object.defineProperty(globalThis,'crypto',{value:webcrypto});
function setup(){
 let job=createJob({id:'j',owner:'a',request:{tool:'seo',url:'https://example.com/'},now:1000,ttl:10000}),tail=Promise.resolve();
 const storage={transaction(fn){const run=tail.then(async()=>{let copy=structuredClone(job);const result=await fn({get:async k=>k==='job:a:j'?copy:undefined,put:async(k,v)=>{copy=v;}});job=copy;return structuredClone(result);});tail=run.catch(()=>{});return run;}};
 return new BrowserJobLeases(storage,'a',{leaseMs:1000});
}
test('concurrent claims have one winner',async()=>{
 const l=setup(),r=await Promise.allSettled([l.claim('j','d1',1001),l.claim('j','d2',1001)]);
 assert.equal(r.filter(x=>x.status==='fulfilled').length,1);
});
test('expired lease can be reclaimed and stale results rejected',async()=>{
 const l=setup(),a=await l.claim('j','d1',1001),b=await l.claim('j','d2',2001);
 await assert.rejects(l.update('j','d1',a.lease.fence,{action:'complete',revision:a.revision,resultRef:'r'},2002));
 const done=await l.update('j','d2',b.lease.fence,{action:'complete',revision:b.revision,resultRef:'r'},2002);
 assert.equal(done.state,'completed');assert.equal(done.lease,undefined);
});
test('heartbeat renews lease and stale revisions fail',async()=>{
 const l=setup(),a=await l.claim('j','d1',1001);
 const b=await l.update('j','d1',a.lease.fence,{action:'heartbeat',revision:a.revision},1500);
 assert.equal(b.lease.until,2500);
 await assert.rejects(l.claim('j','d2',2001));
 await assert.rejects(l.update('j','d1',a.lease.fence,{action:'heartbeat',revision:a.revision},2002));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {PaymentEventQueue} from '../src/browser-payment-events.js';
function memory(){
 let data=new Map(),tail=Promise.resolve();
 return {transaction(fn){const run=tail.then(async()=>{const copy=structuredClone(data);const result=await fn({get:async k=>copy.get(k),put:async(k,v)=>copy.set(k,v),delete:async k=>copy.delete(k),list:async({prefix,limit})=>new Map([...copy].filter(([k])=>k.startsWith(prefix)).slice(0,limit))});data=copy;return result;});tail=run.catch(()=>{});return run;}};
}
const now=Date.UTC(2026,11,3),digest='a'.repeat(64),day=86400000;
const event={eventId:'evt_one',bodyDigest:digest,event:'subscription.charged',createdAt:now/1000,subscriptionId:'sub_one',paymentId:'pay_one',disposition:'reconciliation_required'};
test('duplicate signed payload cannot create new work by changing event ID',async()=>{
 const q=new PaymentEventQueue(memory());
 const results=await Promise.all([q.enqueue(event,now),q.enqueue({...event,eventId:'evt_two'},now)]);
 assert.equal(results.filter(r=>r.accepted).length,1);
 const lease=await q.claim(digest,now+1);assert.equal(lease.attempts,1);
 assert.equal(await q.claim(digest,now+2),null);
 await q.finish(digest,lease.fence,'reconciled',now+3);
 assert.equal((await q.enqueue(event,now+4)).state,'completed');
 assert.equal(await q.claim(digest,now+4),null);
});
test('expired lease is fenced and failures retry with backoff',async()=>{
 const q=new PaymentEventQueue(memory(),{leaseMs:1000});
 await q.enqueue(event,now);
 const a=await q.claim(digest,now),b=await q.claim(digest,now+1000);
 assert.notEqual(a.fence,b.fence);
 await assert.rejects(q.finish(digest,a.fence,'reconciled',now+1001));
 assert.deepEqual(await q.finish(digest,b.fence,'retry',now+1001),{state:'pending'});
 assert.equal(await q.claim(digest,now+1002),null);
 const c=await q.claim(digest,now+5001);assert.equal(c.attempts,3);
 assert.deepEqual(await q.finish(digest,c.fence,'manual_review',now+5002),{state:'manual_review'});
 assert.equal(await q.claim(digest,now+6000),null);
});
test('intake limits and cleanup retain unresolved events',async()=>{
 const q=new PaymentEventQueue(memory(),{maxEvents:2,retentionMs:day});
 await q.enqueue(event,now);
 const b='b'.repeat(64);
 await q.enqueue({...event,bodyDigest:b},now);
 await assert.rejects(q.enqueue({...event,bodyDigest:'c'.repeat(64)},now));
 await assert.rejects(q.enqueue({...event,createdAt:(now-day-1000)/1000},now));
 const lease=await q.claim(digest,now);
 await q.finish(digest,lease.fence,'reconciled',now+1);
 assert.deepEqual(await q.sweep(now+day+2),{removed:1});
 assert.equal((await q.enqueue({...event,bodyDigest:b,createdAt:(now+day)/1000},now+day+2)).accepted,false);
 await assert.rejects(q.enqueue(event,now+day+2));
});

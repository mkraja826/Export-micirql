import test from 'node:test';
import assert from 'node:assert/strict';
import {CheckoutBindings} from '../src/browser-checkout-bindings.js';
function memory(){
 let data=new Map(),tail=Promise.resolve();
 return {transaction(fn){const run=tail.then(async()=>{const copy=structuredClone(data);const result=await fn({get:async k=>copy.get(k),put:async(k,v)=>copy.set(k,v),delete:async k=>copy.delete(k),list:async({prefix,limit})=>new Map([...copy].filter(([k])=>k.startsWith(prefix)).slice(0,limit))});data=copy;return result;});tail=run.catch(()=>{});return run;}};
}
const now=Date.UTC(2026,11,3),catalog=new Map([['basic',{plan:'basic',priceId:'plan_basic',amount:299,currency:'USD'}],['pro',{plan:'pro',priceId:'plan_pro',amount:599,currency:'USD'}]]);
test('checkout intents use server catalog and are idempotent within their lifetime',async()=>{
 const c=new CheckoutBindings(memory(),{catalog});
 await assert.rejects(c.begin('a','unknown',now));
 const first=await c.begin('a','basic',now);
 assert.equal(first.amount,299);assert.equal(first.currency,'USD');assert.equal(first.mode,'test');
 assert.deepEqual(await c.begin('a','basic',now+1),first);
 await assert.rejects(c.begin('a','pro',now+1));
 await assert.rejects(c.bind('a',first.intentId,{subscriptionId:'sub_one',priceId:'plan_pro'},now+2));
 await assert.rejects(c.bind('a',first.intentId,{subscriptionId:'sub_one',priceId:'plan_basic'},now+900000));
 const next=await c.begin('a','pro',now+900001);
 assert.notEqual(next.intentId,first.intentId);
 await assert.rejects(c.bind('a',first.intentId,{subscriptionId:'sub_one',priceId:'plan_basic'},now+900002));
});
test('one provider subscription cannot be bound to two accounts',async()=>{
 const c=new CheckoutBindings(memory(),{catalog});
 const a=await c.begin('a','basic',now),b=await c.begin('b','basic',now);
 const response={subscriptionId:'sub_one',priceId:'plan_basic'};
 const results=await Promise.allSettled([c.bind('a',a.intentId,response,now+1),c.bind('b',b.intentId,response,now+1)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 const winner=await c.resolve('sub_one');
 assert.equal(winner.owner,'a');
 assert.deepEqual(await c.bind('a',a.intentId,response,now+2),winner);
 await assert.rejects(c.begin('a','basic',now+3));
 assert.equal(await c.resolve('sub_unknown'),null);
});
test('invoice binding requires exact catalog values and cannot be reassigned',async()=>{
 const c=new CheckoutBindings(memory(),{catalog});
 for(const owner of ['a','b']){
  const i=await c.begin(owner,'basic',now);
  await c.bind(owner,i.intentId,{subscriptionId:'sub_'+owner,priceId:'plan_basic'},now+1);
 }
 const invoice={invoiceId:'inv_one',amount:299,currency:'USD',periodEnd:now+30*86400000};
 const bound=await c.bindInvoice('sub_a',invoice,now+2);
 assert.equal(bound.owner,'a');
 assert.deepEqual(await c.bindInvoice('sub_a',invoice,now+3),bound);
 for(const bad of [{amount:298},{currency:'INR'},{periodEnd:now}])await assert.rejects(c.bindInvoice('sub_a',{...invoice,...bad},now+3));
 await assert.rejects(c.bindInvoice('sub_b',invoice,now+3));
});

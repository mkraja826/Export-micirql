import test from 'node:test';
import assert from 'node:assert/strict';
import {CheckoutBindings} from '../src/browser-checkout-bindings.js';
import {createSandboxCancellationReader} from '../src/browser-sandbox-cancellation.js';
function memory(){
 let data=new Map(),tail=Promise.resolve();
 return {transaction(fn){const run=tail.then(async()=>{const copy=structuredClone(data);const result=await fn({get:async k=>copy.get(k),put:async(k,v)=>copy.set(k,v),delete:async k=>copy.delete(k),list:async({prefix,limit})=>new Map([...copy].filter(([k])=>k.startsWith(prefix)).slice(0,limit))});data=copy;return result;});tail=run.catch(()=>{});return run;}};
}
const now=Date.UTC(2026,11,3),catalog=new Map([['basic',{plan:'basic',priceId:'plan_basic',amount:29900,currency:'INR'}],['pro',{plan:'pro',priceId:'plan_pro',amount:79900,currency:'INR'}]]);
async function fixture(patch={}){
 const storage=memory(),bindings=new CheckoutBindings(storage,{catalog}),intent=await bindings.begin('accountA','basic',now);
 await bindings.bind('accountA',intent.intentId,{subscriptionId:'sub_one',priceId:'plan_basic'},now);
 let calls=0;
 const retire=createSandboxCancellationReader({storage,catalog,keyId:'rzp_test_fixture',keySecret:'fixture-test-secret',clock:()=>now+2000,fetcher:async(url,opts)=>{
  calls++;assert.equal(url,'https://api.razorpay.com/v1/subscriptions/sub_one');assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');
  return Response.json({entity:'subscription',id:'sub_one',plan_id:'plan_basic',status:'cancelled',quantity:1,notes:{micirql_test_intent:intent.intentId},ended_at:now/1000+1,has_scheduled_changes:false,current_end:null,...patch});
 }});
 return {storage,bindings,intent,retire,calls:()=>calls,input:{owner:'accountA',subscriptionId:'sub_one',confirmTestRetirement:true}};
}
test('verified cancelled sandbox subscription is archived and cannot renew or be reused',async()=>{
 const f=await fixture();
 assert.deepEqual(await f.retire(f.input),{retired:true,mode:'test',entitlementAuthorized:false});
 assert.equal(await f.bindings.resolve('sub_one'),null);
 assert.equal((await f.bindings.getRetired('sub_one')).owner,'accountA');
 const next=await f.bindings.begin('accountA','pro',now+3000);
 assert.notEqual(next.intentId,f.intent.intentId);
 await assert.rejects(f.bindings.bind('accountA',next.intentId,{subscriptionId:'sub_one',priceId:'plan_pro'},now+3001));
 await f.bindings.bind('accountA',next.intentId,{subscriptionId:'sub_two',priceId:'plan_pro'},now+3001);
 assert.equal((await f.bindings.resolve('sub_two')).priceId,'plan_pro');
 assert.equal((await f.bindings.getRetired('sub_one')).state,'retired');
 assert.equal(await f.storage.transaction(tx=>tx.get('entitlement:accountA')),undefined);
});
test('nonterminal, scheduled, mismatched and future-period subscriptions stay bound',async()=>{
 for(const patch of [{status:'active'},{has_scheduled_changes:true},{current_end:now/1000+3},{ended_at:null},{notes:{micirql_test_intent:'wrong'}},{plan_id:'plan_other'}]){
  const f=await fixture(patch);await assert.rejects(f.retire(f.input));assert.ok(await f.bindings.resolve('sub_one'));
  await assert.rejects(f.bindings.begin('accountA','pro',now+3000),/Replacement/);
 }
 const f=await fixture();await assert.rejects(f.retire({...f.input,owner:'accountB'}));await assert.rejects(f.retire({...f.input,confirmTestRetirement:false}));assert.equal(f.calls(),0);
});
test('concurrent retirements archive only once',async()=>{
 const f=await fixture(),results=await Promise.allSettled([f.retire(f.input),f.retire(f.input)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(await f.storage.transaction(tx=>tx.get('checkout-retired-count:accountA')),1);
});

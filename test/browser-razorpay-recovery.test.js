import test from 'node:test';
import assert from 'node:assert/strict';
import {CheckoutBindings} from '../src/browser-checkout-bindings.js';
import {createRazorpaySandboxRecovery} from '../src/browser-razorpay-recovery.js';
function memory(){
 let data=new Map(),tail=Promise.resolve();
 return {transaction(fn){const run=tail.then(async()=>{const copy=structuredClone(data);const result=await fn({get:async k=>copy.get(k),put:async(k,v)=>copy.set(k,v),delete:async k=>copy.delete(k),list:async({prefix,limit})=>new Map([...copy].filter(([k])=>k.startsWith(prefix)).slice(0,limit))});data=copy;return result;});tail=run.catch(()=>{});return run;}};
}
const catalog=new Map([['basic',{plan:'basic',priceId:'plan_basic',amount:29900,currency:'INR'}]]),start=Date.UTC(2026,11,3);
async function fixture({patch={},planPatch={},failed=false,creating=false}={}){
 const storage=memory(),bindings=new CheckoutBindings(storage,{catalog}),intent=await bindings.begin('accountA','basic',start);
 await bindings.reserveCreation(intent.owner,intent.intentId,start);
 if(!creating)await bindings.markCreationUncertain(intent.owner,intent.intentId,start+1);
 const calls=[];let now=start+60001;
 const options={storage,catalog,keyId:'rzp_test_fixture',keySecret:'fixture-test-secret',clock:()=>now,fetcher:async(url,opts)=>{
  calls.push(url);assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');assert.equal(opts.credentials,'omit');
  if(failed)return new Response(null,{status:503});
  if(url.endsWith('/plans/plan_basic'))return Response.json({entity:'plan',id:'plan_basic',period:'monthly',interval:1,item:{amount:29900,currency:'INR'},...planPatch});
  if(url.endsWith('/subscriptions/sub_fixture'))return Response.json({entity:'subscription',id:'sub_fixture',plan_id:'plan_basic',status:'created',quantity:1,total_count:3,paid_count:0,customer_notify:false,notes:{micirql_test_intent:intent.intentId},created_at:start/1000,...patch});
  throw Error('Unexpected request');
 }};
 return {storage,bindings,calls,intent,options,recover:createRazorpaySandboxRecovery(options),input:{owner:intent.owner,intentId:intent.intentId,subscriptionId:'sub_fixture',confirmTestRecovery:true},setTime:t=>{now=t;}};
}
test('known uncertain unpaid sandbox subscription can be adopted without another provider write',async()=>{
 for(const creating of [false,true]){
  const f=await fixture({creating});
  assert.deepEqual(await f.recover(f.input),{mode:'test',state:'bound',subscriptionId:'sub_fixture',recovered:true,entitlementAuthorized:false,paymentCaptured:false});
  assert.equal(f.calls.length,2);assert.equal((await f.bindings.resolve('sub_fixture')).owner,'accountA');
  assert.equal(await f.storage.transaction(tx=>tx.get('entitlement:accountA')),undefined);
  await assert.rejects(f.bindings.begin('accountA','basic',start+900001),/Replacement/);
 }
});
test('wrong intent, approval, early recovery and live credentials cannot trigger lookup',async()=>{
 const f=await fixture();
 assert.throws(()=>createRazorpaySandboxRecovery({...f.options,keyId:'rzp_live_fixture'}));
 await assert.rejects(f.recover({...f.input,confirmTestRecovery:false}));
 await assert.rejects(f.recover({...f.input,intentId:'f'.repeat(32)}));
 f.setTime(start+59999);await assert.rejects(f.recover(f.input));
 assert.equal(f.calls.length,0);
});
test('unverified, paid, wrong-note, wrong-price and old subscriptions remain locked',async()=>{
 for(const opts of [{failed:true},{patch:{paid_count:1}},{patch:{status:'active'}},{patch:{notes:{micirql_test_intent:'wrong'}}},{patch:{created_at:start/1000-2}},{patch:{plan_id:'plan_wrong'}},{planPatch:{item:{amount:1,currency:'INR'}}}]){
  const f=await fixture(opts);await assert.rejects(f.recover(f.input));
  assert.equal(await f.bindings.resolve('sub_fixture'),null);
  await assert.rejects(f.bindings.begin('accountA','basic',start+900001),/reconciliation/);
 }
});
test('concurrent recovery cannot reassign an existing provider subscription',async()=>{
 const f=await fixture(),r=await f.bindings.begin('accountB','basic',start);
 await f.bindings.reserveCreation('accountB',r.intentId,start);
 await f.bindings.markCreationUncertain('accountB',r.intentId,start+1);
 await f.recover(f.input);
 await assert.rejects(f.bindings.recoverCreation('accountB',r.intentId,{subscriptionId:'sub_fixture',priceId:'plan_basic',createdAt:start},start+60001));
 assert.equal((await f.bindings.resolve('sub_fixture')).owner,'accountA');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {createRazorpaySandboxCheckout} from '../src/browser-razorpay-checkout.js';
import {CheckoutBindings} from '../src/browser-checkout-bindings.js';
function memory(){
 let data=new Map(),tail=Promise.resolve();
 return {transaction(fn){const run=tail.then(async()=>{const copy=structuredClone(data);const result=await fn({get:async k=>copy.get(k),put:async(k,v)=>copy.set(k,v),delete:async k=>copy.delete(k),list:async({prefix,limit})=>new Map([...copy].filter(([k])=>k.startsWith(prefix)).slice(0,limit))});data=copy;return result;});tail=run.catch(()=>{});return run;}};
}
const catalog=new Map([['basic',{plan:'basic',priceId:'plan_basic',amount:29900,currency:'INR'}]]);
function fixture({planPatch={},subscriptionPatch={},failPost=false}={}){
 const storage=memory(),calls=[];let now=Date.UTC(2026,11,3);
 const options={storage,catalog,keyId:'rzp_test_example',keySecret:'fixture-test-secret',clock:()=>now,fetcher:async(url,opts)=>{
  calls.push({url,method:opts.method});
  assert.equal(opts.redirect,'error');assert.equal(opts.credentials,'omit');
  if(opts.method==='GET'){
   assert.equal(url,'https://api.razorpay.com/v1/plans/plan_basic');
   return Response.json({entity:'plan',id:'plan_basic',period:'monthly',interval:1,item:{amount:29900,currency:'INR'},...planPatch});
  }
  assert.equal(url,'https://api.razorpay.com/v1/subscriptions');
  if(failPost)throw Error('ambiguous timeout');
  const body=JSON.parse(opts.body);
  assert.deepEqual(Object.keys(body).sort(),['customer_notify','notes','plan_id','quantity','total_count']);
  assert.equal(body.customer_notify,false);assert.equal(body.total_count,3);
  return Response.json({entity:'subscription',id:'sub_fixture',plan_id:body.plan_id,status:'created',quantity:1,total_count:3,paid_count:0,customer_notify:false,notes:body.notes,...subscriptionPatch});
 }};
 return {storage,calls,options,create:createRazorpaySandboxCheckout(options),advance:()=>{now+=900001;}};
}
const input={owner:'accountA',sku:'basic',confirmTestCreation:true};
test('test checkout checks provider plan and binds only verified creation without granting access',async()=>{
 const f=fixture(),result=await f.create(input);
 assert.deepEqual(result,{mode:'test',state:'bound',subscriptionId:'sub_fixture',checkoutCreated:true,entitlementAuthorized:false,paymentCaptured:false});
 assert.equal((await new CheckoutBindings(f.storage,{catalog}).resolve('sub_fixture')).owner,'accountA');
 assert.equal(await f.storage.transaction(tx=>tx.get('entitlement:accountA')),undefined);
 assert.deepEqual(f.calls.map(c=>c.method),['GET','POST']);
 await assert.rejects(f.create(input),/Replacement/);
 assert.equal(f.calls.length,2);
});
test('invalid approval, live credentials and wrong provider prices cannot create subscriptions',async()=>{
 const f=fixture({planPatch:{item:{amount:1,currency:'INR'}}});
 assert.throws(()=>createRazorpaySandboxCheckout({...f.options,keyId:'rzp_live_example'}),/Sandbox/);
 await assert.rejects(f.create({...input,confirmTestCreation:false}),/approval/);
 assert.equal(f.calls.length,0);
 await assert.rejects(f.create(input),/catalog mismatch/);
 assert.deepEqual(f.calls.map(c=>c.method),['GET']);
});
test('ambiguous write or untrusted response locks intent against retry after expiry',async()=>{
 for(const options of [{failPost:true},{subscriptionPatch:{plan_id:'plan_wrong'}},{subscriptionPatch:{paid_count:1}}]){
  const f=fixture(options),result=await f.create(input);
  assert.equal(result.state,'manual_review');assert.equal(result.retryAllowed,false);assert.equal(result.entitlementAuthorized,false);
  f.advance();await assert.rejects(f.create(input),/reconciliation/);
  assert.equal(f.calls.filter(c=>c.method==='POST').length,1);
  assert.equal(await f.storage.transaction(tx=>tx.get('entitlement:accountA')),undefined);
 }
});
test('concurrent creation attempts reserve at most one provider write',async()=>{
 const f=fixture(),second=createRazorpaySandboxCheckout(f.options);
 const outcomes=await Promise.allSettled([f.create(input),second(input)]);
 assert.equal(outcomes.filter(r=>r.status==='fulfilled'&&r.value.state==='bound').length,1);
 assert.equal(f.calls.filter(c=>c.method==='POST').length,1);
});

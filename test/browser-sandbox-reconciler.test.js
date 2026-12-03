import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {CheckoutBindings} from '../src/browser-checkout-bindings.js';
import {PaymentEventQueue} from '../src/browser-payment-events.js';
import {verifyRazorpayNotification} from '../src/browser-razorpay-verification.js';
import {createRazorpayPeriodReader} from '../src/browser-razorpay-period.js';
import {createSandboxReconciler} from '../src/browser-sandbox-reconciler.js';
import {BrowserUsage} from '../src/browser-usage.js';
const now=Date.UTC(2026,11,3),start=now/1000-3600,end=start+30*86400;
const secret='example-test-webhook-secret';
function memory(){
 let data=new Map(),tail=Promise.resolve();
 return {transaction(fn){const run=tail.then(async()=>{const copy=structuredClone(data);const result=await fn({get:async k=>copy.get(k),put:async(k,v)=>copy.set(k,v),delete:async k=>copy.delete(k),list:async({prefix,limit})=>new Map([...copy].filter(([k])=>k.startsWith(prefix)).slice(0,limit))});data=copy;return result;});tail=run.catch(()=>{});return run;}};
}
async function fixture({subPatch={},invoicePatch={},paymentPatch={},fail=false}={}){
 const storage=memory(),queue=new PaymentEventQueue(storage),bindings=new CheckoutBindings(storage,{catalog:new Map([['basic',{plan:'basic',priceId:'plan_basic',amount:299,currency:'USD'}]])});
 const intent=await bindings.begin('accountA','basic',now);
 await bindings.bind('accountA',intent.intentId,{subscriptionId:'sub_one',priceId:'plan_basic'},now);
 const sub={entity:'subscription',id:'sub_one',plan_id:'plan_basic',quantity:1,status:'active',current_start:start,current_end:end,...subPatch};
 const invoice={id:'inv_one',entity:'invoice',type:'invoice',subscription_id:'sub_one',billing_start:start,billing_end:end,status:'paid',payment_id:'pay_one',amount:299,amount_paid:299,amount_due:0,currency:'USD',...invoicePatch};
 const payment={entity:'payment',id:'pay_one',invoice_id:'inv_one',amount:299,currency:'USD',status:'captured',captured:true,amount_refunded:0,refund_status:null,...paymentPatch};
 const calls=[];
 const reader=createRazorpayPeriodReader({keyId:'rzp_test_example',keySecret:'example-test-api-secret',fetcher:async(u,o)=>{
  calls.push(u);assert.equal(o.method,'GET');assert.equal(o.redirect,'error');
  if(fail)return new Response(null,{status:503});
  if(u.endsWith('/subscriptions/sub_one'))return Response.json(sub);
  if(u.endsWith('/invoices?subscription_id=sub_one&count=10'))return Response.json({entity:'collection',count:1,items:[invoice]});
  if(u.endsWith('/payments/pay_one'))return Response.json(payment);
  throw Error('Unexpected request');
 }});
 const body=JSON.stringify({entity:'event',account_id:'acc_example',event:'subscription.charged',created_at:now/1000,payload:{subscription:{entity:{id:'sub_one'}},payment:{entity:{id:'pay_one'}}}});
 const request=new Request('https://tools.micirql.com/test',{method:'POST',headers:{'content-type':'application/json','x-razorpay-signature':createHmac('sha256',secret).update(body).digest('hex'),'x-razorpay-event-id':'evt_one'},body});
 const verified=await verifyRazorpayNotification(request,{secret,accountId:'acc_example'});
 await queue.enqueue(verified,now);
 const reconcile=createSandboxReconciler({queue,bindings,reader,clock:()=>now+1});
 return {storage,queue,verified,reconcile,calls};
}
test('signed notification reconciles exact paid period without activating paid quota',async()=>{
 const f=await fixture(),digest=f.verified.bodyDigest;
 assert.deepEqual(await f.reconcile(digest),{state:'completed',entitlementAuthorized:false});
 assert.equal(f.calls.length,3);
 const stored=await f.storage.transaction(tx=>tx.get('payment-event:'+digest));
 assert.equal(stored.sandboxEvidence.periodEnd,end*1000);
 assert.equal(stored.sandboxEvidence.disputeStatus,'not_verified');
 assert.equal((await new BrowserUsage(f.storage).get('accountA',now+1)).plan,'free');
 assert.equal(await f.storage.transaction(tx=>tx.get('entitlement:accountA')),undefined);
 assert.equal((await f.reconcile(digest)).state,'not_claimed');
});
test('unpaid, mismatched period, refund and inactive subscriptions require review',async()=>{
 for(const options of [{invoicePatch:{status:'issued'}},{invoicePatch:{billing_end:end-1}},{paymentPatch:{amount_refunded:1}},{subPatch:{status:'cancelled'}}]){
  const f=await fixture(options);
  assert.deepEqual(await f.reconcile(f.verified.bodyDigest),{state:'manual_review',entitlementAuthorized:false});
  assert.equal((await new BrowserUsage(f.storage).get('accountA',now+1)).plan,'free');
 }
});
test('provider failure retries without creating a payment entitlement',async()=>{
 const f=await fixture({fail:true});
 assert.deepEqual(await f.reconcile(f.verified.bodyDigest),{state:'pending',entitlementAuthorized:false});
 assert.equal((await f.reconcile(f.verified.bodyDigest)).state,'not_claimed');
});

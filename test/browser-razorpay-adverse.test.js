import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {verifyRazorpayNotification} from '../src/browser-razorpay-verification.js';
import {PaymentEventQueue} from '../src/browser-payment-events.js';
import {createSandboxReconciler} from '../src/browser-sandbox-reconciler.js';
import {createRazorpayAdverseReader} from '../src/browser-razorpay-adverse.js';
const now=Date.UTC(2026,11,3),secret='fixture-webhook-secret';
function memory(){
 let data=new Map(),tail=Promise.resolve();
 return {transaction(fn){const run=tail.then(async()=>{const copy=structuredClone(data);const result=await fn({get:async k=>copy.get(k),put:async(k,v)=>copy.set(k,v),delete:async k=>copy.delete(k),list:async({prefix,limit})=>new Map([...copy].filter(([k])=>k.startsWith(prefix)).slice(0,limit))});data=copy;return result;});tail=run.catch(()=>{});return run;}};
}
async function notification(kind,conflict=false){
 const event=kind==='refund'?'refund.processed':'payment.dispute.created';
 const body=JSON.stringify({entity:'event',account_id:'acc_fixture',event,created_at:now/1000,payload:{[kind]:{entity:{id:kind==='refund'?'rfnd_fixture':'disp_fixture',payment_id:'pay_fixture'}},...(conflict?{payment:{entity:{id:'pay_other'}}}:{})}});
 return verifyRazorpayNotification(new Request('https://example.com/webhook',{method:'POST',headers:{'content-type':'application/json','x-razorpay-signature':createHmac('sha256',secret).update(body).digest('hex'),'x-razorpay-event-id':'evt_fixture'},body}),{secret,accountId:'acc_fixture'});
}
test('authenticated refund and dispute hints are retained without raw payload and always routed to manual review',async()=>{
 for(const kind of ['refund','dispute']){
  const n=await notification(kind);assert.equal(n.adverseKind,kind);assert.equal(n.paymentId,'pay_fixture');assert.equal(n.subscriptionId,null);
  const storage=memory(),queue=new PaymentEventQueue(storage);
  await queue.enqueue(n,now);
  const reconcile=createSandboxReconciler({queue,bindings:{resolve:()=>{throw Error('Unexpected lookup');}},reader:{read:()=>{throw Error('Unexpected renewal');}},clock:()=>now+1});
  assert.deepEqual(await reconcile(n.bodyDigest),{state:'manual_review',entitlementAuthorized:false});
  const record=await storage.transaction(tx=>tx.get('payment-event:'+n.bodyDigest));
  assert.equal(record.adverseId,n.adverseId);assert.equal(record.state,'manual_review');assert.equal(record.sandboxEvidence,undefined);
  assert.equal(await storage.transaction(tx=>tx.get('entitlement:accountA')),undefined);
  const conflict=await notification(kind,true);assert.equal(conflict.paymentId,null);assert.equal(conflict.adverseId,null);
 }
});
test('adverse queue record cannot be marked positively reconciled even by a caller with its lease',async()=>{
 const n=await notification('refund'),q=new PaymentEventQueue(memory());
 await q.enqueue(n,now);const lease=await q.claim(n.bodyDigest,now);
 await assert.rejects(q.finish(n.bodyDigest,lease.fence,'reconciled',now+1),/manual review/);
});
const binding={mode:'test',state:'bound',owner:'accountA',subscriptionId:'sub_fixture',amount:29900,currency:'INR'};
const invoice={mode:'test',owner:'accountA',subscriptionId:'sub_fixture',invoiceId:'inv_fixture',amount:29900,currency:'INR'};
function reader(kind,{paymentPatch={},itemPatch={}}={}){
 const calls=[];
 const options={keyId:'rzp_test_fixture',keySecret:'fixture-test-secret',fetcher:async(url,opts)=>{
  calls.push(url);assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');
  if(url.endsWith('/payments/pay_fixture'))return Response.json({entity:'payment',id:'pay_fixture',invoice_id:'inv_fixture',amount:29900,currency:'INR',amount_refunded:kind==='refund'?500:0,...paymentPatch});
  assert.equal(url,'https://api.razorpay.com/v1/'+(kind==='refund'?'refunds/rfnd_fixture':'disputes/disp_fixture'));
  return Response.json({entity:kind,id:kind==='refund'?'rfnd_fixture':'disp_fixture',payment_id:'pay_fixture',amount:500,currency:'INR',status:kind==='refund'?'processed':'won',...itemPatch});
 }};
 return {read:createRazorpayAdverseReader(options),calls,options};
}
test('read-only provider evidence is bound to invoice and never clears risk',async()=>{
 for(const kind of ['refund','dispute']){
  const f=reader(kind),n=await notification(kind),result=await f.read(n,{binding,invoice});
  assert.equal(result.kind,kind);assert.equal(result.state,'manual_review');assert.equal(result.entitlementAuthorized,false);assert.equal(result.entitlementChanged,false);assert.equal(result.riskCleared,false);
  assert.equal(f.calls.length,2);
  assert.throws(()=>createRazorpayAdverseReader({...f.options,keyId:'rzp_live_fixture'}));
 }
});
test('wrong payment, amount, currency and account binding fail closed',async()=>{
 const n=await notification('refund');
 for(const patch of [{paymentPatch:{invoice_id:'inv_other'}},{itemPatch:{payment_id:'pay_other'}},{itemPatch:{currency:'USD'}},{itemPatch:{amount:30000}}])await assert.rejects(reader('refund',patch).read(n,{binding,invoice}));
 const f=reader('refund');await assert.rejects(f.read(n,{binding,invoice:{...invoice,owner:'accountB'}}));assert.equal(f.calls.length,0);
});

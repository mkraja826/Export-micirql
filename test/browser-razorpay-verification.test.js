import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {verifyRazorpayNotification,createRazorpaySandboxVerifier} from '../src/browser-razorpay-verification.js';
const secret='example-test-webhook-secret',accountId='acc_example',url='https://tools.micirql.com/test';
const event={entity:'event',account_id:accountId,event:'subscription.charged',created_at:1796256000,payload:{subscription:{entity:{id:'sub_example',notes:{owner:'UNTRUSTED_OWNER'}}},payment:{entity:{id:'pay_example',email:'private@example.com'}}}};
const sign=s=>createHmac('sha256',secret).update(s).digest('hex');
const request=(body,signature=sign(body),eventId='evt_example')=>new Request(url,{method:'POST',headers:{'content-type':'application/json','x-razorpay-signature':signature,'x-razorpay-event-id':eventId},body});
test('raw signature validation authenticates notification without granting access',async()=>{
 const body=JSON.stringify(event,null,2);
 const result=await verifyRazorpayNotification(request(body),{secret,accountId});
 assert.equal(result.disposition,'reconciliation_required');
 assert.equal(result.subscriptionId,'sub_example');
 assert.equal(result.paymentId,'pay_example');
 assert.match(result.bodyDigest,/^[a-f0-9]{64}$/);
 assert.equal(JSON.stringify(result).includes('private@example.com'),false);
 assert.equal(JSON.stringify(result).includes('UNTRUSTED_OWNER'),false);
 const replay=await verifyRazorpayNotification(request(body,sign(body),'evt_changed'),{secret,accountId});
 assert.equal(replay.bodyDigest,result.bodyDigest);
 await assert.rejects(verifyRazorpayNotification(request(JSON.stringify(event),sign(body)),{secret,accountId}));
 await assert.rejects(verifyRazorpayNotification(request(body),{secret,accountId:'acc_other'}));
 await assert.rejects(verifyRazorpayNotification(request(body,'0'.repeat(64)),{secret,accountId}));
});
test('oversized and malformed notifications rejected',async()=>{
 for(const body of ['x'.repeat(65537),'not json',JSON.stringify({...event,created_at:'bad'})])await assert.rejects(verifyRazorpayNotification(request(body),{secret,accountId}));
});
const expected={paymentId:'pay_example',invoiceId:'inv_example',amount:299,currency:'USD'};
const payment={entity:'payment',id:expected.paymentId,invoice_id:expected.invoiceId,amount:299,currency:'USD',status:'captured',captured:true,amount_refunded:0,refund_status:null,email:'private@example.com'};
const verifier=(data=payment)=>createRazorpaySandboxVerifier({keyId:'rzp_test_example',keySecret:'example-test-api-secret',fetcher:async(u,options)=>{
 assert.equal(u,'https://api.razorpay.com/v1/payments/pay_example');assert.equal(options.method,'GET');assert.equal(options.redirect,'error');assert.match(options.headers.Authorization,/^Basic /);
 return Response.json(data);
}});
test('test-mode verification checks exact invoice, amount, currency and capture',async()=>{
 const result=await verifier().verifyPayment(expected);
 assert.equal(result.verifiedCaptured,true);assert.equal(result.entitlementAuthorized,false);
 assert.equal(JSON.stringify(result).includes('private@example.com'),false);
 for(const change of [{invoice_id:'inv_other'},{currency:'INR'},{amount:298},{id:'pay_other'}])await assert.rejects(verifier({...payment,...change}).verifyPayment(expected));
 for(const change of [{status:'authorized'},{captured:false},{amount_refunded:1},{refund_status:'partial'}])assert.equal((await verifier({...payment,...change}).verifyPayment(expected)).verifiedCaptured,false);
 assert.throws(()=>createRazorpaySandboxVerifier({keyId:'rzp_live_example',keySecret:'example-test-api-secret'}));
 await assert.rejects(verifier().verifyPayment({...expected,paymentId:'pay_../bad'}));
});

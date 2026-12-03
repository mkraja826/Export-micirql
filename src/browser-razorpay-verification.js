import {PayloadTooLargeError,readJsonLimited} from './request-limits.js';
const validId=(v,prefix)=>typeof v==='string'&&v.length<=100&&v.startsWith(prefix)&&/^[A-Za-z0-9_]+$/.test(v)&&v.length>prefix.length;
const encoder=new TextEncoder();
const hex=bytes=>Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
async function readRaw(request,max=65536){
 const length=Number(request.headers.get('content-length'));
 if(Number.isFinite(length)&&length>max)throw new PayloadTooLargeError();
 if(!request.body)throw Error('Missing body');
 const reader=request.body.getReader(),chunks=[];let total=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;
  if(total>max){await reader.cancel().catch(()=>{});throw new PayloadTooLargeError();}chunks.push(value);}
 }finally{reader.releaseLock();}
 const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}return bytes;
}
// This only authenticates a notification. It does not authorize any entitlement
// change. Reconcile with trusted checkout binding and provider state first.
export async function verifyRazorpayNotification(request,{secret,accountId}){
 if(typeof secret!=='string'||secret.length<16||secret.length>512||!validId(accountId,'acc_'))throw Error('Invalid webhook configuration');
 if(request.method!=='POST'||request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')throw Error('Invalid notification request');
 const signature=request.headers.get('x-razorpay-signature')||'',eventId=request.headers.get('x-razorpay-event-id')||'';
 if(!/^[a-fA-F0-9]{64}$/.test(signature)||!/^[A-Za-z0-9_-]{1,128}$/.test(eventId))throw Error('Invalid notification headers');
 const raw=await readRaw(request);
 const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 const supplied=Uint8Array.from(signature.match(/../g),x=>parseInt(x,16));
 if(!await crypto.subtle.verify('HMAC',key,supplied,raw))throw Error('Invalid notification signature');
 const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
 if(body?.entity!=='event'||body.account_id!==accountId||typeof body.event!=='string'||!/^(?:[a-z_]+\.[a-z_]+|payment\.dispute\.[a-z_]+)$/.test(body.event)||!Number.isSafeInteger(body.created_at)||body.created_at<0)throw Error('Invalid notification payload');
 const subscriptionId=body.payload?.subscription?.entity?.id,paymentId=body.payload?.payment?.entity?.id;
 const adverseKind=body.event.startsWith('refund.')?'refund':body.event.startsWith('payment.dispute.')?'dispute':null;
 const adverse=adverseKind?body.payload?.[adverseKind]?.entity:null;
 const adverseId=validId(adverse?.id,adverseKind==='refund'?'rfnd_':'disp_')?adverse.id:null;
 const adversePayment=validId(adverse?.payment_id,'pay_')?adverse.payment_id:null;
 const paymentHint=validId(paymentId,'pay_')?paymentId:null;
 // Conflicting signed references must not be used to select an account.
 const conflict=adversePayment!==null&&paymentHint!==null&&adversePayment!==paymentHint;
 // The event ID header is not covered by the HMAC. Use the signed-body digest
 // as an additional deduplication key. No raw payload or PII is returned.
 return {eventId,bodyDigest:hex(await crypto.subtle.digest('SHA-256',raw)),event:body.event,createdAt:body.created_at,
  subscriptionId:validId(subscriptionId,'sub_')?subscriptionId:null,paymentId:conflict?null:(paymentHint??adversePayment),
  ...(adverseKind?{adverseKind,adverseId:conflict?null:adverseId}:{}),
  disposition:'reconciliation_required'};
}
// Read-only test-mode lookup. Expected invoice/amount/currency MUST originate
// from a trusted checkout or invoice binding, not an incoming client request.
// Captured payment alone does not prove a subscription period is paid.
export function createRazorpaySandboxVerifier({keyId,keySecret,fetcher=fetch}){
 if(typeof keyId!=='string'||!/^rzp_test_[A-Za-z0-9]{1,100}$/.test(keyId)||typeof keySecret!=='string'||!/^[!-~]{16,256}$/.test(keySecret))throw Error('Test credentials required');
 return {async verifyPayment({paymentId,invoiceId,amount,currency}){
  if(!validId(paymentId,'pay_')||!validId(invoiceId,'inv_')||!Number.isSafeInteger(amount)||amount<1||typeof currency!=='string'||!/^[A-Z]{3}$/.test(currency))throw Error('Invalid expected payment');
  const response=await fetcher('https://api.razorpay.com/v1/payments/'+paymentId,{method:'GET',headers:{Authorization:'Basic '+btoa(keyId+':'+keySecret),Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error('Provider lookup unavailable');
  const p=await readJsonLimited(response,65536);
  if(p?.entity!=='payment'||p.id!==paymentId||p.invoice_id!==invoiceId||p.amount!==amount||p.currency!==currency)throw Error('Payment binding mismatch');
  return {paymentId,invoiceId,amount,currency,verifiedCaptured:p.status==='captured'&&p.captured===true&&p.amount_refunded===0&&p.refund_status===null,
   entitlementAuthorized:false,mode:'test'};
 }};
}

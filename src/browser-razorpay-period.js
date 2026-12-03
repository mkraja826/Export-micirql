import {readJsonLimited} from './request-limits.js';
import {createRazorpaySandboxVerifier} from './browser-razorpay-verification.js';
const id=(v,p)=>typeof v==='string'&&v.startsWith(p)&&v.length>p.length&&/^[A-Za-z0-9_]{1,100}$/.test(v);
const seconds=v=>Number.isSafeInteger(v)&&v>=0&&v<=253402214400;
export function createRazorpayPeriodReader({keyId,keySecret,fetcher=fetch}){
 const payments=createRazorpaySandboxVerifier({keyId,keySecret,fetcher});
 async function get(path){
  const r=await fetcher('https://api.razorpay.com/v1/'+path,{method:'GET',headers:{Authorization:'Basic '+btoa(keyId+':'+keySecret),Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error('Provider unavailable');return readJsonLimited(r,262144);
 }
 return {async read(binding,now){
  if(binding?.mode!=='test'||binding.state!=='bound'||!id(binding.subscriptionId,'sub_')||!id(binding.priceId,'plan_')||!Number.isSafeInteger(binding.amount)||binding.amount<1||!['INR','USD'].includes(binding.currency)||!Number.isSafeInteger(now)||now<0)throw Error('Invalid trusted binding');
  const sub=await get('subscriptions/'+binding.subscriptionId);
  if(sub?.entity!=='subscription'||sub.id!==binding.subscriptionId||sub.plan_id!==binding.priceId||sub.quantity!==1)throw Error('Subscription binding mismatch');
  const base={mode:'test',subscriptionId:binding.subscriptionId,priceId:binding.priceId,entitlementAuthorized:false};
  if(sub.status!=='active')return {...base,state:'manual_review',reason:'subscription_not_active'};
  if(!seconds(sub.current_start)||!seconds(sub.current_end)||sub.current_start*1000>now||sub.current_end*1000<=now||sub.current_end*1000>now+370*86400000||sub.current_start>=sub.current_end)return {...base,state:'manual_review',reason:'period_unverified'};
  // Bounded first page only. An absent invoice is not proof of nonpayment.
  const list=await get('invoices?subscription_id='+binding.subscriptionId+'&count=10');
  if(list?.entity!=='collection'||!Array.isArray(list.items)||list.items.length>10||list.count!==list.items.length)throw Error('Invalid invoice collection');
  const candidates=list.items.filter(i=>i?.entity==='invoice'&&i.type==='invoice'&&i.subscription_id===binding.subscriptionId&&i.billing_start===sub.current_start&&i.billing_end===sub.current_end);
  if(candidates.length!==1)return {...base,state:'manual_review',reason:'current_invoice_ambiguous_or_missing'};
  const invoice=candidates[0];
  if(!id(invoice.id,'inv_')||!id(invoice.payment_id,'pay_')||invoice.status!=='paid'||invoice.amount!==binding.amount||invoice.amount_paid!==binding.amount||invoice.amount_due!==0||invoice.currency!==binding.currency)return {...base,state:'manual_review',reason:'invoice_not_fully_verified'};
  const payment=await payments.verifyPayment({paymentId:invoice.payment_id,invoiceId:invoice.id,amount:binding.amount,currency:binding.currency});
  if(!payment.verifiedCaptured)return {...base,state:'manual_review',reason:'payment_not_captured_or_refunded'};
  return {...base,state:'verified_sample',invoiceId:invoice.id,paymentId:invoice.payment_id,amount:binding.amount,currency:binding.currency,periodStart:sub.current_start*1000,periodEnd:sub.current_end*1000,disputeStatus:'not_verified'};
 }};
}

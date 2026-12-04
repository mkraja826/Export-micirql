import {readJsonLimited} from './request-limits.js';
const id=(v,p)=>typeof v==='string'&&v.startsWith(p)&&v.length>p.length&&/^[A-Za-z0-9_]{1,100}$/.test(v);
// Operator-only test-mode evidence. No refund, dispute acceptance, resolution,
// entitlement changes or clearing of the manual-review queue are permitted.
export function createRazorpayAdverseReader({keyId,keySecret,fetcher}){
 if(typeof keyId!=='string'||!/^rzp_test_[A-Za-z0-9]{1,100}$/.test(keyId)||typeof keySecret!=='string'||!/^[!-~]{16,256}$/.test(keySecret)||typeof fetcher!=='function')throw Error('Test credentials and trusted transport required');
 async function get(path){
  const r=await fetcher('https://api.razorpay.com/v1/'+path,{method:'GET',headers:{Authorization:'Basic '+btoa(keyId+':'+keySecret),Accept:'application/json'},redirect:'error',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error('Provider lookup unavailable');
  return readJsonLimited(r,65536);
 }
 return async function read(notification,{binding,invoice}){
  // Both records must originate in the trusted checkout registry, never in
  // client JSON. A signed notification alone is not proof of account ownership.
  const kind=notification?.event?.startsWith('refund.')?'refund':notification?.event?.startsWith('payment.dispute.')?'dispute':null;
  if(!kind||notification.adverseKind!==kind||!id(notification.adverseId,kind==='refund'?'rfnd_':'disp_')||!id(notification.paymentId,'pay_')||
    binding?.mode!=='test'||binding.state!=='bound'||!id(binding.subscriptionId,'sub_')||invoice?.mode!=='test'||invoice.owner!==binding.owner||invoice.subscriptionId!==binding.subscriptionId||!id(invoice.invoiceId,'inv_')||invoice.amount!==binding.amount||invoice.currency!==binding.currency||
    !Number.isSafeInteger(binding.amount)||binding.amount<1||!['INR','USD'].includes(binding.currency)||notification.subscriptionId!=null&&notification.subscriptionId!==binding.subscriptionId)throw Error('Trusted adverse-event binding required');
  const payment=await get('payments/'+notification.paymentId);
  if(payment?.entity!=='payment'||payment.id!==notification.paymentId||payment.invoice_id!==invoice.invoiceId||payment.amount!==binding.amount||payment.currency!==binding.currency||!Number.isSafeInteger(payment.amount_refunded)||payment.amount_refunded<0||payment.amount_refunded>payment.amount)throw Error('Adverse payment binding mismatch');
  const item=await get((kind==='refund'?'refunds/':'disputes/')+notification.adverseId);
  if(item?.entity!==kind||item.id!==notification.adverseId||item.payment_id!==payment.id||item.currency!==binding.currency||!Number.isSafeInteger(item.amount)||item.amount<1||item.amount>payment.amount||typeof item.status!=='string'||!/^[a-z_]{1,40}$/.test(item.status))throw Error('Adverse record mismatch');
  // Never infer that a closed/failed/won event clears all outstanding risks.
  return {mode:'test',state:'manual_review',kind,subscriptionId:binding.subscriptionId,invoiceId:invoice.invoiceId,paymentId:payment.id,adverseId:item.id,providerStatus:item.status,amount:item.amount,currency:item.currency,paymentAmountRefunded:payment.amount_refunded,entitlementAuthorized:false,entitlementChanged:false,riskCleared:false};
 };
}

import {CheckoutBindings} from './browser-checkout-bindings.js';
import {readJsonLimited} from './request-limits.js';
const id=(v,p)=>typeof v==='string'&&v.startsWith(p)&&v.length>p.length&&/^[A-Za-z0-9_]{1,100}$/.test(v);
// Operator-only sandbox retirement of a subscription already cancelled at
// the provider. Does not initiate cancellation, refunds or new subscriptions.
export function createSandboxCancellationReader({storage,catalog,keyId,keySecret,fetcher,clock=Date.now}){
 if(typeof keyId!=='string'||!/^rzp_test_[A-Za-z0-9]{1,100}$/.test(keyId)||typeof keySecret!=='string'||!/^[!-~]{16,256}$/.test(keySecret)||typeof fetcher!=='function')throw Error('Test credentials and trusted transport required');
 const bindings=new CheckoutBindings(storage,{catalog});
 return async function retire({owner,subscriptionId,confirmTestRetirement}){
  if(confirmTestRetirement!==true||!id(subscriptionId,'sub_'))throw Error('Explicit sandbox retirement approval required');
  const record=await bindings.resolve(subscriptionId);
  if(record?.owner!==owner||record.mode!=='test')throw Error('Trusted binding required');
  const r=await fetcher('https://api.razorpay.com/v1/subscriptions/'+subscriptionId,{method:'GET',headers:{Authorization:'Basic '+btoa(keyId+':'+keySecret),Accept:'application/json'},redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error('Cancellation lookup unavailable');
  const sub=await readJsonLimited(r,65536),now=clock();
  if(sub?.entity!=='subscription'||sub.id!==subscriptionId||sub.plan_id!==record.priceId||sub.status!=='cancelled'||sub.quantity!==1||sub.notes?.micirql_test_intent!==record.intentId||!Number.isSafeInteger(sub.ended_at)||sub.ended_at<0||sub.ended_at>253402214400||sub.ended_at*1000>now||sub.has_scheduled_changes!==false)throw Error('Terminal cancellation not verified');
  // A future paid period must not be discarded in this conservative path.
  if(sub.current_end!==null&&(!Number.isSafeInteger(sub.current_end)||sub.current_end<0||sub.current_end*1000>now))throw Error('Paid period requires review');
  return bindings.retireCancelled(owner,{subscriptionId,intentId:record.intentId,priceId:record.priceId,endedAt:sub.ended_at*1000},now);
 };
}

import {CheckoutBindings} from './browser-checkout-bindings.js';
import {readJsonLimited} from './request-limits.js';
const validId=(v,p)=>typeof v==='string'&&v.startsWith(p)&&v.length>p.length&&/^[A-Za-z0-9_]{1,100}$/.test(v);
// Operator-only adoption of a known existing sandbox subscription. No create,
// cancel, refund, retry, payment or entitlement actions are performed.
export function createRazorpaySandboxRecovery({storage,catalog,keyId,keySecret,fetcher,clock=Date.now}){
 if(typeof keyId!=='string'||!/^rzp_test_[A-Za-z0-9]{1,100}$/.test(keyId)||typeof keySecret!=='string'||!/^[!-~]{16,256}$/.test(keySecret)||typeof fetcher!=='function')throw Error('Sandbox transport and test credentials required');
 const bindings=new CheckoutBindings(storage,{catalog});
 async function get(path){
  const response=await fetcher('https://api.razorpay.com/v1/'+path,{method:'GET',headers:{Authorization:'Basic '+btoa(keyId+':'+keySecret),Accept:'application/json'},redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error('Recovery lookup unavailable');
  return readJsonLimited(response,65536);
 }
 return async function recover({owner,intentId,subscriptionId,confirmTestRecovery}){
  if(confirmTestRecovery!==true||!validId(subscriptionId,'sub_'))throw Error('Explicit sandbox recovery approval required');
  const intent=await bindings.recoveryIntent(owner,intentId,clock());
  if(!validId(intent.priceId,'plan_'))throw Error('Invalid reserved plan');
  const plan=await get('plans/'+intent.priceId);
  if(plan?.entity!=='plan'||plan.id!==intent.priceId||plan.period!=='monthly'||plan.interval!==1||plan.item?.amount!==intent.amount||plan.item?.currency!==intent.currency)throw Error('Recovery plan mismatch');
  const sub=await get('subscriptions/'+subscriptionId);
  if(sub?.entity!=='subscription'||sub.id!==subscriptionId||sub.plan_id!==intent.priceId||sub.status!=='created'||sub.quantity!==1||sub.total_count!==3||sub.paid_count!==0||sub.customer_notify!==false||sub.notes?.micirql_test_intent!==intent.intentId||!Number.isSafeInteger(sub.created_at)||sub.created_at<0||sub.created_at>253402214400)throw Error('Recovery subscription mismatch');
  const bound=await bindings.recoverCreation(owner,intentId,{subscriptionId,priceId:sub.plan_id,createdAt:sub.created_at*1000},clock());
  return {mode:'test',state:'bound',subscriptionId:bound.subscriptionId,recovered:true,entitlementAuthorized:false,paymentCaptured:false};
 };
}

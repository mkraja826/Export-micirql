import {readJsonLimited} from './request-limits.js';
import {CheckoutBindings} from './browser-checkout-bindings.js';
const validId=(v,p)=>typeof v==='string'&&v.startsWith(p)&&v.length>p.length&&/^[A-Za-z0-9_]{1,100}$/.test(v);
// Internal operator-only sandbox adapter. No route, UI, live credentials,
// payment collection, or entitlement activation. Injected transport required.
export function createRazorpaySandboxCheckout({storage,catalog,keyId,keySecret,fetcher,clock=Date.now}){
 if(typeof keyId!=='string'||!/^rzp_test_[A-Za-z0-9]{1,100}$/.test(keyId)||typeof keySecret!=='string'||!/^[!-~]{16,256}$/.test(keySecret)||typeof fetcher!=='function')throw Error('Sandbox transport and test credentials required');
 const bindings=new CheckoutBindings(storage,{catalog});
 const auth='Basic '+btoa(keyId+':'+keySecret);
 async function request(path,method,body){
  const res=await fetcher('https://api.razorpay.com/v1/'+path,{method,headers:{Authorization:auth,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(10000)});
  if(!res.ok)throw Error('Sandbox provider request failed');
  return readJsonLimited(res,65536);
 }
 return async function create({owner,sku,confirmTestCreation}){
  if(confirmTestCreation!==true)throw Error('Explicit sandbox creation approval required');
  const intent=await bindings.begin(owner,sku,clock());
  if(!validId(intent.priceId,'plan_'))throw Error('Invalid catalog price');
  const plan=await request('plans/'+intent.priceId,'GET');
  if(plan?.entity!=='plan'||plan.id!==intent.priceId||plan.period!=='monthly'||plan.interval!==1||plan.item?.amount!==intent.amount||plan.item?.currency!==intent.currency)throw Error('Sandbox catalog mismatch');
  const reservation=await bindings.reserveCreation(owner,intent.intentId,clock());
  try{
   const result=await request('subscriptions','POST',{plan_id:reservation.priceId,total_count:3,quantity:1,customer_notify:false,notes:{micirql_test_intent:reservation.intentId}});
   if(result?.entity!=='subscription'||!validId(result.id,'sub_')||result.plan_id!==reservation.priceId||result.status!=='created'||result.quantity!==1||result.total_count!==3||result.paid_count!==0||result.customer_notify!==false||result.notes?.micirql_test_intent!==reservation.intentId)throw Error('Sandbox subscription response mismatch');
   await bindings.finishCreation(owner,reservation.intentId,{subscriptionId:result.id,priceId:result.plan_id},clock());
   return {mode:'test',state:'bound',subscriptionId:result.id,checkoutCreated:true,entitlementAuthorized:false,paymentCaptured:false};
  }catch{
   // A timeout, provider error, malformed response or local persistence failure
   // can hide a successful remote write. Never resend the POST automatically.
   try{await bindings.markCreationUncertain(owner,reservation.intentId,clock());}catch{/* durable creating state still blocks retries */}
   return {mode:'test',state:'manual_review',checkoutCreated:null,retryAllowed:false,entitlementAuthorized:false,paymentCaptured:false};
  }
 };
}

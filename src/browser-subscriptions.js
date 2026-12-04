import {PLAN_LIMITS} from './browser-usage.js';
// Internal service only. No browser, MCP or public webhook may call these
// methods until a provider adapter has verified payment and account binding.
const identifier=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0&&v<=253402214400000;
const states=new Set(['active','cancel_at_period_end','past_due','cancelled','refunded','disputed']);
const paidStates=new Set(['active','cancel_at_period_end']);
const paidPlan=v=>v!=='free'&&typeof v==='string'&&Object.hasOwn(PLAN_LIMITS,v);
export class BrowserSubscriptions{
 constructor(storage,{prices=new Map()}={}){
  if(!(prices instanceof Map)||prices.size>100)throw Error('Invalid price catalog');
  for(const [key,plan] of prices)if(typeof key!=='string'||!/^[A-Za-z0-9_-]{1,128}:[A-Za-z0-9_-]{1,128}$/.test(key)||!paidPlan(plan))throw Error('Invalid catalog entry');
  this.storage=storage;this.prices=new Map(prices);
 }
 key(owner){if(!identifier(owner))throw Error('Invalid account');return 'subscription:'+owner;}
 // Must follow server-created checkout/account linkage, never client metadata.
 async bind(owner,{provider,subscriptionId},now){
  if(!identifier(provider)||!identifier(subscriptionId)||!time(now))throw Error('Invalid subscription binding');
  const key=this.key(owner);
  return this.storage.transaction(async tx=>{
   const existing=await tx.get(key);
   if(existing){
    if(existing.provider!==provider||existing.subscriptionId!==subscriptionId)throw Error('Subscription already bound');
    return {bound:true};
   }
   await tx.put(key,{owner,provider,subscriptionId,revision:0,createdAt:now,status:'pending'});
   return {bound:true};
  });
 }
 // Internal replacement after authoritative terminal cancellation and trusted
 // ownership verification of the NEW subscription. This does not call a
 // provider or enable paid access. Retired identifiers cannot be reused.
 async replaceCancelled(owner,{provider,previousSubscriptionId,previousRevision,subscriptionId},now){
  if(!identifier(provider)||!identifier(previousSubscriptionId)||!identifier(subscriptionId)||previousSubscriptionId===subscriptionId||!Number.isSafeInteger(previousRevision)||previousRevision<1||!time(now))throw Error('Invalid replacement');
  const key=this.key(owner),prefix='subscription-retired:'+owner+':';
  return this.storage.transaction(async tx=>{
   const prior=await tx.get(key);
   if(prior?.owner!==owner||prior.provider!==provider||prior.subscriptionId!==previousSubscriptionId||prior.revision!==previousRevision||prior.status!=='cancelled'||!time(prior.paidThrough)||prior.paidThrough>now||now<(prior.updatedAt??prior.createdAt))throw Error('Terminal cancellation required');
   const oldKey=prefix+provider+':'+previousSubscriptionId,newKey=prefix+provider+':'+subscriptionId;
   if(await tx.get(oldKey)||await tx.get(newKey))throw Error('Retired subscription cannot be reused');
   const countKey='subscription-replacement-count:'+owner,count=await tx.get(countKey)??0;
   if(!Number.isSafeInteger(count)||count<0||count>=24)throw Error('Replacement capacity reached');
   await tx.put(oldKey,{provider,subscriptionId:previousSubscriptionId,revision:previousRevision,retiredAt:now});
   await tx.put(countKey,count+1);
   await tx.put(key,{owner,provider,subscriptionId,revision:0,status:'pending',createdAt:now});
   await tx.delete('entitlement:'+owner);
   return {replaced:true,status:'pending',plan:'free',entitlementAuthorized:false};
  });
 }
 // Input is a normalized authoritative provider snapshot, not a webhook body.
 // Adapter must reconcile provider state and allocate monotonic revisions;
 // provider timestamps alone do not establish reliable ordering.
 async applyVerifiedSnapshot(owner,input,now){
  const key=this.key(owner);
  const fields=['provider','subscriptionId','priceId','revision','status','paidThrough'];
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==fields.length||fields.some(k=>!Object.hasOwn(input,k))||
    !identifier(input.provider)||!identifier(input.subscriptionId)||!identifier(input.priceId)||
    !Number.isSafeInteger(input.revision)||input.revision<1||!states.has(input.status)||!time(input.paidThrough)||!time(now)||
    input.paidThrough>now+370*86400000)throw Error('Invalid verified snapshot');
  const plan=this.prices.get(input.provider+':'+input.priceId);
  if(!paidPlan(plan))throw Error('Unmapped provider price');
  const fingerprint=JSON.stringify(fields.map(k=>input[k]));
  return this.storage.transaction(async tx=>{
   const prior=await tx.get(key);
   if(!prior||prior.owner!==owner||prior.provider!==input.provider||prior.subscriptionId!==input.subscriptionId)throw Error('Subscription binding mismatch');
   if(input.revision<prior.revision)return {applied:false,reason:'stale'};
   if(input.revision===prior.revision){
    if(prior.fingerprint!==fingerprint)throw Error('Conflicting snapshot revision');
    return {applied:false,reason:'duplicate'};
   }
   if(now<(prior.updatedAt??prior.createdAt))throw Error('Clock regression');
   if(prior.status==='cancelled'&&input.status!=='cancelled')throw Error('Cancelled subscription is terminal');
   const entitled=paidStates.has(input.status)&&input.paidThrough>now;
   const next={...prior,priceId:input.priceId,plan,status:input.status,paidThrough:input.paidThrough,
    revision:input.revision,fingerprint,updatedAt:now};
   await tx.put(key,next);
   if(entitled)await tx.put('entitlement:'+owner,{owner,plan,status:'active',expiresAt:input.paidThrough});
   else await tx.delete('entitlement:'+owner);
   return {applied:true,plan:entitled?plan:'free',status:input.status,expiresAt:entitled?input.paidThrough:null};
  });
 }
 async status(owner,now){
  if(!time(now))throw Error('Invalid time');
  return this.storage.transaction(async tx=>{
   const sub=await tx.get(this.key(owner));
   const entitled=sub&&paidStates.has(sub.status)&&sub.paidThrough>now;
   return {plan:entitled?sub.plan:'free',status:sub?.status??'unbound',paidThrough:sub?.paidThrough??null,
    accessActive:!!entitled,billingConnected:false};
  });
 }
}

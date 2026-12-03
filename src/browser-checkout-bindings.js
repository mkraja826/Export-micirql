import {PLAN_LIMITS} from './browser-usage.js';
// Internal sandbox foundation. Run in ONE trusted registry storage namespace,
// not separately per owner. No public endpoint or payment creation is provided.
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const providerId=(v,p)=>id(v)&&v.startsWith(p)&&v.length>p.length;
const time=v=>Number.isSafeInteger(v)&&v>=0&&v<=253402214400000;
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
export class CheckoutBindings{
 constructor(storage,{catalog=new Map(),maxAccounts=1000}={}){
  if(!(catalog instanceof Map)||catalog.size>100||!Number.isInteger(maxAccounts)||maxAccounts<1||maxAccounts>10000)throw Error('Invalid checkout configuration');
  for(const [sku,p] of catalog){
   if(!id(sku)||!p||p.plan==='free'||!Object.hasOwn(PLAN_LIMITS,p.plan)||!providerId(p.priceId,'plan_')||!Number.isSafeInteger(p.amount)||p.amount<1||!['INR','USD'].includes(p.currency))throw Error('Invalid catalog');
  }
  this.storage=storage;this.catalog=new Map([...catalog].map(([k,v])=>[k,{plan:v.plan,priceId:v.priceId,amount:v.amount,currency:v.currency}]));this.maxAccounts=maxAccounts;
 }
 async begin(owner,sku,now){
  const price=this.catalog.get(sku);
  if(!id(owner)||!price||!time(now))throw Error('Invalid checkout intent');
  const key='checkout:'+owner,intentId=token();
  return this.storage.transaction(async tx=>{
   const old=await tx.get(key);
   if(old){
    if(old.state==='bound')throw Error('Replacement subscription workflow required');
    if(['creating','manual_review'].includes(old.state))throw Error('Checkout creation requires reconciliation');
    if(old.state==='pending'&&old.expiresAt>now){
     if(old.sku!==sku)throw Error('Checkout already pending');
     return old;
    }
   }else if((await tx.list({prefix:'checkout:',limit:this.maxAccounts})).size>=this.maxAccounts)throw Error('Checkout registry capacity');
   const intent={owner,intentId,sku,...price,state:'pending',createdAt:now,expiresAt:now+900000,mode:'test'};
   await tx.put(key,intent);return intent;
  });
 }
 // Retire only a separately verified terminal sandbox subscription. Keep
 // its reverse index and archived record for historical adverse-event review.
 // The next checkout must use a new intent and a new provider ID.
 async retireCancelled(owner,{subscriptionId,intentId,priceId,endedAt},now){
  if(!id(owner)||!providerId(subscriptionId,'sub_')||!/^[a-f0-9]{32}$/.test(intentId)||!providerId(priceId,'plan_')||!time(endedAt)||!time(now)||endedAt>now)throw Error('Invalid verified cancellation');
  return this.storage.transaction(async tx=>{
   const key='checkout:'+owner,record=await tx.get(key),reverse=await tx.get('checkout-sub:'+subscriptionId),archive='checkout-retired:'+subscriptionId;
   if(record?.owner!==owner||record.state!=='bound'||record.mode!=='test'||record.subscriptionId!==subscriptionId||record.intentId!==intentId||record.priceId!==priceId||reverse?.owner!==owner||reverse.intentId!==intentId||now<record.boundAt||endedAt<record.createdAt||await tx.get(archive))throw Error('Cancellation binding mismatch');
   const countKey='checkout-retired-count:'+owner,count=await tx.get(countKey)??0;
   if(!Number.isSafeInteger(count)||count<0||count>=24)throw Error('Replacement capacity reached');
   await tx.put(archive,{...record,state:'retired',endedAt,retiredAt:now});
   await tx.put(countKey,count+1);
   // Preserve the account registry slot while allowing a fresh checkout.
   await tx.put(key,{owner,state:'retired',mode:'test',retiredAt:now});
   return {retired:true,mode:'test',entitlementAuthorized:false};
  });
 }
 async getRetired(subscriptionId){
  if(!providerId(subscriptionId,'sub_'))throw Error('Invalid subscription');
  return this.storage.transaction(async tx=>{
   const record=await tx.get('checkout-retired:'+subscriptionId);
   if(!record)return null;
   const reverse=await tx.get('checkout-sub:'+subscriptionId);
   if(record.state!=='retired'||record.mode!=='test'||record.subscriptionId!==subscriptionId||reverse?.owner!==record.owner||reverse.intentId!==record.intentId)throw Error('Retired registry mismatch');
   return record;
  });
 }
 // Reserve exactly one provider creation attempt. An ambiguous external write
 // is never automatically retried, even after the original intent expires.
 async reserveCreation(owner,intentId,now){
  if(!id(owner)||!/^[a-f0-9]{32}$/.test(intentId)||!time(now))throw Error('Invalid creation reservation');
  return this.storage.transaction(async tx=>{
   const key='checkout:'+owner,r=await tx.get(key);
   if(r?.owner!==owner||r.intentId!==intentId||r.state!=='pending'||now<r.createdAt||now>=r.expiresAt)throw Error('Checkout unavailable');
   const next={...r,state:'creating',creationStartedAt:now};
   await tx.put(key,next);return next;
  });
 }
 async finishCreation(owner,intentId,providerResult,now){
  if(!id(owner)||!/^[a-f0-9]{32}$/.test(intentId)||!time(now)||!providerId(providerResult?.subscriptionId,'sub_')||!providerId(providerResult?.priceId,'plan_'))throw Error('Invalid creation result');
  return this.storage.transaction(async tx=>{
   const key='checkout:'+owner,r=await tx.get(key),reverse='checkout-sub:'+providerResult.subscriptionId;
   if(r?.owner!==owner||r.intentId!==intentId||r.state!=='creating'||r.priceId!==providerResult.priceId||now<r.creationStartedAt||await tx.get(reverse))throw Error('Creation binding mismatch');
   const next={...r,state:'bound',subscriptionId:providerResult.subscriptionId,boundAt:now};
   await tx.put(key,next);await tx.put(reverse,{owner,intentId});return next;
  });
 }
 async markCreationUncertain(owner,intentId,now){
  if(!id(owner)||!/^[a-f0-9]{32}$/.test(intentId)||!time(now))throw Error('Invalid creation outcome');
  return this.storage.transaction(async tx=>{
   const key='checkout:'+owner,r=await tx.get(key);
   if(r?.owner!==owner||r.intentId!==intentId||r.state!=='creating'||now<r.creationStartedAt)throw Error('Creation reservation unavailable');
   await tx.put(key,{...r,state:'manual_review',reviewRequiredAt:now});
   return {state:'manual_review',retryAllowed:false};
  });
 }
 // Recovery is operator-only and may only adopt a separately verified,
 // existing sandbox subscription. Never clear a reservation on absence alone.
 async recoveryIntent(owner,intentId,now){
  if(!id(owner)||!/^[a-f0-9]{32}$/.test(intentId)||!time(now))throw Error('Invalid recovery request');
  return this.storage.transaction(async tx=>{
   const r=await tx.get('checkout:'+owner);
   if(r?.owner!==owner||r.intentId!==intentId||r.mode!=='test'||!['creating','manual_review'].includes(r.state)||!time(r.creationStartedAt)||now<r.creationStartedAt+60000)throw Error('Recovery unavailable');
   return r;
  });
 }
 async recoverCreation(owner,intentId,{subscriptionId,priceId,createdAt},now){
  if(!id(owner)||!/^[a-f0-9]{32}$/.test(intentId)||!providerId(subscriptionId,'sub_')||!providerId(priceId,'plan_')||!time(createdAt)||!time(now))throw Error('Invalid verified recovery');
  return this.storage.transaction(async tx=>{
   const key='checkout:'+owner,r=await tx.get(key),reverse='checkout-sub:'+subscriptionId;
   if(r?.owner!==owner||r.intentId!==intentId||r.mode!=='test'||r.priceId!==priceId||!time(r.creationStartedAt)||now<r.creationStartedAt+60000||createdAt<r.creationStartedAt-1000||createdAt>now)throw Error('Recovery binding mismatch');
   const prior=await tx.get(reverse);
   if(r.state==='bound'&&r.subscriptionId===subscriptionId&&prior?.owner===owner&&prior.intentId===intentId)return r;
   if(!['creating','manual_review'].includes(r.state)||prior)throw Error('Recovery unavailable');
   const next={...r,state:'bound',subscriptionId,boundAt:now,recoveredAt:now};
   await tx.put(key,next);await tx.put(reverse,{owner,intentId});return next;
  });
 }
 // Called only with the provider response to a server-created subscription.
 async bind(owner,intentId,{subscriptionId,priceId},now){
  if(!id(owner)||!/^[a-f0-9]{32}$/.test(intentId)||!providerId(subscriptionId,'sub_')||!providerId(priceId,'plan_')||!time(now))throw Error('Invalid subscription binding');
  return this.storage.transaction(async tx=>{
   const key='checkout:'+owner,record=await tx.get(key),reverse='checkout-sub:'+subscriptionId;
   if(!record||record.owner!==owner||record.intentId!==intentId||record.priceId!==priceId)throw Error('Checkout mismatch');
   if(record.state==='bound'){
    if(record.subscriptionId!==subscriptionId)throw Error('Binding conflict');
    return record;
   }
   if(record.state!=='pending'||now<record.createdAt||now>=record.expiresAt||await tx.get(reverse))throw Error('Checkout unavailable');
   const next={...record,state:'bound',subscriptionId,boundAt:now};
   await tx.put(key,next);await tx.put(reverse,{owner,intentId});return next;
  });
 }
 async resolve(subscriptionId){
  if(!providerId(subscriptionId,'sub_'))throw Error('Invalid subscription');
  return this.storage.transaction(async tx=>{
   const reverse=await tx.get('checkout-sub:'+subscriptionId);
   if(!reverse)return null;
   if(await tx.get('checkout-retired:'+subscriptionId))return null;
   const record=await tx.get('checkout:'+reverse.owner);
   if(record?.state!=='bound'||record.intentId!==reverse.intentId||record.subscriptionId!==subscriptionId)throw Error('Registry mismatch');
   return record;
  });
 }
 // Invoice information must be obtained from the provider using the trusted
 // subscription binding. Reject any amount/currency that differs from catalog.
 async bindInvoice(subscriptionId,{invoiceId,amount,currency,periodEnd},now){
  if(!providerId(subscriptionId,'sub_')||!providerId(invoiceId,'inv_')||!time(now)||!time(periodEnd)||periodEnd<=now||periodEnd>now+370*86400000)throw Error('Invalid invoice');
  return this.storage.transaction(async tx=>{
   const reverse=await tx.get('checkout-sub:'+subscriptionId);
   const record=reverse&&await tx.get('checkout:'+reverse.owner);
   if(record?.state!=='bound'||record.intentId!==reverse.intentId||record.subscriptionId!==subscriptionId||record.amount!==amount||record.currency!==currency)throw Error('Invoice binding mismatch');
   const key='checkout-invoice:'+invoiceId,old=await tx.get(key);
   const next={owner:record.owner,subscriptionId,invoiceId,amount,currency,periodEnd,mode:'test'};
   if(old){if(JSON.stringify(old)!==JSON.stringify(next))throw Error('Invoice conflict');return old;}
   const prefix='checkout-invoices:'+subscriptionId;
   const count=await tx.get(prefix)??0;
   if(!Number.isSafeInteger(count)||count<0||count>=24)throw Error('Invoice capacity reached');
   await tx.put(key,next);await tx.put(prefix,count+1);return next;
  });
 }
}

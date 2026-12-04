// Internal, manually invoked sandbox worker. Never calls BrowserSubscriptions
// or writes production entitlement keys. All records are verification samples.
export function createSandboxReconciler({queue,bindings,reader,clock=Date.now}){
 return async function reconcile(digest){
  const lease=await queue.claim(digest,clock());
  if(!lease)return {state:'not_claimed',entitlementAuthorized:false};
  let sample;
  try{
   if(lease.event.startsWith('refund.')||lease.event.startsWith('payment.dispute.'))return {...await queue.finish(digest,lease.fence,'manual_review',clock()),entitlementAuthorized:false};
   if(!lease.subscriptionId)return {...await queue.finish(digest,lease.fence,'manual_review',clock()),entitlementAuthorized:false};
   const binding=await bindings.resolve(lease.subscriptionId);
   if(!binding||binding.mode!=='test')return {...await queue.finish(digest,lease.fence,'manual_review',clock()),entitlementAuthorized:false};
   sample=await reader.read(binding,clock());
   if(sample?.mode!=='test'||sample.entitlementAuthorized!==false||sample.subscriptionId!==binding.subscriptionId||sample.priceId!==binding.priceId)throw Error('Invalid sandbox sample');
   if(sample.state!=='verified_sample')return {...await queue.finish(digest,lease.fence,'manual_review',clock()),entitlementAuthorized:false};
   // Idempotent invoice binding in the registry; if the worker crashes before
   // finishing the queue record, the next attempt rechecks provider state.
   if(sample.amount!==binding.amount||sample.currency!==binding.currency)throw Error('Sample price mismatch');
   if(clock()>=lease.leaseUntil)return {state:'lease_expired',entitlementAuthorized:false};
   await bindings.bindInvoice(binding.subscriptionId,{invoiceId:sample.invoiceId,amount:sample.amount,currency:sample.currency,periodEnd:sample.periodEnd},clock());
  }catch{
   if(clock()>=lease.leaseUntil)return {state:'lease_expired',entitlementAuthorized:false};
   try{return {...await queue.finish(digest,lease.fence,'retry',clock()),entitlementAuthorized:false};}
   catch{return {state:'lease_lost',entitlementAuthorized:false};}
  }
  try{return {...await queue.finish(digest,lease.fence,'reconciled',clock(),sample),entitlementAuthorized:false};}
  catch{return {state:'lease_lost',entitlementAuthorized:false};}
 };
}

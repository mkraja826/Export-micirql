// Accept only results of trusted signature verification, never raw client JSON.
// The signed-body digest, not the unauthenticated event ID header, is the key.
const validDigest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const time=v=>Number.isSafeInteger(v)&&v>=0&&v<=253402214400000;
const keyFor=digest=>{if(!validDigest(digest))throw Error('Invalid event digest');return 'payment-event:'+digest;};
const DAY=86400000;
export class PaymentEventQueue{
 constructor(storage,{maxEvents=1000,leaseMs=60000,retentionMs=30*DAY}={}){
  if(!Number.isInteger(maxEvents)||maxEvents<1||maxEvents>10000||!Number.isSafeInteger(leaseMs)||leaseMs<1000||leaseMs>300000||!Number.isSafeInteger(retentionMs)||retentionMs<DAY||retentionMs>90*DAY)throw Error('Invalid queue limits');
  this.storage=storage;this.maxEvents=maxEvents;this.leaseMs=leaseMs;this.retentionMs=retentionMs;
 }
 async enqueue(notification,now){
  if(!notification||notification.disposition!=='reconciliation_required'||!id(notification.eventId)||!validDigest(notification.bodyDigest)||
   typeof notification.event!=='string'||notification.event.length>100||!/^(?:[a-z_]+\.[a-z_]+|payment\.dispute\.[a-z_]+)$/.test(notification.event)||
   !Number.isSafeInteger(notification.createdAt)||notification.createdAt<0||!time(now)||
   ![notification.subscriptionId,notification.paymentId].every(v=>v===null||id(v)))throw Error('Invalid verified notification');
  const adverseKind=notification.event.startsWith('refund.')?'refund':notification.event.startsWith('payment.dispute.')?'dispute':null;
  if(adverseKind&&(notification.adverseKind!==adverseKind||notification.adverseId!==null&&(!id(notification.adverseId)||!notification.adverseId.startsWith(adverseKind==='refund'?'rfnd_':'disp_'))))throw Error('Invalid adverse event reference');
  const eventTime=notification.createdAt*1000;
  // Old deliveries need explicit provider reconciliation, not a fresh entitlement.
  if(!time(eventTime)||eventTime>now+300000||eventTime<now-this.retentionMs)throw Error('Notification outside intake window');
  const key=keyFor(notification.bodyDigest);
  return this.storage.transaction(async tx=>{
   const old=await tx.get(key);
   if(old)return {accepted:false,state:old.state};
   const entries=await tx.list({prefix:'payment-event:',limit:this.maxEvents});
   if(entries.size>=this.maxEvents)throw Error('Event queue capacity');
   const record={digest:notification.bodyDigest,event:notification.event,subscriptionId:notification.subscriptionId,paymentId:notification.paymentId,
    eventTime,receivedAt:now,state:'pending',attempts:0,availableAt:now,...(adverseKind?{adverseKind,adverseId:notification.adverseId}: {})};
   await tx.put(key,record);return {accepted:true,state:'pending'};
  });
 }
 async claim(digest,now){
  if(!time(now))throw Error('Invalid time');
  const key=keyFor(digest),fence=crypto.randomUUID();
  return this.storage.transaction(async tx=>{
   const r=await tx.get(key);
   if(!r||now<r.receivedAt||r.state==='completed'||r.state==='manual_review'||r.availableAt>now||(r.state==='running'&&r.leaseUntil>now))return null;
   if(r.attempts>=5){await tx.put(key,{...r,state:'manual_review',fence:null,leaseUntil:null});return null;}
   const next={...r,state:'running',attempts:r.attempts+1,fence,leaseUntil:now+this.leaseMs};
   await tx.put(key,next);return next;
  });
 }
 // A completed queue record does NOT itself grant access or prove payment.
 async finish(digest,fence,outcome,now,sample=null){
  if(!time(now)||!['reconciled','retry','manual_review'].includes(outcome)||typeof fence!=='string')throw Error('Invalid reconciliation outcome');
  if(sample!==null){
   const fields=['mode','subscriptionId','priceId','entitlementAuthorized','state','invoiceId','paymentId','amount','currency','periodStart','periodEnd','disputeStatus'];
   if(outcome!=='reconciled'||Object.keys(sample).length!==fields.length||fields.some(k=>!Object.hasOwn(sample,k))||sample.mode!=='test'||sample.state!=='verified_sample'||sample.entitlementAuthorized!==false||sample.disputeStatus!=='not_verified'||![sample.subscriptionId,sample.priceId,sample.invoiceId,sample.paymentId].every(id)||!Number.isSafeInteger(sample.amount)||sample.amount<1||!['INR','USD'].includes(sample.currency)||!time(sample.periodStart)||!time(sample.periodEnd)||sample.periodStart>now||sample.periodEnd<=now)throw Error('Invalid sandbox evidence');
  }
  const key=keyFor(digest);
  return this.storage.transaction(async tx=>{
   const r=await tx.get(key);
   if(r?.state!=='running'||r.fence!==fence||now>=r.leaseUntil||now<r.leaseUntil-this.leaseMs)throw Error('Stale reconciliation lease');
   if(r.adverseKind&&outcome==='reconciled')throw Error('Adverse event requires manual review');
   const state=outcome==='reconciled'?'completed':outcome==='manual_review'||r.attempts>=5?'manual_review':'pending';
   const next={...r,state,fence:null,leaseUntil:null,availableAt:now+(state==='pending'?Math.min(3600000,1000*2**r.attempts):0),updatedAt:now};
   if(sample!==null){if(r.subscriptionId!==sample.subscriptionId)throw Error('Sample subscription mismatch');next.sandboxEvidence={...sample};}
   await tx.put(key,next);return {state};
  });
 }
 async sweep(now){
  if(!time(now))throw Error('Invalid time');
  return this.storage.transaction(async tx=>{
   const entries=await tx.list({prefix:'payment-event:',limit:this.maxEvents});let removed=0;
   // Keep unresolved/manual-review events; never silently discard failed work.
   for(const [key,r] of entries)if(r.state==='completed'&&now-r.receivedAt>this.retentionMs&&now-r.updatedAt>this.retentionMs){await tx.delete(key);removed++;}
   return {removed};
  });
 }
}

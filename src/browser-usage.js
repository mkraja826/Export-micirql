// Provisional limits: not a public pricing or billing commitment.
// Only trusted server-side payment integration may write entitlement records.
export const PLAN_LIMITS=Object.freeze({free:5,basic:50,pro:300,agency:1500});
export class UsageLimitError extends Error{
 constructor(code){super(code);this.name='UsageLimitError';this.code=code;}
}
const ownerValid=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
export function usagePeriod(now){
 if(!Number.isSafeInteger(now)||now<0||now>253402214400000)throw Error('Invalid usage time');
 const d=new Date(now),period=d.toISOString().slice(0,7);
 const end=new Date(now);end.setUTCDate(1);end.setUTCHours(0,0,0,0);end.setUTCMonth(end.getUTCMonth()+1);
 return {period,resetsAt:end.getTime()};
}
export class BrowserUsage{
 constructor(storage){this.storage=storage;}
 async read(tx,owner,now){
  if(!ownerValid(owner))throw Error('Invalid account');
  const {period,resetsAt}=usagePeriod(now),key='usage:'+owner;
  const grant=await tx.get('entitlement:'+owner);
  // A missing or expired paid entitlement always resolves to free.
  const paid=grant&&grant.owner===owner&&grant.status==='active'&&Object.hasOwn(PLAN_LIMITS,grant.plan)&&grant.plan!=='free'&&Number.isSafeInteger(grant.expiresAt)&&grant.expiresAt>now;
  const plan=paid?grant.plan:'free',limit=PLAN_LIMITS[plan];
  const stored=await tx.get(key);
  if(stored&&stored.period>period)throw Error('Usage clock regression');
  if(stored&&(!/^\d{4}-\d{2}$/.test(stored.period)||!Number.isSafeInteger(stored.requested)||stored.requested<0||!Number.isSafeInteger(stored.completed)||stored.completed<0))throw Error('Invalid usage record');
  const ledger=stored?.period===period?stored:{period,requested:0,completed:0};
  return {key,ledger,plan,limit,requestLimit:limit*4,resetsAt};
 }
 snapshot(s){
  return {plan:s.plan,period:s.ledger.period,resetsAt:s.resetsAt,completed:s.ledger.completed,requested:s.ledger.requested,limit:s.limit,requestLimit:s.requestLimit,remaining:Math.max(0,s.limit-s.ledger.completed),unit:'accepted_current_tab_report',billingConnected:false};
 }
 async get(owner,now){return this.storage.transaction(async tx=>this.snapshot(await this.read(tx,owner,now)));}
 // Call only inside the same storage transaction as job creation/completion.
 async consume(tx,owner,kind,now){
  const s=await this.read(tx,owner,now);
  if(s.ledger.completed>=s.limit)throw new UsageLimitError('INSPECTION_QUOTA_EXCEEDED');
  if(kind==='request'){
   if(s.ledger.requested>=s.requestLimit)throw new UsageLimitError('REQUEST_QUOTA_EXCEEDED');
   s.ledger={...s.ledger,requested:s.ledger.requested+1};
  }else if(kind==='complete'){
   s.ledger={...s.ledger,completed:s.ledger.completed+1};
  }else throw Error('Invalid usage event');
  await tx.put(s.key,s.ledger);
  return this.snapshot(s);
 }
}

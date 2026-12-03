import {transitionJob} from './browser-job-lifecycle.js';
const valid=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
export class BrowserJobLeases {
 constructor(storage,owner,{leaseMs=60000}={}){
  if(!valid(owner)||!Number.isInteger(leaseMs)||leaseMs<1000||leaseMs>300000)throw Error('Invalid lease configuration');
  this.storage=storage;this.owner=owner;this.leaseMs=leaseMs;
 }
 key(id){if(!valid(id))throw Error('Invalid job');return 'job:'+this.owner+':'+id;}
 async claim(id,device,now){
  if(!valid(device)||!Number.isSafeInteger(now))throw Error('Invalid claim');
  const key=this.key(id),fence=crypto.randomUUID();
  return this.storage.transaction(async tx=>{
   const job=await tx.get(key);
   if(!job||job.mode==='current-tab-summary'||job.owner!==this.owner||now>=job.expiresAt||now<job.updatedAt)throw Error('Unavailable job');
   if(job.state==='running'&&(!job.lease||now<job.lease.until))throw Error('Already assigned');
   if(!['queued','running'].includes(job.state))throw Error('Unavailable job');
   const next=job.state==='queued'?transitionJob(job,{owner:this.owner,revision:job.revision,action:'start',now}):{...job,revision:job.revision+1,updatedAt:now,progress:0};
   next.lease={device,fence,until:Math.min(now+this.leaseMs,job.expiresAt)};
   await tx.put(key,next);return next;
  });
 }
 async update(id,device,fence,event,now){
  const key=this.key(id);
  if(!valid(device)||!valid(fence)||!Number.isSafeInteger(now))throw Error('Invalid lease');
  return this.storage.transaction(async tx=>{
   const job=await tx.get(key),lease=job?.lease;
   if(!job||job.owner!==this.owner||job.state!=='running'||!lease||lease.device!==device||lease.fence!==fence||now>=lease.until||now>=job.expiresAt||now<job.updatedAt)throw Error('Lease lost');
   if(event.revision!==job.revision)throw Error('Revision conflict');
   let next;
   if(event.action==='heartbeat')next={...job,revision:job.revision+1,updatedAt:now};
   else{
    if(!['progress','complete','fail'].includes(event.action))throw Error('Invalid device action');
    next=transitionJob(job,{...event,owner:this.owner,now});
   }
   if(next.state==='running')next.lease={...lease,until:Math.min(now+this.leaseMs,job.expiresAt)};
   else delete next.lease;
   await tx.put(key,next);return next;
  });
 }
}

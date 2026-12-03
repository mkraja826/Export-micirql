import {createJob,transitionJob} from './browser-job-lifecycle.js';
// Storage adapter must provide serializable transaction(callback) with get/put/delete/list.
// This module never trusts an owner supplied by an unauthenticated HTTP request.
export class BrowserJobStore {
 constructor(storage,{maxJobs=100,retentionMs=86400000}={}){
  if(!Number.isInteger(maxJobs)||maxJobs<1||maxJobs>1000||!Number.isSafeInteger(retentionMs)||retentionMs<1000) throw Error('Invalid storage limits');
  this.storage=storage;this.maxJobs=maxJobs;this.retentionMs=retentionMs;
 }
 key(owner,id){
  if(![owner,id].every(v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v))) throw Error('Invalid identifier');
  return 'job:'+owner+':'+id;
 }
 async create(input){
  const job=createJob(input),key=this.key(job.owner,job.id);
  return this.storage.transaction(async tx=>{
   const existing=await tx.get(key);
   if(existing){
    if(JSON.stringify(existing.request)!==JSON.stringify(job.request)) throw Error('Idempotency conflict');
    return existing;
   }
   const entries=await tx.list({prefix:'job:'+job.owner+':',limit:this.maxJobs+1});
   if(entries.size>=this.maxJobs) throw Error('Job quota exceeded');
   await tx.put(key,job);return job;
  });
 }
 async get(owner,id){return this.storage.transaction(tx=>tx.get(this.key(owner,id)));}
 async update(owner,id,event){
  const key=this.key(owner,id);
  return this.storage.transaction(async tx=>{
   const job=await tx.get(key);if(!job)throw Error('Job not found');
   const next=transitionJob(job,{...event,owner});
   await tx.put(key,next);return next;
  });
 }
 async sweep(owner,now){
  if(!Number.isSafeInteger(now))throw Error('Invalid time');
  const prefix=this.key(owner,'x').slice(0,-1);
  return this.storage.transaction(async tx=>{
   const entries=await tx.list({prefix,limit:this.maxJobs+1});let removed=0,expired=0;
   for(const [key,job] of entries){
    if(['queued','running'].includes(job.state)&&now>=job.expiresAt){
     await tx.put(key,transitionJob(job,{owner,revision:job.revision,action:'expire',now}));expired++;
    }else if(!['queued','running'].includes(job.state)&&now-job.updatedAt>=this.retentionMs){
     await tx.delete(key);removed++;
    }
   }
   return {removed,expired};
  });
 }
}

import {BrowserUsage} from './browser-usage.js';
import {validateCurrentTabEvidence} from './browser-current-tab-evidence.js';
import {validatePublicInspectionUrl} from '../extension/local-job-executor.js';
import {createJob,transitionJob} from './browser-job-lifecycle.js';
// Storage adapter must provide serializable transaction(callback) with get/put/delete/list.
// This module never trusts an owner supplied by an unauthenticated HTTP request.
export class BrowserJobStore {
 constructor(storage,{maxJobs=100,retentionMs=86400000,usageEnabled=false,maintenanceEnabled=false,resolveRecipient=null}={}){
  if(!Number.isInteger(maxJobs)||maxJobs<1||maxJobs>1000||!Number.isSafeInteger(retentionMs)||retentionMs<1000) throw Error('Invalid storage limits');
  this.storage=storage;this.resolveRecipient=resolveRecipient;this.maintenanceEnabled=maintenanceEnabled;this.usage=usageEnabled?new BrowserUsage(storage):null;this.maxJobs=maxJobs;this.retentionMs=retentionMs;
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
    if(existing.mode==='current-tab-summary'||JSON.stringify(existing.request)!==JSON.stringify(job.request)) throw Error('Idempotency conflict');
    return existing;
   }
   const entries=await this.capacityEntries(tx,job.owner,input.now);
   if(entries.size>=this.maxJobs) throw Error('Job quota exceeded');
   await tx.put(key,job);return job;
  });
 }
 async createCurrentTab({owner,id,url,connectionId,now}){
  if(typeof connectionId!=='string'||!/^[a-f0-9]{32}$/.test(connectionId))throw Error('Invalid requesting connection');
  const target=validatePublicInspectionUrl(url).href;
  const job=createJob({owner,id,request:{tool:'health',url:target,maxPages:1},now});
  job.mode='current-tab-summary';job.connectionId=connectionId;
  const key=this.key(owner,id);
  return this.storage.transaction(async tx=>{
   const existing=await tx.get(key);
   if(existing){
    if(existing.mode!==job.mode||existing.connectionId!==connectionId||existing.request.url!==target)throw Error('Idempotency conflict');
    return existing;
   }
   const entries=await this.capacityEntries(tx,owner,now);
   if(entries.size>=this.maxJobs)throw Error('Job quota exceeded');
   if(this.usage)await this.usage.consume(tx,owner,'request',now);
   await tx.put(key,job);return job;
  });
 }
 async capacityEntries(tx,owner,now){
  const prefix=this.key(owner,'x').slice(0,-1);
  const entries=await tx.list({prefix,limit:this.maxJobs+1});
  if(this.maintenanceEnabled)for(const [key,job] of entries){
   if(job.owner!==owner)throw Error('Job ownership mismatch');
   const active=['queued','running'].includes(job.state);
   if((active&&now-job.expiresAt>=this.retentionMs)||(!active&&now-job.updatedAt>=this.retentionMs)){
    await tx.delete(key);entries.delete(key);
   }else if(active&&now>=job.expiresAt){
    const expired=transitionJob(job,{owner,revision:job.revision,action:'expire',now:Math.max(job.updatedAt,job.expiresAt)});
    delete expired.lease;await tx.put(key,expired);entries.set(key,expired);
   }
  }
  return entries;
 }
 async pendingCurrentTabs(owner,now){
  if(!Number.isSafeInteger(now))throw Error('Invalid time');
  const prefix=this.key(owner,'x').slice(0,-1);
  return this.storage.transaction(async tx=>{
   const entries=await tx.list({prefix,limit:this.maxJobs+1});
   const result=[];
   for(const j of entries.values()){
    if(j.owner!==owner||j.mode!=='current-tab-summary'||j.state!=='queued'||j.expiresAt<=now)continue;
    const recipient=this.resolveRecipient?await this.resolveRecipient(tx,j.connectionId,now):null;
    if(this.resolveRecipient&&!recipient)continue;
    result.push({id:j.id,url:j.request.url,revision:j.revision,expiresAt:j.expiresAt,connectionId:j.connectionId,...(recipient?{clientId:recipient.clientId}:{})});
   }
   return result;
  });
 }
 async completeCurrentTab(owner,id,{revision,url,evidence,shareApproved,connectionId},now,deviceCheck=null){
  if(shareApproved!==true)throw Error('Explicit evidence sharing approval required');
  const summary=validateCurrentTabEvidence(evidence),target=validatePublicInspectionUrl(url).href;
  const key=this.key(owner,id),resultRef=crypto.randomUUID();
  return this.storage.transaction(async tx=>{
   if(deviceCheck&&!await deviceCheck(tx,now))throw Error('Device unavailable');
   const job=await tx.get(key);
   if(!job||job.mode!=='current-tab-summary'||job.state!=='queued'||job.revision!==revision||job.request.url!==target||now>=job.expiresAt)throw Error('Request unavailable');
   if(this.resolveRecipient&&(connectionId!==job.connectionId||!await this.resolveRecipient(tx,job.connectionId,now)))throw Error('Recipient unavailable');
   const started=transitionJob(job,{owner,revision,action:'start',now});
   const next=transitionJob(started,{owner,revision:started.revision,action:'complete',resultRef,now});
   next.summary=summary;
   if(this.usage)await this.usage.consume(tx,owner,'complete',now);
   await tx.put(key,next);return {id:next.id,state:next.state,revision:next.revision};
  });
 }
 async listCurrentTabReports(owner,now){
  if(!Number.isSafeInteger(now))throw Error('Invalid time');
  const prefix=this.key(owner,'x').slice(0,-1);
  return this.storage.transaction(async tx=>{
   const entries=await tx.list({prefix,limit:this.maxJobs+1});
   return [...entries.values()].filter(j=>j.owner===owner&&j.mode==='current-tab-summary'&&j.state==='completed'&&j.summary&&now-j.updatedAt<this.retentionMs)
    .sort((a,b)=>b.updatedAt-a.updatedAt).slice(0,30).map(j=>({id:j.id,url:j.request.url,recordedAt:j.updatedAt}));
  });
 }
 async getCurrentTabReport(owner,id,now){
  const job=await this.get(owner,id);
  if(!job||job.owner!==owner||job.mode!=='current-tab-summary'||job.state!=='completed'||!job.summary||now-job.updatedAt>=this.retentionMs)return null;
  return {url:job.request.url,evidence:job.summary,observedAt:job.updatedAt};
 }
 async getMultipageSources(owner,connectionId,ids,now){
  if(typeof connectionId!=='string'||!/^[a-f0-9]{32}$/.test(connectionId)||!Number.isSafeInteger(now)||
   !Array.isArray(ids)||ids.length<2||ids.length>10||new Set(ids).size!==ids.length)throw Error('Invalid sample');
  const keys=ids.map(id=>this.key(owner,id));
  return this.storage.transaction(async tx=>{
   const sources=[];
   for(const key of keys){
    const job=await tx.get(key);
    if(!job||job.owner!==owner||job.connectionId!==connectionId||job.mode!=='current-tab-summary'||job.state!=='completed'||!job.summary||now<job.updatedAt||now-job.updatedAt>=this.retentionMs)throw Error('Sample unavailable');
    sources.push({url:job.request.url,evidence:job.summary,observedAt:job.updatedAt});
   }
   return sources;
  });
 }
 async getForConnection(owner,id,connectionId){
  const job=await this.get(owner,id);
  return job?.mode==='current-tab-summary'&&job.connectionId===connectionId?job:null;
 }
 async cancelForConnection(owner,id,connectionId,revision,now){
  const key=this.key(owner,id);
  return this.storage.transaction(async tx=>{
   const job=await tx.get(key);
   if(job?.mode!=='current-tab-summary'||job.connectionId!==connectionId||job.owner!==owner)throw Error('Job unavailable');
   const next=transitionJob(job,{owner,revision,action:'cancel',now});await tx.put(key,next);return next;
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
 async maintain(owner,now){
  if(!Number.isSafeInteger(now))throw Error('Invalid time');
  return this.storage.transaction(async tx=>{
   const entries=await this.capacityEntries(tx,owner,now);
   return {remaining:entries.size};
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

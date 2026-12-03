import {validateBrowserJob} from './browser-job-contract.js';
const terminal = new Set(['completed','failed','cancelled','expired']);
export function createJob({id,owner,request,now,ttl=900000}) {
 if(typeof id!=='string'||!id||typeof owner!=='string'||!owner||!Number.isSafeInteger(now)||!Number.isSafeInteger(ttl)||ttl<1000||ttl>3600000) throw Error('Invalid job metadata');
 return {id,owner,request:validateBrowserJob(request),state:'queued',createdAt:now,expiresAt:now+ttl,updatedAt:now,revision:0,progress:0};
}
// Pure transition function. Caller must authenticate actor and persist with atomic revision CAS.
export function transitionJob(job,{owner,revision,action,now,progress,resultRef,errorCode}) {
 if(owner!==job.owner) throw Error('Job not found');
 if(revision!==job.revision) throw Error('Revision conflict');
 if(!Number.isSafeInteger(now)||now<job.updatedAt) throw Error('Invalid time');
 if(terminal.has(job.state)) throw Error('Terminal job');
 const next={...job,revision:job.revision+1,updatedAt:now};
 if(now>=job.expiresAt) return {...next,state:'expired'};
 switch(action){
 case 'start': if(job.state!=='queued') break; return {...next,state:'running'};
 case 'progress': if(job.state!=='running'||!Number.isInteger(progress)||progress<job.progress||progress>99) break; return {...next,progress};
 case 'complete': if(job.state!=='running'||typeof resultRef!=='string'||! /^[A-Za-z0-9_-]{1,128}$/.test(resultRef)) break; return {...next,state:'completed',progress:100,resultRef};
 case 'fail': if(job.state!=='running'||typeof errorCode!=='string'||! /^[A-Z0-9_]{1,64}$/.test(errorCode)) break; return {...next,state:'failed',errorCode};
 case 'cancel': return {...next,state:'cancelled'};
 }
 throw Error('Invalid transition');
}

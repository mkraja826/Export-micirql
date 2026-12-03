// Transport foundation. Integrate with MV3 service worker and approved local adapters before release.
export function createJobClient({origin,owner,deviceId,token,fetcher=fetch}){
 if(typeof owner!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(owner))throw Error('Invalid account routing');
 const base=new URL(origin);
 if(base.protocol!=='https:'||!['export.micirql.com','tools.micirql.com'].includes(base.hostname)||base.port||base.username||base.password)throw Error('Untrusted gateway');
 async function call(path,body,signal){
  const response=await fetcher(new URL('/api/browser/'+path,base.origin),{method:'POST',redirect:'error',credentials:'omit',cache:'no-store',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token,'X-Micirql-Device':deviceId,'X-Micirql-Account':owner},body:JSON.stringify(body),signal});
  if(!response.ok)throw Error('Gateway rejected request: '+response.status);
  return response.json();
 }
 return {
  status:()=>call('device/status',{}),
  async execute(id,adapter,{heartbeatMs=20000}={}){
   if(typeof adapter!=='function'||!Number.isInteger(heartbeatMs)||heartbeatMs<1000||heartbeatMs>20000)throw Error('Invalid executor');
   const controller=new AbortController();
   let job=await call('job/claim',{id}),failure,tail=Promise.resolve(),closed=false;
   const fence=job.lease?.fence;
   if(!fence||job.id!==id||job.lease.device!==deviceId||job.request?.execution!=='browser-local')throw Error('Invalid assignment');
   function update(event){
    const run=tail.then(async()=>{
     if(failure)throw failure;
     job=await call('job/update',{id,fence,revision:job.revision,...event},controller.signal);
     return job;
    });
    tail=run.catch(error=>{failure=error;controller.abort();});
    return run;
   }
   const timer=setInterval(()=>{if(!closed)update({action:'heartbeat'}).catch(()=>{});},heartbeatMs);
   try{
    const resultRef=await adapter(job.request,{signal:controller.signal,progress:value=>closed?Promise.reject(Error('Job closed')):update({action:'progress',progress:value})});
    closed=true;clearInterval(timer);await tail;
    if(failure)throw failure;
    return await update({action:'complete',resultRef});
   }catch(error){
    closed=true;clearInterval(timer);await tail;
    if(!failure)await update({action:'fail',errorCode:'LOCAL_EXECUTION_FAILED'}).catch(()=>{});
    throw error;
   }finally{closed=true;clearInterval(timer);controller.abort();}
  }
 };
}

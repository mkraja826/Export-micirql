// In-memory consent broker. Only trusted extension UI may call decide.
// Worker restart intentionally invalidates all outstanding approvals.
export function createApprovalBroker({timeoutMs=60000,randomId=()=>crypto.randomUUID()}={}){
 if(!Number.isInteger(timeoutMs)||timeoutMs<1000||timeoutMs>120000)throw Error('Invalid approval timeout');
 let pending=null;
 return {
  approve(scope,signal){
   if(pending||signal?.aborted)return Promise.resolve(false);
   const snapshot=structuredClone(scope),id=randomId();
   return new Promise(resolve=>{
    const finish=allowed=>{
     if(pending?.id!==id)return;
     clearTimeout(pending.timer);signal?.removeEventListener('abort',abort);
     pending=null;resolve(allowed===true);
    };
    const abort=()=>finish(false);
    pending={id,scope:snapshot,finish,timer:setTimeout(abort,timeoutMs)};
    signal?.addEventListener('abort',abort,{once:true});
    if(signal?.aborted)abort();
   });
  },
  inspect(){return pending?{id:pending.id,scope:structuredClone(pending.scope)}:null;},
  decide(id,allowed){if(!pending||pending.id!==id||typeof allowed!=='boolean')return false;pending.finish(allowed);return true;},
  cancel(){pending?.finish(false);}
 };
}

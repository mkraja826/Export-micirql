// Only call from trusted extension UI after a user approves the exact job scope.
export function createLocalExecutor({client,store,owner,adapters,approve}){
 if(typeof approve!=='function'||!(adapters instanceof Map))throw Error('Invalid executor configuration');
 let active=false;
 return async function execute(id){
  if(active)throw Error('Browser busy');
  active=true;
  try{
   return await client.execute(id,async(request,{signal,progress})=>{
    const adapter=adapters.get(request.tool);
    if(typeof adapter!=='function'||request.execution!=='browser-local')throw Error('Unsupported inspection');
    const url=new URL(request.url);
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.port||url.search||url.hash)throw Error('Invalid scope');
    const scope=Object.freeze({...request,widths:Object.freeze([...request.widths])});
    if(!await approve(scope,signal)||signal.aborted)throw Error('Inspection not approved');
    // Adapter must independently enforce DNS, redirect, origin and navigation safety.
    const report=await adapter(scope,{signal,progress});
    if(signal.aborted)throw Error('Execution cancelled');
    return store.save(owner,{version:1,tool:scope.tool,url:scope.url,evidence:report});
   });
  }finally{active=false;}
 };
}

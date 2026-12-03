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
    if(request.version!==1||typeof request.url!=='string'||request.url.length>2048||
       Object.keys(request).some(k=>!['version','execution','tool','url','maxPages','widths'].includes(k))||
       !Number.isInteger(request.maxPages)||request.maxPages<1||request.maxPages>60||
       !Array.isArray(request.widths)||request.widths.length<1||request.widths.length>3||
       new Set(request.widths).size!==request.widths.length||request.widths.some(w=>![375,768,1440].includes(w)))throw Error('Invalid scope');
    const url=new URL(request.url),host=url.hostname.toLowerCase().replace(/\.$/,'');
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.port||url.search||url.hash||
       !host.includes('.')||/^(?:\d+\.){3}\d+$/.test(host)||host.includes(':')||
       /(?:^|\.)(localhost|local|internal|test|invalid|onion|lan|home|corp)$/.test(host))throw Error('Invalid scope');
    const scope=Object.freeze({version:1,execution:'browser-local',tool:request.tool,url:url.href,maxPages:request.maxPages,widths:Object.freeze([...request.widths])});
    if(!await approve(scope,signal)||signal.aborted)throw Error('Inspection not approved');
    // Adapter must independently enforce DNS, redirect, origin and navigation safety.
    const report=await adapter(scope,{signal,progress});
    if(signal.aborted)throw Error('Execution cancelled');
    return store.save(owner,{version:1,tool:scope.tool,url:scope.url,evidence:report});
   });
  }finally{active=false;}
 };
}

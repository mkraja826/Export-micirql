// Inject trusted local handlers only; never dispatch arbitrary remote runtime messages.
const plans=Object.freeze({
 seo:['READ_SEO_HTML','READ_SEO_ROBOTS'],
 qa:['READ_QA_LAYOUT'],
 'ui-ux':['READ_QA_LAYOUT'],
 performance:['READ_PERFORMANCE_OBSERVATION'],
 accessibility:['READ_QA_LAYOUT'],
 security:['READ_SECURITY_HEADERS'],
 responsive:['READ_QA_LAYOUT'],
 links:['READ_LINK_SITEMAP'],
 health:['READ_SEO_HTML','READ_QA_LAYOUT','READ_SECURITY_HEADERS','READ_LINK_SITEMAP','READ_PERFORMANCE_OBSERVATION'],
 screenshots:['CAPTURE']
});
export function createInspectionAdapters({handlers}){
 if(!(handlers instanceof Map))throw Error('Invalid handlers');
 return new Map(Object.entries(plans).map(([tool,steps])=>[tool,async(scope,{signal,progress}={})=>{
  if(scope.tool!==tool)throw Error('Scope mismatch');
  const sections=[];
  for(const [i,step] of steps.entries()){
   if(signal?.aborted)throw Error('Cancelled');
   const handler=handlers.get(step);
   if(!handler){sections.push({capability:step,state:'not_run'});continue;}
   try{
    const evidence=await handler({url:scope.url,widths:scope.widths,signal});
    if(signal?.aborted)throw Error('Cancelled');
    // Existing collectors are evidence sources, not complete audit engines.
    sections.push(evidence?.ok===false||evidence?.observed===false||!evidence?{capability:step,state:'not_verified'}:{capability:step,state:'partial',evidence});
   }catch(e){if(signal?.aborted)throw e;sections.push({capability:step,state:'not_verified'});}
   if(progress)await progress(Math.floor((i+1)*99/steps.length));
  }
  return {tool,scope:{url:scope.url,pagesInspectedLimit:1},state:sections.some(s=>s.state==='partial')?'partial':'not_verified',sections};
 }]));
}

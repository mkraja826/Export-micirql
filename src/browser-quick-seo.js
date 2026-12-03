import {validatePublicInspectionUrl} from '../extension/local-job-executor.js';
import {headerNoindex} from './seo-robots-directives.js';
import {inspectSeoHtml} from './seo-inspector.js';
export const QUICK_AUDIT_MAX_BYTES=512*1024;
const MAX_TARGETS=20;
// Static, trusted descriptions only. The underlying SEO inspector includes raw
// page-derived text, link examples and snippets; never forward those to an AI.
const descriptions=Object.freeze({
 missing_title:'Add a descriptive page title.',
 title_length:'Review title clarity and presentation.',
 missing_description:'Review the need for a descriptive page-specific meta description.',
 description_length:'Review description clarity and presentation.',
 multiple_titles:'Review multiple title elements.',
 multiple_descriptions:'Review multiple description elements.',
 heading_count:'Review the main heading structure.',
 empty_h1:'Review empty main headings.',
 heading_hierarchy:'Review heading hierarchy.',
 missing_canonical:'Review canonical preferences where duplicate URLs are a concern.',
 multiple_canonicals:'Review potentially conflicting canonical declarations.',
 repeated_canonical_tags:'Review repeated canonical declarations.',
 canonical_invalid:'Review canonical destination syntax.',
 missing_language:'Declare an appropriate document language.',
 missing_viewport:'Review mobile viewport metadata.',
 noindex:'Confirm whether the observed noindex directive is intentional.',
 images_missing_alt:'Review missing image alternative text attributes.',
 no_structured_data:'Consider relevant structured data where applicable.',
 invalid_json_ld:'Review JSON-LD syntax.',
 json_ld_missing_type:'Review JSON-LD type declarations.',
 unresolved_link_template:'Review unresolved link template placeholders.',
 links_javascript:'Review JavaScript link destinations.',
 links_missing_name:'Review link accessible-name hints.',
 invalid_link_urls:'Review invalid or unsupported link destination syntax.'
});
function exactTarget(value){
 const u=validatePublicInspectionUrl(value);
 if(u.protocol!=='https:'||u.href!==value||u.hostname.endsWith('.'))throw Error('Target not permitted');
 return u.href;
}
export function quickSeoReport(html,target,{httpNoindex=false}={}){
 const url=exactTarget(target);
 if(typeof html!=='string'||new TextEncoder().encode(html).byteLength>QUICK_AUDIT_MAX_BYTES||!html.trim())throw Error('Invalid or oversized HTML');
 const raw=inspectSeoHtml(html,url);
 const usable=raw.auditStatus==='complete'&&!raw.partial;
 const observations=usable?{
  titlePresent:!!raw.title,descriptionPresent:!!raw.description,languagePresent:!!raw.lang,viewportPresent:!!raw.viewport,
  canonicalPresent:!!raw.canonical,h1Count:Math.min(10000,raw.h1Count),imageCount:Math.min(10000,raw.imageCount),
  imagesMissingAlt:Math.min(10000,raw.imagesMissingAlt),structuredDataCount:Math.min(10000,raw.structuredDataCount),
  htmlNoindexObserved:raw.findings.some(f=>f.code==='noindex'),httpNoindexObserved:httpNoindex===null?null:httpNoindex===true
 }:null;
 const findings=usable?raw.findings.filter(f=>Object.hasOwn(descriptions,f.code)).map(f=>({code:f.code,recommendation:descriptions[f.code]})):[];
 if(usable&&httpNoindex===null)findings.push({code:'http_noindex_unverified',recommendation:'Review original X-Robots-Tag fields to determine crawler scope.'});
 if(usable&&httpNoindex===true)findings.push({code:'http_noindex',recommendation:'Confirm whether the observed HTTP X-Robots-Tag noindex directive is intentional.'});
 return {schema:'micirql-quick-seo-v1',target:url,scope:'single-document-static-html',status:usable?'partial_evidence':'unusable_capture',observations,findings,
  overallWebsiteScore:null,htmlScore:null,limitations:['Static HTML source analysis only; no JavaScript execution or rendered DOM.','No crawl, ranking data, robots.txt, canonical destination verification, broken-link testing or performance measurements.','Heuristic parser observations are not a complete SEO audit.','No raw page text, link destinations or snippets included.']};
}
// The caller must provide an independently verified egress adapter. This
// module has deliberately NO default fetch and NO public entry point.
// The operator allowlist is exact HTTPS URLs, not caller-provided origins,
// and does not itself prove DNS/IP safety. No redirects or subresource fetches.
export function createRestrictedQuickSeo({approvedTargets,egressFetch}={}){
 if(!Array.isArray(approvedTargets)||approvedTargets.length<1||approvedTargets.length>MAX_TARGETS||typeof egressFetch!=='function')throw Error('Restricted egress configuration required');
 const targets=new Set(approvedTargets.map(exactTarget));
 if(targets.size!==approvedTargets.length)throw Error('Duplicate approved targets');
 let active=false;
 return async function audit(target){
  const url=exactTarget(target);
  if(!targets.has(url))throw Error('Target not permitted');
  if(active)throw Error('Audit busy');
  active=true;
  const signal=AbortSignal.timeout(10000);
  let response;
  try{
   response=await egressFetch(url,{method:'GET',redirect:'error',credentials:'omit',cache:'no-store',headers:{Accept:'text/html'},signal});
   const type=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
   const length=response.headers.get('content-length');
   if(signal.aborted||response.status!==200||response.redirected||response.url&&response.url!==url||type!=='text/html'||(length!==null&&(!/^\d+$/.test(length)||Number(length)>QUICK_AUDIT_MAX_BYTES)))throw Error('HTML response rejected');
   if(!response.body)throw Error('Empty HTML response');
   const reader=response.body.getReader(),chunks=[];let size=0;
   try{
    while(true){
     const {done,value}=await reader.read();
     if(signal.aborted)throw Error('Audit deadline exceeded');
     if(done)break;
     size+=value.byteLength;if(size>QUICK_AUDIT_MAX_BYTES)throw Error('HTML response too large');
     chunks.push(value);
    }
   }catch(e){await reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
   const bytes=new Uint8Array(size);let offset=0;
   for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
   const html=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
   const httpNoindex=headerNoindex(response.headers.get('x-robots-tag'));
   if(signal.aborted)throw Error('Audit deadline exceeded');
   const report=quickSeoReport(html,url,{httpNoindex});
   if(signal.aborted)throw Error('Audit deadline exceeded');
   return report;
  }finally{
   if(response?.body&&!response.bodyUsed)await response.body.cancel().catch(()=>{});
   active=false;
  }
 };
}

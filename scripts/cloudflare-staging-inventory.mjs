import {pathToFileURL} from 'node:url';
import {readJsonLimited} from '../src/request-limits.js';
const PROD='export-micirql',STAGE='export-micirql-staging',CLASS='BrowserAccountStorage';
const hostnames=['tools.micirql.com','export.micirql.com','beta.micirql.com'];
const nonempty=v=>typeof v==='string'&&v.length>0;
function completeList(data){
 if(data?.success!==true||!Array.isArray(data.result)||data.result.length>1000)throw Error('Incomplete inventory');
 const info=data.result_info;
 if(info!==undefined&&(!info||info.page!==1||info.total_pages!==1||info.total_count!==data.result.length))throw Error('Incomplete inventory');
 return data.result;
}
export function assessInventory(domainResponse,namespaceResponse,phase){
 if(!['before','after'].includes(phase))throw Error('Invalid inspection phase');
 const domains=completeList(domainResponse),namespaces=completeList(namespaceResponse);
 const records=hostnames.map(host=>domains.filter(d=>d?.hostname===host));
 const production=records.slice(0,2).every(r=>r.length===1&&r[0].service===PROD&&r[0].enabled===true&&r[0].zone_name==='micirql.com');
 const beta=records[2],stageDomains=domains.filter(d=>d?.service===STAGE);
 const stageRoute=beta.length===1&&stageDomains.length===1&&beta[0].service===STAGE&&beta[0].zone_name==='micirql.com'&&beta[0].enabled===true&&beta[0].previews_enabled===false;
 const prodNs=namespaces.filter(n=>n?.script===PROD&&n.class===CLASS),stageNs=namespaces.filter(n=>n?.script===STAGE&&n.class===CLASS);
 const isolated=prodNs.length===1&&stageNs.length===1&&nonempty(prodNs[0].id)&&nonempty(stageNs[0].id)&&prodNs[0].id!==stageNs[0].id&&stageNs[0].use_sqlite===true;
 const checks=[
  {name:'production_custom_domains_match',passed:production},
  {name:'staging_custom_domain',passed:phase==='before'?((beta.length===0&&stageDomains.length===0)||stageRoute):stageRoute},
  {name:'staging_namespace',passed:phase==='before'&&stageNs.length===0?prodNs.length===1&&nonempty(prodNs[0].id):isolated}
 ];
 return {schema:'micirql-cloudflare-inventory-v1',phase,checks,passed:checks.every(c=>c.passed),stagingDomainPresent:beta.length>0,distinctSqliteNamespaceObserved:isolated,
  deployedBindingsVerified:false,dnsConflictsVerified:false,deploymentApproved:false,
  limitations:['Custom domain inventory is not a complete DNS or route conflict check.','Separate namespace records do not prove actual deployed binding selection.','Verify Worker settings, deployment IDs, DNS and operator approval independently.']};
}
export async function inspectCloudflare({accountId,token,phase,fetcher=fetch}){
 if(typeof accountId!=='string'||!/^[a-f0-9]{32}$/.test(accountId)||typeof token!=='string'||!token||token.length>512||/[\r\n]/.test(token)||!['before','after'].includes(phase))throw Error('Read-only Cloudflare account configuration required');
 const base='https://api.cloudflare.com/client/v4/accounts/'+accountId;
 const get=async path=>{
  const response=await fetcher(base+path,{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error('Cloudflare inventory unavailable');
  return readJsonLimited(response,2*1024*1024);
 };
 const domains=await get('/workers/domains');
 const namespaces=await get('/workers/durable_objects/namespaces?page=1&per_page=1000');
 return assessInventory(domains,namespaces,phase);
}
async function main(){
 const [phase,...rest]=process.argv.slice(2);
 if(rest.length||!['before','after'].includes(phase))throw Error('Use before or after');
 const result=await inspectCloudflare({accountId:process.env.CLOUDFLARE_ACCOUNT_ID,token:process.env.CLOUDFLARE_READ_TOKEN,phase});
 console.log(JSON.stringify(result,null,2));if(!result.passed)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('Cloudflare inventory unavailable or incomplete. Verify read-only account credentials and inventory coverage.');process.exitCode=1;});

import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {evaluateSource,readCandidate} from './private-beta-readiness.mjs';
import {readJsonLimited} from '../src/request-limits.js';
const origin='https://beta.micirql.com';
const rootExpected={environment:'staging',commercialAccountsEnabled:false,billingEnabled:false};
const probes=[
 {name:'disabled_staging_identity',path:'/',status:200,body:rootExpected},
 {name:'legacy_mcp_absent',path:'/mcp',status:404,body:{error:'NOT_FOUND'}},
 {name:'legacy_renderer_absent',path:'/api/screenshot',status:404,body:{error:'NOT_FOUND'}},
 {name:'legacy_discovery_absent',path:'/api/discover',status:404,body:{error:'NOT_FOUND'}},
 {name:'commercial_mcp_disabled',path:'/mcp/browser',status:404,body:{error:'BROWSER_MCP_DISABLED'}},
 {name:'account_pairing_disabled',path:'/api/browser/pair/issue',status:404,body:{error:'BROWSER_ACCOUNTS_DISABLED'}},
 {name:'account_login_disabled',path:'/api/browser/login',status:404,html:true},
 {name:'oauth_discovery_disabled',path:'/.well-known/oauth-authorization-server',status:404,body:{error:'not_found'}},
 {name:'remote_job_creation_denied',path:'/api/browser/job/create',status:404,body:{error:'REMOTE_EXECUTION_DISABLED'}},
 {name:'remote_job_claim_denied',path:'/api/browser/job/claim',status:404,body:{error:'REMOTE_EXECUTION_DISABLED'}},
 {name:'remote_job_update_denied',path:'/api/browser/job/update',status:404,body:{error:'REMOTE_EXECUTION_DISABLED'}}
];
const same=(a,b)=>a!==null&&typeof a==='object'&&!Array.isArray(a)&&Object.keys(a).length===Object.keys(b).length&&Object.entries(b).every(([k,v])=>Object.hasOwn(a,k)&&a[k]===v);
export function commissioningPlan(sha,source,candidate){
 if(typeof sha!=='string'||!/^[a-f0-9]{40}$/.test(sha))throw Error('Exact candidate SHA required');
 const verified=source?.passed===true&&candidate?.passed===true&&candidate.candidate===sha;
 return {schema:'micirql-staging-commissioning-v1',candidate:sha,sourceVerified:source?.passed===true,candidateVerified:candidate?.passed===true&&candidate.candidate===sha,
  readyForOperatorReview:verified,deploymentApproved:false,activated:false,productionReady:false,
  target:{worker:'export-micirql-staging',origin,config:'wrangler.staging.jsonc'},
  commandsForReview:verified?['npm ci --no-audit --no-fund','npx --no-install wrangler deploy --config wrangler.staging.jsonc --dry-run --outdir dist-staging-worker','node scripts/package-staging-extension.mjs','node scripts/staging-commissioning.mjs --probe-disabled']:[],
  operatorGates:['Approve exact SHA, disabled staging deployment, DNS ownership and Cloudflare account/cost scope','Verify separate Worker and SQLite namespace; record existing production and staging deployment IDs','Deploy disabled configuration only through explicitly approved staging operation','Run disabled staging probe and verify production baseline separately','Provision independent staging secrets and verified cohort only under separate activation approval','Record rollback version; never delete account data or switch production routes'],
  limitations:['No deployment or credentials are written by this script.','The HTTP probe checks observable disabled endpoints, not namespace isolation or deployment identity.','Successful probe does not authorize activation or certify security.']};
}
export async function probeDisabledStaging(fetcher=fetch){
 const results=[];
 for(const probe of probes){
  let status=null,passed=false;
  try{
   const res=await fetcher(origin+probe.path,{method:'GET',redirect:'error',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(5000),headers:{Accept:probe.html?'text/html':'application/json'}});
   status=res.status;
   const contentType=(res.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
   const noStore=(res.headers.get('cache-control')||'').split(',').some(v=>v.trim().toLowerCase()==='no-store');
   if(status===probe.status&&noStore){
    if(probe.html){passed=contentType==='text/html';}
    else if(contentType==='application/json'){passed=same(await readJsonLimited(res,4096),probe.body);}
   }
   if(res.body&&!res.bodyUsed)await res.body.cancel().catch(()=>{});
  }catch{passed=false;}
  results.push({name:probe.name,status,passed});
 }
 return {schema:'micirql-staging-disabled-probe-v1',origin,checks:results,passed:results.every(r=>r.passed),deploymentIdentityVerified:false,namespaceIsolationVerified:false,activationApproved:false};
}
async function main(){
 const args=process.argv.slice(2);
 if(args.length===1&&args[0]==='--probe-disabled'){
  const result=await probeDisabledStaging();console.log(JSON.stringify(result,null,2));if(!result.passed)process.exitCode=1;return;
 }
 if(args.length!==2||args[0]!=='--plan'||!/^[a-f0-9]{40}$/.test(args[1]))throw Error('Use --plan FULL_SHA or --probe-disabled');
 const cwd=new URL('../',import.meta.url),sha=execFileSync('git',['rev-parse','HEAD'],{cwd,encoding:'utf8'}).trim();
 if(sha!==args[1]||execFileSync('git',['status','--porcelain','--untracked-files=no'],{cwd,encoding:'utf8'}).trim())throw Error('Exact clean tracked checkout required');
 const load=name=>JSON.parse(readFileSync(new URL('../'+name,import.meta.url),'utf8'));
 const source=evaluateSource(load('wrangler.jsonc'),load('wrangler.staging.jsonc'));
 const candidate=source.passed?await readCandidate(sha,process.env.GITHUB_TOKEN):null;
 const plan=commissioningPlan(sha,source,candidate);console.log(JSON.stringify(plan,null,2));if(!plan.readyForOperatorReview)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('Staging commissioning failed; verify candidate, source configuration and access.');process.exitCode=1;});

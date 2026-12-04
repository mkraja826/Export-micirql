import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
const flags=['BROWSER_ACCOUNTS_ENABLED','BROWSER_MCP_ENABLED','BROWSER_MCP_OAUTH_ENABLED','BROWSER_MCP_DCR_ENABLED','BROWSER_CURRENT_TAB_ENABLED','BROWSER_USAGE_ENABLED','BROWSER_INFRASTRUCTURE_GUARD_ENABLED','BROWSER_SESSION_SECURITY_ENABLED'];
const stageKeys=['name','main','compatibility_date','workers_dev','preview_urls','observability','routes','durable_objects','migrations','vars'];
const variableKeys=[...flags,'BROWSER_PRIVATE_BETA_ENABLED','BROWSER_PRIVATE_BETA_OWNERS'];
const requiredChecks=new Map([['Workers Builds: export-micirql',85455],['chromium-commercial',15368],['test',15368],['validate',15368],['dependency-audit',15368]]);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exactKeys=(v,keys)=>object(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const oneBinding=v=>exactKeys(v,['bindings'])&&Array.isArray(v.bindings)&&v.bindings.length===1&&exactKeys(v.bindings[0],['name','class_name'])&&v.bindings[0].name==='BROWSER_ACCOUNTS'&&v.bindings[0].class_name==='BrowserAccountStorage';
const disabled=(v,privateBeta,extra=[])=>exactKeys(v,[...variableKeys,...extra])&&flags.every(k=>v[k]==='false')&&v.BROWSER_PRIVATE_BETA_ENABLED===privateBeta&&v.BROWSER_PRIVATE_BETA_OWNERS==='[]';
export function evaluateSource(production,staging){
 const checks=[];
 const record=(name,passed)=>checks.push({name,passed:!!passed});
 record('isolated_staging_config_shape',exactKeys(staging,stageKeys));
 record('separate_worker_identity',production?.name==='export-micirql'&&staging?.name==='export-micirql-staging'&&staging?.main==='src/browser-staging-worker.js');
 record('only_staging_custom_domain',Array.isArray(staging?.routes)&&staging.routes.length===1&&exactKeys(staging.routes[0],['pattern','custom_domain'])&&staging.routes[0].pattern==='beta.micirql.com'&&staging.routes[0].custom_domain===true&&staging.workers_dev===false&&staging.preview_urls===false);
 record('isolated_account_namespace',oneBinding(staging?.durable_objects)&&Array.isArray(staging?.migrations)&&staging.migrations.length===1&&exactKeys(staging.migrations[0],['tag','new_sqlite_classes'])&&staging.migrations[0].tag==='browser-accounts-v1'&&Array.isArray(staging.migrations[0].new_sqlite_classes)&&staging.migrations[0].new_sqlite_classes.length===1&&staging.migrations[0].new_sqlite_classes[0]==='BrowserAccountStorage');
 record('staging_disabled_empty_cohort',disabled(staging?.vars,'true',['BROWSER_ENVIRONMENT'])&&staging.vars.BROWSER_ENVIRONMENT==='staging');
 record('production_disabled',disabled(production?.vars,'false'));
 record('production_preview_disabled',disabled(production?.previews?.vars,'false'));
 record('production_routes_exclude_staging',Array.isArray(production?.routes)&&production.routes.length===2&&production.routes.every(r=>exactKeys(r,['pattern','custom_domain'])&&r.custom_domain===true)&&new Set(production.routes.map(r=>r.pattern)).size===2&&production.routes.some(r=>r.pattern==='tools.micirql.com')&&production.routes.some(r=>r.pattern==='export.micirql.com'));
 return {checks,passed:checks.every(c=>c.passed)};
}
export function evaluateCandidate(sha,payload){
 if(typeof sha!=='string'||!/^[a-f0-9]{40}$/.test(sha))throw Error('Full candidate commit SHA required');
 const runs=payload?.check_runs;
 const complete=Array.isArray(runs)&&Number.isSafeInteger(payload.total_count)&&payload.total_count===runs.length&&runs.length<=100;
 const checks=[...requiredChecks].map(([name,appId])=>{
  const matches=complete?runs.filter(r=>r?.name===name&&r?.app?.id===appId&&r?.head_sha===sha):[];
  // GitHub filter=latest may still return duplicate names from separate suites.
  // Ambiguity blocks approval rather than silently choosing a passing result.
  return {name,passed:matches.length===1&&matches[0].status==='completed'&&matches[0].conclusion==='success'};
 });
 return {candidate:sha,checks,passed:complete&&checks.every(c=>c.passed)};
}
export async function readCandidate(sha,token,fetcher=fetch){
 if(typeof sha!=='string'||!/^[a-f0-9]{40}$/.test(sha))throw Error('Full candidate commit SHA required');
 const headers={Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'};
 if(token)headers.Authorization='Bearer '+token;
 const response=await fetcher('https://api.github.com/repos/mkraja826/Export-micirql/commits/'+sha+'/check-runs?filter=latest&per_page=100',{headers,redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error('Candidate check lookup failed');
 return evaluateCandidate(sha,await response.json());
}
export function readiness(source,candidate=null){
 return {schema:'micirql-private-beta-readiness-v1',source,candidate,sourceVerified:source.passed===true,candidateVerified:candidate?.passed===true,
  stagingDeploymentApproved:false,productionReady:false,
  remaining:['Explicit staging approval and independently provisioned provider credentials','Verified DNS and actual Cloudflare namespace isolation','Restricted live OAuth and AI-client acceptance','Operational retention, abuse, cost and rollback verification']};
}
async function main(){
 const args=process.argv.slice(2);
 if(args.length!==0&&(args.length!==2||args[0]!=='--candidate'||!/^[a-f0-9]{40}$/.test(args[1])))throw Error('Usage: node scripts/private-beta-readiness.mjs [--candidate FULL_SHA]');
 const source=evaluateSource(JSON.parse(readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8')),JSON.parse(readFileSync(new URL('../wrangler.staging.jsonc',import.meta.url),'utf8')));
 let candidate=null;
 if(args.length){
  const root=new URL('../',import.meta.url);
  const head=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
  const dirty=execFileSync('git',['status','--porcelain','--untracked-files=no'],{cwd:root,encoding:'utf8'}).trim();
  if(head!==args[1]||dirty)throw Error('Candidate requires exact clean tracked checkout');
  candidate=await readCandidate(head,process.env.GITHUB_TOKEN);
 }
 console.log(JSON.stringify(readiness(source,candidate),null,2));
 if(!source.passed||(candidate&&!candidate.passed))process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('Private-beta preflight failed; check arguments, exact checkout, config and GitHub access.');process.exitCode=1;});

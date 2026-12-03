import {pathToFileURL} from 'node:url';
import {createGoogleLogin} from '../src/browser-google-login.js';
import {createGithubLogin} from '../src/browser-github-login.js';
import {betaOwners} from '../src/browser-beta-admission.js';
import {configuredMcpClients} from '../src/browser-mcp-oauth.js';
import {registrationPolicy} from '../src/browser-mcp-client-registry.js';
import {STAGING_ORIGIN} from '../src/browser-environment.js';
const callbacks={google:STAGING_ORIGIN+'/api/browser/login/callback',github:STAGING_ORIGIN+'/api/browser/login/github/callback'};
const flags=['BROWSER_ACCOUNTS_ENABLED','BROWSER_MCP_ENABLED','BROWSER_MCP_OAUTH_ENABLED','BROWSER_CURRENT_TAB_ENABLED','BROWSER_USAGE_ENABLED','BROWSER_INFRASTRUCTURE_GUARD_ENABLED','BROWSER_SESSION_SECURITY_ENABLED','BROWSER_PRIVATE_BETA_ENABLED'];
export async function assessStagingAuth(env){
 const checks=[],record=(name,passed)=>checks.push({name,passed:!!passed});
 record('staging_environment',env.BROWSER_ENVIRONMENT==='staging');
 record('required_beta_controls',flags.every(k=>env[k]==='true'));
 record('session_secret_shape',typeof env.BROWSER_SESSION_SECRET==='string'&&/^[a-f0-9]{64}$/.test(env.BROWSER_SESSION_SECRET)&&new Set(env.BROWSER_SESSION_SECRET).size>=8);
 const owners=betaOwners(env);
 record('initial_cohort_size',owners instanceof Set&&owners.size>=1&&owners.size<=5);
 const configured=[];
 const neverFetch=()=>{throw Error('Network prohibited in authentication preflight');};
 for(const [name,factory,prefix,scope,providerOrigin] of [
  ['google',createGoogleLogin,'GOOGLE','openid','https://accounts.google.com'],
  ['github',createGithubLogin,'GITHUB','read:user','https://github.com']
 ]){
  const clientId=env[prefix+'_CLIENT_ID'],clientSecret=env[prefix+'_CLIENT_SECRET'];
  const present=clientId!==undefined||clientSecret!==undefined;
  if(!present)continue;
  let valid=false;
  try{
   const login=factory({clientId,clientSecret,redirectUri:callbacks[name],fetcher:neverFetch});
   const attempt=await login.begin(),url=new URL(attempt.authorizationUrl);
   valid=attempt.provider===name&&url.origin===providerOrigin&&url.searchParams.get('redirect_uri')===callbacks[name]&&url.searchParams.get('scope')===scope&&url.searchParams.get('code_challenge_method')==='S256'&&/^[A-Za-z0-9_-]{43}$/.test(url.searchParams.get('code_challenge')||'');
  }catch{}
  record(name+'_local_configuration',valid);
  if(valid)configured.push(name);
 }
 record('at_least_one_provider',configured.length>0);
 record('cohort_provider_coverage',owners instanceof Set&&owners.size>0&&[...owners].every(owner=>configured.includes(owner.split('_')[0])));
 let clientsValid=false;
 try{
  const clients=configuredMcpClients(env),dcr=env.BROWSER_MCP_DCR_ENABLED;
  const redirects=registrationPolicy(env);
  clientsValid=['true','false'].includes(dcr)&&((dcr==='true'&&redirects.size>0)||(dcr==='false'&&redirects.size===0&&clients.size>0));
  // The first staging rollout uses only the two documented callback choices.
  // Platform registration must still be reviewed against actual client requirements.
  const approved=new Set(['https://chatgpt.com/connector_platform_oauth_redirect','https://claude.ai/api/mcp/auth_callback']);
  clientsValid=clientsValid&&[...redirects,...[...clients.values()].flat()].every(r=>approved.has(r))&&[...clients.values()].every(r=>new Set(r).size===r.length);
 }catch{}
 record('restricted_mcp_client_configuration',clientsValid);
 return {schema:'micirql-staging-auth-preflight-v1',checks,passed:checks.every(c=>c.passed),configuredProviders:configured,callbacks,
  liveProviderVerified:false,secretSeparationVerified:false,cohortIdentityVerified:false,activationApproved:false,
  limitations:['Checks local credential shape and generated authorization parameters only; no provider calls.','Operator must independently verify credentials, registered callbacks, secret separation and each cohort identity.','No configuration is written, no sessions issued and no accounts enrolled.']};
}
async function main(){
 if(process.argv.length!==2)throw Error('No arguments supported; use protected environment variables');
 const report=await assessStagingAuth(process.env);console.log(JSON.stringify(report,null,2));if(!report.passed)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('Staging authentication preflight failed. Review protected environment configuration.');process.exitCode=1;});

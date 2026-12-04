import {usagePeriod,UsageLimitError} from './browser-usage.js';
import {BrowserMcpGrants} from './browser-mcp-grants.js';
import {browserResource} from './browser-environment.js';
import {betaOwners} from './browser-beta-admission.js';
import {createRestrictedQuickSeo} from './browser-quick-seo.js';
// Internal staging-only service; no public route or production binding.
// Attempt units deliberately separate from paid/current-tab report units.
export const QUICK_ATTEMPT_LIMIT=5;
const LEASE_MS=60000;
const required=['BROWSER_ACCOUNTS_ENABLED','BROWSER_MCP_ENABLED','BROWSER_MCP_OAUTH_ENABLED','BROWSER_USAGE_ENABLED','BROWSER_SESSION_SECURITY_ENABLED','BROWSER_INFRASTRUCTURE_GUARD_ENABLED','BROWSER_PRIVATE_BETA_ENABLED'];
const authorized=(identity,owner)=>identity?.kind==='mcp'&&identity.owner===owner&&['browser:read','browser:inspect','browser:report'].every(s=>identity.scopes.includes(s));
export function createQuickAuditService({storage,env,owner,clients,approvedTargets,egressFetch,now=Date.now}){
 const owners=betaOwners(env);
 if(env.BROWSER_ENVIRONMENT!=='staging'||!required.every(k=>env[k]==='true')||!(owners instanceof Set)||owners.size<1||owners.size>5||!owners.has(owner))throw Error('Restricted beta required');
 const resource=browserResource(env),grants=new BrowserMcpGrants(storage,owner,{resource,clients});
 const audit=createRestrictedQuickSeo({approvedTargets,egressFetch});
 const targets=new Set(approvedTargets);
 const key='quick-audit-ledger';
 async function read(tx,t){
  if(await tx.get('account-owner')!==owner)throw Error('Account mismatch');
  const {period,resetsAt}=usagePeriod(t),old=await tx.get(key);
  if(old&&(!/^\d{4}-\d{2}$/.test(old.period)||old.period>period||!Number.isInteger(old.attempts)||old.attempts<0||old.attempts>QUICK_ATTEMPT_LIMIT||
   (old.lease!==null&&(!/^[a-f0-9]{32}$/.test(old.lease?.id||'')||!Number.isSafeInteger(old.lease?.expiresAt)))))throw Error('Invalid quick audit ledger');
  return {period,resetsAt,attempts:old?.period===period?old.attempts:0,lease:old?.lease??null};
 }
 const snapshot=s=>({period:s.period,resetsAt:s.resetsAt,attempts:s.attempts,limit:QUICK_ATTEMPT_LIMIT,remaining:QUICK_ATTEMPT_LIMIT-s.attempts,unit:'quick_audit_attempt',billingConnected:false});
 async function getUsage(accessToken){
  const t=now(),verify=await grants.prepareVerification(accessToken,resource,t);
  return storage.transaction(async tx=>{
   if(!authorized(await verify(tx),owner))throw Error('Unauthorized');
   return snapshot(await read(tx,t));
  });
 }
 async function execute({accessToken,url}){
  if(typeof url!=='string'||!targets.has(url))throw Error('Target not permitted');
  const t=now(),verify=await grants.prepareVerification(accessToken,resource,t);
  const leaseId=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
  await storage.transaction(async tx=>{
   if(!authorized(await verify(tx),owner))throw Error('Unauthorized');
   const s=await read(tx,t);
   if(s.lease&&s.lease.expiresAt>t)throw new UsageLimitError('QUICK_AUDIT_BUSY');
   if(s.attempts>=QUICK_ATTEMPT_LIMIT)throw new UsageLimitError('QUICK_AUDIT_QUOTA_EXCEEDED');
   await tx.put(key,{period:s.period,attempts:s.attempts+1,lease:{id:leaseId,expiresAt:t+LEASE_MS}});
  });
  try{
   const report=await audit(url);
   const finishedAt=now(),reverify=await grants.prepareVerification(accessToken,resource,finishedAt);
   const usage=await storage.transaction(async tx=>{
    const s=await read(tx,finishedAt);
    if(s.lease?.id!==leaseId||s.lease.expiresAt<=finishedAt||!authorized(await reverify(tx),owner))throw Error('Result no longer authorized');
    await tx.put(key,{period:s.period,attempts:s.attempts,lease:null});
    return snapshot(s);
   });
   return {report,usage};
  }finally{
   await storage.transaction(async tx=>{
    const s=await read(tx,now());
    if(s.lease?.id===leaseId)await tx.put(key,{period:s.period,attempts:s.attempts,lease:null});
   });
  }
 }
 return {execute,getUsage};
}

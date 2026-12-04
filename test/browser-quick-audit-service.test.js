import test from 'node:test';
import assert from 'node:assert/strict';
import {createQuickAuditService,QUICK_ATTEMPT_LIMIT} from '../src/browser-quick-audit-service.js';
import {BrowserMcpGrants} from '../src/browser-mcp-grants.js';
import {browserResource} from '../src/browser-environment.js';
function memory(){
 let data=new Map(),tail=Promise.resolve();
 return {transaction(fn){const run=tail.then(async()=>{const copy=structuredClone(data);const result=await fn({get:async k=>copy.get(k),put:async(k,v)=>copy.set(k,v),delete:async k=>copy.delete(k),list:async({prefix,limit})=>new Map([...copy].filter(([k])=>k.startsWith(prefix)).slice(0,limit))});data=copy;return result;});tail=run.catch(()=>{});return run;}};
}
const owner='google_'+'a'.repeat(43),url='https://example.com/',redirectUri='https://client.example/callback',verifier='a'.repeat(43);
const response=()=>new Response('<html><head><title>Example</title></head><body><h1>Test</h1></body></html>',{headers:{'content-type':'text/html'}});
async function fixture(){
 const storage=memory(),env={BROWSER_ENVIRONMENT:'staging',BROWSER_ACCOUNTS_ENABLED:'true',BROWSER_MCP_ENABLED:'true',BROWSER_MCP_OAUTH_ENABLED:'true',BROWSER_USAGE_ENABLED:'true',BROWSER_SESSION_SECURITY_ENABLED:'true',BROWSER_INFRASTRUCTURE_GUARD_ENABLED:'true',BROWSER_PRIVATE_BETA_ENABLED:'true',BROWSER_PRIVATE_BETA_OWNERS:JSON.stringify([owner])},clients=new Map([['client',[redirectUri]]]);
 const resource=browserResource(env),grants=new BrowserMcpGrants(storage,owner,{resource,clients});
 let time=Date.UTC(2026,11,1);
 const now=()=>time;
 const setTime=t=>{time=t;};
 await storage.transaction(tx=>tx.put('account-owner',owner));
 async function connect(scopes=['browser:read','browser:inspect','browser:report']){
  const codeChallenge=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))).toString('base64url');
  const {code}=await grants.issue({clientId:'client',redirectUri,resource,scopes,codeChallenge},now());
  return (await grants.redeem({code,clientId:'client',redirectUri,resource,verifier},now())).access_token;
 }
 const service=egressFetch=>createQuickAuditService({storage,env,owner,clients,approvedTargets:[url],egressFetch,now});
 return {storage,env,clients,grants,now,setTime,connect,service};
}
test('quick audit reserves a separate monthly attempt before fetch, including failed attempts',async()=>{
 const f=await fixture(),accessToken=await f.connect();let calls=0;
 const s=f.service(async()=>{calls++;if(calls===1)throw Error('fixture transport failure');return response();});
 await assert.rejects(s.execute({accessToken,url}));
 assert.equal((await s.getUsage(accessToken)).attempts,1);
 for(let i=1;i<QUICK_ATTEMPT_LIMIT;i++)assert.equal((await s.execute({accessToken,url})).report.status,'partial_evidence');
 await assert.rejects(s.execute({accessToken,url}),{code:'QUICK_AUDIT_QUOTA_EXCEEDED'});
 assert.equal(calls,QUICK_ATTEMPT_LIMIT);assert.equal((await s.getUsage(accessToken)).remaining,0);
 assert.equal(await f.storage.transaction(tx=>tx.get('usage:'+owner)),undefined);
 f.setTime(Date.UTC(2027,0,1));const fresh=await f.connect();
 assert.equal((await s.getUsage(fresh)).attempts,0);
 assert.equal((await s.execute({accessToken:fresh,url})).usage.attempts,1);
});
test('wrong scope, revoked grant, wrong target and account mismatch cannot spend attempts or fetch',async()=>{
 const f=await fixture(),accessToken=await f.connect(),readOnly=await f.connect(['browser:read']);let calls=0;
 const s=f.service(async()=>{calls++;return response();});
 await assert.rejects(s.execute({accessToken:readOnly,url}),/Unauthorized/);
 await assert.rejects(s.execute({accessToken,url:'https://other.example.com/'}),/Target/);
 assert.equal((await s.getUsage(accessToken)).attempts,0);
 await f.grants.revoke(accessToken);await assert.rejects(s.execute({accessToken,url}),/Unauthorized/);
 const fresh=await f.connect();await f.storage.transaction(tx=>tx.put('account-owner','wrong'));
 await assert.rejects(s.execute({accessToken:fresh,url}),/Account mismatch/);assert.equal(calls,0);
});
test('durable lease prevents parallel attempts across service instances and suppresses revoked results',async()=>{
 const f=await fixture(),accessToken=await f.connect(),other=await f.connect();let release,started;
 const entered=new Promise(resolve=>{started=resolve;});
 const s=f.service(()=>{started();return new Promise(resolve=>{release=resolve;});});
 let calls=0;const second=f.service(async()=>{calls++;return response();});
 const first=s.execute({accessToken,url});await entered;
 await assert.rejects(second.execute({accessToken:other,url}),{code:'QUICK_AUDIT_BUSY'});
 await f.grants.revoke(accessToken);release(response());await assert.rejects(first,/Result no longer authorized/);
 assert.equal(calls,0);assert.equal((await second.getUsage(other)).attempts,1);
 assert.equal((await second.execute({accessToken:other,url})).usage.attempts,2);
});
test('expired lease recovery cannot disclose stale results or release a replacement lease',async()=>{
 const f=await fixture(),accessToken=await f.connect();let release,started,releaseNew,startedNew;
 const entered=new Promise(resolve=>{started=resolve;}),enteredNew=new Promise(resolve=>{startedNew=resolve;});
 const s=f.service(()=>{started();return new Promise(resolve=>{release=resolve;});});
 const second=f.service(()=>{startedNew();return new Promise(resolve=>{releaseNew=resolve;});});
 const first=s.execute({accessToken,url});await entered;
 f.setTime(f.now()+60001);const next=second.execute({accessToken,url});await enteredNew;
 release(response());await assert.rejects(first,/Result no longer authorized/);
 const third=f.service(async()=>response());await assert.rejects(third.execute({accessToken,url}),{code:'QUICK_AUDIT_BUSY'});
 releaseNew(response());assert.equal((await next).usage.attempts,2);
});
test('service is unavailable outside explicitly restricted staging configuration',async()=>{
 const f=await fixture();
 for(const change of [{BROWSER_ENVIRONMENT:'production'},{BROWSER_USAGE_ENABLED:'false'},{BROWSER_PRIVATE_BETA_OWNERS:'[]'},{BROWSER_SESSION_SECURITY_ENABLED:'false'}]){
  assert.throws(()=>createQuickAuditService({storage:f.storage,env:{...f.env,...change},owner,clients:f.clients,approvedTargets:[url],egressFetch:async()=>response()}),/Restricted beta/);
 }
});

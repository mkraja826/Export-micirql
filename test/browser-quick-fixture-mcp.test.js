import test from 'node:test';
import assert from 'node:assert/strict';
import staging from '../src/browser-staging-worker.js';
import {BrowserAccountStorage} from '../src/browser-account-storage.js';
import {BrowserMcpGrants} from '../src/browser-mcp-grants.js';
import {browserResource,STAGING_ORIGIN} from '../src/browser-environment.js';
import {QUICK_FIXTURE_TOOL,QUICK_BUDGET_OBJECT} from '../src/browser-quick-fixture-gate.js';
function memory(){
 let data=new Map(),tail=Promise.resolve(),alarm=null;
 const storage={transaction(fn){const run=tail.then(async()=>{const copy=structuredClone(data);const result=await fn({get:async k=>copy.get(k),put:async(k,v)=>copy.set(k,v),delete:async k=>copy.delete(k),list:async({prefix,limit})=>new Map([...copy].filter(([k])=>k.startsWith(prefix)).slice(0,limit))});data=copy;return result;});tail=run.catch(()=>{});return run;},get:k=>storage.transaction(tx=>tx.get(k)),getAlarm:async()=>alarm,setAlarm:async t=>{alarm=t;}};
 return storage;
}
const owners=['google_'+'a'.repeat(43),'github_'+'b'.repeat(43),'google_'+'c'.repeat(43)],redirectUri='https://client.example/callback',clients=new Map([['client',[redirectUri]]]),verifier='a'.repeat(43);
async function fixture(){
 const env={BROWSER_ENVIRONMENT:'staging',BROWSER_PRIVATE_BETA_ENABLED:'true',BROWSER_PRIVATE_BETA_OWNERS:JSON.stringify(owners),BROWSER_ACCOUNTS_ENABLED:'true',BROWSER_MCP_ENABLED:'true',BROWSER_MCP_OAUTH_ENABLED:'true',BROWSER_SESSION_SECRET:'ab'.repeat(32),BROWSER_MCP_CLIENTS:JSON.stringify(Object.fromEntries(clients)),BROWSER_INFRASTRUCTURE_GUARD_ENABLED:'true',BROWSER_SESSION_SECURITY_ENABLED:'true',BROWSER_USAGE_ENABLED:'true',BROWSER_CURRENT_TAB_ENABLED:'true',BROWSER_QUICK_FIXTURE_ENABLED:'true'};
 const objects=new Map(),stores=new Map();
 env.BROWSER_ACCOUNTS={idFromName:n=>n,get(n){if(!objects.has(n)){const storage=memory();stores.set(n,storage);objects.set(n,new BrowserAccountStorage({id:n,storage},env));}return objects.get(n);}};
 const resource=browserResource(env),registry=env.BROWSER_ACCOUNTS.get('infrastructure:registry');
 async function connect(owner,scopes=['browser:read','browser:inspect','browser:report']){
  const res=await registry.fetch(new Request('https://account.internal/infrastructure/register',{method:'POST',body:JSON.stringify({owner})}));assert.equal(res.status,200);
  env.BROWSER_ACCOUNTS.get(owner);const grants=new BrowserMcpGrants(stores.get(owner),owner,{resource,clients});
  await stores.get(owner).transaction(tx=>tx.put('account-owner',owner));
  const codeChallenge=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))).toString('base64url'),now=Date.now();
  const {code}=await grants.issue({clientId:'client',redirectUri,resource,scopes,codeChallenge},now);
  return (await grants.redeem({code,clientId:'client',redirectUri,resource,verifier},now)).access_token;
 }
 const rpc=async(token,method,params)=>staging.fetch(new Request(resource,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})}),env);
 const call=async(token,args={confirm:true})=>(await (await rpc(token,'tools/call',{name:QUICK_FIXTURE_TOOL,arguments:args})).json());
 const list=async token=>(await (await rpc(token,'tools/list')).json()).result.tools;
 return {env,stores,connect,rpc,call,list};
}
test('staging MCP fixture is explicit, scoped, disabled by default and cannot fetch caller URLs',async()=>{
 const f=await fixture(),token=await f.connect(owners[0]),read=await f.connect(owners[0],['browser:read']);
 const tool=(await f.list(token)).find(t=>t.name===QUICK_FIXTURE_TOOL);
 assert.ok(tool);assert.equal(tool.annotations.readOnlyHint,false);assert.equal(tool.annotations.idempotentHint,false);assert.equal(tool.annotations.openWorldHint,false);
 assert.equal((await f.list(read)).some(t=>t.name===QUICK_FIXTURE_TOOL),false);
 assert.equal((await f.call(read)).error.code,-32602);
 assert.equal((await f.call(token,{confirm:true,url:'https://example.com/'})).error.code,-32602);
 assert.equal((await f.call(token,{confirm:false})).result.isError,true);
 assert.equal(f.stores.has(QUICK_BUDGET_OBJECT),false);
 f.env.BROWSER_QUICK_FIXTURE_ENABLED='false';assert.equal((await f.list(token)).some(t=>t.name===QUICK_FIXTURE_TOOL),false);assert.equal((await f.call(token)).error.code,-32602);
 f.env.BROWSER_QUICK_FIXTURE_ENABLED='true';
 const result=JSON.parse((await f.call(token)).result.content[0].text);
 assert.equal(result.liveWebsiteInspected,false);assert.equal(result.report.source,'synthetic-test-document');assert.equal(result.usage.attempts,1);
 const direct=await staging.fetch(new Request(STAGING_ORIGIN+'/api/browser/quick-fixture/reserve',{method:'POST'}),f.env);assert.equal(direct.status,404);
 const wrong=await f.env.BROWSER_ACCOUNTS.get(owners[0]).fetch(new Request('https://account.internal/quick-fixture/reserve',{method:'POST'}));assert.equal(wrong.status,404);
 assert.equal((await f.stores.get(QUICK_BUDGET_OBJECT).get('quick-global-budget-v1')).daily,1);
});
test('real internal routing shares one global fixture budget across enrolled accounts',async()=>{
 const f=await fixture(),tokens=await Promise.all(owners.map(owner=>f.connect(owner)));
 for(const token of tokens.slice(0,2))for(let i=0;i<5;i++)assert.equal((await f.call(token)).result.isError,undefined);
 const blocked=(await f.call(tokens[2])).result;
 assert.equal(blocked.isError,true);assert.equal(JSON.parse(blocked.content[0].text).error,'QUICK_GLOBAL_BUDGET_EXCEEDED');
 assert.equal((await f.stores.get(QUICK_BUDGET_OBJECT).get('quick-global-budget-v1')).daily,10);
 const accountBlocked=(await f.call(tokens[0])).result;assert.equal(JSON.parse(accountBlocked.content[0].text).error,'QUICK_AUDIT_QUOTA_EXCEEDED');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {QuickAuditBudget,QUICK_BUDGET,createControlledQuickAudit,CONTROLLED_FIXTURE_TARGET} from '../src/browser-quick-audit-budget.js';
import {BrowserMcpGrants} from '../src/browser-mcp-grants.js';
import {browserResource} from '../src/browser-environment.js';
function memory(){
 let data=new Map(),tail=Promise.resolve();
 return {transaction(fn){const run=tail.then(async()=>{const copy=structuredClone(data);const result=await fn({get:async k=>copy.get(k),put:async(k,v)=>copy.set(k,v),delete:async k=>copy.delete(k),list:async({prefix,limit})=>new Map([...copy].filter(([k])=>k.startsWith(prefix)).slice(0,limit))});data=copy;return result;});tail=run.catch(()=>{});return run;}};
}
test('shared budget atomically caps attempts across instances and resets daily/monthly in UTC',async()=>{
 const storage=memory(),day=Date.UTC(2026,11,1),a=new QuickAuditBudget(storage),b=new QuickAuditBudget(storage);
 const outcomes=await Promise.allSettled(Array.from({length:12},(_,i)=>(i%2?a:b).reserve(day)));
 assert.equal(outcomes.filter(r=>r.status==='fulfilled').length,QUICK_BUDGET.daily);
 assert.equal(outcomes.filter(r=>r.status==='rejected').length,2);
 for(let i=0;i<10;i++)await a.reserve(day+86400000);
 for(let i=0;i<5;i++)await b.reserve(day+2*86400000);
 await assert.rejects(a.reserve(day+2*86400000),{code:'QUICK_GLOBAL_BUDGET_EXCEEDED'});
 await assert.rejects(b.reserve(day),/Invalid global/);
 const fresh=await a.reserve(Date.UTC(2027,0,1));
 assert.equal(fresh.remainingToday,9);assert.equal(fresh.remainingThisMonth,24);
});
test('corrupt shared budget fails closed instead of silently resetting',async()=>{
 const storage=memory(),budget=new QuickAuditBudget(storage);
 await storage.transaction(tx=>tx.put('quick-global-budget-v1',{period:'2026-12',day:'2026-12-01',daily:2,monthly:1}));
 await assert.rejects(budget.reserve(Date.UTC(2026,11,1)),/Invalid global/);
});
const owners=['google_'+'a'.repeat(43),'github_'+'b'.repeat(43),'google_'+'c'.repeat(43)];
const env={BROWSER_ENVIRONMENT:'staging',BROWSER_ACCOUNTS_ENABLED:'true',BROWSER_MCP_ENABLED:'true',BROWSER_MCP_OAUTH_ENABLED:'true',BROWSER_USAGE_ENABLED:'true',BROWSER_SESSION_SECURITY_ENABLED:'true',BROWSER_INFRASTRUCTURE_GUARD_ENABLED:'true',BROWSER_PRIVATE_BETA_ENABLED:'true',BROWSER_PRIVATE_BETA_OWNERS:JSON.stringify(owners)};
const redirectUri='https://client.example/callback',clients=new Map([['client',[redirectUri]]]),verifier='a'.repeat(43),now=()=>Date.UTC(2026,11,1);
async function account(owner,budgetStorage,scopes=['browser:read','browser:inspect','browser:report']){
 const storage=memory(),resource=browserResource(env),grants=new BrowserMcpGrants(storage,owner,{resource,clients});
 await storage.transaction(tx=>tx.put('account-owner',owner));
 const codeChallenge=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))).toString('base64url');
 const {code}=await grants.issue({clientId:'client',redirectUri,resource,scopes,codeChallenge},now());
 const {access_token:accessToken}=await grants.redeem({code,clientId:'client',redirectUri,resource,verifier},now());
 const service=createControlledQuickAudit({storage,budgetStorage,env,owner,clients,now});
 return {service,accessToken,storage};
}
test('controlled synthetic execution composes real OAuth/account and shared cost controls without public fetching',async()=>{
 const budgetStorage=memory(),accounts=await Promise.all(owners.map(owner=>account(owner,budgetStorage)));
 const execute=a=>a.service.execute({accessToken:a.accessToken,url:CONTROLLED_FIXTURE_TARGET});
 const readOnly=await account(owners[0],budgetStorage,['browser:read']);
 await assert.rejects(execute(readOnly),/Unauthorized/);
 await assert.rejects(accounts[0].service.execute({accessToken:accounts[0].accessToken,url:'https://example.com/'}),/Target/);
 assert.equal(await budgetStorage.transaction(tx=>tx.get('quick-global-budget-v1')),undefined);
 for(const a of accounts.slice(0,2))for(let i=0;i<5;i++){
  const r=await execute(a);
  assert.equal(r.executionMode,'controlled-synthetic-fixture');assert.equal(r.liveWebsiteInspected,false);
  assert.equal(r.report.liveWebsiteInspected,false);assert.equal(r.report.source,'synthetic-test-document');
  assert.equal(r.report.overallWebsiteScore,null);assert.equal(r.report.observations.imagesMissingAlt,1);
 }
 await assert.rejects(execute(accounts[2]),{code:'QUICK_GLOBAL_BUDGET_EXCEEDED'});
 assert.equal((await accounts[2].service.getUsage(accounts[2].accessToken)).attempts,1);
 assert.equal((await budgetStorage.transaction(tx=>tx.get('quick-global-budget-v1'))).daily,10);
 assert.throws(()=>createControlledQuickAudit({storage:accounts[0].storage,budgetStorage:accounts[0].storage,env,owner:owners[0],clients,now}),/Separate shared/);
});

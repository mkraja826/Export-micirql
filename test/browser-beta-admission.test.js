import test from 'node:test';
import assert from 'node:assert/strict';
import {betaAllows,betaOwners} from '../src/browser-beta-admission.js';
import {routeBrowserAccount} from '../src/browser-account-router.js';
import {routeBrowserMcp} from '../src/browser-mcp.js';
import {createBrowserAuth} from '../src/browser-auth.js';
const owner='google_'+'a'.repeat(43),foreign='github_'+'b'.repeat(43),secret='ab'.repeat(32);
const env={BROWSER_PRIVATE_BETA_ENABLED:'true',BROWSER_PRIVATE_BETA_OWNERS:JSON.stringify([owner]),BROWSER_ACCOUNTS_ENABLED:'true',BROWSER_MCP_ENABLED:'true',BROWSER_MCP_OAUTH_ENABLED:'true',BROWSER_SESSION_SECRET:secret};
test('private cohort denies missing malformed and duplicate allowlists',()=>{
 assert.equal(betaAllows(env,owner),true);
 assert.equal(betaAllows(env,foreign),false);
 assert.equal(betaOwners({...env,BROWSER_PRIVATE_BETA_ENABLED:'false'}),null);
 for(const raw of ['','not json','{}','[]',JSON.stringify([owner,owner]),JSON.stringify([owner,'raw-email@example.com'])]){
  assert.equal(betaAllows({...env,BROWSER_PRIVATE_BETA_OWNERS:raw},owner),false);
 }
});
test('unsigned routing hints and signed sessions outside beta cannot allocate account objects',async()=>{
 let allocations=0;
 const e={...env,BROWSER_ACCOUNTS:{idFromName:x=>x,get(){allocations++;throw Error('unexpected allocation');}}};
 const auth=createBrowserAuth({sessionSecret:secret}),session=await auth.issueSession(foreign);
 const account=(headers)=>routeBrowserAccount(new Request('https://tools.micirql.com/api/browser/device/status',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:'{}'}),e);
 assert.equal((await account({Authorization:'Bearer '+session.token})).status,401);
 assert.equal((await account({Authorization:'Bearer '+'b'.repeat(64),'X-Micirql-Account':foreign,'X-Micirql-Device':'device'})).status,401);
 const mcp=await routeBrowserMcp(new Request('https://tools.micirql.com/mcp/browser',{method:'POST',headers:{Authorization:'Bearer m1.'+foreign+'.'+'a'.repeat(64),'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})}),e);
 assert.equal(mcp.status,401);assert.equal(allocations,0);
});

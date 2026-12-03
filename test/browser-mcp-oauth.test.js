import test from 'node:test';
import assert from 'node:assert/strict';
import {routeMcpOAuth,MCP_METADATA_PATH,MCP_AUTH_METADATA_PATH} from '../src/browser-mcp-oauth.js';
import {routeBrowserMcp} from '../src/browser-mcp.js';
import {BrowserAccountStorage} from '../src/browser-account-storage.js';
import {createBrowserAuth} from '../src/browser-auth.js';
import {MCP_RESOURCE} from '../src/browser-mcp-grants.js';
const origin='https://tools.micirql.com',base='/oauth/micirql',redirectUri='https://client.example/callback',verifier='a'.repeat(43);
function memory(){
 let data=new Map(),tail=Promise.resolve();
 return {transaction(fn){const run=tail.then(async()=>{const copy=structuredClone(data);const result=await fn({get:async k=>copy.get(k),put:async(k,v)=>copy.set(k,v),delete:async k=>copy.delete(k),list:async({prefix,limit})=>new Map([...copy].filter(([k])=>k.startsWith(prefix)).slice(0,limit))});data=copy;return result;});tail=run.catch(()=>{});return run;}};
}
async function fixture(){
 const objects=new Map(),env={BROWSER_ACCOUNTS_ENABLED:'true',BROWSER_MCP_ENABLED:'true',BROWSER_MCP_OAUTH_ENABLED:'true',BROWSER_SESSION_SECRET:'a1'.repeat(32),BROWSER_MCP_CLIENTS:JSON.stringify({client:[redirectUri]})};
 env.BROWSER_ACCOUNTS={idFromName:n=>n,get(n){if(!objects.has(n))objects.set(n,new BrowserAccountStorage({storage:memory()},env));return objects.get(n);}};
 const {token}=await createBrowserAuth({sessionSecret:env.BROWSER_SESSION_SECRET}).issueSession('accountA');
 const cookie='__Host-micirql-session='+token;
 const params=new URLSearchParams({client_id:'client',redirect_uri:redirectUri,resource:MCP_RESOURCE,state:'state-example',code_challenge:Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))).toString('base64url'),scope:'browser:read',response_type:'code',code_challenge_method:'S256'});
 const oauth=(path,options={})=>routeMcpOAuth(new Request(origin+path,options),env);
 const form=(path,params,headers={})=>oauth(path,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',...headers},body:params.toString()});
 const mcp=(token,method,params)=>routeBrowserMcp(new Request(MCP_RESOURCE,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})}),env);
 return {env,token,cookie,params,oauth,form,mcp};
}
test('discovery is gated and consent requires an authenticated same-origin POST',async()=>{
 const f=await fixture();
 assert.equal((await (await f.oauth(MCP_METADATA_PATH)).json()).resource,MCP_RESOURCE);
 assert.deepEqual((await (await f.oauth(MCP_AUTH_METADATA_PATH)).json()).code_challenge_methods_supported,['S256']);
 assert.equal((await f.oauth(base+'/authorize?'+f.params)).status,401);
 assert.match(await (await f.oauth(base+'/authorize?'+f.params,{headers:{cookie:f.cookie}})).text(),/Allow connection/);
 const approve=new URLSearchParams(f.params);approve.set('decision','allow');
 assert.equal((await f.form(base+'/authorize',approve,{origin:'https://other.example',cookie:f.cookie})).status,400);
 f.env.BROWSER_MCP_OAUTH_ENABLED='false';assert.equal((await f.oauth(MCP_METADATA_PATH)).status,404);
});
test('authorization code exchange is single-use and read-only grants cannot cancel or manage accounts',async()=>{
 const f=await fixture(),approve=new URLSearchParams(f.params);approve.set('decision','allow');
 const result=await f.form(base+'/authorize',approve,{origin,cookie:f.cookie});
 assert.equal(result.status,303);
 const redirect=new URL(result.headers.get('Location'));assert.equal(redirect.origin,'https://client.example');assert.equal(redirect.searchParams.get('state'),'state-example');
 const exchange=new URLSearchParams({grant_type:'authorization_code',code:redirect.searchParams.get('code'),client_id:'client',redirect_uri:redirectUri,resource:MCP_RESOURCE,code_verifier:verifier});
 const wrong=new URLSearchParams(exchange);wrong.set('code_verifier','b'.repeat(43));
 assert.equal((await f.form(base+'/token',wrong)).status,400);
 const response=await f.form(base+'/token',exchange);assert.equal(response.status,200);
 const {access_token}=await response.json();assert.match(access_token,/^m1\.accountA\./);
 assert.equal((await f.form(base+'/token',exchange)).status,400);
 assert.equal((await f.mcp(f.token,'tools/list')).status,401);
 const tools=(await (await f.mcp(access_token,'tools/list')).json()).result.tools;
 assert.equal(tools.some(t=>t.name==='cancel_job'),false);
 const status=await f.mcp(access_token,'tools/call',{name:'get_browser_status',arguments:{}});
 assert.equal(JSON.parse((await status.json()).result.content[0].text).activeCredentials,0);
 const cancel=await f.mcp(access_token,'tools/call',{name:'cancel_job',arguments:{id:'job',revision:0}});
 assert.equal((await cancel.json()).error.code,-32602);
});

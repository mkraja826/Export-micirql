import {routeBrowserAccount} from '../src/browser-account-router.js';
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

test('approved current-tab report exports are connection-bound and preserve JSON compatibility',async()=>{
 const f=await fixture();f.env.BROWSER_CURRENT_TAB_ENABLED='true';
 async function connect(){
  const approve=new URLSearchParams(f.params);approve.set('scope','browser:read browser:inspect browser:report browser:cancel');approve.set('decision','allow');
  const res=await f.form(base+'/authorize',approve,{origin,cookie:f.cookie});assert.equal(res.status,303);
  const code=new URL(res.headers.get('location')).searchParams.get('code');
  const exchange=new URLSearchParams({grant_type:'authorization_code',code,client_id:'client',redirect_uri:redirectUri,resource:MCP_RESOURCE,code_verifier:verifier});
  const response=await f.form(base+'/token',exchange);assert.equal(response.status,200);return (await response.json()).access_token;
 }
 const token=await connect(),other=await connect();
 const call=async(t,name,args)=>JSON.parse((await (await f.mcp(t,'tools/call',{name,arguments:args})).json()).result.content[0].text);
 const account=(path,body,headers={})=>routeBrowserAccount(new Request(origin+'/api/browser/'+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)}),f.env);
 const invitation=await account('pair/issue',{}, {Authorization:'Bearer '+f.token});assert.equal(invitation.status,200);
 const pair=await account('pair/redeem',{code:(await invitation.json()).code,deviceId:'device1'},{'X-Micirql-Account':'accountA'});assert.equal(pair.status,200);
 const device={Authorization:'Bearer '+(await pair.json()).token,'X-Micirql-Account':'accountA','X-Micirql-Device':'device1'};
 const id='report-test',url='https://example.com/';
 const queued=await call(token,'audit_website_seo',{id,url});assert.equal(queued.state,'queued');assert.equal(queued.requestedFocus,'seo');assert.equal(queued.inspectionExecuted,false);assert.equal(queued.requiresExplicitSharing,true);assert.equal(queued.reportIncluded,false);assert.equal(queued.reportTool,'get_current_tab_report');
 assert.equal((await call(token,'get_current_tab_report',{id})).report,null);
 const evidence={headings:4,h1:1,images:5,imagesMissingAlt:2,links:10,hasTitle:false,hasDescription:false,hasViewport:true,horizontalOverflow:true,viewportWidth:1440};
 const list=await account('current-tab/pending',{},device);
 const {jobs}=await list.json();assert.equal(jobs.length,1);assert.equal(jobs[0].clientId,'client');
 const connectionId=jobs[0].connectionId;
 assert.equal((await call(other,'get_job_status',{id})).job,null);
 assert.equal((await call(other,'cancel_job',{id,revision:0})).error,'REQUEST_REJECTED');
 assert.equal((await account('current-tab/complete',{id,revision:0,url,evidence,shareApproved:true,connectionId:'0'.repeat(32)},device)).status,400);
 const complete=await account('current-tab/complete',{id,revision:0,url,evidence,shareApproved:true,connectionId},device);assert.equal(complete.status,200);
 const json=await call(token,'get_current_tab_report',{id});assert.deepEqual(json.report.evidence,evidence);
 assert.equal(json.report.document.executiveSummary.issueCount,3);assert.equal(json.report.analysis.overallScore,null);
 const md=await call(token,'get_current_tab_report',{id,format:'markdown'});assert.equal(md.format,'markdown');assert.match(md.report,/Overall website score: not issued/);
 assert.equal((await call(other,'get_current_tab_report',{id,format:'markdown'})).report,null);
 const pendingId='revoke-test';await call(token,'request_current_tab_inspection',{id:pendingId,url});
 const stub=f.env.BROWSER_ACCOUNTS.get('accountA');
 const revoke=await stub.fetch(new Request('https://account.internal/mcp-grant/revoke',{method:'POST',headers:{Authorization:'Bearer '+f.token,'Content-Type':'application/json'},body:JSON.stringify({owner:'accountA',connectionId})}));assert.equal(revoke.status,200);
 assert.equal((await (await account('current-tab/pending',{},device)).json()).jobs.length,0);
 assert.equal((await account('current-tab/complete',{id:pendingId,revision:0,url,evidence,shareApproved:true,connectionId},device)).status,400);
 assert.equal((await f.mcp(token,'tools/list')).status,401);
});

test('hardened consent requires a registered session, exact challenge and one-time approval',async()=>{
 const f=await fixture();f.env.BROWSER_SESSION_SECURITY_ENABLED='true';
 const authorization=base+'/authorize?'+f.params,headers={cookie:f.cookie};
 const unauth=await f.oauth(authorization,{headers});
 assert.equal(unauth.status,303);assert.equal(unauth.headers.get('location'),'/api/browser/login');
 assert.match(unauth.headers.get('set-cookie'),/__Host-micirql-resume=/);
 const stub=f.env.BROWSER_ACCOUNTS.get('accountA');
 const session=action=>stub.fetch(new Request('https://account.internal/session/'+action,{method:'POST',headers:{Authorization:'Bearer '+f.token,'Content-Type':'application/json'},body:'{}'}));
 assert.equal((await session('register')).status,200);
 const page=await f.oauth(authorization,{headers});assert.equal(page.status,200);
 const challenge=(await page.text()).match(/name="consent_challenge" value="([a-f0-9]{64})"/)?.[1];assert.ok(challenge);
 const directGrant={clientId:'client',redirectUri,resource:MCP_RESOURCE,state:f.params.get('state'),codeChallenge:f.params.get('code_challenge'),scopes:['browser:read']};
 const bypass=await stub.fetch(new Request('https://account.internal/mcp-grant/issue',{method:'POST',headers:{Authorization:'Bearer '+f.token,'Content-Type':'application/json'},body:JSON.stringify({owner:'accountA',grant:directGrant})}));
 assert.equal(bypass.status,400);
 const approve=new URLSearchParams(f.params);approve.set('decision','allow');
 assert.equal((await f.form(base+'/authorize',approve,{origin,...headers})).status,400);
 approve.set('consent_challenge',challenge);
 const altered=new URLSearchParams(approve);altered.set('scope','browser:read browser:cancel');
 assert.equal((await f.form(base+'/authorize',altered,{origin,...headers})).status,400);
 assert.equal((await f.form(base+'/authorize',approve,{origin,...headers})).status,303);
 assert.equal((await f.form(base+'/authorize',approve,{origin,...headers})).status,400);
 assert.equal((await session('revoke')).status,200);
 assert.equal((await f.oauth(authorization,{headers})).status,303);
 assert.equal((await f.form(base+'/authorize',approve,{origin,...headers})).status,401);
});

test('OAuth metadata, negotiation and tool declarations support legacy stateless MCP clients',async()=>{
 const f=await fixture();f.env.BROWSER_CURRENT_TAB_ENABLED='true';
 const metadata=await (await f.oauth(MCP_AUTH_METADATA_PATH)).json();
 assert.equal(metadata.authorization_response_iss_parameter_supported,true);
 const unauth=await f.mcp('invalid','tools/list');
 assert.equal(unauth.status,401);
 assert.match(unauth.headers.get('WWW-Authenticate'),/scope="browser:read browser:inspect browser:report"/);
 const approve=new URLSearchParams(f.params);approve.set('scope','browser:read browser:inspect browser:report browser:cancel');approve.set('decision','allow');
 const response=await f.form(base+'/authorize',approve,{origin,cookie:f.cookie});
 assert.equal(response.status,303);
 const callback=new URL(response.headers.get('location'));assert.equal(callback.searchParams.get('iss'),origin);
 const exchange=new URLSearchParams({grant_type:'authorization_code',code:callback.searchParams.get('code'),client_id:'client',redirect_uri:redirectUri,resource:MCP_RESOURCE,code_verifier:verifier});
 const token=(await (await f.form(base+'/token',exchange)).json()).access_token;
 for(const version of ['2025-03-26','2025-06-18','2025-11-25']){
  const result=await (await f.mcp(token,'initialize',{protocolVersion:version,capabilities:{},clientInfo:{name:'fixture',version:'1'}})).json();
  assert.equal(result.result.protocolVersion,version);
 }
 const tools=(await (await f.mcp(token,'tools/list')).json()).result.tools;
 const request=tools.find(t=>t.name==='request_current_tab_inspection'),report=tools.find(t=>t.name==='get_current_tab_report'),cancel=tools.find(t=>t.name==='cancel_job');
 assert.equal(request.annotations.readOnlyHint,false);assert.equal(request.annotations.destructiveHint,false);
 assert.equal(cancel.annotations.destructiveHint,true);assert.equal(cancel.annotations.idempotentHint,false);
 assert.equal(report.annotations.readOnlyHint,true);
 assert.deepEqual(request.securitySchemes[0].scopes,['browser:read','browser:inspect','browser:report']);
 assert.deepEqual(request.securitySchemes,request._meta.securitySchemes);
 const invalidHeader=await routeBrowserMcp(new Request(MCP_RESOURCE,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token,'MCP-Protocol-Version':'unsupported'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})}),f.env);
 assert.equal(invalidHeader.status,400);
});

test('intent-specific tools require both inspect and report scopes and enabled browser evidence',async()=>{
 const f=await fixture();f.env.BROWSER_CURRENT_TAB_ENABLED='true';
 const names=['audit_website_seo','analyze_website_performance','audit_website_accessibility','inspect_responsive_design','audit_website_security','audit_website_health','inspect_website_ux','run_website_qa','inspect_link_fragments'];
 async function connect(scope){
  const approve=new URLSearchParams(f.params);approve.set('scope',scope);approve.set('decision','allow');
  const res=await f.form(base+'/authorize',approve,{origin,cookie:f.cookie});assert.equal(res.status,303);
  const exchange=new URLSearchParams({grant_type:'authorization_code',code:new URL(res.headers.get('location')).searchParams.get('code'),client_id:'client',redirect_uri:redirectUri,resource:MCP_RESOURCE,code_verifier:verifier});
  const response=await f.form(base+'/token',exchange);assert.equal(response.status,200);return (await response.json()).access_token;
 }
 const listing=async token=>(await (await f.mcp(token,'tools/list')).json()).result.tools;
 const invoke=async(token,name,args)=>(await (await f.mcp(token,'tools/call',{name,arguments:args})).json());
 for(const scope of ['browser:read','browser:read browser:report','browser:read browser:inspect']){
  const token=await connect(scope);
  assert.equal((await listing(token)).some(t=>names.includes(t.name)),false);
  assert.equal((await invoke(token,names[0],{id:'denied',url:'https://example.com/'})).error.code,-32602);
 }
 const token=await connect('browser:read browser:inspect browser:report');
 const tools=await listing(token);
 assert.equal(tools.filter(t=>names.includes(t.name)).length,9);
 assert.equal(tools.some(t=>['check_broken_links','capture_website_screenshot'].includes(t.name)),false);
 for(const t of tools.filter(t=>names.includes(t.name))){
  assert.equal(t.annotations.readOnlyHint,false);assert.equal(t.annotations.openWorldHint,false);
  assert.deepEqual(t.securitySchemes[0].scopes,['browser:read','browser:inspect','browser:report']);
  assert.match(t.description,/Queues a request only/);
  const args={id:t.name,url:'https://example.com/'};
  const result=await invoke(token,t.name,args);
  const data=JSON.parse(result.result.content[0].text);
  assert.equal(data.state,'queued');assert.equal(data.automaticNavigation,false);assert.equal(data.reportIncluded,false);
  assert.equal((await invoke(token,t.name,{...args,extra:true})).error.code,-32602);
 }
 const rejected=await invoke(token,names[0],{id:'private',url:'https://localhost/'});
 assert.equal(rejected.result.isError,true);
 f.env.BROWSER_CURRENT_TAB_ENABLED='false';
 assert.equal((await listing(token)).some(t=>names.includes(t.name)),false);
 assert.equal((await invoke(token,names[0],{id:'disabled',url:'https://example.com/'})).error.code,-32602);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {routeBrowserMcp} from '../src/browser-mcp.js';
import {createBrowserAuth} from '../src/browser-auth.js';
const secret='ab'.repeat(32),origin='https://tools.micirql.com';
async function fixture(){
 const calls=[],auth=createBrowserAuth({sessionSecret:secret}),session=await auth.issueSession('accountA');
 const env={BROWSER_MCP_ENABLED:'true',BROWSER_ACCOUNTS_ENABLED:'true',BROWSER_SESSION_SECRET:secret,BROWSER_ACCOUNTS:{
  idFromName:owner=>owner,get:owner=>({fetch:async request=>{
   const body=await request.json(),path=new URL(request.url).pathname;
   calls.push({owner,path,body});
   if(path.endsWith('/pair/list'))return Response.json({devices:[{deviceId:'private-device'}]});
   return Response.json({job:body.id==='mine'?{owner,id:'mine',state:'queued',revision:0,progress:0,resultRef:'private-report'}:null});
  }})
 }};
 const send=(message,options={})=>routeBrowserMcp(new Request(origin+'/mcp/browser',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+session.token,...options.headers},body:JSON.stringify(message)}),env);
 const call=(name,args={})=>send({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}});
 return {env,calls,send,call};
}
const decode=async r=>JSON.parse((await r.json()).result.content[0].text);
test('endpoint disabled by default; device and foreign-origin requests denied',async()=>{
 const f=await fixture(),msg={jsonrpc:'2.0',id:1,method:'tools/list'};
 f.env.BROWSER_MCP_ENABLED='false';assert.equal((await f.send(msg)).status,404);
 f.env.BROWSER_MCP_ENABLED='true';
 assert.equal((await f.send(msg,{headers:{authorization:'Bearer '+'aa'.repeat(32),'X-Micirql-Account':'accountA','X-Micirql-Device':'device'}})).status,401);
 assert.equal((await f.send(msg,{headers:{origin:'https://other.example'}})).status,403);
 assert.equal(f.calls.length,0);
});
test('tool discovery and planning never start browser work or create a job',async()=>{
 const f=await fixture(),r=await f.send({jsonrpc:'2.0',id:1,method:'tools/list'});
 const {tools}= (await r.json()).result;
 assert.equal(tools.length,5);assert.equal(tools.some(t=>t.name==='create_job'),false);
 const plan=await decode(await f.call('plan_browser_inspection',{tool:'seo',url:'https://example.com'}));
 assert.equal(plan.jobCreated,false);assert.equal(plan.executionEnabled,false);
 assert.equal(plan.request.url,'https://example.com/');assert.equal(f.calls.length,0);
 const invalid=await f.call('plan_browser_inspection',{tool:'seo',url:'http://localhost'});
 assert.equal((await invalid.json()).result.isError,true);
});
test('job metadata and device count are scoped without leaking report references or credentials',async()=>{
 const f=await fixture();
 const status=await decode(await f.call('get_browser_status'));
 assert.equal(status.activeCredentials,1);assert.equal(status.onlineStatus,'not_verified');assert.equal(JSON.stringify(status).includes('private-device'),false);
 const found=await decode(await f.call('get_job_status',{id:'mine'}));
 assert.equal(found.job.reportAvailableToAI,false);assert.equal(JSON.stringify(found).includes('private-report'),false);
 assert.deepEqual(await decode(await f.call('get_job_status',{id:'other'})),{job:null});
 assert.ok(f.calls.every(c=>c.owner==='accountA'));
 const forged=await f.call('get_job_status',{id:'mine',owner:'accountB'});
 assert.equal((await forged.json()).error.code,-32602);
});

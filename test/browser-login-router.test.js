import {sealContinuation} from '../src/browser-session-security.js';
import {BrowserJobStore} from '../src/browser-job-store.js';
import {createBrowserAuth} from '../src/browser-auth.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {routeBrowserLogin} from '../src/browser-login-router.js';
import {BrowserAccountStorage} from '../src/browser-account-storage.js';
const origin='https://tools.micirql.com',base='/api/browser/login';
function fixture(){
 const objects=new Map();
 const env={BROWSER_ACCOUNTS_ENABLED:'true',BROWSER_SESSION_SECRET:'a1'.repeat(32),GOOGLE_CLIENT_ID:'example.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'test-only-secret-123456789',GITHUB_CLIENT_ID:'example-client',GITHUB_CLIENT_SECRET:'test-only-secret-123456789'};
 env.BROWSER_ACCOUNTS={idFromName:x=>x,get(id){
  if(!objects.has(id)){
   const data=new Map();let tail=Promise.resolve();
   const storage={setAlarm:async()=>{},transaction(fn){const run=tail.then(async()=>{const copy=structuredClone(data);const result=await fn({get:async k=>copy.get(k),put:async(k,v)=>copy.set(k,v),delete:async k=>copy.delete(k),list:async({prefix,limit})=>new Map([...copy].filter(([k])=>k.startsWith(prefix)).slice(0,limit))});data.clear();for(const [k,v] of copy)data.set(k,v);return result;});tail=run.catch(()=>{});return run;}};
   objects.set(id,new BrowserAccountStorage({storage},env));
  }
  return objects.get(id);
 }};
 let requests=0;
 const fetcher=async(url,options)=>{requests++;return Response.json(options.method==='POST'?{access_token:'test-token',token_type:'bearer',scope:'read:user'}:url.includes('googleapis.com')?{sub:'123'}:{id:123});};
 const failures=[];
 const send=(path,method='GET',headers={},body)=>routeBrowserLogin(new Request(origin+base+path,{method,headers,body}),env,{fetcher,onFailure:event=>failures.push(event)});
 return {env,send,requests:()=>requests,failures};
}

test('callback diagnostics identify failed boundary without secrets or exception text',async()=>{
 const f=fixture();
 await f.send('/github/callback?code=private-code&state=private-state');
 assert.deepEqual(f.failures,[{event:'browser_login_failed',phase:'callback_validation'}]);
 const start=await f.send('/github/start','POST',{origin});
 const state=new URL(start.headers.get('location')).searchParams.get('state');
 await f.send('/github/callback?code=private-code&state='+state,'GET',{cookie:'__Host-micirql-login='+'b'.repeat(43)});
 assert.deepEqual(f.failures[1],{event:'browser_login_failed',phase:'state_consumption'});
 assert.doesNotMatch(JSON.stringify(f.failures),/private|cookie|token|https/);
});
test('both providers complete callback and set HTTP-only session without exposing tokens',async()=>{
 for(const name of ['google','github']){
  const f=fixture(),page=await f.send('');assert.match(await page.text(),/Continue with Google/);
  const start=await f.send('/'+name+'/start','POST',{origin});
  assert.equal(start.status,303);
  const state=new URL(start.headers.get('location')).searchParams.get('state');
  const binding=start.headers.get('set-cookie').split(';')[0];
  const path=(name==='google'?'/callback':'/github/callback')+'?code=example&state='+state;
  assert.equal((await f.send(path)).status,400);
  assert.equal(f.requests(),0);
  const result=await f.send(path,'GET',{cookie:binding});assert.equal(result.status,303);
  assert.equal(result.headers.get('location'),base);
  const cookies=result.headers.getSetCookie();
  const session=cookies.find(s=>s.startsWith('__Host-micirql-session='));
  assert.match(session,/Secure; HttpOnly; SameSite=Lax/);
  const signedIn=await f.send('','GET',{cookie:session.split(';')[0]});
  assert.match(await signedIn.text(),/You are signed in/);
  assert.equal((await f.send(path,'GET',{cookie:binding})).status,400);
  assert.equal(f.requests(),2);
  const logout=await f.send('/logout','POST',{origin,cookie:session.split(';')[0]});
  assert.equal(logout.status,303);assert.match(logout.headers.get('set-cookie'),/Max-Age=0/);
 }
});
test('disabled login and cross-origin initiation fail closed',async()=>{
 const f=fixture();
 assert.equal((await f.send('/github/start','POST',{origin:'https://other.example'})).status,404);
 f.env.BROWSER_ACCOUNTS_ENABLED='false';
 assert.equal((await f.send('')).status,404);
 assert.equal(f.requests(),0);
});

test('signed-in customer can issue pairing codes; cross-origin and anonymous requests are denied',async()=>{
 const f=fixture(),start=await f.send('/github/start','POST',{origin});
 const state=new URL(start.headers.get('location')).searchParams.get('state'),binding=start.headers.get('set-cookie').split(';')[0];
 const result=await f.send('/github/callback?code=example&state='+state,'GET',{cookie:binding});
 const session=result.headers.getSetCookie().find(s=>s.startsWith('__Host-micirql-session=')).split(';')[0];
 assert.equal((await f.send('/device/issue','POST',{origin})).status,401);
 assert.equal((await f.send('/device/issue','POST',{origin:'https://other.example',cookie:session})).status,404);
 const invite=await f.send('/device/issue','POST',{origin,cookie:session});
 assert.equal(invite.status,200);
 const page=await invite.text();assert.match(page,/Paired devices \(0\/5\)/);assert.match(page,/value="[a-f0-9]{64}"/);
 assert.match(page,/Account ID/);
 assert.equal((await f.send('/device/revoke','POST',{origin,cookie:session,'content-type':'application/x-www-form-urlencoded'},'deviceId=unknown')).status,303);
});

test('report dashboard exports are authenticated, owner-bound and expire after 24 hours',async()=>{
 const f=fixture();f.env.BROWSER_CURRENT_TAB_ENABLED='true';
 const auth=createBrowserAuth({sessionSecret:f.env.BROWSER_SESSION_SECRET}),owner='accountA',now=Date.now();
 const session=await auth.issueSession(owner),other=await auth.issueSession('accountB');
 const cookie='__Host-micirql-session='+session.token,foreign='__Host-micirql-session='+other.token;
 const object=f.env.BROWSER_ACCOUNTS.get(owner);await object.account(owner);
 const jobs=new BrowserJobStore(object.state.storage); // Seed previously accepted reports for export tests.
 const url='https://example.com/',evidence={headings:4,h1:1,images:5,imagesMissingAlt:2,links:10,hasTitle:false,hasDescription:false,hasViewport:true,horizontalOverflow:true,viewportWidth:1440};
 for(const [id,t] of [['report1',now-1000],['expired',now-86401000]]){
  await jobs.createCurrentTab({owner,id,url,connectionId:'a'.repeat(32),now:t});
  await jobs.completeCurrentTab(owner,id,{revision:0,url,evidence,shareApproved:true},t+1);
 }
 const dashboard=await f.send('','GET',{cookie});assert.equal(dashboard.status,200);
 const page=await dashboard.text();assert.match(page,/Recent inspection reports/);assert.match(page,/report1/);assert.doesNotMatch(page,/id=expired/);
 for(const [format,type] of [['print','text/html'],['html','text/html'],['csv','text/csv'],['json','application/json'],['markdown','text/markdown']]){
  const path='/report?id=report1&format='+format;
  assert.equal((await f.send(path)).status,401);
  assert.equal((await f.send(path,'GET',{cookie:foreign})).status,404);
  const res=await f.send(path,'GET',{cookie});assert.equal(res.status,200);
  assert.ok(res.headers.get('content-type').startsWith(type));
  assert.equal(res.headers.get('cache-control'),'no-store');
  if(format==='print')assert.equal(res.headers.get('content-disposition'),null);else assert.match(res.headers.get('content-disposition'),/attachment/);
  const body=await res.text();assert.ok(body.includes('example.com'));
  assert.equal(body.includes(session.token),false);
 }
 assert.equal((await f.send('/report?id=expired&format=csv','GET',{cookie})).status,404);
});

test('hardened Google and GitHub login resumes local authorization and logout revokes token',async()=>{
 for(const name of ['google','github']){
  const f=fixture();f.env.BROWSER_SESSION_SECURITY_ENABLED='true';
  const resume='/oauth/micirql/authorize?client_id=client&state=sample';
  const sealed=await sealContinuation(resume,f.env.BROWSER_SESSION_SECRET,Date.now());
  const start=await f.send('/'+name+'/start','POST',{origin,cookie:'__Host-micirql-resume='+sealed});
  assert.equal(start.status,303);
  const state=new URL(start.headers.get('location')).searchParams.get('state');
  const binding=start.headers.getSetCookie().find(s=>s.startsWith('__Host-micirql-login=')).split(';')[0];
  const result=await f.send((name==='google'?'/callback':'/github/callback')+'?code=example&state='+state,'GET',{cookie:binding});
  assert.equal(result.status,303);assert.equal(result.headers.get('location'),resume);
  const session=result.headers.getSetCookie().find(s=>s.startsWith('__Host-micirql-session=')).split(';')[0];
  assert.match(await (await f.send('','GET',{cookie:session})).text(),/You are signed in/);
  assert.equal((await f.send('/logout','POST',{origin,cookie:session})).status,303);
  assert.equal((await f.send('/device/issue','POST',{origin,cookie:session})).status,401);
 }
});

test('authenticated customer sees read-only usage panel and billing remains unavailable',async()=>{
 const f=fixture();f.env.BROWSER_USAGE_ENABLED='true';
 const auth=createBrowserAuth({sessionSecret:f.env.BROWSER_SESSION_SECRET}),owner='accountA';
 const session=await auth.issueSession(owner),cookie='__Host-micirql-session='+session.token;
 const res=await f.send('','GET',{cookie});assert.equal(res.status,200);
 const html=await res.text();assert.match(html,/Accepted reports/);assert.match(html,/0 \/ 5/);assert.match(html,/Billing is not connected/);assert.match(html,/report-allowance/);assert.doesNotMatch(html,/<script/);
 assert.equal(html.includes(session.token),false);assert.equal(res.headers.get('cache-control'),'no-store');
 const anonymous=await (await f.send('')).text();assert.doesNotMatch(anonymous,/report-allowance/);
 const disabled=await f.send('/checkout','POST',{origin,cookie});assert.equal(disabled.status,404);
 // A failed usage lookup must not hide pairing, reports or sign-out.
 const account=f.env.BROWSER_ACCOUNTS.get(owner),original=account.fetch.bind(account);
 account.fetch=req=>new URL(req.url).pathname==='/api/browser/usage/get'?Promise.resolve(new Response(null,{status:503})):original(req);
 const degraded=await f.send('','GET',{cookie});assert.equal(degraded.status,200);
 const fallback=await degraded.text();assert.match(fallback,/temporarily unavailable/);assert.match(fallback,/Paired devices/);assert.match(fallback,/Sign out/);
});

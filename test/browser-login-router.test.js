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
 const send=(path,method='GET',headers={},body)=>routeBrowserLogin(new Request(origin+base+path,{method,headers,body}),env,{fetcher});
 return {env,send,requests:()=>requests};
}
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

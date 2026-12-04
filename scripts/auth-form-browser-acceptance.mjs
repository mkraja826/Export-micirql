// Real Chromium form submissions into actual route handlers, with fixture
// account storage and no provider network or real credentials.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {routeBrowserLogin} from '../src/browser-login-router.js';
import {routeMcpOAuth} from '../src/browser-mcp-oauth.js';
import {createBrowserAuth} from '../src/browser-auth.js';
import {BrowserAccountStorage} from '../src/browser-account-storage.js';
const origin='https://tools.micirql.com',callback='https://client.example/callback';
const env={BROWSER_ACCOUNTS_ENABLED:'true',BROWSER_MCP_ENABLED:'true',BROWSER_MCP_OAUTH_ENABLED:'true',BROWSER_SESSION_SECRET:'a1'.repeat(32),GITHUB_CLIENT_ID:'fixture-client',GITHUB_CLIENT_SECRET:'fixture-secret-not-real',GOOGLE_CLIENT_ID:'fixture.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'fixture-secret-not-real',BROWSER_MCP_CLIENTS:JSON.stringify({client:[callback]})};
const objects=new Map();
env.BROWSER_ACCOUNTS={idFromName:n=>n,get(n){
 if(!objects.has(n)){
  let records=new Map(),tail=Promise.resolve();
  const storage={setAlarm:async()=>{},transaction(fn){const run=tail.then(async()=>{const copy=structuredClone(records);const result=await fn({get:async k=>copy.get(k),put:async(k,v)=>copy.set(k,v),delete:async k=>copy.delete(k),list:async({prefix,limit=10000})=>new Map([...copy].filter(([k])=>k.startsWith(prefix)).slice(0,limit))});records=copy;return result;});tail=run.catch(()=>{});return run;}};
  objects.set(n,new BrowserAccountStorage({storage},env));
 }
 return objects.get(n);
}};
const {token}=await createBrowserAuth({sessionSecret:env.BROWSER_SESSION_SECRET}).issueSession('fixtureOwner');
const params=new URLSearchParams({client_id:'client',redirect_uri:callback,resource:origin+'/mcp/browser',state:'fixture-private-state',code_challenge:'a'.repeat(43),scope:'browser:read',response_type:'code',code_challenge_method:'S256'});
const browser=await chromium.launch({headless:true});
try{
 const context=await browser.newContext();
 const submissions=[];
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url()),browserHeaders=await request.allHeaders();
  assert.equal(url.origin,origin,'Unexpected external network request');
  const actual=new Request(request.url(),{method:request.method(),headers:browserHeaders,...(request.method()==='POST'?{body:request.postData()||''}:{})});
  const result=await (url.pathname.startsWith('/oauth/')?routeMcpOAuth(actual,env):routeBrowserLogin(actual,env));
  if(request.method()==='POST'){
   submissions.push({path:url.pathname,status:result.status,origin:browserHeaders.origin,referer:browserHeaders.referer});
   // Stop at the provider/client redirect; no external OAuth call is made.
   return route.fulfill({status:200,contentType:'text/html',body:'<h1>Fixture submission observed</h1>'});
  }
  await route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:await result.text()});
 });
 const page=await context.newPage();
 await page.goto(origin+'/api/browser/login');
 await page.getByRole('button',{name:'Continue with GitHub',exact:true}).click();
 await page.getByRole('heading',{name:'Fixture submission observed'}).waitFor();
 await context.addCookies([{name:'__Host-micirql-session',value:token,url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 await page.goto(origin+'/oauth/micirql/authorize?'+params);
 await page.getByRole('button',{name:'Allow connection',exact:true}).click();
 await page.getByRole('heading',{name:'Fixture submission observed'}).waitFor();
 assert.equal(submissions.length,2);
 for(const submission of submissions){assert.equal(submission.status,303,submission.path);assert.equal(submission.origin,origin);assert.equal(submission.referer,origin+'/');}
 for(const badOrigin of [undefined,'null','https://other.example']){
  const login=await routeBrowserLogin(new Request(origin+'/api/browser/login/github/start',{method:'POST',headers:badOrigin===undefined?{}:{Origin:badOrigin}}),env);
  assert.equal(login.status,404);
  const consent=await routeMcpOAuth(new Request(origin+'/oauth/micirql/authorize',{method:'POST',headers:{...(badOrigin===undefined?{}:{Origin:badOrigin}),'Content-Type':'application/x-www-form-urlencoded'},body:params}),env);
  assert.equal(consent.status,400);
 }
 console.log('Chromium auth forms passed: actual same-origin POST accepted for login and MCP consent; Referer excludes path/query; missing, null and foreign Origins rejected. Fixture storage only, no provider calls.');
}finally{await browser.close();}

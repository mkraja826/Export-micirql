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
 context.setDefaultTimeout(8000);
 const submissions=[],destinations=[];
 const page=await context.newPage(),cdp=await context.newCDPSession(page);
 let interceptionFailure;
 // CDP interception covers redirected requests too; Playwright routes alone
 // do not reliably intercept subsequent URLs in a redirect chain.
 await cdp.send('Fetch.enable',{patterns:[{urlPattern:'*',requestStage:'Request'}]});
 cdp.on('Fetch.requestPaused',async event=>{
  try{
   const request=event.request,url=new URL(request.url),browserHeaders=request.headers;
   if(url.origin!==origin){
    assert.ok(['https://github.com','https://accounts.google.com',new URL(callback).origin].includes(url.origin),'Unexpected external request: '+url.origin);
    assert.equal(request.method,'GET');destinations.push({origin:url.origin,path:url.pathname});
    await cdp.send('Fetch.fulfillRequest',{requestId:event.requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'text/html'}],body:Buffer.from('<h1>Fixture redirect destination</h1>').toString('base64')});return;
   }
   const actual=new Request(request.url,{method:request.method,headers:browserHeaders,...(request.method==='POST'?{body:request.postData||''}:{})});
   const result=await (url.pathname.startsWith('/oauth/')?routeMcpOAuth(actual,env):routeBrowserLogin(actual,env));
   if(request.method==='POST')submissions.push({path:url.pathname,status:result.status,origin:actual.headers.get('origin'),referer:actual.headers.get('referer')});
   const responseHeaders=[...result.headers].filter(([name])=>name!=='set-cookie').map(([name,value])=>({name,value}));
   for(const value of result.headers.getSetCookie())responseHeaders.push({name:'set-cookie',value});
   await cdp.send('Fetch.fulfillRequest',{requestId:event.requestId,responseCode:result.status,responseHeaders,body:Buffer.from(await result.text()).toString('base64')});
  }catch(error){interceptionFailure=error;await cdp.send('Fetch.failRequest',{requestId:event.requestId,errorReason:'BlockedByClient'}).catch(()=>{});}
 });
 for(const provider of ['GitHub','Google']){
  await page.goto(origin+'/api/browser/login');
  await page.getByRole('button',{name:'Continue with '+provider,exact:true}).click();
  await page.getByRole('heading',{name:'Fixture redirect destination'}).waitFor();
 }
 await context.addCookies([{name:'__Host-micirql-session',value:token,url:origin,httpOnly:true,secure:true,sameSite:'Lax'}]);
 for(const decision of ['Allow connection','Deny']){
  await page.goto(origin+'/oauth/micirql/authorize?'+params);
  await page.getByRole('button',{name:decision,exact:true}).click();
  await page.getByRole('heading',{name:'Fixture redirect destination'}).waitFor();
 }
 if(interceptionFailure)throw interceptionFailure;
 assert.equal(submissions.length,4);
 assert.deepEqual(destinations,[{origin:'https://github.com',path:'/login/oauth/authorize'},{origin:'https://accounts.google.com',path:'/o/oauth2/v2/auth'},{origin:new URL(callback).origin,path:'/callback'},{origin:new URL(callback).origin,path:'/callback'}]);
 for(const submission of submissions){assert.equal(submission.status,303,submission.path);assert.equal(submission.origin,origin);assert.equal(submission.referer,origin+'/');}
 for(const badOrigin of [undefined,'null','https://other.example']){
  const login=await routeBrowserLogin(new Request(origin+'/api/browser/login/github/start',{method:'POST',headers:badOrigin===undefined?{}:{Origin:badOrigin}}),env);
  assert.equal(login.status,404);
  const consent=await routeMcpOAuth(new Request(origin+'/oauth/micirql/authorize',{method:'POST',headers:{...(badOrigin===undefined?{}:{Origin:badOrigin}),'Content-Type':'application/x-www-form-urlencoded'},body:params}),env);
  assert.equal(consent.status,400);
 }
 console.log('Chromium auth forms passed: actual same-origin POST and cross-origin 303 navigation accepted for login and MCP consent; Referer excludes path/query; missing, null and foreign Origins rejected. Fixture storage only, no provider calls.');
}finally{await browser.close();}

import {browserOrigin} from './browser-environment.js';
import {betaAllows} from './browser-beta-admission.js';
import {authenticateBrowserRequest} from './browser-session-security.js';
import {requireKnownOwner,publicGuard} from './browser-infrastructure-guard.js';
import {createBrowserAuth} from './browser-auth.js';
import {readJsonLimited,PayloadTooLargeError} from './request-limits.js';
const json=(body,status)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const routes=new Set(['pair/list','pair/issue','pair/redeem','pair/revoke','job/create','job/get','job/cancel','job/claim','job/update','device/status','current-tab/pending','current-tab/complete']);
export async function routeBrowserAccount(request,env){
 if(env.BROWSER_ACCOUNTS_ENABLED!=='true')return json({error:'BROWSER_ACCOUNTS_DISABLED'},404);
 if(!env.BROWSER_ACCOUNTS||!/^[a-f0-9]{64}$/.test(env.BROWSER_SESSION_SECRET||''))return json({error:'ACCOUNT_SERVICE_UNAVAILABLE'},503);
 const url=new URL(request.url);
 if(env.BROWSER_ENVIRONMENT==='staging'&&url.origin!==browserOrigin(env))return json({error:'NOT_FOUND'},404);
 if(!url.pathname.startsWith('/api/browser/')||!routes.has(url.pathname.slice('/api/browser/'.length))||url.search)return json({error:'NOT_FOUND'},404);
 if(request.method!=='POST')return json({error:'METHOD_NOT_ALLOWED'},405);
 if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')return json({error:'INVALID_CONTENT_TYPE'},415);
 try{
  const limited=await publicGuard(env,'account');if(limited)return limited;
  const identity=await authenticateBrowserRequest(env,request);
  if(!identity||!betaAllows(env,identity.owner))return json({error:'UNAUTHORIZED'},401);
  if(identity.kind!=='session')await requireKnownOwner(env,identity.owner);
  const body=await readJsonLimited(request,16384);
  if(!body||typeof body!=='object'||Array.isArray(body))return json({error:'INVALID_REQUEST'},400);
  // Credentials are reverified inside the object. Client-controlled owner fields
  // are never used to select the namespace or to authorize operations.
  const headers=new Headers({'content-type':'application/json'});
  for(const name of ['authorization','x-micirql-account','x-micirql-device']){
   const value=request.headers.get(name);if(value)headers.set(name,value);
  }
  const object=env.BROWSER_ACCOUNTS.get(env.BROWSER_ACCOUNTS.idFromName(identity.owner));
  return await object.fetch(new Request('https://account.internal'+url.pathname,{method:'POST',headers,body:JSON.stringify(body)}));
 }catch(error){return json({error:error instanceof PayloadTooLargeError?'TOO_LARGE':'REQUEST_REJECTED'},error instanceof PayloadTooLargeError?413:400);}
}

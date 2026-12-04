import {formNavigationHeaders} from './browser-form-policy.js';
import {browserOrigin,browserResource} from './browser-environment.js';
import {requireBetaOwner} from './browser-beta-admission.js';
import {authenticateBrowserRequest,securityEnabled,sessionCall,sealContinuation} from './browser-session-security.js';
import {requireKnownOwner,publicGuard} from './browser-infrastructure-guard.js';
import {registrationPolicy,loadRegisteredClients} from './browser-mcp-client-registry.js';
import {readJsonLimited} from './request-limits.js';
import {createBrowserAuth} from './browser-auth.js';
import {readLoginCookie} from './browser-login-router.js';
import {MCP_RESOURCE,MCP_SCOPES} from './browser-mcp-grants.js';
const base='/oauth/micirql';
export const MCP_METADATA_PATH='/.well-known/oauth-protected-resource/mcp/browser';
export const MCP_AUTH_METADATA_PATH='/.well-known/oauth-authorization-server';
// Keep form navigation Origin available for the strict same-origin POST check,
// while excluding callback paths, authorization codes and query parameters.
const safe={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"};
const json=(data,status=200)=>Response.json(data,{status,headers:safe});
const html=(body,status=200,formDestinations=[])=>new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MiCirql authorization</title><main>'+body+'</main></html>',{status,headers:{...formNavigationHeaders(safe,formDestinations),'Content-Type':'text/html; charset=utf-8'}});
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
export function configuredMcpClients(env){
 const raw=JSON.parse(env.BROWSER_MCP_CLIENTS||'{}');
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length>30)throw Error('Invalid client registry');
 return new Map(Object.entries(raw).map(([client,redirects])=>{
  if(!id(client)||!Array.isArray(redirects)||redirects.length<1||redirects.length>10||redirects.some(r=>{try{const u=new URL(r);return typeof r!=='string'||r.length>2048||u.protocol!=='https:'||!!u.username||!!u.password||!!u.hash||u.href!==r;}catch{return true;}}))throw Error('Invalid client registration');
  return [client,redirects];
 }));
}
function one(params,key){const v=params.getAll(key);if(v.length!==1||!v[0])throw Error('Invalid parameter');return v[0];}
function authorization(params,clients,expectedResource){
 const clientId=one(params,'client_id'),redirectUri=one(params,'redirect_uri'),resource=one(params,'resource'),state=one(params,'state'),codeChallenge=one(params,'code_challenge'),scopes=one(params,'scope').split(' ');
 if(!clients.get(clientId)?.includes(redirectUri)||resource!==expectedResource||state.length>512||! /^[A-Za-z0-9_-]{43}$/.test(codeChallenge)||one(params,'response_type')!=='code'||one(params,'code_challenge_method')!=='S256'||!scopes.includes('browser:read')||new Set(scopes).size!==scopes.length||scopes.some(s=>!MCP_SCOPES.includes(s)))throw Error('Invalid authorization');
 return {clientId,redirectUri,resource,state,codeChallenge,scopes};
}
async function form(request){
 if(request.headers.get('content-type')?.split(';')[0]!=='application/x-www-form-urlencoded')throw Error('Invalid content type');
 const reader=request.body?.getReader();if(!reader)throw Error('Missing body');
 let size=0;const chunks=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();throw Error('Body too large');}chunks.push(value);}}finally{reader.releaseLock();}
 const all=new Uint8Array(size);let offset=0;for(const chunk of chunks){all.set(chunk,offset);offset+=chunk.byteLength;}
 return new URLSearchParams(new TextDecoder('utf-8',{fatal:true}).decode(all));
}
async function account(env,owner,action,body,token){
 requireBetaOwner(env,owner);
 if(!token)await requireKnownOwner(env,owner);
 const stub=env.BROWSER_ACCOUNTS.get(env.BROWSER_ACCOUNTS.idFromName(owner));
 const headers={'Content-Type':'application/json'};if(token)headers.Authorization='Bearer '+token;
 const res=await stub.fetch(new Request('https://account.internal/mcp-grant/'+action,{method:'POST',headers,body:JSON.stringify({owner,...body})}));
 if(!res.ok)throw Error('Grant rejected');return res.json();
}
export async function routeMcpOAuth(request,env){
 const origin=browserOrigin(env),resource=browserResource(env),url=new URL(request.url);
 if(url.origin!==origin||env.BROWSER_ACCOUNTS_ENABLED!=='true'||env.BROWSER_MCP_ENABLED!=='true'||env.BROWSER_MCP_OAUTH_ENABLED!=='true')return json({error:'not_found'},404);
 const limited=await publicGuard(env,'oauth');if(limited)return limited;
 try{
  const dcr=env.BROWSER_MCP_DCR_ENABLED==='true'&&registrationPolicy(env).size>0;
  if(!env.BROWSER_ACCOUNTS||! /^[a-f0-9]{64}$/.test(env.BROWSER_SESSION_SECRET||''))return json({error:'temporarily_unavailable'},503);
  const clients=new Map([...await loadRegisteredClients(env),...configuredMcpClients(env)]);
  if(!clients.size&&!dcr)return json({error:'temporarily_unavailable'},503);
  if(url.pathname===base+'/register'&&request.method==='POST'&&!url.search){
   if(!dcr)return json({error:'not_found'},404);
   if(request.headers.get('content-type')?.split(';')[0]!=='application/json')return json({error:'invalid_client_metadata'},400);
   const body=await readJsonLimited(request,8192);
   const stub=env.BROWSER_ACCOUNTS.get(env.BROWSER_ACCOUNTS.idFromName('mcp:client-registry'));
   const res=await stub.fetch(new Request('https://account.internal/mcp-registration/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}));
   return json(await res.json(),res.status);
  }
  if(request.method==='GET'&&!url.search&&url.pathname===MCP_METADATA_PATH)return json({resource,authorization_servers:[origin],scopes_supported:MCP_SCOPES,bearer_methods_supported:['header']});
  if(request.method==='GET'&&!url.search&&url.pathname===MCP_AUTH_METADATA_PATH)return json({issuer:origin,authorization_response_iss_parameter_supported:true,authorization_endpoint:origin+base+'/authorize',token_endpoint:origin+base+'/token',...(dcr?{registration_endpoint:origin+base+'/register'}:{}),response_types_supported:['code'],grant_types_supported:['authorization_code','refresh_token'],token_endpoint_auth_methods_supported:['none'],code_challenge_methods_supported:['S256'],scopes_supported:MCP_SCOPES});
  if(url.pathname===base+'/authorize'){
   if(!['GET','POST'].includes(request.method))return json({error:'invalid_request'},405);
   if(request.method==='POST'&&(request.headers.get('origin')!==origin||url.search))return json({error:'invalid_request'},400);
   const params=request.method==='GET'?url.searchParams:await form(request),grant=authorization(params,clients,resource);
   const session=readLoginCookie(request,'__Host-micirql-session');
   const auth=createBrowserAuth({sessionSecret:env.BROWSER_SESSION_SECRET});
   const identity=session?await authenticateBrowserRequest(env,new Request(origin,{headers:{Authorization:'Bearer '+session}})):null;
   if(identity?.kind!=='session'&&securityEnabled(env)&&request.method==='GET'){
    const canonical=new URLSearchParams({client_id:grant.clientId,redirect_uri:grant.redirectUri,resource:grant.resource,state:grant.state,code_challenge:grant.codeChallenge,scope:grant.scopes.join(' '),response_type:'code',code_challenge_method:'S256'});
    const resume=await sealContinuation(base+'/authorize?'+canonical,env.BROWSER_SESSION_SECRET,Date.now());
    return new Response(null,{status:303,headers:{...safe,Location:'/api/browser/login','Set-Cookie':'__Host-micirql-resume='+resume+'; Path=/; Max-Age=600; Secure; HttpOnly; SameSite=Lax'}});
   }
   if(identity?.kind!=='session')return html('<h1>Sign in required</h1><p><a href="/api/browser/login">Sign in to MiCirql</a>, then restart the connection from your AI client.</p>',401);
   if(request.method==='GET'){
    const consent=securityEnabled(env)?await sessionCall(env,identity.owner,session,'consent/create',{grant}):null;
    const fields=['client_id','redirect_uri','resource','state','code_challenge','scope','response_type','code_challenge_method'].map(k=>'<input type="hidden" name="'+k+'" value="'+esc(params.get(k))+'">').join('');
    return html('<h1>Connect an AI assistant</h1><p>Client: '+esc(grant.clientId)+'</p><p>Permissions: '+esc(grant.scopes.join(', '))+'</p><p>Callback: '+esc(grant.redirectUri)+'</p><p>'+esc(env.BROWSER_CURRENT_TAB_ENABLED==='true'&&grant.scopes.includes('browser:report')?'This connection may retrieve structural measurements explicitly shared with it. Inspection requires separate approval in the browser extension; no automatic navigation, raw page content or screenshots are shared.':'Website evidence sharing is not enabled for this connection.')+'</p><p>Remote automatic browser execution is disabled.</p><form method="post" action="'+base+'/authorize">'+fields+(consent?'<input type="hidden" name="consent_challenge" value="'+esc(consent.challenge)+'">':'')+'<button name="decision" value="allow">Allow connection</button><button name="decision" value="deny">Deny</button></form>',200,[grant.redirectUri]);
   }
   const decision=one(params,'decision'),destination=new URL(grant.redirectUri);
   destination.searchParams.set('state',grant.state);destination.searchParams.set('iss',origin);
   if(!['allow','deny'].includes(decision))throw Error('Invalid consent');
   const hardened=securityEnabled(env),challenge=hardened?one(params,'consent_challenge'):undefined;
   if(decision==='deny'){
    if(hardened&&!(await sessionCall(env,identity.owner,session,'consent/consume',{grant,challenge})).consumed)throw Error('Consent unavailable');
    destination.searchParams.set('error','access_denied');
   }else if(decision==='allow'){
    const {code}=await account(env,identity.owner,'issue',{grant,...(hardened?{challenge}:{})},session);destination.searchParams.set('code',code);
   }else throw Error('Invalid consent');
   return new Response(null,{status:303,headers:{...safe,Location:destination.href}});
  }
  if(url.pathname===base+'/token'&&request.method==='POST'&&!url.search){
   if(request.headers.has('authorization'))return json({error:'invalid_client'},400);
   const p=await form(request);
   if(one(p,'grant_type')==='refresh_token'){
    const refreshToken=one(p,'refresh_token'),parts=refreshToken.split('.');
    if(parts.length!==4||parts[0]!=='r1'||!id(parts[1])||!/^[a-f0-9]{32}$/.test(parts[2])||!/^[a-f0-9]{64}$/.test(parts[3]))throw Error('Invalid refresh');
    if(p.has('scope'))throw Error('Scope changes require new consent');
    return json(await account(env,parts[1],'refresh',{refresh:{refreshToken,clientId:one(p,'client_id'),resource:one(p,'resource')}}));
   }
   if(one(p,'grant_type')!=='authorization_code')return json({error:'unsupported_grant_type'},400);
   const code=one(p,'code'),parts=code.split('.');
   if(parts.length!==3||parts[0]!=='c1'||!id(parts[1])||! /^[a-f0-9]{64}$/.test(parts[2]))throw Error('Invalid code');
   return json(await account(env,parts[1],'redeem',{exchange:{code,clientId:one(p,'client_id'),redirectUri:one(p,'redirect_uri'),resource:one(p,'resource'),verifier:one(p,'code_verifier')}}));
  }
  return json({error:'not_found'},404);
 }catch{return json({error:url.pathname===base+'/token'?'invalid_grant':'invalid_request'},400);}
}

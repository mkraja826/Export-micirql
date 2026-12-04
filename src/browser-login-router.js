import {formNavigationHeaders} from './browser-form-policy.js';
import {renderSubscriptionPanel,subscriptionUnavailable} from './browser-subscription-panel.js';
import {browserOrigin} from './browser-environment.js';
import {betaAllows} from './browser-beta-admission.js';
import {authenticateBrowserRequest,securityEnabled,sessionCall,openContinuation} from './browser-session-security.js';
import {registryCall,publicGuard} from './browser-infrastructure-guard.js';
import {buildCurrentTabReport,renderCurrentTabMarkdown} from './browser-professional-report.js';
import {renderCurrentTabHtml,renderCurrentTabCsv} from './browser-report-exports.js';
import {createGoogleLogin} from './browser-google-login.js';
import {createGithubLogin,GithubLoginError} from './browser-github-login.js';
import {createBrowserAuth} from './browser-auth.js';
const base='/api/browser/login';
const bindingCookie='__Host-micirql-login',sessionCookie='__Host-micirql-session';
const valid=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{43}$/.test(v);
const random=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
// Origin-only referrers preserve the browser's Origin on form POST navigation.
// no-referrer makes those navigations send Origin:null, failing strict CSRF checks.
// Paths, OAuth codes and query parameters remain excluded from Referer.
const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"};
const cookie=(name,value,age)=>name+'='+value+'; Path=/; Max-Age='+age+'; Secure; HttpOnly; SameSite=Lax';
export function readLoginCookie(request,name){
 const matches=(request.headers.get('cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(name+'='));
 return matches.length===1?matches[0].slice(name.length+1):null;
}
function html(body,status=200,formDestinations=[]){return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MiCirql account</title><style>body{font:16px system-ui;background:#101827;color:#eef4ff;margin:0}main{max-width:680px;margin:4vh auto;padding:24px;box-sizing:border-box}.usage-panel{margin:24px 0;padding:20px;border:1px solid #63718a;border-radius:12px;background:#19263b}.usage-panel h2{margin-top:0}.usage-kicker{color:#a8c5ff;margin-bottom:4px}.usage-panel h3{margin:8px 0;font-size:24px}.usage-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:20px 0}.usage-metric{padding:12px;border:1px solid #63718a;border-radius:8px;overflow-wrap:anywhere}.usage-metric span{display:block;font-size:14px;color:#c1cce0}.usage-metric strong{display:block;margin-top:6px;font-size:20px}.usage-panel progress{display:block;width:100%;height:16px;margin:10px 0;accent-color:#a8c5ff}.usage-note{font-size:14px;color:#c1cce0}@media(max-width:360px){main{padding:14px}.usage-panel{padding:14px}.usage-grid{grid-template-columns:1fr}}button{display:block;width:100%;padding:14px;margin:12px 0;border:1px solid #63718a;border-radius:10px;background:#19263b;color:white;font:inherit;cursor:pointer}a{color:#a8c5ff}input{box-sizing:border-box;width:100%;padding:10px;margin:8px 0;background:#19263b;color:white;border:1px solid #63718a;border-radius:6px}code{overflow-wrap:anywhere}li{margin-bottom:16px}</style><main>'+body+'</main></html>',{status,headers:{...formNavigationHeaders(headers,formDestinations),'Content-Type':'text/html; charset=utf-8'}});}
function redirect(location,cookies=[]){const h=new Headers({...headers,Location:location});for(const c of cookies)h.append('Set-Cookie',c);return new Response(null,{status:303,headers:h});}
function provider(env,name,fetcher){
 const origin=browserOrigin(env);
 if(name==='google')return createGoogleLogin({clientId:env.GOOGLE_CLIENT_ID,clientSecret:env.GOOGLE_CLIENT_SECRET,redirectUri:origin+base+'/callback',fetcher});
 if(name==='github')return createGithubLogin({clientId:env.GITHUB_CLIENT_ID,clientSecret:env.GITHUB_CLIENT_SECRET,redirectUri:origin+base+'/github/callback',fetcher});
 throw Error('Unsupported provider');
}
async function stateCall(env,state,action,body){
 if(!valid(state))throw Error('Invalid state');
 const stub=env.BROWSER_ACCOUNTS.get(env.BROWSER_ACCOUNTS.idFromName('oauth:'+state));
 const response=await stub.fetch(new Request('https://account.internal/oauth/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}));
 if(!response.ok)throw Error('Login state unavailable');
 return response.json();
}
async function accountCall(env,identity,token,action,body={}){
 const object=env.BROWSER_ACCOUNTS.get(env.BROWSER_ACCOUNTS.idFromName(identity.owner));
 const response=await object.fetch(new Request('https://account.internal/api/browser/pair/'+action,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)}));
 if(!response.ok)throw Error('Account operation unavailable');
 return response.json();
}
const escapeHtml=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function connectionCall(env,identity,token,action,body={}){
 const object=env.BROWSER_ACCOUNTS.get(env.BROWSER_ACCOUNTS.idFromName(identity.owner));
 const res=await object.fetch(new Request('https://account.internal/mcp-grant/'+action,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({owner:identity.owner,...body})}));
 if(!res.ok)throw Error('Connection operation unavailable');return res.json();
}
async function connectionPanel(env,identity,token){
 if(env.BROWSER_MCP_ENABLED!=='true'||env.BROWSER_MCP_OAUTH_ENABLED!=='true')return '<h2>AI connections</h2><p>Not enabled yet.</p>';
 const {connections}=await connectionCall(env,identity,token,'list');
 const rows=connections.map(c=>'<li><strong>'+escapeHtml(c.clientId)+'</strong><p>'+escapeHtml(c.scopes.join(', '))+'</p><p>Connection expires '+escapeHtml(new Date(c.expiresAt).toISOString())+'</p><form method="post" action="'+base+'/connection/revoke"><input type="hidden" name="connectionId" value="'+escapeHtml(c.id)+'"><button>Revoke AI connection</button></form></li>').join('');
 return '<h2>AI connections ('+connections.length+'/20)</h2><ul>'+(rows||'<li>No active AI connections.</li>')+'</ul>';
}
async function reportCall(env,identity,token,action,body={}){
 const object=env.BROWSER_ACCOUNTS.get(env.BROWSER_ACCOUNTS.idFromName(identity.owner));
 const res=await object.fetch(new Request('https://account.internal/api/browser/report/'+action,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)}));
 if(!res.ok)throw Error('Report operation unavailable');return res.json();
}
async function reportPanel(env,identity,token){
 if(env.BROWSER_CURRENT_TAB_ENABLED!=='true')return '<h2>Inspection reports</h2><p>Not enabled yet.</p>';
 const {reports}=await reportCall(env,identity,token,'list');
 const rows=reports.map(r=>{
  const link=base+'/report?id='+encodeURIComponent(r.id)+'&amp;format=';
  return '<li><p>'+escapeHtml(r.url)+'</p><p>'+escapeHtml(new Date(r.recordedAt).toISOString())+'</p><a href="'+link+'print">View / Print PDF</a> | <a href="'+link+'html">HTML</a> | <a href="'+link+'csv">CSV</a> | <a href="'+link+'json">JSON</a> | <a href="'+link+'markdown">Markdown</a></li>';
 }).join('');
 return '<h2>Recent inspection reports</h2><p>Up to 30 completed reports within the 24-hour access window. Save a local copy for your records.</p><ul>'+(rows||'<li>No reports available.</li>')+'</ul>';
}
async function usagePanel(env,identity,token){
 if(env.BROWSER_USAGE_ENABLED!=='true')return '<h2>Subscription and usage</h2><p>Not available yet.</p>';
 try{
  const object=env.BROWSER_ACCOUNTS.get(env.BROWSER_ACCOUNTS.idFromName(identity.owner));
  const res=await object.fetch(new Request('https://account.internal/api/browser/usage/get',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:'{}'}));
  if(!res.ok)return subscriptionUnavailable();
  return renderSubscriptionPanel(await res.json());
 }catch{return subscriptionUnavailable();}
}
async function dashboard(env,identity,token,invitation){
 const {devices}=await accountCall(env,identity,token,'list');
 const connections=await connectionPanel(env,identity,token);
 const reports=await reportPanel(env,identity,token);
 const usage=await usagePanel(env,identity,token);
 const rows=devices.map(d=>'<li><code>'+escapeHtml(d.deviceId)+'</code><p>Credential expires '+escapeHtml(new Date(d.expiresAt).toISOString())+'</p><form method="post" action="'+base+'/device/revoke"><input type="hidden" name="deviceId" value="'+escapeHtml(d.deviceId)+'"><button>Revoke device</button></form></li>').join('');
 const invite=invitation?'<p>Copy your account ID and one-time code into the MiCirql extension. The code expires in five minutes. Do not share it.</p><label>Account ID <input readonly value="'+escapeHtml(identity.owner)+'"></label><label>Pairing code <input readonly value="'+escapeHtml(invitation.code)+'"></label>':'';
 return html('<h1>MiCirql account</h1><p>You are signed in.</p><h2>Paired devices ('+devices.length+'/5)</h2><ul>'+(rows||'<li>No active device credentials.</li>')+'</ul><form method="post" action="'+base+'/device/issue"><button>Generate pairing code</button></form>'+invite+connections+reports+usage+'<form method="post" action="'+base+'/logout"><button>Sign out</button></form>');
}
export async function routeBrowserLogin(request,env,{fetcher=fetch,onFailure=event=>console.warn(JSON.stringify(event))}={}){
 const origin=browserOrigin(env),url=new URL(request.url);
 if(url.origin!==origin||env.BROWSER_ACCOUNTS_ENABLED!=='true')return html('<h1>Account login unavailable</h1>',404);
 if(!env.BROWSER_ACCOUNTS||!/^[a-f0-9]{64}$/.test(env.BROWSER_SESSION_SECRET||''))return html('<h1>Account service unavailable</h1>',503);
 const limited=await publicGuard(env,'login');if(limited)return limited;
 const auth=createBrowserAuth({sessionSecret:env.BROWSER_SESSION_SECRET,environment:env.BROWSER_ENVIRONMENT});
 let callbackPhase;
 try{
  if(url.pathname===base+'/report'&&request.method==='GET'){
   if(env.BROWSER_CURRENT_TAB_ENABLED!=='true')return html('<h1>Reports unavailable</h1>',404);
   const token=readLoginCookie(request,sessionCookie);
   const identity=token?await authenticateBrowserRequest(env,new Request(origin,{headers:{Authorization:'Bearer '+token}})):null;
   if(identity?.kind!=='session')return html('<h1>Sign in required</h1>',401);
   if(url.searchParams.getAll('id').length!==1||url.searchParams.getAll('format').length!==1||[...url.searchParams.keys()].some(k=>!['id','format'].includes(k)))return html('<h1>Invalid report request</h1>',400);
   const id=url.searchParams.get('id'),format=url.searchParams.get('format');
   if(!/^[A-Za-z0-9_-]{1,128}$/.test(id)||!['print','html','csv','json','markdown'].includes(format))return html('<h1>Invalid report request</h1>',400);
   const {report}=await reportCall(env,identity,token,'get',{id});
   if(!report)return html('<h1>Report not found or expired</h1>',404);
   const document=buildCurrentTabReport(report);
   const type={print:'text/html',html:'text/html',csv:'text/csv',json:'application/json',markdown:'text/markdown'}[format];
   const content=format==='print'||format==='html'?renderCurrentTabHtml(document):format==='csv'?renderCurrentTabCsv(document):format==='json'?JSON.stringify(document,null,2):renderCurrentTabMarkdown(document);
   const download=format==='print'?{}:{'Content-Disposition':'attachment; filename="micirql-inspection.'+(format==='markdown'?'md':format)+'"'};
   return new Response(content,{headers:{...headers,'Content-Type':type+'; charset=utf-8',...download}});
  }
  if(url.pathname===base&&request.method==='GET'&&!url.search){
   const token=readLoginCookie(request,sessionCookie);
   const identity=token?await authenticateBrowserRequest(env,new Request(origin,{headers:{Authorization:'Bearer '+token}})):null;
   if(identity?.kind==='session'){
    const resume=securityEnabled(env)?await openContinuation(readLoginCookie(request,'__Host-micirql-resume'),env.BROWSER_SESSION_SECRET,Date.now()):null;
    if(resume)return redirect(resume,[cookie('__Host-micirql-resume','',0)]);
    return dashboard(env,identity,token);
   }
   const configuredProviders=[];
   const buttons=['google','github'].map(name=>{try{provider(env,name,fetcher);configuredProviders.push(name);return '<form method="post" action="'+base+'/'+name+'/start"><button>Continue with '+(name==='google'?'Google':'GitHub')+'</button></form>';}catch{return '';}}).join('');
   return html('<h1>Welcome to MiCirql</h1><p>Sign in to your browser-powered website intelligence workspace.</p>'+(buttons||'<p>Sign-in providers are not configured.</p>'),200,configuredProviders.map(name=>name==='github'?'https://github.com':'https://accounts.google.com'));
  }
  if(url.pathname===base+'/logout'&&request.method==='POST'&&request.headers.get('origin')===origin&&!url.search){
   const token=readLoginCookie(request,sessionCookie);
   if(securityEnabled(env)&&token){
    const identity=await auth.authenticate(new Request(origin,{headers:{Authorization:'Bearer '+token}}));
    if(identity?.kind==='session')await sessionCall(env,identity.owner,token,'revoke');
   }
   return redirect(base,[cookie(sessionCookie,'',0),cookie(bindingCookie,'',0),cookie('__Host-micirql-resume','',0)]);
  }
  if([base+'/device/issue',base+'/device/revoke',base+'/connection/revoke'].includes(url.pathname)&&request.method==='POST'&&!url.search&&request.headers.get('origin')===origin){
   const token=readLoginCookie(request,sessionCookie);
   const identity=token?await authenticateBrowserRequest(env,new Request(origin,{headers:{Authorization:'Bearer '+token}})):null;
   if(identity?.kind!=='session')return html('<h1>Sign in required</h1>',401);
   if(url.pathname.endsWith('/issue'))return dashboard(env,identity,token,await accountCall(env,identity,token,'issue'));
   if(request.headers.get('content-type')?.split(';')[0]!=='application/x-www-form-urlencoded')throw Error('Invalid form');
   const reader=request.body?.getReader();if(!reader)throw Error('Missing form');
   let size=0;const chunks=[];
   try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1024){await reader.cancel();throw Error('Form too large');}chunks.push(value);}}finally{reader.releaseLock();}
   const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
   const params=new URLSearchParams(new TextDecoder().decode(bytes));
   if(url.pathname===base+'/connection/revoke'){
    if(env.BROWSER_MCP_ENABLED!=='true'||env.BROWSER_MCP_OAUTH_ENABLED!=='true'||params.getAll('connectionId').length!==1||!/^[a-f0-9]{32}$/.test(params.get('connectionId')))throw Error('Invalid connection');
    await connectionCall(env,identity,token,'revoke',{connectionId:params.get('connectionId')});return redirect(base);
   }
   if(params.getAll('deviceId').length!==1||!/^[A-Za-z0-9_-]{1,128}$/.test(params.get('deviceId')))throw Error('Invalid device');
   await accountCall(env,identity,token,'revoke',{deviceId:params.get('deviceId')});return redirect(base);
  }
  const start=/^\/api\/browser\/login\/(google|github)\/start$/.exec(url.pathname);
  if(start&&request.method==='POST'&&!url.search&&request.headers.get('origin')===origin){
   const login=provider(env,start[1],fetcher),attempt=await login.begin(),binding=random();
   const resume=securityEnabled(env)?await openContinuation(readLoginCookie(request,'__Host-micirql-resume'),env.BROWSER_SESSION_SECRET,Date.now()):null;
   await stateCall(env,attempt.state,'save',{attempt:{...attempt,...(resume?{resume}:{})},binding});
   return redirect(attempt.authorizationUrl,[cookie(bindingCookie,binding,300),cookie('__Host-micirql-resume','',0)]);
  }
  const name=url.pathname===base+'/callback'?'google':url.pathname===base+'/github/callback'?'github':null;
  if(name&&request.method==='GET'){
   callbackPhase='callback_validation';
   if(url.searchParams.has('error'))throw Error('Provider denied login');
   if(url.searchParams.getAll('state').length!==1||url.searchParams.getAll('code').length!==1)throw Error('Invalid callback');
   const state=url.searchParams.get('state'),code=url.searchParams.get('code'),binding=readLoginCookie(request,bindingCookie);
   if(!valid(state)||!valid(binding)||!code||code.length>4096)throw Error('Invalid callback');
   const login=provider(env,name,fetcher);
   callbackPhase='state_consumption';
   const attempt=await stateCall(env,state,'consume',{state,binding,provider:name});
   if(!attempt||attempt.provider!==name)throw Error('Login attempt unavailable');
   callbackPhase='provider_exchange';
   const identity=await login.exchange({code,attempt});
   if(!betaAllows(env,identity.owner))return html('<h1>Private beta access unavailable</h1><p>This verified account is not enrolled in the test cohort.</p>',403);
   callbackPhase='account_registration';
   await registryCall(env,'register',{owner:identity.owner});
   callbackPhase='session_issuance';
   const session=await auth.issueSession(identity.owner);
   callbackPhase='session_registration';
   if(securityEnabled(env))await sessionCall(env,identity.owner,session.token,'register');
   return redirect(securityEnabled(env)&&attempt.resume?attempt.resume:base,[cookie(bindingCookie,'',0),cookie(sessionCookie,session.token,900),cookie('__Host-micirql-resume','',0)]);
  }
  return html('<h1>Request not allowed</h1>',404);
 }catch(error){
  // Fixed vocabulary only: never log URLs, exceptions, codes, cookies,
  // identities, tokens or provider response bodies, even when upstream fails.
  if(callbackPhase)try{onFailure({event:'browser_login_failed',phase:callbackPhase,...(error instanceof GithubLoginError?{reason:error.reason}:{})});}catch{}
  return html('<h1>Sign-in could not be completed</h1><p><a href="'+base+'">Return to sign in</a></p>',400);
 }
}

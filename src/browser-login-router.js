import {createGoogleLogin} from './browser-google-login.js';
import {createGithubLogin} from './browser-github-login.js';
import {createBrowserAuth} from './browser-auth.js';
const origin='https://tools.micirql.com',base='/api/browser/login';
const bindingCookie='__Host-micirql-login',sessionCookie='__Host-micirql-session';
const valid=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{43}$/.test(v);
const random=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"};
const cookie=(name,value,age)=>name+'='+value+'; Path=/; Max-Age='+age+'; Secure; HttpOnly; SameSite=Lax';
export function readLoginCookie(request,name){
 const matches=(request.headers.get('cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(name+'='));
 return matches.length===1?matches[0].slice(name.length+1):null;
}
function html(body,status=200){return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MiCirql account</title><style>body{font:16px system-ui;background:#101827;color:#eef4ff;margin:0}main{max-width:420px;margin:10vh auto;padding:24px}button{display:block;width:100%;padding:14px;margin:12px 0;border:1px solid #63718a;border-radius:10px;background:#19263b;color:white;font:inherit;cursor:pointer}a{color:#a8c5ff}</style><main>'+body+'</main></html>',{status,headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});}
function redirect(location,cookies=[]){const h=new Headers({...headers,Location:location});for(const c of cookies)h.append('Set-Cookie',c);return new Response(null,{status:303,headers:h});}
function provider(env,name,fetcher){
 if(name==='google')return createGoogleLogin({clientId:env.GOOGLE_CLIENT_ID,clientSecret:env.GOOGLE_CLIENT_SECRET,redirectUri:origin+base+'/callback',fetcher});
 if(name==='github')return createGithubLogin({clientId:env.GITHUB_CLIENT_ID,clientSecret:env.GITHUB_CLIENT_SECRET,fetcher});
 throw Error('Unsupported provider');
}
async function stateCall(env,state,action,body){
 if(!valid(state))throw Error('Invalid state');
 const stub=env.BROWSER_ACCOUNTS.get(env.BROWSER_ACCOUNTS.idFromName('oauth:'+state));
 const response=await stub.fetch(new Request('https://account.internal/oauth/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}));
 if(!response.ok)throw Error('Login state unavailable');
 return response.json();
}
export async function routeBrowserLogin(request,env,{fetcher=fetch}={}){
 const url=new URL(request.url);
 if(url.origin!==origin||env.BROWSER_ACCOUNTS_ENABLED!=='true')return html('<h1>Account login unavailable</h1>',404);
 if(!env.BROWSER_ACCOUNTS||!/^[a-f0-9]{64}$/.test(env.BROWSER_SESSION_SECRET||''))return html('<h1>Account service unavailable</h1>',503);
 const auth=createBrowserAuth({sessionSecret:env.BROWSER_SESSION_SECRET});
 try{
  if(url.pathname===base&&request.method==='GET'&&!url.search){
   const token=readLoginCookie(request,sessionCookie);
   const identity=token?await auth.authenticate(new Request(origin,{headers:{Authorization:'Bearer '+token}})):null;
   if(identity?.kind==='session')return html('<h1>MiCirql account</h1><p>You are signed in.</p><p>Browser pairing will be available after onboarding is enabled.</p><form method="post" action="'+base+'/logout"><button>Sign out</button></form>');
   const buttons=['google','github'].map(name=>{try{provider(env,name,fetcher);return '<form method="post" action="'+base+'/'+name+'/start"><button>Continue with '+(name==='google'?'Google':'GitHub')+'</button></form>';}catch{return '';}}).join('');
   return html('<h1>Welcome to MiCirql</h1><p>Sign in to your browser-powered website intelligence workspace.</p>'+(buttons||'<p>Sign-in providers are not configured.</p>'));
  }
  if(url.pathname===base+'/logout'&&request.method==='POST'&&request.headers.get('origin')===origin&&!url.search)return redirect(base,[cookie(sessionCookie,'',0),cookie(bindingCookie,'',0)]);
  const start=/^\/api\/browser\/login\/(google|github)\/start$/.exec(url.pathname);
  if(start&&request.method==='POST'&&!url.search&&request.headers.get('origin')===origin){
   const login=provider(env,start[1],fetcher),attempt=await login.begin(),binding=random();
   await stateCall(env,attempt.state,'save',{attempt,binding});
   return redirect(attempt.authorizationUrl,[cookie(bindingCookie,binding,300)]);
  }
  const name=url.pathname===base+'/callback'?'google':url.pathname===base+'/github/callback'?'github':null;
  if(name&&request.method==='GET'){
   if(url.searchParams.has('error'))throw Error('Provider denied login');
   if(url.searchParams.getAll('state').length!==1||url.searchParams.getAll('code').length!==1)throw Error('Invalid callback');
   const state=url.searchParams.get('state'),code=url.searchParams.get('code'),binding=readLoginCookie(request,bindingCookie);
   if(!valid(state)||!valid(binding)||!code||code.length>4096)throw Error('Invalid callback');
   const login=provider(env,name,fetcher);
   const attempt=await stateCall(env,state,'consume',{state,binding,provider:name});
   if(!attempt||attempt.provider!==name)throw Error('Login attempt unavailable');
   const identity=await login.exchange({code,attempt});
   const session=await auth.issueSession(identity.owner);
   return redirect(base,[cookie(bindingCookie,'',0),cookie(sessionCookie,session.token,900)]);
  }
  return html('<h1>Request not allowed</h1>',404);
 }catch{return html('<h1>Sign-in could not be completed</h1><p><a href="'+base+'">Return to sign in</a></p>',400);}
}

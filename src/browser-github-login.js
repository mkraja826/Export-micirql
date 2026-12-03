import {validProviderCallback} from './browser-environment.js';
// GitHub OAuth login only: no repository, organization or write scopes.
import {readJsonLimited} from './request-limits.js';
const enc=new TextEncoder();
const b64url=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const random=()=>b64url(crypto.getRandomValues(new Uint8Array(32)));
const callback='https://tools.micirql.com/api/browser/login/github/callback';
export function createGithubLogin({clientId,clientSecret,redirectUri=callback,fetcher=fetch,now=Date.now}){
 if(typeof clientId!=='string'||!/^[A-Za-z0-9_-]{8,128}$/.test(clientId)||
  typeof clientSecret!=='string'||clientSecret.length<16||clientSecret.length>256||!validProviderCallback('github',redirectUri))throw Error('Invalid GitHub login configuration');
 async function begin(){
  const state=random(),verifier=random(),challenge=b64url(await crypto.subtle.digest('SHA-256',enc.encode(verifier)));
  const url=new URL('https://github.com/login/oauth/authorize');
  url.search=new URLSearchParams({client_id:clientId,redirect_uri:redirectUri,scope:'read:user',state,code_challenge:challenge,code_challenge_method:'S256'}).toString();
  return {provider:'github',authorizationUrl:url.href,state,verifier,expiresAt:now()+300000};
 }
 async function json(url,options){
  const response=await fetcher(url,{...options,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error('GitHub identity request failed');
  return readJsonLimited(response,32768);
 }
 async function exchange({code,attempt}){
  if(typeof code!=='string'||!code||code.length>4096||attempt?.provider!=='github'||
   !/^[A-Za-z0-9_-]{43}$/.test(attempt.verifier||'')||!Number.isSafeInteger(attempt.expiresAt)||
   now()>=attempt.expiresAt||attempt.expiresAt-now()>300000)throw Error('Invalid login attempt');
  const tokens=await json('https://github.com/login/oauth/access_token',{method:'POST',headers:{accept:'application/json','content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:clientId,client_secret:clientSecret,redirect_uri:redirectUri,code,code_verifier:attempt.verifier})});
  if(tokens.error||typeof tokens.access_token!=='string'||!tokens.access_token||tokens.access_token.length>8192||
   /[\r\n]/.test(tokens.access_token)||String(tokens.token_type).toLowerCase()!=='bearer'||
   typeof tokens.scope!=='string'||tokens.scope.split(/[ ,]+/).filter(Boolean).some(s=>s!=='read:user'))throw Error('Invalid GitHub token response');
  const profile=await json('https://api.github.com/user',{method:'GET',headers:{authorization:'Bearer '+tokens.access_token,accept:'application/vnd.github+json','User-Agent':'MiCirql-Login'}});
  if(!Number.isSafeInteger(profile.id)||profile.id<1)throw Error('Invalid GitHub identity');
  const owner='github_'+b64url(await crypto.subtle.digest('SHA-256',enc.encode('github:'+profile.id)));
  return {owner,provider:'github'};
 }
 return {begin,exchange};
}

import {validProviderCallback} from './browser-environment.js';
// Google OAuth authorization-code flow. The caller must persist state/verifier,
// bind them to the initiating browser, expire and atomically consume state before
// exchange. Do not expose exchange directly as a public credential endpoint.
import {readJsonLimited} from './request-limits.js';
const enc=new TextEncoder();
const b64url=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const random=()=>b64url(crypto.getRandomValues(new Uint8Array(32)));
const allowedRedirects=new Set(['https://tools.micirql.com/api/browser/login/callback']);
const authEndpoint='https://accounts.google.com/o/oauth2/v2/auth';
const tokenEndpoint='https://oauth2.googleapis.com/token';
const userEndpoint='https://openidconnect.googleapis.com/v1/userinfo';
export function createGoogleLogin({clientId,clientSecret,redirectUri,fetcher=fetch,now=Date.now}){
 if(typeof clientId!=='string'||!clientId.endsWith('.apps.googleusercontent.com')||clientId.length>256||
  typeof clientSecret!=='string'||clientSecret.length<16||clientSecret.length>256||!validProviderCallback('google',redirectUri))throw Error('Google login configuration missing or invalid');
 async function begin(){
  const state=random(),verifier=random(),challenge=b64url(await crypto.subtle.digest('SHA-256',enc.encode(verifier)));
  const expiresAt=now()+300000;
  const url=new URL(authEndpoint);
  url.search=new URLSearchParams({client_id:clientId,redirect_uri:redirectUri,response_type:'code',scope:'openid',state,code_challenge:challenge,code_challenge_method:'S256'}).toString();
  return {provider:'google',authorizationUrl:url.href,state,verifier,expiresAt};
 }
 async function requestJson(url,options){
  // Do not follow redirects. Workers support manual at this compatibility date;
  // the response status check below rejects redirects before reading any body.
  const response=await fetcher(url,{...options,redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error('Google identity request failed');
  return readJsonLimited(response,32768);
 }
 async function exchange({code,attempt}){
  // attempt must be obtained from a trusted, consumed server-side state record.
  if(typeof code!=='string'||!code||code.length>4096||attempt?.provider!=='google'||! /^[A-Za-z0-9_-]{43}$/.test(attempt.verifier||'')||
    !Number.isSafeInteger(attempt.expiresAt)||now()>=attempt.expiresAt||attempt.expiresAt-now()>300000)throw Error('Invalid login attempt');
  const tokens=await requestJson(tokenEndpoint,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:clientId,client_secret:clientSecret,redirect_uri:redirectUri,grant_type:'authorization_code',code,code_verifier:attempt.verifier})});
  if(typeof tokens.access_token!=='string'||!tokens.access_token||tokens.access_token.length>8192||/[\r\n]/.test(tokens.access_token)||
   String(tokens.token_type).toLowerCase()!=='bearer')throw Error('Invalid Google response');
  // Use the authenticated provider's UserInfo response, not client-supplied
  // email, user ID, or decoded unverified JWT. No refresh token is retained.
  const profile=await requestJson(userEndpoint,{method:'GET',headers:{authorization:'Bearer '+tokens.access_token}});
  if(typeof profile.sub!=='string'||!profile.sub||profile.sub.length>255)throw Error('Invalid Google identity');
  const owner='google_'+b64url(await crypto.subtle.digest('SHA-256',enc.encode('google:'+profile.sub)));
  return {owner,provider:'google'};
 }
 return {begin,exchange};
}

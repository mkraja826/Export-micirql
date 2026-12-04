import {betaAllows} from './browser-beta-admission.js';
import {createBrowserAuth} from './browser-auth.js';
const enc=new TextEncoder(),hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const digest=async v=>hex(await crypto.subtle.digest('SHA-256',enc.encode(v)));
const nonce=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const validTime=t=>Number.isSafeInteger(t)&&t>=0;
const validToken=t=>typeof t==='string'&&t.length<=512&&t.startsWith('s1.');
export const securityEnabled=env=>env.BROWSER_SESSION_SECURITY_ENABLED==='true';
export class SessionSecurity{
 constructor(storage){this.storage=storage;}
 async register(token,expiresAt,now){
  if(!validToken(token)||!validTime(now)||!validTime(expiresAt)||expiresAt<=now||expiresAt-now>900000)throw Error('Invalid session');
  const key='session:'+await digest(token);
  return this.storage.transaction(async tx=>{
   const entries=await tx.list({prefix:'session:',limit:20});
   for(const [k,v] of entries)if(v.expiresAt<=now){await tx.delete(k);entries.delete(k);}
   if(entries.has(key))throw Error('Session already registered');
   if(entries.size>=20)throw Error('Session capacity');
   await tx.put(key,{expiresAt});return {ok:true};
  });
 }
 async verify(token,now){
  if(!validToken(token)||!validTime(now))return false;
  const key='session:'+await digest(token);
  return this.storage.transaction(async tx=>{const r=await tx.get(key);return !!r&&r.expiresAt>now;});
 }
 async revoke(token){
  if(!validToken(token))return false;
  const key='session:'+await digest(token);
  return this.storage.transaction(async tx=>{const r=await tx.get(key);if(!r)return false;await tx.delete(key);return true;});
 }
 async createConsent(token,grant,now){
  if(!validToken(token)||!validTime(now))throw Error('Invalid consent');
  const challenge=nonce(),key='consent:'+await digest(challenge),sessionKey='session:'+await digest(token),grantHash=await digest(JSON.stringify(grant));
  return this.storage.transaction(async tx=>{
   const session=await tx.get(sessionKey);if(!session||session.expiresAt<=now)throw Error('Session unavailable');
   const entries=await tx.list({prefix:'consent:',limit:20});
   for(const [k,v] of entries)if(v.expiresAt<=now){await tx.delete(k);entries.delete(k);}
   if(entries.size>=20)throw Error('Consent capacity');
   await tx.put(key,{sessionKey,grantHash,expiresAt:Math.min(session.expiresAt,now+300000)});
   return {challenge};
  });
 }
 // Prepare the hashes outside the storage transaction. The returned callback
 // must execute against the same transaction as the protected write.
 async prepareConsentConsumption(token,grant,challenge,now){
  if(!validToken(token)||typeof challenge!=='string'||!/^[a-f0-9]{64}$/.test(challenge)||!validTime(now))return async()=>false;
  const key='consent:'+await digest(challenge),sessionKey='session:'+await digest(token),grantHash=await digest(JSON.stringify(grant));
  return async tx=>{
   const r=await tx.get(key),session=await tx.get(sessionKey);
   if(!r||!session||session.expiresAt<=now||r.expiresAt<=now||r.sessionKey!==sessionKey||r.grantHash!==grantHash)return false;
   await tx.delete(key);return true;
  };
 }
 async consumeConsent(token,grant,challenge,now){
  const consume=await this.prepareConsentConsumption(token,grant,challenge,now);
  return this.storage.transaction(consume);
 }
}
export async function sessionCall(env,owner,token,action,body={}){
 const stub=env.BROWSER_ACCOUNTS.get(env.BROWSER_ACCOUNTS.idFromName(owner));
 const r=await stub.fetch(new Request('https://account.internal/session/'+action,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)}));
 if(!r.ok)throw Error('Session unavailable');return r.json();
}
export async function authenticateBrowserRequest(env,request){
 const identity=await createBrowserAuth({sessionSecret:env.BROWSER_SESSION_SECRET,environment:env.BROWSER_ENVIRONMENT}).authenticate(request);
 if(identity&&!betaAllows(env,identity.owner))return null;
 if(identity?.kind!=='session'||!securityEnabled(env))return identity;
 try{return (await sessionCall(env,identity.owner,request.headers.get('authorization').slice(7),'verify')).active?identity:null;}catch{return null;}
}
const resumePath='/oauth/micirql/authorize?';
export function validContinuationPath(path){
 return typeof path==='string'&&path.length<=2400&&path.startsWith(resumePath)&&!/[\r\n#]/.test(path);
}
async function continuationKey(secret){
 if(!/^[a-f0-9]{64}$/.test(secret||''))throw Error('Invalid secret');
 return crypto.subtle.importKey('raw',enc.encode('micirql-continuation-v1:'+secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
}
export async function sealContinuation(path,secret,now){
 if(!validContinuationPath(path)||!validTime(now))throw Error('Invalid continuation');
 const payload=btoa(JSON.stringify({path,expiresAt:now+600000})).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 const sig=hex(await crypto.subtle.sign('HMAC',await continuationKey(secret),enc.encode(payload)));
 const token=payload+'.'+sig;if(token.length>3800)throw Error('Continuation too large');return token;
}
export async function openContinuation(token,secret,now){
 try{
  if(typeof token!=='string'||token.length>3800||!validTime(now))return null;
  const [payload,sig,...rest]=token.split('.');
  if(rest.length||!payload||!/^[A-Za-z0-9_-]+$/.test(payload)||!/^[a-f0-9]{64}$/.test(sig||''))return null;
  if(!await crypto.subtle.verify('HMAC',await continuationKey(secret),Uint8Array.from(sig.match(/../g),x=>parseInt(x,16)),enc.encode(payload)))return null;
  const data=JSON.parse(atob(payload.replace(/-/g,'+').replace(/_/g,'/')));
  return validContinuationPath(data.path)&&validTime(data.expiresAt)&&data.expiresAt>now&&data.expiresAt-now<=600000?data.path:null;
 }catch{return null;}
}

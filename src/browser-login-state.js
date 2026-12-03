import {validContinuationPath} from './browser-session-security.js';
// Each login attempt uses a dedicated short-lived storage key. The browser
// binding is an independently generated random secret held in a secure cookie.
const providers=new Set(['google','github']);
const valid=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{43}$/.test(v);
const digest=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),x=>x.toString(16).padStart(2,'0')).join('');
export class BrowserLoginState {
 constructor(storage){this.storage=storage;}
 async save(attempt,binding,now=Date.now()){
  if(!attempt||!providers.has(attempt.provider)||!valid(attempt.state)||!valid(attempt.verifier)||!valid(binding)||
   !Number.isSafeInteger(now)||!Number.isSafeInteger(attempt.expiresAt)||
   attempt.expiresAt<=now||attempt.expiresAt-now>300000||(attempt.resume!==undefined&&!validContinuationPath(attempt.resume)))throw Error('Invalid login state');
  const key='login:'+await digest(attempt.state),bindingHash=await digest(binding);
  await this.storage.transaction(async tx=>{
   if(await tx.get(key))throw Error('Duplicate login state');
   await tx.put(key,{provider:attempt.provider,verifier:attempt.verifier,expiresAt:attempt.expiresAt,bindingHash,...(attempt.resume?{resume:attempt.resume}:{})});
  });
 }
 async consume(state,binding,provider,now=Date.now()){
  if(!providers.has(provider)||!valid(state)||!valid(binding)||!Number.isSafeInteger(now))return null;
  const key='login:'+await digest(state),bindingHash=await digest(binding);
  return this.storage.transaction(async tx=>{
   const attempt=await tx.get(key);
   if(!attempt)return null;
   if(now>=attempt.expiresAt){await tx.delete(key);return null;}
   if(attempt.bindingHash!==bindingHash||attempt.provider!==provider)return null;
   await tx.delete(key);
   return {provider:attempt.provider,verifier:attempt.verifier,expiresAt:attempt.expiresAt,...(attempt.resume?{resume:attempt.resume}:{})};
  });
 }
}

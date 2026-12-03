// Internal authentication primitives. Session issuance requires a verified upstream
// login and must never be exposed as an unauthenticated HTTP endpoint.
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const secretToken=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const bytes=s=>Uint8Array.from(s.match(/../g),v=>parseInt(v,16));
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const enc=new TextEncoder(),MAX_AGE=900000;
export function createBrowserAuth({sessionSecret,now=Date.now,environment='production'}){
 if(!['production','staging'].includes(environment))throw Error('Invalid environment');
 if(!secretToken(sessionSecret))throw Error('A dedicated random 256-bit session secret is required');
 const key=crypto.subtle.importKey('raw',bytes(sessionSecret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
 const payload=(owner,issued,expires,nonce)=>[environment==='staging'?'micirql-browser-session-staging-v1':'micirql-browser-session-v1',owner,issued,expires,nonce].join('.');
 async function issueSession(owner,{ttl=MAX_AGE}={}){
  const issued=now();
  if(!id(owner)||!Number.isSafeInteger(issued)||!Number.isSafeInteger(ttl)||ttl<1000||ttl>MAX_AGE||!Number.isSafeInteger(issued+ttl))throw Error('Invalid session');
  const expires=issued+ttl,nonce=hex(crypto.getRandomValues(new Uint8Array(16)));
  const signature=hex(await crypto.subtle.sign('HMAC',await key,enc.encode(payload(owner,issued,expires,nonce))));
  return {token:['s1',owner,issued,expires,nonce,signature].join('.'),expiresAt:expires};
 }
 async function authenticate(request){
  const auth=request.headers.get('Authorization')||'';
  const account=request.headers.get('X-Micirql-Account'),deviceId=request.headers.get('X-Micirql-Device');
  if(auth.length>512)return null;
  if(!auth){
   // This is only an untrusted account routing hint. The gateway must redeem
   // a valid single-use pairing code before issuing any device credential.
   if(new URL(request.url).pathname==='/api/browser/pair/redeem'&&id(account)&&!deviceId)return {kind:'pairing',owner:account};
   return null;
  }
  const match=/^Bearer ([A-Za-z0-9_.-]+)$/.exec(auth);
  if(!match)return null;
  const token=match[1];
  if(secretToken(token)&&id(account)&&id(deviceId)){
   // This identity remains unverified until BrowserPairing.verify succeeds.
   return {kind:'device',owner:account,deviceId,token};
  }
  const parts=token.split('.');
  if(parts.length!==6||account||deviceId)return null;
  const [version,owner,iat,exp,nonce,signature]=parts,issued=Number(iat),expires=Number(exp),t=now();
  if(version!=='s1'||!id(owner)||!/^\d{1,16}$/.test(iat)||!/^\d{1,16}$/.test(exp)||
   String(issued)!==iat||String(expires)!==exp||!Number.isSafeInteger(issued)||!Number.isSafeInteger(expires)||!Number.isSafeInteger(t)||
   issued>t||expires<=t||expires-issued<1000||expires-issued>MAX_AGE||!/^[a-f0-9]{32}$/.test(nonce)||!secretToken(signature))return null;
  const verified=await crypto.subtle.verify('HMAC',await key,bytes(signature),enc.encode(payload(owner,issued,expires,nonce)));
  return verified?{kind:'session',owner}:null;
 }
 return {issueSession,authenticate};
}

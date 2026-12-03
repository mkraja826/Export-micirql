// Internal OAuth grant primitives, not a public authorization server.
// The caller must authenticate the account and obtain explicit consent first.
export const MCP_RESOURCE='https://tools.micirql.com/mcp/browser';
export const MCP_SCOPES=Object.freeze(['browser:read','browser:cancel']);
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const token=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
const digest=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),x=>x.toString(16).padStart(2,'0')).join('');
const challenge=async v=>btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const validTime=t=>Number.isSafeInteger(t)&&t>=0;
function redirectValid(raw){
 try{const u=new URL(raw);return typeof raw==='string'&&raw.length<=2048&&u.protocol==='https:'&&!u.username&&!u.password&&!u.hash&&u.href===raw;}catch{return false;}
}
export class BrowserMcpGrants{
 constructor(storage,owner,{clients}={}){
  if(!id(owner)||!(clients instanceof Map))throw Error('Invalid grant configuration');
  this.storage=storage;this.owner=owner;this.clients=new Map();
  for(const [clientId,redirects] of clients){
   if(!id(clientId)||!Array.isArray(redirects)||!redirects.length||redirects.some(u=>!redirectValid(u)))throw Error('Invalid registered client');
   this.clients.set(clientId,new Set(redirects));
  }
 }
 registered(clientId,redirectUri){return this.clients.get(clientId)?.has(redirectUri)===true;}
 prefix(type){return 'mcp:'+this.owner+':'+type+':';}
 async issue({clientId,redirectUri,resource,scopes,codeChallenge},now){
  if(!this.registered(clientId,redirectUri)||resource!==MCP_RESOURCE||!validTime(now)||
   !Array.isArray(scopes)||!scopes.length||new Set(scopes).size!==scopes.length||scopes.some(s=>!MCP_SCOPES.includes(s))||
   !scopes.includes('browser:read')||typeof codeChallenge!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(codeChallenge))throw Error('Invalid grant');
  const code=random(),key=this.prefix('code')+await digest(code),expiresAt=now+120000;
  await this.storage.transaction(async tx=>{
   const entries=await tx.list({prefix:this.prefix('code'),limit:20});
   for(const [k,v] of entries)if(v.expiresAt<=now){await tx.delete(k);entries.delete(k);}
   if(entries.size>=20)throw Error('Grant limit');
   await tx.put(key,{clientId,redirectUri,resource,scopes:[...scopes],codeChallenge,expiresAt});
  });
  return {code:'c1.'+this.owner+'.'+code,expiresAt};
 }
 async redeem({code,clientId,redirectUri,resource,verifier},now){
  const parts=typeof code==='string'?code.split('.'):[];
  if(parts.length!==3||parts[0]!=='c1'||parts[1]!==this.owner||!token(parts[2])||
   !this.registered(clientId,redirectUri)||resource!==MCP_RESOURCE||!validTime(now)||typeof verifier!=='string'||!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier))throw Error('Invalid grant exchange');
  const key=this.prefix('code')+await digest(parts[2]),proof=await challenge(verifier),raw=random(),accessKey=this.prefix('access')+await digest(raw);
  return this.storage.transaction(async tx=>{
   const grant=await tx.get(key);
   if(!grant||grant.expiresAt<=now||grant.clientId!==clientId||grant.redirectUri!==redirectUri||grant.resource!==resource||grant.codeChallenge!==proof)throw Error('Invalid grant exchange');
   const entries=await tx.list({prefix:this.prefix('access'),limit:20});
   for(const [k,v] of entries)if(v.expiresAt<=now){await tx.delete(k);entries.delete(k);}
   if(entries.size>=20)throw Error('Access grant limit');
   await tx.delete(key);
   await tx.put(accessKey,{clientId,resource,scopes:grant.scopes,expiresAt:now+3600000});
   return {access_token:'m1.'+this.owner+'.'+raw,token_type:'Bearer',expires_in:3600,scope:grant.scopes.join(' ')};
  });
 }
 async verify(accessToken,resource,now){
  const parts=typeof accessToken==='string'?accessToken.split('.'):[];
  if(parts.length!==3||parts[0]!=='m1'||parts[1]!==this.owner||!token(parts[2])||resource!==MCP_RESOURCE||!validTime(now))return null;
  const key=this.prefix('access')+await digest(parts[2]);
  return this.storage.transaction(async tx=>{
   const grant=await tx.get(key);
   if(!grant||grant.expiresAt<=now||grant.resource!==resource||!this.clients.has(grant.clientId))return null;
   return {kind:'mcp',owner:this.owner,clientId:grant.clientId,scopes:[...grant.scopes]};
  });
 }
 async revoke(accessToken){
  const parts=typeof accessToken==='string'?accessToken.split('.'):[];
  if(parts.length!==3||parts[0]!=='m1'||parts[1]!==this.owner||!token(parts[2]))return false;
  const key=this.prefix('access')+await digest(parts[2]);
  return this.storage.transaction(async tx=>{const grant=await tx.get(key);if(!grant)return false;await tx.delete(key);return true;});
 }
}

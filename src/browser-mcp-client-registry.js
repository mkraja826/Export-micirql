import {MCP_SCOPES} from './browser-mcp-grants.js';
const validUri=raw=>{try{const u=new URL(raw);return typeof raw==='string'&&raw.length<=2048&&u.protocol==='https:'&&!u.username&&!u.password&&!u.hash&&u.href===raw;}catch{return false;}};
export function registrationPolicy(env){
 const redirects=JSON.parse(env.BROWSER_MCP_REGISTRATION_REDIRECTS||'[]');
 if(!Array.isArray(redirects)||redirects.length>30||redirects.some(r=>!validUri(r))||new Set(redirects).size!==redirects.length)throw Error('Invalid registration policy');
 return new Set(redirects);
}
const subset=(actual,allowed)=>Array.isArray(actual)&&actual.length>0&&new Set(actual).size===actual.length&&actual.every(v=>allowed.includes(v));
export class BrowserMcpClientRegistry{
 constructor(storage,allowed){this.storage=storage;this.allowed=allowed;}
 async register(input,now){
  if(!input||typeof input!=='object'||Array.isArray(input)||!Number.isSafeInteger(now)||now<0||
   !Array.isArray(input.redirect_uris)||input.redirect_uris.length<1||input.redirect_uris.length>5||
   new Set(input.redirect_uris).size!==input.redirect_uris.length||input.redirect_uris.some(r=>!this.allowed.has(r))||
   (input.token_endpoint_auth_method??'none')!=='none'||
   !subset(input.grant_types??['authorization_code'],['authorization_code','refresh_token'])||
   !(input.grant_types??['authorization_code']).includes('authorization_code')||
   !subset(input.response_types??['code'],['code'])||
   (input.application_type??'web')!=='web'||
   (input.scope!==undefined&&(typeof input.scope!=='string'||!subset(input.scope.split(' '),MCP_SCOPES))))throw Error('Invalid client metadata');
  const redirects=[...input.redirect_uris].sort();
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(redirects)));
  const key='registration:'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  // Public client IDs are not credentials. Reuse an identifier for the same
  // approved callback set; do not trust arbitrary submitted display names.
  return this.storage.transaction(async tx=>{
   const existing=await tx.get(key);
   if(existing)return existing;
   const entries=await tx.list({prefix:'registration:',limit:100});
   for(const [k,r] of entries)if(r.redirect_uris.some(u=>!this.allowed.has(u))){await tx.delete(k);entries.delete(k);}
   if(entries.size>=100)throw Error('Registration capacity reached');
   const client_id='dcr_'+Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
   const record={client_id,client_id_issued_at:Math.floor(now/1000),redirect_uris:redirects,token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token'],response_types:['code'],application_type:'web',scope:MCP_SCOPES.join(' ')};
   await tx.put(key,record);return record;
  });
 }
 async list(){
  return this.storage.transaction(async tx=>{
   const entries=await tx.list({prefix:'registration:',limit:100}),clients=[];
   for(const [key,record] of entries){
    if(record.redirect_uris.some(r=>!this.allowed.has(r))){await tx.delete(key);continue;}
    clients.push([record.client_id,record.redirect_uris]);
   }
   return clients;
  });
 }
}
export async function loadRegisteredClients(env){
 if(env.BROWSER_MCP_DCR_ENABLED!=='true')return new Map();
 const stub=env.BROWSER_ACCOUNTS.get(env.BROWSER_ACCOUNTS.idFromName('mcp:client-registry'));
 const res=await stub.fetch(new Request('https://account.internal/mcp-registration/list',{method:'POST'}));
 if(!res.ok)throw Error('Registry unavailable');
 return new Map(await res.json());
}

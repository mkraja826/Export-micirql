const validOwner=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
export const GUARD_LIMITS=Object.freeze({login:120,oauth:300,mcp:600,account:600,routing:900,authenticated:120});
export class InfrastructureLimitError extends Error{
 constructor(retryAfter){super('RATE_LIMITED');this.name='InfrastructureLimitError';this.retryAfter=retryAfter;}
}
export class InfrastructureGuard{
 constructor(storage,{maxAccounts=10000,limits=GUARD_LIMITS}={}){
  if(!Number.isInteger(maxAccounts)||maxAccounts<1||maxAccounts>100000||Object.keys(GUARD_LIMITS).some(k=>!Number.isInteger(limits[k])||limits[k]<1))throw Error('Invalid infrastructure configuration');
  this.storage=storage;this.maxAccounts=maxAccounts;this.limits={...limits};
 }
 async consume(bucket,now){
  if(!Object.hasOwn(GUARD_LIMITS,bucket)||!Number.isSafeInteger(now)||now<0)throw Error('Invalid rate request');
  const key='guard-rate:'+bucket,window=Math.floor(now/60000),limit=this.limits[bucket];
  return this.storage.transaction(async tx=>{
   const prior=await tx.get(key);
   if(prior!==undefined&&(!prior||!Number.isSafeInteger(prior.window)||prior.window<0||!Number.isSafeInteger(prior.count)||prior.count<1))throw Error('Invalid rate record');
   if(prior&&prior.window>window)throw Error('Clock regression');
   const count=prior?.window===window?prior.count:0;
   if(count>=limit)throw new InfrastructureLimitError(Math.max(1,Math.ceil(((window+1)*60000-now)/1000)));
   await tx.put(key,{window,count:count+1});return {allowed:true};
  });
 }
 // Only call from verified upstream login. The singleton registry bounds
 // account allocation and never stores email addresses, IPs or credentials.
 async register(owner){
  if(!validOwner(owner))throw Error('Invalid account');
  return this.storage.transaction(async tx=>{
   const key='known-owner:'+owner;
   const enrolled=await tx.get(key),storedCount=await tx.get('known-owner-count');
   const count=storedCount===undefined?0:storedCount;
   if(!Number.isSafeInteger(count)||count<0||count>this.maxAccounts||enrolled!==undefined&&enrolled!==true||enrolled===true&&count===0)throw Error('Invalid enrollment record');
   if(enrolled===true)return {known:true};
   if(count>=this.maxAccounts)throw Error('Account capacity reached');
   await tx.put(key,true);await tx.put('known-owner-count',count+1);return {known:true};
  });
 }
 async known(owner){
  if(!validOwner(owner))return false;
  return this.storage.transaction(async tx=>{
   const enrolled=await tx.get('known-owner:'+owner);
   if(enrolled!==true)return false;
   const count=await tx.get('known-owner-count');
   if(!Number.isSafeInteger(count)||count<1||count>this.maxAccounts)throw Error('Invalid enrollment record');
   return true;
  });
 }
}
export async function registryCall(env,action,body={}){
 if(env.BROWSER_INFRASTRUCTURE_GUARD_ENABLED!=='true')return {known:true,allowed:true};
 if(!env.BROWSER_ACCOUNTS)throw Error('Guard unavailable');
 const stub=env.BROWSER_ACCOUNTS.get(env.BROWSER_ACCOUNTS.idFromName('infrastructure:registry'));
 const response=await stub.fetch(new Request('https://account.internal/infrastructure/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}));
 if(response.status===429)throw new InfrastructureLimitError(Number(response.headers.get('Retry-After'))||60);
 if(!response.ok)throw Error('Guard unavailable');
 return response.json();
}
export async function requireKnownOwner(env,owner){
 if(env.BROWSER_INFRASTRUCTURE_GUARD_ENABLED!=='true')return;
 const result=await registryCall(env,'known',{owner});
 if(result.known!==true)throw Error('Unknown account');
}
export async function publicGuard(env,bucket){
 if(env.BROWSER_INFRASTRUCTURE_GUARD_ENABLED!=='true')return null;
 try{await registryCall(env,'rate',{bucket});return null;}
 catch(e){return Response.json({error:e instanceof InfrastructureLimitError?'RATE_LIMITED':'GUARD_UNAVAILABLE'},{status:e instanceof InfrastructureLimitError?429:503,headers:{'Cache-Control':'no-store',...(e instanceof InfrastructureLimitError?{'Retry-After':String(e.retryAfter)}:{})}});}
}

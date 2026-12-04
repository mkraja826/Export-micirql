const encoder=new TextEncoder();
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const digest=async token=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(token))));
const valid=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const tokenValid=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export class BrowserPairing {
 constructor(storage,owner){if(!valid(owner))throw Error('Invalid owner');this.storage=storage;this.owner=owner;}
 async issue(now){
  if(!Number.isSafeInteger(now))throw Error('Invalid time');
  const code=random(),hash=await digest(code);
  await this.storage.transaction(async tx=>{
   // One outstanding invitation per authenticated account.
   await tx.put('pair:'+this.owner,{hash,expiresAt:now+300000});
  });
  return {code,expiresAt:now+300000};
 }
 async redeem(code,deviceId,now){
  if(!tokenValid(code)||!valid(deviceId)||!Number.isSafeInteger(now))throw Error('Invalid pairing');
  const hash=await digest(code),token=random(),tokenHash=await digest(token);
  await this.storage.transaction(async tx=>{
   const key='pair:'+this.owner,pair=await tx.get(key);
   if(!pair||pair.hash!==hash||now>=pair.expiresAt)throw Error('Invalid pairing');
   const deviceKey='device:'+this.owner+':'+deviceId;
   const entries=await tx.list({prefix:'device:'+this.owner+':',limit:5});
   for(const [k,d] of entries)if(d.expiresAt<=now){await tx.delete(k);entries.delete(k);}
   if(!entries.has(deviceKey)&&entries.size>=5)throw Error('Device limit');
   await tx.put(deviceKey,{tokenHash,pairedAt:now,expiresAt:now+86400000});
   await tx.delete(key);
  });
  return {deviceId,token,expiresAt:now+86400000};
 }
 async credentialCheck(deviceId,token){
  if(!valid(deviceId)||!tokenValid(token))throw Error('Invalid device');
  const hash=await digest(token),key='device:'+this.owner+':'+deviceId;
  return async(tx,now)=>{const d=await tx.get(key);return !!d&&Number.isSafeInteger(now)&&now<d.expiresAt&&d.tokenHash===hash;};
 }
 async verify(deviceId,token,now){
  if(!valid(deviceId)||!tokenValid(token)||!Number.isSafeInteger(now))return false;
  const hash=await digest(token);
  return this.storage.transaction(async tx=>{
   const d=await tx.get('device:'+this.owner+':'+deviceId);
   return !!d&&now<d.expiresAt&&d.tokenHash===hash;
  });
 }
 async list(now){
  if(!Number.isSafeInteger(now))throw Error('Invalid time');
  const prefix='device:'+this.owner+':';
  return this.storage.transaction(async tx=>{
   const rows=await tx.list({prefix,limit:5});
   const devices=[];
   for(const [key,d] of rows){
    if(d.expiresAt<=now){await tx.delete(key);continue;}
    devices.push({deviceId:key.slice(prefix.length),pairedAt:d.pairedAt??null,expiresAt:d.expiresAt});
   }
   return devices;
  });
 }
 async revoke(deviceId){if(!valid(deviceId))throw Error('Invalid device');return this.storage.transaction(tx=>tx.delete('device:'+this.owner+':'+deviceId));}
}

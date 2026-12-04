import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {BrowserPairing} from '../src/browser-pairing.js';
if(!globalThis.crypto)Object.defineProperty(globalThis,'crypto',{value:webcrypto});
function memory(){
 let data=new Map(),tail=Promise.resolve();
 return {transaction(fn){const run=tail.then(async()=>{const copy=structuredClone(data);const result=await fn({get:async k=>copy.get(k),put:async(k,v)=>copy.set(k,v),delete:async k=>copy.delete(k),list:async({prefix,limit})=>new Map([...copy].filter(([k])=>k.startsWith(prefix)).slice(0,limit))});data=copy;return result;});tail=run.catch(()=>{});return run;}};
}
test('pairing is single use even under concurrent redemption',async()=>{
 const p=new BrowserPairing(memory(),'a');const {code}=await p.issue(1000);
 const r=await Promise.allSettled([p.redeem(code,'d1',1001),p.redeem(code,'d2',1001)]);
 assert.equal(r.filter(x=>x.status==='fulfilled').length,1);
});
test('expired and superseded invitations rejected',async()=>{
 const p=new BrowserPairing(memory(),'a');const a=await p.issue(1000);const b=await p.issue(1001);
 await assert.rejects(p.redeem(a.code,'d',1002));await assert.rejects(p.redeem(b.code,'d',b.expiresAt));
});
test('credentials isolated, expire and can be revoked',async()=>{
 const s=memory(),a=new BrowserPairing(s,'a'),b=new BrowserPairing(s,'b');
 const {code}=await a.issue(1000);await assert.rejects(b.redeem(code,'d',1001));
 const d=await a.redeem(code,'d',1001);
 assert.equal(await a.verify('d',d.token,1002),true);
 assert.equal(await b.verify('d',d.token,1002),false);
 assert.equal(await a.verify('d',d.token,d.expiresAt),false);
 await a.revoke('d');assert.equal(await a.verify('d',d.token,1002),false);
});

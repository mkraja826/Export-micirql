import test from 'node:test';
import assert from 'node:assert/strict';
import {createBrowserAuth} from '../src/browser-auth.js';
const req=(headers={},path='job/create')=>new Request('https://tools.micirql.com/api/browser/'+path,{method:'POST',headers});
test('signed sessions are account-bound, expire and cannot be forged',async()=>{
 let t=1000000;const auth=createBrowserAuth({sessionSecret:'a1'.repeat(32),now:()=>t});
 const {token}=await auth.issueSession('accountA',{ttl:1000});
 const verify=(value,headers={})=>auth.authenticate(req({Authorization:'Bearer '+value,...headers}));
 assert.deepEqual(await verify(token),{kind:'session',owner:'accountA'});
 assert.equal(await verify(token.replace('accountA','accountB')),null);
 assert.equal(await verify(token,{'X-Micirql-Account':'accountB'}),null);
 const other=createBrowserAuth({sessionSecret:'b2'.repeat(32),now:()=>t});
 assert.equal(await other.authenticate(req({Authorization:'Bearer '+token})),null);
 t+=1000;assert.equal(await verify(token),null);
});
test('device and pairing identities are only routing hints; never account sessions',async()=>{
 const auth=createBrowserAuth({sessionSecret:'a1'.repeat(32)});
 const token='c3'.repeat(32);
 assert.deepEqual(await auth.authenticate(req({Authorization:'Bearer '+token,'X-Micirql-Account':'a','X-Micirql-Device':'d'})),{kind:'device',owner:'a',deviceId:'d',token});
 assert.equal(await auth.authenticate(req({Authorization:'Bearer '+token})),null);
 assert.equal(await auth.authenticate(req({'X-Micirql-Account':'a'})),null);
 assert.deepEqual(await auth.authenticate(req({'X-Micirql-Account':'a'},'pair/redeem')),{kind:'pairing',owner:'a'});
 assert.throws(()=>createBrowserAuth({sessionSecret:'weak'}));
});

test('staging session signatures cannot be accepted in production even with the same key',async()=>{
 const options={sessionSecret:'a1'.repeat(32),now:()=>1000000},prod=createBrowserAuth(options),stage=createBrowserAuth({...options,environment:'staging'});
 for(const [issuer,other] of [[prod,stage],[stage,prod]]){
  const {token}=await issuer.issueSession('accountA');
  const request=req({Authorization:'Bearer '+token});
  assert.equal((await issuer.authenticate(request)).owner,'accountA');
  assert.equal(await other.authenticate(request),null);
 }
 assert.throws(()=>createBrowserAuth({...options,environment:'unknown'}));
});

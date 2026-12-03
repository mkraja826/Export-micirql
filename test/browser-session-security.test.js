import test from 'node:test';
import assert from 'node:assert/strict';
import {SessionSecurity,sealContinuation,openContinuation} from '../src/browser-session-security.js';
import {BrowserMcpGrants,MCP_RESOURCE} from '../src/browser-mcp-grants.js';
import {BrowserLoginState} from '../src/browser-login-state.js';
function memory(){
 let data=new Map(),tail=Promise.resolve();
 return {transaction(fn){const run=tail.then(async()=>{const copy=structuredClone(data);const result=await fn({get:async k=>copy.get(k),put:async(k,v)=>copy.set(k,v),delete:async k=>copy.delete(k),list:async({prefix,limit})=>new Map([...copy].filter(([k])=>k.startsWith(prefix)).slice(0,limit))});data=copy;return result;});tail=run.catch(()=>{});return run;}};
}
const now=100000,token='s1.example',other='s1.other',grant={clientId:'client',scopes:['browser:read']},secret='a1'.repeat(32);
test('session registration and revocation reject unregistered and expired tokens',async()=>{
 const s=new SessionSecurity(memory());
 assert.equal(await s.verify(token,now),false);
 await s.register(token,now+900000,now);
 assert.equal(await s.verify(token,now),true);
 assert.equal(await s.verify(token,now+900000),false);
 await assert.rejects(s.register(token,now+900000,now));
 assert.equal(await s.revoke(token),true);assert.equal(await s.verify(token,now),false);
});
test('consent is bound to the exact session and grant and can be consumed only once',async()=>{
 const s=new SessionSecurity(memory());
 await s.register(token,now+900000,now);await s.register(other,now+900000,now);
 const {challenge}=await s.createConsent(token,grant,now);
 assert.equal(await s.consumeConsent(other,grant,challenge,now+1),false);
 assert.equal(await s.consumeConsent(token,{...grant,scopes:['browser:read','browser:cancel']},challenge,now+1),false);
 const results=await Promise.all([s.consumeConsent(token,grant,challenge,now+1),s.consumeConsent(token,grant,challenge,now+1)]);
 assert.equal(results.filter(Boolean).length,1);
 const expired=await s.createConsent(token,grant,now);
 assert.equal(await s.consumeConsent(token,grant,expired.challenge,now+300000),false);
 const revoked=await s.createConsent(token,grant,now);
 await s.revoke(token);
 assert.equal(await s.consumeConsent(token,grant,revoked.challenge,now+1),false);
});
test('signed continuation is local, expiring, and carried by one-use provider state',async()=>{
 const path='/oauth/micirql/authorize?client_id=client&state=example';
 const sealed=await sealContinuation(path,secret,now);
 assert.equal(await openContinuation(sealed,secret,now+1),path);
 assert.equal(await openContinuation(sealed,secret,now+600000),null);
 assert.equal(await openContinuation(sealed,'b2'.repeat(32),now+1),null);
 for(const invalid of ['https://evil.example','//evil.example','/oauth/micirql/authorize?x=1\r\nLocation: https://evil.example'])await assert.rejects(sealContinuation(invalid,secret,now));
 const store=new BrowserLoginState(memory()),state='a'.repeat(43),binding='b'.repeat(43),verifier='c'.repeat(43);
 await store.save({provider:'google',state,verifier,expiresAt:now+300000,resume:path},binding,now);
 assert.equal(await store.consume(state,'d'.repeat(43),'google',now+1),null);
 assert.equal((await store.consume(state,binding,'google',now+1)).resume,path);
 assert.equal(await store.consume(state,binding,'google',now+2),null);
});

test('atomic code issuance rolls back consent on write failure and allows exactly one successful retry',async()=>{
 const storage=memory(),security=new SessionSecurity(storage);
 const grants=new BrowserMcpGrants(storage,'accountA',{clients:new Map([['client',['https://client.example/callback']]])});
 const verifier='a'.repeat(43),codeChallenge=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))).toString('base64url');
 const request={clientId:'client',redirectUri:'https://client.example/callback',resource:MCP_RESOURCE,scopes:['browser:read'],codeChallenge,state:'state'};
 await security.register(token,now+900000,now);
 const {challenge}=await security.createConsent(token,request,now);
 const original=storage.transaction.bind(storage);
 storage.transaction=fn=>original(tx=>fn({...tx,put:async(k,v)=>{if(k.startsWith('mcp:accountA:code:'))throw Error('simulated write failure');return tx.put(k,v);}}));
 const consumeConsent=await security.prepareConsentConsumption(token,request,challenge,now+1);
 await assert.rejects(grants.issue(request,now+1,{consumeConsent}),/simulated write failure/);
 storage.transaction=original;
 const results=await Promise.allSettled([grants.issue(request,now+2,{consumeConsent}),grants.issue(request,now+2,{consumeConsent})]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 const {code}=results.find(r=>r.status==='fulfilled').value;
 assert.match((await grants.redeem({code,clientId:request.clientId,redirectUri:request.redirectUri,resource:request.resource,verifier},now+3)).access_token,/^m1[.]accountA[.]/);
 const revoked=await security.createConsent(token,request,now+4);
 const revokedProof=await security.prepareConsentConsumption(token,request,revoked.challenge,now+5);
 await security.revoke(token);
 await assert.rejects(grants.issue(request,now+5,{consumeConsent:revokedProof}),/Consent unavailable/);
});

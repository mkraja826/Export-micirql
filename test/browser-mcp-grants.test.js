import test from 'node:test';
import assert from 'node:assert/strict';
import {BrowserMcpGrants,MCP_RESOURCE} from '../src/browser-mcp-grants.js';
function memory(){
 let data=new Map(),tail=Promise.resolve();
 return {transaction(fn){const run=tail.then(async()=>{const copy=structuredClone(data);const result=await fn({get:async k=>copy.get(k),put:async(k,v)=>copy.set(k,v),delete:async k=>copy.delete(k),list:async({prefix,limit})=>new Map([...copy].filter(([k])=>k.startsWith(prefix)).slice(0,limit))});data=copy;return result;});tail=run.catch(()=>{});return run;}};
}
const redirectUri='https://client.example/callback',clientId='registered-client',verifier='a'.repeat(43);
async function setup(){
 const storage=memory(),clients=new Map([[clientId,[redirectUri]],['other-client',[redirectUri]]]);
 const grants=new BrowserMcpGrants(storage,'accountA',{clients}),other=new BrowserMcpGrants(storage,'accountB',{clients});
 const codeChallenge=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))).toString('base64url');
 const input={clientId,redirectUri,resource:MCP_RESOURCE,scopes:['browser:read'],codeChallenge};
 const {code}=await grants.issue(input,1000);
 return {grants,other,input,exchange:{code,clientId,redirectUri,resource:MCP_RESOURCE,verifier}};
}
test('authorization codes are bound to account, registered client, redirect, resource and PKCE',async()=>{
 const f=await setup();
 for(const change of [{clientId:'other-client'},{redirectUri:'https://evil.example/'},{resource:'https://other.example/mcp'},{verifier:'b'.repeat(43)}])await assert.rejects(f.grants.redeem({...f.exchange,...change},1001));
 await assert.rejects(f.other.redeem(f.exchange,1001));
 const results=await Promise.allSettled([f.grants.redeem(f.exchange,1001),f.grants.redeem(f.exchange,1001)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 const {access_token,scope}=results.find(r=>r.status==='fulfilled').value;
 assert.equal(scope,'browser:read');
 const identity=await f.grants.verify(access_token,MCP_RESOURCE,1002);assert.match(identity.connectionId,/^[a-f0-9]{32}$/);assert.deepEqual({...identity,connectionId:undefined},{kind:'mcp',owner:'accountA',clientId,connectionId:undefined,scopes:['browser:read']});
 assert.equal(await f.other.verify(access_token,MCP_RESOURCE,1002),null);
 assert.equal(await f.grants.verify(access_token,'https://other.example/mcp',1002),null);
 assert.equal(await f.grants.verify(access_token,MCP_RESOURCE,3601001),null);
 assert.equal(await f.grants.revoke(access_token),true);
 assert.equal(await f.grants.verify(access_token,MCP_RESOURCE,1002),null);
});
test('invalid scopes, unregistered redirects and expired grants fail closed',async()=>{
 const f=await setup();
 await assert.rejects(f.grants.issue({...f.input,scopes:['browser:read','admin']},1000));
 await assert.rejects(f.grants.issue({...f.input,redirectUri:'https://client.example/other'},1000));
 await assert.rejects(f.grants.redeem(f.exchange,121000));
});

test('refresh rotates both credentials and replay revokes the connection',async()=>{
 const f=await setup(),first=await f.grants.redeem(f.exchange,1001);
 const request={refreshToken:first.refresh_token,clientId,resource:MCP_RESOURCE};
 await assert.rejects(f.grants.refresh({...request,clientId:'other-client'},1002));
 const second=await f.grants.refresh(request,1002);
 assert.notEqual(first.access_token,second.access_token);
 assert.notEqual(first.refresh_token,second.refresh_token);
 assert.equal(await f.grants.verify(first.access_token,MCP_RESOURCE,1003),null);
 assert.ok(await f.grants.verify(second.access_token,MCP_RESOURCE,1003));
 await assert.rejects(f.grants.refresh(request,1003));
 assert.equal(await f.grants.verify(second.access_token,MCP_RESOURCE,1004),null);
 assert.deepEqual(await f.grants.list(1004),[]);
});
test('customer connection listing contains metadata only and revocation invalidates renewal',async()=>{
 const f=await setup(),issued=await f.grants.redeem(f.exchange,1001);
 const rows=await f.grants.list(1002);assert.equal(rows.length,1);
 assert.deepEqual(Object.keys(rows[0]).sort(),['accessExpiresAt','clientId','createdAt','expiresAt','id','scopes']);
 assert.deepEqual(await f.other.list(1002),[]);
 assert.equal(await f.grants.revokeConnection(rows[0].id),true);
 assert.equal(await f.grants.verify(issued.access_token,MCP_RESOURCE,1003),null);
 await assert.rejects(f.grants.refresh({refreshToken:issued.refresh_token,clientId,resource:MCP_RESOURCE},1003));
});
test('refresh has an absolute seven-day lifetime and cannot widen permissions',async()=>{
 const f=await setup(),issued=await f.grants.redeem(f.exchange,1001);
 const renewed=await f.grants.refresh({refreshToken:issued.refresh_token,clientId,resource:MCP_RESOURCE},3601002);
 assert.equal(renewed.scope,'browser:read');
 await assert.rejects(f.grants.refresh({refreshToken:renewed.refresh_token,clientId,resource:MCP_RESOURCE},1001+7*86400000));
});

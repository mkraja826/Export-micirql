import test from 'node:test';
import assert from 'node:assert/strict';
import {createAccountGateway} from '../src/browser-account-gateway.js';
function setup(identity,verified=true){
 const calls=[];
 const gateway=createAccountGateway({authenticate:async()=>identity,now:()=>1000,resolveAccount:async owner=>({
 pairing:{verify:async()=>verified},
 leases:{claim:async(...args)=>{calls.push(['claim',owner,...args]);return {id:args[0]};},update:async(...args)=>{calls.push(['update',owner,...args]);return {ok:true};}}
 })});
 const send=(path,body)=>gateway(new Request('https://tools.micirql.com/api/browser/'+path,{method:'POST',body:JSON.stringify(body)}));
 return {calls,send};
}
test('unauthenticated and invalid devices cannot claim jobs',async()=>{
 for(const [identity,verified] of [[null,false],[{kind:'device',owner:'a',deviceId:'d',token:'t'},false],[{kind:'session',owner:'a'},true]]){
  const {send,calls}=setup(identity,verified);
  assert.ok([401,403].includes((await send('job/claim',{id:'j'})).status));assert.equal(calls.length,0);
 }
});
test('verified device claim and update use authenticated identity',async()=>{
 const {send,calls}=setup({kind:'device',owner:'a',deviceId:'d',token:'t'});
 assert.equal((await send('job/claim',{id:'j',owner:'b',deviceId:'other'})).status,200);
 assert.deepEqual(calls[0],['claim','a','j','d',1000]);
 assert.equal((await send('job/update',{id:'j',fence:'f',action:'heartbeat',revision:1,owner:'b'})).status,200);
 assert.equal(calls[1][1],'a');assert.equal(calls[1][3],'d');assert.equal(calls[1][4],'f');
});

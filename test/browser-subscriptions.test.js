import test from 'node:test';
import assert from 'node:assert/strict';
import {BrowserSubscriptions} from '../src/browser-subscriptions.js';
import {BrowserUsage} from '../src/browser-usage.js';
function memory(){
 let data=new Map(),tail=Promise.resolve();
 return {transaction(fn){const run=tail.then(async()=>{const copy=structuredClone(data);const result=await fn({get:async k=>copy.get(k),put:async(k,v)=>copy.set(k,v),delete:async k=>copy.delete(k)});data=copy;return result;});tail=run.catch(()=>{});return run;}};
}
const now=Date.UTC(2026,11,3),day=86400000,owner='accountA';
const fixture=()=>{const storage=memory();return {subscriptions:new BrowserSubscriptions(storage,{prices:new Map([['testpay:price_basic','basic'],['testpay:price_pro','pro']])}),usage:new BrowserUsage(storage)};};
const snapshot=(extra={})=>({provider:'testpay',subscriptionId:'sub_one',priceId:'price_basic',revision:1,status:'active',paidThrough:now+30*day,...extra});
test('only bound subscription and mapped price can activate paid quota',async()=>{
 const {subscriptions:s,usage:u}=fixture();
 assert.equal((await u.get(owner,now)).plan,'free');
 await assert.rejects(s.applyVerifiedSnapshot(owner,snapshot(),now));
 await s.bind(owner,{provider:'testpay',subscriptionId:'sub_one'},now);
 await assert.rejects(s.bind(owner,{provider:'testpay',subscriptionId:'sub_other'},now));
 await assert.rejects(s.applyVerifiedSnapshot(owner,snapshot({priceId:'unknown'}),now));
 await assert.rejects(s.applyVerifiedSnapshot('accountB',snapshot(),now));
 await assert.rejects(s.applyVerifiedSnapshot(owner,snapshot({subscriptionId:'sub_other'}),now));
 await assert.rejects(s.applyVerifiedSnapshot(owner,snapshot({plan:'agency'}),now));
 assert.equal((await s.applyVerifiedSnapshot(owner,snapshot(),now)).plan,'basic');
 assert.equal((await u.get(owner,now)).limit,50);
 assert.equal((await u.get('accountB',now)).limit,5);
});
test('renewal and upgrade do not reset usage; cancellation preserves paid-through access',async()=>{
 const {subscriptions:s,usage:u}=fixture();
 await s.bind(owner,{provider:'testpay',subscriptionId:'sub_one'},now);
 await s.applyVerifiedSnapshot(owner,snapshot(),now);
 await u.storage.transaction(tx=>u.consume(tx,owner,'complete',now));
 await s.applyVerifiedSnapshot(owner,snapshot({revision:2,priceId:'price_pro',paidThrough:now+60*day}),now+1);
 assert.equal((await u.get(owner,now+1)).limit,300);
 assert.equal((await u.get(owner,now+1)).completed,1);
 await s.applyVerifiedSnapshot(owner,snapshot({revision:3,priceId:'price_pro',status:'cancel_at_period_end'}),now+2);
 assert.equal((await u.get(owner,now+2)).plan,'pro');
 assert.equal((await u.get(owner,now+30*day)).plan,'free');
 assert.equal((await s.status(owner,now+30*day)).accessActive,false);
});
test('reversal removes entitlement; stale and duplicate snapshots cannot reactivate it',async()=>{
 const {subscriptions:s,usage:u}=fixture();
 await s.bind(owner,{provider:'testpay',subscriptionId:'sub_one'},now);
 const initial=snapshot();
 await s.applyVerifiedSnapshot(owner,initial,now);
 const reversed=snapshot({revision:2,status:'refunded'});
 assert.equal((await s.applyVerifiedSnapshot(owner,reversed,now+1)).plan,'free');
 assert.deepEqual(await s.applyVerifiedSnapshot(owner,initial,now+2),{applied:false,reason:'stale'});
 assert.deepEqual(await s.applyVerifiedSnapshot(owner,reversed,now+2),{applied:false,reason:'duplicate'});
 await assert.rejects(s.applyVerifiedSnapshot(owner,snapshot({revision:2}),now+2));
 assert.equal((await u.get(owner,now+2)).limit,5);
});
test('past due, disputed, cancelled and expired snapshots do not grant paid access',async()=>{
 for(const status of ['past_due','disputed','cancelled']){
  const {subscriptions:s,usage:u}=fixture();
  await s.bind(owner,{provider:'testpay',subscriptionId:'sub_one'},now);
  await s.applyVerifiedSnapshot(owner,snapshot(),now);
  await s.applyVerifiedSnapshot(owner,snapshot({revision:2,status}),now+1);
  assert.equal((await u.get(owner,now+1)).plan,'free');
 }
 const {subscriptions:s,usage:u}=fixture();
 await s.bind(owner,{provider:'testpay',subscriptionId:'sub_one'},now);
 await s.applyVerifiedSnapshot(owner,snapshot({paidThrough:now}),now);
 assert.equal((await u.get(owner,now)).plan,'free');
 await assert.rejects(s.applyVerifiedSnapshot(owner,snapshot({revision:2,paidThrough:now+371*day}),now));
});

import {BrowserPairing} from '../src/browser-pairing.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {BrowserJobStore} from '../src/browser-job-store.js';
import {BrowserJobLeases} from '../src/browser-job-leases.js';
import {validateCurrentTabEvidence} from '../src/browser-current-tab-evidence.js';
function memory(){
 let data=new Map(),tail=Promise.resolve();
 return {transaction(fn){const run=tail.then(async()=>{const copy=structuredClone(data);const result=await fn({get:async k=>copy.get(k),put:async(k,v)=>copy.set(k,v),delete:async k=>copy.delete(k),list:async({prefix,limit})=>new Map([...copy].filter(([k])=>k.startsWith(prefix)).slice(0,limit))});data=copy;return result;});tail=run.catch(()=>{});return run;}};
}
const owner='a',id='job',url='https://example.com/',connectionId='a'.repeat(32);
const evidence={headings:4,h1:1,images:5,imagesMissingAlt:2,links:10,hasTitle:true,hasDescription:false,hasViewport:true,horizontalOverflow:false,viewportWidth:1440};
test('summary allows only bounded numeric and boolean structural evidence',()=>{
 assert.deepEqual(validateCurrentTabEvidence(evidence),evidence);
 for(const bad of [{...evidence,html:'private'},{...evidence,h1:5},{...evidence,imagesMissingAlt:6},{...evidence,viewportWidth:0},{...evidence,links:10001},{...evidence,hasTitle:'yes'}])assert.throws(()=>validateCurrentTabEvidence(bad));
});
test('current-tab requests cannot use generic browser leases and require explicit sharing',async()=>{
 const storage=memory(),jobs=new BrowserJobStore(storage),leases=new BrowserJobLeases(storage,owner);
 await jobs.createCurrentTab({owner,id,url,connectionId,now:1000});
 assert.equal((await jobs.pendingCurrentTabs(owner,1001)).length,1);
 assert.deepEqual(await jobs.pendingCurrentTabs('other',1001),[]);
 await assert.rejects(leases.claim(id,'device',1001));
 const report={revision:0,url,evidence,shareApproved:true};
 await assert.rejects(jobs.completeCurrentTab(owner,id,{...report,shareApproved:false},1001));
 await assert.rejects(jobs.completeCurrentTab(owner,id,{...report,url:'https://other.example/'},1001));
 await assert.rejects(jobs.completeCurrentTab('other',id,report,1001));
 const completed=await Promise.allSettled([jobs.completeCurrentTab(owner,id,report,1001),jobs.completeCurrentTab(owner,id,report,1001)]);
 assert.equal(completed.filter(r=>r.status==='fulfilled').length,1);
 const stored=await jobs.get(owner,id);assert.equal(stored.state,'completed');assert.deepEqual(stored.summary,evidence);
 assert.deepEqual(await jobs.pendingCurrentTabs(owner,1002),[]);
});
test('expired and conflicting requests fail closed',async()=>{
 const jobs=new BrowserJobStore(memory());
 await jobs.createCurrentTab({owner,id,url,connectionId,now:1000});
 await assert.rejects(jobs.createCurrentTab({owner,id,url,connectionId:'b'.repeat(32),now:1001}));
 await assert.rejects(jobs.createCurrentTab({owner,id:'login',url:'https://example.com/login',connectionId,now:1001}));
 await assert.rejects(jobs.completeCurrentTab(owner,id,{revision:0,url,evidence,shareApproved:true},901000));
});

test('device revocation after gateway validation prevents transactional evidence acceptance',async()=>{
 const storage=memory(),jobs=new BrowserJobStore(storage,{usageEnabled:true}),pairing=new BrowserPairing(storage,owner);
 const invite=await pairing.issue(1000),device=await pairing.redeem(invite.code,'device',1001);
 await jobs.createCurrentTab({owner,id,url,connectionId,now:1002});
 const check=await pairing.credentialCheck('device',device.token);
 assert.equal(await pairing.verify('device',device.token,1003),true);
 await pairing.revoke('device');
 await assert.rejects(jobs.completeCurrentTab(owner,id,{revision:0,url,evidence,shareApproved:true},1004,check),/Device unavailable/);
 assert.equal((await jobs.get(owner,id)).state,'queued');
 const next=await pairing.issue(1005),fresh=await pairing.redeem(next.code,'device',1006);
 await jobs.completeCurrentTab(owner,id,{revision:0,url,evidence,shareApproved:true},1007,await pairing.credentialCheck('device',fresh.token));
 assert.equal((await jobs.get(owner,id)).state,'completed');
});

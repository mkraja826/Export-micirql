import test from 'node:test';
import assert from 'node:assert/strict';
import {createOpenTabInspector} from '../extension/local-job-executor.js';
function fixture(){
 let tab={active:true,incognito:false,status:'complete',url:'https://example.com/'},documentId='doc-1',calls=0,afterRead;
 const inspector=createOpenTabInspector({chromeApi:{
  tabs:{get:async()=>({...tab})},
  webNavigation:{getFrame:async()=>({url:tab.url,documentId,documentLifecycle:'active'})},
  scripting:{executeScript:async options=>{
   calls++;assert.deepEqual(options.target,{tabId:7,documentIds:['doc-1']});
   assert.equal(options.world,'ISOLATED');
   assert.deepEqual(options.args,['https://example.com/']);
   afterRead?.();
   return [{frameId:0,documentId:'doc-1',result:{h1:1,hasTitle:true}}];
  }}
 }});
 return {inspector,calls:()=>calls,changeDocument:()=>{documentId='doc-2';},changeTab:changes=>Object.assign(tab,changes),afterRead:fn=>{afterRead=fn;}};
}
test('explicit single-use approval returns partial structural evidence without navigation',async()=>{
 const f=fixture(),scope=await f.inspector.prepare(7);
 const report=await f.inspector.inspect(scope);
 assert.equal(report.state,'partial');assert.equal(report.execution,'existing-tab-read-only');assert.equal(f.calls(),1);
 await assert.rejects(f.inspector.inspect(scope));assert.equal(f.calls(),1);
});
test('forged approval or changed document rejected before reading',async()=>{
 const f=fixture(),scope=await f.inspector.prepare(7);
 await assert.rejects(f.inspector.inspect({...scope}));assert.equal(f.calls(),0);
 const next=await f.inspector.prepare(7);f.changeDocument();
 await assert.rejects(f.inspector.inspect(next));assert.equal(f.calls(),0);
});
test('navigation during inspection discards result',async()=>{
 const f=fixture(),scope=await f.inspector.prepare(7);
 f.afterRead(f.changeDocument);await assert.rejects(f.inspector.inspect(scope));assert.equal(f.calls(),1);
});
test('incognito, pending navigation and sensitive URLs fail closed',async()=>{
 for(const change of [{incognito:true},{pendingUrl:'https://example.com/next'},{active:false},{url:'https://example.com/login'}]){
  const f=fixture();f.changeTab(change);await assert.rejects(f.inspector.prepare(7));assert.equal(f.calls(),0);
 }
});

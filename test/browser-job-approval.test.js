import test from 'node:test';
import assert from 'node:assert/strict';
import {createApprovalBroker} from '../extension/job-approval.js';
const make=()=>createApprovalBroker({randomId:()=> 'approval-1'});
test('approval snapshot is isolated and decision is single use',async()=>{
 const b=make(),scope={tool:'seo',url:'https://example.com/',widths:[375]};
 const p=b.approve(scope);scope.url='https://other.example/';
 const view=b.inspect();assert.equal(view.scope.url,'https://example.com/');
 view.scope.widths.push(768);assert.deepEqual(b.inspect().scope.widths,[375]);
 assert.equal(b.decide('wrong',true),false);
 assert.equal(b.decide(view.id,true),true);assert.equal(await p,true);
 assert.equal(b.decide(view.id,true),false);
});
test('concurrent approval fails closed and abort denies',async()=>{
 const b=make(),c=new AbortController(),p=b.approve({tool:'seo'},c.signal);
 assert.equal(await b.approve({tool:'qa'}),false);c.abort();
 assert.equal(await p,false);assert.equal(b.inspect(),null);
});
test('explicit denial and cancellation',async()=>{
 const b=make();let p=b.approve({tool:'seo'});b.decide(b.inspect().id,false);assert.equal(await p,false);
 p=b.approve({tool:'seo'});b.cancel();assert.equal(await p,false);
});

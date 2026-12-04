import test from 'node:test';
import assert from 'node:assert/strict';
import {createJob,transitionJob} from '../src/browser-job-lifecycle.js';
const make=()=>createJob({id:'job1',owner:'tenant1',request:{tool:'seo',url:'https://example.com/'},now:1000,ttl:5000});
const step=(job,action,extra={})=>transitionJob(job,{owner:'tenant1',revision:job.revision,now:job.updatedAt+1,action,...extra});
test('queued to running to completed with monotonic progress',()=>{
 let job=step(make(),'start');
 job=step(job,'progress',{progress:40});
 assert.throws(()=>step(job,'progress',{progress:39}));
 job=step(job,'complete',{resultRef:'report_1'});
 assert.equal(job.state,'completed');assert.equal(job.progress,100);
 assert.throws(()=>step(job,'cancel'));
});
test('ownership and revision conflicts rejected',()=>{
 const job=make();
 assert.throws(()=>step(job,'start',{owner:'tenant2'}));
 assert.throws(()=>step(job,'start',{revision:99}));
 assert.throws(()=>step(job,'complete',{resultRef:'r'}));
});
test('cancellation, expiry and failure are terminal',()=>{
 assert.equal(step(make(),'cancel').state,'cancelled');
 assert.equal(step(make(),'start',{now:6000}).state,'expired');
 assert.equal(step(step(make(),'start'),'fail',{errorCode:'BROWSER_OFFLINE'}).state,'failed');
});

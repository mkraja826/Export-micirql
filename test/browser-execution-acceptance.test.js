import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from './helpers/extension-vm.js';
import {createJobClient} from '../extension/job-client.js';
import {createLocalExecutor} from '../extension/local-job-executor.js';
import {createInspectionAdapters} from '../extension/inspection-adapters.js';
import {createApprovalBroker} from '../extension/job-approval.js';
const request={version:1,execution:'browser-local',tool:'seo',url:'https://example.com/',maxPages:1,widths:[375]};
function setup({scope=request,allowed=true}={}){
 let revision=0,reads=0,saved=[];
 const events=[];
 const client=createJobClient({origin:'https://tools.micirql.com',owner:'account',deviceId:'device',token:'test-token',fetcher:async(url,options)=>{
  assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');
  const body=JSON.parse(options.body);
  if(url.pathname.endsWith('/claim'))return Response.json({id:'job',revision,lease:{device:'device',fence:'fence'},request:scope});
  assert.equal(body.revision,revision);assert.equal(body.fence,'fence');
  events.push(body);return Response.json({id:'job',revision:++revision,state:body.action==='complete'?'completed':'running'});
 }});
 const broker=createApprovalBroker();
 const execute=createLocalExecutor({client,owner:'account',store:{async save(owner,report){saved.push({owner,report});return 'report';}},
  adapters:createInspectionAdapters({handlers:new Map([['READ_SEO_HTML',async()=>{reads++;return {ok:true,title:'Example'};}]])}),
  approve:(scope,signal)=>{const p=broker.approve(scope,signal);assert.equal(reads,0);broker.decide(broker.inspect().id,allowed);return p;}});
 return {execute,events,saved,reads:()=>reads};
}
test('approved job traverses real transport and adapters with explicit partial evidence',async()=>{
 const h=setup(),result=await h.execute('job');
 assert.equal(result.state,'completed');assert.equal(h.reads(),1);assert.equal(h.saved.length,1);
 assert.equal(h.saved[0].owner,'account');assert.equal(h.saved[0].report.evidence.state,'partial');
 assert.deepEqual(h.saved[0].report.evidence.sections.map(x=>x.state),['partial','not_run']);
 assert.equal(h.events.at(-1).resultRef,'report');
});
test('denied or malformed assignment cannot reach a collector or persistence',async()=>{
 for(const options of [{allowed:false},{scope:{...request,url:'http://127.0.0.1/'}},{scope:{...request,widths:[999]}},{scope:{...request,maxPages:61}},{scope:{...request,extra:true}}]){
  const h=setup(options);await assert.rejects(h.execute('job'));
  assert.equal(h.reads(),0);assert.equal(h.saved.length,0);assert.equal(h.events.at(-1).action,'fail');
 }
});
test('service worker rejects approval decisions from content scripts and other extension pages',async()=>{
 let listener;
 const popup='chrome-extension://test/popup.html';
 const chrome={runtime:{id:'test',getURL:()=>popup,onMessage:{addListener(fn){listener=fn;}}}};
 const context={chrome,URL,Promise,setTimeout,clearTimeout,console};
 const source=readFileSync(new URL('../extension/background.js',import.meta.url),'utf8');
 runInNewContext(source+'\nthis.broker=commercialApproval;',context);
 const p=context.broker.approve(request);
 try{
  const id=context.broker.inspect().id;
  const send=(sender,type='COMMERCIAL_APPROVAL_DECIDE')=>{let response;listener({type,id,allowed:true},sender,r=>{response=r;});return response;};
  assert.equal(send({id:'test',url:popup,tab:{id:1}}),undefined);
  assert.equal(send({id:'test',url:'chrome-extension://test/other.html'}),undefined);
  assert.equal(send({id:'other',url:popup}),undefined);
  assert.equal(send({id:'test',url:popup},'COMMERCIAL_APPROVAL_INSPECT').approval.id,id);
  assert.equal(send({id:'test',url:popup}).ok,true);
  assert.equal(await p,true);
  assert.equal(send({id:'test',url:popup}).ok,false);
 }finally{context.broker.cancel();}
});

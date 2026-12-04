// Real unpacked Chromium extension, real popup DOM and isolated-world collector.
// Only the account HTTP transport and public target document are fixtures.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import {tmpdir} from 'node:os';
const extension=resolve('extension'),profile=await mkdtemp(resolve(tmpdir(),'micirql-commercial-'));
const url='https://fixture.example/',connectionId='a'.repeat(32),secret='PRIVATE_FIXTURE_TEXT';
let context;
try{
 context=await chromium.launchPersistentContext(profile,{channel:'chromium',headless:true,args:['--disable-extensions-except='+extension,'--load-extension='+extension]});
 context.setDefaultTimeout(12000);
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker',{timeout:20000});
 const extensionId=new URL(worker.url()).hostname;
 await context.route('https://fixture.example/**',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="en"><head><title>'+secret+'</title><meta name="viewport" content="width=device-width"></head><body><main><h1>'+secret+'</h1><div id="dup"></div><div id="dup"></div><a href="#missing">Missing</a><input value="'+secret+'"></main></body></html>'}));
 const popup=await context.newPage(),errors=[];
 popup.on('pageerror',error=>errors.push(error.message));
 await popup.goto('chrome-extension://'+extensionId+'/popup.html');
 // Controlled HTTP transport only; actual Chrome storage, tabs, webNavigation,
 // scripting and popup listeners are used unmodified.
 await popup.evaluate(({url,connectionId})=>{
  globalThis.__calls=[];globalThis.__rejectShare=false;
  globalThis.fetch=async(input,options)=>{
   const target=new URL(input),body=JSON.parse(options.body);
   if(target.origin!=='https://tools.micirql.com'||options.method!=='POST'||options.credentials!=='omit'||options.redirect!=='error')throw Error('Unexpected transport');
   const action=target.pathname.slice('/api/browser/'.length);
   globalThis.__calls.push({action,body});
   if(action==='pair/redeem')return Response.json({deviceId:body.deviceId,token:'b'.repeat(64),expiresAt:Date.now()+3600000});
   if(action==='device/status')return Response.json({connected:true});
   if(action==='current-tab/pending')return Response.json({jobs:[{id:'test-job',url,revision:0,expiresAt:Date.now()+600000,clientId:'fixture-client',connectionId}]});
   if(action==='current-tab/complete')return globalThis.__rejectShare?Response.json({error:'REQUEST_REJECTED'},{status:400}):Response.json({id:body.id,state:'completed',revision:2});
   throw Error('Unexpected fixture request');
  };
 },{url,connectionId});
 const click=id=>popup.evaluate(id=>document.getElementById(id).click(),id);
 const waitText=(id,part)=>popup.waitForFunction(({id,part})=>document.getElementById(id).textContent.includes(part),{id,part},{polling:100});
 const waitEnabled=id=>popup.waitForFunction(id=>!document.getElementById(id).disabled,id,{polling:100});
 const shares=()=>popup.evaluate(()=>globalThis.__calls.filter(x=>x.action==='current-tab/complete'));
 const target=await context.newPage();await target.goto(url,{waitUntil:'load'});
 async function activateTarget(){
  const active=await popup.evaluate(async url=>{const tabs=await chrome.tabs.query({});const tab=tabs.find(t=>t.url===url);if(!tab)throw Error('Fixture tab missing');await chrome.tabs.update(tab.id,{active:true});return (await chrome.tabs.query({active:true,currentWindow:true}))[0]?.url;},url);
  assert.equal(active,url);
 }
 await popup.evaluate(()=>{document.getElementById('pairOwner').value='accountA';document.getElementById('pairCode').value='a'.repeat(64);document.getElementById('pairDevice').requestSubmit();});
 await waitText('pairStatus','Paired for this browser session');await waitEnabled('pairSubmit');
 assert.equal(await popup.evaluate(async()=>!!(await chrome.storage.session.get('micirqlDeviceSession')).micirqlDeviceSession),true);
 async function collect(){
  await click('loadCurrentTabJobs');await waitText('currentTabJobStatus','Select a request');await waitEnabled('reviewCurrentTabJob');
  await activateTarget();await click('reviewCurrentTabJob');await waitText('currentTabJobStatus','recipient fixture-client');await waitEnabled('runCurrentTabJob');
  await click('runCurrentTabJob');await waitText('currentTabJobStatus','Review the exact measurements');await waitEnabled('shareCurrentTabJob');
  const evidence=JSON.parse(await popup.locator('#currentTabJobEvidence').textContent());
  assert.equal(evidence.h1,1);assert.equal(evidence.technical.duplicateIdElements,1);
  assert.equal(evidence.technical.unresolvedFragmentLinks,1);assert.equal(JSON.stringify(evidence).includes(secret),false);
 }
 await collect();assert.equal((await shares()).length,0);
 await click('shareCurrentTabJob');await waitText('currentTabJobStatus','Measurements shared');
 const sent=(await shares())[0].body;
 assert.equal(sent.connectionId,connectionId);assert.equal(sent.shareApproved,true);assert.equal(sent.url,url);
 await collect();await popup.evaluate(()=>{globalThis.__rejectShare=true;});await click('shareCurrentTabJob');
 await waitText('currentTabJobStatus','Pairing request rejected');
 assert.equal(await popup.locator('#shareCurrentTabJob').getAttribute('hidden'),'');
 await popup.evaluate(()=>{globalThis.__rejectShare=false;});
 await collect();
 const before=(await shares()).length;
 await popup.evaluate(async()=>{const key='micirqlDeviceSession',old=(await chrome.storage.session.get(key))[key];await chrome.storage.session.set({[key]:{...old,owner:'accountB'}});});
 await waitText('currentTabJobStatus','Browser pairing changed');
 assert.equal(await popup.locator('#shareCurrentTabJob').getAttribute('hidden'),'');
 await click('shareCurrentTabJob');assert.equal((await shares()).length,before);
 await popup.evaluate(async()=>{const key='micirqlDeviceSession',old=(await chrome.storage.session.get(key))[key];await chrome.storage.session.set({[key]:{...old,expiresAt:Date.now()-1}});});
 await click('loadCurrentTabJobs');await waitText('currentTabJobStatus','Pair your browser first');
 assert.equal((await shares()).length,before);
 assert.deepEqual(errors,[]);
 console.log('Commercial extension acceptance: pairing, real DOM collection, explicit sharing, rejected submission, changed and expired credentials passed (fixture account service).');
}finally{if(context)await context.close();await rm(profile,{recursive:true,force:true});}

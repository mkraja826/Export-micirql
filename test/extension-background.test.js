import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from './helpers/extension-vm.js';

const background=readFileSync(new URL('../extension/background.js',import.meta.url),'utf8');
function harness({finalUrl='https://example.com/landing',dom={tooLarge:false,html:'<html><head></head><body></body></html>'}}={}){
 let listener,removed=0,scriptCalls=0,created=0;
 const chrome={
  runtime:{id:'micirql-extension',onMessage:{addListener(fn){listener=fn}}},
  tabs:{
   onUpdated:{addListener(){},removeListener(){}},
   async create(){created++;return {id:12,status:'complete'}},
   async get(){return {id:12,status:'complete',url:finalUrl}},
   async remove(){removed++}
  },
  scripting:{async executeScript(){scriptCalls++;return [{result:dom}]}},
 };
 runInNewContext(background,{chrome,URL,Promise,setTimeout,clearTimeout,console});
 const send=(url)=>new Promise((resolve,reject)=>{
  const result=listener({type:'READ_SEO_HTML',url},{id:'micirql-extension',tab:{url:'https://tools.micirql.com/tools/seo/'},url:'https://tools.micirql.com/tools/seo/'},resolve);
  if(result!==true)reject(Error('Request was not accepted'));
 });
 return {send,stats:()=>({removed,created,scriptCalls})};
}

test('HTML inspection returns the final same-origin URL and closes its tab',async()=>{
 const h=harness();
 const result=await h.send('https://example.com/');
 assert.equal(result.ok,true);
 assert.equal(result.url,'https://example.com/landing');
 assert.deepEqual(h.stats(),{removed:1,created:1,scriptCalls:1});
});

test('HTML inspection rejects cross-origin redirects before reading HTML',async()=>{
 const h=harness({finalUrl:'https://login.other-site.test/'});
 const result=await h.send('https://example.com/');
 assert.equal(result.ok,false);
 assert.match(result.error,/redirected to a different origin/i);
 assert.deepEqual(h.stats(),{removed:1,created:1,scriptCalls:0});
});

test('HTML inspection accepts bounded partial results for oversized DOM',async()=>{
 const h=harness({dom:{partial:true,originalLength:1000000,html:'<html><head></head><body><h1>Test</h1></body></html>'}});
 const result=await h.send('https://example.com/');
 assert.equal(result.ok,true);
 assert.equal(result.partial,true);
 assert.equal(result.originalLength,1000000);
 assert.equal(h.stats().removed,1);
});

test('HTML inspection rejects an empty HTML response',async()=>{
 const h=harness({dom:{tooLarge:false,html:''}});
 const result=await h.send('https://example.com/');
 assert.equal(result.ok,false);
 assert.match(result.error,/No HTML was returned/);
 assert.equal(h.stats().removed,1);
});

test('screenshot capture applies exactly the three supported viewport widths',async()=>{
 let listener,removed=0,detached=0;
 const commands=[];
 const chrome={
  runtime:{id:'micirql-extension',onMessage:{addListener(fn){listener=fn}}},
  storage:{local:{async set(){}}},
  tabs:{
   onUpdated:{addListener(){},removeListener(){}},
   async create(){return {id:41,status:'complete'}},
   async get(){return {id:41,status:'complete',url:'https://example.com/'}},
   async remove(){removed++}
  },
  debugger:{
   async attach(){},
   async detach(){detached++},
   async sendCommand(_target,method,params={}){
    commands.push({method,params});
    if(method==='Page.getLayoutMetrics')return {cssContentSize:{height:1200}};
    if(method==='Page.captureScreenshot')return {data:'YWJj'};
    return {};
   }
  }
 };
 runInNewContext(background,{chrome,URL,Promise,setTimeout,clearTimeout,console});
 const result=await new Promise(resolve=>{
  assert.equal(listener({type:'CAPTURE',url:'https://example.com/',pages:['https://example.com/'],widths:[375,768,1440],format:'png',returnImages:true},{id:'micirql-extension',tab:{url:'https://tools.micirql.com/tools/screenshots/'},url:'https://tools.micirql.com/tools/screenshots/'},resolve),true);
 });
 assert.equal(result.ok,true,result.error);
 assert.equal(result.count,3);
 assert.equal(result.images.length,3);
 assert.deepEqual(commands.filter(x=>x.method==='Emulation.setDeviceMetricsOverride').map(x=>x.params.width),[375,768,1440]);
 assert.deepEqual(commands.filter(x=>x.method==='Emulation.setDeviceMetricsOverride').map(x=>x.params.mobile),[true,false,false]);
 assert.deepEqual(commands.filter(x=>x.method==='Page.captureScreenshot').map(x=>x.params.clip.width),[375,768,1440]);
 assert.equal(commands.filter(x=>x.method==='Runtime.evaluate'&&x.params.expression.includes('visibleImages')).length,3,'Each width must warm up lazy-loaded images');
 assert.equal(commands.filter(x=>x.method==='Runtime.evaluate'&&x.params.expression.includes('pass<2')).length,3,'Each viewport gets a second scrolling pass');
 assert.equal(commands.filter(x=>x.method==='Runtime.evaluate'&&x.params.expression.includes("image.loading='eager'")).length,3,'Each viewport starts lazy image requests');
 assert.equal(commands.filter(x=>x.method==='Runtime.evaluate'&&x.params.expression.includes('animation.finish()')).length,3,'Each viewport settles finite reveal animations');
 const warmups=commands.map((item,index)=>item.method==='Runtime.evaluate'&&item.params.expression.includes('visibleImages')?index:-1).filter(index=>index>=0);
 const screenshots=commands.map((item,index)=>item.method==='Page.captureScreenshot'?index:-1).filter(index=>index>=0);
 assert.ok(warmups.every((index,i)=>index<screenshots[i]),'Warm-up must precede its screenshot');
 assert.deepEqual(Array.from(result.images,x=>x.name.includes('375px')?'375':x.name.includes('768px')?'768':'1440'),['375','768','1440']);
 assert.equal(detached,1);
 assert.equal(removed,1);
});

test('screenshot capture refuses cross-origin redirects and closes the temporary tab',async()=>{
 let listener,removed=0,detached=0,captured=0;
 const chrome={
  runtime:{id:'micirql-extension',onMessage:{addListener(fn){listener=fn}}},
  storage:{local:{async set(){}}},
  tabs:{
   onUpdated:{addListener(){},removeListener(){}},
   async create(){return {id:52,status:'complete'}},
   async get(){return {id:52,status:'complete',url:'https://unexpected-login.test/sign-in'}},
   async remove(){removed++}
  },
  debugger:{
   async attach(){},async detach(){detached++},
   async sendCommand(_target,method){
    if(method==='Page.captureScreenshot')captured++;
    return {};
   }
  }
 };
 runInNewContext(background,{chrome,URL,Promise,setTimeout,clearTimeout,console});
 const result=await new Promise(resolve=>{
  assert.equal(listener({type:'CAPTURE',url:'https://example.com/',pages:['https://example.com/'],widths:[375],format:'png',returnImages:true},{id:'micirql-extension',tab:{url:'https://tools.micirql.com/tools/screenshots/'},url:'https://tools.micirql.com/tools/screenshots/'},resolve),true);
 });
 assert.equal(result.ok,false);
 assert.match(result.error,/redirected outside/);
 assert.equal(captured,0);
 assert.equal(detached,1);
 assert.equal(removed,1);
});


test('tall pages are captured as bounded numbered segments',async()=>{
 let listener;const clips=[];
 const chrome={runtime:{id:'micirql-test',onMessage:{addListener(fn){listener=fn}}},storage:{local:{async set(){}}},
 tabs:{onUpdated:{addListener(){},removeListener(){}},async create(){return {id:71,status:'complete'}},async get(){return {id:71,status:'complete',url:'https://example.com/'}},async remove(){}},
 debugger:{async attach(){},async detach(){},async sendCommand(_t,method,params={}){
 if(method==='Page.getLayoutMetrics')return {cssContentSize:{height:25000}};
 if(method==='Page.captureScreenshot'){clips.push(params.clip);return {data:'YWJj'}};
 return {};
 }}};
 runInNewContext(background,{chrome,URL,Promise,setTimeout,clearTimeout,console});
 const result=await new Promise(resolve=>listener({type:'CAPTURE',url:'https://example.com/',pages:['https://example.com/'],widths:[375],format:'png',returnImages:true},{id:'micirql-test'},resolve));
 assert.equal(result.ok,true,result.error);
 assert.equal(result.count,3);
 assert.deepEqual(clips.map(x=>x.y),[0,12000,24000]);
 assert.deepEqual(clips.map(x=>x.height),[12000,12000,1000]);
 assert.match(result.images[0].name,/part-001-of-3/);
});


test('usable same-origin document recovers after load-event timeout',async()=>{
 const chrome={
  runtime:{onMessage:{addListener(){}}},
  tabs:{onUpdated:{addListener(){},removeListener(){}},async get(){return {url:'https://example.com/slow',status:'loading'}}},
  scripting:{async executeScript(){return [{result:'interactive'}]}}
 };
 const context={chrome,URL,Promise,setTimeout,clearTimeout};
 runInNewContext(background+'\nthis.recover=waitForUsableTab;',context);
 await context.recover(7,'https://example.com/slow',1);
});

test('load-event recovery rejects a different origin',async()=>{
 const chrome={
  runtime:{onMessage:{addListener(){}}},
  tabs:{onUpdated:{addListener(){},removeListener(){}},async get(){return {url:'https://other.test/login',status:'loading'}}},
  scripting:{async executeScript(){throw Error('Must not inspect cross-origin document')}}
 };
 const context={chrome,URL,Promise,setTimeout,clearTimeout};
 runInNewContext(background+'\nthis.recover=waitForUsableTab;',context);
 await assert.rejects(context.recover(7,'https://example.com/',1),/Page load timed out/);
});


test('page discovery shares guarded same-origin loading recovery',async()=>{
 let listener,removed=0;
 const chrome={
  runtime:{id:'micirql-extension',onMessage:{addListener(fn){listener=fn}}},
  tabs:{onUpdated:{addListener(){},removeListener(){}},
   async create(){return {id:101,status:'complete'}},
   async update(){return {id:101,status:'complete'}},
   async get(){return {id:101,status:'complete',url:'https://example.com/'}},
   async remove(){removed++}},
  scripting:{async executeScript(){return [{result:[]}]}}
 };
 runInNewContext(background,{chrome,URL,Promise,setTimeout,clearTimeout});
 const response=await new Promise(resolve=>listener({type:'DISCOVER_SUBPAGE',url:'https://example.com/'},{id:'micirql-extension'},resolve));
 assert.equal(response.ok,true,response.error);
 assert.deepEqual(Array.from(response.pages),['https://example.com/']);
 assert.equal(removed,1);
 assert.match(background,/await waitForUsableTab\(tab.id,page,25000\)/);
});

test('segmentation boundary at 12001px yields two contiguous clips for each viewport',async()=>{
 let listener;const clips=[];
 const chrome={runtime:{id:'micirql-test',onMessage:{addListener(fn){listener=fn}}},storage:{local:{async set(){}}},
 tabs:{onUpdated:{addListener(){},removeListener(){}},async create(){return {id:88,status:'complete'}},async get(){return {id:88,status:'complete',url:'https://example.com/'}},async remove(){}},
 debugger:{async attach(){},async detach(){},async sendCommand(_target,method,params={}){
 if(method==='Page.getLayoutMetrics')return {cssContentSize:{height:12001}};
 if(method==='Page.captureScreenshot'){clips.push(params.clip);return {data:'YWJj'};}
 return {};
 }}};
 runInNewContext(background,{chrome,URL,Promise,setTimeout,clearTimeout});
 const result=await new Promise(resolve=>listener({type:'CAPTURE',url:'https://example.com/',pages:['https://example.com/'],widths:[375,768,1440],format:'png',returnImages:true},{id:'micirql-test'},resolve));
 assert.equal(result.ok,true,result.error);
 assert.equal(result.count,6);
 assert.deepEqual(clips.map(x=>[x.width,x.y,x.height]),[[375,0,12000],[375,12000,1],[768,0,12000],[768,12000,1],[1440,0,12000],[1440,12000,1]]);
 assert.equal(new Set(result.images.map(x=>x.name)).size,6);
 assert.ok(result.images.every(x=>/-part-00[12]-of-2/.test(x.name)));
});

test('capture enforces the 60-page maximum before opening Chrome tabs',async()=>{
 let listener,created=0;
 const chrome={runtime:{id:'micirql-test',onMessage:{addListener(fn){listener=fn}}},storage:{local:{async set(){}}},
 tabs:{async create(){created++;throw Error('Simulated browser unavailable')}}};
 runInNewContext(background,{chrome,URL,Promise,setTimeout,clearTimeout});
 const pages=Array.from({length:61},(_,i)=>'https://example.com/page-'+i);
 const response=await new Promise(resolve=>listener({type:'CAPTURE',url:'https://example.com/',pages,widths:[375,768,1440],format:'jpeg',returnImages:true},{id:'micirql-test'},resolve));
 assert.equal(response.ok,false);
 assert.match(response.error,/no more than 60 pages/i);
 assert.equal(created,0);
});
test('60 unique pages pass batch validation before opening Chrome',async()=>{
 let listener,created=0;
 const chrome={runtime:{id:'micirql-test',onMessage:{addListener(fn){listener=fn}}},storage:{local:{async set(){}}},
 tabs:{async create(){created++;throw Error('Expected mock browser boundary')}}};
 runInNewContext(background,{chrome,URL,Promise,setTimeout,clearTimeout});
 const pages=Array.from({length:60},(_,i)=>'https://example.com/page-'+i);
 const response=await new Promise(resolve=>listener({type:'CAPTURE',url:'https://example.com/',pages,widths:[375,768,1440],format:'jpeg',returnImages:true},{id:'micirql-test'},resolve));
 assert.equal(response.ok,false);
 assert.match(response.error,/Expected mock browser boundary/);
 assert.equal(created,1);
});

test('partial viewport failure does not stop subsequent widths or pages',async()=>{
 let listener,current='https://example.com/',captures=0,removed=0;const progress=[];
 const chrome={runtime:{id:'micirql-test',onMessage:{addListener(fn){listener=fn}}},storage:{local:{async set(v){progress.push(v.captureProgress)}}},
 tabs:{onUpdated:{addListener(){},removeListener(){}},async create(){return {id:99,status:'complete'}},
 async update(_id,{url}){current=url;return {id:99,status:'complete'}},
 async get(){return {id:99,status:'complete',url:current}},async remove(){removed++}},
 debugger:{async attach(){},async detach(){},async sendCommand(_t,method,params={}){
 if(method==='Page.getLayoutMetrics')return {cssContentSize:{height:1000}};
 if(method==='Page.captureScreenshot'){captures++;if(current.endsWith('/')&&params.clip.width===375)throw Error('Simulated 375px capture error');return {data:'YWJj'};}
 return {};
 }}};
 runInNewContext(background,{chrome,URL,Promise,setTimeout,clearTimeout});
 const result=await new Promise(resolve=>listener({type:'CAPTURE',url:'https://example.com/',pages:['https://example.com/','https://example.com/contact'],widths:[375,768,1440],format:'png',returnImages:true},{id:'micirql-test'},resolve));
 assert.equal(result.ok,true,result.error);
 assert.equal(result.count,5);
 assert.equal(result.errors.length,1);
 assert.equal(result.errors[0].width,375);
 assert.equal(result.images.length,5);
 assert.equal(progress.at(-1).state,'complete');
 assert.equal(progress.at(-1).percent,100);
 assert.equal(removed,1);
 assert.ok(captures>=8,'Failed viewport receives three attempts before continuing');
});

test('HTTP evidence is unverified when response observation is unavailable',async()=>{
 const h=harness();
 const result=await h.send('https://example.com/');
 assert.equal(result.ok,true);
 assert.equal(result.httpEvidence.observed,false);
 assert.equal(result.httpEvidence.status,null);
 assert.equal(result.httpEvidence.finalUrl,'https://example.com/landing');
});

test('HTTP response listener captures status and X-Robots-Tag before page navigation',async()=>{
 let listener,headerListener,removed=false;
 const chrome={
  runtime:{id:'micirql-extension',onMessage:{addListener(fn){listener=fn}}},
  webRequest:{onHeadersReceived:{addListener(fn){headerListener=fn},removeListener(){removed=true}}},
  tabs:{
   onUpdated:{addListener(){},removeListener(){}},
   async create(){return {id:12,status:'loading'}},
   async update(){headerListener({tabId:12,type:'main_frame',statusCode:200,responseHeaders:[{name:'X-Robots-Tag',value:'noindex'},{name:'Content-Type',value:'text/html'}]});return {}},
   async get(){return {id:12,status:'complete',url:'https://example.com/final'}},
   async remove(){}
  },
  scripting:{async executeScript(){return [{result:{html:'<html><body>Test</body></html>'}}]}}
 };
 runInNewContext(background,{chrome,URL,Promise,setTimeout,clearTimeout,console});
 const result=await new Promise(resolve=>listener({type:'READ_SEO_HTML',url:'https://example.com/start'},{id:'micirql-extension',tab:{url:'https://tools.micirql.com/tools/seo/'},url:'https://tools.micirql.com/tools/seo/'},resolve));
 assert.equal(result.ok,true);
 assert.equal(result.httpEvidence.observed,true);
 assert.equal(result.httpEvidence.status,200);
 assert.equal(result.httpEvidence.headers['x-robots-tag'],'noindex');
 assert.equal(removed,true);
});

test('navigation failure returns unscored error with available HTTP observations',async()=>{
 let listener,headerListener,removed=false;
 const chrome={
  runtime:{id:'micirql-extension',onMessage:{addListener(fn){listener=fn}}},
  webRequest:{onHeadersReceived:{addListener(fn){headerListener=fn},removeListener(){removed=true}}},
  tabs:{
   onUpdated:{addListener(){},removeListener(){}},
   async create(){return {id:12,status:'loading'}},
   async update(){headerListener({tabId:12,type:'main_frame',url:'https://example.com/start',statusCode:302,responseHeaders:[{name:'Location',value:'/loop'}]});throw Error('Page load timed out')},
   async get(){return {id:12,status:'loading'}},
   async remove(){}
  },
  scripting:{async executeScript(){throw Error('Should not inspect failed navigation')}}
 };
 runInNewContext(background,{chrome,URL,Promise,setTimeout,clearTimeout,console});
 const result=await new Promise(resolve=>listener({type:'READ_SEO_HTML',url:'https://example.com/start'},{id:'micirql-extension',tab:{url:'https://tools.micirql.com/tools/seo/'},url:'https://tools.micirql.com/tools/seo/'},resolve));
 assert.equal(result.ok,false);
 assert.equal(result.classification,'navigation_timeout');
 assert.equal(result.httpEvidence.redirects.length,1);
 assert.equal(result.httpEvidence.status,null);
 assert.equal(removed,true);
});

test('real navigation event sequence captures redirect hops but keeps final headers separate',async()=>{
 let listener,headersListener,listenerRemoved=false,tabRemoved=false;
 const chrome={
  runtime:{id:'micirql-extension',onMessage:{addListener(fn){listener=fn}}},
  webRequest:{onHeadersReceived:{addListener(fn){headersListener=fn},removeListener(){listenerRemoved=true}}},
  tabs:{
   onUpdated:{addListener(){},removeListener(){}},
   async create(){return {id:18,status:'loading'}},
   async update(){
    headersListener({tabId:18,type:'main_frame',url:'https://example.com/start',statusCode:301,responseHeaders:[{name:'Location',value:'/middle'}]});
    headersListener({tabId:18,type:'main_frame',url:'https://example.com/middle',statusCode:302,responseHeaders:[{name:'Location',value:'/final'}]});
    headersListener({tabId:18,type:'main_frame',url:'https://example.com/final',statusCode:200,responseHeaders:[{name:'X-Robots-Tag',value:'noindex'},{name:'Content-Type',value:'text/html'}]});
   },
   async get(){return {id:18,status:'complete',url:'https://example.com/final'}},
   async remove(){tabRemoved=true}
  },
  scripting:{async executeScript(){return [{result:{html:'<html><head></head><body>Final</body></html>'}}]}}
 };
 runInNewContext(background,{chrome,URL,Promise,setTimeout,clearTimeout,console});
 const result=await new Promise(resolve=>listener({type:'READ_SEO_HTML',url:'https://example.com/start'},{id:'micirql-extension',tab:{url:'https://tools.micirql.com/tools/seo/'},url:'https://tools.micirql.com/tools/seo/'},resolve));
 assert.equal(result.ok,true,result.error);
 assert.equal(result.url,'https://example.com/final');
 assert.equal(result.httpEvidence.status,200);
 assert.equal(result.httpEvidence.redirects.length,2);
 assert.equal(result.httpEvidence.redirects[0].status,301);
 assert.equal(result.httpEvidence.redirects[1].location,'/final');
 assert.equal(result.httpEvidence.headers['x-robots-tag'],'noindex');
 assert.equal(Object.hasOwn(result.httpEvidence.headers,'location'),false);
 assert.equal(listenerRemoved,true);
 assert.equal(tabRemoved,true);
});


test('read-only QA checks navigation wiring and form controls without clicks, typing or submissions',async()=>{
 let listener,removed=0,detached=0,opened=0,mutations=0,viewport=375;
 const nav=(href,name,visible=true,reference='')=>({
  textContent:name,tabIndex:href===''?-1:0,getAttribute(key){return key==='href'?href:key==='aria-labelledby'?reference:null},
  getClientRects(){return visible?[{}]:[]},
  getBoundingClientRect(){return {width:href.startsWith('javascript:')?18:80,height:href.startsWith('javascript:')?20:32}},
  querySelector(){return null},
  click(){mutations++}
 });
 const navigation=[
  nav('#present','',true,'nav-name'),nav('#missing','Missing section'),
  nav('','Placeholder'),nav('javascript:void(0)','Script action'),nav('/products','',true,'missing-label'),
  nav('#hidden','Hidden',false)
 ];
 const field=(name,required)=>({
  required,labels:name?[{textContent:name}]:[],disabled:false,
  getAttribute(key){return key==='aria-labelledby'&&!name?'missing-field-label':null},
  getClientRects(){return [{}]},value:'PROTECTED_FIELD_VALUE'
 });
 const forms=[{querySelectorAll(selector){
  assert.equal(selector,'button:not([type])');
  return [{getClientRects:()=>[{}]},{getClientRects:()=>[]}];
 },submit(){mutations++}}];
 const button=(name,disabled=false)=>({textContent:name,disabled,getClientRects(){return [{}]},
  getAttribute(){return null},querySelector(){return null},click(){mutations++}});
 const buttons=[button(''),button('Submit'),button('Disabled',true)];
 const customControls=[
  {tabIndex:-1,getClientRects(){return [{}]},getAttribute(){return null}},
  {tabIndex:0,getClientRects(){return [{}]},getAttribute(){return null}}
 ];
 const document={
  documentElement:{scrollWidth:1100},body:{scrollWidth:1050},forms,
  querySelectorAll(selector){
   if(selector==='nav a,[role="navigation"] a')return navigation;
   if(selector==='input:not([type=hidden]),select,textarea')return [field('name',true),field('',false)];
   if(selector==='button')return buttons;
   if(selector==='[role="button"],[role="link"]')return customControls;
   throw Error('Unexpected query: '+selector);
  },
  getElementById(id){return id==='present'?{}:id==='nav-name'?{textContent:'Visit section'}:null}
 };
 const pageWindow={get innerWidth(){return viewport}};
 const chrome={
  runtime:{id:'micirql-extension',onMessage:{addListener(fn){listener=fn}}},
  tabs:{onUpdated:{addListener(){},removeListener(){}},
   async create(){opened++;return {id:55,status:'complete'}},
   async get(){return {id:55,status:'complete',url:'https://example.com/'}},
   async remove(){removed++}},
  debugger:{async attach(){},async detach(){detached++},
   async sendCommand(_target,method,args){if(method==='Emulation.setDeviceMetricsOverride')viewport=args.width;return {}}},
  scripting:{async executeScript({func}){
   return [{result:runInNewContext('('+func.toString()+')()', {document,window:pageWindow,decodeURIComponent})}];
  }}
 };
 runInNewContext(background,{chrome,URL,Promise,setTimeout,clearTimeout,console});
 const answer=await new Promise(resolve=>{
  const accepted=listener({type:'READ_QA_LAYOUT',url:'https://example.com/'},
   {id:'micirql-extension',tab:{url:'https://tools.micirql.com/tools/qa/'},url:'https://tools.micirql.com/tools/qa/'},resolve);
  assert.equal(accepted,true);
 });
 assert.equal(answer.ok,true,answer.error);
 assert.equal(answer.interactionTesting,false);
 assert.deepEqual(Array.from(answer.observations,entry=>entry.width),[375,768,1440]);
 for(const item of answer.observations){
  assert.equal(item.verified,true,item.reason);
  assert.equal(item.navigationLinks,5);
  assert.equal(item.unnamedNavigationLinks,1);
  assert.equal(item.placeholderNavigationLinks,1);
  assert.equal(item.scriptedNavigationLinks,1);
  assert.equal(item.missingNavigationFragmentTargets,1);
  assert.equal(item.formCount,1);
  assert.equal(item.visibleFormControls,2);
  assert.equal(item.unlabelledVisibleFields,1);
  assert.equal(item.requiredVisibleFields,1);
  assert.equal(item.implicitSubmitButtons,1);
  assert.equal(item.visibleButtons,2);
  assert.equal(item.buttonsWithoutNames,1);
  assert.equal(item.customInteractiveControls,2);
  assert.equal(item.customControlsWithoutTabFocus,1);
  assert.equal(item.navigationWithoutTabFocus,1);
  assert.equal(item.smallNavigationTargets,1);
  assert.equal(item.requiredFieldsWithoutLabels,0);
  assert.equal(Object.values(item).some(value=>typeof value==='string'&&value.includes('PROTECTED_FIELD_VALUE')),false);
 }
 assert.equal(answer.observations[0].horizontalOverflowPx,725);
 assert.equal(answer.observations[2].horizontalOverflowPx,0);
 assert.equal(opened,1);assert.equal(detached,1);assert.equal(removed,1);
 assert.equal(mutations,0,'Read-only QA must not click, submit or change input values');
});


test('QA layout never reads a page that redirects off-site between viewport observations',async()=>{
 let listener,viewport=0,scriptCalls=0,removed=0,detached=0,attached=0;
 const chrome={
  runtime:{id:'micirql-extension',onMessage:{addListener(fn){listener=fn}}},
  tabs:{
   onUpdated:{addListener(){},removeListener(){}},
   async create(){return {id:35,status:'complete'}},
   async get(){
    return {id:35,status:'complete',url:viewport<768?'https://example.com/':'https://unexpected.test/login'};
   },
   async remove(){removed++}
  },
  debugger:{
   async attach(){attached++},async detach(){detached++},
   async sendCommand(_target,method,args){if(method==='Emulation.setDeviceMetricsOverride')viewport=args.width;return {}}
  },
  scripting:{async executeScript(){
   scriptCalls++;
   return [{result:{observedWidth:375,documentWidth:375,horizontalOverflowPx:0}}];
  }}
 };
 runInNewContext(background,{chrome,URL,Promise,setTimeout,clearTimeout,console});
 const result=await new Promise(resolve=>{
  assert.equal(listener({type:'READ_QA_LAYOUT',url:'https://example.com/'},
   {id:'micirql-extension',tab:{url:'https://tools.micirql.com/tools/qa/'},url:'https://tools.micirql.com/tools/qa/'},resolve),true);
 });
 assert.equal(result.ok,true,result.error);
 assert.deepEqual(Array.from(result.observations,x=>x.verified),[true,false,false]);
 assert.match(result.observations[1].reason,/outside the selected website/);
 assert.match(result.observations[2].reason,/outside the selected website/);
 assert.equal(scriptCalls,1,'No script may inspect a page after it leaves the selected origin');
 assert.equal(attached,1);assert.equal(detached,1);assert.equal(removed,1);
});


test('QA recognizes Chromium mobile emulation when CSS viewport expands to 980px without meta viewport',async()=>{
 let listener,width=0,removed=0,detached=0,scriptCalls=0;
 const document={
  documentElement:{scrollWidth:980},body:{scrollWidth:980},forms:[],
  querySelector(){return null},
  querySelectorAll(){return []}
 };
 const pageWindow={
  get innerWidth(){return width===375?980:width},
  screen:{get width(){return width===375?375:800}}
 };
 const chrome={
  runtime:{id:'micirql-extension',onMessage:{addListener(fn){listener=fn}}},
  tabs:{
   onUpdated:{addListener(){},removeListener(){}},
   async create(){return {id:81,status:'complete'}},
   async get(){return {id:81,status:'complete',url:'https://example.com/'}},
   async remove(){removed++}
  },
  debugger:{
   async attach(){},async detach(){detached++},
   async sendCommand(_target,method,args){
    if(method==='Emulation.setDeviceMetricsOverride')width=args.width;
    return {};
   }
  },
  scripting:{async executeScript({func}){
   scriptCalls++;
   return [{result:runInNewContext('('+func.toString()+')()',{
    document,window:pageWindow,decodeURIComponent
   })}];
  }}
 };
 runInNewContext(background,{chrome,URL,Promise,setTimeout,clearTimeout,console});
 const response=await new Promise(resolve=>{
  assert.equal(listener({type:'READ_QA_LAYOUT',url:'https://example.com/'},
   {id:'micirql-extension',tab:{url:'https://tools.micirql.com/tools/qa/'},url:'https://tools.micirql.com/tools/qa/'},resolve),true);
 });
 assert.equal(response.ok,true,response.error);
 assert.deepEqual(Array.from(response.observations,x=>x.verified),[true,true,true]);
 const mobile=response.observations[0];
 assert.equal(mobile.width,375);
 assert.equal(mobile.deviceScreenWidth,375);
 assert.equal(mobile.observedWidth,980);
 assert.equal(mobile.hasViewportMeta,false);
 assert.equal(mobile.scaledMobileLayout,true);
 assert.equal(mobile.missingMobileViewportMeta,true);
 assert.equal(mobile.horizontalOverflowPx,0,'No horizontal scrolling inside the scaled CSS viewport');
 assert.equal(response.observations[1].scaledMobileLayout,false);
 assert.equal(response.observations[2].scaledMobileLayout,false);
 assert.equal(scriptCalls,3);
 assert.equal(removed,1);assert.equal(detached,1);
});


test('discovery records unreachable links and indicates overflow beyond 60 URLs',async()=>{
 let listener,current='https://example.com/',removed=0,updates=0;
 const links=Array.from({length:75},(_,i)=>'https://example.com/page-'+String(i+1));
 links[4]='https://example.com/blocked';
 const chrome={
  runtime:{id:'micirql-extension',onMessage:{addListener(fn){listener=fn}}},
  storage:{local:{async set(){}}},
  tabs:{
   onUpdated:{addListener(){},removeListener(){}},
   async create(){return {id:120,status:'complete'}},
   async update(_id,{url}){current=url;updates++;if(url.endsWith('/blocked'))throw Error('Navigation timed out');return {id:120,status:'complete',url}},
   async get(){return {id:120,status:'complete',url:current}},
   async remove(){removed++}
  },
  scripting:{async executeScript(){
   return [{result:current==='https://example.com/'?links:[]}];
  }}
 };
 const fastBackground=background.replace('const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));','const wait=async()=>{};');
 runInNewContext(fastBackground,{chrome,URL,Promise,setTimeout,clearTimeout});
 const response=await new Promise(resolve=>{
  assert.equal(listener({type:'DISCOVER_SUBPAGE',url:'https://example.com/'},
   {id:'micirql-extension',tab:{url:'https://tools.micirql.com/tools/qa/'},url:'https://tools.micirql.com/tools/qa/'},resolve),true);
 });
 assert.equal(response.ok,true,response.error);
 assert.equal(response.scanned,60);
 assert.equal(response.pages.length,59);
 assert.equal(response.errors.length,1);
 assert.match(response.errors[0].url,/\/blocked$/);
 assert.match(response.errors[0].message,/Navigation timed out/);
 assert.equal(response.truncated,true,'More than 60 discoverable links must flag truncation even if the queue drains');
 assert.equal(updates,60,'Discovery must never navigate beyond its 60-page cap');
 assert.equal(removed,1);
});

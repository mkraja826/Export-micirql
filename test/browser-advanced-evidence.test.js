import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {createOpenTabInspector} from '../extension/local-job-executor.js';
import {validateCurrentTabEvidence} from '../src/browser-current-tab-evidence.js';
import {analyzeCurrentTab} from '../src/browser-inspection-intelligence.js';
const basic={headings:4,h1:1,images:5,imagesMissingAlt:0,links:10,hasTitle:true,hasDescription:true,hasViewport:true,horizontalOverflow:false,viewportWidth:1440};
const advanced={version:2,titleLength:30,descriptionLength:100,canonicalLinks:2,forms:1,buttons:2,labelCandidates:3,controlsWithoutLabelHint:1,mainLandmarks:1,languagePresent:false,metaNoindex:true,secureContext:true,responseStartMs:120,domContentLoadedMs:700,loadCompleteMs:950};
test('strict advanced schema preserves old reports and rejects unapproved fields',()=>{
 assert.deepEqual(validateCurrentTabEvidence(basic),basic);
 assert.deepEqual(validateCurrentTabEvidence({...basic,advanced}),{...basic,advanced});
 for(const bad of [{...advanced,html:'secret'},{...advanced,controlsWithoutLabelHint:4},{...advanced,responseStartMs:Infinity},{...advanced,loadCompleteMs:-1},{...advanced,secureContext:'true'},{...advanced,version:3}])assert.throws(()=>validateCurrentTabEvidence({...basic,advanced:bad}));
});
test('advanced report contains partial timing and structural findings, not global score',()=>{
 const report=analyzeCurrentTab({...basic,advanced});
 const section=id=>report.sections.find(s=>s.id===id);
 const check=id=>report.sections.flatMap(s=>s.checks).find(c=>c.id===id);
 assert.equal(report.version,2);assert.equal(report.overallScore,null);
 assert.equal(section('performance').state,'partial');
 assert.equal(section('security').state,'partial');
 assert.equal(section('ui-ux').state,'partial');
 assert.equal(check('meta-noindex').status,'advisory');
 assert.equal(check('form-label-hints').status,'advisory');
 assert.equal(check('document-language').status,'issue');
 assert.ok(section('performance').notVerified.includes('Core Web Vitals'));
 assert.ok(section('accessibility').notVerified.includes('WCAG conformance'));
 const noTiming=analyzeCurrentTab({...basic,advanced:{...advanced,responseStartMs:null,domContentLoadedMs:null,loadCompleteMs:null}});
 assert.equal(noTiming.sections.find(s=>s.id==='performance').state,'not_verified');
});
test('actual injected collector returns only allowed measurements from mock document',async()=>{
 const url='https://example.com/',secret='PRIVATE_SAMPLE_TEXT';
 const control={labels:[],getAttribute:()=>null,value:secret};
 const document={readyState:'complete',title:secret,documentElement:{getAttribute:()=>null,scrollWidth:1450},
  querySelector:s=>s.includes('description')?{content:secret}:s.includes('viewport')?{content:secret}:null,
  querySelectorAll:s=>{
   if(s.startsWith('input:not'))return [control];
   if(s.startsWith('meta[name="robots"'))return [{content:'follow, noindex'}];
   return [];
  }};
 const context={document,location:{href:url},window:{innerWidth:1440,isSecureContext:true},performance:{getEntriesByType:()=>[{responseStart:110.4,domContentLoadedEventEnd:0,loadEventEnd:450}]}};
 const inspector=createOpenTabInspector({chromeApi:{
  tabs:{get:async()=>({active:true,incognito:false,status:'complete',url})},
  webNavigation:{getFrame:async()=>({url,documentId:'doc',documentLifecycle:'active'})},
  scripting:{executeScript:async options=>[{frameId:0,documentId:'doc',result:runInNewContext('('+options.func.toString()+')(expectedUrl)',{...context,expectedUrl:url})}]}
 }});
 const report=await inspector.inspect(await inspector.prepare(1));
 const evidence=validateCurrentTabEvidence(report.evidence);
 assert.equal(evidence.advanced.titleLength,secret.length);
 assert.equal(evidence.advanced.controlsWithoutLabelHint,1);
 assert.equal(evidence.advanced.metaNoindex,true);
 assert.equal(evidence.advanced.responseStartMs,110);
 assert.equal(evidence.advanced.domContentLoadedMs,null);
 assert.equal(evidence.horizontalOverflow,true);
 assert.equal(JSON.stringify(evidence).includes(secret),false);
});

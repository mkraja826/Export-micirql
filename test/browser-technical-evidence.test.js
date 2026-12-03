import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {createOpenTabInspector} from '../extension/local-job-executor.js';
import {validateCurrentTabEvidence} from '../src/browser-current-tab-evidence.js';
import {analyzeCurrentTab} from '../src/browser-inspection-intelligence.js';
const basic={headings:4,h1:1,images:5,imagesMissingAlt:0,links:10,hasTitle:true,hasDescription:true,hasViewport:true,horizontalOverflow:false,viewportWidth:1440};
const technical={version:1,idElements:4,duplicateIdElements:1,fragmentLinks:2,unresolvedFragmentLinks:1,completedImages:3,failedImageCandidates:1,positiveTabindexElements:1,idScanComplete:true,linkScanComplete:true,imageScanComplete:true,tabindexScanComplete:true};
test('technical evidence has strict keys, types and count relationships',()=>{
 assert.deepEqual(validateCurrentTabEvidence({...basic,technical}),{...basic,technical});
 for(const bad of [{...technical,rawId:'secret'},{...technical,duplicateIdElements:5},{...technical,unresolvedFragmentLinks:3},{...technical,completedImages:6},{...technical,linkScanComplete:1}])assert.throws(()=>validateCurrentTabEvidence({...basic,technical:bad}));
});
test('technical criteria expand measured coverage without scoring uncertain fragment or image failures',()=>{
 const r=analyzeCurrentTab({...basic,technical});
 assert.equal(r.rating.methodology,'micirql-quality-v2');
 assert.equal(r.rating.measuredWeight,9);
 assert.equal(r.overallScore,null);
 const checks=r.sections.flatMap(s=>s.checks);
 assert.equal(checks.find(c=>c.id==='duplicate-dom-ids').status,'issue');
 assert.equal(checks.find(c=>c.id==='same-document-fragments').status,'advisory');
 assert.equal(checks.find(c=>c.id==='image-load-candidates').status,'advisory');
 assert.equal(r.sections.find(s=>s.id==='links').state,'partial');
 const capped=analyzeCurrentTab({...basic,technical:{...technical,idScanComplete:false}});
 assert.equal(capped.rating.measuredWeight,7);
 assert.equal(capped.rating.criteria.find(c=>c.id==='unique-dom-ids').state,'not_verified');
 assert.equal(analyzeCurrentTab(basic).rating.methodology,'micirql-quality-v1');
});
test('injected collector counts only same-document fragments and never returns identifier strings',async()=>{
 const url='https://example.com/',secret='PRIVATE_IDENTIFIER',node=(key,value)=>({getAttribute:k=>k===key?value:null});
 const nodes={'[id]':[node('id',secret),node('id',secret)],'a[href]':[node('href','#'+secret),node('href','#missing'),node('href','https://other.example/#missing'),node('href','#top')],'img':[{complete:true,currentSrc:'https://example.com/'+secret,naturalWidth:0},{complete:false,currentSrc:'',naturalWidth:0}],'[tabindex]':[{tabIndex:2}]};
 const document={title:'Example',readyState:'complete',baseURI:url,documentElement:{scrollWidth:1440,getAttribute:()=> 'en'},querySelector:()=>null,querySelectorAll:s=>nodes[s]||[],getElementById:id=>id===secret?{}:null,getElementsByName:()=>[]};
 const inspector=createOpenTabInspector({chromeApi:{tabs:{get:async()=>({active:true,incognito:false,status:'complete',url})},webNavigation:{getFrame:async()=>({url,documentId:'doc',documentLifecycle:'active'})},scripting:{executeScript:async o=>[{frameId:0,documentId:'doc',result:runInNewContext('('+o.func.toString()+')(expectedUrl)',{document,URL,expectedUrl:url,location:{href:url},window:{innerWidth:1440,isSecureContext:true},performance:{getEntriesByType:()=>[]}})}]}}});
 const report=await inspector.inspect(await inspector.prepare(1)),e=validateCurrentTabEvidence(report.evidence);
 assert.equal(e.technical.duplicateIdElements,1);assert.equal(e.technical.fragmentLinks,2);assert.equal(e.technical.unresolvedFragmentLinks,1);assert.equal(e.technical.failedImageCandidates,1);assert.equal(e.technical.positiveTabindexElements,1);
 assert.equal(JSON.stringify(e).includes(secret),false);
});

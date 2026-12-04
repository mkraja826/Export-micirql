import test from 'node:test';
import assert from 'node:assert/strict';
import {buildMultipageReport} from '../src/browser-multipage-report.js';
import {BrowserJobStore} from '../src/browser-job-store.js';
const e={headings:4,h1:1,images:5,imagesMissingAlt:0,links:10,hasTitle:true,hasDescription:true,hasViewport:true,horizontalOverflow:false,viewportWidth:1440};
const source=(path,evidence=e)=>({url:'https://example.com/'+path,evidence,observedAt:1000});
test('aggregate distinct pages without concealing issues or inventing site coverage',()=>{
 const r=buildMultipageReport([source(''),source('about',{...e,hasTitle:false,imagesMissingAlt:5,horizontalOverflow:true})]);
 assert.equal(r.scope.pages,2);assert.equal(r.scope.siteCoverage,'unknown');
 assert.equal(r.executiveSummary.overallWebsiteScore,null);
 assert.equal(r.executiveSummary.commonCriteriaWeight,7);
 assert.equal(r.executiveSummary.commonCriteriaScore,57.1);
 assert.equal(r.executiveSummary.issueOccurrences,3);
 assert.equal(r.findings.find(f=>f.id==='document-title').occurrences[0].url,'https://example.com/about');
});
test('mixed evidence denominators use intersection; mixed viewports withhold common score',()=>{
 const r=buildMultipageReport([source(''),source('about',{...e,images:0})]);
 assert.equal(r.executiveSummary.commonCriteriaWeight,4);
 assert.equal(r.executiveSummary.commonCriteriaScore,100);
 const mixed=buildMultipageReport([source(''),source('about',{...e,viewportWidth:375})]);
 assert.equal(mixed.executiveSummary.comparable,false);
 assert.equal(mixed.executiveSummary.commonCriteriaScore,null);
 assert.throws(()=>buildMultipageReport([source(''),source('')]));
 assert.throws(()=>buildMultipageReport([source(''),{...source('about'),url:'https://other.example/about'}]));
 assert.throws(()=>buildMultipageReport([source('')]));
});
function memory(){
 let data=new Map(),tail=Promise.resolve();
 return {transaction(fn){const run=tail.then(async()=>{const copy=structuredClone(data);const result=await fn({get:async k=>copy.get(k),put:async(k,v)=>copy.set(k,v),delete:async k=>copy.delete(k),list:async({prefix,limit})=>new Map([...copy].filter(([k])=>k.startsWith(prefix)).slice(0,limit))});data=copy;return result;});tail=run.catch(()=>{});return run;}};
}
test('sample retrieval rejects other accounts, connections, expired or unfinished reports',async()=>{
 const jobs=new BrowserJobStore(memory()),owner='accountA',connectionId='a'.repeat(32);
 for(const [id,conn] of [['one',connectionId],['two',connectionId],['foreign','b'.repeat(32)],['pending',connectionId]]){
  const url='https://example.com/'+id;
  await jobs.createCurrentTab({owner,id,url,connectionId:conn,now:1000});
  if(id!=='pending')await jobs.completeCurrentTab(owner,id,{revision:0,url,evidence:e,shareApproved:true},1001);
 }
 const sources=await jobs.getMultipageSources(owner,connectionId,['one','two'],1002);
 assert.equal(buildMultipageReport(sources).scope.pages,2);
 for(const ids of [['one','foreign'],['one','pending'],['one','one']])await assert.rejects(jobs.getMultipageSources(owner,connectionId,ids,1002));
 await assert.rejects(jobs.getMultipageSources('other',connectionId,['one','two'],1002));
 await assert.rejects(jobs.getMultipageSources(owner,connectionId,['one','two'],86401001));
});

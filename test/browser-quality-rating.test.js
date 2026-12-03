import test from 'node:test';
import assert from 'node:assert/strict';
import {rateCurrentTab,CATEGORY_WEIGHTS} from '../src/browser-quality-rating.js';
import {analyzeCurrentTab} from '../src/browser-inspection-intelligence.js';
const basic={headings:4,h1:1,images:5,imagesMissingAlt:0,links:10,hasTitle:true,hasDescription:true,hasViewport:true,horizontalOverflow:false,viewportWidth:1440};
const advanced={version:2,titleLength:30,descriptionLength:100,canonicalLinks:1,forms:1,buttons:2,labelCandidates:3,controlsWithoutLabelHint:0,mainLandmarks:1,languagePresent:true,metaNoindex:false,secureContext:true,responseStartMs:120,domContentLoadedMs:700,loadCompleteMs:950};
test('perfect measured criteria never become a complete site or category rating',()=>{
 assert.equal(Object.values(CATEGORY_WEIGHTS).reduce((a,b)=>a+b),100);
 const r=rateCurrentTab({...basic,advanced});
 assert.equal(r.measuredCriteriaScore,100);
 assert.equal(r.evidenceCoveragePercent,8);
 assert.equal(r.unverifiedWeight,92);
 assert.equal(r.overallScore,null);
 assert.equal(r.grade,null);
 assert.ok(r.categories.every(c=>c.categoryScore===null));
 assert.equal(r.categories.find(c=>c.id==='performance').measuredCriteriaScore,null);
});
test('failed measured checks lower observed quality without changing coverage',()=>{
 const r=rateCurrentTab({...basic,hasTitle:false,imagesMissingAlt:2,advanced:{...advanced,languagePresent:false,titleLength:0}});
 assert.equal(r.evidenceCoveragePercent,8);
 assert.equal(r.measuredCriteriaScore,35);
 assert.equal(r.overallScore,null);
 assert.equal(r.categories.find(c=>c.id==='accessibility').measuredCriteriaScore,45);
});
test('unavailable and capped evidence does not inflate measured coverage',()=>{
 const empty=rateCurrentTab({...basic,images:0});
 assert.equal(empty.measuredWeight,4);
 assert.equal(empty.notApplicableWeight,3);
 assert.equal(empty.unverifiedWeight,93);
 const capped=rateCurrentTab({...basic,images:10000});
 assert.equal(capped.measuredWeight,4);
 assert.equal(capped.notApplicableWeight,0);
 assert.equal(capped.unverifiedWeight,96);
 assert.equal(capped.criteria.find(c=>c.id==='image-alt-attribute-coverage').state,'count_capped');
 for(const r of [empty,capped])assert.equal(r.measuredWeight+r.notApplicableWeight+r.unverifiedWeight,100);
});
test('advisories and significant findings remain visible independently of measured score',()=>{
 const report=analyzeCurrentTab({...basic,horizontalOverflow:true,advanced:{...advanced,metaNoindex:true}});
 assert.equal(report.rating.measuredCriteriaScore,100);
 assert.equal(report.rating.overallScore,null);
 assert.ok(report.sections.flatMap(s=>s.checks).some(c=>c.id==='horizontal-overflow'&&c.status==='issue'));
 assert.ok(report.sections.flatMap(s=>s.checks).some(c=>c.id==='meta-noindex'&&c.status==='advisory'));
 assert.throws(()=>rateCurrentTab({...basic,imagesMissingAlt:6}));
});

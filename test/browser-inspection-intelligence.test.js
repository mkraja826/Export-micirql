import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeCurrentTab} from '../src/browser-inspection-intelligence.js';
const base={headings:4,h1:1,images:5,imagesMissingAlt:0,links:10,hasTitle:true,hasDescription:true,hasViewport:true,horizontalOverflow:false,viewportWidth:1440};
const check=(r,id)=>r.sections.flatMap(s=>s.checks).find(c=>c.id===id);
test('positive structural observations do not imply a passed website audit',()=>{
 const report=analyzeCurrentTab(base);
 assert.equal(report.state,'partial');assert.equal(report.overallScore,null);
 assert.equal(report.sections.length,9);
 for(const id of ['performance','security','ui-ux','links','screenshots'])assert.equal(report.sections.find(s=>s.id===id).state,'not_verified');
 assert.ok(report.sections.find(s=>s.id==='accessibility').notVerified.includes('WCAG conformance'));
 assert.equal(check(report,'document-title').status,'observed');
 assert.equal(report.counts.issue,0);
});
test('observed problems are distinguished from advisory findings',()=>{
 const report=analyzeCurrentTab({...base,hasTitle:false,hasDescription:false,h1:2,imagesMissingAlt:2,horizontalOverflow:true});
 assert.equal(check(report,'document-title').status,'issue');
 assert.equal(check(report,'image-alt-attribute').status,'issue');
 assert.equal(check(report,'horizontal-overflow').status,'issue');
 assert.equal(check(report,'main-heading').status,'advisory');
 assert.equal(check(report,'meta-description').status,'advisory');
 assert.equal(report.counts.issue,3);
 assert.equal(report.overallScore,null);
});
test('zero images is not an accessibility pass and invalid evidence is rejected',()=>{
 const report=analyzeCurrentTab({...base,images:0});
 assert.equal(check(report,'image-alt-attribute').status,'not_applicable');
 assert.throws(()=>analyzeCurrentTab({...base,html:'unapproved content'}));
 assert.throws(()=>analyzeCurrentTab({...base,imagesMissingAlt:6}));
});

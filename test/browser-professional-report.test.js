import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCurrentTabReport,renderCurrentTabMarkdown,REPORT_VERSION} from '../src/browser-professional-report.js';
const evidence={headings:4,h1:1,images:5,imagesMissingAlt:2,links:10,hasTitle:false,hasDescription:false,hasViewport:true,horizontalOverflow:true,viewportWidth:1440};
test('professional report prioritizes issues independently of measured criteria',()=>{
 const r=buildCurrentTabReport({url:'https://example.com/',evidence,observedAt:1000});
 assert.equal(r.schema,REPORT_VERSION);
 assert.equal(r.recordedAt,'1970-01-01T00:00:01.000Z');
 assert.equal(r.executiveSummary.overallWebsiteScore,null);
 assert.equal(r.executiveSummary.evidenceCoveragePercent,7);
 assert.equal(r.executiveSummary.issueCount,3);
 assert.deepEqual(r.findings.slice(0,3).map(f=>f.classification),['issue','issue','issue']);
 assert.ok(r.findings.every(f=>f.recommendation));
 assert.ok(r.nextEvidence.some(c=>c.category==='performance'));
 const md=renderCurrentTabMarkdown(r);
 assert.match(md,/Overall website score: not issued/);
 assert.match(md,/Weighted evidence coverage: 7%/);
 assert.match(md,/Further evidence required/);
 assert.match(md,/Missing document title/);
});
test('no observed issues never implies comprehensive success',()=>{
 const r=buildCurrentTabReport({url:'https://example.com/',evidence:{...evidence,hasTitle:true,hasDescription:true,horizontalOverflow:false,imagesMissingAlt:0},observedAt:1000});
 assert.equal(r.executiveSummary.measuredCriteriaScore,100);
 assert.equal(r.executiveSummary.overallWebsiteScore,null);
 assert.equal(r.executiveSummary.assessment,'no_issues_observed_in_sample');
 assert.match(renderCurrentTabMarkdown(r),/does not establish a clean website audit/);
});
test('report rejects invalid target, time and evidence',()=>{
 const input={url:'https://example.com/',evidence,observedAt:1000};
 for(const bad of [{url:'https://example.com/login'},{observedAt:NaN},{evidence:{...evidence,html:'secret'}}])assert.throws(()=>buildCurrentTabReport({...input,...bad}));
 const report=buildCurrentTabReport({...input,url:'https://example.com/a_[link]'});
 assert.ok(renderCurrentTabMarkdown(report).includes('a\\_\\[link\\]'));
 assert.equal(JSON.stringify(report).includes('connectionId'),false);
});

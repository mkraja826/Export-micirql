import test from 'node:test';
import assert from 'node:assert/strict';
import {buildMultiviewportReport} from '../src/browser-multiviewport-report.js';
const e={headings:4,h1:1,images:5,imagesMissingAlt:0,links:10,hasTitle:true,hasDescription:true,hasViewport:true,horizontalOverflow:false,viewportWidth:1440};
const source=(width,extra={})=>({url:'https://example.com/',observedAt:1000,evidence:{...e,viewportWidth:width,...extra}});
test('responsive findings preserve actual widths and do not imply device certification',()=>{
 const r=buildMultiviewportReport([source(1440),source(375,{horizontalOverflow:true,hasViewport:false}),source(768)]);
 assert.deepEqual(r.scope.viewportWidths,[375,768,1440]);
 assert.equal(r.scope.deviceEmulationVerified,false);
 assert.equal(r.executiveSummary.overallResponsiveScore,null);
 assert.equal(r.executiveSummary.overallWebsiteScore,null);
 assert.deepEqual(r.executiveSummary.overflowWidths,[375]);
 assert.equal(r.executiveSummary.overflowPattern,'varies_across_sampled_widths');
 assert.deepEqual(r.executiveSummary.missingViewportMetadataWidths,[375]);
 assert.ok(r.targetWidthCoverage.every(x=>x.state==='observed'));
 assert.equal(r.findings.find(f=>f.id==='horizontal-overflow').occurrences[0].width,375);
});
test('nearby widths do not satisfy exact preset coverage',()=>{
 const r=buildMultiviewportReport([source(390),source(1440)]);
 assert.deepEqual(r.targetWidthCoverage,[{width:375,state:'not_verified'},{width:768,state:'not_verified'},{width:1440,state:'observed'}]);
 assert.equal(r.executiveSummary.overflowPattern,'not_observed_in_sample');
 assert.equal(r.executiveSummary.overallResponsiveScore,null);
 const all=buildMultiviewportReport([source(375,{horizontalOverflow:true}),source(768,{horizontalOverflow:true})]);
 assert.equal(all.executiveSummary.overflowPattern,'observed_at_all_sampled_widths');
});
test('different documents, repeated widths and invalid sample sizes fail closed',()=>{
 assert.throws(()=>buildMultiviewportReport([source(375),{...source(768),url:'https://example.com/about'}]));
 assert.throws(()=>buildMultiviewportReport([source(375),source(375)]));
 assert.throws(()=>buildMultiviewportReport([source(375)]));
 assert.throws(()=>buildMultiviewportReport(Array.from({length:11},(_,i)=>source(375+i))));
});

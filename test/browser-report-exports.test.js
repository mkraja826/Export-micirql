import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCurrentTabReport} from '../src/browser-professional-report.js';
import {renderCurrentTabHtml,renderCurrentTabCsv} from '../src/browser-report-exports.js';
const evidence={headings:4,h1:1,images:5,imagesMissingAlt:2,links:10,hasTitle:false,hasDescription:false,hasViewport:true,horizontalOverflow:true,viewportWidth:1440};
const report=()=>buildCurrentTabReport({url:'https://example.com/',evidence,observedAt:1000});
test('printable report is standalone and preserves limitations',()=>{
 const html=renderCurrentTabHtml(report());
 assert.match(html,/MICIRQL INTELLIGENCE/);
 assert.match(html,/@media print/);
 assert.match(html,/Overall website score: not issued/);
 assert.match(html,/Weighted evidence coverage<strong>7%/);
 assert.match(html,/Further evidence required/);
 assert.doesNotMatch(html,/<script|<iframe|<img|<link\b/i);
 const unsafe=report();unsafe.website='<script>alert(1)</script>';
 assert.match(renderCurrentTabHtml(unsafe),/&lt;script&gt;/);
 assert.doesNotMatch(renderCurrentTabHtml(unsafe),/<script/i);
});
test('CSV provides summary fields and neutralizes spreadsheet formulas',()=>{
 const r=report();r.findings[0].title='=HYPERLINK("https://example.com")';
 const csv=renderCurrentTabCsv(r);
 assert.match(csv,/Weighted evidence coverage/);assert.match(csv,/"Not issued"/);
 assert.ok(csv.includes('"\'=HYPERLINK(""https://example.com"")"'));
 assert.ok(csv.endsWith('\r\n'));
 const clean=report();clean.findings=[];
 assert.match(renderCurrentTabCsv(clean),/No issues or advisories observed in sample/);
});

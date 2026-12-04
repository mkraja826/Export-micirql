import test from 'node:test';
import assert from 'node:assert/strict';
import {validateBrowserJob,summarizeEvidence,TOOL_IDS} from '../src/browser-job-contract.js';
const base={tool:'seo',url:'https://example.com/'};
test('all ten inspection capabilities use local execution',()=>{
 for(const tool of TOOL_IDS) assert.equal(validateBrowserJob({...base,tool}).execution,'browser-local');
 assert.equal(TOOL_IDS.length,10);
});
test('rejects unsafe syntax and unbounded or unknown requests',()=>{
 for(const url of ['file:///tmp/x','http://localhost/','http://127.0.0.1/','http://[::1]/','https://a.internal/','https://user:pass@example.com/','https://example.com/?token=x','https://example.com/#x','https://example.com:8080/']) assert.throws(()=>validateBrowserJob({...base,url}));
 for(const extra of [{maxPages:61},{maxPages:0},{widths:[375,375]},{widths:[999]},{tool:'shell'},{script:'alert(1)'},{execution:'cloud'}]) assert.throws(()=>validateBrowserJob({...base,...extra}));
});
test('missing evidence never counts as checked',()=>{
 const result=summarizeEvidence([{tool:'seo',state:'partial'},{tool:'qa',state:'not_verified'}]);
 assert.equal(result.counts.checked,0);
 assert.equal(result.unreported,8);
 assert.throws(()=>summarizeEvidence([{tool:'seo',state:'checked'},{tool:'seo',state:'checked'}]));
});

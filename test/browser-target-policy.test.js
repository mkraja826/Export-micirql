import test from 'node:test';
import assert from 'node:assert/strict';
import {validatePublicInspectionUrl} from '../extension/local-job-executor.js';
test('public page URLs remain eligible for later network checks',()=>{
 for(const url of ['https://example.com/','https://example.com/about','https://example.com/products/item','https://example.com/%E2%82%AC'])assert.equal(validatePublicInspectionUrl(url).href,url);
});
test('reject private targets, sensitive routes and ambiguous encodings before approval',()=>{
 for(const url of ['http://localhost/','http://127.0.0.1/','http://0x7f000001/','http://[::1]/','https://device.local/','https://example.com:8443/','https://user@example.com/','https://example.com/?secret=1','https://example.com/#token','https://example.com/admin','https://example.com/%6cogin','https://example.com/checkout/order','https://example.com/a%2flogin','https://example.com/%2561dmin','https://example.com/logout;session','https://example.com/file.zip','https://example.com/api/v1'])assert.throws(()=>validatePublicInspectionUrl(url),url);
});

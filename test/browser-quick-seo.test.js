import test from 'node:test';
import assert from 'node:assert/strict';
import {createRestrictedQuickSeo,quickSeoReport,QUICK_AUDIT_MAX_BYTES} from '../src/browser-quick-seo.js';
const url='https://example.com/';
const html='<html lang="en"><head><title>Private test title</title><meta name="description" content="Private description"><meta name="robots" content="noindex"><link rel="canonical" href="https://secret.example/"></head><body><h1>Private heading</h1><img src="https://secret.example/image"><a href="https://secret.example/link"></a></body></html>';
const response=(body=html,headers={})=>new Response(body,{headers:{'content-type':'text/html',...headers}});
test('quick SEO returns static structural evidence and trusted recommendations, not raw page content or scores',()=>{
 const r=quickSeoReport(html,url,{httpNoindex:true}),serialized=JSON.stringify(r);
 assert.equal(r.status,'partial_evidence');assert.equal(r.overallWebsiteScore,null);assert.equal(r.htmlScore,null);
 assert.equal(r.observations.titlePresent,true);assert.equal(r.observations.h1Count,1);assert.equal(r.observations.imagesMissingAlt,1);
 assert.equal(r.observations.htmlNoindexObserved,true);assert.equal(r.observations.httpNoindexObserved,true);
 assert.ok(r.findings.some(f=>f.code==='images_missing_alt'));assert.ok(r.findings.some(f=>f.code==='http_noindex'));
 for(const privateValue of ['Private test title','Private description','Private heading','secret.example'])assert.ok(!serialized.includes(privateValue));
 assert.equal(quickSeoReport('<html><head><title>404 Not Found</title></head></html>',url).status,'unusable_capture');
 const incomplete=quickSeoReport('<html><head><title>Title</title></head><body><div',url);
 assert.equal(incomplete.status,'unusable_capture');assert.equal(incomplete.observations,null);assert.deepEqual(incomplete.findings,[]);
 assert.throws(()=>quickSeoReport('x'.repeat(QUICK_AUDIT_MAX_BYTES+1),url));
});
test('restricted audit uses exact approved HTTPS targets and a supplied transport, with no redirects or credentials',async()=>{
 assert.throws(()=>createRestrictedQuickSeo({approvedTargets:[url]}));
 assert.throws(()=>createRestrictedQuickSeo({approvedTargets:[url,url],egressFetch:fetch}));
 for(const target of ['http://example.com/','https://127.0.0.1/','https://example.com./','https://example.com/api/private','https://example.com/?secret=1']){
  assert.throws(()=>createRestrictedQuickSeo({approvedTargets:[target],egressFetch:fetch}));
 }
 let calls=0;
 const audit=createRestrictedQuickSeo({approvedTargets:[url],egressFetch:async(target,options)=>{
  calls++;assert.equal(target,url);assert.equal(options.method,'GET');assert.equal(options.redirect,'error');assert.equal(options.credentials,'omit');assert.deepEqual(options.headers,{Accept:'text/html'});assert.equal(options.signal.aborted,false);
  return response(html,{'x-robots-tag':'noindex'});
 }});
 for(const target of ['https://example.com/other','https://example.org/','https://example.com:443/','https://example.com/#fragment'])await assert.rejects(audit(target));
 assert.equal(calls,0);
 assert.equal((await audit(url)).observations.httpNoindexObserved,true);assert.equal(calls,1);
});
test('restricted audit rejects bad status, redirects, non-HTML, oversized bodies and invalid UTF-8',async()=>{
 const make=egressFetch=>createRestrictedQuickSeo({approvedTargets:[url],egressFetch});
 for(const res of [
  ()=>new Response(null,{status:302,headers:{location:'https://private.example/'}}),
  ()=>new Response(html,{status:404,headers:{'content-type':'text/html'}}),
  ()=>new Response(html,{headers:{'content-type':'application/json'}}),
  ()=>response(html,{'content-length':String(QUICK_AUDIT_MAX_BYTES+1)}),
  ()=>response('x'.repeat(QUICK_AUDIT_MAX_BYTES+1)),
  ()=>response(new Uint8Array([255,255])),
  ()=>response(''),
  ()=>{throw Error('transport failure');}
 ])await assert.rejects(make(async()=>res())(url));
});
test('only one audit per instance can run and failures release the concurrency slot',async()=>{
 let release;
 const audit=createRestrictedQuickSeo({approvedTargets:[url],egressFetch:()=>new Promise(resolve=>{release=resolve;})});
 const pending=audit(url);await assert.rejects(audit(url),/busy/);release(new Response(null,{status:500}));await assert.rejects(pending);
 const next=audit(url);release(response());assert.equal((await next).status,'partial_evidence');
});

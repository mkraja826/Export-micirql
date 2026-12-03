import test from 'node:test';
import assert from 'node:assert/strict';
import {metaNoindex,headerNoindex} from '../src/seo-robots-directives.js';
import {inspectSeoHtml} from '../src/seo-inspector.js';
import {createRestrictedQuickSeo} from '../src/browser-quick-seo.js';
const url='https://example.com/';
const wrap=(head='',body='')=>'<!doctype html><html lang="en"><head><title>Example page title</title>'+head+'</head><body><h1>Example</h1>'+body+'</body></html>';
const tag=(name,content)=>'<meta name="'+name+'" content="'+content+'">';
const htmlCases=[
 ['generic noindex',tag('robots','noindex'),'',true],
 ['generic none',tag('robots','none'),'',true],
 ['uppercase',tag('ROBOTS','NOINDEX, FOLLOW'),'',true],
 ['second robots tag',tag('robots','index')+tag('robots','noindex'),'',true],
 ['second googlebot tag',tag('googlebot','follow')+tag('googlebot','none'),'',true],
 ['body tag','',tag('robots','noindex'),true],
 ['ordinary index',tag('robots','index, follow'),'',false],
 ['preview parameter',tag('robots','max-image-preview:none'),'',false],
 ['image-only exclusion',tag('robots','noimageindex'),'',false],
 ['news only',tag('googlebot-news','noindex'),'',false],
 ['other crawler',tag('otherbot','none'),'',false],
 ['inert template','', '<template>'+tag('robots','noindex')+'</template>',false],
 ['comment','<!--'+tag('robots','noindex')+'-->','',false]
];
test('synthetic HTML directive benchmark checks known positive and negative cases',()=>{
 for(const [name,head,body,expected] of htmlCases){
  const result=inspectSeoHtml(wrap(head,body),url);
  assert.equal(result.findings.some(f=>f.code==='noindex'),expected,name);
  assert.ok(result.findings.filter(f=>f.code==='noindex').length<=1,name);
 }
 assert.equal(metaNoindex('max-image-preview:none'),false);
});
const headerCases=[
 ['noindex',true],['none',true],['NOINDEX, FOLLOW',true],
 ['googlebot: noindex',true],['otherbot: noindex',false],
 ['googlebot-news: noindex',false],['max-image-preview:none',false],
 ['max-image-preview: none, nofollow',false],['noimageindex',false],
 ['otherbot: nofollow, noindex',null],['otherbot: noindex, googlebot: none',true],
 ['index, follow',false],['',false]
];
test('synthetic HTTP directive benchmark checks positives, negatives and scope abstention through quick audit',async()=>{
 for(const [header,expected] of headerCases){
  assert.equal(headerNoindex(header),expected,header);
  const audit=createRestrictedQuickSeo({approvedTargets:[url],egressFetch:async()=>new Response(wrap(),{headers:{'content-type':'text/html','x-robots-tag':header}})});
  const r=await audit(url);
  assert.equal(r.observations.httpNoindexObserved,expected,header);
  assert.equal(r.findings.some(f=>f.code==='http_noindex'),expected===true,header);
  assert.equal(r.findings.some(f=>f.code==='http_noindex_unverified'),expected===null,header);
 }
});

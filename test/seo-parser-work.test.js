import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {quickSeoReport} from '../src/browser-quick-seo.js';

test('unclosed inert content cannot fabricate active SEO observations',()=>{
 for(const tag of ['script','style','template','noscript','textarea','xmp']){
  const report=quickSeoReport('<'+tag+'><title>Hidden</title><meta name="description" content="hidden">','https://fixture.example/');
  assert.equal(report.status,'unusable_capture');
  assert.equal(report.observations,null);
  assert.deepEqual(report.findings,[]);
 }
});

test('repeated unmatched starts at the quick audit byte limit finish within an isolated process deadline',()=>{
 const moduleUrl=new URL('../src/browser-quick-seo.js',import.meta.url).href;
 for(const seed of ['<script type="application/ld+json">','<title>','<a href="/x">','<h1>','<meta ','<!--']){
  const code=`import {quickSeoReport} from ${JSON.stringify(moduleUrl)};const seed=${JSON.stringify(seed)};const html=seed.repeat(Math.ceil(524288/seed.length)).slice(0,524288);const result=quickSeoReport(html,'https://fixture.example/');if(result.overallWebsiteScore!==null)process.exit(2);`;
  const run=spawnSync(process.execPath,['--input-type=module','-e',code],{encoding:'utf8',timeout:10000,maxBuffer:65536,windowsHide:true});
  assert.equal(run.error,undefined,'Parser process deadline for '+seed);
  assert.equal(run.status,0,run.stderr);
 }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {commissioningPlan,probeDisabledStaging} from '../scripts/staging-commissioning.mjs';
import staging from '../src/browser-staging-worker.js';
const sha='a'.repeat(40);
const config=JSON.parse(readFileSync(new URL('../wrangler.staging.jsonc',import.meta.url),'utf8'));
const fixture=async(url,opts)=>staging.fetch(new Request(url,opts),config.vars);
test('commissioning requires verified exact candidate and never authorizes deployment',()=>{
 const plan=commissioningPlan(sha,{passed:true},{passed:true,candidate:sha});
 assert.equal(plan.readyForOperatorReview,true);
 assert.equal(plan.deploymentApproved,false);assert.equal(plan.activated,false);assert.equal(plan.productionReady,false);
 assert.equal(plan.target.worker,'export-micirql-staging');
 assert.ok(plan.commandsForReview.every(c=>!c.includes('wrangler deploy')||c.includes('--dry-run')));
 for(const c of [null,{passed:false,candidate:sha},{passed:true,candidate:'b'.repeat(40)}]){
  const rejected=commissioningPlan(sha,{passed:true},c);assert.equal(rejected.readyForOperatorReview,false);assert.deepEqual(rejected.commandsForReview,[]);
 }
 assert.equal(commissioningPlan(sha,{passed:false},{passed:true,candidate:sha}).readyForOperatorReview,false);
 assert.throws(()=>commissioningPlan('main',{passed:true},{passed:true}));
});
test('disabled HTTP probe exercises the actual staging Worker router without network or credentials',async()=>{
 const seen=[];
 const report=await probeDisabledStaging(async(url,opts)=>{
  assert.equal(new URL(url).origin,'https://beta.micirql.com');assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');assert.equal(opts.credentials,'omit');
  assert.equal(Object.keys(opts.headers).length,1);seen.push(url);
  return fixture(url,opts);
 });
 assert.equal(report.passed,true,JSON.stringify(report));
 assert.equal(new Set(seen).size,11);
 assert.equal(report.namespaceIsolationVerified,false);assert.equal(report.deploymentIdentityVerified,false);assert.equal(report.activationApproved,false);
});
test('probe fails closed on activated staging, unexpected routes, cacheable responses, oversized JSON and transport errors',async()=>{
 for(const response of [
  ()=>Response.json({environment:'staging',commercialAccountsEnabled:true,billingEnabled:false},{headers:{'Cache-Control':'no-store'}}),
  ()=>Response.json({environment:'staging',commercialAccountsEnabled:false,billingEnabled:false}),
  ()=>Response.json({unexpected:'x'.repeat(5000)},{headers:{'Cache-Control':'no-store'}}),
  ()=>new Response(null,{status:302,headers:{Location:'https://tools.micirql.com'}}),
  ()=>{throw Error('transport failure');}
 ]){
  const report=await probeDisabledStaging((url,opts)=>new URL(url).pathname==='/'?response():fixture(url,opts));
  assert.equal(report.passed,false);assert.equal(report.checks[0].passed,false);
  assert.ok(!JSON.stringify(report).includes('transport failure'));
 }
 const exposed=await probeDisabledStaging((url,opts)=>new URL(url).pathname==='/api/screenshot'?Response.json({unexpected:true},{headers:{'Cache-Control':'no-store'}}):fixture(url,opts));
 assert.equal(exposed.passed,false);
});

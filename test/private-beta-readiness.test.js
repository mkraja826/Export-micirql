import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {evaluateSource,evaluateCandidate,readCandidate,readiness} from '../scripts/private-beta-readiness.mjs';
const load=name=>JSON.parse(readFileSync(new URL('../'+name,import.meta.url),'utf8'));
const configs=()=>[load('wrangler.jsonc'),load('wrangler.staging.jsonc')];
const sha='a'.repeat(40);
const fixture=()=>({total_count:5,check_runs:['Workers Builds: export-micirql','chromium-commercial','test','validate','dependency-audit'].map((name,i)=>({name,head_sha:sha,app:{id:i===0?85455:15368},status:'completed',conclusion:'success'}))});
test('checked-in source is disabled and preflight cannot authorize deployment',()=>{
 const source=evaluateSource(...configs());assert.equal(source.passed,true);
 const result=readiness(source,evaluateCandidate(sha,fixture()));
 assert.equal(result.sourceVerified,true);assert.equal(result.candidateVerified,true);
 assert.equal(result.stagingDeploymentApproved,false);assert.equal(result.productionReady,false);
 assert.ok(result.remaining.length>0);
 assert.equal(readiness(source).candidateVerified,false);
});
test('source gate rejects activation, exposed secrets, shared bindings, or staging routing drift',()=>{
 for(const change of [
  (p,s)=>s.vars.BROWSER_ACCOUNTS_ENABLED='true',
  (p,s)=>s.vars.BROWSER_PRIVATE_BETA_OWNERS='["unexpected"]',
  (p,s)=>s.vars.BROWSER_PRIVATE_BETA_ENABLED='false',
  (p,s)=>s.vars.GOOGLE_CLIENT_SECRET='fixture-secret',
  (p,s)=>s.durable_objects.bindings[0].script_name=p.name,
  (p,s)=>s.browser={binding:'BROWSER'},
  (p,s)=>s.env={production:{}},
  (p,s)=>s.routes[0].pattern='tools.micirql.com',
  (p,s)=>s.workers_dev=true,
  (p,s)=>p.vars.BROWSER_MCP_ENABLED='true',
  (p,s)=>delete p.previews.vars.BROWSER_USAGE_ENABLED,
  (p,s)=>p.routes.push({pattern:'beta.micirql.com',custom_domain:true})
 ]){
  const [p,s]=configs();change(p,s);
  const result=evaluateSource(p,s);assert.equal(result.passed,false);
  assert.ok(!JSON.stringify(result).includes('fixture-secret'));
 }
});
test('candidate gates reject missing, failed, stale, wrong-app and ambiguous checks',()=>{
 assert.equal(evaluateCandidate(sha,fixture()).passed,true);
 for(const change of [
  f=>f.check_runs.pop(),
  f=>f.check_runs[0].conclusion='failure',
  f=>f.check_runs[1].status='in_progress',
  f=>f.check_runs[2].head_sha='b'.repeat(40),
  f=>f.check_runs[3].app.id=123,
  f=>{f.check_runs.push({...f.check_runs[4]});f.total_count++;},
  f=>f.total_count=1000,
  f=>f.check_runs[4].conclusion='skipped'
 ]){
  const f=fixture();change(f);assert.equal(evaluateCandidate(sha,f).passed,false);
 }
 assert.throws(()=>evaluateCandidate('main',fixture()));
});
test('candidate lookup is fixed-repository read-only, no redirects, rejects unavailable evidence',async()=>{
 const result=await readCandidate(sha,'fixture-token',async(url,options)=>{
  assert.equal(url,'https://api.github.com/repos/mkraja826/Export-micirql/commits/'+sha+'/check-runs?filter=latest&per_page=100');
  assert.equal(options.method,undefined);assert.equal(options.redirect,'error');assert.equal(options.headers.Authorization,'Bearer fixture-token');
  return Response.json(fixture());
 });
 assert.equal(result.passed,true);
 await assert.rejects(readCandidate(sha,undefined,async()=>new Response(null,{status:403})));
 await assert.rejects(readCandidate('main',undefined,async()=>{throw Error('unexpected fetch');}),/Full candidate/);
});

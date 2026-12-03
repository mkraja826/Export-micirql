import test from 'node:test';
import assert from 'node:assert/strict';
import {assessInventory,inspectCloudflare} from '../scripts/cloudflare-staging-inventory.mjs';
const prod='export-micirql',stage='export-micirql-staging';
const domain=(hostname,service)=>({hostname,service,enabled:true,previews_enabled:false,zone_name:'micirql.com'});
const ns=(script,id,use_sqlite=true)=>({script,id,class:'BrowserAccountStorage',use_sqlite});
const list=result=>({success:true,result,result_info:{page:1,total_pages:1,total_count:result.length}});
const domains=()=>[domain('tools.micirql.com',prod),domain('export.micirql.com',prod)];
test('initial staging inventory accepts absent staging records but never approves deployment',()=>{
 const r=assessInventory(list(domains()),list([ns(prod,'prod-ns')]),'before');
 assert.equal(r.passed,true);assert.equal(r.stagingDomainPresent,false);assert.equal(r.deploymentApproved,false);
 assert.equal(r.distinctSqliteNamespaceObserved,false);assert.equal(r.deployedBindingsVerified,false);
 assert.equal(assessInventory(list(domains()),list([ns(prod,'prod-ns')]),'after').passed,false);
});
test('post-deploy inventory requires distinct SQLite namespace and exact staging custom domain',()=>{
 const d=[...domains(),domain('beta.micirql.com',stage)],n=[ns(prod,'prod-ns'),ns(stage,'stage-ns')];
 assert.equal(assessInventory(list(d),list(n),'after').passed,true);
 for(const invalid of [[ns(prod,'same'),ns(stage,'same')],[ns(prod,'prod-ns'),ns(stage,'stage-ns',false)],[ns(prod,'prod-ns'),ns(stage,'stage-ns'),ns(stage,'another')]]){
  assert.equal(assessInventory(list(d),list(invalid),'after').passed,false);
 }
 for(const invalid of [[...domains(),domain('beta.micirql.com',prod)],[...d,domain('extra.micirql.com',stage)],[...domains(),{...d[2],previews_enabled:true}],[...domains(),{...d[2],enabled:false}]]){
  assert.equal(assessInventory(list(invalid),list(n),'after').passed,false);
  assert.equal(assessInventory(list(invalid),list(n),'before').passed,false);
 }
 assert.throws(()=>assessInventory({...list(d),result_info:{page:1,total_pages:2,total_count:20}},list(n),'before'),/Incomplete/);
 assert.throws(()=>assessInventory({success:false,result:[]},list(n),'after'),/Incomplete/);
});
test('Cloudflare inventory uses only fixed GET endpoints with bounded responses and no credential reporting',async()=>{
 const calls=[],accountId='a'.repeat(32),token='fixture-read-token';
 const result=await inspectCloudflare({accountId,token,phase:'before',fetcher:async(url,opts)=>{
  calls.push(url);assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');assert.equal(opts.headers.Authorization,'Bearer '+token);
  return Response.json(url.endsWith('/workers/domains')?list(domains()):list([ns(prod,'prod-ns')]));
 }});
 assert.deepEqual(calls,['https://api.cloudflare.com/client/v4/accounts/'+accountId+'/workers/domains','https://api.cloudflare.com/client/v4/accounts/'+accountId+'/workers/durable_objects/namespaces?page=1&per_page=1000']);
 assert.equal(result.passed,true);assert.ok(!JSON.stringify(result).includes(token));assert.ok(!JSON.stringify(result).includes(accountId));
 await assert.rejects(inspectCloudflare({accountId:'../invalid',token,phase:'before'}),/Read-only/);
 await assert.rejects(inspectCloudflare({accountId,token,phase:'before',fetcher:async()=>new Response(null,{status:403})}),/unavailable/);
});

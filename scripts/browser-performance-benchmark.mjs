// Offline diagnostic. Synthetic parser timings are not Worker capacity evidence.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {performance} from 'node:perf_hooks';
import {cpus} from 'node:os';
import {quickSeoReport,QUICK_AUDIT_MAX_BYTES} from '../src/browser-quick-seo.js';
import {GUARD_LIMITS} from '../src/browser-infrastructure-guard.js';

const cases={
 ordinary:'<!doctype html><html lang="en"><head><title>Synthetic fixture</title><meta name="viewport" content="width=device-width"></head><body><h1>Fixture</h1><p>Example</p></body></html>',
 dense:'<a href="/x"><img src="x" alt=""></a>',
 unclosedAnchor:'<a href="/x">',
 unclosedHeading:'<h1>',
 unclosedTag:'<meta ',
 unclosedComment:'<!--',
 malformed:'<title><a href="<img alt="<script type="application/ld+json">'
};
function input(name){
 const seed=cases[name];
 if(!seed)throw Error('Unknown benchmark case');
 return name==='ordinary'?seed:seed.repeat(Math.ceil(QUICK_AUDIT_MAX_BYTES/seed.length)).slice(0,QUICK_AUDIT_MAX_BYTES);
}
if(process.argv[2]==='--sample'&&process.argv.length===4){
 const html=input(process.argv[3]);
 const times=[];
 for(let i=0;i<6;i++){
  const start=performance.now();
  const report=quickSeoReport(html,'https://fixture.example/');
  if(report.overallWebsiteScore!==null)throw Error('Unexpected score');
  if(i)times.push(performance.now()-start);
 }
 times.sort((a,b)=>a-b);
 console.log(JSON.stringify({name:process.argv[3],inputBytes:Buffer.byteLength(html),samples:times.length,medianMs:times[2],maxMs:times.at(-1),peakRssBytes:process.resourceUsage().maxRSS*1024}));
}else{
 if(process.argv.length!==2)throw Error('Usage: node scripts/browser-performance-benchmark.mjs');
 const results=Object.keys(cases).map(name=>{
  const run=spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--sample',name],{encoding:'utf8',timeout:30000,maxBuffer:65536,windowsHide:true});
  if(run.error||run.status!==0)return {name,completed:false,reason:run.error?.code==='ETIMEDOUT'?'process_deadline':'sample_failure'};
  return {...JSON.parse(run.stdout),completed:true};
 });
 console.log(JSON.stringify({schema:'micirql-offline-performance-v1',runtime:process.version,cpu:cpus()[0]?.model,results,
  configuredMcpAdmissionsPerDay:GUARD_LIMITS.mcp*60*24,
  measuredCloudflareCost:null,liveCapacityVerified:false,productionReady:false,
  limitations:['Synthetic local Node parser only, five measured samples after one warmup per isolated process.','Peak RSS includes the Node process and warmup; it is not incremental Worker memory.','30-second process timeout bounds this diagnostic, not synchronous production parsing.','MCP admission ceiling excludes denied traffic, other routes, per-request storage fan-out and alarms; it is not a cost ceiling.','No network, rendering, provider calls or LLM inference.']},null,2));
 if(results.some(r=>!r.completed))process.exitCode=1;
}

import {usagePeriod,UsageLimitError} from './browser-usage.js';
import {createQuickAuditService} from './browser-quick-audit-service.js';
import {QUICK_AUDIT_MAX_BYTES} from './browser-quick-seo.js';
import {betaOwners} from './browser-beta-admission.js';
// Initial private-beta policy, not a public quota or billing commitment.
// The caller MUST route all accounts through the same dedicated storage object.
export const QUICK_BUDGET=Object.freeze({daily:10,monthly:25});
const key='quick-global-budget-v1';
const validCount=(n,limit)=>Number.isInteger(n)&&n>=0&&n<=limit;
export class QuickAuditBudget{
 constructor(storage){this.storage=storage;}
 async reserve(now){
  const {period,resetsAt}=usagePeriod(now),day=new Date(now).toISOString().slice(0,10);
  return this.storage.transaction(async tx=>{
   const prior=await tx.get(key);
   if(prior&&(!/^\d{4}-\d{2}$/.test(prior.period)||!/^\d{4}-\d{2}-\d{2}$/.test(prior.day)||!prior.day.startsWith(prior.period+'-')||prior.period>period||prior.day>day||
    !validCount(prior.daily,QUICK_BUDGET.daily)||!validCount(prior.monthly,QUICK_BUDGET.monthly)||prior.daily>prior.monthly))throw Error('Invalid global quick audit budget');
   const daily=prior?.day===day?prior.daily:0,monthly=prior?.period===period?prior.monthly:0;
   if(daily>=QUICK_BUDGET.daily||monthly>=QUICK_BUDGET.monthly)throw new UsageLimitError('QUICK_GLOBAL_BUDGET_EXCEEDED');
   const next={period,day,daily:daily+1,monthly:monthly+1};
   await tx.put(key,next);
   return {day,period,remainingToday:QUICK_BUDGET.daily-next.daily,remainingThisMonth:QUICK_BUDGET.monthly-next.monthly,resetsAt};
  });
 }
}
// Controlled commissioning only: this is NOT a public website egress adapter.
// The target denotes a synthetic document, never a request to the staging host.
export const CONTROLLED_FIXTURE_TARGET='https://beta.micirql.com/quick-seo-fixture';
const fixtureHtml='<!doctype html><html lang="en"><head><title>MiCirql controlled test document</title><meta name="description" content="Synthetic commissioning sample"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><main><h1>Controlled fixture</h1><img src="/fixture-image.png"><p>Test only. No public page was fetched.</p></main></body></html>';
export function createControlledQuickAudit({storage,budgetStorage,reserveBudget,env,owner,clients,now=Date.now}){
 const owners=betaOwners(env);
 if(env.BROWSER_ENVIRONMENT!=='staging'||!(owners instanceof Set)||!owners.has(owner)||storage===budgetStorage||((typeof budgetStorage?.transaction==='function')===(typeof reserveBudget==='function')))throw Error('Separate shared staging budget required');
 const reserve=reserveBudget??(t=>new QuickAuditBudget(budgetStorage).reserve(t));
 const bytes=new TextEncoder().encode(fixtureHtml);
 if(bytes.length>QUICK_AUDIT_MAX_BYTES)throw Error('Fixture too large');
 const service=createQuickAuditService({storage,env,owner,clients,approvedTargets:[CONTROLLED_FIXTURE_TARGET],now,egressFetch:async(url,options)=>{
  if(url!==CONTROLLED_FIXTURE_TARGET||options?.method!=='GET'||options.redirect!=='error'||options.credentials!=='omit'||!options.signal||options.signal.aborted)throw Error('Controlled request rejected');
  await reserve(now());
  if(options.signal.aborted)throw Error('Controlled request aborted');
  return new Response(bytes.slice(),{status:200,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
 }});
 return {getUsage:service.getUsage,async execute(input){
  const result=await service.execute(input);
  return {...result,executionMode:'controlled-synthetic-fixture',liveWebsiteInspected:false,report:{...result.report,source:'synthetic-test-document',liveWebsiteInspected:false,limitations:['Commissioning fixture only. No live website was requested or inspected.',...result.report.limitations]}};
 }};
}

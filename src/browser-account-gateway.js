import {InfrastructureLimitError} from './browser-infrastructure-guard.js';
import {readJsonLimited,PayloadTooLargeError} from './request-limits.js';
import {UsageLimitError} from './browser-usage.js';
// Authentication is injected by the host and must validate account sessions.
// Device tokens are scoped to a single account and cannot issue invitations.
export function createAccountGateway({authenticate,resolveAccount,now=Date.now,currentTabEnabled=false,usageEnabled=false,guard=null}){
 return async function handle(request){
  const path=new URL(request.url).pathname;
  if(!path.startsWith('/api/browser/'))return new Response(null,{status:404});
  if(request.method!=='POST')return new Response(null,{status:405});
  const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
  try{
   const identity=await authenticate(request);
   if(!identity||typeof identity.owner!=='string')return reply({error:'UNAUTHORIZED'},401);
   const body=await readJsonLimited(request,16384);
   if(!body||typeof body!=='object'||Array.isArray(body))return reply({error:'INVALID_REQUEST'},400);
   const account=await resolveAccount(identity.owner);
   const t=now();
   if(identity.kind==='session'){
    if(guard)await guard();
    if(usageEnabled&&path==='/api/browser/usage/get')return reply({...await account.usage.get(identity.owner,t),subscription:await account.subscriptions.status(identity.owner,t)});
    if(currentTabEnabled&&path==='/api/browser/report/list')return reply({reports:await account.jobs.listCurrentTabReports(identity.owner,t)});
    if(currentTabEnabled&&path==='/api/browser/report/get')return reply({report:await account.jobs.getCurrentTabReport(identity.owner,body.id,t)});
    switch(path){
     case '/api/browser/pair/list':return reply({devices:await account.pairing.list(t)});
     case '/api/browser/pair/issue':return reply(await account.pairing.issue(t));
     case '/api/browser/pair/revoke':await account.pairing.revoke(body.deviceId);return reply({ok:true});
     case '/api/browser/job/create':return reply(await account.jobs.create({owner:identity.owner,id:body.id,request:body.request,now:t}));
     case '/api/browser/job/get':return reply({job:await account.jobs.get(identity.owner,body.id)??null});
     case '/api/browser/job/cancel':return reply(await account.jobs.update(identity.owner,body.id,{action:'cancel',revision:body.revision,now:t}));
    }
   }
   if(identity.kind==='pairing'&&path==='/api/browser/pair/redeem')return reply(await account.pairing.redeem(body.code,body.deviceId,t));
   if(identity.kind==='device'&&await account.pairing.verify(identity.deviceId,identity.token,t)){
    if(guard)await guard();
    // Only verified devices may claim and update jobs; lease fencing is enforced transactionally.
    if(currentTabEnabled&&path==='/api/browser/current-tab/pending')return reply({jobs:await account.jobs.pendingCurrentTabs(identity.owner,t)});
    if(currentTabEnabled&&path==='/api/browser/current-tab/complete')return reply(await account.jobs.completeCurrentTab(identity.owner,body.id,{revision:body.revision,url:body.url,evidence:body.evidence,shareApproved:body.shareApproved,connectionId:body.connectionId},t,await account.pairing.credentialCheck(identity.deviceId,identity.token)));
    if(path==='/api/browser/job/claim')return reply(await account.leases.claim(body.id,identity.deviceId,t));
    if(path==='/api/browser/job/update')return reply(await account.leases.update(body.id,identity.deviceId,body.fence,{action:body.action,revision:body.revision,progress:body.progress,resultRef:body.resultRef,errorCode:body.errorCode},t));
    if(path==='/api/browser/device/status')return reply({connected:true});
   }
   return reply({error:'FORBIDDEN'},403);
  }catch(e){if(e instanceof InfrastructureLimitError)return Response.json({error:'RATE_LIMITED'},{status:429,headers:{'Cache-Control':'no-store','Retry-After':String(e.retryAfter)}});if(e instanceof PayloadTooLargeError)return reply({error:'TOO_LARGE'},413);return e instanceof UsageLimitError?reply({error:e.code},429):reply({error:'REQUEST_REJECTED'},400);}
 };
}

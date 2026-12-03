import {createControlledQuickAudit,CONTROLLED_FIXTURE_TARGET,QuickAuditBudget} from './browser-quick-audit-budget.js';
import {quickFixtureEnabled,quickFixtureAllowed,reserveSharedQuickBudget,QUICK_BUDGET_OBJECT} from './browser-quick-fixture-gate.js';
import {browserResource} from './browser-environment.js';
import {betaAllows,requireBetaOwner} from './browser-beta-admission.js';
import {SessionSecurity,securityEnabled} from './browser-session-security.js';
import {InfrastructureGuard,InfrastructureLimitError} from './browser-infrastructure-guard.js';
import {BrowserSubscriptions} from './browser-subscriptions.js';
import {BrowserUsage,UsageLimitError} from './browser-usage.js';
import {buildMultiviewportReport} from './browser-multiviewport-report.js';
import {buildMultipageReport} from './browser-multipage-report.js';
import {buildCurrentTabReport,renderCurrentTabMarkdown} from './browser-professional-report.js';
import {BrowserMcpClientRegistry,registrationPolicy,loadRegisteredClients} from './browser-mcp-client-registry.js';
import {BrowserMcpGrants,MCP_RESOURCE} from './browser-mcp-grants.js';
import {configuredMcpClients} from './browser-mcp-oauth.js';
import {BrowserLoginState} from './browser-login-state.js';
import {readJsonLimited} from './request-limits.js';
import {createAccountGateway} from './browser-account-gateway.js';
import {createBrowserAuth} from './browser-auth.js';
import {BrowserJobLeases} from './browser-job-leases.js';
import {BrowserJobStore} from './browser-job-store.js';
import {BrowserPairing} from './browser-pairing.js';
// Internal service adapter; do not expose directly to public HTTP.
// Gateway must derive owner from verified identity, not request body.
export class BrowserAccountStorage {
 constructor(state,env){this.state=state;this.env=env;}
 async fetch(request){
  if(this.env.BROWSER_ACCOUNTS_ENABLED!=='true'||!/^[a-f0-9]{64}$/.test(this.env.BROWSER_SESSION_SECRET||''))return new Response(null,{status:404});
  if(new URL(request.url).origin!=='https://account.internal')return new Response(null,{status:404});
  const path=new URL(request.url).pathname;
  const localAuth=createBrowserAuth({sessionSecret:this.env.BROWSER_SESSION_SECRET,environment:this.env.BROWSER_ENVIRONMENT});
  const sessionSecurity=new SessionSecurity(this.state.storage);
  const authenticate=async req=>{
   const identity=await localAuth.authenticate(req);
   if(identity&&!betaAllows(this.env,identity.owner))return null;
   if(identity?.kind==='session'&&securityEnabled(this.env)&&!await sessionSecurity.verify(req.headers.get('authorization').slice(7),Date.now()))return null;
   return identity;
  };
  if(path==='/quick-fixture/reserve'){
   if(!quickFixtureEnabled(this.env)||request.method!=='POST'||request.body!==null||new URL(request.url).search||String(this.state.id)!==String(this.env.BROWSER_ACCOUNTS.idFromName(QUICK_BUDGET_OBJECT)))return new Response(null,{status:404});
   try{
    if(await this.state.storage.get('account-owner')!==undefined)throw Error('Budget object mismatch');
    await new QuickAuditBudget(this.state.storage).reserve(Date.now());
    return new Response(null,{status:204});
   }catch(e){return new Response(null,{status:e instanceof UsageLimitError?429:503});}
  }
  if(path.startsWith('/session/')){
   if(!securityEnabled(this.env)||request.method!=='POST')return new Response(null,{status:404});
   try{
    const identity=await localAuth.authenticate(request);
    if(identity?.kind!=='session'||!betaAllows(this.env,identity.owner))return new Response(null,{status:401});
    const token=request.headers.get('authorization').slice(7),now=Date.now();
    const body=await readJsonLimited(request,8192);
    if(path==='/session/register'){await this.account(identity.owner);return Response.json(await sessionSecurity.register(token,Number(token.split('.')[3]),now));}
    if(path==='/session/verify')return Response.json({active:await sessionSecurity.verify(token,now)});
    if(path==='/session/revoke')return Response.json({revoked:await sessionSecurity.revoke(token)});
    if(path==='/session/consent/create')return Response.json(await sessionSecurity.createConsent(token,body.grant,now));
    if(path==='/session/consent/consume')return Response.json({consumed:await sessionSecurity.consumeConsent(token,body.grant,body.challenge,now)});
    return new Response(null,{status:404});
   }catch{return new Response(null,{status:400});}
  }
  if(path.startsWith('/infrastructure/')){
   if(this.env.BROWSER_INFRASTRUCTURE_GUARD_ENABLED!=='true'||request.method!=='POST')return new Response(null,{status:404});
   try{
    const body=await readJsonLimited(request,1024),guard=new InfrastructureGuard(this.state.storage);
    if(path==='/infrastructure/rate')return Response.json(await guard.consume(body.bucket,Date.now()));
    if(path==='/infrastructure/register')return Response.json(await guard.register(body.owner));
    if(path==='/infrastructure/known')return Response.json({known:await guard.known(body.owner)});
    return new Response(null,{status:404});
   }catch(e){return new Response(null,{status:e instanceof InfrastructureLimitError?429:400,headers:e instanceof InfrastructureLimitError?{'Retry-After':String(e.retryAfter)}:{}});}
  }
  if(path==='/oauth/save'||path==='/oauth/consume'){
   if(request.method!=='POST')return new Response(null,{status:405});
   try{
    const body=await readJsonLimited(request,4096);
    const login=new BrowserLoginState(this.state.storage);
    if(path==='/oauth/save'){
     // A login-only object is isolated from account objects by its namespace key.
     await this.state.storage.setAlarm(Date.now()+300000);
     await login.save(body.attempt,body.binding);
     return Response.json({ok:true});
    }
    return Response.json(await login.consume(body.state,body.binding,body.provider));
   }catch{return new Response(null,{status:400});}
  }
  if(path.startsWith('/mcp-registration/')){
   if(this.env.BROWSER_MCP_ENABLED!=='true'||this.env.BROWSER_MCP_OAUTH_ENABLED!=='true'||this.env.BROWSER_MCP_DCR_ENABLED!=='true'||request.method!=='POST')return new Response(null,{status:404});
   try{
    const registry=new BrowserMcpClientRegistry(this.state.storage,registrationPolicy(this.env));
    if(path==='/mcp-registration/list')return Response.json(await registry.list());
    if(path==='/mcp-registration/register')return Response.json(await registry.register(await readJsonLimited(request,8192),Date.now()),{status:201});
   }catch{return Response.json({error:'invalid_client_metadata'},{status:400});}
   return new Response(null,{status:404});
  }
  if(path.startsWith('/mcp-grant/')){
   if(this.env.BROWSER_MCP_ENABLED!=='true'||this.env.BROWSER_MCP_OAUTH_ENABLED!=='true'||request.method!=='POST')return new Response(null,{status:404});
   try{
    const body=await readJsonLimited(request,8192),owner=body.owner,now=Date.now();
    if(typeof owner!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(owner))throw Error('Invalid owner');
    requireBetaOwner(this.env,owner);
    const clients=new Map([...await loadRegisteredClients(this.env),...configuredMcpClients(this.env)]);
    const grants=new BrowserMcpGrants(this.state.storage,owner,{resource:browserResource(this.env),clients});
    if(['/mcp-grant/issue','/mcp-grant/list','/mcp-grant/revoke'].includes(path)){
     const identity=await authenticate(request);
     if(identity?.kind!=='session'||identity.owner!==owner)return new Response(null,{status:401});
     await this.account(owner);
     if(path==='/mcp-grant/list')return Response.json({connections:await grants.list(now)});
     if(path==='/mcp-grant/revoke')return Response.json({revoked:await grants.revokeConnection(body.connectionId)});
     // In hardened mode the exact consent and the active session must still
     // exist when the code is written, not merely at request authentication.
     const consumeConsent=securityEnabled(this.env)?await sessionSecurity.prepareConsentConsumption(request.headers.get('authorization').slice(7),body.grant,body.challenge,now):undefined;
     return Response.json(await grants.issue(body.grant,now,{consumeConsent}));
    }
    if(path==='/mcp-grant/refresh')return Response.json(await grants.refresh(body.refresh,now));
    if(path==='/mcp-grant/redeem')return Response.json(await grants.redeem(body.exchange,now));
    if(path==='/mcp-grant/verify'||path==='/mcp-grant/call'){
     const identity=await grants.verify(body.accessToken,browserResource(this.env),now);
     if(!identity?.scopes.includes('browser:read'))return new Response(null,{status:401});
     if(path==='/mcp-grant/verify')return Response.json(identity);
     if(this.env.BROWSER_INFRASTRUCTURE_GUARD_ENABLED==='true'){await new InfrastructureGuard(this.state.storage).consume('authenticated',now);await this.scheduleMaintenance();}
     const account=await this.account(owner),args=body.args||{};
     if(body.action==='quick-fixture/test'){
      if(!quickFixtureAllowed(this.env,identity)||!args||Object.keys(args).length!==1||args.confirm!==true)return new Response(null,{status:403});
      const service=createControlledQuickAudit({storage:this.state.storage,env:this.env,owner,clients,reserveBudget:()=>reserveSharedQuickBudget(this.env)});
      return Response.json(await service.execute({accessToken:body.accessToken,url:CONTROLLED_FIXTURE_TARGET}));
     }
     if(this.env.BROWSER_CURRENT_TAB_ENABLED==='true'&&body.action==='current-tab/create'&&identity.scopes.includes('browser:inspect')&&identity.scopes.includes('browser:report')){
      const job=await account.jobs.createCurrentTab({owner,id:args.id,url:args.url,connectionId:identity.connectionId,now});
      return Response.json({id:job.id,state:job.state,revision:job.revision,expiresAt:job.expiresAt});
     }
     if(this.env.BROWSER_CURRENT_TAB_ENABLED==='true'&&body.action==='current-tab/report'&&identity.scopes.includes('browser:report')){
      const job=await account.jobs.get(owner,args.id);
      if(job?.mode!=='current-tab-summary'||job.connectionId!==identity.connectionId)return Response.json({report:null});
      if(job.state!=='completed')return Response.json({report:null,jobState:job.state});
      const source=await account.jobs.getCurrentTabReport(owner,args.id,now);
      if(!source)return Response.json({report:null,jobState:job.state});
      const document=buildCurrentTabReport(source);
      if(args.format==='markdown')return Response.json({format:'markdown',report:renderCurrentTabMarkdown(document),jobState:job.state});
      if(args.format!==undefined&&args.format!=='json')return new Response(null,{status:400});
      return Response.json({report:{url:job.request.url,state:'partial',evidence:job.summary,analysis:document.analysis,document},jobState:job.state});
     }
     if(this.env.BROWSER_CURRENT_TAB_ENABLED==='true'&&body.action==='current-tab/multipage'&&identity.scopes.includes('browser:report')){
      const sources=await account.jobs.getMultipageSources(owner,identity.connectionId,args.ids,now);
      return Response.json({report:buildMultipageReport(sources)});
     }
     if(this.env.BROWSER_CURRENT_TAB_ENABLED==='true'&&body.action==='current-tab/multiviewport'&&identity.scopes.includes('browser:report')){
      const sources=await account.jobs.getMultipageSources(owner,identity.connectionId,args.ids,now);
      return Response.json({report:buildMultiviewportReport(sources)});
     }
     if(this.env.BROWSER_USAGE_ENABLED==='true'&&body.action==='usage/get')return Response.json({...await account.usage.get(owner,now),subscription:await account.subscriptions.status(owner,now)});
     if(body.action==='pair/list')return Response.json({devices:await account.pairing.list(now)});
     if(body.action==='job/get')return Response.json({job:await account.jobs.getForConnection(owner,args.id,identity.connectionId)});
     if(body.action==='job/cancel'&&identity.scopes.includes('browser:cancel'))return Response.json(await account.jobs.cancelForConnection(owner,args.id,identity.connectionId,args.revision,now));
     return new Response(null,{status:403});
    }
   }catch(e){if(e instanceof InfrastructureLimitError)return Response.json({error:'RATE_LIMITED'},{status:429,headers:{'Retry-After':String(e.retryAfter)}});if(e instanceof UsageLimitError)return Response.json({error:e.code},{status:429});return new Response(null,{status:400});}
   return new Response(null,{status:404});
  }
  return createAccountGateway({authenticate,resolveAccount:owner=>this.account(owner),currentTabEnabled:this.env.BROWSER_CURRENT_TAB_ENABLED==='true',usageEnabled:this.env.BROWSER_USAGE_ENABLED==='true',guard:this.env.BROWSER_INFRASTRUCTURE_GUARD_ENABLED==='true'?async()=>{await new InfrastructureGuard(this.state.storage).consume('authenticated',Date.now());await this.scheduleMaintenance();}:null})(request);
 }
 async scheduleMaintenance(){
  const storage=this.state.storage;
  const next=await storage.getAlarm();
  if(next===null)await storage.setAlarm(Date.now()+3600000);
 }
 async alarm(){
  const storage=this.state.storage;
  const owner=await storage.get('account-owner');
  if(owner&&this.env.BROWSER_INFRASTRUCTURE_GUARD_ENABLED==='true'){
   const result=await new BrowserJobStore(storage,{maintenanceEnabled:true}).maintain(owner,Date.now());
   if(result.remaining)await storage.setAlarm(Date.now()+3600000);
   return;
  }
  // Login-only objects retain their existing expiration behavior.
  const entries=await this.state.storage.list({prefix:'login:'});
  for(const [key,value] of entries)if(value.expiresAt<=Date.now())await this.state.storage.delete(key);
 }
 async account(owner){
  requireBetaOwner(this.env,owner);
  if(typeof owner!=='string'||! /^[A-Za-z0-9_-]{1,128}$/.test(owner))throw Error('Invalid owner');
  await this.state.storage.transaction(async tx=>{
   const bound=await tx.get('account-owner');
   if(bound!==undefined&&bound!==owner)throw Error('Account mismatch');
   if(bound===undefined)await tx.put('account-owner',owner);
  });
  const recipientGrants=this.env.BROWSER_CURRENT_TAB_ENABLED==='true'?new BrowserMcpGrants(this.state.storage,owner,{resource:browserResource(this.env),clients:new Map([...await loadRegisteredClients(this.env),...configuredMcpClients(this.env)])}):null;
  return {jobs:new BrowserJobStore(this.state.storage,{usageEnabled:this.env.BROWSER_USAGE_ENABLED==='true',maintenanceEnabled:this.env.BROWSER_INFRASTRUCTURE_GUARD_ENABLED==='true',resolveRecipient:recipientGrants?(tx,id,now)=>recipientGrants.recipient(tx,id,now):null}),usage:new BrowserUsage(this.state.storage),subscriptions:new BrowserSubscriptions(this.state.storage),pairing:new BrowserPairing(this.state.storage,owner),leases:new BrowserJobLeases(this.state.storage,owner)};
 }
}

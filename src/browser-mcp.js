import {quickFixtureAllowed,QUICK_FIXTURE_TOOL} from './browser-quick-fixture-gate.js';
import {intentFor,intentDeclarations,intentReceipt} from './browser-intent-tools.js';
import {browserOrigin} from './browser-environment.js';
import {requireBetaOwner} from './browser-beta-admission.js';
import {authenticateBrowserRequest} from './browser-session-security.js';
import {requireKnownOwner,publicGuard} from './browser-infrastructure-guard.js';
import {routeBrowserAccount} from './browser-account-router.js';
import {validateBrowserJob,TOOL_IDS,VIEWPORTS} from './browser-job-contract.js';
import {readJsonLimited,PayloadTooLargeError} from './request-limits.js';
const idSchema={type:'string',pattern:'^[A-Za-z0-9_-]{1,128}$'};
const schema=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false});
const tools=[
 {name:'list_browser_capabilities',description:'List browser inspection capabilities and their actual availability. Remote execution is disabled.',inputSchema:schema({})},
 {name:'plan_browser_inspection',description:'Validate and normalize a browser-local inspection request. Does not navigate or create a job.',inputSchema:schema({tool:{type:'string',enum:TOOL_IDS},url:{type:'string',maxLength:2048},maxPages:{type:'integer',minimum:1,maximum:60},widths:{type:'array',items:{type:'integer',enum:VIEWPORTS},minItems:1,maxItems:3,uniqueItems:true}},['tool','url'])},
 {name:'get_browser_status',description:'List active device credentials for your account. Credentials do not prove a browser is online.',inputSchema:schema({})},
 {name:'get_job_status',description:'Read the status of a job requested by this AI connection, not the locally stored report.',inputSchema:schema({id:idSchema},['id'])},
 {name:'cancel_job',description:'Cancel a job requested by this AI connection using its current revision.',inputSchema:schema({id:idSchema,revision:{type:'integer',minimum:0}},['id','revision'])}
];
const currentTabTools=[
 {name:'request_current_tab_inspection',description:'Queue a request for the user to inspect an already-open matching public page and explicitly share structural measurements. Does not navigate or execute automatically.',inputSchema:schema({id:idSchema,url:{type:'string',maxLength:2048}},['id','url'])},
 {name:'get_current_tab_report',description:'Retrieve the explicitly shared partial report from this AI connection, including findings, measured criteria and evidence coverage. Choose JSON or Markdown. No overall website rating is implied.',inputSchema:schema({id:idSchema,format:{type:'string',enum:['json','markdown']}},['id'])}
];
const multipageTool={name:'get_multipage_report',description:'Combine two to ten previously approved and shared distinct same-origin page reports from this AI connection. No navigation or site-wide rating.',inputSchema:schema({ids:{type:'array',items:idSchema,minItems:2,maxItems:10,uniqueItems:true}},['ids'])};
const multiviewportTool={name:'get_multiviewport_report',description:'Compare two to ten previously shared reports of the same exact page at distinct measured viewport widths. No device emulation or automatic resizing.',inputSchema:schema({ids:{type:'array',items:idSchema,minItems:2,maxItems:10,uniqueItems:true}},['ids'])};
const fixtureTool={name:QUICK_FIXTURE_TOOL,description:'Commissioning test only. Analyze a fixed synthetic HTML fixture, not a live website. Consumes one test attempt; invoke only when the user explicitly requests the fixture test.',inputSchema:schema({confirm:{type:'boolean',const:true}},['confirm'])};
const usageTool={name:'get_usage',description:'Read monthly accepted current-tab report usage and request limits. No billing actions.',inputSchema:schema({})};
const response=(data,status=200,extra={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store',...extra}});
const rpc=(id,result)=>response({jsonrpc:'2.0',id,result});
const error=(id,code,message,status=200)=>response({jsonrpc:'2.0',id,error:{code,message}},status);
const supportedVersions=Object.freeze(['2025-03-26','2025-06-18','2025-11-25']);
const scopeForTool=name=>(name==='request_current_tab_inspection'||name===QUICK_FIXTURE_TOOL||intentFor(name))?['browser:read','browser:inspect','browser:report']:['get_current_tab_report','get_multipage_report','get_multiviewport_report'].includes(name)?['browser:read','browser:report']:name==='cancel_job'?['browser:read','browser:cancel']:['browser:read'];
function describeTool(tool,oauth){
 const writes=['request_current_tab_inspection','cancel_job'].includes(tool.name)||tool.name===QUICK_FIXTURE_TOOL||!!intentFor(tool.name);
 const annotations={readOnlyHint:!writes,destructiveHint:tool.name==='cancel_job',idempotentHint:tool.name!=='cancel_job'&&tool.name!==QUICK_FIXTURE_TOOL,openWorldHint:false};
 return {...tool,annotations,...(oauth?{securitySchemes:[{type:'oauth2',scopes:scopeForTool(tool.name)}],_meta:{securitySchemes:[{type:'oauth2',scopes:scopeForTool(tool.name)}]}}:{})};
}
const content=data=>({content:[{type:'text',text:JSON.stringify(data)}]});
function publicJob(job,owner,reportAllowed=false){
 if(!job)return null;
 if(job.owner!==owner)throw Error('Account mismatch');
 const {id,state,revision,progress,createdAt,updatedAt,expiresAt,errorCode}=job;
 return {id,state,revision,progress,createdAt,updatedAt,expiresAt,errorCode,reportAvailableToAI:reportAllowed&&job.mode==='current-tab-summary'&&job.state==='completed'&&Number.isSafeInteger(job.updatedAt)&&job.updatedAt<=Date.now()&&Date.now()-job.updatedAt<86400000};
}
export async function routeBrowserMcp(request,env){
 if(env.BROWSER_MCP_ENABLED!=='true'||env.BROWSER_ACCOUNTS_ENABLED!=='true')return response({error:'BROWSER_MCP_DISABLED'},404);
 const origin=browserOrigin(env),url=new URL(request.url);
 if(url.origin!==origin||url.pathname!=='/mcp/browser'||url.search)return response({error:'NOT_FOUND'},404);
 if(request.headers.has('origin')&&request.headers.get('origin')!==origin)return response({error:'ORIGIN_DENIED'},403);
 if(request.method!=='POST')return new Response(null,{status:405,headers:{Allow:'POST','Cache-Control':'no-store'}});
 if(!env.BROWSER_ACCOUNTS||!/^[a-f0-9]{64}$/.test(env.BROWSER_SESSION_SECRET||''))return response({error:'ACCOUNT_SERVICE_UNAVAILABLE'},503);
 const limited=await publicGuard(env,'mcp');if(limited)return limited;
 let identity,accessToken,stub;
 const oauth=env.BROWSER_MCP_OAUTH_ENABLED==='true';
 const unauthorized=()=>response({error:'UNAUTHORIZED'},401,{'WWW-Authenticate':oauth?'Bearer resource_metadata="'+origin+'/.well-known/oauth-protected-resource/mcp/browser", scope="'+(env.BROWSER_CURRENT_TAB_ENABLED==='true'?'browser:read browser:inspect browser:report':'browser:read')+'"':'Bearer realm="MiCirql Browser MCP"'});
 if(oauth){
  const match=/^Bearer (m1\.([A-Za-z0-9_-]{1,128})\.[a-f0-9]{64})$/.exec(request.headers.get('authorization')||'');
  if(!match)return unauthorized();
  accessToken=match[1];const owner=match[2];
  try{
   requireBetaOwner(env,owner);
   await requireKnownOwner(env,owner);
   stub=env.BROWSER_ACCOUNTS.get(env.BROWSER_ACCOUNTS.idFromName(owner));
   const res=await stub.fetch(new Request('https://account.internal/mcp-grant/verify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({owner,accessToken})}));
   if(!res.ok)return unauthorized();
   identity=await res.json();
   if(identity?.kind!=='mcp'||identity.owner!==owner||!identity.scopes.includes('browser:read'))return unauthorized();
  }catch{return unauthorized();}
 }else{
  identity=await authenticateBrowserRequest(env,request);
  if(identity?.kind!=='session')return unauthorized();
 }
 if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')return response({error:'INVALID_CONTENT_TYPE'},415);
 let msg;
 try{msg=await readJsonLimited(request,16384);}catch(e){return error(null,-32700,'Invalid or oversized request',e instanceof PayloadTooLargeError?413:400);}
 if(!msg||Array.isArray(msg)||msg.jsonrpc!=='2.0'||typeof msg.method!=='string'||(msg.id!==undefined&&typeof msg.id!=='string'&&!Number.isSafeInteger(msg.id)))return error(null,-32600,'Invalid request',400);
 const headerVersion=request.headers.get('MCP-Protocol-Version');
 if(headerVersion&&!supportedVersions.includes(headerVersion))return error(msg.id??null,-32600,'Unsupported MCP protocol version',400);
 if(msg.id===undefined)return new Response(null,{status:202});
 const id=msg.id;
 if(msg.method==='initialize'){
  const requested=msg.params?.protocolVersion;
  const protocolVersion=requested===undefined?'2025-03-26':supportedVersions.includes(requested)?requested:'2025-11-25';
  return rpc(id,{protocolVersion,capabilities:{tools:{listChanged:false}},serverInfo:{name:'micirql-browser',version:'0.1.0'}});
 }
 if(msg.method==='ping')return rpc(id,{});
 const currentTabEnabled=oauth&&env.BROWSER_CURRENT_TAB_ENABLED==='true';
 const permitted=tools.filter(t=>!oauth||t.name!=='cancel_job'||identity.scopes.includes('browser:cancel'));
 if(currentTabEnabled&&identity.scopes.includes('browser:report')){
  permitted.push(currentTabTools[1],multipageTool,multiviewportTool);
  if(identity.scopes.includes('browser:inspect'))permitted.push(currentTabTools[0],...intentDeclarations());
 }
 if(oauth&&env.BROWSER_USAGE_ENABLED==='true')permitted.push(usageTool);
 if(oauth&&quickFixtureAllowed(env,identity))permitted.push(fixtureTool);
 if(msg.method==='tools/list')return rpc(id,{tools:permitted.map(t=>describeTool(t,oauth))});
 if(msg.method!=='tools/call')return error(id,-32601,'Method not found');
 const name=msg.params?.name,args=msg.params?.arguments??{},tool=permitted.find(t=>t.name===name);
 if(!tool||!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).some(k=>!Object.hasOwn(tool.inputSchema.properties,k))||tool.inputSchema.required.some(k=>!Object.hasOwn(args,k)))return error(id,-32602,'Invalid tool or arguments');
 async function call(path,body){
  if(oauth){
   const result=await stub.fetch(new Request('https://account.internal/mcp-grant/call',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({owner:identity.owner,accessToken,action:path,args:body})}));
   if(result.status===429){const data=await result.json();const e=Error('Quota exceeded');e.code=data.error;throw e;}
   if(!result.ok)throw Error('Account operation rejected');return result.json();
  }
  const res=await routeBrowserAccount(new Request(origin+'/api/browser/'+path,{method:'POST',headers:{Authorization:request.headers.get('Authorization'),'Content-Type':'application/json'},body:JSON.stringify(body)}),env);
  if(!res.ok)throw Error('Account operation rejected');return res.json();
 }
 try{
  if(name==='list_browser_capabilities')return rpc(id,content({executionEnabled:false,reportAccessEnabled:currentTabEnabled&&identity.scopes.includes('browser:report'),currentTabRequestsEnabled:currentTabEnabled&&identity.scopes.includes('browser:inspect')&&identity.scopes.includes('browser:report'),capabilities:TOOL_IDS.map(tool=>({tool,status:'planning_only'}))}));
  if(name==='plan_browser_inspection')return rpc(id,content({request:validateBrowserJob(args),jobCreated:false,executionEnabled:false}));
  if(name===QUICK_FIXTURE_TOOL){
   if(args.confirm!==true)throw Error('Explicit fixture confirmation required');
   return rpc(id,content(await call('quick-fixture/test',{confirm:true})));
  }
  if(name==='get_usage')return rpc(id,content(await call('usage/get',{})));
  if(name==='get_browser_status'){
   const {devices}=await call('pair/list',{});
   return rpc(id,content({activeCredentials:devices.length,onlineStatus:'not_verified',executionEnabled:false}));
  }
  if(name==='get_multipage_report'||name==='get_multiviewport_report'){
   if(!Array.isArray(args.ids)||args.ids.length<2||args.ids.length>10||new Set(args.ids).size!==args.ids.length||args.ids.some(id=>typeof id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(id)))throw Error('Invalid sample');
   return rpc(id,content(await call(name==='get_multipage_report'?'current-tab/multipage':'current-tab/multiviewport',{ids:args.ids})));
  }
  if(typeof args.id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(args.id))throw Error('Invalid job ID');
  const intent=intentFor(name);
  if(intent){
   if(typeof args.url!=='string'||args.url.length>2048)throw Error('Invalid target');
   const job=await call('current-tab/create',{id:args.id,url:args.url});
   return rpc(id,content(intentReceipt(intent,job)));
  }
  if(name==='request_current_tab_inspection'){
   if(typeof args.url!=='string'||args.url.length>2048)throw Error('Invalid target');
   return rpc(id,content({...await call('current-tab/create',{id:args.id,url:args.url}),requiresUserApproval:true,automaticNavigation:false}));
  }
  if(name==='get_current_tab_report'){
   if(args.format!==undefined&&!['json','markdown'].includes(args.format))throw Error('Invalid report format');
   return rpc(id,content(await call('current-tab/report',{id:args.id,format:args.format??'json'})));
  }
  if(name==='get_job_status'){const {job}=await call('job/get',{id:args.id});return rpc(id,content({job:publicJob(job,identity.owner,currentTabEnabled&&identity.scopes.includes('browser:report'))}));}
  if(name==='cancel_job'){
   if(!Number.isSafeInteger(args.revision)||args.revision<0)throw Error('Invalid revision');
   return rpc(id,content({job:publicJob(await call('job/cancel',{id:args.id,revision:args.revision}),identity.owner)}));
  }
 }catch(e){return rpc(id,{isError:true,...content({error:['INSPECTION_QUOTA_EXCEEDED','REQUEST_QUOTA_EXCEEDED','RATE_LIMITED','QUICK_AUDIT_BUSY','QUICK_AUDIT_QUOTA_EXCEEDED','QUICK_GLOBAL_BUDGET_EXCEEDED'].includes(e.code)?e.code:'REQUEST_REJECTED'})});}
}

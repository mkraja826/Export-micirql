import {STAGING_ORIGIN} from './browser-environment.js';
import {routeBrowserAccount} from './browser-account-router.js';
import {routeBrowserLogin} from './browser-login-router.js';
import {routeBrowserMcp} from './browser-mcp.js';
import {routeMcpOAuth,MCP_METADATA_PATH,MCP_AUTH_METADATA_PATH} from './browser-mcp-oauth.js';
export {BrowserAccountStorage} from './browser-account-storage.js';
const reply=(data,status)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export default {async fetch(request,env){
 const url=new URL(request.url);
 if(env.BROWSER_ENVIRONMENT!=='staging'||url.origin!==STAGING_ORIGIN)return reply({error:'NOT_FOUND'},404);
 if(env.BROWSER_PRIVATE_BETA_ENABLED!=='true')return reply({error:'BETA_ADMISSION_REQUIRED'},503);
 const path=url.pathname;
 if(path==='/'&&request.method==='GET'&&!url.search)return reply({environment:'staging',commercialAccountsEnabled:env.BROWSER_ACCOUNTS_ENABLED==='true',billingEnabled:false},200);
 if(path===MCP_METADATA_PATH||path===MCP_AUTH_METADATA_PATH||path.startsWith('/oauth/micirql/'))return routeMcpOAuth(request,env);
 if(path==='/api/browser/login'||path.startsWith('/api/browser/login/'))return routeBrowserLogin(request,env);
 if(path.startsWith('/api/browser/'))return routeBrowserAccount(request,env);
 if(path==='/mcp/browser')return routeBrowserMcp(request,env);
 return reply({error:'NOT_FOUND'},404);
}};

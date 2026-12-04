import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import staging from '../src/browser-staging-worker.js';
import {browserOrigin,browserResource,PRODUCTION_ORIGIN,STAGING_ORIGIN} from '../src/browser-environment.js';
import {BrowserMcpGrants} from '../src/browser-mcp-grants.js';
import {createGoogleLogin} from '../src/browser-google-login.js';
import {createGithubLogin} from '../src/browser-github-login.js';
const env={BROWSER_ENVIRONMENT:'staging',BROWSER_PRIVATE_BETA_ENABLED:'true',BROWSER_ACCOUNTS_ENABLED:'true',BROWSER_MCP_ENABLED:'true',BROWSER_MCP_OAUTH_ENABLED:'true',BROWSER_SESSION_SECRET:'ab'.repeat(32),BROWSER_MCP_CLIENTS:JSON.stringify({client:['https://client.example/callback']}),BROWSER_INFRASTRUCTURE_GUARD_ENABLED:'true',BROWSER_SESSION_SECURITY_ENABLED:'true',BROWSER_USAGE_ENABLED:'true',BROWSER_ACCOUNTS:{idFromName:x=>x,get:()=>({fetch:async()=>Response.json({allowed:true})})}};
test('staging accepts only its designated origin and never exposes legacy rendering',async()=>{
 assert.equal(browserOrigin({}),PRODUCTION_ORIGIN);
 assert.equal(browserOrigin(env),STAGING_ORIGIN);
 assert.throws(()=>browserOrigin({BROWSER_ENVIRONMENT:'unknown'}));
 const request=(path,origin=STAGING_ORIGIN,e=env)=>staging.fetch(new Request(origin+path),e);
 assert.equal((await request('/',PRODUCTION_ORIGIN)).status,404);
 assert.equal((await request('/',STAGING_ORIGIN,{...env,BROWSER_PRIVATE_BETA_ENABLED:'false'})).status,503);
 for(const flag of ['BROWSER_INFRASTRUCTURE_GUARD_ENABLED','BROWSER_SESSION_SECURITY_ENABLED','BROWSER_MCP_OAUTH_ENABLED','BROWSER_USAGE_ENABLED'])assert.equal((await request('/',STAGING_ORIGIN,{...env,[flag]:'false'})).status,503);
 for(const path of ['/mcp','/api/screenshot','/api/discover','/tools/seo/','/api/browser/job/create','/api/browser/job/claim','/api/browser/job/update'])assert.equal((await request(path)).status,404);
 const metadata=await (await request('/.well-known/oauth-protected-resource/mcp/browser')).json();
 assert.equal(metadata.resource,browserResource(env));assert.deepEqual(metadata.authorization_servers,[STAGING_ORIGIN]);
 const auth=await (await request('/.well-known/oauth-authorization-server')).json();assert.equal(auth.issuer,STAGING_ORIGIN);
});
test('grant audience is fixed even if storage is accidentally shared',async()=>{
 const records=new Map(),storage={transaction:fn=>fn({get:async k=>records.get(k),put:async(k,v)=>records.set(k,v),delete:async k=>records.delete(k),list:async({prefix})=>new Map([...records].filter(([k])=>k.startsWith(prefix)))})};
 const clients=new Map([['client',['https://client.example/callback']]]),owner='accountA';
 const beta=new BrowserMcpGrants(storage,owner,{clients,resource:browserResource(env)}),prod=new BrowserMcpGrants(storage,owner,{clients});
 const verifier='a'.repeat(43),codeChallenge=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))).toString('base64url'),now=1000;
 const grant={clientId:'client',redirectUri:'https://client.example/callback',resource:browserResource(env),scopes:['browser:read'],codeChallenge};
 const {code}=await beta.issue(grant,now);
 await assert.rejects(prod.redeem({...grant,code,verifier},now+1));
 const {access_token}=await beta.redeem({...grant,code,verifier},now+1);
 assert.equal(await prod.verify(access_token,browserResource({}),now+2),null);
 assert.equal((await beta.verify(access_token,browserResource(env),now+2)).owner,owner);
});
test('provider callback destinations are restricted to the two configured origins',async()=>{
 const google=createGoogleLogin({clientId:'example.apps.googleusercontent.com',clientSecret:'test-only-secret-123456789',redirectUri:STAGING_ORIGIN+'/api/browser/login/callback'});
 const github=createGithubLogin({clientId:'example-client',clientSecret:'test-only-secret-123456789',redirectUri:STAGING_ORIGIN+'/api/browser/login/github/callback'});
 for(const provider of [google,github])assert.ok(new URL((await provider.begin()).authorizationUrl).searchParams.get('redirect_uri').startsWith(STAGING_ORIGIN+'/'));
 assert.throws(()=>createGithubLogin({clientId:'example-client',clientSecret:'test-only-secret-123456789',redirectUri:'https://other.example/api/browser/login/github/callback'}));
});
test('staging config defines its own namespace, no renderer, and disabled features',()=>{
 const stage=JSON.parse(readFileSync(new URL('../wrangler.staging.jsonc',import.meta.url),'utf8'));
 const prod=JSON.parse(readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8'));
 assert.notEqual(stage.name,prod.name);assert.equal(stage.browser,undefined);assert.equal(stage.assets,undefined);
 assert.equal(stage.vars.BROWSER_PRIVATE_BETA_ENABLED,'true');assert.equal(stage.vars.BROWSER_PRIVATE_BETA_OWNERS,'[]');
 for(const flag of ['BROWSER_ACCOUNTS_ENABLED','BROWSER_MCP_ENABLED','BROWSER_CURRENT_TAB_ENABLED','BROWSER_USAGE_ENABLED'])assert.equal(stage.vars[flag],'false');
 assert.deepEqual(stage.routes,[{pattern:'beta.micirql.com',custom_domain:true}]);
});
